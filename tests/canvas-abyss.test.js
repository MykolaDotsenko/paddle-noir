import test from 'node:test';
import assert from 'node:assert/strict';

import { drawAbyss } from '../src/adapters/canvas/abyss.js';
import { drawSign } from '../src/adapters/canvas/abyss-signs.js';
import { GILT, HERO_RGB, SIGN_RGB, THREAT_RGB, WORLDS } from '../src/adapters/canvas/abyss-style.js';
import { BANNER_SECONDS, DepthView, EYE_LINE, MARGIN, placeAt } from '../src/adapters/canvas/abyss-view.js';
import { CanvasRenderer } from '../src/adapters/canvas-renderer.js';
import { Effects } from '../src/adapters/effects.js';
import { SPECIES } from '../src/application/den.js';
import { ABYSS_CONFIG } from '../src/config.js';
import { ARM_KINDS, GIFT_KINDS } from '../src/domain/abyss.js';
import { createInitialState, GAME_PHASE, startGame } from '../src/domain/game.js';
import { find, foe, friendOf, glint } from './support/abyss-depths.js';
import { callsNamed, createFrameScheduler, createRecordingContext, createRendererWindow, FakeCanvas, fakeGlows } from './support/fake-canvas.js';

// The Abyss game on the canvas: where the board looks, what is drawn on a floor, and the display.

const config = ABYSS_CONFIG;
const started = startGame(createInitialState(config, 3), config);

/** A studio that has every picture at once, and remembers what it was asked for. */
function withStudio() {
  const asked = [];
  return {
    asked,
    glows: {
      ...fakeGlows,
      studio: {
        scale: 1,
        figure: (figure, world, size, turn = 0) => { asked.push({ ...figure, size, turn }); return { canvas: { width: 40, height: 30, picture: figure.kind }, x: 20, y: 25, scale: 2, roll: 0 }; },
        still: (key, order) => { asked.push({ key, order: order() }); return { canvas: { width: 480, height: 480, picture: key }, x: 0, y: 0, scale: 1, roll: 0 }; },
      },
    },
  };
}

const game = (changes = {}, hero = {}, phase = GAME_PHASE.RUNNING) => ({ ...started, phase, serveCountdown: 0, abyss: { ...started.abyss, posts: [], cabinets: [], ...changes, hero: { ...started.abyss.hero, ...hero } } });

function draw(state, { glows = fakeGlows, now = 1000, reducedMotion = false, view = new DepthView(), effects = new Effects({ random: () => 0.5, reducedMotion }) } = {}) {
  const ctx = createRecordingContext();
  view.update(state, config, 0, 1);
  drawAbyss(ctx, state, config, now, { glows, effects, view });
  assert.equal(callsNamed(ctx, 'save').length, callsNamed(ctx, 'restore').length, 'the brush is left as it was');
  for (const { name, brush, args } of ctx.calls) {
    if (!['fill', 'fillRect', 'fillText', 'stroke'].includes(name)) continue;
    for (const color of [brush.fillStyle, brush.strokeStyle].filter((value) => typeof value === 'string')) {
      const [r, g, b] = (color.match(/[\d.]+/g) ?? [0]).map(Number);
      assert.ok(!(r > 250 && g > 250 && b > 250), `${color} is the ball's`);
    }
    assert.ok(args.filter((value) => typeof value === 'number').every(Number.isFinite), `${name} ${args}`);
  }
  return ctx;
}
const texts = (ctx) => callsNamed(ctx, 'fillText').map((call) => call.args[0]);
const fills = (ctx) => ctx.calls.filter(({ name }) => name === 'fill' || name === 'fillRect').map(({ brush }) => brush.fillStyle);
const near = ({ x, y }, dx = 60, dy = 0) => ({ x: x + dx, y: y + dy, px: x + dx, py: y + dy });
const at = started.abyss.hero;

// Where the board looks.

test('the board follows the hero, and stops a little past the walls', () => {
  const view = new DepthView();
  view.update(game(), config, 0, 1);
  assert.deepEqual([at.x - view.x, at.y - view.y], [config.width / 2, config.height * EYE_LINE]);

  view.update(game({}, { x: 12, y: 12, px: 12, py: 12 }), config, 0, 1);
  assert.deepEqual([view.x, view.y], [-MARGIN, -MARGIN]);
  const { width, height } = config.abyss.floors[0];
  view.update(game({}, { x: width, y: height, px: width, py: height }), config, 0, 1);
  assert.deepEqual([view.x + config.width, view.y + config.height], [width + MARGIN, height + MARGIN]);

  view.update(game({}, { x: 500.34, px: 500.34 }), config, 0, 2);
  assert.equal((view.x * 2) % 1, 0, 'by whole pixels, so the ground does not shimmer');
  assert.deepEqual(placeAt({ x: 10, px: 0, y: 4, py: 0 }, 0.5), { x: 5, y: 2 });
});

