import test from 'node:test';
import assert from 'node:assert/strict';

import { drawHull, HANGAR_BUBBLES, roomFor } from '../src/adapters/canvas/warp-craft.js';
import { modelLight } from '../src/adapters/canvas/warp-lighting.js';
import { LOOKS } from '../src/adapters/canvas/warp-scenery.js';
import { numbered, renderAirframe } from '../src/adapters/model/airframe.js';
import { craftMesh, RAISE } from '../src/adapters/model/crafts.js';
import { ModelBuilder } from '../src/adapters/model/mesh.js';
import { PLUME_FRAMES } from '../src/adapters/model/plume.js';
import { frameOf, MATERIAL } from '../src/adapters/model/render.js';
import { develop } from '../src/adapters/model/worker.js';
import { callsNamed, createRecordingContext, fakeGlows } from './support/fake-canvas.js';
import { survey } from './support/pictures.js';

// How the craft of the Warp game are finished: lacquer, panels, numbers, a canopy with somebody
// under it, nozzles that glow, and the fire out of them.

const KINDS = /** @type {const} */ (['jet', 'dart', 'wing', 'heavy', 'saucer', 'cross', 'pod', 'stealth']);
const { light } = modelLight(LOOKS.sunset);
const CYAN = [34, 211, 238];
const liveryOf = (changes = {}) => ({ paint: CYAN, glow: CYAN, decal: 'none', span: 34, ...changes });
const pose = { raise: RAISE, roll: 0 };

/** A slab as large as a wing, or whatever else is built, as it is finished. */
function finished(build, { livery = {}, scale = 4, world = light, more = {} } = {}) {
  const model = new ModelBuilder({ fine: true });
  build(model);
  const mesh = { ...model.finish(), ...more };
  return renderAirframe({ mesh, livery: liveryOf(livery), light: world, pose, scale, ...frameOf(mesh, pose, scale) });
}
const slab = (material) => (model) => model.block(material, [0, 0, 0], [40, 2, 40]);
const differ = (one, other) => one.data.reduce((sum, value, at) => sum + (Math.abs(value - other.data[at]) > 12 ? 1 : 0), 0);

test('a number reads the right way round, and is nowhere but where it is painted', () => {
  // A one is a stroke down the right; a zero is hollow; an eight has a stroke across its middle.
  assert.equal(numbered('1', 0.5, 0.5, 20), 1);
  assert.equal(numbered('1', -0.4, 0.5, 20), 0);
  assert.equal(numbered('0', 0, 0, 20), 0);
  assert.equal(numbered('8', 0, 0, 20), 1);
  // A seven has its stroke at the top, none at the foot.
  assert.equal(numbered('7', 0.2, 1, 20), 1);
  assert.equal(numbered('7', -0.2, -1, 20), 0);
  assert.equal(numbered('42', 0, 4, 20), 0);
  assert.equal(numbered('42', 9, 0, 20), 0);
});

test('every craft has a number and a scheme of its own, and somebody to be seen through its canopy', () => {
  const digits = new Set();

  for (const kind of KINDS) {
    const { number, materials, heats } = craftMesh(kind, 0);
    digits.add(number.digits);
    assert.match(number.digits, /^\d\d$/);
    assert.ok(materials.includes(MATERIAL.CANOPY), `${kind} has a canopy`);
    assert.ok(materials.includes(MATERIAL.THROAT) && Math.max(...heats) === 1, `${kind} has fire in its engines`);
    assert.ok(Math.min(...heats) === 0, kind);
  }

  assert.equal(digits.size, KINDS.length);
});

test('a number, a second coat and a decal are each painted on', () => {
  const bare = finished(slab(MATERIAL.PAINT));
  const number = { digits: '88', at: [8, 0], high: 4 };

  assert.ok(differ(bare, finished(slab(MATERIAL.PAINT), { more: { number } })) > 200, 'its number');
  assert.ok(differ(bare, finished(slab(MATERIAL.PAINT), { more: { scheme: 'winged' } })) > 200, 'a band');
  assert.ok(differ(bare, finished(slab(MATERIAL.PAINT), { livery: { span: 24 }, more: { scheme: 'disc' } })) > 200, 'a ring');
  assert.ok(differ(bare, finished(slab(MATERIAL.PAINT), { livery: { decal: 'stripes' } })) > 200, 'stripes');
  assert.equal(differ(bare, finished(slab(MATERIAL.PAINT), { more: { scheme: 'plain' } })), 0);
});

test('a canopy is looked through: what is under it shows, darker than without it', () => {
  const under = (model) => model.block(MATERIAL.HAZARD, [0, 0, 0], [16, 2, 16]);
  const glass = (model) => model.loft(MATERIAL.CANOPY, [[-10, 9, 6, 1, 1], [10, 9, 6, 1, 1]], { around: 16 });
  const middle = ({ data, width, height }) => [...data.slice((Math.floor(height / 2) * width + Math.floor(width / 2)) * 4).slice(0, 3)];
  const open = middle(finished((model) => { under(model); model.block(MATERIAL.CANOPY, [0, -9, 0], [0.1, 0.1, 0.1]); }));
  const behind = middle(finished((model) => { under(model); glass(model); }));

  assert.ok(open[0] > open[2] + 20, 'yellow');
  assert.ok(behind[0] > behind[2], 'and still yellow through the glass');
  assert.ok(behind[0] < open[0], 'but smoked');
});

