import { pass } from './screen.js';

/**
 * Drops on the lens. Each lands, stands a while and runs off or dries, and shows the street
 * small and upside down as a real one does. Few land in the middle, where the player looks.
 */

const DROPS = /* glsl */ `
varying vec2 vUv;
uniform float rain;
uniform float wide;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

/** Bend to the sides and up, and how much of a drop there is: one at a time to a square. */
vec3 drop(vec2 p, float size, float salt, float often) {
  vec2 cell = floor(p / size);
  float life = mix(5.0, 11.0, hash(cell + salt));
  float beat = rain / life + hash(cell + salt + 3.0);
  float turn = floor(beat);
  float age = beat - turn;
  vec2 lot = cell + salt + turn * 7.3;
  vec2 middle = abs((cell + 0.5) * size - vec2(wide, 1.0) * 0.5) / vec2(wide, 1.0);
  // Below the middle is the player's own car.
  middle.y *= (cell.y + 0.5) * size < 0.5 ? 0.45 : 1.0;
  if (hash(lot + 11.0) > often * mix(0.05, 1.0, smoothstep(0.2, 0.46, max(middle.x, middle.y)))) { return vec3(0.0); }
  float large = mix(0.1, 0.25, pow(hash(lot + 17.0), 2.0)) * size;
  // It lands at once, dries slowly, and a heavy one creeps down before it goes.
  float radius = large * smoothstep(0.0, 0.015, age) * (1.0 - smoothstep(0.75, 1.0, age));
  vec2 at = (cell + 0.5 + (vec2(hash(lot + 5.0), hash(lot + 7.0)) - 0.5) * 0.36) * size;
  at.y -= large * 0.9 * smoothstep(0.3, 1.0, age);
  vec2 off = p - at;
  float angle = atan(off.y, off.x);
  float shape = 1.0 + 0.14 * sin(angle * 2.0 + hash(lot) * 6.3) + 0.09 * sin(angle * 3.0 + hash(lot + 2.0) * 6.3);
  off /= max(radius * shape, 1e-4);
  float away = length(off);
  return away >= 1.0 ? vec3(0.0) : vec3(off, 1.0 - smoothstep(0.7, 1.0, away));
}

void main() {
  vec2 p = vec2(vUv.x * wide, vUv.y);
  vec3 seen = drop(p, 0.23, 1.0, 0.42);
  if (seen.z <= 0.0) { seen = drop(p + 0.37, 0.12, 50.0, 0.24); }
  if (seen.z <= 0.0) { seen = drop(p + 0.11, 0.05, 90.0, 0.12); }
  gl_FragColor = vec4(seen, 1.0);
}`;

/** @param {{ value: number }} rain seconds it has rained @param {{ value: number }} wide how many times as wide as tall the picture is */
export const lens = (rain, wide) => pass(DROPS, { rain, wide });
