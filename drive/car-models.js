import { across, curve, ease, mix, Mold, steps, STUFF } from './car-loft.js';

/**
 * The cars of the street, each made in code: a low racer for the player, and for the traffic a
 * fastback, a tall pod and a shuttle. They are nobody's real ones.
 *
 * A car's skin is one line across it, carried from nose to tail. Curves say where its few points
 * go on the way, and its lower edge climbs over the wheels. Everything else lies on that skin.
 *
 * @import { BufferGeometry } from 'three'
 * @import { Panel, Point } from './car-loft.js'
 *
 * @typedef {'racer' | 'fastback' | 'pod' | 'shuttle'} ModelName
 * @typedef {readonly (readonly [number, number])[]} Line of something by how far along the car
 * @typedef {{ z: number, radius: number, wide: number, out: number }} Axle
 *
 * @typedef {object} Shape
 * @property {number} long
 * @property {readonly [Axle, Axle]} axles front and rear
 * @property {readonly [number, number]} bows how far the corners draw back from the nose and from the tail
 * @property {readonly [number, number]} rakes how far the foot of the nose and that of the tail draw back
 * @property {{ from: number, to: number, deep: number, low: number, high: number }} [scoop] a channel in the side that ends at the mouth of an intake
 * @property {Line} edge how far out the lower edge is, and `sill` how high
 * @property {Line} sill
 * @property {Line} waist where the side is drawn in
 * @property {Line} hip the shoulder, the widest of it
 * @property {Line} hipHigh
 * @property {Line} deck where the side has become the top
 * @property {Line} deckHigh
 * @property {Line} spine the top along the middle
 * @property {number} fold how sharp the shoulder is, 0 to 1
 * @property {{ from: number, to: number, wide: Line, foot: Line, high: Line, square: number }} dome the glass
 *
 * @typedef {object} Model
 * @property {BufferGeometry} geometry
 * @property {Point} pipe the end of the right one of its two exhausts
 */

const ARCH = 0.052;

