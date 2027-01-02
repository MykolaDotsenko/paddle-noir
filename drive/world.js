import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh } from 'three';

import { bendMaterial } from './bend.js';
import { SIGHT } from './light.js';
import { laneX, ROAD, SIZES } from './rules.js';
import { yawOf } from './slide.js';
import { later, stepFor } from './stages.js';

/**
 * What stands on the street: the road, the houses and the cars. The player's car is always at the
 * middle of the scene and the street comes toward it, so however far one drives nothing drifts
 * out of a float's reach. Ahead is -z.
 *
 * @import { BufferGeometry, Material, Scene } from 'three'
 * @import { Materials } from './materials.js'
 * @import { CarKind, Drive, TrafficCar } from './rules.js'
 *
 * @typedef {object} World
 * @property {(drive: Drive, braking: boolean) => void} update
 * @property {(out: 'road' | 'car' | null) => void} [leave] draws from now on without the road itself, or without the player's car and what is too small to be missed in its paint; null for everything
 * @property {() => void} dispose
 *
 * @typedef {{ mesh: Mesh, number: number }} House
 *
 * @typedef {'paint' | 'glass' | 'dark' | 'brake' | 'lamp'} CarRole what a part of a car is made of
 * @typedef {{ role: CarRole, size: [number, number, number], at: [number, number, number] }} CarPart
 */

/** @param {TrafficCar} car @returns {number} how far it is turned as it changes lanes */
export const turnOf = ({ x, lane, speed }) => Math.max(-1, Math.min(1, x - laneX(lane))) * Math.min(0.13, 1.6 / Math.max(6, speed));

/** @param {TrafficCar} car @returns {number} its signal while it is lit: it goes on and off by how far the car has come */
export const blinks = ({ signal, z }) => (signal !== 0 && (z / 8) % 1 < 0.6 ? signal : 0);

const HALF_ROAD = (ROAD.lanes * ROAD.laneWidth) / 2 + 0.8;
const WALK = 3.6;
/** How far behind the player the street goes on: past the camera. */
const TAIL = 24;
const LONG = SIGHT + TAIL + 16;
const DASH = Object.freeze({ long: 3, every: 9 });
const PLOT = 17;
/** Cars are drawn this far back and ahead. */
export const reaches = Object.freeze({ behind: TAIL, ahead: SIGHT + 10 });

/** @param {number} number @param {number} salt @returns {number} 0 to 1, always the same for the same two */
export function chance(number, salt) {
  let mixed = Math.imul(number, 374761393) + Math.imul(salt, 668265263);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}

/** @param {CarKind} kind @returns {CarPart[]} the boxes it is made of, its nose toward -z */
export function carParts(kind) {
  const { wide, long } = SIZES[kind];
  const van = kind === 'van';
  const [sill, roof] = van ? [1.05, 2.15] : [0.78, 1.36];
  /** @type {CarPart[]} */
  const parts = [
    { role: 'paint', size: [wide, sill - 0.28, long], at: [0, (sill + 0.28) / 2, 0] },
    { role: van ? 'paint' : 'glass', size: [wide * 0.88, roof - sill, long * (van ? 0.72 : 0.5)], at: [0, (roof + sill) / 2, long * (van ? 0.13 : 0.06)] },
  ];

  if (van) {
    parts.push({ role: 'glass', size: [wide * 0.86, (roof - sill) * 0.72, long * 0.14], at: [0, sill + (roof - sill) * 0.36, -long * 0.29] });
    parts.push({ role: 'glass', size: [wide * 0.7, (roof - sill) * 0.42, 0.06], at: [0, roof - 0.42, long * 0.49] });
  } else {
    parts.push({ role: 'paint', size: [wide * 0.84, 0.07, long * 0.42], at: [0, roof + 0.03, long * 0.06] });
  }

  for (const side of [-1, 1]) {
    parts.push({ role: 'brake', size: [0.42, 0.16, 0.08], at: [side * (wide / 2 - 0.3), sill - 0.16, long / 2] });
    parts.push({ role: 'lamp', size: [0.4, 0.15, 0.08], at: [side * (wide / 2 - 0.3), sill - 0.2, -long / 2] });

    for (const end of [-1, 1]) {
      parts.push({ role: 'dark', size: [0.26, 0.62, 0.62], at: [side * (wide / 2 - 0.1), 0.31, end * long * 0.31] });
    }
  }

  return parts;
}

