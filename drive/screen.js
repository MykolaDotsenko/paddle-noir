import { BufferAttribute, BufferGeometry, Camera, Mesh, NoBlending, Scene, ShaderMaterial } from 'three';

/**
 * Work on a whole picture at once: a shader run over every pixel of it.
 *
 * @import { WebGLRenderer, WebGLRenderTarget } from 'three'
 */

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/**
 * @param {string} fragmentShader given `vUv`, 0 to 1 across the picture
 * @param {Record<string, { value: unknown }>} uniforms
 * @param {boolean} [toneMapped]
 */
export const pass = (fragmentShader, uniforms, toneMapped = false) => new ShaderMaterial({
  vertexShader: VERTEX, fragmentShader, uniforms, toneMapped, depthTest: false, depthWrite: false, blending: NoBlending,
});

/** @param {WebGLRenderer} renderer */
export function screen(renderer) {
  // One triangle larger than the screen: two would meet in a seam across it.
  const sheet = new BufferGeometry();
  sheet.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  /** @type {Mesh<BufferGeometry, ShaderMaterial>} */
  const quad = new Mesh(sheet);
  quad.frustumCulled = false;
  const stage = new Scene();
  stage.add(quad);
  const flat = new Camera();

  return {
    /** @param {ShaderMaterial} step @param {WebGLRenderTarget | null} target null for the screen */
    run(step, target) {
      quad.material = step;
      renderer.setRenderTarget(target);
      renderer.render(stage, flat);
    },
    dispose: () => sheet.dispose(),
  };
}
