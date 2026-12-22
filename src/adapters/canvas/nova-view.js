/**
 * What only the picture of the Nova game needs to remember from one frame to the next: how far
 * the ship leans, how far it has flown past the stars, and how fast they go by. The game never
 * reads it, and a paused game leaves it be.
 *
 * @import { GameConfig, GameState, NovaState } from '../../domain/types.js'
 */

/** The ship leans this far, in radians, at full speed to the side. */
const LEAN = 0.44;
const LEAN_SPEED = 460;
/** Between sectors the stars go by this many times as fast. */
const RUSH = 9;
/** The sky slides down this many board units a second. */
const CLIMB = 4.6;

export class NovaView {
  constructor() {
    /** How far the ship leans, in radians, to starboard. */
    this.lean = 0;
    /** How far to the side the sky has shifted, from -1 to 1. */
    this.drift = 0;
    /** 0 in a fight, 1 on the way to the next. */
    this.rush = 0;
    /** Seconds' worth of stars flown past. */
    this.travel = 0;
    /** The sector whose sky is shown. */
    this.sector = 0;
    /** The sector flown before this one, while its sky still fades. */
    this.before = 0;
    /** Seconds since the sector changed. */
    this.since = Infinity;
    /** How far down this sector's sky has slid. */
    this.climb = 0;
  }

  /**
   * @param {GameState} state
   * @param {number} deltaSeconds
   * @param {GameConfig} config
   * @param {boolean} still with reduced motion: no rush between sectors
   */
  update(state, deltaSeconds, config, still) {
    const space = /** @type {NovaState} */ (state.nova);
    const { x, vx } = state.player;

    if (space.sector !== this.sector) {
      this.before = this.sector;
      this.sector = space.sector;
      this.since = 0;
      this.climb = 0;
    }

    const between = space.glory > 0 || (space.offer !== null && space.sector > 0);
    this.since += deltaSeconds;
    this.climb += deltaSeconds * CLIMB * (1 + this.rush * 3);
    this.lean += (Math.max(-1, Math.min(1, vx / LEAN_SPEED)) * LEAN - this.lean) * Math.min(1, deltaSeconds * 11);
    this.drift += ((x / config.width) * 2 - 1 - this.drift) * Math.min(1, deltaSeconds * 3);
    this.rush += ((between && !still ? 1 : 0) - this.rush) * Math.min(1, deltaSeconds * (between ? 2.6 : 1.8));
    this.travel += deltaSeconds * (1 + this.rush * RUSH);
  }
}
