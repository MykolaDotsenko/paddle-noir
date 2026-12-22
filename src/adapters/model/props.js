import { ModelBuilder } from './mesh.js';
import { grain, noise } from './noise.js';
import { MATERIAL } from './render.js';

/**
 * What stands beside a Warp course, hangs over it and lies on it, as solid models: towers of a
 * megacity, light masts, arches, turrets, haulers, mines, rocks, crystals, wrecks. Each stands
 * on the ground at 0 with its middle at 0, and is as tall as it is said to be here; the race
 * draws its picture as large as it is far.
 *
 * @import { Mesh, Point, Section } from './mesh.js'
 */

const { PAINT, TRIM, DARK, METAL, GLASS, THROAT, GLOW, RED, BARE, HAZARD, HULL, ROCK, WINDOWS, WALL, HOT } = MATERIAL;
const TAU = Math.PI * 2;

/**
 * A rock: a ball knocked out of shape, the same way every time.
 *
 * @param {ModelBuilder} model
 * @param {number} seed
 * @param {number} radius
 * @param {{ tall?: number, y?: number, material?: number, rough?: number }} [shape]
 */
export function boulder(model, seed, radius, { tall = 1, y = radius, material = ROCK, rough = 0.5 } = {}) {
  const part = model.part(material, 0.72);
  const [around, down] = [18, 11];
  /** @param {number} step @param {number} row @returns {Point} */
  const at = (step, row) => {
    const turn = ((step % around) / around) * TAU;
    const tilt = (row / down) * Math.PI;
    const [x, up, z] = [Math.sin(tilt) * Math.cos(turn), Math.cos(tilt), Math.sin(tilt) * Math.sin(turn)];
    const out = radius * (1 - rough * 0.5 + rough * noise(x * 1.9 + seed * 7.1 + 20, up * 1.9 + z * 1.7 + seed + 20) + rough * 0.35 * noise(x * 5 + seed + 40, (up + z) * 5 + 40));
    return [x * out, y + up * out * tall, z * out];
  };

  for (let row = 0; row < down; row += 1) {
    for (let step = 0; step < around; step += 1) {
      const [a, b, c, d] = [at(step, row), at(step, row + 1), at(step + 1, row + 1), at(step + 1, row)];
      part.corners.push(a, b, c, a, c, d);
    }
  }
}

/**
 * A spire of rock or ice: a column of so many sides that narrows and leans as it rises.
 *
 * @param {ModelBuilder} model
 * @param {Point} foot
 * @param {number} radius
 * @param {number} tall
 * @param {number} seed
 * @param {{ sides?: number, material?: number, blunt?: number, lean?: number }} [shape]
 */
export function spire(model, [x, y, z], radius, tall, seed, { sides = 6, material = ROCK, blunt = 0.1, lean = 0.1 } = {}) {
  const part = model.part(material, 0.9);
  const rows = 7;
  /** @param {number} step @param {number} row @returns {Point} */
  const at = (step, row) => {
    const share = row / rows;
    const angle = ((step % sides) / sides + grain(seed, step % sides) * 0.06) * TAU;
    const out = radius * (1 + (blunt - 1) * share ** 1.3) * (0.86 + 0.28 * grain(seed + row, (step % sides) + 3));
    return [x + Math.cos(angle) * out + (grain(seed, 91) - 0.5) * lean * tall * share, y + tall * share * (row === rows ? 0.94 + 0.06 * grain(step % sides, seed) : 1), z + Math.sin(angle) * out];
  };

  for (let row = 0; row < rows; row += 1) {
    for (let step = 0; step < sides; step += 1) {
      const [a, b, c, d] = [at(step, row), at(step + 1, row), at(step + 1, row + 1), at(step, row + 1)];
      part.corners.push(a, b, c, a, c, d);
    }
  }

  for (let step = 1; step < sides - 1; step += 1) {
    part.corners.push(at(0, rows), at(step, rows), at(step + 1, rows));
  }
}

/**
 * Part of a tower: a block of floors behind glass, with a dark band under it and over it.
 *
 * @param {ModelBuilder} model
 * @param {Point} foot
 * @param {readonly [number, number, number]} size
 */
function floors(model, [x, y, z], [wide, tall, long]) {
  model.block(WINDOWS, [x, y + tall / 2, z], [wide, tall, long]);
  model.block(WALL, [x, y + tall + 0.35, z], [wide * 1.03, 0.7, long * 1.03]);
  model.block(WALL, [x, y + 0.3, z], [wide * 1.03, 0.6, long * 1.03]);
}

