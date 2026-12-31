import { add, chain, draw, even, filter, looped, pipe, pitch, RATE, saw, seeded, shot, silence, sine, white } from './dsp.js';

/**
 * Everything on the street that is heard besides the engine and the music: tires, wind, rain, horns
 * and bumps. Each is made once. The loops have no seam, the others are played from their beginning.
 *
 * @import { Samples } from './dsp.js'
 */

const TAU = Math.PI * 2;
const BLEND = 0.5;

/** @param {number} seconds @param {(seconds: number, at: number) => number} make @returns {Samples} a loop */
const loop = (seconds, make) => looped(draw(seconds + BLEND, make), Math.round(seconds * RATE));

/**
 * How strong something is that swells and dies, never the same way twice within a loop, and is back
 * where it began at the end of it.
 *
 * @param {number} seconds of the loop
 * @param {readonly [times: number, much: number, from: number][]} waves
 */
const swell = (seconds, waves) => (/** @type {number} */ now) => waves.reduce((all, [times, much, from]) => all + much * Math.sin(TAU * ((now * times) / seconds + from)), 1);

/** Noise that has as much in each octave. @param {() => number} random */
function pink(random) {
  const hiss = white(random);
  const held = [0, 0, 0, 0];
  return () => {
    const x = hiss();
    held[0] = 0.99765 * held[0] + x * 0.099046;
    held[1] = 0.963 * held[1] + x * 0.2965164;
    held[2] = 0.57 * held[2] + x * 1.0526913;
    return (held[0] + held[1] + held[2] + x * 0.1848) * 0.2;
  };
}

/** Rubber on asphalt: a rumble, and the grain of the road. */
function road() {
  const hum = pink(seeded(11));
  const shape = chain(filter('high', 55), filter('peak', 160, 0.9, 7), filter('peak', 850, 0.8, 6), filter('low', 2600));
  const swells = swell(3, [[2, 0.12, 0], [5, 0.1, 0.3], [13, 0.08, 0.7]]);
  return even([loop(3, (now) => shape(hum()) * swells(now))]);
}

/** The same road when it is wet: water thrown up, all hiss and sizzle. */
function wet() {
  const random = seeded(12);
  const [hiss, body] = [white(random), filter('band', 2600, 0.45)];
  const [sizzle, top] = [filter('high', 3800), filter('low', 11000)];
  let spark = 0;
  return even([loop(3, () => {
    spark = random() < 0.012 ? 0.6 + random() : spark * 0.985;
    const x = hiss();
    return top(body(x) + sizzle(x) * (0.22 + spark * 0.3));
  })]);
}

/** Air past the windows. */
function wind() {
  const random = seeded(13);
  const [left, right] = [pink(random), pink(random)];
  const waves = swell(5, [[1, 0.2, 0.1], [3, 0.16, 0.5], [7, 0.1, 0.8]]);
  return even([left, right].map((air, side) => {
    const shape = chain(filter('high', 140), filter('peak', 420 + side * 60, 1.4, 6), filter('low', 1700));
    return loop(5, (now) => shape(air()) * waves(now + side * 0.7));
  }));
}

/** A downpour: a sheet of hiss, thousands of single drops in it, and the heavy ones on the roof. */
function rain() {
  const seconds = 6;
  const waves = swell(seconds, [[1, 0.08, 0], [2, 0.06, 0.4]]);
  return even([21, 22].map((seed) => {
    const random = seeded(seed);
    const hiss = pink(random);
    const sheet = chain(filter('high', 700), filter('low', 9000));
    const made = draw(seconds + BLEND, (now) => sheet(hiss()) * 0.5 * waves(now));

    for (let drop = 0; drop < 2600; drop += 1) {
      const heavy = random() < 0.12;
      // A drop rings for a moment as it closes over its bubble, higher and higher.
      const [ring, long] = heavy ? [320 + random() * 700, 0.012] : [1400 + random() ** 2 * 6500, 0.004 + random() * 0.007];
      const loud = (heavy ? 0.2 : 0.34) * random() ** 2;
      const voice = sine(random());
      add(made, draw(long * 4, (now) => voice(ring * (1 + now * 9)) * Math.exp(-now / long)), random() * (seconds + BLEND), loud);
    }

    return looped(made, Math.round(seconds * RATE));
  }));
}

