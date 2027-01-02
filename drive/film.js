import { HalfFloatType, LinearFilter, Matrix4, Vector2, Vector4, WebGLRenderTarget } from 'three';

import { beams } from './beams.js';
import { BEND, COURSE } from './bend.js';
import { bloom } from './bloom.js';
import { corners } from './corners.js';
import { turnAt } from './course.js';
import { SIZES } from './rules.js';
import { yawOf } from './slide.js';
import { pass, screen } from './screen.js';
import { wetStreet } from './wet.js';

/**
 * Stage 6 of the post-processing, and the last thing done to a picture: what a film camera and
 * a colorist would do to it. Whatever goes by smears while the shutter is open, the lens parts
 * the colors a little at its rim and darkens there, the film rolls off the lights (ACES) and has
 * a grain, and the grade takes the shadows to teal, the lights to amber and the middle apart.
 *
 * @import { PerspectiveCamera, Texture } from 'three'
 * @import { Post, View } from './post.js'
 * @import { Drive } from './rules.js'
 */

/** So many cars smear by how fast they themselves go by, the player's first, which does not at all. */
export const MOVERS = 8;
/** How long the shutter is open, in seconds. */
const OPEN = 1 / 240;
const TAPS = 8;

const FILM = /* glsl */ `
varying vec2 vUv;
uniform sampler2D picture;
uniform sampler2D depth;
uniform sampler2D drops;
uniform float deep;
uniform mat4 back;
uniform mat4 toWorld;
uniform mat4 onto;
uniform vec2 size;
uniform float fine;
uniform float frame;
uniform float lift;
uniform float speed;
/** How far the street goes by while the shutter is open, and how much it turns there to a meter. */
uniform vec2 swing;
/** How far the player's car is turned: the cosine and the sine. */
uniform vec2 slant;
uniform vec4 movers[${MOVERS}];
${BEND}
vec3 place(vec2 uv) {
  vec4 there = back * vec4(vec3(uv, texture2D(depth, uv).x) * 2.0 - 1.0, 1.0);
  return (toWorld * vec4(there.xyz / there.w, 1.0)).xyz;
}
/** The same place on a street without a bend. */
vec3 straight(vec3 at) { return at - vec3(bend(at.z), 0.0, 0.0); }

bool within(vec3 at, vec4 car) {
  return abs(at.x - car.x) < 1.2 && abs(at.z - car.y) < car.z && at.y > 0.07 && at.y < 2.5;
}
/** The player's own car, which may be in the air. */
bool own(vec3 at) {
  vec2 from = at.xz - movers[0].xy;
  return within(vec3(from.x * slant.x + from.y * slant.y + movers[0].x, at.y - lift, from.y * slant.x - from.x * slant.y + movers[0].y), movers[0]);
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

/** The colors part toward the rim, and nowhere else. */
vec3 look(vec2 uv, vec2 split) {
  vec3 color = texture2D(picture, uv).rgb;
  if (dot(split * size, split * size) > 0.04) {
    color.r = texture2D(picture, uv + split).r;
    color.b = texture2D(picture, uv - split).b;
  }
  return color;
}

/** What is there while the shutter is open: the street comes toward the eye, and each car by its own speed. */
vec3 smeared(vec2 split) {
  vec3 at = place(vUv);
  float pace = speed;
  vec3 lies = straight(at);
  if (own(lies)) { return look(vUv, split); }
  for (int car = 1; car < ${MOVERS}; car++) {
    if (within(lies, movers[car])) { pace = movers[car].w; break; }
  }
  // How a step along the street moves this spot over the picture; in a bend, what is far ahead goes by sideways.
  vec4 on = onto * vec4(at, 1.0);
  vec4 goes = onto[2] * pace + onto[0] * swing.x * swing.y * min(at.z, 0.0);
  vec2 way = (goes.xy * on.w - on.xy * goes.w) / (on.w * on.w) * 0.5;
  // Drops sit on the lens and go nowhere.
  way *= 1.0 - texture2D(drops, vUv).z * deep;
  way *= min(1.0, 0.035 / max(length(way), 1e-5));
  if (length(way * size) < 1.0) { return look(vUv, split); }

  float start = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  vec4 sum = vec4(look(vUv, split), 1.0) * 0.01;
  for (int tap = 0; tap < ${TAPS}; tap++) {
    vec2 uv = vUv + way * ((float(tap) + start) / ${TAPS.toFixed(1)} - 0.5);
    // The player's car and the drops do not run into the street behind them.
    float part = own(straight(place(uv))) ? 0.0 : 1.0 - texture2D(drops, uv).z * deep;
    sum += vec4(look(uv, split), 1.0) * part;
  }
  return sum.rgb / sum.w;
}

/** An S: steeper in the middle, flatter to both ends, with black and white left where they are. */
vec3 curve(vec3 x) {
  const float MIDDLE = 0.3;
  const float STEEP = 1.22;
  vec3 low = MIDDLE * pow(x / MIDDLE, vec3(STEEP));
  vec3 high = 1.0 - (1.0 - MIDDLE) * pow((1.0 - x) / (1.0 - MIDDLE), vec3(STEEP));
  return mix(low, high, step(MIDDLE, x));
}

vec3 grade(vec3 color) {
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  // The deepest shadows are opened first, so the curve has something to keep there.
  color = curve(clamp(color + 0.035 * color * exp(-color * 9.0) * 9.0, 0.0, 1.0));
  float light = dot(color, LUMA);
  float dark = 1.0 - smoothstep(0.0, 0.42, light);
  float bright = smoothstep(0.3, 0.85, light);
  color += light * (vec3(-0.46, 0.11, 0.3) * dark + vec3(0.07, 0.012, -0.1) * bright);
  // Film is never quite black, nor quite white.
  return mix(vec3(0.008, 0.024, 0.032), vec3(0.985, 0.965, 0.93), clamp(color, 0.0, 1.0));
}

void main() {
  vec2 off = vUv - 0.5;
  float rim = dot(off, off);
  vec3 color = max(smeared(off * rim * 0.006), 0.0);
  color *= 1.0 - 0.42 * smoothstep(0.12, 0.5, rim);
  // Lights are bent over well before they would burn out, all colors of one alike.
  float most = max(color.r, max(color.g, color.b));
  color *= most > 0.7 ? (0.7 + (most - 0.7) / (1.0 + (most - 0.7) / 2.2)) / most : 1.0;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  color = grade(gl_FragColor.rgb);
  // Grain shows in the middle tones; in a light it would be dirt.
  vec2 speck = floor(gl_FragCoord.xy / fine);
  float grain = hash(speck + frame * 17.3) + hash(speck + frame * 17.3 + 91.7) - 1.0;
  color += grain * 0.028 * (1.0 - 0.75 * dot(color, vec3(0.333)));
  gl_FragColor = vec4(color, 1.0);
}`;

