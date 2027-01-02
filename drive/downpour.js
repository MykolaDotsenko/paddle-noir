import { AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';

import { AIRLIGHT, lightHeads } from './air-light.js';
import { BEND, bentBy, COURSE } from './bend.js';
import { nightCity } from './city.js';
import { HALF_ROAD, seeded } from './city-plan.js';
import { PACE, SIZES } from './rules.js';

/**
 * Stage 5 of the world: it pours. Thousands of thin streaks fall round the camera, drops burst on
 * the ground, and every wheel throws up a cloud of water. All of it is worked out in the vertex
 * shaders from a few numbers to each speck, so it takes two draw calls and nothing of the
 * processor. None of it has a light of its own: it shows where a lamp or a headlight finds it.
 *
 * @import { Scene } from 'three'
 * @import { Materials } from './materials.js'
 * @import { World } from './world.js'
 */

/** Streaks close by, streaks farther off, and splashes. */
export const DROPS = Object.freeze({ near: 2600, far: 5200, splash: 1500 });
/** The boxes they fall in, round the camera: wide, high and long. A drop that leaves one comes in at the other side. */
const NEAR = Object.freeze([15, 8, 15]);
const DEEP = Object.freeze([26, 13, 60]);
/** How many cars throw up spray, the player's first, and of how many puffs each. */
const WAKES = 7;
const PUFFS = 64;

const vec = (/** @type {readonly number[]} */ numbers) => `vec${numbers.length}(${numbers.map((x) => x.toFixed(2)).join(', ')})`;

const FALL = /* glsl */ `
attribute vec4 lot;
attribute float kind;
varying vec2 vAt;
varying vec3 vLight;
uniform vec3 gone;
uniform float rain;
uniform float speed;
uniform float pixel;
${BEND}
${AIRLIGHT}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vAt = position.xy;
  vec3 eye = cameraPosition;
  vec3 box = kind < 0.5 ? ${vec(NEAR)} : ${vec(DEEP)};
  vec3 at;
  vec3 end;
  float bright = 1.0;

  if (kind < 1.5) {
    float fall = mix(8.0, 11.0, lot.w);
    vec3 way = vec3(1.1, -fall, 0.0);
    at.x = eye.x - box.x * 0.5 + mod(lot.x * box.x + rain * way.x - eye.x, box.x);
    at.y = mod(lot.y * box.y - rain * fall, box.y);
    float ahead = mod(lot.z * box.z - (kind < 0.5 ? gone.x : gone.y), box.z);
    at.z = eye.z - ahead;
    // As long as it falls, and the car drives into it, while the eye takes one look.
    end = at - (way + vec3(0.0, 0.0, speed)) * 0.02;
    // Where it comes into the box and leaves it nobody is to see.
    bright = smoothstep(1.2, 4.0, ahead) * smoothstep(box.z, box.z * 0.75, ahead);
  } else {
    // A splash: it stands up from where a drop has hit, and is gone.
    float beat = rain * mix(3.0, 5.0, lot.w) + lot.y * 9.0;
    float turn = floor(beat);
    float age = beat - turn;
    vec2 spot = vec2(hash(vec2(lot.x * 91.0, turn)), hash(vec2(lot.z * 83.0, turn + 7.0)));
    float ahead = mod(spot.y * 40.0 - gone.z, 40.0);
    at = vec3((spot.x - 0.5) * 18.0, 0.02, eye.z - 1.0 - ahead);
    at.y = abs(at.x) > ${(HALF_ROAD - 0.02).toFixed(2)} ? 0.17 : 0.02;
    end = at + vec3(0.0, 0.07 * (0.4 + lot.w) * sqrt(age), 0.0);
    bright = 0.28 * (1.0 - age) * smoothstep(40.0, 28.0, ahead);
  }

  vec3 middle = mix(at, end, 0.5);
  float far = distance(eye, middle);
  vec3 side = normalize(cross(end - at, eye - middle));
  // Never thinner than a pixel, for it would flicker; what it is too wide by it is too faint by.
  float real = kind > 1.5 ? 0.034 : 0.0035;
  float half_ = max(real, pixel * far * 0.6);
  vec3 place = mix(at, end, position.y) + side * position.x * half_;
  vLight = min((airlight(middle) * 2.2 + vec3(0.035, 0.04, 0.052)) * bright * min(1.0, real / half_ * 1.6), vec3(1.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  ${bentBy('place.z')}
}`;

const STREAK = /* glsl */ `
varying vec2 vAt;
varying vec3 vLight;
void main() {
  // It fades to both ends and both sides, and is round where it is short.
  float along = vAt.y * 2.0 - 1.0;
  float inside = max(1.0 - vAt.x * vAt.x - along * along, 0.0);
  gl_FragColor = vec4(vLight * inside * sqrt(inside) * 1.3, 0.0);
}`;

const SPRAY = /* glsl */ `
attribute vec4 lot;
attribute float wake;
varying vec2 vAt;
varying vec3 vLight;
varying float vHigh;
varying float vThick;
varying vec2 vLot;
uniform vec4 wakes[${WAKES}];
uniform float rain;
${BEND}
${AIRLIGHT}

void main() {
  vec4 car = wakes[int(wake)];
  float quick = smoothstep(3.0, ${PACE.top.toFixed(1)}, car.z);
  float life = mix(0.35, 0.75, lot.x);
  float age = fract(rain / life + lot.y);
  float side = lot.z < 0.5 ? -1.0 : 1.0;
  float swing = fract(lot.z * 2.0) - 0.5;
  float time = age * life;
  // The tire flings it back and up; the air holds it, so the car leaves it behind.
  vec3 at = vec3(car.x + side * (0.78 + 0.5 * age) + swing * (0.25 + 1.1 * age), 0.12 + (0.6 + 1.9 * lot.w) * time * (0.5 + quick) - 1.1 * time * time, car.y + car.z * 0.3 * time + 0.1);
  float size = (0.1 + 0.62 * age) * (0.6 + 0.6 * quick);
  vec3 toEye = normalize(cameraPosition - at);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toEye));
  vec3 place = at + (right * position.x + cross(toEye, right) * (position.y * 2.0 - 1.0)) * size;
  vAt = vec2(position.x, position.y * 2.0 - 1.0);
  vHigh = place.y;
  vLot = lot.xw;
  vThick = car.w * quick * smoothstep(0.0, 0.12, age) * (1.0 - age) * (1.0 - age);
  // The tail lights are right above it.
  float behind = max(at.z - car.y, 0.0);
  vLight = airlight(at) * 1.1 + vec3(0.09, 0.09, 0.105) + vec3(0.4, 0.04, 0.025) * exp(-behind * 1.1);
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  ${bentBy('place.z')}
}`;

const PUFF = /* glsl */ `
varying vec2 vAt;
varying vec3 vLight;
varying float vHigh;
varying float vThick;
varying vec2 vLot;
uniform sampler2D noise;
void main() {
  float round_ = max(1.0 - dot(vAt, vAt), 0.0);
  float torn = smoothstep(0.25, 0.8, texture2D(noise, vAt * 0.3 + vLot).g);
  // Where it meets the road it thins out, or its edge would be drawn there.
  float thick = round_ * round_ * mix(0.25, 1.0, torn) * vThick * smoothstep(0.0, 0.25, vHigh) * 0.55;
  gl_FragColor = vec4(vLight * thick, thick * 0.55);
}`;

/** One quad, from -1 to 1 across and 0 to 1 along, as many times as there are specks. @param {number} count @param {Record<string, { size: number, array: Float32Array }>} attributes */
function specks(count, attributes) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;

  for (const [name, { size, array }] of Object.entries(attributes)) {
    geometry.setAttribute(name, new InstancedBufferAttribute(array, size));
  }

  return geometry;
}

