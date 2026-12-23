import { GAME_PHASE } from '../domain/game.js';
import { drawAbyss } from './canvas/abyss.js';
import { playAbyssEvents } from './canvas/abyss-effects.js';
import { drawSign } from './canvas/abyss-signs.js';
import { portraitOf } from './canvas/abyss-beings.js';
import { WORLDS } from './canvas/abyss-style.js';
import { DepthView } from './canvas/abyss-view.js';
import { BallTrail } from './canvas/ball-trail.js';
import { GlowSprites, paintCourt, paintGrid } from './canvas/court.js';
import { playEvents } from './canvas/event-effects.js';
import { drawBricks, drawCombo, drawDrops, drawLaser, drawNet } from './canvas/bricks.js';
import { drawNova } from './canvas/nova.js';
import { NovaView } from './canvas/nova-view.js';
import { drawWarp } from './canvas/warp.js';
import { drawCraftPortrait } from './canvas/warp-craft.js';
import { drawWarpHud } from './canvas/warp-hud.js';
import { drawVeil } from './canvas/warp-lighting.js';
import { drawCameo, drawLabels, drawMeters, drawRally, drawServeCountdown } from './canvas/hud.js';
import { drawBall, drawExtraBalls, drawGhostFog, drawHazards, drawPaddle, drawPickups, drawTrail } from './canvas/scene.js';
import { THEME } from './canvas/theme.js';
import { CAMEO_SECONDS, CameoCue } from './cameo.js';
import { Effects } from './effects.js';
import { FramePace } from './frame-pace.js';
import { CraftStudio, URGENCY } from './model/studio.js';

/**
 * @import { Assistant } from './model/studio.js'
 * @import { GameConfig, GameEvent, GameState, Loadout, Species } from '../domain/types.js'
 * @import { FeedbackPort, FrameScheduler, HighScore, RendererPort } from '../application/ports.js'
 */

// Rendering above twice the CSS size costs battery on phones without visibly sharper glow.
const MAX_PIXEL_RATIO = 2;
// A device that cannot keep up at that is given half as many pixels, still sharper than CSS.
const SLOW_PIXEL_RATIO = 1.5;
const MAX_SHAKE = 9;
const MAX_FRAME_SECONDS = 0.05;
// Under the Lag boss's attack the balls are redrawn about seven times a second.
const LAG_FRAME_MS = 140;

/**
 * Draws the game as a neon arcade board and plays the visual side of game events. This
 * class owns the canvas, its size and its frames; what each frame contains lives in
 * ./canvas: the court layers, the scene, the heads-up display and the event effects.
 * Static layers and glows are pre-rendered, so a frame is mostly cheap image copies.
 *
 * @implements {RendererPort}
 * @implements {FeedbackPort}
 */
