import test from 'node:test';
import assert from 'node:assert/strict';

import { buildMatchConfig, GameController } from '../src/application/game-controller.js';
import { EMPTY_DEN } from '../src/application/den.js';
import { loadoutOf, ticketsFor } from '../src/application/hangar.js';
import { NICKNAMES } from '../src/application/nicknames.js';
import { GAME_COMMAND } from '../src/application/ports.js';
import { HIGH_SCORES, MATCH_CATALOG, RIVALS } from '../src/catalog.js';
import { ABYSS_CONFIG, BRICKS_CONFIG, DIFFICULTY_CONFIGS, GAME_CONFIG, NOVA_CONFIG, RUSH_CONFIG, TWO_PLAYER_CONFIG, WARP_CONFIG } from '../src/config.js';
import { GAME_PHASE } from '../src/domain/game.js';
import { HANGAR } from '../src/hangar.js';

function createFrameScheduler() {
  let nextId = 1;
  const pending = new Map();

  return {
    pending,
    request(callback) {
      const id = nextId++;
      pending.set(id, callback);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
    // Runs the frames requested so far, as the browser would on its next repaint.
    flush(timestamp) {
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach((callback) => callback(timestamp));
    },
  };
}

function createPort(extra = {}) {
  return {
    connected: false,
    handler: null,
    onCommand(handler) {
      this.handler = handler;
    },
    connect() {
      this.connected = true;
    },
    disconnect() {
      this.connected = false;
    },
    ...extra,
  };
}

const DEFAULT_STATS = { matches: 0, wins: 0, streak: 0, bestStreak: 0 };

function createPreferences(initial = {}) {
  let values = {
    mode: 'solo',
    difficulty: 'normal',
    powerUps: true,
    sound: true,
    music: true,
    vibration: true,
    tutorialSeen: true,
    bestRally: 0,
    bestRush: 0,
    bestBricks: 0,
    bestNova: 0,
    bestWarp: 0,
    bestAbyss: 0,
    deepest: 0,
    den: EMPTY_DEN,
    tickets: 0,
    hangar: { craft: '', owned: {} },
    warpTimes: [],
    signal: 0,
    stats: DEFAULT_STATS,
    rival: 0,
    careerStars: [],
    careerLosses: [],
    ...initial,
  };

  return {
    writes: [],
    get: () => values,
    set(changes) {
      this.writes.push(changes);
      values = { ...values, ...changes };
    },
  };
}

function setup(preferenceValues) {
  const scheduler = createFrameScheduler();
  const preferences = createPreferences(preferenceValues);
  const renderer = createPort({
    frames: [],
    render(state, config) {
      this.frames.push({ state, config });
    },
  });
  const view = createPort({
    presentations: [],
    render(presentation) {
      this.presentations.push(presentation);
    },
  });
  const input = createPort({
    current: { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null },
    layouts: [],
    configure(layout) {
      this.layouts.push(layout);
    },
    snapshot() {
      return this.current;
    },
  });
  const feedback = {
    received: [],
    configs: [],
    handle(events, state, config) {
      this.received.push({ types: events.map((event) => event.type), phase: state.phase });
      this.configs.push(config);
    },
  };
  let nextSeed = 100;
  const street = { chapters: 6, best: () => 1234, opened: 0, open() { this.opened += 1; } };
  const controller = new GameController({
    catalog: MATCH_CATALOG,
    preferences,
    renderer,
    input,
    view,
    scheduler,
    feedback: [feedback],
    seed: () => nextSeed++,
    street,
  });
  controller.connect();

  return { controller, street, scheduler, renderer, view, input, feedback, preferences };
}

const lastOf = (items) => items[items.length - 1];

// A ball a few units above the player's paddle, about to be returned.
const ballAtPlayerPaddle = {
  x: GAME_CONFIG.width / 2,
  y: GAME_CONFIG.height - GAME_CONFIG.paddle.inset - GAME_CONFIG.paddle.height - GAME_CONFIG.ball.radius - 3,
  vx: 0,
  vy: 400,
  spin: 0,
};

// Puts the ball in play, skipping the serve pause, with power-ups out of the way.
function inPlay(controller, overrides = {}) {
  controller.state = { ...controller.state, serveCountdown: 0, nextPickupIn: 999, ...overrides };
  controller.previousState = controller.state;
}

test('buildMatchConfig picks the tuning for the chosen mode, difficulty and options', () => {
  const choose = (choices) => buildMatchConfig(MATCH_CATALOG, { mode: 'solo', difficulty: 'normal', powerUps: true, ...choices });

  assert.strictEqual(choose({}), GAME_CONFIG);
  assert.strictEqual(choose({ difficulty: 'hard' }), DIFFICULTY_CONFIGS.hard);
  assert.strictEqual(choose({ difficulty: 'nonsense' }), GAME_CONFIG);
  assert.strictEqual(choose({ mode: 'rush', powerUps: true }), RUSH_CONFIG);
  assert.strictEqual(choose({ mode: 'duo' }), TWO_PLAYER_CONFIG);

  const quiet = choose({ powerUps: false });
  assert.equal(quiet.powerUps.enabled, false);
  assert.equal(quiet.ball, GAME_CONFIG.ball);
});

test('connecting draws the ready screen, sets up one player, and leaves the loop idle', () => {
  const { scheduler, renderer, view, input } = setup();

  assert.ok(renderer.connected && view.connected && input.connected);
  assert.equal(renderer.frames.length, 1);
  assert.strictEqual(renderer.frames[0].config, GAME_CONFIG);
  assert.deepEqual(input.layouts, [{ players: 1 }]);
  assert.deepEqual(lastOf(view.presentations), {
    phase: GAME_PHASE.READY,
    mode: 'solo',
    difficulty: 'normal',
    rules: GAME_CONFIG.rules,
    opponent: { label: 'CPU', name: 'Computer', proper: false },
    status: 'First to 7. Start when ready.',
    score: { player: 0, opponent: 0 },
    hits: { player: 0, opponent: 0 },
    lives: 0,
    maxLives: 0,
    rally: 0,
    longestRally: 0,
    bestRally: 0,
    newBest: false,
    bestRush: 0,
    newBestRush: false,
    matchPoint: null,
    modifiers: { player: { wide: 0, tiny: 0, ghost: 0, lag: 0 }, opponent: { wide: 0, tiny: 0, ghost: 0, lag: 0 } },
    stats: DEFAULT_STATS,
    winner: null,
    career: null,
    highScores: null,
    bricks: null,
    nova: null,
    warp: null,
    abyss: null,
    street: null,
  });
  assert.equal(scheduler.pending.size, 0);
});

test('the loop runs only while a match is running', () => {
  const { controller, scheduler, view } = setup();

  view.handler(GAME_COMMAND.START);
  assert.equal(controller.state.phase, GAME_PHASE.RUNNING);
  assert.equal(scheduler.pending.size, 1);

  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  assert.equal(controller.state.phase, GAME_PHASE.PAUSED);
  assert.equal(scheduler.pending.size, 0);
  assert.equal(lastOf(view.presentations).status, 'Game paused.');

  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  assert.equal(controller.state.phase, GAME_PHASE.RUNNING);
  assert.equal(scheduler.pending.size, 1);

  view.handler(GAME_COMMAND.RESET);
  assert.equal(controller.state.phase, GAME_PHASE.READY);
  assert.equal(scheduler.pending.size, 0);
});

test('the primary command starts an idle match and toggles pause during one', () => {
  const { controller, input } = setup();

  input.handler(GAME_COMMAND.PRIMARY);
  assert.equal(controller.state.phase, GAME_PHASE.RUNNING);

  input.handler(GAME_COMMAND.PRIMARY);
  assert.equal(controller.state.phase, GAME_PHASE.PAUSED);

  input.handler(GAME_COMMAND.PRIMARY);
  assert.equal(controller.state.phase, GAME_PHASE.RUNNING);

  controller.state = { ...controller.state, phase: GAME_PHASE.GAME_OVER, score: { player: 7, opponent: 3 } };
  input.handler(GAME_COMMAND.PRIMARY);
  assert.equal(controller.state.phase, GAME_PHASE.RUNNING);
  assert.deepEqual(controller.state.score, { player: 0, opponent: 0 });
});

test('a command draws the new state as it is, not blended with the frame before it', () => {
  const { controller, scheduler, renderer, view } = setup();

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { ball: { ...ballAtPlayerPaddle, y: 300 } });
  scheduler.flush(1000);
  scheduler.flush(1030);
  view.handler(GAME_COMMAND.RESTART);
  assert.deepEqual(lastOf(renderer.frames).state.ball, controller.state.ball);

  // A frame that comes before the next simulation step blends nothing old into it.
  scheduler.flush(1030);
  assert.deepEqual(lastOf(renderer.frames).state.ball, controller.state.ball);
});

test('Space on the menu sets up a match from the current choices, like the Play button', () => {
  const { controller, input, preferences } = setup();

  preferences.set({ mode: 'rush' });
  input.handler(GAME_COMMAND.PRIMARY);

  assert.strictEqual(controller.config, RUSH_CONFIG);
  assert.equal(controller.state.lives, RUSH_CONFIG.rules.lives);
});

test('restart abandons the current match for a fresh one', () => {
  const { controller, view, scheduler } = setup();

  view.handler(GAME_COMMAND.START);
  controller.state = { ...controller.state, score: { player: 3, opponent: 5 } };
  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  view.handler(GAME_COMMAND.RESTART);

  assert.equal(controller.state.phase, GAME_PHASE.RUNNING);
  assert.deepEqual(controller.state.score, { player: 0, opponent: 0 });
  assert.equal(scheduler.pending.size, 1);
});