/** The city behind it all: far traffic, no single thing. */
function city() {
  const seconds = 7;
  return even([31, 32].map((seed, side) => {
    const hum = pink(seeded(seed));
    const shape = chain(filter('high', 45), filter('low', 420), filter('peak', 95, 1.2, 6));
    const air = chain(filter('band', 900, 0.5), filter('low', 1500));
    const waves = swell(seconds, [[1, 0.35, side * 0.4], [2, 0.2, 0.2], [3, 0.12, 0.6 + side * 0.2]]);
    return loop(seconds, (now) => {
      const x = hum();
      return shape(x) * waves(now) + air(x) * 0.18;
    });
  }));
}

/** Rubber that slides: it sticks and lets go hundreds of times a second, and never evenly. */
function skid() {
  const seconds = 1.6;
  const random = seeded(41);
  const hiss = white(random);
  const voices = [780, 1043, 1395].map((note, at) => ({ note, tooth: saw(random()), loud: [1, 0.7, 0.4][at] }));
  const shape = chain(filter('high', 480), filter('peak', 1250, 2, 8), filter('low', 4800));
  const scrub = filter('band', 1500, 0.7);
  let shake = 0;
  return even([loop(seconds, (now) => {
    shake += (hiss() - shake) * 0.004;
    const slide = 1 + shake * 0.9 + 0.012 * Math.sin((TAU * 3 * now) / seconds);
    const x = voices.reduce((all, { note, tooth, loud }) => all + tooth(note * slide) * loud, 0);
    return shape(x) * 0.34 + scrub(hiss()) * 0.9;
  })]);
}

/** @param {() => number} random @param {number} seconds @param {number} dies how fast @returns {Samples} things breaking: many small cracks, fewer and fewer */
function crumble(random, seconds, dies) {
  const hiss = white(random);
  let crack = 0;
  return draw(seconds, (now) => {
    crack = random() < 0.006 * Math.exp(-now * dies * 0.55) ? (0.4 + random()) * Math.exp(-now * dies * 0.55) : crack * 0.991;
    return hiss() * crack;
  });
}

/** @param {() => number} random @param {number} many @param {number} low @param {number} high @param {number} long @returns {Samples} a sheet of metal that is struck */
function struck(random, many, low, high, long) {
  const made = silence(long * 5);

  for (let mode = 0; mode < many; mode += 1) {
    const note = low * (high / low) ** random();
    const dies = long * (0.35 + random() * 0.65) * Math.sqrt(low / note);
    const voice = sine(random());
    add(made, draw(Math.min(long * 5, dies * 6), (now) => voice(note) * Math.exp(-now / dies)), random() * 0.006, 1 / many ** 0.5);
  }

  return made;
}

/** A bump from behind: a blow, the bodywork that takes it, and bits that fall. @param {boolean} side */
const crash = (side) => () => shot([51, 52].map((seed) => {
  const random = seeded(seed + (side ? 10 : 0));
  const made = silence(side ? 1.1 : 1.6);
  const thump = sine();
  add(made, draw(0.4, (now) => Math.tanh(thump(46 + 95 * Math.exp(-now * 32)) * 2.6 * Math.exp(-now * 11))), 0, side ? 0.6 : 1);
  add(made, struck(random, 26, side ? 240 : 150, 3600, 0.24), 0.002, side ? 0.8 : 1.2);
  const dent = chain(filter('high', 160), filter('peak', 900, 0.8, 5), filter('low', 6200));
  add(made, crumble(random, 1.1, side ? 9 : 6).map(dent), 0, 1.5);

  if (side) {
    // Paint along paint.
    const scrape = chain(filter('band', 2300, 1.1), pipe(1 / 610, 0.7, 0.3));
    const hiss = white(random);
    add(made, draw(0.6, (now) => scrape(hiss()) * Math.sin(Math.min(1, now / 0.05) * 1.57) * Math.exp(-now * 5)), 0.03, 0.8);
  } else {
    // A lamp goes: glass, a moment later.
    for (let piece = 0; piece < 22; piece += 1) {
      const [note, voice] = [2600 + random() * 6200, sine(random())];
      add(made, draw(0.16, (now) => voice(note) * Math.exp(-now * 45)), 0.09 + random() ** 1.6 * 0.9, 0.3 * random());
    }
  }

  return made.map((sample) => Math.tanh(sample * 1.5));
}), 0.1);

