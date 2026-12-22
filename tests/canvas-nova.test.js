import test from 'node:test';
import assert from 'node:assert/strict';

import { drawBlasts, drawNova } from '../src/adapters/canvas/nova.js';
import { drawBeams, drawDust, drawLoot, drawModuleSign, drawOffer, drawShots } from '../src/adapters/canvas/nova-fire.js';
import { drawEnemies, drawShip, lightLamp, prepareFleet } from '../src/adapters/canvas/nova-fleet.js';
import { drawBossBar, drawModules, drawMultiplier, drawRollGauge, MULTIPLIER_SHOWN } from '../src/adapters/canvas/nova-hud.js';
import { drawSky, drawStars, hash, skyOf, skyPicture } from '../src/adapters/canvas/nova-sky.js';
import { NovaView } from '../src/adapters/canvas/nova-view.js';
import { DUST_RGB, ENEMY_RGB, LOOT_STYLE, MODULE_STYLE, STEEL_RGB, THEME } from '../src/adapters/canvas/theme.js';
import { Effects } from '../src/adapters/effects.js';
import { GAME_CONFIG, NOVA_CONFIG } from '../src/config.js';
import { LOOT_SHARES, MODULE_KINDS, shipY } from '../src/domain/nova.js';
import { createInitialState, GAME_PHASE } from '../src/domain/game.js';
import { callsNamed, createRecordingContext, fakeGlows } from './support/fake-canvas.js';
import { bolt, enemy, SHIP_Y, shotAt } from './support/nova-space.js';

// The Nova game on the canvas: what is drawn, where, and in which colors, with pictures from the
// studio and without.

const config = NOVA_CONFIG;
const RULES = config.nova;
const WORLD = skyOf(0).world;
const NO_GLINTS = new Map();

/** Glows with a studio that has every picture at once, and remembers what it was asked for. */
function withStudio() {
  const asked = [];
  const shot = (roll) => ({ canvas: { width: 40, height: 30, picture: true }, x: 20, y: 15, scale: 2, roll });
  const kept = new Map();
  return {
    asked,
    glows: {
      ...fakeGlows,
      studio: {
        scale: 1,
        figure: (figure, world, size, turn = 0) => {
          asked.push({ ...figure, size, turn });
          return shot(0);
        },
        still: (key, order) => {
          asked.push({ key, order: order() });
          if (!kept.has(key)) kept.set(key, { ...shot(0), key });
          return kept.get(key);
        },
      },
    },
  };
}

function game(space = {}, rest = {}) {
  const state = { ...createInitialState(config, 1), phase: GAME_PHASE.RUNNING, player: { x: 250, vx: 0 } };
  return { ...state, ...rest, nova: { ...state.nova, offer: null, time: 2, ...space } };
}

const draw = (painter) => {
  const ctx = createRecordingContext();
  painter(ctx);
  assert.equal(callsNamed(ctx, 'save').length, callsNamed(ctx, 'restore').length, 'the brush is left as it was');
  return ctx;
};
const painted = (ctx) => ctx.calls.filter(({ name }) => ['fill', 'stroke', 'fillRect', 'fillText'].includes(name));
const colors = (ctx) => painted(ctx).map(({ brush }) => `${brush.fillStyle} ${brush.strokeStyle}`).join(' ');
const texts = (ctx) => callsNamed(ctx, 'fillText').map((call) => call.args[0]);
const pictures = (ctx) => callsNamed(ctx, 'drawImage').filter((call) => call.args[0].picture);

test('the view leans with the ship, shifts the sky, and rushes from one sector to the next', () => {
  const view = new NovaView();
  const right = { ...game(), player: { x: 480, vx: 460 } };
  for (let frame = 0; frame < 60; frame += 1) view.update(right, 1 / 60, config, false);

  assert.ok(view.lean > 0.3 && view.lean < 0.5);
  assert.ok(view.drift > 0.5);
  assert.ok(view.rush < 0.01 && view.travel > 0.9 && view.climb > 0);

  const between = new NovaView();
  const next = game({ sector: 1, offer: { y: 0, kinds: ['rails', 'aegis', 'tractor'] } });
  for (let frame = 0; frame < 60; frame += 1) between.update(next, 1 / 60, config, false);
  assert.ok(between.rush > 0.8);
  assert.deepEqual([between.sector, between.before], [1, 0]);
  assert.ok(between.travel > view.travel * 3, 'the stars fly by');

  const still = new NovaView();
  for (let frame = 0; frame < 60; frame += 1) still.update(next, 1 / 60, config, true);
  assert.equal(still.rush, 0, 'not with reduced motion');
});

