import { ARM_KINDS, ASCENDED, GIFT_KINDS } from '../../domain/abyss.js';
import { GLINT_RGB, HERO_RGB, THREAT_RGB, SIGN_RGB, WORLDS } from './abyss-style.js';
import { drawSign } from './abyss-signs.js';
import { BANNER_SECONDS } from './abyss-view.js';
import { FONT, roundedRect, THEME } from './theme.js';

/**
 * What the Abyss game tells of itself on the board: how far the hero is from growing, how long
 * until the way down opens and where it is, what they fight with, and the boss's health.
 *
 * @import { AbyssState, FloorLayout, GameConfig } from '../../domain/types.js'
 * @import { DepthView } from './abyss-view.js'
 */

const PLATE = 'rgba(5, 6, 15, 0.72)';
const EDGE = 26;

/** @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} x @param {number} y @param {{ size: number, color: string, wide?: number }} style */
function plate(ctx, text, x, y, { size, color, wide = 0 }) {
  ctx.font = `800 ${size}px ${FONT}`;
  const half = Math.max(wide, ctx.measureText(text).width + size * 1.3) / 2;
  ctx.fillStyle = PLATE;
  roundedRect(ctx, x - half, y - size * 0.86, half * 2, size * 1.72, size * 0.5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + 1);
}

/** @param {number} seconds */
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * An arrow at the edge of the board toward something out of sight.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number }} to on the board
 * @param {{ x: number, y: number }} from on the board
 * @param {GameConfig} config
 * @param {{ rgb: string, size: number, now: number }} style
 */
function pointer(ctx, to, from, { width, height }, { rgb, size, now }) {
  const [top, bottom] = [92, height - 78];

  if (to.x > 0 && to.x < width && to.y > 40 && to.y < height) {
    return;
  }

  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const reach = Math.min(
    c > 0 ? (width - EDGE - from.x) / c : c < 0 ? (EDGE - from.x) / c : Infinity,
    s > 0 ? (bottom - from.y) / s : s < 0 ? (top - from.y) / s : Infinity,
  ) + Math.sin(now / 260) * 3;
  ctx.save();
  ctx.translate(from.x + c * reach, from.y + s * reach);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.7, -size * 0.8);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.7, size * 0.8);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PLATE;
  ctx.stroke();
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.fill();
  ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {FloorLayout} floor
 * @param {GameConfig} config
 * @param {{ view: DepthView, now: number, pop: number, still: boolean, hero: { x: number, y: number } }} how
 */
export function drawAbyssHud(ctx, abyss, floor, config, { view, now, pop, still, hero }) {
  const { width, height } = config;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Growing: a bar along the whole top.
  ctx.fillStyle = PLATE;
  ctx.fillRect(0, 0, width, 11);
  ctx.fillStyle = `rgb(${GLINT_RGB})`;
  ctx.fillRect(0, 1.5, width * Math.min(1, abyss.xp / abyss.need), 8);
  ctx.textAlign = 'center';
  plate(ctx, `LV ${abyss.level}`, 38, 30, { size: 15 + pop * 3, color: `rgb(${GLINT_RGB})`, wide: 58 });

  const boss = abyss.foes.find(({ kind }) => kind === 'collector');

  if (boss) {
    drawBossBar(ctx, boss.hp / boss.maxHp, config);
  } else if (!floor.boss) {
    const left = Math.max(0, floor.seconds - abyss.time);
    plate(ctx, abyss.hatch.open ? 'HATCH OPEN' : clock(Math.ceil(left)), width / 2, 32, { size: 19, color: abyss.hatch.open ? `rgb(${HERO_RGB})` : 'rgb(226, 222, 244)', wide: 74 });
  }

  plate(ctx, `${abyss.kills} ♥`, width - 40, 30, { size: 15, color: 'rgb(255, 170, 196)', wide: 60 });

  const from = { x: hero.x - view.x, y: hero.y - view.y };
  /** @param {{ x: number, y: number }} place */
  const shown = ({ x, y }) => ({ x: x - view.x, y: y - view.y });

  for (const cabinet of abyss.cabinets) {
    if (cabinet.lit < 1) {
      pointer(ctx, shown(cabinet), from, config, { rgb: '253, 224, 130', size: 9, now });
    }
  }

  for (const find of abyss.finds) {
    if (find.kind === 'soul' || find.kind === 'chest') {
      pointer(ctx, shown(find), from, config, { rgb: find.kind === 'soul' ? '125, 255, 214' : '255, 200, 90', size: 12, now });
    }
  }

  if (abyss.hatch.open) {
    pointer(ctx, shown(abyss.hatch), from, config, { rgb: HERO_RGB, size: 17, now });
  }

  drawKit(ctx, abyss, height);

  // Nearly down: the board's edges redden, and beat slowly.
  const share = abyss.hero.hp / abyss.hero.maxHp;

  if (share > 0 && share < 0.34) {
    const beat = still ? 0.3 : 0.26 + 0.14 * Math.sin(now / 300);
    const edge = ctx.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, height * 0.62);
    edge.addColorStop(0, `rgba(${THREAT_RGB}, 0)`);
    edge.addColorStop(1, `rgba(${THREAT_RGB}, ${beat})`);
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, width, height);
  }

  if (view.banner) {
    drawBanner(ctx, view.banner, abyss.floor, WORLDS[floor.look].trim, config);
  }

  ctx.restore();
}

