/** @import { BossLayout, SectorLayout } from './domain/types.js' */

/**
 * The bosses of the Nova game, one to a sector: what each looks like, how tough it is, and how it
 * attacks. Its patterns share its health evenly, so it grows fiercer as it weakens.
 *
 * @type {Readonly<Record<string, BossLayout>>}
 */
const BOSSES = {
  // A mountain with a molten heart. It throws pieces of itself.
  goliath: {
    name: 'Goliath',
    look: 'goliath',
    rx: 66,
    ry: 58,
    hp: 110,
    top: 160,
    swing: 95,
    pace: 0.5,
    worth: 300,
    turrets: [],
    phases: [
      [{ kind: 'rocks', every: 2.2, count: 2 }],
      [{ kind: 'rocks', every: 2.4, count: 2 }, { kind: 'ring', every: 2.6, count: 10 }],
    ],
  },
  // The mother of drones: her brood comes in pairs, and her fire turns.
  queen: {
    name: 'Hive Queen',
    look: 'queen',
    rx: 72,
    ry: 40,
    hp: 165,
    top: 150,
    swing: 130,
    pace: 0.6,
    worth: 500,
    turrets: [],
    phases: [
      [{ kind: 'drones', every: 4.2, count: 2 }, { kind: 'aimed', every: 1.7, count: 2, spread: 0.24 }],
      [{ kind: 'drones', every: 5, count: 2 }, { kind: 'spiral', every: 0.34, count: 3 }],
    ],
  },
  // A cannon with a ship built round it.
  longbow: {
    name: 'Longbow',
    look: 'longbow',
    rx: 58,
    ry: 52,
    hp: 225,
    top: 150,
    swing: 150,
    pace: 0.55,
    worth: 700,
    turrets: [],
    phases: [
      [{ kind: 'beam', every: 3.7, count: 1, spread: 0 }, { kind: 'aimed', every: 2.3, count: 3, spread: 0.24 }],
      [{ kind: 'beam', every: 3.6, count: 2, spread: 150 }, { kind: 'darts', every: 4.6, count: 2 }],
      [{ kind: 'beam', every: 3.7, count: 3, spread: 156 }, { kind: 'aimed', every: 2.4, count: 2, spread: 0.3 }],
    ],
  },
  // A fortress that shuts the way: walls of fire, with one gate in each.
  warden: {
    name: 'Warden',
    look: 'warden',
    rx: 78,
    ry: 42,
    hp: 270,
    top: 150,
    swing: 110,
    pace: 0.45,
    worth: 900,
    turrets: [[-54, 20], [54, 20]],
    phases: [
      [{ kind: 'wall', every: 3.3, count: 9 }, { kind: 'aimed', every: 2.4, count: 1, spread: 0 }],
      [{ kind: 'wall', every: 3, count: 9 }, { kind: 'rocks', every: 3.2, count: 2 }],
      [{ kind: 'wall', every: 2.9, count: 9 }, { kind: 'ring', every: 3.5, count: 11 }],
    ],
  },
  // The flagship, with a battery on each shoulder and everything the others have.
  dreadnought: {
    name: 'Dreadnought',
    look: 'dreadnought',
    rx: 118,
    ry: 46,
    hp: 430,
    top: 150,
    swing: 95,
    pace: 0.5,
    worth: 2000,
    turrets: [[-88, 16], [-46, 32], [46, 32], [88, 16]],
    phases: [
      [{ kind: 'aimed', every: 1.7, count: 3, spread: 0.2 }, { kind: 'drones', every: 7, count: 2 }],
      [{ kind: 'ring', every: 2.4, count: 12 }, { kind: 'beam', every: 4.2, count: 2, spread: 170 }],
      [{ kind: 'wall', every: 3.2, count: 9 }, { kind: 'aimed', every: 1.9, count: 3, spread: 0.2 }],
      [{ kind: 'spiral', every: 0.3, count: 4 }, { kind: 'beam', every: 4.4, count: 1, spread: 0 }, { kind: 'darts', every: 6.5, count: 2 }],
    ],
  },
};

/**
 * The sectors of the Nova game, flown in order: what comes in each, wave by wave, and the boss it
 * ends with. Each brings something new to learn: fuel pods to set off and a crystal to crack in
 * the first, darts in the second, lancers in the third, meteors in the fourth.
 *
 * @type {readonly SectorLayout[]}
 */
