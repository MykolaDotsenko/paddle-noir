import { BufferAttribute, BufferGeometry, Camera, DepthTexture, HalfFloatType, LinearFilter, Mesh, NoBlending, Scene, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderTarget } from 'three';

/**
 * Stage 2 of the post-processing: corners go dark. From how far away each pixel is, one tells how
 * much of the sky the things about it hide: under a cornice, where a wall meets the pavement,
 * beneath a car. It is worked out at half the size, smoothed, and laid over the picture.
 *
 * @import { PerspectiveCamera } from 'three'
 * @import { Post, View } from './post.js'
 */

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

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
void main() {
  vec3 color = max(texture2D(picture, vUv).rgb, 0.0);
  float open = mix(1.0, texture2D(shade, vUv).r, deep);
  gl_FragColor = vec4(color * open, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // A grain finer than the eye keeps the sky from banding.
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`;

/** @param {View} view @returns {Post} */
export function corners({ renderer, scene, camera }) {
  const eye = /** @type {PerspectiveCamera} */ (camera);
  const depth = new DepthTexture(1, 1, UnsignedIntType);
  const picture = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: depth, magFilter: LinearFilter, minFilter: LinearFilter });
  const [rough, fine] = [new WebGLRenderTarget(1, 1, { depthBuffer: false }), new WebGLRenderTarget(1, 1, { depthBuffer: false })];
  const seen = { depth: { value: depth }, range: { value: new Vector2(eye.near, eye.far) }, texel: { value: new Vector2() } };
  const pass = (/** @type {string} */ fragmentShader, /** @type {Record<string, { value: unknown }>} */ uniforms, toneMapped = false) => new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader, uniforms, toneMapped, depthTest: false, depthWrite: false, blending: NoBlending,
  });
  const slope = { value: new Vector2() };
  const deep = { value: 1 };
  const steps = {
    shade: pass(SHADE, { ...seen, slope }),
    smooth: pass(SMOOTH, { ...seen, shade: { value: rough.texture } }),
    finish: pass(FINISH, { picture: { value: picture.texture }, shade: { value: fine.texture }, deep }, true),
  };

  // One triangle larger than the screen: two would meet in a seam across it.
  const sheet = new BufferGeometry();
  sheet.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new Mesh(sheet, steps.finish);
  quad.frustumCulled = false;
  const stage = new Scene();
  stage.add(quad);
  const flat = new Camera();

  /** @param {ShaderMaterial} step @param {WebGLRenderTarget | null} target */
  const run = (step, target) => {
    quad.material = step;
    renderer.setRenderTarget(target);
    renderer.render(stage, flat);
  };

  return {
    render() {
      renderer.setRenderTarget(picture);
      renderer.render(scene, camera);

      if (deep.value > 0) {
        const tangent = Math.tan((eye.fov * Math.PI) / 360);
        slope.value.set(tangent * eye.aspect, tangent);
        run(steps.shade, rough);
        run(steps.smooth, fine);
      }

      run(steps.finish, null);
    },
    resize(width, height, ratio) {
      const [wide, tall] = [Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio))];
      const [halfWide, halfTall] = [Math.ceil(wide / 2), Math.ceil(tall / 2)];
      picture.setSize(wide, tall);
      rough.setSize(halfWide, halfTall);
      fine.setSize(halfWide, halfTall);
      seen.texel.value.set(1 / halfWide, 1 / halfTall);
    },
    ease(spare) {
      deep.value = spare ? 0 : 1;
    },
    dispose() {
      [picture, rough, fine, depth, sheet, ...Object.values(steps)].forEach((thing) => thing.dispose());
    },
  };
}
