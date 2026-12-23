import { MOUNTS, RACKS, RAISE } from './crafts.js';
import { DEPTHS } from './depths.js';
import { FLEET } from './fleet.js';

/**
 * Where the craft of the Warp game and the fleets of the Nova game have their pictures taken:
 * each, in its paint, under the sky it flies in, from every angle it banks, rolls and tumbles
 * through. A worker takes them one after another, the one a frame is waiting for first; a craft
 * is shown from the nearest angle there is until then. Where there is no worker there are no
 * pictures, and everything is drawn plainly instead.
 *
 * @import { CraftKind } from '../../domain/types.js'
 * @import { DepthKind } from './depths.js'
 * @import { FleetKind, FleetModel } from './fleet.js'
 * @import { Light, Pose, Rgb } from './render.js'
 * @import { CraftOrder, FigureOrder, Order, Print, Subject } from './worker.js'
 *
 * @typedef {object} Sitter a craft to be pictured
 * @property {CraftKind} kind
 * @property {string} paint "r, g, b"
 * @property {string} glow "r, g, b"
 * @property {string} decal
 * @property {number} rockets
 *
 * @typedef {object} Figure something of the Nova game's or of the Abyss's to be pictured
 * @property {FleetKind | DepthKind} kind
 * @property {string} paint "r, g, b"
 * @property {string} glow "r, g, b"
 * @property {number} [kit] what it carries
 *
 * @typedef {object} Shot a picture of a craft, ready to draw
 * @property {HTMLCanvasElement} canvas
 * @property {number} x where the craft's middle is in it, in pixels
 * @property {number} y
 * @property {number} scale pixels to one of the craft's units
 * @property {number} roll how far it rolls in the picture, in radians
 * @property {number} [age] how far a sky has come up since it was painted, from 0 to 1
 *
 * @typedef {object} Session the pictures of one craft, under one sky, at one size
 * @property {string} key
 * @property {string} who the craft, whatever its size, whatever it carries and whatever sky it is under
 * @property {Omit<CraftOrder, 'pose'> | Omit<FigureOrder, 'pose'>} order
 * @property {(roll: number) => Pose} pose
 * @property {readonly number[]} rolls
 * @property {Map<number, Shot>} shots by which of the rolls they show
 * @property {Set<number>} taking those being taken
 * @property {number} asked which of its rolls was last asked for
 *
 * @typedef {{ postMessage: (order: Order) => void, onmessage: ((event: { data: Print }) => void) | null, onerror: ((event: unknown) => void) | null, terminate: () => void }} Assistant the worker
 */

const TURN = Math.PI * 2;
/** Orders the worker has at once, so it never waits for the next frame to be given one. */
const IN_HAND = 2;
/**
 * Sessions whose pictures are kept: both sizes of five rivals, and the player's with fewer and
 * fewer rockets; or everything that flies in two sectors.
 */
const MOST_SESSIONS = 30;
/** The Abyss's are many and small: everything on a floor, each step of its walk, and the three friends. */
const MOST_CROWDED = 72;
/** @type {Readonly<Record<FleetKind | DepthKind, FleetModel>>} */
const MODELS = Object.freeze({ ...FLEET, ...DEPTHS });
/** Skies, horizons and what stands beside the lanes, those of two courses, and the fire of six craft. */
const MOST_STILLS = 58;
/** The hangar's eight craft, and the last few paints tried on them. */
const MOST_PORTRAITS = 15;
/** How much smaller than a portrait the sketch before it is: a seventh of the work. */
const SKETCH = 0.38;
/**
 * When a still is taken: whenever there is time; as soon as every figure has its first picture;
 * or ahead of everything, because somebody is looking at where it will be.
 */
export const URGENCY = Object.freeze({ whenever: 0, soon: 1, now: 2 });
/** Pictures of a craft are scaled in steps this large, so a board resized a little keeps them. */
const SCALE_STEP = 0.1;

/**
 * The rolls a craft is pictured at, level first and then farther and farther over: close
 * together as far as it banks, farther apart round the rest of a roll.
 *
 * @param {number} step radians between them as far as `banks`
 * @param {number} banks
 * @param {number} round radians between them beyond that
 * @returns {number[]}
 */
function rollsBy(step, banks, round) {
  const rolls = [0];

  for (let roll = step; roll <= banks + 0.001; roll += step) {
    rolls.push(roll, -roll);
  }

  for (let roll = banks + round; roll < TURN - banks - round * 0.4; roll += round) {
    rolls.push(roll);
  }

  return rolls;
}

/** The player's craft is seen the whole race long; a rival is smaller, and there are five. */
const ROLLS = Object.freeze({ near: rollsBy(0.07, 0.42, TURN / 24), far: rollsBy(0.17, 0.34, TURN / 10) });

