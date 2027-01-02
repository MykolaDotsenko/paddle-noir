import { Mission } from './mission.js';
import { Rival } from './rival.js';
import { bendsBetween } from './course.js';
import { advance, EASY, ROAD } from './rules.js';

/**
 * A run against the clock. Gates across the street give time; in between, each leg has traffic of
 * its own and a dare worth a few seconds more. Overtaking late fills the nitro, and overtakes in a
 * row are worth more and more points. The street never ends: before a run and after it the car just
 * drives on, and the next run begins from wherever it is. A chapter of the story is a run too: it
 * has an aim of its own (`mission.js`) in place of the dares, and an end.
 *
 * @import { Chapter } from './story.js'
 * @import { Foe } from './rival.js'
 * @import { Drive, DriveEvent, Intent, Item, ItemKind, Traffic } from './rules.js'
 *
 * @typedef {'overtakes' | 'closes' | 'nitros' | 'threads' | 'clean' | 'rams' | 'drifts'} DareKind
 * @typedef {{ kind: DareKind, goal: number }} Dare
 * @typedef {{ name: string, traffic: Traffic, dare: Dare | null, foe?: Foe }} Leg
 *
 * @typedef {{ type: 'start', leg: string }
 *   | { type: 'close', points: number, side: number }
 *   | { type: 'thread', points: number }
 *   | { type: 'nitro', full: boolean }
 *   | { type: 'filled', full: boolean }
 *   | { type: 'dare', seconds: number }
 *   | { type: 'gate', seconds: number, leg: string }
 *   | { type: 'bend', way: number }
 *   | { type: 'tick', left: number }
 *   | { type: 'radio', who: string, text: string }
 *   | { type: 'over', record: boolean, won: boolean }} RunEvent
 */

/** Meters from gate to gate. */
export const LEG = 800;
/** Where in a block of 100 meters a gate has room: between two lamps, and clear of the footbridge. */
const SPOT = 64;
export const START = 38;
/** What a gate gives: less with each, but never less than `least`. */
const GIFT = Object.freeze({ most: 20, less: 0.8, least: 8 });
export const DARED = 5;
/** What fills the nitro, how much of it is needed to fire, and how long a full one burns. */
export const NITRO = Object.freeze({ overtake: 0.05, close: 0.16, thread: 0.2, leap: 0.09, can: 0.3, token: 0.012, ram: 0.12, drift: [0, 0.06, 0.12, 0.2], bump: -0.15, least: 0.3, seconds: 4.2, over: 5 });
/** Meters before a bend at which it is told of. */
const WARNS = 75;
/** Seconds a clock on the road is worth. */
export const CLOCK = 3;
/** What lies on the road of a leg, in an order of chance: two jumps are never side by side. */
const STREWN = /** @type {readonly ItemKind[]} */ (Object.freeze(['nitro', 'jump', 'shield', 'nitro', 'jump', 'time']));
const POINTS = Object.freeze({ overtake: 100, close: 150, thread: 300, leap: 200, bounce: 300, smash: 250, gate: 1000, dare: 1500, second: 20, token: 25, ram: 750, drift: 200 });
/** Overtakes in a row until they count for one more, and how much one may count for. */
export const CHAIN = Object.freeze({ step: 5, most: 5 });
/** Two cars passed within this many seconds, one on each side: right through the middle. */
const THREAD = 0.45;

/** @param {Partial<Traffic>} other @returns {Traffic} */
const like = (other) => Object.freeze({ ...EASY, ...other });

/** Tokens come in rows, so many to a row and meters apart. */
const ROW = Object.freeze({ long: 6, apart: 7 });

/** @type {readonly Readonly<Leg & { dare: Dare }>[]} */
export const LEGS = Object.freeze([
  { name: 'Downtown', traffic: like({}), dare: { kind: 'overtakes', goal: 8 } },
  { name: 'Rush hour', traffic: like({ least: 24, spread: 28 }), dare: { kind: 'closes', goal: 2 } },
  { name: 'Lane hoppers', traffic: like({ least: 30, spread: 36, hop: 1.6 }), dare: { kind: 'clean', goal: 1 } },
  { name: 'Fast lane', traffic: like({ least: 34, spread: 40, pace: 5, hop: 3.5 }), dare: { kind: 'nitros', goal: 1 } },
  { name: 'Delivery round', traffic: like({ least: 27, spread: 30, vans: 0.8, hop: 4 }), dare: { kind: 'drifts', goal: 2 } },
  { name: 'Tight squeeze', traffic: like({ least: 21, spread: 24, hop: 3 }), dare: { kind: 'threads', goal: 1 } },
  { name: 'Vex is back', traffic: like({ least: 40, spread: 50, hop: 5 }), dare: { kind: 'rams', goal: 2 }, foe: { kind: 'car', hits: 2, oil: 5 } },
]);

