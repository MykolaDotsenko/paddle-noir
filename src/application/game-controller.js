import {
  advanceGame,
  createInitialState,
  GAME_PHASE,
  getWinner,
  matchPointSide,
  pauseGame,
  resetGame,
  startGame,
  togglePause,
} from '../domain/game.js';
import { EASE_AFTER, easedConfig, starsFor, unlockedRival } from './career.js';
import { denView, describeCard, loadoutOfDen, withFriend, withNap, withRelic } from './den.js';
import { FixedStepLoop } from './game-loop.js';
import { chosenCraft, loadoutOf, ticketsFor } from './hangar.js';
import { highScores } from './high-scores.js';
import { interpolateState } from './interpolation.js';
import { nicknameFor } from './nicknames.js';
import { GAME_COMMAND, WARP_STEERING_MODES } from './ports.js';
import { chooseCard } from '../domain/abyss.js';
import { lastWord } from './abyss-banter.js';
import { activateWarpControl, warpControlStatus } from '../domain/warp.js';
import { WARP_STORY, warpStoryEnding, warpStoryView } from '../domain/warp-story.js';

/**
 * @import { EnemyKind, GameConfig, GameState } from '../domain/types.js'
 * @import {
 *   AbyssView,
 *   BricksView,
 *   CardView,
 *   CareerView,
 *   DenChoices,
 *   FeedbackPort,
 *   FrameScheduler,
 *   GameCommand,
 *   HangarChoices,
 *   HighScoresView,
 *   InputPort,
 *   MatchCatalog,
 *   NovaView,
 *   WarpView,
 *   Mode,
 *   OpponentName,
 *   PreferencesPort,
 *   Presentation,
 *   RendererPort,
 *   ViewPort,
 *   StreetPort,
 * } from './ports.js'
 */

// A new record is always saved, but only celebrated once the rally is worth mentioning.
const CELEBRATED_RALLY = 3;

// Drama: a hard hit freezes the picture for an instant, and a ball flying toward a paddle at
// match point plays in slow motion until it is returned or missed.
const HIT_STOP_SECONDS = 0.045;
const DRAMA_TIME_SCALE = 0.45;
/** A boss of the Nova game goes down in slow motion, for this much of the game's own time. */
const GLORY_SECONDS = 0.4;
/** What goes down hard enough in Nova for the picture to stop for a moment. */
/** @type {ReadonlySet<EnemyKind>} */
const HEAVY = new Set(/** @type {EnemyKind[]} */ (['boss', 'gunship', 'lancer', 'turret']));
const DRAMA_MIN_SPEED_SHARE = 0.55;
/** @type {readonly GameCommand[]} */
const CARDS = [GAME_COMMAND.CARD_1, GAME_COMMAND.CARD_2, GAME_COMMAND.CARD_3];

/**
 * Builds the tuning for the next match from the player's choices. A career rival plays as it
 * always does, power-ups included, unless it has beaten the player twice in a row. Supers are
 * the player's choice in every match, in Bricks, in Nova and in Warp, but never in a Rush run.
 * A Warp cup is flown in the craft the player chose in the hangar, as they tuned it, and a descent
 * into the Abyss is made with the creature and the relics they chose in the den.
 *
 * @param {MatchCatalog} catalog
 * @param {{ mode: Mode, difficulty: string, powerUps: boolean, supers?: boolean, rival?: number, losses?: number, hangar?: HangarChoices, den?: DenChoices }} choices
 * @returns {GameConfig}
 */
export function buildMatchConfig(catalog, choices) {
  if (choices.mode === 'rush') {
    return catalog.rush;
  }

  if (choices.mode === 'bricks') {
    return withSupers(catalog.bricks, choices.supers);
  }

  if (choices.mode === 'nova') {
    return withSupers(catalog.nova, choices.supers);
  }

  if (choices.mode === 'warp') {
    const config = withSupers(catalog.warp, choices.supers);
    return config.warp && choices.hangar
      ? { ...config, warp: { ...config.warp, loadout: loadoutOf(catalog.hangar, choices.hangar) } }
      : config;
  }

  if (choices.mode === 'abyss') {
    const { abyss: config } = catalog;
    return config.abyss && choices.den
      ? { ...config, abyss: { ...config.abyss, loadout: loadoutOfDen(config.abyss, choices.den) } }
      : config;
  }

  if (choices.mode === 'career') {
    const { config } = catalog.career[choices.rival ?? 0] ?? catalog.career[0];
    return withSupers((choices.losses ?? 0) >= EASE_AFTER ? easedConfig(config) : config, choices.supers);
  }

  const base = choices.mode === 'duo'
    ? catalog.duo
    : catalog.difficulties[/** @type {keyof MatchCatalog['difficulties']} */ (choices.difficulty)] ?? catalog.difficulties.normal;
  const powered = choices.powerUps === base.powerUps.enabled
    ? base
    : { ...base, powerUps: { ...base.powerUps, enabled: choices.powerUps } };

  return withSupers(powered, choices.supers);
}