/** @param {number} count @returns {number[]} so many angles, evenly round a whole turn */
const round = (count) => Array.from({ length: count }, (_, index) => (index / count) * TURN);

/** The angles each of the Nova game's figures is seen from, by how it turns. */
/** @type {Readonly<Record<FleetModel['turns'], readonly number[]>>} */
const TURNS = Object.freeze({ ship: rollsBy(0.09, 0.45, TURN / 22), roll: [0, 0.13, -0.13, 0.26, -0.26, 0.39, -0.39], yaw: round(16), turn: round(12), slow: round(10), sway: [0, 0.2, -0.2, 0.4, -0.4], few: round(4), one: [0] });

/** @param {number} angle @returns {number} the same angle, from half a turn one way to half the other */
const wrapped = (angle) => angle - TURN * Math.round(angle / TURN);

/** @param {string} rgb "r, g, b" */
const parsed = (rgb) => /** @type {Rgb} */ (/** @type {unknown} */ (rgb.split(',').map(Number)));

export class CraftStudio {
  /**
   * @param {object} options
   * @param {() => HTMLCanvasElement} options.createCanvas
   * @param {() => Assistant} options.createWorker
   */
  constructor({ createCanvas, createWorker }) {
    this.createCanvas = createCanvas;
    /** Board pixels to a unit of the board: pictures are taken as sharp as they are shown. */
    this.scale = 1;
    /** @type {Map<string, Session>} the least recently shown first */
    this.sessions = new Map();
    /** @type {Map<string, string>} the session a craft last had a picture from */
    this.last = new Map();
    /** @type {Map<number, (print: Print) => void>} */
    this.waiting = new Map();
    /** @type {{ order: Subject, done: (shot: Shot) => void } | null} */
    this.portrait = null;
    /** The sitting asked for last: a picture from one before it is not wanted any more. */
    this.sitting = '';
    /** @type {Map<string, Shot>} the portraits taken, the earliest first */
    this.album = new Map();
    /** @type {Map<string, { order: Subject, shot: Shot | null, sent: boolean, urgency: number }>} the least recently shown first */
    this.stills = new Map();
    this.orders = 0;
    /** How many sessions are kept. */
    this.room = MOST_SESSIONS;
    this.createWorker = createWorker;
    /** @type {Assistant | null} */
    this.worker = null;
    /** Whether there can be no worker here. */
    this.shut = false;
  }

  /**
   * Whether pictures are to be had. The worker is only started once the first is asked for, so
   * a visit without a race never pays for it.
   */
  opens() {
    if (!this.worker && !this.shut) {
      try {
        this.worker = this.createWorker();
        this.worker.onmessage = ({ data }) => this.receive(data);
        this.worker.onerror = () => this.close();
      } catch {
        this.shut = true;
      }
    }

    return this.worker !== null;
  }

  close() {
    this.worker?.terminate();
    this.worker = null;
    this.shut = true;
    this.waiting.clear();
    this.sessions.clear();
    this.stills.clear();
  }

  /**
   * A craft as it rolls now, or as near to that as there is a picture of.
   *
   * @param {Sitter} sitter
   * @param {{ key: string, light: Light }} sky
   * @param {number} size how large it is shown, in board units to one of its own
   * @param {'near' | 'far'} [angles]
   * @param {number} [roll] radians
   * @returns {Shot | null} null while there is none
   */
  shot(sitter, sky, size, angles = 'near', roll = 0) {
    if (!this.opens()) {
      return null;
    }

    return this.turned(this.sessionOf(sitter, sky, size, angles), roll);
  }

  /**
   * One of the Nova game's figures as it is turned now, or as near to that as there is a picture
   * of: a ship as it banks, a rock as it spins.
   *
   * @param {Figure} figure
   * @param {{ key: string, light: Light }} sky
   * @param {number} size how large it is shown, in board units to one of its own
   * @param {number} [turn] radians
   * @returns {Shot | null} null while there is none
   */
  figure({ kind, paint, glow, kit = 0 }, sky, size, turn = 0) {
    if (!this.opens()) {
      return null;
    }

    this.room = kind in DEPTHS ? MOST_CROWDED : MOST_SESSIONS;
    const { raise, yaw, turns, span } = MODELS[kind];
    const scale = this.fineness(size);
    const who = `${kind} ${paint} ${glow}`;

    return this.turned(this.session(who, `${who} ${scale.toFixed(1)} ${kit} ${sky.key}`, () => ({
      order: { what: 'figure', kind, kit, scale, light: sky.light, livery: { paint: parsed(paint), glow: parsed(glow), decal: 'none', span } },
      pose: (/** @type {number} */ by) => (turns === 'ship' || turns === 'roll' ? { raise, yaw, roll: by } : { raise, yaw: yaw + by }),
      rolls: TURNS[turns],
    })), turn);
  }

