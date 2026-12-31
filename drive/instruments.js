import { add, chain, draw, filter, pipe, pitch, RATE, saw, seeded, shot, silence, sine, sweep, white } from './dsp.js';

/**
 * The band's instruments. A drum is one sound; what plays notes is made for every third note and
 * bent to those between. Nothing is taken from a record.
 *
 * @import { Samples } from './dsp.js'
 */

/** @param {number} low @param {number} high @param {number} dies */
const kick = (low, high, dies) => () => {
  const [body, click] = [sine(0.25), white(seeded(1))];
  const edge = filter('high', 2500);
  return shot([draw(0.42, (now) => Math.tanh(body(low + high * Math.exp(-now * 38) + high * 3 * Math.exp(-now * 240)) * Math.exp(-now * dies) * 2.3) + edge(click()) * Math.exp(-now * 260) * 0.35)]);
};

/** @param {number} note @param {number} dies */
const snare = (note, dies) => () => shot([2, 3].map((seed) => {
  const hiss = white(seeded(seed));
  const [head, shell] = [sine(), sine()];
  const wires = chain(filter('high', 1300), filter('peak', 5200, 0.8, 4), filter('low', 13000));
  return draw(0.38, (now) => Math.tanh((
    head(note * (1 + 0.6 * Math.exp(-now * 90))) * Math.exp(-now * 24) * 0.9
    + shell(note * 1.78) * Math.exp(-now * 34) * 0.4
    + wires(hiss()) * Math.exp(-now * dies) * 0.95) * 1.6));
}));

function clap() {
  return shot([4, 5].map((seed) => {
    const hiss = white(seeded(seed));
    const hands = chain(filter('band', 1500, 0.9), filter('high', 700));
    return draw(0.32, (now) => {
      const each = [0, 0.011, 0.023].reduce((most, at) => (now >= at ? Math.max(most, Math.exp(-(now - at) * 190)) : most), 0);
      return hands(hiss()) * (each + (now > 0.023 ? Math.exp(-(now - 0.023) * 20) * 0.7 : 0));
    });
  }));
}

/** Metal: six square waves that fit no scale, and hiss. @param {number} seconds @param {number} dies @param {number} low where it begins */
const cymbal = (seconds, dies, low) => () => shot([6, 7].map((seed) => {
  const random = seeded(seed);
  const hiss = white(random);
  const plates = [263, 400, 421, 474, 587, 845].map((note) => ({ note: note * (1 + random() * 0.01), voice: sine(random()) }));
  const edge = chain(filter('high', low), filter('high', low));
  return draw(seconds, (now) => edge(plates.reduce((all, { note, voice }) => all + Math.sign(voice(note)), 0) * 0.13 + hiss() * 0.8) * Math.exp(-now * dies) * Math.min(1, now * 900));
}), seconds * 0.3);

/** Up to the drop, for as long as it is told to last. */
function riser() {
  return shot([8, 9].map((seed) => {
    const hiss = white(seeded(seed));
    const [open, tone] = [sweep(0.72), saw(0)];
    return draw(3.4, (now) => {
      const up = now / 3.4;
      return (open(hiss() * 0.7 + tone(110 * 2 ** (up * 2)) * 0.3, 300 * 30 ** up)) * up ** 1.6;
    });
  }), 0.03);
}

/** What the drop lands with. */
function boom() {
  const [low, hiss] = [sine(), white(seeded(10))];
  const dust = filter('low', 1400);
  return shot([draw(2, (now) => Math.tanh(low(34 + 70 * Math.exp(-now * 9)) * Math.exp(-now * 2.3) * 1.8) + dust(hiss()) * Math.exp(-now * 5) * 0.5)], 0.4);
}

/** @satisfies {Record<string, () => Samples[]>} */
export const DRUMS = {
  kick: kick(47, 95, 8.5),
  thud: kick(52, 120, 13),
  snare: snare(188, 15),
  crack: snare(225, 21),
  clap,
  hat: cymbal(0.09, 60, 7200),
  open: cymbal(0.4, 9, 6400),
  crash: cymbal(2.6, 1.7, 3300),
  riser,
  boom,
};

/** A driving bass: two teeth and a sine an octave below, the filter shut quickly. @param {number} note */
function bass(note) {
  const [one, two, low, open] = [saw(0), saw(0.4), sine(), sweep(0.35)];
  return shot([draw(0.75, (now) => {
    const teeth = open(one(note) + two(note * 1.006), 160 + note * 3 + 2600 * Math.exp(-now * 13));
    return Math.tanh((teeth * 0.75 + low(note) * 0.75) * 1.5) * Math.min(1, now * 400) * Math.exp(-now * 1.8);
  })]);
}

/** Many teeth that drift against each other: it growls and never stands still. @param {number} note */
function growl(note) {
  const teeth = [-0.011, -0.004, 0.005, 0.012].map((off, at) => ({ off, tooth: saw(at * 0.23) }));
  const [low, open] = [sine(), sweep(0.45)];
  const body = filter('peak', 720, 1.2, 6);
  return shot([draw(2.9, (now) => {
    const x = teeth.reduce((all, { off, tooth }) => all + tooth(note * (1 + off)), 0) * 0.42;
    const wah = 520 + 420 * Math.sin(now * 8.6 - 1.2) + 900 * Math.exp(-now * 9);
    return Math.tanh(body(Math.tanh(open(x, wah) * 2.2)) * 0.8 + low(note) * 0.7) * Math.min(1, now * 300);
  })]);
}

