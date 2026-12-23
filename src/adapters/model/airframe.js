import { ease, grain, noise } from './noise.js';
import { cover, developed, lightOf, marked, MATERIAL, PRIMER, projected, SAMPLES, shadowed } from './render.js';

/**
 * Paints whatever flies: a craft of the Warp game, a ship of the Nova game's fleet. It is lit as
 * every other model is, but finished as an aircraft is: pigment under a clear coat that mirrors
 * the sky sharply, long panels with hair-thin seams and rivets, edges that are rounded and worn
 * to the metal, carbon with its weave, titanium tempered by heat, nozzles that glow deep inside,
 * a number on the wings, and glass that is looked through, with whoever flies it under it.
 *
 * It takes two passes: which way every sample faces first, then its light, because an edge is
 * only known by what is next to it.
 *
 * @import { Mesh } from './mesh.js'
 * @import { Light, Livery, Picture, Pose, Rgb } from './render.js'
 *
 * @typedef {{ color: Rgb | null, metal: number, rough: number, coat: number, panels: number, wear: number }} Finish
 *
 * @typedef {object} Plate where on a craft's skin a place is, written over and over
 * @property {number} tone how light its panel is
 * @property {number} seam 1 in a seam
 * @property {number} rivet 1 in the head of a rivet
 * @property {number} dull how much duller or glossier its panel is than the rest
 * @property {number} aside how its panel leans across: no two are quite flush
 * @property {number} along and lengthwise
 */

/** What each material of an aircraft is made of; a null color is the livery's own paint. */
/** @type {Readonly<Record<number, Finish>>} */
const FINISHES = Object.freeze({
  [MATERIAL.PAINT]: { color: null, metal: 0.42, rough: 0.38, coat: 1, panels: 1, wear: 1 },
  [MATERIAL.TRIM]: { color: [150, 156, 168], metal: 0.5, rough: 0.4, coat: 0.55, panels: 0.8, wear: 0.8 },
  [MATERIAL.DARK]: { color: [25, 27, 33], metal: 0.3, rough: 0.4, coat: 0.7, panels: 0.35, wear: 0.5 },
  [MATERIAL.METAL]: { color: [188, 182, 176], metal: 1, rough: 0.16, coat: 0, panels: 0, wear: 0 },
  [MATERIAL.GLASS]: { color: [9, 13, 22], metal: 0.1, rough: 0.04, coat: 1.5, panels: 0, wear: 0 },
  [MATERIAL.RED]: { color: [196, 34, 30], metal: 0.1, rough: 0.4, coat: 0.8, panels: 0, wear: 0.7 },
  [MATERIAL.BARE]: { color: [120, 114, 112], metal: 1, rough: 0.3, coat: 0, panels: 0.3, wear: 0 },
  [MATERIAL.HAZARD]: { color: [226, 160, 40], metal: 0.1, rough: 0.45, coat: 0.6, panels: 0.3, wear: 0.8 },
  [MATERIAL.HULL]: { color: null, metal: 0.55, rough: 0.36, coat: 0.7, panels: 1, wear: 0.9 },
});
const LAMPS = new Set(/** @type {number[]} */ ([MATERIAL.THROAT, MATERIAL.GLOW, MATERIAL.HOT]));

/** Metal once the paint has gone off an edge. */
const WORN = Object.freeze([0.52, 0.5, 0.48]);
/** What heat does to titanium, from cool to hot: straw, bronze, violet, blue. */
const TEMPER = Object.freeze([[1, 1, 1], [1.12, 0.92, 0.62], [1.04, 0.62, 0.5], [0.72, 0.5, 0.86], [0.42, 0.6, 1.12]]);
/** How much of the light behind it a canopy lets through: smoked, a little gold. */
const TINT = Object.freeze([0.5, 0.45, 0.4]);
/** The most light a sample gives. */
const BRIGHTEST = 1.9;
/** How far off, as shares of a unit and a half, a place looks for what shades it: close by, and well away. */
const OPENING = Object.freeze([0.8, 1.7, 3.2, 1.2]);
/** How far from an edge it is rounded, in a craft's own units. */
const BEVEL = 0.2;
/** Panels are cut out of cells this wide and this long. */
const CELL = Object.freeze([13.6, 17.8]);
/** Seams and rivets are this wide. */
const SEAM = 0.13;
const RIVET = 0.12;