/** What the hero has, bottom left: arms and gifts, a mark for each level. @param {CanvasRenderingContext2D} ctx @param {AbyssState} abyss @param {number} height */
function drawKit(ctx, { arms, gifts }, height) {
  /** @param {readonly string[]} kinds @param {Readonly<Record<string, number | undefined>>} levels @param {number} y @param {number} r */
  const row = (kinds, levels, y, r) => {
    kinds.filter((kind) => levels[kind]).forEach((kind, index) => {
      const level = /** @type {number} */ (levels[kind]);
      const x = 24 + index * (r * 2 + 17);
      const rgb = SIGN_RGB[/** @type {keyof typeof SIGN_RGB} */ (kind)];
      ctx.fillStyle = PLATE;
      roundedRect(ctx, x - r - 6, y - r - 6, r * 2 + 12, r * 2 + 18, 7);
      ctx.fill();

      if (level >= ASCENDED) {
        ctx.strokeStyle = `rgb(${rgb})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      drawSign(ctx, kind, x, y, r);
      ctx.fillStyle = `rgb(${rgb})`;
      const marks = Math.min(5, level);

      for (let mark = 0; mark < marks; mark += 1) {
        ctx.fillRect(x - (marks * 5 - 1) / 2 + mark * 5, y + r + 5, 4, 3);
      }
    });
  };

  row(GIFT_KINDS, gifts, height - 24, 7);
  row(ARM_KINDS, arms, height - (Object.keys(gifts).length > 0 ? 65 : 30), 10);
}

/** @param {CanvasRenderingContext2D} ctx @param {number} share @param {GameConfig} config */
function drawBossBar(ctx, share, { width }) {
  const wide = width * 0.6;
  const left = (width - wide) / 2;
  ctx.fillStyle = PLATE;
  roundedRect(ctx, left - 4, 20, wide + 8, 17, 7);
  ctx.fill();
  ctx.fillStyle = `rgb(${THREAT_RGB})`;
  roundedRect(ctx, left, 24, Math.max(6, wide * Math.max(0, share)), 9, 4);
  ctx.fill();
  ctx.fillStyle = 'rgb(5, 6, 15)';
  ctx.fillRect(left + wide / 3 - 1, 24, 2, 9);
  ctx.fillRect(left + (wide * 2) / 3 - 1, 24, 2, 9);
  plate(ctx, 'THE COLLECTOR', width / 2, 52, { size: 13, color: 'rgb(255, 214, 160)' });
}

/** @param {CanvasRenderingContext2D} ctx @param {{ title: string, whisper: string, left: number }} banner @param {number} floor @param {string} rgb @param {GameConfig} config */
function drawBanner(ctx, { title, whisper, left }, floor, rgb, { width }) {
  const age = BANNER_SECONDS - left;
  const y = 176;
  ctx.globalAlpha = Math.min(1, age * 4, left * 2.4);
  const shade = ctx.createLinearGradient(0, 0, width, 0);
  shade.addColorStop(0, 'rgba(5, 6, 15, 0)');
  shade.addColorStop(0.2, 'rgba(5, 6, 15, 0.8)');
  shade.addColorStop(0.8, 'rgba(5, 6, 15, 0.8)');
  shade.addColorStop(1, 'rgba(5, 6, 15, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, y - 56, width, 116);
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.font = `800 14px ${FONT}`;
  ctx.fillText(`FLOOR ${floor + 1}`, width / 2, y - 36);
  ctx.font = `900 34px ${FONT}`;
  ctx.fillStyle = 'rgb(240, 236, 226)';
  ctx.fillText(title.toUpperCase(), width / 2, y - 8, width - 40);
  ctx.font = `italic 600 16px ${FONT}`;
  ctx.fillStyle = `rgb(${THEME.text})`;

  // Two lines where one is too long.
  const words = whisper.split(' ');
  const lines = [''];

  for (const word of words) {
    const tried = `${lines[lines.length - 1]} ${word}`.trim();

    if (ctx.measureText(tried).width > width - 70 && lines.length < 2) {
      lines.push(word);
    } else {
      lines[lines.length - 1] = tried;
    }
  }

  lines.forEach((line, index) => ctx.fillText(line, width / 2, y + 24 + index * 20 - (lines.length - 1) * 2, width - 40));
  ctx.globalAlpha = 1;
}