/** @type {Readonly<Record<ModelName, Shape>>} */
export const SHAPES = Object.freeze({
  racer: {
    long: 4.5,
    axles: [{ z: -1.36, radius: 0.345, wide: 0.25, out: 0.965 }, { z: 1.3, radius: 0.362, wide: 0.33, out: 0.985 }],
    bows: [0.5, 0.3],
    rakes: [0.13, 0.2],
    scoop: { from: -0.55, to: 0.84, deep: 0.085, low: 0.3, high: 1.75 },
    edge: [[-2.25, 0.84], [-1.9, 0.92], [-1.36, 0.965], [-0.8, 0.9], [0, 0.88], [0.7, 0.93], [1.3, 0.985], [1.8, 0.96], [2.25, 0.88]],
    sill: [[-2.25, 0.17], [-1.7, 0.15], [0, 0.16], [1.6, 0.2], [1.9, 0.44], [2.25, 0.52]],
    waist: [[-2.25, 0.85], [-1.36, 0.968], [-0.75, 0.85], [-0.1, 0.81], [0.5, 0.87], [1.3, 0.992], [2.25, 0.9]],
    hip: [[-2.25, 0.82], [-1.9, 0.9], [-1.36, 0.95], [-0.7, 0.89], [0, 0.87], [0.7, 0.94], [1.3, 0.985], [1.85, 0.95], [2.25, 0.87]],
    hipHigh: [[-2.25, 0.47], [-1.9, 0.61], [-1.36, 0.79], [-0.7, 0.735], [0, 0.71], [0.7, 0.8], [1.3, 0.875], [1.85, 0.87], [2.25, 0.835]],
    deck: [[-2.25, 0.62], [-1.9, 0.7], [-1.36, 0.76], [-0.7, 0.7], [0, 0.69], [0.7, 0.73], [1.3, 0.77], [2.25, 0.7]],
    deckHigh: [[-2.25, 0.49], [-1.9, 0.65], [-1.36, 0.85], [-0.7, 0.79], [0, 0.765], [0.7, 0.865], [1.3, 0.945], [1.85, 0.915], [2.25, 0.885]],
    spine: [[-2.25, 0.475], [-1.8, 0.58], [-1.36, 0.65], [-0.9, 0.72], [0, 0.76], [0.8, 0.8], [1.4, 0.81], [1.9, 0.83], [2.25, 0.885]],
    fold: 0.62,
    dome: { from: -1.12, to: 1.62, wide: [[-1.12, 0.5], [-0.6, 0.7], [0, 0.72], [0.6, 0.64], [1.1, 0.5], [1.62, 0.3]], foot: [[-1.12, 0.66], [0, 0.72], [1.62, 0.8]], high: [[-1.12, 0.675], [-0.6, 0.93], [-0.1, 1.09], [0.25, 1.125], [0.7, 1.09], [1.2, 0.97], [1.62, 0.835]], square: 0.72 },
  },
  fastback: {
    long: 4.5,
    axles: [{ z: -1.42, radius: 0.35, wide: 0.22, out: 0.915 }, { z: 1.38, radius: 0.35, wide: 0.23, out: 0.925 }],
    bows: [0.34, 0.2],
    rakes: [0.06, 0.08],
    edge: [[-2.25, 0.84], [-1.42, 0.915], [-0.7, 0.89], [0.6, 0.89], [1.38, 0.925], [2.25, 0.86]],
    sill: [[-2.25, 0.2], [0, 0.2], [1.7, 0.21], [2.25, 0.3]],
    waist: [[-2.25, 0.86], [-1.42, 0.925], [-0.6, 0.875], [0.5, 0.875], [1.38, 0.935], [2.25, 0.88]],
    hip: [[-2.25, 0.81], [-1.42, 0.91], [-0.5, 0.905], [0.6, 0.91], [1.38, 0.93], [2.25, 0.86]],
    hipHigh: [[-2.25, 0.6], [-1.42, 0.8], [-0.5, 0.85], [0.6, 0.88], [1.38, 0.9], [2.25, 0.88]],
    deck: [[-2.25, 0.6], [-1.42, 0.72], [-0.5, 0.78], [0.6, 0.79], [1.38, 0.78], [2.25, 0.7]],
    deckHigh: [[-2.25, 0.66], [-1.42, 0.87], [-0.5, 0.93], [0.6, 0.95], [1.38, 0.97], [2.25, 0.96]],
    spine: [[-2.25, 0.67], [-1.42, 0.86], [-0.5, 0.95], [0.6, 0.97], [1.7, 0.99], [2.25, 0.98]],
    fold: 0.72,
    dome: { from: -1.2, to: 2.12, wide: [[-1.2, 0.62], [-0.5, 0.78], [0.3, 0.79], [1.2, 0.71], [2.12, 0.54]], foot: [[-1.2, 0.86], [0, 0.9], [2.12, 0.92]], high: [[-1.2, 0.885], [-0.5, 1.21], [0.05, 1.375], [0.5, 1.4], [1.1, 1.33], [1.7, 1.15], [2.12, 0.98]], square: 0.62 },
  },
  pod: {
    long: 4.3,
    axles: [{ z: -1.4, radius: 0.37, wide: 0.22, out: 0.925 }, { z: 1.38, radius: 0.37, wide: 0.22, out: 0.93 }],
    bows: [0.36, 0.26],
    rakes: [0.05, 0.07],
    edge: [[-2.15, 0.84], [-1.4, 0.925], [0, 0.9], [1.38, 0.93], [2.15, 0.86]],
    sill: [[-2.15, 0.24], [0, 0.23], [2.15, 0.3]],
    waist: [[-2.15, 0.86], [-1.4, 0.935], [0, 0.88], [1.38, 0.94], [2.15, 0.88]],
    hip: [[-2.15, 0.81], [-1.4, 0.92], [0, 0.915], [1.38, 0.93], [2.15, 0.87]],
    hipHigh: [[-2.15, 0.74], [-1.4, 0.9], [0, 0.95], [1.38, 0.98], [2.15, 0.97]],
    deck: [[-2.15, 0.62], [-1.4, 0.76], [0, 0.82], [1.38, 0.83], [2.15, 0.74]],
    deckHigh: [[-2.15, 0.82], [-1.4, 0.98], [0, 1.02], [1.38, 1.05], [2.15, 1.04]],
    spine: [[-2.15, 0.83], [-1.4, 1], [0, 1.05], [2.15, 1.06]],
    fold: 0.6,
    dome: { from: -1.62, to: 2.06, wide: [[-1.62, 0.6], [-0.9, 0.79], [0, 0.82], [1.2, 0.8], [2.06, 0.7]], foot: [[-1.62, 0.94], [0, 0.97], [2.06, 1]], high: [[-1.62, 0.955], [-0.9, 1.36], [-0.3, 1.56], [0.3, 1.62], [1.1, 1.58], [1.75, 1.42], [2.06, 1.06]], square: 0.5 },
  },
  shuttle: {
    long: 5.8,
    axles: [{ z: -1.95, radius: 0.38, wide: 0.22, out: 0.99 }, { z: 1.95, radius: 0.38, wide: 0.22, out: 0.99 }],
    bows: [0.3, 0.16],
    rakes: [0.05, 0.05],
    edge: [[-2.9, 0.92], [-1.95, 0.99], [1.95, 0.99], [2.9, 0.94]],
    sill: [[-2.9, 0.24], [2.9, 0.26]],
    waist: [[-2.9, 0.94], [-1.95, 1], [0, 0.985], [1.95, 1], [2.9, 0.955]],
    hip: [[-2.9, 0.92], [-1.95, 0.995], [1.95, 1], [2.9, 0.95]],
    hipHigh: [[-2.9, 0.86], [-1.95, 1.02], [0, 1.05], [2.9, 1.06]],
    deck: [[-2.9, 0.8], [-1.95, 0.93], [2.9, 0.9]],
    deckHigh: [[-2.9, 0.95], [-1.95, 1.1], [2.9, 1.12]],
    spine: [[-2.9, 0.97], [-1.95, 1.12], [2.9, 1.14]],
    fold: 0.5,
    dome: { from: -2.72, to: 2.84, wide: [[-2.72, 0.74], [-1.9, 0.92], [0, 0.94], [2.2, 0.94], [2.84, 0.9]], foot: [[-2.72, 0.98], [0, 1.03], [2.84, 1.05]], high: [[-2.72, 1], [-2.2, 1.62], [-1.5, 2.06], [-0.6, 2.16], [1.8, 2.17], [2.55, 2.1], [2.84, 1.7]], square: 0.3 },
  },
});

/** The points of the line across a car where its side ends and where its top does. */
const [HIP, SPINE] = [2, 4];

/**
 * @param {Shape} shape
 * @returns {{ skin: Panel, nose: Panel, tail: Panel, dome: Panel, archOf: (z: number) => number, stations: (fine: number) => number[] }}
 */
