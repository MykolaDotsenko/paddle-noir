import { chain, even, filter, looped, pipe, RATE, seeded, white } from './dsp.js';

/**
 * The note of an engine, worked out from what makes it: each cylinder lets go of its gas in turn, the
 * pulses run through the pipes and come back from their open ends, and the last pipe lets them out.
 *
 * A loop is a whole number of cycles long and begins with the first cylinder, so loops of different
 * speeds that start together and are played at matching rates stay in step, and may be blended.
 *
 * @import { Samples } from './dsp.js'
 *
 * @typedef {object} Engine
 * @property {readonly (readonly number[])[]} banks for each bank, when in a cycle its cylinders fire, 0 to 1
 * @property {readonly number[]} pipes how long the pipes are that a bank breathes through, in meters
 * @property {number} grit how much of it is the hiss of gas and the clatter of valves
 */

/** Hot gas, so sound is faster in it. */
const SOUND = 520;

/** @type {Readonly<Record<'racer' | 'traffic' | 'van', Engine>>} */
export const ENGINES = Object.freeze({
  // Eight cylinders in two banks whose turns do not alternate evenly, which is what makes it burble.
  racer: { banks: [[0, 3 / 8, 5 / 8, 6 / 8], [1 / 8, 2 / 8, 4 / 8, 7 / 8]], pipes: [1.45, 0.62], grit: 0.2 },
  traffic: { banks: [[0, 1 / 4, 2 / 4, 3 / 4]], pipes: [2.3, 0.9], grit: 0.12 },
  van: { banks: [[0, 1 / 4, 2 / 4, 3 / 4]], pipes: [2.9, 1.2], grit: 0.5 },
});

/** The speeds the racer's loops are made at, in turns a minute; what is between is blended and bent. */
export const TURNS = Object.freeze([1000, 1900, 3100, 4700, 6800]);
const SECONDS = 1.3;
const BLEND = 0.12;

/** @param {number} turns a minute @param {number} seconds at least @returns {{ cycles: number, long: number }} one cycle is two turns */
export function loopOf(turns, seconds) {
  const cycles = Math.ceil((seconds * turns) / 120);
  return { cycles, long: Math.round((cycles * 120 * RATE) / turns) };
}

/**
 * @param {Engine} engine
 * @param {number} turns a minute
 * @param {number} load 0 off the throttle, 1 flat out
 * @param {number} [seconds] at least
 * @returns {Samples} a loop
 */
export function engineNote({ banks, pipes, grit }, turns, load, seconds = SECONDS) {
  const random = seeded(turns + load * 77);
  const hiss = white(random);
  const { cycles, long } = loopOf(turns, seconds);
  const step = cycles / long;
  const settle = Math.round(Math.ceil((0.25 * turns) / 120) / step);
  const blend = Math.round(BLEND * RATE);
  const made = new Float32Array(long + blend);

  // A pulse is sharp and strong with the throttle open, soft and weak with it closed.
  const [sharp, strong] = [14 + 22 * load, 0.4 + 0.6 * load];
  const rough = 0.1 + 0.12 * (1 - load) + 60 / turns;
  const sides = banks.map((fires, side) => {
    const tuned = 1 + side * 0.043;
    return {
      // The pipes of its cylinders are not of one length, so their pulses come a little early or late.
      cylinders: fires.map((at) => ({ at: (at + 1 + (random() - 0.5) * 0.02) % 1, even: 1 + (random() - 0.5) * 0.5, now: 1, last: 2 })),
      // The bank on the other side is heard round the car.
      loud: 1 - side * 0.42,
      way: chain(
        pipe((2 * pipes[0] * tuned) / SOUND, -0.62, 0.42),
        pipe((2 * pipes[1] * tuned) / SOUND, -0.42, 0.3),
        filter('peak', 115 * tuned, 1.1, 5),
        filter('peak', 430 * tuned, 1.3, 4 * load),
      ),
      gas: filter('band', 1900 + 700 * load, 0.6),
    };
  });
  const intake = chain(filter('band', 290 + turns * 0.045, 2.4), filter('low', 1800));
  const valves = filter('band', 4200, 1.2);
  const mouth = chain(filter('high', 42), filter('low', 3000 + 6500 * load, 0.6));
  let before = 0;

  for (let at = -settle; at < made.length; at += 1) {
    const cycle = (((at * step) % 1) + 1) % 1;
    let [out, breath, tick] = [0, 0, 0];

    for (const { cylinders, loud, way, gas } of sides) {
      let pressure = 0;

      for (const cylinder of cylinders) {
        const since = (cycle - cylinder.at + 1) % 1;

        // No two strokes of it are quite as strong.
        if (since < cylinder.last) {
          cylinder.now = cylinder.even * (1 + (random() - 0.5) * 2 * rough);
        }

        cylinder.last = since;
        // The valve opens, the gas rushes out, and what is left is pushed after it.
        const rush = since < 0.5 ? (1 - Math.exp(-since * 260)) * Math.exp(-since * sharp) : 0;
        pressure += rush * cylinder.now;
        breath += since > 0.45 && since < 0.7 ? Math.sin(((since - 0.45) / 0.25) * Math.PI) * cylinder.now : 0;
        tick += since < 0.012 ? 1 : 0;
      }

      pressure *= strong;
      out += loud * way(pressure - 0.2 * strong + gas(hiss()) * (pressure + 0.05) * grit * 5);
    }

    // The end of a pipe gives off quick changes far better than slow ones.
    const rasp = out - 0.9 * before;
    before = out;

    const whole = mouth(Math.tanh((rasp * 1.5 + out * 0.16) * (0.8 + 0.9 * load))) + intake(breath * 0.35 + hiss() * breath * 0.3) * (0.15 + 0.75 * load) + valves(hiss()) * (0.02 + tick * 0.35) * grit;

    if (at >= 0) {
      made[at] = whole;
    }
  }

  return even([looped(made, long, true)])[0];
}
