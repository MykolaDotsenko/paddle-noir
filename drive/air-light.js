import { Vector4 } from 'three';

import { APART, BULB, SLOTS } from './lamps.js';
import { SIZES } from './rules.js';
import { yawOf } from './slide.js';

/**
 * Stage 5: how much light falls on a speck in the air, be it haze, a drop of rain or the spray
 * off a wheel. All three ask here, so a streak of rain lights up just where a beam is seen.
 *
 * @import { Drive } from './rules.js'
 *
 * @typedef {object} Storm what the makers of a pouring rain share
 * @property {{ value: Vector4[] }} heads the headlights of the nearest cars: across the street, the front of the car, how much it is turned, how strong
 */

/** So many cars have beams in the air, the player's first. */
export const HEADS = 5;
/** A car farther ahead than this has none worth its price. */
const SEEN = 75;

/** @returns {Storm} */
export const storming = () => ({ heads: { value: Array.from({ length: HEADS }, () => new Vector4()) } });

/** @param {Storm} storm @param {Drive} drive */
export function lightHeads({ heads }, drive) {
  const { distance, x, cars } = drive;
  const ahead = cars.map((car) => ({ car, z: distance - car.z })).filter(({ z }) => z < 16 && z > -SEEN).sort((a, b) => Math.abs(a.z) - Math.abs(b.z));
  heads.value[0].set(x, -SIZES.car.long / 2, Math.tan(yawOf(drive)), 1);

  for (let at = 1; at < HEADS; at += 1) {
    const near = ahead[at - 1];
    // It fades in with the distance, so none is seen to switch on.
    heads.value[at].set(...(near
      ? /** @type {const} */ ([near.car.x, near.z - SIZES[near.car.kind].long / 2, 0, 0.7 * Math.min(1, (SEEN + near.z) / 20)])
      : /** @type {const} */ ([0, 0, 0, 0])));
  }
}

const n = (/** @type {number} */ value) => value.toFixed(4);
/** The cone one sees under a lamp is narrower than its light on the road: half the angle to its edge, and to where it is full. */
const CONE = Object.freeze({ edge: 0.66, full: 0.5 });

export const AIRLIGHT = /* glsl */ `
uniform vec2 lamps[${SLOTS}];
uniform float lampsFrom;
uniform vec4 heads[${HEADS}];

vec3 airlight(vec3 at) {
  float warm = 0.0;
  int near = int(floor((lampsFrom - at.z) / ${n(APART)} + 0.5));
  for (int slot = max(near - 1, 0); slot <= min(near + 1, ${SLOTS - 1}); slot++) {
    float x = lamps[slot].x;
    if (x == 0.0) { continue; }
    vec3 to = vec3(x, ${n(BULB.high)}, lampsFrom - float(slot) * ${n(APART)}) - at;
    float apart = dot(to, to);
    warm += smoothstep(${n(Math.cos(CONE.edge))}, ${n(Math.cos(CONE.full))}, to.y / sqrt(apart)) / (apart + 10.0);
  }

  float white = 0.0;
  for (int car = 0; car < ${HEADS}; car++) {
    vec4 head = heads[car];
    float ahead = head.y - at.z;
    if (head.w <= 0.0 || ahead <= 0.0) { continue; }
    // Two lamps side by side are one, folded in the middle.
    float side = abs(at.x - head.x - head.z * ahead) - 0.62;
    float up = at.y - 0.64 + 0.02 * ahead;
    vec2 size = vec2(0.13 + ahead * 0.13, 0.11 + ahead * 0.06);
    white += exp(-side * side / (size.x * size.x) - up * up / (size.y * size.y)) * head.w / ((1.0 + ahead * 0.16) * (1.0 + ahead * 0.16));
  }

  return vec3(${BULB.color.map(n).join(', ')}) * warm * 30.0 + vec3(1.0, 0.93, 0.8) * white * 2.4;
}
`;
