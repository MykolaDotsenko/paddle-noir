import { LOOP } from '../model/backdrop.js';
import { modelLight } from './warp-lighting.js';

/**
 * Pictures of the world of the Warp game, where there is a studio to take them: its skies and
 * its horizons, and the towers, masts, arches, rocks and machines that stand beside the lane,
 * hang over it and lie on it. Each function says whether it had a picture to draw; without
 * one, the scene's own painters draw the thing plainly instead.
 *
 * @import { CourseTheme } from '../../domain/types.js'
 * @import { World } from '../model/backdrop.js'
 * @import { Rgb } from '../model/render.js'
 * @import { Look, Scene } from './warp-scenery.js'
 */

/** What the rocks and the plain metal of each course are made of. */
const EARTH = Object.freeze({ canyon: '132, 92, 76', ice: '150, 205, 230', lava: '78, 54, 52', scrap: '142, 104, 66' });
const METAL = '128, 128, 148';
/** Pixels to a model's unit, at most, for each pixel of the board. */
const DETAIL = 2.6;
/** The horizon's picture is a little finer than the board: there are windows in it. */
const SKYLINE_DETAIL = 1.4;

/** @param {string} color "r, g, b" or "#rrggbb" @returns {Rgb} */
function rgbOf(color) {
  if (color.startsWith('#')) {
    const bits = Number.parseInt(color.slice(1), 16);
    return [bits >> 16, (bits >> 8) & 255, bits & 255];
  }

  return /** @type {Rgb} */ (/** @type {unknown} */ (color.split(',').map(Number)));
}

/** @param {CourseTheme} theme @param {Look} look @returns {World} */
const worldOf = (theme, look) => ({
  theme,
  sky: look.sky.map(rgbOf),
  haze: rgbOf(look.haze),
  edge: rgbOf(look.edge),
  ground: rgbOf(look.ground ? look.ground[0] : look.depths),
});

/**
 * Something solid, standing where it is put.
 *
 * @param {Scene} scene
 * @param {string} kind
 * @param {number} x the board, where its foot is
 * @param {number} y
 * @param {number} size board units to one of its own
 * @param {{ mirror?: boolean, turn?: number, paint?: string, sharp?: number }} [how] `turn` turns it round its
 *   own middle, in radians; `sharp` is how finely it is pictured, 1 for something seen up close
 * @returns {boolean} whether there was a picture of it
 */
export function drawProp({ ctx, glows, look, theme }, kind, x, y, size, { mirror = false, turn = 0, paint, sharp = 1 } = {}) {
  const { studio } = glows;

  if (!studio) {
    return false;
  }

  const world = modelLight(look);
  const tint = paint ?? /** @type {Record<string, string>} */ (EARTH)[theme] ?? METAL;
  const scale = Math.round(DETAIL * sharp * studio.scale * 10) / 10;
  const shot = studio.still(`${kind} ${world.key} ${tint} ${scale}`, () => ({
    what: 'prop', kind, light: world.light, scale, livery: { paint: rgbOf(tint), glow: rgbOf(look.edge), decal: 'none', span: 30 },
  }));

  if (!shot) {
    return false;
  }

  const fit = size / shot.scale;
  const [wide, high] = [shot.canvas.width * fit, shot.canvas.height * fit];

  if (!mirror && turn === 0) {
    ctx.drawImage(shot.canvas, x - shot.x * fit, y - shot.y * fit, wide, high);
    return true;
  }

  ctx.save();
  // Round the middle of the picture, not its foot.
  const middle = y - shot.y * fit + high / 2;
  ctx.translate(x, middle);
  ctx.rotate(turn);
  ctx.scale(mirror ? -1 : 1, 1);
  ctx.drawImage(shot.canvas, -shot.x * fit, -high / 2, wide, high);
  ctx.restore();
  return true;
}

/**
 * The sky of a course and what stands on its horizon, slid as the lane turns; down the core of
 * the tunnel, the plasma it runs into, turning slowly round where the lane runs out of sight.
 *
 * @param {Scene} scene
 * @param {{ horizon: number, pad: number, sway: number, floor: number, shift: number }} frame where the
 *   horizon is, how far past the board to paint, and how far the light slides
 * @returns {boolean} whether there was a picture
 */
export function drawBackdropPicture({ ctx, look, theme, view, config, glows, now, still }, { horizon, pad, sway, floor, shift }) {
  const { studio } = glows;

  if (!studio) {
    return false;
  }

  const { width, height } = config;
  const key = `${theme} ${width} ${height} ${studio.scale}`;

  if (theme === 'tunnel') {
    // Round, and wide enough to reach every corner whichever way it is turned.
    const reach = 860;
    const scale = Math.min(1, studio.scale * 0.5);
    const shot = studio.still(`sky ${key}`, () => ({
      what: 'sky', world: worldOf(theme, look), scale, view: { left: -reach, top: -reach, width: reach * 2, height: reach * 2, horizon: 0, middle: 0, scale },
    }));

    if (!shot) {
      return false;
    }

    ctx.save();
    ctx.translate(Math.min(width * 0.84, Math.max(width * 0.16, view.vanish.x)), view.vanish.y);
    ctx.rotate(still ? 0 : now / 9000);
    ctx.drawImage(shot.canvas, -reach, -reach, reach * 2, reach * 2);
    ctx.restore();
    return true;
  }

  const left = -pad - sway;
  const wide = width - left * 2;
  // A course that hangs in the air shows what is far under it, down to the bottom of the board.
  const high = look.ground ? floor + pad : height + pad * 2;
  const scale = Math.min(look.ground ? 1.25 : 0.9, studio.scale);
  const sky = studio.still(`sky ${key}`, () => ({
    what: 'sky', world: worldOf(theme, look), scale, view: { left, top: -pad, width: wide, height: high, horizon, middle: width / 2, scale },
  }));

  if (!sky) {
    return false;
  }

  ctx.drawImage(sky.canvas, left + shift, -pad, wide, high);

  if (theme === 'orbit') {
    return true;
  }

  const fine = Math.min(2, Math.round(SKYLINE_DETAIL * studio.scale * 10) / 10);
  const line = studio.still(`skyline ${key}`, () => ({ what: 'skyline', world: worldOf(theme, look), scale: fine }));

  if (line) {
    // It repeats: copies of it side by side, as many as reach across.
    const slide = -view.heading * 50 - 190;
    const start = (((slide % LOOP) + LOOP) % LOOP) - LOOP;

    for (let x = start; x < width + pad; x += LOOP) {
      if (x + LOOP > -pad) {
        ctx.drawImage(line.canvas, x, horizon - line.y / fine, LOOP, line.canvas.height / fine);
      }
    }
  }

  return true;
}
