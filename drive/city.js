import { BoxGeometry, BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';

import { BLOCK, BLOCKS, PART_KINDS, planCity } from './city-plan.js';
import { TRAFFIC } from './materials.js';
import { laneX } from './rules.js';
import * as shapes from './shapes.js';
import { cellName, layOut, SHEET } from './signs.js';
import { carParts, reaches } from './world.js';

/**
 * Stage 1 of the world: the planned city. Whatever is alike is drawn at once, through one
 * InstancedMesh to a kind of part, so a street of thousands of parts takes a few dozen calls.
 *
 * Only the blocks in sight are in the meshes. When the player passes into the next block the
 * farthest comes in and the one behind goes out: the lists are put together ready-made, block by
 * block, so it costs no more than copying them.
 *
 * @import { Material, Scene } from 'three'
 * @import { Block, Part, PartKind, Sign } from './city-plan.js'
 * @import { CityMaterials, Materials } from './materials.js'
 * @import { CarKind, Drive } from './rules.js'
 * @import { CarRole, World } from './world.js'
 *
 * @typedef {{ matrices: Float32Array, colors: Float32Array, count: number }} Row the parts of one kind in one block
 */

/** From behind the camera to where the haze closes: never more than this many blocks. */
const SEEN = 4;
/** @type {Partial<Record<PartKind, () => BufferGeometry>>} */
const MADE = { landing: shapes.landing, flight: shapes.flight, cooler: shapes.cooler, tank: shapes.tank, antenna: shapes.antenna, lamp: shapes.lamp, signal: shapes.signal, awning: shapes.awning, wire: shapes.wire, bridge: shapes.bridge };
const UP = new Vector3(0, 1, 0);

/** @param {Part[]} parts @returns {Row} */
export function rowOf(parts) {
  const row = { matrices: new Float32Array(parts.length * 16), colors: new Float32Array(parts.length * 3), count: parts.length };
  const [matrix, at, turned, size, shade] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Color()];

  parts.forEach((part, number) => {
    matrix.compose(at.set(...part.at), turned.setFromAxisAngle(UP, part.turn), size.set(...part.size)).toArray(row.matrices, number * 16);
    shade.set(part.color).toArray(row.colors, number * 3);
  });

  return row;
}

