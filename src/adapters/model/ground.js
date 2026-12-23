import { add, mix, paint } from './backdrop.js';
import { ease, grain } from './noise.js';

/**
 * What the floors of the Abyss game are laid with: the worn carpet of an arcade that was buried
 * with its lights on, plates over a tangle of cables, the frozen marble of a vault, and the red
 * carpet before a throne. Each is one stretch that meets itself at every edge, painted once and
 * laid end to end. All of it is darker than anything that walks on it.
 *
 * @import { FloorLook } from '../../domain/types.js'
 * @import { Light } from './backdrop.js'
 * @import { Picture } from './render.js'
 */

/** How long and wide a stretch is, in board units. */
export const GROUND_SPAN = 480;
/** A stretch is painted in this many strips, so that nothing else waits long for its turn. */
export const GROUND_STRIPS = 6;

/** @param {number} side how many pixels a stretch is wide @param {number} strip @returns {number} the row it begins at */
export const stripTop = (side, strip) => Math.round((side * strip) / GROUND_STRIPS);

/** @param {number} value @param {number} by */
const wrap = (value, by) => ((value % by) + by) % by;

/** The corners of every grid of noise used so far: each is asked for at every pixel. */
/** @type {Map<number, Float64Array>} */
const GRIDS = new Map();

/** @param {number} cells @param {number} salt @returns {Float64Array} */
function gridOf(cells, salt) {
  const key = cells * 1000 + salt;
  let grid = GRIDS.get(key);

  if (!grid) {
    grid = Float64Array.from({ length: cells * cells }, (_, index) => grain((index % cells) + salt * 131, Math.floor(index / cells) + salt * 57));
    GRIDS.set(key, grid);
  }

  return grid;
}

/**
 * Smooth noise that meets itself after so many of its cells.
 *
 * @param {number} x
 * @param {number} y
 * @param {number} cells
 * @param {number} salt
 */
function woven(x, y, cells, salt) {
  const grid = gridOf(cells, salt);
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - left, y - top];
  const [sx, sy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
  const [x0, x1] = [wrap(left, cells), wrap(left + 1, cells)];
  const [y0, y1] = [wrap(top, cells) * cells, wrap(top + 1, cells) * cells];
  const upper = grid[y0 + x0] + (grid[y0 + x1] - grid[y0 + x0]) * sx;
  const lower = grid[y1 + x0] + (grid[y1 + x1] - grid[y1 + x0]) * sx;
  return upper + (lower - upper) * sy;
}

/**
 * Noise on noise that meets itself at the edges of the stretch.
 *
 * @param {number} x board units
 * @param {number} y
 * @param {number} cells how many of the widest cells there are to a stretch
 * @param {number} salt
 * @param {number} [octaves]
 */
function cloth(x, y, cells, salt, octaves = 4) {
  let [sum, share, total, count] = [0, 0.5, 0, cells];

  for (let octave = 0; octave < octaves; octave += 1) {
    sum += woven((x / GROUND_SPAN) * count, (y / GROUND_SPAN) * count, count, salt + octave) * share;
    total += share;
    share *= 0.5;
    count *= 2;
  }

  return sum / total;
}

/**
 * How far a spot is from a segment.
 *
 * @param {number} x
 * @param {number} y
 * @param {readonly [number, number, number, number]} segment
 */
function apart(x, y, [ax, ay, bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * along, y - ay - dy * along);
}

/** The colors of the carpet under a black light. */
/** @type {readonly Light[]} */
const DYES = Object.freeze([[0.62, 0.07, 0.4], [0.05, 0.42, 0.5], [0.6, 0.32, 0.03], [0.26, 0.12, 0.62], [0.16, 0.5, 0.12]]);

/** How wide a motif's part of the carpet is, and how many there are to a stretch. */
const MOTIF = 80;
const MOTIFS = GROUND_SPAN / MOTIF;

/**
 * What lies in each part of the carpet: a motif, how it is turned and dyed, and three bits of
 * confetti.
 */
