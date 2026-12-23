import { ModelBuilder } from './mesh.js';
import { boulder, spire } from './props.js';
import { MATERIAL } from './render.js';

/**
 * Everything that walks, crawls or stands in the Abyss game, as solid models: the hero, the
 * creatures of the first world and what they evolve into, the Collector, and the old machines
 * and hoards it is buried with. They are seen from above and a little in front, and stand on
 * the ground at their own middle.
 *
 * @import { Mesh, Point } from './mesh.js'
 * @import { FleetModel } from './fleet.js'
 *
 * @typedef {'hero' | 'glimmit' | 'skitter' | 'gloop' | 'fangle' | 'coilback' | 'emberling' | 'wardstone' | 'tokenjaw' | 'collector'} BeingKind
 * @typedef {'coins' | 'wreck' | 'pillar' | 'knot' | 'pipe' | 'safe' | 'ingots' | 'frost' | 'cabinet' | 'hatch'
 *   | 'chest' | 'heart' | 'lodestone' | 'bomb'} FittingKind
 * @typedef {BeingKind | FittingKind} DepthKind
 */

const { PAINT, TRIM, DARK, METAL, GLASS, GLOW, RED, BARE, HAZARD, ROCK, FIRE, GEM, HIDE, PALE } = MATERIAL;
const DOWN = Math.PI;
const TAU = Math.PI * 2;
/** From above, but far enough to the front that everything has a face. */
const LOW = 0.86;

/**
 * A ball, or an egg.
 *
 * @param {ModelBuilder} model
 * @param {number} material
 * @param {Point} middle
 * @param {Point} size half its width, height and length
 * @param {number} [fine]
 */
function blob(model, material, [x, y, z], [wide, high, long], fine = 9) {
  /** @type {[number, number, number, number, number][]} */
  const sections = Array.from({ length: fine + 1 }, (_, index) => {
    const angle = (index / fine) * Math.PI;
    const out = Math.max(0.02, Math.sin(angle));
    return [z - Math.cos(angle) * long, wide * out, high * out, high * out, y];
  });
  model.loft(material, sections, { x, around: fine * 2, crease: 0.5 });
}

/**
 * A smile, on something round.
 *
 * @param {ModelBuilder} model
 * @param {readonly [x: number, y: number][]} along from one corner of the mouth to the other
 * @param {(y: number) => number} girth how far out it is at a height
 */
function smile(model, along, girth) {
  const points = along.map(([x, y]) => /** @type {Point} */ ([x, y, Math.sqrt(girth(y) ** 2 - x * x)]));
  points.slice(1).forEach((point, index) => limb(model, DARK, points[index], point, 0.95, 0.95));
}

/**
 * A limb from one point to another, round at both ends.
 *
 * @param {ModelBuilder} model
 * @param {number} material
 * @param {Point} from
 * @param {Point} to
 * @param {number} thick
 * @param {number} [thin] how thick it ends
 */
function limb(model, material, from, to, thick, thin = thick) {
  const part = model.part(material, 0.5);
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const long = Math.hypot(dx, dy, dz) || 1;
  const [ax, ay, az] = [dx / long, dy / long, dz / long];
  // Two directions across it.
  const [hx, hy, hz] = Math.abs(ay) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const [cx, cy, cz] = [ay * hz - az * hy, az * hx - ax * hz, ax * hy - ay * hx];
  const wide = Math.hypot(cx, cy, cz) || 1;
  const [ux, uy, uz] = [cx / wide, cy / wide, cz / wide];
  const [vx, vy, vz] = [ay * uz - az * uy, az * ux - ax * uz, ax * uy - ay * ux];
  const around = 10;
  /** @type {readonly (readonly [number, number])[]} how far along, and how wide */
  const profile = [[-thick, 0.02], [-thick * 0.7, thick * 0.71], [0, thick], [long, thin], [long + thin * 0.7, thin * 0.71], [long + thin, 0.02]];
  const rings = profile.map(([along, out]) => Array.from({ length: around }, (_, step) => {
    const angle = (step / around) * TAU;
    const [c, s] = [Math.cos(angle) * out, Math.sin(angle) * out];
    return /** @type {Point} */ ([from[0] + ax * along + ux * c + vx * s, from[1] + ay * along + uy * c + vy * s, from[2] + az * along + uz * c + vz * s]);
  }));

  for (let index = 1; index < rings.length; index += 1) {
    for (let step = 0; step < around; step += 1) {
      const next = (step + 1) % around;
      const [a, b, c, d] = [rings[index - 1][step], rings[index - 1][next], rings[index][next], rings[index][step]];
      part.corners.push(a, b, c, a, c, d);
    }
  }
}

/**
 * A pair of eyes that glow, set in dark sockets.
 *
 * @param {ModelBuilder} model
 * @param {Point} at the one to starboard
 * @param {number} size
 */
function eyes(model, [x, y, z], size) {
  for (const side of [-1, 1]) {
    blob(model, DARK, [side * x, y, z], [size * 1.35, size * 1.45, size], 6);
    blob(model, GLOW, [side * x, y, z + size * 0.42], [size, size * 1.15, size * 0.8], 6);
  }
}

/** @param {ModelBuilder} model @param {Point} at @param {number} radius @param {number} [turn] a token, standing or lying */
function token(model, [x, y, z], radius, turn = 0) {
  const part = model.part(HAZARD, 0.8);
  const thick = radius * 0.24;
  const around = 14;
  /** @param {number} step @param {number} up @returns {Point} */
  const edge = (step, up) => {
    const angle = (step / around) * TAU;
    const [a, b] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    return [x + a, y + up * Math.cos(turn) + b * Math.sin(turn), z + b * Math.cos(turn) - up * Math.sin(turn)];
  };

  for (let step = 0; step < around; step += 1) {
    part.corners.push(edge(step, thick), edge(step + 1, thick), edge(0, thick));
    part.corners.push(edge(step, -thick), edge(step + 1, -thick), edge(step + 1, thick), edge(step, -thick), edge(step + 1, thick), edge(step, thick));
  }
}

