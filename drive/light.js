import { Color, DirectionalLight, Fog, HemisphereLight } from 'three';

import { later, stepFor } from './stages.js';

/**
 * What the street is lit by, and the air in it: the sky, the sun and the haze the far end of
 * the street is lost in.
 *
 * @import { Scene, WebGLRenderer } from 'three'
 * @import { Drive } from './rules.js'
 *
 * @typedef {object} Light
 * @property {(drive: Drive) => void} [update] where the light goes along with the drive
 * @property {() => void} dispose
 */

/** How far one sees: the street is built a little farther than this. */
export const SIGHT = 230;

/**
 * An even sky and a sun with no shadows.
 *
 * @param {Scene} scene
 * @returns {Light}
 */
function daylight(scene) {
  const haze = new Color(0xb8cbdc);
  const sky = new HemisphereLight(0xdfeaf5, 0x7b766c, 1.9);
  const sun = new DirectionalLight(0xfff1dc, 2.1);
  // From behind and to the left, so the backs of the cars are lit.
  sun.position.set(-40, 70, 45);
  scene.background = haze;
  scene.fog = new Fog(haze, SIGHT * 0.35, SIGHT);
  scene.add(sky, sun);

  return {
    dispose() {
      sky.dispose();
      sun.dispose();
    },
  };
}

/** @type {Readonly<Record<number, (scene: Scene, renderer: WebGLRenderer) => Light>>} */
export const LIGHT_STEPS = Object.freeze({
  0: daylight,
  2: later(async () => (await import('./daylight.js')).daytime),
  4: later(async () => (await import('./night.js')).nighttime),
});

/** @param {number} stage @param {Scene} scene @param {WebGLRenderer} renderer @returns {Light} */
export const createLight = (stage, scene, renderer) => stepFor(LIGHT_STEPS, stage)(scene, renderer);
