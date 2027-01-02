import { filterOf, gainOf, roomOf, sideOf, sourceOf } from './audio-nodes.js';
import { engineName } from './bakery.js';
import { TURNS } from './engine-note.js';
import { Gearbox, IDLE, RED } from './gearbox.js';
import { LOOPS } from './noises.js';
import { PACE } from './rules.js';

/**
 * What is heard on the street: the player's engine and tires, the wind, the cars about, the weather,
 * and whatever happens. The loops run all the time; each frame only turns them up and down.
 *
 * @import { Bank } from './bakery.js'
 * @import { Drive, DriveEvent, Intent, TrafficCar } from './rules.js'
 * @import { RunEvent } from './run.js'
 *
 * @typedef {object} Loop
 * @property {AudioBufferSourceNode} source
 * @property {GainNode} level
 *
 * @typedef {object} Neighbor a car that is near enough to be heard
 * @property {number | null} id
 * @property {Loop} engine
 * @property {Loop} tires
 * @property {BiquadFilterNode} far
 * @property {GainNode} level
 * @property {StereoPannerNode} side
 */

const NEIGHBORS = 4;
/** Cars farther than this are part of the city. */
const HEARD = 48;
/** The speed of sound; the bend in pitch as a car goes by is drawn a little stronger than it is. */
const SOUND = 343;
const BEND = 2.4;
/** Tokens one after another ring up a scale of five notes. */
const COINS = Object.freeze([0, 2, 4, 7, 9, 12, 14, 16].map((note) => 2 ** (note / 12)));
/** From here on the road is wet, and from here on it rains, by the stage of the picture. */
export const WET = 3;
export const RAIN = 5;

/** @param {number} value @param {number} [least] @param {number} [most] */
const clamp = (value, least = 0, most = 1) => Math.min(most, Math.max(least, value));

export class StreetSound {
  /**
   * @param {BaseAudioContext} context
   * @param {AudioNode} out
   * @param {Bank} bank
   * @param {() => number} random
   */
  constructor(context, out, bank, random) {
    this.context = context;
    this.out = out;
    this.bank = bank;
    this.random = random;
    this.gearbox = new Gearbox();
    /** The house fronts, which answer. */
    this.street = roomOf(context, bank.get('street'));
    this.street.connect(out);

    // The engine is behind the driver and a wall: how much of its top gets through is up to the throttle.
    this.engine = filterOf(context, 'lowpass', 2000, 0.5);
    this.engine.connect(out);
    this.engine.connect(gainOf(context, 0.16)).connect(this.street);
    this.starts = context.currentTime + 0.05;
    this.notes = TURNS.map((turns) => /** @type {const} */ ([0, 1]).map((load) => this.loop(engineName(turns, load), this.engine)));
    /** @type {Record<string, Loop>} */
    this.loops = Object.fromEntries([...LOOPS].map((name) => [name, this.loop(name, out)]));
    /** @type {Neighbor[]} */
    this.neighbors = Array.from({ length: NEIGHBORS }, () => {
      const far = filterOf(context, 'lowpass', 3000, 0.3);
      const level = gainOf(context, 0);
      const side = sideOf(context, 0);
      far.connect(level).connect(side).connect(out);
      return { id: null, engine: this.loop('traffic', far), tires: this.loop('road', far), far, level, side };
    });

    this.time = 0;
    this.coins = 0;
    this.coined = -Infinity;
    this.speed = 0;
    /** How hard it brakes, to keep what was before a bump. */
    this.slowing = 0;
    /** @type {Set<number>} the cars that have been gone by, till they are far again */
    this.gone = new Set();
    this.honked = -10;
    this.thunder = 9 + random() * 15;
    this.stray = 12 + random() * 20;
  }

  /** @param {string} name @param {AudioNode} out @returns {Loop} silent at first */
  loop(name, out) {
    const { context } = this;
    const buffer = this.bank.get(name);
    const source = sourceOf(context, buffer, 1, true);
    const level = gainOf(context, 0);
    source.connect(level).connect(out);
    // The engine's loops keep step only if they start together, from their beginning.
    source.start(this.starts, name.startsWith('engine:') ? 0 : this.random() * buffer.duration);
    return { source, level };
  }