/** Two trumpets a third apart, as on most cars. @param {number} low @param {number} high */
const horn = (low, high) => () => {
  const random = seeded(low);
  const [one, two, hiss] = [saw(0.1), saw(0.6), white(random)];
  // The membrane beats hard, and the trumpet lets its middle through.
  const shape = chain(filter('high', 260), filter('peak', 1150, 1.4, 9), filter('peak', 2700, 2, 7), filter('low', 5600));
  return shot([draw(0.9, (now) => {
    const press = Math.min(1, now / 0.018) * Math.min(1, (0.9 - now) / 0.05);
    const bend = 1 - 0.02 * Math.exp(-now * 60);
    return shape(Math.tanh((one(low * bend) + two(high * bend) + hiss() * 0.04) * 1.8)) * press;
  })]);
};

/** Fuel that burns too late, in the pipe: a bang and its rattle. @param {number} seed */
const pop = (seed) => () => {
  const random = seeded(seed);
  const [hiss, thump] = [white(random), sine()];
  const tube = chain(pipe(0.0056, -0.6, 0.35), filter('peak', 190, 1, 6), filter('low', 5200));
  return shot([draw(0.32, (now) => tube(Math.tanh((hiss() * Math.exp(-now * 85) + thump(80 + 160 * Math.exp(-now * 50)) * Math.exp(-now * 28)) * 3)))]);
};

/** The pressure that is left when the throttle shuts, let out with a flutter. */
function valve() {
  const hiss = white(seeded(71));
  const edge = filter('band', 3100, 0.8);
  const body = filter('band', 1250, 1.4);
  return shot([draw(0.55, (now) => {
    const flutter = 0.62 + 0.38 * Math.sin(TAU * (34 * now - 16 * now * now));
    const x = hiss();
    return (edge(x) + body(x) * 0.8) * Math.min(1, now / 0.012) * Math.exp(-now * 7.5) * flutter;
  })]);
}

/** The next gear going in. */
function gear() {
  const random = seeded(72);
  const thump = sine();
  const made = draw(0.16, (now) => thump(70 + 90 * Math.exp(-now * 70)) * Math.exp(-now * 38));
  add(made, struck(random, 9, 420, 2400, 0.012), 0.004, 0.5);
  return shot([made]);
}

/** Air between two cars that pass close by. */
function whoosh() {
  const random = seeded(73);
  return shot([0, 1].map(() => {
    const air = pink(random);
    const open = sweeper();
    return draw(0.75, (now) => {
      const near = Math.exp(-(((now - 0.3) / 0.13) ** 2));
      return open(air(), 260 + 2300 * near) * near;
    });
  }));
}

/** Air torn very close by: shorter and sharper than a whoosh. */
function zip() {
  const random = seeded(74);
  return shot([0, 1].map(() => {
    const air = white(random);
    const open = sweeper();
    const thin = filter('high', 500);
    return draw(0.42, (now) => {
      const near = Math.min(1, now / 0.05) * Math.exp(-Math.max(0, now - 0.05) * 11);
      return thin(open(air(), 700 + 7600 * near)) * near;
    });
  }));
}

/** The nitro: a thump, then a flame that roars and dies down, with a turbine that winds up in it. */
function nitro() {
  return shot([75, 76].map((seed) => {
    const random = seeded(seed);
    const [air, thump, one, two] = [pink(random), sine(), saw(random()), saw(random())];
    const open = sweeper();
    const throat = chain(pipe(0.0075, -0.5, 0.3), filter('peak', 130, 1, 6));
    const whine = filter('band', 1500, 0.9);
    return draw(3, (now) => {
      const loud = Math.min(1, now / 0.05) * Math.exp(-Math.max(0, now - 0.5) * 1.15);
      const note = 190 + 420 * (1 - Math.exp(-now * 2.2));
      const flame = throat(open(air(), 500 + 5200 * loud) * (0.85 + 0.15 * Math.sin(TAU * 31 * now)));
      return Math.tanh(1.5 * (flame * loud * 2.2 + thump(42 + 120 * Math.exp(-now * 26)) * Math.exp(-now * 9) + whine(one(note) + two(note * 1.007)) * loud * 0.16));
    });
  }), 0.3);
}

