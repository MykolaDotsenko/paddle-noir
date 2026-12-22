import { bossOf, isArmored, MODULE_KINDS, multiplier } from '../../domain/nova.js';
import { drawModuleSign } from './nova-fire.js';
import { DUST_RGB, ENEMY_RGB, FONT, MODULE_STYLE, roundedRect, STEEL_RGB, THEME } from './theme.js';

/**
 * What the Nova game tells of itself on the court: the boss's health and its patterns, the
 * multiplier, what the ship is built up with, and when it can roll again.
 *
 * @import { GameConfig, NovaState } from '../../domain/types.js'
 */

/** The multiplier shows from here. */
export const MULTIPLIER_SHOWN = 2;
const BAR_TOP = 20;
const BAR_HIGH = 8;
const CELL = 24;

/**
 * The boss's health across the top of the court, with its name and a notch where each of its
 * patterns ends. It is steel while the turrets that armor it stand.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 */
export function drawBossBar(ctx, space, config) {
  const boss = bossOf(space);
  const layout = config.nova?.sectors[space.sector].boss;

  if (!boss || !layout) {
    return;
  }

  const width = config.width * 0.66;
  const left = (config.width - width) / 2;
  const armored = isArmored(space);
  const rgb = armored ? STEEL_RGB : ENEMY_RGB.boss;
  const phases = layout.phases.length;

  ctx.save();
  ctx.fillStyle = 'rgba(5, 6, 15, 0.72)';
  roundedRect(ctx, left - 3, BAR_TOP - 3, width + 6, BAR_HIGH + 6, 7);
  ctx.fill();
  ctx.fillStyle = `rgba(${rgb}, 0.95)`;
  roundedRect(ctx, left, BAR_TOP, Math.max(BAR_HIGH, width * Math.max(0, boss.hp / boss.maxHp)), BAR_HIGH, BAR_HIGH / 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(5, 6, 15, 0.9)';

  for (let phase = 1; phase < phases; phase += 1) {
    ctx.fillRect(left + (width * phase) / phases - 1, BAR_TOP, 2, BAR_HIGH);
  }

  // Its name on a plate of its own: the skies behind it run from near black to a star's corona.
  const name = armored ? `${layout.name.toUpperCase()} · SHOOT ITS TURRETS` : layout.name.toUpperCase();
  const middle = BAR_TOP + BAR_HIGH + 17;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 14px ${FONT}`;
  const plate = ctx.measureText(name).width + 22;
  ctx.fillStyle = 'rgba(5, 6, 15, 0.72)';
  roundedRect(ctx, (config.width - plate) / 2, middle - 11, plate, 22, 7);
  ctx.fill();
  ctx.fillStyle = `rgb(${armored ? STEEL_RGB : THEME.text})`;
  ctx.fillText(name, config.width / 2, middle + 1);
  ctx.restore();
}

/**
 * The multiplier: what everything now scores times, and how near the next one is, where a match
 * shows its rally. It turns gold at its highest.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 * @param {number} pop 1 right after an enemy goes down, settling to 0
 */
export function drawMultiplier(ctx, space, config, pop) {
  const rules = config.nova;

  if (!rules) {
    return;
  }

  const times = multiplier(space, rules);

  if (times < MULTIPLIER_SHOWN) {
    return;
  }

  const top = times >= rules.maxMultiplier;
  const color = top ? DUST_RGB : THEME.text;
  const near = top ? 1 : (space.chain % rules.chainStep) / rules.chainStep;

  ctx.save();
  ctx.translate(config.width - 20, config.height / 2 + 34);
  ctx.scale(1 + pop * 0.12, 1 + pop * 0.12);
  ctx.textAlign = 'right';
  ctx.fillStyle = `rgba(${color}, ${0.5 + pop * 0.35})`;
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText(`×${times}`, 0, 0);
  ctx.fillStyle = `rgba(${color}, 0.22)`;
  roundedRect(ctx, -52, 10, 52, 4, 2);
  ctx.fill();
  ctx.fillStyle = `rgba(${color}, 0.8)`;
  roundedRect(ctx, -52, 10, Math.max(4, 52 * near), 4, 2);
  ctx.fill();
  ctx.restore();
}

/**
 * What the ship is built up with, in the bottom right corner: the sign of each module it has, over
 * a mark for each level.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 */
export function drawModules(ctx, space, { width, height }) {
  const has = MODULE_KINDS.filter((kind) => space.modules[kind] > 0);

  has.forEach((kind, index) => {
    const x = width - 18 - (has.length - 1 - index) * CELL;
    drawModuleSign(ctx, kind, x, height - 21, 7);
    ctx.fillStyle = `rgb(${MODULE_STYLE[kind].rgb})`;
    const level = space.modules[kind];

    for (let step = 0; step < level; step += 1) {
      ctx.fillRect(x - (level * 5 - 1) / 2 + step * 5, height - 9, 4, 2);
    }
  });
}

/**
 * When the ship can roll again: an arc under it that closes, and glows once it is whole.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 * @param {number} x the ship
 * @param {number} y
 */
export function drawRollGauge(ctx, space, { nova }, x, y) {
  const ready = nova ? 1 - space.rollIn / nova.rollEvery : 1;
  const half = 0.62;
  const middle = Math.PI / 2;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.beginPath();
  ctx.arc(x, y - 2, 39, middle - half, middle + half);
  ctx.stroke();
  ctx.strokeStyle = ready >= 1 ? `rgba(${THEME.side.player.rgb}, 0.8)` : 'rgba(148, 163, 184, 0.75)';
  ctx.beginPath();
  ctx.arc(x, y - 2, 39, middle - half * ready, middle + half * ready);
  ctx.stroke();
  ctx.restore();
}
