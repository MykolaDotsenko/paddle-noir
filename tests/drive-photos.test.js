import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DataUtils, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, ShaderLib, Texture } from 'three';

import { BLOCK, PART_KINDS } from '../drive/city-plan.js';
import { deepCity } from '../drive/city.js';
import { corners } from '../drive/corners.js';
import { daytime, skyPicture, streetPicture, SUN } from '../drive/daylight.js';
import { disposeMaterials } from '../drive/materials.js';
import { EASES, Pace } from '../drive/pace.js';
import { photographed } from '../drive/photo-materials.js';
import { fitRing, loadPhotos, PHOTOS, photosOf, photoUrl, RING } from '../drive/photos.js';
import { createDrive } from '../drive/rules.js';
import { dress } from '../drive/surface.js';
import { blotches, marksTexture, noiseTexture } from '../drive/wear.js';
import { fakeHost } from './support/drive-host.js';

const LAYERS = ['color', 'relief', 'rough'];

async function wear() {
  const host = fakeHost();
  return { host, materials: photographed(host, await loadPhotos(host)) };
}

test('every photo lies next to the game in three layers, and says where it is from', () => {
  const sources = readFileSync('drive/textures/SOURCES.md', 'utf8');
  assert.match(sources, /CC0/);

  for (const name of Object.keys(PHOTOS)) {
    assert.ok(sources.includes(`${name}-*.jpg`));

    for (const layer of LAYERS) {
      const file = fileURLToPath(photoUrl(name, layer));
      assert.ok(existsSync(file), file);
      assert.deepEqual([...readFileSync(file).subarray(0, 2)], [0xff, 0xd8], 'a JPEG');
    }
  }

  assert.equal(readdirSync('drive/textures').length, Object.keys(PHOTOS).length * 3 + 1, 'and nothing else does');
});

test('a pattern meets itself where the ring of blocks closes', () => {
  for (const { meters } of Object.values(PHOTOS)) {
    const across = fitRing(meters);
    const times = RING / across;
    assert.ok(Math.abs(times - Math.round(times)) < 1e-9 && Math.round(times) % 4 === 0);
    assert.ok(Math.abs(across / meters - 1) < 0.02, 'and is hardly stretched for it');
  }
});

test('the photos are fetched once each, colors as colors and the rest as numbers', async () => {
  const host = fakeHost();
  const photos = photosOf(await loadPhotos(host));
  assert.equal(new Set(host.fetched).size, 12);
  assert.equal(host.fetched.length, 12);
  assert.equal(photos.brick.color.colorSpace, 'srgb');
  assert.equal(photos.brick.relief.colorSpace, '');
  assert.ok(photos.paving.rough.image.url.endsWith('paving-rough.jpg'));
});

test('the blotches repeat without a seam and are the same every time', () => {
  let at = 0;
  const random = () => (at = (at * 0.7548776662466927 + 0.31) % 1);
  const size = 64;
  const picture = blotches(size, 4, random);
  let [inside, seam] = [0, 0];

  for (let row = 0; row < size; row += 1) {
    inside = Math.max(inside, Math.abs(picture[row * size + 30] - picture[row * size + 31]));
    seam = Math.max(seam, Math.abs(picture[row * size] - picture[row * size + size - 1]));
  }

  assert.ok(picture.every((value) => value >= 0 && value <= 1));
  assert.ok(seam < inside * 2.5);
  assert.deepEqual(noiseTexture().image.data.slice(0, 400), noiseTexture().image.data.slice(0, 400));
});

test('cracks go to the red of the sheet and scratches to the green', () => {
  const host = fakeHost();
  marksTexture(host.canvas);
  const colors = host.strokes.map(({ color }) => color);
  assert.ok(colors.some((color) => /^rgb\(\d+, 0, 0\)$/.test(color)) && colors.some((color) => /^rgb\(0, \d+, 0\)$/.test(color)));
  assert.ok(colors.every((color) => /^rgb\((\d+, 0|0, \d+), 0\)$/.test(color)));
  assert.throws(() => marksTexture(() => ({ getContext: () => null })), /No canvas/);
});

test('there is a material to every part of the city, each with a shader of its own', async () => {
  const { materials } = await wear();

  for (const kind of [...PART_KINDS, 'signs', 'carPaint', 'carGlass', 'carDark', 'carLamp']) {
    assert.ok(materials.city[kind] instanceof MeshStandardMaterial, kind);
  }

  // Three shares a program between materials that name it alike, so what differs must be named apart.
  const programs = new Map();
  const library = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };

  for (const material of Object.values(materials.city)) {
    const shader = { ...library, uniforms: {} };
    material.onBeforeCompile(shader);
    const key = material.customProgramCacheKey();
    assert.equal(programs.get(key) ?? shader.fragmentShader, shader.fragmentShader, key);
    programs.set(key, shader.fragmentShader);
  }

  assert.ok(programs.size >= 9);
});

test('what is added to three\'s shader finds its place there', () => {
  // A new version of three may rename a piece; a replacement that finds nothing would pass in silence.
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  dress(new MeshPhysicalMaterial(), 'test', 'void make(vec3 paint) {}', { along: { value: 5 } }, { BODY: '' }).onBeforeCompile(shader);
  assert.equal(shader.uniforms.along.value, 5);
  assert.match(shader.vertexShader, /varying vec3 vPlace;[\s\S]*void main\(\)[\s\S]*vPlace = /);

  for (const piece of ['make(vColor.rgb);', 'float roughnessFactor = madeRough;', 'bodyToView(madeNormal)', 'totalEmissiveRadiance += madeGlow;', 'material.clearcoat *= madeGloss;', 'void make(vec3 paint) {}']) {
    assert.ok(shader.fragmentShader.includes(piece), piece);
  }
});