const CARPET = Object.freeze(Array.from({ length: MOTIFS * MOTIFS }, (_, index) => {
  const [kx, ky] = [index % MOTIFS, Math.floor(index / MOTIFS)];
  /** @param {number} salt */
  const pick = (salt) => grain(kx * 7 + salt * 31 + 3, ky * 13 + salt * 17 + 5);
  const dye = Math.floor(pick(6) * DYES.length);
  return {
    cos: Math.cos(pick(1) * Math.PI * 2),
    sin: Math.sin(pick(1) * Math.PI * 2),
    x: 0.5 + (pick(2) - 0.5) * 0.5,
    y: 0.5 + (pick(3) - 0.5) * 0.5,
    shape: Math.floor(pick(4) * 5),
    size: 15 + pick(5) * 13,
    dye: DYES[dye],
    bits: [0, 1, 2].map((bit) => ({ x: pick(10 + bit), y: pick(20 + bit), dye: DYES[(dye + bit + 1) % DYES.length] })),
  };
}));

/**
 * The arcade's carpet: squiggles, rings, triangles and confetti, worn through to the concrete
 * where everybody walked.
 *
 * @param {number} x
 * @param {number} y
 * @param {Light} color
 */
function tokens(x, y, color) {
  const weave = 0.8 + 0.2 * Math.sin(x * 2.1) * Math.sin(y * 2.1) + 0.24 * (grain(Math.floor(x * 1.4), Math.floor(y * 1.4)) - 0.5);
  color[0] = 0.012 * weave;
  color[1] = 0.011 * weave;
  color[2] = 0.034 * weave;
  const cell = MOTIF;

  for (let row = -1; row <= 1; row += 1) {
    for (let column = -1; column <= 1; column += 1) {
      const [cx, cy] = [Math.floor(x / cell) + column, Math.floor(y / cell) + row];
      const { cos, sin, shape, size, dye, bits, ...at } = CARPET[wrap(cy, MOTIFS) * MOTIFS + wrap(cx, MOTIFS)];
      const [ox, oy] = [x - (cx + at.x) * cell, y - (cy + at.y) * cell];
      const [u, v] = [ox * cos + oy * sin, oy * cos - ox * sin];
      let from = Infinity;

      if (ox * ox + oy * oy > 3900) {
        // Too far to be touched by it or its light.
      } else if (shape === 0) {
        from = Math.abs(u) < size * 1.7 ? Math.abs(v - Math.sin(u * 0.26) * 6.4) - 2.3 : Infinity;
      } else if (shape === 1) {
        from = Math.abs(Math.hypot(u, v) - size * 0.72) - 2;
      } else if (shape === 2) {
        const [a, b, c] = [[-size, -size * 0.6], [size, -size * 0.6], [0, size]];
        from = Math.min(apart(u, v, [a[0], a[1], b[0], b[1]]), apart(u, v, [b[0], b[1], c[0], c[1]]), apart(u, v, [c[0], c[1], a[0], a[1]])) - 1.8;
      } else if (shape === 3) {
        from = Math.abs(u) < size * 1.3 ? Math.abs(v - (Math.abs(wrap(u, 14) - 7) - 3.5) * 1.5) - 2.2 : Infinity;
      } else {
        // A planet, with its ring.
        from = Math.min(Math.hypot(u, v) - size * 0.36, Math.abs(Math.hypot(u, v * 3) - size * 0.86) - 2.4);
      }


      if (from < 12) {
        mix(color, [dye[0] * 0.34 * weave, dye[1] * 0.34 * weave, dye[2] * 0.34 * weave], ease(1, -0.6, from));
        add(color, dye, 0.035 * ease(12, 0, Math.max(0, from)));
      }

      // Confetti round it.
      for (const bit of bits) {
        const far = Math.hypot(x - (cx + bit.x) * cell, y - (cy + bit.y) * cell);

        if (far < 2.6) {
          mix(color, [bit.dye[0] * 0.3, bit.dye[1] * 0.3, bit.dye[2] * 0.3], ease(2.6, 1.8, far));
        }
      }
    }
  }

  // Dust, and holes down to the concrete.
  const worn = cloth(x, y, 4, 3, 5);
  const bare = ease(0.6, 0.65, worn);
  const grit = 0.62 + 0.75 * cloth(x, y, 24, 9, 3);
  const slab = 0.026 * grit * (0.8 + 0.4 * grain(Math.floor(x), Math.floor(y)));
  mix(color, [slab * 1.05, slab, slab * 1.14], bare * 0.94);
  mix(color, [0.03, 0.02, 0.03], ease(0.565, 0.6, worn) * (1 - bare) * 0.8);
  mix(color, [0.02, 0.02, 0.034], ease(0.4, 0.66, cloth(x, y, 6, 21)) * 0.55);
}

