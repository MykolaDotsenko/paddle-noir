import { laneX, ROAD } from './rules.js';

/**
 * The plan of the city: which house stands where, what it is made of and what hangs on it. Plain
 * lists of parts, with no picture in them, and the same ones every time, for the seed is fixed.
 *
 * A block is 100 meters of street: 87 of houses, then a crossing. Eight are planned, and they come
 * round again and again. In a block x runs across the street and y up, as in the scene, and -z
 * ahead, from 0 where the block begins to -100 where the next one does.
 *
 * @typedef {'brick' | 'plaster' | 'panel' | 'office'} Facade
 * @typedef {Facade | 'trim' | 'glass' | 'shop' | 'metal' | 'awning' | 'sash' | 'landing' | 'flight' | 'cooler' | 'tank' | 'antenna' | 'lamp' | 'signal' | 'wire' | 'bridge' | 'road' | 'walk' | 'line'} PartKind
 *
 * @typedef {object} Part one box, or one ready-made thing
 * @property {readonly [number, number, number]} at its middle, or for a ready-made thing its foot
 * @property {readonly [number, number, number]} size what the unit shape is stretched by
 * @property {number} turn about the upright, in radians
 * @property {number} color
 *
 * @typedef {object} Sign words on a wall, a board or a blade
 * @property {string} word
 * @property {boolean} upright its letters stand one over another
 * @property {readonly [number, number, number]} at
 * @property {readonly [number, number, number]} right which way it reads
 * @property {number} wide
 * @property {number} tall
 *
 * @typedef {{ parts: Record<PartKind, Part[]>, signs: Sign[] }} Block
 *
 * @typedef {object} Wall a flat of a house to put things on: along it, up it and out from it
 * @property {(u: number, v: number, out: number) => [number, number, number]} at
 * @property {(along: number, tall: number, deep: number) => [number, number, number]} size
 * @property {number} turn for ready-made things, which are made facing +x
 * @property {number} wide
 *
 * @typedef {object} House
 * @property {Facade} facade
 * @property {number} side -1 on the left of the street, 1 on the right
 * @property {number} start how far into the block it begins
 * @property {number} wide
 * @property {number} floors above the shops
 * @property {number} height
 * @property {number} color
 */

export const SEED = 1990;
export const BLOCKS = 8;
export const BLOCK = 100;
export const HALF_ROAD = (ROAD.lanes * ROAD.laneWidth) / 2 + 0.8;
/** How far from the middle of the road the houses begin. */
export const FACE = HALF_ROAD + 3.9;
export const SHOP_TALL = 4.2;
export const FLOOR = 3.2;
/** Where the houses of a block end, and the side street's near and far kerbs. */
const CROSSING = Object.freeze({ houses: 87, near: 88.4, far: 98.6 });
const DEEP = 14;
/** How far to the sides anything is built. */
const FAR = 84;
/** The blocks with a footbridge over the road, and where in them it stands. */
const BRIDGES = Object.freeze([1, 5]);
const BRIDGE_AT = 46;
/** Where in a block its street lamps stand, on the right and on the left by turns. */
export const LAMPS = Object.freeze([8, 20.5, 33, 45.5, 58, 70.5]);
/** @param {number} block 0 to 7 @param {number} step which of its lamps @returns {boolean} whether it is there: none stands in the way of a footbridge */
export const lampStands = (block, step) => step < LAMPS.length && (!BRIDGES.includes(block) || Math.abs(LAMPS[step] - BRIDGE_AT - 4) > 9);

/** @type {readonly PartKind[]} */
export const PART_KINDS = Object.freeze(['brick', 'plaster', 'panel', 'office', 'trim', 'glass', 'shop', 'metal', 'awning', 'sash', 'landing', 'flight', 'cooler', 'tank', 'antenna', 'lamp', 'signal', 'wire', 'bridge', 'road', 'walk', 'line']);

