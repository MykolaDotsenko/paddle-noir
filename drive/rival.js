import { BLACK, fling, laneX, RIVAL, ROAD, SIZES } from './rules.js';

/**
 * The one to be caught. Flat out one gets near it, but only nitro gets one all the way, and running
 * into it is the point. It looks for the emptiest lane, signals before it changes to it (but not
 * with nitro roaring behind it: then it freezes, so lining up first is what counts), shoves
 * whatever is still in its way off the road, and leaves oil behind.
 *
 * @import { Drive, TrafficCar } from './rules.js'
 *
 * @typedef {{ kind: 'car' | 'van', hits: number, oil: number }} Foe how often it has to be rammed, and the seconds from one puddle of oil to the next
 */

/** How fast it goes, by how far it is ahead of the player: it waits for nobody, but does not run away for good. */
const PACES = Object.freeze([{ from: 95, pace: 24 }, { from: 60, pace: 31 }, { from: 34, pace: 34.5 }, { from: 14, pace: 38 }]);
const PRESSED = 40.5;
const SIGNALS = 0.5;
const ACROSS = 7.5;
/** It looks this far ahead, and thinks again after so many seconds. */
const LOOKS = 70;
const THINKS = Object.freeze([1, 2.2]);
const LEAK = Object.freeze({ least: 12, most: 95 });

export class Rival {
  /** @param {Drive} drive @param {Foe} foe */
  constructor(drive, { kind, hits, oil }) {
    this.drive = drive;
    this.left = hits;
    this.oil = oil;
    this.leaks = oil;
    this.thinks = 1;
    const lane = 1;
    /** @type {TrafficCar} */
    this.car = { id: RIVAL, kind, paint: BLACK, lane, x: laneX(lane), z: drive.distance + 75, speed: drive.speed, pace: 16, passed: true, signal: 0, wait: 0, brink: Infinity, rival: { hurt: 0 } };
    // An older one that still lies about makes room.
    drive.cars = [...drive.cars.filter(({ id }) => id !== RIVAL), this.car];
  }

  /** @returns {number} meters from the player to it */
  get gap() {
    return this.car.z - this.drive.distance;
  }

  /** @param {number} seconds */
  go(seconds) {
    const { car, drive, gap } = this;
    const { rival } = car;

    if (!rival) {
      return;
    }

    rival.hurt = Math.max(0, rival.hurt - seconds);
    const wanted = gap < 0 ? drive.speed + 12 : PACES.find(({ from }) => gap > from)?.pace ?? PRESSED;
    car.speed += Math.max(-9 * seconds, Math.min(14 * seconds, wanted - car.speed));
    car.z += car.speed * seconds;
    this.steer(seconds);
    this.shove();
    this.leaks -= seconds;

    if (this.leaks <= 0 && gap > LEAK.least && gap < LEAK.most) {
      this.leaks = this.oil * (0.7 + 0.6 * drive.random());
      drive.items.push({ kind: 'oil', lane: Math.round(car.x / ROAD.laneWidth + (ROAD.lanes - 1) / 2), z: car.z - 4 });
    }
  }

  /** @param {number} seconds */
  steer(seconds) {
    const { car, drive } = this;
    const aside = laneX(car.lane) - car.x;
    car.x += Math.max(-ACROSS * seconds, Math.min(ACROSS * seconds, aside));

    if (car.wait > 0) {
      car.wait -= seconds;

      if (car.wait <= 0) {
        car.lane += car.signal;
      }
      return;
    }

    if (car.x === laneX(car.lane)) {
      car.signal = 0;
    }

    if (drive.nitro > 0 && this.gap < LOOKS) {
      return;
    }

    this.thinks -= seconds;

    if (this.thinks <= 0 && car.signal === 0) {
      this.thinks = THINKS[0] + drive.random() * (THINKS[1] - THINKS[0]);
      const best = [car.lane, car.lane - 1, car.lane + 1].filter((lane) => lane >= 0 && lane < ROAD.lanes).sort((one, other) => this.room(other) - this.room(one))[0];

      if (best !== car.lane && this.room(best) > this.room(car.lane) + 8) {
        car.signal = best - car.lane;
        car.wait = SIGNALS;
      }
    }
  }

  /** @param {number} lane @returns {number} how good it is to be there */
  room(lane) {
    const { car, drive, gap } = this;
    const ahead = drive.cars.filter((other) => other !== car && !other.flung && other.lane === lane && other.z > car.z - 4).map((other) => other.z - car.z);
    return Math.min(LOOKS, ...ahead) - (drive.lane === lane && gap < 45 ? 30 : 0);
  }

  /** Whoever it runs into flies. */
  shove() {
    const { car, drive } = this;

    for (const other of drive.cars) {
      const reach = (SIZES[other.kind].long + SIZES[car.kind].long) / 2;

      if (other !== car && !other.flung && Math.abs(other.x - car.x) < 1.95 && Math.abs(other.z - car.z) < reach) {
        fling(other, car.x, car.speed + 3, drive.random);
      }
    }
  }

  struck() {
    this.left = Math.max(0, this.left - 1);
    // It has had enough of this lane.
    this.thinks = 0;
  }

  /** It is all over with it. */
  beaten() {
    const { car, drive } = this;
    fling(car, drive.x, drive.speed + 7, drive.random);
  }

  /** From now on it is a car like any other, till it is out of sight. */
  leave() {
    delete this.car.rival;
    this.car.signal = 0;
    this.car.wait = 0;
  }
}