/**
 * @param {GameConfig} config
 * @param {boolean} [supers]
 * @returns {GameConfig}
 */
function withSupers(config, supers = false) {
  return supers === config.supers.enabled ? config : { ...config, supers: { ...config.supers, enabled: supers } };
}

export class GameController {
  /**
   * @param {object} dependencies
   * @param {MatchCatalog} dependencies.catalog
   * @param {PreferencesPort} dependencies.preferences
   * @param {RendererPort} dependencies.renderer
   * @param {InputPort} dependencies.input
   * @param {ViewPort} dependencies.view
   * @param {FrameScheduler} dependencies.scheduler
   * @param {readonly FeedbackPort[]} [dependencies.feedback] sound, vibration and effects
   * @param {() => number} [dependencies.seed] a fresh seed for each match, so runs differ
   * @param {StreetPort} [dependencies.street] the game that is a page of its own
   */
  constructor({ catalog, preferences, renderer, input, view, scheduler, feedback = [], seed = () => 1, street = { chapters: 0, best: () => 0, open() {} } }) {
    this.catalog = catalog;
    this.preferences = preferences;
    this.renderer = renderer;
    this.input = input;
    this.view = view;
    this.feedback = feedback;
    this.seed = seed;
    this.street = street;
    this.mode = preferences.get().mode;
    /** The career rival of the current match, or of the next one in the menu. */
    this.rival = this.rivalIndex();
    this.config = this.selectedConfig();
    /** The seed the current match started from; the computer's nickname is drawn from it. */
    this.matchSeed = seed();
    this.state = createInitialState(this.config, this.matchSeed);
    /** The state before the latest simulation step, used to interpolate rendering. */
    this.previousState = this.state;
    this.newBest = false;
    this.newBestRush = false;
    this.newBestBricks = false;
    this.newBestNova = false;
    this.newBestWarp = false;
    this.newBestAbyss = false;
    /** @type {{ offer: unknown, cards: CardView[] | null }} */
    this.cardsMemo = { offer: null, cards: null };
    /** @type {{ den: DenChoices, view: ReturnType<typeof denView> } | null} */
    this.denMemo = null;
    /** @type {{ joined: unknown, relics: unknown, view: AbyssView['brought'] } | null} */
    this.broughtMemo = null;
    /** Tickets the Warp cup just finished paid out. */
    this.warpEarned = 0;
    /** Stars the career match just finished earned. */
    this.careerEarned = 0;
    /** @type {number | null} the best Rush run before the one just finished, which tells whose rows it passed */
    this.rushBefore = null;
    /** @type {{ best: number, initials: string, before: number, view: HighScoresView } | null} */
    this.highScoresMemo = null;
    this.recorded = false;
    /** @type {{ race: number, time: number } | null} a Warp race's time, kept until its results are off the board */
    this.courseTime = null;

    this.loop = new FixedStepLoop({
      stepSeconds: this.config.fixedStepSeconds,
      maxFrameSeconds: this.config.maxFrameSeconds,
      update: (deltaSeconds) => this.update(deltaSeconds),
      render: (alpha) => this.render(alpha),
      scheduler,
    });
  }

  connect() {
    this.input.onCommand((command) => this.handleCommand(command));
    this.view.onCommand((command) => this.handleCommand(command));
    this.configureInput();
    this.input.connect();
    this.view.connect();
    this.renderer.connect();
    this.render();
  }

  disconnect() {
    this.loop.stop();
    this.input.disconnect();
    this.view.disconnect();
    this.renderer.disconnect();
  }

  /** @param {number} deltaSeconds */
  update(deltaSeconds) {
    this.previousState = this.state;
    this.state = advanceGame(
      this.state,
      deltaSeconds,
      this.input.snapshot(),
      this.config,
    );
    this.announce(this.state);
    this.dramatize(this.state);
    this.recordRally(this.state.longestRally);
    this.recordWarpProgress(this.state);
    this.recordAbyssFinds(this.state);

    if (this.state.phase !== GAME_PHASE.RUNNING) {
      // The match just ended: draw the final state as-is and let the loop idle.
      this.previousState = this.state;
      this.recordResult(this.state);
      this.loop.stop();
    }
  }

  /** @param {number} [alpha] fraction of the next fixed step already elapsed */
  render(alpha = 1) {
    this.renderer.render(interpolateState(this.previousState, this.state, alpha), this.config);
    this.view.render(this.presentation());
  }

