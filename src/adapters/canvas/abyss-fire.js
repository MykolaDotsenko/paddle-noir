import { emberSpots } from '../../domain/abyss.js';
import { drawFigure, portraitOf } from './abyss-beings.js';
import { FINDS, GILT, GLINT_RGB, SIGN_RGB, THREAT_RGB } from './abyss-style.js';

/**
 * What flies, burns and lies about on a floor of the Abyss game. All that hurts the hero is one
 * hot rose; all that is theirs is not.
 *
 * @import { AbyssConfig, AbyssState, GameConfig, Species } from '../../domain/types.js'
 * @import { GlowSprites } from './court.js'
 * @import { World } from './abyss-style.js'
 * @import { DepthView } from './abyss-view.js'
 */

const TURN = Math.PI * 2;
const STEP = 1 / 120;

/**
 * Pools of slime, and rings where something is about to come down, which fill as it does.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {GlowSprites} glows
 * @param {number} now
 */
export function drawPerils(ctx, { puddles, omens }, glows, now) {
  for (const { id, x, y, r, life } of puddles) {
    /** @param {number} share */
    const pool = (share) => {
      ctx.beginPath();

      for (let step = 0; step < 32; step += 1) {
        const turn = (step / 32) * TURN;
        const out = r * share * (0.93 + 0.08 * Math.sin(turn * 3 + id) + 0.05 * Math.sin(turn * 5 - id * 2 + now / 700));
        ctx.lineTo(x + Math.cos(turn) * out, y + Math.sin(turn) * out * 0.76);
      }

      ctx.closePath();
    };
    ctx.globalAlpha = Math.min(1, life * 1.6);
    ctx.lineWidth = 3;
    pool(1);
    ctx.fillStyle = 'rgba(34, 120, 56, 0.6)';
    ctx.strokeStyle = 'rgba(150, 240, 120, 0.6)';
    ctx.fill();
    ctx.stroke();
    pool(0.72);
    ctx.fillStyle = 'rgba(96, 214, 96, 0.3)';
    ctx.fill();
    // Bubbles, rising and gone.
    ctx.fillStyle = 'rgba(200, 255, 170, 0.7)';

    for (let bubble = 0; bubble < 4; bubble += 1) {
      const age = (now / 900 + bubble * 0.27 + id * 0.31) % 1;
      const turn = bubble * 2.1 + id;
      ctx.beginPath();
      ctx.arc(x + Math.cos(turn) * r * 0.5, y + Math.sin(turn) * r * 0.36 - age * 5, 3.4 * Math.sin(age * Math.PI), 0, TURN);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  for (const { x, y, r, left, total } of omens) {
    const near = 1 - left / total;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.78);
    ctx.fillStyle = `rgba(${THREAT_RGB}, 0.16)`;
    ctx.strokeStyle = `rgba(${THREAT_RGB}, 0.95)`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TURN);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `rgba(${THREAT_RGB}, 0.34)`;
    ctx.beginPath();
    ctx.arc(0, 0, r * near, 0, TURN);
    ctx.fill();
    ctx.restore();
    // What it is that comes: a claw full of coins, and its shadow.
    const high = (1 - near) ** 1.4 * 620;
    ctx.globalAlpha = Math.min(1, near * 3);
    ctx.drawImage(glows.get('0, 0, 0'), x - r * near, y - r * 0.7 * near, r * 2 * near, r * 1.4 * near);
    ctx.fillStyle = 'rgb(226, 168, 52)';
    ctx.strokeStyle = 'rgb(120, 76, 20)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y - high - 20, 26, 26, 0, 0, TURN);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y - high - 20, 17, 17, 0, 0, TURN);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/**
 * The glints to gather, and what is worth walking to.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {GameConfig} config
 * @param {World} world
 * @param {GlowSprites} glows
 * @param {{ view: DepthView, now: number }} how
 */
export function drawFinds(ctx, abyss, { width, height }, world, glows, { view, now }) {
  const sprite = glows.layer('abyss glint', GLINT_RGB, 40, 40, (paint) => {
    const light = paint.createRadialGradient(20, 20, 0, 20, 20, 20);
    light.addColorStop(0, `rgba(${GLINT_RGB}, 0.55)`);
    light.addColorStop(1, `rgba(${GLINT_RGB}, 0)`);
    paint.fillStyle = light;
    paint.fillRect(0, 0, 40, 40);

    for (const [size, color] of /** @type {const} */ ([[10, 'rgb(30, 120, 50)'], [8, `rgb(${GLINT_RGB})`], [4, 'rgb(226, 246, 200)']])) {
      paint.fillStyle = color;
      paint.beginPath();
      paint.moveTo(20, 20 - size * 1.2);
      paint.lineTo(20 + size * 0.75, 20);
      paint.lineTo(20, 20 + size * 1.2);
      paint.lineTo(20 - size * 0.75, 20);
      paint.fill();
    }
  });

  for (const { id, x, y, worth } of abyss.glints) {
    if (x > view.x - 20 && x < view.x + width + 20 && y > view.y - 20 && y < view.y + height + 20) {
      const size = 17 + Math.min(12, worth * 1.6);
      const hop = Math.sin(now / 260 + id) * 1.6;
      ctx.drawImage(sprite, x - size / 2, y - size / 2 - 4 + hop, size, size);
    }
  }

  for (const { id, kind, x, y, species, gilded } of abyss.finds) {
    const { rgb, ...look } = FINDS[kind];
    const beat = Math.sin(now / 300 + id);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.8;
    const reach = 46 + beat * 5;
    ctx.drawImage(glows.get(gilded ? GILT : rgb), x - reach, y - reach - 6, reach * 2, reach * 2);

    if (kind === 'soul' || kind === 'chest') {
      // A light over it that is seen from across the floor.
      const shaft = ctx.createLinearGradient(0, y - 150, 0, y);
      shaft.addColorStop(0, `rgba(${gilded ? GILT : rgb}, 0)`);
      shaft.addColorStop(1, `rgba(${gilded ? GILT : rgb}, 0.5)`);
      ctx.fillStyle = shaft;
      ctx.fillRect(x - 9, y - 150, 18, 150);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const at = { x, y: y + 4 + beat * 3 };

    if (kind === 'soul') {
      // The ghost of whoever it was, looking out.
      const { kit, ...who } = portraitOf(/** @type {Species} */ (species), 1, gilded);
      drawFigure(ctx, glows, world, { ...who, size: 0.86 }, { ...at, kit, turn: Math.PI, alpha: 0.86 });
      ctx.strokeStyle = `rgba(${gilded ? GILT : rgb}, 0.9)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y - 9 + beat * 3, 24, 0, TURN);
      ctx.stroke();
    } else if (!drawFigure(ctx, glows, world, look, at)) {
      ctx.fillStyle = `rgb(${rgb})`;
      ctx.fillRect(x - 9, y - 14, 18, 18);
    }
  }
}

/**
 * A streak of light along the way it flies, painted once a color.
 *
 * @param {GlowSprites} glows
 * @param {string} rgb
 */
function streakOf(glows, rgb) {
  return glows.layer(`abyss streak ${rgb}`, rgb, 64, 24, (paint) => {
    for (const [wide, high, color, alpha] of /** @type {const} */ ([[32, 12, rgb, 0.5], [26, 6, rgb, 0.95], [18, 3, '240, 240, 226', 0.95]])) {
      paint.save();
      paint.translate(38, 12);
      paint.scale(wide, high);
      const light = paint.createRadialGradient(0.3, 0, 0, 0, 0, 1);
      light.addColorStop(0, `rgba(${color}, ${alpha})`);
      light.addColorStop(1, `rgba(${color}, 0)`);
      paint.fillStyle = light;
      paint.fillRect(-1.2, -1, 2.2, 2);
      paint.restore();
    }
  });
}

/** @type {Readonly<Record<string, readonly [string, number]>>} the color of a shot of the hero's side, and how long it is shown */
const STREAKS = Object.freeze({ spark: [SIGN_RGB.spark, 40], drone: [SIGN_RGB.drones, 26], friend: ['255, 214, 110', 30] });

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {GameConfig} config
 * @param {GlowSprites} glows
 * @param {{ at: { x: number, y: number }, now: number }} how
 */
export function drawFire(ctx, abyss, { abyss: rules }, glows, { at, now }) {
  const late = (abyss.blend - 1) * STEP;
  ctx.globalCompositeOperation = 'lighter';

  for (const { kind, x, y, vx, vy } of abyss.shots) {
    if (kind === 'disc') {
      continue;
    }

    const [rgb, long] = STREAKS[kind];
    ctx.save();
    ctx.translate(x + vx * late, y + vy * late - 14);
    ctx.rotate(Math.atan2(vy, vx));
    ctx.drawImage(streakOf(glows, rgb), -long * 0.7, -long * 0.19, long, long * 0.375);
    ctx.restore();
  }

  const level = abyss.arms.ember ?? 0;

  if (level > 0 && rules && abyss.hero.hp > 0) {
    const { count, reach } = /** @type {AbyssConfig} */ (rules).arms.ember;
    const size = level > 5 ? 60 : 46;

    for (const [index, { x, y }] of emberSpots(at, abyss.clock, count[level - 1], reach[level - 1]).entries()) {
      const flicker = 1 + 0.12 * Math.sin(now / 47 + index * 2);
      // The tail it draws after it.
      for (const [back, share] of /** @type {const} */ ([[0.34, 0.4], [0.17, 0.7]])) {
        const turn = Math.atan2(y - at.y, x - at.x) - back;
        const far = reach[level - 1];
        const s = size * share;
        ctx.globalAlpha = share * 0.7;
        ctx.drawImage(glows.get('255, 90, 30'), at.x + Math.cos(turn) * far - s / 2, at.y - 12 + Math.sin(turn) * far - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(glows.get('255, 120, 40'), x - (size * flicker) / 2, y - 12 - (size * flicker) / 2, size * flicker, size * flicker);
      ctx.drawImage(glows.get('255, 226, 150'), x - size * 0.24, y - 12 - size * 0.24, size * 0.48, size * 0.48);
    }
  }

  ctx.globalCompositeOperation = 'source-over';

  for (const { kind, x, y, vx, vy } of abyss.shots) {
    if (kind === 'disc') {
      drawDisc(ctx, glows, x + vx * late, y + vy * late - 12, now);
    }
  }

  for (const { x, y, vx, vy, radius } of abyss.fire) {
    drawCoin(ctx, glows, x + vx * late, y + vy * late - 8, radius, now + x);
  }
}

/** @param {CanvasRenderingContext2D} ctx @param {GlowSprites} glows @param {number} x @param {number} y @param {number} now */
function drawDisc(ctx, glows, x, y, now) {
  const rgb = SIGN_RGB.rebound;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glows.get(rgb), x - 24, y - 24, 48, 48);
  ctx.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(now / 50);
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.beginPath();

  for (let tooth = 0; tooth < 16; tooth += 1) {
    const [turn, out] = [(tooth / 16) * TURN, tooth % 2 === 0 ? 12 : 8.4];
    ctx.lineTo(Math.cos(turn) * out, Math.sin(turn) * out);
  }

  ctx.fill();
  ctx.fillStyle = 'rgb(70, 48, 10)';
  ctx.beginPath();
  ctx.arc(0, 0, 4.4, 0, TURN);
  ctx.fill();
  ctx.restore();
}

/**
 * What foes throw: a hot coin, spinning, in a ring of the color that hurts.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 * @param {number} now
 */
function drawCoin(ctx, glows, x, y, radius, now) {
  const reach = radius * 2.9;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glows.get(THREAT_RGB), x - reach, y - reach, reach * 2, reach * 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = `rgb(${THREAT_RGB})`;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TURN);
  ctx.fill();
  ctx.fillStyle = 'rgb(255, 214, 200)';
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(1, radius * 0.62 * Math.abs(Math.cos(now / 130))), radius * 0.62, 0, 0, TURN);
  ctx.fill();
}
