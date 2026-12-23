/** @import { AbyssConfig, AbyssLoadout, ArmKind, ArmLayout, Breed, FloorLayout, FoeKind, GiftKind, Rarity, Relic } from './domain/types.js' */

/**
 * The first world under the arcade, floor by floor: who lives there, how thick they come, and
 * when its champions, its surges and its token thieves do. The last floor is the Collector's.
 *
 * @type {readonly FloorLayout[]}
 */
export const ABYSS_FLOORS = Object.freeze([
  {
    name: 'The Lost Tokens',
    whisper: 'Lyra: "They have been on shift since 1987. Send them home!"',
    look: 'tokens',
    width: 1300,
    height: 1500,
    seconds: 95,
    crowd: [8, 46],
    armor: 1,
    fury: 0.8,
    posts: 15,
    cabinets: ['disco', 'bomb'],
    herds: [
      { kind: 'glimmit', from: 0, weight: 6 },
      { kind: 'skitter', from: 16, weight: 4 },
      { kind: 'gloop', from: 48, weight: 2 },
    ],
    arrivals: [
      { at: 36, what: 'surge', kind: 'fangle', count: 14 },
      { at: 56, what: 'champion', kind: 'skitter' },
      { at: 78, what: 'surge', kind: 'glimmit', count: 26 },
    ],
    boss: false,
  },
  {
    name: 'The Cable Roots',
    whisper: 'The walls hum, a little off key. Somebody still pays rent here.',
    look: 'roots',
    width: 1400,
    height: 1500,
    seconds: 110,
    crowd: [14, 76],
    armor: 1.5,
    fury: 0.85,
    posts: 18,
    cabinets: ['cake', 'heart'],
    herds: [
      { kind: 'glimmit', from: 0, weight: 3 },
      { kind: 'skitter', from: 0, weight: 4 },
      { kind: 'gloop', from: 0, weight: 3 },
      { kind: 'coilback', from: 18, weight: 1.6 },
      { kind: 'emberling', from: 46, weight: 2 },
    ],
    arrivals: [
      { at: 24, what: 'surge', kind: 'fangle', count: 22 },
      { at: 42, what: 'champion', kind: 'gloop' },
      { at: 58, what: 'runner', kind: 'tokenjaw' },
      { at: 74, what: 'surge', kind: 'skitter', count: 32 },
      { at: 92, what: 'champion', kind: 'coilback' },
    ],
    boss: false,
  },
  {
    name: 'The Cold Vault',
    whisper: 'HORIZON: "Every coin he ever took. He never spent one."',
    look: 'vault',
    width: 1400,
    height: 1600,
    seconds: 120,
    crowd: [28, 125],
    armor: 3,
    fury: 0.9,
    posts: 16,
    cabinets: ['heart', 'cake', 'disco'],
    herds: [
      { kind: 'skitter', from: 0, weight: 4 },
      { kind: 'gloop', from: 0, weight: 2 },
      { kind: 'emberling', from: 0, weight: 3 },
      { kind: 'coilback', from: 10, weight: 1.4 },
      { kind: 'wardstone', from: 20, weight: 1.6 },
      { kind: 'glimmit', from: 40, weight: 4 },
    ],
    arrivals: [
      { at: 18, what: 'surge', kind: 'fangle', count: 30 },
      { at: 34, what: 'champion', kind: 'emberling' },
      { at: 52, what: 'runner', kind: 'tokenjaw' },
      { at: 68, what: 'surge', kind: 'glimmit', count: 54 },
      { at: 86, what: 'champion', kind: 'wardstone' },
      { at: 104, what: 'surge', kind: 'fangle', count: 40 },
    ],
    boss: false,
  },
  {
    name: "The Collector's Seat",
    whisper: 'The Collector: "Rent is due. And wipe your feet."',
    look: 'seat',
    width: 1000,
    height: 1200,
    seconds: 0,
    crowd: [8, 30],
    armor: 4.6,
    fury: 1.35,
    posts: 0,
    cabinets: [],
    herds: [
      { kind: 'glimmit', from: 0, weight: 3 },
      { kind: 'skitter', from: 0, weight: 2 },
    ],
    arrivals: [],
    boss: true,
  },
]);

/** @type {Readonly<Record<FoeKind, Breed>>} */
export const ABYSS_BREEDS = Object.freeze({
  glimmit: { name: 'Glimmit', hp: 10, speed: 62, power: 7, r: 12, worth: 10, glints: 1 },
  skitter: { name: 'Skitter', hp: 15, speed: 96, power: 8, r: 13, worth: 15, glints: 1 },
  gloop: { name: 'Gloop', hp: 42, speed: 44, power: 11, r: 19, worth: 25, glints: 2 },
  fangle: { name: 'Fangle', hp: 9, speed: 165, power: 8, r: 12, worth: 12, glints: 1 },
  coilback: { name: 'Coilback', hp: 46, speed: 40, power: 10, r: 18, worth: 40, glints: 3 },
  emberling: { name: 'Emberling', hp: 26, speed: 72, power: 13, r: 14, worth: 30, glints: 2 },
  wardstone: { name: 'Wardstone', hp: 150, speed: 34, power: 18, r: 27, worth: 80, glints: 6 },
  tokenjaw: { name: 'Tokenjaw', hp: 150, speed: 150, power: 0, r: 18, worth: 250, glints: 14 },
  collector: { name: 'The Collector', hp: 54000, speed: 30, power: 26, r: 92, worth: 4000, glints: 0 },
});