export function panelsOf(shape) {
  const half = shape.long / 2;
  const lines = {
    edge: curve(shape.edge), sill: curve(shape.sill), waist: curve(shape.waist), hip: curve(shape.hip), hipHigh: curve(shape.hipHigh),
    deck: curve(shape.deck), deckHigh: curve(shape.deckHigh), spine: curve(shape.spine),
  };
  const glass = { wide: curve(shape.dome.wide), foot: curve(shape.dome.foot), high: curve(shape.dome.high) };

  /** How high the lower edge is over a wheel, and 0 between them. */
  const archOf = (/** @type {number} */ z) => {
    for (const axle of shape.axles) {
      const [reach, off] = [axle.radius + ARCH, z - axle.z];

      if (Math.abs(off) < reach) {
        return axle.radius + Math.sqrt(reach * reach - off * off);
      }
    }

    return 0;
  };
  /** Seen from above, the ends are bows. */
  const bow = (/** @type {number} */ z, /** @type {number} */ x, /** @type {number} */ y) => {
    const wide = Math.min(1.1, (x / 0.9) ** 2);
    const foot = 1 - ease(lines.sill(z), lines.hipHigh(z), y);
    return z + (shape.bows[0] * wide + shape.rakes[0] * foot) * Math.max(0, 1 - (z + half) / 0.95) ** 1.5 - (shape.bows[1] * wide + shape.rakes[1] * foot) * Math.max(0, 1 - (half - z) / 0.75) ** 1.5;
  };
  /** How far in the side is drawn at a spot. */
  const scooped = (/** @type {number} */ z, /** @type {number} */ v) => {
    if (!shape.scoop) {
      return 0;
    }

    const { from, to, deep, low, high } = shape.scoop;
    return deep * ease(from, to, z) * (1 - ease(to, to + 0.07, z)) * ease(low, low + 0.35, v) * (1 - ease(high - 0.4, high, v));
  };

  /** @param {number} z @returns {(readonly [number, number, number])[]} the points of the line across the car there */
  const lineAt = (z) => {
    const edge = lines.edge(z);
    const low = Math.max(lines.sill(z), archOf(bow(z, edge, 0)));
    const hipHigh = lines.hipHigh(z);
    // Beside a wheel the lip stands out a little.
    const over = ease(0.3, 0.6, low);
    return [
      [edge + 0.012 * over, low, 0],
      [mix(lines.waist(z), lines.hip(z) + 0.004, over * 0.6), mix(low, hipHigh, 0.46), 0],
      [lines.hip(z), hipHigh, shape.fold],
      [lines.deck(z), lines.deckHigh(z), 0.25],
      [0, lines.spine(z), 0],
    ];
  };
  // A net goes up one line across before it takes the next.
  let last = NaN;
  /** @type {ReturnType<typeof lineAt>} */
  let line = [];

  /** From the nose, 0, to the tail, 1; from the lower edge, 0, to the middle of the top, 4. @type {Panel} */
  const skin = (t, v) => {
    const z = mix(-half, half, t);

    if (z !== last) {
      line = lineAt(z);
      last = z;
    }

    const [x, y] = across(line, v);
    return [Math.max(0, x - scooped(z, v)), y, bow(z, x, y)];
  };

  /** What closes the skin at an end: from the shoulder, 0, to the middle, 1, and from the top, 0, down, 1. @param {number} end @param {number} low @returns {Panel} */
  const cap = (end, low) => (a, b) => {
    const top = skin(end, mix(HIP, SPINE, a));
    const corner = skin(end, HIP * (1 - b));
    const from = skin(end, HIP);
    const foot = skin(end, 0);
    const straight = [mix(from[0], foot[0], b), mix(from[1], low, b), bow(mix(-half, half, end), mix(from[0], foot[0], b), mix(from[1], low, b))];
    const x = mix(top[0], top[0] * (foot[0] / from[0]), b);
    const flat = [x, mix(top[1], low, b), bow(mix(-half, half, end), x, mix(top[1], low, b))];
    const side = (1 - a) ** 3;
    return [flat[0] + (corner[0] - straight[0]) * side, flat[1] + (corner[1] - straight[1]) * side, flat[2] + (corner[2] - straight[2]) * side];
  };

  return {
    skin,
    archOf,
    nose: cap(0, lines.sill(-half)),
    tail: cap(1, lines.sill(half)),
    /** From its front, 0, to its end, 1; from its foot, 0, to the top, 1. */
    dome: (t, v) => {
      const z = mix(shape.dome.from, shape.dome.to, t);
      const turn = (Math.min(1, Math.max(0, v)) * Math.PI) / 2;
      const [foot, wide] = [glass.foot(z), glass.wide(z)];
      return [
        wide * Math.max(0, Math.cos(turn)) ** shape.dome.square * (1 - 0.1 * Math.sin(turn)),
        mix(foot, glass.high(z), Math.sin(turn) ** 0.92),
        z,
      ];
    },
    stations: (fine) => {
      // The lower edge is where the skin is hardest to follow, so the net is laid for it.
      const reaches = shape.axles.map((axle) => Math.sqrt((axle.radius + ARCH) ** 2 - (axle.radius - 0.2) ** 2));
      /** @type {number[]} */
      const all = [];
      const spans = [-half, shape.axles[0].z - reaches[0], shape.axles[0].z + reaches[0], shape.axles[1].z - reaches[1], shape.axles[1].z + reaches[1], half];

      for (let span = 0; span < 5; span += 1) {
        const [from, to] = [spans[span], spans[span + 1]];
        const over = span % 2 === 1;
        const count = Math.max(2, Math.round((over ? 16 : (to - from) / 0.07) * fine));
        steps(count).slice(span === 0 ? 0 : 1).forEach((at) => all.push(mix(from, to, over ? (1 - Math.cos(at * Math.PI)) / 2 : at)));
      }

      if (shape.scoop && fine > 0.7) {
        const { to } = shape.scoop;
        all.push(...steps(5).map((at) => to + at * 0.07));
        all.sort((a, b) => a - b);
      }

      return all.map((z) => (z + half) / shape.long);
    },
  };
}