test('every match gets a fresh seed', () => {
  const { controller, view } = setup();

  view.handler(GAME_COMMAND.START);
  const first = controller.state.seed;
  view.handler(GAME_COMMAND.RESTART);

  assert.notEqual(controller.state.seed, first);
});

test('focus loss pauses a running match and never resumes a paused one', () => {
  const { controller, input } = setup();

  input.handler(GAME_COMMAND.START);
  input.handler(GAME_COMMAND.PAUSE);
  assert.equal(controller.state.phase, GAME_PHASE.PAUSED);

  input.handler(GAME_COMMAND.PAUSE);
  assert.equal(controller.state.phase, GAME_PHASE.PAUSED);
});

test('commands that change nothing do not redraw', () => {
  const { renderer, view, input } = setup();

  input.handler(GAME_COMMAND.PAUSE);
  assert.equal(renderer.frames.length, 1);

  view.handler(GAME_COMMAND.START);
  view.handler(GAME_COMMAND.START);
  assert.equal(renderer.frames.length, 2);
  assert.equal(view.presentations.length, 2);
});

test('a new match uses the mode and difficulty chosen in the preferences at that moment', () => {
  const { controller, view, input, preferences } = setup({ difficulty: 'easy' });

  assert.strictEqual(controller.config, DIFFICULTY_CONFIGS.easy);

  preferences.set({ difficulty: 'hard' });
  view.handler(GAME_COMMAND.START);
  assert.strictEqual(controller.config, DIFFICULTY_CONFIGS.hard);

  // Changing it mid-match waits for the next match.
  preferences.set({ mode: 'duo' });
  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  view.handler(GAME_COMMAND.START);
  assert.strictEqual(controller.config, DIFFICULTY_CONFIGS.hard);
  assert.deepEqual(lastOf(input.layouts), { players: 1 });

  // Going back to the menu applies the new mode right away, so the menu shows the right layout.
  view.handler(GAME_COMMAND.RESET);
  assert.strictEqual(controller.config, TWO_PLAYER_CONFIG);
  assert.equal(lastOf(view.presentations).mode, 'duo');
  assert.deepEqual(lastOf(input.layouts), { players: 2 });
});

test('events reach every feedback adapter once, from commands and from simulation steps', () => {
  const { controller, scheduler, view, feedback } = setup();

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { ball: ballAtPlayerPaddle });
  scheduler.flush(1000);
  scheduler.flush(1020);
  view.handler(GAME_COMMAND.TOGGLE_PAUSE);

  assert.deepEqual(feedback.received, [
    { types: ['match-start'], phase: GAME_PHASE.RUNNING },
    { types: ['paddle-hit'], phase: GAME_PHASE.RUNNING },
    { types: ['paused'], phase: GAME_PHASE.PAUSED },
  ]);
  assert.ok(feedback.configs.every((config) => config === controller.config), 'each with the match\'s tuning');
});

test('frames blend the last two simulation steps', () => {
  const { controller, scheduler, renderer, view } = setup();

  view.handler(GAME_COMMAND.START);
  inPlay(controller);
  scheduler.flush(1000);
  scheduler.flush(1000 + GAME_CONFIG.fixedStepSeconds * 1500);

  const frame = lastOf(renderer.frames).state;
  const expectedY = (controller.previousState.ball.y + controller.state.ball.y) / 2;

  assert.notEqual(controller.previousState, controller.state);
  assert.ok(Math.abs(frame.ball.y - expectedY) < 1e-9);
});

// A frame may run several steps; the hit lands on the first, so check the feedback log
// rather than the events of whichever step came last.
const sawHit = (feedback) => feedback.received.some((entry) => entry.types.includes('paddle-hit'));

test('a hard hit freezes the picture for an instant', () => {
  const { controller, scheduler, view, feedback } = setup();

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { ball: { ...ballAtPlayerPaddle, vy: GAME_CONFIG.ball.maxSpeed } });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.ok(sawHit(feedback));
  assert.ok(controller.loop.holdSeconds > 0);
});

test('a soft hit does not freeze the picture', () => {
  const { controller, scheduler, view, feedback } = setup();

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { ball: ballAtPlayerPaddle });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.ok(sawHit(feedback));
  assert.equal(controller.loop.holdSeconds, 0);
});

test('a firm hit short of top speed also freezes the picture', () => {
  const { controller, scheduler, view, feedback } = setup();
  const { initialSpeed, maxSpeed } = GAME_CONFIG.ball;

  view.handler(GAME_COMMAND.START);
  // Leaves the paddle at about three quarters of the way from serve speed to top speed.
  inPlay(controller, { ball: { ...ballAtPlayerPaddle, vy: initialSpeed + 0.68 * (maxSpeed - initialSpeed) } });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.ok(sawHit(feedback));
  assert.ok(controller.loop.holdSeconds > 0);
});

test('slow motion waits for a fast ball in the last stretch, never during a serve pause', () => {
  const winning = GAME_CONFIG.rules.winningScore;
  const matchPoint = { score: { player: winning - 1, opponent: 0 } };
  const closing = { ...ballAtPlayerPaddle, y: ballAtPlayerPaddle.y - 100, vy: 900 };
  const cases = [
    ['a serve pause', { ...matchPoint, serveCountdown: 1, ball: closing }],
    ['a ball far from the paddle', { ...matchPoint, ball: { ...closing, y: GAME_CONFIG.height * 0.3 } }],
    ['a slow ball', { ...matchPoint, ball: { ...closing, vy: GAME_CONFIG.ball.initialSpeed } }],
  ];

  for (const [name, overrides] of cases) {
    const { controller, scheduler, view } = setup();

    view.handler(GAME_COMMAND.START);
    inPlay(controller, overrides);
    scheduler.flush(1000);
    scheduler.flush(1020);
    assert.equal(controller.loop.timeScale, 1, name);
  }
});