  /** @param {number} size board units to one of a model's own @returns {number} pixels to one of them */
  fineness(size) {
    return Math.max(SCALE_STEP * 2, Math.round((size * this.scale) / SCALE_STEP) * SCALE_STEP);
  }

  /**
   * @param {Session} session
   * @param {number} roll radians
   * @returns {Shot | null}
   */
  turned(session, roll) {
    const wanted = nearest(session.rolls, roll, () => true);
    session.asked = wanted;
    this.pump();

    const ready = nearest(session.rolls, roll, (index) => session.shots.has(index));
    const before = this.sessions.get(this.last.get(session.who) ?? '');
    const kept = before && before !== session ? nearest(before.rolls, roll, (index) => before.shots.has(index)) : -1;

    // A picture from before the sky or the load changed, if it shows the roll better.
    if (before && kept >= 0 && (ready < 0 || apart(before.rolls[kept], roll) + 0.1 < apart(session.rolls[ready], roll))) {
      return before.shots.get(kept) ?? null;
    }

    if (ready < 0) {
      return null;
    }

    if (session.shots.size === session.rolls.length) {
      this.last.set(session.who, session.key);
    }

    return session.shots.get(ready) ?? null;
  }

  /**
   * @param {Sitter} sitter
   * @param {{ key: string, light: Light }} sky
   * @param {number} size
   * @param {'near' | 'far'} angles
   * @returns {Session}
   */
  sessionOf(sitter, sky, size, angles) {
    const { kind, paint, glow, decal } = sitter;
    const rockets = Math.min(sitter.rockets, RACKS);
    const scale = this.fineness(size);
    const who = `${kind} ${paint} ${glow} ${decal} ${angles}`;

    return this.session(who, `${who} ${scale.toFixed(1)} ${rockets} ${sky.key}`, () => ({
      order: { what: 'craft', kind, rockets, scale, light: sky.light, livery: { paint: parsed(paint), glow: parsed(glow), decal, span: MOUNTS[kind].tip[0] } },
      pose: (/** @type {number} */ roll) => ({ raise: RAISE, roll }),
      rolls: ROLLS[angles],
    }));
  }

  /**
   * The session of that key, begun if it has not been.
   *
   * @param {string} who
   * @param {string} key
   * @param {() => Pick<Session, 'order' | 'pose' | 'rolls'>} begin
   * @returns {Session}
   */
  session(who, key, begin) {
    const known = this.sessions.get(key);

    if (known) {
      // The most recently shown last.
      this.sessions.delete(key);
      this.sessions.set(key, known);
      return known;
    }

    /** @type {Session} */
    const session = {
      key,
      who,
      ...begin(),
      shots: new Map(),
      taking: new Set(),
      asked: 0,
    };
    // The session it moves on from, however little of it there is: the board may only have become
    // coarser, and a picture of any size will do until its own is there.
    const before = [...this.sessions].reverse().find(([, other]) => other.who === who && other.shots.size > 0);

    if (before) {
      this.last.set(who, before[0]);
    }

    this.sessions.set(key, session);

    for (const [oldest] of this.sessions) {
      if (this.sessions.size <= this.room) {
        break;
      }
      this.sessions.delete(oldest);
    }

    return session;
  }

  /**
   * One picture for the hangar, from any side, ahead of everything else: a small sketch first,
   * which is there in a moment, and then the picture itself. Only the last one asked for is
   * taken, and one taken before is there at once.
   *
   * @param {Sitter} sitter
   * @param {Light} light
   * @param {Pose} pose
   * @param {number} scale pixels to one of the craft's units
   * @param {(shot: Shot) => void} done
   * @returns {boolean} whether it will be taken
   */
  sit({ kind, paint, glow, decal, rockets }, light, pose, scale, done) {
    if (!this.opens()) {
      return false;
    }

    /** @type {Subject} */
    const order = { what: 'craft', kind, rockets: Math.min(rockets, RACKS), livery: { paint: parsed(paint), glow: parsed(glow), decal, span: MOUNTS[kind].tip[0] }, light, pose, scale };
    const key = JSON.stringify(order);
    const taken = this.album.get(key);
    this.sitting = key;

    if (taken) {
      this.portrait = null;
      done(taken);
      return true;
    }

    this.portrait = {
      order: { ...order, scale: scale * SKETCH },
      done: (sketch) => {
        if (this.sitting !== key) {
          return;
        }

        done(sketch);
        this.portrait = {
          order,
          done: (shot) => {
            this.keep(key, shot);

            if (this.sitting === key) {
              done(shot);
            }
          },
        };
      },
    };
    this.pump();
    return true;
  }

