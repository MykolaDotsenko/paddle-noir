import { THEME } from './theme.js';

/**
 * How everything in the Abyss game looks: the paint and the light of each creature, the color
 * and the sign of each thing the hero can be given, and the light and the walls of each floor.
 *
 * @import { ArmKind, FindKind, FloorLook, FoeKind, GiftKind, Rarity } from '../../domain/types.js'
 * @import { DepthKind } from '../model/depths.js'
 * @import { Light } from '../model/render.js'
 *
 * @typedef {object} Being how a creature is shown
 * @property {string} paint "r, g, b"
 * @property {string} glow "r, g, b"
 * @property {number} size board units to one of its model's own
 * @property {number} high how high over the ground its middle is, in board units
 * @property {boolean} walks whether it has steps to show
 */

/** @type {Readonly<Record<FoeKind | 'hero', Being>>} */
export const BEINGS = Object.freeze({
  hero: { paint: '40, 120, 170', glow: '90, 220, 255', size: 1.54, high: 24, walks: true },
  glimmit: { paint: '250, 190, 60', glow: '255, 214, 110', size: 1.37, high: 18, walks: true },
  skitter: { paint: '190, 40, 110', glow: '255, 110, 190', size: 1.27, high: 10, walks: true },
  gloop: { paint: '60, 190, 90', glow: '170, 255, 130', size: 1.39, high: 13, walks: false },
  fangle: { paint: '120, 70, 210', glow: '210, 150, 255', size: 1.13, high: 18, walks: true },
  coilback: { paint: '50, 110, 200', glow: '130, 210, 255', size: 1.56, high: 14, walks: true },
  emberling: { paint: '78, 46, 50', glow: '255, 150, 60', size: 1.34, high: 13, walks: true },
  wardstone: { paint: '120, 130, 140', glow: '90, 240, 210', size: 1.32, high: 26, walks: true },
  tokenjaw: { paint: '150, 60, 30', glow: '255, 220, 100', size: 1.61, high: 22, walks: true },
  collector: { paint: '130, 30, 70', glow: '255, 90, 90', size: 1.9, high: 70, walks: false },
});

/** A gilded creature's paint. */
export const GILT = '255, 196, 60';

/** What gives light, breaks and burns in the colors of the kind it is of. */
/** @type {Readonly<Record<ArmKind | GiftKind | 'snack', string>>} */
export const SIGN_RGB = Object.freeze({
  spark: '125, 220, 255',
  arc: '140, 150, 255',
  ember: '255, 140, 60',
  drones: '94, 234, 212',
  frost: '165, 215, 255',
  rebound: '250, 204, 21',
  might: '248, 113, 113',
  haste: '253, 224, 130',
  vigor: '244, 114, 182',
  stride: '163, 230, 53',
  magnet: '192, 132, 252',
  bond: '251, 146, 60',
  snack: '251, 146, 160',
});

/** @type {Readonly<Record<Rarity, string>>} */
export const RARITY_RGB = Object.freeze({ common: '190, 200, 220', rare: '96, 165, 250', epic: '216, 130, 254', legendary: '251, 191, 36' });

/** @type {Readonly<Record<FindKind, { model: DepthKind, paint: string, glow: string, rgb: string, size: number }>>} */
export const FINDS = Object.freeze({
  soul: { model: 'glimmit', paint: '250, 190, 60', glow: '255, 214, 110', rgb: '125, 255, 214', size: 0.9 },
  chest: { model: 'chest', paint: '120, 50, 40', glow: '255, 200, 90', rgb: '255, 200, 90', size: 1.25 },
  heart: { model: 'heart', paint: '230, 50, 90', glow: '255, 120, 160', rgb: '251, 113, 153', size: 1.1 },
  lodestone: { model: 'lodestone', paint: '200, 40, 40', glow: '120, 200, 255', rgb: '192, 132, 252', size: 1.2 },
  bomb: { model: 'bomb', paint: '60, 60, 70', glow: '255, 160, 60', rgb: '255, 150, 60', size: 1.35 },
});

