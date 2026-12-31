import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/**
 * The tools the cars are shaped with. A panel is a function from two numbers to a point, so the
 * same function gives the skin of a car, the lamps let into it and the gaps between its doors:
 * whatever lies on a panel follows its curve.
 *
 * Everything is in meters in the car's own directions: x to the right, y up from the road, and
 * ahead is -z. What is shaped is the right half; the left one is its reflection.
 *
 * @typedef {[number, number, number]} Point
 * @typedef {(u: number, v: number) => Point} Panel
 * @typedef {{ x: number, y: number, z: number, radius: number }} Hub the middle of a wheel's outer face
 */

/** Added to the stuff of whatever lies on a panel: the shader draws it as if it lay a little higher, so the panel never shows through. */
export const LAID = 0.25;

/** What a part of a car is made of. The shaders are told by these numbers. */
export const STUFF = Object.freeze({ paint: 0, glass: 1, carbon: 2, gloss: 3, rubber: 4, rim: 5, metal: 6, tail: 7, head: 8, ring: 9, accent: 10, gap: 11, grille: 12 });

/** @param {number} from @param {number} to @param {number} by */
export const mix = (from, to, by) => from + (to - from) * by;

/** @param {number} low @param {number} high @param {number} at */
export const ease = (low, high, at) => {
  const by = Math.min(1, Math.max(0, (at - low) / (high - low)));
  return by * by * (3 - 2 * by);
};

/** @param {number} count @returns {number[]} that many steps from 0 to 1, both ends among them */
export const steps = (count) => Array.from({ length: count + 1 }, (_, at) => at / count);

/**
 * A smooth line through points that never swings past them, so a body has no dents nobody drew.
 *
 * @param {readonly (readonly [number, number])[]} points from left to right
 * @returns {(at: number) => number}
 */
export function curve(points) {
  const slopes = points.slice(1).map(([x, y], at) => (y - points[at][1]) / (x - points[at][0]));
  const leans = points.map((_, at) => {
    const [before, after] = [slopes[at - 1], slopes[at]];

    if (before === undefined || after === undefined) {
      return before ?? after ?? 0;
    }

    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });

  return (x) => {
    if (x <= points[0][0]) {
      return points[0][1];
    }

    if (x >= points[points.length - 1][0]) {
      return points[points.length - 1][1];
    }

    let at = 0;

    while (x > points[at + 1][0]) {
      at += 1;
    }

    const [x0, y0] = points[at];
    const [x1, y1] = points[at + 1];
    const wide = x1 - x0;
    const by = (x - x0) / wide;
    const [two, three] = [by * by, by * by * by];
    return (2 * three - 3 * two + 1) * y0 + (three - 2 * two + by) * wide * leans[at] + (3 * two - 2 * three) * y1 + (three - two) * wide * leans[at + 1];
  };
}

/**
 * A line across the car through a few points, each rounded as widely as it says: 0 bends as gently
 * as it can and 1 is a fold.
 *
 * @param {readonly (readonly [number, number, number])[]} points x, y and how sharp; the last is on the middle of the car
 * @param {number} at 0 at the first point, and one more at each
 * @returns {[number, number]}
 */
export function across(points, at) {
  const last = points.length - 1;
  const one = Math.min(last - 1, Math.max(0, Math.floor(at)));
  const by = at - one;
  // Past the middle the line goes on into the other half.
  const point = (/** @type {number} */ number) => (number > last ? [-points[last - 1][0], points[last - 1][1], 0] : points[Math.max(0, number)]);
  const lean = (/** @type {number} */ number, /** @type {number} */ axis) => {
    const [before, after] = [point(number - 1), point(number + 1)];
    return (1 - point(number)[2]) * (after[axis] - before[axis]) * (number === 0 ? 1 : 0.5);
  };
  const [two, three] = [by * by, by * by * by];
  const along = (/** @type {number} */ axis) => (2 * three - 3 * two + 1) * point(one)[axis] + (three - 2 * two + by) * lean(one, axis)
    + (3 * two - 2 * three) * point(one + 1)[axis] + (three - two) * lean(one + 1, axis);
  return [along(0), along(1)];
}

const [ALONG, ASIDE, OUT] = [new Vector3(), new Vector3(), new Vector3()];

/** Which way a panel faces. @param {Panel} panel @param {number} u @param {number} v @param {boolean} [turned] @returns {Point} */
export function facing(panel, u, v, turned = false) {
  const by = 1e-3;
  const [[ax, ay, az], [bx, by_, bz]] = [panel(u - by, v), panel(u + by, v)];
  const [[cx, cy, cz], [dx, dy, dz]] = [panel(u, v - by), panel(u, v + by)];
  OUT.crossVectors(ALONG.set(bx - ax, by_ - ay, bz - az), ASIDE.set(dx - cx, dy - cy, dz - cz)).normalize().multiplyScalar(turned ? -1 : 1);
  return [OUT.x, OUT.y, OUT.z];
}

