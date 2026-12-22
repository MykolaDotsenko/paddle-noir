import { inTrench } from '../../domain/warp.js';
import { drawTrackLighting } from './warp-lighting.js';
import { fogLevel, hash, PAD } from './warp-scenery.js';

/**
 * The lane of the Warp game: a slab of dark glass that hums. Under its surface is a mesh of
 * cells that light up under whatever flies over them; down its middle runs the rail the craft
 * ride on, with pulses racing ahead along it; and along both edges stand walls with a strip of
 * light on top, which rise on the outside of a bend into a bank and carry chevrons that run the
 * way it turns, so a bend is read long before it is flown.
 *
 * A stretch at a time is painted, from the farthest to the nearest, among everything else.
 *
 * @import { WarpConfig } from '../../domain/types.js'
 * @import { Scene, Spot, Sprite } from './warp-scenery.js'
 *
 * @typedef {{ left: Spot, right: Spot, stretch: number }} Row the lane's two edges at the start of a stretch
 * @typedef {{ x: number, y: number }} Place
 */

/** How far ahead the lane is drawn, in stretches. */
export const DRAW_STRETCHES = 64;
/** The lane's edge, rumble strips and all, in half lanes from its middle. */
export const LANE = 1.08;
/** The walls: how high on a straight, how much higher outside the hardest bend, and how thick, in half lanes. */
const WALL = 0.075;
const BANK = 0.17;
const THICK = 0.055;
/** How high the walls of a trench rise, in half lanes. */
const TRENCH = 1.05;
/** A bend this hard, of the courses' own measure, banks the wall all the way. */
const HARD_BEND = 3.2;
/** Bends gentler than this get no chevrons. */
const CHEVRON_BEND = 1.1;
/** The mesh: how wide a cell is, in half lanes, and how small on the board it is still drawn. */
const CELL = 0.36;
const CELL_SCALE = 0.17;
/** How far round a craft the cells light up, in cells, and how brightly. */
const TOUCH = 1.75;
const GLOW = 0.24;
/** Streets of light on open ground, in half lanes from the lane's middle. */
const STREETS = Object.freeze([-8.2, -5.2, -2.5, 2.5, 5.2, 8.2]);
const CHECKER = 'rgba(226, 232, 240, 0.85)';

/**
 * The lane, a piece a stretch: each is painted in its turn among everything else, far to near.
 *
 * @param {Scene} scene
 * @returns {Sprite[]}
 */
export function lanePieces(scene) {
  const { view } = scene;
  const first = Math.floor(view.eye / view.segment);
  /** @type {Row[]} */
  const rows = [];

  for (let stretch = first; stretch <= first + DRAW_STRETCHES; stretch += 1) {
    const left = view.project(stretch * view.segment, -LANE);
    const right = view.project(stretch * view.segment, LANE);

    if (left && right) {
      rows.push({ left, right, stretch });
    }
  }

  return rows.slice(1).map((far, index) => ({ depth: far.left.depth, draw: () => drawPiece(scene, rows[index], far) }));
}

/**
 * @param {Row} row
 * @param {number} share from 0 at the lane's left edge to 1 at its right
 * @returns {Place} that far across the lane there
 */
export function inset(row, share) {
  return { x: row.left.x + (row.right.x - row.left.x) * share, y: row.left.y };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Place} a
 * @param {Place} b
 * @param {Place} c
 * @param {Place} d
 * @param {string} color
 */
export function quad(ctx, a, b, c, d, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
}

/**
 * @param {Row} row
 * @param {number} across in half lanes from the lane's middle
 * @param {number} [up] in half lanes
 * @returns {Place}
 */
function at(row, across, up = 0) {
  const unit = (row.right.x - row.left.x) / (LANE * 2);
  return { x: (row.left.x + row.right.x) / 2 + across * unit, y: row.left.y - up * unit };
}

/** @param {Place} a @param {Place} b @param {number} share @returns {Place} */
const between = (a, b, share) => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });

/**
 * A stretch of the course: the ground it lies on, or the slab's own side where it hangs in the
 * air; its surface and what shines in it; its rumble strips; and its walls. A stretch over a
 * crest, facing away, is not there to be seen.
 *
 * @param {Scene} scene
 * @param {Row} near
 * @param {Row} far
 */