/** @type {Readonly<Record<ArmKind, ArmLayout>>} */
export const ABYSS_ARMS = Object.freeze({
  spark: { name: 'Spark Volley', ascended: 'Starstorm', partner: 'haste', every: [0.8, 0.8, 0.74, 0.74, 0.66, 0.4], power: [10, 12, 14, 17, 20, 26], count: [1, 2, 2, 3, 3, 5], reach: [340, 340, 350, 350, 360, 400] },
  arc: { name: 'Arc Coil', ascended: 'Thunderhead', partner: 'magnet', every: [2.1, 2, 1.9, 1.8, 1.6, 1], power: [20, 25, 31, 38, 46, 62], count: [2, 3, 4, 5, 6, 11], reach: [280, 290, 300, 310, 320, 400] },
  ember: { name: 'Ember Ring', ascended: 'Sunwheel', partner: 'vigor', every: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2], power: [6, 7, 9, 11, 13, 21], count: [2, 3, 3, 4, 5, 8], reach: [66, 70, 76, 82, 88, 112] },
  drones: { name: 'Drone Wing', ascended: 'Hornet Swarm', partner: 'bond', every: [0.72, 0.72, 0.68, 0.66, 0.6, 0.36], power: [7, 8, 9, 11, 13, 18], count: [1, 2, 2, 3, 3, 5], reach: [260, 260, 270, 280, 290, 330] },
  frost: { name: 'Frost Wave', ascended: 'Deep Winter', partner: 'stride', every: [4.2, 4, 3.7, 3.4, 3.1, 2.1], power: [16, 21, 27, 34, 42, 62], count: [1, 1, 1, 1, 1, 1], reach: [115, 130, 148, 166, 184, 270] },
  rebound: { name: 'Rebound Disc', ascended: 'Grand Slam', partner: 'might', every: [2.5, 2.4, 2.3, 2.1, 1.9, 1.3], power: [18, 22, 26, 31, 37, 50], count: [1, 1, 2, 2, 3, 5], reach: [4, 5, 6, 7, 8, 14] },
});

/** @type {Readonly<Record<GiftKind, { name: string, amount: number }>>} */
export const ABYSS_GIFTS = Object.freeze({
  might: { name: 'Might', amount: 0.12 },
  haste: { name: 'Haste', amount: 0.07 },
  vigor: { name: 'Vigor', amount: 20 },
  stride: { name: 'Stride', amount: 0.08 },
  magnet: { name: 'Magnet', amount: 0.3 },
  bond: { name: 'Bond', amount: 0.24 },
});

/** How often a chest holds something of each rarity, in shares of a hundred. */
/** @type {Readonly<Record<Rarity, number>>} */
export const RARITY_SHARES = Object.freeze({ common: 56, rare: 29, epic: 11, legendary: 4 });

/** @type {readonly Relic[]} */
export const ABYSS_RELICS = Object.freeze([
  { id: 'knuckle', name: 'Brass Knuckle', rarity: 'common', blurb: 'Hit #% harder', amount: [6, 10, 14, 18, 22] },
  { id: 'soles', name: 'Quiet Soles', rarity: 'common', blurb: 'Walk #% faster', amount: [4, 6, 8, 10, 12] },
  { id: 'battery', name: 'Old Battery', rarity: 'common', blurb: '# more health', amount: [12, 20, 28, 36, 45] },
  { id: 'lint', name: 'Lint Magnet', rarity: 'common', blurb: 'Glints come from #% farther', amount: [15, 25, 35, 45, 60] },
  { id: 'coil', name: 'Copper Coil', rarity: 'rare', blurb: 'Strike #% more often', amount: [5, 8, 11, 14, 18] },
  { id: 'fuse', name: 'Warm Fuse', rarity: 'rare', blurb: 'Every 15th foe down heals #', amount: [1, 2, 3, 4, 5] },
  { id: 'whistle', name: "Tamer's Whistle", rarity: 'rare', blurb: 'Friends hit #% harder', amount: [15, 25, 35, 45, 60] },
  { id: 'slot', name: 'Lucky Slot', rarity: 'rare', blurb: 'Grow #% faster', amount: [6, 10, 14, 18, 22] },
  { id: 'thorns', name: 'Thorn Casing', rarity: 'epic', blurb: 'Whoever touches you takes #', amount: [30, 50, 75, 105, 140] },
  { id: 'overclock', name: 'Overclock Chip', rarity: 'epic', blurb: 'Each level sets off a wave of #', amount: [40, 70, 105, 145, 190] },
  { id: 'coin', name: 'Second Coin', rarity: 'legendary', blurb: 'Once a descent, get back up with #% health', amount: [40, 55, 70, 85, 100] },
  { id: 'key', name: "Landlord's Key", rarity: 'legendary', blurb: 'Set out with # extra levels', amount: [1, 2, 3, 4, 5] },
]);

/** @type {AbyssLoadout} */
export const NO_LOADOUT = Object.freeze({ relics: Object.freeze({}), friend: null, rest: 0 });

/** @type {AbyssConfig} */
export const ABYSS = Object.freeze({
  floors: ABYSS_FLOORS,
  breeds: ABYSS_BREEDS,
  arms: ABYSS_ARMS,
  gifts: ABYSS_GIFTS,
  relics: ABYSS_RELICS,
  rarities: RARITY_SHARES,
  loadout: NO_LOADOUT,
});