/** One line that squelches. @param {number} note */
function acid(note) {
  const [tooth, open] = [saw(0), sweep(0.88)];
  return shot([draw(0.42, (now) => Math.tanh(open(tooth(note), 240 + 3400 * Math.exp(-now * 15)) * 2.4) * Math.min(1, now * 500) * Math.exp(-now * 3.5))]);
}

/**
 * A string that is plucked: a burst of noise goes round and round, and loses its top as it does.
 *
 * @param {() => number} random
 * @param {number} note
 * @param {number} seconds
 * @param {boolean} muted by the palm
 */
function string(random, note, seconds, muted) {
  const long = 1 / note;
  // The loss in the loop delays the sound a little too, which would put it out of tune.
  const dull = muted ? 0.55 : 0.3;
  const way = pipe(long - dull / (1 - dull) / RATE, muted ? 0.955 : 0.9965, dull);
  const [pick, soft] = [white(random), filter('low', muted ? 2600 : 5200)];
  return draw(seconds, (now) => way(now < long ? soft(pick()) : 0));
}

/** A power chord through an amplifier turned up all the way, played twice, once for each side. @param {number} note @param {boolean} muted */
function guitar(note, muted) {
  const seconds = muted ? 0.34 : 2.4;
  return shot([15, 16].map((seed) => {
    const random = seeded(seed);
    const made = silence(seconds);
    [1, 1.4983, 2].forEach((ratio, at) => add(made, string(random, note * ratio * (1 + (random() - 0.5) * 0.003), seconds, muted), at * 0.004 * random(), [1, 0.8, 0.5][at]));
    const before = chain(filter('high', 110), filter('peak', 750, 0.7, 6));
    const cabinet = chain(filter('high', 85), filter('peak', 130, 1, muted ? 7 : 3), filter('peak', 2600, 1.1, 5), filter('low', 4600), filter('low', 5200));
    return made.map((sample) => cabinet(Math.tanh(Math.tanh(before(sample) * 9) * 2.2 + 0.12)));
  }), muted ? 0.05 : 0.5);
}

/** Seven teeth side by side, from left to right: a wall of sound. @param {number} note */
function wall(note) {
  const random = seeded(Math.round(note));
  const voices = [-0.0108, -0.0062, -0.0021, 0, 0.0024, 0.0067, 0.0113].map((off, at) => ({ note: note * (1 + off), tooth: saw(random()), right: at / 6 }));
  const made = [silence(2.7), silence(2.7)];
  voices.forEach(({ note: each, tooth, right }) => {
    const [l, r] = [Math.cos((right * Math.PI) / 2), Math.sin((right * Math.PI) / 2)];

    for (let at = 0; at < made[0].length; at += 1) {
      const x = tooth(each);
      made[0][at] += x * l;
      made[1][at] += x * r;
    }
  });
  return shot(made.map((samples) => {
    const shape = chain(filter('high', 190), filter('low', 9500));
    return samples.map((sample, at) => shape(sample) * Math.min(1, at / (0.006 * RATE)));
  }), 0.3);
}

/** Short and bright, for figures that run. @param {number} note */
function pluck(note) {
  return shot([0.004, -0.004].map((off, side) => {
    const [one, two, open] = [saw(side * 0.3), saw(0.5), sweep(0.3)];
    return draw(0.6, (now) => open(one(note * (1 + off)) + two(note * (1 - off * 0.6)) * 0.7, 500 + note + 6500 * Math.exp(-now * 16)) * Math.min(1, now * 700) * Math.exp(-now * 5));
  }), 0.1);
}

/** What sings the tune. It starts to tremble once a note is held. @param {number} note */
function lead(note) {
  const [one, two, low] = [saw(0), saw(0.37), saw(0.1)];
  const shape = chain(filter('high', 220), filter('peak', 1700, 0.9, 4), filter('low', 6800));
  return shot([draw(1.9, (now) => {
    const tremble = 1 + 0.0065 * Math.sin(now * 35) * Math.min(1, Math.max(0, (now - 0.22) * 4));
    const slide = 1 - 0.035 * Math.exp(-now * 55);
    const at = note * tremble * slide;
    return shape(Math.tanh((one(at) + two(at * 1.005) * 0.8 + low(at / 2) * 0.45) * 0.9)) * Math.min(1, now * 220) * (0.75 + 0.25 * Math.exp(-now * 5));
  })], 0.2);
}

/** @satisfies {Record<string, (note: number) => Samples[]>} */
export const TONES = {
  bass,
  growl,
  acid,
  chug: (/** @type {number} */ note) => guitar(note, true),
  power: (/** @type {number} */ note) => guitar(note, false),
  wall,
  pluck,
  lead,
};

/** @typedef {keyof typeof TONES} ToneName */

const EACH = 3;

/** @param {ToneName} tone @param {number} note in semitones, 69 being the A of 440 Hz @returns {{ name: string, rate: number }} the sound to take for it, and how fast to play it */
export function soundFor(tone, note) {
  const near = Math.round(note / EACH) * EACH;
  return { name: `${tone}:${near}`, rate: 2 ** ((note - near) / 12) };
}

/** @param {string} name as in `soundFor`, or a drum's @returns {Samples[]} */
export function instrument(name) {
  const [tone, note] = name.split(':');
  return note === undefined ? DRUMS[/** @type {keyof typeof DRUMS} */ (name)]() : TONES[/** @type {ToneName} */ (tone)](pitch(Number(note)));
}
