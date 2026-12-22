import { add, ball, mix, paint, star } from './backdrop.js';
import { ease, fbm, grain, noise } from './noise.js';

/**
 * What is round each sector of the Nova game: a ringed giant and its belt of rock, a nebula that
 * something nests in, the night side of a city world, a dying star, and a black hole with its
 * disk of fire. Each is painted once, taller than the board, and slides down it as the ship flies
 * up through the sector. All of it is darker than anything that can hit the ship.
 *
 * @import { Light } from './backdrop.js'
 * @import { Picture } from './render.js'
 *
 * @typedef {'belt' | 'hive' | 'city' | 'ember' | 'hole'} DeepKind
 */

/** The picture reaches this far past each side of the board, for it to slide and to shake. */
export const DEEP_PAD = 46;
export const DEEP_WIDTH = 500 + DEEP_PAD * 2;
export const DEEP_HEIGHT = 1240;

/** How bright each is, so that they sit equally far behind the game. */
const EXPOSURE = Object.freeze({ belt: 0.6, hive: 0.62, city: 0.72, ember: 0.52, hole: 0.62 });

/**
 * @param {DeepKind} kind
 * @param {number} scale pixels to a board unit
 * @returns {Picture}
 */
export function paintDeep(kind, scale) {
  const scenes = { belt, hive, city, ember, hole };
  const scene = scenes[kind];
  const exposure = EXPOSURE[kind];

  return paint(Math.round(DEEP_WIDTH * scale), Math.round(DEEP_HEIGHT * scale), (px, py, color) => {
    const x = px / scale - DEEP_PAD;
    const y = py / scale;
    scene(x, y, color);
    color[0] *= exposure;
    color[1] *= exposure;
    color[2] *= exposure;
    return 1;
  });
}

/**
 * Gas between the stars: two colors of it that cross, and dark dust before them.
 *
 * @param {number} x
 * @param {number} y
 * @param {Light} color
 * @param {Light} first
 * @param {Light} other
 * @param {number} much
 */
function gas(x, y, color, first, other, much) {
  const warp = fbm(x * 0.004 + 4, y * 0.004, 3) * 3;
  const one = ease(0.4, 0.88, fbm(x * 0.0052 + warp, y * 0.0045 + warp * 0.7, 6));
  const two = ease(0.44, 0.9, fbm(x * 0.006 + 30, y * 0.005 + warp, 5));
  const dust = ease(0.48, 0.68, fbm(x * 0.009 + 70, y * 0.008 + warp, 5));
  add(color, first, one * much);
  add(color, other, two * much);
  add(color, [first[0] + other[0], first[1] + other[1], first[2] + other[2]], one * two * much * 0.7);
  mix(color, [0.004, 0.004, 0.012], dust * 0.62);
}

