import test from 'node:test';
import assert from 'node:assert/strict';
import { InstancedMesh, Matrix4, Scene, Vector3 } from 'three';

import { city, rowOf, signsOf } from '../drive/city.js';
import { matte } from '../drive/city-materials.js';
import { BLOCK, BLOCKS, CENTER, FACE, HALF_ROAD, PART_KINDS, planCity, SHOP_TALL, TRADES } from '../drive/city-plan.js';
import { disposeMaterials } from '../drive/materials.js';
import { createDrive } from '../drive/rules.js';
import * as shapes from '../drive/shapes.js';
import { layOut, paintSigns, SHEET } from '../drive/signs.js';
import { fakeHost } from './support/drive-host.js';

const FACADES = ['brick', 'plaster', 'panel', 'office'];
const plan = planCity();

function build() {
  const scene = new Scene();
  const materials = matte(fakeHost());
  const world = city(scene, materials);
  const drive = createDrive(() => 0.4);
  const at = (distance, braking = false) => {
    const move = distance - drive.distance;
    drive.distance = distance;
    drive.cars.forEach((car) => { car.z += move; });
    world.update(drive, braking);
  };
  return { scene, materials, world, drive, at };
}

/** Every part drawn at this moment, as `[x, y, z]` where it stands in the scene, the farthest first. */
function standing(scene) {
  const [matrix, place] = [new Matrix4(), new Vector3()];
  return scene.children.filter((mesh) => mesh instanceof InstancedMesh && mesh.visible).flatMap((mesh) => Array.from({ length: mesh.count }, (_, number) => {
    mesh.getMatrixAt(number, matrix);
    return place.setFromMatrixPosition(matrix).add(mesh.position).toArray();
  })).sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
}

test('the same seed plans the same city, and another seed another', () => {
  assert.deepEqual(planCity(), plan);
  assert.notDeepEqual(planCity(7), plan);
  assert.equal(plan.length, BLOCKS);
});

test('every block has all that a street has', () => {
  for (const { parts, signs } of plan) {
    for (const kind of ['trim', 'glass', 'shop', 'awning', 'landing', 'flight', 'cooler', 'tank', 'antenna', 'lamp', 'signal', 'wire', 'line']) {
      assert.ok(parts[kind].length > 0, `no ${kind}`);
    }

    assert.ok(signs.filter(({ upright }) => upright).length >= 8);
  }

  assert.equal(plan.filter(({ parts }) => parts.bridge.length > 0).length, 2);
});

test('houses stand wall to wall along the block, each unlike the last in height and facade', () => {
  for (const { parts } of plan) {
    for (const side of [-1, 1]) {
      const row = FACADES.flatMap((facade) => parts[facade].map((part) => ({ facade, ...part })))
        .filter(({ at, size }) => Math.sign(at[0]) === side && Math.abs(Math.abs(at[0]) - size[0] / 2 - FACE) < 1e-6 && at[1] * 2 - size[1] < 1e-6)
        .sort((a, b) => b.at[2] - a.at[2]);
      assert.equal(row.length, 6);
      assert.equal(new Set(row.map(({ facade }) => facade)).size, FACADES.length, 'all four facades');
      let end = 0;

      row.forEach((house, number) => {
        assert.ok(Math.abs(house.at[2] + house.size[2] / 2 - end) < 1e-6);
        end = house.at[2] - house.size[2] / 2;

        if (number > 0) {
          assert.notEqual(house.facade, row[number - 1].facade);
          assert.notEqual(house.size[1], row[number - 1].size[1]);
        }
      });

      assert.ok(Math.abs(end + 87) < 1e-6);
    }
  }
});

test('nothing but the road, wires, lamps and the bridge reaches over the road, and those clear of the cars', () => {
  for (const { parts, signs } of plan) {
    for (const kind of PART_KINDS.filter((name) => !['road', 'line', 'wire', 'bridge', 'lamp', 'signal', 'walk'].includes(name))) {
      for (const { at, size } of parts[kind]) {
        assert.ok(Math.abs(at[0]) - (kind === 'landing' || kind === 'awning' ? 1.3 : size[0] / 2) > HALF_ROAD + 1, `${kind} at ${at}`);
      }
    }

    assert.ok(parts.wire.every(({ at, size }) => at[1] - size[1] > 7));
    assert.ok(signs.every(({ word, at }) => word === CENTER.word || Math.abs(at[0]) > HALF_ROAD + 1));
  }

  for (const shape of [shapes.bridge(), shapes.signal(), shapes.lamp()]) {
    const place = shape.attributes.position;

    for (let vertex = 0; vertex < place.count; vertex += 1) {
      // The lamp and the signal stand at the kerb, 0.75 into the pavement; the bridge at the middle.
      const across = shape.boundingBox ? 0 : place.getX(vertex);
      assert.ok(place.getY(vertex) > 5 || across > HALF_ROAD || across < 1, 'low over a lane');
    }
  }
});

test('no two shops next to each other sell the same', () => {
  for (const { signs } of plan) {
    for (const side of [-1, 1]) {
      const boards = signs.filter(({ upright, word, at }) => !upright && word !== CENTER.word && Math.sign(at[0]) === side).sort((a, b) => b.at[2] - a.at[2]);
      assert.ok(boards.length >= 6);
      assert.ok(boards.every(({ word }, number) => word !== boards[number + 1]?.word));
    }
  }
});

