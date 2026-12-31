/**
 * Keeps the drive smooth. When frames take too long the picture gives up what is missed least:
 * first some of its sharpness, then the shading in the corners and the drops on the lens. If a step does not help, because
 * it was not the picture that held the frames up, it is taken back and nothing more is given up.
 *
 * @typedef {{ sharp: number, spare: boolean }} Ease how many of the pixels to a side, and whether to spare the corners and the lens
 */

/** @type {readonly Ease[]} */
export const EASES = Object.freeze([{ sharp: 1, spare: false }, { sharp: 0.75, spare: false }, { sharp: 0.7, spare: true }, { sharp: 0.5, spare: true }]);
/** Frames after a change that say nothing: the shaders are still being made ready. */
const SETTLE = 12;
const LOOK = 60;
/** A frame this long, in milliseconds, is one too long to play by. */
const SLOW = 22;
const HOPELESS = 140;

export class Pace {
  constructor() {
    /** Which of the eases is on. */
    this.level = 0;
    /** What a frame took on average before the last thing was given up. */
    this.before = Infinity;
    this.settled = false;
    this.frames = -SETTLE;
    this.sum = 0;
  }

  /** Another stage asks something else of the device. */
  reset() {
    this.level = 0;
    this.before = Infinity;
    this.settled = false;
    this.begin();
  }

  begin() {
    this.frames = -SETTLE;
    this.sum = 0;
  }

  /**
   * @param {number} took milliseconds since the last frame
   * @returns {Ease | null} what to draw by from now on, when that changes
   */
  tell(took) {
    // Longer than that is no frame but a pause: another tab, or a phone put away.
    if (this.settled || took > 3000) {
      return null;
    }

    this.frames += 1;

    if (this.frames <= 0) {
      // Where even the first ones crawl there is no point in waiting for the rest.
      if (this.frames < 3 - SETTLE || took < HOPELESS || this.level === EASES.length - 1) {
        return null;
      }

      this.settled = true;
      return this.go(EASES.length - 1);
    }

    this.sum += took;

    if (this.frames < LOOK) {
      return null;
    }

    const now = this.sum / this.frames;

    if (now > this.before * 0.93) {
      this.settled = true;
      return this.go(this.level - 1);
    }

    if (now < SLOW || this.level === EASES.length - 1) {
      this.before = Infinity;
      this.begin();
      return null;
    }

    this.before = now;
    return this.go(this.level + 1);
  }

  /** @param {number} level */
  go(level) {
    this.level = level;
    this.begin();
    return EASES[level];
  }
}
