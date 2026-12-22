import { ease, fbm, grain, linear, noise } from './noise.js';

/**
 * The world behind a Warp course, painted a pixel at a time as a matte painter would: skies
 * with clouds the sun lights from behind, a moon, a ringed giant, a nebula, an aurora; under a
 * course that hangs in the air, a sea of cloud or the night side of a planet with its cities
 * lit; and along the horizon a megacity, ranges of rock, ice and fire, or a yard of dead ships,
 * each range paler the farther it is. Like the models, a picture is the same every time.
 *
 * All sizes are in board units, the horizon at `horizon`. No pixel is the ball's white.
 *
 * @import { Picture, Rgb } from './render.js'
 *
 * @typedef {object} World
 * @property {string} theme
 * @property {readonly Rgb[]} sky from overhead to the horizon
 * @property {Rgb} haze
 * @property {Rgb} edge the color of its lights
 * @property {Rgb} ground
 *
 * @typedef {object} View what part of it to paint
 * @property {number} left
 * @property {number} top
 * @property {number} width
 * @property {number} height
 * @property {number} horizon
 * @property {number} middle where the lane runs out of sight on a straight
 * @property {number} scale pixels to a board unit
 *
 * @typedef {[number, number, number]} Light
 */

/** The horizon's ranges and cities repeat after this many board units. */
export const LOOP = 1080;
/** How high the horizon's picture reaches, and how far below it. */
export const SKYLINE_HIGH = 190;
export const SKYLINE_LOW = 14;
const MOST = 244;

/** @param {Rgb} rgb @returns {Light} */
export const lightOf = ([red, green, blue]) => [linear(red), linear(green), linear(blue)];

/** @param {Light} to @param {Light} from @param {number} share */
export function mix(to, from, share) {
  to[0] += (from[0] - to[0]) * share;
  to[1] += (from[1] - to[1]) * share;
  to[2] += (from[2] - to[2]) * share;
}

/** @param {Light} to @param {Light} from @param {number} share */
export function add(to, from, share) {
  to[0] += from[0] * share;
  to[1] += from[1] * share;
  to[2] += from[2] * share;
}

/**
 * Paints a picture a pixel at a time.
 *
 * @param {number} wide pixels
 * @param {number} high
 * @param {(x: number, y: number, color: Light) => number} shade fills in the color of a pixel, and
 *   gives how much of it there is
 * @returns {Picture}
 */
export function paint(wide, high, shade) {
  const data = new Uint8ClampedArray(wide * high * 4);
  /** @type {Light} */
  const color = [0, 0, 0];

  for (let y = 0; y < high; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      const at = (y * wide + x) * 4;
      color[0] = 0;
      color[1] = 0;
      color[2] = 0;
      const covered = shade(x + 0.5, y + 0.5, color);

      if (covered <= 0) {
        continue;
      }

      // A grain too fine to see, so a slow fade across the sky never shows its steps.
      const fine = grain(x, y) - 0.5;

      for (let channel = 0; channel < 3; channel += 1) {
        const value = color[channel];
        data[at + channel] = Math.min(MOST, (value / (1 + Math.max(0, value - 0.7) * 0.8)) ** (1 / 2.2) * 255 + fine);
      }

      data[at + 3] = covered * 255;
    }
  }

  return { width: wide, height: high, data };
}

/** @param {number} x @param {number} y @param {number} density @param {Light} color how brightly one star is lit */
export function star(x, y, density, color) {
  const cell = grain(Math.floor(x / 3), Math.floor(y / 3));

  if (cell > density) {
    return;
  }

  const [ox, oy] = [grain(Math.floor(x / 3), Math.floor(y / 3) + 900) * 2 + 0.5, grain(Math.floor(x / 3) + 900, Math.floor(y / 3)) * 2 + 0.5];
  const far = Math.hypot(x - Math.floor(x / 3) * 3 - ox, y - Math.floor(y / 3) * 3 - oy);
  const bright = (cell / density) ** 6 * 0.9 + 0.12;
  const lit = Math.max(0, 1 - far / 0.95) * bright;
  add(color, cell * 1000 % 1 > 0.5 ? [1, 0.86, 0.72] : [0.72, 0.84, 1], lit);
}