export class CanvasRenderer {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {Window & typeof globalThis} options.window
   * @param {FrameScheduler} options.scheduler runs effects after a match ends, when the game loop is idle
   * @param {GameConfig} options.config the court geometry; the match config arrives with each frame
   * @param {{ get: () => { jokes: boolean, bestRush?: number, warpTimes?: readonly number[] } }} [options.preferences] the
   *   preferences, for the fun extras switch, the best Rush run and the Warp course records
   * @param {readonly HighScore[]} [options.highScores] the Rush high-score table, whose rows a run passes
   * @param {() => number} [options.random]
   */
  constructor({ canvas, window, scheduler, config, preferences = { get: () => ({ jokes: false }) }, highScores = [], random = Math.random }) {
    const context = canvas.getContext('2d', { alpha: false });

    if (!context) {
      throw new Error('Paddle Noir needs Canvas 2D support.');
    }

    this.canvas = canvas;
    this.window = window;
    this.scheduler = scheduler;
    this.config = config;
    this.preferences = preferences;
    this.highScores = highScores;
    this.context = context;
    this.random = random;
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.effects = new Effects({ random, reducedMotion: this.reducedMotionQuery.matches });
    this.trail = new BallTrail();
    this.cameoCue = new CameoCue();
    this.pace = new FramePace();
    // Lowered for good, for this visit, once the device has shown it cannot keep up.
    this.pixelCap = MAX_PIXEL_RATIO;
    this.glows = new GlowSprites(() => this.createLayer());
    // The craft of the Warp game and the fleets of the Nova game are pictured on a thread of their own.
    this.studio = new CraftStudio({
      createCanvas: () => this.createLayer(),
      createWorker: () => /** @type {Assistant} */ (/** @type {unknown} */ (new window.Worker(new window.URL('./model/worker.js', import.meta.url), { type: 'module' }))),
    });
    this.glows.studio = this.studio;
    /** How the Nova game's ship leans and how far it has flown, for the picture alone. */
    this.novaView = new NovaView();
    /** Where on its floor the Abyss game is looked at. */
    this.depthView = new DepthView(random);
    this.scale = 1;
    /** @type {GameState | null} */
    this.lastState = null;
    /** @type {number | null} */
    this.lastFrameTime = null;
    /** @type {number | null} */
    this.effectsFrame = null;
    /** @type {{ time: number, ball: GameState['ball'], extraBalls: GameState['extraBalls'] } | null} what Lag shows */
    this.lagSnapshot = null;
    this.background = this.createLayer();
    this.gridLayer = this.createLayer();
    /** @type {ResizeObserver | null} */
    this.resizeObserver = null;
    this.stopWatchingPixelRatio = () => {};
    this.handleMotionPreference = () => {
      this.effects.reducedMotion = this.reducedMotionQuery.matches;
    };
    this.resize();
  }

  connect() {
    const observer = new this.window.ResizeObserver(() => this.resize());
    observer.observe(this.canvas);
    this.resizeObserver = observer;
    this.watchPixelRatio();
    this.reducedMotionQuery.addEventListener('change', this.handleMotionPreference);
  }

  disconnect() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.stopWatchingPixelRatio();
    this.reducedMotionQuery.removeEventListener('change', this.handleMotionPreference);

