import { paint } from './backdrop.js';
import { ease, fbm, linear } from './noise.js';

/**
 * The fire out of an engine as a picture: gas that glows in the color of the craft's light,
 * white-hot where it leaves the nozzle and gone at its end, torn a little at its edges. At full
 * thrust the shock diamonds of a jet stand in it. A few frames of it on one sheet, side by side,
 * for the eye to see it flicker.
 *
 * @import { Picture, Rgb } from './render.js'
 */

export const PLUME_FRAMES = 6;
/** Each frame reaches this many times the nozzle's half width to either side. */
export const PLUME_WIDE = 1.9;
/** The pixels of a frame. */
const CELL = Object.freeze([46, 168]);
/** How many diamonds stand in it. */
const DIAMONDS = 5;

/**
 * @param {Rgb} glow
 * @param {boolean} burning whether it is at full thrust
 * @returns {Picture} its root along the top
 */
export function paintPlume(glow, burning) {
  const [wide, long] = CELL;
  const tint = glow.map(linear);
  const most = Math.max(...tint, 0.01);
  // The gas is as bright whatever its color is.
  const gas = tint.map((value) => (value / most) * 0.95 + 0.03);

  return paint(wide * PLUME_FRAMES, long, (px, py, color) => {
    const frame = Math.floor(px / wide);
    const across = Math.abs((((px % wide) + 0.5) / wide) * 2 - 1) * PLUME_WIDE;
    const along = (py + 0.5) / long;
    const torn = fbm(across * 1.7 + frame * 5.3, along * 7 - frame * 2.1, 3) - 0.5;
    const beat = ((along * 1.12) ** 0.86 * DIAMONDS) % 1;
    // It swells and pinches as it goes, more the faster it leaves.
    const swell = burning ? 1 + 0.13 * Math.cos((beat - 0.5) * Math.PI * 2) * (1 - along) : 1;
    const half = Math.max(0.02, (burning ? 0.86 : 0.8) * (1 - along) ** (burning ? 0.55 : 0.8) * swell * (1 + torn * along * 1.6));
    const body = Math.exp(-((across / half) ** 2) * 1.7);
    const fade = (1 - along) ** (burning ? 0.8 : 1.35) * ease(0, 0.025, along + 0.012);
    let hot = Math.exp(-((across / (half * 0.5)) ** 2) * 1.5) * ease(burning ? 0.62 : 0.42, 0, along);

    if (burning) {
      const lozenge = 1 - across / 0.4 - Math.abs(beat - 0.5) * 2.5;
      hot = Math.max(hot * 0.8, ease(0, 0.75, lozenge) * (1 - along) ** 0.7);
    }

    for (let channel = 0; channel < 3; channel += 1) {
      const white = channel === 0 ? 1.5 : channel === 1 ? 1.3 : 0.92;
      color[channel] = gas[channel] * (0.55 + body * 0.75) + (white - gas[channel] * 0.6) * hot;
    }

    return across > PLUME_WIDE * 0.97 ? 0 : Math.min(1, body * fade * (0.95 + torn * 0.5) + hot * 0.55 * fade);
  });
}
