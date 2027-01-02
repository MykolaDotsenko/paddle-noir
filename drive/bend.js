import { Vector2 } from 'three';

import { TRACE, trace } from './course.js';

/**
 * Bends the street as it is drawn. In the scene it is straight, and so are its lights, its shadows
 * and its patterns; the very last thing done to each vertex is to shift it aside by as much as the
 * street has gone there. Since that hangs on nothing but how far ahead a thing is, it is the same
 * in the road's mirror, and whoever starts from the picture can take it back again.
 *
 * @import { IUniform, Material, Object3D, WebGLProgramParametersWithUniforms } from 'three'
 */

/** There is one street to a page, and all that is drawn of it goes by this. */
export const COURSE = { value: Array.from({ length: TRACE.count }, () => new Vector2()) };

/** @param {number} distance where the player is */
export const layCourse = (distance) => trace(distance, COURSE.value);

const n = (/** @type {number} */ value) => value.toFixed(1);

/** To be put into a shader that has `COURSE` as its uniform `course`. */
export const BEND = /* glsl */ `
#ifndef BENT
#define BENT
uniform vec2 course[${TRACE.count}];
/** How far to the right the street has gone at z in the scene, where ahead is -z. */
float bend(float z) {
  float at = clamp((${n(TRACE.behind)} - z) / ${n(TRACE.apart)}, 0.0, ${(TRACE.count - 1.001).toFixed(3)});
  int from = int(at);
  float t = at - float(from);
  float s = 1.0 - t;
  vec2 a = course[from];
  vec2 b = course[from + 1];
  return s * s * (a.x * (1.0 + 2.0 * t) + a.y * ${n(TRACE.apart)} * t) + t * t * (b.x * (3.0 - 2.0 * t) - b.y * ${n(TRACE.apart)} * s);
}
#endif
`;

/** The last line of a vertex shader that knows where in the scene it is. @param {string} z */
export const bentBy = (z) => `gl_Position += projectionMatrix * (viewMatrix[0] * bend(${z}));`;

const LAST = /* glsl */ `
  #ifdef BENDS
    // It has been reckoned by now.
    gl_Position += projectionMatrix * (viewMatrix[0] * vBend);
  #else
    vec4 along_ = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      along_ = instanceMatrix * along_;
    #endif
    ${bentBy('(modelMatrix * along_).z')}
  #endif
}`;

/** @type {WeakSet<Material>} */
const bent = new WeakSet();

/**
 * Has one of three's own materials, whatever else is done to its shader, follow the street. Those
 * with a shader of their own see to it themselves, and one that defines `BENDS` has it in `vBend`.
 *
 * @template {Material} T
 * @param {T} material
 * @returns {T}
 */
export function bendMaterial(material) {
  if (bent.has(material) || 'isShaderMaterial' in material) {
    return material;
  }

  const [before, key] = [material.onBeforeCompile, Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey : null];
  bent.add(material);
  material.onBeforeCompile = (/** @type {WebGLProgramParametersWithUniforms} */ shader, renderer) => {
    before.call(material, shader, renderer);
    /** @type {Record<string, IUniform>} */ (shader.uniforms).course = COURSE;
    const end = shader.vertexShader.lastIndexOf('}');
    shader.vertexShader = `${BEND}${shader.vertexShader.slice(0, end)}${LAST}`;
  };
  // Two that differ only in what was done before are still two.
  material.customProgramCacheKey = () => `bent ${key ? key.call(material) : before.toString()}`;
  return material;
}

/** @param {Object3D} whole */
export const bendAll = (whole) => whole.traverse((one) => {
  if ('material' in one) {
    [one.material].flat().forEach((material) => bendMaterial(/** @type {Material} */ (material)));
  }
});