/** @param {number} x @param {number} y @param {Light} color */
function roots(x, y, color) {
  // Plates, bolted down, a grating in some of them.
  const cell = 96;
  const [column, row] = [Math.floor(x / cell), Math.floor(y / cell)];
  const count = GROUND_SPAN / cell;
  const [kx, ky] = [wrap(column, count), wrap(row, count)];
  const [u, v] = [x - column * cell, y - row * cell];
  const edge = Math.min(u, v, cell - u, cell - v);
  const kind = grain(kx * 11 + 2, ky * 7 + 4);
  const stain = cloth(x, y, 5, 40, 5);
  const brushed = 0.82 + 0.26 * grain(Math.floor(x * 0.4 + 90), Math.floor(y * 2.2)) + (kind - 0.5) * 0.5;
  let tone = 0.03 * brushed * (0.55 + stain * 0.85);

  if (kind > 0.62 && edge > 10) {
    // Down through the grating there is a glow.
    const bar = Math.min(wrap(u, 9), 9 - wrap(u, 9));
    const open = ease(1.5, 2.2, bar);
    const deep = cloth(x, y, 8, 60, 3);
    mix(color, [tone * 0.9, tone * 1.05, tone * 1.1], 1);
    mix(color, [0.001, 0.014 + 0.075 * deep ** 3, 0.012 + 0.05 * deep ** 3], open);
    return;
  }

  // Treads.
  const [a, b] = [wrap(u + v, 14) - 7, wrap(u - v, 14) - 7];
  const tread = kind < 0.4 && edge > 9 ? Math.max(ease(1.5, 0.7, Math.abs(a)) * ease(4.6, 3.6, Math.abs(b)), 0) : 0;
  tone *= 1 + tread * 0.9;
  tone *= edge < 1.1 ? 0.16 : edge < 2.6 ? 1.6 : 1;
  const bolt = Math.hypot(Math.min(u, cell - u) - 7.4, Math.min(v, cell - v) - 7.4);
  tone *= bolt < 2.4 ? 1.9 : bolt < 3.4 ? 0.4 : 1;
  color[0] = tone * 0.84;
  color[1] = tone * 1.04;
  color[2] = tone * 1.1;
  // Rust, moss, and water lying in the low spots.
  mix(color, [0.05, 0.02, 0.008], ease(0.57, 0.72, cloth(x, y, 7, 70, 5)) * 0.7);
  mix(color, [0.006, 0.05, 0.028], ease(0.6, 0.76, cloth(x, y, 6, 90, 5)) * 0.8);
  mix(color, [0.006, 0.016, 0.02], ease(0.4, 0.33, stain) * 0.85);
  add(color, [0.02, 0.16, 0.13], ease(0.345, 0.32, stain) * ease(0.29, 0.325, stain) * 0.4);
}

