import { GAME_PHASE } from '../../domain/game.js';
import { drawBeings, drawFigure, prepareBeings } from './abyss-beings.js';
import { drawBubbles, drawDanceFloor, drawLeavers, drawMirrorBall } from './abyss-party.js';
import { drawFinds, drawFire, drawPerils } from './abyss-fire.js';
import { drawFittings, drawGloom, drawGround, drawWalls, prepareGround } from './abyss-floor.js';
import { drawAbyssHud } from './abyss-hud.js';
import { BEINGS, GILT, WORLDS } from './abyss-style.js';
import { placeAt } from './abyss-view.js';
import { drawBlasts } from './nova.js';

/**
 * A frame of the Abyss game: the floor under the hero's lamp, everything that stands on it from
 * the back to the front, what flies over it, and the board's own display. Nothing here is the
 * pure white kept for the ball.
 *
 * @import { AbyssConfig, AbyssState, GameConfig, GameState } from '../../domain/types.js'
 * @import { Effects } from '../effects.js'
 * @import { GlowSprites } from './court.js'
 * @import { World } from './abyss-style.js'
 * @import { DepthView } from './abyss-view.js'
 */

const BRIGHTEST = 'rgb(250, 248, 240)';

/**
 * What drifts in the air: dust, spores, snow or ash, nearer the eye than the floor is.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {World} world
 * @param {DepthView} view
 * @param {GameConfig} config
 * @param {number} now
 */
function drawMotes(ctx, world, view, { width, height }, now) {
  ctx.fillStyle = `rgb(${world.mote})`;

  for (let index = 0; index < 34; index += 1) {
    const near = 1.15 + (index % 5) * 0.09;
    const [across, down] = [index * 97.3 + now * 0.006 * (1 + (index % 3)), index * 61.7 + now * 0.012 * (1 + (index % 4)) * (world.key === 'seat' ? -1 : 1)];
    const x = (((across - view.x * near) % width) + width) % width;
    const y = (((down - view.y * near) % height) + height) % height;
    ctx.globalAlpha = 0.12 + 0.26 * (0.5 + 0.5 * Math.sin(now / 700 + index * 1.7));
    const size = 1.2 + (index % 3) * 0.7;
    ctx.fillRect(view.x + x, view.y + y, size, size);
  }

  ctx.globalAlpha = 1;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {GameState} state
 * @param {GameConfig} config
 * @param {number} now milliseconds
 * @param {{ glows: GlowSprites, effects: Effects, view: DepthView }} tools
 */
export function drawAbyss(ctx, state, config, now, { glows, effects, view }) {
  const abyss = /** @type {AbyssState} */ (state.abyss);
  const floor = /** @type {AbyssConfig} */ (config.abyss).floors[abyss.floor];
  const world = WORLDS[floor.look];
  const still = effects.reducedMotion;
  const hero = placeAt(abyss.hero, abyss.blend);
  // Sway and flicker hold still while the player chooses, as everything else does.
  const beat = still || abyss.offer ? 0 : now;

  // A quarter of a minute in, this floor has all of its pictures, and the next one's can come.
  const next = abyss.time > 15 ? config.abyss?.floors[abyss.floor + 1] : undefined;
  prepareBeings(glows, world, next ? [floor, next] : [floor], view);
  prepareGround(glows, next);
  ctx.save();
  ctx.translate(-view.x, -view.y);
  drawGround(ctx, floor, world, glows, view, config);
  drawGloom(ctx, world, glows, hero, view, config);
  drawWalls(ctx, floor, world, view, config);
  drawDanceFloor(ctx, abyss, glows, view, config, still);
  drawFittings(ctx, abyss, floor, world, glows, beat);
  drawPerils(ctx, abyss, glows, beat);
  drawFinds(ctx, abyss, config, world, glows, { view, now: beat });
  drawBeings(ctx, abyss, config, world, glows, { view, glints: effects.glints, still, now });
  drawLeavers(ctx, view.cheer.leavers, glows, ({ kind, gilded, size }, { x, y, alpha }) => {
    const { paint, glow, size: whole } = BEINGS[kind];
    const how = { x, y, turn: kind === 'collector' ? 0 : Math.PI, wide: size, tall: size, alpha };
    return (gilded && drawFigure(ctx, glows, world, { model: kind, paint: GILT, glow, size: whole }, how)) || drawFigure(ctx, glows, world, { model: kind, paint, glow, size: whole }, how);
  });
  // Under what is thrown: no joke hides a shot.
  drawBubbles(ctx, abyss, config, view);
  drawFire(ctx, abyss, config, glows, { at: hero, now: beat });
  drawBlasts(ctx, effects.blasts, glows);
  effects.draw(ctx);
  // Lights that fall on one another add up to white, which is the ball's alone.
  ctx.globalCompositeOperation = 'darken';
  ctx.fillStyle = BRIGHTEST;
  ctx.fillRect(view.x, view.y, config.width, config.height);
  ctx.globalCompositeOperation = 'source-over';

  if (!still) {
    drawMotes(ctx, world, view, config, now);
  }

  drawMirrorBall(ctx, abyss, view, config, still);

  ctx.restore();

  if (state.phase !== GAME_PHASE.READY) {
    drawAbyssHud(ctx, abyss, floor, config, { view, now: beat, pop: effects.popAmount, still, hero });
  }
}
