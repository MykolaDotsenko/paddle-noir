import { Color, MeshLambertMaterial } from 'three';

import { PAINTS } from './rules.js';
import { stepFor } from './stages.js';

/**
 * What everything on the street is made of, by name. The world asks for a material and never
 * makes one, so a later stage can change what a car's paint is without touching the car.
 *
 * @import { Material } from 'three'
 *
 * @typedef {'road' | 'line' | 'walk' | 'kerb' | 'ground' | 'own' | 'glass' | 'wheel' | 'brake' | 'lamp'} MaterialName
 * @typedef {Record<MaterialName, Material> & { houses: Material[], paints: Material[] }} Materials
 */

const HOUSES = Object.freeze([0xb9a48c, 0x9c8f86, 0xc4b7a2, 0x8d99a6, 0xa9776a]);
const TRAFFIC = Object.freeze([0xd8dade, 0x5b6570, 0x3f6ea8, 0xd9a441, 0x4f8a63]);

/** Plain colors that only take the light. @returns {Materials} */
function plain() {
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

/** @type {Readonly<Record<number, () => Materials>>} */
export const MATERIAL_STEPS = Object.freeze({ 0: plain });

/** @param {number} stage @returns {Materials} */
export const createMaterials = (stage) => stepFor(MATERIAL_STEPS, stage)();

/** @param {Materials} materials */
export function disposeMaterials(materials) {
  for (const material of Object.values(materials).flat()) {
    material.dispose();
  }
}
