import { advance, EASY, ROAD } from './rules.js';

/**
 * A run against the clock. Gates across the street give time; in between, each leg has traffic of
 * its own and a dare worth a few seconds more. Overtaking late fills the nitro, and overtakes in a
 * row are worth more and more points. The street never ends: before a run and after it the car just
 * drives on, and the next run begins from wherever it is.
 *
 * @import { Drive, DriveEvent, Intent, Item, ItemKind, Traffic } from './rules.js'
 *
 * @typedef {'overtakes' | 'closes' | 'nitros' | 'threads' | 'clean'} DareKind
 * @typedef {{ kind: DareKind, goal: number }} Dare
 * @typedef {{ name: string, traffic: Traffic, dare: Dare }} Leg
 *
 * @typedef {{ type: 'start', leg: string }
 *   | { type: 'close', points: number, side: number }
 *   | { type: 'thread', points: number }
 *   | { type: 'nitro', full: boolean }
 *   | { type: 'filled', full: boolean }
 *   | { type: 'dare', seconds: number }
 *   | { type: 'gate', seconds: number, leg: string }
 *   | { type: 'tick', left: number }
 *   | { type: 'over', record: boolean }} RunEvent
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
export const NITRO = Object.freeze({ overtake: 0.05, close: 0.16, thread: 0.2, leap: 0.09, can: 0.3, bump: -0.15, least: 0.3, seconds: 4.2, over: 5 });
/** Seconds a clock on the road is worth. */
export const CLOCK = 3;
/** What lies on the road of a leg, in an order of chance: two jumps are never side by side. */
const STREWN = /** @type {readonly ItemKind[]} */ (Object.freeze(['nitro', 'jump', 'shield', 'nitro', 'jump', 'time']));
const POINTS = Object.freeze({ overtake: 100, close: 150, thread: 300, leap: 200, bounce: 300, smash: 250, gate: 1000, dare: 1500, second: 20 });
/** Overtakes in a row until they count for one more, and how much one may count for. */
export const CHAIN = Object.freeze({ step: 5, most: 5 });
/** Two cars passed within this many seconds, one on each side: right through the middle. */
const THREAD = 0.45;

/** @param {Partial<Traffic>} other @returns {Traffic} */
const like = (other) => Object.freeze({ ...EASY, ...other });

/** @type {readonly Readonly<Leg>[]} */
export const LEGS = Object.freeze([
  { name: 'Downtown', traffic: like({}), dare: { kind: 'overtakes', goal: 8 } },
  { name: 'Rush hour', traffic: like({ least: 24, spread: 28 }), dare: { kind: 'closes', goal: 2 } },
  { name: 'Lane hoppers', traffic: like({ least: 30, spread: 36, hop: 1.6 }), dare: { kind: 'clean', goal: 1 } },
  { name: 'Fast lane', traffic: like({ least: 34, spread: 40, pace: 5, hop: 3.5 }), dare: { kind: 'nitros', goal: 1 } },
  { name: 'Delivery round', traffic: like({ least: 27, spread: 30, vans: 0.8, hop: 4 }), dare: { kind: 'closes', goal: 3 } },
  { name: 'Tight squeeze', traffic: like({ least: 21, spread: 24, hop: 3 }), dare: { kind: 'threads', goal: 1 } },
]);

/** @param {number} number of the leg, from 0 @returns {Leg} past the last they come round again, each time fuller */
export function legAt(number) {
  const leg = LEGS[number % LEGS.length];
  const round = Math.floor(number / LEGS.length);

  if (round === 0) {
    return leg;
  }

  const { traffic, dare } = leg;
  const tighter = 0.88 ** Math.min(3, round);
  return {
    name: leg.name,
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
 * @returns {Item[]}
 */
function strew(from, random) {
  const kinds = [...STREWN];
  const every = (LEG - 130) / kinds.length;
  let lane = -1;
  let last = '';

  return STREWN.map((_, at) => {
    const free = [...Array(ROAD.lanes).keys()].filter((one) => one !== lane);
    lane = free[Math.floor(random() * free.length)];
    const next = Math.floor(random() * kinds.length);
    const [kind] = kinds.splice(kinds[next] === last ? (next + 1) % kinds.length : next, 1);
    last = kind;
    return { kind, lane, z: from + 90 + (at + random() * 0.4) * every };
  });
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
    /** Whether the player has asked for another run. */
    this.again = false;
  }

  /** From here on the clock runs. */
  start() {
    const { drive } = this;
    Object.assign(this, { state: 'on', clock: START, points: 0, gates: 0, closes: 0, nitro: NITRO.least, length: 0, passed: { side: 0, ago: Infinity } });
    Object.assign(drive, { overtaken: 0, streak: 0, best: 0, nitro: 0, gate: Math.round((drive.distance + LEG - SPOT) / 100) * 100 + SPOT });
    Object.assign(drive, { smashing: false, shield: false, items: strew(drive.gate - LEG, drive.random) });
    this.enter(0);
  }

  /** No clock and no gates: just the street. */
  roam() {
    this.state = 'free';
    this.leave();
  }

  leave() {
    this.drive.gate = Infinity;
    this.drive.traffic = EASY;
    this.drive.items = [];
    this.drive.shield = false;
  }

  /** @param {number} number */
  enter(number) {
    this.leg = number;
    this.now = legAt(number);
    this.drive.traffic = this.now.traffic;
    this.done = 0;
    this.met = false;
    this.bumped = false;
    // A leg ahead of time, so that nothing is seen to appear.
    this.drive.items.push(...strew(this.drive.gate, this.drive.random));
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
      }
    }

    this.length += drive.distance - from;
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

    if (dare.kind === kind && !this.met) {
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
    const before = Math.ceil(this.clock);
    this.clock = Math.max(0, this.clock - seconds);

    if (this.drive.distance >= this.drive.gate) {
      if (this.now.dare.kind === 'clean' && !this.bumped) {
        this.done = 1;
        this.dared(events);
      }

      const gift = Math.max(GIFT.least, GIFT.most - GIFT.less * this.gates);
      this.points += POINTS.gate + Math.floor(this.clock) * POINTS.second;
      this.clock += gift;
      this.gates += 1;
      this.drive.gate += LEG;
      this.enter(this.leg + 1);
      events.push({ type: 'gate', seconds: Math.round(gift), leg: this.now.name });
    } else if (this.clock === 0) {
      const record = this.points > this.best;
      this.best = Math.max(this.best, this.points);
      this.state = 'over';
      this.leave();
      this.drive.nitro = 0;
      events.push({ type: 'over', record });
    } else if (Math.ceil(this.clock) < before && this.clock < 5) {
      events.push({ type: 'tick', left: Math.ceil(this.clock) });
    }
  }
}