/** A line of points on a panel. @param {(readonly [number, number])[]} corners @param {number} each how many steps from one to the next */
const path = (corners, each) => corners.slice(1).flatMap((to, at) => steps(each).slice(at === 0 ? 0 : 1).map((by) => /** @type {const} */ ([mix(corners[at][0], to[0], by), mix(corners[at][1], to[1], by)])));

/**
 * What every car has: the skin, the glass, the wheels in their arches and the floor.
 *
 * @param {Mold} mold @param {Shape} shape @param {ReturnType<typeof panelsOf>} panels @param {number} fine
 */
function hull(mold, shape, { skin, nose, tail, dome, stations, archOf }, fine) {
  const ts = stations(fine);
  const near = fine > 0.7;
  const vs = near ? [0, 0.06, 0.2, 0.45, 0.75, 1, 1.3, 1.6, 1.8, 1.92, 2, 2.08, 2.2, 2.45, 2.75, 3, 3.3, 3.65, 4] : [0, 0.5, 1, 1.6, 2, 2.3, 3, 4];
  mold.sheet(ts, vs, skin, STUFF.paint, { turned: true, middle: true });

  const down = steps(near ? 14 : 5);
  mold.sheet(steps(near ? 18 : 6), down, nose, STUFF.paint, { turned: true, middle: true });
  mold.sheet(steps(near ? 18 : 6), down, tail, STUFF.paint, { middle: true });

  mold.sheet(steps(near ? 40 : 12).map((at) => (1 - Math.cos(at * Math.PI)) / 2), steps(near ? 14 : 6), dome, STUFF.glass, { turned: true, middle: true });

  // The lip of the arches and the sills turns in, and beyond it is dark.
  mold.sheet(ts, [0, 1], (t, w) => { const [x, y, z] = skin(t, 0); return [x - w * 0.05, y, z]; }, STUFF.gap);
  mold.sheet(ts, [0, 1, 2], (t, w) => {
    const [x, y, z] = skin(t, 0);
    return w === 0 ? [x - 0.05, y, z] : [w === 1 && archOf(z) ? 0.5 : w === 1 ? x - 0.12 : 0.5, w === 2 ? 0.14 : y, z];
  }, STUFF.gap);
  mold.sheet([shape.axles[0].z - 0.3, shape.axles[1].z + 0.3], [0, 1], (z, side) => [side * 0.66, 0.15, z], STUFF.gap);

  shape.axles.forEach((axle) => wheel(mold, axle, fine));
}

/** @param {Mold} mold @param {Axle} axle @param {number} fine */
function wheel(mold, { z, radius, wide, out }, fine) {
  const near = fine > 0.7;
  const face = out - 0.012;
  const hub = { x: face, y: radius, z, radius };
  const rim = radius * 0.8;
  const at = /** @type {Point} */ ([face, radius, z]);
  const sides = near ? 40 : 14;
  // The tire: its tread from the inner shoulder to the outer, and the wall down to the rim.
  mold.turn(near
    ? [[-wide, rim], [-wide + 0.005, radius - 0.03], [-wide + 0.03, radius - 0.004], [-wide * 0.5, radius], [-0.032, radius - 0.004], [-0.012, radius - 0.016], [0, radius - 0.036], [0.002, rim + 0.012], [-0.012, rim]]
    : [[-wide, rim], [-wide, radius - 0.02], [-0.02, radius], [0, rim]], at, 'x', sides, STUFF.rubber, { hub });
  // The rim: a bright edge, then a shallow dish that its shader fills with blades.
  mold.turn(near
    ? [[-0.012, rim], [-0.006, rim - 0.012], [-0.03, rim - 0.022], [-0.045, rim * 0.6], [-0.03, rim * 0.25], [-0.012, rim * 0.2], [-0.01, 0.0005]]
    : [[-0.012, rim], [-0.03, 0.0005]], at, 'x', sides, STUFF.rim, { hub });
}

/** @param {Mold} mold @param {Panel} tail @param {number} from @param {number} low @param {number} high @param {number} fine */
const blade = (mold, tail, from, low, high, fine) => mold.inlay(steps(fine > 0.7 ? 24 : 6), [0, 0.5, 1], tail, (p, q) => [mix(from, 1, p), mix(low, high, q)], 0.012, STUFF.tail, { middle: true });

/** The two exhausts, each a pipe with a ring that glows inside its rim. @param {Mold} mold @param {Point} at @param {number} radius @param {number} fine */
function pipes(mold, [x, y, z], radius, fine) {
  const sides = fine > 0.7 ? 28 : 10;
  mold.turn([[-0.16, radius * 1.02], [-0.02, radius * 1.06], [0, radius], [-0.004, radius * 0.9]], [x, y, z], 'z', sides, STUFF.metal);
  mold.turn([[-0.004, radius * 0.9], [0.002, radius * 0.86], [-0.002, radius * 0.79], [-0.012, radius * 0.77]], [x, y, z], 'z', sides, STUFF.ring);
  mold.turn([[-0.012, radius * 0.77], [-0.12, radius * 0.6], [-0.12, 0.0005]], [x, y, z], 'z', sides, STUFF.gap);
}

