import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, ShaderLib } from 'three';

import { across, curve, facing, LAID, Mold, steps, STUFF } from '../drive/car-loft.js';
import { modelOf, panelsOf, SHAPES } from '../drive/car-models.js';
import { BODYWORK, matteCar } from '../drive/car-surface.js';
import { Cars, FAR, modelFor } from '../drive/cars.js';
import { city } from '../drive/city.js';
import { matte } from '../drive/city-materials.js';
import { createDrive, SIZES } from '../drive/rules.js';
import { fakeHost } from './support/drive-host.js';

const NAMES = Object.keys(SHAPES);
const near = (one, other, by = 1e-6) => assert.ok(Math.abs(one - other) <= by, `${one} is not ${other}`);

/** The corners of a model that are of one stuff. */
function cornersOf({ geometry }, what) {
  const { position, normal, stuff } = geometry.attributes;
  const found = [];

  for (let at = 0; at < stuff.count; at += 1) {
    if (Math.round(stuff.getX(at)) === STUFF[what]) {
      found.push({ at: [position.getX(at), position.getY(at), position.getZ(at)], normal: [normal.getX(at), normal.getY(at), normal.getZ(at)] });
    }
  }

  return found;
}

test('a line goes through its points and never swings past them', () => {
  const line = curve([[0, 1], [1, 1], [2, 3], [4, 0]]);
  assert.deepEqual([-1, 0, 1, 2, 4, 9].map(line), [1, 1, 1, 3, 0, 0]);
  assert.ok(steps(100).every((at) => line(at * 4) <= 3 && line(at * 4) >= 0));
  assert.equal(line(0.5), 1, 'what is flat stays flat');
});

test('a line across a car meets its points, and the other half without an edge', () => {
  const points = [[0.9, 0.2, 0], [1, 0.6, 0.8], [0, 0.9, 0]];
  [0, 1, 2].forEach((at) => across(points, at).forEach((value, axis) => near(value, points[at][axis])));
  near(across(points, 1.999)[1], 0.9, 1e-4);
});

test('a panel, what is laid on it and its reflection all face out', () => {
  const mold = new Mold();
  // A wall at x = 1 that is seen from the right.
  const wall = (u, v) => [1, v, -u];
  assert.deepEqual(facing(wall, 0.5, 0.5).map((part) => Math.round(part) + 0), [1, 0, 0]);
  mold.sheet(steps(2), steps(2), wall, STUFF.paint);
  mold.line([[0.1, 0.5], [0.9, 0.5]], wall, 0.1, 0.01, STUFF.tail);
  mold.inlay(steps(1), steps(1), wall, (p, q) => [p / 2, q / 2], 0.02, STUFF.gloss);
  mold.sheet(steps(1), steps(1), wall, STUFF.gap);
  const { position, normal, stuff } = mold.cast().attributes;
  const { array } = mold.cast().index;

  for (let at = 0; at < position.count; at += 1) {
    near(normal.getX(at), Math.sign(position.getX(at)));
  }

  // Each triangle is wound the way its corners face.
  for (let at = 0; at < array.length; at += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => [position.getY(array[at + corner]), position.getZ(array[at + corner])]);
    const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    assert.equal(Math.sign(turn), Math.sign(position.getX(array[at])));
  }

  const order = [...new Set([...array].map((at) => stuff.getX(at)))];
  assert.deepEqual(order, [STUFF.gloss + LAID, STUFF.tail + LAID, STUFF.paint, STUFF.gap], 'the upper before the lower, the dark insides last');
});