  /** @param {GameCommand} command */
  handleCommand(command) {
    if (command === GAME_COMMAND.WARP_STEERING_CYCLE) {
      if (this.mode === 'warp') {
        const current = this.preferences.get().warpSteering ?? 'buttons';
        const next = WARP_STEERING_MODES[(WARP_STEERING_MODES.indexOf(current) + 1) % WARP_STEERING_MODES.length];
        this.preferences.set({ warpSteering: next });
        this.input.configure({ players: 1, warpSteering: next });
        this.render();
      }
      return;
    }

    if (command === GAME_COMMAND.ABILITY || command === GAME_COMMAND.WARP_NITRO
      || command === GAME_COMMAND.WARP_GUNS || command === GAME_COMMAND.WARP_ROCKETS
      || command === GAME_COMMAND.WARP_SHIELD) {
      const control = command === GAME_COMMAND.ABILITY ? 'warp'
        : command === GAME_COMMAND.WARP_NITRO ? 'nitro'
          : command === GAME_COMMAND.WARP_GUNS ? 'guns'
            : command === GAME_COMMAND.WARP_ROCKETS ? 'rockets' : 'shield';
      const next = activateWarpControl(this.state, this.config, control);
      if (next !== this.state) {
        this.state = next;
        this.previousState = next;
        this.announce(next);
        this.render();
      }
      return;
    }

    const card = CARDS.indexOf(command);

    if (card >= 0) {
      const next = chooseCard(this.state, this.config, card);

      if (next !== this.state) {
        this.state = next;
        this.previousState = next;
        this.announce(next);
        this.render();
      }
      return;
    }

    if (command === GAME_COMMAND.REFRESH) {
      this.render();
      return;
    }

    // Street is chosen like any other game, but played on its own page.
    if (this.mode === 'street' && (command === GAME_COMMAND.START || command === GAME_COMMAND.PRIMARY)) {
      this.street.open();
      return;
    }

    const nextState = this.stateAfter(command);

    if (nextState === this.state) {
      return;
    }

    this.state = nextState;
    this.previousState = nextState;
    this.announce(nextState);

    // The loop only runs during a match; idle screens cost no frames.
    if (nextState.phase === GAME_PHASE.RUNNING) {
      this.loop.start();
    } else {
      this.loop.stop();
    }

    this.render();
  }

  /**
   * @param {GameCommand} command
   * @returns {GameState}
   */
  stateAfter(command) {
    const { state } = this;
    const idle = state.phase === GAME_PHASE.READY || state.phase === GAME_PHASE.GAME_OVER;

    switch (command) {
      case GAME_COMMAND.START:
        return idle ? this.newMatch() : startGame(state, this.config);
      case GAME_COMMAND.RESTART:
        return this.newMatch();
      case GAME_COMMAND.TOGGLE_PAUSE:
        return togglePause(state);
      case GAME_COMMAND.PAUSE:
        return pauseGame(state);
      case GAME_COMMAND.RESET:
        return this.menu();
      case GAME_COMMAND.PRIMARY:
        return idle ? this.newMatch() : togglePause(state);
      default:
        return state;
    }
  }

  /**
   * Starts a fresh match with the mode, difficulty and options chosen in the preferences.
   *
   * @returns {GameState}
   */
  newMatch() {
    this.recordForfeit();
    this.saveCourseTime();
    this.applyChoices();
    this.newBest = false;
    this.newBestRush = false;
    this.newBestBricks = false;
    this.newBestNova = false;
    this.newBestWarp = false;
    this.newBestAbyss = false;
    this.warpEarned = 0;
    this.careerEarned = 0;
    this.rushBefore = null;
    this.recorded = false;

    // The menu already shows the rival drawn for the next match; a restart draws a new one.
    if (this.state.phase !== GAME_PHASE.READY) {
      this.matchSeed = this.seed();
    }

    return startGame(createInitialState(this.config, this.matchSeed), this.config);
  }

  /** @returns {GameState} */
  menu() {
    this.recordForfeit();
    this.saveCourseTime();
    this.applyChoices();
    this.rushBefore = null;
    this.matchSeed = this.seed();
    return resetGame(this.config, this.matchSeed);
  }

  applyChoices() {
    this.mode = this.preferences.get().mode;
    this.rival = this.rivalIndex();
    this.config = this.selectedConfig();
    this.configureInput();
  }

  configureInput() {
    this.input.configure({
      players: this.mode === 'duo' ? 2 : 1,
      ...(this.mode === 'warp' ? { warpSteering: this.preferences.get().warpSteering ?? 'buttons' } : {}),
      ...(this.mode === 'abyss' ? { roam: true } : {}),
    });
  }

  selectedConfig() {
    const { mode, difficulty, powerUps, supers, careerLosses, hangar, den } = this.preferences.get();
    return buildMatchConfig(this.catalog, { mode, difficulty, powerUps, supers, rival: this.rival, losses: careerLosses[this.rival] ?? 0, hangar, den });
  }

