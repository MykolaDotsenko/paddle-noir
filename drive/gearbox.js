import { PACE } from './rules.js';

/**
 * The engine as it is heard. The drive knows only a speed; which gear that would be in, how fast the
 * engine turns and how hard it works are made up here, and nothing of it changes the drive.
 *
 * @typedef {'up' | 'down' | 'lift'} GearEvent a gear up or down, or the throttle let go at speed
 */

/** How fast the car goes in each gear when the engine turns at `RED`, in meters a second. */
const GEARS = Object.freeze([10.5, 17.5, 25.5, 34, 43.5, 58]);
export const RED = 7400;
export const IDLE = 950;
/** Cruising, it takes the highest gear that keeps the engine above this. */
const LAZY = 2300;
/** Once at its speed, it lets the engine down after this long. */
const SETTLED = 1.6;
/** Between two changes of gear, and how long the clutch is open in one. */
const REST = 0.42;
const CLUTCH = 0.11;

/** @param {number} value @param {number} least @param {number} most */
const clamp = (value, least, most) => Math.min(most, Math.max(least, value));

export class Gearbox {
  constructor() {
    this.gear = 2;
    this.turns = IDLE;
    /** 0 off the throttle, 1 flat out. */
    this.load = 0;
    this.speed = NaN;
    this.since = REST;
    this.steady = 0;
    this.pressed = 0;
  }

  /**
   * @param {number} speed in meters a second
   * @param {number} throttle as the driver holds it: -1 brakes, 0 cruises, 1 is flat out
   * @param {number} seconds since the last time
   * @returns {GearEvent[]}
   */
  update(speed, throttle, seconds) {
    /** @type {GearEvent[]} */
    const events = [];

    if (seconds <= 0) {
      return events;
    }

    const gain = Number.isNaN(this.speed) ? 0 : (speed - this.speed) / seconds;
    this.speed = speed;
    this.since += seconds;
    this.steady = Math.abs(gain) < 1 ? this.steady + seconds : 0;

    const wanted = this.wanted(speed, throttle, gain);

    if (wanted !== this.gear && this.since >= REST) {
      // Up one at a time; down it may skip some, as when the throttle is kicked to the floor.
      events.push(wanted > this.gear ? 'up' : 'down');
      this.gear = wanted > this.gear ? this.gear + 1 : wanted;
      this.since = 0;
    }

    // The pressure behind a closed throttle has to go somewhere.
    if (this.pressed > 0.75 && throttle < 0.3 && this.turns > 4200) {
      events.push('lift');
      this.pressed = 0;
    }

    this.pressed = throttle > 0.6 ? Math.min(1, this.pressed + seconds * 1.6) : Math.max(0, this.pressed - seconds * 4);

    const open = this.since < CLUTCH;
    const work = throttle < 0 ? 0 : clamp(0.24 + gain / 9 + 0.45 * Math.max(0, throttle) + (0.2 * speed) / PACE.top, 0, 1);
    this.load += ((open ? 0.1 : work) - this.load) * (1 - Math.exp(-seconds * (open ? 60 : 14)));

    // At a crawl the clutch slips, and the engine turns faster than the wheels ask for.
    const slip = speed < 5 ? IDLE + 1500 * this.load : IDLE;
    const due = Math.max(slip, (speed / GEARS[this.gear]) * RED);
    this.turns += (due - this.turns) * (1 - Math.exp(-seconds * 22));
    return events;
  }

  /** @param {number} speed @param {number} throttle @param {number} gain @returns {number} the gear it would like */
  wanted(speed, throttle, gain) {
    const last = GEARS.length - 1;
    const least = GEARS.findIndex((most) => speed < most * 0.96);
    const lowest = least < 0 ? last : least;

    if (throttle > 0.25 && (gain > 1 || this.steady < SETTLED)) {
      return lowest;
    }

    // Slowing down, it goes through the gears later, so that the engine helps to brake.
    const floor = throttle < 0 ? LAZY * 1.35 : LAZY;
    let gear = last;

    while (gear > lowest && (speed / GEARS[gear]) * RED < floor) {
      gear -= 1;
    }

    return gear;
  }
}