/** A lump of parts that becomes one geometry. */
export class Mold {
  constructor() {
    /** @type {number[]} */
    this.positions = [];
    /** @type {number[]} */
    this.normals = [];
    /** @type {number[]} */
    this.stuff = [];
    /** @type {number[]} */
    this.hubs = [];
    /** The corners of the triangles, by the order they are to be drawn in. @type {number[][]} */
    this.layers = [[], [], []];
  }

  /**
   * One corner of the net.
   *
   * @param {Point} at @param {Point} normal @param {number} stuff @param {Hub | null} hub
   */
  #put(at, normal, stuff, hub) {
    this.positions.push(...at);
    this.normals.push(...normal);
    this.stuff.push(stuff);
    this.hubs.push(hub?.x ?? 0, hub?.y ?? 0, hub?.z ?? 0, hub?.radius ?? 0);
  }

  /**
   * A net laid over a panel.
   *
   * @param {number[]} us @param {number[]} vs
   * @param {Panel} panel seen from outside u goes on to the right of v, or else it is `turned`
   * @param {number} stuff
   * @param {{ turned?: boolean, single?: boolean, hub?: Hub | null, middle?: boolean }} [how] `single` has no reflection, `middle` meets it at x = 0 without an edge
   */
  sheet(us, vs, panel, stuff, { turned = false, single = false, hub = null, middle = false } = {}) {
    const points = us.map((u) => vs.map((v) => panel(u, v)));
    /** @type {[number, number, number, number][]} */
    const cells = [];
    const normals = points.map((row) => row.map(() => new Vector3()));

    for (let u = 0; u < us.length - 1; u += 1) {
      for (let v = 0; v < vs.length - 1; v += 1) {
        const [a, b, c, d] = [points[u][v], points[u + 1][v], points[u + 1][v + 1], points[u][v + 1]];
        ALONG.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
        ASIDE.set(d[0] - b[0], d[1] - b[1], d[2] - b[2]);
        OUT.crossVectors(ALONG, ASIDE);

        if (OUT.lengthSq() > 1e-16) {
          cells.push([u, v, u + 1, v + 1]);
          // Not by the size of the cells: beside a fold the narrow ones say as much as the wide.
          OUT.normalize().multiplyScalar(turned ? -1 : 1);
          [normals[u][v], normals[u + 1][v], normals[u + 1][v + 1], normals[u][v + 1]].forEach((normal) => normal.add(OUT));
        }
      }
    }

    // What is on top is drawn first, and the dark insides last: what is hidden by then costs nothing.
    const layer = this.layers[stuff === STUFF.gap ? 2 : stuff % 1 > 0 ? 0 : 1];
    /** @type {number[]} */
    const index = [];

    for (const side of single ? [1] : [1, -1]) {
      const first = this.stuff.length;
      points.forEach((row, u) => row.forEach((point, v) => {
        const normal = normals[u][v];

        if (middle && Math.abs(point[0]) < 1e-4) {
          normal.x = 0;
        }

        normal.normalize();
        this.#put([point[0] * side, point[1], point[2]], [normal.x * side, normal.y, normal.z], stuff, hub && { ...hub, x: hub.x * side });
      }));

      for (const [u, v, right, up] of cells) {
        const [a, b, c, d] = [u * vs.length + v, right * vs.length + v, right * vs.length + up, u * vs.length + up].map((at) => at + first);
        index.push(...((side > 0) !== turned ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
      }
    }

    // Of two things laid on one spot the later is the upper.
    layer.unshift(...index);
  }

  /**
   * Something let into a panel: a piece of it, lifted a little off it.
   *
   * @param {number[]} ps @param {number[]} qs
   * @param {Panel} panel
   * @param {(p: number, q: number) => [number, number]} where on the panel
   * @param {number} lift in meters
   * @param {number} stuff
   * @param {{ turned?: boolean, single?: boolean, middle?: boolean, panelTurned?: boolean }} [how]
   */
  inlay(ps, qs, panel, where, lift, stuff, how = {}) {
    const { panelTurned = false, ...rest } = how;
    this.sheet(ps, qs, (p, q) => {
      const [u, v] = where(p, q);
      const [at, out] = [panel(u, v), facing(panel, u, v, panelTurned)];
      return [at[0] + out[0] * lift, at[1] + out[1] * lift, at[2] + out[2] * lift];
    }, stuff + LAID, rest);
  }

  /**
   * A line drawn on a panel, as wide all along.
   *
   * @param {(readonly [number, number])[]} path on the panel
   * @param {Panel} panel
   * @param {number} wide in meters
   * @param {number} lift
   * @param {number} stuff
   * @param {{ turned?: boolean, single?: boolean }} [how] `turned` where the panel is
   */
  line(path, panel, wide, lift, stuff, { turned = false, single = false } = {}) {
    const middles = path.map(([u, v]) => new Vector3(...panel(u, v)));
    const outs = path.map(([u, v]) => new Vector3(...facing(panel, u, v, turned)));
    const asides = middles.map((_, at) => {
      const way = middles[Math.min(at + 1, path.length - 1)].clone().sub(middles[Math.max(at - 1, 0)]);
      return way.cross(outs[at]).normalize();
    });
    this.sheet(path.map((_, at) => at), [-0.5, 0.5], (at, side) => {
      const point = middles[at].clone().addScaledVector(asides[at], side * wide).addScaledVector(outs[at], lift);
      return [point.x, point.y, point.z];
    }, stuff + LAID, { single, turned: true });
  }

  /**
   * Something turned on a lathe.
   *
   * @param {readonly (readonly [number, number])[]} profile how far along the axis and from it
   * @param {Point} at
   * @param {'x' | 'z'} axis
   * @param {number} sides
   * @param {number} stuff
   * @param {{ hub?: Hub | null, single?: boolean }} [how]
   */
  turn(profile, at, axis, sides, stuff, { hub = null, single = false } = {}) {
    this.sheet(steps(sides), profile.map((_, number) => number), (u, number) => {
      const [along, from] = profile[number];
      const [cos, sin] = [Math.cos(u * Math.PI * 2) * from, Math.sin(u * Math.PI * 2) * from];
      return axis === 'x' ? [at[0] + along, at[1] + cos, at[2] + sin] : [at[0] + cos, at[1] + sin, at[2] + along];
    }, stuff, { hub, single });
  }

  /**
   * A plate with rounded edges between two outlines, such as a fin or a wing.
   *
   * @param {Panel} middle its middle layer, u and v from 0 to 1
   * @param {number} thick
   * @param {number} stuff
   * @param {{ us?: number, vs?: number, single?: boolean }} [how]
   */
  plate(middle, thick, stuff, { us = 6, vs = 4, single = false } = {}) {
    // Round the plate and back: the first and the last third of the way are its edges.
    const round = [...steps(vs).map((v) => /** @type {const} */ ([v, 1])), ...steps(vs).map((v) => /** @type {const} */ ([1 - v, -1]))];
    round.push(round[0]);
    this.sheet(steps(us), round.map((_, at) => at), (u, at) => {
      const [v, side] = round[at];
      const [point, out] = [middle(u, v), facing(middle, u, v)];
      const full = (thick / 2) * side * Math.sqrt(Math.max(0.04, 1 - (2 * v - 1) ** 4));
      return [point[0] + out[0] * full, point[1] + out[1] * full, point[2] + out[2] * full];
    }, stuff, { single });

    for (const end of [0, 1]) {
      this.sheet([-1, 1], steps(vs), (side, v) => {
        const [point, out] = [middle(end, v), facing(middle, end, v)];
        const full = (thick / 2) * side * Math.sqrt(Math.max(0.04, 1 - (2 * v - 1) ** 4));
        return [point[0] + out[0] * full, point[1] + out[1] * full, point[2] + out[2] * full];
      }, stuff, { single, turned: end === 1 });
    }
  }

  /**
   * Makes it so long from its foremost point to its hindmost, stands it on the road and puts its middle over 0.
   *
   * @param {number} long @returns {(at: Point) => Point} where a spot has gone
   */
  fit(long) {
    const [least, most] = [[Infinity, Infinity], [-Infinity, -Infinity]];

    for (let at = 0; at < this.positions.length; at += 3) {
      [this.positions[at + 1], this.positions[at + 2]].forEach((value, axis) => {
        least[axis] = Math.min(least[axis], value);
        most[axis] = Math.max(most[axis], value);
      });
    }

    const size = long / (most[1] - least[1]);
    const middle = (least[1] + most[1]) / 2;
    /** @type {(at: Point) => Point} */
    const moved = ([x, y, z]) => [x * size, (y - least[0]) * size, (z - middle) * size];

    for (let at = 0; at < this.stuff.length; at += 1) {
      const { positions, hubs } = this;
      [positions[at * 3], positions[at * 3 + 1], positions[at * 3 + 2]] = moved([positions[at * 3], positions[at * 3 + 1], positions[at * 3 + 2]]);

      if (hubs[at * 4 + 3] > 0) {
        [hubs[at * 4], hubs[at * 4 + 1], hubs[at * 4 + 2]] = moved([hubs[at * 4], hubs[at * 4 + 1], hubs[at * 4 + 2]]);
        hubs[at * 4 + 3] *= size;
      }
    }

    return moved;
  }

  /** @returns {BufferGeometry} with `stuff` and the wheel it belongs to at each corner */
  cast() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('stuff', new BufferAttribute(new Float32Array(this.stuff), 1));
    geometry.setAttribute('hub', new BufferAttribute(new Float32Array(this.hubs), 4));
    geometry.setIndex(this.layers.flat());
    return geometry;
  }
}
