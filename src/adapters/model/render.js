import { ease, fbm, grain, linear, noise } from './noise.js';

/**
 * Paints a model as a photograph would show it: each pixel lit by the sun and the sky it flies
 * under, in shadow where the model shades itself, darker in its corners, with the sky mirrored
 * in its polish and its panels, grime and wear on its skin. No canvas and no clock: a picture
 * comes back as pixels, the same every time for the same request, so it can be made on any
 * thread, once, and copied from then on.
 *
 * No pixel is as blue as a paddle's core or as white as the ball: highlights are warm.
 *
 * @import { Mesh } from './mesh.js'
 *
 * @typedef {readonly [number, number, number]} Rgb each from 0 to 255
 *
 * @typedef {object} Light the world a model is lit by and reflects
 * @property {Rgb} zenith the sky overhead
 * @property {Rgb} horizon the glow at its edge
 * @property {Rgb} ground
 * @property {Rgb} rim what lights it from under and beside: the lane's edges, a city
 * @property {readonly [number, number, number]} sun which way the sun is: to starboard, up, ahead
 * @property {Rgb} sunlight
 * @property {number} [lamps] how bright the lamps overhead are, where it is a hangar
 *
 * @typedef {object} Livery
 * @property {Rgb} paint
 * @property {Rgb} glow the light of its strips and in its engines
 * @property {string} decal none, stripes, chevrons, flames or signal
 * @property {number} span half its width, which decals are placed by
 *
 * @typedef {object} Pose
 * @property {number} raise how far above it the eye is, in radians
 * @property {number} [roll] radians, clockwise as seen from behind
 * @property {number} [yaw] radians, its nose to starboard
 * @property {number} [pitch] radians, its nose up
 *
 * @typedef {object} Picture
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data red, green, blue and alpha of each pixel
 */

export const MATERIAL = Object.freeze({ PAINT: 0, TRIM: 1, DARK: 2, METAL: 3, GLASS: 4, THROAT: 5, GLOW: 6, RED: 7, BARE: 8, HAZARD: 9, HULL: 10, ROCK: 11, WINDOWS: 12, WALL: 13, HOT: 14, MAGMA: 15, GEM: 16, HIDE: 17, PALE: 18, FIRE: 19, CANOPY: 20 });

/** @typedef {{ color: Rgb | null, metal: number, rough: number, coat: number, panels: number }} Surface */

/** What each material is made of; a null color is the livery's own paint, and a hull's is gunmetal tinted with it. */
/** @type {readonly Surface[]} */
const SURFACES = Object.freeze([
  { color: null, metal: 0.62, rough: 0.3, coat: 1, panels: 1 },
  { color: [118, 124, 134], metal: 0.75, rough: 0.36, coat: 0.45, panels: 1 },
  { color: [34, 37, 46], metal: 0.55, rough: 0.42, coat: 0.35, panels: 0.8 },
  { color: [150, 142, 136], metal: 1, rough: 0.26, coat: 0, panels: 0.25 },
  { color: [9, 13, 22], metal: 0.1, rough: 0.04, coat: 1.5, panels: 0 },
  { color: [255, 170, 90], metal: 0, rough: 1, coat: 0, panels: 0 },
  { color: [120, 200, 240], metal: 0, rough: 1, coat: 0, panels: 0 },
  { color: [190, 40, 36], metal: 0.2, rough: 0.45, coat: 0.5, panels: 0 },
  { color: [92, 88, 90], metal: 1, rough: 0.4, coat: 0, panels: 0.5 },
  { color: [214, 154, 44], metal: 0.1, rough: 0.5, coat: 0.3, panels: 0.4 },
  { color: null, metal: 0.8, rough: 0.34, coat: 0.6, panels: 1 },
  { color: null, metal: 0, rough: 0.85, coat: 0.05, panels: 0 },
  { color: [16, 22, 36], metal: 0.4, rough: 0.12, coat: 1, panels: 0 },
  { color: [52, 58, 74], metal: 0.35, rough: 0.5, coat: 0.25, panels: 0.5 },
  { color: [255, 120, 60], metal: 0, rough: 1, coat: 0, panels: 0 },
  { color: null, metal: 0, rough: 0.9, coat: 0.03, panels: 0 },
  { color: null, metal: 0.5, rough: 0.07, coat: 1.6, panels: 0 },
  { color: null, metal: 0, rough: 0.5, coat: 0.55, panels: 0 },
  { color: [206, 190, 160], metal: 0, rough: 0.4, coat: 0.5, panels: 0 },
  { color: [255, 120, 40], metal: 0, rough: 1, coat: 0, panels: 0 },
  { color: [9, 13, 22], metal: 0.1, rough: 0.04, coat: 1.5, panels: 0 },
]);