  /**
   * @param {string} key
   * @param {Shot} portrait
   */
  keep(key, portrait) {
    this.album.set(key, portrait);

    for (const [earliest] of this.album) {
      if (this.album.size <= MOST_PORTRAITS) {
        break;
      }
      this.album.delete(earliest);
    }
  }

  /**
   * A picture that has only the one side to it: a sky, or something beside the lane.
   *
   * @param {string} key what it shows
   * @param {() => Subject} order
   * @param {number} [urgency] one of `URGENCY`
   * @returns {Shot | null} null until it is there
   */
  still(key, order, urgency = URGENCY.whenever) {
    if (!this.opens()) {
      return null;
    }

    const known = this.stills.get(key) ?? { order: order(), shot: null, sent: false, urgency };
    // The most recently shown last.
    this.stills.delete(key);
    this.stills.set(key, known);

    for (const [oldest] of this.stills) {
      if (this.stills.size <= MOST_STILLS) {
        break;
      }
      this.stills.delete(oldest);
    }

    if (!known.shot) {
      this.pump();
    }

    return known.shot;
  }

  /** Keeps the worker busy: a portrait first, then what is shown now, then the rest. */
  pump() {
    while (this.worker && this.waiting.size < IN_HAND) {
      if (this.portrait) {
        const { order, done } = this.portrait;
        this.portrait = null;
        this.send(order, done, 0);
        continue;
      }

      const next = this.next();

      if (!next) {
        return;
      }

      if (!Array.isArray(next)) {
        next.sent = true;
        this.send(next.order, (shot) => {
          next.shot = shot;
        }, 0);
        continue;
      }

      const [session, index] = next;
      const roll = session.rolls[index];
      session.taking.add(index);
      this.send({ ...session.order, pose: session.pose(roll) }, (shot) => {
        session.taking.delete(index);
        session.shots.set(index, shot);
      }, roll);
    }
  }

  /** @returns {[Session, number] | { order: Subject, shot: Shot | null, sent: boolean, urgency: number } | null} the picture most wanted, or null if there is every one */
  next() {
    const sessions = [...this.sessions.values()].reverse();
    /** @param {Session} session @param {number} index */
    const missing = (session, index) => !session.shots.has(index) && !session.taking.has(index);
    /** @param {number} urgency at least this */
    const still = (urgency) => [...this.stills.values()].find((one) => !one.sent && one.urgency >= urgency);
    const portrait = still(URGENCY.now);

    if (portrait) {
      return portrait;
    }

    for (const session of sessions) {
      if (session.shots.size === 0 && missing(session, 0)) {
        return [session, 0];
      }
    }

    const soon = still(URGENCY.soon);

    if (soon) {
      return soon;
    }

    for (const session of sessions) {
      if (missing(session, session.asked)) {
        return [session, session.asked];
      }
    }

    const other = still(URGENCY.whenever);

    if (other) {
      return other;
    }

    for (const session of sessions) {
      const index = session.rolls.findIndex((_, at) => missing(session, at));

      if (index >= 0) {
        return [session, index];
      }
    }

    return null;
  }

  /**
   * @param {Subject} order
   * @param {(shot: Shot) => void} done
   * @param {number} roll
   */
  send(order, done, roll) {
    const id = this.orders;
    this.orders += 1;
    this.waiting.set(id, (print) => done({ canvas: this.mounted(print), x: print.x, y: print.y, scale: order.scale, roll }));
    this.worker?.postMessage({ ...order, id });
  }

  /** @param {Print} print */
  receive(print) {
    const done = this.waiting.get(print.id);
    this.waiting.delete(print.id);
    done?.(print);
    this.pump();
  }

  /**
   * @param {Print} print
   * @returns {HTMLCanvasElement} the picture, on a canvas
   */
  mounted({ width, height, data }) {
    const canvas = this.createCanvas();
    canvas.width = width;
    canvas.height = height;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    const image = ctx.createImageData(width, height);
    image.data.set(data);
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
}

/** @param {number} a @param {number} b @returns {number} how far apart two rolls are, in radians */
function apart(a, b) {
  return Math.abs(wrapped(a - b));
}

/**
 * @param {readonly number[]} rolls
 * @param {number} roll
 * @param {(index: number) => boolean} among
 * @returns {number} which of them is nearest to the roll, or -1 if there is none
 */
function nearest(rolls, roll, among) {
  let best = -1;
  let least = Infinity;

  for (let index = 0; index < rolls.length; index += 1) {
    const far = apart(rolls[index], roll);

    if (far < least && among(index)) {
      best = index;
      least = far;
    }
  }

  return best;
}
