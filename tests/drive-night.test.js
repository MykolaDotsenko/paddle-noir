import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Matrix4, Scene, ShaderLib, SpotLight, SRGBColorSpace, Vector3 } from 'three';

import { bloom, copiesFor, glowing } from '../drive/bloom.js';
import { nightCity } from '../drive/city.js';
import { BLOCK, BLOCKS, planCity, TRADES } from '../drive/city-plan.js';
import { BULB, lampsAlong, lampsFrom, APART, REAL, SLOTS } from '../drive/lamps.js';
import { disposeMaterials } from '../drive/materials.js';
import { nightSky, nightStreet, nighttime } from '../drive/night.js';
import { lampLit } from '../drive/photo-materials.js';
import { loadPhotos } from '../drive/photos.js';
import { createDrive } from '../drive/rules.js';
import { neonOf } from '../drive/signs.js';
import { fakeHost } from './support/drive-host.js';

async function night() {
  const host = fakeHost();
  const materials = lampLit(host, await loadPhotos(host));
  const scene = new Scene();
  const drive = createDrive(() => 0.4);
  drive.cars = [{ id: 1, kind: 'van', paint: 2, lane: 0, z: 20, speed: 10, pace: 10, passed: false }];
  return { materials, scene, drive, world: nightCity(scene, materials) };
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

test('every lamp gives its light from where the plan has put it', () => {
  const plan = planCity();

  for (const distance of [0, 23, 25, 130, 555, 777, 905, 1630]) {
    const lit = lampsAlong(distance);
    assert.equal(lit.length, SLOTS);
    const first = Math.floor((distance - 24) / BLOCK);
    const planned = [0, 1, 2, 3].flatMap((at) => plan[(first + at + BLOCKS) % BLOCKS].parts.lamp.map(({ at: [x, , z] }) => [Math.sign(x), distance - (first + at) * BLOCK + z]));
    assert.deepEqual(lit.filter(Boolean).map(({ x, z }) => [Math.sign(x), z]), planned);
    // The shader finds them by their places alone.
    lit.forEach((lamp, slot) => assert.ok(!lamp || Math.abs(lamp.z - (lampsFrom(distance) - slot * APART)) < 1e-9));
  }
});

test('no more lamps are real than there are lights, and each becomes so little by little', () => {
  let before = null;

  for (let distance = 0; distance < 200; distance += 0.25) {
    const lit = lampsAlong(distance);
    assert.ok(lit.filter((lamp) => lamp?.real > 0).length <= REAL);
    const near = lit.filter((lamp) => lamp && Math.abs(lamp.z + 5) < 3.5);
    assert.ok(near.every(({ real }) => real === 1), 'those the player drives under all are');
    const now = new Map(lit.filter(Boolean).map(({ z, real }) => [Math.round((distance - z) * 10), real]));
    for (const [place, real] of now) assert.ok(Math.abs(real - (before?.get(place) ?? real)) < 0.05);
    before = now;
  }
});

test('the lights hang where the nearest lamps do, and go along with the drive', () => {
  const scene = new Scene();
  const renderer = { shadowMap: {} };
  const light = nighttime(scene, renderer);
  const drive = createDrive(() => 0.4);
  const spots = scene.children.filter((thing) => thing instanceof SpotLight);
  const lamps = spots.filter(({ castShadow }) => castShadow);
  assert.equal(lamps.length, REAL);
  assert.equal(spots.length, REAL + 1, 'and the beams of the car');

  for (const distance of [0, 47, 141]) {
    drive.distance = distance;
    light.update(drive);
    const real = lampsAlong(distance).filter((lamp) => lamp?.real > 0);
    const on = lamps.filter(({ intensity }) => intensity > 0);
    assert.deepEqual(on.map(({ position, intensity }) => [position.x, position.y, position.z, intensity]), real.map((lamp) => [lamp.x, BULB.high, lamp.z, BULB.power * lamp.real]));
    assert.ok(on.every(({ position, target }) => position.x === target.position.x && position.z === target.position.z && target.position.y === 0));
  }

  assert.equal(renderer.shadowMap.enabled, true);
  light.dispose();
});

test('the night is dark, and lit from the city', () => {
  const [sky, street] = [nightSky(), nightStreet()];
  const brightest = ({ image: { data } }) => data.reduce((most, half, at) => (at % 4 === 3 ? most : Math.max(most, half)), 0);
  // Half floats: 0x3c00 is 1, 0x3000 an eighth.
  assert.ok(brightest(sky) < 0x3000);
  assert.ok(brightest(street) < 0x3c00 && brightest(street) > 0x3000);
  [sky, street].forEach((texture) => texture.dispose());
});

test('the world tells the shaders of the lamps, but not of those that are real', async () => {
  const { materials, drive, world } = await night();
  drive.distance = 60;
  world.update(drive, false);
  const { lamps, lampsFrom: from } = materials.night;
  assert.equal(from.value, lampsFrom(60));
  lampsAlong(60).forEach((lamp, slot) => assert.deepEqual(lamps.value[slot].toArray(), lamp ? [lamp.x, 1 - lamp.real] : [0, 0]));
  assert.ok(lamps.value.some(({ x, y }) => x !== 0 && y < 0.3) && lamps.value.some(({ y }) => y === 1));
  world.dispose();
});

test('only what stands under the lamps throws a shadow', async () => {
  const { materials: { city }, scene, world } = await night();
  const throws = (kind) => scene.children.find((mesh) => mesh.material === city[kind]).castShadow;
  assert.deepEqual(['signal', 'bridge', 'awning', 'landing', 'carPaint'].map(throws), [true, true, true, true, true]);
  assert.deepEqual(['brick', 'trim', 'lamp', 'road', 'flame'].map(throws), [false, false, false, false, false]);
  world.dispose();
});

test('flames come out of the exhausts, longer as the car gains speed', async () => {
  const { materials: { city }, scene, drive, world } = await night();
  const flames = scene.children.find((mesh) => mesh.material === city.flame);
  const pipes = scene.children.find((mesh) => mesh.material === city.carDark);
  const matrix = new Matrix4();
  const long = (number) => { flames.getMatrixAt(number, matrix); return new Vector3().setFromMatrixScale(matrix).z; };
  drive.cars[0].z = 1e4;
  world.update(drive, false);
  assert.equal(flames.count, 2, 'a car out of sight has none');
  assert.equal(pipes.count, 6);
  drive.cars[0].z = 20;

  const run = (gain) => {
    for (let frame = 0; frame < 30; frame += 1) {
      drive.speed += gain / 60;
      drive.distance += drive.speed / 60;
      world.update(drive, false);
    }
    return long(3);
  };
  const [idle, pushed] = [run(0), run(9)];
  assert.ok(pushed > idle * 2, `${pushed} to ${idle}`);
  assert.equal(flames.count, 4);
  assert.ok(long(0) < idle * 1.3, 'the traffic takes it easy');

  world.leave('car');
  assert.equal(flames.count, 2);
  world.leave(null);
  assert.equal(flames.count, 4);
  world.dispose();
});

test('all of the street knows of the lamps, and what shines does so far above white', async () => {
  const { materials, world } = await night();
  const { city } = materials;
  const uniformsOf = (material) => {
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('diffuseColor.rgb * lamplight('));
    return shader.uniforms;
  };

  for (const [kind, material] of Object.entries(city)) {
    if (!['signs', 'flame', 'sash'].includes(kind)) {
      assert.ok('NIGHT' in material.defines, kind);
      assert.equal(uniformsOf(material).lamps, materials.night.lamps);
    }
  }

  assert.ok(uniformsOf(city.lamp).shining.value.x > 20);
  assert.ok(uniformsOf(city.signal).shining.value.y > 5);
  assert.equal(uniformsOf(city.awning).shining.value.length(), 0, 'a white awning is no lamp');
  assert.ok(city.signs.emissiveIntensity > 2);
  assert.ok(materials.textures.includes(city.signs.emissiveMap));

  let gone = 0;
  city.signs.emissiveMap.addEventListener('dispose', () => { gone += 1; });
  world.dispose();
  disposeMaterials(materials);
  assert.equal(gone, 1);
});