for (const name of NAMES) {
  test(`the ${name} stands on the road, is as long as it says, and is whole`, () => {
    for (const fine of name === 'racer' ? [true] : [true, false]) {
      const model = modelOf(name, fine);
      const { geometry, pipe } = model;
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      near(max.z, SHAPES[name].long / 2, 1e-5);
      near(min.z, -SHAPES[name].long / 2, 1e-5);
      near(min.y, 0, 1e-5);
      near(min.x, -max.x, 1e-5);

      for (const { array, count } of [geometry.attributes.position, geometry.attributes.normal]) {
        assert.ok(count > 1000 && array.every(Number.isFinite));
      }

      const { normal } = geometry.attributes;
      assert.ok(Array.from({ length: normal.count }, (_, at) => Math.hypot(normal.getX(at), normal.getY(at), normal.getZ(at))).every((long) => Math.abs(long - 1) < 1e-3 || long === 0));
      assert.ok(Array.from(geometry.index.array).every((at) => at < normal.count));

      // The wheels are what touches the road, two before the middle and two behind it.
      const feet = cornersOf(model, 'rubber').filter(({ at }) => at[1] < 0.002);
      assert.deepEqual([...new Set(feet.map(({ at }) => `${Math.sign(at[0])} ${Math.sign(at[2])}`))].sort(), ['-1 -1', '-1 1', '1 -1', '1 1']);

      // The rings are round the ends of the pipes.
      const rings = cornersOf(model, 'ring').filter(({ at }) => at[0] > 0);
      assert.ok(rings.length > 20);
      near(rings.reduce((sum, { at }) => sum + at[0], 0) / rings.length, pipe[0], 0.02);
      assert.ok(rings.every(({ at }) => Math.hypot(at[0] - pipe[0], at[1] - pipe[1]) < 0.1 && Math.abs(at[2] - pipe[2]) < 0.05));

      // The light goes across the tail from side to side, and faces back.
      const tail = cornersOf(model, 'tail').filter(({ at }) => at[2] > SHAPES[name].long / 2 - 0.6);
      assert.ok(tail.some(({ at }) => at[0] < -0.7) && tail.some(({ at }) => Math.abs(at[0]) < 0.05) && tail.some(({ at }) => at[0] > 0.7));
      assert.ok(tail.filter(({ at }) => Math.abs(at[0]) < 0.3 && at[1] < 1.2).every(({ normal: [, , z] }) => z > 0.5));

      if (fine) {
        const heads = cornersOf(model, 'head');
        assert.ok(heads.length > 0 && heads.every(({ at }) => at[2] < -1), 'the nose is ahead');
      }
    }
  });
}

test('a car far off is made of far less, and each is made once', () => {
  for (const name of NAMES.slice(1)) {
    assert.ok(modelOf(name, false).geometry.index.count * 5 < modelOf(name).geometry.index.count);
    assert.equal(modelOf(name), modelOf(name));
  }

  assert.ok(modelOf('racer').geometry.index.count / 3 < 30000);
});

test('the lower edge climbs over the wheels and leaves room for them', () => {
  for (const name of NAMES) {
    const { archOf, skin } = panelsOf(SHAPES[name]);

    for (const { z, radius } of SHAPES[name].axles) {
      assert.ok(archOf(z) > radius * 2);
      near(skin((z + SHAPES[name].long / 2) / SHAPES[name].long, 0)[1], archOf(z), 0.02);
    }

    assert.equal(archOf(0), 0);
  }
});

const street = () => {
  const materials = matte(fakeHost());
  const cars = new Cars(materials.city);
  const drive = createDrive(() => 0.4);
  const car = { id: 1, kind: 'car', paint: 1, lane: 0, x: -3.4, z: 20, speed: 10, pace: 10, passed: false, signal: 0, wait: 0, brink: Infinity };
  drive.cars = [car, { ...car, id: 2, z: FAR + 20 }, { ...car, id: 3, kind: 'van', z: 30 - 1 }];
  return { cars, drive, count: () => cars.rows.map(({ mesh }) => (mesh.visible ? mesh.count : 0)) };
};

