import { Matrix4, Vector3 } from 'three';

import { around } from './around.js';
import { corners } from './corners.js';
import { mirror } from './mirror.js';

/**
 * Stage 3 of the post-processing: before the street is drawn, what is mirrored in it is. The
 * materials say where it shows; `Wet` is how the two find each other.
 *
 * @import { CubeTexture, PerspectiveCamera, Texture } from 'three'
 * @import { Post, View } from './post.js'
 *
 * @typedef {object} Wet
 * @property {{ value: number }} rain seconds it has been dripping
 * @property {{ value: number }} mirrorOn 0 while there is no mirror to look at
 * @property {{ value: Texture | null }} mirror the street upside down
 * @property {{ value: Texture | null }} streaks the same, smeared
 * @property {{ value: Matrix4 }} mirrorFrom from a place on the road to where it is in them
 * @property {{ value: number }} aroundOn
 * @property {{ value: CubeTexture | null }} around the street from the player's car
 * @property {{ value: Vector3[] }} aroundAt where each side of it was taken from
 */

/** After this many seconds the drops begin again, before a float grows too coarse for them. */
const SHOWER = 600;

/** @returns {Wet} */
export const wetness = () => ({
  rain: { value: 0 },
  mirrorOn: { value: 0 },
  mirror: { value: null },
  streaks: { value: null },
  mirrorFrom: { value: new Matrix4() },
  aroundOn: { value: 0 },
  around: { value: null },
  aroundAt: { value: Array.from({ length: 6 }, () => new Vector3()) },
});

/** @param {View} view @param {(view: View) => Post} [draw] what draws the street itself, once all is there to be mirrored @returns {Post} */
export function wetStreet(view, draw = corners) {
  const { renderer, scene, materials: { wet }, world } = view;

  if (!wet) {
    throw new Error('Nothing on the street is wet');
  }

  const inner = draw(view);
  const road = mirror({ renderer, scene, camera: /** @type {PerspectiveCamera} */ (view.camera), wet });
  const street = around({ renderer, scene, wet });
  const size = { width: 1, height: 1, ratio: 1 };
  let [spared, frame] = [false, 0];

  const fit = () => {
    // Sharper than one pixel to one of CSS nobody can tell on a road.
    const ratio = Math.min(1, size.ratio) * (spared ? 0.6 : 1);
    road.resize(size.width * ratio, size.height * ratio);
  };

  return {
    render(seconds, drive) {
      frame += 1;
      wet.rain.value = (wet.rain.value + seconds) % SHOWER;
      world.leave?.('road');
      road.render();
      // The shadows are the same from wherever one looks: once a frame is enough.
      renderer.shadowMap.autoUpdate = false;
      world.leave?.('car');
      street.render(drive, !spared || frame % 3 === 0);
      world.leave?.(null);
      inner.render(seconds, drive);
      renderer.shadowMap.autoUpdate = true;
    },
    resize(width, height, ratio) {
      Object.assign(size, { width, height, ratio });
      fit();
      inner.resize(width, height, ratio);
    },
    ease(spare) {
      spared = spare;
      fit();
      inner.ease?.(spare);
    },
    dispose() {
      inner.dispose();
      road.dispose();
      street.dispose();
    },
  };
}
