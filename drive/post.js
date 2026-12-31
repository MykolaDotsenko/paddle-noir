import { later, stepFor } from './stages.js';

/**
 * What happens to the picture between the scene and the screen.
 *
 * @import { Camera, Scene, WebGLRenderer } from 'three'
 *
 * @typedef {object} View
 * @property {WebGLRenderer} renderer
 * @property {Scene} scene
 * @property {Camera} camera
 *
 * @typedef {object} Post
 * @property {(seconds: number) => void} render
 * @property {(width: number, height: number, ratio: number) => void} resize
 * @property {(spare: boolean) => void} [ease] whether to leave out what a slow device can do without
 * @property {() => void} dispose
 */

/** Nothing: the scene straight to the screen. @param {View} view @returns {Post} */
const straight = ({ renderer, scene, camera }) => ({
  render: () => renderer.render(scene, camera),
  resize() {},
  dispose() {},
});

/** @type {Readonly<Record<number, (view: View) => Post>>} */
export const POST_STEPS = Object.freeze({
  0: straight,
  2: later(async () => (await import('./corners.js')).corners),
});

/** @param {number} stage @param {View} view @returns {Post} */
export const createPost = (stage, view) => stepFor(POST_STEPS, stage)(view);
