/**
 * The songs, written out by hand and nobody else's. A bar has sixteen steps, and a line is written
 * with one mark to a step: in a drum's line `x` is a full stroke, `o` a soft one and `.` none; in a
 * tune's a number is a note, in semitones above the song's key, `-` holds it and `.` is silence.
 * A line shorter than its section goes round.
 *
 * A bass or guitar line counts from the chord of the bar, not from the key. A running figure names
 * the notes of the chord, from 0 up, and goes on into the next octave past the last.
 *
 * @import { ToneName } from './instruments.js'
 *
 * @typedef {'kick' | 'thud' | 'snare' | 'crack' | 'clap' | 'hat' | 'open'} DrumName
 * @typedef {'bass' | 'guitar' | 'chords' | 'figure' | 'tune'} PartName
 *
 * @typedef {object} Part
 * @property {ToneName} tone
 * @property {ToneName} [held] what plays its longer notes, if not the same
 * @property {number} octave
 * @property {number} gain
 *
 * @typedef {object} Section
 * @property {number} bars
 * @property {Partial<Record<DrumName, string>>} [drums]
 * @property {Partial<Record<PartName, string>>} [lines] by the name of a line of the song
 * @property {'riser' | 'cymbal' | 'boom'} [begins] what it begins with
 * @property {boolean} [rises] whether it leads up to the next one
 * @property {number} [open] how far the sound is open at its beginning, 0 to 1; it opens to its end
 *
 * @typedef {object} Song
 * @property {string} name
 * @property {number} bpm
 * @property {number} gain so that no song is louder than another
 * @property {number} key in semitones, 69 being the A of 440 Hz
 * @property {readonly (readonly number[])[]} chords one to a bar, round and round
 * @property {Partial<Record<PartName, Part>>} parts
 * @property {Readonly<Record<string, string>>} lines
 * @property {readonly Section[]} sections
 * @property {number} from the section it goes on from when it comes round again
 */

const FOUR = 'x...x...x...x...';
const BACK = '....x.......x...';
const EIGHTHS = 'x.o.x.o.x.o.x.o.';
const OFF = '..x...x...x...x.';
const SIXTEENTHS = 'xooxxooxxooxxoox';
/** Sixteen steps to the drop, closer and closer. */
const ROLL = 'x...x...x...x... x...x...x...x... x.x.x.x.x.x.x.x. xxxxxxxxxxxxxx..';
/** Under it the kick lets go for the last bar, so that the drop lands. */
const HELD = `${FOUR} ${FOUR} ${FOUR} x...............`;

