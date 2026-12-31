import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, ShaderLib } from 'three';

import { HEADS, lightHeads, storming } from '../drive/air-light.js';
import { beams, pouring, STEPS } from '../drive/beams.js';
import { DROPS, rainyCity } from '../drive/downpour.js';
import { lampLit, pouredOn } from '../drive/photo-materials.js';
import { loadPhotos } from '../drive/photos.js';
import { createDrive, laneX, SIZES } from '../drive/rules.js';
import { fakeHost } from './support/drive-host.js';

const car = (id, lane, z, kind = 'car') => ({ id, kind, paint: 1, lane, x: laneX(lane), z, speed: 12, pace: 12, passed: false, signal: 0, wait: 0, brink: Infinity });

async function storm() {
  const host = fakeHost();
  const materials = pouredOn(host, await loadPhotos(host));
  const scene = new Scene();
  const drive = createDrive(() => 0.4);
  drive.cars = [car(1, 0, 20), car(2, 1, 60, 'van')];
  return { materials, scene, drive };
}

function fakeRenderer() {
  const drawn = [];
  let target = null;
  return {
    drawn,
    renderer: {
      shadowMap: { autoUpdate: true },
      setRenderTarget(next) { target = next; },
      render(scene) { drawn.push({ scene, target, step: scene.children[0]?.material }); },
    },
  };
}

/** What only its own shader draws: the rain and the spray. */
const own = (scene) => scene.children.filter((thing) => thing.geometry?.isInstancedBufferGeometry);

test('the player\'s beams come first, then those of the nearest cars', () => {
  const lit = storming();
  const drive = createDrive(() => 0.4);
  Object.assign(drive, { distance: 1000, x: 1.5 });
  drive.cars = [car(1, 0, 1070), car(2, 1, 1030, 'van'), car(3, 2, 1010), car(4, 2, 1200), car(5, 0, 960), car(6, 0, 1050), car(7, 1, 1068)];
  lightHeads(lit, drive);
  const heads = lit.heads.value.map((head) => head.toArray());
  assert.equal(heads.length, HEADS);
  assert.deepEqual(heads[0], [1.5, -SIZES.car.long / 2, 0, 1]);
  assert.deepEqual(heads.slice(1).map(([x, front]) => [x, front]), [[laneX(2), -10 - 2.25], [laneX(1), -30 - 2.9], [laneX(0), -50 - 2.25], [laneX(1), -68 - 2.25]]);
  assert.ok(heads[1][3] > heads[4][3] && heads[4][3] > 0, 'the farthest are still coming on');

  drive.cars = [];
  lightHeads(lit, drive);
  assert.ok(lit.heads.value.slice(1).every((head) => head.w === 0), 'and go out with their cars');
});

test('the rain is thousands of streaks in one draw call, and the spray another', async () => {
  const { materials, scene, drive } = await storm();
  const world = rainyCity(scene, materials);
  world.update(drive, false);
  const [rain, spray] = own(scene);
  assert.equal(own(scene).length, 2);
  assert.ok(DROPS.near + DROPS.far > 5000);
  assert.equal(rain.geometry.instanceCount, DROPS.near + DROPS.far + DROPS.splash);
  assert.equal(rain.geometry.attributes.lot.count, rain.geometry.instanceCount);

  // Both ask for light where the beams are, and of the same lamps.
  for (const { material } of [rain, spray]) {
    assert.ok(material.vertexShader.includes('airlight('));
    assert.equal(material.uniforms.lamps, materials.night.lamps);
    assert.equal(material.uniforms.heads, materials.storm.heads);
    assert.equal(material.uniforms.rain, materials.wet.rain);
    assert.equal(material.depthWrite, false);
  }

  world.dispose();
});