test('a sign shines in its own color, pure', () => {
  const hue = (word) => neonOf(TRADES.find((trade) => trade.word === word)).getHSL({}, SRGBColorSpace).h * 360;
  assert.ok(hue('PHARMACY') > 130 && hue('PHARMACY') < 170);
  assert.ok(hue('OPTICIAN') > 170 && hue('OPTICIAN') < 200);
  assert.ok(hue('SHOES') > 30 && hue('SHOES') < 60, 'a dark board has its color in the letters');
  assert.ok(TRADES.every((trade) => neonOf(trade) instanceof Color && neonOf(trade).getHSL({}, SRGBColorSpace).s > 0.99));
});

test('the glow is made of ever smaller copies, and put together on the way back', () => {
  assert.deepEqual([200, 720, 1440, 2880, 9000].map(copiesFor), [4, 6, 7, 7, 7]);
  const { renderer, drawn } = fakeRenderer();
  const lights = bloom(renderer);
  lights.resize(800, 400);
  const picture = { texture: { name: 'picture' }, width: 800, height: 400 };
  lights.render(picture);
  assert.deepEqual(drawn.map(({ target }) => target.width), [400, 200, 100, 50, 25, 50, 100, 200, 400]);
  assert.equal(new Set(drawn.map(({ target }) => target)).size, 9, 'nothing is read where it is written');
  assert.equal(drawn.at(-1).target.texture, lights.glow);
  lights.dispose();
});

test('at night the glow is laid over the street once it is drawn', async () => {
  const { materials, scene, drive, world } = await night();
  const { renderer, drawn } = fakeRenderer();
  world.update(drive, false);
  const { PerspectiveCamera } = await import('three');
  const post = glowing({ renderer, scene, camera: new PerspectiveCamera(), materials, world });
  post.resize(400, 200, 1);
  post.render(0.1, drive);
  const last = drawn.at(-1);
  assert.equal(last.target, null);
  assert.ok('GLOWING' in last.step.defines);
  assert.equal(last.step.uniforms.glow.value, drawn.at(-2).target.texture);
  assert.ok(drawn.findLastIndex((pass) => pass.scene === scene) < drawn.length - 8);
  post.dispose();
  world.dispose();
});
