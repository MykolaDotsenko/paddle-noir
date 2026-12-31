/**
 * The tools the sounds are made with, sample by sample. Nothing here knows of the browser: a sound
 * is one list of samples, or two for left and right, at `RATE` samples a second.
 *
 * @typedef {Float32Array<ArrayBuffer>} Samples
 */

export const RATE = 44100;
const TAU = Math.PI * 2;

/** @param {number} seconds @returns {Samples} silence */
export const silence = (seconds) => new Float32Array(Math.round(seconds * RATE));

/** @param {number} seed @returns {() => number} the same numbers from 0 to 1 each time, so a sound is the same each time too */
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {() => number} random @returns {() => number} white noise, -1 to 1 */
export const white = (random) => () => random() * 2 - 1;

/** @param {number} semitones above the A of 440 Hz, MIDI's 69 @returns {number} in Hz */
export const pitch = (semitones) => 440 * 2 ** ((semitones - 69) / 12);

/**
 * A second-order filter that cuts or lifts a part of the sound, by the formulas of the "Audio EQ Cookbook".
 *
 * @param {'low' | 'high' | 'band' | 'peak'} kind what it lets through; `peak` lifts by `gain` decibels
 * @param {number} frequency
 * @param {number} [q] how narrow
 * @param {number} [gain]
 * @returns {(sample: number) => number}
 */
export function filter(kind, frequency, q = 0.707, gain = 0) {
  const turn = (TAU * Math.min(frequency, RATE * 0.48)) / RATE;
  const [cos, alpha, lift] = [Math.cos(turn), Math.sin(turn) / (2 * q), 10 ** (gain / 40)];
  const [b0, b1, b2, a0, a2] = {
    low: [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, 1 - alpha],
    high: [(1 + cos) / 2, -1 - cos, (1 + cos) / 2, 1 + alpha, 1 - alpha],
    band: [alpha, 0, -alpha, 1 + alpha, 1 - alpha],
    peak: [1 + alpha * lift, -2 * cos, 1 - alpha * lift, 1 + alpha / lift, 1 - alpha / lift],
  }[kind];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * cos * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** @param {((sample: number) => number)[]} stages @returns {(sample: number) => number} one after the other */
export const chain = (...stages) => (x) => stages.reduce((sample, stage) => stage(sample), x);

/**
 * A low-pass filter whose edge may move while it runs, as on a synthesizer.
 *
 * @param {number} resonance 0 to 1, how much it whistles at its edge
 * @returns {(sample: number, frequency: number) => number}
 */
export function sweep(resonance) {
  const damp = 2 - 1.9 * resonance;
  let [first, second, last, g] = [0, 0, -1, 0];
  return (x, frequency) => {
    if (frequency !== last) {
      g = Math.tan((Math.PI * Math.min(frequency, RATE * 0.45)) / RATE);
      last = frequency;
    }

    const high = (x - (damp + g) * first - second) / (1 + g * (g + damp));
    const band = g * high + first;
    const low = g * band + second;
    first = g * high + band;
    second = g * band + low;
    return low;
  };
}

/**
 * A sawtooth without the false notes a plain one has: its jump is rounded off over a sample.
 *
 * @param {number} phase where it begins, 0 to 1
 * @returns {(frequency: number) => number}
 */
export function saw(phase = 0) {
  let at = phase;
  return (frequency) => {
    const step = frequency / RATE;
    at += step;

    if (at >= 1) {
      at -= 1;
    }

    let value = 2 * at - 1;

    if (at < step) {
      const near = at / step;
      value -= near + near - near * near - 1;
    } else if (at > 1 - step) {
      const near = (at - 1) / step;
      value -= near * near + near + near + 1;
    }

    return value;
  };
}

/** @param {number} phase @returns {(frequency: number) => number} */
export function sine(phase = 0) {
  let at = phase;
  return (frequency) => {
    at = (at + frequency / RATE) % 1;
    return Math.sin(TAU * at);
  };
}

/**
 * A sound that comes back to itself after some time: a pipe, a string, an echo.
 *
 * @param {number} seconds until it is back
 * @param {number} back how much of it comes back; less than 0 where a pipe is open
 * @param {number} dull 0 to 1, how much of its top it loses on the way
 * @returns {(sample: number) => number}
 */
export function pipe(seconds, back, dull) {
  const long = Math.max(2, seconds * RATE);
  const whole = Math.floor(long);
  const part = long - whole;
  const line = new Float32Array(whole + 1);
  let [at, held] = [0, 0];
  return (x) => {
    const before = line[at];
    const after = line[(at + 1) % line.length];
    held += (after + (before - after) * part - held) * (1 - dull);
    const y = x + held * back;
    line[at] = y;
    at = (at + 1) % line.length;
    return y;
  };
}

/** @param {number} seconds @param {(seconds: number, at: number) => number} make a sample at a time @returns {Samples} */
export function draw(seconds, make) {
  const made = silence(seconds);

  for (let at = 0; at < made.length; at += 1) {
    made[at] = make(at / RATE, at);
  }

  return made;
}

/** @param {Samples} into @param {ArrayLike<number>} what @param {number} at the second it begins @param {number} [gain] */
export function add(into, what, at, gain = 1) {
  const from = Math.round(at * RATE);

  for (let index = Math.max(0, -from); index < what.length && from + index < into.length; index += 1) {
    into[from + index] += what[index] * gain;
  }
}

/**
 * Makes a loop: what is past its end is blended into its beginning.
 *
 * @param {Samples} samples
 * @param {number} long of the loop, in samples; the rest is the blend
 * @param {boolean} [alike] whether both ends are the same sound in step, not two pieces of noise
 * @returns {Samples}
 */
export function looped(samples, long, alike = false) {
  const made = samples.slice(0, long);
  const blend = samples.length - long;

  for (let at = 0; at < blend; at += 1) {
    const part = at / blend;
    const [enter, leave] = alike ? [part, 1 - part] : [Math.sin((part * Math.PI) / 2), Math.cos((part * Math.PI) / 2)];
    made[at] = samples[at] * enter + samples[long + at] * leave;
  }

  return made;
}

/** @param {Samples[]} channels @returns {number} the root of the mean square */
export function loudness(channels) {
  const sum = channels.reduce((all, samples) => all + samples.reduce((one, sample) => one + sample * sample, 0) / samples.length, 0);
  return Math.sqrt(sum / channels.length);
}

/** @param {Samples[]} channels @returns {number} */
export const peak = (channels) => channels.reduce((most, samples) => samples.reduce((one, sample) => Math.max(one, Math.abs(sample)), most), 0);

/** @param {Samples[]} channels @param {number} gain @returns {Samples[]} the same lists, changed */
function louder(channels, gain) {
  channels.forEach((samples) => samples.forEach((sample, at) => {
    samples[at] = sample * gain;
  }));
  return channels;
}

/** Something that goes on: as loud as all the others, but never past the top. @param {Samples[]} channels @param {number} [wanted] */
export const even = (channels, wanted = 0.16) => louder(channels, Math.min(wanted / loudness(channels), 0.95 / peak(channels)));

/** Something that happens once: its peak just under the top, its last bit faded out. @param {Samples[]} channels @param {number} [fade] in seconds */
export function shot(channels, fade = 0.02) {
  const last = Math.round(fade * RATE);
  channels.forEach((samples) => {
    for (let at = 0; at < last && at < samples.length; at += 1) {
      samples[samples.length - 1 - at] *= at / last;
    }
  });
  return louder(channels, 0.95 / peak(channels));
}
