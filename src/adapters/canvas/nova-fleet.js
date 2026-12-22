import { WINGS } from '../../domain/nova.js';
import { FLEET } from '../model/fleet.js';
import { placeOf } from '../model/render.js';
import { ENEMY_RGB, LOOT_STYLE, roundedRect, SUPER_STYLE, THEME } from './theme.js';

/**
 * Everything that flies in the Nova game, on the canvas: pictures of the models from the studio,
 * with their engines burning, or plain outlines where there is no studio. Also the ship's shield,
 * its roll and the glint of a hit.
 *
 * @import { BossLook, Enemy, EnemyKind, GameConfig, GameState, NovaState } from '../../domain/types.js'
 * @import { FleetKind } from '../model/fleet.js'
 * @import { Light } from '../model/render.js'
 * @import { GlowSprites } from './court.js'
 *
 * @typedef {{ key: string, light: Light }} World
 *
 * @typedef {object} Figure how a kind is shown
 * @property {FleetKind} model
 * @property {number} size board units to one of the model's own
 * @property {string} paint "r, g, b"
 * @property {string} glow "r, g, b"
 * @property {readonly (readonly [number, number])[]} [engines] where on the model its engines are, across and along
 * @property {number} [flame] how long they burn, in board units
 */

const TURN = Math.PI * 2;
/** An enemy leans this much for each board unit a second it moves aside. */
const LEAN = 0.0022;
const MOST_LEAN = 0.42;
/** A hurt enemy this tough shows how much it has left. */
const GAUGED = 6;
const FLAME_WIDE = 32;
const FLAME_LONG = 96;
const EXHAUST = '255, 150, 70';

/** @type {Readonly<Record<Exclude<EnemyKind, 'boss'> | BossLook | 'ship' | 'wingman', Figure>>} */
export const FIGURES = Object.freeze({
  ship: { model: 'ship', size: 0.78, paint: '64, 150, 190', glow: '80, 210, 255', engines: [[-9.4, -21], [9.4, -21]], flame: 26 },
  wingman: { model: 'wingman', size: 0.66, paint: '64, 150, 190', glow: '80, 210, 255', engines: [[0, -17]], flame: 14 },
  rock: { model: 'rock', size: 1.02, paint: '126, 112, 110', glow: '0, 0, 0' },
  pebble: { model: 'stone', size: 0.58, paint: '128, 112, 104', glow: '0, 0, 0' },
  crystal: { model: 'crystal', size: 1.24, paint: '80, 226, 220', glow: '0, 0, 0' },
  pod: { model: 'pod', size: 1.16, paint: '200, 140, 40', glow: '255, 120, 50' },
  meteor: { model: 'meteor', size: 0.72, paint: '70, 52, 50', glow: '0, 0, 0' },
  drone: { model: 'drone', size: 0.82, paint: '196, 60, 132', glow: '255, 90, 170', engines: [[-4, -16], [4, -16]], flame: 10 },
  dart: { model: 'dart', size: 0.86, paint: '206, 72, 40', glow: '255, 120, 60', engines: [[0, -20]], flame: 16 },
  gunship: { model: 'gunship', size: 0.9, paint: '196, 134, 40', glow: '255, 180, 60', engines: [[-6.4, -25], [0, -25], [6.4, -25]], flame: 11 },
  lancer: { model: 'lancer', size: 1, paint: '134, 64, 196', glow: '255, 80, 90', engines: [[-22, -28], [22, -28]], flame: 11 },
  turret: { model: 'turret', size: 0.92, paint: '126, 60, 50', glow: '255, 90, 60' },
  goliath: { model: 'goliath', size: 2.04, paint: '96, 74, 68', glow: '0, 0, 0' },
  queen: { model: 'queen', size: 2.1, paint: '156, 50, 134', glow: '255, 90, 170', engines: [[-4.2, -23], [4.2, -23]], flame: 26 },
  longbow: { model: 'longbow', size: 2.05, paint: '114, 62, 176', glow: '255, 80, 90', engines: [[-9, -27], [9, -27]], flame: 28 },
  warden: { model: 'warden', size: 2.1, paint: '72, 112, 122', glow: '255, 140, 60', engines: [[-20, -25], [-12, -25], [12, -25], [20, -25]], flame: 24 },
  dreadnought: { model: 'dreadnought', size: 2.02, paint: '136, 38, 42', glow: '255, 70, 60', engines: [[-57, -31], [-16, -28], [-6, -28], [6, -28], [16, -28], [57, -31]], flame: 28 },
});

