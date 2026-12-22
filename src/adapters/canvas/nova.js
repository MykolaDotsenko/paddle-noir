import { GAME_PHASE } from '../../domain/game.js';
import { shipY } from '../../domain/nova.js';
import { BLAST_CELL, BLAST_COLUMNS, BLAST_FRAMES } from '../model/blast.js';
import { drawBeams, drawDust, drawLoot, drawOffer, drawShots } from './nova-fire.js';
import { drawEnemies, drawShip, lightLamp, prepareFleet } from './nova-fleet.js';
import { drawBossBar, drawModules, drawMultiplier, drawRollGauge } from './nova-hud.js';
import { drawSky, drawStars, skyOf } from './nova-sky.js';
import { drawVeil } from './warp-lighting.js';

/**
 * A frame of the Nova game: the sector's sky, what falls to the ship, the fleet, the shots and
 * the fireballs, and the ship over them all. Nothing here is the pure white kept for the ball,
 * and nothing but the ship's lamp is its color in its row.
 *
 * @import { GameConfig, GameState, NovaState } from '../../domain/types.js'
 * @import { Blast, Effects } from '../effects.js'
 * @import { GlowSprites } from './court.js'
 * @import { NovaView } from './nova-view.js'
 */

/** How much finer than the board a fireball is painted: it is often shown larger than it is. */
const BLAST_FINENESS = 1.5;

/**
 * Fireballs, each on its own frame, over their light.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {readonly Blast[]} blasts
 * @param {GlowSprites} glows
 */
export function drawBlasts(ctx, blasts, glows) {
  const { studio } = glows;
  const scale = studio ? Math.round(Math.min(2, studio.scale) * BLAST_FINENESS * 10) / 10 : 1;

  for (const { x, y, size, life, maxLife, turn } of blasts) {
    const age = 1 - life / maxLife;
    // Two fireballs, so that no two in a row need look the same.
    const seed = turn > Math.PI ? 1 : 0;
    const sheet = studio?.still(`blast ${seed} ${scale}`, () => ({ what: 'blast', seed: seed * 3 + 1, scale }));
    const light = Math.max(0, 1 - age * 2.2);

    if (light > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = light * 0.8;
      ctx.drawImage(glows.get('255, 150, 60'), x - size * 1.5, y - size * 1.5, size * 3, size * 3);
      ctx.restore();
    }

    if (sheet) {
      const cell = Math.round(BLAST_CELL * scale);
      const frame = Math.min(BLAST_FRAMES - 1, Math.floor(age * BLAST_FRAMES));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.drawImage(sheet.canvas, (frame % BLAST_COLUMNS) * cell, Math.floor(frame / BLAST_COLUMNS) * cell, cell, cell, -size, -size, size * 2, size * 2);
      ctx.restore();
    }
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {GameState} state
 * @param {GameConfig} config
 * @param {number} now
 * @param {{ glows: GlowSprites, effects: Effects, view: NovaView }} tools
 */
export function drawNova(ctx, state, config, now, { glows, effects, view }) {
  const space = /** @type {NovaState} */ (state.nova);
  const { world } = skyOf(space.sector);
  const ship = { x: state.player.x, y: shipY(config) };
  const { reducedMotion } = effects;

  prepareFleet(glows, world, config, space.sector);
  drawSky(ctx, space, config, glows, view);
  drawStars(ctx, space, config, view);
  drawMultiplier(ctx, space, config, effects.popAmount);

  // Behind the title screen there is nothing to choose yet, and its words would show through.
  if (state.phase !== GAME_PHASE.READY) {
    drawOffer(ctx, space, config, ship.x, glows);
  }

  drawBeams(ctx, space, config, now, glows, reducedMotion);
  drawEnemies(ctx, space, config, now, glows, world, effects.glints);
  drawBlasts(ctx, effects.blasts, glows);
  drawDust(ctx, space, now, glows);
  drawLoot(ctx, space, now, glows);
  drawShots(ctx, space, now, glows, ship.y);
  effects.draw(ctx);

  const flying = effects.hiddenPaddle !== 'player';

  if (flying) {
    drawRollGauge(ctx, space, config, ship.x, ship.y);
    drawShip(ctx, state, ship, config, now, glows, world, { lean: view.lean, rush: view.rush, still: reducedMotion });
  }

  drawVeil(ctx, config);

  if (flying) {
    lightLamp(ctx, ship.x, ship.y);
  }

  drawModules(ctx, space, config);
  drawBossBar(ctx, space, config);
}
