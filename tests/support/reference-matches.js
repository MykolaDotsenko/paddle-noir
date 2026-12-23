// The reference matches: deterministic bot matches whose every step is digested, so any
// change to how a classic match plays out shows up as a different digest. The fixtures in
// tests/fixtures/reference-matches.json were recorded before new modes and power-ups were
// added; tests/reference-matches.test.js replays them, and scripts/record-reference-matches.mjs
// re-records them when a change to classic play is intended.
import { createHash } from 'node:crypto';

import { ABYSS_CONFIG, BRICKS_CONFIG, DIFFICULTY_CONFIGS, GAME_CONFIG, NOVA_CONFIG, RUSH_CONFIG, TWO_PLAYER_CONFIG, WARP_CONFIG } from '../../src/config.js';
import { chooseCard } from '../../src/domain/abyss.js';
import { advanceGame, createInitialState, GAME_PHASE, startGame } from '../../src/domain/game.js';
import { nextBetween, nextRandom } from '../../src/domain/random.js';

/** @import { GameConfig, GameState } from '../../src/domain/types.js' */

/** @param {GameConfig} config */
const withoutPowerUps = (config) => ({ ...config, powerUps: { ...config.powerUps, enabled: false } });
/** @param {GameConfig} config */
// Supers charged faster than in play, so one match fires every kind of them.
const withSupers = (config) => ({ ...config, supers: { ...config.supers, enabled: true, perHit: 0.25 } });

/**
 * A human-like bot: it follows the ball with an aiming error that changes every rally, and
 * now and then yanks the paddle somewhere else, as a tap does. A keyboard bot steers with the
 * axis instead of a pointer.
 *
 * @param {number} seed
 * @param {'pointer' | 'keys'} device
 */
function createBot(seed, device) {
  let state = seed;
  let error = 0;
  let rally = -1;
  /** @param {number} min @param {number} max */
  const draw = (min, max) => {
    const roll = nextBetween(state, min, max);
    state = roll.seed;
    return roll.value;
  };

  /**
   * @param {GameState} game
   * @param {number} paddleX
   * @returns {{ pointerX: number | null, axis: number }}
   */
  return (game, paddleX) => {
    if (game.rally !== rally) {
      rally = game.rally;
      error = draw(-80, 80);
    }

    const chance = nextRandom(state);
    state = chance.seed;
    const target = chance.value < 0.012 ? game.ball.x + draw(-200, 200) : game.ball.x + error;

    if (device === 'keys') {
      return { pointerX: null, axis: Math.abs(target - paddleX) > 8 ? Math.sign(target - paddleX) : 0 };
    }

    return { pointerX: target, axis: 0 };
  };
}

/**
 * Somebody walking the Abyss: away from what is close, else to a find, the open hatch or the
 * nearest glint.
 *
 * @param {GameState} game
 * @returns {{ x: number, y: number }}
 */
function walk({ abyss }) {
  if (!abyss) {
    return { x: 0, y: 0 };
  }

  const { hero, foes, finds, hatch, glints } = abyss;
  const far = (/** @type {{ x: number, y: number }} */ { x, y }) => (x - hero.x) ** 2 + (y - hero.y) ** 2;
  const goal = hatch.open ? hatch : finds[0] ?? glints.toSorted((a, b) => far(a) - far(b))[0] ?? { x: 600, y: 600 };
  const toGoal = Math.sqrt(far(goal)) || 1;
  let [x, y] = [(goal.x - hero.x) / toGoal, (goal.y - hero.y) / toGoal];

  for (const foe of foes) {
    const away = Math.sqrt(far(foe)) || 1;

    if (away < 130) {
      x += ((hero.x - foe.x) / away) * (130 - away) * 0.03;
      y += ((hero.y - foe.y) / away) * (130 - away) * 0.03;
    }
  }

  const long = Math.sqrt(x * x + y * y) || 1;
  return { x: x / long, y: y / long };
}

/**
 * @typedef {object} Scenario
 * @property {string} name
 * @property {() => GameConfig} config
 * @property {number} seed
 * @property {number} seconds
 * @property {'pointer' | 'keys'} device
 */

/** @type {readonly Scenario[]} */
export const SCENARIOS = Object.freeze([
  { name: 'solo-normal', config: () => withoutPowerUps(GAME_CONFIG), seed: 4242, seconds: 60, device: 'pointer' },
  { name: 'solo-easy', config: () => withoutPowerUps(DIFFICULTY_CONFIGS.easy), seed: 1701, seconds: 40, device: 'pointer' },
  { name: 'solo-hard', config: () => withoutPowerUps(DIFFICULTY_CONFIGS.hard), seed: 9001, seconds: 40, device: 'pointer' },
  { name: 'solo-keys', config: () => withoutPowerUps(GAME_CONFIG), seed: 313, seconds: 30, device: 'keys' },
  { name: 'rush', config: () => RUSH_CONFIG, seed: 77, seconds: 40, device: 'pointer' },
  { name: 'duo', config: () => withoutPowerUps(TWO_PLAYER_CONFIG), seed: 2024, seconds: 60, device: 'pointer' },
  // Power-ups draw kinds from the seeded random source, so adding a kind changes this one; it
  // is re-recorded on purpose when that happens, and only then.
  { name: 'solo-power-ups', config: () => GAME_CONFIG, seed: 5150, seconds: 60, device: 'pointer' },
  // Supers, which classic play leaves off: the meters fill, and both sides fire.
  { name: 'solo-supers', config: () => withSupers(withoutPowerUps(GAME_CONFIG)), seed: 6027, seconds: 90, device: 'pointer' },
  // The Bricks game, supers on, with lives enough for this bot to bring walls down: bonuses
  // fall, bombs go off and supers land.
  { name: 'bricks', config: () => withSupers({ ...BRICKS_CONFIG, rules: { kind: 'bricks', lives: 15 } }), seed: 8086, seconds: 240, device: 'pointer' },
  // The Nova game, supers on, with ships enough for this bot to fly into the later sectors:
  // waves come in, enemies fire, bonuses fall and supers go off.
  { name: 'nova', config: () => withSupers({ ...NOVA_CONFIG, rules: { kind: 'nova', lives: 40 } }), seed: 6502, seconds: 200, device: 'pointer' },
  // The Warp game, supers on, with credits enough for this bot to race on through the cup:
  // rivals steer, boost and crash, and the races end and start again.
  { name: 'warp', config: () => withSupers({ ...WARP_CONFIG, rules: { kind: 'warp', lives: 40 } }), seed: 2077, seconds: 240, device: 'pointer' },
  // The Abyss game, by a hero with health enough for this bot to reach the floors below: foes
  // come and go down, cards are taken, souls join and champions and thieves arrive.
  { name: 'abyss', config: () => ({ ...ABYSS_CONFIG, abyss: { ...ABYSS_CONFIG.abyss, loadout: { relics: { battery: 200 }, friend: null, rest: 0 } } }), seed: 1996, seconds: 260, device: 'pointer' },
]);

