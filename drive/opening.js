import { LAST_STAGE, STAGES } from './stages.js';

/**
 * Which stage the street opens with: the best there is, unless this device has shown that it is
 * too much for it. A browser that runs out of memory takes the page down without a word, so the
 * stage being tried is written down first and crossed out once it has held for a while or the
 * player has left. One that is still there the next time took the page with it.
 *
 * @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} Store
 */

const TRYING = 'paddle-noir:street-trying';
const MOST = 'paddle-noir:street-most';
/** Seconds a stage must have been driven through to count as one the device can hold. */
export const HELD = 8;

/** @param {number} stage @returns {number} the one to try when it was too much: half of it, down to 0 */
export const lower = (stage) => Math.floor(stage / 2);

export class Opening {
  /** @param {() => Store} open the browser's store, which some browsers refuse */
  constructor(open) {
    this.open = open;
    /** The stage being tried. @type {number | null} */
    this.trying = null;
    this.seconds = 0;
  }

  /**
   * @param {string | null} asked the stage in the address
   * @returns {number}
   */
  begin(asked) {
    const given = asked === null || asked.trim() === '' ? NaN : Number(asked);
    const fell = this.read(TRYING);

    if (fell !== null) {
      this.write(TRYING, null);
      this.write(MOST, Math.min(lower(fell), this.read(MOST) ?? LAST_STAGE));
    }

    const most = this.read(MOST) ?? LAST_STAGE;

    // One in the address is what the player chose, or what the page wrote there before it fell.
    if (STAGES.includes(given)) {
      return fell === null ? given : Math.min(given, most);
    }

    return most;
  }

  /** @param {number} stage about to be put up */
  try(stage) {
    this.trying = stage;
    this.seconds = 0;
    this.write(TRYING, stage > 0 ? stage : null);
  }

  /** @param {number} stage the one that is up @param {number} seconds it was driven through since the last time */
  drive(stage, seconds) {
    if (this.trying === null || stage !== this.trying) {
      return;
    }

    this.seconds += seconds;

    if (this.seconds >= HELD) {
      if (stage > (this.read(MOST) ?? LAST_STAGE)) {
        this.write(MOST, stage);
      }

      this.leave();
    }
  }

  /** The player goes, or looks elsewhere: what becomes of the page then says nothing of the stage. */
  leave() {
    this.trying = null;
    this.write(TRYING, null);
  }

  /** @param {string} key @returns {number | null} */
  read(key) {
    try {
      const kept = this.open().getItem(key);
      return kept !== null && STAGES.includes(Number(kept)) ? Number(kept) : null;
    } catch {
      return null;
    }
  }

  /** @param {string} key @param {number | null} stage */
  write(key, stage) {
    try {
      if (stage === null) {
        this.open().removeItem(key);
      } else {
        this.open().setItem(key, String(stage));
      }
    } catch {
      // Without a store it opens with the best each time.
    }
  }
}