/** `kit` of a being: which frame of its walk, and 4 more for each stage it has evolved. */
/** @param {number} kit @returns {{ step: number, stage: number }} step is -1, 0 or 1: which foot is ahead */
const read = (kit) => ({ step: [0, 1, -1][kit % 4] ?? 0, stage: 1 + Math.floor(kit / 4) });

/** @type {Readonly<Record<DepthKind, FleetModel>>} */
export const DEPTHS = Object.freeze({
  // The hero: a small figure in a diver's helmet and a long coat, a battery on their back, a red
  // scarf, and one great gauntlet that all the sparks come out of.
  hero: { raise: LOW, yaw: 0, turns: 'yaw', span: 12, build(model, kit) {
    const { step } = read(kit);
    for (const side of [-1, 1]) {
      const ahead = side * step * 4.6;
      limb(model, DARK, [side * 3, 9, 0], [side * 3.4, 3.4, ahead], 2.1, 2);
      model.loft(BARE, [[ahead - 2.8, 2, 2.4, 1.8, 2], [ahead + 1, 2.5, 2.4, 1.8, 2], [ahead + 5, 1.8, 1.2, 1.6, 1.8]], { x: side * 3.4, around: 14 });
    }
    model.turned(HIDE, [[3.4, 20], [5.2, 18.6], [5.8, 14], [6.8, 8.6], [7.6, 5.6], [6.8, 5.8], [0.02, 8]], { around: 26, crease: 0.6 });
    model.turned(TRIM, [[6.1, 12.4], [6.7, 11.8], [6.7, 10.6], [6.3, 10.2]], { around: 26 });
    model.block(GLOW, [0, 11.6, 6.6], [2.4, 1.8, 1]);
    // Its battery.
    model.block(TRIM, [0, 15, -6.4], [8, 8, 4.4], { taper: 0.86 });
    model.block(GLOW, [2, 15.4, -8.7], [1.4, 5.6, 0.5], { mirror: true });
    limb(model, METAL, [2.6, 19, -6.6], [3.6, 21.6, -5.4], 0.8);
    // Arms: a plain one, and the gauntlet, held out.
    limb(model, HIDE, [-5.6, 17, 0], [-8.4, 11.8, -step * 3.4], 1.9, 1.6);
    blob(model, DARK, [-8.7, 10.4, -step * 3.8], [1.8, 1.8, 1.8], 6);
    limb(model, HIDE, [5.6, 17, 0], [8.6, 13.6, 3.4 + step], 2, 2);
    limb(model, METAL, [8.7, 13.4, 3.6 + step], [9.2, 13.2, 8.2 + step], 3, 3.3);
    blob(model, GLOW, [9.3, 13.2, 11.2 + step], [2.2, 2.2, 1.8], 8);
    // The scarf, blown back.
    model.turned(RED, [[3.6, 21.4], [5.4, 20.6], [5.6, 19], [4.6, 18]], { around: 22, crease: 0.4 });
    limb(model, RED, [-3, 19.6, -4], [-6.4, 17.6 + step * 0.8, -11], 1.7, 1);
    limb(model, RED, [-3, 19.2, -4], [-3, 15.4 - step * 0.8, -11.6], 1.5, 0.8);
    // The helmet: brass and steel, with a lit visor.
    blob(model, METAL, [0, 26.2, 0], [7.2, 6.8, 7.2], 12);
    blob(model, DARK, [0, 26, 1.4], [6.2, 4.3, 6.9], 10);
    blob(model, GLOW, [0, 26.2, 2.4], [4.9, 2.6, 6.4], 10);
    for (const side of [-1, 1]) {
      model.loft(TRIM, [[-2.2, 1.6, 2.2, 2.2, 26], [2.2, 1.6, 2.2, 2.2, 26]], { x: side * 7, around: 14 });
    }
    model.block(TRIM, [0, 32.6, -0.6], [1.8, 1.4, 9], { taper: 0.6 });
    limb(model, BARE, [6.6, 28, -1.6], [7.6, 36, -3], 0.5, 0.35);
    blob(model, FIRE, [7.7, 36.6, -3.1], [1, 1, 1], 6);
  } },

  // Glimmit: a light bulb that came to life, in its own socket, with small vanes to hover on.
  glimmit: { raise: LOW, yaw: 0, turns: 'turn', span: 10, build(model, kit) {
    const { step, stage } = read(kit);
    model.turned(METAL, [[0.02, 3], [2, 3.4], [3.6, 5.4], [3.6, 6.4], [4.1, 6.8], [3.7, 7.4], [4.2, 8], [3.8, 8.6], [4.4, 9.4]], { around: 20, crease: 0.6 });
    blob(model, GEM, [0, 15.6, 0], [7.6, 7.8, 7.6], 12);
    blob(model, GLOW, [0, 19.4, -0.6], [4.6, 5, 4.6], 9);
    eyes(model, [3.1, 15.4, 6.2], 1.7);
    for (const side of [-1, 1]) {
      const lift = step * 3.4;
      model.blade(TRIM, { at: [side * 5.6, 12, 1], chord: 5, thick: 0.8 }, { at: [side * (12 + stage), 14.4 + lift, -2], chord: 2.6, thick: 0.4 }, { mirror: false });
      if (stage > 1) {
        model.blade(GLOW, { at: [side * 5, 18, -1], chord: 5, thick: 0.7 }, { at: [side * 13.6, 24 + lift, -5], chord: 2, thick: 0.3 }, { mirror: false });
      }
    }
    if (stage > 2) {
      model.turned(HAZARD, [[8.8, 27.4], [10.4, 26.6], [10.4, 25.6], [8.8, 25.2]], { around: 30 });
      for (let ray = 0; ray < 6; ray += 1) {
        const turn = (ray / 6) * TAU;
        limb(model, GLOW, [Math.cos(turn) * 9.6, 27, Math.sin(turn) * 9.6], [Math.cos(turn) * 12.6, 31, Math.sin(turn) * 12.6], 0.9, 0.3);
      }
    }
  } },

  // Skitter: a joystick that grew legs: a low shell, the ball on its stick, and pincers.
  skitter: { raise: LOW, yaw: 0, turns: 'turn', span: 13, build(model, kit) {
    const { step, stage } = read(kit);
    model.loft(HIDE, [[-9, 2, 1.6, 1.2, 6], [-6, 7, 4.4, 2.6, 6], [1, 8.8, 5.2, 3, 6], [7, 6.2, 3.8, 2.6, 5.6], [10, 1.6, 1.2, 1, 5]], { around: 22, crease: 0.5 });
    model.turned(DARK, [[2.6, 12.6], [3.8, 11.2], [4.6, 9.8]], { around: 18, z: -1.4 });
    limb(model, METAL, [0, 11, -1.4], [step * 1.8, 17, -2], 1.1);
    blob(model, stage > 2 ? FIRE : RED, [step * 2.2, 19.6, -2.2], [3.6, 3.6, 3.6], 9);
    eyes(model, [3, 7.4, 8.2], 1.4);
    for (const side of [-1, 1]) {
      for (const [index, along] of [-6, -1, 4].entries()) {
        const swing = (index % 2 === 0 ? step : -step) * side * 2.4;
        const knee = /** @type {Point} */ ([side * 12.4, 8.6, along + swing * 0.6]);
        limb(model, DARK, [side * 7, 5.6, along * 0.8], knee, 1.1, 0.9);
        limb(model, DARK, knee, [side * 15.4, 0.6, along + swing], 0.9, 0.4);
      }
      limb(model, HIDE, [side * 5.6, 5, 7], [side * 8, 5, 12.4], 1.4, 1.6);
      limb(model, PALE, [side * 8.4, 5, 13.4], [side * (5.6 + step * 0.6), 5, 18], 1.3, 0.3);
      if (stage > 1) {
        model.blade(TRIM, { at: [side * 5, 10, 3], chord: 11, thick: 1 }, { at: [side * 10.6, 14, -6], chord: 4, thick: 0.4 }, { mirror: false });
      }
      if (stage > 2) {
        limb(model, GLOW, [side * 4, 10, -6], [side * 9, 18, -13], 1.3, 0.3);
      }
    }
  } },

  // Gloop: slime that has swallowed what people dropped here.
  gloop: { raise: LOW, yaw: 0, turns: 'turn', span: 15, build(model, kit) {
    const { stage } = read(kit);
    model.turned(GEM, [[0.02, 21], [4.4, 20.2], [8.6, 17.4], [12, 12.4], [14.4, 6.6], [16.4, 2], [16.8, 0.4], [0.02, 0]], { around: 34, crease: 0.3 });
    for (const [x, z, size] of [[13, 8, 4.4], [-14, 3, 4], [4, -14, 4.8], [-8, 13, 3.4]]) {
      blob(model, GEM, [x, 1, z], [size, size * 0.6, size], 8);
    }
    blob(model, GLOW, [-5, 17.2, -4], [2.4, 2, 2.4], 7);
    blob(model, GLOW, [7, 13.4, -5.4], [1.7, 1.6, 1.7], 6);
    eyes(model, [4.4, 14, 9], 2);
    smile(model, [[-5.4, 11.6], [-3.2, 9.8], [0, 9.1], [3.2, 9.8], [5.4, 11.6]], (y) => 17.7 - (y - 8.6) * 1.47);
    token(model, [-9, 13.4, 6.4], 3.2, 0.9);
    if (stage > 1) {
      token(model, [8.6, 17, 0], 3.4, 0.5);
      for (const [x, z, high] of [[-5, -3, 27], [2, -5, 30], [6, -1, 26]]) {
        limb(model, GEM, [x, 18, z], [x * 1.5, high, z * 1.4], 2.2, 0.7);
        blob(model, GLOW, [x * 1.5, high + 1, z * 1.4], [1.7, 1.7, 1.7], 6);
      }
    }
    if (stage > 2) {
      crown(model, 21.6, 6.4, 5.6, -1);
    }
  } },

  // Fangle: a bat of torn tickets and teeth.
  fangle: { raise: LOW, yaw: 0, turns: 'turn', span: 20, build(model, kit) {
    const { step, stage } = read(kit);
    const lift = step >= 0 ? 6 + step * 6 : -3;
    blob(model, HIDE, [0, 15, 0], [5, 5, 6.4], 10);
    eyes(model, [2.5, 16.4, 5.2], 1.5);
    for (const side of [-1, 1]) {
      limb(model, PALE, [side * 1.8, 12.4, 5.2], [side * 1.7, 9, 6], 0.9, 0.15);
      limb(model, HIDE, [side * 2.8, 18.6, 1], [side * 5, 25, -0.6], 1.9, 0.4);
      const wrist = /** @type {Point} */ ([side * 12, 15 + lift, 3]);
      limb(model, DARK, [side * 4, 15.6, 1], wrist, 0.9, 0.8);
      limb(model, DARK, wrist, [side * (21 + stage), 14 + lift * 0.4, -5], 0.8, 0.3);
      model.blade(PAINT, { at: [side * 3.6, 15.4, 2], chord: 9, thick: 0.6 }, { at: [side * 12, 15 + lift, 3], chord: 14, thick: 0.4 }, { mirror: false });
      model.blade(PAINT, { at: [side * 12, 15 + lift, 3], chord: 14, thick: 0.4 }, { at: [side * (21 + stage), 14 + lift * 0.4, -4], chord: 6, thick: 0.2 }, { mirror: false });
      if (stage > 1) {
        limb(model, PALE, [side * 12, 15 + lift, 3], [side * 13, 19 + lift, 8], 1, 0.2);
        model.blade(GLOW, { at: [side * 4, 16.6, -2], chord: 3, thick: 0.6 }, { at: [side * 17, 16 + lift * 0.8, -3], chord: 1.4, thick: 0.3 }, { mirror: false });
      }
      if (stage > 2) {
        limb(model, GLOW, [side * 2, 19, -2], [side * 4, 27, -8], 1.3, 0.2);
        limb(model, GLOW, [side * 1, 14, -6], [side * 3.4, 12, -16], 1.2, 0.2);
      }
    }
  } },

  // Coilback: a tortoise whose shell is a live transformer.
  coilback: { raise: LOW, yaw: 0, turns: 'turn', span: 15, build(model, kit) {
    const { step, stage } = read(kit);
    for (const side of [-1, 1]) {
      for (const [index, along] of [-7, 7].entries()) {
        const swing = (index === 0 ? step : -step) * side * 2.2;
        limb(model, HIDE, [side * 8, 6, along * 0.8], [side * 11.6, 2, along + swing], 2.8, 2.6);
      }
    }
    model.turned(HIDE, [[0.02, 9], [10, 8.6], [12.6, 6.4], [11, 4], [0.02, 3.4]], { around: 30, crease: 0.5 });
    model.turned(PAINT, [[5.4, 16], [9.6, 13.6], [12.4, 9.6], [12.8, 8]], { around: 30, crease: 0.4 });
    const high = 20 + stage * 3;
    model.turned(DARK, [[2.2, high], [2.4, 15], [6, 15]], { around: 20 });
    for (let ring = 0; ring < 2 + stage; ring += 1) {
      const y = 17.2 + ring * 3;
      const out = 5.4 - ring * 0.6;
      model.turned(FIRE, [[out - 1.2, y + 1], [out, y + 0.5], [out, y - 0.5], [out - 1.2, y - 1]], { around: 24, crease: 0.4 });
    }
    blob(model, GLOW, [0, high + 2.6, 0], [3.2, 3, 3.2], 9);
    blob(model, HIDE, [0, 8.6, 14.6 + Math.abs(step)], [4.4, 4.2, 5], 9);
    eyes(model, [2.5, 10.2, 18 + Math.abs(step)], 1.3);
    if (stage > 1) {
      for (const [x, z] of [[8, 6], [-8, 6], [8, -6], [-8, -6]]) {
        limb(model, METAL, [x, 12.6, z], [x * 1.35, 18, z * 1.35], 1.2, 0.8);
        blob(model, GLOW, [x * 1.4, 19, z * 1.4], [1.5, 1.5, 1.5], 6);
      }
    }
    if (stage > 2) {
      model.turned(TRIM, [[8.4, high + 1], [9.8, high + 0.4], [9.8, high - 0.6], [8.4, high - 1]], { around: 30 });
      limb(model, PALE, [2, 12, 17], [4.6, 18, 20], 1.2, 0.2);
      limb(model, PALE, [-2, 12, 17], [-4.6, 18, 20], 1.2, 0.2);
    }
  } },

  // Emberling: a fox of coal, with fire for a mane and a tail.
  emberling: { raise: LOW, yaw: 0, turns: 'turn', span: 10, build(model, kit) {
    const { step, stage } = read(kit);
    for (const side of [-1, 1]) {
      for (const [index, along] of [-5.4, 5.4].entries()) {
        const swing = (index === 0 ? step : -step) * side * 3;
        limb(model, DARK, [side * 3.4, 7, along], [side * 4, 1.4, along + swing], 1.8, 1.4);
      }
    }
    model.loft(HIDE, [[-9, 1.4, 1.4, 1.2, 9], [-5, 4.4, 4, 3.4, 9], [3, 5, 4.6, 3.6, 9.4], [8, 3.6, 3.6, 3, 10.6]], { around: 18, crease: 0.5 });
    model.loft(HIDE, [[7, 4.6, 4.2, 3.4, 14], [11, 4.4, 3.6, 3.2, 14], [15, 2.2, 1.8, 1.8, 12.8], [18.4, 0.9, 0.8, 0.8, 12.2]], { around: 18, crease: 0.5 });
    eyes(model, [2.7, 15.4, 12.8], 1.25);
    for (const side of [-1, 1]) {
      limb(model, HIDE, [side * 3.2, 17, 8.4], [side * 5, 23.4, 6.4], 1.7, 0.3);
    }
    // Its fire: a mane along its back, and a tail that is nothing but.
    const flames = 4 + stage * 2;
    for (let index = 0; index < flames; index += 1) {
      const share = index / (flames - 1);
      const lick = index % 2 === 0 ? 1.6 : -1.6;
      limb(model, index % 2 === 0 ? FIRE : GLOW, [lick * 0.6, 13, 7 - share * 13], [lick * 1.6 + step * 0.8, 18.4 + stage + (1 - share) * 2.6, 3 - share * 14], 2, 0.25);
    }
    limb(model, FIRE, [0, 10, -9], [step * 2.4, 14, -15], 2.6, 2.4);
    limb(model, GLOW, [step * 2.4, 14, -15], [step * 5, 21 + stage, -18], 2.3, 0.3);
    if (stage > 1) {
      for (const side of [-1, 1]) {
        limb(model, GLOW, [side * 1.4, 11, -9], [side * 7, 19 + stage, -16], 1.9, 0.3);
        model.block(TRIM, [side * 5, 11, 3], [1.4, 5, 7], { taper: 0.7 });
      }
    }
    if (stage > 2) {
      for (const side of [-1, 1]) {
        limb(model, PALE, [side * 2.4, 18, 10], [side * 6, 25, 14], 1.3, 0.2);
        model.blade(FIRE, { at: [side * 4, 13, 4], chord: 7, thick: 0.9 }, { at: [side * 15, 21 + step * 2, -5], chord: 2, thick: 0.3 }, { mirror: false });
      }
    }
  } },

  // Wardstone: a watchman of rubble, with a rune for a heart.
  wardstone: { raise: LOW, yaw: 0, turns: 'turn', span: 24, build(model, kit) {
    const { step, stage } = read(kit);
    for (const side of [-1, 1]) {
      const ahead = side * step * 4;
      model.block(ROCK, [side * 7, 5, ahead], [9, 10, 11], { taper: 0.8 });
      // Its fists.
      limb(model, ROCK, [side * 15, 24, 0], [side * 20, 14, 4 - ahead], 4.6, 4);
      model.block(ROCK, [side * 21, 8.4, 6 - ahead], [12, 12, 13], { taper: 0.84 });
      model.block(GLOW, [side * 21, 9, 12.8 - ahead], [6, 1.6, 0.8]);
      model.block(ROCK, [side * 14, 30, -1], [13, 9, 15], { taper: 0.7 });
      if (stage > 1) {
        spire(model, [side * 15, 32, -3], 3.6, 13, 4 + side, { material: GLOW, sides: 5 });
        spire(model, [side * 10, 32, -6], 2.8, 9, 9 + side, { material: GEM, sides: 5 });
      }
      if (stage > 2) {
        model.block(HAZARD, [side * 21, 15, 6 - ahead], [13, 2.4, 14]);
      }
    }
    model.block(ROCK, [0, 20, 0], [23, 21, 17], { taper: 1.12 });
    model.block(DARK, [0, 21, 9.2], [10, 11, 1.2]);
    model.turned(GLOW, [[0.02, 0], [0.03, 0]], { around: 3 });
    model.block(GLOW, [0, 21, 10], [2, 8.4, 0.8]);
    model.block(GLOW, [0, 23, 10], [7, 1.8, 0.8]);
    model.block(ROCK, [0, 36, 3], [13, 10, 12], { taper: 0.82 });
    model.block(DARK, [0, 36.4, 9], [10.4, 3.6, 1]);
    model.block(GLOW, [2.8, 36.4, 9.6], [2.6, 2, 0.8], { mirror: true });
    if (stage > 2) {
      crown(model, 41, 6, 6, 3);
    }
  } },

  // Tokenjaw: a money box with legs, a lid for a jaw, and no scruples.
  tokenjaw: { raise: LOW, yaw: 0, turns: 'turn', span: 13, build(model, kit) {
    const { step, stage } = read(kit);
    for (const side of [-1, 1]) {
      limb(model, DARK, [side * 5, 7, 0], [side * 6, 2, side * step * 5], 2, 1.8);
      model.loft(BARE, [[side * step * 5 - 3, 2, 1.8, 1.6, 1.8], [side * step * 5 + 5, 2.4, 1.4, 1.6, 1.8]], { x: side * 6, around: 12 });
    }
    model.block(PAINT, [0, 12, 0], [21, 11, 16]);
    for (const side of [-1, 1]) {
      model.block(HAZARD, [side * 9.6, 12, 0], [2.4, 11.8, 16.8]);
    }
    model.block(FIRE, [0, 17.6, 0], [17, 1, 12.6]);
    // Its lid, wide open: teeth above and below.
    for (const x of [-7.6, -4.6, -1.5, 1.5, 4.6, 7.6]) {
      limb(model, PALE, [x, 17.4, 7.4], [x, 20.6, 7.8], 1.2, 0.2);
      limb(model, PALE, [x, 24, 5], [x, 21, 6.6], 1.2, 0.2);
    }
    for (const [x, z] of [[-4, 0], [2, 2], [5, -3], [-1, -4]]) {
      token(model, [x, 19.4, z], 3.2, 0.5 + x * 0.1);
    }
    model.loft(PAINT, [[-8, 10.4, 2.6, 1, 21, 4], [0, 10.6, 3.6, 1, 24, 4], [5, 10.4, 3, 1, 25.6, 4]], { around: 24, crease: 0.7 });
    model.block(HAZARD, [0, 27, 3], [4, 3, 5]);
    for (const side of [-1, 1]) {
      blob(model, DARK, [side * 5.4, 30, 3], [2.8, 3, 2.6], 7);
      blob(model, GLOW, [side * 5.4, 30.2, 4.6], [2, 2.2, 1.6], 7);
      if (stage > 1) {
        model.block(HAZARD, [side * 11.6, 16, 5], [2.4, 4, 4], { taper: 0.7 });
        limb(model, PALE, [side * 9, 26, 0], [side * 14, 33, -2], 1.6, 0.3);
      }
    }
    if (stage > 2) {
      crown(model, 30.6, 6, 6, -2);
    }
  } },

  // The Collector: every machine it ever took, grown into one. It sits on its own takings, a
  // crown on its marquee, a mouth that was a coin slot, and a claw from a crane on each arm.
  // `kit` 1 has its arms up.
  collector: { raise: 0.74, yaw: DOWN, turns: 'sway', span: 60, build(model, kit) {
    const up = kit % 4 === 1;
    model.turned(HAZARD, [[26, 17], [38, 11], [46, 4], [48, 0]], { around: 40, crease: 0.4 });
    for (let index = 0; index < 84; index += 1) {
      const turn = index * 2.4;
      const out = 30 + (index % 7) * 3;
      token(model, [Math.cos(turn) * out, 16.4 - (index % 7) * 2.4, Math.sin(turn) * out], 4.4, Math.sin(index * 1.7) * 0.8);
    }
    // Its body: cabinets, side by side.
    model.block(PAINT, [0, 38, -4], [44, 54, 34], { taper: 0.92 });
    model.block(PAINT, [27, 32, -6], [17, 40, 28], { taper: 0.84, mirror: true });
    model.block(HAZARD, [18.6, 38, 13.6], [2, 50, 1.6], { mirror: true });
    model.block(DARK, [27, 40, 8.2], [11, 13, 1.4], { mirror: true });
    model.block(GLOW, [27, 40, 9], [8.4, 9.6, 0.8], { mirror: true });
    // Its mouth, full of what it has eaten.
    model.block(DARK, [0, 31, 13.6], [31, 19, 2.6]);
    model.block(FIRE, [0, 30, 14.6], [26, 13, 1.4]);
    for (let tooth = -3; tooth <= 3; tooth += 1) {
      limb(model, PALE, [tooth * 4, 39, 16], [tooth * 4, 32.4 - (tooth % 2 === 0 ? 1.4 : 0), 17.4], 2.1, 0.3);
      limb(model, PALE, [tooth * 4 + 2, 22.4, 16], [tooth * 4 + 2, 28, 17.4], 1.9, 0.3);
    }
    // Its face: a screen, with eyes on it.
    model.block(DARK, [0, 56, 11], [36, 15, 6], { taper: 0.94 });
    for (const side of [-1, 1]) {
      model.block(GLOW, [side * 9, 56.4, 14.4], [10, 6.4, 1.2], { taper: 0.6 });
      model.block(DARK, [side * 7.6, 55.4, 15.2], [2.8, 4.6, 0.8]);
      limb(model, HAZARD, [side * 16, 65.4, 14], [side * 3.4, 60.4, 16], 1.8, 1.4);
    }
    // Its marquee, and its crown.
    model.block(TRIM, [0, 69, 1], [46, 8, 26], { taper: 0.94 });
    model.block(GLOW, [0, 69, 14], [38, 4, 1.2]);
    crown(model, 73, 15, 15, -1);
    // Its arms: hydraulics, and a claw.
    for (const side of [-1, 1]) {
      const shoulder = /** @type {Point} */ ([side * 34, 52, -2]);
      const elbow = /** @type {Point} */ (up ? [side * 53, 62, 2] : [side * 54, 42, 6]);
      const hand = /** @type {Point} */ (up ? [side * 56, 88, 10] : [side * 50, 22, 26]);
      blob(model, TRIM, shoulder, [9.6, 9.6, 9.6], 10);
      limb(model, DARK, shoulder, elbow, 5.6, 5);
      blob(model, HAZARD, elbow, [7, 7, 7], 9);
      limb(model, METAL, elbow, hand, 4, 3.6);
      blob(model, TRIM, hand, [7, 6, 7], 9);
      for (let finger = 0; finger < 3; finger += 1) {
        const turn = (finger / 3) * TAU + 0.5;
        const [x, z] = [Math.cos(turn), Math.sin(turn)];
        const reach = up ? 1 : -1;
        const knuckle = /** @type {Point} */ ([hand[0] + x * 11, hand[1] + reach * 6, hand[2] + z * 11]);
        limb(model, BARE, hand, knuckle, 2.4, 2);
        limb(model, PALE, knuckle, [hand[0] + x * 6, hand[1] + reach * 17, hand[2] + z * 6], 2, 0.4);
      }
    }
    // Pipes out of its back, for the smoke.
    for (const [x, high] of [[-15, 86], [-9, 80], [9, 80], [15, 86]]) {
      limb(model, METAL, [x, 50, -20], [x * 1.3, high, -24], 3, 3.4);
      blob(model, FIRE, [x * 1.3, high + 3, -24.2], [2.6, 1.2, 2.6], 7);
    }
  } },

  // A heap of tokens nobody came back for.
  coins: { raise: LOW, yaw: 0.3, turns: 'few', span: 20, build(model) {
    model.turned(HAZARD, [[0.02, 12], [7, 10], [14, 4.4], [19, 0]], { around: 30, crease: 0.3 });
    for (let index = 0; index < 40; index += 1) {
      const turn = index * 2.4;
      const out = 2 + (index / 40) * 18;
      token(model, [Math.cos(turn) * out, 13.4 - out * 0.68, Math.sin(turn) * out], 3.6, Math.sin(index * 1.7) * 0.7);
    }
  } },

  // An arcade cabinet on its side, its screen gone.
  wreck: { raise: LOW, yaw: 0.5, turns: 'few', span: 20, build(model) {
    model.block(PAINT, [0, 8, 0], [22, 16, 34], { taper: 0.96 });
    model.block(TRIM, [0, 16.4, 0], [19, 1, 31]);
    model.block(DARK, [0, 17, 6], [15, 1.4, 13]);
    model.block(GLASS, [0, 17.6, 6], [12, 1, 10]);
    model.block(HAZARD, [0, 17, -5], [16, 1.4, 5]);
    for (const x of [-4, 0, 4]) {
      model.turned(RED, [[0.02, 19], [1.4, 18.6], [1.4, 17.4]], { around: 10, z: -5 + x * 0.2 });
    }
    limb(model, DARK, [11, 6, -12], [19, 1, -17], 1, 1);
    limb(model, DARK, [19, 1, -17], [21, 1, -6], 1, 1);
    model.block(BARE, [-13, 2, 10], [7, 2, 9], { turn: 0.3 });
  } },

  // A column that no longer holds anything up.
  pillar: { raise: LOW, yaw: 0, turns: 'few', span: 17, build(model) {
    model.block(ROCK, [0, 2.6, 0], [34, 5.2, 34], { taper: 0.92 });
    model.turned(ROCK, [[0.02, 40], [8, 41], [11, 42], [12.6, 38], [12, 24], [12.8, 8], [15, 5]], { around: 12, crease: 0.9 });
    model.turned(HAZARD, [[12.8, 14], [13.8, 13.4], [13.8, 11.4], [13, 11]], { around: 12 });
    for (const [x, z, size] of [[17, 8, 5], [-15, 14, 4], [12, -17, 3.6]]) {
      model.block(ROCK, [x, size * 0.6, z], [size * 1.6, size * 1.3, size * 1.9], { taper: 0.7 });
    }
  } },

  // Cables as thick as roots, knotted round a junction box that still hums.
  knot: { raise: LOW, yaw: 0, turns: 'few', span: 20, build(model) {
    model.block(TRIM, [0, 14, 0], [17, 28, 14], { taper: 0.92 });
    model.block(DARK, [0, 17, 7.2], [11, 14, 0.8]);
    model.block(GLOW, [0, 21, 7.8], [7, 1.4, 0.6]);
    model.block(GLOW, [3, 14, 7.8], [1.6, 1.6, 0.6]);
    for (let index = 0; index < 9; index += 1) {
      const turn = (index / 9) * TAU;
      const [x, z] = [Math.cos(turn), Math.sin(turn)];
      const bend = /** @type {Point} */ ([x * 13, 9 + (index % 3) * 4, z * 12]);
      const thick = 1.8 + (index % 3) * 0.7;
      const material = index % 4 === 1 ? PAINT : index % 4 === 3 ? TRIM : DARK;
      limb(model, material, [x * 5, 23 + (index % 2) * 3, z * 4], bend, thick);
      limb(model, material, bend, [Math.cos(turn + 0.5) * 24, 1.6, Math.sin(turn + 0.5) * 23], thick, thick * 0.8);
    }
  } },

  // A valve on a stump of pipe.
  pipe: { raise: LOW, yaw: 0, turns: 'few', span: 17, build(model) {
    model.turned(METAL, [[0.02, 24], [8, 24], [12.6, 24], [12.6, 21], [10, 20.6], [10, 6], [13.4, 5.6], [13.4, 2], [15, 1.6], [15, 0]], { around: 30 });
    model.turned(RED, [[11, 28.6], [12.6, 28], [12.6, 26.8], [11, 26.2]], { around: 26, crease: 0.4 });
    for (const turn of [0.4, 1.45, 2.5]) {
      limb(model, RED, [Math.cos(turn) * -11.6, 27.4, Math.sin(turn) * -11.6], [Math.cos(turn) * 11.6, 27.4, Math.sin(turn) * 11.6], 0.9);
    }
    limb(model, METAL, [0, 22, 0], [0, 28, 0], 1.8);
    limb(model, METAL, [8, 11, 0], [23, 7, 6], 4.4, 4.4);
    model.block(GLOW, [0, 13, 10.2], [4, 4, 0.8]);
  } },

  // A safe with its door ajar.
  safe: { raise: LOW, yaw: 0.2, turns: 'few', span: 20, build(model) {
    model.block(PAINT, [0, 17, 0], [31, 33, 27]);
    model.block(DARK, [0, 17, 13.4], [25, 27, 1.4]);
    model.block(FIRE, [-9, 14, 14], [2.4, 20, 1]);
    model.block(TRIM, [2, 17, 16], [23, 27, 3.4]);
    model.loft(BARE, [[17.6, 6, 6, 6, 17], [19.4, 5.4, 5.4, 5.4, 17]], { x: 2, around: 20 });
    for (const turn of [0.2, 1.25, 2.3]) {
      limb(model, HAZARD, [2 - Math.cos(turn) * 6, 17 - Math.sin(turn) * 6, 20], [2 + Math.cos(turn) * 6, 17 + Math.sin(turn) * 6, 20], 0.9);
    }
    model.block(BARE, [13, 2, 11], [4, 4, 4], { mirror: true });
  } },

  // Bars of what the tokens were melted into.
  ingots: { raise: LOW, yaw: 0.25, turns: 'few', span: 20, build(model) {
    for (let layer = 0; layer < 4; layer += 1) {
      const count = 5 - layer;
      for (let index = 0; index < count; index += 1) {
        const along = (index - (count - 1) / 2) * 8;
        model.block(HAZARD, layer % 2 === 0 ? [along, 3 + layer * 6, 0] : [0, 3 + layer * 6, along], layer % 2 === 0 ? [7.4, 5.8, 34 - layer * 5] : [34 - layer * 5, 5.8, 7.4], { taper: 0.84 });
      }
    }
    token(model, [21, 1, 9], 3.6);
    token(model, [18, 1, 15], 3.6, 0.2);
  } },

  // Ice that has come up through the floor.
  frost: { raise: LOW, yaw: 0, turns: 'few', span: 19, build(model) {
    spire(model, [0, 0, 0], 11, 48, 3, { material: GEM, sides: 6 });
    for (const [index, [x, z, size]] of [[12, 5, 0.66], [-11, 7, 0.56], [-7, -12, 0.74], [9, -11, 0.5], [2, 15, 0.42]].entries()) {
      spire(model, [x, 0, z], 11 * size, 44 * size, 7 + index, { material: GEM, sides: 5, lean: 0.5 });
    }
    boulder(model, 5, 15, { tall: 0.2, y: 0, rough: 0.6 });
  } },

  // A machine that may still wake: `kit` 1 is awake.
  cabinet: { raise: LOW, yaw: DOWN, turns: 'one', span: 15, build(model, kit) {
    const lit = kit === 1;
    model.block(PAINT, [0, 15, -1], [25, 30, 22]);
    model.block(PAINT, [0, 39, -5], [25, 20, 14], { taper: 0.96 });
    model.block(HAZARD, [12.8, 24, -2], [1, 46, 20], { mirror: true });
    model.block(TRIM, [0, 30.6, 6], [23, 3, 13]);
    limb(model, METAL, [-6, 31, 7], [-6.6, 36, 7.6], 0.8);
    blob(model, RED, [-6.7, 37.4, 7.7], [2.1, 2.1, 2.1], 7);
    for (const x of [1, 4.6, 8.2]) {
      blob(model, lit ? FIRE : RED, [x, 32.6, 7.6], [1.3, 0.9, 1.3], 6);
    }
    model.block(DARK, [0, 40, 2.4], [21, 16, 1.4]);
    model.block(lit ? GLOW : GLASS, [0, 40, 3.2], [17.4, 12.6, 0.8]);
    model.block(TRIM, [0, 51.6, -3], [25, 5.4, 16]);
    model.block(lit ? FIRE : DARK, [0, 51.4, 5.4], [21, 4, 0.8]);
    model.block(DARK, [0, 14, 10.4], [11, 14, 0.8]);
    model.block(lit ? FIRE : METAL, [2.2, 17, 11], [1.4, 4, 0.6], { mirror: true });
  } },

  // The way down: `kit` 1 is open.
  hatch: { raise: LOW, yaw: DOWN, turns: 'one', span: 34, build(model, kit) {
    model.turned(TRIM, [[27, 4.6], [31, 4], [34, 1.4], [35, 0]], { around: 44 });
    model.turned(HAZARD, [[26, 4.8], [27.4, 4.8]], { around: 44 });
    for (let index = 0; index < 8; index += 1) {
      const turn = (index / 8) * TAU + 0.2;
      blob(model, kit === 1 ? GLOW : BARE, [Math.cos(turn) * 31, 4, Math.sin(turn) * 31], [1.7, 1.2, 1.7], 6);
    }
    if (kit === 1) {
      model.turned(DARK, [[26, 4.6], [25, -6], [0.02, -6.4]], { around: 40 });
      model.turned(GLOW, [[22, -3.4], [23, -3.6], [22, -4]], { around: 40 });
      for (let rung = 0; rung < 3; rung += 1) {
        model.block(BARE, [0, 2 - rung * 2.6, -20 + rung * 5], [15, 1.4, 2.4]);
      }
    } else {
      model.turned(BARE, [[0.02, 6.6], [9, 6.2], [25.6, 4.4]], { around: 40, crease: 0.5 });
      model.turned(RED, [[6.4, 10], [8, 9.4], [8, 8.4], [6.4, 7.8]], { around: 26, crease: 0.4 });
      for (const turn of [0.3, 1.35, 2.4]) {
        limb(model, RED, [Math.cos(turn) * -7, 9, Math.sin(turn) * -7], [Math.cos(turn) * 7, 9, Math.sin(turn) * 7], 0.9);
      }
    }
  } },

  chest: { raise: LOW, yaw: DOWN + 0.35, turns: 'one', span: 14, build(model) {
    model.block(PAINT, [0, 6, 0], [24, 12, 16]);
    model.loft(PAINT, [[-8.4, 12, 6.4, 1, 12.4, 3], [8.4, 12, 6.4, 1, 12.4, 3]], { around: 26 });
    for (const x of [-9, 0, 9]) {
      model.block(HAZARD, [x, 6.4, 0], [2.6, 12.8, 17]);
      model.loft(HAZARD, [[-8.8, 1.3, 7, 1, 12.4, 4], [8.8, 1.3, 7, 1, 12.4, 4]], { x, around: 14 });
    }
    model.block(FIRE, [0, 12, 8.6], [21, 1, 0.8]);
    model.block(HAZARD, [0, 11.4, 9.4], [5.4, 6.4, 1.6]);
    model.block(DARK, [0, 11, 10.4], [1.6, 3, 0.6]);
  } },

  heart: { raise: LOW, yaw: DOWN + 0.2, turns: 'one', span: 9, build(model) {
    for (const side of [-1, 1]) {
      limb(model, GEM, [side * 4.2, 18, -1], [side * 0.6, 3, 3], 4.9, 0.9);
      limb(model, GEM, [side * 2.4, 14.6, 0], [0, 4, 3], 4.6, 0.8);
    }
  } },

  lodestone: { raise: LOW, yaw: DOWN + 0.3, turns: 'one', span: 9, build(model) {
    for (const side of [-1, 1]) {
      limb(model, RED, [side * 6, 12, 0], [side * 6, 17, 0], 2.8);
      limb(model, PALE, [side * 6, 19.6, 0], [side * 6, 21, 0], 2.9);
    }
    for (let index = 0; index < 6; index += 1) {
      const [from, to] = [Math.PI + (index / 6) * Math.PI, Math.PI + ((index + 1) / 6) * Math.PI];
      limb(model, RED, [Math.cos(from) * 6, 12 + Math.sin(from) * 6, 0], [Math.cos(to) * 6, 12 + Math.sin(to) * 6, 0], 2.8);
    }
  } },

  bomb: { raise: LOW, yaw: DOWN + 0.3, turns: 'one', span: 9, build(model) {
    blob(model, DARK, [0, 11, 0], [8, 8, 8], 12);
    model.turned(HAZARD, [[7.9, 12.4], [8.4, 11.6], [8.4, 10.4], [7.9, 9.6]], { around: 28 });
    model.turned(METAL, [[3, 20.4], [3.4, 19.6], [3.4, 17.6]], { around: 16 });
    limb(model, PALE, [0, 20, 0], [3, 24.6, 0], 0.8, 0.6);
    blob(model, FIRE, [3.6, 25.6, 0], [1.9, 1.9, 1.9], 7);
  } },
});