test('a floor is announced as it is entered, and the banner goes by itself', () => {
  const view = new DepthView();
  view.note([{ type: 'match-start' }], config);
  assert.equal(view.banner.title, config.abyss.floors[0].name);
  view.note([{ type: 'floor', floor: 1, name: 'The Cable Roots', whisper: 'The walls hum. Something down here still pays rent.' }], config);
  view.update(game(), config, 1, 1);
  const shown = texts(draw(game({ floor: 1 }), { view }));
  assert.ok(shown.includes('THE CABLE ROOTS') && shown.includes('FLOOR 2'));
  view.update(game(), config, BANNER_SECONDS, 1);
  assert.equal(view.banner, null);
});

// What stands on the floor.

test('everybody is drawn from the back to the front, and what is out of sight not at all', () => {
  const { glows } = withStudio();
  const foes = [foe('gloop', near(at, 40, 90)), foe('wardstone', near(at, 40, -90)), foe('skitter', near(at, 0, -640))];
  const ctx = draw(game({ foes, time: 1 }), { glows });
  const drawn = callsNamed(ctx, 'drawImage').map((call) => call.args[0].picture).filter((name) => ['gloop', 'wardstone', 'skitter', 'hero'].includes(name));
  assert.deepEqual(drawn, ['wardstone', 'hero', 'gloop']);
});

test('every creature is drawn in all it does, with pictures or without', () => {
  for (const reducedMotion of [false, true]) {
    for (const { glows } of [withStudio(), { glows: fakeGlows }]) {
      const kinds = [...SPECIES, 'collector'];
      const foes = kinds.flatMap((kind, index) => [
        foe(kind, { ...near(at, 20 * index - 80, 120), stage: 1, chill: 1, hp: 5, maxHp: 50, age: 3 }),
        foe(kind, { ...near(at, 20 * index - 80, -120), elite: true, r: 40, hp: 9, maxHp: 90, age: 0.1 }),
        foe(kind, { ...near(at, 20 * index - 80, 200), gilded: true, small: true, r: 8, actIn: 0.2 }),
      ]);
      for (const stage of [1, 2, 3]) {
        const friends = SPECIES.map((species, index) => friendOf(species, { ...near(at, index * 20 - 70, 50), px: at.x, stage, gilded: index % 2 === 0, lunge: 0.5 }));
        const ctx = draw(game({ foes, friends }, { shield: 1, safe: 0.3, moving: true, walked: 40, hp: 30 }), { glows, reducedMotion });
        assert.ok(ctx.calls.length > 200);
      }
    }
  }
});

test('a champion wears its own color, and any other\'s picture until its own is there', () => {
  const { glows, asked } = withStudio();
  const plain = glows.studio.figure;
  const [champion] = [foe('skitter', { ...near(at), elite: true, r: 25 })];
  draw(game({ foes: [champion] }), { glows });
  const looks = asked.filter(({ kind, turn }) => kind === 'skitter' && turn !== Math.PI);
  assert.equal(new Set(looks.map(({ paint }) => paint)).size, 1);

  glows.studio.figure = (figure, world, size, turn) => (plain(figure, world, size, turn), size > 2 || figure.paint === looks[0].paint ? null : plain(figure, world, size, turn));
  const ctx = draw(game({ foes: [champion] }), { glows });
  assert.ok(callsNamed(ctx, 'drawImage').some((call) => call.args[0].picture === 'skitter' && call.args[3] > 40), 'made larger');
});

test('a hit shows on whoever took it', () => {
  const { glows } = withStudio();
  const effects = new Effects({ random: () => 0.5 });
  const hurt = foe('gloop', near(at));
  effects.glint(hurt.id, 0.8);
  const ctx = draw(game({ foes: [hurt] }), { glows, effects });
  assert.equal(callsNamed(ctx, 'drawImage').filter((call) => call.args[0].picture === 'gloop').length, 2);
});

