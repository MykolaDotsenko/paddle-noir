import { HalfFloatType, LinearFilter, NearestFilter, Vector2, WebGLRenderTarget } from 'three';

import { AIRLIGHT } from './air-light.js';
import { BEND, COURSE } from './bend.js';
import { bloom } from './bloom.js';
import { BULB } from './lamps.js';
import { corners } from './corners.js';
import { lens } from './lens.js';
import { pass, screen } from './screen.js';
import { untimed } from './stopwatch.js';
import { wetStreet } from './wet.js';

/**
 * Stage 5 of the post-processing: light one sees in the air itself. From the eye through each
 * pixel twenty steps are taken up to whatever stands there, and at each the light of the lamps
 * and headlights is added up, by how thick the haze is just there. It is done at half the size:
 * haze has no edges but those of the things before it, and there the finishing pass looks which
 * of the larger pixels belongs to the same thing.
 *
 * @import { Matrix4, PerspectiveCamera, Texture } from 'three'
 * @import { Post, View } from './post.js'
 * @import { Drive } from './rules.js'
 */

export const STEPS = 20;
/** Beyond this many meters the haze is even. */
const FAR = 120;
/** The street repeats after as many meters, and so must what drifts over it. */
const ROUND = 800;

const MARCH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D depth;
uniform sampler2D noise;
uniform mat4 back;
uniform mat4 toWorld;
uniform float gone;
uniform float rain;
uniform float turn;
${BEND}
${AIRLIGHT}
const float NEAR = 2.0;

/** How thick the haze is: in drifting banks, and a little more of it down by the road. */
float thick(vec3 at) {
  vec2 p = vec2(at.x, gone - at.z);
  float bank = textureLod(noise, p / 25.0 + vec2(rain * 0.01, at.y * 0.06), 1.0).r * 0.6 + textureLod(noise, vec2(p.y + rain * 0.5, at.y * 1.7 + p.x * 0.4) / 12.5, 1.0).g * 0.4;
  return (0.4 + 0.8 * smoothstep(0.25, 0.8, bank)) * (0.75 + 0.7 * exp(-max(at.y, 0.0) / 1.3));
}

void main() {
  vec4 there = back * vec4(vec3(vUv, texture2D(depth, vUv).x) * 2.0 - 1.0, 1.0);
  there.xyz /= there.w;
  float whole = length(there.xyz);
  vec3 eye = toWorld[3].xyz;
  vec3 way = mat3(toWorld) * (there.xyz / whole);
  // No lamp shines upward: above them there is nothing to add up.
  float end = min(min(whole, ${FAR.toFixed(1)}), way.y > 0.0 ? (${BULB.high.toFixed(2)} - eye.y) / way.y : 1e4);
  float long_ = max(end - NEAR, 0.0);
  // Each pixel sets out from elsewhere within the first step, or the steps would show as bands.
  float start = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + turn);
  vec3 sum = vec3(0.0);

  for (int step = 0; step < ${STEPS}; step++) {
    // Short steps close by, where a beam is large on the screen, and longer ones farther off.
    float part = (float(step) + start) / ${STEPS.toFixed(1)};
    // Right before the eye there is none, or each lamp gone by would flash over all of the picture.
    float far = NEAR + long_ * pow(part, 1.25);
    vec3 at = eye + way * far;
    // Back to where the street is straight: there the lamps hang.
    at.x -= bend(at.z);
    sum += airlight(at) * thick(at) * exp(-far / 80.0) * smoothstep(NEAR, 13.0, far) * long_ * 1.25 * pow(part, 0.25) / ${STEPS.toFixed(1)};
  }

  gl_FragColor = vec4(sum * 0.034, min(whole, ${FAR.toFixed(1)}));
}`;

/** Run twice, the second time with the looks twice as far apart: together they take in more starts than there are steps. */
const SMOOTH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D from;
uniform vec2 texel;
uniform float shift;
void main() {
  // The farther off two things are, the less it matters which of them is behind the haze.
  float here = texture2D(from, vUv).a;
  vec4 sum = vec4(0.0);
  for (int x = -2; x < 2; x++) {
    for (int y = -2; y < 2; y++) {
      vec4 near = texture2D(from, vUv + (vec2(x, y) + shift) * texel);
      sum += vec4(near.rgb, 1.0) / (0.05 + abs(near.a - here) / (0.05 + 0.001 * here * here));
    }
  }
  gl_FragColor = vec4(sum.rgb / sum.w, here);
}`;

/** @param {View} view */
export function beams({ renderer, camera, materials: { storm, night, wet, textures }, time = untimed }) {
  const noise = textures?.[0];

  if (!storm || !night || !wet || !noise) {
    throw new Error('There is no light to be seen in the air');
  }

  const eye = /** @type {PerspectiveCamera} */ (camera);
  const made = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, magFilter: NearestFilter, minFilter: NearestFilter });
  const [rough, fine] = [made(), made()];
  const drops = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter });
  const wide = { value: 1 };
  const steps = {
    march: pass(MARCH, {
      ...storm, ...night, course: COURSE, rain: wet.rain, noise: { value: noise }, depth: { value: /** @type {Texture | null} */ (null) },
      back: { value: eye.projectionMatrixInverse }, toWorld: { value: /** @type {Matrix4} */ (eye.matrixWorld) }, gone: { value: 0 }, turn: { value: 0 },
    }),
    smooth: pass(SMOOTH, { from: { value: rough.texture }, texel: { value: new Vector2() }, shift: { value: 0 } }),
    wider: pass(SMOOTH, { from: { value: fine.texture }, texel: { value: new Vector2() }, shift: { value: 0.5 } }),
    lens: lens(wet.rain, wide),
  };
  const { run, dispose } = screen(renderer);

  return {
    /** The light in the air, and in its alpha how far off the thing behind it is. */
    air: rough.texture,
    /** Where the drops on the lens bend the picture to, and how much of one is there. */
    drops: drops.texture,
    /** That is never said to be more than this. */
    far: FAR,
    /** Its size in pixels. */
    size: new Vector2(1, 1),
    /** @param {Texture} depth of the picture @param {Drive} drive @param {boolean} dry whether to leave the lens out */
    render(depth, drive, dry) {
      const { uniforms } = steps.march;
      uniforms.depth.value = depth;
      uniforms.gone.value = drive.distance % ROUND;
      // The golden ratio: each frame the starts lie in between those of the last ones.
      uniforms.turn.value = (uniforms.turn.value + 0.618034) % 1;
      time('Light in the air', () => {
        run(steps.march, rough);
        run(steps.smooth, fine);
        run(steps.wider, rough);
      });

      if (!dry) {
        time('Drops on the lens', () => run(steps.lens, drops));
      }
    },
    /** @param {number} width @param {number} height of the picture, in pixels */
    resize(width, height) {
      const [across, down] = [Math.ceil(width / 2), Math.ceil(height / 2)];
      [rough, fine, drops].forEach((target) => target.setSize(across, down));
      steps.smooth.uniforms.texel.value.set(1 / across, 1 / down);
      steps.wider.uniforms.texel.value.set(2 / across, 2 / down);
      this.size.set(across, down);
      wide.value = width / height;
    },
    dispose() {
      dispose();
      [rough, fine, drops, ...Object.values(steps)].forEach((thing) => thing.dispose());
    },
  };
}

/** Stage 5: the street at night, and beams in its air. @param {View} view @returns {Post} */
export const pouring = (view) => wetStreet(view, (seen) => corners(seen, bloom(seen.renderer), beams(seen)));