/** What tints a lit window: most are warm, a few floors of each tower are cold. */
const WINDOW = Object.freeze([[1, 1, 1], [0.35, 0.95, 2]]);
/** The undercoat that shows on some of a craft's panels, as light rather than as a color. */
export const PRIMER = Object.freeze([0.075, 0.082, 0.1]);
/** The eye is this far from the model, in its own units: near enough for its nose to look smaller. */
const EYE = 250;
/** Each pixel is the mean of this many samples a side. */
export const SAMPLES = 2;
const SHADOW_SIZE = 176;
/** Pixels left clear round a model in its picture. */
const MARGIN = 2;
/** The most blue a pixel has: well under a paddle's core and the ball. */
const MOST_BLUE = 230;
const MOST = 247;

/** @param {Rgb} rgb @returns {[number, number, number]} */
const light = ([red, green, blue]) => [linear(red), linear(green), linear(blue)];

/**
 * @param {Pose} pose
 * @returns {number[]} the nine numbers that turn a model's point into the world's
 */
function turning({ roll = 0, yaw = 0, pitch = 0 }) {
  const [sr, cr] = [Math.sin(roll), Math.cos(roll)];
  const [sy, cy] = [Math.sin(yaw), Math.cos(yaw)];
  const [sp, cp] = [Math.sin(pitch), Math.cos(pitch)];
  // Rolled first, round its own length; then its nose up; then turned aside.
  const rolled = [cr, sr, 0, -sr, cr, 0, 0, 0, 1];
  const pitched = [1, 0, 0, 0, cp, sp, 0, -sp, cp];
  const turned = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  return times(turned, times(pitched, rolled));
}

/** @param {number[]} a @param {number[]} b */
function times(a, b) {
  const product = [];

  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      product.push(a[row * 3] * b[column] + a[row * 3 + 1] * b[3 + column] + a[row * 3 + 2] * b[6 + column]);
    }
  }

  return product;
}

/**
 * Where a point of a model is in its picture, from its middle, in its own units, x to the right
 * and y down: what is drawn over a picture of a model is placed by this.
 *
 * @param {Pose} pose
 * @param {readonly [number, number, number]} point
 * @returns {{ x: number, y: number, near: number }} `near` is how much larger it looks than at the middle
 */
export function placeOf(pose, [px, py, pz]) {
  const turn = turning(pose);
  const wx = turn[0] * px + turn[1] * py + turn[2] * pz;
  const wy = turn[3] * px + turn[4] * py + turn[5] * pz;
  const wz = turn[6] * px + turn[7] * py + turn[8] * pz;
  const near = EYE / (EYE + wz * Math.cos(pose.raise) - wy * Math.sin(pose.raise));
  return { x: wx * near, y: -(wy * Math.cos(pose.raise) + wz * Math.sin(pose.raise)) * near, near };
}

/**
 * The smallest picture that holds all of a model, and where its middle is in that.
 *
 * @param {Mesh} mesh
 * @param {Pose} pose
 * @param {number} scale pixels to one of the model's units
 * @returns {{ width: number, height: number, x: number, y: number }}
 */
