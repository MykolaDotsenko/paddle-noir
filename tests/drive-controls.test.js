import test from 'node:test';
import assert from 'node:assert/strict';

import { Controls } from '../drive/controls.js';
import { Panel } from '../drive/panel.js';

function setUp() {
  const window = new EventTarget();
  const road = new EventTarget();
  road.getBoundingClientRect = () => ({ left: 0, width: 400 });
  const stages = [];
  const controls = new Controls({ window, road, onStage: (stage) => stages.push(stage) });
  const send = (target, type, fields) => {
    const event = Object.assign(new Event(type, { cancelable: true }), fields);
    target.dispatchEvent(event);
    return event;
  };
  return {
    controls, stages, window,
    key: (code, fields) => send(window, 'keydown', { code, ...fields }),
    up: (code) => send(window, 'keyup', { code }),
    finger: (type, clientX, clientY = 300, pointerId = 1) => send(road, `pointer${type}`, { clientX, clientY, pointerId, button: 0 }),
  };
}

test('the arrows and WASD drive alike', () => {
  for (const [left, right, faster, brake] of [['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], ['KeyA', 'KeyD', 'KeyW', 'KeyS']]) {
    const { controls, key, up } = setUp();
    assert.ok(key(left).defaultPrevented);
    key(right);
    assert.equal(controls.read().shift, -1);
    assert.equal(controls.read().shift, 1);
    assert.equal(controls.read().shift, 0, 'one press, one lane');
    key(faster);
    assert.equal(controls.read().throttle, 1);
    key(brake);
    assert.equal(controls.read().throttle, -1, 'the brake wins');
    up(brake);
    up(faster);
    assert.equal(controls.read().throttle, 0);
  }
});

test('a held key changes one lane, and no more than two wait their turn', () => {
  const { controls, key } = setUp();
  key('KeyA');
  key('KeyA', { repeat: true });
  assert.deepEqual([controls.read().shift, controls.read().shift], [-1, 0]);
  for (let press = 0; press < 5; press += 1) key('KeyD');
  assert.deepEqual([1, 2, 3].map(() => controls.read().shift), [1, 1, 0]);
});

test('T, Q, M and N ask for what is beside the drive, once to a press', () => {
  const wishes = [];
  const window = new EventTarget();
  const controls = new Controls({ window, road: new EventTarget(), onStage: () => {}, onWish: (wish) => wishes.push(wish) });

  for (const code of ['KeyT', 'KeyQ', 'KeyM', 'KeyN', 'Enter']) {
    window.dispatchEvent(Object.assign(new Event('keydown'), { code }));
    window.dispatchEvent(Object.assign(new Event('keydown'), { code, repeat: true }));
  }

  assert.deepEqual(wishes, ['times', 'sound', 'music', 'next', 'again']);
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, fire: false });
});

test('digits 0 to 6 choose the stage; others and shortcuts do nothing', () => {
  const { stages, controls, key } = setUp();
  ['Digit0', 'Digit6', 'Numpad3', 'Digit7'].forEach((code) => key(code));
  key('Digit2', { repeat: true });
  key('Digit4', { ctrlKey: true });
  assert.equal(key('KeyQ').defaultPrevented, false);
  assert.deepEqual(stages, [0, 6, 3]);
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, fire: false });
});

test('leaving the page lets go of everything', () => {
  const { controls, key, window } = setUp();
  key('KeyW');
  window.dispatchEvent(new Event('blur'));
  assert.equal(controls.read().throttle, 0);
});

test('a tap changes to the side it lands on', () => {
  const { controls, finger } = setUp();
  finger('down', 60);
  finger('up', 60);
  finger('down', 340);
  finger('up', 342);
  assert.deepEqual([controls.read().shift, controls.read().shift], [-1, 1]);
});

test('a swipe changes a lane, a longer one two, and it is not a tap as well', () => {
  const { controls, finger } = setUp();
  finger('down', 100);
  finger('move', 145);
  assert.equal(controls.read().shift, 1);
  finger('move', 190);
  finger('up', 190);
  assert.deepEqual([controls.read().shift, controls.read().shift], [1, 0]);
});

test('a finger held up the road is speed, down it the brake, until it is lifted', () => {
  const { controls, finger } = setUp();
  finger('down', 200, 400);
  finger('move', 200, 390);
  assert.equal(controls.read().throttle, 0, 'a tremble is nothing');
  finger('move', 200, 200);
  assert.equal(controls.read().throttle, 1);
  finger('move', 200, 600);
  assert.equal(controls.read().throttle, -1);
  finger('up', 200, 600);
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, fire: false });
});

test('a second finger does not take the wheel, and a touch taken away is no tap', () => {
  const { controls, finger } = setUp();
  finger('down', 200, 400);
  finger('down', 10, 100, 2);
  finger('move', 300, 100, 2);
  finger('up', 300, 100, 2);
  finger('cancel', 200, 400);
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, fire: false });
});

test('a finger that stays is the throttle, but not while it may still be a tap', () => {
  const { controls, finger } = setUp();
  finger('down', 200, 400);
  const { at } = controls.finger;
  assert.deepEqual([at + 100, at + 400].map((now) => controls.read(now).throttle), [0, 1]);
  finger('move', 200, 600);
  assert.equal(controls.read(at + 500).throttle, -1, 'pulled down it brakes');
  finger('up', 200, 600);
  assert.equal(controls.read(at + 600).throttle, 0);
});

test('Space, Shift and the button fire the turbo, once to a press', () => {
  const { controls, key, window } = setUp();

  for (const code of ['Space', 'ShiftLeft', 'ShiftRight']) {
    assert.ok(key(code).defaultPrevented);
    key(code, { repeat: true });
    assert.deepEqual([controls.read().fire, controls.read().fire], [true, false]);
  }

  controls.fire();
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, fire: true });
  controls.fire();
  window.dispatchEvent(new Event('blur'));
  assert.equal(controls.read().fire, false);
});

test('the panel tells the speed and the stage', () => {
  const element = () => Object.assign(new EventTarget(), {
    dataset: {}, textContent: '', attributes: {}, children: [],
    setAttribute(name, value) { this.attributes[name] = value; },
    append(child) { this.children.push(child); },
  });
  const parts = new Map();
  const document = {
    querySelector: (name) => parts.get(name) ?? parts.set(name, element()).get(name),
    createElement: element,
  };
  const chosen = [];
  const panel = new Panel(document, [{ 0: 'boxes', 1: 'paint' }], (stage) => chosen.push(stage));
  const buttons = parts.get('[data-stages]').children;
  buttons[4].dispatchEvent(new Event('click'));
  assert.deepEqual(chosen, [4]);
  panel.showStage(4);
  assert.deepEqual(buttons.map((button) => button.attributes['aria-pressed']), ['false', 'false', 'false', 'false', 'true', 'false', 'false']);

  const news = parts.get('[data-news]');
  panel.tellStage(1);
  assert.equal(news.textContent, 'Stage 1');
  panel.tellStage(4);
  assert.match(news.textContent, /not built yet: it looks like stage 1/);
  panel.update({ speed: 10, overtaken: 3, streak: 2, lane: 1 }, { calls: 31, triangles: 162_400 }, 1);
  assert.deepEqual(['speed'].map((name) => parts.get(`[data-${name}]`).textContent), ['36']);
  assert.equal(parts.get('[data-cost]').textContent, '31 draw calls · 162k triangles');
  assert.notEqual(news.textContent, '');
  panel.update({ speed: 10, overtaken: 3, streak: 0, lane: 1 }, { calls: 31, triangles: 162_400 }, 5);
  assert.equal(news.textContent, '');
});
