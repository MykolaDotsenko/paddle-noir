import test from 'node:test';
import assert from 'node:assert/strict';

import { portraitOf } from '../src/adapters/canvas/abyss-beings.js';
import { BEINGS, FINDS, GILT, WORLDS } from '../src/adapters/canvas/abyss-style.js';
import { DEPTHS, depthMesh } from '../src/adapters/model/depths.js';
import { GROUND_SPAN, GROUND_STRIPS, paintGround, stripTop } from '../src/adapters/model/ground.js';
import { URGENCY } from '../src/adapters/model/studio.js';
import { develop } from '../src/adapters/model/worker.js';
import { SPECIES } from '../src/application/den.js';
import { ABYSS_FLOORS } from '../src/depths.js';
import { edgeAlpha, studio, survey } from './support/pictures.js';

// The pictures of the Abyss game: solid models of the hero, of all that lives down there and of
// what stands about, and the ground of each floor.

const rgb = (text) => text.split(',').map(Number);
const picture = (kind, { paint, glow }, { kit = 0, turn = 0, scale = 1, light = WORLDS.tokens.light } = {}) => {
  const { raise, yaw, span } = DEPTHS[kind];
  return develop({ what: 'figure', kind, kit, livery: { paint: rgb(paint), glow: rgb(glow), decal: 'none', span }, light, pose: { raise, yaw: yaw + turn }, scale });
};
const whitest = ({ data }) => {
  let most = 0;
  for (let at = 0; at < data.length; at += 4) if (data[at + 3] > 200) most = Math.max(most, Math.min(data[at], data[at + 1], data[at + 2]));
  return most;
};
const LOOKS = {
  ...BEINGS,
  ...Object.fromEntries(Object.values(WORLDS).flatMap(({ posts }) => posts).map(({ model, ...look }) => [model, look])),
  ...Object.fromEntries(Object.values(FINDS).filter(({ model }) => model).map(({ model, ...look }) => [model, look])),
  cabinet: { paint: '70, 50, 140', glow: '130, 230, 255' },
  hatch: { paint: '90, 90, 100', glow: '120, 230, 255' },
};

test('everything down there is a whole solid, pictured in full, and never the white kept for the ball', () => {
  for (const kind of Object.keys(DEPTHS)) {
    assert.ok(LOOKS[kind], `${kind} is used somewhere`);
    const mesh = depthMesh(kind, 0);
    const shot = picture(kind, LOOKS[kind]);
    const { share } = survey(shot);

    assert.ok(mesh.positions.length > 150 && mesh.positions.every(Number.isFinite), kind);
    assert.ok(share > 0.1 && share < 0.98, `${kind} fills ${share} of its picture`);
    assert.ok(edgeAlpha(shot) < 60, `${kind} is not cut off`);
    assert.ok(whitest(shot) <= 250, kind);
  }
});

test('all that walks has a step to each side, and the Collector opens its mouth', () => {
  const shape = (kind, kit) => [...depthMesh(kind, kit).positions].map((value) => value.toFixed(2)).join();
  for (const [kind, { walks }] of Object.entries(BEINGS)) {
    if (walks) assert.equal(new Set([0, 1, 2].map((kit) => shape(kind, kit))).size, 3, kind);
  }
  assert.notEqual(shape('collector', 0), shape('collector', 1));
  assert.notEqual(shape('cabinet', 0), shape('hatch', 1));
});

test('a creature that evolves looks it, and a gilded one shines', () => {
  for (const species of SPECIES) {
    const stages = [1, 2, 3].map((stage) => depthMesh(species, portraitOf(species, stage, false).kit).positions.length);
    assert.equal(new Set(stages).size, 3, `${species} ${stages}`);
  }
  assert.equal(portraitOf('gloop', 1, true).paint, GILT);
});

