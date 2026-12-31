import { MeshLambertMaterial } from 'three';

import { STUFF } from './car-loft.js';

/**
 * What the cars are made of. A whole car is one geometry in one material: each corner says what
 * stuff it is, and the shader makes lacquer, carbon, glass, rubber or light of it.
 *
 * @import { WebGLProgramParametersWithUniforms } from 'three'
 */

const NAMES = Object.entries(STUFF).map(([name, number]) => `#define ${name.toUpperCase()} ${number}`).join('\n');

/** For the vertex shader: the body leans on its springs, and the front wheels steer. */
export const POSED = /* glsl */ `
attribute float stuff;
attribute vec4 hub;
/** How much the body rolls and pitches, how far the wheels are steered, and how far they have turned. */
attribute vec4 pose;
/** Which marks it bears, whether it brakes and signals, how hot its exhaust is, and how fast it goes. */
attribute vec4 life;

/** Brakes, 0 or 1. */
float brakesOf(float told) { return clamp(told - 2.0 * floor((told + 0.5) / 2.0), 0.0, 1.0); }
/** 1 at the end of a lamp that signals: 2 told means the left, 4 the right. */
float signalOf(float told, float x) { return told < 1.5 ? 0.0 : step(0.52, told < 3.5 ? -x : x); }

vec3 posedWay(vec3 way) {
  if (hub.w > 0.0) {
    float by = hub.z < 0.0 ? pose.z : 0.0;
    return vec3(cos(by) * way.x + sin(by) * way.z, way.y, cos(by) * way.z - sin(by) * way.x);
  }
  way.xy = vec2(way.x - pose.x * way.y, way.y + pose.x * way.x);
  way.yz = vec2(way.y - pose.y * way.z, way.z + pose.y * way.y);
  return way;
}
vec3 posed(vec3 at) {
  vec3 about = hub.w > 0.0 ? vec3(hub.x * 0.86, hub.yz) : vec3(0.0, 0.32, 0.0);
  return posedWay(at - about) + about;
}
`;

/** What is laid on a panel comes a little nearer along the look at it: it stays where it was on the screen. */
export const LAID_ON = /* glsl */ `#include <project_vertex>
  gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.014 * step(0.1, fract(stuff)) / max(length(mvPosition.xyz), 0.1)), 1.0);
`;

