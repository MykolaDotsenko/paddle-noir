import test from 'node:test';
import assert from 'node:assert/strict';

import { InputController } from '../src/adapters/input-controller.js';
import { GAME_COMMAND } from '../src/application/ports.js';

// The pointer surface (board plus thumb rail) listens for events; the board, 800 units wide
// and displayed 400px wide 100px from the left edge, maps them onto the court.
const board = {
  getBoundingClientRect: () => ({ left: 100, width: 400, top: 50, height: 640 }),
};

function setup() {
  const window = new EventTarget();
  // openDialog stands for a <dialog open> somewhere on the page, such as the tutorial.
  const document = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    openDialog: null,
    querySelector(selector) {
      return selector === 'dialog[open]' ? this.openDialog : null;
    },
  });
  const input = new InputController({ surface: new EventTarget(), board, window, document, config: { width: 800 } });
  const commands = [];

  input.onCommand((command) => commands.push(command));
  input.connect();

  return { input, window, document, surface: input.surface, commands };
}

function keyEvent(type, init) {
  return Object.assign(new Event(type, { cancelable: true }), {
    key: '',
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...init,
  });
}

function pointerEvent(type, clientX, { clientY = 600, pointerId = 1 } = {}) {
  return Object.assign(new Event(type), { clientX, clientY, pointerId });
}

function press(target, init) {
  const event = keyEvent('keydown', init);
  target.dispatchEvent(event);
  return event;
}

function release(target, init) {
  target.dispatchEvent(keyEvent('keyup', init));
}

test('A and D steer by physical key, so they work on a Ukrainian layout too', () => {
  const { input, window } = setup();

  const left = press(window, { code: 'KeyA', key: 'ф' });
  assert.equal(input.snapshot().horizontalAxis, -1);
  assert.ok(left.defaultPrevented);

  release(window, { code: 'KeyA', key: 'ф' });
  press(window, { code: 'KeyD', key: 'в' });
  assert.equal(input.snapshot().horizontalAxis, 1);

  press(window, { code: 'ArrowLeft', key: 'ArrowLeft' });
  assert.equal(input.snapshot().horizontalAxis, 0);

  release(window, { code: 'KeyD', key: 'в' });
  assert.equal(input.snapshot().horizontalAxis, -1);
});

test('shortcuts with Ctrl, Meta or Alt are left to the browser', () => {
  const { input, window, commands } = setup();

  for (const init of [
    { code: 'KeyA', key: 'a', ctrlKey: true },
    { code: 'KeyD', key: 'd', metaKey: true },
    { code: 'ArrowLeft', key: 'ArrowLeft', altKey: true },
    { code: 'Space', key: ' ', ctrlKey: true },
  ]) {
    const event = press(window, init);
    assert.equal(event.defaultPrevented, false, JSON.stringify(init));
  }

  assert.equal(input.snapshot().horizontalAxis, 0);
  assert.deepEqual(commands, []);
});

test('a key released while a modifier is held does not stay stuck', () => {
  const { input, window } = setup();

  press(window, { code: 'KeyA' });
  release(window, { code: 'KeyA', ctrlKey: true });

  assert.equal(input.snapshot().horizontalAxis, 0);
});

test('Space sends the primary command unless it repeats or a control has focus', () => {
  const { input, window, commands } = setup();

  const space = press(window, { code: 'Space', key: ' ' });
  press(window, { code: 'Space', key: ' ', repeat: true });

  // A focused button keeps its native Space activation.
  input.handleKeyDown({
    code: 'Space',
    key: ' ',
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target: { tagName: 'BUTTON' },
    preventDefault: () => assert.fail('native button activation must be kept'),
  });

  assert.ok(space.defaultPrevented);
  assert.deepEqual(commands, [GAME_COMMAND.PRIMARY]);
});

test('Escape toggles pause, once per press', () => {
  const { window, commands } = setup();

  press(window, { code: 'Escape', key: 'Escape' });
  press(window, { code: 'Escape', key: 'Escape', repeat: true });

  assert.deepEqual(commands, [GAME_COMMAND.TOGGLE_PAUSE]);
});

test('taps on controls, or icons inside them, do not move the paddle', () => {
  const { input } = setup();
  const insideButton = { closest: (selector) => (selector.includes('button') ? {} : null) };
  const plainElement = { closest: () => null };

  input.handlePointer({ clientX: 150, target: insideButton }, true);
  assert.equal(input.snapshot().pointerX, null);

  input.handlePointer({ clientX: 150, target: plainElement }, true);
  assert.equal(input.snapshot().pointerX, 100);
});

