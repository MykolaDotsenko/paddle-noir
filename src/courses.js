/** @import { CourseLayout, Pilot } from './domain/types.js' */

/**
 * The cup of the Warp game: eight courses flown in order, from a sunset skyway to the final salvage arena.
 * The pilots are the regulars of the arcade the career knows, each in a craft and a color of
 * their own, and some with a way of racing of their own; the field grows faster course by
 * course, and the last race is against the Landlord, who drops mines for whoever follows.
 * Each course says how it bends and rolls, how far apart its rings, boost pads, ramps, gates,
 * rocket crates, nitro cells and hazards come, how well the player must place to go through, where
 * its trench runs and its gate to hyperspace hangs, and how often the field hunts the player.
 */

/**
 * How much faster than the paces written below the whole field flies. The paces say who is
 * faster than whom; this says how fast the field is against a player with a bridge to fight
 * with. It was set by flying the cup with human-like bots that use the bridge: a casual one
 * takes the cup about seven times in ten, a decent or a skilled one nearly always.
 */
const FIELD = 1.1;

/**
 * @param {string} name
 * @param {string} rgb
 * @param {Pilot['craft']} craft
 * @param {number} pace
 * @param {number} skill
 * @param {Pilot['trait']} [trait]
 * @returns {Pilot}
 */
const pilot = (name, rgb, craft, pace, skill, trait = 'none') => Object.freeze({ name, rgb, craft, pace: pace * FIELD, skill, trait });

const ROMA = pilot('Roma', '96, 165, 250', 'jet', 0.99, 0.55);
const HALYNA = pilot('Halyna', '244, 114, 182', 'wing', 1.0, 0.6);
const TARAS = pilot('Taras', '163, 230, 53', 'dart', 1.02, 0.6);
const JANITOR = pilot('Janitor', '148, 163, 184', 'saucer', 1.03, 0.65);
const HRYTS = pilot('Hryts', '251, 146, 60', 'jet', 1.04, 0.65);
const SANYA = pilot('Sanya', '45, 212, 191', 'dart', 1.06, 0.75, 'blocker');
const WOBBLE = pilot('DJ Wobble', '232, 121, 249', 'saucer', 1.07, 0.7, 'weaver');
const ZINA = pilot('Zina', '250, 204, 21', 'cross', 1.09, 0.85, 'blocker');
const LAG = pilot('LAG', '167, 139, 250', 'stealth', 1.1, 0.8, 'weaver');
const FROST = pilot('Frost', '147, 197, 253', 'wing', 1.08, 0.81, 'weaver');
const CINDER = pilot('Cinder', '249, 115, 22', 'heavy', 1.10, 0.86, 'miner');
const RIVET = pilot('Rivet', '132, 204, 22', 'pod', 1.10, 0.88, 'blocker');
const LANDLORD = pilot('Landlord', '239, 68, 68', 'heavy', 1.1, 0.9, 'miner');

