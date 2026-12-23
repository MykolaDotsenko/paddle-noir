import { GAME_PHASE } from '../domain/game.js';
import { isFinalBoss } from '../domain/hazards.js';
import { CameoCue } from './cameo.js';
import { finisherAt } from './finisher.js';

/**
 * @import { EnemyKind, GameConfig, GameEvent, GameState, SuperKind } from '../domain/types.js'
 * @import { FeedbackPort, PreferencesPort } from '../application/ports.js'
 * @import { AudioOutput } from './audio-output.js'
 * @import { Finisher } from './finisher.js'
 */

// Equal-tempered note frequencies in Hz.
const NOTE = Object.freeze({
  C4: 261.63,
  E4: 329.63,
  G4: 392,
  C5: 523.25,
  E5: 659.25,
  G5: 783.99,
  C6: 1046.5,
  E6: 1318.51,
  G6: 1567.98,
});

const MASTER_VOLUME = 0.28;

/** How long the coin takes to drop; the fanfare that starts a match waits for it. */
const COIN_SECONDS = 0.2;

// Bricks breaking in a combo climb a pentatonic scale, a note a brick, for two octaves and a bit.
const COMBO_SCALE = Object.freeze([0, 2, 4, 7, 9]);
const COMBO_BASE = 440;
const COMBO_TOP = 12;
/** A bomb can take eight bricks in one step; only this many of them sound, so the blast is heard, not a chord. */
const BREAKS_PER_STEP = 2;

/**
 * @param {number} combo bricks broken in the combo so far, from 1
 * @returns {number} the frequency of the note that brick sounds
 */
export function comboNote(combo) {
  const step = Math.min(Math.max(1, combo) - 1, COMBO_TOP);
  return COMBO_BASE * 2 ** ((12 * Math.floor(step / COMBO_SCALE.length) + COMBO_SCALE[step % COMBO_SCALE.length]) / 12);
}

/**
 * @typedef {object} Tone
 * @property {number} frequency start frequency in Hz
 * @property {number} [endFrequency] frequency reached by the end, for sweeps
 * @property {number} duration seconds
 * @property {OscillatorType} type
 * @property {number} volume peak gain, from 0 to 1
 * @property {number} [delay] seconds from now
 */

/** What happens dozens of times a second in the Abyss game. */
/** @type {ReadonlySet<string>} */
const CROWDED = new Set(['foe-down', 'foe-shot', 'glint', 'arm', 'friend-act', 'disc-bounce', 'omen', 'omen-burst', 'hero-hit']);

/** A champion or the Collector going down is always heard, whoever fell with them. @param {GameEvent} event */
const isGrand = (event) => event.type === 'foe-down' && (event.elite || event.kind === 'collector');

/** What each grain of stardust caught in one go chimes: a scale with no wrong notes, going up. */
const DUST_SCALE = Object.freeze([523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093].map((note) => note * 1.5));

/**
 * Synthesized arcade sound effects: every sound is built from oscillators at play time, so
 * there are no audio files to load. They play through the audio context shared with the
 * music, opened on the first event, which always follows a click or key press.
 *
 * @implements {FeedbackPort}
 */
export class SoundBoard {
  /**
   * @param {object} options
   * @param {AudioOutput} options.audio
   * @param {PreferencesPort} options.preferences
   */
  constructor({ audio, preferences }) {
    this.audio = audio;
    this.preferences = preferences;
    /** @type {AudioContext | null} */
    this.context = null;
    /** @type {GainNode | null} */
    this.master = null;
    this.cameoCue = new CameoCue();
    /** @type {Map<string, number>} until when each busy sound of the Abyss is not made again */
    this.resting = new Map();
  }

  /**
   * @param {readonly GameEvent[]} events
   * @param {GameState} [state]
   * @param {GameConfig} [config]
   */
  handle(events, state, config) {
    const jokes = this.preferences.get().jokes === true;
    // The cameo is counted with the sound off too, so it stays in step with the picture.
    const whoops = config ? events.filter((event) => this.cameoCue.take(event, config, jokes) !== null) : [];

    if (!this.preferences.get().sound || !this.ensureContext()) {
      return;
    }

    const final = config ? isFinalBoss(config) : false;
    // What one step may sound at most, however much breaks or fires in it.
    let breaks = 0;
    let volleys = 0;
    let downs = 0;
    let knocks = 0;
    let wrecks = 0;
    let grains = 0;
    /** @type {Set<string>} what the Abyss has sounded this step: each once, however many there are */
    const heard = new Set();

    for (const event of events) {
      if (
        (event.type === 'brick-break' && (breaks += 1) > BREAKS_PER_STEP)
        || (event.type === 'bolt-fire' && (volleys += 1) > 1)
        || (event.type === 'enemy-down' && (downs += 1) > BREAKS_PER_STEP)
        || ((event.type === 'enemy-hit' || event.type === 'enemy-fire') && (knocks += 1) > 1)
        || (CROWDED.has(event.type) && !isGrand(event) && heard.size === heard.add(event.type).size)
        || (event.type === 'dust' && (grains += 1) > 1)
        || (event.type === 'crash' && event.pilot !== undefined && (wrecks += 1) > 1)
      ) {
        continue;
      }

      this.play(event, jokes);

      if (whoops.includes(event)) {
        this.whoop();
      }

      if (final) {
        this.finalBoss(event, state, jokes);
      }

      const finisher = event.type === 'game-over' && state && config
        ? finisherAt(event, state, config, jokes)
        : null;

      if (finisher) {
        this.finish(finisher);
      }
    }
  }

  /**
   * The finisher's sound over the victory fanfare: a crunch as the paddle goes, a super's own
   * sound again for the finisher it names, and for the comic ones a sob or a snore instead.
   *
   * @param {Finisher} finisher
   */
  finish(finisher) {
    if (finisher.kind === 'tiny') {
      // A sad little trombone.
      this.arpeggio([NOTE.G4, 370, 349.23], 0.16, 'sawtooth', 0.2);
      this.tone({ frequency: NOTE.E4, endFrequency: 300, duration: 0.5, type: 'sawtooth', volume: 0.2, delay: 0.48 });
      return;
    }

    if (finisher.kind === 'snooze') {
      // A snore, in and out.
      this.tone({ frequency: 70, endFrequency: 95, duration: 0.45, type: 'sawtooth', volume: 0.16 });
      this.tone({ frequency: 95, endFrequency: 60, duration: 0.5, type: 'sawtooth', volume: 0.12, delay: 0.5 });
      return;
    }

    this.crunch();

    if (finisher.super) {
      this.superShot(finisher.super);
    }

    if (finisher.kind === 'evict') {
      // The landlord's building comes down: a long, low rumble.
      this.tone({ frequency: 70, endFrequency: 32, duration: 0.9, type: 'sawtooth', volume: 0.3, delay: 0.4 });
    }
  }

