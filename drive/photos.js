import { Color, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three';

import { BLOCK, BLOCKS } from './city-plan.js';

/**
 * The photo textures the street is made of: brick, concrete, asphalt and paving, each with its
 * color, its relief and how rough it is. They lie next to the game, in `textures`, so it needs no
 * network; where they come from is written there too.
 *
 * @import { Host } from './materials.js'
 *
 * @typedef {'brick' | 'concrete' | 'asphalt' | 'paving'} PhotoName
 * @typedef {'color' | 'relief' | 'rough'} Layer
 * @typedef {Record<Layer, Texture> & { across: number, mean: Color }} Photo
 */

export const RING = BLOCKS * BLOCK;

/** How many meters each covers, and its color on average. @type {Readonly<Record<PhotoName, { meters: number, mean: number }>>} */
export const PHOTOS = Object.freeze({
  brick: { meters: 3, mean: 0xac7453 },
  concrete: { meters: 2.71, mean: 0x8d8670 },
  asphalt: { meters: 4.04, mean: 0x85817e },
  paving: { meters: 1.825, mean: 0x67635c },
});
const NAMES = /** @type {PhotoName[]} */ (Object.keys(PHOTOS));
/** @type {readonly Layer[]} */
const LAYERS = Object.freeze(['color', 'relief', 'rough']);

/** @param {number} meters @returns {number} the nearest length that goes into the ring of blocks a whole number of times, and so does one four times as long: a pattern meets itself where the ring closes */
export const fitRing = (meters) => RING / (4 * Math.round(RING / meters / 4));

/** @param {PhotoName} name @param {Layer} layer */
export const photoUrl = (name, layer) => new URL(`./textures/${name}-${layer}.jpg`, import.meta.url).href;

/**
 * Fetches all the pictures at once.
 *
 * @param {Host} host
 * @returns {Promise<Record<PhotoName, Record<Layer, CanvasImageSource>>>}
 */
export async function loadPhotos(host) {
  const sets = await Promise.all(NAMES.map(async (name) => {
    const layers = await Promise.all(LAYERS.map(async (layer) => [layer, await host.image(photoUrl(name, layer))]));
    return [name, Object.fromEntries(layers)];
  }));
  return Object.fromEntries(sets);
}

/**
 * @param {Record<PhotoName, Record<Layer, CanvasImageSource>>} images
 * @returns {Record<PhotoName, Photo>}
 */
export function photosOf(images) {
  return /** @type {Record<PhotoName, Photo>} */ (Object.fromEntries(NAMES.map((name) => {
    const layers = LAYERS.map((layer) => {
      const texture = new Texture(/** @type {HTMLImageElement} */ (images[name][layer]));
      texture.colorSpace = layer === 'color' ? SRGBColorSpace : NoColorSpace;
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
      // The road and the walls are seen at a slant.
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      return [layer, texture];
    });
    return [name, { ...Object.fromEntries(layers), across: fitRing(PHOTOS[name].meters), mean: new Color(PHOTOS[name].mean) }];
  })));
}
