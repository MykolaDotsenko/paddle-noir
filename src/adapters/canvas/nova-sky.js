import { DEEP_HEIGHT, DEEP_PAD, DEEP_WIDTH } from '../model/deep-space.js';

/**
 * The space round the ship of the Nova game: each sector's own sky, painted in the studio, which
 * slides by as the ship climbs, and three depths of stars before it, that turn to streaks on the
 * way from one sector to the next.
 *
 * @import { GameConfig, NovaState } from '../../domain/types.js'
 * @import { DeepKind } from '../model/deep-space.js'
 * @import { Light } from '../model/render.js'
 * @import { CraftStudio } from '../model/studio.js'
 * @import { GlowSprites } from './court.js'
 * @import { NovaView } from './nova-view.js'
 *
 * @typedef {object} SectorSky
 * @property {DeepKind} kind
 * @property {readonly [string, string]} base its color at the top and at the bottom, until it is painted
 * @property {string} stars "r, g, b"
 * @property {{ key: string, light: Light }} world what everything that flies there is lit by
 */

/** How much finer than the board a sky is painted; it is all gas and far away. */
const FINENESS = 0.9;
/** Past the board's edges, where a shake shows it. */
const PAST = 14;
const FADE_SECONDS = 1.1;

/** Stars in three layers, nearer ones bigger, brighter and faster. */
const STAR_LAYERS = Object.freeze([
  Object.freeze({ count: 34, speed: 16, size: 1.1, alpha: 0.4, shift: 5 }),
  Object.freeze({ count: 22, speed: 42, size: 1.5, alpha: 0.6, shift: 12 }),
  Object.freeze({ count: 11, speed: 105, size: 2, alpha: 0.75, shift: 26 }),
]);

/** @type {readonly SectorSky[]} */
const SKIES = Object.freeze([
  {
    kind: 'belt', base: ['#0d0a16', '#0a0d1e'], stars: '233, 214, 190',
    world: { key: 'belt', light: { zenith: [40, 44, 84], horizon: [170, 122, 84], ground: [28, 24, 44], rim: [110, 120, 190], sun: [-0.62, 0.7, 0.42], sunlight: [250, 214, 172] } },
  },
  {
    kind: 'hive', base: ['#1c0a20', '#120a1c'], stars: '236, 200, 236',
    world: { key: 'hive', light: { zenith: [70, 36, 92], horizon: [176, 84, 140], ground: [20, 34, 52], rim: [60, 170, 180], sun: [0.45, 0.78, 0.5], sunlight: [250, 200, 226] } },
  },
  {
    kind: 'city', base: ['#0a0f26', '#070c18'], stars: '204, 216, 250',
    world: { key: 'city', light: { zenith: [34, 52, 104], horizon: [96, 136, 200], ground: [70, 50, 30], rim: [230, 150, 70], sun: [0.6, 0.72, 0.4], sunlight: [226, 226, 236] } },
  },
  {
    kind: 'ember', base: ['#230d10', '#150a10'], stars: '250, 204, 170',
    world: { key: 'ember', light: { zenith: [80, 34, 32], horizon: [220, 104, 48], ground: [40, 16, 22], rim: [180, 60, 60], sun: [0.68, 0.62, 0.42], sunlight: [250, 176, 118] } },
  },
  {
    kind: 'hole', base: ['#110a22', '#0b0a1a'], stars: '220, 206, 250',
    world: { key: 'hole', light: { zenith: [52, 42, 104], horizon: [190, 130, 96], ground: [24, 26, 60], rim: [120, 110, 230], sun: [-0.2, 0.8, 0.6], sunlight: [250, 216, 176] } },
  },
]);

/**
 * @param {number} sector
 * @returns {SectorSky}
 */
export function skyOf(sector) {
  return SKIES[sector % SKIES.length];
}

/**
 * A number from 0 to 1 that is always the same for the same two numbers, for the stars and the
 * twinkle of dust, so the picture never flickers.
 *
 * @param {number} a
 * @param {number} b
 */