/** A number is painted taller than it looks: it is seen from behind, along the wing. */
const TALL = 1.6;
/** Seven strokes of a numeral, on a grid one wide and two high, and which of them each has. */
const STROKES = Object.freeze([[0, 2, 1, 2], [1, 2, 1, 1], [1, 1, 1, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 2, 0, 1], [0, 1, 1, 1]]);
const NUMERALS = Object.freeze(['012345', '12', '01643', '01623', '5612', '05623', '056234', '012', '0123456', '012356']);

/**
 * The panel a place on the skin is in. The skin is cut the way a craft's is: long frames run
 * right across it, and each bay between them is divided again, and again, never into bricks.
 *
 * @param {number} u across
 * @param {number} z along the craft
 * @param {number} salt which face of the model it is on
 * @param {number} fine samples to a unit: what is thinner than one fades instead of flickering
 * @param {Plate} plate written to
 */
function plating(u, z, salt, fine, plate) {
  const [wide, long] = CELL;
  const column = Math.floor((u + 400) / wide);
  const row = Math.floor((z + 400 + salt * 3.1) / long);
  let left = column * wide - 400;
  let right = left + wide;
  let back = row * long - 400 - salt * 3.1;
  let front = back + long;
  let id = Math.imul(column, 73) + Math.imul(row, 151) + salt * 17;

  for (let cut = 0; cut < 3; cut += 1) {
    const chance = grain(id, cut + 41);

    if (cut > 0 && chance < 0.3) {
      break;
    }

    const share = 0.32 + 0.36 * grain(id, cut + 5);
    id = Math.imul(id, 2);

    if (right - left > (front - back) * (0.55 + chance * 0.5)) {
      const at = left + (right - left) * share;
      if (u < at) right = at; else { left = at; id += 1; }
    } else {
      const at = back + (front - back) * share;
      if (z < at) front = at; else { back = at; id += 1; }
    }
  }

  const across = Math.min(u - left, right - u);
  const lengthwise = Math.min(z - back, front - z);
  const edge = Math.min(across, lengthwise);
  const width = Math.max(SEAM, 0.75 / fine);
  let seam = Math.max(0, 1 - edge / width) * Math.min(1, (SEAM * fine) / 0.75 + 0.25);
  let tone = 0.9 + 0.17 * grain(id, 3);

  // A hatch in some of them, its corners cut.
  if (grain(id, 13) > 0.72 && right - left > 3 && front - back > 3) {
    const hx = Math.abs(u - (left + right) / 2) - (right - left) * 0.24;
    const hz = Math.abs(z - (back + front) / 2) - (front - back) * 0.24;
    const rim = Math.max(hx, hz, (hx + hz) * 0.7 + 0.5);

    if (rim < width) {
      seam = Math.max(seam, Math.max(0, 1 - Math.abs(rim) / width) * 0.7);
      tone *= rim < 0 ? 0.96 : 1;
    }
  }

  // Rivets just inside the seams, once they are near enough to be seen at all.
  plate.rivet = 0;

  if (fine > 7 && edge < 0.62 && edge > 0.2) {
    const run = across < lengthwise ? z : u;
    const beside = (((run / 0.92) % 1) + 1) % 1 - 0.5;
    const from = Math.hypot(beside * 0.92, edge - 0.42);
    plate.rivet = Math.max(0, 1 - from / Math.max(RIVET, 0.6 / fine)) * Math.min(1, (fine - 7) / 12);
  }

  // The airflow streaks grime back over it, and the sun has faded it unevenly.
  tone *= 0.84 + 0.2 * noise(u * 1.1 + salt * 7, z * 0.07) + 0.12 * noise(u * 0.23 + 9, z * 0.21 + salt);
  plate.tone = tone;
  plate.seam = seam;
  plate.dull = grain(id, 29) - 0.5;
  plate.aside = grain(id, 31) - 0.5;
  plate.along = grain(id, 37) - 0.5;
}

