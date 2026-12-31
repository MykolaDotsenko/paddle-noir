import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene } from 'three';

import { pouring } from '../drive/beams.js';
import { rainyCity } from '../drive/downpour.js';
import { filmed, MOVERS } from '../drive/film.js';
import { pouredOn } from '../drive/photo-materials.js';
import { loadPhotos } from '../drive/photos.js';
import { createDrive, laneX } from '../drive/rules.js';
import { fakeHost } from './support/drive-host.js';

const car = (id, lane, z, speed, kind = 'car') => ({ id, kind, paint: 1, lane, x: laneX(lane), z, speed, pace: speed, passed: false, signal: 0, wait: 0, brink: Infinity });

async function setUp(draw, still) {
  const host = fakeHost();
  const materials = pouredOn(host, await loadPhotos(host));
  const scene = new Scene();
  const drive = createDrive(() => 0.4);
  Object.assign(drive, { distance: 500, speed: 30, x: 1 });
  drive.cars = [car(1, 0, 530, 12), car(2, 1, 510, 14, 'van')];
  const drawn = [];
  let target = null;
  const renderer = {
    shadowMap: { autoUpdate: true },
    setRenderTarget(next) { target = next; },
    render(seen) { drawn.push({ target, step: seen.children[0]?.material }); },
  };
  const world = rainyCity(scene, materials);
  world.update(drive, false);
  const post = draw({ renderer, scene, camera: new PerspectiveCamera(), materials, world, still });
  post.resize(400, 200, 2);
  return { post, drive, drawn, done: () => { post.dispose(); world.dispose(); } };
}

test('the film is the last pass, over a picture whose lights are still as strong as they are', async () => {
  const { post, drive, drawn, done } = await setUp(filmed);
  post.render(0.1, drive);
  const [before, last] = drawn.slice(-2);
  assert.equal(last.target, null);
  assert.equal(last.step.toneMapped, true);
  assert.ok('FILMED' in before.step.defines, 'the pass before leaves the tone mapping to it');
  assert.equal(last.step.uniforms.picture.value, before.target.texture);
  assert.deepEqual([before.target.width, before.target.height], [800, 400]);
  assert.deepEqual(last.step.uniforms.size.value.toArray(), [800, 400]);
  assert.equal(last.step.uniforms.fine.value, 2, 'the grain is as coarse on any screen');
  done();
});

test('until stage 6 the picture goes to the screen as it did', async () => {
  const { post, drive, drawn, done } = await setUp(pouring);
  post.render(0.1, drive);
  assert.equal(drawn.at(-1).target, null);
  assert.ok(!('FILMED' in drawn.at(-1).step.defines));
  done();
});

test('the street smears by the player\'s speed, other cars by how fast they go by, the player\'s not at all', async () => {
  const { post, drive, drawn, done } = await setUp(filmed);
  post.render(0.1, drive);
  const { movers, speed, drops, deep } = drawn.at(-1).step.uniforms;
  const open = speed.value / 30;
  assert.ok(open > 0 && open < 1 / 100, 'the shutter is not open for long');
  assert.equal(movers.value.length, MOVERS);
  assert.deepEqual([movers.value[0].x, movers.value[0].y, movers.value[0].w], [1, 0, 0]);
  assert.deepEqual([movers.value[1].x, movers.value[1].y], [laneX(1), -10], 'the nearest first');
  assert.ok(Math.abs(movers.value[1].w - 16 * open) < 1e-9 && Math.abs(movers.value[2].w - 18 * open) < 1e-9);
  assert.ok(movers.value.slice(3).every((mover) => mover.z === 0));
  assert.ok(drops.value, 'and the drops on the lens stay sharp');
  assert.equal(deep.value, 1);

  drive.speed = 0;
  post.render(0.1, drive);
  assert.equal(speed.value, 0, 'nothing smears where nothing moves');
  done();
});

test('a slow device keeps the colors and does without the smear', async () => {
  const { post, drive, drawn, done } = await setUp(filmed);
  post.ease(true);
  post.render(0.1, drive);
  const { uniforms } = drawn.at(-1).step;
  assert.deepEqual([uniforms.speed.value, uniforms.movers.value[1].w, uniforms.deep.value], [0, 0, 0]);
  done();
});

test('the grain moves, unless the player has asked for less motion', async () => {
  for (const still of [false, true]) {
    const { post, drive, drawn, done } = await setUp(filmed, still);
    const { frame, speed } = (post.render(0.1, drive), drawn.at(-1).step.uniforms);
    const before = frame.value;
    post.render(0.1, drive);
    assert.equal(frame.value === before, still);
    assert.equal(speed.value === 0, still);
    done();
  }
});