test('patterns stay on the street, and on a car on its body, as they move', async () => {
  const { materials } = await wear();
  const scene = new Scene();
  const world = deepCity(scene, materials);
  const drive = createDrive(() => 0.4);
  drive.distance = 330;
  drive.cars = [{ id: 1, kind: 'van', paint: 2, lane: 0, z: 370, speed: 10, pace: 10, passed: false }];
  world.update(drive, false);
  assert.equal(materials.along.value, 3 * BLOCK);

  const paint = scene.children.find((mesh) => mesh.material === materials.city.carPaint);
  const marks = () => ['bodyAt', 'bodySize', 'bodySeed'].map((name) => [...paint.geometry.attributes[name].array.slice(0, 12)]);
  const before = marks();
  drive.x += 2;
  drive.distance += 5;
  world.update(drive, false);
  assert.deepEqual(marks(), before);

  // Eight blocks on, the street is the same one.
  drive.distance = 330 + RING;
  world.update(drive, false);
  assert.equal(materials.along.value, 3 * BLOCK);
  assert.ok(!scene.children.some((mesh) => mesh.material === materials.city.sash), 'the bars of a window are in its glass');
  world.dispose();
});

test('all that the photos took is given back', async () => {
  const { materials } = await wear();
  const gone = new Set();
  const all = [...materials.textures, materials.city.signs.map];
  all.forEach((texture) => texture.addEventListener('dispose', () => gone.add(texture)));
  disposeMaterials(materials);
  assert.ok(all.every((texture) => texture instanceof Texture && gone.has(texture)));
  assert.equal(all.length, 15);
});

test('the sun stands over the street, and its shadows move by whole pixels', () => {
  const scene = new Scene();
  const light = daytime(scene, { shadowMap: {} });
  const sun = scene.children.find((child) => child.isDirectionalLight);
  assert.ok(sun.castShadow && SUN.y > 0.7 && SUN.z > 0);

  const places = [0, 0.01, 3, 700.5, 123456.7].map((distance) => {
    light.update({ distance });
    // Where a fixed point of the street falls on the map: only by whole pixels may that change.
    const slant = Math.hypot(SUN.x, SUN.y);
    const { top, bottom } = sun.shadow.camera;
    return ((distance - sun.target.position.z) * slant) / ((top - bottom) / sun.shadow.mapSize.y);
  });
  const parts = places.map((place) => place - places[0]);
  assert.ok(parts.every((part) => Math.abs(part - Math.round(part)) < 1e-3), String(parts));
  light.dispose();
});

test('the sky is blue above and hazy below, and the street under it darker', () => {
  const at = (texture, x, y) => {
    const { data, width, height } = texture.image;
    const from = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
    return [...data.slice(from, from + 3)].map((half) => DataUtils.fromHalfFloat(half));
  };
  const sky = skyPicture();
  const [up, low] = [at(sky, 0.1, 0.97), at(sky, 0.1, 0.51)];
  assert.ok(up[2] > up[0] * 1.5 && low[0] > up[0]);
  const street = streetPicture();
  assert.ok(at(street, 0.5, 0.2)[1] < 0.3 && at(street, 0.5, 0.95)[1] > 0.8);
});

test('the corners are shaded at half the size, unless a slow device is spared', () => {
  const targets = [];
  const renderer = { setRenderTarget: (target) => targets.push(target), render() {} };
  const post = corners({ renderer, scene: new Scene(), camera: new PerspectiveCamera(50, 1, 0.5, 600) });
  post.resize(401, 300, 2);
  post.render(0);
  assert.deepEqual(targets.map((target) => target && [target.width, target.height]), [[802, 600], [401, 300], [401, 300], null]);
  targets.length = 0;
  post.ease(true);
  post.render(0);
  assert.equal(targets.length, 2);
  post.dispose();
});

/** @returns the levels it went through */
function run(pace, frames) {
  const seen = [];
  frames.forEach(([count, took]) => {
    for (let frame = 0; frame < count; frame += 1) {
      const eased = pace.tell(typeof took === 'function' ? took() : took);
      if (eased) seen.push(EASES.indexOf(eased));
    }
  });
  return seen;
}

test('a fast device gives up nothing, and a pause is no slow frame', () => {
  assert.deepEqual(run(new Pace(), [[500, 16.7], [5, 60_000], [500, 16.7]]), []);
});

test('a slow device gives up one thing after another until it keeps pace', () => {
  const pace = new Pace();
  const costs = [40, 30, 17, 9];
  assert.deepEqual(run(pace, [[1000, () => costs[pace.level]]]), [1, 2]);
  // Later on, in a heavier street, it can still give up the rest.
  assert.deepEqual(run(pace, [[200, () => [40, 30, 28, 15][pace.level]]]), [3]);
  assert.deepEqual(run(pace, [[300, 30]]), [], 'and there is nothing more');
});

test('where giving up does not help it is taken back', () => {
  // Such as a phone that saves its battery by drawing 30 frames a second, whatever they cost.
  assert.deepEqual(run(new Pace(), [[1000, 33.3]]), [1, 0]);
});

test('a device that crawls goes to the last ease at once, and starts over at another stage', () => {
  const pace = new Pace();
  assert.deepEqual(run(pace, [[10, 700]]), [3]);
  pace.reset();
  assert.equal(pace.level, 0);
  assert.deepEqual(run(pace, [[10, 700]]), [3]);
});