/** Thrown up by the light: a note that shoots up, with air after it. */
function spring() {
  const random = seeded(77);
  return shot([0, 1].map((ear) => {
    const [air, low, high] = [white(random), saw(ear * 0.3), sine()];
    const open = sweeper();
    return draw(0.75, (now) => {
      const note = 110 * 2 ** (2.6 * (1 - Math.exp(-now * 7)));
      const loud = Math.min(1, now / 0.008) * Math.exp(-now * 5);
      return open(low(note * (1 + ear * 0.004)) * 0.5 + air() * 0.35, 500 + note * 5) * loud + high(note * 2) * loud * 0.4;
    });
  }), 0.05);
}

/** The radio opens: a click, a breath of static and two short tones. */
function radio() {
  const random = seeded(79);
  const [hiss, low, high] = [white(random), filter('high', 700), filter('low', 3200)];
  const tone = sine();
  return shot([draw(0.26, (now) => {
    const air = high(low(hiss())) * (now < 0.012 ? 0.9 : 0.28) * Math.exp(-now * 9);
    const beep = tone(now < 0.12 ? 1180 : 1570) * (now % 0.12 < 0.055 && now > 0.03 ? 0.3 : 0);
    return Math.tanh(2 * (air + beep));
  })], 0.03);
}

/** A token: two notes of small thin metal. */
function coin() {
  const [first, ring, over] = [sine(), sine(), sine()];
  return shot([draw(0.42, (now) => first(988) * Math.exp(-now * 34) * 0.5 + (now > 0.055 ? (ring(1319) * 0.7 + over(3957) * 0.16) * Math.exp(-(now - 0.055) * 11) : 0))], 0.05);
}

/** Four wheels on oil: they sing, and lose the note. */
function slide() {
  const random = seeded(80);
  return shot([0, 1].map((ear) => {
    const [rub, cry, body] = [pink(random), saw(ear * 0.4), sweeper()];
    return draw(0.8, (now) => {
      const loud = Math.min(1, now / 0.03) * Math.min(1, (0.8 - now) / 0.4);
      const note = 640 - 190 * now + 26 * Math.sin(now * 41);
      return body(cry(note) * 0.35 + rub() * 0.9, 1500 - 700 * now) * loud;
    });
  }), 0.08);
}

/** Down again on four wheels: a thump, the springs, and rubber. */
function landing() {
  const random = seeded(78);
  const [low, rub] = [sine(), pink(random)];
  const dull = filter('low', 900);
  return shot([draw(0.5, (now) => Math.tanh(1.6 * (low(46 + 90 * Math.exp(-now * 34)) * Math.exp(-now * 10) + dull(rub()) * 1.6 * Math.exp(-now * 16) + 0.3 * low(78) * Math.exp(-Math.abs(now - 0.13) * 30))))]);
}

/**
 * Notes of a bell that is half a glass, one after another.
 *
 * @param {readonly number[]} notes @param {number} apart in seconds @param {number} dies how fast
 */
const bells = (notes, apart, dies) => () => {
  const long = apart * notes.length + 5 / dies;
  const made = [silence(long), silence(long)];

  notes.forEach((note, at) => {
    const base = pitch(note);
    const [low, high, top] = [sine(), sine(), sine()];
    const rung = draw(5 / dies, (now) => (low(base) + 0.45 * high(base * 2.004) * Math.exp(-now * dies) + 0.22 * top(base * 3.01) * Math.exp(-now * dies * 2.5)) * Math.min(1, now / 0.003) * Math.exp(-now * dies));
    made.forEach((side, ear) => add(side, rung, at * apart + ear * 0.004, ear === at % 2 ? 1 : 0.7));
  });
  return shot(made, 0.05);
};

/** One of the last seconds. */
function tick() {
  const [one, two] = [sine(), sine()];
  return shot([draw(0.13, (now) => (one(988) + 0.3 * two(1976)) * Math.min(1, now / 0.002) * Math.exp(-now * 30))]);
}