/** @param {number} x @param {number} y @param {Light} color */
function belt(x, y, color) {
  color[0] = 0.008;
  color[1] = 0.009;
  color[2] = 0.026;
  gas(x, y, color, [0.3, 0.13, 0.05], [0.06, 0.09, 0.24], 0.3);
  star(x * 1.3, y * 1.3, 0.07, color);

  // The giant and its rings, tilted.
  const [dx, dy] = [x - 372, y - 500];
  const radius = 178;
  const [rx, ry] = [dx * 0.93 - dy * 0.37, (dy * 0.93 + dx * 0.37) * 4.1];
  const out = Math.hypot(rx, ry) / radius;
  const front = ry > 0;
  const body = ball(dx, dy, radius, [-0.74, 0.5, 0.42]);
  const grooves = 0.35 + 0.75 * noise(out * 34, 3) * (0.6 + 0.4 * noise(out * 120, 9));
  const gap = ease(0.012, 0.05, Math.abs(out - 1.86)) * ease(0.006, 0.02, Math.abs(out - 2.24));
  const ring = ease(1.28, 1.36, out) * ease(2.62, 2.42, out) * grooves * gap;
  // The giant's shadow falls across the rings behind it.
  const shade = !front && dx * 0.83 + dy * -0.56 > 0 && Math.abs(dx * 0.56 + dy * 0.83) < radius * 0.9 ? 0.08 : 1;

  if (ring > 0 && (!front || !body)) {
    mix(color, [0.86 * shade, 0.6 * shade, 0.36 * shade], ring * 0.7);
  }

  if (body) {
    const swirl = fbm(body.u * 3 + 6, body.v * 9, 4);
    const bands = fbm(body.v * 8 + 4 + swirl * 0.5, 2.5 + body.u * 0.25, 5);
    const storm = ease(0.2, 0.05, Math.hypot(body.u - 0.05, (body.v + 0.32) * 2.1));
    const lit = 0.006 + body.lit ** 0.85 * (0.5 + 0.85 * bands);
    mix(color, [0.98 * lit, (0.52 + 0.24 * bands) * lit, (0.2 + 0.3 * bands) * lit], body.covered);
    add(color, [0.7 * lit, 0.2 * lit, 0.06 * lit], storm * 0.7);
    add(color, [0.7, 0.42, 0.2], body.edge ** 3 * body.lit * 0.8);
  } else {
    add(color, [0.6, 0.34, 0.14], 0.24 * Math.exp(-(Math.hypot(dx, dy) - radius) / 9) * (dy - dx > 0 ? 0.3 : 1));
  }

  if (ring > 0 && front && body) {
    mix(color, [0.9, 0.64, 0.4], ring * 0.8);
  }

  // Rubble in and round the rings.
  const lump = ease(0.72, 0.86, noise(x * 0.33, y * 0.33)) * ease(0.6, 0.85, noise(x * 0.06 + 9, y * 0.06));
  const near = ease(1.2, 1.6, out) * ease(3.1, 2.3, out);
  mix(color, [0.42 * (0.4 + grain(x / 3, y / 3)), 0.28, 0.18], lump * near * 0.8);
}

/** @param {number} x @param {number} y @param {Light} color */
function hive(x, y, color) {
  color[0] = 0.014;
  color[1] = 0.006;
  color[2] = 0.032;
  star(x * 1.3, y * 1.3, 0.09, color);
  gas(x, y, color, [0.62, 0.08, 0.36], [0.03, 0.3, 0.42], 0.42);

  // Pillars of dust, lit along the side that the young stars behind them are on.
  const lean = x + (fbm(y * 0.006, 3, 3) - 0.5) * 190;
  const tall = fbm(lean * 0.0105 + 5, y * 0.0022 + 1, 5) + (y - 620) * 0.00034;
  const rough = (fbm(x * 0.024, y * 0.019 + 7, 5) - 0.5) * 0.22;
  const pillar = ease(0.5, 0.57, tall + rough);
  const rim = ease(0.36, 0.52, tall + rough) * ease(0.56, 0.51, tall + rough);
  mix(color, [0.016, 0.006, 0.026], pillar * 0.86);
  add(color, [1, 0.32, 0.55], rim * 0.15 * (0.2 + fbm(x * 0.01, y * 0.01 + 40, 3)));

  // The stars themselves, a cluster of them, and their glow.
  const from = Math.hypot(x - 330, (y - 400) * 0.9);
  add(color, [0.9, 0.42, 0.75], 0.34 * Math.exp(-from / 120) * (1 - pillar * 0.8));
  star(x * 0.8 + 40, y * 0.8, 0.12 * ease(260, 20, from), color);
}