/** What the shops sell, with the colors of their boards. */
export const TRADES = Object.freeze([
  { word: 'PHARMACY', board: 0x1f7a4d, ink: 0xf3efe2 },
  { word: 'CAFE', board: 0x6b3a24, ink: 0xf6d99a },
  { word: 'DELI', board: 0xd9a23a, ink: 0x3a2412 },
  { word: 'CINEMA', board: 0xa82330, ink: 0xf8e3a6 },
  { word: 'FLOWERS', board: 0xb8437a, ink: 0xf7efe6 },
  { word: 'BOOKS', board: 0x27486f, ink: 0xf2ead6 },
  { word: 'SHOES', board: 0x2d2f36, ink: 0xe9c46a },
  { word: 'BAKERY', board: 0xe5d3ae, ink: 0x7a2e1c },
  { word: 'HOTEL', board: 0x7a1f2b, ink: 0xf4e7c8 },
  { word: 'GROCERY', board: 0x2f6f8f, ink: 0xf3efe2 },
  { word: 'OPTICIAN', board: 0x1d6d74, ink: 0xf0f3e8 },
  { word: 'REPAIRS', board: 0xd8692a, ink: 0x23180f },
  { word: 'THEATER', board: 0x4a2a63, ink: 0xf3d98c },
  { word: 'FURNITURE', board: 0x53683a, ink: 0xf1ead4 },
  { word: 'WATCHES', board: 0x20344a, ink: 0xe8d08a },
  { word: 'MUSIC', board: 0xc23b2c, ink: 0xf6efdf },
  { word: 'SEAFOOD', board: 0x3b87a6, ink: 0xf4f1e4 },
  { word: 'TOYS', board: 0xe0b32c, ink: 0x8c2330 },
]);
/** The word on the footbridge. */
export const CENTER = Object.freeze({ word: 'DOWNTOWN', board: 0x1f4f9c, ink: 0xf2f3ee });

/** @type {Readonly<Record<Facade, { colors: number[], floors: [number, number], pitch: number }>>} */
const FACADES = Object.freeze({
  brick: { colors: [0x97503c, 0xa9654a, 0x7d4437, 0xb27a5c], floors: [4, 7], pitch: 2.8 },
  plaster: { colors: [0xd8c69f, 0xc4cdbf, 0xdfb79c, 0xb6c2cd, 0xd6d0c2], floors: [4, 6], pitch: 3.1 },
  panel: { colors: [0xb7bab9, 0xa7b3b8, 0xc6bca9, 0x9fb0a5], floors: [5, 9], pitch: 3.4 },
  office: { colors: [0x6a7884, 0x8b9092, 0x72858c, 0x857c74], floors: [7, 11], pitch: 1.7 },
});
const KINDS = Object.freeze(/** @type {Facade[]} */ (['brick', 'plaster', 'panel', 'office']));
const STONE = Object.freeze([0xe4dccb, 0xd2c8b4, 0xc9c3b8]);
const PANES = Object.freeze([0x33414f, 0x3d4c5a, 0x2a3542, 0x4a5763, 0x8d8468]);
const BALCONIES = Object.freeze([0xc77f4a, 0x5f8fa3, 0xb9b28f, 0x8aa06a]);
const STEEL = 0x3a3d42;