export function frameOf({ positions }, pose, scale) {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];

  for (let at = 0; at < positions.length; at += 3) {
    const { x, y } = placeOf(pose, [positions[at], positions[at + 1], positions[at + 2]]);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }

  const x = Math.ceil(-left * scale) + MARGIN;
  const y = Math.ceil(-top * scale) + MARGIN;
  return { width: x + Math.ceil(right * scale) + MARGIN, height: y + Math.ceil(bottom * scale) + MARGIN, x, y };
}

/**
 * Which triangle is nearest at each sample, and where on it.
 *
 * @param {Float64Array} points x, y and depth of each corner
 * @param {number} count corners
 * @param {number} width
 * @param {number} height
 * @param {(triangle: number) => boolean} [takes] which triangles there are
 */
export function cover(points, count, width, height, takes = () => true) {
  const depth = new Float32Array(width * height).fill(Infinity);
  const face = new Int32Array(width * height).fill(-1);
  const second = new Float32Array(width * height);
  const third = new Float32Array(width * height);

  for (let corner = 0; corner < count; corner += 3) {
    const at = corner * 3;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [points[at], points[at + 1], points[at + 2], points[at + 3], points[at + 4], points[at + 5], points[at + 6], points[at + 7], points[at + 8]];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

    if (Math.abs(area) < 1e-9 || !takes(corner / 3)) {
      continue;
    }

    const left = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const right = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
    const top = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const bottom = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));

    for (let y = top; y <= bottom; y += 1) {
      const py = y + 0.5;

      for (let x = left; x <= right; x += 1) {
        const px = x + 0.5;
        const v = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area;
        const w = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area;

        if (v < 0 || w < 0 || v + w > 1) {
          continue;
        }

        const deep = az + (bz - az) * v + (cz - az) * w;
        const index = y * width + x;

        if (deep < depth[index]) {
          depth[index] = deep;
          face[index] = corner;
          second[index] = v;
          third[index] = w;
        }
      }
    }
  }

  return { depth, face, second, third };
}

/**
 * How a model's skin varies over it: its panels, each a little lighter or darker than the next,
 * the seams between them, hatches in some, and the grime that streaks back from them.
 *
 * @param {number} u across the panel
 * @param {number} z along the craft
 * @param {number} salt which face of the model it is on
 * @returns {[number, number, number, number, number]} how light it is there, 1 in a seam, how much
 *   of the undercoat shows, and how its panel leans, across and along: no two are quite flush, so
 *   each mirrors a little of the sky of its own
 */
function skin(u, z, salt) {
  const row = Math.floor((z + 300) / 7.4);
  const within = (z + 300) / 7.4 - row;
  const shift = grain(row, salt) * 7;
  const wide = 4.4 + grain(row, salt + 7) * 6.4;
  const column = Math.floor((u + shift + 300) / wide);
  const across = (u + shift + 300) / wide - column;
  const seam = Math.min(within * 7.4, (1 - within) * 7.4, across * wide, (1 - across) * wide);
  let tone = 0.86 + 0.24 * grain(row * 31 + column, salt);
  // A seam is a hair's breadth: it darkens over a little less than a pixel up close.
  let line = Math.max(0, 1 - seam / 0.2) * 0.85;

  // A hatch in some of the panels, and a grille in a few.
  const kind = grain(column * 17 + row, salt + 3);

  if (kind > 0.66 && within > 0.26 && within < 0.74 && across > 0.22 && across < 0.78) {
    const edge = Math.min((within - 0.26) * 7.4, (0.74 - within) * 7.4, (across - 0.22) * wide, (0.78 - across) * wide);
    tone *= 0.9;
    line = Math.max(line, edge < 0.16 ? 0.6 : 0, kind > 0.93 && ((u * 1.6) % 1 + 1) % 1 < 0.45 ? 0.75 : 0);
  }

  // Grime, streaked along the airflow behind the seams, and a fine mottle.
  tone *= 0.86 + 0.17 * noise(u * 0.9 + salt, z * 0.09) + 0.08 * noise(u * 2.3, z * 2.3 + salt) - 0.1 * Math.max(0, within - 0.55);
  return [tone, line, grain(column * 13 + row * 5, salt + 11) > 0.84 ? 0.5 : 0, grain(column + 3, row + salt * 5) - 0.5, grain(row + 9, column + salt * 3) - 0.5];
}

