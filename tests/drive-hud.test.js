import test from 'node:test';
import assert from 'node:assert/strict';

import { Hud, tellDare } from '../drive/hud.js';
import { keepBest, readBest } from '../drive/record.js';
import { createDrive } from '../drive/rules.js';
import { LEGS, Run, NITRO } from '../drive/run.js';

function setUp() {
  const parts = new Map();
  const element = () => {
    const names = new Set();
    const attributes = new Set();
    return Object.assign(new EventTarget(), {
      dataset: {}, textContent: '', hidden: false, offsetWidth: 1, focused: 0, attributes, names,
      style: { setProperty(name, value) { this[name] = value; } },
      classList: { add: (name) => names.add(name), remove: (name) => names.delete(name) },
      toggleAttribute: (name, on) => (on ? attributes.add(name) : attributes.delete(name)),
      focus() { this.focused += 1; },
    });
  };
  const find = (name) => parts.get(`[data-${name}]`);
  const document = { querySelector: (name) => parts.get(name) ?? parts.set(name, element()).get(name), querySelectorAll: (name) => [document.querySelector(name)] };
  const [asked, said] = [[], []];
  const hud = new Hud(document, { onFire: () => asked.push('fire'), onAgain: () => asked.push('again'), onRoam: () => asked.push('roam'), onMenu: () => asked.push('menu'), say: (text, seconds, who) => said.push(who ? `${who}: ${text}` : text) });
  find('result').hidden = true;
  const run = new Run(createDrive(() => 0.4), 5000);
  const text = (name) => find(name).textContent;
  return { hud, run, find, text, asked, said };
}

test('the clock, the way to the gate, the dare, the points and the nitro are shown', () => {
  const { hud, run, find, text } = setUp();
  hud.update(run, 0.1);
  assert.equal(text('dare'), 'Move to start');
  assert.equal(find('run').dataset.state, 'ready');
  run.go(1 / 60, { throttle: 1, shift: 0 });
  Object.assign(run, { clock: 21.3, points: 12345, nitro: 0.5, done: 3 });
  run.drive.streak = 5;
  hud.update(run, 0.1);
  assert.deepEqual(['clock', 'points', 'worth', 'dare'].map(text), ['22', '12,345', '×2', 'Overtake 3/8 · +5 s']);
  assert.ok(find('worth').attributes.has('data-more') && find('nitro').attributes.has('data-ready'));
  assert.equal(find('nitro').style['--full'], '0.500');
  Object.assign(run, { clock: 9.94, met: true });
  run.drive.nitro = NITRO.seconds / 4;
  hud.update(run, 0.1);
  assert.deepEqual([text('clock'), text('dare')], ['9.9', 'Dare done · +5 s']);
  assert.ok(find('run').attributes.has('data-low') && find('nitro').attributes.has('data-burns'));
  assert.equal(find('nitro').style['--full'], '0.250');
});

test('what goes well is cheered, and the greater takes the place of the lesser', () => {
  const { hud, run, find, text, said } = setUp();
  run.state = 'on';
  hud.tell([{ type: 'close', points: 150, side: 1 }], run);
  assert.equal(text('cheer'), 'Close! +150');
  hud.tell([{ type: 'gate', seconds: 23, leg: 'Rush hour' }, { type: 'close', points: 300, side: 1 }], run);
  assert.equal(text('cheer'), 'Checkpoint +23 s');
  assert.match(said.at(-1), /^Rush hour · Dare: /);
  hud.update(run, 2);
  assert.equal(find('cheer').names.has('is-up'), false);

  for (const [event, told] of [[{ type: 'thread', points: 300 }, /Threaded/], [{ type: 'nitro', full: false }, /Nitro/], [{ type: 'nitro', full: true }, /Overdrive/], [{ type: 'take', kind: 'time' }, /\+3 s/], [{ type: 'jump' }, /Jump/], [{ type: 'bounce' }, /Bounce/], [{ type: 'land', over: 1 }, /Over the top/], [{ type: 'land', over: 3 }, /Over 3 cars/], [{ type: 'smash', nitro: true }, /Smash/], [{ type: 'smash', nitro: false }, /Shield/], [{ type: 'dare', seconds: 5 }, /Dare done! \+5 s/], [{ type: 'bump' }, /Bump/], [{ type: 'start', leg: 'Downtown' }, /Go!/]]) {
    hud.update(run, 2);
    hud.tell([event], run);
    assert.match(text('cheer'), told);
  }
});