test('space is a painted sky, over its own colors until it is there; the one before fades out under it', () => {
  const view = new NovaView();
  const skies = (ctx) => callsNamed(ctx, 'drawImage').filter((call) => call.args[0].layer?.startsWith('nova sky'));
  const plain = draw((ctx) => drawSky(ctx, game().nova, config, fakeGlows, view));
  assert.equal(callsNamed(plain, 'fillRect').length, 1);
  assert.equal(skies(plain).length, 0);

  const { glows, asked } = withStudio();
  glows.studio.scale = 1.5;
  const first = draw((ctx) => drawSky(ctx, game().nova, config, glows, view));
  assert.equal(asked[0].order.kind, skyOf(0).kind);
  assert.ok(skies(first)[0].brush.globalAlpha < 0.1, 'it comes up, it does not jump in');
  for (let frame = 0; frame < 40; frame += 1) draw((ctx) => drawSky(ctx, game().nova, config, glows, view));

  view.drift = 0.123;
  const there = draw((ctx) => drawSky(ctx, game().nova, config, glows, view));
  const [{ args: [copy, left, top, wide] }] = skies(there);
  assert.equal(callsNamed(there, 'fillRect').length, 0, 'nothing is painted under what covers it');
  assert.equal(wide * 1.5, copy.width, 'a copy the size of the board, a pixel to a pixel');
  assert.ok([left, top].every((at) => Math.abs(at * 1.5 - Math.round(at * 1.5)) < 1e-9));
  assert.ok(left < 0 && left + wide > config.width && top < 0, 'past every edge of it');

  view.update(game({ sector: 1 }), 0.1, config, false);
  const fading = skies(draw((ctx) => drawSky(ctx, game({ sector: 1 }).nova, config, glows, view)));
  assert.equal(new Set(fading.map((call) => call.args[0].layer)).size, 2, 'each with its own copy');
  assert.ok(fading[1].brush.globalAlpha < 1);

  asked.length = 0;
  draw((ctx) => drawSky(ctx, game({ bossSent: true }).nova, config, glows, view));
  assert.ok(asked.some(({ order }) => order.kind === skyOf(1).kind), 'the next is painted while the boss is fought');
  assert.equal(skyPicture(null, 0), null);
  assert.equal(new Set([0, 1, 2, 3, 4].map((sector) => skyOf(sector).kind)).size, 5);
});

test('stars go by with the ship\'s flight, the nearer the faster, and turn to streaks between sectors', () => {
  const stars = (view) => callsNamed(draw((ctx) => drawStars(ctx, game().nova, config, view)), 'fillRect');
  const view = new NovaView();
  const still = stars(view);
  view.travel = 1;
  const later = stars(view);
  const moved = still.map((star, index) => (later[index].args[1] - star.args[1] + config.height + 160) % (config.height + 160));

  assert.ok(moved[0] < moved.at(-1), 'a far star drifts less than a near one');
  assert.deepEqual(stars(view).map((call) => call.args), later.map((call) => call.args), 'the same frame every time: no flicker');
  view.rush = 1;
  assert.ok(stars(view).at(-1).args[3] > later.at(-1).args[3] * 10);

  const values = Array.from({ length: 400 }, (_, index) => hash(index, 3));
  assert.equal(hash(5, 9), hash(5, 9));
  assert.notEqual(hash(5, 9), hash(9, 5));
  assert.ok(values.every((value) => value >= 0 && value < 1) && Math.min(...values) < 0.05 && Math.max(...values) > 0.95);
});

const KINDS = /** @type {const} */ (['rock', 'pebble', 'crystal', 'pod', 'meteor', 'drone', 'dart', 'gunship', 'lancer', 'turret', 'boss']);

