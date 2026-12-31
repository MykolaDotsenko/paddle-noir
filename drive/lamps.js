import { BLOCK, BLOCKS, HALF_ROAD, LAMPS, lampStands } from './city-plan.js';
import { reaches } from './world.js';

/**
 * The street lamps as lights: where each hangs, and which of them are lit by a real light.
 *
 * Only the few nearest the player have one, for each throws shadows and those cost. The shader
 * works out what the others give, by the same rule but with no shadows. As a lamp comes near
 * the one takes over from the other little by little, so none is ever seen to switch on.
 *
 * @import { Drive } from './rules.js'
 *
 * @typedef {object} Lamp
 * @property {number} x
 * @property {number} z in the scene, where the player is at 0 and ahead is -z
 * @property {number} real 0 to 1, how much of its light a real one gives
 */

/** They stand this far apart; the shader finds the nearest by it. The crossing has room for two and has none. */
export const APART = LAMPS[1] - LAMPS[0];
const ROOM = BLOCK / APART;
/** As many blocks as the city shows at once. */
const SEEN = 4;
export const SLOTS = SEEN * ROOM;
/** How many real lights there are. */
export const REAL = 2;
/** They are those nearest to a point this far before the car, where the player looks. */
const LOOK = 5;

/** What a lamp gives: how high it hangs, its color, its strength in candelas, and half the angle of its cone. */
export const BULB = Object.freeze({ high: 8.42, x: HALF_ROAD + 0.75 - 2.3, color: Object.freeze(/** @type {const} */ ([1, 0.67, 0.36])), power: 270, cone: 1.08 });

/** @param {number} x @returns {number} 0 to 1, with soft ends */
const smooth = (x) => {
  const part = Math.max(0, Math.min(1, x));
  return part * part * (3 - 2 * part);
};

/** @param {number} distance @returns {number} where in the scene the first place for a lamp is */
export const lampsFrom = (distance) => distance - Math.floor((distance - reaches.behind) / BLOCK) * BLOCK - LAMPS[0];

/** @param {number} distance the player has driven @returns {(Lamp | null)[]} one to a place, `APART` from each other along the street; null where none stands */
export function lampsAlong(distance) {
  const first = Math.floor((distance - reaches.behind) / BLOCK);
  const from = lampsFrom(distance);

  return Array.from({ length: SLOTS }, (_, slot) => {
    const block = (((first + Math.floor(slot / ROOM)) % BLOCKS) + BLOCKS) % BLOCKS;
    const step = slot % ROOM;

    if (!lampStands(block, step)) {
      return null;
    }

    const z = from - slot * APART;
    // The third nearest is never closer than one space, so no more than two are real at once.
    return { x: (step % 2 === 0 ? 1 : -1) * BULB.x, z, real: smooth((REAL / 2 - Math.abs(z + LOOK) / APART) / 0.7) };
  });
}