/** @param {number} number of the leg, from 0 @returns {Leg & { dare: Dare }} past the last they come round again, each time fuller */
export function legAt(number) {
  const leg = LEGS[number % LEGS.length];
  const round = Math.floor(number / LEGS.length);

  if (round === 0) {
    return leg;
  }

  const { traffic, dare, foe } = leg;
  const tighter = 0.88 ** Math.min(3, round);
  return {
    name: leg.name,
    foe,
    traffic: { ...traffic, least: Math.max(20, traffic.least * tighter), spread: traffic.spread * tighter, hop: (traffic.hop || 5) * tighter },
    dare: { kind: dare.kind, goal: dare.kind === 'closes' ? dare.goal + round : dare.goal },
  };
}

/** @param {number} streak overtakes in a row @returns {number} how many times each counts */
export const worth = (streak) => Math.min(CHAIN.most, 1 + Math.floor(streak / CHAIN.step));

/**
 * What lies on the road of a leg: evenly along it, in any lane but the last one's.
 *
 * @param {number} from where the leg begins
 * @param {() => number} random
 * @param {readonly ItemKind[]} [strewn]
 * @param {number} [rows] of tokens
 * @returns {Item[]}
 */
function strew(from, random, strewn = STREWN, rows = 2) {
  const kinds = [...strewn];
  const every = (LEG - 130) / kinds.length;
  const tokens = Array.from({ length: rows }, (_, at) => {
    const [row, start] = [Math.floor(random() * ROAD.lanes), from + 60 + ((at + random() * 0.4) * (LEG - 110)) / rows];
    return Array.from({ length: ROW.long }, (__, one) => ({ kind: /** @type {const} */ ('token'), lane: row, z: start + one * ROW.apart }));
  }).flat();
  let lane = -1;
  let last = '';

  const things = strewn.map((_, at) => {
    const free = [...Array(ROAD.lanes).keys()].filter((one) => one !== lane);
    lane = free[Math.floor(random() * free.length)];
    const next = Math.floor(random() * kinds.length);
    const [kind] = kinds.splice(kinds[next] === last ? (next + 1) % kinds.length : next, 1);
    last = kind;
    return { kind, lane, z: from + 90 + (at + random() * 0.4) * every };
  });
  // No token where something else lies.
  return [...things, ...tokens.filter(({ lane: row, z }) => !things.some((one) => one.lane === row && Math.abs(one.z - z) < 7))];
}

export class Run {
  /** @param {Drive} drive @param {number} [best] the most points so far */
  constructor(drive, best = 0) {
    this.drive = drive;
    this.best = best;
    /** @type {'ready' | 'on' | 'over' | 'free'} */
    this.state = 'ready';
    this.clock = START;
    this.leg = 0;
    /** @type {Leg} */
    this.now = legAt(0);
    this.points = 0;
    this.gates = 0;
    this.closes = 0;
    /** 0 to 1. */
    this.nitro = 0;
    this.done = 0;
    this.met = false;
    this.bumped = false;
    this.length = 0;
    this.passed = { side: 0, ago: Infinity };
    this.tokens = 0;
    /** Whether the player has asked for another run. */
    this.again = false;
    /** The chapter the next run is, `null` for the endless one. @type {Chapter | null} */
    this.chapter = null;
    /** How often the chapter has gone wrong in a row. */
    this.help = 0;
    /** @type {Mission | null} */
    this.mission = null;
    /** @type {Rival | null} */
    this.rival = null;
  }

  /** From here on the clock runs. */
  start() {
    const { drive, chapter } = this;
    this.leave();
    this.mission = chapter && new Mission(chapter, drive, this.help);
    Object.assign(this, { state: 'on', clock: this.mission?.clock ?? START, tokens: 0, points: 0, gates: 0, closes: 0, nitro: NITRO.least, length: 0, passed: { side: 0, ago: Infinity } });
    Object.assign(drive, { overtaken: 0, streak: 0, best: 0, nitro: 0, gate: Math.round((drive.distance + LEG - SPOT) / 100) * 100 + SPOT });
    Object.assign(drive, { smashing: false, shield: false, items: this.strewn(drive.gate - LEG) });
    this.enter(0);
  }

