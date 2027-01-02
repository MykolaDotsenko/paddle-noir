import { Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, Shape, ShapeGeometry, BoxGeometry } from 'three';

import { bendsBetween } from './course.js';
import { ROAD } from './rules.js';
import { glue } from './shapes.js';

/**
 * Lit arrows along the outside of a bend, one after another, that tell from afar which way it goes.
 *
 * @import { Scene } from 'three'
 * @import { Drive } from './rules.js'
 */

const MOST = 24;
/** From here on it is night, and they shine. */
const NIGHT = 4;
/** At the edge of the pavement, the lamps behind them. */
const ASIDE = (ROAD.lanes * ROAD.laneWidth) / 2 + 1.15;
/** Where in a block of 100 meters there is room: between the lamps, clear of the gates and the crossing. */
const SPOTS = Object.freeze([2, 14, 27, 39, 52, 76]);
/** The first stands a little before the bend. */
const EARLY = 16;
const SEEN = Object.freeze({ behind: 14, ahead: 190 });
const [LIT, DARK] = [0x38e0ff, 0x070b10];

/** A board on two legs, with an arrow to the right on it. */
function board() {
  const arrow = new Shape();
  [[-0.5, -0.52], [0, -0.52], [0.52, 0], [0, 0.52], [-0.5, 0.52], [0.02, 0]].forEach(([x, y], at) => (at === 0 ? arrow.moveTo(x, y) : arrow.lineTo(x, y)));
  return glue([
    { geometry: new ShapeGeometry(arrow), at: [0, 1.25, 0.05], color: LIT },
    { geometry: new BoxGeometry(1.44, 1.36, 0.06), at: [0, 1.25, 0], color: DARK },
    ...[-0.5, 0.5].map((x) => ({ geometry: new BoxGeometry(0.07, 0.6, 0.06), at: /** @type {const} */ ([x, 0.3, 0]), color: DARK })),
  ]);
}

/** @param {number} distance @returns {{ z: number, way: number }[]} those in sight, `z` along the street */
export function chevronsAt(distance) {
  const [from, to] = [distance - SEEN.behind, distance + SEEN.ahead];
  return bendsBetween(from, to + EARLY).flatMap((bend) => {
    const found = [];

    for (let block = Math.floor((bend.from - EARLY) / 100); block * 100 < bend.to; block += 1) {
      for (const spot of SPOTS) {
        const z = block * 100 + spot;

        // Not where it runs out: there is nothing left to be told.
        if (z >= bend.from - EARLY && z < bend.to - 20 && z > from && z < to) {
          found.push({ z, way: bend.way });
        }
      }
    }
    return found;
  });
}

export class Chevrons {
  /** @param {number} stage @param {Scene} scene */
  constructor(stage, scene) {
    // Mirrored for the other way, they are seen from behind.
    this.material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
    this.mesh = new InstancedMesh(board(), this.material, MOST);
    this.mesh.name = 'chevrons';
    this.mesh.frustumCulled = false;
    this.bright = stage >= NIGHT ? 3.2 : 1.1;
    this.color = new Color();
    this.at = new Matrix4();
    scene.add(this.mesh);
  }

  /** @param {Drive} drive */
  update({ distance }) {
    const { mesh, at, color, bright } = this;
    mesh.count = 0;

    for (const { z, way } of chevronsAt(distance).slice(0, MOST)) {
      // The light runs along them, the way one goes.
      const wave = 0.5 + 0.5 * Math.cos((z - distance * 1.25) / 11);
      at.makeScale(way, 1, 1).setPosition(-way * ASIDE, 0.15, distance - z);
      mesh.setMatrixAt(mesh.count, at);
      mesh.setColorAt(mesh.count, color.setScalar(bright * (0.55 + 0.45 * wave)));
      mesh.count += 1;
    }

    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;

    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.material.dispose();
  }
}
