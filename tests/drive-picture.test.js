import test from 'node:test';
import assert from 'node:assert/strict';
import { InstancedMesh, NoToneMapping } from 'three';

import { createLight, LIGHT_STEPS } from '../drive/light.js';
import { createMaterials, MATERIAL_STEPS } from '../drive/materials.js';
import { Picture, TABLES } from '../drive/picture.js';
import { createPost, POST_STEPS } from '../drive/post.js';
import { createDrive, laneX } from '../drive/rules.js';
import { later, looksLike, ready, STAGES, stepFor } from '../drive/stages.js';
import { createWorld, WORLD_STEPS } from '../drive/world.js';
import { fakeHost } from './support/drive-host.js';

const MAKERS = { createMaterials, createLight, createWorld, createPost };
/** With the world, the materials and the post-processing of stage 0 at every stage: nothing to load. */
const PLAIN = { ...MAKERS, createMaterials: () => createMaterials(0), createWorld: (_, ...rest) => createWorld(0, ...rest), createPost: (_, view) => createPost(0, view) };

function fakeRenderer() {
  return {
    debug: {}, shadowMap: {}, drawn: 0, info: { render: { calls: 0, triangles: 0 }, reset() { this.render.calls = 0; } }, toneMapping: 'something', sizes: [], ratios: [],
    render() { this.drawn += 1; this.info.render.calls += 1; },
    setRenderTarget() {},
    setPixelRatio(ratio) { this.ratios.push(ratio); },
    setSize(...size) { this.sizes.push(size); },
  };
}

function setUp(makers = MAKERS, load = async () => {}) {
  const renderer = fakeRenderer();
  const failures = [];
  const picture = new Picture(renderer, fakeHost(), (stage, error) => failures.push([stage, error.message]), makers, load);
  picture.resize(390, 844, 2);
  const drive = createDrive(() => 0.4);
  return { renderer, failures, picture, drive };
}

const carsOf = (picture) => picture.built.scene.children.filter((child) => child.type === 'Group' && child.visible);

test('a stage takes each table\'s last step at or below it', () => {
  const steps = { 0: 'boxes', 2: 'bricks', 5: 'glass' };
  assert.deepEqual(STAGES.map((stage) => stepFor(steps, stage)), ['boxes', 'boxes', 'bricks', 'bricks', 'bricks', 'glass', 'glass']);
  assert.deepEqual(STAGES.map((stage) => looksLike([steps, { 0: 'day', 3: 'dusk' }], stage)), [0, 0, 2, 3, 3, 5, 5]);
});

test('every part of the picture has a step 0', () => {
  for (const steps of [WORLD_STEPS, MATERIAL_STEPS, LIGHT_STEPS, POST_STEPS]) {
    assert.equal(typeof steps[0], 'function');
  }
});

test('every stage can be shown and drawn, in any order', async () => {
  const { picture, renderer, drive, failures } = setUp(MAKERS, ready);

  for (const stage of [...STAGES, ...STAGES.toReversed()]) {
    await picture.choose(stage);
    picture.draw(drive, false, 1 / 60);
    assert.equal(picture.stage, stage);
    assert.equal(picture.cost.calls, [1, 1, 4, 8, 21, 25, 26][stage], 'counted anew each frame, the passes over the picture too');
  }

  assert.equal(renderer.drawn, 2 * (2 + 4 + 8 + 21 + 25 + 26));
  assert.deepEqual(failures, []);
});

test('a step in a file of its own waits for the file', async () => {
  let fetched = 0;
  const step = later(async () => { fetched += 1; return (/** @type {number} */ x) => x * 2; });
  assert.throws(() => step(1), /not been loaded/);
  await ready([{ 0: () => 0, 2: step }], 1);
  assert.equal(fetched, 0, 'a stage that does without it does not fetch it');
  await ready([{ 0: () => 0, 2: step }], 5);
  await ready([{ 0: () => 0, 2: step }], 2);
  assert.equal(fetched, 1);
  assert.equal(step(4), 8);
});

test('a stage whose file does not load gives way to stage 0', async () => {
  const { picture, failures } = setUp(MAKERS, async (tables, stage) => {
    assert.equal(tables, TABLES);
    if (stage === 1) throw new Error('404');
  });
  picture.show(0);
  await picture.choose(1);
  assert.equal(picture.stage, 0);
  assert.deepEqual(failures, [[1, '404']]);
});

test('of two stages asked for in a hurry the last one is shown, whichever loads first', async () => {
  const waiting = new Map();
  const { picture, failures } = setUp(PLAIN, (_, stage) => new Promise((resolve, reject) => { waiting.set(stage, { resolve, reject }); }));
  picture.show(0);
  const asked = [picture.choose(1), picture.choose(2), picture.choose(3)];
  waiting.get(3).resolve();
  waiting.get(2).resolve();
  waiting.get(1).reject(new Error('late'));
  await Promise.all(asked);
  assert.equal(picture.stage, 3);
  assert.deepEqual(failures, []);
});