test('posts, machines, the hatch, pools and omens are where they stand', () => {
  for (const floor of [0, 1, 2, 3]) {
    for (const { glows } of [withStudio(), { glows: fakeGlows }]) {
      const world = WORLDS[config.abyss.floors[floor].look];
      const hero = { x: 60, y: 60, px: 60, py: 60 };
      const posts = [0, 1, 2, 3, -1].map((look, index) => ({ x: 90 + index * 50, y: 200, r: 30, look }));
      const ctx = draw(game({
        floor, posts, time: 20, hatch: { x: 200, y: 100, open: floor < 3 }, cabinets: [{ x: 100, y: 120, lit: 0.5, holds: 'bomb' }, { x: 200, y: 160, lit: 1, holds: 'heart' }, { x: 260, y: 160, lit: 0, holds: 'heart' }],
        puddles: [{ id: 2, x: 100, y: 90, r: 40, life: 0.4, power: 1 }], omens: [{ id: 4, x: 140, y: 90, r: 60, left: 0.3, total: 1, power: 9 }],
      }, hero), { glows });
      assert.ok(callsNamed(ctx, 'strokeRect').some(({ brush }) => String(brush.strokeStyle).includes(world.trim)), 'its walls lit in its own color');
      assert.ok(fills(ctx).includes(`rgba(${THREAT_RGB}, 0.34)`), 'where something comes down shows how soon');
    }
  }
});

test('in the far corner the dark covers what the lamp does not reach', () => {
  const { width, height } = config.abyss.floors[0];
  assert.ok(callsNamed(draw(game({}, { x: width - 20, y: height - 20, px: width - 20, py: height - 20 })), 'fillRect').length > 5);
});

test('lights that add up are held below the white of the ball, over the whole board', () => {
  const view = new DepthView();
  const held = callsNamed(draw(game(), { view }), 'fillRect').filter(({ brush }) => brush.globalCompositeOperation === 'darken');
  assert.deepEqual(held.map(({ args }) => args), [[view.x, view.y, config.width, config.height]]);
});

test('the pictures of the next floor are asked for once this one\'s are there', () => {
  const { glows, asked } = withStudio();
  const grounds = () => asked.filter(({ key }) => key?.startsWith('ground')).map(({ order }) => order.look);
  draw(game({ time: 3 }), { glows });
  assert.deepEqual([...new Set(grounds())], ['tokens']);
  draw(game({ time: 20 }), { glows });
  assert.deepEqual([...new Set(grounds())].sort(), ['roots', 'tokens']);
});

test('the ground is painted once: a coarser board keeps it, a finer one has a finer one', () => {
  const { glows, asked } = withStudio();
  const scales = () => [...new Set(asked.filter(({ key, order }) => key?.startsWith('ground') && 'strip' in order).map(({ order }) => order.scale))];
  glows.studio.scale = 1;
  draw(game({ time: 3 }), { glows });
  glows.studio.scale = 0.7;
  draw(game({ time: 3 }), { glows });
  assert.deepEqual(scales(), [1]);
  glows.studio.scale = 1.3;
  draw(game({ time: 3 }), { glows });
  assert.deepEqual(scales(), [1, 1.3]);
});

// What flies and lies about.

test('shots, fires, drones, coins, glints and finds are all drawn', () => {
  const shots = ['spark', 'drone', 'friend', 'disc'].map((kind, index) => ({ id: index, kind, ...near(at, 20 * index), vx: 100, vy: 50, radius: 6, power: 1, life: 1, pierce: 0, hits: [] }));
  const finds = ['soul', 'chest', 'heart', 'lodestone', 'bomb'].flatMap((kind, index) => [false, true].map((gilded) => find(kind, { x: at.x + index * 30 - 60, y: at.y + 90, gilded, species: kind === 'soul' ? 'gloop' : null })));
  const state = game({ shots, finds, arms: { ember: 6, drones: 6 }, glints: [glint(at.x + 30, at.y), glint(at.x + 3000, at.y)], fire: [{ id: 1, ...near(at, -40), vx: 10, vy: 9, radius: 7, power: 5, life: 3 }] });
  for (const { glows } of [withStudio(), { glows: fakeGlows }]) {
    const images = callsNamed(draw(state, { glows }), 'drawImage').map((call) => call.args[0]);
    assert.equal(images.filter(({ layer }) => layer === 'abyss glint').length, 1, 'the one in sight');
    assert.equal(images.filter(({ layer }) => String(layer).startsWith('abyss streak')).length, 3);
    assert.ok(images.some(({ glow }) => glow === GILT));
  }
});

// The display.

test('the display tells the level, the kills, how long until the hatch and what the hero has', () => {
  const state = game({ level: 4, kills: 57, time: 30, arms: { spark: 2, frost: 6 }, gifts: { might: 3 } });
  const shown = texts(draw(state));
  assert.ok(shown.includes('LV 4') && shown.includes('57 ♥') && shown.includes('1:05'));
  assert.ok(texts(draw(game({ hatch: { x: at.x, y: at.y - 100, open: true } }))).includes('HATCH OPEN'));
  assert.deepEqual(texts(draw(game({}, {}, GAME_PHASE.READY))), [], 'nothing behind the title screen');
});