export function hash(a, b) {
  let h = (Math.imul(a + 1, 2654435761) ^ Math.imul(b + 7, 2246822519)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * The picture of a sector's sky, asked for if it has not been yet.
 *
 * @param {CraftStudio | null} studio
 * @param {number} sector
 */
export function skyPicture(studio, sector) {
  if (!studio) {
    return null;
  }

  const { kind } = skyOf(sector);
  const scale = Math.round(Math.min(1, studio.scale) * FINENESS * 100) / 100;
  return studio.still(`deep ${kind} ${scale}`, () => ({ what: 'deep', kind, scale }));
}

/**
 * Lays a sector's sky on the board, from a copy that is already the board's own size: it covers
 * every pixel there is, and scaling it anew each frame would cost more than all the rest. It
 * slides a whole pixel at a time, so that the copy stays a copy.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {number} sector
 * @param {number} left
 * @param {number} top
 * @returns {boolean} whether there is one yet
 */
function layPicture(ctx, glows, sector, left, top) {
  const picture = skyPicture(glows.studio, sector);

  if (!picture || !glows.studio) {
    return false;
  }

  const { scale } = glows.studio;
  // The one before shares the board with this one while it fades in, so each has its own place.
  const copy = glows.layer(`nova sky ${sector % 2}`, `${skyOf(sector).kind} ${scale}`, DEEP_WIDTH * scale, DEEP_HEIGHT * scale, (layer) => {
    layer.imageSmoothingQuality = 'high';
    layer.drawImage(picture.canvas, 0, 0, Math.ceil(DEEP_WIDTH * scale), Math.ceil(DEEP_HEIGHT * scale));
  });
  ctx.drawImage(copy, Math.round(left * scale) / scale, Math.round(top * scale) / scale, copy.width / scale, copy.height / scale);
  return true;
}

/**
 * The sky of the sector, over that of the one before while it fades in.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 * @param {GlowSprites} glows
 * @param {NovaView} view
 */
export function drawSky(ctx, space, { width, height }, glows, view) {
  const { sector } = space;
  const sky = skyPicture(glows.studio, sector);
  // It arrives painted: let it come up rather than jump in.
  const there = sky ? (sky.age = Math.min(1, (sky.age ?? 0) + 0.03)) : 0;
  const shown = there * Math.min(1, view.since / FADE_SECONDS);
  const travel = DEEP_HEIGHT - height - PAST * 2;
  const left = -DEEP_PAD - view.drift * (DEEP_PAD - PAST * 2);

  if (shown < 1) {
    const [top, bottom] = skyOf(sector).base;
    const base = ctx.createLinearGradient(0, 0, 0, height);
    base.addColorStop(0, top);
    base.addColorStop(1, bottom);
    ctx.fillStyle = base;
    ctx.fillRect(-PAST, -PAST, width + PAST * 2, height + PAST * 2);

    if (view.since < FADE_SECONDS) {
      layPicture(ctx, glows, view.before, left, -PAST);
    }
  }

  if (shown > 0) {
    ctx.globalAlpha = shown;
    layPicture(ctx, glows, sector, left, -PAST - travel + Math.min(travel, view.climb));
    ctx.globalAlpha = 1;
  }

  // The next one is painted while this one's boss is fought.
  if (space.bossSent) {
    skyPicture(glows.studio, sector + 1);
  }
}

/**
 * Stars that go by, faster as they are nearer, so the ship seems to climb: dots in a fight,
 * streaks between sectors.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 * @param {NovaView} view
 */
export function drawStars(ctx, space, { width, height }, view) {
  const { stars } = skyOf(space.sector);
  const tall = height + 160;

  STAR_LAYERS.forEach(({ count, speed, size, alpha, shift }, depth) => {
    const long = size + speed * (0.012 + view.rush * view.rush * 1.15);
    ctx.fillStyle = `rgba(${stars}, ${alpha * (1 - view.rush * 0.25)})`;

    for (let index = 0; index < count; index += 1) {
      const x = hash(index, depth) * (width + 60) - 30 - view.drift * shift;
      const y = ((hash(depth, index) * tall + view.travel * speed) % tall) - 20;
      ctx.fillRect(x, y - long, size, long);
    }
  });
}
