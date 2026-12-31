import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, PerspectiveCamera, Scene, ShaderLib, Vector3, Vector4 } from 'three';

import { around, FADE, ROUND, TURNS } from '../drive/around.js';
import { deepCity } from '../drive/city.js';
import { mirror, turnOver } from '../drive/mirror.js';
import { rainedOn } from '../drive/photo-materials.js';
import { loadPhotos } from '../drive/photos.js';
import { createDrive } from '../drive/rules.js';
import { wetness, wetStreet } from '../drive/wet.js';
import { fakeHost } from './support/drive-host.js';

function eyeOverRoad() {
  const eye = new PerspectiveCamera(55, 1.6, 0.5, 600);
  eye.position.set(1.4, 3.5, 8.2);
  eye.lookAt(2, 1, -14);
  eye.updateMatrixWorld();
  return eye;
}

/** Tells what it draws, and what the materials could look at meanwhile. */
function fakeRenderer(wet) {
  const drawn = [];
  let target = null;
  let face = 0;
  const renderer = {
    shadowMap: { autoUpdate: true },
    setRenderTarget(next, side = 0) { [target, face] = [next, side]; },
    render(scene, camera) { drawn.push({ scene, camera, target, face, mirror: wet.mirror.value, around: wet.around.value, shadows: renderer.shadowMap.autoUpdate }); },
  };
  return { renderer, drawn };
}

async function wetCity() {
  const host = fakeHost();
  const materials = rainedOn(host, await loadPhotos(host));
  const scene = new Scene();
  return { materials, scene, world: deepCity(scene, materials) };
}

test('the mirror sees what stands on the road as if it hung under it', () => {
  const eye = eyeOverRoad();
  const under = new PerspectiveCamera();
  turnOver(eye, under);
  const seen = (camera, x, y, z) => new Vector4(x, y, z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);

  for (const [x, y, z] of [[0, 0, -5], [4, 2, -20], [-9, 14, -60], [3, 0.4, -2]]) {
    const [real, turned] = [seen(eye, x, -y, z), seen(under, x, y, z)];
    assert.ok(Math.abs(real.x / real.w - turned.x / turned.w) < 1e-6);
    assert.ok(Math.abs(real.y / real.w + turned.y / turned.w) < 1e-6, 'only top and bottom are changed over');
  }

  const depth = (y) => { const at = seen(under, 1, y, -15); return at.z / at.w; };
  assert.ok(depth(-0.1) < -1, 'what is under the road is cut away');
  assert.ok(depth(0) > -1 && depth(0) < -0.9);
  assert.ok(under.matrixWorld.determinant() > 0, 'and no face is turned inside out');
});

test('a place on the road finds itself in the mirror, and nobody looks at it while it is drawn', () => {
  const wet = wetness();
  const { renderer, drawn } = fakeRenderer(wet);
  const eye = eyeOverRoad();
  const road = mirror({ renderer, scene: new Scene(), camera: eye, wet });
  road.resize(400, 250);
  road.render();
  road.render();
  assert.equal(drawn.length, 6, 'the street once, and twice over the picture to smear it');
  assert.ok(drawn.every((pass) => pass.mirror === null));
  assert.deepEqual(drawn.slice(0, 3).map(({ target }) => [target.width, target.height]), [[400, 250], [200, 125], [200, 125]]);
  assert.equal(wet.mirrorOn.value, 1);
  assert.equal(wet.mirror.value, drawn[0].target.texture);
  assert.equal(wet.streaks.value, drawn[2].target.texture);

  const spot = new Vector3(2, 0, -11);
  const found = new Vector4(...spot, 1).applyMatrix4(wet.mirrorFrom.value);
  const screen = spot.clone().project(eye);
  assert.ok(Math.abs(found.x / found.w - (screen.x + 1) / 2) < 1e-6);
  assert.ok(Math.abs(found.y / found.w - (1 - screen.y) / 2) < 1e-6);
  road.dispose();
});

test('the street round the car is taken a side at a time, and each side knows where it was taken', () => {
  const wet = wetness();
  const { renderer, drawn } = fakeRenderer(wet);
  const street = around({ renderer, scene: new Scene(), wet });
  const drive = createDrive(() => 0.4);
  drive.x = 1.5;

  for (let side = 0; side < 6; side += 1) {
    assert.equal(wet.aroundOn.value, 0, 'the cars mirror the sky until all sides are there');
    street.render(drive);
    drive.distance += 1;
  }

  assert.deepEqual(drawn.map(({ face }) => face), [...TURNS]);
  assert.deepEqual([...TURNS].sort(), [0, 1, 2, 3, 4, 5]);
  assert.equal(wet.aroundOn.value, 1);
  assert.ok(drawn.every((pass) => pass.around === null));

  assert.equal(wet.aroundMix.value, 0, 'the first map is shown at once');

  street.render(drive);
  assert.equal(drawn.length, 6, 'then they last a while');
  assert.deepEqual(TURNS.map((face) => [wet.aroundAt.value[face].x, wet.aroundAt.value[face].z]), [6, 5, 4, 3, 2, 1].map((z) => [1.5, z]));

  // Until the second map is whole the first is all there is to see.
  for (let frame = 2; frame < ROUND - FADE; frame += 1) {
    street.render(drive);
    assert.equal(wet.aroundMix.value, 0);
  }
  street.render(drive);
  assert.equal(drawn.length, 12);

  // From then on each side is taken once in 45 frames, never two at a time, and not on a map that is seen.
  let [count, mix] = [drawn.length, wet.aroundMix.value];
  for (let round = 0; round < 3; round += 1) {
    for (let frame = 0; frame < ROUND; frame += 1) {
      street.render(drive);
      const onto = drawn.at(-1).target;
      assert.ok(drawn.length - count <= 1);
      assert.ok(Math.abs(wet.aroundMix.value - mix) < 0.08, 'nothing changes with a jerk');
      if (drawn.length > count) assert.equal(mix, onto.texture === wet.around.value ? 1 : 0);
      [count, mix] = [drawn.length, wet.aroundMix.value];
    }
    assert.equal(drawn.length, 18 + round * 6);
  }
  assert.deepEqual(drawn.map(({ face }) => face), Array.from({ length: 5 }, () => [...TURNS]).flat());
  assert.ok(wet.aroundAt.value.every(({ z }) => z === 0));

  // Each side looks its own way.
  const looks = drawn.slice(0, 6).sort((one, other) => one.face - other.face).map(({ camera }) => camera.getWorldDirection(new Vector3()).toArray().map(Math.round));
  assert.deepEqual(looks.map((way) => way.map((part) => part + 0)), [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]);
  street.dispose();
});