test('arrows at the edge point to what is out of sight and worth it', () => {
  const arrows = (changes) => callsNamed(draw(game(changes)), 'rotate').length;
  const far = { x: at.x + 550, y: at.y + 100 };
  assert.equal(arrows({ hatch: { ...far, open: false } }), 0);
  assert.equal(arrows({ hatch: { ...far, open: true } }), 1);
  assert.equal(arrows({ hatch: { x: at.x - 560, y: at.y - 600, open: true }, finds: [find('chest', far), find('soul', { ...far, species: 'gloop' }), find('heart', far)], cabinets: [{ ...far, lit: 0, holds: 'bomb' }, { ...far, lit: 1, holds: 'bomb' }] }), 4);
});

test('the Collector\'s health takes the clock\'s place, and little of the hero\'s own reddens the edges', () => {
  const boss = foe('collector', { ...near(at, 0, -200), hp: 500, maxHp: 1000 });
  const shown = texts(draw(game({ floor: 3, foes: [boss] })));
  assert.ok(shown.includes('THE COLLECTOR') && !shown.some((text) => /^\d:\d\d$/.test(text)));

  const edges = (hp, reducedMotion) => callsNamed(draw(game({}, { hp }), { reducedMotion }), 'createRadialGradient').length;
  assert.ok(edges(20) > edges(80));
  assert.ok(edges(20, true) > edges(80, true));
});

test('every arm and gift has a sign of its own', () => {
  const signs = [...ARM_KINDS, ...GIFT_KINDS, 'snack'].map((kind) => {
    const ctx = createRecordingContext();
    drawSign(ctx, kind, 20, 20, 10);
    assert.ok(ctx.calls.some(({ name }) => name === 'fill' || name === 'stroke'), kind);
    return ctx.calls.map(({ name, args }) => `${name}${args}`).join();
  });
  assert.equal(new Set(signs).size, signs.length);
  assert.ok([...ARM_KINDS, ...GIFT_KINDS].every((kind) => SIGN_RGB[kind]));
});

// Through the renderer.

test('a whole frame goes through the renderer: the floor, the hero and the words called out', () => {
  const canvas = new FakeCanvas({ clientWidth: 400 });
  const renderer = new CanvasRenderer({ canvas, window: createRendererWindow(), scheduler: createFrameScheduler(), config, preferences: { get: () => ({ jokes: false }) }, random: () => 0.5 });
  renderer.render(started, config);
  renderer.handle([{ type: 'match-start' }, { type: 'level', level: 2, x: at.x, y: at.y }], started, config);
  renderer.render(game({ level: 2 }), config);
  const ctx = canvas.contexts[0];
  assert.ok(callsNamed(ctx, 'fillText').some((call) => call.args[0] === 'LEVEL UP!'));
  assert.ok(callsNamed(ctx, 'fillText').some((call) => call.args[0] === 'THE LOST TOKENS'));
  assert.ok(ctx.calls.some(({ brush }) => String(brush.strokeStyle).includes(HERO_RGB)));
});

test('the den gets its portraits from the renderer, a creature not yet met all dark, and the cards their signs', () => {
  const renderer = new CanvasRenderer({ canvas: new FakeCanvas({ clientWidth: 400 }), window: createRendererWindow(), scheduler: createFrameScheduler(), config, preferences: { get: () => ({ jokes: false }) }, random: () => 0.5 });
  const gloop = { species: 'gloop', stage: 2, gilded: false, known: false };
  const canvas = new FakeCanvas();
  renderer.studio = { opens: () => true, still: () => null };
  assert.equal(renderer.creature(canvas, gloop), false, 'ask again');
  renderer.studio = { opens: () => false, still: () => null };
  assert.equal(renderer.creature(canvas, gloop), true, 'there will never be one');

  const orders = [];
  renderer.studio = { opens: () => true, still: (key, order) => { orders.push(order()); return { canvas: { width: 500, height: 400 } }; } };
  const [dark, lit] = [false, true].map((known) => { const own = new FakeCanvas(); renderer.creature(own, { ...gloop, known }); return own.calls.filter(({ name }) => name === 'fillRect').length; });
  assert.deepEqual([dark, lit], [1, 0]);
  assert.deepEqual([orders[0].kind, orders[0].kit], ['gloop', 4]);

  const sign = new FakeCanvas();
  renderer.sign(sign, 'arc');
  assert.ok(sign.calls.some(({ name }) => name === 'fill'));
});