  /**
   * The career rival chosen for the next match, kept to the part of the ladder that is open.
   *
   * @returns {number}
   */
  rivalIndex() {
    const { rival, careerStars } = this.preferences.get();
    const open = unlockedRival(careerStars, this.catalog.career.length);
    return Number.isInteger(rival) ? Math.min(Math.max(0, rival), open) : 0;
  }

  /**
   * Lets sound, vibration and visual effects react to what just happened.
   *
   * @param {GameState} state
   */
  announce(state) {
    if (state.events.length === 0) {
      return;
    }

    for (const feedback of this.feedback) {
      feedback.handle(state.events, state, this.config);
    }
  }

  /**
   * Hit-stop on hard hits, and slow motion while a match-point ball flies at a paddle. In
   * Bricks, where returns come thick and fast, the picture stops only for a super fired, a bomb
   * going off and a super landing; in Nova, for the ship hit, a super fired, and a heavy ship
   * or the boss going down, which is then slowed too; in Warp, for a crash, a super fired and a rival
   * taken down; and in the Abyss for the hero hurt, a champion down, and the Collector.
   *
   * @param {GameState} state
   */
  dramatize(state) {
    for (const event of state.events) {
      const hard = state.abyss
        ? event.type === 'hero-hit' || event.type === 'foe-rage' || event.type === 'bomb' || (event.type === 'foe-down' && (event.elite || event.kind === 'collector'))
        : state.warp
        ? (event.type === 'crash' && event.pilot === undefined) || event.type === 'super-fire' || event.type === 'takedown'
        : state.nova
        ? event.type === 'ship-hit' || event.type === 'super-fire' || (event.type === 'enemy-down' && HEAVY.has(event.kind))
        : state.bricks
          ? (event.type === 'paddle-hit' && event.super !== undefined) || event.type === 'blast' || event.type === 'strike'
          : event.type === 'paddle-hit' && this.speedShare(event.speed) > DRAMA_MIN_SPEED_SHARE;

      if (hard) {
        this.loop.hold(HIT_STOP_SECONDS);
      }
    }

    this.loop.timeScale = this.isDramatic(state) || this.isGlorious(state) ? DRAMA_TIME_SCALE : 1;
  }

  /**
   * @param {GameState} state
   * @returns {boolean} a boss of the Nova game has just gone down
   */
  isGlorious({ nova, abyss }) {
    if (abyss && abyss.glory > 0) {
      return true;
    }

    return nova !== null && nova.glory > (this.config.nova?.glorySeconds ?? 0) - GLORY_SECONDS;
  }

  /**
   * @param {GameState} state
   * @returns {boolean} the ball is in its last stretch toward a paddle at match point
   */
  isDramatic(state) {
    if (matchPointSide(state, this.config) === null || state.serveCountdown > 0) {
      return false;
    }

    const { ball } = state;
    const { height, paddle } = this.config;
    const distance = ball.vy > 0
      ? height - paddle.inset - paddle.height - ball.y
      : ball.y - paddle.inset - paddle.height;

    return distance < height * 0.28 && this.speedShare(Math.hypot(ball.vx, ball.vy)) > 0.3;
  }

  /**
   * 0 at serve speed, 1 at top speed.
   *
   * @param {number} speed
   */
  speedShare(speed) {
    const { initialSpeed, maxSpeed } = this.config.ball;
    return (speed - initialSpeed) / (maxSpeed - initialSpeed);
  }

  /**
   * The best rally is a Solo record: a Rush run keeps its own, and a rally between two people
   * is not the player's alone. Records are read fresh from the preferences, which another tab
   * may have raised in the meantime.
   *
   * @param {number} longestRally
   */
  recordRally(longestRally) {
    if (this.mode !== 'solo' || longestRally <= this.preferences.get().bestRally) {
      return;
    }

    this.newBest = longestRally >= CELEBRATED_RALLY;
    this.preferences.set({ bestRally: longestRally });
  }

  /**
   * Keeps what a Warp race does for the records that outlive the cup. A fragment of the story's
   * signal recovered is kept at once, in the Signal Log. A race's time is kept once its results
   * are off the board, when the next race or this one's retry is on the grid, the cup is over,
   * or the player leaves: until then the board compares it with the course record before it,
   * as a Rush run is compared with the best before it.
   *
   * @param {GameState} state
   */
  recordWarpProgress(state) {
    const race = state.warp;

    if (!race) {
      return;
    }

    for (const event of state.events) {
      if (event.type === 'story-complete') {
        const { signal } = this.preferences.get();
        this.preferences.set({ signal: signal | (1 << event.race) });
      } else if (event.type === 'race-finish') {
        this.courseTime = { race: event.race, time: race.finishTime };
      }
    }

    if (this.courseTime && (state.phase === GAME_PHASE.GAME_OVER || !race.finished || race.race !== this.courseTime.race)) {
      this.saveCourseTime();
    }
  }

