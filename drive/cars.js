import { Color, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';

import { modelOf } from './car-models.js';
import { TRAFFIC } from './materials.js';
import { turnAt } from './course.js';
import { PACE, rush } from './rules.js';
import { flame } from './shapes.js';
import { SLEW, yawOf } from './slide.js';
import { blinks, reaches, turnOf } from './world.js';

/**
 * Every car on the street. Cars of one model are drawn in one call, and those a long way off by a
 * simpler model, which also does for what is seen in the wet road. The player's is the only one of its kind.
 *
 * @import { CityMaterials } from './materials.js'
 * @import { Drive, TrafficCar } from './rules.js'
 * @import { ModelName } from './car-models.js'
 *
 * @typedef {{ mesh: InstancedMesh, pose: InstancedBufferAttribute, life: InstancedBufferAttribute, pipe: readonly [number, number, number], all: number }} Row `all` is how many it holds, `count` of its mesh how many of them are drawn
 * @typedef {{ roll?: number, pitch?: number, steer?: number, spin: number }} Pose how the body sits on its wheels
 * @typedef {{ up?: number, nose?: number, over?: number }} Air how high the whole of it flies, how far its nose is up, and how far it has rolled over
 * @typedef {{ seed: number, braking?: boolean, signal?: number, heat: number, speed: number }} Life
 */

/** The traffic, and no more of it than this. */
const MOST = 16;
/** Past this many meters nobody can tell the simpler model. */
export const FAR = 30;
/** What the flames look like: as they come, blue with the nitro on, and gold when it clears the way. */
const FIRE = Object.freeze({ plain: [1, 1, 1], nitro: [0.45, 0.95, 2.6], over: [2.6, 1.1, 0.35] });
/** A wheel's way round, about: past it the count of how far it has turned begins anew. */
const ROUND = Math.PI * 2 * 0.35;

/** @param {TrafficCar} car @returns {ModelName} a car that comes round again in another paint may be another model */
export const modelFor = ({ kind, id, paint }) => (kind === 'van' ? 'shuttle' : (id + paint) % 2 === 0 ? 'fastback' : 'pod');

/** How the player's car takes what is asked of it: how hard the engine burns, and how the body leans on its springs. */
class Feel {
  constructor() {
    this.speed = NaN;
    this.distance = 0;
    this.drift = 0;
    /** 0 to 1, by how fast the car gains speed, and a little by the speed itself. */
    this.open = 0;
    this.roll = 0;
    this.pitch = 0;
  }

  /** @param {Drive} drive */
  take({ speed, distance, drift, slew }) {
    const seconds = Math.min(0.1, Math.max(0, distance - this.distance) / Math.max(speed, 1));
    const known = seconds > 0 && !Number.isNaN(this.speed);
    const gain = known ? (speed - this.speed) / seconds : 0;
    const aside = known ? (drift - this.drift) / seconds : 0;
    const wanted = Math.min(1, Math.max(0, gain / 8) + (0.55 * Math.max(0, speed - PACE.cruise)) / (PACE.top - PACE.cruise));
    const near = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ quick) => from + (to - from) * (1 - Math.exp(-seconds * quick));
    const bound = (/** @type {number} */ value, /** @type {number} */ most) => Math.min(most, Math.max(-most, value));
    this.open = near(this.open, wanted, 9);
    // It leans out of a turn, sits down as it speeds up, and dives as it brakes.
    this.roll = near(this.roll, bound((aside + speed * speed * turnAt(distance)) * 0.0012, 0.03) + 0.035 * slew, 8);
    this.pitch = near(this.pitch, bound(gain * 0.0011, 0.02), 7);
    Object.assign(this, { speed, distance, drift });
  }
}

export class Cars {
  /** @param {CityMaterials} city */
  constructor(city) {
    const row = (/** @type {ModelName} */ name, near = true, most = MOST) => {
      const { geometry: made, pipe } = modelOf(name, near);
      const geometry = made.clone();
      const [pose, life] = [new InstancedBufferAttribute(new Float32Array(most * 4), 4), new InstancedBufferAttribute(new Float32Array(most * 4), 4)];
      geometry.setAttribute('pose', pose);
      geometry.setAttribute('life', life);
      const mesh = new InstancedMesh(geometry, city.car, most);
      mesh.setColorAt(0, new Color());
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return { mesh, pose, life, pipe, all: 0 };
    };
    /** @type {Row} */
    this.own = row('racer', true, 1);
    /** @type {Partial<Record<ModelName, { near: Row, far: Row }>>} */
    this.traffic = {
      fastback: { near: row('fastback'), far: row('fastback', false) },
      pod: { near: row('pod'), far: row('pod', false) },
      shuttle: { near: row('shuttle'), far: row('shuttle', false) },
    };
    this.rows = [this.own, ...Object.values(this.traffic).flatMap(({ near, far }) => [near, far])];

    /** Two to a car, the player's last. */
    this.flames = city.flame ? new InstancedMesh(flame(), city.flame, (MOST + 1) * 2) : null;
    this.allFlames = 0;
    this.heat = new Color();

    if (this.flames) {
      this.flames.setColorAt(0, this.heat);
      this.flames.frustumCulled = false;
    }

    this.paints = TRAFFIC.map((color) => new Color(color));
    this.ownPaint = new Color();
    this.feel = new Feel();
    this.whole = new Matrix4();
    this.part = new Matrix4();
    this.at = new Vector3();
    this.turned = new Quaternion();
    this.angles = new Euler();
    this.size = new Vector3();
  }

  /** @returns {InstancedMesh[]} */
  get drawn() {
    return [...this.rows.map(({ mesh }) => mesh), ...(this.flames ? [this.flames] : [])];
  }

