import test from 'node:test';
import assert from 'node:assert/strict';

import { Stopwatch, untimed, WINDOW } from '../drive/stopwatch.js';
import { Times } from '../drive/times.js';

/** A card whose work takes as long as it is told, and which answers for it `late` frames later. */
function setUp({ timer = true, late = 0 } = {}) {
  const state = { clock: 0, open: null, upset: false, held: late > 0, reads: 0, made: 0 };
  const gl = {
    QUERY_RESULT_AVAILABLE: 'there', QUERY_RESULT: 'took',
    getExtension: () => (timer ? { TIME_ELAPSED_EXT: 'elapsed', GPU_DISJOINT_EXT: 'upset' } : null),
    getParameter: (name) => (name === 'upset' ? state.upset : null),
    createQuery: () => ({ took: 0, number: (state.made += 1) }),
    beginQuery(_, query) { assert.equal(state.open, null, 'one at a time'); state.open = Object.assign(query, { took: 0 }); },
    endQuery() { assert.ok(state.open); state.open = null; },
    getQueryParameter: (query, what) => (what === 'there' ? !state.held : query.took * 1e6),
    ...Object.fromEntries(['createRenderbuffer', 'createFramebuffer'].map((name) => [name, () => ({})])),
    ...Object.fromEntries(['bindRenderbuffer', 'renderbufferStorage', 'bindFramebuffer', 'framebufferRenderbuffer', 'clearBufferfv'].map((name) => [name, () => {}])),
    readPixels() { state.reads += 1; },
  };
  const work = (ms, calls = 1) => {
    state.clock += timer ? 0.1 : ms;
    if (state.open) state.open.took += ms;
    renderer.info.render.calls += calls;
  };
  const shadowMap = { enabled: true, autoUpdate: true, needsUpdate: false, render() { assert.equal(this, shadowMap); work(2, 5); } };
  const renderer = { getContext: () => gl, shadowMap, info: { render: { calls: 0 } } };
  const watch = new Stopwatch(renderer, () => state.clock);
  const frame = () => watch.run(() => {
    renderer.info.render.calls = 0;
    watch.time('Mirror', () => { work(1); shadowMap.render(); work(3); });
    watch.time('Street', () => work(10, 30));
  });
  return { state, watch, frame, work, shadowMap, renderer };
}

const EXPECTED = [{ name: 'Mirror', ms: 4, calls: 2 }, { name: 'Shadows', ms: 2, calls: 5 }, { name: 'Street', ms: 10, calls: 30 }];
const rounded = ({ rows }) => rows.map((row) => ({ ...row, ms: Math.round(row.ms * 1e6) / 1e6 }));

test('each pass is told apart, the shadows from the pass they are drawn in', () => {
  for (const timer of [true, false]) {
    const { watch, frame, state } = setUp({ timer });
    watch.turn(true);
    frame();
    frame();
    const report = watch.report();
    assert.equal(report.byCard, timer);
    assert.equal(watch.slows, !timer);
    assert.deepEqual(rounded(report), EXPECTED);
    assert.equal(state.reads > 0, !timer, 'it waits only where the card cannot be asked');
  }
});

test('while the table is closed nothing is measured, and the work is done all the same', () => {
  const { watch, frame, state, renderer } = setUp();
  frame();
  assert.equal(renderer.info.render.calls, 37);
  assert.deepEqual([watch.report(), state.made, state.reads], [null, 0, 0]);
  assert.equal(untimed('any', () => 7), 7);
});

test('the card may answer late; frames it was disturbed in do not count', () => {
  const { watch, frame, state } = setUp({ late: 1 });
  watch.turn(true);
  for (let count = 0; count < 20; count += 1) frame();
  assert.equal(watch.report(), null);
  assert.ok(state.made <= 4 * 6, 'no more is asked while so much is unanswered');
  state.held = false;
  frame();
  assert.deepEqual(rounded(watch.report()), EXPECTED);

  watch.clear();
  state.upset = true;
  frame();
  assert.equal(watch.report(), null);
  state.upset = false;
  frame();
  assert.deepEqual(rounded(watch.report()), EXPECTED);
  const { made } = state;
  for (let count = 0; count < 3 * WINDOW; count += 1) frame();
  assert.equal(watch.done.length, WINDOW);
  assert.equal(state.made, made, 'the same queries serve again');
});

test('what was asked before the picture changed its size is not told after', () => {
  const { watch, frame, state } = setUp({ late: 1 });
  watch.turn(true);
  frame();
  watch.clear();
  state.held = false;
  watch.collect();
  assert.equal(watch.report(), null);
  frame();
  assert.notEqual(watch.report(), null);
});

test('a pass now and then counts by the frame, and shadows that are kept are none', () => {
  const { watch, work, shadowMap } = setUp();
  watch.turn(true);
  shadowMap.autoUpdate = false;
  for (let count = 0; count < 10; count += 1) {
    watch.run(() => watch.time('Street', () => { shadowMap.render(); if (count === 3) watch.time('Cube', () => work(20)); }));
  }
  assert.deepEqual(watch.report().rows.map(({ name, ms }) => [name, ms]), [['Street', 2], ['Cube', 2]]);
});

test('a pass that breaks leaves the watch in order', () => {
  const { watch, frame, state } = setUp();
  watch.turn(true);
  assert.throws(() => watch.run(() => watch.time('Street', () => { throw new Error('lost'); })), /lost/);
  assert.equal(state.open, null);
  watch.clear();
  frame();
  assert.deepEqual(rounded(watch.report()), EXPECTED);
});

test('the table opens and closes, and tells of each pass', () => {
  const element = (tag) => Object.assign(new EventTarget(), {
    tag, attributes: {}, children: [], textContent: '', hidden: tag === '[data-times]',
    setAttribute(name, value) { this.attributes[name] = value; },
    append(...rest) { this.children.push(...rest); },
    replaceChildren(...rest) { this.children = rest; },
  });
  const parts = new Map();
  const document = { querySelector: (name) => parts.get(name) ?? parts.set(name, element(name)).get(name), createElement: element };
  const { watch, frame } = setUp();
  const times = new Times(document, watch);
  const text = () => parts.get('[data-times-body]').children.map(({ children }) => children.map(({ textContent }) => textContent).join(' ').trim());
  const eased = { sharp: 0.7, spare: false };
  times.update(20, eased);
  assert.deepEqual(text(), []);

  parts.get('[data-cost]').dispatchEvent(new Event('click'));
  assert.equal(watch.on, true);
  assert.equal(parts.get('[data-cost]').attributes['aria-expanded'], 'true');
  times.update(20, eased);
  assert.equal(parts.get('[data-times-head]').textContent, 'Measuring…');
  frame();
  times.update(20, eased);
  assert.equal(parts.get('[data-times-head]').textContent, 'Frame 20.0 ms · resolution 70%');
  assert.deepEqual(text(), ['Mirror 4.0 25% 2', 'Shadows 2.0 13% 5', 'Street 10.0 63% 30', 'All passes 16.0 100% 37', 'Script 0.4']);
  times.update(9000, { sharp: 0.5, spare: true });
  assert.equal(parts.get('[data-times-head]').textContent, 'Frame 20.0 ms · resolution 50%, no extras', 'a pause is no frame');

  times.toggle();
  assert.equal(watch.on, false);
  assert.equal(parts.get('[data-times]').hidden, true);
});
