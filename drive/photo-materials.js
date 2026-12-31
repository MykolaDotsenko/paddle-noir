import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';

import { plain } from './materials.js';
import { photosOf } from './photos.js';
import { ROAD } from './rules.js';
import { paintSigns } from './signs.js';
import { BODYWORK, BRICK, CONCRETE, dress, LINES, PAVING, PLAIN, ROAD_TOP, SHOP, WINDOW } from './surface.js';
import { marksTexture, noiseTexture } from './wear.js';
import { AROUND, wetRoad, wetWalk } from './wet-surface.js';
import { wetness } from './wet.js';

/**
 * Stage 2 of the materials: photographs of real brick, concrete, asphalt and paving, windows with
 * rooms behind them, and what the weather and the traffic have done to it all. In stage 3 it has rained.
 *
 * @import { IUniform } from 'three'
 * @import { Host, Materials } from './materials.js'
 * @import { loadPhotos, Photo } from './photos.js'
 * @import { Wet } from './wet.js'
 */

/**
 * @param {Host} host
 * @param {Awaited<ReturnType<typeof loadPhotos>>} images
 * @param {Wet} [wet] after the rain
 * @returns {Materials}
 */
export function photographed(host, images, wet) {
  const photos = photosOf(images);
  const [noise, marks, signs] = [noiseTexture(), marksTexture(host.canvas), paintSigns(host.canvas)];
  /** How far round the ring of blocks the street has come: the world keeps it. */
  const along = { value: 0 };
  const shared = { noise: { value: noise }, marks: { value: marks }, along };

  /** @param {Photo} photo @returns {Record<string, IUniform>} */
  const wearing = ({ color, relief, rough, mean, across }) => ({
    ...shared, photoColor: { value: color }, photoRelief: { value: relief }, photoRough: { value: rough }, photoMean: { value: mean }, photoAcross: { value: across },
  });
  const wall = (/** @type {string} */ name, /** @type {number} */ bare, /** @type {number} */ dirty) => dress(
    new MeshStandardMaterial(), 'concrete', CONCRETE, { ...wearing(photos.concrete), bare: { value: bare }, dirty: { value: dirty } },
  );
  const simple = (/** @type {number} */ rough, /** @type {number} */ metalness, /** @type {number} */ rusty, vertexColors = false) => dress(
    new MeshStandardMaterial({ metalness, vertexColors }), 'plain', PLAIN, { ...shared, rough: { value: rough }, rusty: { value: rusty } },
  );
  /** Glass that mirrors a little more than real glass does, or by day it would look like a hole. */
  const pane = (ior = 1.95) => new MeshPhysicalMaterial({ ior });
  /** What lies flat in the rain. @param {string} name @param {string} make @param {(make: string) => string} soaked @param {Record<string, IUniform>} uniforms */
  const ground = (name, make, soaked, uniforms) => (wet
    ? dress(new MeshStandardMaterial(), `wet ${name}`, soaked(make), { ...uniforms, ...wet }, { WET: '' })
    : dress(new MeshStandardMaterial(), name, make, uniforms));
  const bodywork = (/** @type {number} */ rough, /** @type {number} */ scratched, /** @type {number} */ soiled, lit = 0, material = new MeshStandardMaterial()) => dress(
    material, `${wet ? 'mirroring ' : ''}body ${material.type}`, wet ? `${AROUND}${BODYWORK}` : BODYWORK, { ...shared, ...wet, rough: { value: rough }, scratched: { value: scratched }, soiled: { value: soiled }, lit: { value: lit } }, { BODY: '', ...(wet ? { MIRRORS: '' } : {}) },
  );

  return {
    ...plain(),
    along,
    wet,
    textures: [noise, marks, ...Object.values(photos).flatMap(({ color, relief, rough }) => [color, relief, rough])],
    city: {
      brick: dress(new MeshStandardMaterial(), 'brick', BRICK, wearing(photos.brick)),
      plaster: wall('plaster', 0.55, 0.85),
      panel: wall('panel', 1, 1),
      office: wall('office', 0.75, 0.6),
      trim: wall('trim', 0.6, 0.55),
      glass: dress(pane(), 'window', WINDOW, shared),
      shop: dress(pane(), 'shop', SHOP, shared),
      road: ground('road', ROAD_TOP, wetRoad, { ...wearing(photos.asphalt), lane: { value: ROAD.laneWidth } }),
      line: ground('line', LINES, wetRoad, { ...wearing(photos.asphalt), lane: { value: ROAD.laneWidth } }),
      walk: ground('paving', PAVING, wetWalk, wearing(photos.paving)),
      metal: simple(0.5, 0.35, 0.1),
      landing: simple(0.6, 0.3, 1, true),
      flight: simple(0.6, 0.3, 1, true),
      wire: simple(0.7, 0, 0, true),
      sash: simple(0.6, 0, 0),
      awning: simple(0.9, 0, 0, true),
      cooler: simple(0.55, 0.1, 0.5, true),
      tank: simple(0.85, 0, 0.3, true),
      antenna: simple(0.5, 0.5, 0.4, true),
      lamp: simple(0.5, 0.3, 0.3, true),
      signal: simple(0.5, 0.2, 0.2, true),
      bridge: simple(0.55, 0.25, 0.7, true),
      signs: new MeshStandardMaterial({ map: signs, color: new Color(0xe9e6e0), roughness: 0.6 }),
      carPaint: bodywork(0.42, 1, 1, 0, new MeshPhysicalMaterial({ clearcoat: 0.9, clearcoatRoughness: 0.09 })),
      carGlass: bodywork(0.06, 0, 0.55, 0, pane(wet ? 2.33 : 1.95)),
      carDark: bodywork(0.85, 0, 0.7),
      carLamp: bodywork(0.22, 0, 0.7, 1),
    },
  };
}

/** Stage 3: the same street, wet. @type {typeof photographed} */
export const rainedOn = (host, images) => photographed(host, images, wetness());
