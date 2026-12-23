import test from 'node:test';
import assert from 'node:assert/strict';

import { THEME } from '../src/adapters/canvas/theme.js';
import { drawWarp, viewOf } from '../src/adapters/canvas/warp.js';
import { drawCraftPortrait, drawHull, drawLamp } from '../src/adapters/canvas/warp-craft.js';
import { playWarpEvent } from '../src/adapters/canvas/warp-effects.js';
import { drawWarpHud } from '../src/adapters/canvas/warp-hud.js';
import { drawBackdropPicture, drawProp } from '../src/adapters/canvas/warp-props.js';
import { LOOKS } from '../src/adapters/canvas/warp-scenery.js';
import { Effects } from '../src/adapters/effects.js';
import { MOUNTS } from '../src/adapters/model/crafts.js';
import { WARP_CONFIG } from '../src/config.js';
import { WARP_COURSES } from '../src/courses.js';
import { createInitialState, GAME_PHASE } from '../src/domain/game.js';
import { buildCourse, raceState } from '../src/domain/warp.js';
import { callsNamed, createRecordingContext, FakeCanvas, fakeGlows } from './support/fake-canvas.js';

// The fight of the Warp game on the canvas, and the pictures of its craft and its world where
// there is a studio to take them.

const config = WARP_CONFIG;
const rules = config.warp;
const CRAFT_Y = config.height - config.paddle.inset - config.paddle.height / 2;
const CORE = THEME.side.player.core;

/** A studio that has every picture there is, and remembers what it was asked for. */
function developed() {
  const asked = [];
  const canvas = { width: 40, height: 60 };
  const shot = (scale, roll = 0) => ({ canvas, x: 20, y: 50, scale, roll });
  return {
    asked,
    scale: 1,
    opens: () => true,
    still(key, order) {
      const made = order();
      asked.push(made.kind ?? made.what);
      return shot(made.scale);
    },
    shot(sitter, sky, size, angles, roll = 0) {
      asked.push(`${sitter.kind} ${angles}`);
      return shot(1, roll);
    },
    sit(loadout, light, pose, scale, done) {
      asked.push(`portrait ${loadout.kind}`);
      this.finish = () => done({ ...shot(scale), canvas });
      return true;
    },
  };
}

function game(changes = {}, player = {}) {
  const race = changes.race ?? 0;
  return { ...createInitialState(config, 1), phase: GAME_PHASE.RUNNING, serveCountdown: 0, player: { x: 270, vx: 0, ...player }, warp: { ...raceState(config, race), z: 300, rivals: [], speed: rules.topSpeed, launched: true, ...changes } };
}
const course = (items, race = 0) => ({ ...buildCourse(config, race), hills: [], items: items.map((item, index) => ({ id: index + 1, x: 0, sway: 0, air: false, ...item })) });
const frame = (state, { now = 1000, still = false, studio = null } = {}) => {
  const ctx = createRecordingContext();
  drawWarp(ctx, state, config, now, { ...fakeGlows, studio }, still);
  return ctx;
};
const texts = (ctx) => callsNamed(ctx, 'fillText').map((call) => call.args[0]);
const used = (ctx, color) => ctx.calls.filter(({ name, brush }) => ['fill', 'fillRect'].includes(name) && String(brush.fillStyle).includes(color)).length;
// A tube of light at its brightest: its glow is the same color, thinned.
const lit = (ctx, color) => callsNamed(ctx, 'stroke').filter(({ brush }) => brush.strokeStyle === color && brush.globalAlpha === 1).length;
const lined = (ctx, color) => ctx.calls.filter(({ name, brush }) => name === 'stroke' && String(brush.strokeStyle).includes(color)).length;

test('chips hang along the lane as gold coins, and are gone once flown past', () => {
  const ahead = frame(game({ course: course([{ kind: 'chip', z: 312 }, { kind: 'chip', z: 360 }]) }));
  const passed = frame(game({ course: course([{ kind: 'chip', z: 299 }]) }));

  assert.ok(used(ahead, 'rgb(253, 230, 138)') >= 1);
  assert.equal(used(passed, 'rgb(253, 230, 138)'), 0);
});