    if (this.effectsFrame !== null) {
      this.scheduler.cancel(this.effectsFrame);
      this.effectsFrame = null;
    }
  }

  // Browser zoom or a move to another display changes the pixel ratio without resizing the canvas.
  watchPixelRatio() {
    const query = this.window.matchMedia(`(resolution: ${this.window.devicePixelRatio}dppx)`);
    const handleChange = () => {
      this.resize();
      this.watchPixelRatio();
    };

    query.addEventListener('change', handleChange, { once: true });
    this.stopWatchingPixelRatio = () => query.removeEventListener('change', handleChange);
  }

  /**
   * The hangar's picture of a craft, on a canvas of the hangar's own.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {Loadout} loadout
   */
  portrait(canvas, loadout) {
    drawCraftPortrait(canvas, loadout, this.studio);
  }

  /**
   * The den's picture of a creature, on a canvas of the den's own: all dark until it is known.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {{ species: Species, stage: number, gilded: boolean, known: boolean }} creature
   * @returns {boolean} whether it is there; until then, ask again
   */
  creature(canvas, { species, stage, gilded, known }) {
    const { model, paint, glow, kit } = portraitOf(species, stage, gilded);
    const scale = canvas.width / 58;
    const shot = this.studio.still(`den ${species} ${kit} ${paint} ${scale.toFixed(2)}`, () => ({
      what: 'figure', kind: model, kit, scale, light: WORLDS.tokens.light, pose: { raise: 0.62, yaw: Math.PI - 0.42 },
      livery: { paint: rgbOf(paint), glow: rgbOf(glow), decal: 'none', span: 12 },
    }), URGENCY.now);
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!shot) {
      return !this.studio.opens();
    }

    const { width, height } = shot.canvas;
    const fit = Math.min(1, canvas.width / width, canvas.height / height);
    ctx.drawImage(shot.canvas, (canvas.width - width * fit) / 2, (canvas.height - height * fit) / 2, width * fit, height * fit);

    if (!known) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgb(84, 82, 128)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
    }

    return true;
  }

  /** The sign on one of the Abyss game's cards. @param {HTMLCanvasElement} canvas @param {string} kind */
  sign(canvas, kind) {
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawSign(ctx, kind, canvas.width / 2, canvas.height / 2, canvas.width * 0.38);
  }

  // Match the backing store to the displayed size in device pixels so the board stays sharp.
  // Drawing code keeps using board coordinates through the context transform.
  resize() {
    const { width, height } = this.config;
    const displayWidth = this.canvas.clientWidth || width;
    const pixelRatio = Math.min(this.window.devicePixelRatio || 1, this.pixelCap);
    const backingWidth = Math.round(displayWidth * pixelRatio);
    const backingHeight = Math.round(backingWidth * (height / width));

    if (this.canvas.width === backingWidth && this.canvas.height === backingHeight) {
      return;
    }

    this.canvas.width = backingWidth;
    this.canvas.height = backingHeight;
    this.scale = backingWidth / width;
    this.studio.scale = this.scale;
    this.paintLayers();

    if (this.lastState) {
      this.draw();
    }
  }

  /**
   * While a match runs, a device that steadily shows fewer than about 45 frames a second gets
   * a board with fewer pixels to paint, once: a smooth game matters more than the last bit of
   * sharpness. Then the frame is drawn again at the new size.
   *
   * @param {GameState} state
   * @param {number} now milliseconds
   * @returns {boolean} whether the board was resized, and this frame already drawn
   */
  keepPace(state, now) {
    if (state.phase !== GAME_PHASE.RUNNING) {
      this.pace.rest();
      return false;
    }

    if (!this.pace.slow(now) || this.pixelCap === SLOW_PIXEL_RATIO) {
      return false;
    }

    this.pixelCap = SLOW_PIXEL_RATIO;
    const before = this.canvas.width;
    this.resize();
    return this.canvas.width !== before;
  }

  createLayer() {
    return this.canvas.ownerDocument.createElement('canvas');
  }

  /**
   * @param {HTMLCanvasElement} layer
   * @returns {CanvasRenderingContext2D}
   */
  prepareLayer(layer) {
    layer.width = this.canvas.width;
    layer.height = this.canvas.height;
    const context = /** @type {CanvasRenderingContext2D} */ (layer.getContext('2d'));
    context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    return context;
  }

  paintLayers() {
    paintCourt(this.prepareLayer(this.background), this.config);
    paintGrid(this.prepareLayer(this.gridLayer), this.config, THEME.gridPulse, THEME.gridPulse);
  }

  /**
   * While the Lag boss's attack lasts, the balls are drawn where they were at the latest of a
   * few snapshots a second, so they move in fits and starts. Only the picture lags: the game
   * underneath runs on smoothly.
   *
   * @param {GameState} state
   * @param {number} now milliseconds
   * @returns {GameState}
   */
  lagged(state, now) {
    if (!(state.modifiers.player.lag > 0)) {
      this.lagSnapshot = null;
      return state;
    }

    if (!this.lagSnapshot || now - this.lagSnapshot.time >= LAG_FRAME_MS || now < this.lagSnapshot.time) {
      this.lagSnapshot = { time: now, ball: state.ball, extraBalls: state.extraBalls };
    }

    return { ...state, ball: this.lagSnapshot.ball, extraBalls: this.lagSnapshot.extraBalls };
  }

  /**
   * @param {readonly GameEvent[]} events
   * @param {GameState} [state] the state the events came with
   */
  handle(events, state) {
    if (events.some((event) => event.type === 'match-start')) {
      this.trail.clear();
      this.novaView = new NovaView();
      this.depthView = new DepthView(this.random);
    }

    if (this.config.abyss) {
      this.depthView.note(events, this.config);
      this.depthView.cheer.note(events, state?.abyss, { jokes: this.preferences.get().jokes === true, still: this.effects.reducedMotion });
      playAbyssEvents(this.effects, events, { config: this.config, state, random: this.random });
      this.ensureEffectsLoop();
      return;
    }

    const { jokes, bestRush = 0 } = this.preferences.get();

    playEvents(this.effects, events, {
      config: this.config,
      random: this.random,
      jokes: jokes === true,
      state,
      highScores: this.highScores,
      // The record is saved when a run ends, so during one this is the best before it.
      bestRush,
    });

    // The first super a person fires in a match brings the sound man in from the wall.
    for (const event of events) {
      const side = this.cameoCue.take(event, this.config, jokes === true);

      if (side) {
        this.effects.leanIn(side, CAMEO_SECONDS);
      }
    }

    this.ensureEffectsLoop();
  }

  /**
   * @param {GameState} state
   * @param {GameConfig} config the match's tuning, which sets speeds and paddle widths
   */
  render(state, config) {
    this.config = config;
    this.lastState = state;

    if (state.phase === GAME_PHASE.READY) {
      this.effects.clear();
      this.trail.clear();
    }

    this.draw();
    this.ensureEffectsLoop();
  }

  // While a match runs the game loop draws every frame. After it ends, effects such as the
  // victory fireworks still need frames, so the renderer requests them until they settle.
  ensureEffectsLoop() {
    const phase = this.lastState?.phase;

    if (
      this.effectsFrame !== null
      || !this.effects.active
      || phase === GAME_PHASE.RUNNING
      || phase === GAME_PHASE.PAUSED
    ) {
      return;
    }

    this.effectsFrame = this.scheduler.request(() => {
      this.effectsFrame = null;
      this.draw();
      this.ensureEffectsLoop();
    });
  }

  draw() {
    const state = this.lastState;

    if (!state) {
      return;
    }

    const now = this.window.performance.now();

    if (this.keepPace(state, now)) {
      return;
    }

    const deltaSeconds = this.lastFrameTime === null ? 0 : Math.min(MAX_FRAME_SECONDS, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (state.phase !== GAME_PHASE.PAUSED) {
      this.effects.update(deltaSeconds);
      this.trail.update(state);

      if (state.nova) {
        this.novaView.update(state, deltaSeconds, this.config, this.effects.reducedMotion);
      }
    }

    const { context: ctx, config, effects, glows } = this;
    const { width, height } = config;
    const shake = effects.shakeOffset(MAX_SHAKE);

    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (state.warp) {
      // A race paints the whole board itself, sky to ground and past its edges, so the court
      // under it would be two passes over every pixel for nothing.
      ctx.translate(shake.x, shake.y);
      this.drawWarpFrame(state, now);
      return;
    }

    if (state.abyss) {
      ctx.translate(shake.x, shake.y);
      this.depthView.update(state, config, state.phase === GAME_PHASE.PAUSED ? 0 : deltaSeconds, this.scale);
      // Nobody talks over the player choosing a card.
      this.depthView.cheer.update(state.abyss, state.phase === GAME_PHASE.PAUSED || state.abyss.offer ? 0 : deltaSeconds, this.preferences.get().jokes === true && state.phase === GAME_PHASE.RUNNING);
      drawAbyss(ctx, state, config, now, { glows, effects, view: this.depthView });
      drawServeCountdown(ctx, state, config);
      drawLabels(ctx, effects.labels, config.width);
      this.drawFlash();
      return;
    }

    if (state.nova) {
      // So does space.
      ctx.translate(shake.x, shake.y);
      this.drawNovaFrame(state, now);
      return;
    }

    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    ctx.translate(shake.x, shake.y);
    ctx.drawImage(this.background, 0, 0, width, height);

    if (effects.pulseAmount > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = effects.pulseAmount * 0.55;
      ctx.drawImage(this.gridLayer, 0, 0, width, height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    drawGhostFog(ctx, state, config);

    if (state.bricks) {
      // Against a wall the counter shows the combo, and the wall stands under everything that flies.
      drawCombo(ctx, state.bricks, config, effects.popAmount);
      drawBricks(ctx, state, config, now, effects.reducedMotion);
      drawNet(ctx, state, config, now);
    } else {
      drawRally(ctx, state, config, effects.popAmount);
    }

    drawPickups(ctx, state, config, now, glows);
    drawHazards(ctx, state, config);

    // Under the Lag boss's attack the balls show where they were a moment ago, with no trail
    // to give them away.
    const shown = this.lagged(state, now);

    if (shown === state) {
      drawTrail(ctx, this.trail.points, state, config);
    }

    effects.draw(ctx);

    // The title screen covers the court, and a ball at its center would shine through the menu
    // like a smudge between two of its buttons.
    if (state.phase !== GAME_PHASE.READY) {
      drawExtraBalls(ctx, shown, config, glows);
      drawBall(ctx, shown, config, now, glows);
    }

    drawDrops(ctx, state, now, glows);
    drawLaser(ctx, state, config, now);

    // A paddle a finisher has destroyed is its flying pieces now, drawn with the effects; and
    // against a wall there is no paddle at the far end.
    for (const side of /** @type {const} */ (['opponent', 'player'])) {
      if (effects.hiddenPaddle !== side && !(side === 'opponent' && state.bricks)) {
        drawPaddle(ctx, state, side, config, effects.squash[side], glows);
      }
    }

    drawServeCountdown(ctx, state, config);
    drawMeters(ctx, state, config, now);
    drawCameo(ctx, effects.cameo, config, effects.reducedMotion);
    drawLabels(ctx, effects.labels, config.width);

    this.drawFlash();
  }

  /**
   * A frame of the Nova game, and on top of it the countdown, the meter and the callouts.
   *
   * @param {GameState} state
   * @param {number} now
   */
  drawNovaFrame(state, now) {
    const { context: ctx, config, effects, glows, novaView: view } = this;

    drawNova(ctx, state, config, now, { glows, effects, view });
    drawServeCountdown(ctx, state, config);
    drawMeters(ctx, state, config, now);
    drawCameo(ctx, effects.cameo, config, effects.reducedMotion);
    drawLabels(ctx, effects.labels, config.width);
    this.drawFlash();
  }

  /**
   * A frame of the Warp game: the course from just behind the craft, then the effects, the
   * race's own display, the meter and the callouts. The start lights stand in for the countdown.
   *
   * @param {GameState} state
   * @param {number} now
   */
  drawWarpFrame(state, now) {
    const { context: ctx, config, effects, glows } = this;

    // The course is painted a way past the board's edges, so a shake never shows them.
    const relight = drawWarp(ctx, state, config, now, glows, effects.reducedMotion);
    effects.draw(ctx);
    drawVeil(ctx, config);
    relight();

    if (state.phase === GAME_PHASE.READY) {
      // The title screen is over the course, and the race's display would show through it.
      return;
    }

    // A race's time is saved once its results are off the board, so these are the records before it.
    drawWarpHud(ctx, state, config, effects.popAmount, this.preferences.get().warpTimes ?? []);
    drawMeters(ctx, state, config, now);
    drawCameo(ctx, effects.cameo, config, effects.reducedMotion);
    drawLabels(ctx, effects.labels, config.width);
    this.drawFlash();
  }

  drawFlash() {
    const { context: ctx, config, effects } = this;

    if (effects.flashAlpha > 0) {
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      ctx.globalAlpha = effects.flashAlpha;
      ctx.fillStyle = effects.flashColor;
      ctx.fillRect(0, 0, config.width, config.height);
      ctx.globalAlpha = 1;
    }
  }
}

/** @param {string} rgb "r, g, b" */
const rgbOf = (rgb) => /** @type {[number, number, number]} */ (/** @type {unknown} */ (rgb.split(',').map(Number)));