/** @type {readonly CourseLayout[]} */
export const WARP_COURSES = Object.freeze(/** @type {CourseLayout[]} */ (/** @type {unknown} */ ([
  {
    name: 'Sunset Skyway',
    theme: 'sunset',
    length: 2200,
    bends: [[260, 0], [300, 0.9], [200, 0], [320, -1.1], [240, 0.5], [300, 0], [280, -0.8], [300, 1]],
    hills: [[1, 420, 0.1], [0.35, 170, 0.6]],
    every: { rings: 100, pads: 185, mines: 0, debris: 0, cargo: 340, ramps: 560, gates: 0, crates: 440, cells: 450, chips: 150, repairs: 800 },
    hyper: [1330, 0.7],
    hunt: 17,
    pilots: [ROMA, HALYNA, TARAS, JANITOR, HRYTS],
    qualify: 3,
  },
  {
    name: 'Neon Canyon',
    theme: 'canyon',
    length: 2400,
    bends: [[200, 0], [260, -1.4], [180, 1.2], [240, 0], [300, 1.6], [220, -1.5], [260, 0.6], [340, -0.9], [200, 0.7], [200, 0]],
    hills: [[1.4, 360, 0.3], [0.5, 140, 0.2]],
    every: { rings: 115, pads: 190, mines: 330, debris: 0, cargo: 0, ramps: 650, gates: 630, crates: 420, cells: 440, chips: 165, repairs: 1050 },
    trench: [1180, 1560],
    hunt: 14,
    pilots: [TARAS, JANITOR, HRYTS, SANYA, WOBBLE],
    qualify: 3,
  },
  {
    name: 'Cloud Nine',
    theme: 'clouds',
    length: 2500,
    bends: [[240, 0], [320, 1.1], [260, -1.1], [200, 0.4], [300, -1.6], [260, 1.4], [320, 0], [300, -0.7], [300, 0.9]],
    hills: [[2, 480, 0], [0.7, 190, 0.4]],
    every: { rings: 105, pads: 195, mines: 0, debris: 350, cargo: 330, ramps: 410, gates: 780, crates: 410, cells: 440, chips: 160, repairs: 1050 },
    hyper: [1180, -0.76],
    hunt: 13,
    pilots: [HRYTS, SANYA, WOBBLE, ZINA, LAG],
    qualify: 3,
  },
  {
    name: 'Orbital Ring',
    theme: 'orbit',
    length: 2600,
    bends: [[220, 0], [400, 1.8], [200, 0], [400, -1.8], [260, 0.5], [320, 1.3], [400, -1.2], [400, 0]],
    hills: [[1.2, 300, 0.5], [0.9, 210, 0.1]],
    every: { rings: 115, pads: 190, mines: 300, debris: 290, cargo: 0, ramps: 550, gates: 550, crates: 400, cells: 420, chips: 165, repairs: 1010 },
    trench: [1560, 1990],
    hyper: [860, 0.78],
    hunt: 12,
    pilots: [SANYA, WOBBLE, ZINA, LAG, HRYTS],
    qualify: 3,
  },
  {
    name: 'Warp Core',
    theme: 'tunnel',
    length: 2800,
    bends: [[200, 0], [240, -1.7], [240, 1.7], [200, 0], [300, 2], [260, -2], [300, 0.8], [360, -1.2], [300, 1.4], [400, 0]],
    hills: [[1.8, 330, 0.2], [0.8, 150, 0.7]],
    every: { rings: 110, pads: 195, mines: 280, debris: 320, cargo: 390, ramps: 510, gates: 460, crates: 380, cells: 430, chips: 165, repairs: 950 },
    trench: [1620, 2150],
    hyper: [840, -0.78],
    hunt: 10,
    pilots: [WOBBLE, ZINA, LAG, SANYA, LANDLORD],
    qualify: 2,
  },
  {
    name: 'Frostbite Pass',
    theme: 'ice',
    length: 2600,
    bends: [[240, 0], [260, -1.5], [340, 1.8], [240, 0], [300, -1.7], [280, 1.4], [260, -0.8], [300, 1.1], [380, 0]],
    hills: [[2.2, 460, 0.2], [0.8, 200, 0.5]],
    every: { rings: 100, pads: 180, mines: 0, debris: 370, cargo: 0, ramps: 420, gates: 700, crates: 410, cells: 400, chips: 155, repairs: 1050 },
    hyper: [1290, 0.78],
    hunt: 11,
    pilots: [WOBBLE, ZINA, FROST, LAG, HRYTS],
    qualify: 3,
  },
  {
    name: 'Inferno Foundry',
    theme: 'lava',
    length: 2800,
    bends: [[220, 0], [320, 1.5], [260, -1.7], [360, 0.7], [240, -1.8], [320, 1.5], [280, 0], [400, -1.2], [400, 0]],
    hills: [[1.7, 400, 0.3], [0.6, 180, 0.4]],
    every: { rings: 115, pads: 175, mines: 370, debris: 330, cargo: 430, ramps: 480, gates: 590, crates: 320, cells: 365, chips: 160, repairs: 930 },
    trench: [1010, 1470],
    hyper: [1960, -0.78],
    hunt: 10,
    pilots: [FROST, SANYA, ZINA, LAG, CINDER],
    qualify: 3,
  },
  {
    name: 'Scrapyard Dominion',
    theme: 'scrap',
    length: 3000,
    bends: [[240, 0], [300, -1.6], [300, 1.6], [360, 0], [240, -2], [360, 1.8], [320, -1.3], [400, 1.2], [480, 0]],
    hills: [[1.4, 420, 0.2], [0.7, 210, 0.6]],
    every: { rings: 105, pads: 165, mines: 330, debris: 340, cargo: 420, ramps: 460, gates: 620, crates: 310, cells: 350, chips: 155, repairs: 910 },
    trench: [1960, 2510],
    hyper: [1270, 0.78],
    hunt: 9,
    pilots: [FROST, CINDER, RIVET, LAG, LANDLORD],
    qualify: 2,
  },
].map((course) => Object.freeze({
  ...course,
  bends: Object.freeze(course.bends.map((bend) => Object.freeze(bend))),
  hills: Object.freeze(course.hills.map((hill) => Object.freeze(hill))),
  every: Object.freeze(course.every),
  pilots: Object.freeze(course.pilots),
})))));