test('the rain keeps its place on the street, and streaks the longer the faster one drives', async () => {
  const { materials, scene, drive } = await storm();
  const world = rainyCity(scene, materials);
  const { gone, speed, pixel } = own(scene)[0].material.uniforms;
  Object.assign(drive, { distance: 123456.5, speed: 31 });
  world.update(drive, false);
  assert.equal(speed.value, 31);
  assert.deepEqual(gone.value.toArray(), [123456.5 % 15, 123456.5 % 60, 123456.5 % 40], 'by numbers small enough for a float');

  const camera = new PerspectiveCamera(90, 1);
  own(scene)[0].onBeforeRender({ getRenderTarget: () => ({ height: 500 }) }, scene, camera);
  assert.ok(Math.abs(pixel.value - 2 / 500) < 1e-9);
  own(scene)[0].onBeforeRender({ getRenderTarget: () => null, getDrawingBufferSize: (size) => size.set(100, 250) }, scene, camera);
  assert.ok(Math.abs(pixel.value - 2 / 250) < 1e-9);
  world.dispose();
});

test('every wheel near by throws up water, by how fast it turns', async () => {
  const { materials, scene, drive } = await storm();
  drive.speed = 30;
  const world = rainyCity(scene, materials);
  world.update(drive, false);
  const wakes = own(scene)[1].material.uniforms.wakes.value.map((wake) => wake.toArray());
  assert.deepEqual([wakes[0][0], wakes[0][2], wakes[0][3]], [drive.x, 30, 1]);
  assert.deepEqual(wakes.slice(1, 3).map(([x]) => x), [laneX(0), laneX(1)]);
  assert.ok(wakes[1][3] === 1 && wakes[2][3] < 1, 'far off it fades away');
  assert.ok(wakes.slice(3).every((wake) => wake[3] === 0));
  world.dispose();
});

test('mirrors leave the rain out', async () => {
  const { materials, scene, drive } = await storm();
  const world = rainyCity(scene, materials);
  world.update(drive, false);
  const seen = (out) => { world.leave(out); return own(scene).map(({ visible }) => visible); };
  assert.deepEqual([seen('road'), seen('car'), seen(null)], [[false, false], [false, false], [true, true]]);
  world.dispose();
});

test('where it pours more drops hit the puddles', async () => {
  const { materials: { city } } = await storm();
  assert.ok('POURING' in city.road.defines && 'POURING' in city.walk.defines);
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  city.road.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes('#ifdef POURING'));
  const host = fakeHost();
  assert.ok(!('POURING' in lampLit(host, await loadPhotos(host)).city.road.defines));
});

test('the light in the air is added up in twenty steps, at half the size', async () => {
  const { materials, scene, drive } = await storm();
  const { renderer, drawn } = fakeRenderer();
  const world = rainyCity(scene, materials);
  world.update(drive, false);
  const post = pouring({ renderer, scene, camera: new PerspectiveCamera(), materials, world });
  post.resize(400, 200, 2);
  drive.distance = 1700;
  post.render(0.1, drive);

  const march = drawn.find(({ step }) => step?.uniforms?.toWorld);
  assert.equal(STEPS, 20);
  assert.ok(march.step.fragmentShader.includes('step < 20'));
  assert.deepEqual([march.target.width, march.target.height], [400, 200]);
  assert.equal(march.step.uniforms.gone.value, 100);
  const { turn } = march.step.uniforms;
  const before = turn.value;

  const last = drawn.at(-1);
  assert.equal(last.target, null);
  assert.ok('HAZY' in last.step.defines && 'GLOWING' in last.step.defines);
  assert.equal(last.step.uniforms.wide.value, 2);
  assert.ok(drawn.some(({ target }) => target?.texture === last.step.uniforms.air.value));
  assert.equal(drawn.at(-2).target.texture, last.step.uniforms.drops.value);

  // A slow device does without the drops on the lens.
  const passes = drawn.length;
  post.render(0.1, drive);
  assert.notEqual(turn.value, before, 'the steps begin elsewhere each frame');
  const whole = drawn.length - passes;
  post.ease(true);
  post.render(0.1, drive);
  assert.equal(drawn.length - passes - whole, whole - 3, 'nor the two passes over the corners');
  post.dispose();
  world.dispose();
});

test('without lamps there is nothing to pour through', async () => {
  const host = fakeHost();
  const materials = lampLit(host, await loadPhotos(host));
  assert.throws(() => rainyCity(new Scene(), materials), /rain/);
  assert.throws(() => beams({ renderer: fakeRenderer().renderer, camera: new PerspectiveCamera(), materials }), /air/);
});