/** The other shapes rocks come in. */
/** @type {readonly FleetKind[]} */
const ROCKS = Object.freeze(['rock', 'boulder', 'stone']);

/** Outlines for where there is no studio, in shares of an enemy's half width and half height. */
/** @type {Readonly<Record<string, readonly (readonly [number, number])[]>>} */
const OUTLINES = Object.freeze({
  drone: [[0, 1], [1, -1], [0, -0.35], [-1, -1]],
  dart: [[0, 1.2], [0.9, -1], [0, -0.6], [-0.9, -1]],
  gunship: [[-1, -0.4], [-0.45, -1], [0.45, -1], [1, -0.4], [0.6, 0.6], [0, 1], [-0.6, 0.6]],
  lancer: [[-1, -0.8], [0, -1], [1, -0.8], [0.25, 0.1], [0.2, 1], [-0.2, 1], [-0.25, 0.1]],
  pod: [[-0.7, -1], [0.7, -1], [0.7, 1], [-0.7, 1]],
  crystal: [[0, -1], [0.7, -0.3], [0.5, 0.8], [-0.5, 0.8], [-0.7, -0.3]],
  boss: [[-1, 0], [-0.7, -1], [0.7, -1], [1, 0], [0.55, 1], [0.2, 0.7], [0, 1.25], [-0.2, 0.7], [-0.55, 1]],
  round: Array.from({ length: 9 }, (_, corner) => {
    const reach = corner % 2 === 0 ? 1 : 0.84;
    return /** @type {const} */ ([Math.cos((corner / 9) * TURN) * reach, Math.sin((corner / 9) * TURN) * reach]);
  }),
});

/**
 * A flame, painted once for each color: pale at its root, and gone at its tip.
 *
 * @param {GlowSprites} glows
 * @param {string} rgb "r, g, b"
 */
function flameOf(glows, rgb) {
  return glows.layer(`flame ${rgb}`, rgb, FLAME_WIDE, FLAME_LONG, (ctx) => {
    ctx.translate(FLAME_WIDE / 2, 0);

    for (const [wide, long, color, alpha] of /** @type {const} */ ([[1, 1, rgb, 0.55], [0.62, 0.72, rgb, 0.8], [0.34, 0.46, '255, 236, 200', 0.9]])) {
      ctx.save();
      ctx.scale((FLAME_WIDE / 2) * wide, FLAME_LONG * long);
      const light = ctx.createRadialGradient(0, 0.12, 0, 0, 0.12, 1);
      light.addColorStop(0, `rgba(${color}, ${alpha})`);
      light.addColorStop(0.35, `rgba(${color}, ${alpha * 0.45})`);
      light.addColorStop(0.88, `rgba(${color}, 0)`);
      ctx.fillStyle = light;
      ctx.fillRect(-1, 0, 2, 1);
      ctx.restore();
    }
  });
}

/**
 * A flame from a point.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {{ x: number, y: number, wide: number, long: number, angle: number, rgb?: string }} flame
 *   its angle is 0 for one that points down the board
 */
export function drawFlame(ctx, glows, { x, y, wide, long, angle, rgb = EXHAUST }) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(flameOf(glows, rgb), -wide / 2, 0, wide, long);
  ctx.restore();
}

