import { BEND, bentBy } from './bend.js';
import { APART, BULB, SLOTS } from './lamps.js';
import { FACE } from './city-plan.js';

/**
 * The shaders of stage 4: light that things give of themselves, in numbers far above 1, and the
 * light of the street lamps that have no real light to them.
 */

const n = (/** @type {number} */ value) => value.toFixed(4);

/** The rule is three's own for a spotlight, so a lamp looks the same when a real light takes over. */
export const LAMPLIGHT = /* glsl */ `
#ifdef NIGHT
/** To a place: how far across the street its lamp hangs, and how much of its light is given here. */
uniform vec2 lamps[${SLOTS}];
uniform float lampsFrom;

vec3 lamplight(vec3 at, vec3 normal) {
  int first = int(floor((lampsFrom - at.z) / ${n(APART)})) - 1;
  float sum = 0.0;
  for (int slot = max(first, 0); slot < min(first + 4, ${SLOTS}); slot++) {
    vec2 lamp = lamps[slot];
    if (lamp.y <= 0.0) { continue; }
    vec3 to = vec3(lamp.x, ${n(BULB.high)}, lampsFrom - float(slot) * ${n(APART)}) - at;
    float apart = dot(to, to);
    to /= sqrt(apart);
    sum += max(dot(normal, to), 0.0) * smoothstep(${n(Math.cos(BULB.cone))}, 1.0, to.y) / max(apart, 0.01) * lamp.y;
  }
  vec3 light = vec3(${BULB.color.map(n).join(', ')}) * sum * ${n(BULB.power / Math.PI)};
  // What the shop windows throw out on the pavement before them; at the crossing there are none.
  float house = 1.0 - smoothstep(84.0, 88.0, mod(-vPlace.z, 100.0));
  #ifndef BODY
    light += vec3(1.0, 0.72, 0.42) * 0.34 * house * exp(-max(${n(FACE)} - abs(at.x), 0.0) / 1.5) * step(abs(at.x), ${n(FACE - 0.05)}) * smoothstep(3.4, 0.4, at.y) * max(normal.y, 0.25);
  #endif
  return light;
}
#endif
`;

/** What the people behind a window have on: nothing, a warm bulb, a white one, a cold tube or a screen. */
export const ROOMLIGHT = /* glsl */ `
#ifdef NIGHT
/** The color of the light in a room times its strength; black where nobody is up. */
vec3 roomlight(float home, float likely) {
  if (hash(vec2(home * 31.0, 9.0)) > likely) { return vec3(0.0); }
  float kind = hash(vec2(home * 43.0, 6.0));
  vec3 tint = kind < 0.52 ? vec3(1.0, 0.5, 0.17) : (kind < 0.74 ? vec3(1.0, 0.72, 0.42) : (kind < 0.92 ? vec3(0.5, 0.78, 1.0) : vec3(0.3, 0.42, 1.0)));
  float power = mix(2.6, 9.0, pow(hash(vec2(home * 71.0, 2.0)), 1.6));
  return tint * power * (kind < 0.92 ? 1.0 : 0.6);
}
#endif
`;

/** Where a word lights up its sign the sheet says so; how strongly is said here. */
export const NEON = 3.4;

/**
 * A flame out of an exhaust pipe, a meter long toward +z: hot and blue at the pipe, red and gone at
 * the tip; one given a color of its own burns in that all along. It is made of flats seen through one another, soft at their edges (see `shapes.flame`).
 */
export const FLAME = Object.freeze({
  vertexShader: /* glsl */ `
attribute vec3 across;
varying vec3 vAcross;
varying float vAlong;
varying vec3 vHeat;
${BEND}
void main() {
  vAcross = across;
  vAlong = position.z;
  vHeat = instanceColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  ${bentBy('(modelMatrix * instanceMatrix * vec4(position, 1.0)).z')}
}`,
  fragmentShader: /* glsl */ `
varying vec3 vAcross;
varying float vAlong;
varying vec3 vHeat;
void main() {
  float left = 1.0 - vAlong;
  vec3 color = mix(vec3(6.0, 0.9, 0.1), vec3(9.0, 4.0, 1.0), smoothstep(0.15, 0.6, left));
  color = mix(color, vec3(2.2, 4.6, 13.0), smoothstep(0.72, 1.0, left));
  float plain = min(vHeat.r, min(vHeat.g, vHeat.b)) / max(max(vHeat.r, max(vHeat.g, vHeat.b)), 0.001);
  color = mix(vec3(dot(color, vec3(0.5))), color, step(0.99, plain));
  // Narrower the farther out, and nothing at the rim of a flat.
  float off = length(vAcross.xy) / (0.35 + 0.65 * left);
  gl_FragColor = vec4(color * vHeat * vAcross.z * left * max(exp(-off * off * 4.5) - 0.012, 0.0), 1.0);
}`,
});
