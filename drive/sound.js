import { gainOf, limiterOf } from './audio-nodes.js';
import { Band, kitOf } from './band.js';
import { bakeAll, Bank, STREET } from './bakery.js';
import { PACE } from './rules.js';
import { SONGS } from './songs.js';
import { StreetSound } from './street-sound.js';

/**
 * Everything that is heard: the street and the band, each with a switch of its own. The sounds are
 * made as soon as the page is there; they may only be heard after the first key or tap, as browsers
 * have it. Whatever goes wrong here, the drive goes on in silence.
 *
 * @import { Drive, DriveEvent, Intent } from './rules.js'
 * @import { RunEvent } from './run.js'
 * @import { Song } from './songs.js'
 *
 * @typedef {{ sound: boolean, music: boolean }} Switches
 *
 * @typedef {object} Means what it needs of the browser
 * @property {(() => AudioContext) | null} open null where there is no Web Audio
 * @property {() => Worker} hire
 * @property {(work: () => void) => void} later
 * @property {{ get: () => Switches, set: (change: Partial<Switches>) => void }} choices shared with the arcade
 * @property {() => number} random
 * @property {(song: string) => void} onSong a song has been put on by the player
 * @property {(error: unknown) => void} onError
 */

/** How loud the two are against each other, before the limiter. */
const LEVELS = Object.freeze({ sound: 0.62, music: 0.34 });

export class Sound {
  /** @param {Means} means */
  constructor(means) {
    this.means = means;
    this.choices = means.choices;
    /** @type {AudioContext | null} */
    this.context = null;
    /** @type {{ sound: GainNode, music: GainNode } | null} */
    this.buses = null;
    /** @type {StreetSound | null} */
    this.street = null;
    /** @type {Band | null} */
    this.band = null;
    this.broken = means.open === null;
    /** What the switches were when they were last looked at. @type {Switches} */
    this.on = { sound: true, music: true };
    this.hidden = false;
    // Another one first each time.
    this.at = Math.floor(means.random() * SONGS.length);
    this.bank = new Bank((channels, long, rate) => /** @type {AudioContext} */ (this.context).createBuffer(channels, long, rate));

    if (!this.broken) {
      const songs = SONGS.map((_, after) => SONGS[(this.at + after) % SONGS.length]);
      const names = new Set([...STREET, ...songs.flatMap(kitOf)]);
      bakeAll([...names], (name, channels) => this.bank.put(name, channels), means);
    }
  }

  /** Whatever may fail in here costs the sound and not the drive. @param {() => void} work */
  try(work) {
    if (this.broken) {
      return;
    }

    try {
      work();
    } catch (error) {
      this.broken = true;
      this.means.onError(error);
      this.context?.close().catch(() => {});
    }
  }

  /** At a key or a tap: only then may a page be heard. */
  wake() {
    this.try(() => {
      if (!this.context) {
        this.context = /** @type {() => AudioContext} */ (this.means.open)();
        this.connect(this.context);
      }

      // Phones also stop it for a call, under other names than `suspended`.
      if (this.context.state !== 'running' && !this.hidden) {
        this.context.resume().catch(() => {});
      }
    });
  }

  /** @param {BaseAudioContext} context */
  connect(context) {
    this.on = this.choices.get();
    const { sound, music } = this.on;
    // However much happens at once, it never gets past the top.
    const limiter = limiterOf(context, context.destination);
    this.buses = { sound: gainOf(context, sound ? LEVELS.sound : 0), music: gainOf(context, music ? LEVELS.music : 0) };
    this.buses.sound.connect(limiter);
    this.buses.music.connect(limiter);
  }

  /** @param {readonly string[]} names */
  ready(names) {
    return names.every((name) => this.bank.has(name));
  }

  /**
   * @param {Drive} drive
   * @param {Intent} intent
   * @param {readonly (DriveEvent | RunEvent)[]} events
   * @param {number} stage
   * @param {number} seconds
   */
  update(drive, intent, events, stage, seconds) {
    this.try(() => {
      const { context, buses } = this;

      if (!context || !buses || context.state !== 'running') {
        return;
      }

      if (!this.street && this.ready(STREET)) {
        this.street = new StreetSound(context, buses.sound, this.bank, this.means.random);
        this.band = new Band(context, buses.music, this.bank);
      }

      this.settle();
      this.street?.update(drive, intent, events, stage, seconds);
      this.lead(drive, events, seconds);
    });
  }

  /** @param {Drive} drive @param {readonly (DriveEvent | RunEvent)[]} events @param {number} seconds */
  lead(drive, events, seconds) {
    const { band } = this;

    if (!band) {
      return;
    }

    if (!this.choices.get().music) {
      band.stop();
      return;
    }

    if (!band.song && this.ready(kitOf(SONGS[this.at]))) {
      band.play(SONGS[this.at]);
    }

    for (const event of events) {
      if (event.type === 'bump') {
        band.stumble();
      } else if (event.type === 'overtake') {
        band.ring(drive.streak);
      }
    }

    band.feel(drive.speed / PACE.top, seconds);
    band.schedule(() => this.after());
  }

  /** @returns {Song | null} the next song, if it can be played yet */
  after() {
    const next = (this.at + 1) % SONGS.length;

    if (!this.ready(kitOf(SONGS[next]))) {
      return null;
    }

    this.at = next;
    return SONGS[next];
  }

  /** @param {'sound' | 'music'} which @returns {boolean} whether it is on now */
  toggle(which) {
    const on = !this.choices.get()[which];
    this.choices.set({ [which]: on });
    this.try(() => this.settle());
    return on;
  }

  /** Turns up or down whatever has been switched since the last time, be it here or in another tab of the arcade. */
  settle() {
    const { context, buses } = this;
    const { sound, music } = this.choices.get();

    if (!context || !buses) {
      return;
    }

    for (const [which, on] of /** @type {[keyof Switches, boolean][]} */ ([['sound', sound], ['music', music]])) {
      if (on !== this.on[which]) {
        buses[which].gain.setTargetAtTime(on ? LEVELS[which] : 0, context.currentTime, 0.04);
      }
    }

    this.on = { sound, music };
  }

  /** Puts on the next song, and the music with it if it was off. */
  skip() {
    if (!this.choices.get().music) {
      this.toggle('music');
    }

    this.try(() => {
      if (this.after()) {
        this.band?.stop();
      }
    });
    this.means.onSong(SONGS[this.at].name);
  }

  /** @param {boolean} hidden whether the page is out of sight */
  hide(hidden) {
    this.hidden = hidden;
    this.try(() => {
      if (hidden) {
        this.context?.suspend().catch(() => {});
      } else if (this.context) {
        this.wake();
      }
    });
  }
}
