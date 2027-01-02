import { AdditiveBlending, BoxGeometry, Color, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3 } from 'three';

import { SLEW, yawOf } from './slide.js';

/**
 * What flies off the rear wheels of a car that slides, and the glow it throws on the road. Their
 * color tells how much the drift is worth by now: pale, then blue, gold and violet.
 *
 * @import { Scene } from 'three'
 * @import { Drive } from './rules.js'
 *
 * @typedef {{ x: number, y: number, z: number, across: number, rise: number, along: number, left: number, tier: number }} Spark `z` and `along` as on the street, ahead being positive
 */

const MOST = 72;
/** By tier. */
export const HEAT = Object.freeze([0xffe3b0, 0x3aa8ff, 0xffa21a, 0xc25cff]);
/** From here on it is night, and they shine. */
const NIGHT = 4;
/** Where the rear wheels are. */
const WHEEL = Object.freeze({ x: 0.86, z: 1.5 });
/** Sparks a second off both wheels at each tier, and how many go up at once when it pays. */
const MANY = Object.freeze([26, 48, 70, 95]);
const BURST = 20;
const LIVES = 0.42;
const FALL = 15;

/** A disc of light that fades out toward the rim. */
function disc() {
  const geometry = new RingGeometry(0, 1, 24, 6);
  const { position } = geometry.attributes;
  const colors = Array.from({ length: position.count }, (_, at) => Array(3).fill((1 - Math.min(1, Math.hypot(position.getX(at), position.getY(at)))) ** 2)).flat();
  return geometry.setAttribute('color', new Float32BufferAttribute(colors, 3)).rotateX(-Math.PI / 2);
}

export class Sparks {
  /** @param {number} stage @param {Scene} scene @param {() => number} [random] */
  constructor(stage, scene, random = Math.random) {
    const night = stage >= NIGHT;
    this.random = random;
    this.material = new MeshBasicMaterial();
    this.light = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending });
    this.mesh = new InstancedMesh(new BoxGeometry(0.035, 0.035, 1), this.material, MOST);
    this.glow = new Mesh(disc(), this.light);
    this.mesh.name = 'sparks';
    this.mesh.frustumCulled = false;
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 2;
    this.mesh.visible = false;
    this.glow.visible = false;
    this.colors = HEAT.map((hex) => new Color(hex).multiplyScalar(night ? 7 : 1.2));
    this.glows = HEAT.map((hex) => new Color(hex).multiplyScalar(night ? 0.9 : 0.7));
    /** @type {Spark[]} */
    this.all = [];
    this.owed = 0;
    this.tier = 0;
    this.at = new Matrix4();
    this.place = new Vector3();
    this.way = new Vector3();
    this.ahead = new Vector3(0, 0, 1);
    this.turned = new Quaternion();
    this.size = new Vector3(1, 1, 1);
    scene.add(this.mesh, this.glow);
  }

  /** @param {Drive} drive @param {number} side @param {number} tier @param {number} [hard] */
  throw({ x, distance, speed, slew }, side, tier, hard = 1) {
    if (this.all.length >= MOST) {
      return;
    }

    const { random } = this;
    const yaw = slew * SLEW;
    const [right, back] = [side * WHEEL.x, WHEEL.z];
    // Out of the bend, up, and slower than the car, so that they stay behind.
    this.all.push({
      x: x + right * Math.cos(yaw) - back * Math.sin(yaw), y: 0.1, z: distance - back * Math.cos(yaw) - right * Math.sin(yaw),
      across: (-Math.sign(slew) * (2 + 5 * random()) + (random() - 0.5) * 3) * hard, rise: (1.2 + 3.6 * random()) * hard, along: speed * (0.55 + 0.3 * random()), left: LIVES * (0.5 + 0.5 * random()), tier,
    });
  }

  /** @param {Drive} drive @param {number} seconds since the last time */
  update(drive, seconds) {
    const { slide, slew } = drive;

    if (slide.way !== 0) {
      this.owed += MANY[slide.tier] * Math.min(0.1, seconds);

      for (; this.owed >= 1; this.owed -= 1) {
        this.throw(drive, this.random() < 0.5 ? -1 : 1, slide.tier);
      }
      this.tier = slide.tier;
    } else if (this.tier > 0 && drive.burst > 0) {
      for (let one = 0; one < BURST; one += 1) {
        this.throw(drive, one % 2 === 0 ? -1 : 1, this.tier, 1.6);
      }
      this.tier = 0;
    } else {
      this.tier = 0;
    }

    this.all.forEach((spark) => {
      spark.left -= seconds;
      spark.x += spark.across * seconds;
      spark.y += spark.rise * seconds;
      spark.z += spark.along * seconds;
      spark.rise = spark.y < 0.03 ? Math.abs(spark.rise) * 0.4 : spark.rise - FALL * seconds;
      spark.y = Math.max(0.03, spark.y);
    });
    this.all = this.all.filter(({ left }) => left > 0);
    this.draw(drive);

    const { glow } = this;
    glow.visible = slide.way !== 0;

    if (glow.visible) {
      const yaw = yawOf(drive);
      const much = Math.min(1, Math.abs(slew) * 1.4) * (slide.tier === 0 ? 0.4 : 1);
      glow.position.set(drive.x - 1.1 * Math.sin(yaw), 0.05, 1.1 * Math.cos(yaw));
      glow.rotation.y = -yaw;
      glow.scale.set(2, 1, 2.9);
      this.light.color.copy(this.glows[slide.tier]).multiplyScalar(much);
    }
  }

  /** @param {Drive} drive */
  draw({ distance, speed }) {
    const { mesh, all } = this;
    mesh.count = all.length;
    mesh.visible = all.length > 0;

    all.forEach(({ x, y, z, across, rise, along, left, tier }, at) => {
      // As long as the way it goes past the eye in a moment.
      this.way.set(across, rise, speed - along);
      const fast = Math.max(0.1, this.way.length());
      this.turned.setFromUnitVectors(this.ahead, this.way.divideScalar(fast));
      const thin = Math.min(1, (left / LIVES) * 2.2);
      mesh.setMatrixAt(at, this.at.compose(this.place.set(x, y, distance - z), this.turned, this.size.set(thin, thin, 0.05 + fast * 0.022)));
      mesh.setColorAt(at, this.colors[tier]);
    });

    if (mesh.visible) {
      mesh.instanceMatrix.needsUpdate = true;

      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose() {
    [this.mesh, this.glow].forEach(({ geometry }) => geometry.dispose());
    this.mesh.dispose();
    this.material.dispose();
    this.light.dispose();
  }
}