/**
 * What a craft wears on its paint, seen from above.
 *
 * @param {Livery} livery
 * @param {number} x
 * @param {number} z
 * @param {[number, number, number]} paint
 * @returns {[number, number, number]} the color there
 */
export function marked({ decal, span, paint: rgb }, x, z, paint) {
  const out = Math.abs(x);
  const bright = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11 > 150;
  /** @type {[number, number, number]} */
  const ink = bright ? [0.012, 0.014, 0.022] : [0.72, 0.7, 0.66];

  switch (decal) {
    case 'stripes':
      return (out > 2.2 && out < 4.4) || (out > span * 0.7 && out < span * 0.77) ? ink : paint;
    case 'chevrons': {
      const along = z + out * 0.9;
      const band = ((along % 13) + 13) % 13;
      return out > span * 0.3 && out < span * 0.74 && band < 3.4 ? ink : paint;
    }
    case 'flames': {
      const lick = 15 - out * 0.62 + 5 * Math.sin(out * 0.9) - 8 * noise(x * 0.35 + 9, 3);
      return z > lick + 5 ? [0.72, 0.05, 0.04] : z > lick ? [0.85, 0.36, 0.03] : paint;
    }
    case 'signal': {
      const from = Math.hypot(out - span * 0.4, z + 3);
      return from < 1.7 || (from > 3.6 && from < 4.7) || (from > 6.4 && from < 7.3 && out > span * 0.4) ? ink : paint;
    }
    default:
      return paint;
  }
}

/**
 * Where each corner of a model is: turned as it is posed, and in its picture.
 *
 * @param {Mesh} mesh
 * @param {Pose} pose
 * @param {number} scale pixels to one of the model's units
 * @param {number} middleX where its middle is in the picture
 * @param {number} middleY
 */
export function projected({ positions }, pose, scale, middleX, middleY) {
  const count = positions.length / 3;
  const unit = scale * SAMPLES;
  const turn = turning(pose);
  const sine = Math.sin(pose.raise);
  const cosine = Math.cos(pose.raise);
  const world3 = new Float64Array(count * 3);
  const points = new Float64Array(count * 3);

  for (let corner = 0; corner < count; corner += 1) {
    const at = corner * 3;
    const [px, py, pz] = [positions[at], positions[at + 1], positions[at + 2]];
    const wx = turn[0] * px + turn[1] * py + turn[2] * pz;
    const wy = turn[3] * px + turn[4] * py + turn[5] * pz;
    const wz = turn[6] * px + turn[7] * py + turn[8] * pz;
    const deep = wz * cosine - wy * sine;
    const near = EYE / (EYE + deep);
    world3[at] = wx;
    world3[at + 1] = wy;
    world3[at + 2] = wz;
    points[at] = middleX * SAMPLES + wx * near * unit;
    points[at + 1] = middleY * SAMPLES - (wy * cosine + wz * sine) * near * unit;
    points[at + 2] = deep;
  }

  return { turn, world3, points, count };
}

/**
 * What of a model the sun reaches, and which way the sun is.
 *
 * @param {Float64Array} world3 each corner of it, as it is posed
 * @param {number} count corners
 * @param {readonly [number, number, number]} sun
 * @param {number} size how finely its shadow is cast
 * @param {(triangle: number) => boolean} [takes] which triangles cast one
 */
