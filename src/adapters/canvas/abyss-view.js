import { Cheer } from './abyss-cheer.js';

/**
 * What only the picture of the Abyss game needs to remember from one frame to the next: where
 * the board looks, and the banner of a floor just entered. The game never reads it.
 *
 * @import { AbyssState, GameConfig, GameEvent, GameState } from '../../domain/types.js'
 */

/** The hero is shown this far down the board: there is more to see ahead of the sticks and thumbs. */
export const EYE_LINE = 0.52;
/** So much of what is past a wall is shown. */
export const MARGIN = 64;
export const BANNER_SECONDS = 3.6;

/** @param {{ x: number, px: number, y: number, py: number }} body @param {number} blend @returns {{ x: number, y: number }} */
export const placeAt = ({ x, px, y, py }, blend) => ({ x: px + (x - px) * blend, y: py + (y - py) * blend });

export class DepthView {
  /** @param {() => number} [random] */
  constructor(random) {
    /** Who is on their way home, and who is talking. */
    this.cheer = new Cheer(random);
    /** What the board shows of the floor: its top left corner. */
    this.x = 0;
    this.y = 0;
    /** @type {{ title: string, whisper: string, left: number } | null} */
    this.banner = null;
    /** Frames so far, by which pictures are ordered ahead a few at a time. */
    this.turn = 0;
  }

  /**
   * @param {GameState} state
   * @param {GameConfig} config
   * @param {number} deltaSeconds
   * @param {number} scale device pixels to a board unit: the view moves by whole ones
   */
  update(state, config, deltaSeconds, scale) {
    const abyss = /** @type {AbyssState} */ (state.abyss);
    const floor = config.abyss?.floors[abyss.floor];

    if (!floor) {
      return;
    }

    const hero = placeAt(abyss.hero, abyss.blend);
    /** @param {number} at @param {number} shown @param {number} whole */
    const within = (at, shown, whole) => Math.round(Math.min(whole + MARGIN - shown, Math.max(-MARGIN, at)) * scale) / scale;
    this.x = within(hero.x - config.width / 2, config.width, floor.width);
    this.y = within(hero.y - config.height * EYE_LINE, config.height, floor.height);
    this.turn += 1;

    if (this.banner && (this.banner.left -= deltaSeconds) <= 0) {
      this.banner = null;
    }
  }

  /** @param {readonly GameEvent[]} events @param {GameConfig} config */
  note(events, config) {
    for (const event of events) {
      // The first floor is there before anything happens on it.
      const floor = event.type === 'floor' ? event : event.type === 'match-start' ? config.abyss?.floors[0] : undefined;

      if (floor) {
        this.banner = { title: floor.name, whisper: floor.whisper, left: BANNER_SECONDS };
      }
    }
  }
}
