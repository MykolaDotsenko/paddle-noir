import { BoxGeometry, BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';

import { Cars } from './cars.js';
import { BLOCK, BLOCKS, PART_KINDS, planCity } from './city-plan.js';
import { lampsAlong, lampsFrom } from './lamps.js';
import * as shapes from './shapes.js';
import { cellName, layOut, SHEET } from './signs.js';
import { reaches } from './world.js';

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
 * @import { World } from './world.js'
 *
 * @typedef {{ matrices: Float32Array, colors: Float32Array, count: number }} Row the parts of one kind in one block
 */

/** From behind the camera to where the haze closes: never more than this many blocks. */
const SEEN = 4;
/** @type {Partial<Record<PartKind, () => BufferGeometry>>} */
const MADE = { landing: shapes.landing, flight: shapes.flight, cooler: shapes.cooler, tank: shapes.tank, antenna: shapes.antenna, lamp: shapes.lamp, signal: shapes.signal, awning: shapes.awning, wire: shapes.wire, bridge: shapes.bridge };
/** What throws no shadow worth its price: it lies flat, or it is part of a wall that throws one. @type {ReadonlySet<PartKind>} */
const SHADOWLESS = new Set(/** @type {PartKind[]} */ (['glass', 'shop', 'sash', 'road', 'walk', 'line']));
/** At night the light comes from the lamps, so only what stands about under them throws a shadow. @type {ReadonlySet<PartKind>} */
const UNDER_LAMPS = new Set(/** @type {PartKind[]} */ (['signal', 'bridge', 'awning', 'landing']));
/** What is left out of a view, by kind. @type {Record<'road' | 'car', ReadonlySet<PartKind>>} */
const LEFT_OUT = {
  // What is up on the roofs is too small there to be told from a wave.
  road: new Set(/** @type {PartKind[]} */ (['road', 'line', 'antenna', 'cooler', 'tank', 'sash'])),
  car: new Set(/** @type {PartKind[]} */ (['line', 'wire', 'antenna', 'cooler', 'flight', 'landing', 'tank', 'sash'])),
};
/** Of these some are as long as a house is wide, and get joints to follow a bend; of the last all are. */
const LONG = 5;
const SPLIT = new Set(/** @type {PartKind[]} */ (['trim', 'glass', 'line']));
const JOINTS = /** @type {Partial<Record<PartKind, number>>} */ (Object.freeze({ trim: 3, glass: 3, shop: 2, brick: 4, plaster: 4, panel: 4, office: 3, road: 14, walk: 14, line: 12 }));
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
  /** @param {Row[]} rows by block @param {BufferGeometry} geometry @param {Material} material @param {boolean} shadows whether it throws them @param {PartKind} kind */
  constructor(rows, geometry, material, shadows, kind) {
    this.rows = rows;
    this.kind = kind;
    const most = Math.max(...rows.map((_, first) => Array.from({ length: SEEN }, (__, at) => rows[inRing(first + at)].count).reduce((sum, count) => sum + count)));
    this.mesh = new InstancedMesh(geometry, material, most);
    this.mesh.setColorAt(0, new Color());
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = true;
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

/** Stage 1: windows are panes on the wall. @param {Scene} scene @param {Materials} materials @returns {World} */
export const city = (scene, materials) => build(scene, materials, PART_KINDS);

/** Windows with a depth bring their own bars. */
const DEEP = PART_KINDS.filter((kind) => kind !== 'sash');

/** Stage 2: windows have a depth, which their glass shows, with their bars in it and not before it. @param {Scene} scene @param {Materials} materials @returns {World} */
export const deepCity = (scene, materials) => build(scene, materials, DEEP);

/** Stage 4: the lamps are on. @param {Scene} scene @param {Materials} materials @returns {World} */
export const nightCity = (scene, materials) => build(scene, materials, DEEP, (kind) => UNDER_LAMPS.has(kind));

/**
 * @param {Scene} scene
 * @param {Materials} materials
 * @param {readonly PartKind[]} kinds what of the plan to put up
 * @param {(kind: PartKind) => boolean} [shadowed] which of them throw shadows
 * @returns {World}
 */
function build(scene, { city: wear, ground, along, night }, kinds, shadowed = (kind) => !SHADOWLESS.has(kind)) {
  if (!wear) {
    throw new Error('The city has nothing to be made of');
  }

  const plan = planCity();
  const box = new BoxGeometry(1, 1, 1);
  /** @param {PartKind} kind @param {BufferGeometry} geometry @param {(part: Part) => boolean} [which] */
  const row = (kind, geometry, which = () => true) => new Rows(plan.map(({ parts }) => rowOf(parts[kind].filter(which))), geometry, wear[kind], shadowed(kind), kind);
  const jointed = (/** @type {PartKind} */ kind) => new BoxGeometry(1, 1, 1, 1, 1, JOINTS[kind]);
  const rows = kinds.flatMap((kind) => (SPLIT.has(kind)
    ? [row(kind, box, ({ size }) => size[2] <= LONG), row(kind, jointed(kind), ({ size }) => size[2] > LONG)]
    : [row(kind, MADE[kind]?.() ?? (JOINTS[kind] ? jointed(kind) : box))]));
  const cells = layOut();
  const boards = plan.map(({ signs }) => new Mesh(signsOf(signs, cells), wear.signs));
  const cars = new Cars(wear);
  const ties = new BoxGeometry(1, 1, 1, 1, 1, 24);
  const base = new Mesh(ties, ground);
  base.scale.set(260, 0.2, SEEN * BLOCK);
  base.position.set(0, -0.35, -100);
  scene.add(base, ...rows.map(({ mesh }) => mesh), ...boards, ...cars.drawn);
  let first = NaN;

  return {
    update(drive, braking) {
      const now = Math.floor((drive.distance - reaches.behind) / BLOCK);

      if (now !== first) {
        first = now;
        rows.forEach((row) => row.fill(first));

        if (along) {
          along.value = inRing(first) * BLOCK;
        }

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

      if (night) {
        night.lampsFrom.value = lampsFrom(drive.distance);
        // What a real light gives the shader leaves out.
        lampsAlong(drive.distance).forEach((lamp, slot) => night.lamps.value[slot].set(lamp?.x ?? 0, lamp ? 1 - lamp.real : 0));
      }

      cars.update(drive, braking);
    },
    leave(out) {
      rows.forEach(({ mesh, kind }) => {
        mesh.visible = mesh.count > 0 && !(out && LEFT_OUT[out].has(kind));
      });
      base.visible = out !== 'road';
      cars.show(out);
    },
    dispose() {
      for (const { mesh } of rows) {
        mesh.geometry.dispose();
        mesh.dispose();
      }

      boards.forEach((board) => board.geometry.dispose());
      cars.dispose();
      box.dispose();
      ties.dispose();
    },
  };
}