test('no upright sign runs into a balcony', () => {
  for (const { parts, signs } of plan) {
    const balconies = parts.trim.filter(({ size }) => Math.abs(size[2] - 2.7) < 1e-6);

    for (const sign of signs.filter(({ upright }) => upright)) {
      assert.ok(balconies.every(({ at }) => Math.sign(at[0]) !== Math.sign(sign.at[0]) || Math.abs(at[2] - sign.at[2]) > 1.35 || Math.abs(at[1] - sign.at[1]) > sign.tall / 2 + 0.6), sign.word);
      assert.ok(sign.at[1] - sign.tall / 2 > SHOP_TALL, 'it hangs above the shops');
    }
  }
});

test('every word has a place of its own on the sheet, and all fit', () => {
  const cells = [...layOut().values()];
  assert.equal(cells.length, TRADES.length * 2 + 1);

  for (const cell of cells) {
    assert.ok(cell.x >= 4 && cell.y >= 4 && cell.x + cell.wide <= SHEET.wide - 4 && cell.y + cell.tall <= SHEET.tall - 4, `${cell.word} is off the sheet`);
    assert.ok(cells.every((other) => other === cell
      || other.x >= cell.x + cell.wide + 8 || cell.x >= other.x + other.wide + 8
      || other.y >= cell.y + cell.tall + 8 || cell.y >= other.y + other.tall + 8), `${cell.word} is written over`);
  }
});

test('every sign is in English', () => {
  assert.ok([...TRADES, CENTER].every(({ word }) => /^[A-Z]+$/.test(word)));
  assert.equal(new Set(TRADES.map(({ word }) => word)).size, TRADES.length);
});

test('the signs are painted letter by letter, and as words', () => {
  const host = fakeHost();
  paintSigns(host.canvas);
  const texts = host.written.map(({ text }) => text);
  assert.ok(texts.includes('PHARMACY') && texts.includes(CENTER.word));
  assert.equal(texts.length, TRADES.length + 1 + TRADES.reduce((sum, { word }) => sum + word.length, 0));
  assert.throws(() => paintSigns(() => ({ getContext: () => null })), /No canvas/);
});

test('a sign faces the way it is read from', () => {
  const sign = (right) => ({ word: 'CINEMA', upright: false, at: [0, 5, 0], right, wide: 2, tall: 1 });
  const normal = (right) => [...signsOf([sign(right)], layOut()).attributes.normal.array.slice(0, 3)].map(Math.round);
  assert.deepEqual(normal([1, 0, 0]), [0, 0, 1], 'read from left to right by whoever comes up the street');
  assert.deepEqual(normal([0, 0, 1]).map(Math.abs), [1, 0, 0]);
  assert.equal(normal([0, 0, 1])[0], -1, 'the right side of the street faces left');
  assert.throws(() => signsOf([{ ...sign([1, 0, 0]), word: 'NOTHING' }], layOut()), /No sign says/);
});

/** Whether both hold the same places, give or take a float's rounding. */
function sameStreet(one, other) {
  assert.equal(one.length, other.length);
  const heap = new Map();
  const key = (place) => place.map((value) => Math.round(value * 10)).join(' ');
  one.forEach((place) => heap.set(key(place), place));
  // A place on the edge between two keys may be under either.
  const found = ([x, y, z]) => [-0.03, 0, 0.03].some((a) => [-0.03, 0, 0.03].some((b) => [-0.03, 0, 0.03].some((c) => heap.has(key([x + a, y + b, z + c])))));
  assert.deepEqual(other.filter((place) => !found(place)), []);
}

test('it is drawn in a few dozen calls', () => {
  const { scene, at } = build();

  for (let distance = 0; distance < BLOCKS * BLOCK; distance += 50) {
    at(distance);
    assert.ok(scene.children.filter(({ visible }) => visible).length <= 36);
  }
});

test('eight blocks go round: 800 meters on the street is the same, and nothing jumps where they change', () => {
  const { scene, drive, at } = build();
  drive.cars = [];
  at(310);
  const here = standing(scene);
  at(310 + BLOCKS * BLOCK * 5);
  sameStreet(here, standing(scene));

  // Just before and just after a block leaves, a few meters behind the camera at its farthest: whatever is between the camera and the haze stays put.
  const near = () => standing(scene).filter(([, , z]) => z < 11.513 && z > -270.017);
  at(BLOCK + 24 - 1e-6);
  const before = near();
  at(BLOCK + 24);
  const after = near();
  assert.ok(before.length > 3000);
  sameStreet(before, after);
});

test('cars are drawn with the rest, and the player\'s brake lights light up', () => {
  const { scene, materials, drive, at } = build();
  at(0);
  const cars = scene.children.filter((mesh) => mesh.material === materials.city.car);
  const many = () => cars.reduce((sum, mesh) => sum + (mesh.visible ? mesh.count : 0), 0);
  const before = many();
  drive.cars.shift();
  at(0);
  assert.equal(many(), before - 1);

  // The player's car is the first model.
  const brakes = () => cars[0].geometry.attributes.life.getY(0);
  assert.equal(brakes(), 0);
  at(0, true);
  assert.equal(brakes(), 1);
});

test('the city needs materials of its own, and lets go of all it made', () => {
  const { scene, materials, world, at } = build();
  at(0);
  assert.throws(() => city(new Scene(), {}), /nothing to be made of/);
  let gone = 0;
  materials.city.signs.map.addEventListener('dispose', () => { gone += 1; });
  scene.children.filter((mesh) => mesh instanceof InstancedMesh).forEach((mesh) => mesh.addEventListener('dispose', () => { gone += 1; }));
  const meshes = scene.children.filter((mesh) => mesh instanceof InstancedMesh).length;
  world.dispose();
  disposeMaterials(materials);
  assert.equal(gone, meshes + 1);
  assert.equal(rowOf([]).count, 0);
});