  /**
   * The final boss's own sounds: a gong on the first serve, a rising sting as it moves on to
   * its next phase, and with the fun extras on a laugh for every point it takes, a longer one
   * for the point that wins.
   *
   * @param {GameEvent} event
   * @param {GameState | undefined} state
   * @param {boolean} jokes
   */
  finalBoss(event, state, jokes) {
    if (event.type === 'serve' && state?.serveNumber === 0) {
      this.tone({ frequency: 98, endFrequency: 92, duration: 1, type: 'triangle', volume: 0.4 });
      this.tone({ frequency: 196, endFrequency: 180, duration: 0.7, type: 'sine', volume: 0.2 });
    } else if (event.type === 'boss-phase') {
      this.tone({ frequency: 140, endFrequency: 560, duration: 0.35, type: 'sawtooth', volume: 0.16 });
      this.arpeggio([NOTE.C4, 311.13, 369.99], 0.07, 'square', 0.12);
    } else if (jokes && event.type === 'point' && event.scorer === 'opponent') {
      this.laugh(state?.phase === GAME_PHASE.GAME_OVER ? 5 : 3);
    }
  }

  /**
   * A deep laugh, each "ha" a little lower than the last.
   *
   * @param {number} syllables
   */
  laugh(syllables) {
    for (let index = 0; index < syllables; index += 1) {
      const frequency = 150 - index * 9;
      this.tone({ frequency: frequency * 1.2, endFrequency: frequency, duration: 0.13, type: 'sawtooth', volume: 0.2, delay: index * 0.16 });
    }
  }

  /** The sound man's whoop, just after the super's own sound: two rising notes, high and gleeful. */
  whoop() {
    this.tone({ frequency: 620, endFrequency: 990, duration: 0.16, type: 'sine', volume: 0.26, delay: 0.12 });
    this.tone({ frequency: 1180, endFrequency: 1570, duration: 0.22, type: 'sine', volume: 0.26, delay: 0.29 });
    this.tone({ frequency: 2360, endFrequency: 3140, duration: 0.18, type: 'triangle', volume: 0.06, delay: 0.29 });
  }