/**
 * A ball in the sky, lit from one side: how much of the picture it covers there, its light,
 * and where on it that is.
 *
 * @param {number} dx from its middle
 * @param {number} dy
 * @param {number} radius
 * @param {readonly [number, number, number]} sun
 * @returns {{ covered: number, lit: number, u: number, v: number, edge: number } | null}
 */
export function ball(dx, dy, radius, sun) {
  const from = Math.hypot(dx, dy) / radius;

  if (from >= 1.02) {
    return null;
  }

  const [nx, ny] = [dx / radius, -dy / radius];
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  const lit = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
  return { covered: ease(1.02, 0.985, from), lit, u: Math.atan2(nx, nz + 0.001), v: Math.asin(Math.max(-1, Math.min(1, ny))), edge: 1 - nz };
}

/**
 * The sky, and under it, for a course that hangs in the air, what is far below.
 *
 * @param {World} world
 * @param {View} view
 * @returns {Picture}
 */
export function paintSky({ theme, sky, haze, edge, ground }, { left, top, width, height, horizon, middle, scale }) {
  const stops = sky.map(lightOf);
  const mist = lightOf(haze);
  const lamp = lightOf(edge);
  const floor = lightOf(ground);
  const sunX = middle + ({ sunset: 6, clouds: -120, canyon: 92, ice: 104, lava: 40, scrap: -86 }[theme] ?? 0);
  const sunY = horizon - ({ sunset: 58, clouds: 96, canyon: 124, ice: 60, lava: 40, scrap: 92 }[theme] ?? 0);
  /** @type {Light} */
  const warm = theme === 'ice' ? [1, 0.93, 0.82] : theme === 'lava' ? [1, 0.42, 0.12] : theme === 'scrap' ? [1, 0.86, 0.5] : [1, 0.72, 0.42];
  const night = theme === 'canyon' || theme === 'orbit';
  /** @type {Light} */
  const cloud = [0, 0, 0];

  return paint(Math.round(width * scale), Math.round(height * scale), (px, py, color) => {
    const x = left + px / scale;
    const y = top + py / scale;
    const up = horizon - y;

    if (theme === 'tunnel') {
      return deep(x - middle, y - horizon, color);
    }

    if (up < 0) {
      if (theme === 'clouds') {
        return overcast(x - middle, -up, color);
      }

      if (theme === 'orbit') {
        return planetside(x, y, color);
      }

      // Under a course on the ground there is ground: only its haze shows past the horizon.
      add(color, floor, 1);
      mix(color, mist, 0.35 * Math.exp(up / 26));
      return 1;
    }

    // The air: from its color overhead to its glow at the horizon.
    const share = Math.min(1, Math.max(0, y / horizon)) * (stops.length - 1);
    const step = Math.min(stops.length - 2, Math.floor(share));
    add(color, stops[step], 1);
    mix(color, stops[step + 1], ease(0, 1, share - step));

    // Deeper overhead, where the race's own display is.
    const dim = 0.5 + 0.5 * ease(horizon * 0.95, 30, up);
    color[0] *= dim;
    color[1] *= dim;
    color[2] *= dim;

    if (theme === 'orbit') {
      nebula(x, y, color);
      star(x * 1.4, y * 1.4, 0.09, color);
      giant(x, y, color);
      return 1;
    }

    const toSun = Math.hypot((x - sunX) * 0.8, y - sunY);

    if (theme === 'canyon') {
      star(x * 1.4, y * 1.4, 0.05 * ease(20, 120, up), color);
      aurora(x, up, color);
      const moon = ball(x - sunX, y - sunY, 34, [-0.55, 0.45, 0.7]);
      add(color, [0.5, 0.9, 0.8], 0.36 * Math.exp(-toSun / 46));

      if (moon) {
        const seas = fbm(moon.u * 2.2 + 5, moon.v * 2.2 + 3, 5);
        const crater = Math.abs(noise(moon.u * 7 + 60, moon.v * 7 + 20) - 0.5);
        const bright = (0.16 + 0.95 * moon.lit) * (0.55 + 0.62 * ease(0.3, 0.68, seas)) * (0.86 + 0.14 * ease(0, 0.12, crater));
        mix(color, [0.8 * bright, 0.98 * bright, 0.9 * bright], moon.covered);
      }
    } else {
      // Its sun, and the glow of the air round it.
      add(color, warm, 0.5 * Math.exp(-toSun / 34) + 0.28 * Math.exp(-toSun / 120));

      if (theme !== 'scrap' || toSun > 0) {
        const disc = ease(theme === 'sunset' ? 47 : 21, theme === 'sunset' ? 44 : 18, Math.hypot(x - sunX, y - sunY));
        mix(color, theme === 'lava' ? [1.25, 0.6, 0.22] : [1.5, 1.05, 0.62], disc * (theme === 'sunset' ? 0.96 : 0.85));
      }
      if (theme === 'ice') {
        // Ice crystals in the air: a halo round the sun.
        add(color, [0.6, 0.75, 0.9], 0.13 * Math.exp(-(((toSun - 74) / 5) ** 2)));
        star(x * 1.4, y * 1.4, 0.03 * ease(120, 260, up), color);
      }
    }

    // Clouds on a flat ceiling, so they crowd together toward the horizon.
    const deck = 1700 / (up + 24);
    const cx = ((x - middle) / (up + 24)) * 3.4;
    const thick = { sunset: 0.5, clouds: 0.42, canyon: 0.62, ice: 0.5, lava: 0.36, scrap: 0.4 }[theme] ?? 0.5;
    const warp = fbm(cx * 0.35 + 3, deck * 0.05 + 8, 3) * 2.2;
    const density = ease(thick, thick + 0.26, fbm(cx * 0.5 + warp, deck * 0.3 + warp * 0.9, 6)) * ease(4, 34, up);

    if (density > 0.004) {
      // Lit through its thin edges by the sun, dark where it is thick.
      const sunward = Math.exp(-toSun / 170);
      const beyond = fbm(cx * 0.5 + warp + (sunX - x) * 0.0016, deck * 0.3 + warp * 0.9 + 0.16, 4);
      const bright = ease(0.72, 0.36, beyond);
      cloud[0] = stops[1][0] * 0.55 + mist[0] * 0.18;
      cloud[1] = stops[1][1] * 0.55 + mist[1] * 0.18;
      cloud[2] = stops[1][2] * 0.55 + mist[2] * 0.18;
      mix(cloud, mist, bright * (night ? 0.22 : 0.46));
      if (!night) {
        add(cloud, warm, bright * (0.12 + 0.8 * sunward));
      }
      mix(color, cloud, density * (night ? 0.5 : 0.72));
    }

    if (theme === 'lava') {
      // Ash glowing from under.
      add(color, [0.7, 0.12, 0.02], 0.35 * ease(120, 0, up) * fbm(x * 0.012, y * 0.02, 4));
    }

    return 1;
  });

  /** @param {number} x @param {number} up @param {Light} color */
  function aurora(x, up, color) {
    for (let curtain = 0; curtain < 3; curtain += 1) {
      const foot = 70 + curtain * 52 + 46 * (fbm(x * 0.0062 + curtain * 7, curtain * 3 + 2, 3) - 0.5) * 2;
      const above = up - foot;

      if (above > -4) {
        const ray = 0.35 + 0.9 * noise(x * 0.09 + curtain * 40, 3) * noise(x * 0.023 + 9, curtain);
        const lit = ease(-4, 34, above) * Math.exp(-above / (46 + curtain * 14)) * ray;
        add(color, curtain === 1 ? [0.2, 0.62, 0.1] : [0.04, 0.55, 0.36], lit * 0.75);
        add(color, [0.4, 0.05, 0.5], lit * 0.3 * ease(20, 90, above));
      }
    }
  }

  /** @param {number} x @param {number} y @param {Light} color */
  function nebula(x, y, color) {
    const warp = fbm(x * 0.006 + 4, y * 0.006, 3) * 3;
    const gas = ease(0.42, 0.86, fbm(x * 0.0075 + warp, y * 0.0095 + warp * 0.7, 6));
    const other = ease(0.46, 0.9, fbm(x * 0.0065 + 30, y * 0.008 + warp, 5));
    const dust = ease(0.5, 0.66, fbm(x * 0.013 + 70, y * 0.016 + warp, 5));
    add(color, [0.36, 0.11, 0.62], gas * 0.42);
    add(color, [0.05, 0.36, 0.62], other * 0.3);
    add(color, [0.75, 0.26, 0.36], gas * other * 0.6);
    mix(color, [0.004, 0.003, 0.012], dust * 0.6);
  }

  /** The ringed giant over the station. @param {number} x @param {number} y @param {Light} color */
  function giant(x, y, color) {
    const [gx, gy, radius] = [middle - 118, horizon - 104, 76];
    /** @type {readonly [number, number, number]} */
    const sun = [0.72, 0.38, 0.42];
    const [dx, dy] = [x - gx, y - gy];
    // Its rings, tilted.
    const [rx, ry] = [dx * 0.95 + dy * 0.31, (dy * 0.95 - dx * 0.31) * 4.6];
    const out = Math.hypot(rx, ry) / radius;
    const gaps = 0.4 + 0.6 * noise(out * 26, 3) * ease(0.01, 0.05, Math.abs(out - 1.83));
    const ring = ease(1.36, 1.42, out) * ease(2.36, 2.26, out) * gaps;
    const before = ry > 0;
    const body = ball(dx, dy, radius, sun);
    const shade = Math.abs(dy + dx * 0.53 + 18) < radius * 0.8 && dx < 0 && !before ? 0.15 : 1;

    if (ring > 0 && (!before || !body)) {
      mix(color, [0.78 * shade, 0.6 * shade, 0.38 * shade], ring * 0.82);
    }

    if (body) {
      const bands = fbm(body.v * 7 + 4 + 0.25 * fbm(body.u * 3, body.v * 9, 4), 2.5, 4);
      const lit = 0.012 + body.lit ** 0.8 * (0.62 + 0.7 * bands);
      mix(color, [0.3 * lit + 0.2 * bands * lit, 0.52 * lit, 1.05 * lit], body.covered);
      add(color, [0.12, 0.32, 0.8], body.edge ** 3 * body.lit * 0.9);
    } else {
      add(color, [0.1, 0.26, 0.7], 0.22 * Math.exp(-(Math.hypot(dx, dy) - radius) / 7) * (dx > dy ? 1 : 0.3));
    }

    if (ring > 0 && before && body) {
      mix(color, [0.8, 0.62, 0.4], ring * 0.86);
    }
  }

  /** The night side of the world the station circles. @param {number} x @param {number} y @param {Light} color */
  function planetside(x, y, color) {
    const [dx, dy] = [x - middle - 60, y - (horizon + 1486)];
    const above = Math.hypot(dx, dy) - 1440;
    add(color, stops[stops.length - 1], 0.5);
    star(x * 1.4, y * 1.4, 0.07, color);

    if (above > 0) {
      // The air at its rim, lit by a sun that has just set behind it.
      add(color, [0.16, 0.45, 1], 0.9 * Math.exp(-above / 7) * ease(-420, 160, dx));
      add(color, [0.9, 0.5, 0.25], 0.5 * Math.exp(-above / 2.6) * ease(-160, 220, dx));
      return 1;
    }

    // Down on it, foreshortened toward the rim.
    const deepness = Math.sqrt(-above / 1440);
    const [u, v] = [dx * 0.011 / (0.4 + deepness), deepness * 9];
    const land = ease(0.5, 0.55, fbm(u * 0.55 + 3, v * 0.55, 5));
    const clouds = ease(0.5, 0.8, fbm(u * 1.1 + 12, v * 1.3 + 2 * fbm(u, v, 3), 5));
    const day = ease(330, -60, -above) * ease(-420, 260, dx);
    color[0] = 0.006 + land * 0.006;
    color[1] = 0.012 + land * 0.008;
    color[2] = 0.034 + land * 0.004;
    add(color, [0.06, 0.14, 0.3], day * 0.7);
    // Cities along its coasts, and the roads between them.
    const town = ease(0.6, 0.9, fbm(u * 2.1 + 41, v * 2.1, 4)) * land;
    const lights = grain(Math.floor(u * 42), Math.floor(v * 42));
    add(color, [1, 0.62, 0.26], town * (lights > 0.5 ? lights : 0) * 1.1 * (1 - clouds * 0.8));
    mix(color, [0.045 + day * 0.16, 0.065 + day * 0.24, 0.12 + day * 0.4], clouds * 0.62);
    add(color, [0.12, 0.36, 0.9], 0.55 * Math.exp(above / 16) * ease(-420, 160, dx));
    return 1;
  }

  /** A sea of cloud far under the skyway. @param {number} from @param {number} down @param {Light} color */
  function overcast(from, down, color) {
    const deck = 5200 / (down + 20);
    const cx = (from / (down + 20)) * 10;
    const swell = fbm(cx * 0.3, deck * 0.1, 3) * 1.6;
    const billow = fbm(cx * 0.52 + swell, deck * 0.16 + swell, 6);
    const toward = fbm(cx * 0.52 + swell - 0.14, deck * 0.16 + swell + 0.1, 5);
    const lit = Math.min(1, Math.max(0, 0.42 + (billow - toward) * 4.4)) * ease(0.24, 0.62, billow);
    const glow = Math.exp(-Math.abs(from + 120) / 150) * Math.exp(-down / 170);
    color[0] = 0.052;
    color[1] = 0.032;
    color[2] = 0.17;
    mix(color, [0.2, 0.12, 0.44], lit * 0.8);
    add(color, [0.86, 0.36, 0.42], lit * (0.06 + 0.8 * glow));
    mix(color, mist, 0.4 * Math.exp(-down / 24));
    mix(color, [0.02, 0.014, 0.07], 0.55 * ease(200, 560, down));
    return 1;
  }

  /** Down the throat of the core. @param {number} dx @param {number} dy @param {Light} color */
  function deep(dx, dy, color) {
    const from = Math.hypot(dx, dy) + 1;
    const turn = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5;
    const along = 520 / from;
    // Plasma dragged round and in, the same where the turn closes on itself.
    const swirl = (turn + along * 0.09) % 1;
    const flow = mixed(fbm(swirl * 9, along * 0.55, 5), fbm(swirl * 9 - 9, along * 0.55, 5), ease(0.82, 1, swirl));
    const vein = Math.abs(mixed(fbm(swirl * 15 + 30, along * 0.8, 4), fbm(swirl * 15 + 15, along * 0.8, 4), ease(0.82, 1, swirl)) - 0.5);
    const dim = ease(520, 40, from);
    color[0] = 0.012 + 0.018 * dim;
    color[1] = 0.003;
    color[2] = 0.012 + 0.012 * dim;
    add(color, [0.5, 0.035, 0.07], ease(0.42, 0.86, flow) * (0.12 + 0.6 * dim));
    add(color, [1, 0.36, 0.12], ease(0.07, 0, vein) ** 2 * (0.03 + 0.55 * dim));
    add(color, lamp, ease(0.62, 0.95, flow) * 0.1 * dim);
    add(color, [1.3, 0.72, 0.3], 1.2 * Math.exp(-from / 26) + 0.3 * Math.exp(-from / 90));
    return 1;
  }
}

