import { paint } from './backdrop.js';
import { ease, fbm } from './noise.js';

/**
 * A fireball, from the flash it starts with to the smoke it leaves, frame by frame on one sheet:
 * billows that swell and turn over, white-hot inside, that cool from their edges in.
 *
 * @import { Picture } from './render.js'
 */

/** The frames of the sheet, in rows of this many. */
export const BLAST_COLUMNS = 6;
export const BLAST_FRAMES = 24;
/** Each frame is this many board units a side, as it is painted. */
export const BLAST_CELL = 84;

/** What it is as it cools, from the hottest: its light, and how much of it there is to see. */
const HEAT = Object.freeze([
  Object.freeze([0.05, 0.045, 0.05]),
  Object.freeze([0.16, 0.06, 0.04]),
  Object.freeze([0.75, 0.14, 0.03]),
  Object.freeze([1.25, 0.46, 0.07]),
  Object.freeze([1.35, 0.95, 0.38]),
  Object.freeze([1.4, 1.28, 0.95]),
]);

/**
 * @param {number} seed another fireball for each
 * @param {number} scale pixels to a board unit
 * @returns {Picture}
 */
export function paintBlast(seed, scale) {
  const cell = Math.round(BLAST_CELL * scale);
  const rows = Math.ceil(BLAST_FRAMES / BLAST_COLUMNS);

  return paint(cell * BLAST_COLUMNS, cell * rows, (px, py, color) => {
    const frame = Math.floor(py / cell) * BLAST_COLUMNS + Math.floor(px / cell);
    const age = (frame + 0.5) / BLAST_FRAMES;
    const x = ((px % cell) / cell) * 2 - 1;
    const y = ((py % cell) / cell) * 2 - 1;
    const from = Math.hypot(x, y);
    // It swells fast, then hangs.
    const reach = 0.92 * (1 - (1 - age) ** 3.4) + 0.06;

    if (from > Math.min(0.99, reach + 0.12)) {
      return 0;
    }

    // Billows, carried outward as it swells and rolling over as they go.
    const grown = 0.5 + reach * 1.1;
    const [u, v] = [(x / grown) * 2.6 + seed * 9.1, (y / grown) * 2.6 + seed * 4.7];
    const roll = fbm(u * 0.8 + 3, v * 0.8 - age * 1.1, 3) * 1.7;
    const billow = fbm(u * 1.5 + roll, v * 1.5 + roll - age * 1.4, 5);
    const depth = ease(reach + 0.1, reach * 0.2, from + (billow - 0.5) * 0.85);
    // Late on it comes apart: holes open between the billows.
    const torn = ease(0.3, 1, age) * 0.62;
    const body = ease(torn, torn + 0.26, depth * (0.55 + billow * 0.9));

    if (body <= 0.01) {
      return 0;
    }

    const heat = Math.min(0.999, Math.max(0, depth * (1.5 - age * 1.75) + (billow - 0.5) * 1.5 * (0.4 + age) - age * 0.12 + 0.16)) * (HEAT.length - 1);
    const step = Math.floor(heat);
    const share = heat - step;

    for (let channel = 0; channel < 3; channel += 1) {
      color[channel] = HEAT[step][channel] + (HEAT[step + 1][channel] - HEAT[step][channel]) * share;
    }

    // What is burning is thick to see; what has cooled thins out to nothing.
    return body * ease(1.02, 0.55, age) * (0.45 + 0.55 * Math.min(1, heat / 1.6));
  });
}