test('a fast ball closing on a paddle at match point plays in slow motion', () => {
  const { controller, scheduler, view } = setup();
  const winning = GAME_CONFIG.rules.winningScore;

  view.handler(GAME_COMMAND.START);
  inPlay(controller, {
    score: { player: winning - 1, opponent: 0 },
    ball: { ...ballAtPlayerPaddle, y: ballAtPlayerPaddle.y - 100, vy: 900 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.ok(controller.loop.timeScale < 1);

  // Nothing dramatic about the same ball in an ordinary rally.
  inPlay(controller, { score: { player: 0, opponent: 0 }, ball: { ...ballAtPlayerPaddle, y: ballAtPlayerPaddle.y - 100, vy: 900 } });
  scheduler.flush(1040);
  assert.equal(controller.loop.timeScale, 1);
});

test('the winning point shows the final frame, stops the loop, and records a Solo win', () => {
  const { controller, scheduler, renderer, view, feedback, preferences } = setup({ stats: { matches: 2, wins: 1, streak: 1, bestStreak: 1 } });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, {
    score: { player: GAME_CONFIG.rules.winningScore - 1, opponent: 0 },
    ball: { x: 250, y: -GAME_CONFIG.ball.radius - 1, vx: 0, vy: -300, spin: 0 },
  });

  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(scheduler.pending.size, 0);
  assert.strictEqual(lastOf(renderer.frames).state, controller.state);
  assert.deepEqual(lastOf(feedback.received).types, ['point', 'game-over']);
  assert.deepEqual(lastOf(preferences.writes), { stats: { matches: 3, wins: 2, streak: 2, bestStreak: 2 } });

  const presentation = lastOf(view.presentations);
  assert.equal(presentation.status, 'Match complete — you won.');
  assert.equal(presentation.winner, 'player');
  assert.deepEqual(presentation.stats, { matches: 3, wins: 2, streak: 2, bestStreak: 2 });
});

test('a lost Solo match resets the streak but keeps the best one', () => {
  const { controller, scheduler, view, preferences } = setup({ stats: { matches: 4, wins: 3, streak: 3, bestStreak: 3 } });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, {
    score: { player: 0, opponent: GAME_CONFIG.rules.winningScore - 1 },
    ball: { x: 250, y: GAME_CONFIG.height + GAME_CONFIG.ball.radius + 1, vx: 0, vy: 300, spin: 0 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.deepEqual(lastOf(preferences.writes), { stats: { matches: 5, wins: 3, streak: 0, bestStreak: 3 } });
  assert.equal(lastOf(view.presentations).status, 'Match complete — computer won.');
});

test('a Rush run ends when the lives run out and records the hit count', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'rush', bestRush: 5 });

  assert.strictEqual(controller.config, RUSH_CONFIG);
  view.handler(GAME_COMMAND.START);
  assert.equal(lastOf(view.presentations).maxLives, RUSH_CONFIG.rules.lives);

  inPlay(controller, {
    lives: 1,
    hits: { player: 9, opponent: 8 },
    ball: { x: 250, y: GAME_CONFIG.height + GAME_CONFIG.ball.radius + 1, vx: 0, vy: 300, spin: 0 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);

  const presentation = lastOf(view.presentations);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(presentation.status, 'Run over — 9 hits. Number 10 on the high-score table.');
  assert.equal(presentation.bestRush, 9);
  assert.equal(presentation.newBestRush, true);
  assert.equal(presentation.stats.matches, 0);
  assert.deepEqual(lastOf(preferences.writes), { bestRush: 9 });
});

// The Rush high-score table: the player's best run among the regulars' rows.

/** Ends the Rush run under way with that many hits. */
function finishRun({ controller, scheduler }, hits) {
  inPlay(controller, {
    lives: 1,
    hits: { player: hits, opponent: hits },
    ball: { x: 250, y: GAME_CONFIG.height + GAME_CONFIG.ball.radius + 1, vx: 0, vy: 300, spin: 0 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);
}

test('in Rush the menu shows where the player stands on the high-score table, and no other mode does', () => {
  const { view } = setup({ mode: 'rush', bestRush: 21, initials: 'MYK' });
  const table = lastOf(view.presentations).highScores;

  assert.equal(table.rows.length, HIGH_SCORES.length);
  assert.deepEqual(table.own, { initials: 'MYK', name: 'You', hits: 21, rank: 8, own: true });
  assert.equal(table.target.initials, 'JAN');
  assert.equal(table.signed, true);
  assert.deepEqual(table.passed, []);

  const fresh = lastOf(setup({ mode: 'rush' }).view.presentations).highScores;
  assert.equal(fresh.own.rank, 0);
  assert.equal(fresh.signed, false);
  assert.deepEqual(fresh.rows.map((row) => row.initials), HIGH_SCORES.map((row) => row.initials));

  for (const mode of ['solo', 'duo', 'career']) {
    assert.equal(lastOf(setup({ mode, bestRush: 21 }).view.presentations).highScores, null, mode);
  }
});

test('a run that beats the player\'s best names whose rows it went past, until the next run or the menu', () => {
  const context = setup({ mode: 'rush', bestRush: 5 });
  const { controller, view } = context;

  view.handler(GAME_COMMAND.START);
  assert.deepEqual(controller.presentation().highScores.passed, [], 'nothing while the run is on');
  finishRun(context, 21);

  const table = lastOf(view.presentations).highScores;
  assert.deepEqual(table.passed, ['Rookie Roma', 'Aunt Halyna', 'Twisty Taras']);
  assert.equal(table.own.rank, 8);
  assert.equal(lastOf(view.presentations).status, 'Run over — 21 hits. Number 8 on the high-score table.');

  view.handler(GAME_COMMAND.START);
  assert.deepEqual(controller.presentation().highScores.passed, [], 'the next run starts clean');
  assert.equal(controller.presentation().highScores.own.rank, 8);

  finishRun(context, 30);
  assert.deepEqual(lastOf(view.presentations).highScores.passed, ['The Janitor', 'Hoarder Hryts']);
  view.handler(GAME_COMMAND.RESET);
  assert.deepEqual(lastOf(view.presentations).highScores.passed, [], 'and so does the menu');
  assert.equal(lastOf(view.presentations).highScores.own.hits, 30);
});

test('a run short of the player\'s best changes nothing on the table, and says so plainly', () => {
  const context = setup({ mode: 'rush', bestRush: 21 });
  const { view, preferences } = context;

  view.handler(GAME_COMMAND.START);
  finishRun(context, 12);

  const presentation = lastOf(view.presentations);
  assert.equal(presentation.status, 'Run over — 12 hits.');
  assert.equal(presentation.newBestRush, false);
  assert.deepEqual(presentation.highScores.passed, []);
  assert.equal(presentation.highScores.own.hits, 21, 'the row is the best run, not the last');
  assert.ok(!preferences.writes.some((write) => 'bestRush' in write));

  // A better run that passes nobody is a record, but no climb.
  view.handler(GAME_COMMAND.START);
  finishRun(context, 22);
  assert.equal(lastOf(view.presentations).status, 'Run over — 22 hits.');
  assert.equal(lastOf(view.presentations).newBestRush, true);
  assert.equal(lastOf(view.presentations).highScores.own.rank, 8);
});

test('the table is worked out again only when the record or the initials change', () => {
  const { controller, view, preferences } = setup({ mode: 'rush', bestRush: 21 });
  const table = controller.presentation().highScores;

  assert.strictEqual(controller.presentation().highScores, table, 'the same object frame after frame');

  preferences.set({ initials: 'MYK' });
  const signed = controller.presentation().highScores;
  assert.notStrictEqual(signed, table);
  assert.equal(signed.own.initials, 'MYK');
  assert.strictEqual(controller.presentation().highScores, signed);

  preferences.set({ bestRush: 40 });
  assert.equal(controller.presentation().highScores.own.rank, 4, 'another tab\'s record shows too');
  assert.equal(view.presentations.length, 1, 'none of which draws anything by itself');
});

test('the refresh command shows the screen again as it is, whatever the phase', () => {
  const context = setup({ mode: 'rush', bestRush: 5 });
  const { controller, view, renderer, scheduler, preferences, feedback } = context;

  view.handler(GAME_COMMAND.START);
  finishRun(context, 21);
  const before = { state: controller.state, drawn: view.presentations.length, frames: renderer.frames.length, events: feedback.received.length };

  preferences.set({ initials: 'MYK' });
  view.handler(GAME_COMMAND.REFRESH);

  assert.strictEqual(controller.state, before.state, 'the match is as it was');
  assert.equal(view.presentations.length, before.drawn + 1);
  assert.equal(renderer.frames.length, before.frames + 1);
  assert.equal(feedback.received.length, before.events, 'nothing is announced again');
  assert.equal(lastOf(view.presentations).highScores.own.initials, 'MYK');
  assert.deepEqual(lastOf(view.presentations).highScores.passed, ['Rookie Roma', 'Aunt Halyna', 'Twisty Taras'], 'the run\'s climb still shows');
  assert.equal(scheduler.pending.size, 0, 'and the loop stays idle');

  // During a match it neither pauses nor restarts anything.
  view.handler(GAME_COMMAND.START);
  const running = controller.state;
  view.handler(GAME_COMMAND.REFRESH);
  assert.strictEqual(controller.state, running);
  assert.equal(scheduler.pending.size, 1);
});

test('during a Rush run the status line counts the lives actually left', () => {
  const { controller, view } = setup({ mode: 'rush' });

  view.handler(GAME_COMMAND.START);
  controller.state = { ...controller.state, lives: 2, hits: { player: 4, opponent: 3 } };

  assert.equal(controller.statusText(), '4 hits, 2 lives left');
});

test('a Rush record is celebrated for that run only', () => {
  const { controller, scheduler, view } = setup({ mode: 'rush', bestRush: 5 });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, {
    lives: 1,
    hits: { player: 9, opponent: 8 },
    ball: { x: 250, y: GAME_CONFIG.height + GAME_CONFIG.ball.radius + 1, vx: 0, vy: 300, spin: 0 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.equal(controller.presentation().newBestRush, true);

  view.handler(GAME_COMMAND.START);
  assert.equal(controller.presentation().newBestRush, false);
});

test('a two-player match names the second player and keeps Solo statistics untouched', () => {
  const { controller, scheduler, view, input, preferences } = setup({ mode: 'duo' });

  assert.deepEqual(input.layouts, [{ players: 2 }]);
  view.handler(GAME_COMMAND.START);
  assert.equal(lastOf(view.presentations).status, 'You 0 — 0 Player 2');

  inPlay(controller, {
    score: { player: 0, opponent: GAME_CONFIG.rules.winningScore - 1 },
    ball: { x: 250, y: GAME_CONFIG.height + GAME_CONFIG.ball.radius + 1, vx: 0, vy: 300, spin: 0 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.equal(lastOf(view.presentations).status, 'Match complete — player 2 won.');
  assert.ok(preferences.writes.every((write) => !('stats' in write)));
});

test('a longer rally than ever before is remembered and flagged for this match', () => {
  const { controller, scheduler, view, preferences } = setup({ bestRally: 3 });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { rally: 3, longestRally: 3, ball: ballAtPlayerPaddle });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.deepEqual(preferences.writes, [{ bestRally: 4 }]);
  assert.equal(lastOf(view.presentations).bestRally, 4);
  assert.equal(lastOf(view.presentations).newBest, true);

  view.handler(GAME_COMMAND.RESTART);
  assert.equal(lastOf(view.presentations).newBest, false);
  assert.equal(lastOf(view.presentations).bestRally, 4);
});

test('rallies in Rush and two-player matches do not touch the Solo best rally', () => {
  for (const mode of ['rush', 'duo']) {
    const { controller, scheduler, view, preferences } = setup({ mode, bestRally: 2 });

    view.handler(GAME_COMMAND.START);
    inPlay(controller, { rally: 9, longestRally: 9, ball: ballAtPlayerPaddle });
    scheduler.flush(1000);
    scheduler.flush(1020);

    assert.equal(controller.state.longestRally, 10, mode);
    assert.ok(preferences.writes.every((write) => !('bestRally' in write)), mode);
    assert.equal(lastOf(view.presentations).newBest, false, mode);
  }
});

test('records are read fresh, so a higher one saved by another tab is not overwritten', () => {
  const { controller, scheduler, view, preferences } = setup({ bestRally: 3 });

  view.handler(GAME_COMMAND.START);
  // Meanwhile another tab raised the record to 12.
  preferences.set({ bestRally: 12 });
  preferences.writes.length = 0;
  inPlay(controller, { rally: 3, longestRally: 3, ball: ballAtPlayerPaddle });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.deepEqual(preferences.writes, []);
  assert.equal(lastOf(view.presentations).bestRally, 12);
});

test('leaving a Solo match after a point has been played counts as a loss', () => {
  for (const command of [GAME_COMMAND.RESTART, GAME_COMMAND.RESET]) {
    const { controller, view, preferences } = setup({ stats: { matches: 9, wins: 9, streak: 9, bestStreak: 9 } });

    view.handler(GAME_COMMAND.START);
    inPlay(controller, { score: { player: 0, opponent: 6 } });
    view.handler(GAME_COMMAND.TOGGLE_PAUSE);
    view.handler(command);

    assert.deepEqual(preferences.get().stats, { matches: 10, wins: 9, streak: 0, bestStreak: 9 }, command);
  }
});

test('a Solo match left before its first point, or a finished one, is not counted again', () => {
  const { controller, scheduler, view, preferences } = setup();

  view.handler(GAME_COMMAND.START);
  view.handler(GAME_COMMAND.RESTART);
  assert.deepEqual(preferences.get().stats, DEFAULT_STATS, 'no point played yet');

  inPlay(controller, {
    score: { player: 0, opponent: GAME_CONFIG.rules.winningScore - 1 },
    ball: { x: 250, y: GAME_CONFIG.height + GAME_CONFIG.ball.radius + 1, vx: 0, vy: 300, spin: 0 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);
  view.handler(GAME_COMMAND.RESTART);

  assert.equal(preferences.get().stats.matches, 1, 'the finished match counts once');
});

test('leaving a Rush run or a two-player match records no Solo statistics', () => {
  for (const mode of ['rush', 'duo']) {
    const { controller, view, preferences } = setup({ mode });

    view.handler(GAME_COMMAND.START);
    inPlay(controller, { score: { player: 2, opponent: 3 } });
    view.handler(GAME_COMMAND.RESET);

    assert.deepEqual(preferences.get().stats, DEFAULT_STATS, mode);
  }
});

test('a short first rally is saved as the record without being celebrated', () => {
  const { controller, scheduler, view, preferences } = setup();

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { ball: ballAtPlayerPaddle });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.deepEqual(preferences.writes, [{ bestRally: 1 }]);
  assert.equal(lastOf(view.presentations).bestRally, 1);
  assert.equal(lastOf(view.presentations).newBest, false);
});

test('with the fun extras on, the computer signs in under a nickname for the whole match', () => {
  const { controller, view, input } = setup({ jokes: true });

  const first = controller.presentation().opponent;
  assert.equal(first.proper, true);
  assert.ok(NICKNAMES.includes(first.name), first.name);
  assert.equal(first.label, first.name);

  view.handler(GAME_COMMAND.START);
  controller.state = { ...controller.state, score: { player: 1, opponent: 2 } };
  assert.deepEqual(controller.presentation().opponent, first, 'the same rival all match');
  assert.equal(controller.statusText(), `You 1 — 2 ${first.name}`);

  controller.state = { ...controller.state, phase: GAME_PHASE.GAME_OVER, score: { player: 1, opponent: 7 } };
  assert.equal(controller.statusText(), `Match complete — ${first.name} won.`);

  // Over a run of matches the rival changes: the nickname comes from the seed.
  const seen = new Set([first.name]);
  for (let match = 0; match < 40; match += 1) {
    input.handler(GAME_COMMAND.RESTART);
    seen.add(controller.presentation().opponent.name);
  }
  assert.ok(seen.size >= 5, `saw ${seen.size} nicknames`);
});

test('a second person and the plain computer keep their usual names', () => {
  const duo = setup({ jokes: true, mode: 'duo' });
  assert.deepEqual(duo.controller.presentation().opponent, { label: 'P2', name: 'Player 2', proper: false });

  const plain = setup({ jokes: false });
  assert.deepEqual(plain.controller.presentation().opponent, { label: 'CPU', name: 'Computer', proper: false });
  plain.view.handler(GAME_COMMAND.START);
  assert.equal(plain.controller.statusText(), 'You 0 — 0 Computer');
});

test('the status line reports the live score, match point, and a Rush run', () => {
  const { controller } = setup();

  controller.state = { ...controller.state, phase: GAME_PHASE.RUNNING, score: { player: 2, opponent: 5 } };
  assert.equal(controller.statusText(), 'You 2 — 5 Computer');
  assert.equal(controller.presentation().matchPoint, null);

  controller.state = { ...controller.state, score: { player: 6, opponent: 5 } };
  assert.equal(controller.presentation().matchPoint, 'player');

  controller.state = { ...controller.state, phase: GAME_PHASE.GAME_OVER, score: { player: 2, opponent: 7 } };
  assert.equal(controller.statusText(), 'Match complete — computer won.');
});

test('disconnect stops the loop and releases every adapter', () => {
  const { controller, scheduler, renderer, view, input } = setup();

  view.handler(GAME_COMMAND.START);
  controller.disconnect();

  assert.equal(scheduler.pending.size, 0);
  assert.ok(!renderer.connected && !view.connected && !input.connected);
});

// The career: a ladder of rivals, stars, and rivals that play tired after two wins in a row.

/** Plays the current career match to its last point, won 7 to `conceded` or lost 0 to 7. */
function finishCareerMatch({ controller, scheduler }, { won, conceded = 0 }) {
  inPlay(controller, won
    ? { score: { player: 6, opponent: conceded }, ball: { x: 250, y: -GAME_CONFIG.ball.radius - 1, vx: 0, vy: -300, spin: 0 } }
    : { score: { player: 0, opponent: 6 }, ball: { x: 250, y: GAME_CONFIG.height + GAME_CONFIG.ball.radius + 1, vx: 0, vy: 300, spin: 0 } });
  scheduler.flush(1000);
  scheduler.flush(1020);
}

test('supers are the player\'s choice in Solo, two-player and career matches, and never in Rush', () => {
  const choose = (choices) => buildMatchConfig(MATCH_CATALOG, { mode: 'solo', difficulty: 'normal', powerUps: true, supers: true, ...choices });

  for (const mode of ['solo', 'duo', 'career']) {
    const on = choose({ mode });
    assert.equal(on.supers.enabled, true, mode);
    assert.equal(choose({ mode, supers: false }).supers.enabled, false, mode);
    assert.equal(on.supers.cpuChance, (mode === 'duo' ? TWO_PLAYER_CONFIG : mode === 'career' ? RIVALS[0].config : GAME_CONFIG).supers.cpuChance);
  }

  assert.strictEqual(choose({ mode: 'rush' }), RUSH_CONFIG);
  assert.equal(choose({ difficulty: 'hard' }).supers.cpuChance, DIFFICULTY_CONFIGS.hard.supers.cpuChance, 'each difficulty keeps its own');
  assert.equal(choose({ mode: 'career', rival: 3, losses: 2 }).supers.enabled, true, 'a tired rival plays supers too');
  assert.strictEqual(choose({ supers: false }), GAME_CONFIG, 'without supers a match is built exactly as before');
});

test('the match the controller builds follows the Supers setting', () => {
  const { renderer } = setup({ supers: true });
  assert.equal(lastOf(renderer.frames).config.supers.enabled, true);

  const { renderer: plain } = setup({ supers: false });
  assert.equal(lastOf(plain.frames).config.supers.enabled, false);
});

test('a career match is built from the chosen rival, which plays tired after beating the player twice', () => {
  const choose = (choices) => buildMatchConfig(MATCH_CATALOG, { mode: 'career', difficulty: 'hard', powerUps: false, ...choices });

  assert.strictEqual(choose({ rival: 3 }), RIVALS[3].config);
  assert.strictEqual(choose({}), RIVALS[0].config);
  assert.strictEqual(choose({ rival: 99 }), RIVALS[0].config);
  assert.strictEqual(choose({ rival: 3, losses: 1 }), RIVALS[3].config);
  assert.ok(choose({ rival: 3, losses: 2 }).opponent.maxSpeed < RIVALS[3].config.opponent.maxSpeed);
});

test('the career menu names the rival and shows where the player stands on the ladder', () => {
  const { controller, renderer, view } = setup({ mode: 'career', rival: 1, careerStars: [3], careerLosses: [0, 2] });
  const presentation = lastOf(view.presentations);

  assert.strictEqual(lastOf(renderer.frames).config.opponent.maxSpeed, RIVALS[1].config.opponent.maxSpeed * 0.9, 'tired');
  assert.deepEqual(presentation.opponent, { label: 'Halyna', name: 'Aunt Halyna', proper: true });
  assert.equal(presentation.status, 'Career, 2 of 10: Aunt Halyna. First to 7.');
  assert.deepEqual(presentation.career, {
    index: 1,
    count: 10,
    unlocked: 1,
    rival: { name: 'Aunt Halyna', short: 'Halyna', story: RIVALS[1].story, emblem: RIVALS[1].emblem, says: RIVALS[1].says, boss: false },
    stars: 0,
    earned: 0,
    eased: true,
    next: null,
    totalStars: 3,
    beaten: 1,
  });
  assert.equal(controller.presentation().rules, RIVALS[1].config.rules);
});

test('the ladder stays closed past the first rival not yet beaten', () => {
  const { view } = setup({ mode: 'career', rival: 7, careerStars: [2, 1] });

  assert.equal(lastOf(view.presentations).career.index, 2);
  assert.equal(lastOf(view.presentations).opponent.name, RIVALS[2].name);
});

test('a career win earns stars, keeps the best, and moves the ladder on to the next rival', () => {
  const context = setup({ mode: 'career', rival: 0, careerStars: [1], careerLosses: [1] });

  context.view.handler(GAME_COMMAND.START);
  finishCareerMatch(context, { won: true, conceded: 1 });

  assert.deepEqual(lastOf(context.preferences.writes), {
    careerStars: [3, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    careerLosses: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    rival: 1,
  });

  const result = lastOf(context.view.presentations);
  assert.equal(result.status, 'Match complete — you won.');
  assert.equal(result.career.earned, 3);
  assert.equal(result.career.next, 'Aunt Halyna');
  assert.equal(result.career.index, 0, 'the result is about the match just played');

  // Play again takes on the next rival.
  context.view.handler(GAME_COMMAND.START);
  assert.equal(lastOf(context.view.presentations).opponent.name, 'Aunt Halyna');
  assert.equal(lastOf(context.view.presentations).career.next, null);
});

test('a career loss earns nothing, counts toward a tired rival, and keeps the rival', () => {
  const context = setup({ mode: 'career', rival: 1, careerStars: [2], careerLosses: [0, 1] });

  context.view.handler(GAME_COMMAND.START);
  finishCareerMatch(context, { won: false });

  assert.deepEqual(lastOf(context.preferences.writes), {
    careerStars: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    careerLosses: [0, 2, 0, 0, 0, 0, 0, 0, 0, 0],
    rival: 1,
  });
  assert.equal(lastOf(context.view.presentations).status, 'Match complete — Aunt Halyna won.');
  assert.equal(lastOf(context.view.presentations).career.eased, true);
  assert.equal(lastOf(context.view.presentations).career.next, null);

  // The next match is against the same rival, now tired.
  context.view.handler(GAME_COMMAND.START);
  assert.equal(context.controller.config.opponent.maxSpeed, RIVALS[1].config.opponent.maxSpeed * 0.9);
});

test('a replayed win keeps the better stars, and beating the final boss leaves it chosen', () => {
  const beaten = [3, 3, 3, 3, 3, 3, 3, 3, 3, 1];
  const context = setup({ mode: 'career', rival: 9, careerStars: beaten });

  context.view.handler(GAME_COMMAND.START);
  finishCareerMatch(context, { won: true, conceded: 5 });

  assert.deepEqual(lastOf(context.preferences.writes).careerStars, beaten, 'one star does not replace a better result');
  assert.equal(lastOf(context.preferences.writes).rival, 9);
  assert.equal(lastOf(context.view.presentations).career.next, null);
});

test('a champion of the nine regulars finds the landlord waiting at the top of the ladder', () => {
  const context = setup({ mode: 'career', rival: 8, careerStars: [3, 3, 3, 3, 3, 3, 3, 3, 2] });

  assert.equal(lastOf(context.view.presentations).career.unlocked, 9, 'stars saved before the ladder grew open it');

  context.view.handler(GAME_COMMAND.START);
  finishCareerMatch(context, { won: true, conceded: 5 });

  assert.equal(lastOf(context.preferences.writes).rival, 9);
  assert.equal(lastOf(context.view.presentations).career.next, 'The Landlord');
});

test('the career keeps its own records: no Solo streak, no best rally, and leaving costs nothing', () => {
  const context = setup({ mode: 'career', stats: { matches: 3, wins: 3, streak: 3, bestStreak: 3 }, bestRally: 2 });

  context.view.handler(GAME_COMMAND.START);
  inPlay(context.controller, { score: { player: 2, opponent: 3 }, rally: 9, longestRally: 9 });
  context.scheduler.flush(1000);
  context.view.handler(GAME_COMMAND.RESET);

  assert.deepEqual(context.preferences.get().stats, { matches: 3, wins: 3, streak: 3, bestStreak: 3 });
  assert.equal(context.preferences.get().bestRally, 2);
  assert.deepEqual(context.preferences.get().careerLosses, []);
});

test('in a career match the Fun switch never renames the rival', () => {
  const { view } = setup({ mode: 'career', jokes: true, rival: 0 });

  assert.deepEqual(lastOf(view.presentations).opponent, { label: 'Roma', name: 'Rookie Roma', proper: true });
});

// Bricks: the second game, the paddle against a wall.

const BRICKS = BRICKS_CONFIG.bricks;
/** A ball about to fall out of the court, with the paddle out of its way. */
const lostBall = { x: 440, y: BRICKS_CONFIG.height + BRICKS_CONFIG.ball.radius - 1, vx: 0, vy: 400, spin: 0 };

test('Bricks plays on its own tuning, with supers as the player chose', () => {
  const choose = (choices) => buildMatchConfig(MATCH_CATALOG, { mode: 'bricks', difficulty: 'hard', powerUps: true, ...choices });

  assert.strictEqual(choose({ supers: false }), BRICKS_CONFIG, 'neither the difficulty nor the power-ups setting touches it');
  assert.equal(choose({ supers: true }).supers.enabled, true);
  assert.strictEqual(choose({ supers: true }).bricks, BRICKS);
  assert.equal(MATCH_CATALOG.bricks.rules.kind, 'bricks');
});

test('in the menu Bricks tells what there is to do, and one person plays', () => {
  const { view, input, controller } = setup({ mode: 'bricks', bestBricks: 4200 });
  const presentation = lastOf(view.presentations);

  assert.equal(presentation.mode, 'bricks');
  assert.equal(presentation.status, `Bricks: break all ${BRICKS.levels.length} walls.`);
  assert.deepEqual(presentation.bricks, { level: 1, levels: BRICKS.levels.length, name: BRICKS.levels[0].name, points: 0, best: 4200, newBest: false });
  assert.deepEqual(presentation.opponent, { label: 'Wall', name: 'The wall', proper: false });
  assert.equal(presentation.maxLives, BRICKS_CONFIG.rules.lives);
  assert.equal(presentation.highScores, null);
  assert.equal(presentation.career, null);
  assert.equal(presentation.matchPoint, null);
  assert.deepEqual(lastOf(input.layouts), { players: 1 });
  assert.ok(controller.state.bricks.bricks.length > 0, 'the wall is up behind the menu');
});

test('the other modes have nothing of Bricks to show', () => {
  for (const mode of ['solo', 'rush', 'duo', 'career']) {
    assert.equal(lastOf(setup({ mode }).view.presentations).bricks, null, mode);
  }
});

test('while a Bricks game runs the status line tells the wall, the points and the balls left', () => {
  const { controller, scheduler, view } = setup({ mode: 'bricks' });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { bricks: { ...controller.state.bricks, points: 340 }, ball: { x: 250, y: 600, vx: 0, vy: -1, spin: 0 } });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.equal(lastOf(view.presentations).status, `Wall 1, ${BRICKS.levels[0].name}: 340 points, 3 balls left`);
  assert.equal(lastOf(view.presentations).bricks.points, 340);

  inPlay(controller, { lives: 1 });
  scheduler.flush(1040);
  assert.match(lastOf(view.presentations).status, /1 ball left$/);

  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  assert.equal(lastOf(view.presentations).status, 'Game paused.');
});

test('a life won in Bricks shows as one more, not as one already lost', () => {
  const { controller, scheduler, view } = setup({ mode: 'bricks' });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { lives: 5, ball: { x: 250, y: 600, vx: 0, vy: -1, spin: 0 } });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.deepEqual([lastOf(view.presentations).lives, lastOf(view.presentations).maxLives], [5, 5]);
});

test('a Bricks game lost on its last ball records the points, and a record is celebrated', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'bricks', bestBricks: 500 });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { lives: 1, player: { x: 60, vx: 0 }, bricks: { ...controller.state.bricks, points: 1280, level: 2 }, ball: lostBall });
  scheduler.flush(1000);
  scheduler.flush(1020);

  const presentation = lastOf(view.presentations);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(presentation.winner, 'opponent');
  assert.equal(presentation.status, `Game over on wall 3 of ${BRICKS.levels.length} — 1280 points.`);
  assert.deepEqual({ best: presentation.bricks.best, newBest: presentation.bricks.newBest }, { best: 1280, newBest: true });
  assert.deepEqual(lastOf(preferences.writes), { bestBricks: 1280 });
  assert.equal(presentation.stats.matches, 0, 'it is not a Solo match');
});

test('a Bricks game short of the record changes nothing, and the next game starts unmarked', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'bricks', bestBricks: 5000 });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { lives: 1, player: { x: 60, vx: 0 }, bricks: { ...controller.state.bricks, points: 90 }, ball: lostBall });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.equal(lastOf(view.presentations).bricks.newBest, false);
  assert.ok(!preferences.writes.some((write) => 'bestBricks' in write));

  // A record, then another game: the badge does not carry over.
  preferences.set({ bestBricks: 10 });
  view.handler(GAME_COMMAND.START);
  inPlay(controller, { lives: 1, player: { x: 60, vx: 0 }, bricks: { ...controller.state.bricks, points: 90 }, ball: lostBall });
  scheduler.flush(2000);
  scheduler.flush(2020);
  assert.equal(lastOf(view.presentations).bricks.newBest, true);

  view.handler(GAME_COMMAND.START);
  assert.equal(lastOf(view.presentations).bricks.newBest, false);
  assert.equal(lastOf(view.presentations).bricks.points, 0);
});

test('clearing the last wall wins the game', () => {
  const { controller, scheduler, view } = setup({ mode: 'bricks' });
  const last = BRICKS.levels.length - 1;

  view.handler(GAME_COMMAND.START);
  const [brick] = controller.state.bricks.bricks;
  inPlay(controller, {
    bricks: { ...controller.state.bricks, level: last, time: 0, drift: 0, points: 9000, bricks: [{ ...brick, x: 230, y: 300 }] },
    ball: { x: 250, y: 334, vx: 0, vy: -500, spin: 0 },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);

  const presentation = lastOf(view.presentations);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(presentation.winner, 'player');
  assert.equal(presentation.bricks.level, BRICKS.levels.length);
  assert.equal(presentation.status, `Every wall is down — ${presentation.bricks.points} points.`);
  assert.ok(presentation.bricks.points > 9000, 'with the last wall\'s bonus');
});

test('in Bricks the picture stops for a bomb and a super, not for every return', () => {
  const { controller, scheduler, view } = setup({ mode: 'bricks', supers: true });
  const paddleTop = BRICKS_CONFIG.height - BRICKS_CONFIG.paddle.inset - BRICKS_CONFIG.paddle.height;

  view.handler(GAME_COMMAND.START);
  // A fast ball returned by the paddle: in a match this would freeze the picture for an instant.
  inPlay(controller, { player: { x: 250, vx: 0 }, ball: { x: 250, y: paddleTop - BRICKS_CONFIG.ball.radius - 3, vx: 0, vy: 800, spin: 0 } });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.equal(controller.state.rally, 1, 'the ball was returned');
  assert.equal(controller.loop.holdSeconds, 0);

  // A bomb going off does.
  const [brick] = controller.state.bricks.bricks;
  inPlay(controller, {
    bricks: { ...controller.state.bricks, time: 0, drift: 0, bricks: [{ ...brick, x: 230, y: 300, kind: 'bomb' }, { ...brick, id: 999, x: 20, y: 100 }] },
    ball: { x: 250, y: 334, vx: 0, vy: -500, spin: 0 },
  });
  scheduler.flush(1040);
  assert.ok(controller.loop.holdSeconds > 0);
});

test('leaving a Bricks game is no Solo forfeit', () => {
  const { controller, view, preferences } = setup({ mode: 'bricks' });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { bricks: { ...controller.state.bricks, points: 300 } });
  view.handler(GAME_COMMAND.RESET);

  assert.ok(!preferences.writes.some((write) => 'stats' in write || 'bestBricks' in write));
  assert.equal(lastOf(view.presentations).bricks.points, 0);
});

// Nova: the paddle as a starship.

const NOVA = NOVA_CONFIG.nova;
const shotAtShip = (x) => ({ id: 1, x, y: NOVA_CONFIG.height - NOVA_CONFIG.paddle.inset - NOVA_CONFIG.paddle.height / 2 - 10, vx: 0, vy: 250 });

test('Nova flies on its own tuning, with supers as the player chose', () => {
  const choose = (choices) => buildMatchConfig(MATCH_CATALOG, { mode: 'nova', difficulty: 'easy', powerUps: true, ...choices });

  assert.strictEqual(choose({ supers: false }), NOVA_CONFIG);
  assert.equal(choose({ supers: true }).supers.enabled, true);
  assert.equal(MATCH_CATALOG.nova.rules.kind, 'nova');
});

test('in the menu Nova tells what there is to do', () => {
  const { view, controller } = setup({ mode: 'nova', bestNova: 8800 });
  const presentation = lastOf(view.presentations);

  assert.equal(presentation.status, `Nova: fly through all ${NOVA.sectors.length} sectors.`);
  assert.deepEqual(presentation.nova, { sector: 1, sectors: NOVA.sectors.length, name: NOVA.sectors[0].name, points: 0, best: 8800, newBest: false });
  assert.deepEqual(presentation.opponent, { label: 'Sector', name: 'The fleet', proper: false });
  assert.equal(presentation.maxLives, NOVA_CONFIG.rules.lives);
  assert.equal(presentation.bricks, null);
  assert.ok(controller.state.nova);
});

test('the other modes have nothing of Nova to show', () => {
  for (const mode of ['solo', 'rush', 'duo', 'career', 'bricks']) {
    assert.equal(lastOf(setup({ mode }).view.presentations).nova, null, mode);
  }
});

test('while Nova runs the status line tells the sector, the points and the ships left', () => {
  const { controller, scheduler, view } = setup({ mode: 'nova' });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { nova: { ...controller.state.nova, points: 420, calm: 99 } });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.equal(lastOf(view.presentations).status, `Sector 1, ${NOVA.sectors[0].name}: 420 points, 3 ships left`);

  inPlay(controller, { lives: 1 });
  scheduler.flush(1040);
  assert.match(lastOf(view.presentations).status, /1 ship left$/);

  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  assert.equal(lastOf(view.presentations).status, 'Game paused.');
});