export const NOVA_SECTORS = deepFreeze(/** @type {SectorLayout[]} */ ([
  {
    name: 'Rock Garden',
    boss: BOSSES.goliath,
    waves: [
      { kind: 'rock', count: 6, every: 0.8, formation: 'scatter' },
      { kind: 'drone', count: 5, every: 0.12, formation: 'vee' },
      { kind: 'pod', count: 3, every: 0.8, formation: 'scatter' },
      { kind: 'rock', count: 7, every: 0.6, formation: 'scatter', rush: true },
      { kind: 'crystal', count: 1, every: 1, formation: 'scatter' },
      { kind: 'drone', count: 8, every: 0.35, formation: 'line', rush: true },
      { kind: 'pebble', count: 14, every: 0.28, formation: 'scatter' },
      { kind: 'drone', count: 7, every: 0.12, formation: 'vee', rush: true },
    ],
  },
  {
    name: 'Drone Hive',
    boss: BOSSES.queen,
    waves: [
      { kind: 'drone', count: 10, every: 0.28, formation: 'snake' },
      { kind: 'dart', count: 3, every: 1, formation: 'scatter' },
      { kind: 'drone', count: 12, every: 0.32, formation: 'pincer', rush: true },
      { kind: 'pod', count: 4, every: 0.5, formation: 'scatter', rush: true },
      { kind: 'drone', count: 9, every: 0.1, formation: 'vee' },
      { kind: 'crystal', count: 1, every: 1, formation: 'scatter', rush: true },
      { kind: 'dart', count: 5, every: 0.7, formation: 'scatter', rush: true },
      { kind: 'drone', count: 12, every: 0.24, formation: 'line' },
    ],
  },
  {
    name: 'Gunship Alley',
    boss: BOSSES.longbow,
    waves: [
      { kind: 'gunship', count: 2, every: 1.2, formation: 'scatter' },
      { kind: 'drone', count: 8, every: 0.26, formation: 'line', rush: true },
      { kind: 'lancer', count: 1, every: 1, formation: 'scatter' },
      { kind: 'rock', count: 7, every: 0.55, formation: 'scatter', rush: true },
      { kind: 'drone', count: 12, every: 0.24, formation: 'snake' },
      { kind: 'gunship', count: 2, every: 1, formation: 'scatter', rush: true },
      { kind: 'dart', count: 6, every: 0.6, formation: 'scatter' },
      { kind: 'crystal', count: 1, every: 1, formation: 'scatter', rush: true },
      { kind: 'pebble', count: 10, every: 0.3, formation: 'scatter', rush: true },
      { kind: 'lancer', count: 2, every: 1.4, formation: 'scatter' },
      { kind: 'drone', count: 9, every: 0.1, formation: 'vee', rush: true },
    ],
  },
  {
    name: 'Meteor Storm',
    boss: BOSSES.warden,
    waves: [
      { kind: 'meteor', count: 14, every: 0.4, formation: 'scatter' },
      { kind: 'rock', count: 9, every: 0.4, formation: 'scatter' },
      { kind: 'pod', count: 5, every: 0.45, formation: 'scatter', rush: true },
      { kind: 'lancer', count: 2, every: 1.2, formation: 'scatter' },
      { kind: 'meteor', count: 9, every: 0.5, formation: 'scatter', rush: true },
      { kind: 'drone', count: 14, every: 0.26, formation: 'pincer' },
      { kind: 'crystal', count: 2, every: 1.2, formation: 'scatter', rush: true },
      { kind: 'gunship', count: 2, every: 1, formation: 'scatter', rush: true },
      { kind: 'pebble', count: 12, every: 0.25, formation: 'scatter', rush: true },
      { kind: 'meteor', count: 20, every: 0.26, formation: 'scatter' },
    ],
  },
  {
    name: 'The Dreadnought',
    boss: BOSSES.dreadnought,
    waves: [
      { kind: 'drone', count: 11, every: 0.09, formation: 'vee' },
      { kind: 'dart', count: 6, every: 0.5, formation: 'scatter', rush: true },
      { kind: 'gunship', count: 2, every: 0.9, formation: 'scatter' },
      { kind: 'drone', count: 10, every: 0.24, formation: 'snake', rush: true },
      { kind: 'lancer', count: 2, every: 1.3, formation: 'scatter', rush: true },
      { kind: 'crystal', count: 2, every: 0.8, formation: 'scatter' },
      { kind: 'pod', count: 4, every: 0.4, formation: 'scatter', rush: true },
      { kind: 'drone', count: 16, every: 0.22, formation: 'pincer', rush: true },
    ],
  },
]));

/**
 * @template T
 * @param {T} value
 * @returns {T} the same, with nothing in it that can be changed
 */
function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }

  return value;
}
