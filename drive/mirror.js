import { DepthTexture, HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, UnsignedIntType, Vector4, WebGLRenderTarget } from 'three';

import { pass, screen } from './screen.js';
import { untimed } from './stopwatch.js';

/**
 * The road as a mirror. The camera is put as far under the road as it stands above it, and what
 * it sees of the street from there is laid back on the road by the materials. Puddles take it as
 * it is. On wet asphalt every grain leans a little its own way, so what stands there runs into
 * long upright streaks: a second picture is made for it, smeared up and down, the more so the
 * higher above the road a thing is. Where a wheel touches the ground both are sharp.
 *
 * @import { Scene, WebGLRenderer } from 'three'
 * @import { Timed } from './stopwatch.js'
 * @import { Wet } from './wet.js'
 */

/** From -1…1 to 0…1, as a texture is looked up. */
const TO_TEXTURE = Object.freeze(new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1));
/** It is cut off a little below the road, or a line of sky would show under whatever stands on it. */
const UNDER = 0.02;

const SMEAR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D seen;
uniform sampler2D depth;
uniform mat4 back;
uniform float reach;
const int TAPS = 9;
void main() {
  // What is nearest to this camera is the road itself: there each look comes through it.
  vec4 near = back * vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
  vec4 there = back * vec4(vec3(vUv, texture2D(depth, vUv).x) * 2.0 - 1.0, 1.0);
  float road = length(near.xyz / near.w);
  float whole = there.w <= 0.0 ? 1e4 : max(length(there.xyz / there.w), road);
  float size = reach * (0.03 + (whole - road) / whole);
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int tap = 0; tap < TAPS; tap++) {
    float off = (float(tap) - 4.0) / 4.0;
    float part = exp(-off * off * 2.0);
    sum += min(texture2D(seen, vUv + vec2(0.0, off * size)).rgb, vec3(6.0)) * part;
    weight += part;
  }
  gl_FragColor = vec4(sum / weight, 1.0);
}`;

/**
 * Turns the camera over in the plane of the road, y = 0, and cuts away what is under it.
 *
 * @param {PerspectiveCamera} eye
 * @param {PerspectiveCamera} under set to match
 */
export function turnOver(eye, under) {
  eye.updateMatrixWorld();
  const [rx, ry, rz, , ux, uy, uz, , bx, by, bz, , x, y, z] = eye.matrixWorld.elements;
  // Each of its directions mirrored, and up turned round once more: a camera cannot be left-handed.
  under.matrixWorld.set(rx, -ux, bx, x, -ry, uy, -by, -y, rz, -uz, bz, z, 0, 0, 0, 1);
  under.matrixWorldInverse.copy(under.matrixWorld).invert();
  under.projectionMatrix.copy(eye.projectionMatrix);

  // Its near side is tilted until it lies along the road (Lengyel's oblique clipping).
  const { elements } = under.projectionMatrix;
  const road = new Vector4(-ry, uy, -by, UNDER - y);
  const corner = new Vector4((Math.sign(road.x) + elements[8]) / elements[0], (Math.sign(road.y) + elements[9]) / elements[5], -1, (1 + elements[10]) / elements[14]);
  road.multiplyScalar(2 / road.dot(corner));
  [elements[2], elements[6], elements[10], elements[14]] = [road.x, road.y, road.z + 1, road.w];
  under.projectionMatrixInverse.copy(under.projectionMatrix).invert();
}

/** @param {{ renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, wet: Wet, time?: Timed }} view */
export function mirror({ renderer, scene, camera, wet, time = untimed }) {
  const depth = new DepthTexture(1, 1, UnsignedIntType);
  const smooth = { type: HalfFloatType, magFilter: LinearFilter, minFilter: LinearFilter };
  const clear = new WebGLRenderTarget(1, 1, { ...smooth, samples: 4, depthTexture: depth });
  const [once, twice] = [new WebGLRenderTarget(1, 1, { ...smooth, depthBuffer: false }), new WebGLRenderTarget(1, 1, { ...smooth, depthBuffer: false })];
  const under = new PerspectiveCamera();
  under.matrixAutoUpdate = false;
  under.matrixWorldAutoUpdate = false;
  const seen = { depth: { value: depth }, back: { value: under.projectionMatrixInverse } };
  const steps = [
    pass(SMEAR, { ...seen, seen: { value: clear.texture }, reach: { value: 0.16 } }),
    // Again and shorter, to fill in between the steps of the first.
    pass(SMEAR, { ...seen, seen: { value: once.texture }, reach: { value: 0.035 } }),
  ];
  const { run, dispose } = screen(renderer);

  return {
    /** To be called with the road itself out of the scene. */
    render() {
      // It cannot be looked at while it is drawn.
      wet.mirrorOn.value = 0;
      wet.mirror.value = null;
      wet.streaks.value = null;
      turnOver(camera, under);
      time('Road mirror', () => {
        renderer.setRenderTarget(clear);
        renderer.render(scene, under);
      });
      time('Mirror streaks', () => {
        run(steps[0], once);
        run(steps[1], twice);
      });
      wet.mirrorFrom.value.multiplyMatrices(TO_TEXTURE, under.projectionMatrix).multiply(under.matrixWorldInverse);
      wet.mirror.value = clear.texture;
      wet.streaks.value = twice.texture;
      wet.mirrorOn.value = 1;
    },
    /** @param {number} width @param {number} height in pixels */
    resize(width, height) {
      const [wide, tall] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))];
      clear.setSize(wide, tall);
      once.setSize(Math.ceil(wide / 2), Math.ceil(tall / 2));
      twice.setSize(Math.ceil(wide / 2), Math.ceil(tall / 2));
    },
    dispose() {
      dispose();
      [clear, once, twice, depth, ...steps].forEach((thing) => thing.dispose());
    },
  };
}