export function shadowed(world3, count, sun, size, takes) {
  // What the sun sees: anything farther from it than that is in shadow.
  const sunLong = Math.hypot(...sun);
  const [lx, ly, lz] = sun.map((value) => value / sunLong);
  // Two directions across the sun's rays.
  const flat = Math.hypot(lx, lz) || 1;
  const [ux, uy, uz] = [lz / flat, 0, -lx / flat];
  const [vx, vy, vz] = [uy * lz - uz * ly, uz * lx - ux * lz, ux * ly - uy * lx];
  const reach = 62;
  const grid = size / (reach * 2);
  const shaded = new Float64Array(count * 3);

  for (let corner = 0; corner < count; corner += 1) {
    const at = corner * 3;
    const [wx, wy, wz] = [world3[at], world3[at + 1], world3[at + 2]];
    shaded[at] = (wx * ux + wy * uy + wz * uz + reach) * grid;
    shaded[at + 1] = (wx * vx + wy * vy + wz * vz + reach) * grid;
    shaded[at + 2] = -(wx * lx + wy * ly + wz * lz);
  }

  const shadow = cover(shaded, count, size, size, takes).depth;
  /** @param {number} x @param {number} y @param {number} z @returns {number} how much of the sun reaches it */
  const sunny = (x, y, z) => {
    const across = (x * ux + y * uy + z * uz + reach) * grid - 0.5;
    const down = (x * vx + y * vy + z * vz + reach) * grid - 0.5;
    const from = -(x * lx + y * ly + z * lz) - 0.9;
    const left = Math.floor(across);
    const top = Math.floor(down);
    let open = 0;

    for (const [dx, dy, share] of /** @type {const} */ ([[0, 0, 0], [1, 0, 1], [0, 1, 2], [1, 1, 3]])) {
      const cell = (top + dy) * size + left + dx;
      const fx = across - left;
      const fy = down - top;
      const weight = (share & 1 ? fx : 1 - fx) * (share & 2 ? fy : 1 - fy);
      open += (left + dx < 0 || top + dy < 0 || left + dx >= size || top + dy >= size || shadow[cell] > from ? 1 : 0) * weight;
    }

    return open;
  };

  /** The same, softer at its edges. @param {number} x @param {number} y @param {number} z @returns {number} */
  const softly = (x, y, z) => {
    const across = (x * ux + y * uy + z * uz + reach) * grid - 0.5;
    const down = (x * vx + y * vy + z * vz + reach) * grid - 0.5;
    const from = -(x * lx + y * ly + z * lz) - 0.7;
    const left = Math.floor(across);
    const top = Math.floor(down);
    let open = 0;

    for (let dy = -1; dy <= 2; dy += 1) {
      const tall = dy < 0 ? 1 - down + top : dy > 1 ? down - top : 1;

      for (let dx = -1; dx <= 2; dx += 1) {
        const [column, row] = [left + dx, top + dy];
        const clear = column < 0 || row < 0 || column >= size || row >= size || shadow[row * size + column] > from;
        open += clear ? (dx < 0 ? 1 - across + left : dx > 1 ? across - left : 1) * tall : 0;
      }
    }

    return open / 9;
  };

  return { sunny, softly, lx, ly, lz };
}

/**
 * The light of a world and the paint of a livery, as light rather than as colors.
 *
 * @param {Light} world
 * @param {Livery} livery
 */
export function lightOf(world, livery) {
  const zenith = light(world.zenith);
  // The haze at the horizon is paler than its color: polish mirrors both.
  const pale = light(world.horizon);
  const haze = pale[0] * 0.3 + pale[1] * 0.59 + pale[2] * 0.11;
  const horizon = pale.map((value) => value * 0.45 + haze * 0.62 + 0.03);
  const ground = light(world.ground);
  const rim = light(world.rim);
  const sunlight = light(world.sunlight);
  // Pigment over metal is deeper than its swatch: the light on it brings it back.
  const paint = /** @type {[number, number, number]} */ (light(livery.paint).map((value, channel, all) => (value * 0.62 + (all[0] + all[1] + all[2]) * 0.035)));
  const glowing = light(livery.glow);

  return { zenith, horizon, ground, rim, sunlight, paint, glowing };
}

/**
 * @param {object} request
 * @param {Mesh} request.mesh
 * @param {Livery} request.livery
 * @param {Light} request.light
 * @param {Pose} request.pose
 * @param {number} request.scale pixels to one of the model's units
 * @param {number} request.width pixels
 * @param {number} request.height
 * @param {number} request.x where the model's middle is in the picture
 * @param {number} request.y
 * @returns {Picture}
 */