/** @param {number} x @param {number} y @param {Light} color */
function city(x, y, color) {
  color[0] = 0.006;
  color[1] = 0.01;
  color[2] = 0.028;
  star(x * 1.3, y * 1.3, 0.1, color);
  gas(x, y, color, [0.05, 0.1, 0.32], [0.16, 0.05, 0.22], 0.24);

  // A moon, half lit.
  const moon = ball(x - 408, y - 250, 46, [0.72, 0.5, 0.3]);

  if (moon) {
    const seas = fbm(moon.u * 2.4 + 5, moon.v * 2.4 + 3, 5);
    const bright = (0.01 + 0.8 * moon.lit) * (0.5 + 0.7 * ease(0.3, 0.68, seas));
    mix(color, [0.72 * bright, 0.76 * bright, 0.86 * bright], moon.covered);
  }

  // The world, its sun just gone behind it.
  const [dx, dy] = [x + 210, y - 760];
  const radius = 520;
  const above = Math.hypot(dx, dy) - radius;
  const dusk = ease(-0.75, 0.5, (dx * 0.62 - dy * 0.78) / radius);

  if (above > 0) {
    add(color, [0.12, 0.42, 1], 0.95 * Math.exp(-above / 15) * dusk);
    add(color, [0.95, 0.5, 0.24], 0.5 * Math.exp(-above / 4.5) * dusk ** 3);
    return;
  }

  const world = ball(dx, dy, radius, [0.62, 0.6, -0.5]);

  if (!world) {
    return;
  }

  const [u, v] = [world.u * 9 + 40, world.v * 9 + 20];
  const land = ease(0.47, 0.5, fbm(u * 0.42, v * 0.42, 6));
  const clouds = ease(0.52, 0.84, fbm(u * 0.8 + 12 + fbm(u, v, 3), v * 1.1, 6));
  color[0] = 0.006 + land * 0.012;
  color[1] = 0.012 + land * 0.012;
  color[2] = 0.034 + land * 0.004;
  // Cities: bright hearts, streets out from them, and roads from one to the next.
  const town = ease(0.52, 0.8, fbm(u * 1.15 + 41, v * 1.15, 4)) * land;
  const road = ease(0.02, 0.002, Math.abs(fbm(u * 0.9 + 9, v * 0.9, 3) - 0.5)) * land * ease(0.3, 0.7, noise(u * 0.7, v * 0.7 + 8));
  const lit = grain(Math.floor(x / 1.5), Math.floor(y / 1.5));
  const heart = ease(0.66, 0.9, fbm(u * 1.15 + 41, v * 1.15, 4) + (lit - 0.5) * 0.16);
  add(color, [1, 0.6, 0.22], (town * (lit > 0.7 ? lit : 0) + heart * 0.9 + road * 0.34 * (0.3 + lit) + town * 0.09) * (1 - clouds * 0.85));
  mix(color, [0.03 + 0.05 * dusk, 0.04 + 0.08 * dusk, 0.08 + 0.17 * dusk], clouds * 0.6);
  add(color, [0.12, 0.4, 1], 0.6 * Math.exp(above / 34) * dusk);
}

/** @param {number} x @param {number} y @param {Light} color */
function ember(x, y, color) {
  color[0] = 0.018;
  color[1] = 0.006;
  color[2] = 0.012;
  star(x * 1.3, y * 1.3, 0.06, color);
  gas(x, y, color, [0.55, 0.1, 0.03], [0.2, 0.03, 0.12], 0.4);

  const [dx, dy] = [x - 424, y - 430];
  const radius = 204;
  const from = Math.hypot(dx, dy);
  const turn = Math.atan2(dy, dx);
  const body = ball(dx, dy, radius, [0, 0, 1]);

  if (body) {
    // A skin of cells that boil, dark spots, and its edge darker than its middle.
    const cells = fbm(body.u * 9 + fbm(body.u * 4, body.v * 4, 3) * 2, body.v * 9, 5);
    const spot = ease(0.6, 0.72, fbm(body.u * 2.6 + 11, body.v * 2.6 + 5, 4));
    const vein = ease(0.09, 0, Math.abs(cells - 0.5));
    const bright = (0.56 + 0.5 * (1 - body.edge) ** 0.7) * (0.55 + cells * 0.8) * (1 - spot * 0.72);
    mix(color, [1.05 * bright, 0.27 * bright, 0.045 * bright], body.covered);
    add(color, [1.1, 0.55, 0.14], vein * 0.24 * (1 - spot));
  } else {
    // Its breath: loops and tongues of fire that stand off its edge.
    const above = from - radius;
    const tongue = fbm(turn * 5 + 20, above * 0.022, 5);
    const loop = ease(0.05, 0, Math.abs(tongue - 0.55)) * Math.exp(-above / 46);
    add(color, [1, 0.3, 0.07], 0.62 * Math.exp(-above / 24) + loop * 0.8);
    add(color, [0.6, 0.1, 0.03], 0.36 * Math.exp(-above / 120));
  }

  // Ash and cinders that stream away from it, and dark dust in front.
  const along = dx * 0.5 + dy * 0.86;
  const across = dx * 0.86 - dy * 0.5;
  const stream = ease(0.56, 0.8, fbm(across * 0.02 + 6, along * 0.0032, 5));
  mix(color, [0.012, 0.005, 0.008], stream * (body ? 0.3 : 0.72));
  const cinder = grain(Math.floor(across / 3), Math.floor(along / 9)) > 0.985 ? ease(1.6, 0.2, Math.abs(((across % 3) + 3) % 3 - 1.5)) : 0;
  add(color, [1, 0.3, 0.07], cinder * 0.2 * ease(620, 200, from));
}

