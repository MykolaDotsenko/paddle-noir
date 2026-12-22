/**
 * Numbers that look random and are always the same for the same place: what grains metal,
 * breaks up rock and shapes clouds in the pictures of the Warp and Nova games.
 */

/** @param {number} a @param {number} b @returns {number} 0 to 1, always the same for the same two */
export function grain(a, b) {
  let mixed = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}

/** @param {number} x @param {number} y @returns {number} 0 to 1, smooth between whole numbers */
export function noise(x, y) {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const fx = x - left;
  const fy = y - top;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const upper = grain(left, top) + (grain(left + 1, top) - grain(left, top)) * sx;
  const lower = grain(left, top + 1) + (grain(left + 1, top + 1) - grain(left, top + 1)) * sx;
  return upper + (lower - upper) * sy;
}

/**
 * Noise on noise, each octave finer and fainter: clouds, rock, ridges.
 *
 * @param {number} x
 * @param {number} y
 * @param {number} [octaves]
 * @returns {number} 0 to 1, mostly near a half
 */
export function fbm(x, y, octaves = 5) {
  let sum = 0;
  let share = 0.5;
  let total = 0;
  let [px, py] = [x, y];

  for (let octave = 0; octave < octaves; octave += 1) {
    sum += noise(px, py) * share;
    total += share;
    share *= 0.5;
    // Turned a little each time, so the grid it is built on never shows.
    [px, py] = [px * 1.6 - py * 1.2 + 17.3, px * 1.2 + py * 1.6 - 9.1];
  }

  return sum / total;
}

/** @param {number} from @param {number} to @param {number} value @returns {number} 0 at `from`, 1 at `to`, eased */
export function ease(from, to, value) {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

/** @param {number} value 0 to 255 @returns {number} how much light that is */
export const linear = (value) => (value / 255) ** 2.2;