test('each floor has its own ground, dark enough to see everything on it, and laid end to end without a seam', () => {
  const seen = new Set();

  for (const { look } of ABYSS_FLOORS) {
    const ground = paintGround(look, 0.25);
    const { share, mean } = survey(ground);
    const side = GROUND_SPAN * 0.25;
    assert.deepEqual([ground.width, ground.height, share], [side, side, 1]);
    assert.ok(Math.max(...mean) < 110, `${look} ${mean}`);
    assert.ok(whitest(ground) <= 250);
    seen.add(mean.map(Math.round).join());

    // Across the seam it changes no more than from one line to the next within it.
    const at = (x, y) => ground.data[(y * side + x) * 4] + ground.data[(y * side + x) * 4 + 1] + ground.data[(y * side + x) * 4 + 2];
    const step = (from, to) => { let sum = 0; for (let y = 0; y < side; y += 1) sum += Math.abs(at(from, y) - at(to, y)); return sum / side; };
    const usual = Math.max(...Array.from({ length: side - 1 }, (_, x) => step(x, x + 1)));
    assert.ok(step(side - 1, 0) <= usual * 1.05 + 1, `${look}: ${step(side - 1, 0)} at the seam, ${usual} at most elsewhere`);
  }

  assert.equal(seen.size, ABYSS_FLOORS.length);
});

test('strip by strip the ground is the same as painted whole', () => {
  const scale = 0.33;
  const whole = paintGround('tokens', scale);
  let rows = 0;
  for (let strip = 0; strip < GROUND_STRIPS; strip += 1) {
    const { width, height, data } = paintGround('tokens', scale, strip);
    assert.equal(stripTop(whole.width, strip), rows);
    // But for the grain that keeps it from banding.
    assert.ok(data.every((value, index) => Math.abs(value - whole.data[rows * width * 4 + index]) <= 1), `strip ${strip}`);
    rows += height;
  }
  assert.equal(rows, whole.height);
});

test('a portrait somebody is looking at goes ahead of the ground and of every figure', () => {
  const { made, worker, develops } = studio();
  const { paint, glow } = BEINGS.gloop;
  const strip = (index) => made.still(`ground ${index}`, () => ({ what: 'ground', look: 'tokens', scale: 0.1, strip: index }), URGENCY.soon);
  for (let index = 0; index < GROUND_STRIPS; index += 1) strip(index);
  made.figure({ kind: 'gloop', paint, glow }, WORLDS.tokens, 1, 0);
  made.still('portrait', () => ({ what: 'blast', seed: 1, scale: 0.1 }), URGENCY.now);
  develops(1);
  assert.equal(worker.orders.at(-1).what, 'blast');
});

test('a board that becomes coarser shows the pictures it has until there are new ones', () => {
  const { made, develops } = studio();
  const { paint, glow } = BEINGS.gloop;
  const gloop = () => made.figure({ kind: 'gloop', paint, glow }, WORLDS.tokens, 1, 0);
  made.scale = 1.5;
  gloop();
  develops(40);
  assert.equal(gloop().scale, 1.5);
  made.scale = 1;
  assert.equal(gloop().scale, 1.5, 'the crowd does not turn into balls for a moment');
  develops(40);
  assert.equal(gloop().scale, 1);
});

test('the studio pictures the crowd from every side, and has the ground before anything else', () => {
  const { made, worker, develops } = studio();
  const world = WORLDS.tokens;
  const { paint, glow } = BEINGS.gloop;
  assert.equal(made.figure({ kind: 'gloop', paint, glow }, world, 1, 2), null);
  made.still('sky', () => ({ what: 'blast', seed: 1, scale: 1 }));
  made.still('ground', () => ({ what: 'ground', look: 'tokens', scale: 1 }), URGENCY.soon);
  develops(2);
  assert.ok(worker.orders.some(({ what }) => what === 'ground') || made.still('ground', () => ({})), 'it did not wait for the sky');
  develops(60);
  assert.ok(Math.abs(made.figure({ kind: 'gloop', paint, glow }, world, 1, 2).roll - 2) < 0.3);

  // Many kinds at once are all kept.
  const kinds = SPECIES.flatMap((kind) => [0, 1, 2].map((kit) => ({ kind, kit, paint: BEINGS[kind].paint, glow: BEINGS[kind].glow })));
  for (const figure of kinds) made.figure(figure, world, 1, 0);
  develops(900);
  assert.ok(kinds.every((figure) => made.figure(figure, world, 1, 0)));
});
