import { CABINET_REACH } from '../../domain/abyss.js';
import { GROUND_SPAN, GROUND_STRIPS, stripTop } from '../model/ground.js';
import { URGENCY } from '../model/studio.js';
import { drawFigure } from './abyss-beings.js';
import { HERO_RGB } from './abyss-style.js';

/**
 * The floor the hero of the Abyss game walks on: its ground and walls, the way down, and the
 * dark that the hero's lamp opens.
 *
 * @import { AbyssState, FloorLayout, FloorLook, GameConfig } from '../../domain/types.js'
 * @import { CraftStudio } from '../model/studio.js'
 * @import { GlowSprites } from './court.js'
 * @import { World } from './abyss-style.js'
 * @import { DepthView } from './abyss-view.js'
 */

const WALL = 58;
const TURN = Math.PI * 2;
/** The ground lies in the dark: painting it any finer takes long and does not show. */
const FINEST = 1.5;
/** The rough one that goes ahead of everybody standing on it: a twentieth of the work. */
const ROUGH = 0.25;
/** @type {WeakMap<CraftStudio, Map<FloorLook, number>>} how fine each studio's grounds are painted */
const fineness = new WeakMap();

/**
 * How fine to paint a ground. A board that becomes coarser, to keep up, keeps the one it has:
 * painting another is the last thing it has time for.
 *
 * @param {CraftStudio} studio
 * @param {FloorLook} look
 * @returns {number}
 */
function finenessOf(studio, look) {
  const wanted = Math.round(Math.min(FINEST, studio.scale) * 20) / 20;
  const known = fineness.get(studio) ?? new Map();
  const scale = Math.max(wanted, known.get(look) ?? 0);
  fineness.set(studio, known.set(look, scale));
  return scale;
}

/**
 * @param {GlowSprites} glows
 * @param {FloorLook} look
 * @returns {{ canvas: HTMLCanvasElement, scale: number } | null} a rough one until all of it is there
 */
function groundOf(glows, look) {
  const { studio } = glows;
  const scale = studio ? finenessOf(studio, look) : 1;
  const sketch = studio?.still(`ground ${look} sketch`, () => ({ what: 'ground', look, scale: ROUGH }), URGENCY.now) ?? null;
  const strips = Array.from({ length: GROUND_STRIPS }, (_, strip) => studio?.still(`ground ${look} ${scale} ${strip}`, () => ({ what: 'ground', look, scale, strip }), URGENCY.soon) ?? null);

  if (!strips.every(Boolean)) {
    return sketch && { canvas: sketch.canvas, scale: ROUGH };
  }

  const side = Math.round(GROUND_SPAN * scale);
  // One picture of them all, so that no seam shows between them.
  const canvas = glows.layer(`abyss ground ${look}`, `${scale}`, side, side, (paint) => {
    strips.forEach((strip, index) => strip && paint.drawImage(strip.canvas, 0, stripTop(side, index)));
  });
  return { canvas, scale };
}

/**
 * Has the floor below painted while there is time: it takes a moment.
 *
 * @param {GlowSprites} glows
 * @param {FloorLayout | undefined} next
 */