test('the most recently used device steers the paddle', () => {
  const { input, window, surface } = setup();

  surface.dispatchEvent(pointerEvent('pointermove', 300));
  assert.equal(input.snapshot().pointerX, 400);

  press(window, { code: 'ArrowLeft' });
  assert.deepEqual(input.snapshot(), { horizontalAxis: -1, pointerX: null, opponentAxis: 0, opponentPointerX: null });
  release(window, { code: 'ArrowLeft' });

  // A move without horizontal travel, such as a vertical nudge, keeps the keyboard in charge.
  surface.dispatchEvent(pointerEvent('pointermove', 300));
  assert.equal(input.snapshot().pointerX, null);

  surface.dispatchEvent(pointerEvent('pointermove', 450));
  assert.equal(input.snapshot().pointerX, 700);
});

test('key auto-repeat does not take steering back from a moving pointer', () => {
  const { input, window, surface } = setup();

  press(window, { code: 'ArrowRight' });
  surface.dispatchEvent(pointerEvent('pointermove', 200));
  press(window, { code: 'ArrowRight', repeat: true });

  assert.equal(input.snapshot().pointerX, 200);
});

test('a tap steers the paddle even without any movement', () => {
  const { input, window, surface } = setup();

  surface.dispatchEvent(pointerEvent('pointerdown', 150));
  assert.equal(input.snapshot().pointerX, 100);

  press(window, { code: 'KeyD' });
  surface.dispatchEvent(pointerEvent('pointerdown', 150));
  assert.equal(input.snapshot().pointerX, 100);
});

test('losing window focus releases held input and pauses', () => {
  const { input, window, surface, commands } = setup();

  press(window, { code: 'KeyA' });
  surface.dispatchEvent(pointerEvent('pointermove', 250));
  window.dispatchEvent(new Event('blur'));

  assert.deepEqual(input.snapshot(), { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null });
  assert.deepEqual(commands, [GAME_COMMAND.PAUSE]);
});

test('hiding the page pauses, showing it again does nothing', () => {
  const { document, commands } = setup();

  document.visibilityState = 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(commands, [GAME_COMMAND.PAUSE], 'paused as the page is hidden');

  document.visibilityState = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(commands, [GAME_COMMAND.PAUSE], 'nothing more when it comes back');
});

test('losing focus lets go of Player 2 keys too', () => {
  const { input, window } = setup();

  input.configure({ players: 2 });
  press(window, { code: 'KeyJ' });
  window.dispatchEvent(new Event('blur'));

  assert.equal(input.snapshot().opponentAxis, 0);
});

test('disconnect removes every listener', () => {
  const { input, window, surface, commands } = setup();

  input.disconnect();
  press(window, { code: 'KeyA' });
  press(window, { code: 'Space' });
  surface.dispatchEvent(pointerEvent('pointerdown', 300));
  window.dispatchEvent(new Event('blur'));

  assert.deepEqual(input.snapshot(), { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null });
  assert.deepEqual(commands, []);
});

test('with two players, each half of the board and its own keys steer a different paddle', () => {
  const { input, window, surface } = setup();

  input.configure({ players: 2 });

  // A finger on the top half takes the top paddle; another on the bottom half takes the bottom one.
  surface.dispatchEvent(pointerEvent('pointerdown', 150, { clientY: 100, pointerId: 7 }));
  surface.dispatchEvent(pointerEvent('pointerdown', 450, { clientY: 600, pointerId: 8 }));
  assert.deepEqual(input.snapshot(), { horizontalAxis: 0, pointerX: 700, opponentAxis: 0, opponentPointerX: 100 });

  // Each finger keeps its paddle even when it drifts across the middle.
  surface.dispatchEvent(pointerEvent('pointermove', 200, { clientY: 500, pointerId: 7 }));
  assert.equal(input.snapshot().opponentPointerX, 200);
  assert.equal(input.snapshot().pointerX, 700);

  // Player 2's keys move the top paddle; Player 1's keys still move the bottom one.
  press(window, { code: 'KeyJ' });
  press(window, { code: 'ArrowRight' });
  assert.deepEqual(input.snapshot(), { horizontalAxis: 1, pointerX: null, opponentAxis: -1, opponentPointerX: null });
  release(window, { code: 'KeyJ' });
  release(window, { code: 'ArrowRight' });
});