test('a repair, a turret, the shaft and the gate to hyperspace are each drawn, with a studio and without', () => {
  const items = [{ kind: 'repair', z: 312 }, { kind: 'turret', z: 330, x: 1.14 }, { kind: 'turret', z: 340, x: -1.14 }, { kind: 'vent', z: 335 }, { kind: 'hyper', z: 318, x: 0.6 }];
  const plain = frame(game({ course: course(items), downed: [3], strikes: [{ turret: 2, x: 0.2, in: 0.2 }], aimTurret: 2, wear: 10 }));

  assert.ok(used(plain, 'rgb(74, 222, 128)') >= 2, 'the repair\'s cross');
  assert.ok(used(plain, '#39405a') === 1 && used(plain, '#1b1420') === 1, 'a turret and a wreck of one');
  assert.ok(texts(plain).includes('HYPER'));
  assert.ok(texts(plain).includes('ON TARGET'));
  assert.ok(texts(frame(game({ course: course(items) }, { x: 90 }))).includes('CORE SHAFT'));

  const studio = developed();
  frame(game({ course: course(items), downed: [3] }), { studio });
  for (const kind of ['repair', 'turret', 'turret-wreck']) assert.ok(studio.asked.includes(kind), kind);
});

test('what is on the lane is pictured where there is a studio: mines, rocks, haulers, crates and cells', () => {
  const items = ['mine', 'debris', 'debris', 'cargo', 'crate', 'cell'].map((kind, at) => ({ kind, z: 312 + at * 6 }));
  const studio = developed();
  frame(game({ course: course(items), traps: [{ id: 9, z: 330, x: 0.4 }] }), { studio });

  for (const kind of ['mine', 'rock-a', 'rock-b', 'hauler', 'crate', 'cell']) assert.ok(studio.asked.includes(kind), kind);
});

test('a turret\'s shot closes a ring where it will land, and its bolt is seen over the last of the way', () => {
  const items = [{ kind: 'turret', z: 340, x: 1.14 }];
  const struck = (left) => frame(game({ course: course(items), strikes: [{ turret: 1, x: 0.3, in: left }] }));
  const ring = (ctx) => callsNamed(ctx, 'ellipse').filter(({ brush }) => String(brush.strokeStyle).startsWith('rgba(248, 113, 113')).map((call) => call.args[2]);

  assert.ok(Math.max(...ring(struck(0.8))) > Math.max(...ring(struck(0.1))));
  assert.equal(lined(struck(0.8), 'rgb(254, 202, 202)'), 0);
  assert.equal(lined(struck(0.1), 'rgb(254, 202, 202)'), 1);
  assert.doesNotThrow(() => frame(game({ course: course([]), strikes: [{ turret: 5, x: 0.3, in: 0.1 }] })));
});

test('a lock is told in brackets that close; a rocket on its way in words, the last of which is when to roll', () => {
  const course1 = 1;
  const hunting = (changes) => frame(game({ race: course1, rivals: [{ ...raceState(config, course1).rivals[0], z: 275 }], ...changes }));
  const locked = hunting({ hunter: 1, hunt: 0.5 });
  const rocket = (z, changes = {}) => hunting({ hostiles: [{ id: 1, z, x: 0.4, pilot: 0, left: 3 }], ...changes });

  assert.ok(texts(locked).includes('LOCKED ON YOU'));
  assert.ok(texts(rocket(270)).includes('INCOMING!'));
  assert.ok(texts(rocket(294)).includes('ROLL!'));
  assert.ok(!texts(rocket(294, { roll: 0.3 })).includes('ROLL!'), 'not once it has');
  assert.ok(!texts(hunting({})).some((text) => /LOCK|INCOMING/.test(text)));
  assert.ok(used(rocket(296), '#4b5068') >= 1, 'and seen once it is near');
  // No warning blinks as fast as three times a second.
  const lit = Array.from({ length: 50 }, (_, at) => lined(frame(game({ race: 1, hostiles: [{ id: 1, z: 270, x: 0, pilot: 0, left: 3 }] }), { now: at * 20 }), `rgba(${THEME.red}, 0.9)`) > 0);
  assert.ok(lit.filter((on, at) => at > 0 && on !== lit[at - 1]).length <= 4);
});