export function render({ mesh, livery, light: world, pose, scale, width, height, x: middleX, y: middleY }) {
  const { positions, normals, materials } = mesh;
  const wide = width * SAMPLES;
  const high = height * SAMPLES;
  const unit = scale * SAMPLES;
  const { turn, world3, points, count } = projected(mesh, pose, scale, middleX, middleY);
  const sine = Math.sin(pose.raise);
  const cosine = Math.cos(pose.raise);
  const { depth, face, second, third } = cover(points, count, wide, high);

  const { sunny, lx, ly, lz } = shadowed(world3, count, world.sun, SHADOW_SIZE);
  const { zenith, horizon, ground, rim, sunlight, paint, glowing } = lightOf(world, livery);
  const surfaces = SURFACES.map((surface) => ({ ...surface, color: surface.color ? light(surface.color) : paint }));
  surfaces[MATERIAL.HULL].color = /** @type {[number, number, number]} */ (paint.map((value, channel) => value * 0.16 + PRIMER[channel] * 0.95));
  // How far apart, in samples, the corners' darkness is felt.
  const near = Math.max(2, Math.round(1.7 * unit));
  const sum = new Float32Array(width * height * 4);

  for (let y = 0; y < high; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      const index = y * wide + x;
      const corner = face[index];

      if (corner < 0) {
        continue;
      }

      const b = second[index];
      const c = third[index];
      const a = 1 - b - c;
      const at = corner * 3;
      /** @param {ArrayLike<number>} values @param {number} axis */
      const blend = (values, axis) => values[at + axis] * a + values[at + 3 + axis] * b + values[at + 6 + axis] * c;
      const ox = blend(positions, 0);
      const oy = blend(positions, 1);
      const oz = blend(positions, 2);
      const mx = blend(normals, 0);
      const my = blend(normals, 1);
      const mz = blend(normals, 2);
      const wx = blend(world3, 0);
      const wy = blend(world3, 1);
      const wz = blend(world3, 2);
      let nx = turn[0] * mx + turn[1] * my + turn[2] * mz;
      let ny = turn[3] * mx + turn[4] * my + turn[5] * mz;
      let nz = turn[6] * mx + turn[7] * my + turn[8] * mz;
      const long = Math.hypot(nx, ny, nz) || 1;
      // Toward the eye: up and back. A face seen is a face turned to it, whichever way it was built.
      let facing = (ny * sine - nz * cosine) / long;
      const flip = facing < 0 ? -1 : 1;
      nx *= flip / long;
      ny *= flip / long;
      nz *= flip / long;
      facing = Math.abs(facing);

      const material = materials[corner / 3];
      const surface = surfaces[material];
      const pixel = (Math.floor(y / SAMPLES) * width + Math.floor(x / SAMPLES)) * 4;

      if (material === MATERIAL.FIRE) {
        // A flame: yellow at its heart, red at its edge.
        sum[pixel] += 1.5;
        sum[pixel + 1] += 0.07 + 0.55 * facing ** 2.4;
        sum[pixel + 2] += 0.008 + 0.07 * facing ** 6;
        sum[pixel + 3] += 1;
        continue;
      }

      if (material === MATERIAL.THROAT || material === MATERIAL.GLOW || material === MATERIAL.HOT) {
        // Its own light: a throat hottest in its middle, a strip evenly lit.
        const hot = material === MATERIAL.THROAT ? 0.35 + 1.5 * facing ** 3 : 0.7;
        const own = material === MATERIAL.THROAT ? 0.55 : material === MATERIAL.HOT ? 0.9 : 0;
        sum[pixel] += (glowing[0] * (1 - own) + 1 * own) * hot;
        sum[pixel + 1] += (glowing[1] * (1 - own) + 0.62 * own) * hot;
        sum[pixel + 2] += (glowing[2] * (1 - own) + 0.26 * own) * hot;
        sum[pixel + 3] += 1;
        continue;
      }

      // Its skin, by whichever face of the model it is on.
      let [red, green, blue] = surface.color;
      let { rough } = surface;
      let seam = 0;

      if (surface.panels > 0) {
        // Up or down on the craft itself, whichever way the face was built.
        const upward = my * flip;
        const top = Math.abs(upward) > 0.55;
        const [tone, line, primed, aside, along] = skin(top ? Math.abs(ox) : oy * 1.4, oz, top ? (upward > 0 ? 1 : 2) : 3);

        if (material === MATERIAL.PAINT) {
          [red, green, blue] = upward > 0.2 ? marked(livery, ox, oz, surface.color) : surface.color;

          // Some panels are left in primer, and its belly is all gunmetal.
          const bare = upward < -0.25 ? 0.8 : primed;
          red += (PRIMER[0] - red) * bare;
          green += (PRIMER[1] - green) * bare;
          blue += (PRIMER[2] - blue) * bare;
        }

        nx += aside * 0.07 * surface.panels;
        nz += along * 0.1 * surface.panels;
        const value = 1 + (tone - 1) * surface.panels;
        red *= value;
        green *= value;
        blue *= value;
        seam = line * surface.panels;
        rough += (1 - tone) * 0.4;
      }

      let window = 0;
      let ember = 0;

      if (material === MATERIAL.ROCK || material === MATERIAL.MAGMA) {
        // Strata across it, cracks down it, and paler dust on what lies flat.
        const side = Math.abs(mx) > Math.abs(mz) ? oz : ox;
        const strata = fbm(side * 0.05, oy * 0.42, 3);
        const crack = Math.abs(fbm(side * 0.22 + 7, oy * 0.09, 3) - 0.5);
        const value = (0.45 + strata * 0.95) * (0.55 + 0.45 * ease(0, 0.05, crack)) * (1 + 0.5 * Math.max(0, my * flip));
        red *= value;
        green *= value;
        blue *= value;
        nx += (noise(side * 1.1, oy * 1.1) - 0.5) * 0.55;
        ny += (noise(side * 1.1 + 40, oy * 1.1) - 0.5) * 0.55;

        if (material === MATERIAL.MAGMA) {
          // Its heart shows through its cracks, hottest where they are deepest.
          const vein = Math.abs(fbm(side * 0.055 + 31, oy * 0.06 + ox * 0.03 + 5, 4) - 0.5);
          ember = ease(0.055, 0.004, vein) * (0.35 + 0.9 * strata) + 0.12 * ease(0.16, 0.02, vein);
        }
      } else if (material === MATERIAL.WINDOWS && Math.abs(my) < 0.6) {
        // A curtain wall: floors of glass in a grid, some of them lit, whole runs of a floor at once.
        const side = (Math.abs(mx) > Math.abs(mz) ? oz + 60 : ox) + 300;
        const floor = Math.floor(oy / 2.1);
        const column = Math.floor(side / 1.5);
        const pane = Math.min(side / 1.5 - column, 1 - side / 1.5 + column) * 1.5;
        const sill = Math.min(oy / 2.1 - floor, 1 - oy / 2.1 + floor) * 2.1;
        const run = grain(floor, Math.floor(column / 5) + 31) * 0.6 + grain(column, floor) * 0.4;

        if (pane < 0.16 || sill < 0.3) {
          red = 0.03;
          green = 0.034;
          blue = 0.045;
          rough = 0.5;
        } else if (run > 0.6) {
          window = (0.25 + 0.75 * grain(column + 5, floor + 9)) * (0.6 + 0.4 * facing);
        }

        nx += (grain(column, floor + 77) - 0.5) * 0.05;
      }

      // How much of the sky a corner sees: less where its neighbors stand nearer the eye.
      let hidden = 0;

      for (let probe = 0; probe < 8; probe += 1) {
        const angle = probe * 0.785 + ((x * 7 + y * 13) & 7) * 0.098;
        const far = near * (probe & 1 ? 1 : 2.1);
        const px = Math.round(x + Math.cos(angle) * far);
        const py = Math.round(y + Math.sin(angle) * far);

        if (px >= 0 && py >= 0 && px < wide && py < high) {
          const over = depth[index] - depth[py * wide + px];
          hidden += over > 0.35 && over < 9 ? Math.min(1, over / 2.4) : 0;
        }
      }

      const open = 1 - Math.min(0.78, hidden / 8 * 1.15);
      const lit = Math.max(0, nx * lx + ny * ly + nz * lz) * (seam > 0.6 ? 0.45 : 1);
      const direct = lit > 0 ? lit * sunny(wx + nx * 0.5, wy + ny * 0.5, wz + nz * 0.5) : 0;

      // What it mirrors: the sky, bright along its horizon, and the ground under that.
      const twice = 2 * (ny * sine - nz * cosine);
      const rx = twice * nx + wx * 0.006;
      const ry = twice * ny - sine - wz * 0.005;
      const rz = twice * nz + cosine;
      const blur = 0.05 + rough * 0.75;
      const above = Math.min(1, Math.max(0, 0.5 + ry / (2 * blur)));
      const band = Math.exp(-((ry - 0.04) ** 2) / (0.012 + rough * 0.16));
      const high1 = Math.min(1, Math.max(0, ry)) ** 0.6;
      const glint = Math.max(0, rx * lx + ry * ly + rz * lz) ** (4 + 190 * (1 - rough) ** 3);
      const shine = glint * (0.5 + 7 * (1 - rough) ** 2) * (direct > 0 ? 1 : 0.12);
      const grazing = (1 - facing) ** 5;
      const coat = surface.coat * (0.045 + 0.75 * grazing) * open * (1 - seam);
      const dome = 0.5 + 0.5 * ny;
      const side = Math.max(0, -ny * 0.7 + Math.abs(nx) * 0.5);
      const wear = 1 - seam * 0.62;

      for (let channel = 0; channel < 3; channel += 1) {
        const own = channel === 0 ? red : channel === 1 ? green : blue;
        const sky = horizon[channel] + (zenith[channel] - horizon[channel]) * high1;
        const mirror = (ground[channel] * 0.6 * (1 - above) + sky * above + horizon[channel] * band * 0.9 + rim[channel] * 0.35 * Math.max(0, -ry) * Math.abs(rx)) * open;
        const around = ((zenith[channel] * 0.55 + horizon[channel] * 0.45) * dome + ground[channel] * (1 - dome) * 0.7 + rim[channel] * side * 0.4 + 0.12 * dome) * open;
        const matte = own * (1 - surface.metal * 0.72) * (sunlight[channel] * direct * 1.55 + around * 1.05);
        const polished = (own * surface.metal + 0.04) * (mirror * 1.35 + sunlight[channel] * shine);
        const lacquer = coat * (mirror * 1.7 + sunlight[channel] * shine * 1.4);
        sum[pixel + channel] += (matte + polished + lacquer) * wear + ember * (channel === 0 ? 2.1 : channel === 1 ? 0.62 : 0.1) + window * (channel === 0 ? 0.85 : channel === 1 ? 0.56 : 0.3) * WINDOW[Math.floor(oy / 8.4) & 1][channel];
      }

      sum[pixel + 3] += 1;
    }
  }

  return { width, height, data: developed(sum) };
}

/**
 * The light of each pixel as a picture: its brightest rolled off as film does, never to the
 * ball's white, and never as blue as a paddle's core.
 *
 * @param {Float32Array} sum
 */
export function developed(sum) {
  const data = new Uint8ClampedArray(sum.length);

  for (let index = 0; index < sum.length; index += 4) {
    const covered = sum[index + 3];

    if (covered === 0) {
      continue;
    }

    for (let channel = 0; channel < 3; channel += 1) {
      const value = (sum[index + channel] / covered) * 1.05;
      const film = (value * (2.51 * value + 0.03)) / (value * (2.43 * value + 0.59) + 0.14);
      data[index + channel] = Math.min(channel === 2 ? MOST_BLUE : MOST, Math.min(1, Math.max(0, film)) ** (1 / 2.2) * 255);
    }

    data[index + 3] = (covered / (SAMPLES * SAMPLES)) * 255;
  }

  return data;
}
