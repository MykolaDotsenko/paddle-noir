import { FACE } from './city-plan.js';

/**
 * The shaders of stage 3: water on what stage 2 laid out dry.
 *
 * The flatter one looks along a road the more it mirrors, which is Fresnel's law. In a puddle the
 * water stands and mirrors clearly; on the asphalt there is only a film of it over the grains.
 */

const WATER = /* glsl */ `
uniform sampler2D mirror;
uniform sampler2D streaks;
uniform mat4 mirrorFrom;
uniform float mirrorOn;
uniform float rain;

/** What a puddle shows where nothing is known of the street: the ground, the sky, and the light a wave catches. */
#ifdef NIGHT
  const vec3 LOW = vec3(0.05, 0.036, 0.026);
  const vec3 HIGH = vec3(0.026, 0.03, 0.05);
  const vec3 GLINT = vec3(0.17, 0.125, 0.08);
#else
  const vec3 LOW = vec3(0.42, 0.39, 0.36);
  const vec3 HIGH = vec3(0.62, 0.75, 0.88);
  const vec3 GLINT = HIGH;
#endif

/** How often a drop falls on a spot, how many of the spots are hit, and how high the rings are. */
#ifdef POURING
  const vec3 SHOWER = vec3(1.5, 1.0, 1.5);
#else
  const vec3 SHOWER = vec3(0.75, 0.72, 1.0);
#endif

/** The slope of the rings that drops make, one at a time to a square, never past its edge. */
vec2 rings(vec2 p, float size, float salt) {
  vec2 cell = floor(p / size);
  vec2 lot = vec2(cell.x, ring(cell.y * size + 0.001) / size) + salt;
  float beat = rain * SHOWER.x + hash(lot) * 7.0;
  float turn = floor(beat);
  float age = beat - turn;
  vec2 at = (cell + 0.5 + (vec2(hash(lot + turn * 1.7), hash(lot + turn * 2.3 + 5.0)) - 0.5) * 0.3) * size;
  vec2 from = p - at;
  float away = length(from);
  // Two or three thin waves behind a front that spreads and dies down.
  float behind = age * 0.33 * size - away;
  float width = 0.034 * size;
  float wave = sin(behind / width * 2.8) * smoothstep(-0.6, 0.4, behind / width) * exp(-max(behind, 0.0) / (width * 1.7)) * (1.0 - age);
  return from / max(away, 0.004) * wave * step(hash(lot + turn * 3.1 + 9.0), SHOWER.y) * SHOWER.z;
}

/** How deep water stands here, 0 to 1: in hollows of the road and along the kerb. */
float standing(vec2 p, float kerb) {
  float hollow = texture2D(noise, p.yx / 25.0 + 0.21).r * 0.62 + texture2D(noise, p / 12.5 + 0.5).g * 0.38;
  float edge = texture2D(noise, p / 3.125).a * 0.6 + texture2D(noise, p / 1.5625).b * 0.4;
  return smoothstep(0.0, 0.075, hollow + kerb + (edge - 0.5) * 0.1 - 0.585);
}

/** What the water shows: the look goes down to the road and on from there. */
vec3 shown(vec3 normal, vec3 toEye, float clear) {
  if (mirrorOn < 0.5) {
    vec3 on = reflect(-toEye, normal);
    return mix(LOW, HIGH, smoothstep(0.1, 0.7, on.y));
  }
  // A slope throws the look aside, the farther the farther off the thing is that it meets.
  vec4 at = mirrorFrom * vec4(vWorld + vec3(normal.x, 0.0, normal.z) * mix(1.2, 5.0, clear) + vec3(vBend, 0.0, 0.0), 1.0);
  vec2 uv = at.xy / at.w;
  return mix(texture2D(streaks, uv).rgb, texture2D(mirror, uv).rgb, clear);
}

void soak(vec2 p, float pool, float film) {
  vec3 toEye = cameraPosition - vWorld;
  float far = length(toEye);
  toEye /= far;
  vec3 up = vec3(0.0, 1.0, 0.0);

  // Rings, as long as they are wider than a pixel or two.
  vec2 slope = vec2(0.0);
  float fine = 1.0 - smoothstep(0.02, 0.07, fwidth(p.x) + fwidth(p.y) * 0.3);
  if (pool > 0.0 && fine > 0.0) {
    slope = (rings(p, 1.6, 0.0) + rings(p + 0.5, 1.0, 40.0) * 0.8 + rings(p + 0.23, 0.8, 80.0) * 0.6) * 0.06 * fine * pool;
  }

  vec3 still = normalize(vec3(slope.x, 1.0, -slope.y));
  vec3 grain = normalize(mix(up, madeNormal, 0.3));
  vec3 normal = normalize(mix(grain, still, pool));
  float flat_ = 1.0 - clamp(dot(normal, toEye), 0.0, 1.0);
  float fresnel = 0.025 + 0.975 * pow(flat_, 4.4);
  float shine = fresnel * mix(0.62 * film, 1.0, pool);

  // Wet, the pores no longer scatter light: it goes dark and deep in color.
  madeColor *= mix(1.0, 0.46, max(film, pool));
  madeColor *= mix(1.0, 0.72, pool) * (1.0 - shine);
  madeRough = mix(mix(madeRough, 0.5, film * 0.6), 0.12, pool);
  madeGloss = 1.0 - smoothstep(0.0, 0.5, pool);
  madeNormal = normalize(mix(madeNormal, normal, max(pool, film * 0.4)));
  madeGlow = shown(normal, toEye, smoothstep(0.15, 0.7, pool)) * shine;
  // The far side of a wave catches the light, whatever else the puddle shows.
  madeGlow += GLINT * clamp(dot(slope, normalize(vec2(-toEye.x, toEye.z))) * 5.0, 0.0, 0.3);
}
`;