test('Nova lost on its last ship records the points, and a record is celebrated', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'nova', bestNova: 100 });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { lives: 1, player: { x: 250, vx: 0 }, nova: { ...controller.state.nova, sector: 2, points: 2400, calm: 99, fire: [shotAtShip(250)] } });
  scheduler.flush(1000);
  scheduler.flush(1100);

  const presentation = lastOf(view.presentations);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(presentation.winner, 'opponent');
  assert.equal(presentation.status, `Ship lost in sector 3 of ${NOVA.sectors.length} — 2400 points.`);
  assert.deepEqual({ best: presentation.nova.best, newBest: presentation.nova.newBest }, { best: 2400, newBest: true });
  assert.deepEqual(lastOf(preferences.writes), { bestNova: 2400 });
});

test('Nova short of the record changes nothing, and the badge does not carry over', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'nova', bestNova: 9000 });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { lives: 1, player: { x: 250, vx: 0 }, nova: { ...controller.state.nova, points: 50, calm: 99, fire: [shotAtShip(250)] } });
  scheduler.flush(1000);
  scheduler.flush(1100);

  assert.equal(lastOf(view.presentations).nova.newBest, false);
  assert.ok(!preferences.writes.some((write) => 'bestNova' in write));

  view.handler(GAME_COMMAND.START);
  assert.equal(lastOf(view.presentations).nova.points, 0);
});

