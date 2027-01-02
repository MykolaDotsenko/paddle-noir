import test from 'node:test';
import assert from 'node:assert/strict';

import { Controls } from '../drive/controls.js';
import { Gamepads } from '../drive/gamepad.js';
import { Panel } from '../drive/panel.js';
import { Rumble } from '../drive/rumble.js';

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

  for (const code of ['KeyT', 'KeyQ', 'KeyM', 'KeyN', 'Enter', 'KeyG']) {
    window.dispatchEvent(Object.assign(new Event('keydown'), { code }));
    window.dispatchEvent(Object.assign(new Event('keydown'), { code, repeat: true }));
  }

  assert.deepEqual(wishes, ['times', 'sound', 'music', 'next', 'again', 'auto']);
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, lean: 0, fire: false });
});

test('digits 0 to 6 choose the stage; others and shortcuts do nothing', () => {
  const { stages, controls, key } = setUp();
  ['Digit0', 'Digit6', 'Numpad3', 'Digit7'].forEach((code) => key(code));
  key('Digit2', { repeat: true });
  key('Digit4', { ctrlKey: true });
  assert.equal(key('KeyQ').defaultPrevented, false);
  assert.deepEqual(stages, [0, 6, 3]);
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, lean: 0, fire: false });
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
  finger('move', 120);
  assert.equal(controls.read().shift, 0);
  finger('move', 126);
  assert.equal(controls.read().shift, 1);
  finger('move', 180);
  finger('up', 180);
  assert.deepEqual([controls.read().shift, controls.read().shift], [1, 0]);
});

test('a swipe up fires the nitro, once to a finger, and changes no lane', () => {
  const { controls, finger } = setUp();
  finger('down', 300, 500);
  finger('move', 310, 470);
  assert.equal(controls.read().fire, false);
  finger('move', 315, 440);
  finger('move', 315, 300);
  finger('up', 315, 300);
  assert.deepEqual(controls.read(), { throttle: 1, shift: 0, lean: 0, fire: true });
  assert.deepEqual(controls.read(), { throttle: 1, shift: 0, lean: 0, fire: false });
});

test('once a finger drives the throttle holds itself, and pulling down brakes', () => {
  const { controls, finger, key, up } = setUp();
  assert.equal(controls.read().throttle, 0);
  finger('down', 200, 400);
  finger('move', 200, 412);
  assert.equal(controls.read().throttle, 1, 'a tremble is nothing');
  finger('move', 200, 440);
  assert.ok(controls.read().throttle < 0 && controls.read().throttle > -1);
  finger('move', 200, 600);
  assert.equal(controls.read().throttle, -1);
  finger('up', 200, 600);
  assert.deepEqual(controls.read(), { throttle: 1, shift: 0, lean: 0, fire: false }, 'and that was no tap');
  key('ArrowDown');
  assert.equal(controls.read().throttle, -1);
  up('ArrowDown');
  key('ArrowUp');
  up('ArrowUp');
  assert.equal(controls.read().throttle, 0, 'whoever takes the throttle has it');
});

test('a second finger does not take the wheel, and a touch taken away is no tap', () => {
  const { controls, finger } = setUp();
  finger('down', 200, 400);
  finger('down', 10, 100, 2);
  finger('move', 300, 100, 2);
  finger('up', 300, 100, 2);
  finger('cancel', 200, 400);
  assert.deepEqual(controls.read(), { throttle: 1, shift: 0, lean: 0, fire: false });
});

test('a finger that stays changes the lane without being lifted, and only once', () => {
  const { controls, finger } = setUp();
  finger('down', 60, 400);
  const { at } = controls.finger;
  assert.deepEqual([at + 50, at + 200, at + 400].map((now) => controls.read(now).shift), [0, -1, 0]);
  finger('up', 60, 400);
  assert.equal(controls.read(at + 500).shift, 0);
});

test('a finger that has rested on the road, and changed the lane by it, can still swipe up for the nitro', () => {
  const { controls, finger } = setUp();
  finger('down', 60, 400);
  const { at } = controls.finger;
  assert.deepEqual(controls.read(at + 200), { throttle: 1, shift: -1, lean: -1, fire: false });
  finger('move', 62, 340);
  assert.deepEqual(controls.read(at + 260), { throttle: 1, shift: 0, lean: -1, fire: true });
  finger('move', 62, 200);
  assert.equal(controls.read(at + 300).fire, false, 'once to a finger');
});

test('a swipe aside that wanders up does not fire the nitro', () => {
  const { controls, finger } = setUp();
  finger('down', 200, 400);
  finger('move', 240, 395);
  finger('move', 245, 330);
  finger('up', 245, 330);
  assert.deepEqual(controls.read(), { throttle: 1, shift: 1, lean: 0, fire: false });
});

const pad = ({ down = [], pulled = {}, stick = 0 } = {}) => ({
  axes: [stick, 0], buttons: Array.from({ length: 17 }, (_, at) => ({ pressed: down.includes(at), value: pulled[at] ?? (down.includes(at) ? 1 : 0) })),
});