  /**
   * What the hero finds in the Abyss is the player's at once, however the descent goes on: a
   * creature that comes along, a relic, and how deep they have been.
   *
   * @param {GameState} state
   */
  recordAbyssFinds(state) {
    if (!state.abyss) {
      return;
    }

    for (const event of state.events) {
      if (event.type === 'friend-join' || event.type === 'friend-evolve') {
        this.preferences.set({ den: withFriend(this.preferences.get().den, event) });
      } else if (event.type === 'relic') {
        this.preferences.set({ den: withRelic(this.preferences.get().den, event.id) });
      } else if (event.type === 'serve' || event.type === 'floor' || event.type === 'floor-clear') {
        const floor = state.abyss.floor + 1 + Number(event.type === 'floor-clear' && event.last);

        if (floor > this.preferences.get().deepest) {
          this.preferences.set({ deepest: floor });
        }
      }
    }
  }

  /** A race's time, as the course's record if it beats the one before. */
  saveCourseTime() {
    if (!this.courseTime) {
      return;
    }

    const { race, time } = this.courseTime;
    this.courseTime = null;
    const times = [...this.preferences.get().warpTimes];

    while (times.length <= race) {
      times.push(0);
    }

    if (time > 0 && (times[race] === 0 || time < times[race])) {
      times[race] = time;
      this.preferences.set({ warpTimes: times });
    }
  }

  /**
   * Saves the outcome of a finished match: the Rush, Bricks, Nova, Warp or Abyss record, or the Solo win statistics.
   *
   * @param {GameState} state
   */
  recordResult(state) {
    if (this.recorded || state.phase !== GAME_PHASE.GAME_OVER) {
      return;
    }

    this.recorded = true;

    if (this.mode === 'rush') {
      const { bestRush } = this.preferences.get();
      this.rushBefore = bestRush;

      if (state.hits.player > bestRush) {
        this.newBestRush = true;
        this.preferences.set({ bestRush: state.hits.player });
      }
      return;
    }

    if (state.bricks) {
      if (state.bricks.points > this.preferences.get().bestBricks) {
        this.newBestBricks = true;
        this.preferences.set({ bestBricks: state.bricks.points });
      }
      return;
    }

    if (state.nova) {
      if (state.nova.points > this.preferences.get().bestNova) {
        this.newBestNova = true;
        this.preferences.set({ bestNova: state.nova.points });
      }
      return;
    }

    if (state.abyss) {
      if (state.abyss.points > this.preferences.get().bestAbyss) {
        this.newBestAbyss = true;
        this.preferences.set({ bestAbyss: state.abyss.points });
      }
      this.preferences.set({ den: withNap(this.preferences.get().den, getWinner(state) === 'player') });
      return;
    }

    if (state.warp) {
      const { bestWarp, tickets } = this.preferences.get();
      // Won or lost, the cabinet pays out tickets for everything flown, races flown again
      // included: the hangar is never further off for a bad day.
      this.warpEarned = ticketsFor(this.catalog.hangar, state.warp.points + state.warp.lost);
      this.newBestWarp = state.warp.points > bestWarp;
      this.preferences.set({ bestWarp: Math.max(bestWarp, state.warp.points), tickets: tickets + this.warpEarned });
      return;
    }

    if (this.mode === 'solo') {
      this.recordSoloResult(getWinner(state) === 'player');
    }

    if (this.mode === 'career') {
      this.recordCareerResult(state);
    }
  }

  /**
   * Keeps the best stars earned against the rival and counts losses in a row to it. A win
   * moves the ladder on, so the next match is against the next rival.
   *
   * @param {GameState} state
   */
  recordCareerResult(state) {
    const { careerStars, careerLosses } = this.preferences.get();
    const count = this.catalog.career.length;
    const earned = starsFor(state.score);
    const stars = Array.from({ length: count }, (_, index) => careerStars[index] ?? 0);
    const losses = Array.from({ length: count }, (_, index) => careerLosses[index] ?? 0);

    stars[this.rival] = Math.max(stars[this.rival], earned);
    losses[this.rival] = earned > 0 ? 0 : losses[this.rival] + 1;
    this.careerEarned = earned;
    this.preferences.set({
      careerStars: stars,
      careerLosses: losses,
      rival: earned > 0 ? Math.min(this.rival + 1, count - 1) : this.rival,
    });
  }