test('downing the boss saves the galaxy', () => {
  const { controller, scheduler, view } = setup({ mode: 'nova' });
  const last = NOVA.sectors.length - 1;
  const boss = { id: 9, kind: 'boss', x: 250, y: 130, vx: 0, vy: 60, rx: 86, ry: 30, hp: 1, maxHp: 160, age: 0, home: 0, sway: 0, phase: 0, angle: 0, spin: 0, fireIn: 9, stage: 0, timers: [9] };

  view.handler(GAME_COMMAND.START);
  inPlay(controller, {
    player: { x: 250, vx: 0 },
    nova: { ...controller.state.nova, sector: last, wave: 99, bossSent: true, points: 9000, offer: null, calm: 0, time: 1, enemies: [boss], shots: [{ id: 1, kind: 'bolt', x: 250, y: 160, vx: 0, vy: -900, power: 1, radius: 3, hits: [] }] },
  });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.ok(controller.loop.holdSeconds > 0, 'the picture stops for a moment');
  scheduler.flush(1100);
  assert.ok(controller.loop.timeScale < 1, 'and goes on slowly as it goes up');

  for (let now = 1120; now < 6000 && controller.state.phase === GAME_PHASE.RUNNING; now += 20) {
    scheduler.flush(now);
  }

  assert.equal(controller.loop.timeScale, 1);
  const presentation = lastOf(view.presentations);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(presentation.winner, 'player');
  assert.equal(presentation.status, `The galaxy is saved — ${presentation.nova.points} points.`);
  assert.ok(presentation.nova.points > 9000 + NOVA.worth.boss, 'with the boss and the last sector\'s bonus');
});

