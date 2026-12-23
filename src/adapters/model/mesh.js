/**
 * Solid shapes, for models that are lit and shaded for real rather than drawn as outlines.
 * A model is built from parts: hulls lofted through cross-sections, wings with an airfoil's
 * thickness, tubes and boxes. Each part is triangles of one material; `finish` welds a part's
 * corners into smooth normals, sharp only where two faces meet at more than its crease.
 *
 * Axes, in a craft's own units: x to starboard, y up, z ahead, away from the eye.
 *
 * @typedef {readonly [number, number, number]} Point
 *
 * @typedef {object} Part
 * @property {number} material
 * @property {number} crease the cosine under which two faces meeting is a sharp edge
 * @property {Point[]} corners three to a triangle
 * @property {number[]} [heats] how hot it is at each of those, from 0 to 1
 *
 * @typedef {object} Mesh what `render` paints
 * @property {Float32Array} positions nine numbers a triangle
 * @property {Float32Array} normals nine numbers a triangle
 * @property {Uint8Array} materials one a triangle
 * @property {Float32Array} heats how hot it is, from 0 to 1, three a triangle
 * @property {{ digits: string, at: readonly [number, number], high: number }} [number] what is
 *   painted on its wings: how far out and how far ahead its middle is, and half its height
 * @property {'plain' | 'disc' | 'winged'} [scheme] how a deeper coat of its paint is laid on it
 *
 * @typedef {readonly [number, number, number, number, number?, number?]} Section a cross-section of
 *   a hull: how far ahead it is, half its width, how far it rises and falls from its middle, how
 *   high its middle is, and how square it is (2 is an ellipse, more is squarer)
 */

const TAU = Math.PI * 2;

/** Sharp where faces meet at more than about 40 degrees. */
const CREASE = 0.76;

/** @param {number} value @param {number} power */
const curve = (value, power) => Math.sign(value) * Math.abs(value) ** power;

/** An airfoil from its front edge to its back one: how far back, and how thick. */
const AIRFOIL = Object.freeze({
  plain: /** @type {const} */ ([[0, 0], [0.06, 0.62], [0.3, 1], [0.7, 0.62], [1, 0.06]]),
  fine: /** @type {const} */ ([[0, 0], [0.012, 0.3], [0.045, 0.56], [0.13, 0.84], [0.3, 1], [0.52, 0.88], [0.78, 0.46], [1, 0.06]]),
});

export class ModelBuilder {
  /** @param {{ fine?: boolean }} [make] whether it is made to be seen up close: rounder, its wings smoother */
  constructor({ fine = false } = {}) {
    this.fine = fine;
    /** @type {Part[]} */
    this.parts = [];
  }

  /**
   * @param {number} material
   * @param {number} [crease]
   * @returns {Part}
   */
  part(material, crease = CREASE) {
    const part = { material, crease, corners: [] };
    this.parts.push(part);
    return part;
  }

  /** @param {number} around @returns {number} how many sides something round is given */
  sides(around) {
    return this.fine && around > 6 ? Math.round(around * 0.8) * 2 : around;
  }

  /**
   * A hull through its cross-sections, from the nearest to the farthest, closed at both ends.
   *
   * @param {number} material
   * @param {readonly Section[]} sections
   * @param {{ around?: number, x?: number, crease?: number, open?: boolean }} [shape]
   */
  loft(material, sections, { around: sides = 20, x = 0, crease = CREASE, open = false } = {}) {
    const around = this.sides(sides);
    const part = this.part(material, crease);
    const rings = sections.map(([z, half, up, down, middle = 0, square = 2]) => {
      /** @type {Point[]} */
      const ring = [];

      for (let step = 0; step < around; step += 1) {
        const angle = (step / around) * TAU;
        const across = curve(Math.cos(angle), 2 / square);
        const high = curve(Math.sin(angle), 2 / square);
        ring.push([x + across * half, middle + high * (high > 0 ? up : down), z]);
      }

      return ring;
    });

    for (let index = 1; index < rings.length; index += 1) {
      for (let step = 0; step < around; step += 1) {
        const next = (step + 1) % around;
        quad(part, rings[index - 1][step], rings[index - 1][next], rings[index][next], rings[index][step]);
      }
    }

    if (!open) {
      for (const [ring, z, middle, outward] of /** @type {[Point[], number, number, boolean][]} */ ([
        [rings[0], sections[0][0], sections[0][4] ?? 0, false],
        [rings[rings.length - 1], sections[sections.length - 1][0], sections[sections.length - 1][4] ?? 0, true],
      ])) {
        for (let step = 0; step < around; step += 1) {
          const next = (step + 1) % around;
          part.corners.push(...(outward ? [ring[step], ring[next]] : [ring[next], ring[step]]), [x, middle, z]);
        }
      }
    }

    return this;
  }

