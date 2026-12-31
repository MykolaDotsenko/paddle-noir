import { filterOf, gainOf, roomOf, sideOf, sourceOf } from './audio-nodes.js';
import { soundFor } from './instruments.js';
import { ofChord, readDrum, readLine } from './songs.js';

/**
 * Plays the songs. Everything is written a little ahead into the audio clock, so the beat holds even
 * while a frame takes long. The drive is heard in it: the slower the car, the duller the band, as if
 * it played behind a door; a bump shuts the door for a moment, and overtakes ring along in the key.
 *
 * @import { Bank } from './bakery.js'
 * @import { DrumName, Note, PartName, Section, Song } from './songs.js'
 */

const STEPS = 16;
/** How far ahead it writes, in seconds. Loading a stage may hold the page up for about that long. */
export const AHEAD = 1.4;
const FADE = 0.25;
/** @type {Readonly<Record<DrumName, { gain: number, right: number }>>} */
const DRUMS = Object.freeze({
  kick: { gain: 0.62, right: 0 }, thud: { gain: 0.6, right: 0 }, snare: { gain: 0.46, right: 0 }, crack: { gain: 0.5, right: 0 },
  clap: { gain: 0.34, right: 0 }, hat: { gain: 0.24, right: 0.18 }, open: { gain: 0.24, right: -0.16 },
});
const MARKS = Object.freeze({ cymbal: 0.42, boom: 0.5, riser: 0.3 });
/** How much of each part goes to the hall and to the echo. @type {Readonly<Record<PartName, readonly [hall: number, echo: number]>>} */
const AWAY = Object.freeze({ bass: [0, 0], guitar: [0.05, 0], chords: [0.22, 0], figure: [0.16, 0.3], tune: [0.24, 0.26] });

/** @param {number} open 0 to 1 @returns {number} where the filter's edge is, in Hz */
const edge = (open) => 340 * 53 ** Math.min(1, Math.max(0, open));

/** @param {Song} song @returns {string[]} the sounds it takes */
export function kitOf(song) {
  /** @type {Set<string>} */
  const names = new Set();

  for (const section of song.sections) {
    Object.keys(section.drums ?? {}).forEach((drum) => names.add(drum));

    if (section.begins) {
      names.add(section.begins);
    }

    if (section.rises) {
      names.add('riser');
    }

    for (let bar = 0; bar < section.bars; bar += 1) {
      for (const { tone, note } of notesOf(song, section, bar)) {
        names.add(soundFor(tone, note).name);
      }
    }
  }

  return [...names];
}

/** @type {Map<string, ReturnType<typeof readLine>>} */
const read = new Map();

/** @param {string} line */
function lineOf(line) {
  const known = read.get(line) ?? readLine(line);
  read.set(line, known);
  return known;
}

/**
 * @param {Song} song
 * @param {Section} section
 * @param {number} bar of the section
 * @returns {{ part: PartName, tone: import('./instruments.js').ToneName, note: number, step: number, long: number }[]} what is played in it
 */
export function notesOf(song, section, bar) {
  const chord = song.chords[bar % song.chords.length];

  return Object.entries(section.lines ?? {}).flatMap(([name, line]) => {
    const part = /** @type {PartName} */ (name);
    const { tone, held, octave } = /** @type {NonNullable<Song['parts'][PartName]>} */ (song.parts[part]);
    const { steps, notes } = lineOf(song.lines[line]);
    const from = (bar * STEPS) % steps;
    const base = song.key + octave * 12;

    return notes.filter(({ step }) => step >= from && step < from + STEPS).flatMap(({ step, note, long }) => {
      const heights = {
        bass: [chord[0] + note], guitar: [chord[0] + note], chords: chord, figure: [ofChord(chord, note)], tune: [note],
      }[part];
      return heights.map((height) => ({ part, tone: held && long > 1 ? held : tone, note: base + height, step: step - from, long }));
    });
  });
}