  /**
   * Something that happens once.
   *
   * @param {string} name
   * @param {number} gain
   * @param {{ rate?: number, right?: number, after?: number, echo?: number, long?: number }} [how] `after` and `long` in seconds; `echo` is how much the houses answer
   */
  once(name, gain, { rate = 1, right = 0, after = 0, echo = 0, long } = {}) {
    const { context } = this;
    const source = sourceOf(context, this.bank.get(name), rate);
    const level = gainOf(context, gain);
    const side = sideOf(context, clamp(right, -1));
    const time = context.currentTime + after;
    source.connect(level).connect(side).connect(this.out);

    if (echo > 0) {
      side.connect(gainOf(context, echo)).connect(this.street);
    }

    source.start(time);

    if (long) {
      level.gain.setValueAtTime(gain, time + long);
      level.gain.setTargetAtTime(0, time + long, 0.012);
      source.stop(time + long + 0.08);
    }
  }

  /** @param {AudioParam} param @param {number} value @param {number} [slow] how long it takes to get most of the way */
  turn(param, value, slow = 0.05) {
    param.setTargetAtTime(value, this.context.currentTime, slow);
  }

  /**
   * @param {Drive} drive
   * @param {Intent} intent
   * @param {readonly (DriveEvent | RunEvent)[]} events since the last time
   * @param {number} stage of the picture, which tells the weather
   * @param {number} seconds since the last time
   */
  update(drive, intent, events, stage, seconds) {
    const gain = seconds > 0 ? (drive.speed - this.speed) / seconds : 0;
    this.slowing += ((intent.throttle < 0 ? clamp(-gain / 22) : 0) - this.slowing) * (1 - Math.exp(-seconds * 12));

    for (const event of events) {
      if (event.type === 'bump') {
        this.bump(drive, event);
      } else {
        this.tell(event);
      }
    }

    this.hum(drive.speed, intent.throttle, seconds);
    this.roll(drive, stage);
    this.pass(drive, stage);
    this.weather(stage, seconds);
    this.speed = drive.speed;
  }

  /** How the run goes. @param {DriveEvent | RunEvent} event */
  tell(event) {
    if (event.type === 'close') {
      this.once('zip', 0.34, { rate: 0.95 + this.random() * 0.12, right: event.side * 0.7, echo: 0.12 });
    } else if (event.type === 'thread') {
      this.once('zip', 0.3, { right: -0.8 });
      this.once('zip', 0.3, { rate: 1.12, right: 0.8, after: 0.07 });
    } else if (event.type === 'nitro') {
      this.once('nitro', event.full ? 0.56 : 0.42, { rate: event.full ? 0.84 : 1, echo: 0.14 });
    } else if (event.type === 'smash') {
      this.once('crash', 0.5, { rate: 1.12 + this.random() * 0.12, echo: 0.3 });
      this.once('zip', 0.2, { rate: 0.7, after: 0.05 });
    } else if (event.type === 'jump' || event.type === 'bounce') {
      this.once('spring', event.type === 'jump' ? 0.34 : 0.28, { rate: event.type === 'jump' ? 1 : 1.3, echo: 0.2 });
    } else if (event.type === 'slide') {
      this.once('slide', 0.2, { rate: 1.15, right: -event.way * 0.3, echo: 0.1 });
    } else if (event.type === 'spark') {
      this.once('ready', 0.15, { rate: [0, 0.75, 1, 1.335][event.tier] });
    } else if (event.type === 'drift') {
      this.once('nitro', 0.16 + 0.07 * event.tier, { rate: 1.45 - 0.12 * event.tier, echo: 0.14 });
      this.once('zip', 0.14, { rate: 0.85, after: 0.03 });
    } else if (event.type === 'land') {
      this.once('landing', 0.55, { echo: 0.12 });
    } else if (event.type === 'take' && event.kind === 'token') {
      // Up a scale, for as long as one follows upon the other.
      this.coins = this.time - this.coined < 1.2 ? Math.min(COINS.length - 1, this.coins + 1) : 0;
      this.coined = this.time;
      this.once('coin', 0.17, { rate: COINS[this.coins], echo: 0.1 });
    } else if (event.type === 'take' && event.kind !== 'token') {
      this.once('ready', 0.24, { rate: { nitro: 1, shield: 0.8, time: 1.26 }[event.kind], echo: 0.15 });
    } else if (event.type === 'ram') {
      this.once('crash', 0.62, { rate: 0.9 + this.random() * 0.1, echo: 0.3 });
      this.once('landing', 0.5);
    } else if (event.type === 'slip') {
      this.once(event.saved ? 'ready' : 'slide', event.saved ? 0.24 : 0.4, { rate: event.saved ? 0.7 : 1, echo: 0.12 });
    } else if (event.type === 'radio') {
      this.once('radio', 0.2);
    } else if (event.type === 'filled') {
      this.once('ready', 0.16, { rate: event.full ? 1.5 : 1 });
    } else if (event.type === 'gate' || event.type === 'start') {
      this.once('gate', event.type === 'gate' ? 0.36 : 0.24, { rate: event.type === 'gate' ? 1 : 0.75, echo: 0.2 });
    } else if (event.type === 'dare') {
      this.once('ready', 0.26, { rate: 0.75 });
      this.once('ready', 0.26, { after: 0.12 });
    } else if (event.type === 'tick') {
      this.once('tick', 0.24, { rate: event.left <= 1 ? 1.335 : 1 });
    } else if (event.type === 'over' && event.won) {
      COINS.slice(0, 5).forEach((rate, at) => this.once('coin', 0.3, { rate, after: at * 0.11, echo: 0.3 }));
      this.once('gate', 0.4, { echo: 0.3 });
    } else if (event.type === 'over') {
      this.once('over', 0.4, { echo: 0.25 });
    }
  }