test('with one player, Player 2 keys and the top half do nothing special', () => {
  const { input, window, surface } = setup();

  press(window, { code: 'KeyJ' });
  surface.dispatchEvent(pointerEvent('pointerdown', 150, { clientY: 100 }));

  assert.deepEqual(input.snapshot(), { horizontalAxis: 0, pointerX: 100, opponentAxis: 0, opponentPointerX: null });
  release(window, { code: 'KeyJ' });
});

test('lifting a finger keeps the paddle where it was and frees the paddle for the next touch', () => {
  const { input, surface } = setup();

  input.configure({ players: 2 });
  surface.dispatchEvent(pointerEvent('pointerdown', 150, { clientY: 100, pointerId: 7 }));
  surface.dispatchEvent(pointerEvent('pointerup', 150, { clientY: 100, pointerId: 7 }));
  assert.equal(input.snapshot().opponentPointerX, 100);

  surface.dispatchEvent(pointerEvent('pointerdown', 350, { clientY: 100, pointerId: 9 }));
  assert.equal(input.snapshot().opponentPointerX, 500);
});

test('with two players, a mouse that let go of its paddle steers it no more by hovering', () => {
  const { input, surface } = setup();

  input.configure({ players: 2 });
  surface.dispatchEvent(pointerEvent('pointerdown', 150, { clientY: 100, pointerId: 1 }));
  surface.dispatchEvent(pointerEvent('pointerup', 150, { clientY: 100, pointerId: 1 }));
  surface.dispatchEvent(pointerEvent('pointermove', 450, { clientY: 100, pointerId: 1 }));

  assert.equal(input.snapshot().opponentPointerX, 100);
});

test('with two players a hovering mouse steers nothing, and clicking takes the half it clicks', () => {
  const { input, surface } = setup();

  input.configure({ players: 2 });
  // The mouse enters over the top half and hovers there without pressing.
  surface.dispatchEvent(pointerEvent('pointermove', 150, { clientY: 100, pointerId: 1 }));
  surface.dispatchEvent(pointerEvent('pointermove', 180, { clientY: 110, pointerId: 1 }));
  assert.deepEqual(input.snapshot(), { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null });

  // A click in Player 1's half steers Player 1's paddle, not the one it hovered over.
  surface.dispatchEvent(pointerEvent('pointerdown', 250, { clientY: 600, pointerId: 1 }));
  assert.equal(input.snapshot().pointerX, 300);
  assert.equal(input.snapshot().opponentPointerX, null);
});

test('switching back to one player releases the second paddle', () => {
  const { input, surface } = setup();

  input.configure({ players: 2 });
  surface.dispatchEvent(pointerEvent('pointerdown', 150, { clientY: 100, pointerId: 7 }));
  input.configure({ players: 1 });

  assert.equal(input.snapshot().opponentPointerX, null);
});

test('while a dialog is open the game takes no keys or touches, so Space cannot start a match behind it', () => {
  const { input, window, document, surface, commands } = setup();
  document.openDialog = { tagName: 'DIALOG' };

  const space = press(window, { code: 'Space', key: ' ' });
  press(window, { code: 'Escape', key: 'Escape' });
  press(window, { code: 'ArrowLeft', key: 'ArrowLeft' });
  surface.dispatchEvent(pointerEvent('pointerdown', 300));

  assert.deepEqual(commands, []);
  assert.equal(space.defaultPrevented, false, 'Space stays with the dialog');
  assert.deepEqual(input.snapshot(), { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null });

  // Once it closes, the same keys drive the game again.
  document.openDialog = null;
  press(window, { code: 'Space', key: ' ' });
  assert.deepEqual(commands, [GAME_COMMAND.PRIMARY]);
});

test('a key released while a dialog is open is still let go, so it cannot get stuck', () => {
  const { input, window, document } = setup();

  press(window, { code: 'KeyD', key: 'd' });
  document.openDialog = { tagName: 'DIALOG' };
  release(window, { code: 'KeyD', key: 'd' });

  assert.equal(input.snapshot().horizontalAxis, 0);
});

// The player's extra: nitro in Warp.

const touch = (type, clientX, clientY, extra = {}) => Object.assign(pointerEvent(type, clientX, { clientY }), { pointerType: 'touch', ...extra });