/** @param {number} fine @returns {Model} */
function racer(fine) {
  const shape = SHAPES.racer;
  const panels = panelsOf(shape);
  const { skin, nose, tail, dome } = panels;
  const mold = new Mold();
  const near = fine > 0.7;
  const at = (/** @type {number} */ z) => (z + shape.long / 2) / shape.long;
  hull(mold, shape, panels, fine);

  // Behind: between two fins of the body all is dark, with the light across it from side to side.
  mold.inlay(steps(near ? 24 : 6), steps(near ? 10 : 2), tail, (p, q) => [mix(0.1 + 0.1 * q, 1, p), mix(0.12, 0.97, q)], 0.006, STUFF.gloss, { middle: true });
  mold.inlay(steps(near ? 20 : 5), steps(near ? 8 : 2), tail, (p, q) => [mix(0.24 + 0.08 * q, 1, p), mix(0.38, 0.92, q)], 0.012, STUFF.grille, { middle: true });
  blade(mold, tail, 0.0, 0.2, 0.27, fine);
  const pipe = /** @type {Point} */ ([0.18, 0.62, 2.215]);
  pipes(mold, pipe, 0.088, fine);

  // The light goes on round the corner, and down along the fins.
  mold.line(path([[1, 1.6], [0.975, 1.62], [0.94, 1.66]], 4), skin, 0.03, 0.006, STUFF.tail, { turned: true });
  mold.line(path([[0.1, 0.27], [0.13, 0.6], [0.2, 0.86]], 5), tail, 0.022, 0.012, STUFF.tail);

  // The diffuser under it, open to the wheels, and its fins.
  const flow = /** @type {Panel} */ ((a, b) => [mix(0.8, 0, a), mix(0.5, 0.13, Math.max(0, b) ** 0.8) - 0.03 * (1 - a) ** 2, mix(2.12 - 0.22 * (1 - a) ** 2, 1.62, b)]);
  mold.sheet(steps(near ? 14 : 3), steps(near ? 8 : 2), flow, STUFF.carbon, { middle: true });
  mold.sheet(steps(near ? 14 : 3), [0, 1], (a, b) => (b === 0 ? tail(a, 1) : flow(a, 0)), STUFF.gap, { middle: true });

  if (near) {
    for (const [a, long] of [[0.9, 0.09], [0.68, 0.075], [0.45, 0.05], [0.22, 0.02]]) {
      mold.plate((u, v) => { const [x, y, z] = flow(a, u * 0.9); return [x, y - v * mix(0.17, 0.03, u), z + long * (1 - u) * v]; }, 0.012, STUFF.carbon, { us: 6, vs: 3 });
    }

    // Behind the lamps of the nose a dark mask, and the mouths under it.
    mold.inlay(steps(20), steps(4), nose, (p, q) => [mix(0, 1, p), mix(0.1, 0.36 - 0.12 * p, q)], 0.004, STUFF.gloss, { turned: true, panelTurned: true, middle: true });
    mold.inlay(steps(14), steps(2), nose, (p, q) => [mix(0.0, 0.62, p), mix(0.17, 0.25 - 0.05 * p, q)], 0.01, STUFF.head, { turned: true, panelTurned: true });
    mold.line(path([[0, 1.8], [0.03, 1.88], [0.1, 2.05], [0.16, 2.3]], 5), skin, 0.02, 0.005, STUFF.head, { turned: true });
    mold.inlay(steps(12), steps(5), nose, (p, q) => [mix(0.1 + 0.04 * q, 0.5 + 0.1 * q, p), mix(0.5, 0.95, q)], 0.005, STUFF.grille, { turned: true, panelTurned: true });
    mold.inlay(steps(10), steps(4), nose, (p, q) => [mix(0.72 + 0.06 * q, 1, p), mix(0.56, 0.97, q)], 0.005, STUFF.grille, { turned: true, panelTurned: true, middle: true });
    // The plate under the nose.
    mold.plate((u, v) => { const [x, , z] = skin(0, 0); const side = Math.abs(1 - u); return [(1 - u) * (x + 0.05), 0.135 + 0.012 * side ** 6, mix(-2.24 + (z + 2.2) * side ** 2.2, -1.75, v)]; }, 0.022, STUFF.carbon, { us: 16, vs: 5 });
    // The blade along the sill, which rises before the rear wheel.
    mold.plate((u, v) => { const [x, , z] = skin(at(mix(-0.9, 0.84, u)), 0); return [mix(x + 0.05 + 0.02 * u, x - 0.12, v), 0.12 + (0.02 * u + 0.1 * u ** 6) * (1 - v), z]; }, 0.024, STUFF.carbon, { us: 16, vs: 4 });

    // The mouth at the end of the channel, and the shut lines.
    mold.inlay(steps(16), steps(16), skin, (p, q) => [at(mix(0.8 + 0.1 * (q - 0.5) ** 2, 0.915 - 0.05 * (2 * q - 1) ** 4, p)), mix(0.4, 1.66, q)], 0.007, STUFF.gap, { turned: true, panelTurned: true });
    // A thread of light runs along the channel into it.
    mold.line(path([[at(-0.3), 1.42], [at(0.1), 1.34], [at(0.5), 1.24], [at(0.8), 1.16]], 7), skin, 0.012, 0.004, STUFF.accent, { turned: true });

    const door = path([[at(-0.68), 2.6], [at(-0.8), 1.9], [at(-0.76), 0.9], [at(-0.64), 0.2], [at(0.2), 0.2], [at(0.36), 0.9], [at(0.44), 1.8], [at(0.34), 2.6]], 6);
    mold.line(door, skin, 0.007, 0.002, STUFF.gap, { turned: true });
    mold.line(path([[at(-2.02), 3.5], [at(-1.55), 3.22], [at(-1.1), 3.3]], 7), skin, 0.007, 0.002, STUFF.gap, { turned: true });

    // Air let out over the front wheels, and out of the nose.
    for (let slit = 0; slit < 4; slit += 1) {
      mold.line(path([[at(-1.5 + slit * 0.075), 2.42], [at(-1.54 + slit * 0.075), 2.86]], 5), skin, 0.026, 0.003, STUFF.gap, { turned: true });
    }

    mold.inlay(steps(6), steps(4), skin, (p, q) => [at(mix(-1.9 + 0.1 * p, -1.72 + 0.1 * p, q)), mix(3.5, 3.94, p)], 0.003, STUFF.grille, { panelTurned: true });

    // Posts of the glass, and slats over the engine.
    mold.line(path([[0.03, 0.06], [0.16, 0.3], [0.32, 0.56], [0.48, 0.66], [0.66, 0.68], [0.82, 0.68], [0.97, 0.7]], 7), dome, 0.026, 0.003, STUFF.paint, { turned: true });

    for (let slat = 0; slat < 6; slat += 1) {
      mold.line(path([[0.69 + slat * 0.045, 0.71], [0.7 + slat * 0.045, 0.85], [0.705 + slat * 0.045, 0.999]], 4), dome, 0.034, 0.014, STUFF.carbon, { turned: true });
    }

    // Eyes on stalks in place of mirrors.
    mold.plate((u, v) => [mix(0.72, 0.985, u), mix(0.83, 0.88, u), mix(-0.62, -0.54, v) + 0.05 * u], 0.012, STUFF.carbon, { us: 4, vs: 3 });
    mold.plate((u, v) => [mix(0.965, 0.985, v) + 0.01 * u, mix(0.868, 0.9, u) + 0.01 * v, mix(-0.6, -0.4, v) - 0.03 * u], 0.034, STUFF.gloss, { us: 4, vs: 8 });
  }

  // The wing, its tips drawn down and back.
  mold.plate((u, v) => { const side = Math.abs(1 - u); return [(1 - u) * 0.88, 1.075 - 0.1 * side ** 5 + 0.04 * v ** 2, mix(1.93, 2.17, v) - 0.06 * side ** 2 + 0.03 * side ** 6]; }, 0.024, STUFF.carbon, { us: near ? 18 : 4, vs: near ? 6 : 2 });
  mold.plate((u, v) => [mix(0.5, 0.46, u), mix(0.87, 1.075, u), mix(1.84 + 0.12 * u, 2 + 0.1 * u, v)], 0.013, STUFF.carbon, { us: 4, vs: 3 });
  const moved = mold.fit(shape.long);
  return { geometry: mold.cast(), pipe: moved(pipe) };
}