test('a mine the player has dropped lies on the lane in their own amber', () => {
  const ctx = frame(game({ course: course([]), traps: [{ id: 4, z: 312, x: -0.3 }] }));
  assert.equal(used(ctx, '#1a1208'), 1);
});

test('hyperspace hides the course, and opens and closes rather than cuts; the craft is still there', () => {
  const inside = frame(game({ hyper: rules.hyperSeconds / 2 }));
  const opening = frame(game({ hyper: rules.hyperSeconds - 0.05 }));
  const rays = (ctx) => callsNamed(ctx, 'lineTo').filter(({ brush }) => String(brush.strokeStyle).startsWith('rgba(199, 210, 254')).length;

  assert.ok(rays(inside) > 60);
  assert.ok(inside.calls.length < opening.calls.length, 'nothing of the course is drawn under it');
  assert.ok(callsNamed(opening, 'fillRect').some(({ brush }) => brush.globalAlpha > 0 && brush.globalAlpha < 0.6));
  assert.ok(callsNamed(inside, 'fill').some(({ brush }) => brush.fillStyle === CORE));
  const [a, b] = [900, 2400].map((now) => JSON.stringify(callsNamed(frame(game({ hyper: 0.7 }), { now, still: true }), 'lineTo').slice(0, 40).map((call) => call.args)));
  assert.equal(a, b, 'and with motion reduced it stands still');
});

test('a trench has walls of its own, and every lane its cells, lit under the craft', () => {
  const [from] = WARP_COURSES[1].trench;
  const walls = (z) => used(frame(game({ race: 1, z })), 'rgba(3, 5, 14, 0.75)') + lined(frame(game({ race: 1, z })), 'rgba(3, 5, 14, 0.6)');
  assert.ok(walls(from + 100) > walls(from - 500));

  WARP_COURSES.forEach((written, race) => {
    const { edge } = LOOKS[written.theme];
    const ctx = frame(game({ race }), { still: true });
    assert.ok(lined(ctx, `rgba(${edge}, 0.`) > 4, `${written.name}: its mesh`);
    assert.ok(used(ctx, `rgba(${edge}, 0.`) + used(ctx, `rgba(${THEME.side.player.rgb}, 0.`) > 2, `${written.name}: lit cells`);
  });
});

test('a rolling craft goes all the way round, and one nearly gone trails smoke', () => {
  const turns = (roll) => callsNamed(frame(game({ course: course([]), roll })), 'rotate').map((call) => Math.abs(call.args[0]));
  assert.ok(Math.max(...turns(rules.rollSeconds / 2)) > 3);
  assert.ok(Math.max(...turns(0)) < 1);

  const smoke = (hull) => callsNamed(frame(game({ course: course([]), hull })), 'fill').filter(({ brush }) => /51, 48, 62|251, 146, 60, 0\.[34]/.test(String(brush.fillStyle))).length;
  assert.equal(smoke(rules.loadout.hull), 0);
  assert.ok(smoke(10) >= 6);
});

test('with a studio a craft is its picture, with its light where a paddle\'s core would be', () => {
  for (const [bank, kind] of /** @type {const} */ ([[0, 'jet'], [2.9, 'heavy'], [0.2, 'saucer']])) {
    const studio = developed();
    const ctx = createRecordingContext();
    const style = /** @type {const} */ ({ kind, angles: 'near', paint: '34, 211, 238', decal: 'none', glow: '34, 211, 238', cockpit: CORE, x: 100, y: 200, scale: 1.45, bank, yaw: 0.2, pitch: 0.1, flame: 1.1, nitro: true, rockets: 1, now: 1300, glows: { ...fakeGlows, studio }, world: { key: 'sunset', light: /** @type {never} */ ({}) } });
    drawHull(ctx, style);

    assert.deepEqual(studio.asked, [`${kind} near`, ...MOUNTS[kind].engines.map(() => 'plume')]);
    assert.equal(callsNamed(ctx, 'drawImage').filter((call) => call.args[0].width === 40 && call.args.length === 5).length, 1);
    assert.equal(lit(ctx, CORE), 1, kind);

    const lamp = createRecordingContext();
    drawLamp(lamp, style);
    assert.equal(lit(lamp, CORE), 1, 'and it can be lit again alone');
    assert.equal(callsNamed(lamp, 'drawImage').length, 0);
    assert.deepEqual(callsNamed(lamp, 'lineTo')[0].args, callsNamed(ctx, 'lineTo').at(-1).args);
  }
});