/** @type {Readonly<Record<string, { tall: number, yaw: number, raise: number, build: (model: ModelBuilder) => void }>>} */
export const PROPS = Object.freeze({
  // A stepped tower with a spine of light and a mast.
  'tower-step': { tall: 104, yaw: 0.5, raise: 0.07, build(model) {
    floors(model, [0, 0, 0], [30, 44, 26]);
    floors(model, [-2, 44, 0], [23, 26, 20]);
    floors(model, [-4, 70, 0], [15, 16, 13]);
    model.block(HULL, [13.4, 38, -10], [4, 76, 5]);
    model.block(GLOW, [13.4, 40, -12.8], [0.9, 70, 0.4]);
    model.block(DARK, [-4, 88, 0], [9, 3, 8], { taper: 0.6 });
    model.tube(BARE, [-4, 96, 0], [[-0.6, 0.6], [0.6, 0.6]]);
    model.block(BARE, [-4, 96, 0], [0.7, 15, 0.7], { taper: 0.3 });
    model.block(HOT, [-4, 103.6, 0], [1.1, 1.1, 1.1]);
  } },
  // Two blades leaning apart, joined by bridges.
  'tower-twin': { tall: 118, yaw: 0.35, raise: 0.07, build(model) {
    for (const side of [-1, 1]) {
      floors(model, [side * 10, 0, side * 2], [13, side > 0 ? 104 : 86, 18]);
      model.block(HULL, [side * 17.4, side > 0 ? 54 : 45, -4], [2, side > 0 ? 108 : 90, 12]);
      model.block(GLOW, [side * 17.6, side > 0 ? 54 : 45, -10.4], [0.7, side > 0 ? 100 : 82, 0.4]);
    }
    for (const up of [30, 62]) {
      model.block(WALL, [0, up, 0], [12, 3, 9]);
      model.block(GLOW, [0, up - 1.7, -4.6], [10, 0.5, 0.3]);
    }
    model.block(DARK, [10, 108, 2], [10, 6, 13], { taper: 0.5 });
    model.block(BARE, [10, 113, 2], [0.6, 10, 0.6]);
  } },
  // A drum on a stem, ringed with decks.
  'tower-drum': { tall: 96, yaw: 0, raise: 0.09, build(model) {
    model.turned(HULL, [[0.01, 92], [3, 90], [4.4, 84], [5.4, 60]], { around: 36 });
    model.turned(WINDOWS, [[13, 60], [15, 57], [15, 48], [11, 44]], { around: 48 });
    model.turned(WALL, [[5.4, 61.4], [13, 60.2]], { around: 48 });
    model.turned(GLOW, [[15.4, 53], [15.4, 52]], { around: 48 });
    model.turned(WINDOWS, [[7, 44], [7.6, 12]], { around: 36 });
    model.turned(WALL, [[11, 44], [7, 43]], { around: 48 });
    model.turned(DARK, [[7.6, 12], [15, 6], [16, 0]], { around: 36 });
    for (const up of [22, 32]) {
      model.turned(TRIM, [[8, up + 1], [10.5, up + 0.6], [10.5, up], [8, up - 0.6]], { around: 36 });
    }
    model.block(BARE, [0, 94, 0], [0.6, 8, 0.6]);
  } },
  // A low cluster of roofs between the towers.
  'block': { tall: 30, yaw: 0.45, raise: 0.14, build(model) {
    floors(model, [-13, 0, 3], [17, 19, 16]);
    floors(model, [6, 0, -4], [18, 12, 15]);
    floors(model, [19, 0, 5], [12, 24, 13]);
    model.block(HULL, [6, 14.4, -4], [8, 3, 7], { taper: 0.8 });
    model.block(DARK, [-13, 22, 3], [6, 4, 5]);
    model.block(GLOW, [6, 12.6, -11.8], [16, 0.7, 0.4]);
    model.block(BARE, [19, 28, 5], [0.5, 7, 0.5]);
  } },
  // A mast that leans over the lane's edge with its lamps.
  'mast': { tall: 62, yaw: 0.25, raise: 0.08, build(model) {
    model.block(WALL, [0, 3, 0], [8, 6, 8], { taper: 0.6 });
    for (let step = 0; step < 9; step += 1) {
      const lean = (step / 8) ** 2.1;
      model.block(step % 3 === 1 ? DARK : HULL, [-lean * 13, 8.5 + step * 6, 0], [3.3 - step * 0.22, 6.4, 3.3 - step * 0.22], { turn: -lean * 0.5 });
    }
    model.block(HULL, [-20, 60, 0], [15, 2, 3.4]);
    model.block(GLOW, [-20.5, 58.7, 0], [12.5, 0.7, 2.6]);
    model.block(GLOW, [1.9, 22, -1.5], [0.5, 26, 0.5]);
  } },
  // Half a ring over the lane, in segments, with a strip of light inside it.
  'arch': { tall: 78, yaw: 0, raise: 0.1, build(model) {
    const steps = 17;
    for (let step = 0; step < steps; step += 1) {
      const angle = (step / (steps - 1)) * Math.PI;
      const [x, y] = [Math.cos(angle) * 72, Math.sin(angle) * 70];
      const turn = Math.PI / 2 - angle;
      model.block(step % 4 === 0 ? TRIM : HULL, [x, y + 3, 0], [14.2, step % 4 === 0 ? 7.4 : 5.6, 9], { turn });
      model.block(GLOW, [x * 0.955, y * 0.955 + 3, -4.6], [12.4, 1, 0.5], { turn });
    }
    for (const side of [-1, 1]) {
      model.block(WALL, [side * 73, 6, 0], [13, 12, 14], { taper: 0.75 });
      model.block(HAZARD, [side * 73, 12.6, -1], [9.4, 1.2, 10]);
    }
  } },
  // A gun on a wall: its base, its turning head and two barrels toward the lane.
  'turret': { tall: 30, yaw: 0.2, raise: 0.18, build(model) {
    model.turned(WALL, [[8, 10], [10.4, 7], [11.4, 0]], { around: 28 });
    model.turned(HAZARD, [[8.2, 10.6], [8.6, 9.4]], { around: 28 });
    model.turned(DARK, [[0.01, 11], [8.2, 10.6]], { around: 28 });
    model.loft(HULL, [[-8, 5.4, 4, 4, 17, 4], [-3, 7.4, 6, 5.4, 17, 4], [7, 6.4, 5.4, 5, 17, 4]], { around: 24, crease: 0.86 });
    model.block(RED, [0, 20.4, -7.2], [5, 1.8, 2]);
    model.block(DARK, [0, 23.6, 1], [6, 2, 8], { taper: 0.7 });
    for (const side of [-1, 1]) {
      model.tube(BARE, [side * 3.6, 16.4, -9], [[0, 1.5], [-6, 1.4], [-6, 1.9], [-10, 1.9], [-10, 1], [-8, 0.01]], { around: 14 });
    }
  } },
  // The same, shot to pieces.
  'turret-wreck': { tall: 16, yaw: 0.2, raise: 0.18, build(model) {
    model.turned(DARK, [[7, 7], [10.4, 6], [11.4, 0]], { around: 24 });
    model.block(DARK, [2, 9, 0], [8, 5, 7], { taper: 0.5, turn: 0.5 });
    model.tube(DARK, [-6, 8, -4], [[0, 1.4], [-9, 1.3]], { around: 12 });
    model.block(HOT, [-1, 8.4, -2], [5, 1.4, 4]);
  } },
  'mine': { tall: 24, yaw: 0.3, raise: 0.2, build(model) {
    const part = 12;
    model.turned(DARK, [[0.01, 20], [5, 18.6], [7.4, 15.4], [8, 12]], { around: 28 });
    model.turned(RED, [[8.1, 12.8], [8.5, 12], [8.1, 11.2]], { around: 28 });
    model.turned(DARK, [[8, 12], [7.4, 8.6], [5, 5.4], [0.01, 4]], { around: 28 });
    for (let spike = 0; spike < part; spike += 1) {
      const turn = (spike / part) * TAU;
      const tilt = spike % 2 === 0 ? 0.55 : -0.55;
      const [x, y, z] = [Math.cos(turn) * Math.cos(tilt), Math.sin(tilt), Math.sin(turn) * Math.cos(tilt)];
      model.blade(TRIM, { at: [x * 7.4, 12 + y * 7.4, z * 7.4 + 0.8], chord: 1.6, thick: 0.8 }, { at: [x * 11.4, 12 + y * 11.4, z * 11.4 + 0.2], chord: 0.4, thick: 0.15 }, { mirror: false });
    }
    model.block(HOT, [0, 12, -8], [3, 3, 1.4]);
  } },
  // A freight hauler from behind, in hazard stripes.
  'hauler': { tall: 34, yaw: 0, raise: 0.3, build(model) {
    model.loft(HULL, [[-26, 24, 10, 6, 11, 6], [-20, 26, 12, 7, 11, 6], [24, 24, 11, 7, 11, 6], [34, 16, 6, 5, 10, 5]], { around: 32, crease: 0.86 });
    for (const x of [-13, 13]) {
      model.block(PAINT, [x, 27, 2], [22, 9, 40], { taper: 0.94 });
      model.block(DARK, [x, 27, -18.4], [18, 6, 1]);
    }
    model.block(HAZARD, [0, 21, -25], [48, 2.4, 2]);
    for (const x of [-16, 0, 16]) {
      model.tube(BARE, [x, 10, -28], [[3, 5.6], [0, 5], [0, 4.2], [2, 3.9]], { around: 20, crease: 0.5 });
      model.tube(THROAT, [x, 10, -28], [[1.8, 4], [2.2, 2], [2.4, 0]], { around: 20 });
    }
    model.block(RED, [21, 17, -26.4], [4, 2, 0.6], { mirror: true });
  } },
  'rock-a': { tall: 24, yaw: 0, raise: 0.25, build: (model) => boulder(model, 3, 12, { rough: 0.8 }) },
  'rock-b': { tall: 22, yaw: 0.8, raise: 0.25, build: (model) => boulder(model, 11, 12, { tall: 0.8, rough: 0.9, y: 10 }) },
  // A crate of ordnance, and a cell of energy, in their cradles.
  'crate': { tall: 22, yaw: 0.42, raise: 0.32, build(model) {
    model.block(HULL, [0, 11, 0], [18, 16, 18]);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      model.block(TRIM, [x * 8.4, 11 + y * 7.4, 0], [3, 3, 19.4]);
    }
    model.block(HAZARD, [0, 11, -9.3], [12, 4, 0.8]);
    model.block(RED, [0, 11, -9.8], [3, 7, 0.4]);
  } },
  'cell': { tall: 24, yaw: 0.3, raise: 0.26, build(model) {
    model.turned(TRIM, [[0.01, 23], [6, 22.4], [6.8, 20], [5.6, 18.6]], { around: 28 });
    model.turned(GLOW, [[5, 18.6], [5, 6.4]], { around: 28 });
    model.turned(TRIM, [[5.6, 6.4], [6.8, 5], [6, 1.6], [0.01, 1]], { around: 28 });
    for (let bar = 0; bar < 5; bar += 1) {
      const turn = (bar / 5) * TAU;
      model.block(DARK, [Math.cos(turn) * 6, 12.4, Math.sin(turn) * 6], [1.2, 13, 1.2]);
    }
  } },
  // A wrench-gray canister of patches for a hull.
  'repair': { tall: 22, yaw: 0.4, raise: 0.32, build(model) {
    model.block(TRIM, [0, 10, 0], [19, 14, 12], { taper: 0.92 });
    model.block(GLOW, [0, 10.6, -6.4], [9.6, 3, 0.5]);
    model.block(GLOW, [0, 10.6, -6.4], [3, 9.6, 0.6]);
    model.block(DARK, [0, 18, 0], [8, 2.4, 3]);
    model.block(DARK, [8, 3, 0], [3, 3, 13], { mirror: true });
  } },
  // A little shuttle of the traffic, tail lights on.
  'shuttle': { tall: 9, yaw: 0, raise: 0.12, build(model) {
    model.loft(HULL, [[-12, 6, 2.6, 2, 3.4, 4], [-4, 7, 4, 2.4, 3.4, 3.4], [8, 5.4, 2.8, 2, 3, 3], [15, 2, 0.8, 0.8, 2.4]], { around: 20 });
    model.loft(GLASS, [[-3, 4.6, 2, 0.4, 6, 2.6], [4, 4, 1.4, 0.4, 5, 2.4]], { around: 16 });
    model.block(HOT, [4.4, 3.8, -12.2], [2.6, 1.2, 0.4], { mirror: true });
    model.block(GLOW, [0, 1.2, -4], [9, 0.5, 12]);
  } },
  // The canyon's walls: pillars of banded rock.
  'cliff': { tall: 96, yaw: 0, raise: 0.05, build(model) {
    spire(model, [-9, 0, 4], 21, 92, 5, { sides: 9, blunt: 0.62, lean: 0.06 });
    spire(model, [13, 0, -4], 16, 64, 9, { sides: 8, blunt: 0.6, lean: 0.04 });
    spire(model, [-20, 0, -8], 11, 36, 14, { sides: 7, blunt: 0.7 });
    boulder(model, 6, 9, { y: 4, tall: 0.7 });
  } },
  'cliff-low': { tall: 52, yaw: 0, raise: 0.08, build(model) {
    spire(model, [4, 0, 0], 20, 50, 21, { sides: 9, blunt: 0.7, lean: 0.04 });
    spire(model, [-17, 0, -5], 12, 28, 25, { sides: 7, blunt: 0.6 });
    boulder(model, 8, 8, { y: 3, tall: 0.6 });
  } },
  // Spires of ice, sharp and clear.
  'ice': { tall: 88, yaw: 0, raise: 0.05, build(model) {
    spire(model, [0, 0, 0], 13, 84, 31, { sides: 6, blunt: 0.04, lean: 0.12 });
    spire(model, [15, 0, -4], 9, 50, 34, { sides: 5, blunt: 0.04, lean: 0.3 });
    spire(model, [-14, 0, -3], 9, 58, 37, { sides: 6, blunt: 0.04, lean: 0.24 });
    spire(model, [6, 0, -10], 6, 26, 39, { sides: 5, blunt: 0.05, lean: 0.4 });
  } },
  // Columns of basalt with fire between them.
  'basalt': { tall: 76, yaw: 0, raise: 0.06, build(model) {
    for (let column = 0; column < 11; column += 1) {
      const [x, z] = [(column % 6) * 9 - 24 + (column > 5 ? 4 : 0), column > 5 ? -7 : 2];
      spire(model, [x, 0, z], 5.4, (column > 5 ? 22 : 40) + grain(column, 4) * 34, column + 50, { sides: 6, blunt: 0.94, lean: 0 });
    }
    model.block(HOT, [-2, 9, -1.6], [42, 17, 1]);
  } },
  // A heap of dead ships, with a crane's jib over it.
  'wreck': { tall: 70, yaw: 0.2, raise: 0.08, build(model) {
    model.loft(HULL, [[-18, 9, 7, 6, 12, 3], [0, 13, 10, 8, 12, 3], [20, 9, 7, 6, 14, 3]], { around: 18, x: -4 });
    model.block(BARE, [14, 14, -6], [18, 24, 6], { turn: 0.5, taper: 0.8 });
    model.block(TRIM, [-20, 9, -8], [14, 18, 8], { turn: -0.35 });
    model.block(PAINT, [-4, 26, 2], [20, 7, 12], { turn: 0.2 });
    model.blade(DARK, { at: [4, 24, 4], chord: 16, thick: 1.4 }, { at: [22, 50, 0], chord: 8, thick: 0.6 }, { up: [0.8, -0.5, 0], mirror: false });
    model.block(HAZARD, [-18, 40, 6], [3, 60, 3]);
    model.block(HAZARD, [-4, 68, 6], [36, 2.4, 2.4]);
    model.block(DARK, [10, 60, 6], [0.5, 14, 0.5]);
  } },
  // A strut of the ring station, with its panels to the sun.
  'panel': { tall: 74, yaw: 0.5, raise: 0.1, build(model) {
    model.block(HULL, [0, 30, 0], [5, 60, 5], { taper: 0.7 });
    model.block(WALL, [0, 4, 0], [11, 8, 11], { taper: 0.7 });
    for (const side of [-1, 1]) {
      model.block(GLASS, [side * 18, 56, 0], [26, 22, 1]);
      for (const across of [-1, 0, 1]) {
        model.block(METAL, [side * 18 + across * 8.6, 56, -0.4], [0.7, 22, 1.2]);
      }
      model.block(METAL, [side * 18, 56, -0.4], [26, 0.8, 1.3]);
    }
    model.block(GLOW, [0, 32, -2.7], [0.8, 44, 0.5]);
    model.turned(TRIM, [[0.01, 70], [4, 67], [4, 62], [0.01, 60]], { around: 20 });
  } },
  // A buoy that hovers beside the skyway.
  'buoy': { tall: 60, yaw: 0.2, raise: 0.1, build(model) {
    model.turned(HULL, [[0.01, 58], [3, 54], [4.6, 40], [3, 22], [0.01, 6]], { around: 24 });
    model.turned(TRIM, [[11, 41.4], [12.6, 40], [11, 38.6], [9.6, 40], [11, 41.4]], { around: 40 });
    model.turned(GLOW, [[12.7, 40.4], [12.7, 39.6]], { around: 40 });
    for (let spoke = 0; spoke < 4; spoke += 1) {
      const turn = (spoke / 4 + 0.1) * TAU;
      model.block(BARE, [Math.cos(turn) * 7, 40, Math.sin(turn) * 7], [Math.abs(Math.cos(turn)) * 8 + 0.8, 0.9, Math.abs(Math.sin(turn)) * 8 + 0.8]);
    }
    model.block(GLOW, [0, 48, -3.9], [0.8, 8, 0.6]);
  } },
});

/**
 * @param {string} kind
 * @returns {Mesh}
 */
export function propMesh(kind) {
  const model = new ModelBuilder();
  PROPS[kind].build(model);
  return model.finish();
}
