import { DepthTexture, HalfFloatType, LinearFilter, UnsignedIntType, Vector2, WebGLRenderTarget } from 'three';

import { pass, screen } from './screen.js';
import { untimed } from './stopwatch.js';

/**
 * Stage 2 of the post-processing: corners go dark. From how far away each pixel is, one tells how
 * much of the sky the things about it hide: under a cornice, where a wall meets the pavement,
 * beneath a car. It is worked out at half the size, smoothed, and laid over the picture.
 *
 * @import { PerspectiveCamera } from 'three'
 * @import { bloom } from './bloom.js'
 * @import { beams } from './beams.js'
 * @import { film } from './film.js'
 * @import { Post, View } from './post.js'
 */

const DEPTH = /* glsl */ `
#include <packing>
uniform sampler2D depth;
uniform vec2 range;
/** How far into the picture, in meters. */
float far(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(depth, uv).x, range.x, range.y); }`;

const SHADE = /* glsl */ `
varying vec2 vUv;
uniform vec2 texel;
uniform vec2 slope;
${DEPTH}
const float REACH = 1.5;
const int TAPS = 11;

vec3 place(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * slope * z, -z); }
vec3 place(vec2 uv) { return place(uv, far(uv)); }

void main() {
  float z = far(vUv);
  float fade = 1.0 - smoothstep(45.0, 100.0, z);
  if (fade <= 0.0) { gl_FragColor = vec4(1.0); return; }

  vec3 here = place(vUv, z);
  // Of the neighbors on either side, the nearer in depth lies on the same thing.
  vec3 right = place(vUv + vec2(texel.x, 0.0)) - here;
  vec3 left = here - place(vUv - vec2(texel.x, 0.0));
  vec3 up = place(vUv + vec2(0.0, texel.y)) - here;
  vec3 down = here - place(vUv - vec2(0.0, texel.y));
  vec3 normal = normalize(cross(abs(right.z) < abs(left.z) ? right : left, abs(up.z) < abs(down.z) ? up : down));

  float turn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) * 6.2832;
  vec2 size = min(vec2(REACH / z) / slope * 0.5, vec2(0.14));
  float hidden = 0.0;

  for (int tap = 0; tap < TAPS; tap++) {
    float part = (float(tap) + 0.5) / float(TAPS);
    float angle = turn + float(tap) * 2.39996;
    vec3 there = place(vUv + vec2(cos(angle), sin(angle)) * sqrt(part) * size) - here;
    float apart = dot(there, there);
    hidden += max(0.0, dot(there, normal) - 0.012 - 0.0025 * z) / (apart + 0.05) * max(0.0, 1.0 - apart / (REACH * REACH));
  }

  gl_FragColor = vec4(vec3(mix(1.0, clamp(1.0 - hidden * 1.7 / float(TAPS), 0.0, 1.0), fade)), 1.0);
}`;

const SMOOTH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D shade;
uniform vec2 texel;
${DEPTH}
void main() {
  float z = far(vUv);
  vec2 sum = vec2(0.0);
  for (int x = -2; x < 2; x++) {
    for (int y = -2; y < 2; y++) {
      vec2 uv = vUv + (vec2(x, y) + 0.5) * texel;
      // What stands behind or before does not bleed over an edge.
      float alike = 1.0 / (0.02 + abs(far(uv) - z) / (0.02 * z + 0.05));
      sum += vec2(texture2D(shade, uv).r, 1.0) * alike;
    }
  }
  gl_FragColor = vec4(vec3(sum.x / sum.y), 1.0);
}`;

const FINISH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D picture;
uniform sampler2D shade;
uniform float deep;
uniform vec2 slope;
#ifdef GLOWING
  uniform sampler2D glow;
#endif
#ifdef HAZY
  ${DEPTH}
  uniform sampler2D air;
  uniform sampler2D drops;
  uniform vec2 airSize;
  uniform float wide;
  uniform float most;

  /** The light in the air, from those of the four larger pixels about here that lie on the same thing. */
  vec3 haze(vec2 uv) {
    vec2 at = uv * airSize - 0.5;
    vec2 part = fract(at);
    // Its distance is along the look, the depth is straight ahead.
    vec2 off = (uv * 2.0 - 1.0) * slope;
    float here = min(far(uv) * sqrt(1.0 + dot(off, off)), most);
    vec4 sum = vec4(0.0);
    for (int corner = 0; corner < 4; corner++) {
      vec2 step = vec2(corner & 1, corner >> 1);
      vec4 near = texture2D(air, (floor(at) + step + 0.5) / airSize);
      vec2 share = mix(1.0 - part, part, step);
      sum += vec4(near.rgb, 1.0) * (share.x * share.y + 0.001) / (0.02 + abs(near.a - here) / (0.05 + 0.001 * here * here));
    }
    return sum.rgb / sum.w;
  }
#endif

vec3 seen(vec2 uv) {
  vec3 color = max(texture2D(picture, uv).rgb, 0.0);
  float open = mix(1.0, texture2D(shade, uv).r, deep);
  #ifdef GLOWING
    // A corner is no darker for a light in it.
    open = mix(open, 1.0, smoothstep(0.4, 1.2, max(color.r, max(color.g, color.b))));
    color += texture2D(glow, uv).rgb * GLOWING;
  #endif
  color *= open;
  #ifdef HAZY
    color += haze(uv);
  #endif
  return color;
}

void main() {
  vec3 color;
  #ifdef HAZY
    vec3 drop = texture2D(drops, vUv).xyz * vec3(1.0, 1.0, deep);
    color = drop.z < 0.99 ? seen(vUv) : vec3(0.0);
    if (drop.z > 0.0) {
      // A drop shows all of the street about it, small and upside down, and out of focus.
      vec2 there = vUv - drop.xy * vec2(0.13 / wide, 0.16);
      vec3 bent = vec3(0.0);
      for (int tap = 0; tap < 9; tap++) {
        float angle = float(tap) * 2.39996;
        vec2 uv = there + vec2(cos(angle) / wide, sin(angle)) * 0.0036 * sqrt(float(tap));
        bent += min(seen(abs(1.0 - abs(1.0 - uv))), vec3(3.0)) / 9.0;
      }
      // Its rim sends the light elsewhere, and its top catches some of the sky.
      float away = dot(drop.xy, drop.xy);
      bent *= mix(1.05, 0.62, away * away);
      color = mix(color, bent, drop.z);
    }
  #else
    color = seen(vUv);
  #endif
  gl_FragColor = vec4(color, 1.0);
  #ifndef FILMED
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // A grain finer than the eye keeps the sky from banding.
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  #endif
}`;

