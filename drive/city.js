import { BoxGeometry, BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';

import { BLOCK, BLOCKS, PART_KINDS, planCity } from './city-plan.js';
import { lampsAlong, lampsFrom } from './lamps.js';
import { TRAFFIC } from './materials.js';
import { laneX, PACE, SIZES } from './rules.js';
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
/** What throws no shadow worth its price: it lies flat, or it is part of a wall that throws one. @type {ReadonlySet<PartKind>} */
const SHADOWLESS = new Set(/** @type {PartKind[]} */ (['glass', 'shop', 'sash', 'road', 'walk', 'line']));
/** At night the light comes from the lamps, so only what stands about under them throws a shadow. @type {ReadonlySet<PartKind>} */
const UNDER_LAMPS = new Set(/** @type {PartKind[]} */ (['signal', 'bridge', 'awning', 'landing']));
/** No car has more parts than this of one role. */
const PARTS = 6;
/** The ends of a car's two exhausts, by how far from its middle and how high. */
const PIPE = Object.freeze({ x: 0.5, y: 0.25 });
/** What is left out of a view, by kind. @type {Record<'road' | 'car', ReadonlySet<PartKind>>} */
const LEFT_OUT = {
  road: new Set(/** @type {PartKind[]} */ (['road', 'line'])),
  car: new Set(/** @type {PartKind[]} */ (['line', 'wire', 'antenna', 'cooler', 'flight', 'landing', 'tank', 'sash'])),
};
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
  /** @param {Row[]} rows by block @param {BufferGeometry} geometry @param {Material} material @param {boolean} shadows whether it throws them */
  constructor(rows, geometry, material, shadows) {
    this.rows = rows;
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

/** Every car on the street, the player's among them, in one call to a material. */
class Cars {
  /** @param {BufferGeometry} box @param {CityMaterials} city @param {number} most */
  constructor(box, city, most) {
    this.shapes = { car: carParts('car'), van: carParts('van') };
    /** Two to a car, the player's last. */
    this.flames = city.flame ? new InstancedMesh(shapes.flame(), city.flame, most * 2) : null;
    this.allFlames = 0;
    this.heat = new Color();

    if (this.flames) {
      this.flames.setColorAt(0, this.heat);
      this.flames.frustumCulled = false;

      for (const [kind, parts] of Object.entries(this.shapes)) {
        for (const side of [-1, 1]) {
          parts.push({ role: 'dark', size: [0.15, 0.13, 0.2], at: [side * PIPE.x, PIPE.y, SIZES[/** @type {CarKind} */ (kind)].long / 2] });
        }
      }
    }

    const row = (/** @type {Material} */ material) => {
      // Where in the body each part is, so that what is on it stays there as the car moves.
      const shape = box.clone();
      shape.setAttribute('bodyAt', new InstancedBufferAttribute(new Float32Array(most * PARTS * 3), 3));
      shape.setAttribute('bodySize', new InstancedBufferAttribute(new Float32Array(most * PARTS * 3), 3));
      shape.setAttribute('bodySeed', new InstancedBufferAttribute(new Float32Array(most * PARTS), 1));
      return new InstancedMesh(shape, material, most * PARTS);
    };
    /** @type {Record<CarRole, InstancedMesh>} */
    this.meshes = { paint: row(city.carPaint), glass: row(city.carGlass), dark: row(city.carDark), brake: row(city.carLamp), lamp: row(city.carLamp) };
    this.colors = { glass: new Color(0x1d2733), dark: new Color(0x17181b), brake: new Color(0x8f1512), lit: new Color(0xff3b2a), lamp: new Color(0xf4eeda) };
    this.paints = TRAFFIC.map((color) => new Color(color));
    this.own = new Color(0xe23b2e);
    /** How many parts there are of each. @type {Record<CarRole, number>} */
    this.all = { paint: 0, glass: 0, dark: 0, brake: 0, lamp: 0 };
    this.whole = new Matrix4();
    this.part = new Matrix4();
    this.at = new Vector3();
    this.turned = new Quaternion();
    this.size = new Vector3();

    for (const mesh of Object.values(this.meshes)) {
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  }

  /** The player's car comes last, so leaving out the last one leaves it out. @param {boolean} own whether to draw it */
  show(own) {
    for (const [role, mesh] of Object.entries(this.meshes)) {
      const parts = this.shapes.car.filter((part) => part.role === role).length;
      mesh.count = this.all[/** @type {CarRole} */ (role)] - (own ? 0 : parts);
      mesh.visible = mesh.count > 0;
    }

    if (this.flames) {
      this.flames.count = this.allFlames - (own ? 0 : 2);
      this.flames.visible = this.flames.count > 0;
    }
  }

  begin() {
    for (const mesh of this.drawn) {
      mesh.count = 0;
    }
  }

  /** What comes out of the exhausts of the car added last. @param {CarKind} kind @param {number} long in meters @param {number} heat */
  burn(kind, long, heat) {
    const { flames } = this;

    if (!flames) {
      return;
    }

    this.heat.setRGB(heat, heat, heat);

    for (const side of [-1, 1]) {
      this.part.compose(this.at.set(side * PIPE.x, PIPE.y, SIZES[kind].long / 2 + 0.1), this.turned.identity(), this.size.set(0.13, 0.13, long)).premultiply(this.whole);
      flames.setMatrixAt(flames.count, this.part);
      flames.setColorAt(flames.count, this.heat);
      flames.count += 1;
    }
  }

  /** @param {CarKind} kind @param {number} x @param {number} z @param {number} turn @param {Color} paint @param {boolean} braking @param {number} seed which marks it bears */
  add(kind, x, z, turn, paint, braking, seed) {
    this.whole.compose(this.at.set(x, 0, z), this.turned.setFromAxisAngle(UP, turn), this.size.set(1, 1, 1));
    this.turned.identity();

    for (const { role, size, at } of this.shapes[kind]) {
      const mesh = this.meshes[role];
      this.part.compose(this.at.set(...at), this.turned, this.size.set(...size)).premultiply(this.whole);
      mesh.setMatrixAt(mesh.count, this.part);
      mesh.setColorAt(mesh.count, role === 'paint' ? paint : role === 'brake' && braking ? this.colors.lit : this.colors[role]);
      const { bodyAt, bodySize, bodySeed } = mesh.geometry.attributes;
      bodyAt.setXYZ(mesh.count, ...at);
      bodySize.setXYZ(mesh.count, ...size);
      bodySeed.setX(mesh.count, seed);
      mesh.count += 1;
    }
  }

  end() {
    for (const [role, mesh] of Object.entries(this.meshes)) {
      this.all[/** @type {CarRole} */ (role)] = mesh.count;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;

      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }

      for (const name of ['bodyAt', 'bodySize', 'bodySeed']) {
        mesh.geometry.attributes[name].needsUpdate = true;
      }
    }

    if (this.flames?.instanceColor) {
      this.allFlames = this.flames.count;
      this.flames.instanceMatrix.needsUpdate = true;
      this.flames.instanceColor.needsUpdate = true;
    }
  }

  /** @returns {InstancedMesh[]} */
  get drawn() {
    return [...Object.values(this.meshes), ...(this.flames ? [this.flames] : [])];
  }
}

/** How hard the player's engine burns, 0 to 1: by how fast the car gains speed, and a little by the speed itself. */
class Throttle {
  constructor() {
    this.speed = NaN;
    this.distance = 0;
    this.open = 0;
  }

  /** @param {Drive} drive @returns {number} */
  tell({ speed, distance }) {
    const seconds = Math.min(0.1, Math.max(0, distance - this.distance) / Math.max(speed, 1));
    const gain = seconds > 0 && !Number.isNaN(this.speed) ? (speed - this.speed) / seconds : 0;
    const wanted = Math.min(1, Math.max(0, gain / 8) + 0.55 * Math.max(0, speed - PACE.cruise) / (PACE.top - PACE.cruise));
    this.open += (wanted - this.open) * (1 - Math.exp(-seconds * 9));
    Object.assign(this, { speed, distance });
    return this.open;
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
  const rows = kinds.map((kind) => new Rows(plan.map(({ parts }) => rowOf(parts[kind])), MADE[kind]?.() ?? box, wear[kind], shadowed(kind)));
  const cells = layOut();
  const boards = plan.map(({ signs }) => new Mesh(signsOf(signs, cells), wear.signs));
  const cars = new Cars(box, wear, 16);
  const throttle = new Throttle();
  const base = new Mesh(box, ground);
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

      cars.begin();
      for (const { id, kind, paint, lane, z } of drive.cars) {
        if (drive.distance - z < reaches.behind && z - drive.distance < reaches.ahead) {
          cars.add(kind, laneX(lane), drive.distance - z, 0, cars.paints[paint], false, id * 1.31 + paint);
          cars.burn(kind, 0.16, 0.35);
        }
      }

      cars.add('car', drive.x, 0, -Math.atan2(drive.drift, Math.max(9, drive.speed)) * 0.8, cars.own, braking, 0.37);
      const open = throttle.tell(drive);
      // It licks out and back, too fast and too little to be a flashing light.
      const lick = 1 + 0.1 * Math.sin(drive.distance * 2.3) + 0.06 * Math.sin(drive.distance * 5.1);
      cars.burn('car', (0.18 + 0.75 * open) * lick, 0.45 + 0.75 * open);
      cars.end();
    },
    leave(out) {
      rows.forEach(({ mesh }, at) => {
        mesh.visible = mesh.count > 0 && !(out && LEFT_OUT[out].has(kinds[at]));
      });
      base.visible = out !== 'road';
      cars.show(out !== 'car');
    },
    dispose() {
      for (const { mesh } of rows) {
        mesh.geometry.dispose();
        mesh.dispose();
      }

      boards.forEach((board) => board.geometry.dispose());
      cars.drawn.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.dispose();
      });
      box.dispose();
    },
  };
}