  /** @param {number} from */
  strewn(from) {
    return strew(from, this.drive.random, this.mission?.chapter.strewn, this.mission?.chapter.tokens);
  }

  /** The endless run, from the player's next move on. */
  ready() {
    this.chapter = null;
    this.mission = null;
    this.again = false;
    Object.assign(this, { state: 'ready', clock: START, points: 0, nitro: 0 });
    this.now = legAt(0);
    this.leave();
  }

  /** No clock and no gates: just the street. */
  roam() {
    this.chapter = null;
    this.mission = null;
    this.state = 'free';
    this.leave();
  }

  leave() {
    this.drive.gate = Infinity;
    this.drive.traffic = EASY;
    this.drive.items = [];
    this.drive.shield = false;
    this.drive.sign = '';
    this.rival?.leave();
    this.rival = null;
  }

  /** @param {number} number */
  enter(number) {
    this.leg = number;
    const { mission } = this;
    this.now = mission ? { name: mission.chapter.title, traffic: mission.chapter.traffic, dare: null, foe: mission.chapter.foe } : legAt(number);

    if (!mission || number === 0) {
      this.rival?.leave();
      this.rival = this.now.foe ? new Rival(this.drive, this.now.foe) : null;
    }

    this.drive.sign = mission?.signAt(number) ?? '';
    this.drive.traffic = this.now.traffic;
    this.done = 0;
    this.met = false;
    this.bumped = false;
    // A leg ahead of time, so that nothing is seen to appear.
    this.drive.items.push(...this.strewn(this.drive.gate));
  }

  /** @returns {number} 0 to 1, how much of the leg is behind */
  get along() {
    return this.state === 'on' ? 1 - Math.min(1, (this.drive.gate - this.drive.distance) / LEG) : 0;
  }

  /**
   * @param {number} seconds since the last time
   * @param {Intent & { fire?: boolean }} intent
   * @returns {(DriveEvent | RunEvent)[]}
   */
  go(seconds, intent) {
    const { drive } = this;
    /** @type {(DriveEvent | RunEvent)[]} */
    const events = [];

    if (this.again || (this.state === 'ready' && (intent.shift !== 0 || intent.throttle > 0 || intent.fire))) {
      this.again = false;
      this.start();
      events.push({ type: 'start', leg: this.now.name });
    }

    if (this.state !== 'on') {
      // With the run over the car drives itself, whatever is still held down.
      return [...events, ...advance(drive, seconds, this.state === 'over' ? { throttle: 0, shift: 0 } : intent)];
    }

    if (intent.fire && this.nitro >= NITRO.least && drive.nitro === 0) {
      // Full, it does not only burn: it clears the way.
      const full = this.nitro === 1;
      drive.nitro = full ? NITRO.over : this.nitro * NITRO.seconds;
      drive.smashing = full;
      this.nitro = 0;
      events.push({ type: 'nitro', full });
      this.count('nitros', events);
    }

    const from = drive.distance;
    this.passed.ago += seconds;
    this.rival?.go(seconds);

    for (const event of advance(drive, seconds, intent)) {
      events.push(event);

      if (event.type === 'bump') {
        this.bumped = true;
        this.fill(NITRO.bump, events);
      } else if (event.type === 'overtake') {
        this.overtake(event, events);
      } else if (event.type === 'smash' || event.type === 'bounce') {
        this.points += POINTS[event.type] * worth(drive.streak);

        if (event.type === 'smash') {
          this.count('overtakes', events);
        }
      } else if (event.type === 'take' && event.kind === 'nitro') {
        this.fill(NITRO.can, events);
      } else if (event.type === 'take' && event.kind === 'time') {
        this.clock += CLOCK;
      } else if (event.type === 'take' && event.kind === 'token') {
        this.tokens += 1;
        this.points += POINTS.token * worth(drive.streak);
        this.fill(NITRO.token, events);
      } else if (event.type === 'ram') {
        this.points += POINTS.ram * worth(drive.streak);
        this.fill(NITRO.ram, events);
        this.count('rams', events);
        this.rival?.struck();
      } else if (event.type === 'drift') {
        this.points += POINTS.drift * event.tier * worth(drive.streak);
        this.fill(NITRO.drift[event.tier], events);
        this.count('drifts', events);
      }
    }

    this.length += drive.distance - from;

    for (const bend of bendsBetween(from, drive.distance + WARNS)) {
      if (bend.from > from + WARNS) {
        events.push({ type: 'bend', way: bend.way });
      }
    }

    this.mission?.go(seconds, events);
    // Before it is settled how things stand: the last bump counts at the last gate as well.
    this.mission?.hear(events, this);
    this.tick(seconds, events);
    return events;
  }