test('every enemy is shown by its picture where it is, or by an outline in its color while there is none', () => {
  for (const kind of KINDS) {
    const state = game({ enemies: [enemy(kind, { x: 120, y: 340, vx: 60 })] });
    const { glows, asked } = withStudio();
    const seen = draw((ctx) => drawEnemies(ctx, state.nova, config, 1000, glows, WORLD, NO_GLINTS));
    assert.equal(pictures(seen).length, 1, kind);
    assert.ok(callsNamed(seen, 'translate').some((call) => call.args[0] === 120 && call.args[1] === 340), kind);
    assert.equal(asked.length, 1);

    const plain = draw((ctx) => drawEnemies(ctx, state.nova, config, 1000, fakeGlows, WORLD, NO_GLINTS));
    assert.ok(colors(plain).includes(ENEMY_RGB[kind]), kind);
    assert.ok(callsNamed(plain, 'lineTo').length >= 3, kind);
  }
});

test('ships lean into their way, rocks spin smoothly between their pictures, a dart points where it dives', () => {
  const turnOf = (placed) => {
    const { glows, asked } = withStudio();
    const ctx = draw((context) => drawEnemies(context, game({ enemies: [placed] }).nova, config, 0, glows, WORLD, NO_GLINTS));
    const turns = callsNamed(ctx, 'rotate').map((call) => call.args[0]);
    return { asked: asked[0].turn, board: turns[0] };
  };

  assert.ok(turnOf(enemy('drone', { vx: 100 })).asked > 0.1 && turnOf(enemy('drone', { vx: -100 })).asked < -0.1);
  assert.equal(turnOf(enemy('drone', { vx: 5000 })).asked, turnOf(enemy('drone', { vx: 9000 })).asked, 'no farther than its pictures go');
  assert.deepEqual(turnOf(enemy('rock', { angle: 0.4 })), { asked: 0.4, board: 0.4 }, 'the board makes up for what the nearest picture is off by');
  assert.equal(turnOf(enemy('dart', { angle: 0.3 })).board, -0.3);
  assert.ok(Math.abs(turnOf(enemy('boss', { vx: 9999 })).asked) < 0.3);
});

test('what was just hit glints; what is tough shows what it has left', () => {
  const { glows } = withStudio();
  const hurt = enemy('gunship', { id: 7, hp: 3, maxHp: 7 });
  const seen = (space, glints) => draw((ctx) => drawEnemies(ctx, game(space).nova, config, 0, glows, WORLD, glints));

  assert.equal(pictures(seen({ enemies: [hurt] }, NO_GLINTS)).length, 1);
  const lit = pictures(seen({ enemies: [hurt] }, new Map([[7, 0.6]])));
  assert.equal(lit.length, 2);
  assert.deepEqual([lit[1].brush.globalAlpha, lit[1].brush.globalCompositeOperation], [0.6, 'lighter']);

  const [track, left] = callsNamed(seen({ enemies: [hurt] }, NO_GLINTS), 'fillRect');
  assert.ok(Math.abs(left.args[2] / (track.args[2] - 2) - 3 / 7) < 1e-9);
  assert.equal(callsNamed(seen({ enemies: [{ ...hurt, hp: 7 }] }, NO_GLINTS), 'fillRect').length, 0);
});

test('the pictures of a sector are asked for before anything of it comes in', () => {
  const { glows, asked } = withStudio();
  prepareFleet(glows, WORLD, config, 3);
  const models = asked.map((figure) => figure.kind);

  assert.ok(['meteor', 'lancer', 'warden', 'turret'].every((kind) => models.includes(kind)));
  assert.equal(new Set(models).size, models.length);
  prepareFleet({ ...glows, studio: null }, WORLD, config, 3);
  prepareFleet(glows, WORLD, config, 99);
  assert.equal(asked.length, models.length);
});