test('the road is not in its own mirror, nor the car in what it mirrors', async () => {
  const { materials, scene, world } = await wetCity();
  const drive = createDrive(() => 0.4);
  drive.cars = [{ id: 1, kind: 'car', paint: 2, lane: 0, x: -3.4, z: 20, speed: 10, pace: 10, passed: false, signal: 0, wait: 0, brink: Infinity }];
  world.update(drive, false);
  const meshOf = (kind) => scene.children.find((mesh) => mesh.material === materials.city[kind]);
  const state = () => ['road', 'line', 'walk', 'wire', 'brick'].map((kind) => meshOf(kind).visible);
  const cars = scene.children.filter((mesh) => mesh.material === materials.city.car);
  const drawn = () => cars.filter((mesh) => mesh.visible).map((mesh) => [mesh.count, mesh.instanceMatrix.array[14]]);
  assert.deepEqual(state(), [true, true, true, true, true]);
  assert.deepEqual(drawn(), [[1, 0], [1, -20]]);

  world.leave('road');
  assert.deepEqual(state(), [false, false, true, true, true]);
  assert.equal(drawn().length, 2);

  world.leave('car');
  assert.deepEqual(state(), [true, false, true, false, true]);
  assert.deepEqual(drawn(), [[1, -20]], 'the one left is the other car, 20 meters ahead');

  drive.cars = [];
  world.update(drive, false);
  world.leave('car');
  assert.deepEqual(drawn(), []);
  world.leave(null);
  assert.deepEqual(state(), [true, true, true, true, true]);
  assert.deepEqual(drawn(), [[1, 0]]);
  world.dispose();
});

test('a frame draws the shadows once, the mirrors first and the street last', async () => {
  const { materials, scene, world } = await wetCity();
  const { renderer, drawn } = fakeRenderer(materials.wet);
  const drive = createDrive(() => 0.4);
  world.update(drive, false);
  const post = wetStreet({ renderer, scene, camera: eyeOverRoad(), materials, world });
  post.resize(400, 300, 2);
  post.render(0.25, drive);
  const street = drawn.filter((pass) => pass.scene === scene);
  assert.deepEqual(street.map(({ shadows }) => shadows), [true, false, false]);
  assert.deepEqual(street.map(({ target }) => target.width), [400, 256, 800], 'the mirror is half as wide as the picture');
  assert.equal(street[2].mirror, street[0].target.texture);
  assert.equal(drawn.length, 8);
  assert.equal(renderer.shadowMap.autoUpdate, true);
  assert.equal(materials.wet.rain.value, 0.25);

  post.resize(400, 300, 1);
  drawn.length = 0;
  post.render(0, drive);
  assert.equal(drawn[0].target.width, 200, 'and goes down with it');
  post.dispose();
  world.dispose();
});

test('a street that is not wet cannot be drawn wet', () => {
  assert.throws(() => wetStreet({ materials: {} }), /wet/);
});

test('water lies on the dry surfaces of stage 2, and the cars look round the street', async () => {
  const { materials: { city, wet }, world } = await wetCity();
  const shaderOf = (material) => {
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    material.onBeforeCompile(shader);
    return shader;
  };

  for (const kind of ['road', 'line', 'walk']) {
    const { fragmentShader, uniforms } = shaderOf(city[kind]);
    assert.ok('WET' in city[kind].defines);
    assert.equal(uniforms.mirror, wet.mirror, 'the mirror is handed over through what they share');
    assert.equal(fragmentShader.match(/void dry\(vec3 paint\) \{/g).length, 1);
    assert.equal(fragmentShader.match(/void make\(vec3 paint\) \{/g).length, 1);
    assert.ok(fragmentShader.includes('radiance = vec3(0.0);'));
  }

  for (const kind of ['car']) {
    const { fragmentShader, uniforms } = shaderOf(city[kind]);
    assert.ok('MIRRORS' in city[kind].defines);
    assert.equal(uniforms.aroundAt.value.length, 12);
    assert.ok(fragmentShader.includes('clearcoatRadiance = streetFrom('));
  }

  assert.ok(city.brick instanceof MeshStandardMaterial && !('WET' in city.brick.defines));
  const keys = Object.values(city).map((material) => material.customProgramCacheKey());
  assert.ok(!keys.some((key) => ['street road', 'street line', 'street paving'].includes(key)), 'no program is shared with the dry ones');
  world.dispose();
});
