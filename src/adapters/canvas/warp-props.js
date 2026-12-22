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
 * @import { CraftStudio } from '../model/studio.js'
 * @import { Look, Scene } from './warp-scenery.js'
 *
 * @typedef {{ horizon: number, pad: number, sway: number, floor: number }} BackdropFrame where the
 *   horizon is, how far past the board to paint and how much farther the light slides, and how far
 *   down the sky is painted over solid ground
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
 * The picture of something solid under a course's sky, asked for if it has not been yet.
 *
 * @param {CraftStudio} studio
 * @param {CourseTheme} theme
 * @param {Look} look
 * @param {string} kind
 * @param {string} [paint]
 * @param {number} [sharp] how finely it is pictured, 1 for something seen up close
 */
export function propPicture(studio, theme, look, kind, paint, sharp = 1) {
  const world = modelLight(look);
  const tint = paint ?? /** @type {Record<string, string>} */ (EARTH)[theme] ?? METAL;
  const scale = Math.round(DETAIL * sharp * studio.scale * 10) / 10;

  return studio.still(`${kind} ${world.key} ${tint} ${scale}`, () => ({
    what: 'prop', kind, light: world.light, scale, livery: { paint: rgbOf(tint), glow: rgbOf(look.edge), decal: 'none', span: 30 },
  }));
}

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

  const shot = propPicture(studio, theme, look, kind, paint, sharp);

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

/** Half of how wide the plasma down the tunnel is: enough to reach every corner whichever way it is turned. */
const PLASMA_REACH = 860;

/**
 * The pictures of a course's sky and of its horizon, asked for if they have not been yet, and
 * how the sky lies on the board.
 *
 * @param {CraftStudio} studio
 * @param {CourseTheme} theme
 * @param {Look} look
 * @param {{ width: number, height: number }} board
 * @param {BackdropFrame} frame
 */
export function backdropPictures(studio, theme, look, { width, height }, { horizon, pad, sway, floor }) {
  const key = `${theme} ${width} ${height} ${studio.scale}`;
  const world = () => worldOf(theme, look);

  if (theme === 'tunnel') {
    const reach = PLASMA_REACH;
    const scale = Math.min(1, studio.scale * 0.5);
    const view = { left: -reach, top: -reach, width: reach * 2, height: reach * 2, horizon: 0, middle: 0, scale };
    return { sky: studio.still(`sky ${key}`, () => ({ what: 'sky', world: world(), scale, view })), line: null, view };
  }

  const left = -pad - sway;
  // A course that hangs in the air shows what is far under it, down to the bottom of the board.
  const high = look.ground ? floor + pad : height + pad * 2;
  const scale = Math.min(look.ground ? 1.25 : 0.9, studio.scale);
  const view = { left, top: -pad, width: width - left * 2, height: high, horizon, middle: width / 2, scale };
  const sky = studio.still(`sky ${key}`, () => ({ what: 'sky', world: world(), scale, view }));
  // In orbit there is no horizon for anything to stand on.
  const line = theme === 'orbit' ? null : studio.still(`skyline ${key}`, () => ({ what: 'skyline', world: world(), scale: finenessOf(studio) }));

  return { sky, line, view };
}

/** @param {CraftStudio} studio @returns {number} pixels of the horizon's picture to a board unit */
const finenessOf = (studio) => Math.min(2, Math.round(SKYLINE_DETAIL * studio.scale * 10) / 10);

/**
 * The sky of a course and what stands on its horizon, slid as the lane turns; down the core of
 * the tunnel, the plasma it runs into, turning slowly round where the lane runs out of sight.
 *
 * @param {Scene} scene
 * @param {BackdropFrame} frame
 * @param {number} shift how far the light slides
 * @returns {boolean} whether there was a picture
 */
export function drawBackdropPicture({ ctx, look, theme, view, config, glows, now, still }, frame, shift) {
  const { studio } = glows;

  if (!studio) {
    return false;
  }

  const { width } = config;
  const { sky, line, view: lie } = backdropPictures(studio, theme, look, config, frame);

  if (!sky) {
    return false;
  }

  if (theme === 'tunnel') {
    ctx.save();
    ctx.translate(Math.min(width * 0.84, Math.max(width * 0.16, view.vanish.x)), view.vanish.y);
    ctx.rotate(still ? 0 : now / 9000);
    ctx.drawImage(sky.canvas, lie.left, lie.top, lie.width, lie.height);
    ctx.restore();
    return true;
  }

  ctx.drawImage(sky.canvas, lie.left + shift, lie.top, lie.width, lie.height);

  if (line) {
    // It repeats: copies of it side by side, as many as reach across.
    const slide = -view.heading * 50 - 190;
    const fine = finenessOf(studio);
    const start = (((slide % LOOP) + LOOP) % LOOP) - LOOP;

    for (let x = start; x < width + frame.pad; x += LOOP) {
      if (x + LOOP > -frame.pad) {
        ctx.drawImage(line.canvas, x, frame.horizon - line.y / fine, LOOP, line.canvas.height / fine);
      }
    }
  }

  return true;
}
