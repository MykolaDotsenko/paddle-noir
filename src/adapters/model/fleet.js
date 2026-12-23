import { ModelBuilder } from './mesh.js';
import { boulder, spire } from './props.js';
import { MATERIAL } from './render.js';

/**
 * Everything that flies in the Nova game, as solid models: the player's starship as it is built
 * up, its wingmen, the enemy fleet, the rocks between the stars, and the five bosses. They are
 * seen from high above, the player's ship flying up the board and everything else down it.
 *
 * @import { Mesh, Point } from './mesh.js'
 *
 * @typedef {'ship' | 'wingman' | 'drone' | 'dart' | 'gunship' | 'lancer' | 'turret' | 'pod' | 'crystal'
 *   | 'rock' | 'boulder' | 'stone' | 'meteor' | 'goliath' | 'queen' | 'longbow' | 'warden' | 'dreadnought'} FleetKind
 *
 * @typedef {object} FleetModel
 * @property {number} raise how far above it the eye is, in radians
 * @property {number} yaw which way its nose is: 0 up the board, half a turn down it
 * @property {'ship' | 'roll' | 'yaw' | 'turn' | 'slow' | 'sway' | 'few' | 'one'} turns how it turns as it
 *   goes: it banks and rolls right over, only banks, looks any way, is one of a crowd that does,
 *   turns so slowly that a few pictures of it will do, only sways, stands one of a few ways, or one
 * @property {number} span half its width, in its own units
 * @property {(model: ModelBuilder, kit: number) => void} build
 */

const { PAINT, TRIM, DARK, METAL, GLASS, THROAT, GLOW, RED, BARE, HAZARD, HULL, ROCK, HOT, MAGMA, GEM } = MATERIAL;
const DOWN = Math.PI;
/** From high above, but not so high that nothing has a side. */
const HIGH = 1.14;

/**
 * An engine's nozzle: a shroud, its lip, and the throat glowing inside it.
 *
 * @param {ModelBuilder} model
 * @param {Point} at the middle of its mouth
 * @param {number} wide
 */
function nozzle(model, at, wide) {
  model.tube(BARE, at, [[wide * 1.9, wide * 1.2], [wide * 0.6, wide * 1.16]], { around: 18 });
  model.tube(METAL, at, [[wide * 0.6, wide * 1.16], [0, wide * 0.98], [0, wide * 0.78], [wide * 0.5, wide * 0.7]], { around: 18, crease: 0.5 });
  model.tube(THROAT, at, [[wide * 0.4, wide * 0.74], [wide * 0.5, 0]], { around: 18 });
}

/**
 * A gun that points ahead: its housing, its barrel and the muzzle.
 *
 * @param {ModelBuilder} model
 * @param {Point} muzzle
 * @param {number} [heavy] how thick it is
 */
function gun(model, [x, y, z], heavy = 1) {
  model.tube(DARK, [x, y, z - 16], [[-3, 0.2], [-1, 1.5 * heavy], [6, 1.5 * heavy], [8, 0.9 * heavy]], { around: 12 });
  model.tube(BARE, [x, y, z], [[-9, 0.62 * heavy], [-2, 0.56 * heavy], [-2, 0.95 * heavy], [0, 0.95 * heavy], [0, 0.4 * heavy]], { around: 10 });
}