/** Stage 1: each stuff in a plain color. */
export function matteCar() {
  const material = new MeshLambertMaterial();
  material.customProgramCacheKey = () => 'matte car';
  material.onBeforeCompile = (/** @type {WebGLProgramParametersWithUniforms} */ shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${NAMES}\n${POSED}
        vec3 plainOf(int what, vec3 paint) {
          if (what == PAINT) { return paint; }
          if (what == GLASS) { return vec3(0.02, 0.035, 0.05); }
          if (what == RIM || what == METAL) { return vec3(0.3, 0.31, 0.33); }
          if (what == TAIL) { return mix(vec3(0.42, 0.012, 0.01), vec3(3.2, 0.16, 0.09), brakesOf(life.y)) + signalOf(life.y, position.x) * vec3(3.0, 1.2, 0.0); }
          if (what == HEAD) { return vec3(0.95, 0.93, 0.85); }
          if (what == RING) { return vec3(1.0, 0.42, 0.12); }
          if (what == ACCENT) { return vec3(0.3, 0.8, 1.0); }
          return what == RUBBER ? vec3(0.012) : vec3(0.018);
        }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = posedWay(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = posed(transformed);')
      .replace('#include <project_vertex>', LAID_ON)
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = plainOf(int(stuff + 0.5), vColor.rgb);');
  };
  return material;
}

/** A car's outside, by what it is made of: paint takes scratches, everything takes the dirt off the road. */
export const BODYWORK = /* glsl */ `
${NAMES}

float brakesOf(float told) { return clamp(told - 2.0 * floor((told + 0.5) / 2.0), 0.0, 1.0); }
float signalOf(float told, float x) { return told < 1.5 ? 0.0 : step(0.52, told < 3.5 ? -x : x); }

/** Fades a pattern out where it is finer than what the screen can show. */
float fineness(float size) { return 1.0 - smoothstep(0.25, 0.7, length(fwidth(vPlace)) / size); }

/** The wheel's face: twin blades that run together to a haze as it spins up, a disc and its caliper behind them. */
void rimOf(vec3 paint) {
  float from = length(vHub.xy);
  float turn = atan(vHub.y, vHub.x);
  float haze = smoothstep(4.0, 17.0, vLife.w);
  float blades = fract((turn + vHub.z) / 6.2831853 * 9.0 + from * 0.55);
  float off = abs(blades - 0.5);
  float slot = smoothstep(0.05, 0.075, off);
  float edge = smoothstep(0.31, 0.345, off - 0.09 * (from - 0.4));
  float open = edge * smoothstep(0.24, 0.3, from) * smoothstep(0.785, 0.76, from);
  float line = (1.0 - slot) * smoothstep(0.3, 0.36, from) * smoothstep(0.76, 0.7, from);
  float gone = mix(open, 0.34 * smoothstep(0.24, 0.3, from) * smoothstep(0.785, 0.76, from), haze);
  line *= 1.0 - haze;

  // Behind the blades nothing turns with them but the disc.
  float disc = smoothstep(0.62, 0.6, from) * smoothstep(0.3, 0.32, from);
  float caliper = smoothstep(0.66, 0.64, from) * smoothstep(0.36, 0.38, from) * smoothstep(0.62, 0.56, abs(turn - 1.9 * sign(vPlace.z)));
  vec3 back = mix(vec3(0.004), vec3(0.09, 0.088, 0.085), disc);
  back = mix(back, paint * 0.8 + 0.02, caliper);

  vec3 face = mix(vec3(0.05, 0.052, 0.056), vec3(0.62, 0.63, 0.65), smoothstep(0.2, 0.3, off) * (1.0 - haze) * smoothstep(0.3, 0.4, from) + 0.35 * haze);
  face = mix(face, vec3(0.7, 0.71, 0.73), smoothstep(0.785, 0.79, from));
  madeColor = mix(mix(face, vec3(0.006), line), back, gone);
  madeMetal = mix(0.9, 0.2, max(gone, line));
  madeRough = mix(0.28, 0.6, gone);
  madeShine = mix(0.04, 0.01, gone);
  // The hub's cap and a thin line round the rim in the body's color.
  madeColor = mix(madeColor, paint * 0.7, smoothstep(0.735, 0.74, from) * smoothstep(0.765, 0.76, from) * 0.85);
  // The blades are not flat.
  vec3 round_ = normalize(vec3(0.0, -vHub.y, vHub.x));
  madeNormal = normalize(madeNormal + round_ * (blades - 0.5) * 1.1 * (1.0 - gone) * (1.0 - haze) * smoothstep(0.25, 0.4, from) * smoothstep(0.78, 0.7, from));
}

void make(vec3 paint) {
  int what = int(vStuff + 0.5);
  vec3 u; vec3 v;
  lay(vFace, u, v);
  // The marks of each car begin somewhere else.
  float seed = vLife.x;
  vec2 flat_ = vec2(dot(vPlace, u), dot(vPlace, v)) + vec2(seed * 3.7, seed * 1.9);
  vec4 fine = texture2D(noise, flat_ / 0.9);
  vec4 blots = texture2D(noise, flat_ / 3.4);
  float soiled = 1.0;
  float bare = 0.0;
  madeGloss = 0.0;

  if (what == PAINT) {
    // Deeper than it was mixed: the sun and the lacquer wash it out again.
    madeColor = paint * mix(vec3(1.0), paint / max(max(paint.r, max(paint.g, paint.b)), 0.02), 0.55);
    // Flakes under the lacquer, each tilted its own way.
    float close = fineness(0.012);
    vec2 flake = vec2(hash(floor(flat_ / 0.0035)), hash(floor(flat_ / 0.0035) + 7.0)) - 0.5;
    madeNormal = normalize(madeNormal + (u * flake.x + v * flake.y) * 0.14 * close);
    // Candy: seen at a slant the light goes a longer way through the color.
    float straight = clamp(dot(normalize(cameraPosition - vWorld), normalize(vFace)), 0.0, 1.0);
    madeColor *= mix(mix(vec3(0.2), paint, 0.3), vec3(0.92), smoothstep(0.0, 0.75, straight));
    madeMetal = 0.6;
    madeRough = 0.33;
    madeGloss = 1.0;
    float mark = texture2D(marks, flat_ / 1.9).g * smoothstep(0.35, 0.65, blots.r) + 0.5 * texture2D(marks, flat_ / 0.8 + 0.4).g * smoothstep(0.55, 0.8, blots.g);
    // Stones hit the nose and what is behind the wheels.
    float hit = smoothstep(-1.3, -2.1, vPlace.z) * 0.05 + smoothstep(0.5, 0.25, vPlace.y) * 0.04;
    float chip = smoothstep(0.89, 0.91, texture2D(noise, flat_ / 0.37).b * 0.5 + fine.b * 0.5 + hit);
    bare = clamp(max(smoothstep(0.12, 0.55, mark) * 0.42, chip), 0.0, 1.0);
    madeColor = mix(madeColor, mix(vec3(0.62, 0.6, 0.57), vec3(0.16, 0.12, 0.1), chip), bare * 0.75);
    madeRough = mix(madeRough, 0.6, bare);
    madeMetal *= 1.0 - bare;
  } else if (what == GLASS) {
    madeColor = vec3(0.004, 0.005, 0.006);
    madeRough = 0.03;
    madeShine = 0.16;
    soiled = 0.5;
  } else if (what == CARBON) {
    // Twill: every thread goes over two and under two, a step on in each row.
    vec2 cell = flat_ / 0.011;
    float over = step(0.5, fract((floor(cell.x) + floor(cell.y)) / 4.0));
    vec2 thread = fract(cell) - 0.5;
    float close = fineness(0.04);
    float tilt = over > 0.5 ? thread.x : thread.y;
    madeColor = vec3(0.016) * mix(1.0, 0.55 + 0.9 * over, close);
    madeNormal = normalize(madeNormal + (over > 0.5 ? u : v) * tilt * 0.5 * close);
    madeRough = 0.42;
    madeShine = 0.06;
    madeGloss = 0.75;
    soiled = 0.4;
  } else if (what == GLOSS) {
    madeColor = vec3(0.006);
    madeRough = 0.09;
    madeShine = 0.05;
    madeGloss = 0.5;
  } else if (what == RUBBER) {
    float around_ = step(abs(vFace.x), 0.6);
    float in_ = abs(vPlace.x) - 0.7;
    float groove = smoothstep(0.35, 0.42, abs(fract(in_ / 0.052) - 0.5)) * around_;
    float from = length(vHub.xy);
    float ribs = (1.0 - around_) * smoothstep(0.012, 0.0, abs(from - 0.9)) * 0.5;
    madeColor = vec3(0.021) * (1.0 - 0.8 * groove) * (0.8 + 0.4 * fine.g) + ribs * 0.02;
    madeRough = 0.86;
    madeShine = 0.03;
    soiled = 0.75;
  } else if (what == RIM) {
    rimOf(paint);
    soiled = 0.35;
  } else if (what == METAL) {
    // Titanium that has been hot: straw, then blue, toward its end.
    float hot = smoothstep(0.14, 0.0, max(0.0, 2.24 - vPlace.z)) * 0.8;
    madeColor = mix(vec3(0.5, 0.48, 0.46), mix(vec3(0.62, 0.42, 0.2), vec3(0.2, 0.24, 0.5), hot), hot);
    madeMetal = 1.0;
    madeRough = 0.24;
    soiled = 0.3;
  } else if (what == GRILLE) {
    // A honeycomb of thin walls, dark between them.
    vec2 grid = vec2(1.0, 1.7320508);
    vec2 spot = flat_ / 0.03;
    vec2 one = mod(spot, grid) - grid * 0.5;
    vec2 two = mod(spot - grid * 0.5, grid) - grid * 0.5;
    vec2 cell = abs(dot(one, one) < dot(two, two) ? one : two);
    float wall_ = smoothstep(0.4, 0.45, max(cell.x, dot(cell, grid * 0.5))) * fineness(0.09);
    madeColor = mix(vec3(0.003), vec3(0.03), wall_);
    madeRough = mix(0.9, 0.35, wall_);
    madeShine = mix(0.004, 0.06, wall_);
    soiled = 0.3;
  } else if (what == GAP) {
    madeColor = vec3(0.004);
    madeRough = 0.9;
    madeShine = 0.01;
  } else {
    madeColor = vec3(0.02);
    madeRough = 0.15;
    soiled = 0.3;
  }

  // Under the car, and where its sides turn in below, little light comes.
  float hidden = mix(0.3, 1.0, smoothstep(-0.5, 0.35, vFace.y + 0.55 * smoothstep(0.15, 0.6, vPlace.y)));
  madeColor *= hidden;

  // Dirt climbs from below, higher behind the wheels, and dust lies on what faces up.
  float wheel = exp(-pow((abs(vPlace.z) - 1.45) / 0.5, 2.0)) * step(0.5, abs(vFace.x));
  float line = 0.3 + 0.17 * wheel + (blots.g - 0.5) * 0.26 + (fine.r - 0.5) * 0.12;
  float dirt = smoothstep(line + 0.2, line - 0.25, vPlace.y) * (0.6 + 0.4 * fine.b);
  float splash = smoothstep(0.72, 0.82, fine.a) * smoothstep(0.9, 0.35, vPlace.y);
  float dust = (vFace.y > 0.5 ? 0.035 : 0.025) * (0.5 + blots.b);
  float all = clamp(max(dirt * 0.8, max(splash * 0.3, dust)), 0.0, 1.0) * soiled;
  madeColor = mix(madeColor, vec3(0.16, 0.125, 0.09) * (0.6 + 0.6 * fine.a), all);
  madeRough = mix(madeRough, 0.9, all);
  madeMetal *= 1.0 - all;
  madeGloss *= (1.0 - all) * (1.0 - bare * 0.7);

  // What shines. The lamps are rows of cells behind one glass.
  float cells = mix(1.0, 0.62 + 0.38 * smoothstep(0.5, 0.38, abs(fract(vPlace.x / 0.028) - 0.5)), fineness(0.06));
  #ifdef NIGHT
    if (what == TAIL) { madeGlow = mix(vec3(4.6, 0.13, 0.06), vec3(10.5, 0.6, 0.3), brakesOf(vLife.y)) * cells; madeGlow = mix(madeGlow, vec3(15.0, 5.6, 0.25), signalOf(vLife.y, vPlace.x)); }
    else if (what == HEAD) { madeGlow = vec3(13.0, 13.4, 14.0) * cells; }
    else if (what == RING) { madeGlow = mix(vec3(3.4, 0.72, 0.08), vec3(8.0, 2.9, 0.7), vLife.z); }
    else if (what == ACCENT) { madeGlow = vec3(0.4, 2.6, 4.2); }
  #else
    if (what == TAIL) { madeGlow = mix(vec3(0.85, 0.025, 0.012), vec3(3.4, 0.22, 0.12), brakesOf(vLife.y)) * cells; madeGlow = mix(madeGlow, vec3(4.6, 1.8, 0.08), signalOf(vLife.y, vPlace.x)); }
    else if (what == HEAD) { madeGlow = vec3(1.5, 1.52, 1.55) * cells; }
    else if (what == RING) { madeGlow = mix(vec3(1.5, 0.42, 0.07), vec3(3.4, 1.5, 0.5), vLife.z); }
    else if (what == ACCENT) { madeGlow = vec3(0.1, 0.7, 1.1); }
  #endif
}`;
