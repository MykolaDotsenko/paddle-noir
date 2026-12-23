import { SIGN_RGB } from './abyss-style.js';

/**
 * The sign of each arm and gift of the Abyss game: on the cards, and on the board beside how far
 * it has come.
 *
 * @import { ArmKind, GiftKind } from '../../domain/types.js'
 */

const TURN = Math.PI * 2;

/** @typedef {(ctx: CanvasRenderingContext2D) => void} Sign strokes and fills within 1 of the middle */

/** @param {CanvasRenderingContext2D} ctx @param {readonly (readonly [number, number])[]} points @param {boolean} [filled] */
function path(ctx, points, filled = false) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));

  if (filled) {
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.stroke();
  }
}

/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} r @param {boolean} [filled] */
function dot(ctx, x, y, r, filled = true) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TURN);

  if (filled) {
    ctx.fill();
  } else {
    ctx.stroke();
  }
}

/** @type {Readonly<Record<ArmKind | GiftKind | 'snack', Sign>>} */
const SIGNS = Object.freeze({
  spark(ctx) {
    for (let ray = 0; ray < 8; ray += 1) {
      const angle = (ray / 8) * TURN;
      const out = ray % 2 === 0 ? 0.95 : 0.62;
      path(ctx, [[Math.cos(angle) * 0.34, Math.sin(angle) * 0.34], [Math.cos(angle) * out, Math.sin(angle) * out]]);
    }
    dot(ctx, 0, 0, 0.2);
  },
  arc(ctx) {
    path(ctx, [[0.24, -0.98], [-0.52, 0.12], [-0.06, 0.12], [-0.24, 0.98], [0.52, -0.2], [0.06, -0.2]], true);
  },
  ember(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -0.98);
    ctx.bezierCurveTo(0.2, -0.5, 0.74, -0.2, 0.66, 0.34);
    ctx.bezierCurveTo(0.58, 0.86, 0.2, 0.96, 0, 0.96);
    ctx.bezierCurveTo(-0.3, 0.96, -0.66, 0.74, -0.66, 0.3);
    ctx.bezierCurveTo(-0.66, 0, -0.44, -0.16, -0.36, -0.42);
    ctx.bezierCurveTo(-0.2, -0.2, -0.12, -0.16, -0.08, -0.3);
    ctx.bezierCurveTo(-0.02, -0.5, -0.12, -0.7, 0, -0.98);
    ctx.fill();
  },
  drones(ctx) {
    dot(ctx, 0, 0.1, 0.3);
    for (const side of [-1, 1]) {
      path(ctx, [[side * 0.24, 0], [side * 0.66, -0.36]]);
      path(ctx, [[side * 0.36, -0.5], [side * 0.98, -0.5]]);
      path(ctx, [[side * 0.2, 0.36], [side * 0.42, 0.72]]);
    }
  },
  frost(ctx) {
    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm / 6) * TURN);
      path(ctx, [[0, 0], [0, -0.95]]);
      path(ctx, [[-0.24, -0.82], [0, -0.56], [0.24, -0.82]]);
      ctx.restore();
    }
  },
  rebound(ctx) {
    dot(ctx, 0, 0, 0.78, false);
    dot(ctx, 0, 0, 0.3);
    for (let tooth = 0; tooth < 6; tooth += 1) {
      const angle = (tooth / 6) * TURN;
      path(ctx, [[Math.cos(angle) * 0.78, Math.sin(angle) * 0.78], [Math.cos(angle + 0.26) * 1.04, Math.sin(angle + 0.26) * 1.04]]);
    }
  },
  might(ctx) {
    path(ctx, [[-0.62, -0.5], [0.34, -0.5], [0.66, -0.2], [0.66, 0.34], [0.3, 0.62], [-0.62, 0.62]], true);
    path(ctx, [[-0.92, -0.5], [-0.92, 0.62]]);
  },
  haste(ctx) {
    dot(ctx, 0, 0.08, 0.76, false);
    path(ctx, [[0, -0.36], [0, 0.08], [0.36, 0.3]]);
    path(ctx, [[-0.26, -0.96], [0.26, -0.96]]);
  },
  vigor(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, 0.84);
    ctx.bezierCurveTo(-1.3, -0.1, -0.76, -1.02, 0, -0.42);
    ctx.bezierCurveTo(0.76, -1.02, 1.3, -0.1, 0, 0.84);
    ctx.fill();
  },
  stride(ctx) {
    path(ctx, [[-0.5, -0.86], [0.02, -0.86], [0.02, 0.1], [0.82, 0.34], [0.86, 0.72], [-0.5, 0.72]], true);
    path(ctx, [[-0.96, -0.4], [-0.7, -0.4]]);
    path(ctx, [[-0.96, 0.06], [-0.7, 0.06]]);
  },
  magnet(ctx) {
    ctx.lineWidth *= 2;
    ctx.beginPath();
    ctx.moveTo(-0.56, -0.78);
    ctx.lineTo(-0.56, 0.1);
    ctx.arc(0, 0.1, 0.56, Math.PI, 0, true);
    ctx.lineTo(0.56, -0.78);
    ctx.stroke();
  },
  bond(ctx) {
    dot(ctx, 0, 0.36, 0.42);
    for (const [x, y] of [[-0.66, -0.1], [-0.26, -0.56], [0.26, -0.56], [0.66, -0.1]]) {
      dot(ctx, x, y, 0.21);
    }
  },
  snack(ctx) {
    path(ctx, [[-0.6, -0.2], [0.6, -0.2], [0.42, 0.9], [-0.42, 0.9]], true);
    for (const x of [-0.4, 0, 0.4]) {
      path(ctx, [[x, -0.4], [x * 1.3, -0.96]]);
    }
  },
});

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} kind
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {string} [rgb]
 */
export function drawSign(ctx, kind, x, y, r, rgb) {
  const known = /** @type {keyof typeof SIGNS} */ (kind);
  const color = `rgb(${rgb ?? SIGN_RGB[known]})`;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.lineWidth = 0.19;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  SIGNS[known]?.(ctx);
  ctx.restore();
}
