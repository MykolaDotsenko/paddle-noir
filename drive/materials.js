import { Color, Material, MeshLambertMaterial, Texture } from 'three';

import { PAINTS } from './rules.js';
import { later, stepFor } from './stages.js';

/**
 * What everything on the street is made of, by name. The world asks for a material and never
 * makes one, so a later stage can change what a car's paint is without touching the car.
 *
 * @import { Vector2 } from 'three'
 * @import { PartKind } from './city-plan.js'
 * @import { Storm } from './air-light.js'
 * @import { Wet } from './wet.js'
 *
 * @typedef {object} Host what the makers of a stage need of the browser
 * @property {(width: number, height: number) => HTMLCanvasElement} canvas
 * @property {(url: string) => Promise<CanvasImageSource>} image a picture, fetched and ready to use
 * @property {boolean} [still] whether the player has asked for less motion
 *
 * @typedef {Record<PartKind | 'signs' | 'carPaint' | 'carGlass' | 'carDark' | 'carLamp', Material> & { flame?: Material }} CityMaterials
 *   White, all but the signs: each part of the city brings its own color. `flame` is what comes out of an exhaust at night.
 *
 * @typedef {{ lamps: { value: Vector2[] }, lampsFrom: { value: number } }} Lamplit the street lamps, as the shaders are told of them by the world
 *
 * @typedef {'road' | 'line' | 'walk' | 'kerb' | 'ground' | 'own' | 'glass' | 'wheel' | 'brake' | 'lamp'} MaterialName
 * @typedef {Record<MaterialName, Material> & { houses: Material[], paints: Material[], city?: CityMaterials, along?: { value: number }, textures?: Texture[], wet?: Wet, night?: Lamplit, storm?: Storm }} Materials
 *   `along` is how far round the ring of blocks the street has come, for patterns laid by the meter:
 *   the world sets it. `textures` are what several materials share. `wet` is what the street mirrors, once it does.
 */

const HOUSES = Object.freeze([0xb9a48c, 0x9c8f86, 0xc4b7a2, 0x8d99a6, 0xa9776a]);
export const TRAFFIC = Object.freeze([0xd8dade, 0x5b6570, 0x3f6ea8, 0xd9a441, 0x4f8a63]);

/** Plain colors that only take the light. @returns {Materials} */
export function plain() {
  const flat = (/** @type {number} */ color) => new MeshLambertMaterial({ color: new Color(color) });

  return {
    road: flat(0x4a4d52),
    line: flat(0xe9e6da),
    walk: flat(0x9a9b98),
    kerb: flat(0xc2c1bb),
    ground: flat(0x6f7f5c),
    own: flat(0xe23b2e),
    glass: flat(0x1d2733),
    wheel: flat(0x17181b),
    brake: flat(0x8f1512),
    lamp: flat(0xf4eeda),
    houses: HOUSES.map(flat),
    paints: TRAFFIC.slice(0, PAINTS).map(flat),
  };
}

/** The photographs, and what is made with them. @param {Host} host */
const photos = (host) => Promise.all([import('./photo-materials.js'), import('./photos.js').then(({ loadPhotos }) => loadPhotos(host))]);

/** @type {Readonly<Record<number, (host: Host) => Materials>>} */
export const MATERIAL_STEPS = Object.freeze({
  0: plain,
  1: later(async () => (await import('./city-materials.js')).matte),
  2: later(async (/** @type {Host} */ host) => {
    const [{ photographed }, images] = await photos(host);
    return (/** @type {Host} */ browser) => photographed(browser, images);
  }),
  3: later(async (/** @type {Host} */ host) => {
    const [{ rainedOn }, images] = await photos(host);
    return (/** @type {Host} */ browser) => rainedOn(browser, images);
  }),
  4: later(async (/** @type {Host} */ host) => {
    const [{ lampLit }, images] = await photos(host);
    return (/** @type {Host} */ browser) => lampLit(browser, images);
  }),
  5: later(async (/** @type {Host} */ host) => {
    const [{ pouredOn }, images] = await photos(host);
    return (/** @type {Host} */ browser) => pouredOn(browser, images);
  }),
});

/** @param {number} stage @param {Host} host @returns {Materials} */
export const createMaterials = (stage, host) => stepFor(MATERIAL_STEPS, stage)(host);

/** @param {Materials} materials */
export function disposeMaterials(materials) {
  const { city, textures = [], ...rest } = materials;
  textures.forEach((texture) => texture.dispose());

  for (const material of [...Object.values(rest).flat(), ...Object.values(city ?? {})]) {
    if (!(material instanceof Material)) {
      continue;
    }

    // A picture belongs to the material that wears it.
    if ('map' in material && material.map instanceof Texture) {
      material.map.dispose();
    }

    material.dispose();
  }
}
