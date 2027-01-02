import { turnAt } from './course.js';

/**
 * The drift. Who keeps holding the way a bend goes has the car slide through it, still in its lane.
 * The longer it slides, the hotter the sparks; letting go, or the end of the bend, turns them into
 * speed and nitro. To change lanes one has to let go first, and a bump puts them out for nothing.
 *
 * @import { Drive, DriveEvent } from './rules.js'
 *
 * @typedef {object} Slide
 * @property {-1 | 0 | 1} way which way it slides, 0 while it does not
 * @property {number} charge seconds of it so far
 * @property {number} tier how hot its sparks are, 0 to 3
 * @property {number} leant which way the driver holds
 * @property {number} held for how many seconds by now
 */

/** Seconds of sliding for each tier. */
export const TIERS = Object.freeze([0.65, 1.35, 2.2]);
/** Seconds the burst of speed lasts that a tier is worth. */
const BURSTS = Object.freeze([0, 0.7, 1.2, 1.9]);
/** A bend this tight will do, in radians to a meter. */
const TIGHT = 0.0011;
/** Slower than this nothing slides, in meters a second. */
const SLOW = 17;
/** Held for less it is only a change of lane. */
const HOLD = 0.16;
/** How far round the car is turned at each tier, 1 being as far as it goes. */
const SLEWS = Object.freeze([0.62, 0.76, 0.88, 1]);
/** And what that is in radians. */
export const SLEW = 0.44;

/** @returns {Slide} */
export const noSlide = () => ({ way: 0, charge: 0, tier: 0, leant: 0, held: 0 });

/** @param {Drive} drive changed in place @param {number} dt @param {number} lean which way the driver holds @param {DriveEvent[]} events */
export function slideOn(drive, dt, lean, events) {
  const { slide } = drive;
  const turn = turnAt(drive.distance);
  const bends = Math.abs(turn) > TIGHT ? /** @type {-1 | 1} */ (Math.sign(turn)) : 0;
  slide.held = lean !== 0 && lean === slide.leant ? slide.held + dt : 0;
  slide.leant = lean;

  if (drive.shaken > 0) {
    Object.assign(slide, { way: 0, charge: 0, tier: 0 });
  } else if (slide.way === 0) {
    if (bends !== 0 && lean === bends && slide.held >= HOLD && drive.speed > SLOW && drive.up === 0) {
      Object.assign(slide, { way: bends, charge: 0, tier: 0 });
      events.push({ type: 'slide', way: bends });
    }
  } else if (lean !== slide.way || bends !== slide.way || drive.speed <= SLOW || drive.up > 0) {
    const { way, tier } = slide;
    Object.assign(slide, { way: 0, charge: 0, tier: 0 });

    if (tier > 0) {
      drive.burst = BURSTS[tier];
      events.push({ type: 'drift', tier, way });
    }
  } else {
    slide.charge += dt;

    if (slide.tier < TIERS.length && slide.charge >= TIERS[slide.tier]) {
      slide.tier += 1;
      events.push({ type: 'spark', tier: slide.tier });
    }
  }

  drive.slew += (slide.way * SLEWS[slide.tier] - drive.slew) * (1 - Math.exp(-dt * (slide.way === 0 ? 7 : 5)));
}

/** @param {Drive} drive @returns {number} how far round the player's car is turned, in radians, right being positive */
export const yawOf = ({ drift, speed, slew }) => Math.atan2(drift, Math.max(9, speed)) * 0.8 + slew * SLEW;
