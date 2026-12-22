import { clamp } from './physics.js';
import { nextRandom } from './random.js';

/**
 * What a step of a Warp race changes, and the few things everything in one may do to it: land
 * a trick, take a hit, be wrecked, take a rival down. The race itself is in `warp.js`, and what
 * its racers do to each other in `warp-duel.js`; both work on the same lap.
 *
 * @import {
 *   GameConfig,
 *   GameEvent,
 *   GameState,
 *   Hostile,
 *   Missile,
 *   Racer,
 *   Strike,
 *   TakedownCause,
 *   TrackItem,
 *   TrackItemKind,
 *   Trap,
 *   WarpConfig,
 *   WarpState,
 * } from './types.js'
 *
 * @typedef {WarpState & { rivals: Racer[], drops: TrackItem[], missiles: Missile[], hostiles: Hostile[], traps: Trap[], strikes: Strike[], downed: number[] }} Race
 *
 * @typedef {object} Lap one step's changes to a race, gathered before they become a state
 * @property {GameState} state the state the step began with, the craft already steered
 * @property {Race} race
 * @property {number} seed
 * @property {number} lives
 * @property {number} charge the super meter's charge the step earned
 * @property {GameConfig} config
 * @property {GameEvent[]} events
 */

/** How wide each hazard on the course is across the lane, as it is hit. */
/** @type {Readonly<Record<TrackItemKind, number>>} */
export const ITEM_RADIUS = Object.freeze({ ring: 0, pad: 0, ramp: 0, gate: 0, crate: 0, cell: 0, mine: 0.12, debris: 0.16, cargo: 0.3, chip: 0, repair: 0, turret: 0, vent: 0, hyper: 0 });

/** Points for what the player does on the course, besides the places at the finish. */
export const TRICK_POINTS = Object.freeze({ perfect: 50, good: 20, nearMiss: 40, overtake: 50, slingshot: 80, takedown: 150, smash: 60, gate: 40, air: 60, drift: 40, start: 100, chips: 30, dodge: 80, deflect: 80, turret: 60, vent: 200, redline: 50, hyper: 60 });

/**
 * @param {GameConfig} config
 * @returns {WarpConfig}
 */
export function rulesOf(config) {
  return /** @type {WarpConfig} */ (config.warp);
}

/**
 * A number from 0 to 1, always the same for the same two numbers.
 *
 * @param {number} a
 * @param {number} b
 */
export function roll(a, b) {
  return nextRandom(Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663)).value;
}

/**
 * What a trick scores times: one more for every few tricks landed since the last crash.
 *
 * @param {Pick<WarpState, 'flow'>} race
 * @param {WarpConfig} rules
 */
export function flowOf(race, rules) {
  return Math.min(rules.maxFlow, 1 + Math.floor(race.flow / rules.flowStep));
}

/**
 * Where something on the course is across the lane at a time: drifting debris sways.
 *
 * @param {TrackItem} item
 * @param {number} time
 */
export function itemX(item, time) {
  return item.sway === 0 ? item.x : clamp(item.x + item.sway * Math.sin(time * 1.3 + item.id), -0.9, 0.9);
}

/**
 * The index of the first item at or past a distance.
 *
 * @param {readonly TrackItem[]} items
 * @param {number} z
 */
export function firstFrom(items, z) {
  let low = 0;
  let high = items.length;

  while (low < high) {
    const middle = (low + high) >> 1;

    if (items[middle].z < z) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}

/**
 * The player lands a trick: it scores times the flow, adds to the flow, charges the super
 * meter and puts a little nitro in the tank. The flow going up a step is an event of its own.
 *
 * @param {Lap} lap
 * @param {number} worth
 * @returns {number} the points it scored
 */
export function trick(lap, worth) {
  const { race } = lap;
  const rules = rulesOf(lap.config);
  const times = flowOf(race, rules);
  const points = worth * times;

  race.flow += 1;
  race.points += points;
  race.nitro = Math.min(rules.loadout.nitroBars, race.nitro + rules.nitroPerTrick);
  lap.charge += rules.chargePerTrick;

  if (flowOf(race, rules) > times) {
    lap.events.push({ type: 'flow', multiplier: flowOf(race, rules) });
  }

  return points;
}

/**
 * The player is hit: the craft spins, loses most of its speed, its flow, its ring chain, its
 * slipstream and its drift, and cannot be hit again for a moment. A shield takes the hit in
 * the craft's place, and the craft flies on.
 *
 * @param {Lap} lap
 * @param {TrackItemKind} kind
 * @param {number} z
 * @param {number} x
 */
export function crash(lap, kind, z, x) {
  const { race } = lap;
  const rules = rulesOf(lap.config);

  if (race.shieldTime > 0) {
    race.shieldTime = 0;
    race.safe = rules.safeSeconds;
    lap.events.push({ type: 'shield-hit', z, x, left: race.shield });
    return;
  }

  if (race.shield > 0) {
    race.shield -= 1;
    race.safe = rules.safeSeconds;
    lap.events.push({ type: 'shield-hit', z, x, left: race.shield });
    return;
  }

  race.spin = rules.spinSeconds * rules.loadout.spin;
  race.safe = rules.safeSeconds;
  race.speed *= rules.spinSpeed;
  knockBack(race);
  lap.events.push({ type: 'crash', z, x, kind });
  damage(lap, rules.crashDamage, x);
}

/** What a craft that spins loses besides its speed. @param {Race} race */
function knockBack(race) {
  race.boost = 0;
  race.chain = 0;
  race.flow = 0;
  race.slip = 0;
  race.drift = 0;
  race.nitroBurn = 0;
  race.redline = 0;
  race.roll = 0;
}

/**
 * The craft's hull takes a hit. With none of it left the craft is wrecked: it burns out, is
 * nearly stopped, and flies on with a new hull once the crew has it going again.
 *
 * @param {Lap} lap
 * @param {number} worth
 * @param {number} x the player's place across the lane
 */
export function damage(lap, worth, x) {
  const { race } = lap;
  const rules = rulesOf(lap.config);

  race.hull = Math.max(0, race.hull - worth);

  if (race.hull > 0) {
    return;
  }

  race.wrecks += 1;
  race.hull = rules.loadout.hull;
  race.spin = rules.wreckSeconds * rules.loadout.spin;
  race.safe = race.spin + rules.safeSeconds;
  race.speed *= rules.wreckSpeed;
  knockBack(race);
  lap.events.push({ type: 'wreck', z: race.z, x });
}

/**
 * A rival is taken down: it spins and loses most of its speed, and its hull is whole again
 * when it flies on.
 *
 * @param {Lap} lap
 * @param {Racer} rival
 * @param {number} seconds
 * @param {TakedownCause} by
 */
export function takeDown(lap, rival, seconds, by) {
  rival.spin = seconds;
  rival.speed *= rulesOf(lap.config).takedownSlow;
  rival.boost = 0;
  rival.hull = rulesOf(lap.config).rivalHull;
  lap.events.push({ type: 'takedown', pilot: rival.pilot, z: rival.z, x: rival.x, points: trick(lap, TRICK_POINTS.takedown), by });
}
