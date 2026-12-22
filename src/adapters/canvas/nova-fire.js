import { laneOf } from '../../domain/nova.js';
import { drawFlame } from './nova-fleet.js';
import { hash } from './nova-sky.js';
import { DUST_RGB, ENEMY_FIRE_RGB, FONT, LOOT_STYLE, MODULE_STYLE, roundedRect, SUPER_STYLE, THEME } from './theme.js';

/**
 * What flies between the ship and the fleet of the Nova game: bolts, missiles and fireballs, the
 * enemies' fire and their beams, and the lines they are aimed by; and what falls to the ship:
 * bonuses, stardust, and the modules it chooses from.
 *
 * All that can hit the ship is one color, and shows before it strikes.
 *
 * @import { GameConfig, ModuleKind, NovaState } from '../../domain/types.js'
 * @import { GlowSprites } from './court.js'
 */

const TURN = Math.PI * 2;
const BOLT_WIDE = 24;
const BOLT_LONG = 60;
const PARRIED_RGB = '253, 214, 110';
const LOOT_WIDTH = 38;
const LOOT_HEIGHT = 18;
const CARD_WIDTH = 138;
const CARD_HEIGHT = 92;
/** Bolts are only drawn once they have left the ship's own row, where its lamp is. */
const CLEAR = 9;

/**
 * A bolt of light, painted once for each color: a pale core in a soft sheath, brightest at its head.
 *
 * @param {GlowSprites} glows
 * @param {string} rgb "r, g, b"
 */
function boltOf(glows, rgb) {
  return glows.layer(`bolt ${rgb}`, rgb, BOLT_WIDE * 2, BOLT_LONG * 2, (ctx) => {
    ctx.scale(2, 2);

    for (const [wide, long, color, alpha] of /** @type {const} */ ([[12, 58, rgb, 0.5], [6, 46, rgb, 0.9], [3, 34, '236, 248, 244', 0.95]])) {
      // Round at the head, and long behind it.
      for (const [reach, from] of /** @type {const} */ ([[wide, -1], [long * 0.8, 0]])) {
        ctx.save();
        ctx.translate(BOLT_WIDE / 2, 12);
        ctx.scale(wide, reach);
        const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        light.addColorStop(0, `rgba(${color}, ${alpha})`);
        light.addColorStop(0.3, `rgba(${color}, ${alpha * 0.55})`);
        light.addColorStop(1, `rgba(${color}, 0)`);
        ctx.fillStyle = light;
        ctx.fillRect(-1, from, 2, 1);
        ctx.restore();
      }
    }
  });
}

/** @param {GlowSprites} glows @returns {HTMLCanvasElement} an enemy's shot: a hot heart in a dark rim, so it reads on any sky */
function dangerOf(glows) {
  return glows.layer('danger', ENEMY_FIRE_RGB, 64, 64, (ctx) => {
    const light = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, 'rgba(248, 232, 226, 1)');
    light.addColorStop(0.17, 'rgba(248, 214, 214, 1)');
    light.addColorStop(0.27, `rgba(${ENEMY_FIRE_RGB}, 1)`);
    light.addColorStop(0.4, `rgba(${ENEMY_FIRE_RGB}, 0.95)`);
    light.addColorStop(0.46, 'rgba(40, 4, 18, 0.7)');
    light.addColorStop(0.56, `rgba(${ENEMY_FIRE_RGB}, 0.3)`);
    light.addColorStop(1, `rgba(${ENEMY_FIRE_RGB}, 0)`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 64, 64);
  });
}

/** @param {GlowSprites} glows @returns {HTMLCanvasElement} a lit beam, from one side of it to the other */
function beamOf(glows) {
  return glows.layer('beam', ENEMY_FIRE_RGB, 64, 1, (ctx) => {
    const light = ctx.createLinearGradient(0, 0, 64, 0);
    light.addColorStop(0, `rgba(${ENEMY_FIRE_RGB}, 0)`);
    light.addColorStop(0.24, `rgba(${ENEMY_FIRE_RGB}, 0.55)`);
    light.addColorStop(0.38, 'rgba(250, 170, 180, 0.95)');
    light.addColorStop(0.5, 'rgba(249, 236, 226, 1)');
    light.addColorStop(0.62, 'rgba(250, 170, 180, 0.95)');
    light.addColorStop(0.76, `rgba(${ENEMY_FIRE_RGB}, 0.55)`);
    light.addColorStop(1, `rgba(${ENEMY_FIRE_RGB}, 0)`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 64, 1);
  });
}