/**
 * How a craft leaves its makers: a deeper coat of its paint across the wings, on their tips and
 * over its nose, cut on the slant, with a pale line where the two meet.
 *
 * @param {number} out
 * @param {number} z
 * @param {number} span
 * @param {number} fine samples to a unit
 * @returns {number} 1 where it is deeper, 0 where it is not, and less than 0 on the line
 */
function twoTone(out, z, span, fine) {
  // How far inside the nearest of its deeper parts: a band across the wing, the tip, the nose.
  const slant = out + z * 0.32;
  const wing = Math.max(Math.min(slant - span * 0.6, span * 0.665 - slant), slant - span * 0.77);
  const inside = out > span * 0.24 ? wing : z - span * 0.78 - out * 0.6;
  const deep = Math.min(1, Math.max(0, inside * fine + 0.5));
  const line = Math.min(1, Math.max(0, (0.26 - Math.abs(inside + 0.75)) * fine + 0.5));
  return deep > 0 ? deep : -line * 0.75;
}

/** The same for a craft that is round: a deeper ring round its deck. @param {number} out @param {number} fine */
function ringed(out, fine) {
  const inside = Math.min(out - 21.4, 24.2 - out);
  const deep = Math.min(1, Math.max(0, inside * fine + 0.5));
  return deep > 0 ? deep : -Math.min(1, Math.max(0, (0.2 - Math.abs(inside + 0.55)) * fine + 0.5)) * 0.75;
}

/**
 * How much of a craft's number is painted at a place on its wing.
 *
 * @param {string} digits
 * @param {number} x from the number's middle, in digits' half heights
 * @param {number} z up it
 * @param {number} fine samples to one of those
 * @returns {number} 0 to 1
 */
export function numbered(digits, x, z, fine) {
  if (Math.abs(z) > 1.3 || Math.abs(x) > digits.length * 0.85) {
    return 0;
  }

  // Leaning forward, like everything about a racer.
  const leaned = x - z * 0.2;
  const digit = Math.floor(leaned / 1.5 + digits.length / 2);

  if (digit < 0 || digit >= digits.length) {
    return 0;
  }

  const px = leaned - (digit - digits.length / 2 + 0.5) * 1.5 + 0.5;
  const py = z + 1;
  let least = 9;

  for (const stroke of NUMERALS[Number(digits[digit])]) {
    const [ax, ay, bx, by] = STROKES[Number(stroke)];
    const along = Math.min(0.9, Math.max(0.1, (px - ax) * (bx - ax) + (py - ay) * (by - ay)));
    least = Math.min(least, Math.hypot(px - ax - (bx - ax) * along, py - ay - (by - ay) * along));
  }

  return Math.min(1, Math.max(0, (0.17 - least) * fine + 0.5));
}