function drawPiece(scene, near, far) {
  const { ctx, palette, race, view } = scene;

  if (far.left.y >= near.left.y) {
    return;
  }

  const level = fogLevel(far.left.depth);
  const { stretch } = near;

  if (palette.ground) {
    drawGround(scene, near, far, level);
  } else {
    // The slab, seen from the side in a bend, and the light under it.
    for (const side of [-1, 1]) {
      const [a, b] = [at(near, side * (LANE + THICK)), at(far, side * (LANE + THICK))];
      const drop = 0.13;
      quad(ctx, a, b, at(far, side * (LANE + THICK * 0.4), -drop), at(near, side * (LANE + THICK * 0.4), -drop), palette.skirt);
      ctx.strokeStyle = palette.edgeGlow;
      ctx.lineWidth = Math.max(0.8, 2.6 * near.left.scale);
      ctx.beginPath();
      const [c, d] = [at(near, side * (LANE + THICK * 0.7), -drop * 0.55), at(far, side * (LANE + THICK * 0.7), -drop * 0.55)];
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }
  }

  quad(ctx, near.left, near.right, far.right, far.left, palette.lane[(Math.floor(stretch / 3) & 1)][level]);
  drawTrackLighting(scene, near, far);
  drawMesh(scene, near, far);
  drawTrails(scene, near, far);
  drawRail(scene, near, far);

  if (stretch * view.segment <= race.course.length && far.stretch * view.segment > race.course.length) {
    for (let square = 0; square < 12; square += 2) {
      quad(ctx, inset(near, square / 12), inset(near, (square + 1) / 12), inset(far, (square + 1) / 12), inset(far, square / 12), CHECKER);
    }
  }

  drawWalls(scene, near, far, level);

  if (inTrench(/** @type {WarpConfig} */ (scene.config.warp).courses[race.race], stretch * view.segment)) {
    drawTrenchWalls(scene, near, far, level);
  }
}

/**
 * The walls of a trench: steep, plated, dug in with ducts and lit from their foot and their
 * rim, high enough to shut out whatever is beyond them.
 *
 * @param {Scene} scene
 * @param {Row} near
 * @param {Row} far
 * @param {number} level
 */