/** @type {Readonly<Record<FleetKind, FleetModel>>} */
export const FLEET = Object.freeze({
  // The player's starship: a slim fuselage between two engine booms, on swept wings. `kit` is how
  // many cannons it has been given, and 4 more once it carries missiles.
  ship: { raise: HIGH, yaw: 0, turns: 'ship', span: 33, build(model, kit) {
    const cannons = kit % 4;
    model.loft(PAINT, [[-15, 2.8, 2, 1.8, 0.4, 3], [-6, 4.6, 3.4, 2.4, 0.4, 2.6], [6, 4.8, 3.8, 2.6, 0.3, 2.3], [18, 3.6, 3, 2.2, 0, 2.1], [30, 2, 1.7, 1.5, -0.3], [40, 0.5, 0.4, 0.4, -0.6]], { around: 26 });
    model.loft(DARK, [[34, 1.36, 1.1, 1.05, -0.4], [40, 0.56, 0.46, 0.46, -0.6], [46, 0.12, 0.12, 0.12, -0.6]], { around: 12 });
    model.loft(DARK, [[1.6, 2.7, 3.3, 0.6, 3.2], [3, 2.8, 3.4, 0.6, 3.2]], { around: 18 });
    model.loft(GLASS, [[2, 2.5, 3, 0.5, 3.2], [8, 2.8, 3.3, 0.5, 3], [15, 2.1, 2.3, 0.5, 2.6], [21, 0.8, 0.8, 0.3, 2], [23, 0.2, 0.2, 0.2, 1.8]], { around: 20 });
    model.loft(TRIM, [[-13, 0.6, 1, 0.4, 2.2, 3], [-4, 1.4, 2.4, 0.5, 3, 3], [2, 2, 3, 0.5, 3.2]], { around: 14 });

    for (const side of [-1, 1]) {
      // The booms, with their intakes in front and their engines behind.
      model.loft(HULL, [[-16, 3.2, 3, 2.6, 0, 2.5], [-8, 3.7, 3.4, 2.8, 0, 2.6], [6, 3.1, 2.8, 2.4, -0.2, 3.4], [15, 2.2, 1.8, 1.9, -0.4, 4]], { x: side * 9.4, around: 20 });
      model.loft(DARK, [[14.6, 1.8, 1.4, 1.5, -0.4, 4], [15.4, 1.8, 1.4, 1.5, -0.4, 4]], { x: side * 9.4, around: 16 });
      nozzle(model, [side * 9.4, 0, -21], 3);
      model.block(GLOW, [side * 12.9, 1.4, -4], [0.6, 0.5, 13]);
      model.block(DARK, [side * 9.4, 3.3, -7], [3, 0.6, 4.4]);
      // Rails on the wing tips, with a light at the end of each.
      model.tube(DARK, [side * 31.6, -0.6, -6], [[-11, 0.2], [-9, 0.8], [7, 0.8], [12, 0.12]], { around: 10 });
      model.block(HOT, [side * 31.6, -0.6, -16.6], [1, 1, 1.4]);
    }

    model.blade(PAINT, { at: [10, 0.2, 9], chord: 21, thick: 1.4 }, { at: [31, -0.6, -6], chord: 8, thick: 0.45 });
    model.blade(TRIM, { at: [13, 0.4, -10.2], chord: 4, thick: 0.6 }, { at: [27, -0.2, -13.4], chord: 2.8, thick: 0.4 });
    model.blade(TRIM, { at: [3, 0.5, 26], chord: 8, thick: 0.4 }, { at: [12.6, 0.9, 18.6], chord: 3, thick: 0.2 });
    model.blade(PAINT, { at: [11, 2.4, -7], chord: 11, thick: 0.6 }, { at: [14.4, 10.6, -15], chord: 5, thick: 0.25 }, { up: [0.93, -0.36, 0] });

    // The guns it has been given: under the nose, then out along the wings.
    gun(model, [0, -1.8, 33], 0.8);
    for (const [index, [x, z]] of /** @type {const} */ ([[14.6, 23], [20.4, 17], [26, 11]]).entries()) {
      if (cannons > index) {
        gun(model, [x, -0.9, z], 1.1);
        gun(model, [-x, -0.9, z], 1.1);
      }
    }

    if (kit >= 4) {
      for (const side of [-1, 1]) {
        model.block(DARK, [side * 17.6, 1.5, -5], [6, 2.2, 11], { taper: 0.86 });
        for (const out of [-1.6, 1.6]) {
          model.tube(RED, [side * 17.6 + out, 1.7, 1], [[-0.4, 1.05], [2.4, 0.05]], { around: 10 });
        }
      }
    }
  } },

  // A wingman: a pilotless wedge with one gun and one engine.
  wingman: { raise: HIGH, yaw: 0, turns: 'roll', span: 18, build(model) {
    model.loft(HULL, [[-13, 3, 2.4, 2.2, 0, 2.6], [-4, 4.6, 3.6, 2.6, 0, 2.6], [8, 3.4, 2.8, 2, 0, 2.4], [20, 1, 0.9, 0.8, -0.3]], { around: 20 });
    model.blade(PAINT, { at: [3, 0.2, 8], chord: 18, thick: 1.2 }, { at: [17, -0.4, -7], chord: 6, thick: 0.4 });
    model.blade(TRIM, { at: [3, 2, -4], chord: 8, thick: 0.5 }, { at: [6.4, 8, -11], chord: 4, thick: 0.25 }, { up: [0.9, -0.42, 0] });
    model.turned(GLASS, [[2.4, 3.2], [2, 4.6], [0.01, 5.2]], { around: 20, z: 4 });
    model.block(GLOW, [0, 3.6, -5], [0.8, 0.5, 8]);
    nozzle(model, [0, 0, -17], 3);
    gun(model, [0, -1.6, 27], 1);
  } },

  // A drone: an eye between two blades that reach ahead of it.
  drone: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 28, build(model) {
    model.loft(HULL, [[-13, 3, 2.4, 2, 0, 3], [-5, 6.4, 4.4, 3, 0, 2.6], [4, 6.6, 4.8, 3, 0, 2.4], [11, 4, 3, 2.2, 0]], { around: 24 });
    model.turned(DARK, [[4.6, 4], [4.6, 5.4], [3.8, 5.8]], { around: 28, z: 2 });
    model.turned(GLOW, [[3.8, 5.6], [2.8, 6.8], [0.01, 7.4]], { around: 24, z: 2 });
    model.blade(PAINT, { at: [5, 0.6, 8], chord: 17, thick: 1.6 }, { at: [22, 0, 4], chord: 13, thick: 0.9 });
    model.blade(PAINT, { at: [21, 0.1, 6], chord: 15, thick: 1 }, { at: [27, -0.8, 23], chord: 5, thick: 0.4 });
    model.blade(TRIM, { at: [7, 0.8, -7], chord: 5, thick: 0.8 }, { at: [20, 0.2, -8.4], chord: 3, thick: 0.5 });
    model.blade(RED, { at: [25.6, -0.6, 20], chord: 5, thick: 0.6 }, { at: [27.4, -0.9, 25], chord: 3, thick: 0.4 });
    for (const side of [-1, 1]) {
      nozzle(model, [side * 4, 0, -16], 2.2);
      model.block(GLOW, [side * 13, 1.5, 2], [7, 0.4, 0.8], { turn: side * 0.02 });
    }
  } },

  // A dart: a warhead with fins, and an engine as wide as itself.
  dart: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 17, build(model) {
    model.loft(PAINT, [[-16, 3.6, 3.4, 3.4, 0, 2.4], [-4, 4.6, 4.4, 4, 0, 2.4], [12, 3.4, 3.2, 3, 0], [22, 2.2, 2.1, 2, 0]], { around: 22 });
    model.loft(RED, [[22, 2.3, 2.2, 2.1, 0], [28, 1.3, 1.2, 1.2, 0], [34, 0.1, 0.1, 0.1, 0]], { around: 18 });
    model.loft(DARK, [[6, 4.1, 3.9, 3.7, 0], [8, 3.96, 3.76, 3.56, 0]], { around: 22 });
    model.blade(HULL, { at: [2, 0, 4], chord: 21, thick: 0.9 }, { at: [16, 0, -14], chord: 8, thick: 0.35 });
    model.blade(TRIM, { at: [1.6, 0, 17], chord: 7, thick: 0.4 }, { at: [8, 0, 10], chord: 3, thick: 0.2 });
    model.blade(PAINT, { at: [0, 3, -2], chord: 14, thick: 0.6 }, { at: [0, 11, -15], chord: 5, thick: 0.25 }, { up: [1, 0, 0], mirror: false });
    model.block(HOT, [0, 4.4, 9], [1.4, 0.8, 5]);
    nozzle(model, [0, 0, -20], 3.6);
  } },

  // A gunship: slab-sided armor, a gun on each shoulder, three engines.
  gunship: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 40, build(model) {
    model.loft(PAINT, [[-20, 9, 4.4, 3.4, 0.4, 5], [-8, 11, 5.8, 3.8, 0.4, 5], [8, 10, 5.4, 3.8, 0.2, 4.4], [19, 6.4, 3.8, 3, -0.2, 4], [27, 3.6, 2, 2, -0.8, 3.4]], { around: 30, crease: 0.86 });
    model.block(HULL, [0, 5.6, -8], [10, 3, 14], { taper: 0.7 });
    model.block(DARK, [0, 7.4, -9], [5, 0.8, 9], { taper: 0.8 });
    model.loft(DARK, [[5, 3.4, 3.4, 0.6, 4.4, 2.6], [6.4, 3.4, 3.4, 0.6, 4.4, 2.6]], { around: 18 });
    model.loft(GLASS, [[5.6, 3.1, 3, 0.6, 4.4, 2.6], [11, 3, 2.8, 0.6, 4, 2.6], [17, 1.8, 1.2, 0.4, 3, 2.4]], { around: 20 });
    model.blade(PAINT, { at: [9, 0.6, 11], chord: 26, thick: 2.4 }, { at: [34, 0, 4], chord: 20, thick: 1.6 });
    model.block(HAZARD, [14, 2.6, 7.6], [5, 0.9, 3], { mirror: true });
    model.block(HULL, [22, 2.2, -4], [9, 1.2, 11], { taper: 0.84, mirror: true });
    for (const side of [-1, 1]) {
      model.loft(HULL, [[-19, 2, 2, 2, 0, 4], [-13, 3.4, 3.4, 3, 0, 4], [8, 3.4, 3.4, 3, 0, 4], [14, 2, 2, 2, 0, 3]], { x: side * 35, around: 20, crease: 0.86 });
      model.loft(RED, [[1, 3.5, 3.5, 3.1, 0, 4], [3.4, 3.5, 3.5, 3.1, 0, 4]], { x: side * 35, around: 20, crease: 0.86 });
      gun(model, [side * 35, 0, 33], 1.9);
      gun(model, [side * 18, -1.4, 26], 1.4);
      model.block(GLOW, [side * 11.6, 3.4, -6], [0.8, 0.5, 12]);
      model.blade(PAINT, { at: [side * 10, 5, -6], chord: 13, thick: 0.9 }, { at: [side * 14, 12, -17], chord: 7, thick: 0.5 }, { up: [0.93, side * -0.36, 0], mirror: false });
    }
    for (const x of [-6.4, 0, 6.4]) {
      nozzle(model, [x, 0.4, -25], 3);
    }
  } },

  // A lancer: one long emitter with a ship hung on it.
  lancer: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 27, build(model) {
    model.tube(DARK, [0, 1, 0], [[-20, 2], [-18, 4.4], [6, 4.4], [9, 3.2], [24, 3], [24, 4.4], [28, 4.4], [30, 3.4], [30, 2.2], [24, 1.8]], { around: 26, crease: 0.6 });
    model.tube(GLOW, [0, 1, 0], [[28.6, 2.2], [27, 0.01]], { around: 20 });
    for (const along of [-14, -9, -4, 1]) {
      model.tube(METAL, [0, 1, along], [[0, 4.5], [0, 5.6], [2, 5.6], [2, 4.5]], { around: 26, crease: 0.5 });
    }
    for (const along of [12, 17]) {
      model.tube(GLOW, [0, 1, along], [[0, 3.3], [0, 3.9], [1.2, 3.9], [1.2, 3.3]], { around: 24, crease: 0.5 });
    }
    model.loft(PAINT, [[-23, 3, 2, 1.8, 3, 3], [-14, 5, 3.4, 2, 4.6, 3], [-2, 4.4, 3, 2, 4.6, 3], [6, 1.6, 1.2, 1, 4]], { around: 22 });
    model.loft(GLASS, [[-7, 2, 2.2, 0.5, 7], [-2, 2, 1.9, 0.5, 6.4], [3, 0.6, 0.5, 0.3, 5.2]], { around: 16 });
    model.blade(PAINT, { at: [4, 1.4, 2], chord: 20, thick: 1.6 }, { at: [21, 0.2, -11], chord: 9, thick: 0.7 });
    for (const side of [-1, 1]) {
      model.loft(HULL, [[-25, 2, 2, 2, 0, 3], [-18, 3.4, 3.2, 3, 0, 3], [-4, 3, 2.8, 2.6, 0, 3], [2, 0.8, 0.8, 0.8, 0]], { x: side * 22, around: 18 });
      nozzle(model, [side * 22, 0, -28], 2.5);
      model.block(HOT, [side * 22, 3, -9], [0.9, 0.7, 5]);
    }
  } },

  // A turret: a drum with two barrels, turned to whatever it aims at.
  turret: { raise: HIGH, yaw: DOWN, turns: 'yaw', span: 18, build(model) {
    model.turned(HULL, [[0.01, 7], [8, 6.6], [11, 5], [13, 1.4], [14, -1]], { around: 32 });
    model.turned(DARK, [[14, -1], [17, -1.6], [17.4, -4]], { around: 32 });
    model.turned(GLOW, [[13.4, 1], [14.2, 0.6], [14, -0.4]], { around: 32 });
    model.block(PAINT, [0, 6.4, -2], [11, 4.4, 13], { taper: 0.76 });
    model.block(RED, [0, 8.8, -4], [4, 0.6, 4]);
    for (const side of [-1, 1]) {
      gun(model, [side * 3.4, 6.4, 23], 1.8);
    }
  } },

  // A pod of fuel: a pressure tank in its cage, with a warning on it.
  pod: { raise: HIGH, yaw: 0.5, turns: 'yaw', span: 14, build(model) {
    model.loft(HAZARD, [[-15, 5, 5, 5, 0], [-12, 9, 9, 9, 0], [12, 9, 9, 9, 0], [15, 5, 5, 5, 0]], { around: 28 });
    model.loft(DARK, [[-3.4, 9.3, 9.3, 9.3, 0], [3.4, 9.3, 9.3, 9.3, 0]], { around: 28, open: true });
    model.loft(GLOW, [[-1.2, 9.7, 9.7, 9.7, 0], [1.2, 9.7, 9.7, 9.7, 0]], { around: 28, open: true });
    for (const along of [-13, 13]) {
      model.tube(METAL, [0, 0, along - 1], [[0, 8], [0, 10.6], [2, 10.6], [2, 8]], { around: 28, crease: 0.5 });
    }
    for (let bar = 0; bar < 6; bar += 1) {
      const angle = (bar / 6) * Math.PI * 2;
      model.block(BARE, [Math.cos(angle) * 10.2, Math.sin(angle) * 10.2, 0], [1.3, 1.3, 26]);
    }
    model.tube(DARK, [0, 0, 15], [[0, 3], [3, 3], [3, 0.01]], { around: 14 });
  } },

  // A cluster of crystal, lit from inside.
  crystal: { raise: HIGH, yaw: 0.4, turns: 'yaw', span: 24, build(model) {
    boulder(model, 11, 10, { y: 0, material: ROCK, rough: 0.7 });
    for (const [x, z, radius, tall, seed, up] of /** @type {const} */ ([
      [0, 0, 7, 27, 1, 1], [6, 5, 5, 21, 2, 1], [-7, 3, 5, 19, 3, 1], [2, -7, 5, 23, 4, 1], [1, 1, 6.4, 24, 5, -1], [-6, -4, 4.6, 19, 6, -1], [7, -3, 4.4, 20, 7, -1],
    ])) {
      spire(model, [x, up > 0 ? 0 : -tall * 0.96, z], up > 0 ? radius : radius * 0.35, tall, seed, { sides: 6, material: GEM, blunt: up > 0 ? 0.12 : 3, lean: 0.34 });
    }
  } },

  rock: { raise: HIGH, yaw: 0.6, turns: 'yaw', span: 27, build(model) {
    boulder(model, 3, 25, { y: 0, rough: 0.62 });
  } },
  boulder: { raise: HIGH, yaw: 0.3, turns: 'yaw', span: 27, build(model) {
    boulder(model, 8, 25, { y: 0, rough: 0.8, tall: 0.86 });
  } },
  stone: { raise: HIGH, yaw: 0.9, turns: 'yaw', span: 27, build(model) {
    boulder(model, 21, 25, { y: 0, rough: 0.7, tall: 1.1 });
  } },
  meteor: { raise: HIGH, yaw: 0.5, turns: 'yaw', span: 27, build(model) {
    boulder(model, 14, 25, { y: 0, rough: 0.72, material: MAGMA });
  } },

  // The bosses, at half their size: Goliath, a mountain with a molten heart.
  goliath: { raise: HIGH, yaw: 0, turns: 'slow', span: 34, build(model) {
    boulder(model, 5, 31, { y: 0, rough: 0.7, tall: 0.86, material: MAGMA });
    for (const [x, z, radius, seed] of /** @type {const} */ ([[-25, 9, 9, 31], [23, -12, 10, 32], [16, 19, 7, 33], [-15, -20, 8, 34]])) {
      const lump = new ModelBuilder();
      boulder(lump, seed, radius, { y: 0, rough: 0.8 });
      model.part(ROCK, 0.72).corners.push(...lump.parts[0].corners.map(([px, py, pz]) => /** @type {Point} */ ([px + x, py + 3, pz + z])));
    }
  } },

  // The Hive Queen: a thorax with a brood of cells behind it, and six blades spread round her.
  queen: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 38, build(model) {
    model.loft(PAINT, [[-20, 5, 4, 3, 0, 2.6], [-12, 10, 7, 4, 0, 2.4], [-2, 9, 6.4, 4, 0, 2.3], [6, 6.4, 5, 3.4, 0], [14, 4, 3.2, 2.6, 0], [20, 1.4, 1.2, 1.2, -0.4]], { around: 32 });
    model.turned(GLOW, [[3.2, 5.6], [2.6, 7], [0.01, 7.6]], { around: 24, z: 4 });
    for (const [x, z] of /** @type {const} */ ([[0, -12], [5.4, -9], [-5.4, -9], [5.4, -15.6], [-5.4, -15.6], [0, -18.6], [0, -5.6]])) {
      model.turned(DARK, [[2.9, 6.4], [2.9, 7.6], [2.3, 7.8]], { around: 6, z, });
      const cell = model.parts[model.parts.length - 1];
      cell.corners = cell.corners.map(([px, py, pz]) => [px + x, py, pz]);
      model.turned(HOT, [[2.3, 7.4], [0.01, 7.2]], { around: 6, z });
      const light = model.parts[model.parts.length - 1];
      light.corners = light.corners.map(([px, py, pz]) => [px + x, py, pz]);
    }
    // Blades like a mantis's: two reaching ahead, four spread back.
    model.blade(PAINT, { at: [7, 1, 5], chord: 11, thick: 1.6 }, { at: [25, 1.4, 9], chord: 8, thick: 1.1 });
    model.blade(TRIM, { at: [24, 1.4, 9.6], chord: 9, thick: 1.1 }, { at: [30, 0, 23], chord: 3, thick: 0.4 });
    model.blade(RED, { at: [28.6, 0.4, 20.6], chord: 4, thick: 0.6 }, { at: [30.6, -0.2, 26], chord: 2, thick: 0.3 });
    model.blade(PAINT, { at: [8, 1, -5], chord: 10, thick: 1.5 }, { at: [36, 0.4, -9], chord: 5, thick: 0.6 });
    model.blade(PAINT, { at: [7, 1, -13], chord: 8, thick: 1.4 }, { at: [30, 0, -24], chord: 4, thick: 0.5 });
    model.blade(BARE, { at: [10, 1.4, -4.6], chord: 2, thick: 0.6 }, { at: [35, 0.7, -8.6], chord: 1.2, thick: 0.3 });
    for (const side of [-1, 1]) {
      model.block(GLOW, [side * 18, 2.1, -9], [15, 0.4, 0.7]);
      nozzle(model, [side * 4.2, 0, -23], 2.4);
    }
  } },

  // The Longbow: a cannon as long as the ship, between two limbs like a bow's.
  longbow: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 30, build(model) {
    model.tube(DARK, [0, 2, 0], [[-26, 3], [-24, 5], [2, 5], [5, 3.8], [22, 3.6], [22, 5.4], [27, 5.4], [29, 4.2], [29, 2.8], [23, 2.4]], { around: 30, crease: 0.6 });
    model.tube(GLOW, [0, 2, 0], [[27.6, 2.9], [25.6, 0.01]], { around: 24 });
    for (const along of [-19, -14, -9, -4]) {
      model.tube(METAL, [0, 2, along], [[0, 5.2], [0, 6.6], [2.4, 6.6], [2.4, 5.2]], { around: 30, crease: 0.5 });
    }
    for (const along of [8, 12.6, 17.2]) {
      model.tube(HOT, [0, 2, along], [[0, 3.9], [0, 4.6], [1, 4.6], [1, 3.9]], { around: 28, crease: 0.5 });
    }
    model.loft(PAINT, [[-28, 5, 2.4, 2, 6, 4], [-18, 8, 4, 2, 6, 4], [-6, 7, 3.4, 2, 6, 4], [0, 3, 1.4, 1, 5.4, 3]], { around: 26, crease: 0.86 });
    model.block(HULL, [0, 11, -17], [7, 3, 9], { taper: 0.7 });
    model.block(GLOW, [0, 11.4, -12.2], [5, 1, 0.8]);
    model.blade(PAINT, { at: [6, 2, -4], chord: 18, thick: 2 }, { at: [23, 1.4, 4], chord: 12, thick: 1.4 });
    model.blade(HULL, { at: [22, 1.4, 5], chord: 13, thick: 1.5 }, { at: [29, 0.6, 21], chord: 5, thick: 0.6 });
    model.blade(TRIM, { at: [20, 1.6, -8], chord: 7, thick: 1 }, { at: [28, 0.4, -21], chord: 4, thick: 0.5 });
    model.block(HAZARD, [15, 3.6, -5], [6, 0.8, 2.6], { mirror: true });
    for (const side of [-1, 1]) {
      model.block(GLOW, [side * 24.6, 2.6, 8], [0.7, 0.5, 13], { turn: 0 });
      nozzle(model, [side * 9, 1, -27], 3.2);
      model.loft(HULL, [[-24, 3.8, 3.6, 3.2, 1, 3], [-12, 4.2, 4, 3.4, 1, 3], [-4, 2, 2, 2, 1, 3]], { x: side * 9, around: 20 });
    }
  } },

  // The Warden: a fortress, broad and square, with a gate of light in the middle of it.
  warden: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 40, build(model) {
    model.loft(PAINT, [[-20, 26, 5, 3.4, 0, 7], [-8, 30, 7, 4, 0, 7], [8, 28, 6.4, 4, 0, 7], [15, 18, 4, 3, -0.4, 6]], { around: 44, crease: 0.9 });
    model.block(HULL, [0, 8, -8], [30, 3.4, 16], { taper: 0.84 });
    model.block(DARK, [0, 10.4, -8], [22, 1.4, 11], { taper: 0.84 });
    model.block(GLOW, [0, 9.8, 0.6], [20, 1, 0.8]);
    for (const x of [-7, 0, 7]) {
      model.block(HULL, [x, 12.4, -9], [4.4, 3, 6], { taper: 0.6 });
      model.block(HOT, [x, 14.1, -9], [1.2, 0.5, 1.2]);
    }
    // Buttresses, and the bastions the turrets stand on.
    model.block(TRIM, [18, 7, 3], [4, 3, 20], { taper: 0.7, mirror: true });
    model.block(HULL, [27, 4, 8], [17, 7, 17], { taper: 0.82, mirror: true });
    model.block(HAZARD, [27, 7.7, 1.4], [12, 0.6, 2], { mirror: true });
    model.block(PAINT, [36, 2, -7], [8, 8, 22], { taper: 0.7, mirror: true });
    // The gate.
    model.block(DARK, [0, 2, 16], [22, 6, 6], { taper: 0.9 });
    model.block(GLOW, [0, 2.4, 19.2], [17, 2.6, 0.8]);
    model.block(GLOW, [0, 5.2, 16], [17, 0.5, 1.2]);
    for (const x of [-20, -12, 12, 20]) {
      nozzle(model, [x, 0, -25], 3);
    }
  } },

  // The Dreadnought: a long arrow of armor under a spine of towers, batteries on its shoulders.
  dreadnought: { raise: HIGH, yaw: DOWN, turns: 'roll', span: 60, build(model) {
    model.loft(PAINT, [[-22, 22, 5, 4, 0, 5], [-12, 30, 7, 5, 0, 5], [0, 26, 6.6, 4.6, 0, 4.6], [12, 15, 5, 4, 0, 4], [24, 7, 3, 3, -0.4, 3.4], [33, 1.6, 1, 1, -0.8, 3]], { around: 44, crease: 0.88 });
    model.blade(PAINT, { at: [20, 1, 8], chord: 28, thick: 3 }, { at: [57, 0, -8], chord: 14, thick: 1.4 });
    model.blade(BARE, { at: [22, 1.2, 8.6], chord: 3, thick: 1 }, { at: [56.6, 0.2, -7.4], chord: 2, thick: 0.6 });
    model.blade(HULL, { at: [24, 2.4, -4], chord: 13, thick: 1.6 }, { at: [50, 1.2, -11], chord: 8, thick: 0.9 });
    // Its spine: decks stepped up to the bridge.
    model.block(HULL, [0, 7.4, -8], [22, 4, 24], { taper: 0.8 });
    model.block(TRIM, [0, 10.6, -10], [14, 3, 17], { taper: 0.78 });
    model.block(HULL, [0, 13.8, -13], [9, 4, 9], { taper: 0.66 });
    model.block(GLOW, [0, 14, -8.4], [6, 1.2, 0.8]);
    model.block(BARE, [0, 19, -14], [0.8, 7, 0.8], { taper: 0.4 });
    model.block(HOT, [0, 22.8, -14], [1.1, 1.1, 1.1]);
    for (const [x, z] of /** @type {const} */ ([[9, 2], [13, -6], [9, -16], [16, -15]])) {
      model.block(DARK, [x, 7.4, z], [4, 2, 4], { taper: 0.7, mirror: true });
    }
    for (const side of [-1, 1]) {
      model.block(GLOW, [side * 13.4, 6.4, 1], [0.8, 0.6, 17]);
      model.block(HAZARD, [side * 34, 3, -6], [7, 0.8, 2.6]);
      model.block(GLOW, [side * 42, 1.9, -12], [18, 0.5, 0.7]);
      model.loft(HULL, [[-27, 3, 3, 2.6, 0, 4], [-20, 5, 4.6, 3.8, 0, 4], [0, 4.6, 4.2, 3.4, 0, 4], [9, 2, 2, 2, 0, 3]], { x: side * 57, around: 22, crease: 0.86 });
      model.loft(RED, [[-6, 5.1, 4.8, 3.9, 0, 4], [-3, 5.1, 4.8, 3.9, 0, 4]], { x: side * 57, around: 22, crease: 0.86 });
      nozzle(model, [side * 57, 0, -31], 3.4);
      nozzle(model, [side * 16, 0, -28], 3.4);
      nozzle(model, [side * 6, 0, -28], 3.4);
    }
    // The core in its bow, where it is weakest.
    model.turned(DARK, [[5, 4.6], [5, 6.4], [4, 6.8]], { around: 32, z: 14 });
    model.turned(HOT, [[4, 6.4], [2.8, 7.4], [0.01, 7.8]], { around: 28, z: 14 });
  } },
});

/**
 * @param {FleetKind} kind
 * @param {number} kit what the player's ship has been given; 0 for everything else
 * @returns {Mesh}
 */
export function fleetMesh(kind, kit) {
  const model = new ModelBuilder();
  FLEET[kind].build(model, kit);
  return model.finish();
}