/**
 * The shots in flight, the ship's and then the enemies' over them.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {number} now
 * @param {GlowSprites} glows
 * @param {number} row the ship's
 */
export function drawShots(ctx, space, now, glows, row) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const shot of space.shots) {
    const { x, y, vx, vy, radius } = shot;

    if (y > row - CLEAR) {
      continue;
    }

    if (shot.kind === 'fireball') {
      drawFlame(ctx, glows, { x, y: y - radius * 0.4, wide: radius * 3.6, long: radius * 5, angle: 0 });
      ctx.drawImage(glows.get(SUPER_STYLE.fireball.rgb), x - radius * 2, y - radius * 2, radius * 4, radius * 4);
      ctx.drawImage(glows.get('255, 226, 160'), x - radius, y - radius, radius * 2, radius * 2);
      continue;
    }

    const heading = Math.atan2(vx, -vy);

    if (shot.kind === 'seeker') {
      drawFlame(ctx, glows, { x: x - Math.sin(heading) * 5, y: y + Math.cos(heading) * 5, wide: 13, long: 34 + 5 * Math.sin(now / 30 + shot.id), angle: heading });
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.translate(x, y);
      ctx.rotate(heading);
      ctx.fillStyle = 'rgb(196, 200, 208)';
      roundedRect(ctx, -2.2, -8, 4.4, 14, 2);
      ctx.fill();
      ctx.fillStyle = `rgb(${MODULE_STYLE.seekers.rgb})`;
      ctx.fillRect(-2.2, -5, 4.4, 2);
      ctx.fillStyle = 'rgb(120, 124, 136)';
      ctx.fillRect(-4.4, 2.4, 8.8, 2.4);
      ctx.restore();
      continue;
    }

    const rgb = shot.kind === 'spread' ? SUPER_STYLE.zigzag.rgb : shot.kind === 'parried' ? PARRIED_RGB : THEME.side.player.rgb;
    const big = shot.kind === 'parried' ? 1.35 : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);
    ctx.drawImage(boltOf(glows, rgb), (-BOLT_WIDE / 2) * big, -12 * big, BOLT_WIDE * big, BOLT_LONG * 0.8 * big);
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'source-over';
  const danger = dangerOf(glows);

  for (const { id, x, y } of space.fire) {
    const size = 27 + 2.4 * Math.sin(now / 70 + id * 1.7);
    ctx.drawImage(danger, x - size / 2, y - size / 2, size, size);
  }

  ctx.restore();
}

/**
 * The lines the enemies aim by, closing in on where the beam will be, and the beams once they
 * burn; and the line a dart will dive along.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 * @param {number} now
 * @param {GlowSprites} glows
 * @param {boolean} still with reduced motion a beam does not flicker
 */