test('the ship\'s shots have each their look; the enemies\' fire is all one, and nothing is drawn over the ship\'s row', () => {
  const shots = [
    bolt(100, 500),
    bolt(200, 500, { id: 3, kind: 'spread', vx: 300 }),
    bolt(250, 420, { id: 5, kind: 'parried', vx: 40 }),
    bolt(300, 400, { id: 4, kind: 'fireball', radius: 22 }),
    bolt(400, 400, { id: 6, kind: 'seeker', vx: 100, vy: -400 }),
  ];
  const ctx = draw((context) => drawShots(context, game({ shots, fire: [shotAt(50, 300)] }).nova, 0, fakeGlows, SHIP_Y));
  const layers = callsNamed(ctx, 'drawImage').map((call) => call.args[0].layer).filter(Boolean);

  assert.equal(layers.filter((layer) => layer.startsWith('bolt ')).length, 3);
  assert.equal(new Set(layers.filter((layer) => layer.startsWith('bolt '))).size, 3, 'each in its color');
  assert.equal(layers.filter((layer) => layer.startsWith('flame ')).length, 2, 'the fireball and the missile burn');
  const danger = callsNamed(ctx, 'drawImage').at(-1);
  assert.equal(danger.args[0].layer, 'danger');
  assert.ok(Math.abs(danger.args[1] + danger.args[3] / 2 - 50) < 1e-9);
  assert.doesNotMatch(JSON.stringify(ctx.calls), /255, ?255, ?255|#fff\b|#ffffff/i, 'nothing the white kept for the ball');

  const wing = draw((context) => drawShots(context, game({ shots: [bolt(210, SHIP_Y - 2)] }).nova, 0, fakeGlows, SHIP_Y));
  assert.equal(callsNamed(wing, 'drawImage').length, 0, 'where the ship\'s lamp is looked for');
});

test('a beam shows where it will be before it burns, and a dart the way it will dive', () => {
  const beam = (changes) => draw((ctx) => drawBeams(ctx, game({ beams: [{ id: 1, host: 2, dx: 0, x: 200, y: 140, half: 13, aim: 0, hold: 0.3, ...changes }] }).nova, config, 0, fakeGlows, false));
  const early = callsNamed(beam({ aim: 1 }), 'fillRect');
  const late = callsNamed(beam({ aim: 0.1 }), 'fillRect');

  assert.equal(early.length, 3, 'the column, and a line to each side of it');
  assert.ok(late[2].args[0] - late[1].args[0] < early[2].args[0] - early[1].args[0], 'which close in on it');
  assert.ok(callsNamed(beam({}), 'drawImage').some((call) => call.args[0].layer === 'beam'));

  const aiming = (stage) => callsNamed(draw((ctx) => drawBeams(ctx, game({ enemies: [enemy('dart', { stage, fireIn: 0.4, angle: 0.2 })] }).nova, config, 0, fakeGlows, true)), 'stroke').length;
  assert.deepEqual([aiming(0), aiming(1), aiming(2)], [0, 1, 0]);
});

test('fireballs run through their frames over their light, and are only light without a studio', () => {
  const blast = (life) => ({ x: 100, y: 200, size: 40, turn: 1, life, maxLife: 1 });
  const { glows } = withStudio();
  const frame = (life) => pictures(draw((ctx) => drawBlasts(ctx, [blast(life)], glows)))[0].args.slice(1, 3).join();

  assert.equal(new Set([1, 0.8, 0.6, 0.4, 0.2, 0.01].map(frame)).size, 6);
  assert.equal(callsNamed(draw((ctx) => drawBlasts(ctx, [blast(0.9)], fakeGlows)), 'drawImage').length, 1);
  assert.equal(callsNamed(draw((ctx) => drawBlasts(ctx, [blast(0.1)], fakeGlows)), 'drawImage').length, 0);
});

test('stardust twinkles where it is, gold', () => {
  const dust = [{ id: 1, x: 80, y: 90, vx: 0, vy: 100 }, { id: 2, x: 180, y: 190, vx: 300, vy: 600 }];
  const ctx = draw((context) => drawDust(context, game({ dust }).nova, 0, fakeGlows));

  assert.deepEqual(callsNamed(ctx, 'translate').map((call) => call.args), [[80, 90], [180, 190]]);
  assert.ok(callsNamed(ctx, 'drawImage').every((call) => call.args[0].glow === DUST_RGB));
  assert.equal(draw((context) => drawDust(context, game().nova, 0, fakeGlows)).calls.length, 0);
});

test('a falling bonus is a capsule in its color with its sign; every bonus has its own', () => {
  const ctx = draw((context) => drawLoot(context, game({ loot: [{ id: 1, kind: 'shield', x: 140, y: 420 }] }).nova, 0, fakeGlows));

  assert.deepEqual(texts(ctx), [LOOT_STYLE.shield.glyph]);
  assert.deepEqual(callsNamed(ctx, 'translate')[0].args, [140, 420]);
  assert.deepEqual(Object.keys(LOOT_STYLE).sort(), LOOT_SHARES.map(([kind]) => kind).sort());
  assert.equal(new Set(Object.values(LOOT_STYLE).map((style) => style.label)).size, 4);
});

test('the modules on offer stand one to a third of the court, and the one the ship is under stands out', () => {
  const offer = { y: 300, kinds: ['cannons', 'rails', 'aegis'] };
  const at = (x) => draw((ctx) => drawOffer(ctx, game({ offer }).nova, config, x, fakeGlows));
  const ctx = at(420);

  assert.deepEqual(texts(ctx).filter((text) => offer.kinds.some((kind) => MODULE_STYLE[kind].label === text)), offer.kinds.map((kind) => MODULE_STYLE[kind].label));
  assert.ok(offer.kinds.every((kind) => texts(ctx).includes(MODULE_STYLE[kind].note)));
  const ways = (context) => callsNamed(context, 'fillRect').filter((call) => call.args[3] === config.height - offer.y).map((call) => Math.round(call.args[0]));
  assert.deepEqual([ways(at(60)), ways(at(250)), ways(ctx)], [[0], [167], [333]]);
  assert.equal(draw((context) => drawOffer(context, game().nova, config, 250, fakeGlows)).calls.length, 0);
});

test('every module has a sign of its own, a name and a word on what it does', () => {
  const signs = MODULE_KINDS.map((kind) => JSON.stringify(draw((ctx) => drawModuleSign(ctx, kind, 0, 0, 10)).calls.map(({ name, args }) => [name, args])));

  assert.equal(new Set(signs).size, MODULE_KINDS.length);
  assert.ok(MODULE_KINDS.every((kind) => MODULE_STYLE[kind].label && MODULE_STYLE[kind].note));

  const has = draw((ctx) => drawModules(ctx, game({ modules: { ...game().nova.modules, cannons: 2, aegis: 1 } }).nova, config));
  assert.equal(callsNamed(has, 'fillRect').length, 3, 'a mark for each level');
  assert.equal(draw((ctx) => drawModules(ctx, game().nova, config)).calls.length, 0);
});

test('the ship is drawn where the paddle would be, and its lamp in the paddle\'s core color on the paddle\'s line', () => {
  const at = { x: 250, y: shipY(config) };
  const view = { lean: 0.2, rush: 0, still: false };
  const { glows, asked } = withStudio();
  const modules = { ...game().nova.modules, cannons: 2, seekers: 1, wingmen: 2 };
  const seen = draw((ctx) => drawShip(ctx, game({ modules }), at, config, 0, glows, WORLD, view));

  assert.equal(pictures(seen).length, 3, 'with a wingman to each side');
  assert.deepEqual([asked.at(-1).kind, asked.at(-1).kit, asked.at(-1).turn], ['ship', 6, 0.2]);

  const plain = draw((ctx) => drawShip(ctx, game(), at, config, 0, fakeGlows, WORLD, view));
  assert.ok(callsNamed(plain, 'stroke').some((call) => call.brush.strokeStyle === THEME.side.player.body), 'an outline without a studio');

  const lamp = draw((ctx) => lightLamp(ctx, 250, at.y));
  const [lit] = callsNamed(lamp, 'fill');
  assert.deepEqual([lit.brush.fillStyle, lit.brush.globalAlpha], [THEME.side.player.core, 1], 'so a test can find it in the pixels, as it finds a paddle');
});

test('the ship rolls right over, blinks just after a hit unless motion is reduced, and is faint as a phantom', () => {
  const at = { x: 250, y: SHIP_Y };
  const ship = (space, now = 0, still = false) => {
    const { glows, asked } = withStudio();
    const ctx = draw((context) => drawShip(context, game(space), at, config, now, glows, WORLD, { lean: 0, rush: 0, still }));
    return { ctx, turn: asked.at(-1).turn, alpha: pictures(ctx)[0].brush.globalAlpha };
  };

  assert.ok(Math.abs(ship({ roll: RULES.rollSeconds / 2, rollWay: -1 }).turn + Math.PI) < 1e-9, 'halfway it is on its back');
  assert.ok(ship({ roll: RULES.rollSeconds / 2 }).ctx.calls.some((call) => call.name === 'arc'), 'and stirs the air');
  assert.notEqual(ship({ invulnerable: 1 }, 0).alpha, ship({ invulnerable: 1 }, 90).alpha);
  assert.equal(ship({ invulnerable: 1 }, 0, true).alpha, ship({ invulnerable: 1 }, 90, true).alpha);
  assert.ok(ship({ cloak: 2 }).alpha < 0.5);
  assert.ok(callsNamed(ship({ shield: 1 }).ctx, 'drawImage').some((call) => call.args[0].layer === 'nova shield'));
});

test('the boss\'s health stands across the top with its name and a notch for each pattern, steel while it is armored', () => {
  const bar = (enemies, sector = 4) => draw((ctx) => drawBossBar(ctx, game({ sector, enemies }).nova, config));

  assert.equal(bar([enemy('drone')]).calls.length, 0);
  const bare = bar([enemy('boss', { hp: 40, maxHp: 160 })]);
  assert.deepEqual(texts(bare), ['DREADNOUGHT']);
  assert.equal(callsNamed(bare, 'fillRect').length, 3, 'four patterns');
  assert.ok(colors(bare).includes(ENEMY_RGB.boss));

  const armored = bar([enemy('boss', { hp: 40, maxHp: 160 }), enemy('turret')]);
  assert.match(texts(armored)[0], /TURRETS/);
  assert.ok(colors(armored).includes(STEEL_RGB));
  assert.deepEqual(texts(bar([enemy('boss', { hp: 40, maxHp: 160 })], 0)), ['GOLIATH']);
});

test('the multiplier shows from two, with how near the next is under it, gold at its highest', () => {
  const shown = (chain) => draw((ctx) => drawMultiplier(ctx, game({ chain }).nova, config, 0));
  const step = RULES.chainStep;

  assert.equal(MULTIPLIER_SHOWN, 2);
  assert.deepEqual(texts(shown(step - 1)), []);
  assert.deepEqual(texts(shown(step)), ['×2']);
  assert.ok(colors(shown(step * 10)).includes(DUST_RGB));
  assert.ok(!colors(shown(step)).includes(DUST_RGB));
  assert.equal(draw((ctx) => drawMultiplier(ctx, game({ chain: 99 }).nova, GAME_CONFIG, 0)).calls.length, 0);
});

test('an arc under the ship closes until it can roll again', () => {
  const arc = (rollIn) => callsNamed(draw((ctx) => drawRollGauge(ctx, game({ rollIn }).nova, config, 250, SHIP_Y)), 'arc')[1].args;
  const spread = (rollIn) => arc(rollIn)[4] - arc(rollIn)[3];

  assert.ok(spread(0) > spread(1) && spread(1) > spread(2));
});

test('a whole frame, busy as it gets, with a studio and without', () => {
  const space = {
    sector: 4, bossSent: true, chain: 30, shield: 1, roll: 0.2, cloak: 0,
    enemies: KINDS.map((kind, index) => enemy(kind, { id: index + 1, x: 40 + index * 40 })),
    shots: [bolt(100, 400)], fire: [shotAt(200, 200)], dust: [{ id: 1, x: 10, y: 10, vx: 0, vy: 1 }], loot: [{ id: 2, kind: 'life', x: 20, y: 30 }],
    beams: [{ id: 3, host: 9, dx: 0, x: 200, y: 140, half: 13, aim: 0.5, hold: 0.3 }],
  };

  for (const glows of [fakeGlows, withStudio().glows]) {
    const effects = new Effects({ random: () => 0.5 });
    effects.blast({ x: 100, y: 100, size: 30 });
    const frame = () => draw((ctx) => drawNova(ctx, game(space), config, 100, { glows, effects, view: new NovaView() }));
    const isLamp = (call) => call.brush.fillStyle === THEME.side.player.core;
    const lamp = frame();

    assert.equal(callsNamed(lamp, 'fill').filter(isLamp).length, 1);
    assert.doesNotMatch(JSON.stringify(lamp.calls), /rgba?\(255, ?255, ?255|#fff\b|#ffffff/i);
    effects.hidePaddle('player');
    assert.equal(callsNamed(frame(), 'fill').filter(isLamp).length, 0, 'a ship that is gone is not drawn');
  }
});