test('in Nova the picture stops for the ship hit, not for every shot', () => {
  const { controller, scheduler, view } = setup({ mode: 'nova' });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { player: { x: 250, vx: 0 }, nova: { ...controller.state.nova, calm: 99, fireIn: 0 } });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.equal(controller.loop.holdSeconds, 0, 'the ship firing does not stop it');

  inPlay(controller, { nova: { ...controller.state.nova, fire: [shotAtShip(250)] } });
  scheduler.flush(1040);
  scheduler.flush(1140);
  assert.ok(controller.state.lives < NOVA_CONFIG.rules.lives);
});

// Warp: the paddle as a racing craft.

const WARP = WARP_CONFIG.warp;
/** The race as it is, with a mine right ahead of the craft and nobody else on the course. */
const mineAhead = (race) => ({ ...race, rivals: [], course: { ...race.course, items: [{ id: 1, kind: 'mine', z: race.z + 1, x: 0, sway: 0 }] }, cursor: 0, speed: WARP.topSpeed });

test('Warp races on its own tuning, with supers as the player chose', () => {
  const choose = (choices) => buildMatchConfig(MATCH_CATALOG, { mode: 'warp', difficulty: 'easy', powerUps: true, ...choices });

  assert.strictEqual(choose({ supers: false }), WARP_CONFIG);
  assert.equal(choose({ supers: true }).supers.enabled, true);
  assert.equal(MATCH_CATALOG.warp.rules.kind, 'warp');
});

test('in the menu Warp tells what there is to do', () => {
  const { view, controller } = setup({ mode: 'warp', bestWarp: 8800, signal: 0b00011 });
  const presentation = lastOf(view.presentations);

  assert.equal(presentation.status, `Warp: race all ${WARP.courses.length} courses of the cup.`);
  const { controls, story, ending, bounty, ...overview } = presentation.warp;
  assert.deepEqual(bounty, { name: 'Hryts', claimed: false });
  assert.equal(story.title, '01 · THE GHOST SIGNAL');
  assert.equal(story.mission, 'Fly 12 rings dead center');
  assert.deepEqual([story.progress, story.target, story.completed, story.active], [0, 12, false, false]);
  assert.equal(ending.title, 'THE SIGNAL SURVIVES');
  assert.deepEqual(overview, { race: 1, races: WARP.courses.length, name: WARP.courses[0].name, place: 6, points: 0, best: 8800, newBest: false, craft: 'Kestrel', steering: 'buttons', abilityCooldown: 0, abilityTime: 0, tickets: 0, earned: 0, signal: 0b00011, chapters: 8 });
  assert.deepEqual(Object.keys(controls), ['nitro', 'guns', 'rockets', 'shield', 'warp']);
  assert.ok(Object.values(controls).every((control) => !control.ready), 'bridge controls start disabled in the menu');
  assert.deepEqual(presentation.opponent, { label: 'Race', name: 'The field', proper: false });
  assert.equal(presentation.maxLives, WARP_CONFIG.rules.lives);
  assert.equal(presentation.nova, null);
  assert.ok(controller.state.warp);
});