test('in the hangar the picture takes the drawing\'s place once it is taken', () => {
  const studio = developed();
  const canvas = new FakeCanvas();
  Object.assign(canvas, { width: 640, height: 320 });
  const shown = createRecordingContext();
  canvas.getContext = () => shown;

  drawCraftPortrait(canvas, { ...rules.loadout, shields: 1 }, studio);
  assert.deepEqual(studio.asked, ['portrait jet']);
  assert.equal(callsNamed(shown, 'drawImage').length, 0, 'an empty stand until then');
  assert.equal(callsNamed(shown, 'clearRect').length, 1);
  studio.finish();
  assert.equal(callsNamed(shown, 'drawImage').length, 1);
  assert.equal(lit(shown, CORE), 1);
});

test('skies and props are drawn from pictures, and say when there is none', () => {
  WARP_COURSES.forEach((written, race) => {
    const studio = developed();
    const ctx = frame(game({ race }), { studio });
    assert.ok(studio.asked.includes('sky'), written.name);
    assert.equal(studio.asked.includes('skyline'), !['tunnel', 'orbit'].includes(written.theme), written.name);
    assert.ok(callsNamed(ctx, 'drawImage').length > 5);
  });

  const look = LOOKS.sunset;
  const scene = { ctx: createRecordingContext(), look, theme: 'sunset', config, view: viewOf(game().warp, config), glows: fakeGlows, now: 0, still: true };
  const waiting = { ...scene, glows: { ...fakeGlows, studio: { scale: 1, opens: () => true, still: () => null } } };
  for (const nothing of [scene, waiting]) {
    assert.equal(drawProp(nothing, 'mine', 1, 1, 1), false);
    assert.equal(drawBackdropPicture(nothing, { horizon: 272, pad: 110, sway: 60, floor: 300, shift: 0 }), false);
    assert.equal(drawBackdropPicture({ ...nothing, theme: 'tunnel' }, { horizon: 272, pad: 110, sway: 60, floor: 300, shift: 0 }), false);
  }

  const turned = { ...scene, ctx: createRecordingContext(), glows: { ...fakeGlows, studio: developed() } };
  assert.equal(drawProp(turned, 'rock-a', 50, 60, 1, { turn: 0.5, mirror: true, paint: '1, 2, 3' }), true);
  assert.deepEqual(callsNamed(turned.ctx, 'scale')[0].args, [-1, 1]);
});

test('the display shows what is left of the hull, green, amber, then red, and the chips', () => {
  const hud = (changes) => {
    const ctx = createRecordingContext();
    drawWarpHud(new Proxy(ctx, { get: (target, name) => (name === 'measureText' ? () => ({ width: 14 }) : target[name]), set: (target, name, value) => Reflect.set(target, name, value) }), game(changes), config, 0);
    return ctx;
  };
  const cells = (ctx, rgb) => callsNamed(ctx, 'fillRect').filter(({ args, brush }) => brush.fillStyle === `rgba(${rgb}, 0.96)` && args[2] > 0).length;

  assert.equal(cells(hud({}), '74, 222, 128'), 10);
  assert.equal(cells(hud({ hull: rules.loadout.hull * 0.5 }), THEME.amber), 5);
  assert.equal(cells(hud({ hull: rules.loadout.hull * 0.2 }), THEME.red), 2);
  assert.ok(texts(hud({ chips: 17 })).includes('17'));
  assert.ok(!texts(hud({ chips: 0 })).includes('0'));
});