/** @param {number} x @param {number} y @param {Light} color */
function hole(x, y, color) {
  const [dx, dy] = [x - 262, y - 470];
  const from = Math.hypot(dx, dy) + 0.001;
  // Light from behind it is bent round it.
  const bend = 1 - Math.min(0.92, (92 / from) ** 2);
  const [bx, by] = [262 + dx * bend, 470 + dy * bend];
  color[0] = 0.008;
  color[1] = 0.005;
  color[2] = 0.024;
  star(bx * 1.3, by * 1.3, 0.09, color);
  gas(bx, by, color, [0.3, 0.07, 0.5], [0.05, 0.16, 0.5], 0.4);
  add(color, [0.5, 0.2, 0.62], 0.24 * Math.exp(-from / 170));

  const shadow = 62;
  // Its disk, tilted, brighter on the side that turns toward us; and the far side of it, lifted
  // over the hole and under it.
  const [tx, ty] = [dx * 0.96 + dy * 0.28, (dy * 0.96 - dx * 0.28) * 4.6];
  const out = Math.hypot(tx, ty);
  const turn = Math.atan2(ty, tx);
  const beamed = 0.42 + 0.72 * ease(230, -230, tx);
  const swirl = fbm(out * 0.05 + turn * 0.5, turn * 1.3 + out * 0.012, 5) * 0.8 + fbm(out * 0.17, 3 + turn * 0.4, 3) * 0.55;
  const disk = ease(82, 104, out) * ease(300, 130, out) * (0.3 + swirl);
  const arc = ease(shadow, shadow + 5, from) * Math.exp(-(from - shadow) / 17) * (dy * 0.96 - dx * 0.28 < 0 ? 1 : 0.42);
  const photon = Math.exp(-(((from - shadow - 3) / 2.2) ** 2));

  if (from < shadow) {
    color[0] = 0;
    color[1] = 0;
    color[2] = 0.002;
  }

  /** @type {Light} */
  const fire = [1.5, 0.5 + 0.45 * ease(210, 90, out), 0.12 + 0.36 * ease(150, 80, out)];
  add(color, [1.35, 0.72, 0.3], arc * 0.8 * beamed);
  add(color, [1.5, 1.15, 0.7], photon * 0.75 * beamed);

  if (ty > 0 || from > shadow) {
    mix(color, [fire[0] * beamed * (0.4 + swirl), fire[1] * beamed * (0.4 + swirl), fire[2] * beamed * (0.4 + swirl)], Math.min(0.96, disk * 0.9));
  }

  // A jet from its pole, faint.
  const [jx, jy] = [dx * 0.96 + dy * 0.28, dy * 0.96 - dx * 0.28];
  add(color, [0.3, 0.42, 1], 0.4 * Math.exp(-((jx / (7 + Math.abs(jy) * 0.05)) ** 2)) * Math.exp(-Math.abs(jy) / 240) * ease(shadow, 100, Math.abs(jy)));
}