/** Light is added; where a speck is thick it also hides a little. */
const OVER = Object.freeze({ blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, transparent: true, depthWrite: false });

/** @param {Scene} scene @param {Materials} materials @returns {World} */
export function rainyCity(scene, materials) {
  const { storm, night, wet, textures } = materials;

  if (!storm || !night || !wet) {
    throw new Error('It has nothing to rain with');
  }

  const city = nightCity(scene, materials);
  const random = seeded(53);
  const lots = (/** @type {number} */ count) => Float32Array.from({ length: count * 4 }, random);
  const count = DROPS.near + DROPS.far + DROPS.splash;
  const kinds = Float32Array.from({ length: count }, (_, at) => (at < DROPS.near ? 0 : at < DROPS.near + DROPS.far ? 1 : 2));
  const gone = { value: new Vector3() };
  const [speed, pixel] = [{ value: 0 }, { value: 0.001 }];
  const wakes = { value: Array.from({ length: WAKES }, () => new Vector4()) };
  const shared = { ...storm, ...night, course: COURSE, rain: wet.rain };

  const drops = new Mesh(
    specks(count, { lot: { size: 4, array: lots(count) }, kind: { size: 1, array: kinds } }),
    new ShaderMaterial({ vertexShader: FALL, fragmentShader: STREAK, uniforms: { ...shared, gone, speed, pixel }, ...OVER }),
  );
  const spray = new Mesh(
    specks(WAKES * PUFFS, { lot: { size: 4, array: lots(WAKES * PUFFS) }, wake: { size: 1, array: Float32Array.from({ length: WAKES * PUFFS }, (_, at) => Math.floor(at / PUFFS)) } }),
    new ShaderMaterial({ vertexShader: SPRAY, fragmentShader: PUFF, uniforms: { ...shared, wakes, noise: { value: textures?.[0] ?? null } }, ...OVER }),
  );
  const size = new Vector2();
  drops.onBeforeRender = (renderer, _, camera) => {
    // How much of a meter a pixel is, a meter away.
    const tall = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
    pixel.value = 2 / (camera.projectionMatrix.elements[5] * tall);
  };

  for (const mesh of [drops, spray]) {
    // Where it is only its shader knows.
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  drops.renderOrder = 1;

  return {
    update(drive, braking) {
      city.update(drive, braking);
      lightHeads(storm, drive);
      const { distance, cars } = drive;
      gone.value.set(distance % NEAR[2], distance % DEEP[2], distance % 40);
      speed.value = drive.speed;

      const near = cars.map((car) => ({ car, z: distance - car.z })).filter(({ z }) => z < 14).sort((a, b) => b.z - a.z);
      wakes.value.forEach((wake, at) => {
        const other = at > 0 ? near[at - 1] : null;

        if (at === 0) {
          wake.set(drive.x, SIZES.car.long * 0.4, drive.speed, drive.up > 0 ? 0 : 1);
        } else if (other) {
          wake.set(other.car.x, other.z + SIZES[other.car.kind].long * 0.4, other.car.speed + 6, Math.max(0, Math.min(1, (70 + other.z) / 20)));
        } else {
          wake.set(0, 0, 0, 0);
        }
      });
    },
    leave(out) {
      city.leave?.(out);
      // A mirror shows what stands there; rain in it is too fine to be missed.
      drops.visible = out === null;
      spray.visible = out === null;
    },
    dispose() {
      city.dispose();

      for (const mesh of [drops, spray]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
