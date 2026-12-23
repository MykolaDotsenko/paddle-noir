import { ABYSS_CONFIG } from '../../src/config.js';
import { chooseCard } from '../../src/domain/abyss.js';
import { advanceGame, createInitialState, GAME_PHASE, startGame } from '../../src/domain/game.js';

// The Abyss game, set up as a test needs it: a bare floor with foes, finds and friends put where
// each case wants them, and the descent left to run.

export const RULES = ABYSS_CONFIG.abyss;
export const STEP = ABYSS_CONFIG.fixedStepSeconds;
const IDLE = { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null };
export const walking = (x = 0, y = 0) => ({ ...IDLE, move: { x, y } });

/** A floor of the test's own: nothing on it and nobody coming, unless the test asks. */
export const floor = (changes = {}) => ({
  name: 'Test', whisper: 'Hush', look: 'tokens', width: 1000, height: 1000, seconds: 60, crowd: [0, 0], armor: 1, fury: 1,
  posts: 0, cabinets: [], herds: [{ kind: 'glimmit', from: 0, weight: 1 }], arrivals: [], boss: false, ...changes,
});

/** Past its start, on the first floor, with the hero's arms put away. */
export function descent({ floors = [floor(), floor({ name: 'Below' })], relics = {}, friend = null, rest = 0, seed = 7, abyss: placed = {}, hero = {} } = {}) {
  const config = { ...ABYSS_CONFIG, abyss: { ...RULES, floors, loadout: { relics, friend, rest } } };
  const started = startGame(createInitialState(config, seed), config);
  const state = {
    ...started,
    serveCountdown: 0,
    abyss: { ...started.abyss, calm: 0, arms: {}, owed: 0, offer: null, nextId: 1000, soulIn: 999, heartIn: 999, ...placed, hero: { ...started.abyss.hero, ...hero } },
  };
  return { config, state };
}

let made = 0;

/** A foe of a kind, off to the hero's right and in no hurry, with whatever the test sets. */
export function foe(kind, placed = {}) {
  const { r, hp, power } = RULES.breeds[kind];
  const at = { x: 600, y: 500, ...placed };
  made += 1;
  return {
    id: 100 + (made % 800), kind, px: at.x, py: at.y, vx: 0, vy: 0, face: 0, r, hp, maxHp: placed.hp ?? hp, speed: 0, power, chill: 0, age: 0, stage: 0,
    actIn: 99, turns: 0, elite: false, gilded: false, small: false, ...at,
  };
}

export const friendOf = (species, placed = {}) => ({ id: 50, species, stage: 1, gilded: false, x: 500, y: 540, px: 500, py: 540, face: 0, actIn: 0, lunge: 0, ...placed });
export const find = (kind, placed = {}) => ({ id: 60, kind, x: 500, y: 500, species: null, gilded: false, ...placed });
export const glint = (x, y, worth = 1) => ({ id: 70, x, y, worth, drawn: false });

export const abyss = (state, changes) => ({ ...state, abyss: { ...state.abyss, ...changes } });
export const named = (events, type) => events.filter((event) => event.type === type);
export const only = (events, type) => {
  const found = named(events, type);
  if (found.length !== 1) throw new Error(`${found.length} ${type} events, not one`);
  return found[0];
};

/** Runs on, taking the first card whenever there is a choice, unless told not to. */
export function run(state, config, seconds, { input = walking(), until = () => false, cards = true } = {}) {
  const events = [];
  let next = state;

  for (let step = 0; step < Math.max(1, Math.round(seconds / STEP)) && next.phase === GAME_PHASE.RUNNING; step += 1) {
    next = advanceGame(next, STEP, typeof input === 'function' ? input(next) : input, config);
    events.push(...next.events);

    if (cards && next.abyss.offer) {
      next = chooseCard(next, config, 0);
      events.push(...next.events);
    }
    if (until(next, events)) {
      break;
    }
  }

  return { state: next, events };
}