  /** The player's engine. @param {number} speed @param {number} throttle @param {number} seconds */
  hum(speed, throttle, seconds) {
    const { gearbox, random } = this;

    for (const event of gearbox.update(speed, throttle, seconds)) {
      if (event === 'lift') {
        this.once('valve', 0.2, { rate: 0.94 + random() * 0.12, echo: 0.15 });

        for (let bang = 0, after = 0.09; bang < 2 + random() * 4; bang += 1, after += 0.04 + random() * 0.13) {
          this.once(`pop-${1 + Math.floor(random() * 3)}`, 0.14 + random() * 0.2, { rate: 0.8 + random() * 0.5, right: random() * 0.4 - 0.2, after, echo: 0.35 });
        }
      } else {
        this.once('gear', 0.16, { rate: 0.95 + random() * 0.1 });

        if (event === 'up' && gearbox.load > 0.7) {
          this.once('valve', 0.09, { rate: 1.15 + random() * 0.1 });
          this.once(`pop-${1 + Math.floor(random() * 3)}`, 0.2, { rate: 0.75 + random() * 0.2, after: 0.05, echo: 0.3 });
        }
      }
    }

    // No engine turns quite evenly.
    this.time += seconds;
    const turns = gearbox.turns * (1 + 0.003 * Math.sin(this.time * 7.3) + 0.002 * Math.sin(this.time * 17.9));
    const { load } = gearbox;
    const above = TURNS.findIndex((made) => made >= turns);
    const top = above < 0 ? TURNS.length - 1 : Math.max(1, above);
    const part = clamp((turns - TURNS[top - 1]) / (TURNS[top] - TURNS[top - 1]));
    const loud = 0.16 + 0.34 * load + 0.24 * clamp((turns - IDLE) / (RED - IDLE));

    this.notes.forEach((pair, at) => {
      const near = at === top ? part : at === top - 1 ? 1 - part : 0;
      pair.forEach(({ source, level }, loaded) => {
        this.turn(level.gain, near * loud * (loaded ? load : 1 - load), 0.018);
        this.turn(source.playbackRate, turns / TURNS[at], 0.018);
      });
    });
    this.turn(this.engine.frequency, 900 + 1500 * (turns / RED) + 5200 * load * (turns / RED), 0.04);
  }

  /** Tires, wind and brakes. @param {Drive} drive @param {number} stage */
  roll({ speed, drift, slew, shaken }, stage) {
    const { road, wet, wind, skid } = this.loops;
    const fast = clamp(speed / PACE.top);
    const soaked = stage >= WET;
    this.turn(road.level.gain, fast * (soaked ? 0.16 : 0.34));
    this.turn(road.source.playbackRate, 0.6 + 0.55 * fast);
    this.turn(wet.level.gain, soaked ? fast ** 1.3 * 0.22 : 0);
    this.turn(wet.source.playbackRate, 0.75 + 0.4 * fast);
    this.turn(wind.level.gain, fast ** 2.2 * 0.32);
    this.turn(wind.source.playbackRate, 0.7 + 0.55 * fast);

    // Hard on the brakes, or thrown across at speed. Water lets rubber slide without a cry.
    const aside = clamp((Math.abs(drift) - 5.5) / 6) * clamp((speed - 24) / 10);
    const slides = Math.max(clamp((this.slowing - 0.55) * 2) * clamp((speed - 3) / 9), aside * 0.55, Math.abs(slew) * clamp((speed - 12) / 10) * (soaked ? 1.3 : 0.7), shaken > 0.95 ? 0.6 : 0);
    this.turn(skid.level.gain, slides * (soaked ? 0.09 : 0.26), 0.025);
    this.turn(skid.source.playbackRate, 0.82 + 0.3 * fast - 0.1 * Math.abs(slew), 0.08);
  }