/**
 * The picture of a figure, with its engines burning under it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {Figure} figure
 * @param {{ x: number, y: number, turn: number, tilt?: number, kit?: number, model?: FleetKind, glint?: number, burn?: number }} how
 *   `turn` is how it is turned in its picture, `tilt` how the picture is turned on the board,
 *   `glint` how brightly a hit shows on it, and `burn` how hard its engines work, 1 as a rule
 * @returns {boolean} whether there was a picture
 */
function drawFigure(ctx, glows, world, figure, { x, y, turn, tilt = 0, kit = 0, model = figure.model, glint = 0, burn = 1 }) {
  const shot = glows.studio?.figure({ kind: model, paint: figure.paint, glow: figure.glow, kit }, world, figure.size, turn);

  if (!shot) {
    return false;
  }

  const { raise, yaw, turns } = FLEET[model];
  const spins = turns === 'yaw' || turns === 'slow';
  // What the nearest picture is off by, the board makes up for, so a rock spins smoothly.
  const off = spins ? turn - shot.roll : 0;
  const rest = off - TURN * Math.round(off / TURN);
  const fit = figure.size / shot.scale;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt + rest);

  if (figure.engines && figure.flame) {
    const pose = { raise, yaw, roll: turn };

    for (const [across, along] of figure.engines) {
      const at = placeOf(pose, [across, 0, along]);
      const wide = figure.flame * 0.36 + 3;
      drawFlame(ctx, glows, { x: at.x * figure.size, y: at.y * figure.size, wide, long: figure.flame * burn, angle: yaw === 0 ? 0 : Math.PI });
    }
  }

  const [left, top, wide, high] = [-shot.x * fit, -shot.y * fit, shot.canvas.width * fit, shot.canvas.height * fit];
  ctx.drawImage(shot.canvas, left, top, wide, high);

  if (glint > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = glint;
    ctx.drawImage(shot.canvas, left, top, wide, high);
  }

  ctx.restore();
  return true;
}

/**
 * Asks for the pictures of what a sector will send before it does, so that nothing arrives as an
 * outline.
 *
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {GameConfig} config
 * @param {number} sector
 */
export function prepareFleet({ studio }, world, { nova }, sector) {
  const layout = nova?.sectors[sector];

  if (!studio || !layout) {
    return;
  }

  /** @type {Set<Figure>} */
  const wanted = new Set(layout.waves.map(({ kind }) => FIGURES[/** @type {Exclude<EnemyKind, 'boss'>} */ (kind)]));

  if (layout.boss) {
    wanted.add(FIGURES[layout.boss.look]);

    if (layout.boss.turrets.length > 0) {
      wanted.add(FIGURES.turret);
    }
  }

  for (const figure of wanted) {
    studio.figure({ kind: figure.model, paint: figure.paint, glow: figure.glow }, world, figure.size);
  }
}

/**
 * An enemy as an outline, where there is no picture of it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Enemy} enemy
 */
function drawOutline(ctx, enemy) {
  const rgb = ENEMY_RGB[enemy.kind];
  const outline = OUTLINES[enemy.kind] ?? OUTLINES.round;

  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.rotate(OUTLINES[enemy.kind] ? 0 : enemy.angle);
  ctx.beginPath();
  outline.forEach(([x, y], corner) => (corner === 0 ? ctx.moveTo(x * enemy.rx, y * enemy.ry) : ctx.lineTo(x * enemy.rx, y * enemy.ry)));
  ctx.closePath();
  ctx.fillStyle = THEME.background;
  ctx.fill();
  ctx.fillStyle = `rgba(${rgb}, 0.2)`;
  ctx.fill();
  ctx.strokeStyle = `rgb(${rgb})`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = enemy.kind === 'boss' ? 3 : 2;
  ctx.stroke();
  ctx.restore();
}

/**
 * How an enemy is turned: rocks spin, a turret and a dart point where they aim, the rest lean
 * into their turns.
 *
 * @param {Enemy} enemy
 * @returns {{ turn: number, tilt: number }}
 */
