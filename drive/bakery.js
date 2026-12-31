import { RATE } from './dsp.js';
import { ENGINES, engineNote, TURNS } from './engine-note.js';
import { instrument } from './instruments.js';
import { NOISES } from './noises.js';

/**
 * Where the sounds are made and kept. Making them takes a few seconds in all, so a worker does it
 * while the drive goes on; where there is none, it is done here, one sound at a time.
 *
 * @import { Samples } from './dsp.js'
 */

/** @param {number} turns @param {0 | 1} load */
export const engineName = (turns, load) => `engine:${turns}:${load}`;

/** Everything the street needs, the engine first. */
export const STREET = Object.freeze([
  ...TURNS.flatMap((turns) => [engineName(turns, 0), engineName(turns, 1)]),
  'traffic', ...Object.keys(NOISES),
]);

/** @param {string} name @returns {Samples[]} one list of samples, or two for left and right */
export function bake(name) {
  if (name.startsWith('engine:')) {
    const [, turns, load] = name.split(':').map(Number);
    return [engineNote(ENGINES.racer, turns, load)];
  }

  if (name === 'traffic') {
    return [engineNote(ENGINES.traffic, 2300, 0.5)];
  }

  return name in NOISES ? NOISES[/** @type {keyof typeof NOISES} */ (name)]() : instrument(name);
}

/** The sounds that are ready. */
export class Bank {
  /** @param {(channels: number, long: number, rate: number) => AudioBuffer} make */
  constructor(make) {
    this.make = make;
    /** @type {Map<string, Samples[] | AudioBuffer>} */
    this.kept = new Map();
  }

  /** @param {string} name @param {Samples[]} channels */
  put(name, channels) {
    this.kept.set(name, channels);
  }

  /** @param {string} name */
  has(name) {
    return this.kept.has(name);
  }

  /** @param {string} name @returns {AudioBuffer} */
  get(name) {
    const kept = this.kept.get(name);

    if (!kept) {
      throw new Error(`The sound ${name} is not ready`);
    }

    if (!Array.isArray(kept)) {
      return kept;
    }

    const buffer = this.make(kept.length, kept[0].length, RATE);
    kept.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
    this.kept.set(name, buffer);
    return buffer;
  }
}

/**
 * @param {readonly string[]} names in the order they are wanted
 * @param {(name: string, channels: Samples[]) => void} done with each
 * @param {object} means
 * @param {() => Worker} means.hire
 * @param {(work: () => void) => void} means.later does something when the page has a moment
 */
export function bakeAll(names, done, { hire, later }) {
  const left = new Set(names);

  const alone = () => {
    const [name] = left;

    if (name !== undefined) {
      left.delete(name);
      done(name, bake(name));
      later(alone);
    }
  };

  try {
    const worker = hire();
    worker.onmessage = ({ data }) => {
      left.delete(data.name);
      done(data.name, data.channels);

      if (left.size === 0) {
        worker.terminate();
      }
    };
    worker.onerror = () => {
      worker.terminate();
      later(alone);
    };
    worker.postMessage([...left]);
  } catch {
    later(alone);
  }
}
