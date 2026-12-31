import { ACESFilmicToneMapping, Color, DirectionalLight, Fog, PCFShadowMap, SpotLight } from 'three';

import { seeded } from './city-plan.js';
import { panorama } from './daylight.js';
import { BULB, lampsAlong, REAL } from './lamps.js';
import { blotches } from './wear.js';

/**
 * Stage 4 of the light: night. Little comes from the sky. The nearest street lamps are real
 * lights, whose shadows turn under the cars as they drive by, and the player's car has its beams.
 *
 * @import { Scene, WebGLRenderer } from 'three'
 * @import { Light } from './light.js'
 * @import { Drive } from './rules.js'
 */

/** The air far off: dark blue, with the glow of the city in it. */
const HAZE = new Color(0.03, 0.031, 0.05);

const clamp = (/** @type {number} */ x) => Math.max(0, Math.min(1, x));
const mix = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ part) => from + (to - from) * part;

/** Low clouds, lit from below by the city, and between them the dark. */
export function nightSky() {
  const size = 256;
  const clouds = blotches(size, 4, seeded(41));

  return panorama(512, (direction, u, v) => {
    const high = clamp(direction.y);
    const cloud = clamp((clouds[Math.floor(v * size * 1.9 % size) * size + Math.floor(u * size * 2) % size] - 0.4) * 3) * clamp(high * 4);
    const up = high ** 0.5;
    return [mix(mix(HAZE.r, 0.006, up), 0.034, cloud * 0.6), mix(mix(HAZE.g, 0.011, up), 0.028, cloud * 0.6), mix(mix(HAZE.b, 0.03, up), 0.04, cloud * 0.6)];
  });
}

/** What walls and glass are lit by and mirror where no lamp reaches: lit windows, and the street below. */
export function nightStreet() {
  const random = seeded(29);
  const roofs = Array.from({ length: 48 }, () => 0.75 + random() * 0.5);
  const windows = Array.from({ length: 64 * 16 }, () => (random() < 0.3 ? 0.4 + random() : 0));

  return panorama(128, (direction, u) => {
    if (direction.y < 0) {
      // The road under the lamps.
      return [0.12, 0.088, 0.062];
    }

    const across = Math.abs(direction.x);

    if (direction.y < across * roofs[Math.floor(u * 48) % 48]) {
      const lit = windows[Math.floor(u * 64) * 16 + Math.floor(direction.y * 15.9)];
      return [0.035 + lit * 0.5, 0.032 + lit * 0.33, 0.04 + lit * 0.17];
    }

    return [0.03, 0.036, 0.062];
  });
}

/**
 * @param {Scene} scene
 * @param {WebGLRenderer} renderer
 * @returns {Light}
 */
export function nighttime(scene, renderer) {
  const [sky, street] = [nightSky(), nightStreet()];
  scene.background = sky;
  scene.environment = street;
  scene.environmentIntensity = 0.72;
  scene.fog = new Fog(HAZE, 45, 235);

  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  // Enough of a moon to tell the edges of the houses by.
  const moon = new DirectionalLight(new Color(0.55, 0.7, 1), 0.16);
  moon.position.set(-30, 70, 40);

  const lamps = Array.from({ length: REAL }, () => {
    const lamp = new SpotLight(new Color(...BULB.color), 0, 0, BULB.cone, 1, 2);
    const { shadow } = lamp;
    lamp.castShadow = true;
    shadow.mapSize.set(1024, 1024);
    shadow.camera.near = 0.8;
    shadow.camera.far = 32;
    shadow.bias = -0.0006;
    shadow.normalBias = 0.04;
    shadow.radius = 2.2;
    return lamp;
  });

  // Both headlights in one: from behind they cannot be told apart.
  const beam = new SpotLight(new Color(1, 0.93, 0.8), 90, 70, 0.4, 1, 1.7);
  scene.add(moon, beam, beam.target, ...lamps.flatMap((lamp) => [lamp, lamp.target]));

  /** @param {number} distance @param {number} x */
  const follow = (distance, x) => {
    const real = lampsAlong(distance).filter((lamp) => lamp !== null && lamp.real > 0);

    lamps.forEach((light, at) => {
      const lamp = real[at];
      light.intensity = lamp ? BULB.power * lamp.real : 0;

      if (lamp) {
        light.position.set(lamp.x, BULB.high, lamp.z);
        light.target.position.set(lamp.x, 0, lamp.z);
      }
    });
    beam.position.set(x, 0.75, -2.3);
    beam.target.position.set(x, -0.35, -18);
  };
  follow(0, 0);

  return {
    update: (/** @type {Drive} */ drive) => follow(drive.distance, drive.x),
    dispose() {
      [moon, beam, ...lamps].forEach((light) => light.dispose());
      sky.dispose();
      street.dispose();
    },
  };
}
