import { AdditiveBlending, BufferAttribute, Color, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Path, Quaternion, Shape, Vector3 } from 'three';

import { laneX } from './rules.js';

/**
 * What lies on the road to be driven over: nitro, shields and clocks, each a sign in a ring that
 * turns over the lane, tokens, oil that had better be avoided, and the jumps, arrows of light that
 * rise off the road. With them come the shield about the player's car, and the arrow over the car
 * that is chased. One draw call to a kind, and none for what is out of sight.
 *
 * @import { Scene } from 'three'
 * @import { Drive, ItemKind } from './rules.js'
 */

/** @type {readonly ItemKind[]} */
const KINDS = Object.freeze(['nitro', 'shield', 'time', 'jump', 'token', 'oil']);
const COLORS = Object.freeze({ nitro: 0x2fd8ff, shield: 0x4dff8f, time: 0xffd24a, jump: 0xd06bff, token: 0xffb81c, oil: 0xff3a2a });
/** Of a kind there are no more than this in sight. */
const MOST = Object.freeze({ nitro: 8, shield: 4, time: 4, jump: 6, token: 40, oil: 8 });
const NIGHT = 4;
const SEEN = 225;
const HIGH = 1.3;
const LOW = 0.85;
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

/** A token of the arcade: a disc with a star let in. */
function token() {
  const disc = new Shape();
  disc.absarc(0, 0, 0.42, 0, Math.PI * 2, false);
  const star = new Path();
  Array.from({ length: 10 }, (_, at) => {
    const [far, angle] = [at % 2 ? 0.1 : 0.25, Math.PI / 2 + (at * Math.PI) / 5];
    return at === 0 ? star.moveTo(Math.cos(angle) * far, Math.sin(angle) * far) : star.lineTo(Math.cos(angle) * far, Math.sin(angle) * far);
  });
  star.closePath();
  disc.holes.push(star);
  return solid([disc], 0.1);
}

/** A puddle nobody wants to be in: rings that glow red on the road, as black alone is not seen at night. */
const oil = () => solid([ring(1.35, 1.16), ring(0.85, 0.7), outline([[-0.09, 0.42], [0.09, 0.42], [0.05, -0.12], [-0.05, -0.12]]), outline([[-0.07, -0.24], [0.07, -0.24], [0.07, -0.4], [-0.07, -0.4]])], 0.03).rotateX(-Math.PI / 2).translate(0, 0.05, 0);

/** Down at the one that is chased. */
const mark = () => solid([outline([[-0.62, 1.1], [0.62, 1.1], [0.62, 0.62], [1.1, 0.62], [0, -0.35], [-1.1, 0.62], [-0.62, 0.62]])], 0.22);

/** Arrows forward, one after another and each higher than the last: as light they are no wall to the traffic. */
function jump() {
  const arrows = [0, 1, 2, 3].map((at) => {
    const foot = at * 1.15 - 2.3;
    return outline([[-1.35, foot], [-1.35, foot + 0.5], [0, foot + 1.15], [1.35, foot + 0.5], [1.35, foot], [0, foot + 0.65]]);
  });
  // Drawn upright, then laid down so that up is ahead, on a slope.
  return solid(arrows, 0.06).rotateX(-Math.PI / 2 + 0.16).translate(0, 0.45, 0);
}

const MADE = Object.freeze({
  nitro: () => solid(SIGNS.nitro(), 0.2), shield: () => solid(SIGNS.shield(), 0.2), time: () => solid(SIGNS.time(), 0.2), jump, token, oil,
});

export class Items {
  /** @param {number} stage @param {Scene} scene */
  constructor(stage, scene) {
    const bright = stage >= NIGHT ? 3 : 1.1;
    this.whole = new Group();
    this.whole.name = 'items';
    this.material = new MeshBasicMaterial({ vertexColors: true });
    this.rows = KINDS.map((kind) => {
      const mesh = new InstancedMesh(MADE[kind](), this.material, MOST[kind]);
      const color = new Color(COLORS[kind]).multiplyScalar(bright);

      for (let at = 0; at < MOST[kind]; at += 1) {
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
    this.marked = new MeshBasicMaterial({ vertexColors: true, color: new Color(COLORS.oil).multiplyScalar(bright) });
    this.mark = new Mesh(mark(), this.marked);
    this.whole.add(this.mark);
    this.whole.visible = false;
    scene.add(this.whole);
    this.at = new Matrix4();
    this.place = new Vector3();
    this.turned = new Quaternion();
    this.size = new Vector3(1, 1, 1);
    this.up = new Vector3(0, 1, 0);
  }

  /** @param {Drive} drive */
  update({ items, distance, shield, x, up, cars }) {
    // They turn and float by how far the street has come: a street that stands still, stands still.
    const turn = distance * 0.09;

    for (const { kind, mesh } of this.rows) {
      mesh.count = 0;

      for (const { kind: one, lane, z } of items) {
        if (one === kind && z - distance < SEEN && mesh.count < MOST[kind]) {
          const flat = kind === 'jump' || kind === 'oil';
          this.place.set(laneX(lane), flat ? 0 : (kind === 'token' ? LOW : HIGH) + 0.12 * Math.sin(turn * 1.7 + z), distance - z);
          this.turned.setFromAxisAngle(this.up, flat ? 0 : Math.sin(turn + z * 0.2) * 0.75);
          mesh.setMatrixAt(mesh.count, this.at.compose(this.place, this.turned, this.size));
          mesh.count += 1;
        }
      }

      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }

    this.shield.visible = shield;
    const chased = cars.find(({ rival }) => rival);
    this.mark.visible = chased !== undefined && chased.z - distance < SEEN;

    if (chased) {
      // The farther away, the larger, so that it is always easy to find.
      const far = Math.max(0, chased.z - distance);
      this.mark.scale.setScalar(0.62 + far * 0.011);
      this.mark.position.set(chased.x, (chased.kind === 'van' ? 2.9 : 2.1) + far * 0.02 + 0.2 * Math.abs(Math.sin(distance * 0.06)), distance - chased.z);
    }

    this.whole.visible = shield || this.mark.visible || this.rows.some(({ mesh }) => mesh.visible);
    this.shield.position.set(x, 0.62 + up, 0);
    this.shield.rotation.z = Math.sin(distance * 0.05) * 0.3;
  }

  dispose() {
    this.rows.forEach(({ mesh }) => {
      mesh.geometry.dispose();
      mesh.dispose();
    });
    this.ball.dispose();
    this.mark.geometry.dispose();
    [this.material, this.marked, this.glass, this.net].forEach((material) => material.dispose());
  }
}