export function drawBeams(ctx, space, { height, nova }, now, glows, still) {
  ctx.save();

  for (const enemy of space.enemies) {
    if (enemy.kind === 'dart' && enemy.stage === 1) {
      const reach = height - enemy.y;
      const set = Math.max(0, Math.min(1, 1.3 - enemy.fireIn));
      ctx.strokeStyle = `rgba(${ENEMY_FIRE_RGB}, ${0.2 + 0.5 * set})`;
      ctx.lineWidth = 1 + set;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = still ? 0 : -now / 18;
      ctx.beginPath();
      ctx.moveTo(enemy.x + Math.sin(enemy.angle) * 26, enemy.y + Math.cos(enemy.angle) * 26);
      ctx.lineTo(enemy.x + Math.tan(enemy.angle) * reach, height);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  for (const { x, y, half, aim, hold } of space.beams) {
    if (aim > 0) {
      const near = 1 - aim / (nova?.beamAim ?? 1);
      const wide = half + (1 - near) * 34;
      ctx.fillStyle = `rgba(${ENEMY_FIRE_RGB}, ${0.05 + 0.13 * near})`;
      ctx.fillRect(x - half, y, half * 2, height - y);
      ctx.fillStyle = `rgba(${ENEMY_FIRE_RGB}, ${0.35 + 0.55 * near})`;
      ctx.fillRect(x - wide - 0.8, y, 1.6, height - y);
      ctx.fillRect(x + wide - 0.8, y, 1.6, height - y);
      // Light gathers in the muzzle.
      const glow = 8 + 26 * near;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(glows.get(ENEMY_FIRE_RGB), x - glow, y - glow, glow * 2, glow * 2);
      ctx.globalCompositeOperation = 'source-over';
      continue;
    }

    const full = nova?.beamHold ?? 1;
    const grown = Math.min(1, (full - hold) / 0.06, hold / 0.12);
    const wide = half * 2.7 * Math.max(0.1, grown) * (still ? 1 : 1 + 0.06 * Math.sin(now / 19));
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.95;
    ctx.drawImage(beamOf(glows), x - wide, y, wide * 2, height - y);
    ctx.drawImage(glows.get(ENEMY_FIRE_RGB), x - 46, y - 40, 92, 80);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.restore();
}

/**
 * Stardust: small grains of gold that twinkle, longer the faster they fly to the ship.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {number} now
 * @param {GlowSprites} glows
 */
export function drawDust(ctx, space, now, glows) {
  if (space.dust.length === 0) {
    return;
  }

  const glow = glows.get(DUST_RGB);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const { id, x, y, vx, vy } of space.dust) {
    const twinkle = 0.65 + 0.35 * Math.sin(now / 90 + hash(id, 3) * TURN);
    const size = 9 + 4 * hash(id, 5);
    ctx.globalAlpha = twinkle;
    ctx.drawImage(glow, x - size, y - size, size * 2, size * 2);
    ctx.save();
    ctx.translate(x, y);
    // A spark with four points, drawn out along its way.
    ctx.rotate(Math.atan2(vy, vx));
    ctx.fillStyle = 'rgb(248, 236, 190)';
    const long = 5.5 + Math.min(9, Math.hypot(vx, vy) * 0.012);
    ctx.beginPath();
    ctx.moveTo(-long, 0);
    ctx.lineTo(-1.2, -1.2);
    ctx.lineTo(0, -4.4);
    ctx.lineTo(1.2, -1.2);
    ctx.lineTo(4.4, 0);
    ctx.lineTo(1.2, 1.2);
    ctx.lineTo(0, 4.4);
    ctx.lineTo(-1.2, 1.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Bonuses on their way down: a capsule in the bonus's color, with its sign, rocking as it falls.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {number} now
 * @param {GlowSprites} glows
 */
export function drawLoot(ctx, space, now, glows) {
  for (const loot of space.loot) {
    const style = LOOT_STYLE[loot.kind];

    ctx.save();
    ctx.translate(loot.x, loot.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.8;
    ctx.drawImage(glows.get(style.rgb), -LOOT_WIDTH, -LOOT_HEIGHT * 1.6, LOOT_WIDTH * 2, LOOT_HEIGHT * 3.2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.rotate(Math.sin(now / 210 + loot.id) * 0.14);
    ctx.fillStyle = THEME.background;
    ctx.strokeStyle = `rgba(${style.rgb}, 0.95)`;
    ctx.lineWidth = 2;
    roundedRect(ctx, -LOOT_WIDTH / 2, -LOOT_HEIGHT / 2, LOOT_WIDTH, LOOT_HEIGHT, LOOT_HEIGHT / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `rgba(${style.rgb}, 0.28)`;
    ctx.fill();
    ctx.fillStyle = `rgb(${style.rgb})`;
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(style.glyph, 0, 1);
    ctx.restore();
  }
}

/** Each module's sign, in lines on a square from -1 to 1. */
/** @type {Readonly<Record<ModuleKind, (ctx: CanvasRenderingContext2D) => void>>} */
const SIGNS = Object.freeze({
  cannons: (ctx) => [-0.62, 0, 0.62].forEach((x) => line(ctx, [[x, 0.7], [x, x === 0 ? -0.85 : -0.35]])),
  seekers: (ctx) => {
    line(ctx, [[-0.7, 0.75], [-0.6, 0.05], [0.1, -0.15], [0.45, -0.5]]);
    line(ctx, [[-0.02, -0.72], [0.62, -0.68], [0.6, -0.04]]);
  },
  wingmen: (ctx) => [[0, -0.35, 1], [-0.68, 0.45, 0.6], [0.68, 0.45, 0.6]].forEach(([x, y, size]) => line(ctx, [[x - 0.42 * size, y + 0.42 * size], [x, y - 0.5 * size], [x + 0.42 * size, y + 0.42 * size], [x, y + 0.18 * size], [x - 0.42 * size, y + 0.42 * size]])),
  rails: (ctx) => {
    line(ctx, [[0, 0.9], [0, -0.9]]);
    line(ctx, [[-0.36, -0.5], [0, -0.92], [0.36, -0.5]]);
    line(ctx, [[-0.62, 0.36], [0.62, 0.36]]);
    line(ctx, [[-0.62, -0.06], [0.62, -0.06]]);
  },
  aegis: (ctx) => line(ctx, [[0, -0.85], [0.7, -0.5], [0.6, 0.3], [0, 0.88], [-0.6, 0.3], [-0.7, -0.5], [0, -0.85]]),
  tractor: (ctx) => {
    line(ctx, [[-0.66, -0.8], [-0.66, 0.1], [-0.36, 0.62], [0, 0.78], [0.36, 0.62], [0.66, 0.1], [0.66, -0.8]]);
    line(ctx, [[-0.9, -0.42], [-0.42, -0.42]]);
    line(ctx, [[0.42, -0.42], [0.9, -0.42]]);
  },
  capacitor: (ctx) => line(ctx, [[0.24, -0.9], [-0.44, 0.08], [0.06, 0.08], [-0.2, 0.9], [0.5, -0.16], [0, -0.16], [0.24, -0.9]]),
});

/** @param {CanvasRenderingContext2D} ctx @param {readonly (readonly number[])[]} points */
function line(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {ModuleKind} kind
 * @param {number} x
 * @param {number} y
 * @param {number} size half its width
 */
export function drawModuleSign(ctx, kind, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.strokeStyle = `rgb(${MODULE_STYLE[kind].rgb})`;
  ctx.lineWidth = 2 / size;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  SIGNS[kind](ctx);
  ctx.restore();
}

/**
 * The modules on offer, one to a third of the court. The one the ship is under stands out: that
 * is the one it will take.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 * @param {number} shipX
 * @param {GlowSprites} glows
 */
export function drawOffer(ctx, space, { width, height, nova }, shipX, glows) {
  const { offer } = space;

  if (!offer) {
    return;
  }

  const chosen = laneOf(shipX, width);
  const wide = width / offer.kinds.length;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.font = `800 15px ${FONT}`;
  ctx.strokeStyle = 'rgba(5, 6, 15, 0.8)';
  ctx.fillStyle = `rgb(${THEME.text})`;
  ctx.strokeText('CHOOSE AN UPGRADE: FLY UNDER IT', width / 2, offer.y - CARD_HEIGHT / 2 - 18);
  ctx.fillText('CHOOSE AN UPGRADE: FLY UNDER IT', width / 2, offer.y - CARD_HEIGHT / 2 - 18);

  offer.kinds.forEach((kind, lane) => {
    const { rgb, label, note } = MODULE_STYLE[kind];
    const here = lane === chosen;
    const middle = wide * (lane + 0.5);
    const top = offer.y - CARD_HEIGHT / 2;

    if (here) {
      const way = ctx.createLinearGradient(0, offer.y, 0, height);
      way.addColorStop(0, `rgba(${rgb}, 0.2)`);
      way.addColorStop(1, `rgba(${rgb}, 0.05)`);
      ctx.fillStyle = way;
      ctx.fillRect(wide * lane, offer.y, wide, height - offer.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      ctx.drawImage(glows.get(rgb), middle - CARD_WIDTH * 0.8, offer.y - CARD_HEIGHT, CARD_WIDTH * 1.6, CARD_HEIGHT * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.globalAlpha = here ? 1 : 0.62;
    ctx.fillStyle = 'rgba(8, 10, 24, 0.86)';
    roundedRect(ctx, middle - CARD_WIDTH / 2, top, CARD_WIDTH, CARD_HEIGHT, 12);
    ctx.fill();
    ctx.strokeStyle = `rgba(${rgb}, ${here ? 0.95 : 0.4})`;
    ctx.lineWidth = here ? 2.5 : 1.5;
    ctx.stroke();
    drawModuleSign(ctx, kind, middle, top + 27, 14);
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText(label, middle, top + 55);
    ctx.fillStyle = 'rgba(214, 218, 240, 0.85)';
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText(note, middle, top + 71);

    // How far it is built up already, and how far this would take it.
    const most = nova?.modules[kind] ?? 1;
    const level = space.modules[kind];

    for (let step = 0; step < most; step += 1) {
      ctx.fillStyle = step < level ? `rgb(${rgb})` : step === level ? `rgba(${rgb}, 0.55)` : 'rgba(148, 163, 184, 0.28)';
      ctx.fillRect(middle - (most * 14 - 4) / 2 + step * 14, top + 82, 10, 3);
    }
  });

  ctx.restore();
}
