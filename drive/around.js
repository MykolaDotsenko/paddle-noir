import { CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, WebGLCoordinateSystem, WebGLCubeRenderTarget } from 'three';

/**
 * The street as it is seen all round from the player's car, for the bodies and the windows of the
 * cars to mirror. That is six pictures, and one of them is taken anew each frame. In between the
 * car moves on, so with each goes the place it was taken from: the shader finds which spot of the
 * street a look ends on, and looks that up from there, so what is mirrored slides by smoothly.
 *
 * @import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
 * @import { Drive } from './rules.js'
 * @import { Wet } from './wet.js'
 */

const SIZE = 256;
/** The middle of the car, in meters over the road. */
const HEIGHT = 0.95;
/** In turns, by the faces of a cube: +x, -x, +y, -y, +z, -z. What is before and behind shows most. */
export const TURNS = Object.freeze([5, 4, 0, 5, 4, 1, 5, 4, 2, 3]);

/** @param {{ renderer: WebGLRenderer, scene: Scene, wet: Wet }} view */
export function around({ renderer, scene, wet }) {
  const target = new WebGLCubeRenderTarget(SIZE, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const eyes = new CubeCamera(0.3, 260, target);
  eyes.coordinateSystem = WebGLCoordinateSystem;
  eyes.updateCoordinateSystem();
  /** Where on the street each was taken, in meters driven. */
  const taken = TURNS.slice(0, 6).map(() => NaN);
  let turn = 0;

  return {
    /** To be called with the player's car out of the scene. @param {Drive} drive @param {boolean} take whether to take the next one, or make do with those there are */
    render(drive, take) {
      // At first each side is taken once; until all are there the cars mirror the sky.
      const missing = taken.findIndex(Number.isNaN);

      if (missing >= 0 || take) {
        const face = missing >= 0 ? missing : TURNS[turn];
        turn = missing >= 0 ? 0 : (turn + 1) % TURNS.length;
        // It cannot be looked at while it is drawn.
        wet.aroundOn.value = 0;
        wet.around.value = null;
        eyes.position.set(drive.x, HEIGHT, 0);
        eyes.updateMatrixWorld();
        renderer.setRenderTarget(target, face);
        renderer.render(scene, /** @type {PerspectiveCamera} */ (eyes.children[face]));
        taken[face] = drive.distance;
        wet.aroundAt.value[face].set(drive.x, HEIGHT, 0);
      }

      taken.forEach((distance, face) => {
        wet.aroundAt.value[face].z = drive.distance - distance;
      });
      wet.around.value = target.texture;
      wet.aroundOn.value = taken.some(Number.isNaN) ? 0 : 1;
    },
    dispose: () => target.dispose(),
  };
}