  /** The cars about. @param {Drive} drive @param {number} stage */
  pass(drive, stage) {
    const near = drive.cars
      .map((car) => ({ car, ahead: car.z - drive.distance, right: car.x - drive.x }))
      .filter(({ ahead }) => Math.abs(ahead) < HEARD)
      .sort((one, other) => Math.abs(one.ahead) - Math.abs(other.ahead))
      .slice(0, NEIGHBORS);

    for (const neighbor of this.neighbors) {
      if (!near.some(({ car }) => car.id === neighbor.id)) {
        neighbor.id = null;
        this.turn(neighbor.level.gain, 0, 0.08);
      }
    }

    for (const { car, ahead, right } of near) {
      const neighbor = this.neighbors.find(({ id }) => id === car.id) ?? this.neighbors.find(({ id }) => id === null);

      if (neighbor) {
        neighbor.id = car.id;
        this.beside(neighbor, car, ahead, right, drive.speed, stage);
      }

      const closing = drive.speed - car.speed;

      if (ahead < 3.5 && ahead > -6 && closing > 5 && !this.gone.has(car.id)) {
        this.gone.add(car.id);
        this.once('whoosh', clamp(closing / 26) * (car.kind === 'van' ? 0.62 : 0.46), { rate: 0.8 + closing / 40, right: Math.sign(right) * 0.75 });
      } else if (Math.abs(ahead) > 20) {
        this.gone.delete(car.id);
      }
    }
  }

  /** @param {Neighbor} neighbor @param {TrafficCar} car @param {number} ahead @param {number} right @param {number} speed @param {number} stage */
  beside({ engine, tires, far, level, side }, car, ahead, right, speed, stage) {
    const away = Math.hypot(ahead, right);
    const coming = ((speed - car.speed) * ahead) / Math.max(1, away);
    const bend = 1 + (coming * BEND) / SOUND;
    const van = car.kind === 'van';
    this.turn(level.gain, 1 / (1 + (away / 6.5) ** 2) - 1 / (1 + (HEARD / 6.5) ** 2));
    this.turn(side.pan, clamp((right / Math.max(3, away)) * 0.85, -1));
    this.turn(far.frequency, 500 + 6500 / (1 + away / 7));
    this.turn(engine.level.gain, van ? 0.42 : 0.28);
    this.turn(engine.source.playbackRate, (van ? 0.42 : 0.6) * (0.7 + car.speed / 30) * bend);
    this.turn(tires.level.gain, (stage >= WET ? 0.55 : 0.4) * clamp(car.speed / 16));
    this.turn(tires.source.playbackRate, (stage >= WET ? 1.7 : 1) * (0.7 + car.speed / 40) * bend);
  }

  /** @param {Drive} drive @param {Extract<DriveEvent, { type: 'bump' }>} event */
  bump(drive, { id, side }) {
    const { context, random } = this;
    const car = drive.cars.find((one) => one.id === id);
    const right = car ? clamp((car.x - drive.x) / 3, -1) : 0;
    const hard = clamp((this.speed - (car?.speed ?? 0)) / 22, 0.35);
    this.once(side ? 'scrape' : 'crash', 0.42 + 0.4 * hard, { rate: 1.08 - 0.16 * hard + random() * 0.08, right: side ? right * 0.6 : 0, echo: 0.22 });

    // Whoever was hit has something to say about it, though not every time.
    if (context.currentTime - this.honked > 3.5 && random() < 0.8) {
      this.honked = context.currentTime;
      const name = car?.kind === 'van' ? 'horn-low' : 'horn';
      const rate = 0.94 + random() * 0.12;
      this.once(name, 0.17, { rate, right: right * 0.5, after: 0.45, echo: 0.4, long: 0.16 });
      this.once(name, 0.17, { rate, right: right * 0.6, after: 0.72, echo: 0.4 });
    }
  }

  /** @param {number} stage @param {number} seconds */
  weather(stage, seconds) {
    const { random } = this;
    const { rain, city } = this.loops;
    const pours = stage >= RAIN;
    this.turn(rain.level.gain, pours ? 0.3 : 0, 0.6);
    this.turn(city.level.gain, 0.15, 0.6);
    this.thunder -= pours ? seconds : 0;
    this.stray -= seconds;

    if (this.thunder <= 0) {
      this.thunder = 30 + random() * 45;
      this.once('thunder', 0.3 + random() * 0.3, { rate: 0.8 + random() * 0.35, right: random() - 0.5 });
    }

    // Somebody blocks away.
    if (this.stray <= 0) {
      this.stray = 22 + random() * 40;
      this.once(random() < 0.5 ? 'horn' : 'horn-low', 0.012, { rate: 0.9 + random() * 0.2, right: random() * 1.6 - 0.8, echo: 3.2, long: 0.2 + random() * 0.4 });
    }
  }
}