test('the other modes have nothing of Warp to show', () => {
  for (const mode of ['solo', 'rush', 'duo', 'career', 'bricks', 'nova']) {
    assert.equal(lastOf(setup({ mode }).view.presentations).warp, null, mode);
  }
});

test('while Warp runs the status line tells the race, the place, the points and the credits left', () => {
  const { controller, scheduler, view } = setup({ mode: 'warp' });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { warp: { ...controller.state.warp, points: 420 } });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.equal(lastOf(view.presentations).status, `Race 1, ${WARP.courses[0].name}: place 6, 420 points, ${WARP_CONFIG.rules.lives} credits left`);

  inPlay(controller, { lives: 1 });
  scheduler.flush(1040);
  assert.match(lastOf(view.presentations).status, /1 credit left$/);

  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  assert.equal(lastOf(view.presentations).status, 'Game paused.');
});

test('a cup out of credits records the points, and a record is celebrated', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'warp', bestWarp: 100 });
  const race = controller.state.warp;

  view.handler(GAME_COMMAND.START);
  // On the line, behind everyone: the last credit goes.
  inPlay(controller, { lives: 1, warp: { ...controller.state.warp, race: 2, z: race.course.length - 0.1, cursor: race.course.items.length, points: 2400, speed: WARP.topSpeed, rivals: race.rivals.map((rival) => ({ ...rival, z: race.course.length + 5, finish: 30 })) } });
  scheduler.flush(1000);
  scheduler.flush(1020);

  const presentation = lastOf(view.presentations);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(presentation.winner, 'opponent');
  assert.equal(presentation.status, `Out of credits in race 3 of ${WARP.courses.length} — ${2400 + WARP.placePoints[5]} points.`);
  assert.deepEqual({ best: presentation.warp.best, newBest: presentation.warp.newBest }, { best: 2400 + WARP.placePoints[5], newBest: true });
  assert.deepEqual(lastOf(preferences.writes), { bestWarp: 2400 + WARP.placePoints[5], tickets: ticketsFor(HANGAR, 2400 + WARP.placePoints[5]) });
  assert.equal(preferences.get().warpTimes[2], controller.state.warp.finishTime, 'the last race flown sets its course\'s first record');
  assert.ok(preferences.get().warpTimes[2] > 0);
});

test('a race\'s time is kept as its course\'s record once its results are off the board, if it beats the one before', () => {
  const { controller, preferences } = setup({ mode: 'warp', warpTimes: [50, 0, 61] });
  const race = controller.state.warp;
  const running = (warp, events = [], phase = GAME_PHASE.RUNNING) => ({ ...controller.state, phase, events, warp: { ...race, ...warp } });

  controller.recordWarpProgress(running({ finished: true, finishTime: 48.5 }, [{ type: 'race-finish', race: 0, place: 1, points: 1000, qualified: true, last: false, margin: 1 }]));
  assert.deepEqual(preferences.get().warpTimes, [50, 0, 61], 'while the board compares it with the record before it');
  controller.recordWarpProgress(running({ finished: true, finishTime: 48.5 }));
  assert.deepEqual(preferences.get().warpTimes, [50, 0, 61]);
  controller.recordWarpProgress(running({ race: 1, finished: false }));
  assert.deepEqual(preferences.get().warpTimes, [48.5, 0, 61], 'the next race on the grid: kept');

  controller.recordWarpProgress(running({ race: 2, finished: true, finishTime: 64 }, [{ type: 'race-finish', race: 2, place: 5, points: 100, qualified: false, last: false, margin: 1 }]));
  controller.recordWarpProgress(running({ race: 2, finished: false }));
  assert.deepEqual(preferences.get().warpTimes, [48.5, 0, 61], 'a slower time, flown again: the record stands');

  controller.recordWarpProgress(running({ race: 4, finished: true, finishTime: 70 }, [{ type: 'race-finish', race: 4, place: 1, points: 1000, qualified: true, last: true, margin: 1 }], GAME_PHASE.GAME_OVER));
  assert.deepEqual(preferences.get().warpTimes, [48.5, 0, 61, 0, 70], 'the cup over: kept, the courses between with none');

  controller.recordWarpProgress(running({ race: 1, finished: true, finishTime: 55 }, [{ type: 'race-finish', race: 1, place: 1, points: 1000, qualified: true, last: false, margin: 1 }]));
  controller.handleCommand(GAME_COMMAND.RESET);
  assert.equal(preferences.get().warpTimes[1], 55, 'and when the player leaves with its results up');
});

test('a fragment of the signal recovered is kept in the Signal Log at once, for good', () => {
  const { controller, preferences } = setup({ mode: 'warp', signal: 0b00100 });
  const recovered = (chapter) => ({ ...controller.state, events: [{ type: 'story-complete', race: chapter, points: 180, reward: 'nitro' }] });

  controller.recordWarpProgress(recovered(0));
  assert.equal(preferences.get().signal, 0b00101);
  controller.recordWarpProgress(recovered(2));
  assert.equal(preferences.get().signal, 0b00101, 'one already in the log stays as it is');
  controller.recordWarpProgress(recovered(4));
  assert.equal(preferences.get().signal, 0b10101);
});

test('a cup short of the record changes nothing', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'warp', bestWarp: 9000 });
  const race = controller.state.warp;

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { lives: 1, warp: { ...controller.state.warp, z: race.course.length - 0.1, speed: WARP.topSpeed, rivals: race.rivals.map((rival) => ({ ...rival, z: race.course.length + 5, finish: 30 })) } });
  scheduler.flush(1000);
  scheduler.flush(1020);

  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(lastOf(view.presentations).warp.newBest, false);
  assert.equal(preferences.get().bestWarp, 9000);
});

test('won or lost, a cup pays out tickets for its points, once', () => {
  const { controller, scheduler, view, preferences } = setup({ mode: 'warp', bestWarp: 9000, tickets: 120 });
  const race = controller.state.warp;

  assert.deepEqual({ tickets: lastOf(view.presentations).warp.tickets, earned: lastOf(view.presentations).warp.earned }, { tickets: 120, earned: 0 });

  view.handler(GAME_COMMAND.START);
  // Three thousand points in the cup, and two thousand more in races flown again.
  inPlay(controller, { lives: 1, warp: { ...controller.state.warp, z: race.course.length - 0.1, points: 3000, lost: 2000, speed: WARP.topSpeed, rivals: race.rivals.map((rival) => ({ ...rival, z: race.course.length + 5, finish: 30 })) } });
  scheduler.flush(1000);
  scheduler.flush(1020);
  scheduler.flush(1040);

  const earned = ticketsFor(HANGAR, controller.state.warp.points + 2000);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.ok(earned >= ticketsFor(HANGAR, 5000));
  assert.equal(lastOf(view.presentations).warp.best, 9000, 'the record counts only the cup');
  assert.deepEqual({ tickets: lastOf(view.presentations).warp.tickets, earned: lastOf(view.presentations).warp.earned }, { tickets: 120 + earned, earned });
  assert.equal(preferences.get().tickets, 120 + earned);

  // The tickets stay, and the next cup starts with nothing paid out yet.
  view.handler(GAME_COMMAND.RESET);
  view.handler(GAME_COMMAND.START);
  assert.deepEqual({ tickets: lastOf(view.presentations).warp.tickets, earned: lastOf(view.presentations).warp.earned }, { tickets: 120 + earned, earned: 0 });
  assert.equal(preferences.get().tickets, 120 + earned);
});

test('a Warp cup is flown in the craft chosen in the hangar, as it is tuned', () => {
  const manta = HANGAR.crafts.find((craft) => craft.id === 'manta');
  const hangar = { craft: 'manta', owned: { manta: { tune: { engine: 1, nitro: 0, grip: 0, armor: 2, guns: 0 }, paint: 'red', decal: 'flames', glow: '' } } };
  const { controller, view, preferences } = setup({ mode: 'warp', hangar });
  const loadout = loadoutOf(HANGAR, hangar);

  assert.equal(loadout.name, 'Manta');
  assert.deepEqual(controller.config.warp.loadout, loadout);
  assert.equal(lastOf(view.presentations).warp.craft, 'Manta');
  assert.equal(controller.state.warp.shield, loadout.shields, 'the race starts with what the craft carries');
  assert.equal(loadout.shields, manta.stats.armor + 2 >= 5 ? 1 : 0);

  // A change in the hangar takes hold as the menu is redrawn.
  preferences.set({ hangar: { craft: '', owned: {} } });
  view.handler(GAME_COMMAND.RESET);
  assert.deepEqual(controller.config.warp.loadout, WARP_CONFIG.warp.loadout);
  assert.equal(lastOf(view.presentations).warp.craft, 'Kestrel');

  // Without a hangar to ask, the cup is flown in the craft it is tuned for.
  assert.equal(buildMatchConfig(MATCH_CATALOG, { mode: 'warp', difficulty: 'easy', powerUps: true }), MATCH_CATALOG.warp);
  assert.deepEqual(buildMatchConfig(MATCH_CATALOG, { mode: 'warp', difficulty: 'easy', powerUps: true, hangar: { craft: '', owned: {} } }), MATCH_CATALOG.warp);
});

test('winning the last race takes the cup', () => {
  const { controller, scheduler, view } = setup({ mode: 'warp' });
  const last = WARP.courses.length - 1;

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { warp: { ...controller.state.warp, race: last, z: controller.state.warp.course.length - 0.1, cursor: controller.state.warp.course.items.length, points: 9000, speed: WARP.topSpeed, place: 1, rivals: [] } });
  scheduler.flush(1000);
  scheduler.flush(1020);

  const presentation = lastOf(view.presentations);
  assert.equal(controller.state.phase, GAME_PHASE.GAME_OVER);
  assert.equal(presentation.winner, 'player');
  assert.equal(presentation.status, `The cup is yours — ${9000 + WARP.placePoints[0]} points.`);
});

