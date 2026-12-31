import { AdditiveBlending, BufferAttribute, Color, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Path, Quaternion, Shape, Vector3 } from 'three';

import { laneX } from './rules.js';

/**
 * What lies on the road to be driven over: nitro, shields and clocks, each a sign in a ring that
 * turns over the lane, and the jumps, arrows of light that rise off the road. With them comes the
 * shield about the player's car. One draw call to a kind, and none for what is out of sight.
 *
 * @import { Scene } from 'three'
 * @import { Drive, ItemKind } from './rules.js'
 */

/** @type {readonly ItemKind[]} */
const KINDS = Object.freeze(['nitro', 'shield', 'time', 'jump']);
const COLORS = Object.freeze({ nitro: 0x2fd8ff, shield: 0x4dff8f, time: 0xffd24a, jump: 0xd06bff });
/** Of a kind there are no more than this in two legs. */
const MOST = 6;
const NIGHT = 4;
const SEEN = 225;
const HIGH = 1.3;
const FAINT = Object.freeze({ glass: 0.03, net: 0.08 });

/** @param {readonly (readonly [number, number])[]} points @returns {Shape} */
function outline(points) {
  const shape = new Shape();
  points.forEach(([x, y], at) => (at === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
}

/** @param {number} outer @param {number} inner @returns {Shape} */
function ring(outer, inner) {
  const shape = new Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  shape.holes.push(new Path().absarc(0, 0, inner, 0, Math.PI * 2, true));
  return shape;
}

const SIGNS = Object.freeze({
  nitro: () => [ring(0.95, 0.82), outline([[0.2, 0.68], [-0.42, -0.1], [-0.04, -0.1], [-0.2, -0.68], [0.42, 0.12], [0.04, 0.12]])],
  shield: () => [ring(0.95, 0.82), outline([[0, 0.6], [0.48, 0.42], [0.44, -0.12], [0, -0.62], [-0.44, -0.12], [-0.48, 0.42]])],
  time: () => [ring(0.95, 0.82), outline([[-0.08, 0.6], [0.08, 0.6], [0.08, 0.06], [0.46, -0.2], [0.38, -0.34], [-0.08, -0.06]])],
});

/** A solid sign: its faces shine, its edges less. @param {Shape[]} shapes @param {number} deep */
function solid(shapes, deep) {
  const geometry = new ExtrudeGeometry(shapes, { depth: deep, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -deep / 2);
  const { normal } = geometry.attributes;
  const shades = new Float32Array(normal.count * 3);

  for (let at = 0; at < normal.count; at += 1) {
    shades.fill(Math.abs(normal.getZ(at)) > 0.9 ? 1 : 0.38, at * 3, at * 3 + 3);
  }

  geometry.setAttribute('color', new BufferAttribute(shades, 3));
  return geometry;
}

/** Arrows forward, one after another and each higher than the last: as light they are no wall to the traffic. */
function jump() {
  const arrows = [0, 1, 2, 3].map((at) => {
    const foot = at * 1.15 - 2.3;
    return outline([[-1.35, foot], [-1.35, foot + 0.5], [0, foot + 1.15], [1.35, foot + 0.5], [1.35, foot], [0, foot + 0.65]]);
  });
  // Drawn upright, then laid down so that up is ahead, on a slope.
  return solid(arrows, 0.06).rotateX(-Math.PI / 2 + 0.16).translate(0, 0.45, 0);
}

export class Items {
  /** @param {number} stage @param {Scene} scene */
  constructor(stage, scene) {
    const bright = stage >= NIGHT ? 3 : 1.1;
    this.whole = new Group();
    this.whole.name = 'items';
    this.material = new MeshBasicMaterial({ vertexColors: true });
    this.rows = KINDS.map((kind) => {
      const mesh = new InstancedMesh(kind === 'jump' ? jump() : solid(SIGNS[kind](), 0.2), this.material, MOST);
      const color = new Color(COLORS[kind]).multiplyScalar(bright);

      for (let at = 0; at < MOST; at += 1) {
        mesh.setColorAt(at, color);
      }

      mesh.frustumCulled = false;
      mesh.visible = false;
      this.whole.add(mesh);
      return { kind, mesh };
    });

    const light = { color: COLORS.shield, transparent: true, depthWrite: false, blending: AdditiveBlending };
    this.glass = new MeshBasicMaterial({ ...light, opacity: FAINT.glass });
    this.net = new MeshBasicMaterial({ ...light, opacity: FAINT.net, wireframe: true });
    this.ball = new IcosahedronGeometry(1, 2);
    this.shield = new Group();
    this.shield.add(new Mesh(this.ball, this.glass), new Mesh(this.ball, this.net));
    this.shield.scale.set(1.45, 1.05, 2.75);
    this.shield.visible = false;
    this.whole.add(this.shield);
    this.whole.visible = false;
    scene.add(this.whole);
    this.at = new Matrix4();
    this.place = new Vector3();
    this.turned = new Quaternion();
    this.size = new Vector3(1, 1, 1);
    this.up = new Vector3(0, 1, 0);
  }

  /** @param {Drive} drive */
  update({ items, distance, shield, x, up }) {
    // They turn and float by how far the street has come: a street that stands still, stands still.
    const turn = distance * 0.09;

    for (const { kind, mesh } of this.rows) {
      mesh.count = 0;

      for (const { kind: one, lane, z } of items) {
        if (one === kind && z - distance < SEEN && mesh.count < MOST) {
          const flat = kind === 'jump';
          this.place.set(laneX(lane), flat ? 0 : HIGH + 0.12 * Math.sin(turn * 1.7 + z), distance - z);
          this.turned.setFromAxisAngle(this.up, flat ? 0 : Math.sin(turn + z) * 0.75);
          mesh.setMatrixAt(mesh.count, this.at.compose(this.place, this.turned, this.size));
          mesh.count += 1;
        }
      }

      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }

    this.shield.visible = shield;
    this.whole.visible = shield || this.rows.some(({ mesh }) => mesh.visible);
    this.shield.position.set(x, 0.62 + up, 0);
    this.shield.rotation.z = Math.sin(distance * 0.05) * 0.3;
  }

  dispose() {
    this.rows.forEach(({ mesh }) => {
      mesh.geometry.dispose();
      mesh.dispose();
    });
    this.ball.dispose();
    [this.material, this.glass, this.net].forEach((material) => material.dispose());
  }
}
