import { CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, WebGLCoordinateSystem, WebGLCubeRenderTarget } from 'three';

/**
 * The street as it is seen all round from the player's car, for the bodies and the windows of the
 * cars to mirror. That is six pictures, and once in 45 frames all of them are taken anew: not at
 * once, which would be felt as a hitch, but one after another. They go into a second map, and only
 * when that is whole does it fade in over the first, or the paint would change its tint with a jerk.
 *
 * In between the car moves on, so with each picture goes the place it was taken from: the shader
 * finds which spot of the street a look ends on, and looks that up from there, so what is mirrored
 * slides by smoothly.
 *
 * @import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
 * @import { Drive } from './rules.js'
 * @import { Wet } from './wet.js'
 */

const SIZE = 256;
/** The middle of the car, in meters over the road. */
const HEIGHT = 0.95;
/** In so many frames each side is taken once. */
export const ROUND = 45;
/** In the first of them the last map fades in; then the other is free to be drawn on. */
export const FADE = 21;
/** In which order, by the faces of a cube: +x, -x, +y, -y, +z, -z. */
export const TURNS = Object.freeze([5, 0, 4, 1, 2, 3]);
const EACH = (ROUND - FADE) / TURNS.length;

/** @param {{ renderer: WebGLRenderer, scene: Scene, wet: Wet }} view */
export function around({ renderer, scene, wet }) {
  const maps = [0, 1].map(() => new WebGLCubeRenderTarget(SIZE, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }));
  const eyes = new CubeCamera(0.3, 260, maps[0]);
  eyes.coordinateSystem = WebGLCoordinateSystem;
  eyes.updateCoordinateSystem();
  /** Where on the street each side of either was taken, in meters driven. */
  const taken = maps.map(() => TURNS.map(() => NaN));
  /** The map that is drawn on, and how many of its sides are done. */
  let [next, sides] = [0, 0];
  /** Of the round; at first there is nothing to fade from, and nothing to wait for. */
  let [frame, first] = [FADE, true];

  /** @param {Drive} drive */
  const take = (drive) => {
    const face = TURNS[sides];
    // Neither can be looked at while one is drawn.
    wet.aroundOn.value = 0;
    wet.around.value = null;
    wet.aroundToo.value = null;
    eyes.position.set(drive.x, HEIGHT, 0);
    eyes.updateMatrixWorld();
    renderer.setRenderTarget(maps[next], face);
    renderer.render(scene, /** @type {PerspectiveCamera} */ (eyes.children[face]));
    taken[next][face] = drive.distance;
    wet.aroundAt.value[next * 6 + face].set(drive.x, HEIGHT, 0);
    sides += 1;
  };

  return {
    /** To be called with the player's car out of the scene. @param {Drive} drive */
    render(drive) {
      frame += first ? 0 : 1;

      if (first || frame >= FADE + (sides + 1) * EACH) {
        take(drive);
      }

      if (sides === TURNS.length) {
        // The first map is shown at once, the later ones little by little.
        frame = first ? FADE : 0;
        [next, sides, first] = [1 - next, 0, false];
      }

      taken.forEach((distances, map) => distances.forEach((distance, face) => {
        wet.aroundAt.value[map * 6 + face].z = Number.isNaN(distance) ? 0 : drive.distance - distance;
      }));
      const part = Math.min(1, frame / FADE);
      const shown = part * part * (3 - 2 * part);
      wet.aroundMix.value = next === 0 ? shown : 1 - shown;
      wet.around.value = maps[0].texture;
      wet.aroundToo.value = maps[1].texture;
      wet.aroundOn.value = first ? 0 : 1;
    },
    dispose: () => maps.forEach((map) => map.dispose()),
  };
}