/** The words of a block, glued into one geometry. @param {Sign[]} signs @param {ReturnType<typeof layOut>} cells @returns {BufferGeometry} */
export function signsOf(signs, cells) {
  const [positions, normals, places] = [new Float32Array(signs.length * 12), new Float32Array(signs.length * 12), new Float32Array(signs.length * 8)];
  /** @type {number[]} */
  const index = [];
  const [right, corner] = [new Vector3(), new Vector3()];

  signs.forEach((sign, number) => {
    const cell = cells.get(cellName(sign.word, sign.upright));

    if (!cell) {
      throw new Error(`No sign says ${sign.word}`);
    }

    right.set(...sign.right);
    const out = corner.copy(right).cross(UP).toArray();

    [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(([x, y], at) => {
      const vertex = number * 4 + at;
      corner.set(...sign.at).addScaledVector(right, x * sign.wide).addScaledVector(UP, y * sign.tall).toArray(positions, vertex * 3);
      normals.set(out, vertex * 3);
      places.set([(cell.x + (x + 0.5) * cell.wide) / SHEET.wide, 1 - (cell.y + (0.5 - y) * cell.tall) / SHEET.tall], vertex * 2);
    });

    index.push(...[0, 1, 2, 0, 2, 3].map((at) => number * 4 + at));
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(places, 2));
  geometry.setIndex(index);
  return geometry;
}

/** @param {number} number any block along the street @returns {number} which of the ring it is */
const inRing = (number) => ((number % BLOCKS) + BLOCKS) % BLOCKS;

/** One kind of part, over all the blocks in sight. */
class Rows {
  /** @param {Row[]} rows by block @param {BufferGeometry} geometry @param {Material} material */
  constructor(rows, geometry, material) {
    this.rows = rows;
    const most = Math.max(...rows.map((_, first) => Array.from({ length: SEEN }, (__, at) => rows[inRing(first + at)].count).reduce((sum, count) => sum + count)));
    this.mesh = new InstancedMesh(geometry, material, most);
    this.mesh.setColorAt(0, new Color());
    // It is as long as the street: there is nothing to gain from asking whether it is in view.
    this.mesh.frustumCulled = false;
  }

  /** @param {number} first the block nearest the camera */
  fill(first) {
    const { mesh, rows } = this;
    const matrices = /** @type {Float32Array} */ (mesh.instanceMatrix.array);
    const colors = /** @type {BufferAttribute} */ (mesh.instanceColor);
    let count = 0;

    for (let at = 0; at < SEEN; at += 1) {
      const row = rows[inRing(first + at)];
      matrices.set(row.matrices, count * 16);
      /** @type {Float32Array} */ (colors.array).set(row.colors, count * 3);

      for (let part = count; part < count + row.count; part += 1) {
        matrices[part * 16 + 14] -= at * BLOCK;
      }

      count += row.count;
    }

    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    colors.needsUpdate = true;
  }
}

/** Every car on the street, the player's among them, in one call to a material. */
class Cars {
  /** @param {BufferGeometry} box @param {CityMaterials} city @param {number} most */
  constructor(box, city, most) {
    this.shapes = { car: carParts('car'), van: carParts('van') };
    /** @type {Record<CarRole, InstancedMesh>} */
    this.meshes = {
      paint: new InstancedMesh(box, city.carPaint, most * 4),
      glass: new InstancedMesh(box, city.carGlass, most * 4),
      dark: new InstancedMesh(box, city.carDark, most * 4),
      brake: new InstancedMesh(box, city.carLamp, most * 4),
      lamp: new InstancedMesh(box, city.carLamp, most * 4),
    };
    this.colors = { glass: new Color(0x1d2733), dark: new Color(0x17181b), brake: new Color(0x8f1512), lit: new Color(0xff3b2a), lamp: new Color(0xf4eeda) };
    this.paints = TRAFFIC.map((color) => new Color(color));
    this.own = new Color(0xe23b2e);
    this.whole = new Matrix4();
    this.part = new Matrix4();
    this.at = new Vector3();
    this.turned = new Quaternion();
    this.size = new Vector3();

    for (const mesh of Object.values(this.meshes)) {
      mesh.frustumCulled = false;
    }
  }

  begin() {
    for (const mesh of Object.values(this.meshes)) {
      mesh.count = 0;
    }
  }

  /** @param {CarKind} kind @param {number} x @param {number} z @param {number} turn @param {Color} paint @param {boolean} braking */
  add(kind, x, z, turn, paint, braking) {
    this.whole.compose(this.at.set(x, 0, z), this.turned.setFromAxisAngle(UP, turn), this.size.set(1, 1, 1));
    this.turned.identity();

    for (const { role, size, at } of this.shapes[kind]) {
      const mesh = this.meshes[role];
      this.part.compose(this.at.set(...at), this.turned, this.size.set(...size)).premultiply(this.whole);
      mesh.setMatrixAt(mesh.count, this.part);
      mesh.setColorAt(mesh.count, role === 'paint' ? paint : role === 'brake' && braking ? this.colors.lit : this.colors[role]);
      mesh.count += 1;
    }
  }

  end() {
    for (const mesh of Object.values(this.meshes)) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;

      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}

/**
 * @param {Scene} scene
 * @param {Materials} materials
 * @returns {World}
 */
export function city(scene, { city: wear, ground }) {
  if (!wear) {
    throw new Error('The city has nothing to be made of');
  }

  const plan = planCity();
  const box = new BoxGeometry(1, 1, 1);
  const rows = PART_KINDS.map((kind) => new Rows(plan.map(({ parts }) => rowOf(parts[kind])), MADE[kind]?.() ?? box, wear[kind]));
  const cells = layOut();
  const boards = plan.map(({ signs }) => new Mesh(signsOf(signs, cells), wear.signs));
  const cars = new Cars(box, wear, 16);
  const base = new Mesh(box, ground);
  base.scale.set(260, 0.2, SEEN * BLOCK);
  base.position.set(0, -0.35, -100);
  scene.add(base, ...rows.map(({ mesh }) => mesh), ...boards, ...Object.values(cars.meshes));
  let first = NaN;

  return {
    update(drive, braking) {
      const now = Math.floor((drive.distance - reaches.behind) / BLOCK);

      if (now !== first) {
        first = now;
        rows.forEach((row) => row.fill(first));
        boards.forEach((board) => {
          board.visible = false;
        });
      }

      const start = drive.distance - first * BLOCK;

      for (const { mesh } of rows) {
        mesh.position.z = start;
      }

      for (let at = 0; at < SEEN; at += 1) {
        const board = boards[inRing(first + at)];
        board.visible = true;
        board.position.z = start - at * BLOCK;
      }

      cars.begin();
      cars.add('car', drive.x, 0, -Math.atan2(drive.drift, Math.max(9, drive.speed)) * 0.8, cars.own, braking);

      for (const { kind, paint, lane, z } of drive.cars) {
        if (drive.distance - z < reaches.behind && z - drive.distance < reaches.ahead) {
          cars.add(kind, laneX(lane), drive.distance - z, 0, cars.paints[paint], false);
        }
      }

      cars.end();
    },
    dispose() {
      for (const { mesh } of rows) {
        mesh.geometry.dispose();
        mesh.dispose();
      }

      boards.forEach((board) => board.geometry.dispose());
      Object.values(cars.meshes).forEach((mesh) => mesh.dispose());
      box.dispose();
    },
  };
}
