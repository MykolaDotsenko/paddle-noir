import test from 'node:test';
import assert from 'node:assert/strict';

import { LOOP, paintSky, paintSkyline, SKYLINE_HIGH, SKYLINE_LOW } from '../src/adapters/model/backdrop.js';
import { craftMesh, MOUNTS, RACKS, RAISE } from '../src/adapters/model/crafts.js';
import { ModelBuilder } from '../src/adapters/model/mesh.js';
import { ease, fbm, grain, linear, noise } from '../src/adapters/model/noise.js';
import { propMesh, PROPS } from '../src/adapters/model/props.js';
import { frameOf, MATERIAL, placeOf, render } from '../src/adapters/model/render.js';
import { CraftStudio } from '../src/adapters/model/studio.js';
import { develop, open } from '../src/adapters/model/worker.js';
import { modelLight } from '../src/adapters/canvas/warp-lighting.js';
import { LOOKS } from '../src/adapters/canvas/warp-scenery.js';
import { FakeCanvas } from './support/fake-canvas.js';

// The pictures of the Warp game, taken by a worker: solid models of the craft and of what
// stands beside the lane, and the skies, all worked out here a pixel at a time.

const KINDS = /** @type {const} */ (['jet', 'dart', 'wing', 'heavy', 'saucer']);
const { light } = modelLight(LOOKS.sunset);
const livery = { paint: [34, 211, 238], glow: [34, 211, 238], decal: 'none', span: 34 };
const worldOf = (theme) => ({ theme, sky: [[12, 8, 40], [90, 30, 110], [250, 120, 90]], haze: [251, 146, 60], edge: [34, 211, 238], ground: [24, 18, 40] });
const small = (changes = {}) => ({ what: 'craft', kind: 'jet', rockets: 0, livery, light, pose: { raise: RAISE, roll: 0 }, scale: 1, ...changes });

/** What a picture holds: how much of it is painted, and its average color. */
function survey({ width, height, data }) {
  let count = 0;
  const sum = [0, 0, 0];

  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] > 128) {
      count += 1;
      for (let channel = 0; channel < 3; channel += 1) sum[channel] += data[at + channel];
    }
  }

  return { share: count / (width * height), mean: sum.map((value) => value / Math.max(1, count)) };
}

const edgeAlpha = ({ width, height, data }) => {
  let most = 0;
  for (let x = 0; x < width; x += 1) most = Math.max(most, data[x * 4 + 3], data[((height - 1) * width + x) * 4 + 3]);
  for (let y = 0; y < height; y += 1) most = Math.max(most, data[y * width * 4 + 3], data[(y * width + width - 1) * 4 + 3]);
  return most;
};

test('noise is the same every time, between 0 and 1, and smooth', () => {
  assert.equal(grain(3, 9), grain(3, 9));
  assert.notEqual(grain(3, 9), grain(9, 3));

  for (let at = 0; at < 60; at += 1) {
    const [x, y] = [at * 0.37 - 5, at * 0.91 - 20];
    for (const value of [grain(at, -at), noise(x, y), fbm(x, y, 4)]) assert.ok(value >= 0 && value <= 1);
    assert.ok(Math.abs(noise(x, y) - noise(x + 0.01, y)) < 0.06);
  }

  assert.deepEqual([ease(2, 4, 1), ease(2, 4, 3), ease(2, 4, 9)], [0, 0.5, 1]);
  assert.deepEqual([linear(0), linear(255)], [0, 1]);
});

test('every craft is a closed solid, a mirror image of itself, that carries the rockets it is given', () => {
  for (const kind of KINDS) {
    const bare = craftMesh(kind, 0);
    const armed = craftMesh(kind, 2);
    const { positions } = bare;

    assert.ok(positions.length > 900, `${kind} is built of enough to look solid`);
    assert.ok(armed.positions.length > positions.length, `${kind} hangs its rockets`);
    assert.equal(craftMesh(kind, RACKS + 5).positions.length, craftMesh(kind, RACKS).positions.length);

    const across = Array.from({ length: positions.length / 3 }, (_, at) => positions[at * 3]);
    assert.ok(Math.abs(Math.max(...across) + Math.min(...across)) < 0.6, `${kind} is as wide one way as the other`);
    assert.ok(positions.every(Number.isFinite), kind);
    assert.ok(MOUNTS[kind].engines.length >= 1 && MOUNTS[kind].tip[0] > 10);
  }
});