/** @param {number} x @param {number} y @param {Light} color */
function vault(x, y, color) {
  // Marble, dark and light by turns, gold in its joints, frost over it.
  const cell = 80;
  const count = GROUND_SPAN / cell;
  const [column, row] = [Math.floor(x / cell), Math.floor(y / cell)];
  const [kx, ky] = [wrap(column, count), wrap(row, count)];
  const [u, v] = [x - column * cell, y - row * cell];
  const edge = Math.min(u, v, cell - u, cell - v);
  const bend = cloth(x, y, 5, 7 + kx + ky * 3, 5);
  const vein = Math.abs(cloth(x + bend * 60, y - bend * 40, 6, 17, 5) - 0.5);
  const light = (kx + ky) % 2 === 0 ? 1 : 0.46;
  const tone = (0.018 + 0.03 * bend) * light;
  color[0] = tone * 0.62;
  color[1] = tone * 0.9;
  color[2] = tone * 1.5;
  mix(color, [0.09, 0.13, 0.2], ease(0.022, 0.002, vein) * 0.6);

  // Gold in the joints, and a coin set into some of the slabs.
  const from = Math.hypot(u - cell / 2, v - cell / 2);
  const set = grain(kx * 5 + 9, ky * 3 + 2) > 0.72;
  const gold = Math.max(ease(1.5, 0.9, edge), set ? Math.max(ease(1.3, 0.6, Math.abs(from - 24)), ease(1, 0.4, Math.abs(from - 19)), ease(1.6, 0.8, Math.abs(u - cell / 2)) * ease(12, 11, Math.abs(v - cell / 2))) : 0);
  mix(color, [0.19, 0.115, 0.03], gold * (0.35 + 0.65 * cloth(x, y, 12, 33, 3)));

  const ice = ease(0.52, 0.72, cloth(x, y, 5, 51, 6));
  const crack = Math.abs(cloth(x, y, 9, 77, 4) - 0.5);
  mix(color, [0.05, 0.092, 0.14], ice * 0.75);
  mix(color, [0.16, 0.26, 0.36], ice * ease(0.016, 0.002, crack) * 0.7);
}

/** @param {number} x @param {number} y @param {Light} color */
function seat(x, y, color) {
  // Red damask, woven with crowns that are also locks.
  const weave = 0.78 + 0.3 * grain(Math.floor(x * 1.2), Math.floor(y * 1.2));
  const cell = 120;
  const row = Math.floor(y / (cell / 2));
  const shift = wrap(row, 2) * (cell / 2);
  const [u, v] = [wrap(x + shift, cell) - cell / 2, wrap(y, cell / 2) - cell / 4];
  const lozenge = Math.abs(u) / (cell / 2) + Math.abs(v) / (cell / 4);
  color[0] = 0.052 * weave;
  color[1] = 0.005 * weave;
  color[2] = 0.014 * weave;
  const figure = Math.max(
    ease(0.05, 0.02, Math.abs(lozenge - 0.94)),
    ease(1.2, 0.4, Math.abs(Math.hypot(u, v + 1) - 8)),
    Math.abs(u) < 13 && v > 6 && v < 14 ? ease(1, 0.2, Math.abs(v - 9 - Math.abs(wrap(u, 9) - 4.5) * 0.8)) : 0,
  );
  mix(color, [0.17, 0.05, 0.02], figure * 0.7 * weave);
  mix(color, [0.012, 0.004, 0.008], ease(0.52, 0.7, cloth(x, y, 4, 14, 5)) * 0.8);
  // Ash, and embers in it.
  const ash = cloth(x, y, 7, 28, 5);
  mix(color, [0.022, 0.018, 0.022], ease(0.55, 0.68, ash) * 0.8);
  add(color, [0.9, 0.16, 0.02], ease(0.012, 0.001, Math.abs(cloth(x, y, 6, 66, 5) - 0.5)) * ease(0.5, 0.62, ash) * 0.2);
}

const LOOKS = Object.freeze({ tokens, roots, vault, seat });
/** How bright each is. */
const EXPOSURE = Object.freeze({ tokens: 1.5, roots: 1.5, vault: 1.5, seat: 1.35 });

/**
 * @param {FloorLook} look
 * @param {number} scale pixels to a board unit
 * @param {number} [strip] one of its strips, from the top; the whole of it without
 * @returns {Picture}
 */
export function paintGround(look, scale, strip) {
  const side = Math.round(GROUND_SPAN * scale);
  const [top, bottom] = strip === undefined ? [0, side] : [stripTop(side, strip), stripTop(side, strip + 1)];
  const spot = LOOKS[look];
  const exposure = EXPOSURE[look];

  return paint(side, bottom - top, (px, py, color) => {
    spot((px / side) * GROUND_SPAN, ((py + top) / side) * GROUND_SPAN, color);
    color[0] *= exposure;
    color[1] *= exposure;
    color[2] *= exposure;
    return 1;
  });
}