  /**
   * Leaving a Solo match once a point has been played counts as a loss, so restarting cannot
   * protect a winning streak. A match left before its first point is not counted.
   */
  recordForfeit() {
    const { phase, score } = this.state;
    const inProgress = phase === GAME_PHASE.RUNNING || phase === GAME_PHASE.PAUSED;

    if (this.mode !== 'solo' || !inProgress || this.recorded || score.player + score.opponent === 0) {
      return;
    }

    this.recorded = true;
    this.recordSoloResult(false);
  }

  /** @param {boolean} won */
  recordSoloResult(won) {
    const { stats } = this.preferences.get();
    const streak = won ? stats.streak + 1 : 0;

    this.preferences.set({
      stats: {
        matches: stats.matches + 1,
        wins: stats.wins + (won ? 1 : 0),
        streak,
        bestStreak: Math.max(stats.bestStreak, streak),
      },
    });
  }

  /**
   * Who the player faces. A career rival goes by its own name; elsewhere, with the fun extras
   * on, the computer signs in under one of its arcade-club nicknames, the same for the whole match.
   *
   * @returns {OpponentName}
   */
  opponentName() {
    if (this.mode === 'duo') {
      return { label: 'P2', name: 'Player 2', proper: false };
    }

    if (this.mode === 'bricks') {
      return { label: 'Wall', name: 'The wall', proper: false };
    }

    if (this.mode === 'nova') {
      return { label: 'Sector', name: 'The fleet', proper: false };
    }

    if (this.mode === 'warp') {
      return { label: 'Race', name: 'The field', proper: false };
    }

    if (this.mode === 'abyss') {
      return { label: 'Floor', name: 'The Abyss', proper: false };
    }

    if (this.mode === 'career') {
      const { short, name } = this.catalog.career[this.rival];
      return { label: short, name, proper: true };
    }

    if (this.preferences.get().jokes === true) {
      const nickname = nicknameFor(this.matchSeed);
      return { label: nickname, name: nickname, proper: true };
    }

    return { label: 'CPU', name: 'Computer', proper: false };
  }

  /** @returns {Presentation} */
  presentation() {
    const { phase, score, hits, lives, rally, longestRally, modifiers } = this.state;
    const { difficulty, stats, bestRally, bestRush } = this.preferences.get();

    return {
      phase,
      mode: this.mode,
      difficulty,
      rules: this.config.rules,
      opponent: this.opponentName(),
      status: this.statusText(),
      score,
      hits,
      lives,
      // A life won in Bricks shows as one more, not as one already lost.
      // One life has nothing to count.
      maxLives: this.config.rules.kind === 'match' || this.config.rules.kind === 'abyss' ? 0 : Math.max(this.config.rules.lives, lives),
      rally,
      longestRally,
      bestRally,
      newBest: this.newBest,
      bestRush,
      newBestRush: this.newBestRush,
      matchPoint: matchPointSide(this.state, this.config),
      modifiers,
      stats,
      winner: getWinner(this.state),
      career: this.careerView(),
      highScores: this.highScoresView(),
      bricks: this.bricksView(),
      nova: this.novaView(),
      warp: this.warpView(),
      abyss: this.abyssView(),
      street: this.mode === 'street' ? { chapters: this.street.chapters, best: this.street.best() } : null,
    };
  }

  /** @returns {AbyssView | null} */
  abyssView() {
    const { abyss } = this.state;
    const rules = this.config.abyss;

    if (!abyss || !rules) {
      return null;
    }

    const { bestAbyss, deepest, den } = this.preferences.get();

    // The view tells by the object alone whether there are new cards to lay out.
    if (this.cardsMemo.offer !== abyss.offer) {
      this.cardsMemo = { offer: abyss.offer, cards: abyss.offer?.map((card) => describeCard(rules, card)) ?? null };
    }

    if (this.broughtMemo?.joined !== abyss.joined || this.broughtMemo.relics !== abyss.relics) {
      this.broughtMemo = {
        joined: abyss.joined,
        relics: abyss.relics,
        view: {
          friends: abyss.joined.map(({ species, stage, gilded }) => ({ name: rules.breeds[species].name, stage, gilded })),
          relics: abyss.relics.map((id) => rules.relics.find((relic) => relic.id === id)).filter((relic) => relic !== undefined).map(({ name, rarity }) => ({ name, rarity })),
        },
      };
    }

    const { creatures, relics } = this.denSummary(den, rules);

    return {
      floor: abyss.floor + 1,
      floors: rules.floors.length,
      name: rules.floors[abyss.floor].name,
      points: abyss.points,
      best: bestAbyss,
      newBest: this.newBestAbyss,
      level: abyss.level,
      kills: abyss.kills,
      lastWord: this.state.phase === GAME_PHASE.GAME_OVER ? lastWord(abyss, getWinner(this.state) === 'player', den.naps) : '',
      deepest,
      cards: this.cardsMemo.cards,
      starter: creatures.find(({ chosen }) => chosen)?.name ?? '',
      known: creatures.filter(({ known }) => known).length,
      creatures: creatures.length,
      relics: relics.filter(({ level }) => level > 0).length,
      brought: this.broughtMemo.view,
    };
  }