test('full nitro is told, and its button turns gold', () => {
  const { hud, run, find, said } = setUp();
  hud.tell([{ type: 'filled', full: false }, { type: 'filled', full: true }, { type: 'land', over: 0 }], run);
  assert.equal(said.length, 1);
  run.nitro = 1;
  hud.update(run, 0.1);
  assert.ok(find('nitro').attributes.has('data-full'));
  run.nitro = 0;
  Object.assign(run.drive, { smashing: true, nitro: NITRO.over / 2 });
  hud.update(run, 0.1);
  assert.ok(find('nitro').attributes.has('data-full'));
  assert.equal(find('nitro').style['--full'], '0.500');
});

test('a bump tells once a run what to do about it, and nothing when no run is on', () => {
  const { hud, run, text, said } = setUp();
  hud.tell([{ type: 'bump' }], run);
  assert.equal(text('cheer'), '');
  run.state = 'on';
  hud.tell([{ type: 'bump' }, { type: 'bump' }], run);
  assert.deepEqual(said, ['Change lanes to overtake']);
});

test('the outcome tells it all, and the way to another run takes the focus a moment later', () => {
  const { hud, run, find, text } = setUp();
  Object.assign(run, { state: 'over', points: 4200, gates: 3, length: 2680, closes: 4 });
  Object.assign(run.drive, { overtaken: 21, best: 9 });
  hud.tell([{ type: 'over', record: false }], run);
  assert.equal(find('result').hidden, false);
  assert.deepEqual(['result-title', 'result-points', 'result-best', 'result-gates', 'result-way-long', 'result-passed', 'result-closes', 'result-chain'].map(text), ['Time’s up', '4,200', 'Best 5,000', '3', '2.7 km', '21', '4', '9']);
  hud.update(run, 0.5);
  assert.equal(find('again').focused, 0);
  hud.update(run, 0.5);
  hud.update(run, 0.5);
  assert.equal(find('again').focused, 1);
  hud.tell([{ type: 'over', record: true }], run);
  assert.equal(text('result-title'), 'New record!');
  run.state = 'free';
  hud.update(run, 0.1);
  assert.equal(find('result').hidden, true);
  run.best = 0;
  hud.finish(run, false);
  assert.equal(text('result-best'), 'Change lanes to overtake');
});

test('the buttons ask for what they say; the nitro at once under a finger, and once', () => {
  const { find, asked } = setUp();
  find('nitro').dispatchEvent(new Event('pointerdown'));
  find('nitro').dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
  find('nitro').dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));
  ['again', 'begin', 'roam'].forEach((name) => find(name).dispatchEvent(new Event('click')));
  assert.deepEqual(asked, ['fire', 'fire', 'again', 'again', 'roam']);
  assert.ok(LEGS.every(({ dare }) => tellDare(dare).length > 5));
});

test('the best is kept, and a browser that refuses is no trouble', () => {
  const kept = new Map();
  const store = () => ({ getItem: (name) => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, value) });
  assert.equal(readBest(store), 0);
  keepBest(store, 4300);
  assert.equal(readBest(store), 4300);

  for (const wrong of ['much', '-4', '1e999', '3.5']) {
    kept.forEach((_, name) => kept.set(name, wrong));
    assert.equal(readBest(store), 0);
  }

  const refuse = () => { throw new Error('refused'); };
  keepBest(refuse, 5);
  assert.equal(readBest(refuse), 0);
});
