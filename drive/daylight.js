import { ACESFilmicToneMapping, Color, DataTexture, DataUtils, DirectionalLight, EquirectangularReflectionMapping, Fog, HalfFloatType, LinearFilter, LinearSRGBColorSpace, PCFShadowMap, RGBAFormat, Vector3 } from 'three';

import { seeded } from './city-plan.js';
import { blotches } from './wear.js';

/**
 * Stage 2 of the light: a soft day. The sun comes over the houses on the left and throws their
 * shadows on the road, and the rest of the light comes from the sky and off the walls.
 *
 * @import { Scene, WebGLRenderer } from 'three'
 * @import { Light } from './light.js'
 * @import { Drive } from './rules.js'
 */

/** Toward the sun: from behind the player and to the left, high enough to reach the right-hand walls. */
export const SUN = Object.freeze(new Vector3(-34, 80, 36).normalize());
const HAZE = new Color(0.62, 0.73, 0.84);
/** What the shadows cover, in meters: across the light, and along the street. */
const COVER = Object.freeze({ left: -23, right: 27, behind: 26, ahead: 236 });
const MAP = Object.freeze({ across: 1024, along: 2048 });

/**
 * A panorama all round, as light rather than as paint: numbers may go past 1.
 *
 * @param {number} wide
 * @param {(direction: Vector3, u: number, v: number) => readonly [number, number, number]} shade
 */
export function panorama(wide, shade) {
  const tall = wide / 2;
  const data = new Uint16Array(wide * tall * 4);
  const direction = new Vector3();

  for (let y = 0; y < tall; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      const [u, v] = [(x + 0.5) / wide, (y + 0.5) / tall];
      const [around, up] = [(u - 0.5) * Math.PI * 2, (v - 0.5) * Math.PI];
      direction.set(Math.cos(around) * Math.cos(up), Math.sin(up), Math.sin(around) * Math.cos(up));
      const [red, green, blue] = shade(direction, u, v);
      data.set([red, green, blue, 1].map((part) => DataUtils.toHalfFloat(part)), (y * wide + x) * 4);
    }
  }

  const texture = new DataTexture(data, wide, tall, RGBAFormat, HalfFloatType);
  texture.colorSpace = LinearSRGBColorSpace;
  texture.mapping = EquirectangularReflectionMapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const clamp = (/** @type {number} */ x) => Math.max(0, Math.min(1, x));
const mix = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ part) => from + (to - from) * part;

/** The sky one sees: haze at the bottom, blue above, thin clouds and a glow about the sun. */
export function skyPicture() {
  const size = 256;
  const clouds = blotches(size, 4, seeded(19));

  return panorama(512, (direction, u, v) => {
    const high = clamp(direction.y);
    const cloud = clamp((clouds[Math.floor(v * size * 1.9 % size) * size + Math.floor(u * size * 2) % size] - 0.47) * 5) * clamp(high * 5) * 0.75;
    const blue = high ** 0.45;
    const glow = Math.max(0, direction.dot(SUN)) ** 24 * 0.8;
    return [mix(mix(HAZE.r, 0.17, blue), 0.95, cloud) + glow, mix(mix(HAZE.g, 0.36, blue), 0.96, cloud) + glow * 0.9, mix(mix(HAZE.b, 0.72, blue), 1, cloud) + glow * 0.75];
  });
}

/** What the walls and the glass are lit by and mirror: the sky as a strip between two rows of houses. */
export function streetPicture() {
  const random = seeded(23);
  const roofs = Array.from({ length: 48 }, () => 0.75 + random() * 0.5);

  return panorama(128, (direction, u) => {
    if (direction.y < 0) {
      // The road, and what it throws back of the sun.
      return [0.2, 0.19, 0.18];
    }

    // The nearer the look goes along the street, the lower the roofs stand.
    const across = Math.abs(direction.x);
    const roof = across * roofs[Math.floor(u * 48) % 48];

    if (direction.y < roof) {
      const lit = direction.x > 0 ? 1 : 0.42;
      const pane = Math.sin(direction.y * 46) > 0.35 && Math.sin(u * 420) > 0 ? 0.45 : 1;
      return [0.5 * lit * pane, 0.44 * lit * pane, 0.38 * lit * pane];
    }

    const blue = direction.y ** 0.45;
    return [mix(1.15, 0.78, blue), mix(1.2, 0.95, blue), mix(1.25, 1.2, blue)];
  });
}

/**
 * @param {Scene} scene
 * @param {WebGLRenderer} renderer
 * @returns {Light}
 */
export function daytime(scene, renderer) {
  const [sky, street] = [skyPicture(), streetPicture()];
  const sun = new DirectionalLight(new Color(1, 0.9, 0.76), 4.4);
  const { shadow } = sun;
  scene.background = sky;
  scene.environment = street;
  scene.environmentIntensity = 0.95;
  scene.fog = new Fog(HAZE, 60, 235);

  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  // Turned so that the street runs up the map: then driving on moves the shadows along one side of it only.
  const slant = Math.hypot(SUN.x, SUN.y);
  const middle = (COVER.behind - COVER.ahead) / 2;
  const half = ((COVER.behind + COVER.ahead) / 2) * slant + 14;
  shadow.camera.up.set(0, 0, -1);
  shadow.camera.left = COVER.left;
  shadow.camera.right = COVER.right;
  shadow.camera.top = half;
  shadow.camera.bottom = -half;
  shadow.camera.near = 10;
  shadow.camera.far = 330;
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(MAP.across, MAP.along);
  shadow.bias = -0.0004;
  shadow.normalBias = 0.09;
  shadow.radius = 1.8;
  sun.castShadow = true;
  scene.add(sun, sun.target);

  /** The map goes along with the street by whole pixels of its own, so the edges of the shadows do not crawl. */
  const step = (half * 2) / MAP.along / slant;

  /** @param {number} distance */
  const follow = (distance) => {
    const at = middle + (distance % step);
    sun.target.position.set(0, 0, at);
    sun.position.copy(SUN).multiplyScalar(170).add(sun.target.position);
  };
  follow(0);

  return {
    update: (/** @type {Drive} */ drive) => follow(drive.distance),
    dispose() {
      sun.dispose();
      sky.dispose();
      street.dispose();
    },
  };
}
