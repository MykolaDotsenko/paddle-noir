import { AdditiveBlending, InstancedMesh, Matrix4, MeshBasicMaterial, NormalBlending, Shape, ShapeGeometry } from 'three';

import { laneX } from './rules.js';
import { blinks } from './world.js';

/**
 * Arrows of light that a car throws on the road, in the lane it is about to go over to. Its lamps
 * are too thin to be seen from afar, and one has to see in time where it is going: so they are
 * there at every stage, all in one draw call.
 *
 * @import { Scene } from 'three'
 * @import { Drive } from './rules.js'
 */

const MOST = 12;
/** From here on it is night, and light on the road adds to what is there. */
const NIGHT = 4;
/** How many to a car, how far apart, and how wide, deep and thick each. */
const ROW = Object.freeze({ count: 3, apart: 0.86, wide: 0.92, deep: 3.8, thick: 0.4 });

/** Chevrons in a row that point to +x, lying on the road. */
function chevrons() {
  const { count, apart, wide, deep, thick } = ROW;
  const shapes = Array.from({ length: count }, (_, at) => {
    const from = (at - (count - 1) / 2) * apart - wide / 2;
    const shape = new Shape();
    shape.moveTo(from, -deep / 2);
    shape.lineTo(from + thick, -deep / 2);
    shape.lineTo(from + wide, 0);
    shape.lineTo(from + thick, deep / 2);
    shape.lineTo(from, deep / 2);
    shape.lineTo(from + wide - thick, 0);
    return shape;
  });
  return new ShapeGeometry(shapes).rotateX(-Math.PI / 2);
}

export class Arrows {
  /** @param {number} stage @param {Scene} scene */
  constructor(stage, scene) {
    const night = stage >= NIGHT;
    this.material = new MeshBasicMaterial({ color: 0xffa21a, transparent: true, opacity: night ? 1 : 0.92, depthWrite: false, blending: night ? AdditiveBlending : NormalBlending });
    this.material.color.multiplyScalar(night ? 2.2 : 1.1);
    this.mesh = new InstancedMesh(chevrons(), this.material, MOST);
    this.mesh.name = 'arrows';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // Over the wet road and its lines.
    this.mesh.renderOrder = 2;
    this.at = new Matrix4();
    scene.add(this.mesh);
  }

  /** @param {Drive} drive */
  update({ cars, distance }) {
    const { mesh, at } = this;
    mesh.count = 0;

    for (const car of cars) {
      const signal = blinks(car);

      if (signal !== 0 && car.z > distance - 10 && mesh.count < MOST) {
        const lane = car.wait > 0 ? car.lane + car.signal : car.lane;
        at.makeRotationY(signal > 0 ? 0 : Math.PI).setPosition(laneX(lane), 0.045, distance - car.z);
        mesh.setMatrixAt(mesh.count, at);
        mesh.count += 1;
      }
    }

    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.material.dispose();
  }
}