test('Up or W asks for the player\'s extra once, however long it is held, and the next snapshot tells of it once', () => {
  const { input, window } = setup();

  assert.equal('action' in input.snapshot(), false, 'nothing asked, nothing told');
  const down = press(window, { code: 'ArrowUp' });
  press(window, { code: 'ArrowUp', repeat: true });

  assert.equal(down.defaultPrevented, true, 'the page does not scroll under the game');
  assert.equal(input.snapshot().action, true);
  assert.equal(input.snapshot().action, undefined, 'once');

  press(window, { code: 'KeyW', key: 'ц' });
  assert.equal(input.snapshot().action, true);
  press(window, { code: 'ArrowUp', repeat: true });
  assert.equal(input.snapshot().action, undefined, 'a key still held asks for nothing more');
});

test('a swipe up asks for the extra: a finger that rises far enough, more than it moves sideways', () => {
  const { input, surface } = setup();
  const swiped = (moves) => {
    surface.dispatchEvent(touch('pointerdown', 300, 600));
    for (const [x, y] of moves) surface.dispatchEvent(touch('pointermove', x, y));
    surface.dispatchEvent(touch('pointerup', 300, 600));
    return input.snapshot().action === true;
  };

  assert.equal(swiped([[302, 590], [304, 560]]), true);
  assert.equal(swiped([[300, 560]]), true, 'straight up, with no sideways travel at all');
  assert.equal(swiped([[340, 590], [420, 580]]), false, 'steering along the rail asks for nothing');
  assert.equal(swiped([[300, 580]]), false, 'nor a short rise');
  assert.equal(swiped([[380, 560]]), false, 'nor a rise that is mostly sideways');
  assert.equal(swiped([[300, 640], [300, 615]]), false, 'a rise is measured from the lowest point of the stroke');
  assert.equal(swiped([[300, 640], [300, 600]]), true);
});

test('one swipe asks once; the next starts from where the last one ended', () => {
  const { input, surface } = setup();

  surface.dispatchEvent(touch('pointerdown', 300, 600));
  surface.dispatchEvent(touch('pointermove', 300, 560));
  surface.dispatchEvent(touch('pointermove', 300, 550));
  assert.equal(input.snapshot().action, true);
  assert.equal(input.snapshot().action, undefined);

  surface.dispatchEvent(touch('pointermove', 300, 510));
  assert.equal(input.snapshot().action, true, 'a second rise, a second ask');
  assert.notEqual(input.snapshot().pointerX, null, 'and the finger still steers');
});

test('a mouse asks with a click, not by moving up the board', () => {
  const { input, surface } = setup();
  const mouse = (type, x, y) => Object.assign(pointerEvent(type, x, { clientY: y }), { pointerType: 'mouse' });

  surface.dispatchEvent(mouse('pointermove', 300, 600));
  surface.dispatchEvent(mouse('pointermove', 300, 400));
  assert.equal(input.snapshot().action, undefined);

  surface.dispatchEvent(mouse('pointerdown', 300, 400));
  assert.equal(input.snapshot().action, true);
});

test('nothing asks while a dialog is open, or for the far paddle; and losing focus drops what was asked', () => {
  const { input, window, document, surface } = setup();

  document.openDialog = {};
  press(window, { code: 'ArrowUp' });
  surface.dispatchEvent(Object.assign(pointerEvent('pointerdown', 300), { pointerType: 'mouse' }));
  assert.equal(input.snapshot().action, undefined);
  document.openDialog = null;

  input.configure({ players: 2 });
  surface.dispatchEvent(Object.assign(pointerEvent('pointerdown', 300, { clientY: 100, pointerId: 2 }), { pointerType: 'mouse' }));
  assert.equal(input.snapshot().action, undefined, 'the top player has none');

  press(window, { code: 'ArrowUp' });
  window.dispatchEvent(new Event('blur'));
  assert.equal(input.snapshot().action, undefined);
});


test('E triggers the craft signature exactly once and preserves browser shortcuts', () => {
  const { input, window, commands } = setup();
  const first = press(window, { code: 'KeyE', key: 'e' });
  press(window, { code: 'KeyE', key: 'e', repeat: true });
  assert.equal(first.defaultPrevented, true);
  assert.deepEqual(commands, [GAME_COMMAND.ABILITY]);

  const modified = press(window, { code: 'KeyE', key: 'e', ctrlKey: true });
  assert.equal(modified.defaultPrevented, false);
  assert.deepEqual(commands, [GAME_COMMAND.ABILITY]);

  input.handleKeyDown({ code: 'KeyE', key: 'e', repeat: false,
    ctrlKey: false, metaKey: false, altKey: false,
    target: { tagName: 'BUTTON' }, preventDefault() {} });
  assert.deepEqual(commands, [GAME_COMMAND.ABILITY], 'focused controls keep their meaning');
});