test('the traffic comes in three models, and the player\'s is a fourth', () => {
  const car = { kind: 'car', id: 1, paint: 1 };
  assert.deepEqual([car, { ...car, id: 2 }, { ...car, kind: 'van' }].map(modelFor), ['fastback', 'pod', 'shuttle']);
  assert.ok(Object.values(SHAPES).every(({ long }) => long <= SIZES.van.long));
  assert.equal(SHAPES.racer.long, SIZES.car.long);
  assert.equal(SHAPES.racer.long, 4.5);
});

test('near cars are drawn in full, far ones and those in the mirror simply', () => {
  const { cars, drive, count } = street();
  cars.update(drive, false);
  // The player's; then of fastback, pod and shuttle the near and the far.
  assert.deepEqual(count(), [1, 1, 0, 0, 1, 1, 0]);
  cars.show('road');
  assert.deepEqual(count(), [1, 0, 1, 0, 1, 0, 1]);
  cars.show('car');
  assert.deepEqual(count(), [0, 0, 1, 0, 1, 0, 1]);
  cars.show(null);
  assert.deepEqual(count(), [1, 1, 0, 0, 1, 1, 0]);
  drive.cars = [];
  cars.update(drive, false);
  assert.deepEqual(count(), [1, 0, 0, 0, 0, 0, 0]);
  cars.dispose();
});

test('the player\'s car lights its brakes, turns its wheels and leans on its springs', () => {
  const { cars, drive } = street();
  const [pose, life] = [() => [...cars.own.pose.array], () => [...cars.own.life.array]];
  const run = (frames, change) => {
    for (let frame = 0; frame < frames; frame += 1) {
      change();
      drive.distance += drive.speed / 60;
      cars.update(drive, false);
    }
  };
  run(20, () => {});
  assert.deepEqual(pose().slice(0, 3).map((part) => Math.round(part * 1e6) + 0), [0, 0, 0], 'it rides level');
  assert.equal(life()[1], 0);
  const turned = pose()[3];
  run(1, () => {});
  assert.notEqual(pose()[3], turned);

  run(10, () => { drive.speed += 0.15; });
  assert.ok(pose()[1] > 0.002 && life()[2] > 0.3, 'it sits down on its tail and its exhaust grows hot');
  run(20, () => { drive.speed -= 0.36; });
  assert.ok(pose()[1] < -0.002, 'and dives as it brakes');

  run(10, () => { drive.drift += 0.3; });
  const [roll, , steer] = pose();
  assert.ok(roll > 0.002 && steer < 0, 'to the right the right side comes up, and the wheels point there');
  assert.ok(Math.abs(roll) <= 0.03 && Math.abs(pose()[1]) <= 0.02);
  cars.update(drive, true);
  assert.equal(life()[1], 1);
  assert.ok(pose().every(Number.isFinite));
  cars.dispose();
});

test('stage 1 draws the same cars in plain colors', () => {
  const material = matteCar();
  assert.equal(material.customProgramCacheKey(), 'matte car');
  const shader = { vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader);

  for (const piece of ['posedWay(objectNormal)', 'transformed = posed(transformed)', 'fract(stuff)', 'plainOf(int(stuff + 0.5), vColor.rgb)', `#define TAIL ${STUFF.tail}`]) {
    assert.ok(shader.vertexShader.includes(piece), piece);
  }

  const scene = new Scene();
  const materials = matte(fakeHost());
  const world = city(scene, materials);
  world.update(createDrive(() => 0.4), false);
  assert.ok(scene.children.filter((mesh) => mesh.material === materials.city.car && mesh.visible).length >= 1);
  world.dispose();
});

test('the shader knows every stuff there is', () => {
  for (const [name, number] of Object.entries(STUFF)) {
    assert.ok(BODYWORK.includes(`#define ${name.toUpperCase()} ${number}\n`) || BODYWORK.includes(`#define ${name.toUpperCase()} ${number}`));
    assert.ok(BODYWORK.includes(`what == ${name.toUpperCase()}`), name);
  }
});