test('titanium is colored by the heat it has had, and a lamp lights the skin beside it', () => {
  const tube = (heat) => finished((model) => model.tube(MATERIAL.BARE, [0, 0, -8], [[0, 6], [16, 6]], { around: 20, heats: [heat, heat] }));
  const [cold, hot] = [survey(tube(0)).mean, survey(tube(1)).mean];
  assert.ok(hot[2] / hot[0] > cold[2] / cold[0] * 1.2, 'blue where it was hottest');

  const lit = (lamp) => finished((model) => { slab(MATERIAL.DARK)(model); model.block(lamp ? MATERIAL.GLOW : MATERIAL.DARK, [0, 1.4, 0], [4, 1, 12]); });
  assert.ok(differ(lit(true), lit(false)) > 1200);
});

test('a hangar\'s lamps are mirrored in the lacquer, and no light of any kind reaches the ball\'s white', () => {
  const dome = (model) => model.loft(MATERIAL.PAINT, [[-16, 12, 12, 8, 0], [16, 12, 12, 8, 0]], { around: 32 });
  const outside = finished(dome);
  const inside = finished(dome, { world: { ...light, lamps: 3 } });
  assert.ok(differ(outside, inside) > 200);

  for (const { data } of [outside, inside, develop({ what: 'plume', glow: [203, 213, 225], burning: true, scale: 1 })]) {
    for (let at = 0; at < data.length; at += 4) assert.ok(Math.min(data[at], data[at + 1], data[at + 2]) <= 250);
  }
});

test('the fire out of an engine is hottest at its root, gone at its end and at its sides, and flickers', () => {
  for (const burning of [false, true]) {
    const { data, width, height } = develop({ what: 'plume', glow: CYAN, burning, scale: 1 });
    const cell = width / PLUME_FRAMES;
    const seen = (frame, x, y) => data[(Math.floor(y * (height - 1)) * width + Math.floor((frame + x) * cell)) * 4 + 3];

    assert.ok(Number.isInteger(cell));
    assert.ok(seen(0, 0.5, 0.06) > 150, 'thick at its root');
    assert.ok(seen(0, 0.5, 1) < 12, 'gone at its end');

    for (let frame = 0; frame < PLUME_FRAMES; frame += 1) {
      for (const y of [0.05, 0.3, 0.7]) assert.ok(seen(frame, 0.001, y) < 12, 'and never cut off at its side');
    }

    const frames = new Set(Array.from({ length: PLUME_FRAMES }, (_, frame) => Array.from({ length: 40 }, (_, y) => seen(frame, 0.32, y / 40)).join()));
    assert.equal(frames.size, PLUME_FRAMES, 'no two frames alike');
  }
});

test('in the hangar a shield goes all the way round its craft, and all of it is in the picture', () => {
  const [across, up] = [45, 22];

  for (const kind of KINDS) {
    const { x, y, wide, tall, tilt, apart } = HANGAR_BUBBLES[kind];
    const shot = develop({ what: 'craft', kind, rockets: 4, livery: liveryOf(), light, pose: { raise: 0.44, roll: 0, yaw: 0.62 }, scale: 1.5 });
    let out = 0;

    for (let at = 0; at < shot.width * shot.height; at += 1) {
      if (shot.data[at * 4 + 3] > 128) {
        const [px, py] = [((at % shot.width) + 0.5 - shot.x) / 1.5 - x, (Math.floor(at / shot.width) + 0.5 - shot.y) / 1.5 - y];
        const [along, over] = [px * Math.cos(tilt) + py * Math.sin(tilt), py * Math.cos(tilt) - px * Math.sin(tilt)];
        out = Math.max(out, Math.hypot(along / wide, over / tall));
      }
    }

    assert.ok(out > 0.85 && out <= 1, `${kind} reaches ${out} of the way to its shield`);
    assert.equal(roomFor(kind, 0, across, up), 1, 'as large as ever without one');

    for (const shields of [1, 2]) {
      const room = roomFor(kind, shields, across, up);
      const more = shields > 1 ? apart : 0;
      assert.ok(room > 0.75 && room <= 1, `${kind} is shown at ${room}`);
      assert.ok((Math.abs(x) + Math.hypot((wide + more) * Math.cos(tilt), (tall + more) * Math.sin(tilt))) * room < across, kind);
      assert.ok((Math.abs(y) + Math.hypot((wide + more) * Math.sin(tilt), (tall + more) * Math.cos(tilt))) * room < up, kind);
    }
  }
});

test('a pictured craft flies on pictured fire; until there is any, on drawn', () => {
  const sheet = { width: 276, height: 168 };
  const picture = { width: 40, height: 60 };
  const flown = (fire, changes = {}) => {
    const ctx = createRecordingContext();
    const studio = { shot: () => ({ canvas: picture, x: 20, y: 50, scale: 1, roll: 0 }), still: () => (fire ? { canvas: sheet } : null) };
    drawHull(ctx, { kind: 'jet', angles: 'near', paint: '34, 211, 238', decal: 'none', glow: '34, 211, 238', cockpit: '#a5f3fc', x: 100, y: 200, scale: 1.45, bank: 0, flame: 0.8, nitro: false, rockets: 1, now: 1300, glows: { ...fakeGlows, studio }, world: { key: 'sunset', light }, ...changes });
    return ctx;
  };
  const plumes = (ctx) => callsNamed(ctx, 'drawImage').filter((call) => call.args[0] === sheet);

  assert.equal(plumes(flown(true)).length, 2, 'one to an engine');
  assert.ok(plumes(flown(true, { nitro: true, flame: 1.3 }))[0].args[8] > plumes(flown(true))[0].args[8] * 1.3, 'longer on nitro');
  assert.equal(plumes(flown(true, { now: 0 }))[0].args[1], 0, 'and still where motion is reduced');
  assert.equal(plumes(flown(false)).length, 0);
  assert.ok(callsNamed(flown(false), 'fill').length > callsNamed(flown(true), 'fill').length);
});