  /**
   * A wing, a fin or a canard: a blade between a root and a tip, each a chord with a thickness,
   * shaped like an airfoil: blunt in front, thickest a third of the way back, thin behind.
   *
   * @param {number} material
   * @param {{ at: Point, chord: number, thick: number }} root `at` is the middle of its front edge
   * @param {{ at: Point, chord: number, thick: number }} tip
   * @param {{ up?: Point, mirror?: boolean }} [shape] which way its thickness goes, and whether there
   *   is one on the other side too
   */
  blade(material, root, tip, { up = [0, 1, 0], mirror = true } = {}) {
    const profile = this.fine ? AIRFOIL.fine : AIRFOIL.plain;

    for (const side of mirror ? [1, -1] : [1]) {
      const part = this.part(material);
      /** @param {{ at: Point, chord: number, thick: number }} end @returns {Point[]} */
      const section = ({ at, chord, thick }) => [
        ...profile.map(([back, high]) => /** @type {Point} */ ([side * (at[0] + up[0] * high * thick), at[1] + up[1] * high * thick, at[2] - back * chord])),
        ...[...profile].reverse().slice(0, -1).map(([back, high]) => /** @type {Point} */ ([side * (at[0] - up[0] * high * thick), at[1] - up[1] * high * thick, at[2] - back * chord])),
      ];
      const inner = section(root);
      const outer = section(tip);
      const count = inner.length;

      for (let step = 0; step < count; step += 1) {
        const next = (step + 1) % count;
        const face = [inner[step], inner[next], outer[next], outer[step]];
        quad(part, ...(/** @type {[Point, Point, Point, Point]} */ (side > 0 ? face : face.reverse())));
      }

      for (let step = 1; step < count - 1; step += 1) {
        const cap = [outer[0], outer[step], outer[step + 1]];
        part.corners.push(...(side > 0 ? cap : cap.reverse()));
      }
    }

    return this;
  }