function turnOf(enemy) {
  switch (enemy.kind) {
    case 'drone':
    case 'gunship':
    case 'lancer':
      return { turn: Math.max(-MOST_LEAN, Math.min(MOST_LEAN, enemy.vx * LEAN)), tilt: 0 };
    case 'dart':
      return { turn: 0, tilt: -enemy.angle };
    case 'turret':
      return { turn: -enemy.angle, tilt: 0 };
    case 'boss':
      return { turn: Math.max(-0.26, Math.min(0.26, enemy.vx * 0.0026)), tilt: 0 };
    default:
      return { turn: enemy.angle, tilt: 0 };
  }
}

/**
 * Every enemy, the boss under its turrets.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {NovaState} space
 * @param {GameConfig} config
 * @param {number} now
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {ReadonlyMap<number, number>} glints how brightly a hit shows on each, by its id
 */
export function drawEnemies(ctx, space, config, now, glows, world, glints) {
  const look = config.nova?.sectors[space.sector].boss?.look ?? 'dreadnought';

  for (const enemy of space.enemies) {
    const { kind, id, x, y } = enemy;
    const boss = kind === 'boss';
    const figure = FIGURES[boss ? look : kind];
    const rgb = ENEMY_RGB[kind];
    const slow = boss && look === 'goliath';

    // Its light on the space round it: enough to pick it out of the sky behind.
    if (kind !== 'rock' && kind !== 'pebble') {
      const reach = Math.max(enemy.rx, enemy.ry) * (kind === 'crystal' || kind === 'pod' ? 2.5 : 2);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = kind === 'pod' ? 0.34 + 0.16 * Math.sin(now / 160 + id) : kind === 'crystal' ? 0.42 : 0.26;
      ctx.drawImage(glows.get(rgb), x - reach, y - reach, reach * 2, reach * 2);
      ctx.restore();
    }

    if (kind === 'meteor') {
      drawFlame(ctx, glows, { x, y: y + 6, wide: 46, long: 92, angle: Math.PI - enemy.vx * 0.004 });
    }

    const { turn, tilt } = turnOf(enemy);
    const drawn = drawFigure(ctx, glows, world, figure, {
      x, y, tilt,
      turn: slow ? enemy.age * 0.16 : turn,
      model: kind === 'rock' ? ROCKS[id % ROCKS.length] : figure.model,
      glint: glints.get(id) ?? 0,
      burn: kind === 'dart' && enemy.stage === 2 ? 3 : 1 + 0.12 * Math.sin(now / 45 + id * 2),
    });

    if (!drawn) {
      drawOutline(ctx, enemy);
    }

    if (!boss && enemy.maxHp >= GAUGED && enemy.hp < enemy.maxHp) {
      const wide = enemy.rx * 1.5;
      const top = y - enemy.ry - 15;
      ctx.fillStyle = 'rgba(5, 6, 15, 0.7)';
      ctx.fillRect(x - wide / 2 - 1, top - 1, wide + 2, 5);
      ctx.fillStyle = `rgb(${rgb})`;
      ctx.fillRect(x - wide / 2, top, wide * Math.max(0, enemy.hp / enemy.maxHp), 3);
    }
  }
}

/**
 * A light on the ship's back in the paddles' own core color, in the middle of the paddle's row:
 * what the eye and the tests find the ship by. Nothing may dim it, so it is lit last of all.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 */
export function lightLamp(ctx, x, y) {
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = THEME.side.player.core;
  roundedRect(ctx, x - 2.4, y - 5, 4.8, 10, 2.4);
  ctx.fill();
}

/**
 * The ship and its wingmen: leaning into its turns, rolling right over in a barrel roll, faint as
 * a phantom or just after a hit, with its shield round it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {GameState} state
 * @param {{ x: number, y: number }} at
 * @param {GameConfig} config
 * @param {number} now
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {{ lean: number, rush: number, still: boolean }} view
 */