/** @param {View} view */
export function film({ renderer, camera, still = false }) {
  const eye = /** @type {PerspectiveCamera} */ (camera);
  const picture = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter });
  const onto = new Matrix4();
  const movers = Array.from({ length: MOVERS }, () => new Vector4());
  const step = pass(FILM, {
    picture: { value: picture.texture }, depth: { value: /** @type {Texture | null} */ (null) }, drops: { value: /** @type {Texture | null} */ (null) }, deep: { value: 1 },
    back: { value: eye.projectionMatrixInverse }, toWorld: { value: eye.matrixWorld }, onto: { value: onto }, size: { value: new Vector2(1, 1) },
    fine: { value: 1 }, frame: { value: 0 }, lift: { value: 0 }, speed: { value: 0 }, swing: { value: new Vector2() }, slant: { value: new Vector2(1, 0) }, course: COURSE, movers: { value: movers },
  }, true);
  const { run, dispose } = screen(renderer);

  return {
    /** What the street is to be drawn into, its lights as strong as they are. */
    picture,
    /** @param {{ depth: Texture, drops: Texture | null }} seen @param {Drive} drive @param {boolean} spare whether to leave out the smear */
    render({ depth, drops }, drive, spare) {
      const { x, up, distance, speed, cars } = drive;
      const yaw = yawOf(drive);
      const { uniforms } = step;
      const open = spare || still ? 0 : OPEN;
      uniforms.depth.value = depth;
      uniforms.drops.value = drops;
      uniforms.deep.value = spare ? 0 : 1;
      uniforms.speed.value = speed * open;
      uniforms.swing.value.set(speed * open, turnAt(distance));
      uniforms.slant.value.set(Math.cos(yaw), Math.sin(yaw));
      uniforms.lift.value = up;
      // Someone who asks for less motion gets a grain that stands still.
      uniforms.frame.value = still ? 0 : (uniforms.frame.value + 1) % 64;
      onto.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);

      const near = cars.map((car) => ({ car, z: distance - car.z })).sort((a, b) => Math.abs(a.z) - Math.abs(b.z));
      movers.forEach((mover, at) => {
        const other = near[at - 1];

        if (at === 0) {
          mover.set(x, 0, SIZES.car.long / 2 + 0.2, 0);
        } else if (other) {
          mover.set(other.car.x, other.z, SIZES[other.car.kind].long / 2 + 0.2, (speed - other.car.speed) * open);
        } else {
          mover.set(0, 0, 0, 0);
        }
      });
      run(step, null);
    },
    /** @param {number} wide @param {number} tall of the picture, in pixels @param {number} ratio pixels to one of CSS */
    resize(wide, tall, ratio) {
      picture.setSize(wide, tall);
      step.uniforms.size.value.set(wide, tall);
      step.uniforms.fine.value = Math.max(1, ratio);
    },
    dispose() {
      dispose();
      picture.dispose();
      step.dispose();
    },
  };
}

/** Stage 6: the street as in the cinema. @param {View} view @returns {Post} */
export const filmed = (view) => wetStreet(view, (seen) => corners(seen, bloom(seen.renderer), beams(seen), film(seen)));