/**
 * Plays a scenario to the end of its time, or of the match, and digests every step.
 *
 * @param {Scenario} scenario
 */
export function playReference(scenario) {
  const config = scenario.config();
  const bottom = createBot(scenario.seed + 1, scenario.device);
  const top = createBot(scenario.seed + 2, scenario.device);
  const hash = createHash('sha256');
  const counts = /** @type {Record<string, number>} */ ({});
  let state = startGame(createInitialState(config, scenario.seed), config);
  let steps = 0;

  while (steps < scenario.seconds / config.fixedStepSeconds && state.phase === GAME_PHASE.RUNNING) {
    const player = bottom(state, state.player.x);
    const opponent = config.opponent.controller === 'human' ? top(state, state.opponent.x) : { pointerX: null, axis: 0 };

    state = advanceGame(state, config.fixedStepSeconds, {
      horizontalAxis: player.axis,
      pointerX: player.pointerX,
      opponentAxis: opponent.axis,
      opponentPointerX: opponent.pointerX,
      ...(state.abyss ? { move: walk(state) } : {}),
    }, config);
    steps += 1;

    if (state.abyss?.offer) {
      state = chooseCard(state, config, steps % state.abyss.offer.length);
    }

    for (const event of state.events) {
      counts[event.type] = (counts[event.type] ?? 0) + 1;

      if (event.type === 'paddle-hit' && event.super) {
        counts[`super:${event.super}`] = (counts[`super:${event.super}`] ?? 0) + 1;
      }
    }

    hash.update([
      state.ball.x.toFixed(6), state.ball.y.toFixed(6), state.ball.vx.toFixed(6), state.ball.vy.toFixed(6),
      state.player.x.toFixed(6), state.opponent.x.toFixed(6),
      state.score.player, state.score.opponent, state.rally, state.lives, state.pickups.length,
      state.events.map((event) => event.type).join('+'),
      // Balls a Multiball split off, and the super meters while supers are on. Nothing is added
      // while there are none, so a classic match digests exactly as it did before either existed.
      ...state.extraBalls.map((extra) => `${extra.x.toFixed(6)}/${extra.y.toFixed(6)}`),
      ...(config.supers.enabled ? [state.meters.player.charge.toFixed(6), state.meters.opponent.charge.toFixed(6)] : []),
      // The wall, in the Bricks game only.
      ...(state.bricks
        ? [state.bricks.level, state.bricks.bricks.length, state.bricks.points, state.bricks.combo, state.bricks.drops.length, state.bricks.bolts.length, state.bricks.drift.toFixed(6)]
        : []),
      // Space, in the Nova game only.
      ...(state.nova
        ? [state.nova.sector, state.nova.points, state.nova.chain, ...state.nova.enemies.map((enemy) => `${enemy.kind}:${enemy.x.toFixed(6)}/${enemy.y.toFixed(6)}`), state.nova.shots.length, state.nova.fire.length]
        : []),
      // The race, in the Warp game only.
      ...(state.warp
        ? [state.warp.race, state.warp.z.toFixed(6), state.warp.speed.toFixed(6), state.warp.place, state.warp.points, ...state.warp.rivals.map((rival) => `${rival.z.toFixed(6)}/${rival.x.toFixed(6)}`)]
        : []),
      // The descent, in the Abyss game only.
      ...(state.abyss
        ? [state.abyss.floor, state.abyss.points, state.abyss.level, state.abyss.hero.hp.toFixed(6), state.abyss.hero.x.toFixed(6), state.abyss.hero.y.toFixed(6), state.abyss.shots.length, ...state.abyss.foes.map((foe) => `${foe.kind}:${foe.x.toFixed(6)}/${foe.y.toFixed(6)}`)]
        : []),
    ].join(',') + '\n');
  }

  return {
    digest: hash.digest('hex'),
    summary: {
      steps,
      score: { ...state.score },
      hits: { ...state.hits },
      longestRally: state.longestRally,
      phase: state.phase,
      events: Object.fromEntries(Object.entries(counts).sort()),
      ...(state.bricks ? { level: state.bricks.level, points: state.bricks.points, lives: state.lives } : {}),
      ...(state.nova ? { sector: state.nova.sector, points: state.nova.points, lives: state.lives } : {}),
      ...(state.warp ? { race: state.warp.race, points: state.warp.points, lives: state.lives } : {}),
      ...(state.abyss ? { floor: state.abyss.floor, points: state.abyss.points, level: state.abyss.level, kills: state.abyss.kills } : {}),
    },
  };
}
