/**
 * What a chapter of the story asks for, on top of a run: gates to reach, a load that takes only so
 * many bumps, hunters to stay ahead of, someone to catch, or tokens to gather. It also counts what
 * the stars go by, and has the radio speak up at the right moment.
 *
 * @import { Drive, DriveEvent } from './rules.js'
 * @import { Run, RunEvent } from './run.js'
 * @import { Aim, Chapter, Line } from './story.js'
 *
 * @typedef {'bumps' | 'closes' | 'jumps' | 'nitros' | 'slips' | 'tokens' | 'left'} Tallied
 */

/** A lead never grows past this many times what it was at first. */
const MOST = 1.25;
/** What a chapter gives more of after each time it went wrong. */
const HELP = Object.freeze({ most: 4, clock: 5, gift: 1.5, hearts: 1, lead: 10, pace: 0.6 });
/** Hunters have to get going too: how fast they are at first, and how fast that grows. */
const STARTS = Object.freeze({ pace: 14, gain: 1.6 });
/** With so much left, of either, somebody gets nervous. */
const LOW = Object.freeze({ clock: 9, lead: 28 });

export class Mission {
  /** @param {Chapter} chapter @param {Drive} drive @param {number} [help] how often it has gone wrong of late: each time it gets a little easier */
  constructor(chapter, drive, help = 0) {
    this.chapter = chapter;
    this.help = Math.min(HELP.most, help);
    this.time = 0;
    this.drive = drive;
    this.hunted = Boolean(chapter.hunters);
    /** Meters between the hunters and the player. */
    this.lead = (chapter.hunters?.lead ?? 0) + HELP.lead * this.help;
    this.gates = 0;
    this.hits = 0;
    /** @type {Record<Tallied, number>} */
    this.tally = { bumps: 0, closes: 0, jumps: 0, nitros: 0, slips: 0, tokens: 0, left: 0 };
    /** How often each thing has happened that the radio waits for. @type {Map<string, number>} */
    this.heard = new Map();
  }

  get clock() {
    return this.chapter.clock + HELP.clock * this.help;
  }

  get gift() {
    return this.chapter.gift && this.chapter.gift + HELP.gift * this.help;
  }

  /** @returns {number} bumps the load took at first */
  get whole() {
    return (this.chapter.hearts ?? Infinity) + HELP.hearts * this.help;
  }

  /** @returns {number} bumps it still takes */
  get hearts() {
    return Math.max(0, this.whole - this.tally.bumps);
  }

  get lost() {
    return this.hearts === 0 || (this.hunted && this.lead <= 0);
  }

  get done() {
    return this.chapter.foe !== undefined && this.hits >= this.chapter.foe.hits;
  }

  /** @returns {string} what it all hangs on, in short, for under the clock */
  get told() {
    const { chapter, gates, hits, tally } = this;

    if (chapter.foe) {
      return `Ram ${chapter.rival} · ${hits}/${chapter.foe.hits}`;
    }

    if (chapter.goal) {
      return `Tokens ${tally.tokens}/${chapter.goal}${tally.tokens >= chapter.goal ? ' · to the gate!' : ''}`;
    }

    return `Gate ${Math.min(chapter.gates, gates + 1)}/${chapter.gates}${chapter.hearts ? ` · Cargo ${'♥'.repeat(this.hearts)}${'♡'.repeat(this.whole - this.hearts)}` : ''}${this.hunted ? ' · Keep ahead' : ''}`;
  }

  /** @param {number} leg from 0 @returns {string} what is written on the gate at its end */
  signAt(leg) {
    const { chapter } = this;
    return chapter.goal || leg >= chapter.gates - 1 ? chapter.sign : '';
  }

  /** @param {number} gates driven through so far @returns {boolean} whether that was the last */
  arrive(gates) {
    this.gates = gates;
    const { chapter } = this;
    return !chapter.foe && (chapter.goal ? this.tally.tokens >= chapter.goal : gates >= chapter.gates);
  }

  /** @param {number} seconds @param {(DriveEvent | RunEvent)[]} events */
  go(seconds, events) {
    const { hunters } = this.chapter;

    if (hunters) {
      this.time += seconds;
      const pace = Math.min(STARTS.pace + STARTS.gain * this.time, hunters.pace + hunters.more * this.gates - HELP.pace * this.help);
      const before = Math.ceil(this.lead / 7);
      this.lead = Math.max(0, Math.min((hunters.lead + HELP.lead * this.help) * MOST, this.lead + (this.drive.speed - pace) * seconds));

      if (this.lead < LOW.lead && Math.ceil(this.lead / 7) < before) {
        events.push({ type: 'tick', left: Math.ceil(this.lead / 7) });
      }
    }
  }

  /**
   * @param {(DriveEvent | RunEvent)[]} events of a frame; what the radio says is added to them
   * @param {Run} run
   * @param {number} [from] the first of them that has not been heard yet
   */
  hear(events, run, from = 0) {
    const { tally } = this;
    /** @type {string[]} */
    const names = events.slice(from).map((event) => (event.type === 'take' && event.kind === 'token' ? 'token' : event.type));

    if (from === 0 && (this.hunted ? this.lead < LOW.lead : run.clock < LOW.clock)) {
      names.push('low');
    }

    for (const name of names) {
      const often = (this.heard.get(name) ?? 0) + 1;
      this.heard.set(name, often);
      const counted = /** @type {Partial<Record<string, Tallied>>} */ ({ bump: 'bumps', close: 'closes', jump: 'jumps', nitro: 'nitros', slip: 'slips', token: 'tokens' })[name];

      if (counted) {
        tally[counted] += 1;
      }

      if (name === 'ram') {
        this.hits += 1;
      }

      const line = this.chapter.radio.find(({ on, at = 1 }) => on === name && at === often);

      if (line) {
        events.push({ type: 'radio', who: line.who, text: line.text });
      }
    }
  }

  /** @returns {boolean[]} the stars of a chapter that came out well: one for that, and one for each aim met */
  get stars() {
    return [true, ...this.chapter.aims.map(({ kind, least = 0, most = Infinity }) => this.tally[kind] >= least && this.tally[kind] <= most)];
  }
}

/** @type {Readonly<Record<Tallied, (much: number) => string>>} */
const LEAST = Object.freeze({
  bumps: (much) => `Bump ${much} cars`,
  closes: (much) => `${much} close calls`,
  jumps: (much) => `Take ${much} jumps`,
  nitros: (much) => `Fire the nitro ${much} times`,
  slips: (much) => `Slip ${much} times`,
  tokens: (much) => `Collect ${much} tokens`,
  left: (much) => `${much} seconds to spare`,
});

/** @param {Aim} aim */
export function tellAim({ kind, least, most }) {
  if (most === undefined) {
    return LEAST[kind](least ?? 1);
  }

  const what = kind === 'slips' ? 'slip' : 'bump';
  return most === 0 ? `Not one ${what}` : `At most ${most} ${what}${most === 1 ? '' : 's'}`;
}
