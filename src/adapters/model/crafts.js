import { ModelBuilder } from './mesh.js';
import { MATERIAL } from './render.js';

/**
 * The eight racing craft as solid models: a twin-engined jet with canards, a needle of a dart
 * with one great engine, a flying wing, an armored gunship, a saucer, a fighter on four crossed
 * wings, a cockpit towed by two huge engines, and a faceted stealth craft. Every nozzle, gun and
 * wing tip is where the drawn craft has it, so the fire, the rounds and the lights that are
 * drawn over a picture of a model fall on the right places.
 *
 * @import { CraftKind } from '../../domain/types.js'
 * @import { Mesh, Point } from './mesh.js'
 */

const { PAINT, TRIM, DARK, METAL, GLASS, THROAT, GLOW, RED, BARE, HAZARD, HULL } = MATERIAL;

/** How far above a craft the eye that sees it is, in radians. */
export const RAISE = 0.5;
/** The most rockets a model carries: any more are in its bays. */
export const RACKS = 4;

/**
 * Where what is drawn over a craft goes, in the craft's own units.
 *
 * @typedef {object} Mounts
 * @property {readonly (readonly [number, number, number, number])[]} engines the middle of each
 *   nozzle's mouth, and how wide its fire is
 * @property {Point} tip a wing tip, with its light
 * @property {Point} tail the strobe
 * @property {readonly [Point, Point]} spine the ends of the light along its back
 * @property {readonly [Point, Point]} keel and of the one under it, for when it flies inverted
 */

/** @type {Readonly<Record<CraftKind, Mounts>>} */
export const MOUNTS = Object.freeze({
  jet: { engines: [[-4.4, 0, -17.5, 3.3], [4.4, 0, -17.5, 3.3]], tip: [33.2, -0.4, -15.5], tail: [0, 3.8, -14], spine: [[0, 6.5, 0], [0, 4, -11]], keel: [[0, -3, 6], [0, -2.4, -8]] },
  dart: { engines: [[0, 0, -17.5, 4.4]], tip: [23.4, -0.4, -18], tail: [0, 17.6, -17], spine: [[0, 6.4, -1], [0, 5, -11]], keel: [[0, -3.6, 6], [0, -3.6, -9]] },
  wing: { engines: [[-13, 0, -15.4, 3.3], [13, 0, -15.4, 3.3]], tip: [40.4, 7.8, -15], tail: [0, 1, -20], spine: [[0, 6.6, -1], [0, 3.2, -12]], keel: [[0, -2.8, 6], [0, -2.4, -9]] },
  heavy: { engines: [[-7, 0.4, -21.6, 3.3], [0, 0.4, -21.6, 3.3], [7, 0.4, -21.6, 3.3]], tip: [32.6, 1.6, -19], tail: [0, 6.6, -15], spine: [[0, 7, -6], [0, 6.4, -15]], keel: [[0, -4, 6], [0, -4, -10]] },
  cross: { engines: [[-7.8, 0, -18.5, 3.9], [7.8, 0, -18.5, 3.9]], tip: [36, 14.6, -13], tail: [0, 5.4, -15], spine: [[0, 6.5, 0], [0, 4.6, -12]], keel: [[0, -4.2, 6], [0, -3.8, -9]] },
  pod: { engines: [[-17, 0, -9, 5.6], [17, 0, -9, 5.6]], tip: [35.4, 5.2, -3], tail: [0, 10, -24], spine: [[0, 5.6, -5], [0, 5, -16]], keel: [[0, -3.8, 2], [0, -3.4, -13]] },
  stealth: { engines: [[-5.6, 0.4, -17.5, 3.5], [5.6, 0.4, -17.5, 3.5]], tip: [34.8, -0.8, 15], tail: [0, 3.4, -18], spine: [[0, 6.6, -1], [0, 4.4, -12]], keel: [[0, -3.2, 6], [0, -2.8, -9]] },
  saucer: { engines: [[0, -0.6, -31, 6.4]], tip: [30.6, -0.4, 0], tail: [0, 13.4, 4], spine: [[0, 5.3, -7], [0, 4, -15]], keel: [[0, -4.8, 6], [0, -4.8, -8]] },
});

/**
 * A jet nozzle: a shroud, its lip, and the throat glowing inside it.
 *
 * @param {ModelBuilder} model
 * @param {Point} at the middle of its mouth
 * @param {number} wide
 * @param {number} [squash]
 */
function nozzle(model, at, wide, squash = 1) {
  model.tube(BARE, at, [[wide * 2.1, wide * 1.24], [wide * 1.2, wide * 1.22], [wide * 0.5, wide * 1.1]], { squash, around: 20 });
  model.tube(METAL, at, [[wide * 0.5, wide * 1.12], [0, wide * 0.96], [0, wide * 0.8], [wide * 0.5, wide * 0.74]], { squash, around: 20, crease: 0.5 });
  model.tube(THROAT, at, [[wide * 0.42, wide * 0.78], [wide * 0.5, wide * 0.42], [wide * 0.54, 0]], { squash, around: 20 });
}