test('Warp bridge hotkeys G/R/F fire once while W/N remain one-shot nitro inputs', () => {
  const { input, window, commands } = setup();

  for (const [key, command] of [
    ['KeyG', GAME_COMMAND.WARP_GUNS],
    ['KeyR', GAME_COMMAND.WARP_ROCKETS],
    ['KeyF', GAME_COMMAND.WARP_SHIELD],
  ]) {
    const event = press(window, { code: key });
    press(window, { code: key, repeat: true });
    assert.equal(event.defaultPrevented, true, key);
    assert.equal(commands.at(-1), command, key);
  }
  assert.deepEqual(commands, [GAME_COMMAND.WARP_GUNS, GAME_COMMAND.WARP_ROCKETS, GAME_COMMAND.WARP_SHIELD]);

  for (const key of ['KeyW', 'KeyN', 'ArrowUp']) {
    press(window, { code: key });
    assert.equal(input.snapshot().action, true, key);
  }

  press(window, { code: 'KeyF', ctrlKey: true });
  assert.equal(commands.length, 3, 'browser modifier shortcuts are preserved');
  input.handleKeyDown({
    code: 'KeyG', repeat: false, ctrlKey: false, metaKey: false, altKey: false,
    target: { tagName: 'INPUT' }, preventDefault() {},
  });
  assert.equal(commands.length, 3, 'text inputs do not fire weapons');
});

// A roll, in Warp.

/** The event, as if it came so many milliseconds after the page did. */
const timed = (event, at) => Object.defineProperty(event, 'timeStamp', { value: at });
const tapKey = (window, code, at) => {
  window.dispatchEvent(timed(keyEvent('keydown', { code }), at));
  window.dispatchEvent(timed(keyEvent('keyup', { code }), at + 40));
};

test('the same way steered twice in quick succession asks for a roll that way, once', () => {
  const { input, window } = setup();

  tapKey(window, 'KeyA', 1000);
  assert.equal(input.snapshot().roll, undefined);
  tapKey(window, 'ArrowLeft', 1180);
  assert.equal(input.snapshot().roll, -1);
  assert.equal(input.snapshot().roll, undefined, 'told once');
  tapKey(window, 'KeyA', 1300);
  assert.equal(input.snapshot().roll, undefined, 'a third tap begins again');

  tapKey(window, 'KeyD', 2000);
  tapKey(window, 'KeyD', 2600);
  assert.equal(input.snapshot().roll, undefined, 'too slow');
  tapKey(window, 'KeyA', 2700);
  assert.equal(input.snapshot().roll, undefined, 'nor one way and then the other');
});

test('a key rolls the way the craft is steered, or to the right; held, it asks once', () => {
  const { input, window } = setup();

  assert.ok(press(window, { code: 'KeyS' }).defaultPrevented);
  assert.equal(input.snapshot().roll, 1);
  press(window, { code: 'KeyS', repeat: true });
  assert.equal(input.snapshot().roll, undefined);
  press(window, { code: 'KeyA' });
  press(window, { code: 'ArrowDown' });
  assert.equal(input.snapshot().roll, -1);

  press(window, { code: 'ArrowDown' });
  window.dispatchEvent(new Event('blur'));
  assert.equal(input.snapshot().roll, undefined);
});

test('a flick down rolls the way the finger moves; a slow slide down, and the way back from a swipe up, do not', () => {
  const { input, surface } = setup();
  const stroke = (moves) => {
    for (const [index, [x, y, at]] of moves.entries()) surface.dispatchEvent(timed(touch(index === 0 ? 'pointerdown' : 'pointermove', x, y), at));
    surface.dispatchEvent(timed(touch('pointerup', 300, 600), moves.at(-1)[2] + 10));
    const { action, roll } = input.snapshot();
    return [action, roll];
  };

  assert.deepEqual(stroke([[300, 560, 1000], [290, 600, 1080]]), [undefined, -1]);
  assert.deepEqual(stroke([[300, 560, 3000], [306, 580, 3040], [310, 604, 3090]]), [undefined, 1]);
  assert.deepEqual(stroke([[300, 560, 5000], [300, 580, 5300], [300, 600, 5600]]), [undefined, undefined]);
  assert.deepEqual(stroke([[300, 560, 7000], [360, 596, 7080]]), [undefined, undefined], 'mostly sideways is steering');
  assert.deepEqual(stroke([[300, 600, 9000], [300, 560, 9060], [300, 600, 9160]]), [true, undefined], 'up, and back');
  assert.deepEqual(stroke([[300, 560, 11000], [300, 600, 11060], [300, 560, 11160]]), [undefined, 1], 'down, and back, lights no nitro');
});