function drawTrenchWalls({ ctx, look, palette, now, still }, near, far, level) {
  const { stretch } = near;
  const { scale } = near.left;
  const base = LANE + THICK;
  const pulse = Math.max(0, 1 - ((((stretch - (still ? 0 : now / 45)) % 24) + 24) % 24) / 6);

  for (const side of [-1, 1]) {
    /** @param {Row} row @param {number} up a share of the wall's height */
    const place = (row, up) => at(row, side * (base + 0.3 * up), WALL + (TRENCH - WALL) * up);
    const shade = hash(stretch >> 1, side + 40) > 0.5 ? palette.wall[level] : palette.trench[level];
    quad(ctx, place(near, 0), place(far, 0), place(far, 1), place(near, 1), shade);

    if (scale > 0.09) {
      // A ledge a third of the way up, plates over it, and a duct in every few of them.
      quad(ctx, place(near, 0.3), place(far, 0.3), place(far, 0.36), place(near, 0.36), palette.wallTop[level]);
      ctx.strokeStyle = 'rgba(3, 5, 14, 0.6)';
      ctx.lineWidth = Math.max(0.6, 1.8 * scale);
      ctx.beginPath();

      if (stretch % 2 === 0) {
        const [foot, rim] = [place(near, 0), place(near, 1)];
        ctx.moveTo(foot.x, foot.y);
        ctx.lineTo(rim.x, rim.y);
      }

      const [from, to] = [place(near, 0.7), place(far, 0.7)];
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();

      if (hash(stretch, side + 44) > 0.7) {
        const [a, b, c, d] = [[near, 0.44], [far, 0.44], [far, 0.62], [near, 0.62]].map(([row, up]) => place(/** @type {Row} */ (row), /** @type {number} */ (up)));
        quad(ctx, a, b, c, d, hash(stretch, side + 47) > 0.5 ? `rgba(${look.stripe}, 0.55)` : 'rgba(3, 5, 14, 0.75)');
      }
    }

    // Light along its rim, and pulses that run in it toward the shaft.
    const [a, b] = [place(near, 1), place(far, 1)];
    ctx.lineCap = 'round';

    for (const [width, style] of /** @type {[number, string][]} */ ([[Math.max(2, 8 * scale), `rgba(${look.stripe}, ${0.2 + 0.5 * pulse})`], [Math.max(0.9, 2.2 * scale), `rgba(${look.stripe}, 0.95)`]])) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
}

/**
 * Open ground: dark, uneven, with streets of light across a city's and fire in a foundry's.
 *
 * @param {Scene} scene
 * @param {Row} near
 * @param {Row} far
 * @param {number} level
 */
function drawGround({ ctx, palette, look, config, now, still }, near, far, level) {
  const ground = /** @type {readonly (readonly string[])[]} */ (palette.ground);
  const { stretch } = near;
  ctx.fillStyle = ground[1][level];
  ctx.fillRect(-PAD, far.left.y, config.width + PAD * 2, near.left.y - far.left.y + 1);

  // Lie of the land: broad patches a shade lighter, the same every time.
  for (const side of [-1, 1]) {
    const from = side * (1.5 + hash(stretch >> 1, 24 + side) * 5);
    const to = from + side * (0.8 + hash(stretch >> 1, 27 + side) * 3.4);
    quad(ctx, at(near, from), at(near, to), at(far, to), at(far, from), ground[0][level]);
  }

  if (look.biome === 'lava' && hash(stretch >> 2, 33) > 0.45) {
    // A fissure, glowing.
    const side = hash(stretch >> 2, 34) > 0.5 ? 1 : -1;
    const run = side * (1.7 + hash(stretch >> 2, 35) * 3);
    const [a, b] = [at(near, run + hash(stretch, 36) * 0.4), at(far, run + hash(stretch + 1, 36) * 0.4)];
    ctx.strokeStyle = `rgba(249, 115, 22, ${0.75 - level * 0.07})`;
    ctx.lineWidth = Math.max(1, 5 * near.left.scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    return;
  }

  if (look.skyline !== 'city') {
    return;
  }

  // Streets running beside the lane, and the lights that move along them.
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = Math.max(0.7, 1.6 * near.left.scale);
  ctx.beginPath();

  for (const street of STREETS) {
    const [a, b] = [at(near, street), at(far, street)];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }

  if (stretch % 9 === 0) {
    ctx.moveTo(-PAD, near.left.y);
    ctx.lineTo(config.width + PAD, near.left.y);
  }

  ctx.stroke();

  for (const [index, street] of STREETS.entries()) {
    const flow = index % 2 === 0 ? 1 : -1;
    const beat = Math.floor(stretch - (still ? 0 : now / 70) * flow + index * 5);

    if (((beat % 13) + 13) % 13 === 0) {
      const [a, b] = [at(near, street), at(far, street)];
      ctx.strokeStyle = `rgba(${flow > 0 ? look.ring : look.haze}, 0.85)`;
      ctx.lineWidth = Math.max(1, 3.4 * near.left.scale);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
}

/**
 * The mesh under the surface: a stretch is a row of six-sided cells, every other row half a
 * cell across, and those near a craft glow in its light.
 *
 * @param {Scene} scene
 * @param {Row} near
 * @param {Row} far
 */
function drawMesh({ ctx, look, view, lit = [] }, near, far) {
  const { scale } = near.left;

  if (scale < CELL_SCALE) {
    return;
  }

  const { stretch } = near;
  const odd = stretch & 1;
  const across = Math.ceil(LANE / CELL);
  const strength = Math.min(1, (scale - CELL_SCALE) * 3.2);

  for (const { x, z, rgb } of lit) {
    // Counted from the middle of the row's cells.
    const along = z / view.segment - stretch - 0.35;

    if (Math.abs(along) > TOUCH * 1.4) {
      continue;
    }

    for (let cell = -across; cell <= across; cell += 1) {
      const middle = (cell + odd * 0.5) * CELL;
      const away = Math.hypot((middle - x) / CELL, along * 0.72);

      if (away < TOUCH && Math.abs(middle) < LANE - 0.12) {
        const [from, to] = [middle - CELL / 2, middle + CELL / 2];
        const [a, b, c, d, e] = [at(near, from), at(near, to), between(at(near, to), at(far, to), 0.66), at(far, middle), between(at(near, from), at(far, from), 0.66)];
        ctx.fillStyle = `rgba(${rgb}, ${GLOW * strength * (1 - away / TOUCH)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        for (const corner of [b, c, d, e]) {
          ctx.lineTo(corner.x, corner.y);
        }
        ctx.closePath();
        ctx.fill();
      }

      // The foot of a cell of the next row, which reaches down between two of this one's.
      const next = (cell + (1 - odd) * 0.5) * CELL;
      const beyond = Math.hypot((next - x) / CELL, (along - 1) * 0.72);

      if (beyond < TOUCH && Math.abs(next) < LANE - 0.12) {
        const [a, b, c] = [at(far, next - CELL / 2), at(far, next + CELL / 2), between(at(near, next), at(far, next), 0.66)];
        ctx.fillStyle = `rgba(${rgb}, ${GLOW * strength * (1 - beyond / TOUCH)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  ctx.strokeStyle = `rgba(${look.edge}, ${0.17 * strength})`;
  ctx.lineWidth = Math.max(0.6, 1.1 * scale);
  ctx.beginPath();

  for (let cell = -across; cell <= across; cell += 1) {
    const side = (cell - 0.5 + odd * 0.5) * CELL;

    if (Math.abs(side) > LANE - 0.1) {
      continue;
    }

    const foot = at(near, side);
    const fork = between(foot, at(far, side), 0.66);
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(fork.x, fork.y);

    for (const turn of [-0.5, 0.5]) {
      const tip = side + turn * CELL;

      if (Math.abs(tip) < LANE - 0.08) {
        const end = at(far, tip);
        ctx.moveTo(fork.x, fork.y);
        ctx.lineTo(end.x, end.y);
      }
    }
  }

  ctx.stroke();
}

/**
 * The rail down the middle, with pulses racing ahead along it, and a thin line of light a third
 * of the way in from each edge.
 *
 * @param {Scene} scene
 * @param {Row} near
 * @param {Row} far
 */
function drawRail({ ctx, look, palette, now, still }, near, far) {
  const beat = near.stretch - (still ? 0 : now / 38);
  const pulse = 1 - (((beat % 16) + 16) % 16) / 6;

  quad(ctx, inset(near, 0.486), inset(near, 0.514), inset(far, 0.514), inset(far, 0.486), 'rgba(3, 5, 14, 0.62)');

  if (pulse > 0) {
    quad(ctx, inset(near, 0.494), inset(near, 0.506), inset(far, 0.506), inset(far, 0.494), `rgba(${look.edge}, ${0.2 + 0.7 * pulse})`);
  } else {
    quad(ctx, inset(near, 0.497), inset(near, 0.503), inset(far, 0.503), inset(far, 0.497), palette.dash);
  }

  for (const share of [0.355, 0.645]) {
    quad(ctx, inset(near, share - 0.002), inset(near, share + 0.002), inset(far, share + 0.002), inset(far, share - 0.002), palette.dash);
  }
}

/**
 * The rumble strips, and the walls beyond them: the outer one of a bend rises into a bank with
 * chevrons running along it, the way the bend turns.
 *
 * @param {Scene} scene
 * @param {Row} near
 * @param {Row} far
 * @param {number} level
 */
function drawWalls({ ctx, look, palette, race, now, still }, near, far, level) {
  const { stretch } = near;
  const { scale } = near.left;
  const curves = race.course.curves;
  const [bend, next] = [curves[stretch] ?? 0, curves[stretch + 1] ?? 0];
  const beat = stretch - (still ? 0 : now / 55);
  const chase = Math.max(0, 1 - (((beat % 20) + 20) % 20) / 7);

  for (const side of [-1, 1]) {
    // The strip: hazard light set into the edge, a panel on and a panel off.
    const [inner, outer] = [side * (LANE - 0.108), side * LANE];
    quad(ctx, at(near, inner), at(near, outer), at(far, outer), at(far, inner), (stretch & 1) === 0 ? palette.strip : palette.stripDim);

    /** @param {number} hard */
    const high = (hard) => WALL + BANK * Math.min(1, Math.max(0, -side * hard) / HARD_BEND);
    const [tallNear, tallFar] = [high(bend), high(next)];
    const [a, b, c, d] = [at(near, outer), at(far, outer), at(far, outer + side * tallFar * 0.35, tallFar), at(near, outer + side * tallNear * 0.35, tallNear)];
    const thick = side * THICK;
    quad(ctx, a, b, c, d, palette.wall[level]);
    quad(ctx, d, c, at(far, outer + side * tallFar * 0.35 + thick, tallFar), at(near, outer + side * tallNear * 0.35 + thick, tallNear), palette.wallTop[level]);

    if (scale > 0.1 && -side * bend > CHEVRON_BEND) {
      // Which way to turn, running along the wall.
      const lit = (((Math.floor(stretch - (still ? 0 : now / 90))) % 4) + 4) % 4 === 0;
      const [low, top] = [between(a, d, 0.2), between(a, d, 0.84)];
      const [lowFar, topFar] = [between(b, c, 0.2), between(b, c, 0.84)];
      const point = between(between(a, d, 0.52), between(b, c, 0.52), 0.95);
      ctx.fillStyle = `rgba(${look.ring}, ${lit ? 0.95 : 0.34})`;
      ctx.beginPath();
      for (const [index, corner] of [low, between(low, lowFar, 0.4), point, between(top, topFar, 0.4), top, between(between(a, d, 0.52), between(b, c, 0.52), 0.5)].entries()) {
        if (index === 0) {
          ctx.moveTo(corner.x, corner.y);
        } else {
          ctx.lineTo(corner.x, corner.y);
        }
      }
      ctx.closePath();
      ctx.fill();
    } else if (scale > 0.24 && stretch % 4 === 0) {
      // A joint between two lengths of it.
      ctx.strokeStyle = 'rgba(3, 5, 14, 0.7)';
      ctx.lineWidth = Math.max(0.7, 1.6 * scale);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    // The light along the top of it, brighter where a pulse runs.
    ctx.lineCap = 'round';

    for (const [width, style] of /** @type {[number, string][]} */ ([[Math.max(2.2, 9 * scale), chase > 0 ? `rgba(${look.edge}, ${0.2 + 0.4 * chase})` : palette.edgeGlow], [Math.max(1, 2.7 * scale), palette.edgeCore]])) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
  }
}

/** How far across a slipstream reaches, in half lanes, as the game has it. */
export const SLIP_ACROSS = 0.22;

/**
 * The rivals' trails where they cross a stretch of the lane, fading toward their far end.
 *
 * @param {Scene} scene
 * @param {Row} near
 * @param {Row} far
 */
function drawTrails({ ctx, trails = [], view }, near, far) {
  const z0 = near.stretch * view.segment;
  const z1 = far.stretch * view.segment;

  for (const trail of trails) {
    const from = Math.max(z0, trail.from);
    const to = Math.min(z1, trail.to);

    if (from >= to) {
      continue;
    }

    /** Across the lane at a share, that far along the stretch between its two rows. */
    const place = (/** @type {number} */ z, /** @type {number} */ share) => between(inset(near, share), inset(far, share), (z - z0) / (z1 - z0));
    const middle = (trail.x + LANE) / (LANE * 2);
    // Brightest just behind the rival, gone at the far end of its slipstream.
    const fade = ((from + to) / 2 - trail.from) / (trail.to - trail.from);
    const ribbon = (/** @type {number} */ half, /** @type {string} */ color) => quad(ctx,
      place(from, middle - half), place(from, middle + half), place(to, middle + half), place(to, middle - half), color);

    if (trail.lit > 0) {
      ribbon(SLIP_ACROSS / (LANE * 2), `rgba(${trail.rgb}, ${(0.1 + 0.16 * trail.lit) * fade})`);
    }

    ribbon(0.02, `rgba(${trail.rgb}, ${(0.2 + 0.4 * trail.lit) * fade})`);
  }
}