export function prepareGround(glows, next) {
  if (next) {
    groundOf(glows, next.look);
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {FloorLayout} floor
 * @param {World} world
 * @param {GlowSprites} glows
 * @param {DepthView} view
 * @param {GameConfig} config
 */
export function drawGround(ctx, floor, world, glows, view, { width, height }) {
  const taken = groundOf(glows, floor.look);
  ctx.fillStyle = world.base;
  // The board shakes, so a little more than it is painted.
  ctx.fillRect(view.x - 12, view.y - 12, width + 24, height + 24);

  if (taken) {
    // As many whole pixels as it has, so that no seam shows.
    const span = taken.canvas.width / taken.scale;

    for (let y = Math.floor((view.y - 12) / span) * span; y < view.y + height + 12; y += span) {
      for (let x = Math.floor((view.x - 12) / span) * span; x < view.x + width + 12; x += span) {
        ctx.drawImage(taken.canvas, x, y, span, span);
      }
    }
  }

  if (floor.boss) {
    drawSeal(ctx, floor, glows);
  }
}

/** The ring round the Collector's seat. @param {CanvasRenderingContext2D} ctx @param {FloorLayout} floor @param {GlowSprites} glows */
function drawSeal(ctx, { width }, glows) {
  const [x, y] = [width / 2, 330];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.78);
  ctx.globalAlpha = 0.5;
  ctx.drawImage(glows.get('255, 90, 50'), -330, -330, 660, 660);
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = 'rgb(196, 124, 48)';

  for (const [r, wide] of [[250, 5], [236, 1.6], [150, 3], [140, 1.2]]) {
    ctx.lineWidth = wide;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TURN);
    ctx.stroke();
  }

  ctx.lineWidth = 2.4;

  for (let mark = 0; mark < 24; mark += 1) {
    const turn = (mark / 24) * TURN;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    ctx.beginPath();
    ctx.moveTo(c * 236, s * 236);
    ctx.lineTo(c * (mark % 3 === 0 ? 150 : 222), s * (mark % 3 === 0 ? 150 : 222));
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * The dark, over the ground and under everything that stands on it: what comes out of it is seen
 * in time, but the lamp still matters.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {World} world
 * @param {GlowSprites} glows
 * @param {{ x: number, y: number }} hero
 * @param {DepthView} view
 * @param {GameConfig} config
 */
export function drawGloom(ctx, world, glows, hero, view, { width, height }) {
  const reach = 560;
  const layer = glows.layer('abyss gloom', world.key, 280, 280, (paint) => {
    const light = paint.createRadialGradient(140, 140, 20, 140, 140, 140);
    light.addColorStop(0, `rgba(${world.dark}, 0)`);
    light.addColorStop(0.24, `rgba(${world.dark}, ${world.gloom * 0.14})`);
    light.addColorStop(0.55, `rgba(${world.dark}, ${world.gloom * 0.66})`);
    light.addColorStop(1, `rgba(${world.dark}, ${world.gloom})`);
    paint.fillStyle = light;
    paint.fillRect(0, 0, 280, 280);
  });
  ctx.drawImage(layer, hero.x - reach, hero.y - reach, reach * 2, reach * 2);
  // Past the picture's edge, which a hero in a corner brings into sight.
  ctx.fillStyle = `rgba(${world.dark}, ${world.gloom})`;
  const [left, right, top, bottom] = [view.x - 12, view.x + width + 12, view.y - 12, view.y + height + 12];
  ctx.fillRect(left, top, Math.max(0, hero.x - reach - left), bottom - top);
  ctx.fillRect(hero.x + reach, top, Math.max(0, right - hero.x - reach), bottom - top);
  ctx.fillRect(left, top, right - left, Math.max(0, hero.y - reach - top));
  ctx.fillRect(left, hero.y + reach, right - left, Math.max(0, bottom - hero.y - reach));

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.34;
  ctx.drawImage(glows.get('255, 196, 130'), hero.x - 230, hero.y - 205, 460, 410);
  ctx.restore();
}

/**
 * The walls: the far one seen from its foot up, the others from above.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {FloorLayout} floor
 * @param {World} world
 * @param {DepthView} view
 * @param {GameConfig} config
 */
export function drawWalls(ctx, floor, world, view, { width, height }) {
  const [left, right, top, bottom] = [view.x - 12, view.x + width + 12, view.y - 12, view.y + height + 12];
  ctx.fillStyle = 'rgb(5, 5, 12)';

  if (left < 0) {
    ctx.fillRect(left, top, -left, bottom - top);
  }

  if (right > floor.width) {
    ctx.fillRect(floor.width, top, right - floor.width, bottom - top);
  }

  if (bottom > floor.height) {
    ctx.fillRect(left, floor.height, right - left, bottom - floor.height);
  }

  if (top < 0) {
    ctx.fillRect(left, top, right - left, -top);
    const from = Math.max(0, left);
    const to = Math.min(floor.width, right);
    ctx.fillStyle = world.wall;
    ctx.fillRect(from, -WALL + 14, to - from, WALL - 14);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';

    for (let x = Math.floor(from / 70) * 70; x < to; x += 70) {
      ctx.fillRect(Math.max(from, x), -WALL + 14, 3, WALL - 14);
    }

    // The shade at its foot.
    const shade = ctx.createLinearGradient(0, 0, 0, 34);
    shade.addColorStop(0, 'rgba(0, 0, 0, 0.6)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shade;
    ctx.fillRect(from, 0, to - from, 34);
  }

  // The light that still runs along them.
  for (const [wide, alpha] of /** @type {const} */ ([[9, 0.12], [2, 0.75]])) {
    ctx.strokeStyle = `rgba(${world.trim}, ${alpha})`;
    ctx.lineWidth = wide;
    ctx.strokeRect(0, 0, floor.width, floor.height);
  }
}

/**
 * The hatch, and the light out of it once it is open; and the ring round each machine that may
 * still wake, which fills while the hero stands in it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {FloorLayout} floor
 * @param {World} world
 * @param {GlowSprites} glows
 * @param {number} now milliseconds
 */
export function drawFittings(ctx, abyss, floor, world, glows, now) {
  const { hatch } = abyss;
  const breath = 0.5 + 0.5 * Math.sin(now / 420);

  if (!floor.boss || hatch.open) {
    if (hatch.open) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.75 + breath * 0.2;
      ctx.drawImage(glows.get(HERO_RGB), hatch.x - 130, hatch.y - 116, 260, 232);
      ctx.restore();
    }

    drawFigure(ctx, glows, world, { model: 'hatch', paint: '90, 90, 100', glow: '120, 230, 255', size: 1.25 }, { x: hatch.x, y: hatch.y, kit: hatch.open ? 1 : 0 });

    if (hatch.open) {
      // A shaft of light up out of it.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const shaft = ctx.createLinearGradient(0, hatch.y - 210, 0, hatch.y + 8);
      shaft.addColorStop(0, `rgba(${HERO_RGB}, 0)`);
      shaft.addColorStop(1, `rgba(${HERO_RGB}, ${0.26 + breath * 0.1})`);
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(hatch.x - 27, hatch.y);
      ctx.lineTo(hatch.x - 46, hatch.y - 210);
      ctx.lineTo(hatch.x + 46, hatch.y - 210);
      ctx.lineTo(hatch.x + 27, hatch.y);
      ctx.fill();
      ctx.restore();
    }
  }

  for (const { x, y, lit } of abyss.cabinets) {
    if (lit >= 1) {
      continue;
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.8);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(253, 224, 130, ${0.26 + breath * 0.2})`;
    ctx.setLineDash([9, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, CABINET_REACH, 0, TURN);
    ctx.stroke();

    if (lit > 0) {
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(253, 224, 130, ${0.06 + lit * 0.14})`;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(253, 224, 130, 0.95)';
      ctx.beginPath();
      ctx.arc(0, 0, CABINET_REACH, -TURN / 4, -TURN / 4 + lit * TURN);
      ctx.stroke();
    }

    ctx.restore();
  }
}