/** @param {number} heat 0 to 1 @param {number} channel */
function tempered(heat, channel) {
  const at = heat * (TEMPER.length - 1);
  const step = Math.min(TEMPER.length - 2, Math.floor(at));
  return TEMPER[step][channel] + (TEMPER[step + 1][channel] - TEMPER[step][channel]) * (at - step);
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
export function renderAirframe({ mesh, livery, light: world, pose, scale, width, height, x: middleX, y: middleY }) {
  const { positions, normals, materials, heats, number, scheme } = mesh;
  const wide = width * SAMPLES;
  const high = height * SAMPLES;
  const unit = scale * SAMPLES;
  const { turn, world3, points, count } = projected(mesh, pose, scale, middleX, middleY);
  const sine = Math.sin(pose.raise);
  const cosine = Math.cos(pose.raise);
  const { depth, face, second, third } = cover(points, count, wide, high, (triangle) => materials[triangle] !== MATERIAL.CANOPY);
  const glazed = materials.includes(MATERIAL.CANOPY) ? cover(points, count, wide, high, (triangle) => materials[triangle] === MATERIAL.CANOPY) : null;
  const { softly, lx, ly, lz } = shadowed(world3, count, world.sun, 320, (triangle) => materials[triangle] !== MATERIAL.CANOPY);

  // Which way each sample faces.
  const facings = new Float32Array(wide * high * 3);

  for (let index = 0; index < face.length; index += 1) {
    const corner = face[index];

    if (corner < 0) {
      continue;
    }

    const at = corner * 3;
    const b = second[index];
    const c = third[index];
    const a = 1 - b - c;
    const mx = normals[at] * a + normals[at + 3] * b + normals[at + 6] * c;
    const my = normals[at + 1] * a + normals[at + 4] * b + normals[at + 7] * c;
    const mz = normals[at + 2] * a + normals[at + 5] * b + normals[at + 8] * c;
    const nx = turn[0] * mx + turn[1] * my + turn[2] * mz;
    const ny = turn[3] * mx + turn[4] * my + turn[5] * mz;
    const nz = turn[6] * mx + turn[7] * my + turn[8] * mz;
    const long = (Math.hypot(nx, ny, nz) || 1) * (ny * sine - nz * cosine < 0 ? -1 : 1);
    facings[index * 3] = nx / long;
    facings[index * 3 + 1] = ny / long;
    facings[index * 3 + 2] = nz / long;
  }

  const { zenith, horizon, ground, rim, sunlight, paint, glowing } = lightOf(world, livery);
  const lamps = world.lamps ?? 0;
  // What fills a shadow has come off so much that little of its color is left.
  const gray = (/** @type {number[]} */ of) => of.map((value) => value * 0.45 + (of[0] * 0.3 + of[1] * 0.59 + of[2] * 0.11) * 0.55);
  const [over, under, flank] = [gray(zenith.map((value, channel) => value * 0.6 + horizon[channel] * 0.4)), gray(ground), gray(rim)];
  // Under a clear coat pigment is deep and pure: the coat's own reflections are its highlights.
  const most = Math.max(...paint);
  const pure = /** @type {[number, number, number]} */ (paint.map((value) => Math.max(0.004, value * 1.12 - most * 0.07)));
  const finishes = Object.fromEntries(Object.entries(FINISHES).map(([material, finish]) => [material, { ...finish, tone: /** @type {[number, number, number]} */ (finish.color ? finish.color.map((value) => (value / 255) ** 2.2) : pure) }]));
  finishes[MATERIAL.HULL].tone = /** @type {[number, number, number]} */ (pure.map((value, channel) => value * 0.1 + PRIMER[channel] * 0.75));

  const sum = new Float32Array(width * height * 4);
  const lit = new Float32Array(width * height * 3);
  const mirrored = [0, 0, 0];
  const sheen = [0, 0, 0];
  /** @type {Plate} */
  const plate = { tone: 1, seam: 0, rivet: 0, dull: 0, aside: 0, along: 0 };
  const beside = Math.max(1, Math.round(BEVEL * unit));
  const near = Math.max(2, Math.round(1.5 * unit));
  const nearby = [1, 0, -1, 0, 0, 1, 0, -1];
  // Where each of eight kinds of sample looks for what shades it: turned a little from one to the next.
  const probes = new Int32Array(8 * 8 * 2);

  for (let kind = 0; kind < 8; kind += 1) {
    for (let probe = 0; probe < 8; probe += 1) {
      const angle = probe * 0.785 + kind * 0.098;
      const away = near * OPENING[probe & 3];
      probes[(kind * 8 + probe) * 2] = Math.round(Math.cos(angle) * away);
      probes[(kind * 8 + probe) * 2 + 1] = Math.round(Math.sin(angle) * away);
    }
  }


  /**
   * What is mirrored that way: the sky down to its bright horizon, with streaks of cloud in it
   * when the mirror is sharp, or a hangar's long lamps; and the ground under that.
   *
   * @param {number[]} out
   * @param {number} rx @param {number} ry @param {number} rz
   * @param {number} blur 0 for a mirror
   */
  const mirror = (out, rx, ry, rz, blur) => {
    const above = Math.min(1, Math.max(0, 0.5 + ry / (2 * (0.03 + blur * 0.8))));
    const up = Math.min(1, Math.max(0, ry)) ** 0.55;
    const band = Math.exp(-((ry - 0.05) ** 2) / (0.006 + blur * 0.16));
    let cloud = 1;
    let lamp = 0;

    if (blur < 0.6) {
      if (lamps > 0) {
        // Long lamps hung lengthwise overhead.
        const aside = ry > 0.12 ? rx / ry : 9;
        const bar = Math.abs(((aside * 1.15 + 50.5) % 1) - 0.5);
        lamp = ry > 0.12 && Math.abs(aside) < 2.3 ? lamps * ease(0.17 + blur * 0.3, 0.1, bar) * ease(0.12, 0.3, ry) : 0;
      } else {
        const streak = noise(rx * 2.4 + rz * 1.3 + 40, ry * 7.5 + 11);
        cloud = 0.72 + 0.85 * ease(0.35, 0.75, streak) * (1 - blur);
      }
    }

    for (let channel = 0; channel < 3; channel += 1) {
      const sky = (horizon[channel] + (zenith[channel] - horizon[channel]) * up) * cloud;
      out[channel] = ground[channel] * 0.5 * (1 - above) + sky * above + horizon[channel] * band * (blur < 0.1 ? 1 : 0.5) + rim[channel] * 0.5 * Math.max(0, -ry) * Math.abs(rx) + lamp * (channel === 2 ? 1.05 : 1);
    }
  };

  for (let y = 0; y < high; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      const index = y * wide + x;
      const corner = face[index];
      const pixel = Math.floor(y / SAMPLES) * width + Math.floor(x / SAMPLES);
      const pane = glazed && glazed.face[index] >= 0 && glazed.depth[index] < depth[index] ? glazed.face[index] : -1;

      if (corner < 0 && pane < 0) {
        continue;
      }

      let [red, green, blue] = [0.01, 0.012, 0.018];

      if (corner >= 0) {
        const at = corner * 3;
        const b = second[index];
        const c = third[index];
        const a = 1 - b - c;
        const material = materials[corner / 3];
        const heat = heats[corner] * a + heats[corner + 1] * b + heats[corner + 2] * c;
        let nx = facings[index * 3];
        let ny = facings[index * 3 + 1];
        let nz = facings[index * 3 + 2];
        let facing = Math.max(0, ny * sine - nz * cosine);

        if (LAMPS.has(material)) {
          // Its own light: a strip is evenly lit; a nozzle is dull at its mouth and white-hot deep inside.
          const throat = material === MATERIAL.THROAT;
          const hot = throat ? (0.05 + 2.3 * heat * heat * heat) * (heat < 0.7 && Math.floor(heat * 46) % 4 === 0 ? 0.45 : 1) : material === MATERIAL.HOT ? 0.8 : 0.72;
          const own = throat ? ease(0.5, 1, heat) * 0.62 : material === MATERIAL.HOT ? 0.9 : 0;
          red = (glowing[0] * (1 - own) + own) * hot;
          green = (glowing[1] * (1 - own) + 0.8 * own) * hot;
          blue = (glowing[2] * (1 - own) + 0.5 * own) * hot;
          const spill = throat ? 1 : 1.5;
          lit[pixel * 3] += red * spill;
          lit[pixel * 3 + 1] += green * spill;
          lit[pixel * 3 + 2] += blue * spill;
        } else {
          const finish = finishes[material] ?? finishes[MATERIAL.TRIM];
          const ox = positions[at] * a + positions[at + 3] * b + positions[at + 6] * c;
          const oy = positions[at + 1] * a + positions[at + 4] * b + positions[at + 7] * c;
          const oz = positions[at + 2] * a + positions[at + 5] * b + positions[at + 8] * c;
          const wx = world3[at] * a + world3[at + 3] * b + world3[at + 6] * c;
          const wy = world3[at + 1] * a + world3[at + 4] * b + world3[at + 7] * c;
          const wz = world3[at + 2] * a + world3[at + 5] * b + world3[at + 8] * c;
          // Up or down on the craft itself, whichever way the face was built.
          const upward = turn[1] * nx + turn[4] * ny + turn[7] * nz;
          let { metal, rough, coat } = finish;
          let [r0, g0, b0] = finish.tone;
          let bend = 0;
          let shared = 1;
          let [sx, sy, sz] = [nx, ny, nz];

          // Rounded with what is beside it, and how sharp an edge that makes.
          for (let step = 0; step < 8; step += 2) {
            const px = x + nearby[step] * beside;
            const py = y + nearby[step + 1] * beside;

            if (px < 0 || py < 0 || px >= wide || py >= high) {
              continue;
            }

            const other = py * wide + px;
            const deeper = depth[other] - depth[index];

            if (face[other] < 0 || Math.abs(deeper) > 0.9) {
              continue;
            }

            const [mx, my, mz] = [facings[other * 3], facings[other * 3 + 1], facings[other * 3 + 2]];
            const right = (nearby[step] * beside) / unit;
            const up = (-nearby[step + 1] * beside) / unit;
            bend += ((mx - nx) * right + (my - ny) * (up * cosine - deeper * sine) + (mz - nz) * (up * sine + deeper * cosine)) / BEVEL;
            sx += mx * 0.6;
            sy += my * 0.6;
            sz += mz * 0.6;
            shared += 0.6;
          }

          if (shared > 1) {
            const long = Math.hypot(sx, sy, sz) || 1;
            nx = sx / long;
            ny = sy / long;
            nz = sz / long;
          }

          let seam = 0;
          let marks = 0;

          if (finish.panels > 0) {
            const top = Math.abs(upward) > 0.5;
            plating(top ? Math.abs(ox) : oy * 1.4, oz, top ? (upward > 0 ? 1 : 2) : 3, unit, plate);

            if (material === MATERIAL.PAINT) {
              if (upward > 0.2) {
                // The makers' own scheme under whatever it wears: a second, deeper coat of the same paint.
                const second = scheme === undefined || scheme === 'plain' ? 0 : scheme === 'disc' ? ringed(Math.hypot(ox, oz), unit) : twoTone(Math.abs(ox), oz, livery.span, unit);
                const coated = 1 - 0.8 * Math.max(0, second);
                [r0, g0, b0] = marked(livery, ox, oz, second > 0 ? [r0 * coated, g0 * coated, b0 * coated] : finish.tone);

                if (second < 0 && livery.decal === 'none') {
                  // The line between the two.
                  r0 += (0.7 - r0) * -second;
                  g0 += (0.7 - g0) * -second;
                  b0 += (0.68 - b0) * -second;
                }

                if (number && livery.decal !== 'chevrons') {
                  const place = numbered(number.digits, (ox - Math.sign(ox) * number.at[0]) / number.high, (oz - number.at[1]) / (number.high * TALL), unit * number.high);
                  // Dark on the light coat and light on the dark one.
                  const ink = second > 0.5 || pure[0] * 0.3 + pure[1] * 0.59 + pure[2] * 0.11 < 0.12 ? 0.74 : 0.012;
                  marks = place * (0.86 + 0.14 * noise(ox * 3, oz * 3));
                  r0 += (ink - r0) * marks;
                  g0 += (ink - g0) * marks;
                  b0 += (ink * 0.96 - b0) * marks;
                }
              }

              if (upward < -0.25) {
                // Its belly is mostly gunmetal.
                r0 += (PRIMER[0] * 1.5 - r0) * 0.75;
                g0 += (PRIMER[1] * 1.5 - g0) * 0.75;
                b0 += (PRIMER[2] * 1.5 - b0) * 0.75;
              }
            } else if (material === MATERIAL.DARK && unit > 9) {
              // The twill of carbon under its lacquer.
              const over = (Math.floor(ox * 2.6 + oy * 2) + Math.floor(oz * 2.6)) & 1 ? 0.22 : -0.16;
              const weave = 1 + over * Math.min(1, (unit - 9) / 20);
              r0 *= weave;
              g0 *= weave;
              b0 *= weave;
            }

            const value = 1 + (plate.tone - 1) * finish.panels;
            rough = Math.min(0.9, Math.max(0.08, rough + plate.dull * 0.16 * finish.panels + (1 - plate.tone) * 0.3));
            // No sheet of metal is quite flat: what it mirrors swims a little.
            nx += (plate.aside * 0.05 + (noise(ox * 0.16 + 3, oz * 0.1) - 0.5) * 0.16) * finish.panels;
            nz += (plate.along * 0.07 + (noise(ox * 0.13 + 70, oz * 0.15) - 0.5) * 0.2) * finish.panels + plate.rivet * 0.25;
            r0 *= value;
            g0 *= value;
            b0 *= value;
            seam = plate.seam * finish.panels;
          }

          // Paint goes first where hands and air wear at it: off the sharp edges, in chips.
          const sharp = finish.wear * ease(0.35, 1.3, bend);
          const chipped = sharp > 0.001 ? sharp * 0.85 * ease(0.5, 0.74, noise(ox * 1.9 + oy * 1.3, oz * 1.5 + 60) * 0.75 + noise(ox * 5.1, oz * 5.3 + oy) * 0.35) : 0;

          if (chipped > 0) {
            r0 += (WORN[0] - r0) * chipped;
            g0 += (WORN[1] - g0) * chipped;
            b0 += (WORN[2] - b0) * chipped;
            metal += (1 - metal) * chipped;
            coat *= 1 - chipped;
          }

          if (heat > 0) {
            r0 *= tempered(heat, 0);
            g0 *= tempered(heat, 1);
            b0 *= tempered(heat, 2);
          }

          facing = Math.max(0.02, ny * sine - nz * cosine);

          // How much of the sky it sees: less where its neighbors stand nearer the eye.
          let hidden = 0;
          const kind = ((x * 7 + y * 13) & 7) * 16;

          for (let probe = kind; probe < kind + 16; probe += 2) {
            const px = x + probes[probe];
            const py = y + probes[probe + 1];

            if (px >= 0 && py >= 0 && px < wide && py < high) {
              const nearer = depth[index] - depth[py * wide + px];
              hidden += nearer > 0.3 && nearer < 14 ? Math.min(1, nearer / 2.2) : 0;
            }
          }

          const open = (1 - Math.min(0.85, (hidden / 8) * 1.25)) * (1 - seam * 0.62) * (1 - plate.rivet * 0.25);
          const toSun = Math.max(0, nx * lx + ny * ly + nz * lz);
          const direct = toSun > 0 ? toSun * softly(wx + nx * 0.4, wy + ny * 0.4, wz + nz * 0.4) : 0;
          const twice = 2 * (ny * sine - nz * cosine);
          // The eye is close, so what is mirrored changes along the craft.
          let rx = twice * nx + wx * 0.014;
          let ry = twice * ny - sine - wz * 0.009;
          let rz = twice * nz + cosine;
          const far = 1 / Math.hypot(rx, ry, rz);
          rx *= far;
          ry *= far;
          rz *= far;
          const toward = Math.max(0, rx * lx + ry * ly + rz * lz);
          const shows = direct > 0 ? 1 : 0.08;
          const gloss = toward ** (4 + 150 * (1 - rough) ** 3) * (0.3 + 3.4 * (1 - rough) ** 2) * shows;
          const glint = coat > 0 && toward > 0.98 ? toward ** 360 * 12 * shows : 0;
          const away = 1 - Math.min(1, facing);
          const grazing = away * away * away * away * away;
          const film = Math.min(1, coat * (0.05 + 0.9 * grazing)) * open;
          const dome = 0.5 + 0.5 * ny;
          const side = Math.max(0, -ny * 0.7 + Math.abs(nx) * 0.5);
          mirror(sheen, rx, ry, rz, rough);

          if (film > 0.01) {
            mirror(mirrored, rx, ry, rz, 0.01);
          }

          // The rounded edge itself always catches a little of the sky.
          const catches = Math.min(1, Math.max(0, bend) * 0.5) * (0.2 + 0.8 * dome) * open * 0.1;

          for (let channel = 0; channel < 3; channel += 1) {
            const own = channel === 0 ? r0 : channel === 1 ? g0 : b0;
            const around = over[channel] * dome + under[channel] * (1 - dome) * 0.6 + flank[channel] * side * 0.7 + 0.07 * dome;
            const matte = own * (1 - metal * 0.8) * (sunlight[channel] * direct * 1.95 + around * open * 0.62);
            const polished = (own * metal + 0.03) * (sheen[channel] * open * 1.25 + sunlight[channel] * gloss);
            const lacquer = film * (mirrored[channel] * 1.7 + sunlight[channel] * glint * 0.5);
            const value = (matte + polished) * (1 - film) + lacquer + catches * (horizon[channel] + sunlight[channel] * direct);

            // No sample outshines its neighbors by more than film would show: edges stay smooth.
            if (channel === 0) red = Math.min(BRIGHTEST, value); else if (channel === 1) green = Math.min(BRIGHTEST, value); else blue = Math.min(BRIGHTEST, value);
          }
        }
      }

      if (pane >= 0 && glazed) {
        // Through the glass, and on it: the sky it mirrors, most of it where it turns away.
        const at = pane * 3;
        const b = glazed.second[index];
        const c = glazed.third[index];
        const a = 1 - b - c;
        const mx = normals[at] * a + normals[at + 3] * b + normals[at + 6] * c;
        const my = normals[at + 1] * a + normals[at + 4] * b + normals[at + 7] * c;
        const mz = normals[at + 2] * a + normals[at + 5] * b + normals[at + 8] * c;
        let nx = turn[0] * mx + turn[1] * my + turn[2] * mz;
        let ny = turn[3] * mx + turn[4] * my + turn[5] * mz;
        let nz = turn[6] * mx + turn[7] * my + turn[8] * mz;
        const long = (Math.hypot(nx, ny, nz) || 1) * (ny * sine - nz * cosine < 0 ? -1 : 1);
        nx /= long;
        ny /= long;
        nz /= long;
        const facing = Math.min(1, ny * sine - nz * cosine);
        const [rx, ry, rz] = [2 * facing * nx, 2 * facing * ny - sine, 2 * facing * nz + cosine];
        const film = Math.min(1, 0.09 + 0.91 * (1 - facing) ** 4);
        const glint = Math.max(0, rx * lx + ry * ly + rz * lz) ** 260 * 9;
        mirror(mirrored, rx, ry, rz, 0.01);
        red = red * TINT[0] * (1 - film) + film * mirrored[0] * 1.5 + sunlight[0] * glint;
        green = green * TINT[1] * (1 - film) + film * mirrored[1] * 1.5 + sunlight[1] * glint;
        blue = blue * TINT[2] * (1 - film) + film * mirrored[2] * 1.5 + sunlight[2] * glint;
      }

      sum[pixel * 4] += red;
      sum[pixel * 4 + 1] += green;
      sum[pixel * 4 + 2] += blue;
      sum[pixel * 4 + 3] += 1;
    }
  }

  spilled(sum, lit, width, height, Math.max(1, Math.round(scale * 1.15)));
  return { width, height, data: developed(sum) };
}

