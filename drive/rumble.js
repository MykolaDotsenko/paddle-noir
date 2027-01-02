/**
 * What a phone lets the hand feel of the drive.
 *
 * @import { DriveEvent } from './rules.js'
 * @import { RunEvent } from './run.js'
 */

/** In milliseconds: on, off, on. @type {Readonly<Partial<Record<(DriveEvent | RunEvent)['type'], number | readonly number[]>>>} */
const FELT = Object.freeze({ bump: [70, 30, 40], smash: 45, ram: [80, 30, 60], slip: [30, 30, 30, 30, 30], nitro: 60, jump: 25, land: 40, bounce: 30, close: 12, spark: 14, drift: 45, take: 15, gate: [20, 40, 20], over: [60, 50, 120] });

export class Rumble {
  /** @param {{ vibrate?: (pattern: number | number[]) => boolean }} navigator @param {() => boolean} wanted whether the player wants it */
  constructor(navigator, wanted) {
    this.navigator = navigator;
    this.wanted = wanted;
  }

  /** @param {readonly (DriveEvent | RunEvent)[]} events of which the first that is felt counts */
  tell(events) {
    const felt = events.map(({ type }) => FELT[type]).find((pattern) => pattern !== undefined);

    if (felt !== undefined && this.wanted()) {
      try {
        this.navigator.vibrate?.(typeof felt === 'number' ? felt : [...felt]);
      } catch {
        // Some browsers refuse before the first touch.
      }
    }
  }
}