/** The time is up: a brass chord that sinks. */
function over() {
  const voices = [45, 52, 57, 60].map((note, at) => ({ base: pitch(note), one: saw(at * 0.21), two: saw(at * 0.37 + 0.1) }));
  return shot([0.997, 1.003].map((off) => {
    const open = sweeper();
    return draw(1.7, (now) => {
      const sinks = 2 ** ((-5 * Math.max(0, now - 0.25) ** 1.5) / 12);
      const all = voices.reduce((sum, { base, one, two }) => sum + one(base * sinks * off) + two(base * sinks * off * 1.006), 0);
      return open(all, 300 + 2600 * Math.exp(-now * 2.4)) * Math.min(1, now / 0.02) * Math.exp(-now * 1.5);
    });
  }), 0.2);
}

/** A low-pass whose edge moves, without a whistle. */
function sweeper() {
  let [one, two] = [0, 0];
  return (/** @type {number} */ x, /** @type {number} */ edge) => {
    const part = 1 - Math.exp((-TAU * edge) / RATE);
    one += (x - one) * part;
    two += (one - two) * part;
    return two;
  };
}

/** Far off, and long: it rolls between the houses. */
function thunder() {
  return shot([81, 82].map((seed) => {
    const random = seeded(seed);
    // Both ears hear the same strokes, each through other air.
    const strokes = seeded(80);
    const blows = Array.from({ length: 11 }, (_, at) => ({ at: 0.05 + strokes() * at * 0.36, loud: (0.5 + strokes()) * Math.exp(-at * 0.12), dies: 1.6 + strokes() * 2.5 }));
    const rumble = pink(random);
    const open = sweeper();
    return draw(6.5, (now) => {
      const loud = blows.reduce((all, blow) => (now > blow.at ? all + blow.loud * Math.min(1, (now - blow.at) * 18) * Math.exp(-(now - blow.at) * blow.dies) : all), 0);
      return open(rumble(), 90 + 260 * Math.exp(-now * 0.9)) * loud;
    });
  }), 1.2);
}

/**
 * What a place answers to a single clap.
 *
 * @param {number} seconds until it is quiet
 * @param {readonly number[]} walls when its first clear echoes come
 * @param {number} dull how fast the top of it dies
 */
const room = (seconds, walls, dull) => () => {
  const made = [91, 92].map((seed) => {
    const random = seeded(seed);
    const hiss = white(random);
    const open = sweeper();
    const tail = draw(seconds, (now) => open(hiss(), 400 + 9000 * Math.exp(-now * dull)) * Math.min(1, now / 0.02) * Math.exp((-now * 6) / seconds) * 0.35);
    walls.forEach((at, wall) => add(tail, draw(0.004, (now) => Math.exp(-now * 900)), at * (1 + random() * 0.05), 0.75 ** wall));
    return tail;
  });
  // So that it gives back about as much as goes in.
  const power = Math.sqrt(made[0].reduce((sum, sample) => sum + sample * sample, 0));
  return made.map((samples) => samples.map((sample) => sample / power));
};

/** @satisfies {Record<string, () => Samples[]>} */
export const NOISES = {
  road,
  wet,
  wind,
  rain,
  city,
  skid,
  crash: crash(false),
  scrape: crash(true),
  horn: horn(415, 522),
  'horn-low': horn(311, 392),
  'pop-1': pop(61),
  'pop-2': pop(62),
  'pop-3': pop(63),
  valve,
  gear,
  whoosh,
  zip,
  nitro,
  tick,
  spring,
  landing,
  radio,
  coin,
  slide,
  over,
  gate: bells([69, 73, 76, 81], 0.075, 3.4),
  ready: bells([81, 88], 0.07, 6),
  thunder,
  // House fronts sixteen meters apart, so an echo from each side and back again.
  street: room(1.5, [0.021, 0.034, 0.055, 0.083, 0.117], 3.2),
  hall: room(2.1, [0.013, 0.029, 0.041], 1.8),
};

/** Whether a sound may go round without end. */
export const LOOPS = Object.freeze(new Set(['road', 'wet', 'wind', 'rain', 'city', 'skid']));