test('a picture of a craft is whole, painted in its paint, and never the white kept for the ball', () => {
  for (const kind of KINDS) {
    const shot = develop(small({ kind }));
    const { share, mean } = survey(shot);

    assert.equal(shot.data.length, shot.width * shot.height * 4);
    assert.ok(share > 0.12 && share < 0.95, `${kind} fills ${share} of its picture`);
    assert.ok(edgeAlpha(shot) < 40, `${kind} is not cut off`);
    assert.ok(mean[2] > mean[0], `${kind} is cyan`);

    for (let at = 0; at < shot.data.length; at += 4) {
      assert.ok(!(shot.data[at] > 250 && shot.data[at + 1] > 250 && shot.data[at + 2] > 250 && shot.data[at + 3] > 200), kind);
    }
  }

  const red = survey(develop(small({ livery: { ...livery, paint: [239, 68, 68] } }))).mean;
  assert.ok(red[0] > red[2], 'and red if it is painted red');
});

test('a craft is pictured from the side it is seen: rolled over it shows its belly, and a decal shows', () => {
  const level = develop(small());
  const over = develop(small({ pose: { raise: RAISE, roll: Math.PI } }));
  const side = develop(small({ pose: { raise: RAISE, roll: Math.PI / 2 } }));
  const striped = develop(small({ livery: { ...livery, decal: 'stripes', paint: [34, 211, 238] } }));

  assert.notDeepEqual([...level.data.slice(0, 4000)], [...over.data.slice(0, 4000)]);
  assert.ok(side.width < level.width && side.height > level.height, 'on its side it is tall');
  assert.notDeepEqual([...level.data], [...striped.data]);

  const nose = placeOf({ raise: RAISE, roll: 0 }, [0, 0, 20]);
  const tail = placeOf({ raise: RAISE, roll: 0 }, [0, 0, -20]);
  assert.ok(nose.x === 0 && tail.x === 0 && nose.y !== tail.y && nose.near !== tail.near);
});

test('everything beside the lane is a whole solid too, standing on its foot', () => {
  for (const kind of Object.keys(PROPS)) {
    const mesh = propMesh(kind);
    const shot = develop({ what: 'prop', kind, livery: { ...livery, paint: [128, 128, 148] }, light, scale: 0.5 });
    const { share } = survey(shot);

    assert.ok(mesh.positions.length > 60 && mesh.positions.every(Number.isFinite), kind);
    assert.ok(share > 0.04, `${kind} fills ${share} of its picture`);
    assert.ok(edgeAlpha(shot) < 60, `${kind} is not cut off`);
    assert.ok(shot.x > 0 && shot.x < shot.width, kind);
  }
});

test('a model is built of parts, and a picture frames every corner of it', () => {
  const builder = new ModelBuilder();
  builder.block(MATERIAL.METAL, [0, 2, 0], [12, 3, 18], { taper: 0.8 });
  const mesh = builder.finish();
  const pose = { raise: 0.5, roll: 0.3 };
  const frame = frameOf(mesh, pose, 4);
  const { positions } = mesh;

  for (let at = 0; at < positions.length; at += 3) {
    const spot = placeOf(pose, [positions[at], positions[at + 1], positions[at + 2]]);
    const [x, y] = [frame.x + spot.x * 4, frame.y + spot.y * 4];
    assert.ok(x >= 0 && x <= frame.width && y >= 0 && y <= frame.height);
  }

  const shot = render({ mesh, livery, light, pose, scale: 4, ...frame });
  assert.ok(survey(shot).share > 0.2);
});

test('every course has its own sky, painted to the edges, with nothing in it as white as the ball', () => {
  const seen = new Set();

  for (const theme of Object.keys(LOOKS)) {
    const round = theme === 'tunnel';
    const view = round
      ? { left: -80, top: -80, width: 160, height: 160, horizon: 0, middle: 0, scale: 0.5 }
      : { left: -20, top: -20, width: 580, height: 840, horizon: 272, middle: 270, scale: 0.12 };
    const sky = develop({ what: 'sky', world: worldOf(theme), view, scale: view.scale });
    const { share, mean } = survey(sky);

    assert.ok(share > 0.99, `${theme} covers its picture`);
    seen.add(mean.map(Math.round).join());

    for (let at = 0; at < sky.data.length; at += 4) {
      assert.ok(Math.min(sky.data[at], sky.data[at + 1], sky.data[at + 2]) <= 250, theme);
    }
  }

  assert.equal(seen.size, Object.keys(LOOKS).length, 'no two alike');
});

test('what stands on a horizon repeats without a seam, and is clear above', () => {
  for (const theme of ['sunset', 'canyon', 'ice', 'lava', 'scrap']) {
    const line = develop({ what: 'skyline', world: worldOf(theme), scale: 0.3 });

    assert.ok(Math.abs(line.width - LOOP * 0.3) <= 1 && Math.abs(line.height - (SKYLINE_HIGH + SKYLINE_LOW) * 0.3) <= 1, theme);
    assert.ok(survey(line).share > 0.08 && survey(line).share < 0.95, theme);
    assert.equal(line.data[3], 0, `${theme}: clear at the top`);
  }

  assert.ok(paintSky(worldOf('clouds'), { left: 0, top: 0, width: 40, height: 40, horizon: 30, middle: 20, scale: 0.5 }).data.length > 0);
  assert.ok(paintSkyline(worldOf('clouds'), 0.2).data.length > 0);
});