  /**
   * An enemy going down: a rock cracks, crystal rings, a drone pops, the heavy ships boom and
   * the boss goes in a long roar.
   *
   * @param {EnemyKind} kind
   */
  enemyDown(kind) {
    switch (kind) {
      case 'pebble':
        this.tone({ frequency: 420, endFrequency: 90, duration: 0.13, type: 'sawtooth', volume: 0.14 });
        break;
      case 'rock':
        this.tone({ frequency: 220, endFrequency: 50, duration: 0.24, type: 'sawtooth', volume: 0.22 });
        break;
      case 'drone':
        this.tone({ frequency: 760, endFrequency: 120, duration: 0.16, type: 'square', volume: 0.18 });
        break;
      case 'meteor':
        this.tone({ frequency: 300, endFrequency: 60, duration: 0.2, type: 'sawtooth', volume: 0.2 });
        break;
      case 'crystal':
        this.arpeggio([NOTE.G6, NOTE.E6, NOTE.C6, NOTE.G5], 0.035, 'triangle', 0.24, 0.12);
        this.tone({ frequency: 240, endFrequency: 60, duration: 0.2, type: 'sawtooth', volume: 0.16 });
        break;
      case 'dart':
        this.tone({ frequency: 980, endFrequency: 100, duration: 0.2, type: 'sawtooth', volume: 0.18 });
        break;
      case 'pod':
        // Its blast is heard, not the pod.
        break;
      case 'gunship':
      case 'lancer':
      case 'turret':
        this.tone({ frequency: 160, endFrequency: 35, duration: 0.42, type: 'sawtooth', volume: 0.32 });
        this.tone({ frequency: 900, endFrequency: 150, duration: 0.2, type: 'square', volume: 0.14, delay: 0.02 });
        break;
      case 'boss':
      default:
        this.tone({ frequency: 140, endFrequency: 25, duration: 1.6, type: 'sawtooth', volume: 0.42 });
        this.tone({ frequency: 70, endFrequency: 30, duration: 1.4, type: 'square', volume: 0.24, delay: 0.3 });
        this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.1, 'triangle', 0.4, 0.3, 1.2);
    }
  }

  /**
   * The Nova game's own sounds, beside those of the fight: dust chimes up a scale the more of it
   * is caught in one go, a shot that just misses whistles by, one thrown back rings, a beam hums
   * as it takes aim and roars once it is lit.
   *
   * @param {GameEvent} event
   * @returns {boolean} whether the event was one of them
   */
  space(event) {
    switch (event.type) {
      case 'dust':
        this.tone({ frequency: DUST_SCALE[Math.min(event.run, DUST_SCALE.length) - 1], duration: 0.07, type: 'sine', volume: 0.1 });
        return true;
      case 'graze':
        this.tone({ frequency: 1700, endFrequency: 620, duration: 0.14, type: 'sine', volume: 0.14 });
        return true;
      case 'barrel':
        this.tone({ frequency: 240, endFrequency: 860, duration: 0.18, type: 'triangle', volume: 0.2 });
        this.tone({ frequency: 860, endFrequency: 300, duration: 0.2, type: 'triangle', volume: 0.14, delay: 0.18 });
        return true;
      case 'parry':
        this.tone({ frequency: NOTE.G6, duration: 0.16, type: 'triangle', volume: 0.3 });
        this.tone({ frequency: NOTE.G6 * 1.5, duration: 0.2, type: 'sine', volume: 0.16, delay: 0.03 });
        return true;
      case 'pod-blast':
        this.tone({ frequency: 130, endFrequency: 28, duration: 0.6, type: 'sawtooth', volume: 0.36 });
        this.tone({ frequency: 620, endFrequency: 70, duration: 0.24, type: 'square', volume: 0.14 });
        return true;
      case 'enemy-aim':
        this.tone(event.kind === 'dart'
          ? { frequency: 640, endFrequency: 1100, duration: 0.3, type: 'square', volume: 0.06 }
          : { frequency: 180, endFrequency: 760, duration: 0.95, type: 'sawtooth', volume: 0.09 });
        return true;
      case 'beam':
        this.tone({ frequency: 1300, endFrequency: 180, duration: 0.5, type: 'sawtooth', volume: 0.24 });
        this.tone({ frequency: 90, endFrequency: 60, duration: 0.55, type: 'square', volume: 0.2 });
        return true;
      case 'seeker-fire':
        this.tone({ frequency: 340, endFrequency: 960, duration: 0.16, type: 'sawtooth', volume: 0.06 });
        return true;
      case 'offer':
        this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5], 0.09, 'sine', 0.2, 0.15);
        return true;
      case 'module':
        this.arpeggio([NOTE.C5, NOTE.G5, NOTE.C6, NOTE.G6], 0.055, 'triangle', 0.36, 0.1);
        this.tone({ frequency: 110, endFrequency: 440, duration: 0.4, type: 'sawtooth', volume: 0.12 });
        return true;
      case 'shield-back':
        this.tone({ frequency: 330, endFrequency: 660, duration: 0.24, type: 'sine', volume: 0.24 });
        return true;
      case 'sector-start':
        this.tone({ frequency: 70, endFrequency: 210, duration: 0.7, type: 'sawtooth', volume: 0.14 });
        return true;
      default:
        return false;
    }
  }

  /**
   * A ring flown through: a chime, higher the longer the chain of rings flown dead center, and
   * a softer one for a ring flown through off its middle.
   *
   * @param {Extract<GameEvent, { type: 'ring' }>} event
   */
  ring(event) {
    if (event.grade === 'miss') {
      return;
    }

    if (event.grade === 'good') {
      this.tone({ frequency: NOTE.G5, duration: 0.12, type: 'sine', volume: 0.16 });
      return;
    }

    const lift = 2 ** (Math.min(event.chain - 1, 7) / 12);
    this.tone({ frequency: NOTE.C6 * lift, duration: 0.16, type: 'sine', volume: 0.24 });
    this.tone({ frequency: NOTE.G6 * lift, duration: 0.2, type: 'triangle', volume: 0.1, delay: 0.04 });

    if (event.air) {
      // A ring caught in the air rings twice.
      this.tone({ frequency: NOTE.C6 * lift * 2, duration: 0.22, type: 'sine', volume: 0.14, delay: 0.09 });
    }
  }

  /**
   * The Warp game's other sounds: boosts rush, crashes crunch, rivals go down with a boom, and
   * places are gained with a rising blip and lost with a falling one.
   *
   * @param {GameEvent} event
   * @returns {boolean} whether the event was one of the Warp game's
   */
  race(event) {
    switch (event.type) {
      case 'ring':
        this.ring(event);
        return true;
      case 'boost':
        if (event.by === 'slingshot') {
          this.tone({ frequency: 140, endFrequency: 1500, duration: 0.42, type: 'sawtooth', volume: 0.16 });
          this.tone({ frequency: NOTE.E6, duration: 0.18, type: 'triangle', volume: 0.16, delay: 0.3 });
        } else if (event.by === 'pad') {
          this.tone({ frequency: 220, endFrequency: 900, duration: 0.28, type: 'sawtooth', volume: 0.12 });
        } else if (event.by === 'drift') {
          this.tone({ frequency: 520, endFrequency: 1900, duration: 0.24, type: 'square', volume: 0.1 });
          this.tone({ frequency: NOTE.G6, duration: 0.14, type: 'triangle', volume: 0.14, delay: 0.16 });
        } else if (event.by === 'start') {
          this.tone({ frequency: 90, endFrequency: 1300, duration: 0.5, type: 'sawtooth', volume: 0.2 });
          this.arpeggio([NOTE.C6, NOTE.E6, NOTE.G6], 0.06, 'triangle', 0.2, 0, 0.3);
        }
        return true;
      case 'jump':
        if (event.pilot === undefined) {
          this.tone({ frequency: 260, endFrequency: 1040, duration: 0.3, type: 'sine', volume: 0.2 });
        }
        return true;
      case 'land':
        this.tone({ frequency: 150, endFrequency: 60, duration: 0.16, type: 'triangle', volume: 0.3 });
        return true;
      case 'gate':
        if (event.grade === 'perfect') {
          this.arpeggio([NOTE.G5, NOTE.C6, NOTE.G6], 0.045, 'triangle', 0.2);
        } else {
          this.tone({ frequency: NOTE.E5, duration: 0.07, type: 'sine', volume: 0.1 });
        }
        return true;
      case 'drift-ready':
        this.tone({ frequency: 1760, endFrequency: 2350, duration: 0.09, type: 'square', volume: 0.07 });
        return true;
      case 'flow':
        this.arpeggio([NOTE.E5, NOTE.G5, NOTE.C6].map((note) => note * 2 ** ((event.multiplier - 2) / 6)), 0.05, 'square', 0.1);
        return true;
      case 'mine-drop':
        this.arpeggio([330, 220], 0.09, 'square', 0.09);
        return true;
      case 'crash':
        if (event.pilot === undefined) {
          this.tone({ frequency: 180, endFrequency: 40, duration: 0.5, type: 'sawtooth', volume: 0.4 });
          this.tone({ frequency: 1200, endFrequency: 200, duration: 0.25, type: 'square', volume: 0.18, delay: 0.02 });
        } else {
          this.tone({ frequency: 140, endFrequency: 60, duration: 0.2, type: 'sawtooth', volume: 0.08 });
        }
        return true;
      case 'near-miss':
        this.tone({ frequency: 1500, endFrequency: 500, duration: 0.16, type: 'sine', volume: 0.12 });
        return true;
      case 'bump':
        this.tone({ frequency: 320, endFrequency: 120, duration: 0.12, type: 'square', volume: 0.16 });
        return true;
      case 'takedown':
        this.tone({ frequency: 160, endFrequency: 35, duration: 0.42, type: 'sawtooth', volume: 0.3 });
        this.tone({ frequency: 900, endFrequency: 150, duration: 0.2, type: 'square', volume: 0.14, delay: 0.02 });

        if (event.by === 'ram') {
          // Metal on metal.
          this.tone({ frequency: 260, endFrequency: 70, duration: 0.14, type: 'square', volume: 0.26 });
        }
        return true;
      case 'warp-system':
        if (event.system === 'shield') {
          // A field humming up round the craft.
          this.tone({ frequency: 180, endFrequency: 720, duration: 0.32, type: 'sine', volume: 0.2 });
          this.tone({ frequency: NOTE.E6, duration: 0.16, type: 'triangle', volume: 0.1, delay: 0.2 });
        } else {
          // The guns spinning up to overdrive.
          this.tone({ frequency: 300, endFrequency: 1400, duration: 0.22, type: 'square', volume: 0.08 });
          this.arpeggio([NOTE.G5, NOTE.G6], 0.04, 'square', 0.08, 0.18);
        }
        return true;
      case 'craft-ability':
        if (event.kind === 'stealth') {
          // A cloak: everything folds away downward, to a hush.
          this.tone({ frequency: 1320, endFrequency: 110, duration: 0.7, type: 'sine', volume: 0.16 });
          this.tone({ frequency: 660, endFrequency: 55, duration: 0.7, type: 'triangle', volume: 0.12 });
          return true;
        }

        // The warp drive: a deep swell that climbs and rings out.
        this.tone({ frequency: 55, endFrequency: 880, duration: 0.6, type: 'sawtooth', volume: 0.2 });
        this.tone({ frequency: 110, endFrequency: 1760, duration: 0.6, type: 'sine', volume: 0.12 });
        this.arpeggio([NOTE.C6, NOTE.G6, NOTE.C6 * 2], 0.07, 'triangle', 0.14, 0.42);
        return true;
      case 'radio':
        if (event.hostile) {
          // The Landlord jamming his way onto the channel: a low, rough buzz.
          this.tone({ frequency: 92, endFrequency: 70, duration: 0.24, type: 'sawtooth', volume: 0.09 });
          this.tone({ frequency: 138, duration: 0.12, type: 'square', volume: 0.05, delay: 0.08 });
        } else {
          // A friendly channel opening: two soft clicks of a radio.
          this.arpeggio([1480, 1180], 0.03, 'square', 0.035);
        }
        return true;
      case 'story-complete':
        // A fragment of the signal decoded: a radio chirp, then a chime.
        this.arpeggio([1320, 990, 1320], 0.035, 'square', 0.06);
        this.arpeggio([NOTE.E5, NOTE.G5, NOTE.E6], 0.08, 'triangle', 0.2, 0.15);
        return true;
      case 'nitro':
        // The tank lets go: a rush up, over a thump.
        this.tone({ frequency: 70, endFrequency: 1900, duration: 0.55, type: 'sawtooth', volume: 0.2 });
        this.tone({ frequency: 60, endFrequency: 34, duration: 0.3, type: 'square', volume: 0.24 });
        this.tone({ frequency: NOTE.G6, duration: 0.2, type: 'triangle', volume: 0.12, delay: 0.38 });
        return true;
      case 'redline':
        // Hotter each step: the same rush, a step higher.
        this.tone({ frequency: 90 + event.level * 25, endFrequency: 2100 + event.level * 300, duration: 0.5, type: 'sawtooth', volume: 0.2 });
        this.arpeggio([NOTE.C6, NOTE.E6, NOTE.G6].map((note) => note * 2 ** ((event.level - 1) / 6)), 0.045, 'square', 0.1);
        return true;
      case 'roll':
        this.tone({ frequency: 320, endFrequency: 900, duration: 0.18, type: 'sine', volume: 0.14 });
        this.tone({ frequency: 900, endFrequency: 260, duration: 0.24, type: 'sine', volume: 0.1, delay: 0.16 });
        return true;
      case 'hunted':
        // Somebody's lock: two dull pips, not to be mistaken for the player's own.
        this.arpeggio([620, 620], 0.12, 'square', 0.06);
        return true;
      case 'hostile-launch':
        this.arpeggio([980, 740, 980, 740], 0.1, 'square', 0.1);
        return true;
      case 'dodge':
        if (event.points > 0) {
          this.tone({ frequency: 1500, endFrequency: 420, duration: 0.2, type: 'sine', volume: 0.14 });
          this.arpeggio([NOTE.G5, NOTE.E6], 0.05, 'triangle', 0.16, 0.06);
        }
        return true;
      case 'hull-hit':
        this.tone({ frequency: event.by === 'rocket' ? 170 : 240, endFrequency: 45, duration: 0.32, type: 'sawtooth', volume: 0.3 });
        this.tone({ frequency: 520, endFrequency: 130, duration: 0.12, type: 'square', volume: 0.16 });
        return true;
      case 'wreck':
        this.tone({ frequency: 120, endFrequency: 22, duration: 0.9, type: 'sawtooth', volume: 0.42 });
        this.tone({ frequency: 520, endFrequency: 45, duration: 0.7, type: 'square', volume: 0.2, delay: 0.06 });
        return true;
      case 'trap':
        this.arpeggio([520, 390, 260], 0.05, 'square', 0.08);
        return true;
      case 'turret-fire':
        this.tone({ frequency: 1250, endFrequency: 210, duration: 0.2, type: 'sawtooth', volume: 0.1 });
        return true;
      case 'strike-miss':
        this.tone({ frequency: 420, endFrequency: 110, duration: 0.14, type: 'triangle', volume: 0.12 });
        return true;
      case 'deflect':
        this.tone({ frequency: 700, endFrequency: 2400, duration: 0.14, type: 'square', volume: 0.12 });
        this.tone({ frequency: NOTE.G6, duration: 0.14, type: 'triangle', volume: 0.14, delay: 0.06 });
        return true;
      case 'turret-down':
        this.tone({ frequency: 190, endFrequency: 38, duration: 0.4, type: 'sawtooth', volume: 0.24 });
        return true;
      case 'vent':
        if (event.grade === 'perfect') {
          // The core goes: a drop into a long, low roar, and a fanfare out of it.
          this.tone({ frequency: 880, endFrequency: 30, duration: 1.1, type: 'sawtooth', volume: 0.34 });
          this.tone({ frequency: 70, endFrequency: 26, duration: 1.2, type: 'square', volume: 0.26, delay: 0.08 });
          this.arpeggio([NOTE.C5, NOTE.G5, NOTE.C6, NOTE.E6], 0.09, 'triangle', 0.24, 0.3);
        }
        return true;
      case 'hyper':
        this.tone({ frequency: 48, endFrequency: 1500, duration: 0.7, type: 'sawtooth', volume: 0.22 });
        this.tone({ frequency: 220, endFrequency: 3000, duration: 0.6, type: 'sine', volume: 0.16 });
        return true;
      case 'hyper-exit':
        this.tone({ frequency: 1500, endFrequency: 70, duration: 0.42, type: 'sawtooth', volume: 0.2 });
        return true;
      case 'chip':
        // Each of a run a step higher than the last.
        this.tone({ frequency: NOTE.C6 * 2 ** ((event.whole ? 6 : event.run) / 12), duration: 0.05, type: 'triangle', volume: 0.12 });

        if (event.whole) {
          this.arpeggio([NOTE.G6, NOTE.C6 * 2], 0.05, 'triangle', 0.18, 0.05);
        }
        return true;
      case 'gun-fire':
        // Several a second: short and quiet.
        this.tone({ frequency: 760, endFrequency: 240, duration: 0.045, type: 'square', volume: 0.05 });
        return true;
      case 'rocket-launch':
        this.tone({ frequency: 260, endFrequency: 1300, duration: 0.34, type: 'sawtooth', volume: 0.16 });
        this.tone({ frequency: NOTE.E6, duration: 0.08, type: 'square', volume: 0.08 });
        return true;
      case 'explosion':
        this.tone({ frequency: 130, endFrequency: 28, duration: 0.6, type: 'sawtooth', volume: 0.38 });
        this.tone({ frequency: 700, endFrequency: 70, duration: 0.3, type: 'square', volume: 0.2, delay: 0.01 });
        return true;
      case 'ammo':
        this.arpeggio(event.kind === 'rocket' ? [NOTE.C6, NOTE.G6] : event.kind === 'repair' ? [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6] : [NOTE.E6, NOTE.G6, NOTE.C6 * 2], 0.05, 'triangle', 0.16);
        return true;
      case 'shield-hit':
        this.tone({ frequency: 1100, endFrequency: 260, duration: 0.3, type: 'sine', volume: 0.24 });
        this.tone({ frequency: 200, endFrequency: 90, duration: 0.14, type: 'triangle', volume: 0.2 });
        return true;
      case 'smash':
        this.tone({ frequency: 420, endFrequency: 90, duration: 0.16, type: 'sawtooth', volume: 0.18 });
        return true;
      case 'overtake':
        this.arpeggio([NOTE.E6, NOTE.G6], 0.06, 'triangle', 0.2);
        return true;
      case 'overtaken':
        this.tone({ frequency: NOTE.G5, endFrequency: NOTE.E5, duration: 0.18, type: 'triangle', volume: 0.14 });
        return true;
      case 'slipstream':
        this.tone({ frequency: 280, endFrequency: 520, duration: 0.3, type: 'sine', volume: 0.06 });
        return true;
      case 'lightning':
        this.tone({ frequency: 1900, endFrequency: 50, duration: 0.32, type: 'sawtooth', volume: 0.3 });
        this.tone({ frequency: 60, endFrequency: 38, duration: 0.5, type: 'square', volume: 0.22, delay: 0.05 });
        return true;
      case 'shockwave':
        this.tone({ frequency: 90, endFrequency: 40, duration: 0.6, type: 'sawtooth', volume: 0.3 });
        return true;
      case 'final-stretch':
        this.arpeggio([NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6], 0.09, 'square', 0.14);
        return true;
      case 'race-finish':
        if (event.qualified) {
          this.arpeggio(event.place === 1 ? [NOTE.C5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6] : [NOTE.C5, NOTE.G5, NOTE.C6], 0.08, 'triangle', 0.4, 0.2);
        }
        return true;
      default:
        return false;
    }
  }

  /**
   * The Abyss game's sounds. Its hordes go down by the dozen, so whatever happens all the time
   * is short and quiet, and rests between one time and the next.
   *
   * @param {GameEvent} event
   */
  descent(event) {
    const now = /** @type {AudioContext} */ (this.context).currentTime;
    /** @param {string} name @param {number} seconds */
    const rested = (name, seconds) => {
      if ((this.resting.get(name) ?? -1) > now) {
        return false;
      }
      this.resting.set(name, now + seconds);
      return true;
    };

    switch (event.type) {
      case 'glint':
        if (rested('glint', 0.045)) {
          this.tone({ frequency: DUST_SCALE[Math.min(event.run, DUST_SCALE.length) - 1], duration: 0.06, type: 'sine', volume: 0.09 });
        }
        break;
      case 'foe-down':
        if (event.kind === 'collector') {
          this.tone({ frequency: 130, endFrequency: 22, duration: 1.8, type: 'sawtooth', volume: 0.44 });
          this.tone({ frequency: 66, endFrequency: 28, duration: 1.6, type: 'square', volume: 0.24, delay: 0.3 });
          this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.1, 'triangle', 0.36, 0.3, 1.2);
        } else if (event.elite) {
          this.tone({ frequency: 180, endFrequency: 32, duration: 0.6, type: 'sawtooth', volume: 0.36 });
          this.tone({ frequency: 700, endFrequency: 90, duration: 0.25, type: 'square', volume: 0.14 });
        } else if (rested('down', 0.05)) {
          // Off they go: up, and a little higher or lower by whoever it was, so that a crowd does not drone.
          this.tone({ frequency: 210 + ((event.x * 7) % 90), endFrequency: 520 + ((event.x * 7) % 90) * 2, duration: 0.09, type: 'triangle', volume: 0.14 });
        }
        break;
      case 'foe-arrive':
        this.tone({ frequency: 110, endFrequency: 82, duration: 0.5, type: 'sawtooth', volume: 0.3 });
        this.tone({ frequency: 110, endFrequency: 82, duration: 0.6, type: 'sawtooth', volume: 0.3, delay: 0.55 });
        break;
      case 'surge':
        this.tone({ frequency: 90, endFrequency: 240, duration: 0.8, type: 'sawtooth', volume: 0.2 });
        break;
      case 'foe-shot':
        if (rested('shot', 0.12)) {
          this.tone({ frequency: 420, endFrequency: 190, duration: 0.12, type: 'square', volume: 0.05 });
        }
        break;
      case 'omen':
        if (rested('omen', 0.3)) {
          this.tone({ frequency: 980, endFrequency: 260, duration: 0.7, type: 'sine', volume: 0.12 });
        }
        break;
      case 'omen-burst':
        if (rested('burst', 0.08)) {
          this.tone({ frequency: 150, endFrequency: 34, duration: 0.34, type: 'sawtooth', volume: 0.28 });
        }
        break;
      case 'boss-act':
        this.tone(event.act === 'drag'
          ? { frequency: 60, endFrequency: 420, duration: 1, type: 'sawtooth', volume: 0.2 }
          : { frequency: 210, endFrequency: 90, duration: 0.3, type: 'square', volume: 0.16 });
        break;
      case 'foe-rage':
        this.tone({ frequency: 70, endFrequency: 190, duration: 0.9, type: 'sawtooth', volume: 0.36 });
        this.tone({ frequency: 74, endFrequency: 200, duration: 0.9, type: 'square', volume: 0.18 });
        break;
      case 'hero-hit':
        this.tone({ frequency: 260, endFrequency: 60, duration: 0.24, type: 'sawtooth', volume: 0.34 });
        break;
      case 'hero-block':
        this.tone({ frequency: NOTE.G5, endFrequency: NOTE.C5, duration: 0.2, type: 'triangle', volume: 0.32 });
        break;
      case 'hero-shield':
        this.tone({ frequency: NOTE.C5, endFrequency: NOTE.G5, duration: 0.16, type: 'sine', volume: 0.16 });
        break;
      case 'hero-heal':
        if (event.amount > 5) {
          this.arpeggio([NOTE.E5, NOTE.G5, NOTE.C6], 0.05, 'sine', 0.24, 0.06);
        }
        break;
      case 'hero-rise':
        this.arpeggio([NOTE.C5, NOTE.G5, NOTE.C6, NOTE.G6], 0.09, 'square', 0.2, 0.2);
        break;
      case 'arm':
        if (event.arm === 'arc') {
          this.tone({ frequency: 1500, endFrequency: 130, duration: 0.14, type: 'sawtooth', volume: 0.1 });
        } else if (event.arm === 'frost') {
          this.tone({ frequency: 1900, endFrequency: 420, duration: 0.36, type: 'triangle', volume: 0.13 });
        } else if (rested('arm', 0.09)) {
          this.tone({ frequency: 880, endFrequency: 520, duration: 0.05, type: 'triangle', volume: 0.07 });
        }
        break;
      case 'disc-bounce':
        if (rested('disc', 0.08)) {
          this.tone({ frequency: 1250, endFrequency: 900, duration: 0.05, type: 'square', volume: 0.04 });
        }
        break;
      case 'friend-act':
        if (rested('friend', 0.16)) {
          this.tone(event.species === 'emberling' || event.species === 'wardstone'
            ? { frequency: 170, endFrequency: 44, duration: 0.26, type: 'sawtooth', volume: 0.16 }
            : { frequency: 620, endFrequency: 940, duration: 0.07, type: 'triangle', volume: 0.08 });
        }
        break;
      case 'level':
        this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6], 0.055, 'triangle', 0.34, 0.14);
        break;
      case 'card':
        if (event.level > 5) {
          this.arpeggio([NOTE.C5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.07, 'square', 0.2, 0.3);
          this.tone({ frequency: 65, endFrequency: 130, duration: 0.8, type: 'sawtooth', volume: 0.26 });
        } else {
          this.tone({ frequency: NOTE.C5, endFrequency: NOTE.C6, duration: 0.14, type: 'triangle', volume: 0.3 });
        }
        break;
      case 'find-spawn':
        if (event.kind === 'soul' || event.kind === 'chest') {
          this.arpeggio([NOTE.G5, NOTE.E6], 0.09, 'sine', 0.24, 0.2);
        }
        break;
      case 'find':
        this.tone({ frequency: NOTE.E5, endFrequency: NOTE.E6, duration: 0.12, type: 'triangle', volume: 0.26 });
        break;
      case 'bomb':
        this.tone({ frequency: 170, endFrequency: 24, duration: 1, type: 'sawtooth', volume: 0.42 });
        this.tone({ frequency: 800, endFrequency: 60, duration: 0.3, type: 'square', volume: 0.16 });
        break;
      case 'friend-join':
        this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.E5, NOTE.C6], 0.08, 'triangle', 0.36, 0.14);
        break;
      case 'friend-evolve':
        this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.07, 'square', 0.18, 0.24);
        break;
      case 'relic':
        this.arpeggio([NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.1, 'sine', 0.34, 0.4, 0.05);
        break;
      case 'cabinet':
        this.arpeggio([NOTE.C6, NOTE.C5, NOTE.G5, NOTE.C6], 0.06, 'square', 0.16, 0.05);
        break;
      case 'disco':
        // The needle comes down, and off it goes.
        this.tone({ frequency: 240, endFrequency: 1500, duration: 0.22, type: 'sawtooth', volume: 0.12 });
        this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.G5, NOTE.C6, NOTE.E6], 0.09, 'square', 0.16, 0.4, 0.2);
        break;
      case 'disco-end':
        this.tone({ frequency: 620, endFrequency: 60, duration: 0.7, type: 'sawtooth', volume: 0.12 });
        break;
      case 'cake':
        // The first line of the song everybody knows, long in the public domain.
        [NOTE.G5, NOTE.G5, 880, NOTE.G5, NOTE.C6, 987.77].forEach((frequency, index) => {
          this.tone({ frequency, duration: 0.16, type: 'triangle', volume: 0.3, delay: [0, 0.14, 0.24, 0.44, 0.64, 0.84][index] });
        });
        break;
      case 'cake-end':
        this.tone({ frequency: 138, endFrequency: 58, duration: 0.32, type: 'sawtooth', volume: 0.2 });
        break;
      case 'hatch-open':
        this.tone({ frequency: 60, endFrequency: 150, duration: 1, type: 'sawtooth', volume: 0.24 });
        this.arpeggio([NOTE.G5, NOTE.C6, NOTE.G6], 0.14, 'triangle', 0.3, 0.3, 0.3);
        break;
      case 'floor-clear':
        this.tone({ frequency: 620, endFrequency: 70, duration: 0.8, type: 'sine', volume: 0.3 });
        break;
      default:
        break;
    }
  }

  /** The finisher landing: a low crack and a falling whine. */
  crunch() {
    this.tone({ frequency: 110, endFrequency: 28, duration: 0.4, type: 'sawtooth', volume: 0.5 });
    this.tone({ frequency: 1600, endFrequency: 180, duration: 0.22, type: 'square', volume: 0.22, delay: 0.03 });
  }

  /**
   * Each super has a sound of its own: a fireball's roar, a zigzag's zaps, a phantom's eerie
   * fade and thunder's crack and rumble.
   *
   * @param {SuperKind} kind
   */
  superShot(kind) {
    switch (kind) {
      case 'fireball':
        this.tone({ frequency: 820, endFrequency: 110, duration: 0.36, type: 'sawtooth', volume: 0.22 });
        this.tone({ frequency: 80, endFrequency: 50, duration: 0.32, type: 'square', volume: 0.2 });
        break;
      case 'zigzag':
        this.arpeggio([1200, 600, 1200, 600], 0.04, 'square', 0.13);
        break;
      case 'phantom':
        this.tone({ frequency: 900, endFrequency: 300, duration: 0.5, type: 'sine', volume: 0.24 });
        this.tone({ frequency: 453, endFrequency: 150, duration: 0.5, type: 'sine', volume: 0.12 });
        break;
      case 'thunder':
      default:
        this.tone({ frequency: 1600, endFrequency: 60, duration: 0.28, type: 'sawtooth', volume: 0.24 });
        this.tone({ frequency: 55, endFrequency: 40, duration: 0.42, type: 'square', volume: 0.22, delay: 0.04 });
        break;
    }
  }

  /** @returns {boolean} whether sound can play */
  ensureContext() {
    const context = this.audio.acquire();

    if (!context) {
      return false;
    }

    if (!this.master) {
      this.context = context;
      this.master = context.createGain();
      this.master.gain.value = MASTER_VOLUME;
      this.master.connect(context.destination);
    }

    return true;
  }

  /**
   * A coin dropped into the cabinet: two bright clinks as it falls, then the thud of the coin box.
   */
  coin() {
    this.tone({ frequency: 2960, endFrequency: 2800, duration: 0.05, type: 'sine', volume: 0.22 });
    this.tone({ frequency: 4435, duration: 0.04, type: 'sine', volume: 0.1 });
    this.tone({ frequency: 2350, endFrequency: 2250, duration: 0.05, type: 'sine', volume: 0.16, delay: 0.06 });
    this.tone({ frequency: 190, endFrequency: 95, duration: 0.07, type: 'triangle', volume: 0.3, delay: 0.12 });
  }

  /**
   * @param {GameEvent} event
   * @param {boolean} [jokes] the fun extras: a match then starts with a coin, as at an arcade
   */
  play(event, jokes = false) {
    switch (event.type) {
      case 'match-start':
        if (jokes) {
          this.coin();
        }

        this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6], 0.07, 'triangle', 0.45, 0, jokes ? COIN_SECONDS : 0);
        break;
      case 'countdown':
        // Three short ticks, then a longer one on "1" that leads into the serve.
        this.tone({ frequency: event.value === 1 ? NOTE.C6 : NOTE.G5, duration: event.value === 1 ? 0.2 : 0.08, type: 'square', volume: 0.22 });
        break;
      case 'serve':
        this.tone({ frequency: 320, endFrequency: 760, duration: 0.14, type: 'sine', volume: 0.35 });
        break;
      case 'pickup-spawn':
        this.tone({ frequency: NOTE.E6, endFrequency: NOTE.G6, duration: 0.12, type: 'sine', volume: 0.18 });
        break;
      case 'pickup':
        if (event.side === 'player') {
          this.arpeggio([NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.045, 'triangle', 0.36);
        } else {
          this.tone({ frequency: NOTE.G5, endFrequency: NOTE.E4, duration: 0.25, type: 'triangle', volume: 0.28 });
        }
        break;
      case 'match-point':
        this.arpeggio([NOTE.E5, NOTE.E5, NOTE.G5], 0.11, 'sawtooth', 0.3, 0.15);
        break;
      case 'life-lost':
        this.tone({ frequency: 200, endFrequency: 60, duration: 0.5, type: 'sawtooth', volume: 0.3 });
        break;
      case 'hazard-warn':
        // A drip's plink, a beam charging up, or the chirp of a dial-up connection before lag.
        if (event.kind === 'drip') {
          this.tone({ frequency: 1500, endFrequency: 1100, duration: 0.08, type: 'sine', volume: 0.2 });
        } else if (event.kind === 'beam') {
          this.tone({ frequency: 160, endFrequency: 900, duration: 0.9, type: 'sawtooth', volume: 0.12 });
        } else {
          this.arpeggio([NOTE.C6, NOTE.G6, NOTE.C6, NOTE.G6], 0.06, 'square', 0.12);
        }
        break;
      case 'hazard-hit':
        if (event.kind === 'lag') {
          this.tone({ frequency: 95, duration: 0.3, type: 'square', volume: 0.22 });
        } else if (event.kind === 'beam') {
          this.tone({ frequency: 1200, endFrequency: 140, duration: 0.24, type: 'sawtooth', volume: 0.3 });
        } else {
          this.tone({ frequency: 420, endFrequency: 90, duration: 0.2, type: 'triangle', volume: 0.3 });
        }
        break;
      case 'paddle-hit': {
        // Pitch climbs with the rally, so a long exchange audibly builds tension.
        const base = event.side === 'player' ? 520 : 390;
        const pitch = base * Math.min(2, 1 + event.rally * 0.035);
        this.tone({ frequency: pitch, duration: 0.09, type: 'square', volume: 0.3 });
        this.tone({ frequency: pitch * 2, duration: 0.05, type: 'sine', volume: 0.16 });

        // A Multiball ball's returns do not count toward the rally, so they earn no chime.
        if (event.rally % 5 === 0 && !event.extra) {
          this.arpeggio([NOTE.C6, NOTE.E6, NOTE.G6], 0.05, 'sine', 0.22, 0.04);
        }

        if (event.super) {
          this.superShot(event.super);
        } else if (event.saved) {
          // A super answered: a clang that shuts it down.
          this.tone({ frequency: 180, endFrequency: 320, duration: 0.12, type: 'square', volume: 0.2 });
          this.tone({ frequency: NOTE.E6, duration: 0.1, type: 'triangle', volume: 0.2, delay: 0.03 });
        }
        break;
      }
      case 'super-ready':
        // A meter fills: a rising sparkle for the player, a darker warning for the other side.
        if (event.side === 'player') {
          this.arpeggio([NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C6 * 2], 0.05, 'triangle', 0.3, 0.04);
        } else {
          this.arpeggio([NOTE.G4, NOTE.C5, NOTE.E5], 0.06, 'sawtooth', 0.14, 0.04);
        }
        break;
      case 'super-swerve':
        this.tone({ frequency: 1800, endFrequency: 900, duration: 0.06, type: 'square', volume: 0.12 });
        break;
      case 'paddle-graze':
        // A dull knock off the paddle's edge, lower and shorter than a proper hit.
        this.tone({ frequency: 180, endFrequency: 120, duration: 0.07, type: 'triangle', volume: 0.26 });
        break;
      case 'wall-bounce':
        this.tone({ frequency: 1000, endFrequency: 760, duration: 0.05, type: 'sine', volume: 0.16 });
        break;
      case 'point':
        if (event.scorer === 'player') {
          this.arpeggio([NOTE.E5, NOTE.G5, NOTE.C6], 0.08, 'triangle', 0.42);
        } else {
          this.tone({ frequency: 420, endFrequency: 130, duration: 0.42, type: 'sawtooth', volume: 0.26 });
        }
        break;
      case 'game-over':
        if (event.winner === 'player') {
          this.arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.1, 'triangle', 0.45, 0.3);
        } else {
          this.arpeggio([NOTE.G4, NOTE.E4, NOTE.C4], 0.2, 'sawtooth', 0.3, 0.25);
        }
        break;
      case 'brick-hit':
        if (event.kind === 'steel') {
          // Steel rings; a tough brick only knocks.
          this.tone({ frequency: 1760, endFrequency: 1560, duration: 0.09, type: 'triangle', volume: 0.16 });
          this.tone({ frequency: 2640, duration: 0.05, type: 'sine', volume: 0.07 });
        } else {
          this.tone({ frequency: 300, endFrequency: 220, duration: 0.07, type: 'square', volume: 0.2 });
        }
        break;
      case 'brick-break':
        // A bomb is heard as its blast.
        if (event.kind !== 'bomb') {
          this.tone({ frequency: comboNote(event.combo), duration: 0.08, type: 'triangle', volume: 0.3 });
          this.tone({ frequency: comboNote(event.combo) * 2, duration: 0.04, type: 'sine', volume: 0.1 });
        }
        break;
      case 'blast':
        this.tone({ frequency: 120, endFrequency: 30, duration: 0.42, type: 'sawtooth', volume: 0.42 });
        this.tone({ frequency: 620, endFrequency: 70, duration: 0.2, type: 'square', volume: 0.2, delay: 0.01 });
        break;
      case 'strike':
        // The super lands: thunder cracks down, a zigzag rips across.
        if (event.kind === 'thunder') {
          this.tone({ frequency: 1900, endFrequency: 50, duration: 0.32, type: 'sawtooth', volume: 0.3 });
          this.tone({ frequency: 60, endFrequency: 38, duration: 0.5, type: 'square', volume: 0.22, delay: 0.05 });
        } else {
          this.arpeggio([1400, 900, 1300, 800, 1200, 700], 0.035, 'square', 0.16);
        }
        break;
      case 'drop':
        this.arpeggio([NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.045, 'triangle', 0.36);
        break;
      case 'bolt-fire':
        this.tone({ frequency: 2200, endFrequency: 700, duration: 0.07, type: 'square', volume: 0.07 });
        break;
      case 'shield-save':
        this.tone({ frequency: 260, endFrequency: 780, duration: 0.18, type: 'sine', volume: 0.32 });
        this.tone({ frequency: NOTE.G6, duration: 0.12, type: 'triangle', volume: 0.14, delay: 0.08 });
        break;
      case 'level-clear':
        this.arpeggio([NOTE.C5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.08, 'triangle', 0.4, 0.2);
        break;
      case 'ship-fire':
        // Five times a second for minutes on end: soft and short, felt more than heard.
        this.tone({ frequency: 1500, endFrequency: 900, duration: 0.045, type: 'triangle', volume: 0.05 });
        break;
      case 'enemy-hit':
        this.tone({ frequency: 880, endFrequency: 700, duration: 0.03, type: 'square', volume: 0.06 });
        break;
      case 'enemy-fire':
        this.tone({ frequency: 520, endFrequency: 340, duration: 0.07, type: 'sine', volume: 0.08 });
        break;
      case 'enemy-down':
        this.enemyDown(event.kind);
        break;
      case 'enemy-arrive':
        // An alarm, four times.
        this.arpeggio([880, 660, 880, 660], 0.16, 'square', 0.16);
        break;
      case 'boss-rage':
        this.tone({ frequency: 90, endFrequency: 45, duration: 0.6, type: 'sawtooth', volume: 0.3 });
        break;
      case 'ship-hit':
        this.tone({ frequency: 180, endFrequency: 40, duration: 0.5, type: 'sawtooth', volume: 0.4 });
        this.tone({ frequency: 1200, endFrequency: 200, duration: 0.25, type: 'square', volume: 0.18, delay: 0.02 });
        break;
      case 'loot':
        this.arpeggio([NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.045, 'triangle', 0.36);
        break;
      case 'super-fire':
        this.superShot(event.kind);
        break;
      case 'chain':
        this.tone({ frequency: 1900, endFrequency: 50, duration: 0.32, type: 'sawtooth', volume: 0.3 });
        this.tone({ frequency: 60, endFrequency: 38, duration: 0.5, type: 'square', volume: 0.22, delay: 0.05 });
        break;
      case 'sector-clear':
        this.arpeggio([NOTE.C5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.08, 'triangle', 0.4, 0.2);
        break;
      case 'paused':
        this.tone({ frequency: 520, endFrequency: 360, duration: 0.09, type: 'sine', volume: 0.22 });
        break;
      case 'resumed':
        this.tone({ frequency: 360, endFrequency: 620, duration: 0.09, type: 'sine', volume: 0.22 });
        break;
      default:
        if (!this.space(event) && !this.race(event)) {
          this.descent(event);
        }
        break;
    }
  }

  /**
   * @param {number[]} notes
   * @param {number} step seconds between notes
   * @param {OscillatorType} type
   * @param {number} volume
   * @param {number} [tail] extra ring time per note
   * @param {number} [delay] seconds before the first note
   */
  arpeggio(notes, step, type, volume, tail = 0, delay = 0) {
    notes.forEach((frequency, index) => {
      this.tone({ frequency, duration: step + tail, type, volume, delay: delay + index * step });
    });
  }

  /** @param {Tone} tone */
  tone({ frequency, endFrequency = frequency, duration, type, volume, delay = 0 }) {
    const context = /** @type {AudioContext} */ (this.context);
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);

    if (endFrequency !== frequency) {
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    }

    // A fast attack and an exponential decay keep every sound short and click-free. The gain
    // starts silent, since a new gain node passes full level until its first scheduled value.
    envelope.gain.value = 0.0001;
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(envelope);
    envelope.connect(/** @type {GainNode} */ (this.master));
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }
}