export class Band {
  /**
   * @param {BaseAudioContext} context
   * @param {AudioNode} out
   * @param {Bank} bank
   */
  constructor(context, out, bank) {
    this.context = context;
    this.bank = bank;
    /** The door between the band and the street. */
    this.door = filterOf(context, 'lowpass', edge(1), 0.4);
    this.door.connect(out);
    this.hall = roomOf(context, bank.get('hall'));
    this.hall.connect(this.door);
    this.echo = context.createDelay(1);
    const back = gainOf(context, 0.38);
    const soft = filterOf(context, 'bandpass', 1700, 0.35);
    this.echo.connect(soft).connect(back).connect(this.echo);
    soft.connect(this.door);
    soft.connect(this.hall);
    /** @type {Song | null} */
    this.song = null;
    /** @type {GainNode | null} everything of the song that plays; the next one gets its own */
    this.desk = null;
    this.energy = 1;
    this.shut = 0;
    this.rung = 0;
    this.at = { section: 0, bar: 0, step: 0, time: 0 };
  }

  /** How long a step takes. */
  get beat() {
    return this.song ? 15 / this.song.bpm : 0;
  }

  /** @param {Song} song whose kit is in the bank @param {number} [time] when it begins */
  play(song, time = this.context.currentTime + 0.08) {
    const { context } = this;
    this.song = song;
    this.at = { section: 0, bar: 0, step: 0, time };
    this.echo.delayTime.setValueAtTime(this.beat * 3, time);
    this.desk = gainOf(context, song.gain);
    this.desk.connect(this.door);
    /** The drums go by the filter that opens towards a drop, and the kick pushes the others down. */
    this.swell = filterOf(context, 'lowpass', edge(1), 0.8);
    this.duck = gainOf(context);
    this.duck.connect(this.swell).connect(this.desk);
    this.drums = gainOf(context);
    this.drums.connect(this.desk);
    const air = gainOf(context, 0.09);
    this.drums.connect(air).connect(this.hall);
    /** @type {Partial<Record<PartName, GainNode>>} */
    this.parts = {};

    for (const [name, part] of Object.entries(song.parts)) {
      const gain = gainOf(context, part.gain);
      const [hall, echo] = AWAY[/** @type {PartName} */ (name)];
      gain.connect(this.duck);

      for (const [much, way] of /** @type {[number, AudioNode][]} */ ([[hall, this.hall], [echo, this.echo]])) {
        if (much > 0) {
          gain.connect(gainOf(context, much)).connect(way);
        }
      }

      this.parts[/** @type {PartName} */ (name)] = gain;
    }
  }

  stop() {
    const { desk, parts, drums } = this;

    if (!desk) {
      return;
    }

    // What is already written plays on unheard; the ways to the hall are shut too.
    for (const node of [desk, ...Object.values(parts ?? {}), ...(drums ? [drums] : [])]) {
      node.gain.setTargetAtTime(0, this.context.currentTime, FADE / 4);
    }

    this.desk = null;
    this.song = null;
  }

  /**
   * Writes on until `AHEAD` of now.
   *
   * @param {() => Song | null} next asked when a song has ended; null to play it again
   */
  schedule(next) {
    const now = this.context.currentTime;

    // Held up for longer than was written: it goes on from now, and does not hurry after itself.
    if (this.song && this.at.time < now) {
      this.at.time = now + 0.03;
    }

    while (this.song && this.at.time < now + AHEAD) {
      const { song, at } = this;
      const section = song.sections[at.section];

      if (at.step === 0) {
        this.bar(song, section);
      }

      this.strike(section);
      at.time += this.beat;
      at.step += 1;

      if (at.step === STEPS) {
        at.step = 0;
        at.bar += 1;
      }

      if (at.bar === section.bars) {
        at.bar = 0;
        at.section += 1;
      }

      if (at.section === song.sections.length) {
        const after = next();

        if (after && after !== song) {
          this.play(after, at.time + this.beat * 4);
        } else {
          at.section = song.from;
        }
      }
    }
  }