/** @param {number} seed @returns {() => number} 0 to 1, the same row of numbers for the same seed */
export function seeded(seed) {
  let at = seed | 0;

  return () => {
    at = (at + 0x6d2b79f5) | 0;
    let mixed = Math.imul(at ^ (at >>> 15), 1 | at);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Puts one block together. */
class Planner {
  /** @param {number} number 0 to 7 @param {number} seed */
  constructor(number, seed) {
    this.number = number;
    // A block has numbers of its own, so a change to one leaves the others as they were.
    this.random = seeded(seed * 1000 + number);
    this.parts = /** @type {Record<PartKind, Part[]>} */ (/** @type {unknown} */ (Object.fromEntries(PART_KINDS.map((kind) => [kind, []]))));
    /** @type {Sign[]} */
    this.signs = [];
    /** @type {(typeof TRADES[number])[]} */
    this.trades = [];
  }

  /** What the next shop along sells: each trade once before any comes again, and never two alike in a row. */
  trade() {
    if (this.trades.length < 2) {
      this.trades.push(...this.shuffled(TRADES.filter((trade) => !this.trades.includes(trade))));
    }

    return /** @type {typeof TRADES[number]} */ (this.trades.shift());
  }

  /** @param {number} least @param {number} most */
  between(least, most) {
    return least + this.random() * (most - least);
  }

  /** @param {number} least @param {number} most a whole number, either end included */
  whole(least, most) {
    return Math.floor(this.between(least, most + 1));
  }

  /** @template T @param {readonly T[]} list @returns {T} */
  pick(list) {
    return list[Math.floor(this.random() * list.length)];
  }

  /** @template T @param {readonly T[]} list @returns {T[]} */
  shuffled(list) {
    const left = [...list];
    return list.map(() => left.splice(Math.floor(this.random() * left.length), 1)[0]);
  }

  /** @param {number} odds */
  maybe(odds) {
    return this.random() < odds;
  }

  /**
   * @param {PartKind} kind
   * @param {readonly [number, number, number]} at
   * @param {readonly [number, number, number]} size
   * @param {number} [color]
   * @param {number} [turn]
   */
  put(kind, at, size, color = 0xffffff, turn = 0) {
    this.parts[kind].push({ at, size, color, turn });
  }

  /** @returns {Block} */
  plan() {
    this.street();

    for (const side of [-1, 1]) {
      this.row(side);
      this.sideStreet(side);
    }

    this.overhead();
    return { parts: this.parts, signs: this.signs };
  }

  /** The ground: lanes, kerbs, pavements and the crossing with its zebra. */
  street() {
    const { near, far } = CROSSING;
    const stop = near - 7.4;
    this.put('road', [0, -0.1, -BLOCK / 2], [HALF_ROAD * 2, 0.2, BLOCK], 0x4a4d52);

    for (let line = 1; line < ROAD.lanes; line += 1) {
      const x = (laneX(line - 1) + laneX(line)) / 2;

      for (let at = 4.5; at < stop - 8; at += 9) {
        this.put('line', [x, 0.01, -at], [0.14, 0.03, 3]);
      }

      // Unbroken before the stop line.
      this.put('line', [x, 0.01, -(stop - 4)], [0.14, 0.03, 7]);
    }

    this.put('line', [0, 0.01, -stop], [HALF_ROAD * 2 - 1.3, 0.03, 0.4]);

    for (let x = -HALF_ROAD + 0.7; x < HALF_ROAD - 0.3; x += 1.1) {
      this.put('line', [x, 0.01, -(stop + 3.2)], [0.55, 0.03, 3.6]);
    }

    for (const side of [-1, 1]) {
      this.put('line', [side * (HALF_ROAD - 0.65), 0.01, -(stop - 0.5) / 2], [0.14, 0.03, stop - 0.5]);
      this.put('walk', [side * (HALF_ROAD + 0.15), 0, -near / 2], [0.3, 0.34, near], 0xc2c1bb);
      this.put('walk', [side * (HALF_ROAD + 0.3 + (FACE - HALF_ROAD - 0.3) / 2), 0, -near / 2], [FACE - HALF_ROAD - 0.3, 0.3, near], 0x9a9b98);

      // The side street: road between two strips of pavement.
      const middle = side * (HALF_ROAD + (FAR - HALF_ROAD) / 2);
      // Under the edge of the road along, so that no gap shows between them.
      this.put('road', [middle - side * 0.2, -0.104, -(near + far) / 2], [FAR - HALF_ROAD, 0.2, far - near], 0x4a4d52);
      this.put('walk', [side * (FACE + (FAR - FACE) / 2), 0, -(near - 0.7)], [FAR - FACE, 0.3, 1.4], 0x9a9b98);
      this.put('walk', [side * (HALF_ROAD + (FAR - HALF_ROAD) / 2), 0, -(far + BLOCK) / 2], [FAR - HALF_ROAD, 0.3, BLOCK - far], 0x9a9b98);

      for (let x = FACE + 4; x < 60; x += 9) {
        this.put('line', [side * x, 0.01, -(near + far) / 2], [3, 0.03, 0.14]);
      }
    }
  }

  /** The houses of one side, wall to wall. @param {number} side */
  row(side) {
    const widths = Array.from({ length: 6 }, () => this.between(0.8, 1.25));
    const share = CROSSING.houses / widths.reduce((sum, wide) => sum + wide, 0);
    /** @type {House | null} */
    let last = null;
    let start = 0;

    // All four facades on either side, and then two more, none beside its like.
    const four = this.shuffled(KINDS);
    const facades = [...four, ...this.shuffled(four.slice(0, 3)).slice(0, 2)];

    for (const [number, width] of widths.entries()) {
      const before = last;
      const facade = facades[number];
      const { colors, floors: [least, most] } = FACADES[facade];
      let floors = this.whole(least, most);

      // No two roofs in a line.
      if (floors === before?.floors) {
        floors += floors === least ? 1 : -1;
      }

      /** @type {House} */
      const house = { facade, side, start, wide: width * share, floors, height: SHOP_TALL + floors * FLOOR + 0.7, color: this.pick(colors) };
      this.house(house, before);
      start += house.wide;
      last = house;
    }
  }

  /** @param {House} house @param {House | null} before the one next to it, nearer the player */
  house(house, before) {
    const { facade, side, start, wide, height, color } = house;
    this.put(facade, [side * (FACE + DEEP / 2), height / 2, -(start + wide / 2)], [DEEP, height, wide], color);

    /** @type {Wall} */
    const front = {
      wide,
      turn: side < 0 ? 0 : Math.PI,
      at: (u, v, out) => [side * (FACE - out), v, -(start + u)],
      size: (along, tall, deep) => [deep, tall, along],
    };
    /** The wall toward the player, seen over a lower neighbor or across the side street. @type {Wall} */
    const near = {
      wide: DEEP,
      turn: -Math.PI / 2,
      at: (u, v, out) => [side * (FACE + u), v, -start + out],
      size: (along, tall, deep) => [along, tall, deep],
    };

    this.windows(front, house, 0);
    this.windows(near, house, before ? Math.ceil((before.height + 1 - SHOP_TALL) / FLOOR) : 0, before ? 2 : 0);
    this.cornice(front, house);

    if (!before) {
      this.cornice(near, house);
      this.put('trim', near.at(DEEP / 2, 0.25, 0.09), near.size(DEEP, 0.5, 0.2), 0x55565a);
      this.put('trim', near.at(DEEP / 2, SHOP_TALL - 0.12, 0.14), near.size(DEEP, 0.26, 0.34), 0xb9b2a4);

      for (let u = 2.6; u < DEEP; u += 4.2) {
        this.put('shop', near.at(u, 1.85, 0.06), near.size(3.2, 2.6, 0.1), 0x8f9da2);
        this.put('metal', near.at(u, 1.85, 0.12), near.size(0.1, 2.6, 0.16), STEEL);
        this.put('metal', near.at(u, 3.2, 0.12), near.size(3.4, 0.12, 0.2), STEEL);
      }
    }

    const escape = facade === 'brick' ? this.escape(front, house) : null;
    this.coolers(front, house, escape);
    this.shops(front, house, escape);
    this.roof(house);
  }

  /**
   * @param {Wall} wall
   * @param {House} house
   * @param {number} from the first floor with windows
   * @param {number} [most] columns, or as many as fit
   */
  windows(wall, { facade, floors, height }, from, most = 0) {
    const pitch = FACADES[facade].pitch;
    const stone = this.pick(STONE);

    if (facade === 'office') {
      const wide = most > 0 ? wall.wide * 0.45 : wall.wide - 1;

      for (let floor = from; floor < floors; floor += 1) {
        this.put('glass', wall.at(wall.wide / 2, SHOP_TALL + floor * FLOOR + 1.75, 0.03), wall.size(wide, 1.9, 0.08), this.pick(PANES.slice(0, 4)));
      }

      const [low, high] = [SHOP_TALL + from * FLOOR + 0.3, height - 0.6];
      const bars = Math.floor(wide / pitch);

      for (let bar = 0; bar <= bars && high > low; bar += 1) {
        this.put('metal', wall.at((wall.wide - wide) / 2 + (bar * wide) / bars, (low + high) / 2, 0.1), wall.size(0.14, high - low, 0.22), 0x9aa2a8);
      }

      return;
    }

    const fit = Math.max(1, Math.floor((wall.wide - 0.9) / pitch));
    const columns = most > 0 ? Math.min(most, fit) : fit;
    const loggias = facade === 'panel' && most === 0 ? this.shuffled(Array.from({ length: columns }, (_, column) => column).filter((column) => blades(wall.wide).every((blade) => Math.abs(columnAt(wall.wide, columns, pitch, column) - blade) > 1.6))).slice(0, 2) : [];
    const paint = this.pick(BALCONIES);

    for (let floor = from; floor < floors; floor += 1) {
      const level = SHOP_TALL + floor * FLOOR;

      for (let column = 0; column < columns; column += 1) {
        const u = columnAt(wall.wide, columns, pitch, column);
        const pane = this.pick(PANES);

        if (facade === 'brick') {
          this.put('glass', wall.at(u, level + 1.75, 0.03), wall.size(1.15, 1.8, 0.08), pane);
          this.put('trim', wall.at(u, level + 0.78, 0.1), wall.size(1.5, 0.14, 0.24), stone);
          this.put('trim', wall.at(u, level + 2.78, 0.06), wall.size(1.5, 0.28, 0.14), stone);
          this.put('sash', wall.at(u, level + 1.75, 0.06), wall.size(1.15, 0.08, 0.1), 0xe6e0d2);
        } else if (facade === 'plaster') {
          this.put('trim', wall.at(u, level + 1.75, 0.03), wall.size(1.7, 2.3, 0.1), stone);
          this.put('glass', wall.at(u, level + 1.75, 0.07), wall.size(1.2, 1.9, 0.08), pane);
          this.put('trim', wall.at(u, level + 0.62, 0.12), wall.size(1.8, 0.14, 0.28), stone);

          if (floor % 2 === 0) {
            this.put('trim', wall.at(u, level + 3.0, 0.16), wall.size(1.9, 0.2, 0.36), stone);
          }
        } else {
          this.put('trim', wall.at(u, level + 1.7, 0.02), wall.size(2.2, 1.8, 0.08), 0xe2e2dc);
          this.put('glass', wall.at(u, level + 1.7, 0.05), wall.size(1.95, 1.55, 0.08), pane);

          if (loggias.includes(column)) {
            this.put('trim', wall.at(u, level + 0.12, 0.55), wall.size(2.7, 0.16, 1.1), 0xbfc0bb);
            this.put('trim', wall.at(u, level + 0.68, 1.04), wall.size(2.7, 0.95, 0.08), paint);
          }
        }
      }

      // The seams between the panels, or the belt over every other floor.
      if (facade === 'panel') {
        this.put('trim', wall.at(wall.wide / 2, level, 0.01), wall.size(wall.wide, 0.07, 0.06), 0x73787a);
      }
    }

    if (facade === 'plaster' && most === 0) {
      for (const u of [0.4, wall.wide - 0.4]) {
        this.put('trim', wall.at(u, (SHOP_TALL + height) / 2, 0.08), wall.size(0.7, height - SHOP_TALL, 0.24), stone);
      }

      this.put('trim', wall.at(wall.wide / 2, SHOP_TALL + FLOOR * 2 - 0.1, 0.1), wall.size(wall.wide, 0.22, 0.24), stone);
    }
  }

  /** What crowns the front, for each facade its own. @param {Wall} wall @param {House} house */
  cornice(wall, { facade, height, color }) {
    const stone = this.pick(STONE);
    const across = (/** @type {number} */ v, /** @type {number} */ tall, /** @type {number} */ deep, /** @type {number} */ shade) => {
      this.put('trim', wall.at(wall.wide / 2, v, deep / 2 - 0.05), wall.size(wall.wide, tall, deep), shade);
    };

    if (facade === 'brick') {
      across(height - 0.1, 0.35, 0.75, stone);
      across(height - 0.75, 0.16, 0.3, stone);
      const teeth = Math.floor(wall.wide / 0.95);

      for (let tooth = 0; tooth < teeth; tooth += 1) {
        this.put('trim', wall.at(((tooth + 0.5) * wall.wide) / teeth, height - 0.46, 0.22), wall.size(0.36, 0.42, 0.5), stone);
      }
    } else if (facade === 'plaster') {
      across(height + 0.05, 0.3, 1.0, stone);
      across(height - 0.22, 0.28, 0.65, stone);
      across(height - 0.55, 0.4, 0.3, stone);
    } else if (facade === 'panel') {
      across(height - 0.02, 0.3, 0.24, 0x8f9596);
    } else {
      across(height - 0.2, 0.75, 0.4, color === 0x857c74 ? 0x5c554f : 0x4c555c);
    }
  }

  /**
   * A fire escape: a landing to a floor, a flight between each two, and a ladder short of the ground.
   *
   * @param {Wall} wall
   * @param {House} house
   * @returns {[number, number]} what of the front it takes
   */
  escape(wall, { floors, wide }) {
    const u = this.between(3.4, wide - 3.4);

    for (let floor = 0; floor < floors; floor += 1) {
      const level = SHOP_TALL + floor * FLOOR + 0.5;
      this.put('landing', wall.at(u, level, 0), [1, 1, 1], STEEL, wall.turn);

      if (floor > 0) {
        this.put('flight', wall.at(u, level - FLOOR, 0.62), [1, 1, 1], STEEL, floor % 2 === 0 ? 0 : Math.PI);
      }
    }

    for (const step of [-0.22, 0.22]) {
      this.put('metal', wall.at(u + 1.5 + step, SHOP_TALL - 0.5, 1), wall.size(0.06, 2.4, 0.06), STEEL);
    }

    for (let rung = 0; rung < 6; rung += 1) {
      this.put('metal', wall.at(u + 1.5, SHOP_TALL - 1.5 + rung * 0.4, 1), wall.size(0.44, 0.05, 0.05), STEEL);
    }

    return [u - 2.1, u + 2.1];
  }

  /** @param {Wall} wall @param {House} house @param {[number, number] | null} taken */
  coolers(wall, { facade, floors, wide }, taken) {
    const odds = { brick: 0.2, plaster: 0.14, panel: 0.34, office: 0 }[facade];
    const { pitch } = FACADES[facade];
    const columns = Math.max(1, Math.floor((wide - 0.9) / pitch));

    for (let floor = 0; floor < floors; floor += 1) {
      for (let column = 0; column < columns - 1; column += 1) {
        // Between two windows, where the wall is free.
        const u = columnAt(wide, columns, pitch, column) + pitch / 2;

        if (this.maybe(odds) && blades(wide).every((blade) => Math.abs(u - blade) > 0.7) && !(taken && u > taken[0] - 0.6 && u < taken[1] + 0.6)) {
          this.put('cooler', wall.at(u, SHOP_TALL + floor * FLOOR + 0.75, 0), [1, 1, 1], this.pick([0xe3e4de, 0xcfd2cd, 0xd9d3c3]), wall.turn);
        }
      }
    }
  }

  /** The ground floor: one shop or two, each with its board, and a sign for the house. @param {Wall} wall @param {House} house @param {[number, number] | null} taken */
  shops(wall, { side, wide, height }, taken) {
    const signs = blades(wide);
    const count = signs.length;
    const each = wide / count;
    const reads = /** @type {[number, number, number]} */ ([0, 0, side]);
    this.put('trim', wall.at(wide / 2, 0.25, 0.09), wall.size(wide, 0.5, 0.2), 0x55565a);
    this.put('trim', wall.at(wide / 2, SHOP_TALL - 0.12, 0.14), wall.size(wide, 0.26, 0.34), 0xb9b2a4);

    for (let at = 0; at < count; at += 1) {
      const trade = this.trade();
      const middle = (at + 0.5) * each;
      const room = each - 0.9;
      const door = this.maybe(0.5) ? 1 : -1;
      const pane = room - 1.5;
      const paneAt = middle - (door * 1.5) / 2;
      const doorAt = middle + door * (room / 2 - 0.65);

      this.put('shop', wall.at(paneAt, 1.75, 0.06), wall.size(pane, 2.4, 0.1), this.pick([0xd9c48e, 0xc8b98f, 0x9db0b5, 0xd2a977]));
      this.put('shop', wall.at(doorAt, 1.5, 0.05), wall.size(1.05, 2.6, 0.1), 0x6f7f86);
      this.put('metal', wall.at(doorAt, 2.85, 0.12), wall.size(1.3, 0.12, 0.2), STEEL);

      const bars = Math.max(1, Math.round(pane / 1.7));

      for (let bar = 0; bar <= bars; bar += 1) {
        this.put('metal', wall.at(paneAt - pane / 2 + (bar * pane) / bars, 1.75, 0.12), wall.size(0.1, 2.5, 0.16), STEEL);
      }

      for (const edge of [-0.6, 0.6]) {
        this.put('metal', wall.at(doorAt + edge, 1.5, 0.12), wall.size(0.1, 2.7, 0.16), STEEL);
      }

      this.put('trim', wall.at(middle, 3.5, 0.14), wall.size(room, 0.78, 0.24), trade.board);
      this.signs.push({ word: trade.word, upright: false, at: wall.at(middle, 3.5, 0.275), right: reads, wide: Math.min(room - 0.3, trade.word.length * 0.62), tall: 0.66 });

      if (this.maybe(0.55)) {
        this.put('awning', wall.at(paneAt, 2.6, 0.1), [1, 1, pane], trade.board, wall.turn);
      }

      // The upright sign stands out from the wall, clear of the fire escape and below the roof.
      const letter = 1.02;
      const tall = trade.word.length * letter;
      // Each at the near end of its shop, so that no two stand one behind the other.
      const u = signs[at];
      const foot = SHOP_TALL + 0.5;

      if (foot + tall < height - 1 && !(taken && u > taken[0] - 0.3 && u < taken[1] + 0.3)) {
        const [x, , z] = wall.at(u, 0, 0.82);
        const v = foot + tall / 2;
        this.put('trim', [x, v, z], [1.16, tall + 0.2, 0.2], trade.board);
        this.put('metal', [side * (FACE - 0.12), foot + 0.4, z], [0.3, 0.08, 0.08], STEEL);
        this.put('metal', [side * (FACE - 0.12), foot + tall - 0.4, z], [0.3, 0.08, 0.08], STEEL);
        this.signs.push({ word: trade.word, upright: true, at: [x, v, z + 0.11], right: [1, 0, 0], wide: letter, tall });
        this.signs.push({ word: trade.word, upright: true, at: [x, v, z - 0.11], right: [-1, 0, 0], wide: letter, tall });
      }
    }
  }

  /** @param {House} house */
  roof({ facade, side, start, wide, height, color }) {
    const spot = (/** @type {number} */ u, /** @type {number} */ back) => /** @type {[number, number, number]} */ ([side * (FACE + back), height, -(start + u)]);
    const turn = () => this.between(-0.5, 0.5);
    const hut = spot(this.between(3, wide - 3), 7.5);
    this.put(facade, [hut[0], height + 1.2, hut[2]], [4, 2.4, 3.2], color);

    // The first brick house of a block has one for certain.
    if ((facade === 'brick' && (this.parts.tank.length === 0 || this.maybe(0.75))) || (facade === 'plaster' && this.maybe(0.35))) {
      const grown = this.between(0.9, 1.2);
      this.put('tank', spot(this.between(2.4, wide - 2.4), 3.6), [grown, grown, grown], this.pick([0x8a6a4c, 0x74583f, 0x9a7a58]));
    }

    const masts = facade === 'office' ? 1 : this.whole(1, 3);

    for (let mast = 0; mast < masts; mast += 1) {
      const tall = facade === 'office' ? this.between(2.2, 2.9) : this.between(0.8, 1.3);
      this.put('antenna', spot(this.between(1, wide - 1), this.between(1.4, 5)), [Math.min(tall, 1.4), tall, Math.min(tall, 1.4)], 0x4b4f55, turn());
    }

    const vents = this.whole(1, 3);

    for (let vent = 0; vent < vents; vent += 1) {
      const [x, , z] = spot(this.between(1, wide - 1), this.between(1.5, 6));
      const tall = this.between(0.9, 1.7);
      this.put('trim', [x, height + tall / 2, z], [0.8, tall, 0.8], facade === 'brick' ? 0x7a4a3c : 0x9a9c9a);
    }
  }

  /** What closes the view down the side street: more houses along its far kerb, and one across its end. @param {number} side */
  sideStreet(side) {
    // They stand where the next block begins, whose own houses take the corner.
    for (let x = FACE + DEEP + 0.4; x < FAR - 10; x += 15.4) {
      this.backHouse([side * (x + 7.5), -(BLOCK + 6)], [15, 12], side);
    }

    this.backHouse([side * (FAR + 6), -(CROSSING.near + CROSSING.far) / 2], [12, 26], side);
  }

  /** A plain one, with windows toward the player. @param {[number, number]} at @param {[number, number]} size @param {number} side */
  backHouse([x, z], [wide, deep], side) {
    const facade = this.pick(KINDS.slice(0, 3));
    const { colors, floors: [least, most] } = FACADES[facade];
    const floors = this.whole(least, most);
    const height = SHOP_TALL + floors * FLOOR + 0.7;
    const end = deep > wide;
    this.put(facade, [x, height / 2, z], [wide, height, deep], this.pick(colors));
    const columns = Math.floor((end ? deep : wide) / 3.4);

    for (let floor = -1; floor < floors; floor += 1) {
      for (let column = 0; column < columns; column += 1) {
        const u = (column - (columns - 1) / 2) * 3.4;
        const v = SHOP_TALL + floor * FLOOR + 1.75;
        const pane = this.pick(PANES);

        if (end) {
          this.put('glass', [x - side * (wide / 2 + 0.02), v, z + u], [0.08, 1.7, 1.4], pane);
        } else {
          this.put('glass', [x + u, v, z + deep / 2 + 0.02], [1.4, 1.7, 0.08], pane);
        }
      }
    }
  }

  /** What hangs over the street or stands at its edge: lamps, signals, wires and the footbridge. */
  overhead() {
    const bridge = BRIDGES.includes(this.number);

    for (const [step, at] of LAMPS.entries()) {
      const side = step % 2 === 0 ? 1 : -1;

      if (lampStands(this.number, step)) {
        this.put('lamp', [side * (HALF_ROAD + 0.75), 0.15, -at], [1, 1, 1], 0xffffff, side < 0 ? 0 : Math.PI);
      }
    }

    for (const side of [-1, 1]) {
      this.put('signal', [side * (HALF_ROAD + 0.75), 0.15, -(CROSSING.near - 1.2)], [1, 1, 1], 0xffffff, side < 0 ? 0 : Math.PI);
    }

    // The lowest house has four floors, so there is a wall at either end of every wire.
    const wires = this.whole(4, 6);

    for (let wire = 0; wire < wires; wire += 1) {
      const at = 6 + ((wire + this.between(0.1, 0.9)) * 72) / wires;

      if (!bridge || Math.abs(at - BRIDGE_AT) > 6) {
        const slant = this.between(-0.16, 0.16);
        const high = this.between(8.6, 13);

        const strands = this.whole(1, 3);

        for (let strand = 0; strand < strands; strand += 1) {
          this.put('wire', [0, high + strand * 0.45, -at - strand * 0.3], [(FACE * 2) / Math.cos(slant), this.between(0.7, 1.5), 1], 0x2b2d31, slant);
        }
      }
    }

    if (bridge) {
      this.put('bridge', [0, 0, -BRIDGE_AT], [1, 1, 1]);
      this.signs.push({ word: CENTER.word, upright: false, at: [0, 7.25, -BRIDGE_AT + 1.46], right: [1, 0, 0], wide: 4.4, tall: 1.05 });
    }
  }
}

/** @param {number} wide @param {number} columns @param {number} pitch @param {number} column @returns {number} */
const columnAt = (wide, columns, pitch, column) => wide / 2 + (column - (columns - 1) / 2) * pitch;

/** Where along a front its upright signs hang: one to a shop. @param {number} wide @returns {number[]} */
const blades = (wide) => (wide > 14 ? [0.75, wide / 2 + 0.75] : [0.75]);

/** @param {number} [seed] @returns {Block[]} the whole ring */
export function planCity(seed = SEED) {
  return Array.from({ length: BLOCKS }, (_, number) => new Planner(number, seed).plan());
}