// The Abyss: a hero who walks any way.

const pushed = ({ x, y }) => [x, y].map((value) => Math.round(value * 100) / 100);

function roaming() {
  const made = setup();
  made.input.configure({ players: 1, roam: true });
  return { ...made, move: () => pushed(made.input.snapshot().move) };
}

test('the hero walks by the arrows or W A S D, evenly across, and stops when they are let go', () => {
  const { window, move } = roaming();
  assert.deepEqual(move(), [0, 0]);

  assert.equal(press(window, { code: 'KeyW', key: 'ц' }).defaultPrevented, true);
  assert.deepEqual(move(), [0, -1]);
  press(window, { code: 'ArrowRight', key: 'ArrowRight' });
  assert.deepEqual(move(), [0.71, -0.71]);
  press(window, { code: 'KeyS', key: 's' });
  assert.deepEqual(move(), [1, 0], 'up and down at once is neither');

  for (const code of ['KeyW', 'ArrowRight', 'KeyS']) release(window, { code });
  assert.deepEqual(move(), [0, 0]);

  press(window, { code: 'KeyA' });
  window.dispatchEvent(new Event('blur'));
  assert.deepEqual(move(), [0, 0], 'and when the window is left');
});

test('a finger anywhere is a stick: the way it is pushed is the way the hero walks', () => {
  const { surface, window, move } = roaming();
  surface.dispatchEvent(pointerEvent('pointerdown', 200, { clientY: 300 }));
  assert.deepEqual(move(), [0, 0], 'touching alone moves nobody');

  window.dispatchEvent(pointerEvent('pointermove', 203, { clientY: 300 }));
  surface.dispatchEvent(pointerEvent('pointermove', 203, { clientY: 300 }));
  assert.deepEqual(move(), [0, 0], 'nor does a trembling thumb');

  surface.dispatchEvent(pointerEvent('pointermove', 212, { clientY: 300 }));
  const [slow] = move();
  assert.ok(slow > 0.4 && slow < 0.6);

  surface.dispatchEvent(pointerEvent('pointermove', 200, { clientY: 500 }));
  assert.deepEqual(move().map(Math.abs), [0, 1]);

  // The stick came along, so a short way back is a turn round.
  surface.dispatchEvent(pointerEvent('pointermove', 200, { clientY: 420 }));
  assert.ok(move()[1] < -0.9);

  surface.dispatchEvent(pointerEvent('pointermove', 400, { clientY: 300, pointerId: 2 }));
  surface.dispatchEvent(pointerEvent('pointerdown', 400, { clientY: 300, pointerId: 2 }));
  assert.ok(move()[1] < -0.9, 'another finger changes nothing');
});

test('the stick is let go with the finger, and does not come up under a dialog', () => {
  const { surface, window, document, move } = roaming();
  surface.dispatchEvent(pointerEvent('pointerdown', 200, { clientY: 300 }));
  surface.dispatchEvent(pointerEvent('pointermove', 260, { clientY: 300 }));
  assert.deepEqual(move(), [1, 0]);
  for (const target of [surface, window]) target.dispatchEvent(pointerEvent('pointerup', 260, { clientY: 300 }));
  assert.deepEqual(move(), [0, 0]);

  document.openDialog = {};
  surface.dispatchEvent(pointerEvent('pointerdown', 200, { clientY: 300 }));
  surface.dispatchEvent(pointerEvent('pointermove', 260, { clientY: 300 }));
  assert.deepEqual(move(), [0, 0]);
});

test('1, 2 and 3 take a card in the Abyss, once a press, and mean nothing elsewhere', () => {
  const { window, commands, input } = roaming();
  press(window, { code: 'Digit1', key: '1' });
  press(window, { code: 'Numpad3', key: '3' });
  press(window, { code: 'Digit2', key: '2', repeat: true });
  assert.deepEqual(commands, [GAME_COMMAND.CARD_1, GAME_COMMAND.CARD_3]);

  input.configure({ players: 1 });
  press(window, { code: 'Digit1', key: '1' });
  assert.equal(commands.length, 2);
  assert.equal(input.snapshot().move, undefined);
});
