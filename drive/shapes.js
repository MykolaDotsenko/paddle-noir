import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';

import { FLOOR, HALF_ROAD } from './city-plan.js';

/**
 * The things the city repeats, each made once out of simple pieces glued into one geometry. All
 * stand on their foot, and those that go on a wall face +x.
 *
 * @typedef {object} Piece
 * @property {BufferGeometry} geometry
 * @property {readonly [number, number, number]} at
 * @property {readonly [number, number, number]} [lean] about x, y and z
 * @property {number} [color]
 */

const WHITE = 0xffffff;
const DARK = 0x33363b;

/**
 * @param {Piece[]} pieces let go of once they are glued
 * @returns {BufferGeometry} all in one, with a color to each vertex
 */
export function glue(pieces) {
  const all = pieces.map(({ geometry, at, lean = [0, 0, 0], color = WHITE }) => {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    plain.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...lean)), new Vector3(1, 1, 1)));
    geometry.dispose();
    return { plain, color: new Color(color) };
  });
  const count = all.reduce((sum, { plain }) => sum + plain.attributes.position.count, 0);
  const [positions, normals, colors] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3)];
  let at = 0;

  for (const { plain, color } of all) {
    positions.set(plain.attributes.position.array, at * 3);
    normals.set(plain.attributes.normal.array, at * 3);

    for (let vertex = 0; vertex < plain.attributes.position.count; vertex += 1) {
      color.toArray(colors, (at + vertex) * 3);
    }

    at += plain.attributes.position.count;
    plain.dispose();
  }

  const whole = new BufferGeometry();
  whole.setAttribute('position', new BufferAttribute(positions, 3));
  whole.setAttribute('normal', new BufferAttribute(normals, 3));
  whole.setAttribute('color', new BufferAttribute(colors, 3));
  return whole;
}

/**
 * @param {readonly [number, number, number]} size
 * @param {readonly [number, number, number]} at
 * @param {number} [color]
 * @param {readonly [number, number, number]} [lean]
 * @returns {Piece}
 */
const block = (size, at, color, lean) => ({ geometry: new BoxGeometry(...size), at, color, lean });

/** @param {number} top @param {number} foot @param {number} tall @param {readonly [number, number, number]} at @param {number} [color] @param {number} [sides] @returns {Piece} */
const drum = (top, foot, tall, at, color, sides = 10) => ({ geometry: new CylinderGeometry(top, foot, tall, sides), at, color });

/** A landing of the fire escape, 4 meters along the wall and 1.2 out of it, with its rail. */
export function landing() {
  const [long, out] = [4, 1.2];
  const pieces = [block([out, 0.07, long], [out / 2, 0, 0])];

  for (const high of [0.5, 0.95]) {
    pieces.push(block([0.05, 0.05, long], [out, high, 0]));
    pieces.push(block([out, 0.05, 0.05], [out / 2, high, long / 2]), block([out, 0.05, 0.05], [out / 2, high, -long / 2]));
  }

  for (let post = 0; post <= 8; post += 1) {
    pieces.push(block([0.04, 0.95, 0.04], [out, 0.48, (post / 8 - 0.5) * long]));
  }

  for (const end of [-1.4, 1.4]) {
    pieces.push(block([1.35, 0.06, 0.06], [out / 2, -0.35, end], WHITE, [0, 0, 0.55]));
  }

  return glue(pieces);
}

/** The stairs from one landing up to the next, rising toward -z. The same from either side. */
export function flight() {
  const run = 2.5;
  const long = Math.hypot(run, FLOOR);
  const lean = Math.atan2(FLOOR, run);
  const pieces = [];

  for (const side of [-0.3, 0.3]) {
    pieces.push(block([0.06, 0.18, long], [side, FLOOR / 2, 0], WHITE, [lean, 0, 0]));
    pieces.push(block([0.04, 0.05, long], [side, FLOOR / 2 + 0.9, 0], WHITE, [lean, 0, 0]));
  }

  for (let tread = 0; tread < 11; tread += 1) {
    pieces.push(block([0.6, 0.04, 0.22], [0, ((tread + 0.5) * FLOOR) / 11, ((5 - tread) * run) / 11]));
  }

  return glue(pieces);
}

