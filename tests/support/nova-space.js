import { NOVA_CONFIG } from '../../src/config.js';
import { advanceGame, createInitialState, GAME_PHASE, startGame } from '../../src/domain/game.js';
import { BUILD, shipY } from '../../src/domain/nova-flight.js';

// The Nova game, set up as a test needs it: enemies, shots and bonuses put where each case wants
// them, and the game left to run.

export const RULES = NOVA_CONFIG.nova;
export const STEP = NOVA_CONFIG.fixedStepSeconds;
export const SHIP_Y = shipY(NOVA_CONFIG);
export const IDLE = { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null };
export const at = (x, asked = {}) => ({ ...IDLE, pointerX: x, ...asked });

export const wave = (kind, count = 1, every = 0.1, formation = 'scatter', rush = false) => ({ kind, count, every, formation, rush });
export const EMPTY = Object.freeze({ name: 'Test', boss: null, waves: [] });

/** A boss of the test's own. */
export const bossOfTest = (changes = {}) => ({ name: 'Test Boss', look: 'goliath', rx: 60, ry: 40, hp: 100, top: 150, swing: 100, pace: 0.5, worth: 500, turrets: [], phases: [[{ kind: 'aimed', every: 1, count: 3, spread: 0.2 }], [{ kind: 'ring', every: 1, count: 12 }]], ...changes });

/** A sector of the test's own, held in its calm, with nothing coming in unless the test asks. */
export function game({ sectors = [EMPTY, EMPTY], supers = false, nova = {}, seed = 7, space: placed = {}, lives } = {}) {
  const config = { ...NOVA_CONFIG, supers: { ...NOVA_CONFIG.supers, enabled: supers }, nova: { ...RULES, ...nova, sectors } };
  const started = startGame(createInitialState(config, seed), config);
  const state = {
    ...started,
    serveCountdown: 0,
    lives: lives ?? started.lives,
    // Past its start, with the ship's first shot a while away so that it hits nothing by chance.
    nova: { ...started.nova, time: 1, offer: null, fireIn: 99, wingIn: 99, seekIn: 99, calm: 999, nextId: 1000, ...placed },
  };
  return { config, state };
}

let made = 0;

/** An enemy of a kind, with whatever the test sets. */
export function enemy(kind, placed = {}) {
  const { rx, ry, hp } = BUILD[kind];
  made += 1;
  return { id: 100 + (made % 800), kind, x: 250, y: 300, vx: 0, vy: 0, rx, ry, hp, maxHp: hp, age: 0, home: 0, sway: 0, phase: 0, angle: 0, spin: 0, fireIn: 99, stage: 0, ...placed };
}

export const bolt = (x, y, changes = {}) => ({ id: 1, kind: 'bolt', x, y, vx: 0, vy: -900, power: 1, radius: 3, hits: [], ...changes });
export const shotAt = (x, y, changes = {}) => ({ id: 2, x, y, vx: 0, vy: 250, ...changes });

export const space = (state, changes) => ({ ...state, nova: { ...state.nova, ...changes } });
export const named = (events, type) => events.filter((event) => event.type === type);

export function run(state, config, seconds, { input = at(30), until = () => false } = {}) {
  const events = [];
  let next = state;

  for (let step = 0; step < Math.round(seconds / STEP) && next.phase === GAME_PHASE.RUNNING; step += 1) {
    next = advanceGame(next, STEP, typeof input === 'function' ? input(next) : input, config);
    events.push(...next.events);

    if (until(next, events)) {
      break;
    }
  }

  return { state: next, events };
}