test('a stage that cannot be built gives way to stage 0', () => {
  const { picture, renderer, drive, failures } = setUp({
    ...PLAIN,
    createLight(stage, scene, renderer) {
      if (stage === 3) {
        renderer.toneMapping = 'its own';
        throw new Error('no such light');
      }
      return createLight(stage, scene, renderer);
    },
  });
  picture.show(3);
  assert.equal(picture.stage, 0);
  assert.equal(renderer.toneMapping, NoToneMapping, 'nothing of the failed stage stays behind');
  assert.deepEqual(failures, [[3, 'no such light']]);
  picture.draw(drive, false, 1 / 60);
  assert.equal(renderer.drawn, 1);
});

test('a stage that breaks while it is drawn, and again as it is taken down, still gives way', () => {
  const { picture, renderer, drive, failures } = setUp({
    ...PLAIN,
    createPost: (stage, view) => (stage === 6
      ? { render() { throw new Error('lost'); }, resize() {}, dispose() { throw new Error('twice'); } }
      : createPost(stage, view)),
  });
  picture.show(6);
  picture.draw(drive, false, 1 / 60);
  assert.equal(picture.stage, 0);
  assert.deepEqual(failures, [[6, 'lost']]);
  assert.equal(renderer.drawn, 1, 'the same frame is drawn at stage 0');
});

test('stage 0 has nothing to give way to, so its failure is told', () => {
  const { picture, drive } = setUp({ ...MAKERS, createPost: () => ({ render() { throw new Error('dead'); }, resize() {}, dispose() {} }) });
  picture.show(0);
  assert.throws(() => picture.draw(drive, false, 0), /dead/);
  assert.throws(() => setUp({ ...MAKERS, createWorld() { throw new Error('no world'); } }).picture.show(0), /no world/);
});

test('a shader that does not compile counts as a failure', () => {
  const { renderer } = setUp();
  assert.throws(() => renderer.debug.onShaderError({ getShaderInfoLog: (shader) => shader }, null, '', 'line 3: no'), /line 3: no/);
});

test('what a slow device gives up comes back with the next stage', async () => {
  const { picture, renderer, drive } = setUp(MAKERS, ready);
  await picture.choose(2);
  const calls = () => { picture.draw(drive, false, 0); return picture.cost.calls; };
  assert.equal(calls(), 4);
  picture.ease({ sharp: 0.5, spare: true });
  assert.equal(calls(), 2, 'the corners are left out');
  assert.equal(renderer.ratios.at(-1), 1);
  picture.resize(390, 844, 2);
  assert.equal(renderer.ratios.at(-1), 1, 'a turned phone does not bring it back');
  picture.show(1);
  assert.equal(renderer.ratios.at(-1), 2);
  picture.ease({ sharp: 0.75, spare: false });
  assert.equal(renderer.ratios.at(-1), 1.5);
});

test('the camera stands behind and above the car, and farther back on a tall screen', () => {
  const { picture, drive } = setUp();
  picture.show(0);
  picture.draw(drive, false, 10);
  const tall = picture.camera.position.clone();
  picture.resize(1280, 720, 1);
  picture.draw(drive, false, 10);
  const wide = picture.camera.position;
  assert.ok(wide.y > 2 && wide.z > 5);
  assert.ok(tall.z > wide.z);
  assert.ok(wide.x > 0 && wide.x < laneX(2), 'it leans over to the lane the car is in');
});

test('the world shows each car where the rules have it', () => {
  const { picture, drive } = setUp();
  drive.cars = [
    { id: 0, kind: 'car', paint: 1, lane: 0, x: -3.4, z: 50, speed: 10, pace: 10, passed: false, signal: 0, wait: 0, brink: Infinity },
    { id: 1, kind: 'van', paint: 2, lane: 2, x: 3.4, z: 5000, speed: 10, pace: 10, passed: false, signal: 0, wait: 0, brink: Infinity },
  ];
  picture.show(0);
  picture.draw(drive, false, 0);
  const [own, other, ...rest] = carsOf(picture);
  assert.equal(own.position.x, drive.x);
  assert.deepEqual([other.position.x, other.position.z], [laneX(0), -50]);
  assert.equal(rest.length, 0, 'one out of sight is not drawn');

  // The same place in the traffic comes round again in another paint.
  drive.cars[0].paint = 3;
  picture.draw(drive, false, 0);
  assert.equal(carsOf(picture)[1].children[0].material, picture.built.materials.paints[3]);
});

test('the brake lights of the player\'s car, and only its, light up', () => {
  const { picture, drive } = setUp();
  picture.show(0);
  const shades = () => new Set(carsOf(picture).flatMap((car) => car.children).map(({ material }) => material.color.getHex()));
  picture.draw(drive, false, 0);
  const off = shades();
  picture.draw(drive, true, 0);
  assert.equal([...shades()].filter((shade) => !off.has(shade)).length, 1);
});

test('houses keep their place and look as one drives past', () => {
  const { picture, drive } = setUp();
  picture.show(0);
  const houses = () => new Map(picture.built.scene.children
    .filter((mesh) => mesh.isMesh && !(mesh instanceof InstancedMesh) && picture.built.materials.houses.includes(mesh.material))
    .map(({ position, scale }) => [`${Math.sign(position.x)} ${Math.round(drive.distance - position.z)}`, scale.y]));
  picture.draw(drive, false, 0);
  const before = houses();
  drive.distance += 100;
  picture.draw(drive, false, 0);
  const after = houses();
  const kept = [...before.keys()].filter((place) => after.has(place));
  assert.ok(kept.length > 10);
  assert.ok(kept.every((place) => before.get(place) === after.get(place)));
});