/**
 * What the traffic has in common: shut lines, posts, a skirt and a lamp to each corner of the nose.
 *
 * @param {Mold} mold @param {Shape} shape @param {ReturnType<typeof panelsOf>} panels
 * @param {{ doors: readonly number[], posts: readonly (readonly [number, number])[], top: number }} plan where the doors end; the posts by where on the glass each begins and ends; how high the roof begins
 */
function fittings(mold, shape, { skin, dome }, { doors, posts, top }) {
  const at = (/** @type {number} */ z) => (z + shape.long / 2) / shape.long;

  for (const z of doors) {
    mold.line(path([[at(z - 0.02), 2.7], [at(z - 0.03), 2], [at(z), 1], [at(z), 0.16]], 6), skin, 0.008, 0.002, STUFF.gap, { turned: true });
  }

  mold.line(path([[at(doors[0]), 0.16], [at(doors[doors.length - 1]), 0.16]], 12), skin, 0.008, 0.002, STUFF.gap, { turned: true });
  // Handles that lie flush, lit from within.
  doors.slice(1).forEach((z) => mold.line(path([[at(z - 0.3), 1.72], [at(z - 0.1), 1.72]], 3), skin, 0.022, 0.003, STUFF.gloss, { turned: true }));

  for (const [low, high] of posts) {
    mold.line(path([[low, 0.02], [mix(low, high, 0.6), top * 0.6], [high, top + 0.02]], 5), dome, 0.05, 0.004, STUFF.paint, { turned: true });
  }

  mold.plate((u, v) => { const [x, y, z] = skin(at(mix(shape.axles[0].z + 0.46, shape.axles[1].z - 0.46, u)), 0); return [mix(x + 0.02, x - 0.12, v), y - 0.035, z]; }, 0.03, STUFF.carbon, { us: 8, vs: 3 });
}