/** @type {Song[]} */
const WRITTEN = [
  {
    // Guitars and a wall of saws at 140: the one to overtake to.
    name: 'Afterburn',
    bpm: 140,
    gain: 1,
    key: 40,
    chords: [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-4, 0, 3], [3, 7, 10], [3, 7, 10], [-2, 2, 5], [-2, 2, 5]],
    parts: {
      bass: { tone: 'bass', octave: 0, gain: 0.36 },
      guitar: { tone: 'chug', held: 'power', octave: 0, gain: 0.36 },
      chords: { tone: 'wall', octave: 1, gain: 0.3 },
      figure: { tone: 'pluck', octave: 2, gain: 0.3 },
      tune: { tone: 'lead', octave: 2, gain: 0.38 },
    },
    lines: {
      gallop: '0 . 0 0 12 . 0 0 0 . 0 0 12 . 7 10',
      drive: '0 . 12 . 0 . 12 . 0 . 12 . 0 . 12 .',
      chug: '0 . 0 0 . 0 0 . 0 . 0 0 . 0 0 0',
      hits: '0 - - . . . 0 - - . . . 0 - - -',
      held: '0 - - - - - - - - - - - - - - -',
      stabs: '0 - - . . . 0 - - . . . 0 - - .',
      run: '0 1 2 3 4 3 2 1 0 1 2 3 4 5 4 2',
      hook: `12 - - 12 - - 14 - 15 - - 14 - - 12 -  19 - - - - - - - 17 - 15 - 14 - 10 -
        12 - - 12 - - 14 - 15 - - 17 - - 15 -  20 - - - 19 - - - 15 - - - - - . .
        19 - - 19 - - 17 - 15 - - 17 - - 19 -  22 - - - - - - - 19 - 17 - 15 - 14 -
        17 - - 17 - - 15 - 14 - - 15 - - 17 -  14 - - - 10 - - - 14 - 17 - 22 - 26 -`,
      call: `12 - - - - - 7 - 10 - - - - - . .  . . . . 12 - 14 - 15 - 14 - 12 - 10 -
        12 - - - - - 8 - 7 - - - - - . .  . . . . 12 - 15 - 19 - - - 15 - - -
        14 - - - - - 10 - 7 - - - - - . .  . . . . 10 - 14 - 15 - - - 14 - - -
        17 - - - - - 14 - 10 - - - - - . .  14 - - - 17 - - - 22 - - - - - . .`,
    },
    sections: [
      { bars: 4, drums: { kick: FOUR, hat: OFF }, lines: { bass: 'drive', guitar: 'hits' }, begins: 'boom', rises: true, open: 0.35 },
      { bars: 8, drums: { kick: FOUR, snare: BACK, hat: EIGHTHS, open: '..............x.' }, lines: { bass: 'gallop', guitar: 'chug', figure: 'run' }, begins: 'cymbal', open: 0.8 },
      { bars: 4, drums: { kick: HELD, snare: ROLL, hat: SIXTEENTHS }, lines: { bass: 'drive', chords: 'held', figure: 'run' }, rises: true, open: 0.35 },
      { bars: 16, drums: { kick: FOUR, snare: BACK, clap: BACK, hat: SIXTEENTHS, open: OFF }, lines: { bass: 'gallop', guitar: 'hits', chords: 'stabs', tune: 'hook' }, begins: 'cymbal' },
      { bars: 8, drums: { kick: 'x..x..x...x.x...', snare: BACK, hat: EIGHTHS }, lines: { bass: 'gallop', guitar: 'chug', tune: 'call' }, begins: 'cymbal' },
      { bars: 4, drums: { hat: EIGHTHS, clap: BACK }, lines: { chords: 'held', figure: 'run' }, open: 0.6 },
      { bars: 4, drums: { kick: HELD, snare: ROLL, hat: SIXTEENTHS }, lines: { bass: 'drive', chords: 'held', figure: 'run' }, rises: true, open: 0.35 },
      { bars: 16, drums: { kick: FOUR, snare: BACK, clap: BACK, hat: SIXTEENTHS, open: OFF }, lines: { bass: 'gallop', guitar: 'hits', chords: 'stabs', figure: 'run', tune: 'hook' }, begins: 'cymbal' },
    ],
    from: 1,
  },
  {
    // A broken beat at 174 over a bass that growls.
    name: 'Slipstream',
    bpm: 174,
    gain: 1.26,
    key: 41,
    chords: [[0, 3, 7], [0, 3, 7], [-5, -2, 2], [-5, -2, 2], [-4, 0, 3], [-4, 0, 3], [-2, 2, 5], [-2, 2, 5]],
    parts: {
      bass: { tone: 'growl', octave: -1, gain: 0.34 },
      guitar: { tone: 'bass', octave: 0, gain: 0.28 },
      chords: { tone: 'wall', octave: 1, gain: 0.28 },
      figure: { tone: 'pluck', octave: 2, gain: 0.36 },
      tune: { tone: 'lead', octave: 2, gain: 0.36 },
    },
    lines: {
      growl: '0 - - - - - . 0 - - 12 - . 0 - -  0 - - - - - . 0 - - 7 - 10 - 7 -',
      steps: '0 . . 0 . . 0 . . 0 . . 12 . 7 .',
      held: '0 - - - - - - - - - - - - - - -',
      off: '. . . 0 - - . . . . 0 - - - . .',
      run: '0 2 4 1 3 5 2 4 0 2 4 1 3 5 4 2',
      skip: '4 . . 3 . . 2 . 4 . . 5 . . 3 .',
      soar: `19 - - - - - - - - - - - 15 - - -  17 - - - - - 15 - 14 - - - 12 - - -
        14 - - - - - - - - - - - 10 - - -  7 - - - 10 - - - 14 - - - 17 - - -
        15 - - - - - - - - - - - 12 - - -  20 - - - - - 19 - 15 - - - 12 - - -
        17 - - - - - - - - - - - 14 - - -  22 - - - 17 - - - 14 - 15 - 17 - 19 -`,
    },
    sections: [
      { bars: 4, drums: { hat: SIXTEENTHS, thud: 'x...............' }, lines: { guitar: 'steps', figure: 'run' }, begins: 'boom', rises: true, open: 0.35 },
      { bars: 16, drums: { thud: 'x.........x..... x.........x..o..', crack: '....x..o.o..x..o', hat: EIGHTHS }, lines: { bass: 'growl', figure: 'skip', chords: 'off' }, begins: 'cymbal', open: 0.85 },
      { bars: 8, drums: { thud: 'x.......x.......', hat: OFF, clap: BACK }, lines: { guitar: 'steps', chords: 'held', figure: 'run' }, open: 0.5 },
      { bars: 4, drums: { thud: HELD, crack: ROLL, hat: SIXTEENTHS }, lines: { guitar: 'steps', chords: 'held', figure: 'run' }, rises: true, open: 0.35 },
      { bars: 16, drums: { thud: 'x.........x..... x..x......x..o..', crack: '....x..o.o..x..o', hat: SIXTEENTHS, open: OFF }, lines: { bass: 'growl', chords: 'off', figure: 'skip', tune: 'soar' }, begins: 'cymbal' },
      { bars: 8, drums: { thud: 'x.........x.....', clap: '........x.......', hat: EIGHTHS }, lines: { bass: 'growl', tune: 'soar' }, begins: 'boom', open: 0.7 },
      { bars: 4, drums: { thud: HELD, crack: ROLL, hat: SIXTEENTHS }, lines: { guitar: 'steps', chords: 'held', figure: 'run' }, rises: true, open: 0.35 },
      { bars: 16, drums: { thud: 'x.........x..... x..x......x..o..', crack: '....x..o.o..x..o', hat: SIXTEENTHS, open: OFF, clap: BACK }, lines: { bass: 'growl', guitar: 'steps', chords: 'off', figure: 'run', tune: 'soar' }, begins: 'cymbal' },
    ],
    from: 1,
  },
  {
    // A riff that bites, a big beat and a line that squelches, at 128.
    name: 'Chrome Teeth',
    bpm: 128,
    gain: 1,
    key: 38,
    chords: [[0, 3, 7], [0, 3, 7], [3, 7, 10], [1, 5, 8]],
    parts: {
      bass: { tone: 'bass', octave: 0, gain: 0.34 },
      guitar: { tone: 'chug', held: 'power', octave: 0, gain: 0.42 },
      chords: { tone: 'wall', octave: 1, gain: 0.26 },
      figure: { tone: 'acid', octave: 1, gain: 0.3 },
      tune: { tone: 'lead', octave: 2, gain: 0.36 },
    },
    lines: {
      riff: '0 . 0 . . 0 3 - - 0 . 0 5 - 3 -  0 . 0 . . 0 3 - 6 - 5 - 3 - 0 -',
      push: '0 . 0 . . 0 0 . . 0 . 0 0 . 0 .',
      eights: '0 . 0 . 0 . 0 . 0 . 0 . 0 . 0 .',
      held: '0 - - - - - - - - - - - - - - -',
      stabs: '0 - . . . 0 - . . . 0 - . . . .',
      squelch: '0 0 3 0 . 2 0 4 . 0 3 0 5 . 4 2',
      shout: `12 - - - . 12 - 15 - - 12 - . 10 - -  12 - - - . 12 - 15 - - 18 - 17 - 15 -
        19 - - - . 19 - 17 - - 15 - . 14 - -  13 - - - . 13 - 17 - - 20 - - - - -`,
    },
    sections: [
      { bars: 4, drums: { kick: FOUR }, lines: { guitar: 'riff' }, begins: 'boom', rises: true, open: 0.35 },
      { bars: 8, drums: { kick: 'x..x..x...x.....', snare: BACK, hat: EIGHTHS, open: '......x.......x.' }, lines: { bass: 'push', guitar: 'riff' }, begins: 'cymbal' },
      { bars: 8, drums: { kick: FOUR, snare: BACK, hat: SIXTEENTHS }, lines: { bass: 'eights', figure: 'squelch', chords: 'stabs' }, begins: 'cymbal', open: 0.5 },
      { bars: 4, drums: { kick: HELD, snare: ROLL }, lines: { bass: 'eights', figure: 'squelch' }, rises: true, open: 0.4 },
      { bars: 16, drums: { kick: FOUR, snare: BACK, clap: BACK, hat: SIXTEENTHS, open: OFF }, lines: { bass: 'push', guitar: 'riff', chords: 'stabs', tune: 'shout' }, begins: 'cymbal' },
      { bars: 8, drums: { kick: 'x..x..x...x.....', snare: BACK, hat: EIGHTHS }, lines: { bass: 'push', guitar: 'riff', figure: 'squelch' }, begins: 'boom', open: 0.7 },
      { bars: 4, drums: { kick: HELD, snare: ROLL, hat: SIXTEENTHS }, lines: { bass: 'eights', chords: 'held', figure: 'squelch' }, rises: true, open: 0.35 },
      { bars: 16, drums: { kick: FOUR, snare: BACK, clap: BACK, hat: SIXTEENTHS, open: OFF }, lines: { bass: 'push', guitar: 'riff', chords: 'stabs', figure: 'squelch', tune: 'shout' }, begins: 'cymbal' },
    ],
    from: 1,
  },
];

export const SONGS = Object.freeze(WRITTEN);

/** @typedef {{ step: number, note: number, long: number }} Note `long` in steps */

/** @param {string} line @returns {{ steps: number, notes: Note[] }} */
export function readLine(line) {
  /** @type {Note[]} */
  const notes = [];
  const marks = line.trim().split(/\s+/);
  let held = false;
  marks.forEach((mark, step) => {
    if (mark === '-') {
      if (held) {
        notes[notes.length - 1].long += 1;
      }
      return;
    }

    held = mark !== '.';

    if (held) {
      notes.push({ step, note: Number(mark), long: 1 });
    }
  });
  return { steps: marks.length, notes };
}

/** @param {string} line @returns {number[]} how hard it is struck on each step, 0 to 1 */
export const readDrum = (line) => [...line.replace(/\s/g, '')].map((mark) => ({ x: 1, o: 0.4 }[mark] ?? 0));

/** @param {readonly number[]} chord @param {number} at from 0 up, past the last into the next octave @returns {number} */
export const ofChord = (chord, at) => chord[at % chord.length] + 12 * Math.floor(at / chord.length);