/**
 * Everything out of plain boxes.
 *
 * @param {Scene} scene
 * @param {Materials} materials
 * @returns {World}
 */
function boxes(scene, materials) {
  // One box, stretched to whatever is needed.
  const box = new BoxGeometry(1, 1, 1);
  // What runs along the street has joints enough to follow a bend.
  const strip = new BoxGeometry(1, 1, 1, 1, 1, 40);
  /** @type {InstancedMesh[]} */
  const rows = [];

  /**
   * @param {Material} material
   * @param {[number, number, number]} size
   * @param {[number, number, number]} at its middle
   * @param {{ add: (mesh: Mesh) => unknown }} [to]
   */
  const block = (material, [wide, tall, long], [x, y, z], to = scene) => {
    const mesh = new Mesh(long === LONG ? strip : box, material);
    mesh.scale.set(wide, tall, long);
    mesh.position.set(x, y, z);
    to.add(mesh);
    return mesh;
  };

  // The street itself is the same all along, so it stays where it is.
  const middle = TAIL - LONG / 2;
  block(materials.ground, [260, 0.2, LONG], [0, -0.16, middle]);
  block(materials.road, [HALF_ROAD * 2, 0.2, LONG], [0, -0.1, middle]);

  for (const side of [-1, 1]) {
    block(materials.line, [0.14, 0.02, LONG], [side * (HALF_ROAD - 0.65), 0.01, middle]);
    block(materials.kerb, [0.3, 0.34, LONG], [side * (HALF_ROAD + 0.15), 0, middle]);
    block(materials.walk, [WALK, 0.3, LONG], [side * (HALF_ROAD + 0.3 + WALK / 2), 0, middle]);
  }

  // The dashes between the lanes slide back by up to one, then begin again.
  const count = Math.ceil(LONG / DASH.every) + 1;
  const dashes = new InstancedMesh(box, materials.line, count * (ROAD.lanes - 1));
  const place = new Matrix4();
  rows.push(dashes);

  for (let line = 1; line < ROAD.lanes; line += 1) {
    for (let at = 0; at < count; at += 1) {
      place.makeScale(0.14, 0.02, DASH.long).setPosition((laneX(line - 1) + laneX(line)) / 2, 0.01, TAIL - at * DASH.every);
      dashes.setMatrixAt((line - 1) * count + at, place);
    }
  }

  dashes.frustumCulled = false;
  scene.add(dashes);

  // The houses: one to a plot on each side. What stands on a plot depends on its number alone.
  /** @type {House[]} */
  const houses = [];
  const plots = Math.ceil(LONG / PLOT) + 1;

  for (let at = 0; at < plots * 2; at += 1) {
    houses.push({ mesh: block(materials.houses[0], [1, 1, 1], [0, 0, 0]), number: NaN });
  }

  /** @param {number} distance */
  const settle = (distance) => {
    const first = Math.floor((distance - TAIL) / PLOT);

    houses.forEach((house, at) => {
      const plot = first + Math.floor(at / 2);
      const side = at % 2 === 0 ? -1 : 1;
      const number = plot * 2 + (at % 2);

      if (house.number !== number) {
        const [wide, tall, deep] = [9 + chance(number, 1) * 6, 6 + chance(number, 2) ** 2 * 26, 10 + chance(number, 3) * 6];
        house.number = number;
        house.mesh.material = materials.houses[Math.floor(chance(number, 4) * materials.houses.length)];
        house.mesh.scale.set(deep, tall, wide);
        house.mesh.position.set(side * (HALF_ROAD + WALK + 1.2 + chance(number, 5) * 2 + deep / 2), tall / 2, 0);
      }

      house.mesh.position.z = distance - (plot + 0.5) * PLOT;
    });
  };

  /** @param {CarKind} kind @param {Material} paint @param {Material} brake */
  const build = (kind, paint, brake) => {
    const car = new Group();
    const wear = { paint, brake, glass: materials.glass, dark: materials.wheel, lamp: materials.lamp };

    for (const { role, size, at } of carParts(kind)) {
      block(wear[role], size, at, car).userData.role = role;
    }

    scene.add(car);
    return car;
  };

  // The player's own brake lights go on and off by themselves.
  const brake = materials.brake.clone();
  const lacquer = /** @type {import('three').MeshLambertMaterial} */ (materials.own.clone());
  const own = build('car', lacquer, brake);
  const amber = bendMaterial(materials.brake.clone());

  if ('color' in amber) {
    /** @type {import('three').MeshLambertMaterial} */ (amber).color.setRGB(3.4, 1.3, 0.05);
  }

  const dark = 'color' in brake ? /** @type {import('three').MeshLambertMaterial} */ (brake).color.clone() : null;
  /** @type {Map<string, Group>} */
  const parked = new Map();

  /** @param {number} id @param {CarKind} kind @param {number} paint */
  const carOf = (id, kind, paint) => {
    // Each place in the traffic keeps one car of each kind, painted as it comes round.
    const key = `${id} ${kind}`;
    const kept = parked.get(key) ?? build(kind, materials.paints[paint], materials.brake);
    parked.set(key, kept);
    return kept;
  };

  return {
    update(drive, braking) {
      settle(drive.distance);
      dashes.position.z = drive.distance % DASH.every;

      lacquer.color?.setHex(drive.livery);
      own.position.set(drive.x, drive.up, 0);
      own.rotation.x = drive.up > 0 ? drive.rise * 0.018 : 0;
      own.rotation.y = -yawOf(drive);

      if (dark) {
        /** @type {import('three').MeshLambertMaterial} */ (brake).color.copy(dark).multiplyScalar(braking ? 6 : 1);
      }

      for (const car of parked.values()) {
        car.visible = false;
      }

      for (const one of drive.cars) {
        const { id, kind, paint, x, z } = one;
        const car = carOf(id, kind, paint);
        const signal = blinks(one);

        for (const part of car.children) {
          if (part.userData.role === 'paint') {
            /** @type {Mesh} */ (part).material = materials.paints[paint];
          } else if (part.userData.role === 'brake') {
            /** @type {Mesh} */ (part).material = signal !== 0 && Math.sign(part.position.x) === signal ? amber : materials.brake;
          }
        }

        car.visible = drive.distance - z < TAIL && z - drive.distance < SIGHT + 10;
        const over = one.flung?.roll ?? 0;
        car.position.set(x + 0.6 * Math.sin(over), (one.flung?.up ?? 0) + 0.6 * (1 - Math.cos(over)), drive.distance - z);
        car.rotation.z = over;
        car.rotation.y = turnOf(one);
      }
    },
    dispose() {
      box.dispose();
      strip.dispose();
      brake.dispose();
      lacquer.dispose();
      amber.dispose();
      rows.forEach((row) => row.dispose());
    },
  };
}

/** @type {Readonly<Record<number, (scene: Scene, materials: Materials) => World>>} */
export const WORLD_STEPS = Object.freeze({
  0: boxes,
  1: later(async () => (await import('./city.js')).city),
  2: later(async () => (await import('./city.js')).deepCity),
  4: later(async () => (await import('./city.js')).nightCity),
  5: later(async () => (await import('./downpour.js')).rainyCity),
});

/** @param {number} stage @param {Scene} scene @param {Materials} materials @returns {World} */
export const createWorld = (stage, scene, materials) => stepFor(WORLD_STEPS, stage)(scene, materials);