test('in Warp the picture stops for the craft\'s own crash, not for every ring', () => {
  const { controller, scheduler, view } = setup({ mode: 'warp' });

  view.handler(GAME_COMMAND.START);
  inPlay(controller, { player: { x: 250, vx: 0 }, warp: { ...controller.state.warp, rivals: [] } });
  scheduler.flush(1000);
  scheduler.flush(1020);
  assert.equal(controller.loop.holdSeconds, 0);

  inPlay(controller, { warp: mineAhead(controller.state.warp) });
  scheduler.flush(1040);
  scheduler.flush(1090);
  assert.ok(controller.state.warp.spin > 0, 'it crashed');
  assert.ok(controller.loop.holdSeconds > 0);
});

// The Abyss: a hero who walks, and what they bring back up.

const DESCENT = { mode: 'abyss' };
const foeOf = (kind, x, y, more = {}) => ({ id: 900, kind, x, y, px: x, py: y, vx: 0, vy: 0, face: 0, r: 20, hp: 50, maxHp: 50, speed: 0, power: 20, chill: 0, age: 0, stage: 0, actIn: 99, turns: 0, elite: false, gilded: false, small: false, ...more });
const soulOf = (species, { x, y }) => ({ id: 901, kind: 'soul', x, y, species, gilded: false });

/** A descent under way, with whatever the test puts into it. */
function goingDown(preferences = {}, abyss = {}) {
  const made = setup({ ...DESCENT, ...preferences });
  made.view.handler(GAME_COMMAND.START);
  const { state } = made.controller;
  inPlay(made.controller, { abyss: { ...state.abyss, calm: 0, arms: {}, foes: [], ...abyss, hero: { ...state.abyss.hero, ...abyss.hero } } });
  made.scheduler.flush(1000);
  return { ...made, hero: made.controller.state.abyss.hero };
}

test('a descent is made with the creature and the relics chosen in the den, and the hero walks any way', () => {
  const den = { ...EMPTY_DEN, starter: 'gloop', bonds: { gloop: 6 }, relics: { battery: 2 }, worn: ['battery'] };
  const { controller, input } = setup({ ...DESCENT, den });

  assert.deepEqual(controller.config.abyss.loadout, { relics: { battery: 2 }, friend: { species: 'gloop', stage: 2, gilded: false }, rest: 0 });
  assert.equal(controller.state.abyss.friends[0].species, 'gloop');
  assert.deepEqual(input.layouts, [{ players: 1, roam: true }]);
  assert.strictEqual(buildMatchConfig(MATCH_CATALOG, { mode: 'abyss', difficulty: 'easy', powerUps: true }), ABYSS_CONFIG);
});

test('the menu of the Abyss tells how deep it goes and what the den holds', () => {
  const den = { ...EMPTY_DEN, starter: 'gloop', bonds: { gloop: 1, skitter: 2 }, relics: { coin: 1 } };
  const presentation = lastOf(setup({ ...DESCENT, den, bestAbyss: 900, deepest: 2 }).view.presentations);
  const { abyss } = presentation;

  assert.equal(presentation.status, 'The Abyss: go down 4 floors, and see who sits at the bottom.');
  assert.deepEqual([abyss.floor, abyss.floors, abyss.best, abyss.deepest, abyss.cards], [1, 4, 900, 2, null]);
  assert.deepEqual([abyss.starter, abyss.known, abyss.creatures, abyss.relics], ['Gloop', 2, 8, 1]);
  assert.equal(presentation.maxLives, 0, 'one life needs no counting');
  assert.deepEqual(presentation.opponent, { label: 'Floor', name: 'The Abyss', proper: false });
});

test('cards are laid out once, taken by a command, and the game goes on', () => {
  const { controller, scheduler, view } = goingDown({}, { owed: 1 });
  scheduler.flush(1020);
  const first = lastOf(view.presentations);
  assert.equal(first.abyss.cards.length, 3);
  assert.equal(first.status, 'Level 1. Choose a card.');
  scheduler.flush(1040);
  assert.strictEqual(lastOf(view.presentations).abyss.cards, first.abyss.cards, 'the same cards are the same object');

  view.handler(GAME_COMMAND.CARD_2);
  assert.equal(lastOf(view.presentations).abyss.cards, null);
  assert.equal(lastOf(view.presentations).status, 'Floor 1, The Lost Tokens: level 1');
  const { state } = controller;
  view.handler(GAME_COMMAND.CARD_1);
  assert.strictEqual(controller.state, state, 'with nothing on offer a card does nothing');
});

test('what the hero finds is the player\'s at once, whatever happens next', () => {
  const { controller, scheduler, preferences, view, hero } = goingDown();
  inPlay(controller, { abyss: { ...controller.state.abyss, finds: [soulOf('skitter', hero), { id: 902, kind: 'chest', x: hero.x, y: hero.y, species: null, gilded: false }] } });
  scheduler.flush(1020);

  const { den } = preferences.get();
  assert.deepEqual([den.starter, den.bonds], ['skitter', { skitter: 1 }]);
  assert.equal(Object.keys(den.relics).length, 1);
  const { brought } = lastOf(view.presentations).abyss;
  assert.deepEqual([brought.friends.map(({ name }) => name), brought.relics.length], [['Skitter'], 1]);
});

test('the hero down ends the descent with its points, and a record is celebrated', () => {
  const { controller, scheduler, view, preferences, hero } = goingDown({ bestAbyss: 100 });
  inPlay(controller, { abyss: { ...controller.state.abyss, floor: 1, points: 5000, hero: { ...hero, hp: 1, safe: 0 }, foes: [foeOf('gloop', hero.x, hero.y)] } });
  scheduler.flush(1020);
  assert.ok(controller.loop.holdSeconds > 0 || controller.state.phase === GAME_PHASE.GAME_OVER, 'the picture stops for the hit');
  scheduler.flush(1300);

  const presentation = lastOf(view.presentations);
  assert.equal(presentation.winner, 'opponent');
  assert.equal(presentation.status, 'Down on floor 2 of 4 — 5000 points.');
  assert.deepEqual([presentation.abyss.best, presentation.abyss.newBest], [5000, true]);
  assert.equal(preferences.get().bestAbyss, 5000);
  assert.equal(preferences.get().den.naps, 1);
  assert.match(presentation.abyss.lastWord, /^A Gloop hugged you.* After this nap: \+20 health\.$/);

  view.handler(GAME_COMMAND.START);
  assert.equal(controller.config.abyss.loadout.rest, 1, 'and sets out the fresher for it');
  assert.equal(lastOf(view.presentations).abyss.newBest, false);
  view.handler(GAME_COMMAND.TOGGLE_PAUSE);
  assert.equal(lastOf(view.presentations).status, 'Game paused.');
});

test('with the Collector down the picture slows, and the world is cleared', () => {
  const { controller, scheduler, view, preferences } = goingDown({ den: { ...EMPTY_DEN, naps: 4 } });
  const { state } = controller;
  inPlay(controller, { abyss: { ...state.abyss, floor: 3, hero: { ...state.abyss.hero, x: 500, y: 800, safe: 99 }, foes: [foeOf('collector', 500, 200, { r: 92, hp: 0 })] } });

  for (let now = 1020; now < 1500; now += 20) scheduler.flush(now);
  assert.ok(controller.loop.timeScale < 1);
  for (let now = 1500; now < 30000 && controller.state.phase === GAME_PHASE.RUNNING; now += 20) scheduler.flush(now);

  const presentation = lastOf(view.presentations);
  assert.equal(presentation.winner, 'player');
  assert.match(presentation.status, /^The Collector is on holiday — \d+ points\.$/);
  assert.equal(preferences.get().deepest, 5, 'past the last floor there is');
  assert.equal(preferences.get().den.naps, 0, 'nobody naps after that');
});

test('between two steps the Abyss is told how far on it is, and nothing else changes', () => {
  const { controller, scheduler, renderer } = goingDown();
  scheduler.flush(1012);
  const { state } = lastOf(renderer.frames);
  assert.ok(state.abyss.blend >= 0 && state.abyss.blend <= 1);
  assert.strictEqual(state.abyss.foes, controller.state.abyss.foes);
});

test('Street is chosen like any other game, and starting it leaves for its own page', () => {
  const { controller, view, scheduler, street, preferences } = setup();
  preferences.set({ mode: 'street' });
  view.handler(GAME_COMMAND.RESET);
  const { mode, phase, status, street: shown, abyss } = lastOf(view.presentations);
  assert.deepEqual([mode, phase, shown, abyss], ['street', GAME_PHASE.READY, { chapters: 6, best: 1234 }, null]);
  assert.match(status, /^Street: /);
  assert.equal(street.opened, 0, 'choosing it opens nothing');

  view.handler(GAME_COMMAND.START);
  view.handler(GAME_COMMAND.PRIMARY);
  assert.equal(street.opened, 2);
  assert.equal(controller.state.phase, GAME_PHASE.READY, 'the menu stays as it is, for the way back');
  assert.equal(scheduler.pending.size, 0);

  preferences.set({ mode: 'solo' });
  view.handler(GAME_COMMAND.RESET);
  view.handler(GAME_COMMAND.START);
  assert.deepEqual([street.opened, controller.state.phase, lastOf(view.presentations).street], [2, GAME_PHASE.RUNNING, null]);
});
