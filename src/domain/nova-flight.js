import { nextRandom } from './random.js';

/**
 * What every part of the Nova game shares: one step's changes to space while they are being
 * gathered, chance, ids, and how each kind of enemy is built.
 *
 * @import {
 *   Beam,
 *   Dust,
 *   Enemy,
 *   EnemyKind,
 *   EnemyShot,
 *   GameConfig,
 *   GameEvent,
 *   GameState,
 *   Loot,
 *   NovaConfig,
 *   NovaState,
 *   Shot,
 * } from './types.js'
 *
 * @typedef {NovaState & { enemies: Enemy[], shots: Shot[], fire: EnemyShot[], beams: Beam[], loot: Loot[], dust: Dust[] }} Space
 *
 * @typedef {object} Flight one step's changes to space, gathered before they become a state
 * @property {GameState} state the state the step began with, the ship already moved
 * @property {Space} space
 * @property {number} seed
 * @property {number} lives
 * @property {number} charge the super meter's charge the step earned
 * @property {boolean} mercy whether the ship was lost this step, which clears the enemies' fire
 * @property {GameConfig} config
 * @property {GameEvent[]} events
 */

/** How each kind of enemy is built, before its sector's speed and armor. */
export const BUILD = Object.freeze({
  rock: { rx: 25, ry: 25, hp: 3, speed: [70, 115] },
  pebble: { rx: 14, ry: 14, hp: 1, speed: [95, 135] },
  crystal: { rx: 23, ry: 27, hp: 8, speed: [58, 66] },
  pod: { rx: 16, ry: 18, hp: 2, speed: [72, 92] },
  meteor: { rx: 15, ry: 15, hp: 2, speed: [215, 275] },
  drone: { rx: 18, ry: 14, hp: 2, speed: [78, 78] },
  dart: { rx: 13, ry: 18, hp: 2, speed: [190, 190] },
  gunship: { rx: 29, ry: 20, hp: 7, speed: [75, 75] },
  lancer: { rx: 20, ry: 25, hp: 8, speed: [85, 85] },
  turret: { rx: 15, ry: 15, hp: 14, speed: [0, 0] },
  boss: { rx: 86, ry: 30, hp: 0, speed: [70, 70] },
});

/** Nothing of these gets tougher from sector to sector: rock is rock, wherever it drifts. */
/** @type {ReadonlySet<EnemyKind>} */
const PLAIN = new Set(/** @type {EnemyKind[]} */ (['rock', 'pebble', 'crystal', 'pod', 'meteor', 'boss']));

/**
 * @param {GameConfig} config
 * @returns {NovaConfig}
 */
export function rulesOf(config) {
  return /** @type {NovaConfig} */ (config.nova);
}

/**
 * Where the ship flies: the line a paddle's middle runs along.
 *
 * @param {GameConfig} config
 */
export function shipY(config) {
  return config.height - config.paddle.inset - config.paddle.height / 2;
}

/**
 * @param {Flight} flight
 * @param {number} min
 * @param {number} max
 */
export function draw(flight, min, max) {
  const roll = nextRandom(flight.seed);
  flight.seed = roll.seed;
  return min + roll.value * (max - min);
}

/**
 * @param {Flight} flight
 */
export function nextId(flight) {
  flight.space.nextId += 1;
  return flight.space.nextId - 1;
}

/**
 * @param {Flight} flight
 */
export function speedOf(flight) {
  return 1 + flight.space.sector * rulesOf(flight.config).speedPerSector;
}

/**
 * @param {Pick<NovaState, 'chain'>} space
 * @param {NovaConfig} rules
 * @returns {number} what each enemy downed now scores times: one more for every few downed
 */
export function multiplier(space, rules) {
  return Math.min(rules.maxMultiplier, 1 + Math.floor(space.chain / rules.chainStep));
}

/**
 * How hot the fight has become: the higher the player's multiplier, the faster and the thicker
 * the enemies' fire. A hit cools it, so the game leans on whoever is flying well and eases off
 * whoever is not.
 *
 * @param {Flight} flight
 * @returns {number} 1 at first, and more from there
 */
export function heatOf({ space, config }) {
  const rules = rulesOf(config);
  return 1 + (multiplier(space, rules) - 1) * rules.heatPerStep;
}

/**
 * A new enemy, at the top of the court, moving as its kind does.
 *
 * @param {Flight} flight
 * @param {EnemyKind} kind
 * @param {Partial<Enemy>} placed
 * @returns {Enemy}
 */
export function build(flight, kind, placed) {
  const { rx, ry, hp: plain, speed } = BUILD[kind];
  const hp = PLAIN.has(kind) ? plain : Math.round(plain * (1 + flight.space.sector * rulesOf(flight.config).armorPerSector));

  return {
    id: nextId(flight),
    kind,
    x: flight.config.width / 2,
    y: -ry - 4,
    vx: 0,
    vy: draw(flight, speed[0], speed[1]) * speedOf(flight),
    rx,
    ry,
    hp,
    maxHp: hp,
    age: 0,
    home: 0,
    sway: 0,
    phase: 0,
    angle: 0,
    spin: 0,
    fireIn: 0,
    stage: 0,
    ...placed,
  };
}