/** @param {number} a @param {number} b @param {number} share */
const mixed = (a, b, share) => a + (b - a) * share;

/**
 * Something along the horizon that closes on itself where the picture repeats.
 *
 * @param {number} x
 * @param {(x: number) => number} shape
 */
function looped(x, shape) {
  const share = ease(LOOP - 200, LOOP, x);
  return share === 0 ? shape(x) : mixed(shape(x), shape(x - LOOP), share);
}

/**
 * @typedef {object} Tower
 * @property {number} from
 * @property {number} to
 * @property {number} high
 * @property {number} setback how much of its top is narrower
 * @property {number} mast
 * @property {number} seed
 */

/**
 * A row of towers as far as the picture goes, from low blocks to landmarks.
 *
 * @param {number} seed
 * @param {number} lowest
 * @param {number} tallest
 * @param {number} narrow
 * @returns {Tower[]}
 */
function row(seed, lowest, tallest, narrow) {
  /** @type {Tower[]} */
  const towers = [];

  for (let x = 0, index = 0; x < LOOP - 6; index += 1) {
    const wide = narrow * (0.6 + 1.1 * grain(index, seed));
    const landmark = grain(index, seed + 1) ** 3.2;
    // Downtowns: the row rises and falls along it.
    const center = 0.35 + 0.65 * noise(x * 0.011 + seed, seed + 0.5);
    const to = Math.min(LOOP, x + wide);
    towers.push({ from: x, to, high: lowest + (tallest - lowest) * landmark * center + 10 * grain(index, seed + 2) * center, setback: grain(index, seed + 3), mast: landmark > 0.42 ? 7 + 15 * grain(index, seed + 4) : 0, seed: index * 13 + seed });
    x = to + narrow * 0.35 * grain(index, seed + 5) ** 2;
  }

  return towers;
}