test('a gamepad drives as well: the stick and the cross, the triggers, and each press once', () => {
  let held = [null];
  const pads = new Gamepads(() => held);
  assert.equal(pads.read(), null);
  const read = (now) => { held = [null, pad(now)]; return pads.read(); };
  assert.deepEqual([0.4, 0.7, 0.9, 0.4, 0.1, -0.8].map((stick) => read({ stick }).way), [0, 1, 0, 0, 0, -1]);
  assert.deepEqual([{ down: [14] }, {}, { down: [15] }, { down: [15] }].map((now) => read(now).way), [0, 0, 1, 0]);
  assert.deepEqual([{ pulled: { 7: 0.5 } }, { pulled: { 7: 1, 6: 0.6 } }, { pulled: { 7: 0.03 } }, { down: [12] }, { down: [13] }].map((now) => read(now).throttle), [0.5, -0.6, 0, 1, -1]);
  assert.deepEqual([{ down: [0] }, { down: [0] }, {}, { down: [5] }].map((now) => read(now).fire), [true, false, false, true]);
  assert.deepEqual([{ down: [9] }, { down: [9] }].map((now) => read(now).again), [true, false]);
});

test('what the gamepad asks for goes the way of the keys', () => {
  const wishes = [];
  let asked = { way: 1, throttle: 0.7, fire: true, again: true };
  const controls = new Controls({ window: new EventTarget(), road: new EventTarget(), onStage() {}, onWish: (wish) => wishes.push(wish), gamepads: { read: () => asked } });
  assert.deepEqual(controls.read(), { throttle: 0.7, shift: 1, lean: 0, fire: true });
  assert.deepEqual(wishes, ['again']);
  asked = null;
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, lean: 0, fire: false });
});

test('the hand feels the first thing that is worth it, if the player wants it', () => {
  const felt = [];
  let wanted = true;
  const rumble = new Rumble({ vibrate: (pattern) => felt.push(pattern) }, () => wanted);
  rumble.tell([{ type: 'overtake' }, { type: 'close' }, { type: 'bump' }]);
  rumble.tell([{ type: 'bump' }]);
  rumble.tell([]);
  wanted = false;
  rumble.tell([{ type: 'bump' }]);
  assert.deepEqual(felt, [12, [70, 30, 40]]);
  new Rumble({}, () => true).tell([{ type: 'bump' }]);
  new Rumble({ vibrate() { throw new Error('not yet'); } }, () => true).tell([{ type: 'bump' }]);
});

test('Space, Shift and the button fire the nitro, once to a press', () => {
  const { controls, key, window } = setUp();

  for (const code of ['Space', 'ShiftLeft', 'ShiftRight']) {
    assert.ok(key(code).defaultPrevented);
    key(code, { repeat: true });
    assert.deepEqual([controls.read().fire, controls.read().fire], [true, false]);
  }

  controls.fire();
  assert.deepEqual(controls.read(), { throttle: 0, shift: 0, lean: 0, fire: true });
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

test('what is held of left and right is told as long as it is, of two the one pressed last', () => {
  const { controls, key, up, window } = setUp();
  const lean = () => controls.read().lean;
  key('KeyD');
  assert.deepEqual([lean(), lean()], [1, 1]);
  key('ArrowLeft');
  assert.equal(lean(), -1);
  up('ArrowLeft');
  assert.equal(lean(), 1);
  window.dispatchEvent(new Event('blur'));
  assert.equal(lean(), 0);
});

test('a finger that stays where it went holds that way, until it comes part of the way back', () => {
  const { controls, finger } = setUp();
  const lean = () => controls.read().lean;
  finger('down', 200);
  assert.equal(lean(), 0);
  finger('move', 230);
  assert.equal(lean(), 1);
  finger('move', 220);
  assert.equal(lean(), 1, 'a tremble is nothing');
  finger('move', 210);
  assert.equal(lean(), 0);
  finger('move', 170);
  assert.equal(lean(), -1, 'and on to the other side');
  finger('up', 170);
  assert.equal(lean(), 0);

  const at = 1000;
  controls.touch({ pointerId: 2, clientX: 350, clientY: 300, timeStamp: at, button: 0 });
  assert.deepEqual([at + 50, at + 200].map((now) => controls.read(now).lean), [0, 1], 'nor need it move at all');
});

test('a stick that is leant holds that way', () => {
  const pad = (stick) => ({ buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })), axes: [stick] });
  let stick = 0.9;
  const controls = new Controls({ window: new EventTarget(), road: new EventTarget(), onStage() {}, gamepads: new Gamepads(() => [pad(stick)]) });
  assert.deepEqual([controls.read(), controls.read()].map(({ shift, lean }) => [shift, lean]), [[1, 1], [0, 1]]);
  stick = 0;
  assert.equal(controls.read().lean, 0);
});