/**
 * A gun under a wing: its housing, its barrel and the muzzle.
 *
 * @param {ModelBuilder} model
 * @param {number} out
 * @param {number} y
 * @param {number} front where its muzzle is
 * @param {number} [heavy] how thick it is
 */
function gun(model, out, y, front, heavy = 1) {
  for (const side of [-1, 1]) {
    model.loft(DARK, [[front - 22, 0.5 * heavy, 0.7, 0.6, y], [front - 17, 1.3 * heavy, 1.3 * heavy, 1.2, y, 3], [front - 9, 1.2 * heavy, 1.2 * heavy, 1.1, y, 3], [front - 7, 0.6 * heavy, 0.7, 0.6, y]], { x: side * out, around: 10 });
    model.tube(BARE, [side * out, y, front - 8], [[0, 0.5 * heavy], [6.4, 0.45 * heavy], [6.4, 0.78 * heavy], [8, 0.78 * heavy], [8, 0.3], [7, 0.01]], { around: 8 });
  }
}

/**
 * The rockets a craft carries, one side and then the other, from the outside in.
 *
 * @param {ModelBuilder} model
 * @param {number} rockets
 * @param {number} out
 * @param {(out: number) => Point} rack where the middle of a rocket hangs, that far out
 */
function hang(model, rockets, out, rack) {
  for (let rocket = 0; rocket < Math.min(rockets, RACKS); rocket += 1) {
    const side = rocket % 2 === 0 ? -1 : 1;
    const [x, y, z] = rack(out - Math.floor(rocket / 2) * 5);
    const at = /** @type {Point} */ ([side * x, y, z]);

    model.tube(TRIM, at, [[-11, 0.8], [-11, 1.25], [7, 1.25]], { around: 10 });
    model.tube(RED, at, [[7, 1.27], [8.6, 1.27]], { around: 10 });
    model.tube(DARK, at, [[8.6, 1.2], [11, 0.95], [13, 0.05]], { around: 10 });
    model.tube(THROAT, at, [[-10.6, 0.8], [-10.4, 0.01]], { around: 10 });

    for (const [fx, fy] of /** @type {const} */ ([[1, 0.7], [-1, 0.7], [1, -0.7], [-1, -0.7]])) {
      model.blade(DARK, { at: [at[0] + fx * 0.8, y + fy * 0.8, z - 6], chord: 5, thick: 0.18 }, { at: [at[0] + fx * 2.6, y + fy * 2.6, z - 9], chord: 2.4, thick: 0.1 }, { mirror: false });
    }

    // The pylon it hangs from.
    model.block(DARK, [at[0], y + 1.9, z], [0.8, 1.6, 8]);
  }
}