test('every blow of the fight leaves its mark on the board', () => {
  const state = game({ race: 1 });
  const play = (event) => {
    const effects = new Effects({ random: () => 0.5 });
    assert.equal(playWarpEvent(effects, { z: 300, x: 0, points: 80, ...event }, { config, state, random: () => 0.5 }), true, event.type);
    return effects;
  };
  const said = (event) => play(event).labels.map((label) => label.text);

  assert.deepEqual(said({ type: 'redline', level: 1 }), ['REDLINE!']);
  assert.deepEqual(said({ type: 'redline', level: 3 }), ['REDLINE ×3!']);
  assert.deepEqual(said({ type: 'hostile-launch', pilot: 0 }), [`${WARP_COURSES[1].pilots[0].name.toUpperCase()} FIRED AT YOU!`]);
  assert.deepEqual(said({ type: 'dodge', by: 'roll' }), ['SENT BACK! +80']);
  assert.deepEqual(said({ type: 'dodge', by: 'swerve', points: 0 }), []);
  assert.deepEqual(said({ type: 'deflect' }), ['DEFLECTED! +80']);
  assert.deepEqual(said({ type: 'turret-down' }), ['TURRET DOWN +80']);
  assert.deepEqual(said({ type: 'vent', grade: 'miss', points: 0 }), ['SHAFT MISSED']);
  assert.ok(said({ type: 'vent', grade: 'perfect', points: 200 }).includes('DIRECT HIT!'));
  assert.ok(said({ type: 'wreck' }).includes('WRECKED!'));
  assert.deepEqual(said({ type: 'hyper', points: 60 }), ['HYPERSPACE! +60']);
  assert.deepEqual(said({ type: 'chip', run: 6, whole: true }), ['FULL RUN! +80']);
  assert.deepEqual(said({ type: 'chip', run: 2, whole: false }), []);
  assert.deepEqual(said({ type: 'trap' }), ['MINE AWAY!']);
  assert.deepEqual(said({ type: 'ammo', kind: 'repair' }), ['HULL REPAIRED']);
  assert.deepEqual(said({ type: 'takedown', pilot: 0, by: 'mine' }), [`${WARP_COURSES[1].pilots[0].name.toUpperCase()} MINED! +80`]);
  assert.ok(play({ type: 'hull-hit', by: 'rocket', left: 40 }).shakeAmount > play({ type: 'hull-hit', by: 'bolt', left: 40 }).shakeAmount);
  assert.ok(play({ type: 'roll', way: 1 }).rings.length === 1);
  assert.ok(play({ type: 'strike-miss' }).particles.length > 0);
  assert.ok(play({ type: 'hyper-exit' }).rings.length === 1);
  for (const type of ['hunted', 'turret-fire']) assert.equal(play({ type, pilot: 0 }).labels.length, 0);
  assert.ok(viewOf(state.warp, config).craftY === CRAFT_Y);
});

test('the next course has its pictures taken while a race is flown, so it is there when its own begins', () => {
  const length = WARP_COURSES[0].length;
  /** The keys of what a frame asks the studio for. */
  const asked = (race, z) => {
    const studio = developed();
    const keys = [];
    const { still } = studio;
    studio.still = (key, order) => {
      keys.push(key);
      return still.call(studio, key, order);
    };
    frame(game({ race, z }), { studio });
    return keys;
  };
  const skies = (keys) => keys.filter((key) => key.startsWith('sky ')).map((key) => key.split(' ')[1]);

  assert.deepEqual(skies(asked(0, 0)), [WARP_COURSES[0].theme], 'its own first');
  const later = asked(0, length * 0.6);
  assert.deepEqual(skies(later), [WARP_COURSES[0].theme, WARP_COURSES[1].theme]);
  // What was asked for is what the race then shows: nothing is taken twice.
  const start = asked(1, 0);
  assert.ok(skies(start).length === 1 && later.includes(start.find((key) => key.startsWith('sky '))));
  const beside = start.filter((key) => /^(arch|cliff|cliff-low|mast) /.test(key));
  assert.ok(beside.length > 3 && beside.every((key) => later.includes(key)));
  const last = WARP_COURSES.length - 1;
  assert.deepEqual(skies(asked(last, WARP_COURSES[last].length * 0.9)), [WARP_COURSES[last].theme], 'and after the last there is none');
});