/** @param {number} fine @returns {Model} */
function fastback(fine) {
  const shape = SHAPES.fastback;
  const panels = panelsOf(shape);
  const { skin, nose, tail, dome } = panels;
  const mold = new Mold();
  const near = fine > 0.7;
  hull(mold, shape, panels, fine);

  // The light lies in a dark band under the lip; the foot of the tail is dark too.
  mold.inlay(steps(near ? 24 : 6), steps(near ? 6 : 1), tail, (p, q) => [mix(0, 1, p), mix(0.1, 0.36, q)], 0.005, STUFF.gloss, { middle: true });
  mold.inlay(steps(near ? 20 : 5), steps(near ? 6 : 1), tail, (p, q) => [mix(0.12 - 0.08 * q, 1, p), mix(0.7, 0.99, q)], 0.006, STUFF.carbon, { middle: true });
  blade(mold, tail, 0, 0.2, 0.255, fine);
  const pipe = /** @type {Point} */ ([0.56, 0.36, 2.2]);
  pipes(mold, pipe, 0.05, fine);

  // The roof is glass between two rails.
  mold.line(path([[0.12, 0.3], [0.3, 0.56], [0.5, 0.6], [0.8, 0.58], [0.98, 0.5]], near ? 8 : 2), dome, 0.055, 0.004, STUFF.paint, { turned: true });

  if (near) {
    mold.line(path([[1, 1.66], [0.97, 1.68], [0.93, 1.72]], 4), skin, 0.03, 0.005, STUFF.tail, { turned: true });
    fittings(mold, shape, panels, { doors: [-0.92, 0.12, 1.04], posts: [[0.44, 0.45], [0.72, 0.68]], top: 0.58 });
    mold.inlay(steps(20), steps(3), nose, (p, q) => [mix(0, 1, p), mix(0.12, 0.24, q)], 0.004, STUFF.gloss, { turned: true, panelTurned: true, middle: true });
    mold.inlay(steps(20), steps(2), nose, (p, q) => [mix(0, 1, p), mix(0.15, 0.185 + 0.03 * (1 - p) ** 4, q)], 0.009, STUFF.head, { turned: true, panelTurned: true, middle: true });
    mold.inlay(steps(16), steps(4), nose, (p, q) => [mix(0.12, 1, p), mix(0.68, 0.96, q)], 0.005, STUFF.grille, { turned: true, panelTurned: true, middle: true });
    mold.line(path([[0.03, 3.2], [0.18, 3.05], [0.28, 3.15]], 6), skin, 0.008, 0.002, STUFF.gap, { turned: true });
    mold.plate((u, v) => [mix(0.8, 0.98, u), mix(0.96, 1.0, u), mix(-0.72, -0.62, v)], 0.014, STUFF.gloss, { us: 3, vs: 3 });
    mold.plate((u, v) => [mix(0.96, 0.975, v), mix(0.975, 1.03, u), mix(-0.72, -0.54, v)], 0.03, STUFF.gloss, { us: 4, vs: 5 });
  }

  // The lip.
  mold.plate((u, v) => { const [x, y, z] = tail(u, 0); return [x * 0.96, y + 0.012 + 0.03 * v, z - 0.16 + 0.19 * v]; }, 0.022, STUFF.gloss, { us: near ? 16 : 4, vs: near ? 4 : 2 });
  const moved = mold.fit(shape.long);
  return { geometry: mold.cast(), pipe: moved(pipe) };
}

/** @param {number} fine @returns {Model} */
function pod(fine) {
  const shape = SHAPES.pod;
  const panels = panelsOf(shape);
  const { skin, nose, tail, dome } = panels;
  const mold = new Mold();
  const near = fine > 0.7;
  hull(mold, shape, panels, fine);

  // A roof of the body's color that floats on the glass.
  mold.inlay(steps(near ? 22 : 6), steps(near ? 6 : 2), dome, (p, q) => [mix(0.4 - 0.1 * q, 0.93 + 0.02 * q, p), mix(0.7, 1, q)], 0.01, STUFF.paint, { turned: true, panelTurned: true, middle: true });

  // The lamps stand at the corners, joined by a thread of light.
  mold.inlay(steps(near ? 20 : 5), steps(near ? 6 : 1), tail, (p, q) => [mix(0, 1, p), mix(0.06, 0.3, q)], 0.005, STUFF.gloss, { middle: true });
  blade(mold, tail, 0, 0.16, 0.185, fine);
  mold.inlay(steps(4), steps(near ? 10 : 2), tail, (p, q) => [mix(0.03, 0.15, p), mix(0.12, 0.62, q)], 0.014, STUFF.tail);
  mold.inlay(steps(near ? 18 : 5), steps(near ? 5 : 1), tail, (p, q) => [mix(0.1 - 0.06 * q, 1, p), mix(0.76, 0.99, q)], 0.006, STUFF.carbon, { middle: true });
  const pipe = /** @type {Point} */ ([0.5, 0.42, 2.1]);
  pipes(mold, pipe, 0.045, fine);

  if (near) {
    fittings(mold, shape, panels, { doors: [-0.86, 0.14, 1.02], posts: [[0.32, 0.36], [0.6, 0.58], [0.86, 0.8]], top: 0.7 });
    mold.inlay(steps(20), steps(4), nose, (p, q) => [mix(0, 1, p), mix(0.1, 0.34 - 0.08 * p, q)], 0.004, STUFF.gloss, { turned: true, panelTurned: true, middle: true });
    mold.inlay(steps(8), steps(6), nose, (p, q) => { const turn = q * Math.PI * 2; return [0.12 + (0.075 - 0.03 * (p > 0.5 ? 1 : 0)) * Math.cos(turn), 0.22 + (0.09 - 0.035 * (p > 0.5 ? 1 : 0)) * Math.sin(turn)]; }, 0.01, STUFF.head, { panelTurned: true });
    mold.inlay(steps(20), [0, 1], nose, (p, q) => [mix(0.2, 1, p), mix(0.16, 0.185, q)], 0.008, STUFF.head, { turned: true, panelTurned: true, middle: true });
    mold.inlay(steps(16), steps(4), nose, (p, q) => [mix(0.1, 1, p), mix(0.7, 0.96, q)], 0.005, STUFF.grille, { turned: true, panelTurned: true, middle: true });
    mold.plate((u, v) => [mix(0.84, 0.985, u), mix(1.04, 1.07, u), mix(-0.84, -0.74, v)], 0.014, STUFF.gloss, { us: 3, vs: 3 });
    mold.plate((u, v) => [mix(0.965, 0.98, v), mix(1.03, 1.12, u), mix(-0.84, -0.68, v)], 0.035, STUFF.gloss, { us: 4, vs: 5 });
    // Cladding round the wheels and along the sill.
    mold.line(steps(80).map((t) => /** @type {const} */ ([mix(0.02, 0.98, t), 0.1])), skin, 0.05, 0.006, STUFF.carbon, { turned: true });
  }

  // A lip over the rear window.
  mold.plate((u, v) => { const side = 1 - u; return [side * 0.68, 1.555 - 0.05 * side ** 2 - 0.02 * v, mix(1.3, 1.86, v) - 0.1 * side ** 2]; }, 0.03, STUFF.paint, { us: near ? 14 : 4, vs: near ? 5 : 2 });
  const moved = mold.fit(shape.long);
  return { geometry: mold.cast(), pipe: moved(pipe) };
}