test('the worker answers each order with its picture, by its number', () => {
  const sent = [];
  const scope = { onmessage: null, postMessage: (print, transfer) => sent.push([print, transfer]) };

  open(scope);
  scope.onmessage({ data: { ...small({ scale: 0.4 }), id: 12 } });

  assert.equal(sent.length, 1);
  assert.equal(sent[0][0].id, 12);
  assert.equal(sent[0][1][0], sent[0][0].data.buffer, 'handed over, not copied');
});

// The studio, with a worker that answers when the test says so.

function studio({ fails = false } = {}) {
  const worker = { orders: [], onmessage: null, onerror: null, ended: false, postMessage(order) { this.orders.push(order); }, terminate() { this.ended = true; } };
  const made = new CraftStudio({
    createCanvas: () => Object.assign(new FakeCanvas(), { getContext: () => ({ createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData() {} }) }),
    createWorker: () => {
      if (fails) throw new Error('no workers here');
      return worker;
    },
  });
  /** Answers the orders in hand, and those that follow, so many at most. */
  const develops = (most = 1) => {
    for (let done = 0; done < most && worker.orders.length; done += 1) {
      const { id } = worker.orders.shift();
      worker.onmessage({ data: { id, x: 4, y: 5, width: 8, height: 9, data: new Uint8ClampedArray(8 * 9 * 4) } });
    }
  };
  return { made, worker, develops };
}

const SITTER = { kind: 'jet', paint: '34, 211, 238', glow: '34, 211, 238', decal: 'none', rockets: 1 };
const SKY = { key: 'sunset', light };

test('the studio shows the nearest picture it has, and has the one asked for taken first', () => {
  const { made, worker, develops } = studio();

  assert.equal(made.shot(SITTER, SKY, 1.45), null);
  assert.equal(worker.orders[0].pose.roll, 0, 'level first');
  develops();

  const level = made.shot(SITTER, SKY, 1.45, 'near', 0.3);
  assert.equal(level.roll, 0, 'until there is a better one');
  develops(3);
  const banked = made.shot(SITTER, SKY, 1.45, 'near', 0.3);
  assert.ok(Math.abs(banked.roll - 0.3) < 0.06);
  assert.deepEqual([banked.x, banked.y, banked.canvas.width], [4, 5, 8]);

  // Under another sky it keeps the old picture until there is a new one.
  assert.equal(made.shot(SITTER, { key: 'ice', light }, 1.45, 'near', 0.3).canvas, banked.canvas);
});

test('the studio keeps only so many crafts, and never has more than a few orders out', () => {
  const { made, worker } = studio();

  for (let at = 0; at < 30; at += 1) made.shot({ ...SITTER, paint: `${at}, 0, 0` }, SKY, 1, 'far');
  assert.ok(made.sessions.size <= 16);
  assert.ok(worker.orders.length <= 2);

  for (let at = 0; at < 80; at += 1) made.still(`thing ${at}`, () => small());
  assert.ok(made.stills.size <= 44);
});

test('something with one side is ordered once and shown when it is there; a portrait goes ahead of all', () => {
  const { made, worker, develops } = studio();
  let asked = 0;
  const order = () => {
    asked += 1;
    return small();
  };

  assert.equal(made.still('tower', order), null);
  assert.equal(made.still('tower', order), null);
  assert.deepEqual([asked, worker.orders.length], [1, 1]);
  develops();
  assert.equal(made.still('tower', order).x, 4);
  assert.equal(asked, 1);

  const shots = [];
  made.shot(SITTER, SKY, 1);
  assert.equal(made.sit(SITTER, light, { raise: 0.4, roll: 0, yaw: 0.6 }, 5, (shot) => shots.push(shot)), true);
  develops(3);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].scale, 5);
});

test('without a worker, or once it fails or the page is done with it, there are no pictures', () => {
  const none = studio({ fails: true });
  assert.equal(none.made.opens(), false);
  assert.equal(none.made.shot(SITTER, SKY, 1), null);
  assert.equal(none.made.still('tower', () => small()), null);
  assert.equal(none.made.sit(SITTER, light, { raise: 0.4, roll: 0 }, 5, () => {}), false);

  const failing = studio();
  assert.equal(failing.made.opens(), true);
  failing.worker.onerror(new Error('it broke'));
  assert.deepEqual([failing.made.opens(), failing.worker.ended], [false, true]);
});