  /** Writes the notes of a bar, and what begins or ends with it. @param {Song} song @param {Section} section */
  bar(song, section) {
    const { bar, time } = this.at;
    const long = STEPS * this.beat;

    if (bar === 0) {
      const { frequency } = /** @type {BiquadFilterNode} */ (this.swell);
      const ends = time + section.bars * long;
      frequency.setValueAtTime(edge(section.open ?? 1), time);
      frequency.exponentialRampToValueAtTime(edge(1), ends);

      if (section.begins) {
        this.sound(section.begins, this.drums, time, { gain: MARKS[section.begins] });
      }

      if (section.rises) {
        const buffer = this.bank.get('riser');
        // As long as the last two bars, whatever the pace.
        this.sound('riser', this.drums, ends - 2 * long, { gain: MARKS.riser, rate: buffer.duration / (2 * long) });
      }
    }

    for (const { part, tone, note, step, long: steps } of notesOf(song, section, bar)) {
      const { name, rate } = soundFor(tone, note);
      this.sound(name, this.parts?.[part], time + step * this.beat, { rate, long: steps * this.beat * 0.96 });
    }
  }

  /** @param {Section} section */
  strike({ drums = {} }) {
    const { bar, step, time } = this.at;

    for (const [name, line] of Object.entries(drums)) {
      const drum = /** @type {DrumName} */ (name);
      const strokes = readDrum(line);
      const hard = strokes[(bar * STEPS + step) % strokes.length];

      if (hard > 0) {
        const { gain, right } = DRUMS[drum];
        this.sound(drum, this.drums, time, { gain: gain * hard, right });

        if (drum === 'kick' || drum === 'thud') {
          const push = /** @type {GainNode} */ (this.duck).gain;
          push.setTargetAtTime(0.42, time, 0.004);
          push.setTargetAtTime(1, time + 0.045, this.beat * 0.8);
        }
      }
    }
  }

  /**
   * @param {string} name
   * @param {AudioNode | undefined} out
   * @param {number} time
   * @param {{ gain?: number, rate?: number, long?: number, right?: number }} how `long` in seconds, else to its own end
   */
  sound(name, out, time, { gain = 1, rate = 1, long, right = 0 }) {
    const { context } = this;
    const source = sourceOf(context, this.bank.get(name), rate);
    const level = gainOf(context, gain);
    source.connect(level);

    if (right === 0) {
      level.connect(/** @type {AudioNode} */ (out));
    } else {
      level.connect(sideOf(context, right)).connect(/** @type {AudioNode} */ (out));
    }

    source.start(time);

    if (long) {
      level.gain.setValueAtTime(gain, time + long);
      level.gain.setTargetAtTime(0, time + long, 0.018);
      source.stop(time + long + 0.12);
    }
  }

  /**
   * How the drive goes.
   *
   * @param {number} energy 0 at a stand, 1 flat out
   * @param {number} seconds since the last time
   */
  feel(energy, seconds) {
    this.shut = Math.max(0, this.shut - seconds);
    this.energy += (energy - this.energy) * (1 - Math.exp(-seconds * 1.8));
    this.door.frequency.setTargetAtTime(edge(this.shut > 0 ? 0.12 : 0.36 + 0.64 * Math.min(1, this.energy * 1.5)), this.context.currentTime, this.shut > 0 ? 0.03 : 0.16);
  }

  /** A bump. */
  stumble() {
    this.shut = 0.55;
  }

  /** An overtake rings on the next step, a note of the chord, higher with each one in a row. @param {number} streak */
  ring(streak) {
    const { song, context, at, beat } = this;

    if (!song) {
      return;
    }

    // Counted back from what is written to what is heard.
    const steps = Math.floor((at.time - context.currentTime - 0.02) / beat);
    const time = at.time - steps * beat;
    const start = this.barAt(at.section, at.bar, at.step - steps);
    const chord = song.chords[start % song.chords.length];

    if (time > this.rung) {
      this.rung = time;
      const { name, rate } = soundFor('pluck', song.key + 24 + ofChord(chord, 2 + (Math.max(1, streak) - 1) % 6));

      if (this.bank.has(name)) {
        this.sound(name, this.parts?.tune, time, { gain: 1.1, rate });
      }
    }
  }

  /** @param {number} section @param {number} bar @param {number} step may be before the bar @returns {number} the bar of the section that step is in */
  barAt(section, bar, step) {
    const back = Math.floor(step / STEPS);
    return Math.max(0, bar + back + (bar + back < 0 && section > 0 ? /** @type {Song} */ (this.song).sections[section - 1].bars : 0));
  }
}