/** @param {number} fine @returns {Model} */
function shuttle(fine) {
  const shape = SHAPES.shuttle;
  const panels = panelsOf(shape);
  const { nose, tail, dome } = panels;
  const mold = new Mold();
  const near = fine > 0.7;
  hull(mold, shape, panels, fine);

  // All that is not a window is painted: the roof, and the posts from it down.
  mold.inlay(steps(near ? 26 : 6), steps(near ? 7 : 2), dome, (p, q) => [mix(0.24 - 0.04 * q, 1, p), mix(0.6, 1, q)], 0.012, STUFF.paint, { turned: true, panelTurned: true, middle: true });

  for (const [from, to] of [[0.27, 0.3], [0.55, 0.575], [0.86, 1]]) {
    mold.inlay(steps(near ? 4 : 1), steps(near ? 8 : 2), dome, (p, q) => [mix(from, to, p), mix(0, 0.62, q)], 0.012, STUFF.paint, { turned: true, panelTurned: true });
  }

  // The rear window, in a frame of the body's color.
  const back = /** @type {Panel} */ ((p, q) => { const [x, y, z] = dome(1, p); return [x * (1 - q), y, z + 0.05 * q * (2 - q)]; });
  mold.sheet(steps(near ? 14 : 6), steps(near ? 6 : 2), back, STUFF.paint, { middle: true });
  mold.inlay(steps(near ? 12 : 4), steps(near ? 6 : 2), back, (p, q) => [mix(0.12, 0.8, p), mix(0.12, 1, q)], 0.008, STUFF.glass, { middle: true });

  // Two pillars of light behind and a line between them.
  mold.inlay(steps(near ? 20 : 5), steps(near ? 6 : 1), tail, (p, q) => [mix(0, 1, p), mix(0.04, 0.4, q)], 0.005, STUFF.gloss, { middle: true });
  blade(mold, tail, 0, 0.1, 0.13, fine);
  mold.inlay(steps(4), steps(near ? 10 : 2), tail, (p, q) => [mix(0.05, 0.16, p), mix(0.08, 0.7, q)], 0.014, STUFF.tail);
  mold.inlay(steps(near ? 16 : 4), steps(near ? 4 : 1), tail, (p, q) => [mix(0.06, 1, p), mix(0.78, 0.99, q)], 0.006, STUFF.carbon, { middle: true });
  mold.plate((u, v) => { const side = 1 - u; return [side * 0.8, 2.13 - 0.04 * side ** 2, mix(2.5, 2.84, v) - 0.06 * side ** 2]; }, 0.04, STUFF.paint, { us: near ? 12 : 3, vs: near ? 5 : 2 });
  mold.plate((u, v) => { const side = 1 - u; return [side * 0.42, mix(2.075, 2.095, v), 2.825 - 0.05 * side ** 2]; }, 0.012, STUFF.tail, { us: near ? 8 : 2, vs: 2 });
  const pipe = /** @type {Point} */ ([0.55, 0.4, 2.84]);
  pipes(mold, pipe, 0.05, fine);

  if (near) {
    fittings(mold, shape, panels, { doors: [-1.32, -0.3, 0.98], posts: [], top: 0.6 });
    mold.inlay(steps(20), steps(4), nose, (p, q) => [mix(0, 1, p), mix(0.06, 0.3, q)], 0.004, STUFF.gloss, { turned: true, panelTurned: true, middle: true });
    mold.inlay(steps(20), steps(2), nose, (p, q) => [mix(0, 1, p), mix(0.1, 0.135 + 0.07 * (1 - p) ** 6, q)], 0.009, STUFF.head, { turned: true, panelTurned: true, middle: true });
    mold.inlay(steps(16), steps(4), nose, (p, q) => [mix(0.1, 1, p), mix(0.74, 0.96, q)], 0.005, STUFF.grille, { turned: true, panelTurned: true, middle: true });
    mold.plate((u, v) => [mix(0.96, 1.1, u), mix(1.2, 1.24, u), mix(-1.86, -1.76, v)], 0.014, STUFF.gloss, { us: 3, vs: 3 });
    mold.plate((u, v) => [mix(1.08, 1.095, v), mix(1.18, 1.36, u), mix(-1.88, -1.74, v)], 0.04, STUFF.gloss, { us: 4, vs: 5 });
  }

  const moved = mold.fit(shape.long);
  return { geometry: mold.cast(), pipe: moved(pipe) };
}

const MAKERS = Object.freeze({ racer, fastback, pod, shuttle });

/** @type {Map<string, Model>} what has been made stays: it takes a while */
const made = new Map();

/** @param {ModelName} name @param {boolean} [near] or else as it is seen from far off @returns {Model} */
export function modelOf(name, near = true) {
  const key = `${name} ${near}`;
  const model = made.get(key) ?? MAKERS[name](near ? (name === 'racer' ? 1 : 0.72) : 0.4);
  made.set(key, model);
  return model;
}