/** @type {Readonly<Record<CraftKind, (model: ModelBuilder, rockets: number) => void>>} */
const HULLS = Object.freeze({
  jet(model, rockets) {
    // The fuselage, chined, from between the engines to the probe on its nose.
    model.loft(PAINT, [[-13, 3.4, 2.4, 1.8, 0.2, 3], [-6, 5.6, 3.6, 2.6, 0.2, 2.8], [4, 6.2, 4.2, 3, 0.2, 2.5], [14, 5, 4, 2.9, 0.1, 2.3], [25, 3.7, 3.1, 2.4, -0.2, 2.1], [36, 2.4, 2, 1.8, -0.5], [45, 1.2, 1, 1, -0.8], [50, 0.45, 0.4, 0.4, -1]], { around: 28 });
    model.loft(DARK, [[45, 1.26, 1.06, 1.04, -0.8], [50, 0.5, 0.45, 0.45, -1], [56, 0.12, 0.12, 0.12, -1]], { around: 12 });
    // A spine behind the glass, and the glass in its frame.
    model.loft(TRIM, [[-12, 0.7, 1.2, 0.4, 2.6, 3], [-5, 1.3, 2.4, 0.5, 3.2, 3], [1, 1.9, 3.1, 0.5, 3.6, 2.6], [4, 2.3, 3.1, 0.5, 3.6]], { around: 14 });
    model.loft(DARK, [[2.4, 2.7, 3.5, 0.6, 3.5], [3.8, 2.8, 3.6, 0.6, 3.5]], { around: 18 });
    model.loft(GLASS, [[3, 2.5, 3.2, 0.5, 3.5], [8, 2.8, 3.5, 0.5, 3.4], [14, 2.4, 2.8, 0.5, 3], [19, 1.5, 1.5, 0.4, 2.4], [22.5, 0.4, 0.3, 0.2, 2]], { around: 20 });
    // Nacelles, with their intakes under the leading edge extensions.
    for (const side of [-1, 1]) {
      model.loft(HULL, [[-11.5, 4.2, 3.7, 3.2, 0, 2.3], [-8, 4.5, 3.9, 3.3, 0, 2.6], [4, 4, 3.3, 3.1, -0.4, 3.2], [15, 3.1, 2.2, 2.9, -0.8, 4]], { x: side * 5, around: 22 });
      model.loft(DARK, [[14.6, 2.6, 1.7, 2.4, -0.8, 4], [15.3, 2.7, 1.8, 2.5, -0.8, 4]], { x: side * 5.1, around: 18 });
      nozzle(model, [side * 4.4, 0, -17.5], 3.5);
      // Turbine vents on top.
      for (const back of [-9, -6.6, -4.2]) {
        model.block(DARK, [side * 5, 3.75, back], [3.4, 0.5, 0.9]);
      }
    }
    // The extensions, the wings, their flaps and the canards.
    model.blade(HULL, { at: [3, 0.8, 34], chord: 26, thick: 0.7 }, { at: [10, 0.6, 12], chord: 12, thick: 0.6 });
    model.blade(PAINT, { at: [6, 0.4, 17], chord: 27, thick: 1.5 }, { at: [32.6, -0.7, -5], chord: 9.5, thick: 0.45 });
    model.blade(TRIM, { at: [11, 0.55, -8.6], chord: 4.4, thick: 0.7 }, { at: [26, -0.2, -12], chord: 3, thick: 0.45 });
    model.blade(TRIM, { at: [2.6, 0.6, 31], chord: 7, thick: 0.4 }, { at: [11.4, 1.6, 24.6], chord: 3.2, thick: 0.18 });
    // Rails on the tips, and the light strips along the roots.
    for (const side of [-1, 1]) {
      model.loft(DARK, [[-17, 0.3, 0.3, 0.3, -0.7], [-14, 0.75, 0.75, 0.75, -0.7], [-3, 0.75, 0.75, 0.75, -0.7], [3, 0.15, 0.15, 0.15, -0.7]], { x: side * 33.2, around: 10 });
      model.block(GLOW, [side * 9.6, 1.55, -3], [0.55, 0.35, 11]);
    }
    model.blade(PAINT, { at: [7, 2.6, -1], chord: 15, thick: 0.62 }, { at: [12.4, 14.4, -10.6], chord: 6.6, thick: 0.25 }, { up: [0.9, -0.42, 0] });
    model.blade(DARK, { at: [11.8, 13.1, -9.6], chord: 7.4, thick: 0.36 }, { at: [12.6, 14.9, -11], chord: 6.2, thick: 0.3 }, { up: [0.9, -0.42, 0] });
    gun(model, 19, -0.9, 14);
    hang(model, rockets, 26, (out) => [out, -2.7, -4 - (out - 21) * 0.5]);
  },

  dart(model, rockets) {
    // One long needle of a body, waisted, over a single great engine.
    model.loft(PAINT, [[-10, 5, 4.4, 3.8, 0.4, 2.2], [-4, 5.2, 4.7, 3.8, 0.4, 2.3], [8, 4.2, 4.1, 3.2, 0.2, 2.2], [20, 3.5, 3.1, 2.6, 0, 2.1], [34, 2.4, 2, 1.8, -0.4], [48, 1.1, 0.9, 0.9, -0.8], [58, 0.2, 0.2, 0.2, -1]], { around: 28 });
    model.loft(TRIM, [[36, 2.24, 1.86, 1.66, -0.45], [38.4, 2.06, 1.7, 1.55, -0.5]], { around: 20 });
    model.loft(DARK, [[1.6, 2.6, 3.4, 0.6, 3.6], [3, 2.7, 3.5, 0.6, 3.6]], { around: 18 });
    model.loft(GLASS, [[2, 2.4, 3.1, 0.5, 3.6], [8, 2.6, 3.3, 0.5, 3.3], [15, 2.1, 2.5, 0.5, 2.8], [21, 1.1, 1.1, 0.4, 2.2], [24, 0.3, 0.3, 0.2, 1.8]], { around: 20 });
    nozzle(model, [0, 0, -17.5], 4.7);
    // A ring of heat shield round the engine, and the scoops that feed it.
    model.tube(DARK, [0, 0.3, -10], [[0, 5.35], [2.2, 5.45], [2.2, 5]], { around: 24, squash: 0.92 });
    for (const side of [-1, 1]) {
      model.loft(HULL, [[-10, 1.6, 1.8, 1.8, 0.2, 3], [2, 2.3, 2.3, 2.3, 0.2, 3.4], [13, 1.9, 1.9, 2.1, 0, 4]], { x: side * 5.6, around: 16 });
      model.loft(DARK, [[12.7, 1.6, 1.6, 1.8, 0, 4], [13.3, 1.6, 1.6, 1.8, 0, 4]], { x: side * 5.6, around: 14 });
      model.block(GLOW, [side * 7.3, 1.9, -3], [0.5, 0.35, 9]);
      model.loft(DARK, [[-20, 0.2, 0.2, 0.2, -0.6], [-16, 0.6, 0.6, 0.6, -0.6], [-9, 0.6, 0.6, 0.6, -0.6], [-5, 0.1, 0.1, 0.1, -0.6]], { x: side * 23.4, around: 8 });
    }
    // A long, narrow delta, and small canards far forward.
    model.blade(PAINT, { at: [4, 0.3, 28], chord: 41, thick: 1.1 }, { at: [22.8, -0.6, -8], chord: 9, thick: 0.4 });
    model.blade(TRIM, { at: [8, 0.5, -9], chord: 4.4, thick: 0.6 }, { at: [19.6, -0.2, -12], chord: 3.4, thick: 0.4 });
    model.blade(TRIM, { at: [2, 0.4, 41], chord: 6, thick: 0.3 }, { at: [8.6, 0.8, 35], chord: 2.4, thick: 0.15 });
    // One tall fin.
    model.blade(PAINT, { at: [0, 3.8, 1], chord: 16.5, thick: 0.6 }, { at: [0, 17.4, -11], chord: 6.4, thick: 0.25 }, { up: [1, 0, 0], mirror: false });
    model.blade(RED, { at: [0, 15.8, -9.5], chord: 7.4, thick: 0.34 }, { at: [0, 17.8, -11.3], chord: 6.2, thick: 0.3 }, { up: [1, 0, 0], mirror: false });
    gun(model, 11, -0.8, 18, 0.9);
    hang(model, rockets, 18, (out) => [out, -2.5, -6 - (out - 13) * 0.4]);
  },

  wing(model, rockets) {
    // All wing: a deep middle that runs out into thin, drooping tips.
    model.loft(PAINT, [[-20, 2.6, 0.3, 0.3, 0.2, 2], [-13, 5.6, 2, 1.6, 0, 2.6], [-6, 8, 4, 2.6, 0, 2.6], [5, 7.6, 4.6, 2.8, 0, 2.4], [16, 5.4, 3.7, 2.4, -0.2, 2.2], [26, 2.8, 1.9, 1.5, -0.5], [32, 0.7, 0.5, 0.5, -0.8]], { around: 28 });
    model.blade(HULL, { at: [4, 0.2, 25], chord: 38, thick: 2.6 }, { at: [18, 0, 11], chord: 24, thick: 1.6 });
    model.blade(PAINT, { at: [17.6, 0, 11.4], chord: 24.4, thick: 1.6 }, { at: [39, -1.4, -6], chord: 7.5, thick: 0.4 });
    // A bare leading edge, and split flaps behind.
    model.blade(BARE, { at: [6, 0.2, 25.4], chord: 3, thick: 0.7 }, { at: [38.6, -1.35, -5.4], chord: 1.6, thick: 0.3 });
    model.blade(TRIM, { at: [19, 0.35, -8.8], chord: 4.6, thick: 0.7 }, { at: [35, -0.8, -11], chord: 3, thick: 0.4 });
    model.blade(DARK, { at: [8.6, 0.8, -8.4], chord: 5, thick: 0.6 }, { at: [17.4, 0.6, -8.6], chord: 4.8, thick: 0.6 });
    // Its tips turn up into winglets.
    model.blade(PAINT, { at: [37.4, -1.2, -3], chord: 12, thick: 0.5 }, { at: [40.4, 8, -11.6], chord: 5.4, thick: 0.24 }, { up: [0.95, -0.3, 0] });
    model.blade(TRIM, { at: [40, 6.7, -10.4], chord: 6.2, thick: 0.34 }, { at: [40.7, 8.5, -12], chord: 5, thick: 0.28 }, { up: [0.95, -0.3, 0] });
    model.loft(DARK, [[1.4, 2.8, 3.6, 0.6, 3.2], [2.8, 2.9, 3.7, 0.6, 3.2]], { around: 18 });
    model.loft(GLASS, [[2, 2.6, 3.3, 0.5, 3.2], [8, 2.9, 3.4, 0.5, 3], [14, 2.4, 2.6, 0.5, 2.5], [19, 1.3, 1.2, 0.4, 1.9], [22, 0.4, 0.3, 0.2, 1.6]], { around: 20 });
    model.loft(TRIM, [[-13, 0.6, 1, 0.4, 1.4, 3], [-4, 1.4, 2.4, 0.5, 3, 3], [2, 2, 3.2, 0.5, 3.3]], { around: 14 });
    for (const side of [-1, 1]) {
      // Engines buried in the wing, their intakes slits on top of it.
      model.loft(HULL, [[-10.5, 4.1, 2.9, 2.5, 0.1, 2.4], [-4, 4.4, 3.3, 2.6, 0.2, 2.4], [6, 3.4, 2.4, 2, 0.2, 2.6], [13, 1.4, 0.8, 0.8, 0.2]], { x: side * 13, around: 22 });
      model.loft(DARK, [[7.2, 2.5, 1.3, 0.2, 1.3, 3], [9.8, 2, 0.8, 0.2, 0.9, 3]], { x: side * 13, around: 16 });
      nozzle(model, [side * 13, 0, -15.4], 3.5, 0.86);
      model.block(GLOW, [side * 24, 0.95, -4], [9, 0.3, 0.5], { turn: side > 0 ? 0.09 : -0.09 });
    }
    gun(model, 23, -1.2, 14);
    hang(model, rockets, 30, (out) => [out, -3, -4 - (out - 25) * 0.4]);
  },

  heavy(model, rockets) {
    // A slab-sided armored hull, blunt in front.
    model.loft(PAINT, [[-17, 9.4, 4.6, 3.4, 0.4, 5], [-6, 10.4, 5.6, 3.8, 0.4, 5], [8, 10, 5.4, 3.8, 0.2, 4.6], [20, 7.4, 4.2, 3.2, -0.2, 4], [32, 5, 2.6, 2.4, -0.7, 3.6], [39, 3.2, 1.5, 1.6, -1.1, 3.2]], { around: 32, crease: 0.86 });
    model.block(HULL, [0, 4.9, -8], [8.4, 2.4, 14], { taper: 0.72 });
    model.block(DARK, [0, 6.2, -9], [4.6, 0.7, 9], { taper: 0.8 });
    model.loft(DARK, [[1.8, 3.3, 3.9, 0.8, 4.4, 2.6], [3.4, 3.4, 4, 0.8, 4.4, 2.6]], { around: 18 });
    model.loft(GLASS, [[2.4, 3, 3.5, 0.6, 4.4, 2.6], [9, 3.2, 3.5, 0.6, 4, 2.6], [15, 2.7, 2.6, 0.5, 3.3, 2.5], [21, 1.6, 1.1, 0.4, 2.5, 2.4]], { around: 20 });
    // Armor on the cheeks and hazard stripes on the shoulders.
    model.block(TRIM, [8.4, 2.6, 13], [3, 4.4, 13], { taper: 0.6, mirror: true });
    model.block(HAZARD, [10.6, 4.2, -4], [1.6, 1.2, 8], { taper: 0.7, mirror: true });
    // Three engines side by side in one housing.
    for (const x of [-7, 0, 7]) {
      nozzle(model, [x, 0.4, -21.6], 3.5);
    }
    model.loft(BARE, [[-18.6, 10.8, 4.4, 4, 0.4, 5], [-15, 11.2, 5.2, 4.4, 0.4, 5]], { around: 32, crease: 0.86 });
    // Short, thick wings with plates bolted on, and a pod at each end.
    model.blade(PAINT, { at: [9, 0.6, 12], chord: 28, thick: 2.2 }, { at: [30, 0, 2], chord: 20, thick: 1.4 });
    model.block(HULL, [21, 2, -5], [9, 1, 11], { taper: 0.86, mirror: true, turn: 0.03 });
    model.blade(DARK, { at: [12, 0.8, -13], chord: 4, thick: 1 }, { at: [28.6, 0.2, -14.6], chord: 3.6, thick: 0.8 });
    for (const side of [-1, 1]) {
      model.loft(HULL, [[-20, 1.6, 1.8, 1.8, 0, 4], [-15, 2.6, 2.8, 2.6, 0, 4], [4, 2.6, 2.8, 2.6, 0, 4], [10, 1.4, 1.4, 1.4, -0.2, 3]], { x: side * 31, around: 20, crease: 0.86 });
      model.loft(RED, [[-1, 2.7, 2.9, 2.7, 0, 4], [1.6, 2.7, 2.9, 2.7, 0, 4]], { x: side * 31, around: 20, crease: 0.86 });
      model.block(GLOW, [side * 12.6, 2.9, -8], [0.6, 0.4, 9]);
      for (const back of [-10, -7, -4]) {
        model.block(DARK, [side * 5.4, 6, back], [2.6, 0.6, 1.2]);
      }
    }
    model.blade(PAINT, { at: [10, 4.4, -2], chord: 16, thick: 0.95 }, { at: [15.4, 15.6, -13], chord: 8, thick: 0.5 }, { up: [0.9, -0.42, 0] });
    gun(model, 20, -1.8, 17, 1.5);
    gun(model, 27, -1.8, 13, 1.2);
    hang(model, rockets, 30, (out) => [out - 6.4, -3.6, -5]);
  },

  cross(model, rockets) {
    // A short, deep-chested fuselage under a hooked beak of a nose.
    model.loft(PAINT, [[-16, 3.4, 3.4, 3, 0.2, 3], [-6, 5, 4.8, 4.2, 0.2, 2.8], [6, 5, 4.6, 4.4, 0, 2.5], [18, 4, 3.4, 3.6, -0.4, 2.3], [30, 2.6, 2, 2.4, -1.4, 2.1], [39, 1.1, 0.8, 1, -2.6], [44, 0.2, 0.2, 0.2, -3.6]], { around: 28 });
    model.loft(TRIM, [[27, 3.04, 2.4, 2.8, -1.2, 2.1], [30.6, 2.58, 2, 2.36, -1.5, 2.1]], { around: 24 });
    model.loft(TRIM, [[-15, 0.8, 1.4, 0.4, 3, 3], [-5, 1.6, 2.4, 0.5, 3.8, 3], [1, 2.1, 2.9, 0.5, 3.9, 2.6]], { around: 14 });
    model.loft(DARK, [[1.2, 2.8, 3.4, 0.6, 3.8], [2.6, 2.9, 3.5, 0.6, 3.8]], { around: 18 });
    model.loft(GLASS, [[1.8, 2.6, 3.1, 0.5, 3.8], [7, 2.8, 3.3, 0.5, 3.5], [14, 2.3, 2.5, 0.5, 2.9], [20, 1.3, 1.1, 0.4, 2], [23, 0.4, 0.3, 0.2, 1.5]], { around: 20 });
    for (const side of [-1, 1]) {
      // One great engine to a side, slung between the wings, its intake a tall slot.
      model.loft(HULL, [[-13, 4.4, 4.6, 4.6, 0, 2.2], [-6, 4.7, 5, 5, 0, 2.5], [6, 4, 4.6, 4.6, 0, 3], [15, 2.8, 3.8, 3.8, 0, 4]], { x: side * 7.8, around: 24 });
      model.loft(DARK, [[14.6, 2.3, 3.2, 3.2, 0, 4], [15.4, 2.4, 3.3, 3.3, 0, 4]], { x: side * 7.8, around: 18 });
      nozzle(model, [side * 7.8, 0, -18.5], 4.1);
      model.block(GLOW, [side * 7.8, 4.9, -3], [0.7, 0.5, 10]);
      model.block(HAZARD, [side * 7.8, 4.7, 9], [3.4, 0.6, 1.4]);
    }
    // Its wings cross: a great pair swept back and up, and a short pair swept forward and down.
    const high = /** @type {Point} */ ([-0.36, 0.93, 0]);
    const low = /** @type {Point} */ ([0.5, 0.86, 0]);
    model.blade(PAINT, { at: [9, 3.4, 9], chord: 20, thick: 1.4 }, { at: [35, 13.6, -10], chord: 8.4, thick: 0.5 }, { up: high });
    model.blade(BARE, { at: [10, 4, 9], chord: 2.4, thick: 0.6 }, { at: [34.8, 13.7, -9.6], chord: 1.4, thick: 0.34 }, { up: high });
    model.blade(DARK, { at: [15, 5.8, -8], chord: 5, thick: 0.9 }, { at: [30, 11.7, -14], chord: 3.4, thick: 0.6 }, { up: high });
    model.blade(TRIM, { at: [22, 8.6, 0], chord: 13.6, thick: 1.02 }, { at: [24.6, 9.6, -2], chord: 12.6, thick: 0.94 }, { up: high });
    model.blade(HULL, { at: [8, -3, 2], chord: 17, thick: 1.4 }, { at: [26, -11.6, 14], chord: 8, thick: 0.6 }, { up: low });
    model.blade(RED, { at: [22.6, -10, 11.8], chord: 9.2, thick: 0.84 }, { at: [24.4, -10.8, 13], chord: 8.6, thick: 0.76 }, { up: low });
    // The high pair end in blades that hook down, with a light strip along each.
    model.blade(PAINT, { at: [34.6, 15.4, -5], chord: 13, thick: 0.5 }, { at: [36.4, 7.4, -13], chord: 5, thick: 0.24 }, { up: [0.96, 0.22, 0] });
    model.block(GLOW, [35.6, 14.2, -11], [0.6, 0.6, 9], { mirror: true });
    for (const side of [-1, 1]) {
      // Twin barrels at the ends of the low pair, reaching well ahead.
      model.loft(HULL, [[0, 1, 1, 1, -12, 3], [4, 2.1, 1.7, 1.7, -12, 3.4], [14, 1.9, 1.5, 1.5, -12, 3.4], [18, 1, 0.9, 0.9, -12, 3]], { x: side * 27, around: 14 });
      for (const apart of [-0.95, 0.95]) {
        model.tube(BARE, [side * 27 + apart, -12, 16], [[0, 0.62], [13, 0.5], [13, 0.86], [16, 0.86], [16, 0.34], [15, 0.01]], { around: 9 });
      }
    }
    hang(model, rockets, 20, (out) => [out, -12.4 + (20 - out) * 0.44, 4]);
  },

  pod(model, rockets) {
    for (const side of [-1, 1]) {
      const x = side * 17;
      // Two engines as long as the craft, far ahead of who flies it.
      model.loft(PAINT, [[-3, 6.2, 6.2, 6.2, 0], [4, 7, 7, 7, 0], [16, 7.2, 7.2, 7.2, 0], [26, 6.6, 6.6, 6.6, 0]], { x, around: 30 });
      model.loft(HULL, [[2.4, 7.16, 7.16, 7.16, 0], [6.6, 7.34, 7.34, 7.34, 0]], { x, around: 30 });
      model.loft(DARK, [[17.4, 7.32, 7.32, 7.32, 0], [19, 7.28, 7.28, 7.28, 0]], { x, around: 30 });
      // The intake: a polished lip, the fan in it, and its spinner.
      model.tube(METAL, [x, 0, 26], [[0, 6.6], [2.6, 6.9], [4.2, 6.5], [4, 5.7], [1, 5.3]], { around: 30, crease: 0.4 });
      model.tube(DARK, [x, 0, 26], [[1.2, 5.4], [1.2, 1.6]], { around: 30 });
      model.tube(BARE, [x, 0, 26], [[1, 2], [3.6, 1.5], [6.4, 0.05]], { around: 16 });
      nozzle(model, [x, 0, -9], 5.8);
      // Pipes along its back, and the light strip between them.
      for (const across of [-2.6, 2.6]) {
        model.tube(BARE, [x + across, 6.7, 2], [[0, 0.1], [0.4, 0.62], [21, 0.62], [21.4, 0.1]], { around: 8 });
      }
      model.block(GLOW, [x, 7.2, 12], [1, 0.5, 12]);
      model.block(HAZARD, [x, 7.1, 22.6], [5, 0.7, 1.6]);
      // The cable each hauls the cockpit by.
      model.blade(DARK, { at: [side * 3, 1, 2], chord: 1.6, thick: 0.7 }, { at: [side * 12, 1.4, 9], chord: 1.6, thick: 0.7 }, { mirror: false });
      model.blade(METAL, { at: [side * 3, -0.8, -2], chord: 1.2, thick: 0.5 }, { at: [side * 12, -0.6, 3], chord: 1.2, thick: 0.5 }, { mirror: false });
    }
    // The arc that holds the two together.
    model.tube(BARE, [9.8, 0, 13], [[0, 0.4], [0, 1.7], [4, 1.7], [4, 0.4]], { around: 12 });
    model.tube(BARE, [-9.8, 0, 13], [[0, 0.4], [0, 1.7], [4, 1.7], [4, 0.4]], { around: 12 });
    model.block(GLOW, [0, 0, 15], [20, 0.9, 0.9]);
    // Vanes out of their flanks, and a fin over each.
    model.blade(PAINT, { at: [23.4, 0.8, 15], chord: 18, thick: 1 }, { at: [35, 5, 1.6], chord: 7, thick: 0.36 }, { up: [-0.34, 0.94, 0] });
    model.blade(TRIM, { at: [25, 1.5, 0.6], chord: 3.6, thick: 0.6 }, { at: [33.4, 4.5, -3], chord: 2.4, thick: 0.4 }, { up: [-0.34, 0.94, 0] });
    model.blade(PAINT, { at: [18.4, 6.4, 6], chord: 13, thick: 0.6 }, { at: [21.4, 14.4, -4], chord: 5.6, thick: 0.25 }, { up: [0.94, -0.35, 0] });
    model.blade(RED, { at: [21, 13.2, -2.6], chord: 6.4, thick: 0.34 }, { at: [21.6, 14.8, -4.6], chord: 5.4, thick: 0.28 }, { up: [0.94, -0.35, 0] });
    // The cockpit: a bathtub with a windshield, a seat's fairing and a tail.
    model.loft(PAINT, [[-26, 2, 1.4, 1.2, 0.4, 2.6], [-20, 4.4, 3.4, 2.8, 0.2, 2.6], [-10, 5.4, 4.2, 3.4, 0, 2.5], [0, 4.6, 3.6, 3, 0, 2.3], [8, 2.6, 1.9, 1.8, -0.2], [13, 0.5, 0.4, 0.4, -0.4]], { around: 28 });
    model.loft(TRIM, [[-22, 0.8, 1.2, 0.4, 2.8, 3], [-13, 2, 2.8, 0.5, 3.4, 3], [-7, 2.4, 3.2, 0.5, 3.4, 2.6]], { around: 14 });
    model.loft(DARK, [[-7.4, 2.9, 3.5, 0.6, 3.2], [-6, 3, 3.6, 0.6, 3.2]], { around: 18 });
    model.loft(GLASS, [[-6.8, 2.7, 3.2, 0.5, 3.2], [-2, 2.8, 3.1, 0.5, 2.8], [2.6, 2, 2, 0.4, 2.2], [6, 0.6, 0.5, 0.2, 1.7]], { around: 20 });
    model.blade(PAINT, { at: [0, 2.8, -14], chord: 10, thick: 0.6 }, { at: [0, 10, -21], chord: 5, thick: 0.25 }, { up: [1, 0, 0], mirror: false });
    hang(model, rockets, 28, (out) => [out - 1, -3.4, 3]);
  },

  stealth(model, rockets) {
    // Flat facets from end to end: a low diamond of a hull, black under a spine of paint.
    const flat = { around: 4, crease: 0.995 };
    model.loft(DARK, [[-13, 10, 3.4, 2, 0.2, 2], [-4, 14.4, 5, 3, 0, 2], [8, 11.6, 5.4, 3.2, 0, 2], [24, 5.8, 3.2, 2.2, -0.4, 2], [40, 2.2, 1.1, 0.9, -0.9, 2], [50, 0.2, 0.15, 0.15, -1.1, 2]], flat);
    model.loft(PAINT, [[-14, 2.2, 3.5, 0.4, 0.8, 2], [-6, 4, 5.8, 0.4, 0.8, 2], [6, 4, 5.8, 0.4, 0.6, 2], [24, 2.6, 3.2, 0.4, 0, 2], [40, 0.9, 1.05, 0.3, -0.7, 2]], flat);
    model.loft(DARK, [[0.6, 2.9, 3, 0.4, 4.2, 2], [2, 3, 3.1, 0.4, 4.2, 2]], flat);
    model.loft(GLASS, [[1.4, 2.7, 2.7, 0.4, 4.2, 2], [7, 2.9, 2.9, 0.4, 3.9, 2], [15, 1.9, 1.8, 0.4, 2.9, 2], [21, 0.3, 0.3, 0.2, 1.9, 2]], flat);
    // Wings that sweep forward, dark along their edges and painted between.
    model.blade(DARK, { at: [6, 0, 9], chord: 24, thick: 1.5 }, { at: [34.6, -0.8, 19], chord: 6, thick: 0.4 });
    model.blade(PAINT, { at: [16, 0.45, 5.4], chord: 7.4, thick: 1.24 }, { at: [33, -0.6, 15.4], chord: 3, thick: 0.44 });
    model.blade(TRIM, { at: [10, 0.4, -9.4], chord: 4.4, thick: 0.9 }, { at: [30, -0.5, 8.6], chord: 2.4, thick: 0.44 });
    model.blade(HULL, { at: [4, 0.4, 32], chord: 9, thick: 0.4 }, { at: [12.4, 0.2, 27], chord: 3.4, thick: 0.18 });
    // Tails that lean in over the engines, to hide their heat.
    model.blade(DARK, { at: [11.6, 2, -4], chord: 15, thick: 0.7 }, { at: [6.6, 12.4, -15], chord: 6.4, thick: 0.28 }, { up: [0.9, 0.43, 0] });
    model.blade(PAINT, { at: [7.2, 11.1, -13.4], chord: 7.2, thick: 0.38 }, { at: [6.5, 12.6, -15.2], chord: 6.2, thick: 0.32 }, { up: [0.9, 0.43, 0] });
    for (const side of [-1, 1]) {
      // Slits for engines, and intakes under a sawtooth lip.
      model.loft(DARK, [[-13.6, 5, 2.6, 2.4, 0.4, 3], [-6, 5.2, 3.2, 2.8, 0.4, 3]], { x: side * 5.6, around: 20 });
      nozzle(model, [side * 5.6, 0.4, -17.5], 3.8, 0.5);
      model.block(DARK, [side * 8.2, 2.6, 6.4], [4.4, 1.4, 5], { taper: 0.6 });
      // Light leaking through the seams.
      model.blade(GLOW, { at: [side * 8.4, 1.5, 9.4], chord: 0.8, thick: 0.5 }, { at: [side * 33, -0.4, 18.2], chord: 0.6, thick: 0.4 }, { mirror: false });
      model.block(GLOW, [side * 7.4, 3, -8.6], [0.5, 0.4, 9]);
    }
    gun(model, 17, -1.4, 20, 0.9);
    hang(model, rockets, 25, (out) => [out, -3, 4 + (out - 20) * 0.4]);
  },

  saucer(model, rockets) {
    // A turned disc: a deck, a groove, a rim, and the drive under it.
    model.turned(HULL, [[0.01, 5.2], [9, 5], [11.6, 4.5]], { around: 56 });
    model.turned(DARK, [[11.6, 4.5], [12, 3.9], [12.9, 3.9], [13.3, 4.3]], { around: 56 });
    model.turned(PAINT, [[13.3, 4.3], [20, 3.3], [25.4, 1.9]], { around: 56 });
    model.turned(GLOW, [[25.4, 1.9], [25.8, 1.4], [26.6, 1.2]], { around: 56 });
    model.turned(TRIM, [[26.6, 1.2], [30.2, 0.3], [31, -0.5], [30, -1.3], [26, -2.2]], { around: 56 });
    model.turned(DARK, [[26, -2.2], [18, -3.8], [10, -4.6], [0.01, -4.6]], { around: 56 });
    // Plates bolted round the deck.
    for (let plate = 0; plate < 12; plate += 1) {
      const angle = ((plate + 0.5) / 12) * Math.PI * 2;
      model.block(plate % 3 === 0 ? BARE : TRIM, [Math.cos(angle) * 17, 3.9, Math.sin(angle) * 17], [2.6, 0.5, 2.6], { taper: 0.8 });
    }
    // The dome in its collar.
    model.turned(METAL, [[9.4, 4.8], [9.4, 6], [8.4, 6.3]], { around: 48, z: 4 });
    model.turned(GLASS, [[8.4, 6.2], [8, 8.6], [6.4, 11.2], [3.8, 12.9], [0.01, 13.5]], { around: 40, z: 4 });
    // One wide, flat engine in the rim, between two fins.
    model.loft(HULL, [[-26.6, 10.2, 2.2, 2.7, 0, 4], [-22, 10.6, 3, 3, 0, 4], [-12, 8, 3.6, 3, 0.4, 3]], { around: 28 });
    nozzle(model, [0, -0.6, -31], 7.4, 0.42);
    model.blade(PAINT, { at: [11.4, 2, -17], chord: 14, thick: 0.6 }, { at: [14.4, 9, -26], chord: 6.4, thick: 0.3 }, { up: [0.94, -0.34, 0] });
    for (const side of [-1, 1]) {
      model.tube(BARE, [side * 20, 0.6, 16], [[0, 0.8], [9, 0.7], [9, 1], [11, 1], [11, 0.3], [10, 0.01]], { around: 10 });
      model.block(DARK, [side * 20, 1, 13], [3, 2.4, 7], { taper: 0.8 });
    }
    hang(model, rockets, 32, (out) => [out * 0.9, -2.4, 0]);
  },
});

/**
 * @param {CraftKind} kind
 * @param {number} rockets how many hang under it
 * @returns {Mesh}
 */
export function craftMesh(kind, rockets) {
  const model = new ModelBuilder();
  HULLS[kind](model, rockets);
  return model.finish();
}