/**
 * The light of its lamps and its nozzles, spilled on the skin round them.
 *
 * @param {Float32Array} sum
 * @param {Float32Array} lit
 * @param {number} width
 * @param {number} height
 * @param {number} reach pixels
 */
function spilled(sum, lit, width, height, reach) {
  // Blurred across and then down, twice: near enough to round.
  /** @type {Float32Array} */
  let from = lit;
  /** @type {Float32Array} */
  let to = new Float32Array(lit.length);

  for (let pass = 0; pass < 4; pass += 1) {
    const down = pass % 2 === 1;
    const [lines, length, stride, next] = down ? [width, height, width * 3, 3] : [height, width, 3, width * 3];
    const share = 1 / (reach * 2 + 1);

    for (let line = 0; line < lines; line += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        const start = line * next + channel;
        let running = 0;

        for (let at = 0; at < Math.min(length, reach); at += 1) {
          running += from[start + at * stride];
        }

        for (let at = 0; at < length; at += 1) {
          running += at + reach < length ? from[start + (at + reach) * stride] : 0;
          running -= at - reach - 1 >= 0 ? from[start + (at - reach - 1) * stride] : 0;
          to[start + at * stride] = running * share;
        }
      }
    }

    [from, to] = [to, from];
  }

  for (let index = 0; index < width * height; index += 1) {
    // `sum` holds the light of every sample of a pixel, and so does what is spilled on it.
    const covered = sum[index * 4 + 3] / (SAMPLES * SAMPLES);

    for (let channel = 0; channel < 3; channel += 1) {
      sum[index * 4 + channel] += from[index * 3 + channel] * covered * 0.55;
    }
  }
}