  /** @param {Extract<DriveEvent, { type: 'overtake' }>} event @param {(DriveEvent | RunEvent)[]} events */
  overtake({ side, close, leapt }, events) {
    const times = worth(this.drive.streak);
    this.points += (leapt ? POINTS.leap : POINTS.overtake) * times;
    this.fill(leapt ? NITRO.leap : NITRO.overtake, events);
    this.count('overtakes', events);

    if (this.passed.ago < THREAD && this.passed.side === -side) {
      this.passed.ago = Infinity;
      this.points += POINTS.thread * times;
      this.fill(NITRO.thread, events);
      events.push({ type: 'thread', points: POINTS.thread * times });
      this.count('threads', events);
    } else {
      this.passed = { side, ago: 0 };
    }

    if (close) {
      this.closes += 1;
      this.points += POINTS.close * times;
      this.fill(NITRO.close, events);
      events.push({ type: 'close', points: POINTS.close * times, side });
      this.count('closes', events);
    }
  }

  /** @param {number} much @param {(DriveEvent | RunEvent)[]} events */
  fill(much, events) {
    const before = this.nitro;
    // While it burns it fills only by half, so that it cannot go on for ever.
    this.nitro = Math.min(1, Math.max(0, before + (this.drive.nitro > 0 && much > 0 ? much / 2 : much)));

    if ((before < NITRO.least && this.nitro >= NITRO.least) || (before < 1 && this.nitro === 1)) {
      events.push({ type: 'filled', full: this.nitro === 1 });
    }
  }

  /** @param {DareKind} kind @param {(DriveEvent | RunEvent)[]} events */
  count(kind, events) {
    const { dare } = this.now;

    if (dare?.kind === kind && !this.met) {
      this.done += 1;

      if (this.done >= dare.goal) {
        this.dared(events);
      }
    }
  }

  /** @param {(DriveEvent | RunEvent)[]} events */
  dared(events) {
    this.met = true;
    this.clock += DARED;
    this.points += POINTS.dare;
    events.push({ type: 'dare', seconds: DARED });
  }

  /** @param {number} seconds @param {(DriveEvent | RunEvent)[]} events */
  tick(seconds, events) {
    const { mission } = this;
    const heard = events.length;
    const before = Math.ceil(this.clock);
    // Where one is hunted, the lead is the clock.
    this.clock = Math.max(0, this.clock - (mission?.hunted ? 0 : seconds));

    if (mission?.lost || mission?.done) {
      this.finish(Boolean(mission.done), events);
    } else if (this.drive.distance >= this.drive.gate) {
      if (this.now.dare?.kind === 'clean' && !this.bumped) {
        this.done = 1;
        this.dared(events);
      }

      const gift = mission ? mission.gift : Math.max(GIFT.least, GIFT.most - GIFT.less * this.gates);
      this.points += POINTS.gate + Math.floor(this.clock) * POINTS.second;
      this.clock += gift;
      this.gates += 1;

      if (mission?.arrive(this.gates)) {
        this.finish(true, events);
        return;
      }

      this.drive.gate += LEG;
      this.enter(this.leg + 1);
      events.push({ type: 'gate', seconds: Math.round(gift), leg: this.now.name });
    } else if (this.clock === 0) {
      this.finish(false, events);
    } else if (Math.ceil(this.clock) < before && this.clock < 5) {
      events.push({ type: 'tick', left: Math.ceil(this.clock) });
    }

    if (this.state === 'on') {
      // And once more, for the gate.
      mission?.hear(events, this, heard);
    }
  }

  /** @param {boolean} won whether a chapter came out well @param {(DriveEvent | RunEvent)[]} events */
  finish(won, events) {
    // The story keeps stars, not points.
    const record = !this.mission && this.points > this.best;
    this.best = record ? this.points : this.best;
    this.state = 'over';

    if (this.mission) {
      this.mission.tally.left = Math.floor(this.clock);
    }

    if (won) {
      this.rival?.beaten();
    }

    this.leave();
    this.drive.nitro = 0;
    this.drive.smashing = false;
    events.push({ type: 'over', record, won });
  }
}
