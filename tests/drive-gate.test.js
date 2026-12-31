import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene } from 'three';

import { Arrows } from '../drive/arrows.js';
import { Cars } from '../drive/cars.js';
import { matte } from '../drive/city-materials.js';
import { Gate } from '../drive/gate.js';
import { createLight } from '../drive/light.js';
import { createMaterials } from '../drive/materials.js';
import { Picture } from '../drive/picture.js';
import { createPost } from '../drive/post.js';
import { createDrive, laneX, PACE, rush } from '../drive/rules.js';
import { blinks, createWorld, turnOf } from '../drive/world.js';
import { fakeHost } from './support/drive-host.js';

test('the gate comes up the street, stays till one is through, and the next takes its place', () => {
  const [scene, host] = [new Scene(), fakeHost()];
  const gate = new Gate(0, scene, host);
  const drive = createDrive(() => 0.4);
  const at = (distance, next = 864) => {
    Object.assign(drive, { distance, gate: next });
    gate.update(drive);
    return gate.whole.visible ? Math.round(gate.whole.position.z) : null;
  };
  assert.equal(host.written.map(({ text }) => text).join('').includes('CHECKPOINT'), true);
  assert.deepEqual([at(100, Infinity), at(100), at(700), at(860)], [null, null, -164, -4]);
  assert.deepEqual([at(866, 1664), at(877, 1664), at(880, 1664), at(1500, 1664)], [2, 13, null, -164]);
  assert.equal(at(1510, Infinity), null, 'no gate is left when the run is over');
  gate.dispose();
});

test('it takes three draw calls, and shines by night', () => {
  const [day, night] = [0, 4].map((stage) => new Gate(stage, new Scene(), fakeHost()));
  assert.equal(day.whole.children.length, 3);
  assert.ok(night.lit.color.r > day.lit.color.r * 3);
  assert.ok(night.dark.color.r < day.dark.color.r);
});

const signaling = (signal, z = 1) => ({ id: 1, kind: 'car', paint: 1, lane: 1, x: laneX(1) - 1, z, speed: 12, pace: 12, passed: false, signal, wait: 1, brink: Infinity });

test('a car that signals blinks, and turns the way it goes', () => {
  assert.deepEqual([1, 6, 9].map((z) => blinks(signaling(-1, z))), [-1, 0, -1]);
  assert.equal(blinks(signaling(0)), 0);
  assert.ok(turnOf(signaling(1)) < 0, 'to the right');
  assert.equal(turnOf({ ...signaling(0), x: laneX(1) }) || 0, 0);
  assert.ok(Math.abs(turnOf({ ...signaling(1), speed: 0 })) < 0.2);
});

test('a car that signals throws arrows into the lane it is going to, as long as they are lit', () => {
  const scene = new Scene();
  const arrows = new Arrows(6, scene);
  const drive = createDrive(() => 0.4);
  const shown = (...cars) => {
    drive.cars = cars;
    arrows.update(drive);
    return arrows.mesh.visible ? Array.from({ length: arrows.mesh.count }, (_, at) => [...arrows.mesh.instanceMatrix.array].slice(at * 16, at * 16 + 16)).map((way) => [Math.sign(way[0]), +way[12].toFixed(4), way[14]]) : [];
  };
  assert.deepEqual(shown(signaling(0), signaling(1, 14)), [], 'none, and one that is just dark');
  assert.deepEqual(shown(signaling(1, 25), signaling(-1, 33)), [[1, laneX(2), -25], [-1, laneX(0), -33]]);
  assert.deepEqual(shown({ ...signaling(1, 25), lane: 2, wait: 0 }), [[1, laneX(2), -25]], 'on its way already');
  arrows.dispose();
});

test('at stage 0 only the lamp on that side is amber', () => {
  const [scene, materials] = [new Scene(), createMaterials(0)];
  const world = createWorld(0, scene, materials);
  const drive = createDrive(() => 0.4);
  drive.cars = [signaling(1, 25)];
  world.update(drive, false);
  const car = scene.children.find((thing) => thing.type === 'Group' && thing.visible && thing.position.z < -20);
  const lamps = car.children.filter(({ userData }) => userData.role === 'brake');
  assert.ok(lamps.length >= 2);
  assert.ok(lamps.every(({ material, position }) => (material !== materials.brake) === position.x > 0));
  assert.equal(car.position.x, laneX(1) - 1);
});

test('the shader is told of the brakes and the signal in one number', () => {
  const cars = new Cars(matte(fakeHost()).city);
  const drive = createDrive(() => 0.4);
  drive.cars = [signaling(-1), { ...signaling(1), id: 3 }];
  cars.update(drive, true);
  const told = cars.rows.flatMap(({ life, mesh }) => (mesh.visible ? [...life.array].filter((_, at) => at % 4 === 1).slice(0, mesh.count) : []));
  assert.deepEqual(told.sort(), [1, 2, 4]);
});

test('the turbo widens the view and a bump shakes it, unless less motion is asked for', async () => {
  const makers = { createMaterials: () => createMaterials(0), createLight, createWorld: (_, ...rest) => createWorld(0, ...rest), createPost };
  const renderer = { debug: {}, shadowMap: {}, info: { render: { calls: 0, triangles: 0 }, reset() {} }, render() {}, setRenderTarget() {}, setPixelRatio() {}, setSize() {} };

  for (const still of [false, true]) {
    const picture = new Picture(renderer, { ...fakeHost(), still }, () => {}, makers, async () => {});
    picture.resize(1200, 700, 1);
    await picture.choose(0);
    const drive = createDrive(() => 0.4);
    Object.assign(drive, { speed: PACE.turbo, shaken: 1.2 });
    assert.ok(picture.camera instanceof PerspectiveCamera);
    const seen = [1, 2, 3].map(() => { picture.draw(drive, false, 1 / 60); return picture.camera.position.y; });
    assert.equal(picture.camera.fov > 60, !still);
    assert.equal(new Set(seen).size > 1, !still);
  }

  assert.deepEqual([PACE.cruise, PACE.top, PACE.turbo, 99].map(rush), [0, 0, 1, 1]);
});
