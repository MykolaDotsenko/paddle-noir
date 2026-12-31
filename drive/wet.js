import { Matrix4, Vector3 } from 'three';

import { around } from './around.js';
import { corners } from './corners.js';
import { mirror } from './mirror.js';
import { untimed } from './stopwatch.js';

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
 * @property {{ value: CubeTexture | null }} aroundToo the same, a little sooner or later
 * @property {{ value: number }} aroundMix from the one, 0, to the other, 1
 * @property {{ value: Vector3[] }} aroundAt where each side of the one was taken from, and then of the other
 */

/** After this many seconds the drops begin again, before a float grows too coarse for them. */
const SHOWER = 600;
/** The size of the road's mirror to that of the picture. */
const MIRROR = 0.5;

/** @returns {Wet} */
export const wetness = () => ({
  rain: { value: 0 },
  mirrorOn: { value: 0 },
  mirror: { value: null },
  streaks: { value: null },
  mirrorFrom: { value: new Matrix4() },
  aroundOn: { value: 0 },
  around: { value: null },
  aroundToo: { value: null },
  aroundMix: { value: 0 },
  aroundAt: { value: Array.from({ length: 12 }, () => new Vector3()) },
});

/** @param {View} view @param {(view: View) => Post} [draw] what draws the street itself, once all is there to be mirrored @returns {Post} */
export function wetStreet(view, draw = corners) {
  const { renderer, scene, materials: { wet }, world, time = untimed } = view;

  if (!wet) {
    throw new Error('Nothing on the street is wet');
  }

  const inner = draw(view);
  const road = mirror({ renderer, scene, camera: /** @type {PerspectiveCamera} */ (view.camera), wet, time });
  const street = around({ renderer, scene, wet });

  return {
    render(seconds, drive) {
      wet.rain.value = (wet.rain.value + seconds) % SHOWER;
      world.leave?.('road');
      road.render();
      // The shadows are the same from wherever one looks: once a frame is enough.
      renderer.shadowMap.autoUpdate = false;
      world.leave?.('car');
      time('Car reflections', () => street.render(drive));
      world.leave?.(null);
      inner.render(seconds, drive);
      renderer.shadowMap.autoUpdate = true;
    },
    resize(width, height, ratio) {
      // Half as wide and half as high as the picture: on a wet road nobody can tell.
      road.resize(width * ratio * MIRROR, height * ratio * MIRROR);
      inner.resize(width, height, ratio);
    },
    ease: (spare) => inner.ease?.(spare),
    dispose() {
      inner.dispose();
      road.dispose();
      street.dispose();
    },
  };
}