  /**
   * A tube along the craft, through its radii from the nearest to the farthest; radii that come
   * back toward the eye turn it inside out, as a nozzle's throat does.
   *
   * @param {number} material
   * @param {Point} at
   * @param {readonly (readonly [number, number])[]} radii how far ahead of `at`, and how wide
   * @param {{ around?: number, squash?: number, crease?: number, heats?: readonly number[] }} [shape]
   *   `heats` is how hot each of its rings is
   */
  tube(material, [x, y, z], radii, { around: sides = 16, squash = 1, crease = CREASE, heats } = {}) {
    const around = this.sides(sides);
    const part = this.part(material, crease);
    const rings = radii.map(([ahead, radius]) => {
      /** @type {Point[]} */
      const ring = [];

      for (let step = 0; step < around; step += 1) {
        const angle = (step / around) * TAU;
        ring.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * squash, z + ahead]);
      }

      return ring;
    });

    for (let index = 1; index < rings.length; index += 1) {
      for (let step = 0; step < around; step += 1) {
        const next = (step + 1) % around;
        quad(part, rings[index - 1][step], rings[index - 1][next], rings[index][next], rings[index][step]);

        if (heats) {
          const [near, far] = [heats[index - 1], heats[index]];
          (part.heats ??= []).push(near, near, far, near, far, far);
        }
      }
    }

    return this;
  }

  /**
   * A part of a tube, from one angle round it to another: a petal of a nozzle.
   *
   * @param {number} material
   * @param {Point} at
   * @param {readonly (readonly [number, number])[]} radii how far ahead of `at`, and how far out
   * @param {readonly [number, number]} angles
   * @param {{ squash?: number, heats?: readonly number[] }} [shape]
   */
  petal(material, [x, y, z], radii, [from, to], { squash = 1, heats = [] } = {}) {
    const part = this.part(material, 0.5);
    part.heats = [];
    /** @param {readonly [number, number]} ring @param {number} angle @returns {Point} */
    const place = ([ahead, out], angle) => [x + Math.cos(angle) * out, y + Math.sin(angle) * out * squash, z + ahead];

    for (let index = 1; index < radii.length; index += 1) {
      const [near, far] = [heats[index - 1] ?? 0, heats[index] ?? 0];

      for (let step = 0; step < 2; step += 1) {
        const [a, b] = [from + ((to - from) * step) / 2, from + ((to - from) * (step + 1)) / 2];
        quad(part, place(radii[index - 1], a), place(radii[index - 1], b), place(radii[index], b), place(radii[index], a));
        part.heats.push(near, near, far, near, far, far);
      }
    }

    return this;
  }

  /**
   * A solid turned round an upright axis, from its profile, top to bottom: a dome, a disc.
   *
   * @param {number} material
   * @param {readonly (readonly [number, number])[]} profile how far out, and how high
   * @param {{ around?: number, crease?: number, z?: number }} [shape]
   */
  turned(material, profile, { around = 40, crease = CREASE, z = 0 } = {}) {
    const part = this.part(material, crease);
    /** @param {readonly [number, number]} point @param {number} step @returns {Point} */
    const at = ([out, high], step) => [Math.cos((step / around) * TAU) * out, high, z + Math.sin((step / around) * TAU) * out];

    for (let index = 1; index < profile.length; index += 1) {
      for (let step = 0; step < around; step += 1) {
        quad(part, at(profile[index - 1], step + 1), at(profile[index - 1], step), at(profile[index], step), at(profile[index], step + 1));
      }
    }

    return this;
  }

  /**
   * A block, narrower on top if it tapers.
   *
   * @param {number} material
   * @param {Point} middle
   * @param {Point} size its width, height and length
   * @param {{ taper?: number, mirror?: boolean, turn?: number }} [shape] `turn` leans it outward, in radians
   */
  block(material, middle, size, { taper = 1, mirror = false, turn = 0 } = {}) {
    for (const side of mirror ? [1, -1] : [1]) {
      const part = this.part(material);
      /** @param {number} sx @param {number} sy @param {number} sz @returns {Point} */
      const corner = (sx, sy, sz) => {
        const narrow = sy > 0 ? taper : 1;
        const x = (sx * size[0] * narrow) / 2;
        const y = (sy * size[1]) / 2;
        return [side * (middle[0] + x * Math.cos(turn) + y * Math.sin(turn)), middle[1] + y * Math.cos(turn) - x * Math.sin(turn), middle[2] + (sz * size[2] * (sy > 0 ? (1 + taper) / 2 : 1)) / 2];
      };
      const faces = /** @type {[Point, Point, Point, Point][]} */ ([
        [corner(-1, 1, -1), corner(-1, 1, 1), corner(1, 1, 1), corner(1, 1, -1)],
        [corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1), corner(-1, -1, 1)],
        [corner(-1, -1, -1), corner(-1, 1, -1), corner(1, 1, -1), corner(1, -1, -1)],
        [corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1)],
        [corner(1, -1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(1, -1, 1)],
        [corner(-1, -1, -1), corner(-1, -1, 1), corner(-1, 1, 1), corner(-1, 1, -1)],
      ]);

      for (const face of faces) {
        quad(part, ...(side > 0 ? face : /** @type {[Point, Point, Point, Point]} */ ([...face].reverse())));
      }
    }

    return this;
  }

  /** @returns {Mesh} */
  finish() {
    const count = this.parts.reduce((sum, part) => sum + part.corners.length, 0);
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const materials = new Uint8Array(count / 3);
    const heats = new Float32Array(count);
    let corner = 0;

    for (const part of this.parts) {
      const faces = facesOf(part);
      /** @type {Map<string, number[]>} */
      const around = new Map();
      const keys = part.corners.map((point) => point.map((value) => Math.round(value * 200)).join());

      keys.forEach((key, index) => {
        const face = Math.floor(index / 3);
        const known = around.get(key);

        if (known) {
          known.push(face);
        } else {
          around.set(key, [face]);
        }
      });

      part.corners.forEach((point, index) => {
        const own = faces[Math.floor(index / 3)];
        let [nx, ny, nz] = [0, 0, 0];

        for (const face of /** @type {number[]} */ (around.get(keys[index]))) {
          const other = faces[face];

          if (own.x * other.x + own.y * other.y + own.z * other.z >= part.crease) {
            nx += other.x * other.area;
            ny += other.y * other.area;
            nz += other.z * other.area;
          }
        }

        const long = Math.hypot(nx, ny, nz) || 1;
        positions.set(point, corner * 3);
        normals.set([nx / long, ny / long, nz / long], corner * 3);

        heats[corner] = part.heats?.[index] ?? 0;

        if (corner % 3 === 0) {
          materials[corner / 3] = part.material;
        }

        corner += 1;
      });
    }

    return { positions, normals, materials, heats };
  }
}

/** @param {Part} part @param {Point} a @param {Point} b @param {Point} c @param {Point} d */
function quad(part, a, b, c, d) {
  part.corners.push(a, b, c, a, c, d);
}

/**
 * Which way each triangle of a part faces, and how large it is.
 *
 * @param {Part} part
 */
function facesOf({ corners }) {
  const faces = [];

  for (let index = 0; index < corners.length; index += 3) {
    const [a, b, c] = [corners[index], corners[index + 1], corners[index + 2]];
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const x = uz * vy - uy * vz;
    const y = ux * vz - uz * vx;
    const z = uy * vx - ux * vy;
    const area = Math.hypot(x, y, z);
    faces.push(area > 0 ? { x: x / area, y: y / area, z: z / area, area } : { x: 0, y: 1, z: 0, area: 0 });
  }

  return faces;
}