  /** @param {Drive} drive @param {boolean} braking */
  update(drive, braking) {
    this.rows.forEach((row) => {
      row.all = 0;
    });

    if (this.flames) {
      this.flames.count = 0;
    }

    const seen = drive.cars.map((car) => ({ car, z: drive.distance - car.z })).filter(({ z }) => z < reaches.behind && -z < reaches.ahead);

    // The far ones first: the near ones come after them in the rows of the simpler models, for the mirror.
    for (const near of [false, true]) {
      for (const { car, z } of seen.filter((one) => Math.abs(one.z) < FAR === near)) {
        const rows = /** @type {{ near: Row, far: Row }} */ (this.traffic[modelFor(car)]);

        for (const row of near ? [rows.near, rows.far] : [rows.far]) {
          this.#add(row, car.x, z, turnOf(car), this.paints[car.paint], { spin: car.z }, { seed: car.id * 1.31 + car.paint, signal: blinks(car), heat: 0.1, speed: car.speed }, car.flung ? { up: car.flung.up, over: car.flung.roll } : {});
        }

        this.#burn(rows.near, 0.12, 0.3);
      }
    }

    const { feel } = this;
    feel.take(drive);
    this.ownPaint.setHex(drive.livery);
    const turn = -yawOf(drive);
    // Sliding, the front wheels point where it goes, not where its nose does.
    const steer = -Math.atan2(drive.drift, Math.max(9, drive.speed)) * 1.3 + drive.slew * SLEW * 0.85;
    this.#add(this.own, drive.x, 0, turn, this.ownPaint, { roll: feel.roll, pitch: feel.pitch, steer, spin: drive.distance }, { seed: 0.37, braking, heat: feel.open, speed: drive.speed }, { up: drive.up, nose: drive.up > 0 ? Math.max(-0.16, Math.min(0.2, drive.rise * 0.02)) : 0 });
    // It licks out and back, too fast and too little to be a flashing light.
    const lick = 1 + 0.1 * Math.sin(drive.distance * 2.3) + 0.06 * Math.sin(drive.distance * 5.1);
    this.#burn(this.own, (0.16 + 0.75 * feel.open + 1.1 * rush(drive.speed)) * lick, 0.4 + 0.75 * feel.open + 0.9 * rush(drive.speed), drive.smashing ? FIRE.over : drive.nitro > 0 ? FIRE.nitro : FIRE.plain);

    for (const { mesh, pose, life } of this.rows) {
      [mesh.instanceMatrix, /** @type {InstancedBufferAttribute} */ (mesh.instanceColor), pose, life].forEach((attribute) => {
        attribute.needsUpdate = true;
      });
    }

    if (this.flames?.instanceColor) {
      this.allFlames = this.flames.count;
      this.flames.instanceMatrix.needsUpdate = true;
      this.flames.instanceColor.needsUpdate = true;
    }

    this.show(null);
  }

  /** @param {Row} row @param {number} x @param {number} z @param {number} turn @param {Color} paint @param {Pose} pose @param {Life} life @param {Air} [air] */
  #add(row, x, z, turn, paint, { roll = 0, pitch = 0, steer = 0, spin }, { seed, braking = false, signal = 0, heat, speed }, { up = 0, nose = 0, over = 0 } = {}) {
    const { mesh, pose, life, all } = row;
    // One that rolls over does so about its middle, not about the road under it.
    this.whole.compose(this.at.set(x + 0.6 * Math.sin(over), up + 0.6 * (1 - Math.cos(over)), z), this.turned.setFromEuler(this.angles.set(nose, turn, over, 'YXZ')), this.size.set(1, 1, 1));
    mesh.setMatrixAt(all, this.whole);
    mesh.setColorAt(all, paint);
    pose.setXYZW(all, roll, pitch, steer, ((spin % ROUND) / ROUND) * Math.PI * 2);
    // One number for both: 1 for the brakes, 2 more for a signal to the left or 4 to the right.
    life.setXYZW(all, seed, (braking ? 1 : 0) + (signal < 0 ? 2 : signal > 0 ? 4 : 0), heat, speed);
    row.all += 1;
  }

  /** What comes out of the exhausts of the car added last. @param {Row} row @param {number} long in meters @param {number} heat @param {readonly number[]} [fire] */
  #burn({ pipe: [x, y, z] }, long, heat, fire = FIRE.plain) {
    const { flames } = this;

    if (!flames) {
      return;
    }

    this.heat.setRGB(heat * fire[0], heat * fire[1], heat * fire[2]);

    for (const side of [-1, 1]) {
      this.part.compose(this.at.set(side * x, y, z - 0.05), this.turned.identity(), this.size.set(x < 0.3 ? 0.07 : 0.045, x < 0.3 ? 0.07 : 0.045, long)).premultiply(this.whole);
      flames.setMatrixAt(flames.count, this.part);
      flames.setColorAt(flames.count, this.heat);
      flames.count += 1;
    }
  }

  /** @param {'road' | 'car' | null} out what is left out: for the road's own mirror the simpler models do, and the player's car is not in what it mirrors itself */
  show(out) {
    const own = out !== 'car';
    this.own.mesh.count = own ? 1 : 0;

    for (const { near, far } of Object.values(this.traffic)) {
      near.mesh.count = out ? 0 : near.all;
      far.mesh.count = out ? far.all : far.all - near.all;
    }

    for (const { mesh } of this.rows) {
      mesh.visible = mesh.count > 0;
    }

    if (this.flames) {
      this.flames.count = this.allFlames - (own ? 0 : 2);
      this.flames.visible = this.flames.count > 0;
    }
  }

  dispose() {
    this.drawn.forEach((mesh) => {
      mesh.geometry.dispose();
      mesh.dispose();
    });
  }
}
