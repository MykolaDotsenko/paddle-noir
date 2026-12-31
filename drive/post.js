import { later, stepFor } from './stages.js';
import { untimed } from './stopwatch.js';

/**
 * What happens to the picture between the scene and the screen.
 *
 * @import { Camera, Scene, WebGLRenderer } from 'three'
 * @import { Materials } from './materials.js'
 * @import { Drive } from './rules.js'
 * @import { Timed } from './stopwatch.js'
 * @import { World } from './world.js'
 *
 * @typedef {object} View
 * @property {WebGLRenderer} renderer
 * @property {Scene} scene
 * @property {Camera} camera
 * @property {Materials} materials
 * @property {World} world
 * @property {Timed} [time] what minds the time of each pass
 * @property {boolean} [still] whether the player has asked for less motion
 *
 * @typedef {object} Post
 * @property {(seconds: number, drive: Drive) => void} render
 * @property {(width: number, height: number, ratio: number) => void} resize
 * @property {(spare: boolean) => void} [ease] whether to leave out what a slow device can do without
 * @property {() => void} dispose
 */

/** Nothing: the scene straight to the screen. @param {View} view @returns {Post} */
const straight = ({ renderer, scene, camera, time = untimed }) => ({
  render: () => time('Street', () => renderer.render(scene, camera)),
  resize() {},
  dispose() {},
});

/** @type {Readonly<Record<number, (view: View) => Post>>} */
export const POST_STEPS = Object.freeze({
  0: straight,
  2: later(async () => (await import('./corners.js')).corners),
  3: later(async () => (await import('./wet.js')).wetStreet),
  4: later(async () => (await import('./bloom.js')).glowing),
  5: later(async () => (await import('./beams.js')).pouring),
  6: later(async () => (await import('./film.js')).filmed),
});

/** @param {number} stage @param {View} view @returns {Post} */
export const createPost = (stage, view) => stepFor(POST_STEPS, stage)(view);