  /**
   * The den as it stands, worked out again only when it has changed.
   *
   * @param {DenChoices} den
   * @param {import('../domain/types.js').AbyssConfig} rules
   */
  denSummary(den, rules) {
    if (this.denMemo?.den !== den) {
      this.denMemo = { den, view: denView(rules, den) };
    }

    return this.denMemo.view;
  }

  /** @returns {WarpView | null} */
  warpView() {
    const race = this.state.warp;
    const rules = this.config.warp;

    if (!race || !rules) {
      return null;
    }

    return {
      race: race.race + 1,
      races: rules.courses.length,
      name: rules.courses[race.race].name,
      place: race.place,
      points: race.points,
      best: this.preferences.get().bestWarp,
      newBest: this.newBestWarp,
      craft: chosenCraft(this.catalog.hangar, this.preferences.get().hangar).name,
      steering: this.preferences.get().warpSteering ?? 'buttons',
      story: { ...warpStoryView(race), active: this.state.phase === GAME_PHASE.RUNNING && this.state.serveCountdown <= 0 && !race.finished },
      bounty: { name: rules.courses[race.race].pilots.at(-1)?.name ?? '', claimed: race.story.bountyClaimed },
      ending: warpStoryEnding((race.story?.recovered ?? 0) + Number(race.story?.done ?? false)),
      abilityCooldown: race.abilityCooldown,
      abilityTime: race.abilityTime,
      controls: warpControlStatus(this.state, this.config),
      tickets: this.preferences.get().tickets,
      earned: this.warpEarned,
      signal: this.preferences.get().signal ?? 0,
      chapters: WARP_STORY.length,
    };
  }

  /** @returns {NovaView | null} */
  novaView() {
    const space = this.state.nova;
    const rules = this.config.nova;

    if (!space || !rules) {
      return null;
    }

    return {
      sector: space.sector + 1,
      sectors: rules.sectors.length,
      name: rules.sectors[space.sector].name,
      points: space.points,
      best: this.preferences.get().bestNova,
      newBest: this.newBestNova,
    };
  }

  /** @returns {BricksView | null} */
  bricksView() {
    const wall = this.state.bricks;
    const rules = this.config.bricks;

    if (!wall || !rules) {
      return null;
    }

    return {
      level: wall.level + 1,
      levels: rules.levels.length,
      name: rules.levels[wall.level].name,
      points: wall.points,
      best: this.preferences.get().bestBricks,
      newBest: this.newBestBricks,
    };
  }

  /**
   * The Rush high-score table with the player's best run in its place, and after a run whose
   * rows that run went past. It is worked out again only when the record or the initials
   * change, so the view can tell by the object alone whether to redraw it.
   *
   * @returns {HighScoresView | null}
   */
  highScoresView() {
    if (this.mode !== 'rush') {
      return null;
    }

    const { bestRush, initials } = this.preferences.get();
    const before = this.rushBefore ?? bestRush;
    const memo = this.highScoresMemo;

    if (memo && memo.best === bestRush && memo.initials === initials && memo.before === before) {
      return memo.view;
    }

    const view = highScores(this.catalog.highScores, bestRush, initials, before);
    this.highScoresMemo = { best: bestRush, initials, before, view };
    return view;
  }

  /** @returns {CareerView | null} */
  careerView() {
    if (this.mode !== 'career') {
      return null;
    }

    const { rival: chosen, careerStars, careerLosses } = this.preferences.get();
    const { name, short, story, emblem, says, boss } = this.catalog.career[this.rival];
    const over = this.state.phase === GAME_PHASE.GAME_OVER;

    return {
      index: this.rival,
      count: this.catalog.career.length,
      unlocked: unlockedRival(careerStars, this.catalog.career.length),
      rival: { name, short, story, emblem, says, boss },
      stars: careerStars[this.rival] ?? 0,
      earned: over ? this.careerEarned : 0,
      eased: (careerLosses[this.rival] ?? 0) >= EASE_AFTER,
      next: over && chosen !== this.rival ? this.catalog.career[chosen]?.name ?? null : null,
      totalStars: careerStars.reduce((sum, stars) => sum + stars, 0),
      beaten: careerStars.filter((stars) => stars > 0).length,
    };
  }

