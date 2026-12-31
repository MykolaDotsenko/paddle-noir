import { BoxGeometry, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

import { ROAD } from './rules.js';

/**
 * The gate the next seconds are behind: two posts and a beam over the road, all of it lit from
 * within, so it looks alike by day and by night and takes three draw calls at any stage. Stage 0 has
 * it too, so it needs nothing of the city's.
 *
 * @import { Scene } from 'three'
 * @import { Host } from './materials.js'
 * @import { Drive } from './rules.js'
 */

const HALF = (ROAD.lanes * ROAD.laneWidth) / 2 + 1.05;
const TALL = 5.7;
const DARK = 0x14181f;
const CYAN = 0x2fd8ff;
const AMBER = 0xffb02e;
/** From here on it is night, and what shines is brighter than white. */
const NIGHT = 4;
/** It is seen from as far as the street is, and for as long as the camera has not gone through it. */
const SEEN = Object.freeze({ ahead: 250, behind: 14 });
const WORDS = 'CHECKPOINT';

/** @typedef {readonly [size: readonly [number, number, number], at: readonly [number, number, number], color: number]} Bar */

/** What holds it up. @type {readonly Bar[]} */
const FRAME = [
  ...[-1, 1].flatMap((side) => /** @type {Bar[]} */ ([[[0.42, TALL, 0.42], [side * HALF, TALL / 2, 0], DARK], [[0.7, 0.4, 0.7], [side * HALF, 0.2, 0], DARK]])),
  [[HALF * 2 + 0.5, 1.3, 0.4], [0, TALL + 0.6, 0], DARK],
];
/** Its lamps, and a line across the road. @type {readonly Bar[]} */
const LAMPS = [
  ...[-1, 1].flatMap((side) => /** @type {Bar[]} */ ([
    [[0.1, TALL - 0.5, 0.06], [side * (HALF - 0.02), TALL / 2 + 0.1, 0.24], CYAN],
    [[0.06, TALL - 0.5, 0.1], [side * (HALF - 0.24), TALL / 2 + 0.1, 0], CYAN],
    [[0.5, 0.07, 0.5], [side * HALF, 0.42, 0], AMBER],
  ])),
  [[HALF * 2, 0.07, 0.07], [0, TALL + 0.02, 0.26], AMBER],
  [[HALF * 2, 0.07, 0.07], [0, TALL + 1.2, 0.26], AMBER],
  [[ROAD.lanes * ROAD.laneWidth + 0.6, 0.02, 0.22], [0, 0.03, 0], CYAN],
];

/** @param {BoxGeometry} box @param {MeshBasicMaterial} material @param {readonly Bar[]} bars */
function put(box, material, bars) {
  const mesh = new InstancedMesh(box, material, bars.length);
  bars.forEach(([size, at, color], number) => {
    mesh.setMatrixAt(number, new Matrix4().makeScale(...size).setPosition(...at));
    mesh.setColorAt(number, new Color(color));
  });
  mesh.frustumCulled = false;
  return mesh;
}

/** @param {Host['canvas']} canvas @param {string} text */
function words(canvas, text) {
  const sheet = canvas(1024, 96);
  const pen = sheet.getContext('2d');

  if (!pen) {
    throw new Error('No canvas to paint the gate on');
  }

  pen.fillStyle = '#05080c';
  pen.fillRect(0, 0, 1024, 96);
  pen.fillStyle = '#d6f6ff';
  pen.font = '800 78px "Arial Narrow", "Helvetica Neue", Arial, "Liberation Sans", sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  [...text].forEach((letter, at) => pen.fillText(letter, 512 + (at - (text.length - 1) / 2) * Math.min(66, 740 / text.length), 51));
  pen.fillStyle = '#ffb02e';

  for (const at of [40, 84, 128, 896, 940, 984]) {
    pen.fillText(at < 512 ? '»' : '«', at, 46);
  }

  const texture = new CanvasTexture(sheet);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class Gate {
  /** @param {number} stage @param {Scene} scene @param {Host} host */
  constructor(stage, scene, { canvas }) {
    this.canvas = canvas;
    this.text = WORDS;
    const night = stage >= NIGHT;
    this.dark = new MeshBasicMaterial();
    this.lit = new MeshBasicMaterial();
    this.sign = new MeshBasicMaterial({ map: words(canvas, WORDS) });
    this.dark.color.setScalar(night ? 0.35 : 1);
    this.lit.color.setScalar(night ? 6 : 1.15);
    this.sign.color.setScalar(night ? 2.6 : 1);
    this.box = new BoxGeometry(1, 1, 1);
    this.board = new PlaneGeometry(HALF * 2 - 0.3, 1.02);
    this.whole = new Group();
    this.whole.name = 'gate';
    this.whole.visible = false;
    const sign = new Mesh(this.board, this.sign);
    sign.position.set(0, TALL + 0.61, 0.21);
    this.bars = [put(this.box, this.dark, FRAME), put(this.box, this.lit, LAMPS)];
    this.whole.add(...this.bars, sign);
    scene.add(this.whole);
    this.next = Infinity;
    this.at = Infinity;
  }

  /** @param {Drive} drive */
  update({ gate, distance, sign }) {
    if (gate !== this.next) {
      // The one just driven through stays till it is out of sight; one that no longer counts goes.
      this.at = distance >= this.next ? this.next : gate;
      this.next = gate;
    }

    if (distance > this.at + SEEN.behind) {
      this.at = this.next;
    }

    if (this.at === gate && (sign || WORDS) !== this.text) {
      // The end of a chapter has a name.
      this.text = sign || WORDS;
      this.sign.map?.dispose();
      this.sign.map = words(this.canvas, this.text);
    }

    this.whole.visible = this.at - distance < SEEN.ahead;

    if (this.whole.visible) {
      this.whole.position.z = distance - this.at;
    }
  }

  dispose() {
    this.bars.forEach((mesh) => mesh.dispose());
    this.box.dispose();
    this.board.dispose();
    this.sign.map?.dispose();
    [this.dark, this.lit, this.sign].forEach((material) => material.dispose());
  }
}