/** @param {string} make a surface of stage 2 @returns {string} the same, to be wetted */
const dry = (make) => `${make.replace('void make(', 'void dry(')}\n${WATER}`;

/** The road, or the paint on it. @param {string} make */
export const wetRoad = (make) => /* glsl */ `${dry(make)}
void make(vec3 paint) {
  dry(paint);
  if (vFace.y < 0.5) { return; }
  vec2 p = vec2(vPlace.x, -vPlace.z);
  float gutter = smoothstep(3.9, 5.7, abs(p.x)) * 0.13;
  // Tires carry the water off the two tracks they run in.
  float inLane = abs(fract(p.x / lane + 0.5) - 0.5) * lane;
  float track = exp(-pow((inLane - 0.8) / 0.34, 2.0)) * step(abs(p.x), 5.4);
  float pool = standing(p, gutter - 0.025 * track);
  float film = 0.72 + 0.28 * texture2D(noise, p / 25.0 + 0.4).b - 0.22 * track;
  soak(p, pool, film);
}`;

/** The pavement drains better: a puddle here and there, and a film. @param {string} make */
export const wetWalk = (make) => /* glsl */ `${dry(make)}
void make(vec3 paint) {
  dry(paint);
  if (vFace.y < 0.5) { madeColor *= 0.62; return; }
  vec2 p = vec2(vPlace.x, -vPlace.z);
  bool kerb = vSize.x < 0.4;
  soak(p, kerb ? 0.0 : standing(p, -0.045), 0.5 + 0.35 * texture2D(noise, p / 25.0 + 0.4).b);
}`;

/** What a car mirrors of the street, in place of the sky that three would have it mirror. */
export const AROUND = /* glsl */ `
uniform samplerCube around;
uniform samplerCube aroundToo;
uniform float aroundMix;
uniform vec3 aroundAt[12];
uniform float aroundOn;

/** From where a map was taken, the way to a spot on the street. */
vec3 lookFrom(int map, vec3 spot) {
  vec3 to = spot - aroundAt[map + 4];
  vec3 size = abs(to);
  int face = size.x > size.y && size.x > size.z ? (to.x > 0.0 ? 0 : 1) : (size.y > size.z ? (to.y > 0.0 ? 2 : 3) : (to.z > 0.0 ? 4 : 5));
  return spot - aroundAt[map + face];
}

vec3 streetFrom(vec3 from, vec3 way, float rough, vec3 otherwise) {
  // The street is a trough: its floor, a wall to either side, and no lid.
  vec3 left = vec3(((way.x > 0.0 ? ${FACE.toFixed(2)} : -${FACE.toFixed(2)}) - from.x) / (abs(way.x) < 1e-4 ? 1e-4 : way.x), way.y < -1e-4 ? -from.y / way.y : 1e4, 0.0);
  vec3 spot = from + way * clamp(min(left.x, left.y), 0.05, 90.0);
  spot.x += bend(spot.z);
  vec3 seen = mix(textureLod(around, lookFrom(0, spot), rough * 7.0).rgb, textureLod(aroundToo, lookFrom(6, spot), rough * 7.0).rgb, aroundMix);
  // Brighter than it is, as an eye that looks for it sees it.
  seen *= 1.5;
  // Far from the player's car it is no longer what a car there would see.
  float near = 1.0 - smoothstep(18.0, 45.0, length(from.xz));
  return mix(otherwise, seen, near * aroundOn);
}
`;