/** What foes throw is this one hot rose, whoever throws it, as in the Nova game. */
export const THREAT_RGB = '255, 62, 108';
export const GLINT_RGB = '140, 240, 120';
export const HERO_RGB = THEME.side.player.rgb;

/**
 * @typedef {object} World the look of a floor
 * @property {string} key
 * @property {Light} light what its creatures are lit by
 * @property {string} dark the color of the dark beyond the hero's lamp
 * @property {number} gloom how dark that is
 * @property {string} base the ground until its picture is there
 * @property {string} wall
 * @property {string} trim the light along the walls
 * @property {string} mote what drifts in the air
 * @property {readonly { model: DepthKind, paint: string, glow: string, size: number }[]} posts
 */

const COINS = Object.freeze({ model: /** @type {const} */ ('coins'), paint: '200, 150, 50', glow: '255, 200, 90', size: 1.4 });
const PILLAR = Object.freeze({ model: /** @type {const} */ ('pillar'), paint: '110, 104, 124', glow: '0, 0, 0', size: 1.4 });

/** @type {Readonly<Record<FloorLook, World>>} */
export const WORLDS = Object.freeze({
  tokens: {
    key: 'tokens',
    light: { zenith: [70, 86, 150], horizon: [150, 140, 190], ground: [60, 40, 90], rim: [90, 160, 220], sun: [-0.5, 1, -0.55], sunlight: [255, 226, 196] },
    dark: '6, 4, 20', gloom: 0.7, base: 'rgb(24, 20, 44)', wall: 'rgb(26, 20, 48)', trim: '244, 114, 182', mote: '190, 170, 255',
    posts: [COINS, { model: 'wreck', paint: '60, 70, 130', glow: '120, 200, 255', size: 1.3 }, PILLAR, { model: 'wreck', paint: '120, 40, 80', glow: '255, 120, 200', size: 1.3 }],
  },
  roots: {
    key: 'roots',
    light: { zenith: [50, 110, 110], horizon: [130, 170, 150], ground: [30, 70, 56], rim: [90, 255, 180], sun: [-0.5, 1, -0.55], sunlight: [240, 236, 200] },
    dark: '2, 12, 12', gloom: 0.72, base: 'rgb(26, 34, 36)', wall: 'rgb(16, 30, 30)', trim: '80, 240, 170', mote: '120, 255, 190',
    posts: [{ model: 'knot', paint: '40, 110, 90', glow: '90, 255, 180', size: 1.35 }, { model: 'pipe', paint: '90, 100, 110', glow: '90, 255, 180', size: 1.55 }, PILLAR, { model: 'knot', paint: '110, 60, 40', glow: '255, 170, 80', size: 1.35 }],
  },
  vault: {
    key: 'vault',
    light: { zenith: [80, 120, 190], horizon: [170, 200, 235], ground: [40, 60, 100], rim: [150, 210, 255], sun: [-0.5, 1, -0.55], sunlight: [240, 240, 236] },
    dark: '3, 8, 22', gloom: 0.76, base: 'rgb(30, 38, 54)', wall: 'rgb(22, 32, 54)', trim: '255, 200, 90', mote: '220, 238, 252',
    posts: [{ model: 'safe', paint: '60, 74, 104', glow: '120, 200, 255', size: 1.25 }, { model: 'ingots', paint: '200, 150, 50', glow: '0, 0, 0', size: 1.3 }, { model: 'frost', paint: '130, 200, 240', glow: '0, 0, 0', size: 1.4 }, PILLAR],
  },
  seat: {
    key: 'seat',
    light: { zenith: [120, 60, 90], horizon: [230, 140, 110], ground: [90, 30, 30], rim: [255, 120, 80], sun: [-0.5, 1, -0.55], sunlight: [255, 220, 184] },
    dark: '16, 2, 8', gloom: 0.62, base: 'rgb(60, 14, 28)', wall: 'rgb(44, 12, 26)', trim: '255, 120, 60', mote: '255, 150, 80',
    posts: [COINS, PILLAR, COINS, PILLAR],
  },
});