/**
 * A crown, tall points between short ones.
 *
 * @param {ModelBuilder} model
 * @param {number} y
 * @param {number} wide
 * @param {number} high
 * @param {number} z
 */
function crown(model, y, wide, high, z) {
  model.turned(HAZARD, [[wide * 0.86, y + high * 0.4], [wide * 1.02, y + high * 0.36], [wide, y], [wide * 0.84, y - 0.4]], { around: 30, z });

  for (let point = 0; point < 8; point += 1) {
    const turn = (point / 8) * TAU + 0.39;
    const tall = point % 2 === 0 ? 1 : 0.72;
    const [x, along] = [Math.cos(turn) * wide * 0.93, z + Math.sin(turn) * wide * 0.93];
    limb(model, HAZARD, [x, y + high * 0.2, along], [x * 1.1, y + high * tall, z + (along - z) * 1.1], wide * 0.17, wide * 0.05);
    blob(model, point % 2 === 0 ? GLOW : FIRE, [x * 1.12, y + high * tall + wide * 0.08, z + (along - z) * 1.12], [wide * 0.12, wide * 0.12, wide * 0.12], 6);
  }
}

/**
 * @param {DepthKind} kind
 * @param {number} kit
 * @returns {Mesh}
 */
export function depthMesh(kind, kit) {
  const model = new ModelBuilder();
  DEPTHS[kind].build(model, kit);
  return model.finish();
}
