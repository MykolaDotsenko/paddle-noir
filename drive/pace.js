/**
 * Keeps the drive smooth by the size the picture is drawn at. Frames that take too long make it
 * smaller, step by step; frames with time to spare bring it back. Only when the smallest size is
 * still too slow does the picture go without the shade in the corners, the drops on the lens and
 * the smear.
 *
 * A size that has proved too large is not tried again at once, and each time it proves so again the
 * wait is twice as long; else the picture would go back and forth for good. And where a smaller
 * picture does not help, because it was not the drawing that held the frames up, it is brought back.
 *
 * @typedef {{ sharp: number, spare: boolean }} Ease how many of the pixels to a side, and whether to spare the corners and the lens
 */

/** @type {readonly Ease[]} */
export const EASES = Object.freeze([
  { sharp: 1, spare: false }, { sharp: 0.85, spare: false }, { sharp: 0.7, spare: false }, { sharp: 0.6, spare: false }, { sharp: 0.5, spare: false }, { sharp: 0.5, spare: true },
]);
const LAST = EASES.length - 1;
/** Frames longer than this, in milliseconds, are too long; shorter than that, there is time to spare. */
export const SLOW = 25;
export const FAST = 17;
/** Frames that say nothing: at a new stage, whose shaders are still being made ready, and after a change of size. */
const SETTLE = Object.freeze({ stage: 12, size: 3 });
/** A look takes this long, and this many frames at least. */
const LOOK = Object.freeze({ long: 500, frames: 8 });
/** So many looks in a row must have found time to spare. */
const SURE = 3;
/** How long a size that was too large is left alone, at first and at most. */
const WAIT = Object.freeze({ first: 8000, most: 128_000 });
/** Frames as long as this are not worth a look: the picture gives up all at once. */
const HOPELESS = 140;
/** But not for the first few, in which the shaders are made: so many in a row it takes. */
const CRAWLS = 5;
/** Giving up all that must have made the frames shorter by this much, or it is not worth it. */
const HELPS = 0.93;

export class Pace {
  constructor() {
    /** Which of the eases is on. */
    this.level = 0;
    /** What a frame took at full size, once that was too long. */
    this.full = 0;
    /** Whether making it smaller has proved to be of no use. */
    this.vain = false;
    /** Since the start, in milliseconds. */
    this.clock = 0;
    /** By level: when it may be tried again, and how long the last wait was. */
    this.again = EASES.map(() => ({ at: 0, wait: 0 }));
    /** Looks in a row with time to spare. */
    this.easy = 0;
    /** Frames that say nothing yet. */
    this.settle = 0;
    /** Whether the stage has only just come up, and how many of its frames in a row were hopeless. */
    this.fresh = true;
    this.crawls = 0;
    this.frames = 0;
    this.sum = 0;
    this.longest = 0;
    this.begin(SETTLE.stage);
  }

  /** Another stage asks something else of the device. */
  reset() {
    Object.assign(this, new Pace());
  }

  /** @param {number} settle */
  begin(settle) {
    this.settle = settle;
    this.frames = 0;
    this.sum = 0;
    this.longest = 0;
  }

  /**
   * @param {number} took milliseconds since the last frame
   * @returns {Ease | null} what to draw by from now on, when that changes
   */
  tell(took) {
    // Longer than that is no frame but a pause: another tab, or a phone put away.
    if (took > 3000) {
      return null;
    }

    this.clock += took;

    if (this.settle > 0) {
      this.settle -= 1;
      this.crawls = took > HOPELESS ? this.crawls + 1 : 0;
      // Where even the first ones crawl there is no point in waiting for the rest.
      return this.fresh && this.crawls >= CRAWLS ? this.go(LAST, took) : null;
    }

    this.fresh = false;

    this.frames += 1;
    this.sum += took;
    this.longest = Math.max(this.longest, took);

    if (this.frames < LOOK.frames || this.sum < LOOK.long) {
      return null;
    }

    // One hitch says nothing about the others.
    const now = (this.sum - this.longest) / (this.frames - 1);
    this.begin(0);
    return this.judge(now);
  }

  /** @param {number} now what a frame takes */
  judge(now) {
    this.easy = now < FAST ? this.easy + 1 : 0;

    // The street has grown a good deal heavier since: it may be of use now.
    this.vain &&= now < this.full * 1.3;

    if (now > SLOW && !this.vain) {
      if (this.level < LAST) {
        return this.go(Math.min(LAST, this.level + (now > SLOW * 2 ? 2 : 1)), now);
      }

      if (now > this.full * HELPS) {
        this.vain = true;
        return this.go(0, now);
      }
    }

    if (this.easy >= SURE && this.level > 0 && this.clock >= this.again[this.level - 1].at) {
      return this.go(this.level - 1, now);
    }

    return null;
  }

  /** @param {number} level @param {number} now what a frame took at the one before */
  go(level, now) {
    if (level > this.level) {
      const again = this.again[this.level];
      again.wait = Math.min(WAIT.most, again.wait * 2 || WAIT.first);
      again.at = this.clock + again.wait;
      this.full = this.level === 0 ? now : this.full;
    }

    this.level = level;
    this.fresh = false;
    this.easy = 0;
    this.begin(SETTLE.size);
    return EASES[level];
  }
}