export function drawShip(ctx, state, { x, y }, config, now, glows, world, { lean, rush, still }) {
  const space = /** @type {NovaState} */ (state.nova);
  const colors = THEME.side.player;
  const { modules, roll } = space;
  const seconds = config.nova?.rollSeconds ?? 1;
  const over = roll > 0 ? 1 - roll / seconds : 0;
  // It starts and ends its roll gently.
  const rolled = space.rollWay * TURN * over * over * (3 - 2 * over);
  const blinking = space.invulnerable > 0 && (still || Math.floor(now / 90) % 2 === 0);
  const faint = space.cloak > 0 ? 0.4 : blinking ? 0.42 : 1;
  const burn = (1 + 0.1 * Math.sin(now / 37)) * (1 + rush * 1.6);

  ctx.save();
  ctx.globalAlpha = faint;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = faint * 0.4;
  ctx.drawImage(glows.get(colors.rgb), x - 44, y - 34, 88, 78);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = faint;

  WINGS.slice(0, modules.wingmen).forEach(([dx, dy], index) => {
    const bob = still ? 0 : Math.sin(now / 420 + index * 2.4) * 2;
    drawFigure(ctx, glows, world, FIGURES.wingman, { x: x + dx, y: y + dy + bob, turn: lean * 0.9, burn });
  });

  const kit = Math.min(3, modules.cannons) + (modules.seekers > 0 ? 4 : 0);

  if (!drawFigure(ctx, glows, world, FIGURES.ship, { x, y, turn: roll > 0 ? rolled : lean, kit, burn })) {
    drawPlainShip(ctx, x, y);
  }

  ctx.restore();

  if (roll > 0) {
    // The air it stirs: arcs that fly round it, bright as it is at its fastest.
    const strength = Math.sin(over * Math.PI);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const half of [0, Math.PI]) {
      const from = rolled + half;
      ctx.strokeStyle = `rgba(${colors.rgb}, ${0.55 * strength})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y - 2, 33, from, from + 1.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (space.cloak > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(${SUPER_STYLE.phantom.rgb}, ${still ? 0.6 : 0.5 + 0.3 * Math.sin(now / 110)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y - 2, 34, 0, TURN);
    ctx.stroke();
    ctx.restore();
  }

  if (space.shield > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(shieldOf(glows), x - 40, y - 42, 80, 80);
    ctx.restore();
  }
}

/** @param {GlowSprites} glows @returns {HTMLCanvasElement} a bubble, bright along its edge and at one shoulder */
function shieldOf(glows) {
  const { rgb } = LOOT_STYLE.shield;

  return glows.layer('nova shield', rgb, 160, 160, (ctx) => {
    const bubble = ctx.createRadialGradient(80, 80, 40, 80, 80, 78);
    bubble.addColorStop(0, `rgba(${rgb}, 0)`);
    bubble.addColorStop(0.72, `rgba(${rgb}, 0.16)`);
    bubble.addColorStop(0.94, `rgba(${rgb}, 0.75)`);
    bubble.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = bubble;
    ctx.fillRect(0, 0, 160, 160);
    ctx.strokeStyle = 'rgba(228, 214, 250, 0.5)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(80, 80, 66, -2.5, -1.8);
    ctx.stroke();
  });
}

/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y */
function drawPlainShip(ctx, x, y) {
  const colors = THEME.side.player;

  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  [[0, -24], [22, 14], [7, 8], [0, 14], [-7, 8], [-22, 14]].forEach(([dx, dy], corner) => (corner === 0 ? ctx.moveTo(dx, dy) : ctx.lineTo(dx, dy)));
  ctx.closePath();
  ctx.fillStyle = THEME.background;
  ctx.fill();
  ctx.fillStyle = `rgba(${colors.rgb}, 0.3)`;
  ctx.fill();
  ctx.strokeStyle = colors.body;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}