/** How much of the glow is added. */
const GLOW = '0.85';

/** @param {View} view @param {ReturnType<typeof bloom>} [lights] what glows, from stage 4 on @param {ReturnType<typeof beams>} [haze] what is lit in the air, from stage 5 on @param {ReturnType<typeof film>} [last] what the picture is put on instead of the screen, in stage 6 @returns {Post} */
export function corners({ renderer, scene, camera, time = untimed }, lights, haze, last) {
  const eye = /** @type {PerspectiveCamera} */ (camera);
  const depth = new DepthTexture(1, 1, UnsignedIntType);
  const picture = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: depth, magFilter: LinearFilter, minFilter: LinearFilter });
  const [rough, fine] = [new WebGLRenderTarget(1, 1, { depthBuffer: false }), new WebGLRenderTarget(1, 1, { depthBuffer: false })];
  const seen = { depth: { value: depth }, range: { value: new Vector2(eye.near, eye.far) }, texel: { value: new Vector2() } };
  const slope = { value: new Vector2() };
  const deep = { value: 1 };
  const wide = { value: 1 };
  const steps = {
    shade: pass(SHADE, { ...seen, slope }),
    smooth: pass(SMOOTH, { ...seen, shade: { value: rough.texture } }),
    finish: pass(FINISH, { picture: { value: picture.texture }, shade: { value: fine.texture }, deep, glow: { value: lights?.glow ?? null }, ...seen, slope, air: { value: haze?.air ?? null }, drops: { value: haze?.drops ?? null }, airSize: { value: haze?.size ?? null }, most: { value: haze?.far ?? 0 }, wide }, true),
  };

  if (lights) {
    steps.finish.defines = { GLOWING: GLOW, ...(haze ? { HAZY: '' } : {}), ...(last ? { FILMED: '' } : {}) };
  }

  const { run, dispose } = screen(renderer);

  return {
    render(_, drive) {
      time('Street', () => {
        renderer.setRenderTarget(picture);
        renderer.render(scene, camera);
      });

      const tangent = Math.tan((eye.fov * Math.PI) / 360);
      slope.value.set(tangent * eye.aspect, tangent);

      if (deep.value > 0) {
        time('Corner shade', () => {
          run(steps.shade, rough);
          run(steps.smooth, fine);
        });
      }

      if (lights) {
        time('Bloom', () => lights.render(picture));
      }

      haze?.render(depth, drive, deep.value === 0);
      time('Put together', () => run(steps.finish, last?.picture ?? null));

      if (last) {
        time('Film', () => last.render({ depth, drops: haze?.drops ?? null }, drive, deep.value === 0));
      }
    },
    resize(width, height, ratio) {
      const [across, tall] = [Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio))];
      const [halfWide, halfTall] = [Math.ceil(across / 2), Math.ceil(tall / 2)];
      wide.value = across / tall;
      picture.setSize(across, tall);
      rough.setSize(halfWide, halfTall);
      fine.setSize(halfWide, halfTall);
      seen.texel.value.set(1 / halfWide, 1 / halfTall);
      lights?.resize(across, tall);
      haze?.resize(across, tall);
      last?.resize(across, tall, ratio);
    },
    ease(spare) {
      deep.value = spare ? 0 : 1;
    },
    dispose() {
      dispose();
      lights?.dispose();
      haze?.dispose();
      last?.dispose();
      [picture, rough, fine, depth, ...Object.values(steps)].forEach((thing) => thing.dispose());
    },
  };
}