/** The outer half of an air conditioner on its brackets. */
export function cooler() {
  const fan = drum(0.24, 0.24, 0.03, [0.52, 0.32, 0.1], DARK, 12);
  const hub = drum(0.07, 0.07, 0.05, [0.53, 0.32, 0.1], 0xb9bbb6, 8);
  return glue([
    block([0.38, 0.6, 0.86], [0.32, 0.32, 0]),
    { ...fan, lean: [0, 0, Math.PI / 2] },
    { ...hub, lean: [0, 0, Math.PI / 2] },
    block([0.5, 0.05, 0.05], [0.25, 0, 0.3], DARK),
    block([0.5, 0.05, 0.05], [0.25, 0, -0.3], DARK),
  ]);
}

/** A water tank on legs, hooped, under a pointed lid. */
export function tank() {
  const pieces = [drum(1.35, 1.35, 2.4, [0, 3.1, 0], WHITE, 14), drum(0.05, 1.55, 0.9, [0, 4.75, 0], 0x8f8f8f, 14), drum(1.5, 1.5, 0.14, [0, 1.85, 0], DARK, 14)];

  for (const high of [2.3, 3.1, 3.9]) {
    pieces.push(drum(1.38, 1.38, 0.07, [0, high, 0], DARK, 14));
  }

  for (const x of [-0.9, 0.9]) {
    for (const z of [-0.9, 0.9]) {
      pieces.push(block([0.14, 1.8, 0.14], [x, 0.9, z], DARK));
    }

    pieces.push(block([0.07, 0.07, 2.4], [x, 0.9, 0], DARK, [0.75, 0, 0]));
  }

  return glue(pieces);
}

/** A television aerial: a mast and its bars, broadside to the street. */
export function antenna() {
  const pieces = [block([0.07, 3, 0.07], [0, 1.5, 0]), block([0.05, 0.05, 1.7], [0, 2.75, 0])];

  for (let bar = 0; bar < 6; bar += 1) {
    pieces.push(block([1.3 - bar * 0.13, 0.04, 0.04], [0, 2.75, -0.75 + bar * 0.3]));
  }

  pieces.push(block([0.9, 0.04, 0.04], [0, 2.1, 0]));
  return glue(pieces);
}

/** A street lamp at the kerb, with its arm out over the road at +x. */
export function lamp() {
  const pole = 0x43484e;
  return glue([
    drum(0.16, 0.2, 0.9, [0, 0.45, 0], pole, 8),
    drum(0.07, 0.11, 7.4, [0, 4.4, 0], pole, 8),
    block([1.1, 0.09, 0.09], [0.45, 8.25, 0], pole, [0, 0, 0.35]),
    block([1.1, 0.08, 0.08], [1.45, 8.45, 0], pole),
    block([0.95, 0.14, 0.34], [2.3, 8.42, 0], pole),
    block([0.8, 0.05, 0.26], [2.3, 8.33, 0], 0xf6ecc8),
  ]);
}

/** Traffic lights on a mast, one at the kerb and one over the road, green to both sides. */
export function signal() {
  const pole = 0x3c4045;
  const pieces = [drum(0.09, 0.12, 6.2, [0, 3.1, 0], pole, 8), block([3.4, 0.11, 0.11], [1.6, 6.1, 0], pole)];
  const head = (/** @type {number} */ x, /** @type {number} */ y) => {
    pieces.push(block([0.46, 1.3, 0.34], [x, y, 0], 0x22252a));

    [0x5a2320, 0x5e4a1c, 0x3dff8c].forEach((color, at) => {
      for (const face of [-1, 1]) {
        const lens = drum(0.15, 0.15, 0.03, [x, y + 0.4 - at * 0.4, face * 0.18], color, 12);
        pieces.push({ ...lens, lean: [Math.PI / 2, 0, 0] });
        pieces.push(block([0.34, 0.04, 0.16], [x, y + 0.58 - at * 0.4, face * 0.24], 0x22252a));
      }
    });
  };
  head(0.32, 3.1);
  head(3.1, 6.0);
  return glue(pieces);
}

/** A slanted cloth over a shop window, a meter long: it is stretched to the window. */
export function awning() {
  return glue([
    block([1.25, 0.05, 1], [0.6, 0.22, 0], WHITE, [0, 0, -0.42]),
    block([0.04, 0.28, 1], [1.18, -0.14, 0]),
  ]);
}

