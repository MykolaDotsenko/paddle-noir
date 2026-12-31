import { HalfFloatType, LinearFilter, Vector2, WebGLRenderTarget } from 'three';

import { corners } from './corners.js';
import { pass, screen } from './screen.js';
import { wetStreet } from './wet.js';

/**
 * Stage 4 of the post-processing: what is bright glows. A lens and an eye both spill a little of
 * a strong light over what is beside it. Of the picture only what is brighter than white paper in
 * full light is kept, which nothing but a light is. That is drawn at half the size, then at half
 * of that and so on, each copy blurring farther than the last, and on the way back up they are added.
 *
 * @import { Texture, WebGLRenderer } from 'three'
 * @import { Post, View } from './post.js'
 */

/** How bright a thing must be to glow, and how softly that begins. */
export const THRESHOLD = 1.1;
const KNEE = 0.2;
const [LEAST, MOST] = [3, 7];

const BRIGHT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D from;
uniform vec2 texel;
vec3 kept(vec2 uv) {
  // Nothing may be so bright that one pixel of it would flash over half the screen.
  vec3 color = clamp(texture2D(from, uv).rgb, 0.0, 24.0);
  float light = max(color.r, max(color.g, color.b));
  float soft = clamp(light - ${(THRESHOLD - KNEE).toFixed(3)}, 0.0, ${(2 * KNEE).toFixed(3)});
  float over = max(light - ${THRESHOLD.toFixed(3)}, soft * soft / ${(4 * KNEE).toFixed(3)});
  return color * over / max(light, 1e-4);
}
void main() {
  // The brighter of four counts for less, so that a glint a pixel wide does not flicker as it moves.
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int tap = 0; tap < 4; tap++) {
    vec3 color = kept(vUv + (vec2(tap & 1, tap >> 1) - 0.5) * 2.0 * texel);
    float part = 1.0 / (1.0 + max(color.r, max(color.g, color.b)) * 0.25);
    sum += color * part;
    weight += part;
  }
  gl_FragColor = vec4(sum / weight, 1.0);
}`;

const SMALLER = /* glsl */ `
varying vec2 vUv;
uniform sampler2D from;
uniform vec2 texel;
vec3 at(float x, float y) { return texture2D(from, vUv + vec2(x, y) * texel).rgb; }
void main() {
  // Thirteen looks in five overlapping squares: a plain average would show as blocks once enlarged.
  vec3 near = at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  vec3 sides = at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0);
  vec3 ends = at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0);
  gl_FragColor = vec4(near * 0.125 + at(0.0, 0.0) * 0.125 + sides * 0.0625 + ends * 0.03125, 1.0);
}`;

const LARGER = /* glsl */ `
varying vec2 vUv;
uniform sampler2D from;
uniform sampler2D under;
uniform vec2 texel;
uniform float spread;
vec3 at(float x, float y) { return texture2D(from, vUv + vec2(x, y) * texel).rgb; }
void main() {
  vec3 wide = at(0.0, 0.0) * 4.0 + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0 + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  gl_FragColor = vec4(mix(texture2D(under, vUv).rgb, wide / 16.0, spread), 1.0);
}`;

/** @param {number} tall of the picture, in pixels @returns {number} how many copies, so that a glow is as wide on any screen */
export const copiesFor = (tall) => Math.max(LEAST, Math.min(MOST, Math.round(Math.log2(tall / 11))));

/** @param {WebGLRenderer} renderer */
export function bloom(renderer) {
  const made = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter });
  const [down, up] = [Array.from({ length: MOST }, made), Array.from({ length: MOST - 1 }, made)];
  const uniforms = () => ({ from: { value: /** @type {Texture | null} */ (null) }, under: { value: /** @type {Texture | null} */ (null) }, texel: { value: new Vector2() }, spread: { value: 0.62 } });
  const steps = { bright: pass(BRIGHT, uniforms()), smaller: pass(SMALLER, uniforms()), larger: pass(LARGER, uniforms()) };
  const { run, dispose } = screen(renderer);
  let copies = LEAST;

  /** @param {keyof typeof steps} name @param {WebGLRenderTarget} from @param {WebGLRenderTarget} to @param {WebGLRenderTarget} [under] */
  const go = (name, from, to, under) => {
    const step = steps[name];
    step.uniforms.from.value = from.texture;
    step.uniforms.under.value = under?.texture ?? null;
    step.uniforms.texel.value.set(1 / from.width, 1 / from.height);
    run(step, to);
  };

  return {
    /** What the glow is found in after `render`. */
    glow: up[0].texture,
    /** @param {WebGLRenderTarget} picture */
    render(picture) {
      go('bright', picture, down[0]);

      for (let copy = 1; copy < copies; copy += 1) {
        go('smaller', down[copy - 1], down[copy]);
      }

      for (let copy = copies - 2; copy >= 0; copy -= 1) {
        go('larger', copy === copies - 2 ? down[copy + 1] : up[copy + 1], up[copy], down[copy]);
      }
    },
    /** @param {number} wide @param {number} tall of the picture, in pixels */
    resize(wide, tall) {
      copies = copiesFor(tall);
      const size = (/** @type {number} */ side, /** @type {number} */ copy) => Math.max(1, Math.ceil(side / 2 ** (copy + 1)));
      down.forEach((target, copy) => target.setSize(size(wide, copy), size(tall, copy)));
      up.forEach((target, copy) => target.setSize(size(wide, copy), size(tall, copy)));
    },
    dispose() {
      dispose();
      [...down, ...up, ...Object.values(steps)].forEach((thing) => thing.dispose());
    },
  };
}

/** Stage 4: the wet street, and its lights glow. @param {View} view @returns {Post} */
export const glowing = (view) => wetStreet(view, (seen) => corners(seen, bloom(seen.renderer)));