  statusText() {
    const { phase, score, hits } = this.state;
    const { rules } = this.config;
    const bricks = this.bricksView();
    const nova = this.novaView();
    const warp = this.warpView();

    if (rules.kind === 'bricks' && bricks) {
      return this.bricksStatus(bricks);
    }

    if (rules.kind === 'nova' && nova) {
      return this.novaStatus(nova);
    }

    if (rules.kind === 'warp' && warp) {
      return this.warpStatus(warp);
    }

    if (rules.kind === 'abyss' && this.state.abyss) {
      return this.abyssStatus();
    }

    const rush = rules.kind === 'rush';
    const opponent = this.opponentName();
    // "computer" and "player 2" read as common nouns mid-sentence; a proper name keeps its case.
    const opponentName = opponent.proper ? opponent.name : opponent.name.toLowerCase();

    if (phase === GAME_PHASE.READY) {
      if (this.mode === 'street') {
        return 'Street: one night, six deliveries, and an arcade to save before dawn.';
      }

      if (rules.kind !== 'match') {
        return 'Rush: survive as long as you can.';
      }

      return this.mode === 'career'
        ? `Career, ${this.rival + 1} of ${this.catalog.career.length}: ${opponent.name}. First to ${rules.winningScore}.`
        : `First to ${rules.winningScore}. Start when ready.`;
    }

    if (phase === GAME_PHASE.PAUSED) {
      return 'Game paused.';
    }

    if (phase === GAME_PHASE.GAME_OVER) {
      if (rush) {
        const table = this.highScoresView();
        const climbed = table !== null && table.passed.length > 0 && table.own.rank > 0;
        return `Run over — ${hits.player} hits.${climbed ? ` Number ${table.own.rank} on the high-score table.` : ''}`;
      }

      return getWinner(this.state) === 'player'
        ? 'Match complete — you won.'
        : `Match complete — ${opponentName} won.`;
    }

    return rush
      ? `${hits.player} hits, ${this.state.lives} lives left`
      : `You ${score.player} — ${score.opponent} ${opponent.name}`;
  }

  /**
   * @param {BricksView} bricks
   */
  bricksStatus({ level, levels, name, points }) {
    const { phase, lives } = this.state;

    if (phase === GAME_PHASE.READY) {
      return `Bricks: break all ${levels} walls.`;
    }

    if (phase === GAME_PHASE.PAUSED) {
      return 'Game paused.';
    }

    if (phase === GAME_PHASE.GAME_OVER) {
      return getWinner(this.state) === 'player'
        ? `Every wall is down — ${points} points.`
        : `Game over on wall ${level} of ${levels} — ${points} points.`;
    }

    return `Wall ${level}, ${name}: ${points} points, ${lives} ${lives === 1 ? 'ball' : 'balls'} left`;
  }

  /**
   * @param {NovaView} nova
   */
  novaStatus({ sector, sectors, name, points }) {
    const { phase, lives } = this.state;

    if (phase === GAME_PHASE.READY) {
      return `Nova: fly through all ${sectors} sectors.`;
    }

    if (phase === GAME_PHASE.PAUSED) {
      return 'Game paused.';
    }

    if (phase === GAME_PHASE.GAME_OVER) {
      return getWinner(this.state) === 'player'
        ? `The galaxy is saved — ${points} points.`
        : `Ship lost in sector ${sector} of ${sectors} — ${points} points.`;
    }

    return `Sector ${sector}, ${name}: ${points} points, ${lives} ${lives === 1 ? 'ship' : 'ships'} left`;
  }

  /**
   * @param {WarpView} warp
   */
  warpStatus({ race, races, name, place, points }) {
    const { phase, lives } = this.state;

    if (phase === GAME_PHASE.READY) {
      return `Warp: race all ${races} courses of the cup.`;
    }

    if (phase === GAME_PHASE.PAUSED) {
      return 'Game paused.';
    }

    if (phase === GAME_PHASE.GAME_OVER) {
      return getWinner(this.state) === 'player'
        ? `The cup is yours — ${points} points.`
        : `Out of credits in race ${race} of ${races} — ${points} points.`;
    }

    return `Race ${race}, ${name}: place ${place}, ${points} points, ${lives} ${lives === 1 ? 'credit' : 'credits'} left`;
  }

  abyssStatus() {
    const { phase, abyss } = this.state;
    const view = this.abyssView();

    if (!abyss || !view) {
      return '';
    }

    const { floor, floors, name, points, level } = view;

    if (phase === GAME_PHASE.READY) {
      return `The Abyss: go down ${floors} floors, and see who sits at the bottom.`;
    }

    if (phase === GAME_PHASE.PAUSED) {
      return 'Game paused.';
    }

    if (phase === GAME_PHASE.GAME_OVER) {
      return getWinner(this.state) === 'player'
        ? `The Collector is on holiday — ${points} points.`
        : `Down on floor ${floor} of ${floors} — ${points} points.`;
    }

    // Not the points, which tick up all the time: this line is read out.
    return abyss.offer ? `Level ${level}. Choose a card.` : `Floor ${floor}, ${name}: level ${level}`;
  }
}