/** A wire a meter long between its ends, hanging a meter down in the middle: both are stretched. */
export function wire() {
  const parts = 14;
  const pieces = [];
  const sag = (/** @type {number} */ x) => -(1 - (2 * x) ** 2);

  for (let part = 0; part < parts; part += 1) {
    const [from, to] = [part / parts - 0.5, (part + 1) / parts - 0.5];
    const geometry = new BufferGeometry();
    const [low, high] = [sag(from), sag(to)];
    const thick = 0.025;
    // Two crossed ribbons, each seen from both sides: a tube would cost more and look the same.
    const upright = [from, low - thick, 0, to, high - thick, 0, to, high + thick, 0, from, low - thick, 0, to, high + thick, 0, from, low + thick, 0];
    const flat = [from, low, thick, to, high, thick, to, high, -thick, from, low, thick, to, high, -thick, from, low, -thick];
    const turned = (/** @type {number[]} */ corners) => [0, 2, 1, 3, 5, 4].flatMap((corner) => corners.slice(corner * 3, corner * 3 + 3));
    const corners = [...upright, ...turned(upright), ...flat, ...turned(flat)];
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(corners.map((_, at) => (at % 3 === 1 ? 1 : 0))), 3));
    pieces.push({ geometry, at: /** @type {const} */ ([0, 0, 0]) });
  }

  return glue(pieces);
}

/** The footbridge over the road, with a stair down to either pavement. */
export function bridge() {
  const [steel, deck, step] = [0x6f8792, 0x8d8f8e, 0x7c7f80];
  const [end, floor, half] = [HALF_ROAD + 2.3, 6.7, 1.25];
  const pieces = [block([end * 2, 0.24, half * 2], [0, floor, 0], deck)];

  for (const side of [-1, 1]) {
    // A beam under the deck and a truss over it, along each edge.
    pieces.push(block([end * 2, 0.5, 0.16], [0, floor - 0.2, side * half], steel));
    pieces.push(block([end * 2, 0.12, 0.12], [0, floor + 1.35, side * half], steel));

    for (let panel = 0; panel <= 10; panel += 1) {
      pieces.push(block([0.09, 1.4, 0.09], [(panel / 5 - 1) * (end - 0.05), floor + 0.65, side * half], steel));

      if (panel < 10) {
        const wide = (end * 2) / 10;
        const lean = Math.atan2(1.3, wide) * (panel % 2 === 0 ? 1 : -1);
        pieces.push(block([Math.hypot(wide, 1.3), 0.07, 0.07], [((panel + 0.5) / 5 - 1) * end, floor + 0.7, side * half], steel, [0, 0, lean]));
      }
    }
  }

  // The board that says where the street goes.
  pieces.push(block([4.8, 1.3, 0.12], [0, floor + 0.55, half + 0.14], 0x1f4f9c));

  for (const side of [-1, 1]) {
    const x = side * (HALF_ROAD + 1.45);
    const [run, foot] = [9.4, 0.15];
    const rise = floor - foot;
    const lean = Math.atan2(rise, run);

    for (const z of [-0.8, 0.8]) {
      pieces.push(block([0.3, floor, 0.3], [side * (HALF_ROAD + 0.75), floor / 2, z], steel));
    }

    // Away from the player, so that the steps are seen going up from behind the pillars.
    for (const edge of [-0.75, 0.75]) {
      pieces.push(block([0.1, 0.32, Math.hypot(run, rise)], [x + edge, foot + rise / 2, -half - run / 2], steel, [-lean, 0, 0]));
      pieces.push(block([0.07, 0.07, Math.hypot(run, rise)], [x + edge, foot + rise / 2 + 1.05, -half - run / 2], steel, [-lean, 0, 0]));
    }

    for (let tread = 0; tread < 27; tread += 1) {
      pieces.push(block([1.5, 0.07, 0.36], [x, floor - ((tread + 0.5) * rise) / 27, -half - ((tread + 0.5) * run) / 27], step));
    }
  }

  return glue(pieces);
}

/**
 * The flame out of an exhaust, a meter long toward +z: flats across it, one behind another, for
 * who looks into it, and two along it for who looks from the side. `across` says how far from its
 * middle a corner is, and how much the flat gives.
 */
export function flame() {
  /** @type {[number[], number[]]} */
  const [positions, across] = [[], []];
  const flat = (/** @type {number[][]} */ corners, /** @type {number[][]} */ offs, /** @type {number} */ gives) => {
    for (const at of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) {
      positions.push(...corners[at]);
      across.push(...offs[at], gives);
    }
  };
  const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

  for (let at = 0; at < 6; at += 1) {
    flat(square.map(([x, y]) => [x, y, at / 6]), square, 0.3);
  }

  flat(square.map(([x, z]) => [x, 0, (z + 1) / 2]), square.map(([x]) => [x, 0]), 0.6);
  flat(square.map(([y, z]) => [0, y, (z + 1) / 2]), square.map(([y]) => [y, 0]), 0.6);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('across', new BufferAttribute(new Float32Array(across), 3));
  return geometry;
}