/**
 * What stands along the horizon, on nothing, so that it slides over the sky as the lane turns.
 *
 * @param {World} world
 * @param {number} scale pixels to a board unit
 * @returns {Picture}
 */
export function paintSkyline({ theme, sky, haze, edge, ground }, scale) {
  const air = lightOf(haze);
  const lamp = lightOf(edge);
  const low = lightOf(sky[sky.length - 1]);
  const floor = lightOf(ground);
  mix(air, low, 0.35);
  // At night the air has little light of its own.
  const lit = theme === 'canyon' ? 0.3 : theme === 'lava' ? 0.6 : 0.8;
  air[0] *= lit;
  air[1] *= lit;
  air[2] *= lit;
  const high = Math.round((SKYLINE_HIGH + SKYLINE_LOW) * scale);
  const wide = Math.round(LOOP * scale);
  const city = theme === 'sunset' || theme === 'scrap';
  const rows = city
    ? theme === 'sunset'
      ? [row(3, 26, 150, 15), row(17, 16, 112, 21), row(29, 6, 52, 30)]
      : [row(43, 12, 80, 30), row(57, 6, 58, 44)]
    : [];
  /** How much of the air is before each range, the farthest first. */
  const veils = city ? (theme === 'sunset' ? [0.62, 0.3, 0.06] : [0.6, 0.2]) : [0.62, 0.34, 0.08];
  const ridges = { canyon: [92, 70, 44], ice: [138, 96, 50], lava: [104, 74, 40], clouds: [84, 58, 34] }[theme];
  /** The tower at each column of each row. */
  const columns = rows.map((towers) => {
    const at = new Int16Array(wide).fill(-1);
    towers.forEach(({ from, to }, index) => at.fill(index, Math.round(from * scale), Math.round(to * scale)));
    return at;
  });

  return paint(wide, high, (px, py, color) => {
    const x = px / scale;
    const up = SKYLINE_HIGH - py / scale;

    if (up < 0) {
      add(color, floor, 1);
      mix(color, air, 0.4);
      return ease(-SKYLINE_LOW, 0, up);
    }

    if (theme === 'clouds') {
      return towersOfCloud(x, up, color);
    }

    // The nearest range that stands this high, there.
    for (let range = veils.length - 1; range >= 0; range -= 1) {
      const covered = city ? tower(range, px, x, up, color) : ridge(range, x, up, color);

      if (covered > 0) {
        // The farther, the more of the air's own color; and all of it near the ground.
        mix(color, air, Math.min(0.94, veils[range] * (0.75 + 0.9 * Math.exp(-up / 16))));
        return covered;
      }
    }

    return 0;
  });

  /** @param {number} range @param {number} px @param {number} x @param {number} up @param {Light} color */
  function tower(range, px, x, up, color) {
    const { from, to, high: tall, setback, mast, seed } = rows[range][columns[range][Math.min(wide - 1, Math.floor(px))]] ?? { from: 0, to: 0, high: 0, setback: 0, mast: 0, seed: 0 };
    const half = (to - from) / 2;
    const out = Math.abs(x - from - half);

    if (up > tall) {
      const pole = mast > 0 && out < 0.7 && up < tall + mast;

      if (pole && up > tall + mast - 1.6) {
        // A warning light at its top.
        color[0] = 1.1;
        color[1] = 0.12;
        color[2] = 0.1;
      }
      return pole ? 1 : 0;
    }

    if ((setback > 0.45 && up > tall * 0.72 && out > half * 0.68) || (setback > 0.7 && up > tall * 0.88 && out > half * 0.4)) {
      return 0;
    }

    // Its lit side toward the sun, its floors and its windows.
    const side = theme === 'sunset' ? (x < LOOP / 2 ? 1 : -1) : -1;
    const facet = (x - from) / (to - from);
    const bright = side > 0 ? facet : 1 - facet;
    color[0] = 0.012 + 0.05 * bright ** 3;
    color[1] = 0.01 + 0.022 * bright ** 3;
    color[2] = 0.03 + 0.05 * bright ** 3;

    if (theme === 'scrap') {
      mix(color, [0.035, 0.034, 0.022], 0.7);
    }

    const cell = 2.6 - range * -0.4;
    const [column, story] = [Math.floor((x - from) / cell), Math.floor(up / (cell * 1.1))];
    const [inX, inY] = [(x - from) / cell - column, up / (cell * 1.1) - story];

    if (inX > 0.24 && inX < 0.8 && inY > 0.25 && inY < 0.78) {
      const lit = 0.55 * grain(story, seed) + 0.45 * grain(column + seed * 3, story);

      if (lit > (theme === 'scrap' ? 0.8 : 0.58)) {
        const cold = grain(seed, 8) > 0.66;
        add(color, cold ? [0.25, 0.75, 1] : [1, 0.6, 0.26], 0.35 + 0.8 * grain(column, story + seed));
      }
    }

    // Some wear a strip of the course's light.
    if (grain(seed, 21) > 0.72 && Math.abs(facet - 0.86) < 0.05) {
      add(color, lamp, 0.95);
    }

    return 1;
  }

  /** @param {number} range @param {number} x @param {number} up @param {Light} color */
  function ridge(range, x, up, color) {
    const tall = /** @type {number[]} */ (ridges)[range];
    /** @param {number} at */
    const crest = (at) => {
      if (theme === 'canyon') {
        // Mesas: flat on top, their walls steep.
        const table = noise(at * 0.013 + range * 31, range * 5 + 2);
        return tall * (0.16 + 0.84 * ease(0.46, 0.53, table) * (0.72 + 0.28 * noise(at * 0.013 + 80, range)) + 0.2 * ease(0.32, 0.36, table) * ease(0.53, 0.46, table)) + 3 * fbm(at * 0.16, range + 4, 3);
      }

      const jag = fbm(at * 0.0125 + range * 23, range * 9 + 3, 6);
      const peak = 1 - Math.abs(jag - 0.5) * 3.2;
      return tall * Math.max(0.08, 0.28 + 0.78 * (peak * 0.6 + jag * 0.62 - 0.28));
    };
    const top = looped(x, crest);
    const covered = ease(top + 0.7, top - 0.5, up);

    if (covered <= 0) {
      return 0;
    }

    // Which way the slope there faces the light.
    const slope = looped(x + 2.2, crest) - top;
    const rock = looped(x, (at) => fbm(at * 0.11 + 9 * range, up * (theme === 'canyon' ? 0.32 : 0.12) + at * 0.03, 5));
    const facing = Math.min(1, Math.max(0, 0.5 - slope * 0.16 + (rock - 0.5) * 1.3));

    if (theme === 'ice') {
      const snow = ease(0.3, 0.62, rock + up / 190 - 0.1);
      color[0] = 0.03 + 0.05 * facing;
      color[1] = 0.055 + 0.075 * facing;
      color[2] = 0.09 + 0.1 * facing;
      mix(color, [0.1 + 0.52 * facing, 0.2 + 0.44 * facing, 0.36 + 0.34 * facing], snow * 0.9);
    } else if (theme === 'lava') {
      color[0] = 0.016 + 0.05 * facing;
      color[1] = 0.01 + 0.014 * facing;
      color[2] = 0.01 + 0.008 * facing;
      // Fire in its gullies, running down from the crests.
      const gully = looped(x, (at) => Math.abs(fbm(at * 0.05 + up * 0.012 + range * 3, up * 0.018 + 6, 4) - 0.5));
      add(color, [1.5, 0.36, 0.04], ease(0.026, 0.002, gully) * ease(0.14, 0.7, up / top) * 1.15);
      add(color, [1, 0.22, 0.03], 0.35 * Math.exp((up - top) / 5) * ease(0.6, 0.95, top / tall));
    } else {
      const strata = 0.65 + 0.6 * noise(up * 0.34 + range * 3, 2.5);
      // Red rock by moonlight.
      color[0] = (0.012 + 0.11 * facing) * strata;
      color[1] = (0.014 + 0.075 * facing) * strata;
      color[2] = (0.014 + 0.055 * facing) * strata;
    }

    return covered;
  }

  /** Thunderheads, and a city that rides on them. @param {number} x @param {number} up @param {Light} color */
  function towersOfCloud(x, up, color) {
    let covered = 0;

    for (let range = 0; range < 3; range += 1) {
      const tall = /** @type {number[]} */ (ridges)[range];
      const base = looped(x, (at) => fbm(at * 0.0085 + range * 13, range * 3 + 1, 3));
      const puff = looped(x, (at) => fbm(at * 0.045 + range * 7, up * 0.055 + range * 5, 5));
      const top = tall * ease(0.34, 0.74, base) * 1.25 + (puff - 0.5) * 46;
      const here = ease(top + 5, top - 6, up);

      if (here <= 0) {
        continue;
      }

      const beyond = looped(x - 5, (at) => fbm(at * 0.045 + range * 7, (up + 6) * 0.055 + range * 5, 5));
      const lit = Math.min(1, Math.max(0, 0.45 + (puff - beyond) * 5 + (up / tall - 0.5) * 0.4));
      /** @type {Light} */
      const body = [0.15, 0.1, 0.4];
      mix(body, [0.8, 0.42, 0.62], lit * 0.8);
      mix(body, air, 0.55 - range * 0.17);
      mix(color, body, covered === 0 ? 1 : here);
      covered = Math.max(covered, here);
    }

    return covered * 0.96;
  }
}
