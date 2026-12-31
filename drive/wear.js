import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';

import { seeded } from './city-plan.js';

/**
 * What years do to a street, as two pictures that repeat without a seam: `noise`, four soft
 * patterns of blotches in its four channels, and `marks`, with cracks in red and scratches in
 * green. A material lays them on by the meter, each at a size of its own.
 */

const NOISE = 256;
const MARKS = 1024;

/**
 * Blotches of all sizes, 0 to 1, that repeat every `size` pixels.
 *
 * @param {number} size
 * @param {number} coarse how many of the largest blotches go across
 * @param {() => number} random
 * @returns {Float32Array}
 */
export function blotches(size, coarse, random) {
  const sum = new Float32Array(size * size);
  let [weight, whole] = [0.5, 0];

  for (let across = coarse; across <= size / 2; across *= 2) {
    const grid = Float32Array.from({ length: across * across }, random);

    for (let y = 0; y < size; y += 1) {
      const v = (y / size) * across;
      const row = Math.floor(v);
      const down = smooth(v - row);
      const [near, far] = [row * across, ((row + 1) % across) * across];

      for (let x = 0; x < size; x += 1) {
        const u = (x / size) * across;
        const column = Math.floor(u);
        const over = smooth(u - column);
        const next = (column + 1) % across;
        const top = grid[near + column] + (grid[near + next] - grid[near + column]) * over;
        const bottom = grid[far + column] + (grid[far + next] - grid[far + column]) * over;
        sum[y * size + x] += (top + (bottom - top) * down) * weight;
      }
    }

    whole += weight;
    weight *= 0.55;
  }

  return sum.map((value) => value / whole);
}

/** @param {number} x */
const smooth = (x) => x * x * (3 - 2 * x);

/** @returns {DataTexture} */
export function noiseTexture() {
  const random = seeded(77);
  const layers = [4, 8, 16, 32].map((coarse) => blotches(NOISE, coarse, random));
  const data = new Uint8Array(NOISE * NOISE * 4);

  layers.forEach((layer, channel) => {
    // Stretched to the full range: a sum of random numbers keeps to the middle.
    layer.forEach((value, at) => {
      data[at * 4 + channel] = Math.max(0, Math.min(255, (value - 0.5) * 420 + 127.5));
    });
  });

  return repeated(new DataTexture(data, NOISE, NOISE, RGBAFormat));
}

/**
 * @param {(width: number, height: number) => HTMLCanvasElement} canvas
 * @returns {CanvasTexture}
 */
export function marksTexture(canvas) {
  const sheet = canvas(MARKS, MARKS);
  const context = sheet.getContext('2d');

  if (!context) {
    throw new Error('No canvas to scratch');
  }

  const random = seeded(41);
  const between = (/** @type {number} */ least, /** @type {number} */ most) => least + random() * (most - least);
  context.fillStyle = '#000';
  context.fillRect(0, 0, MARKS, MARKS);
  // Each color goes to its own channel and leaves the other alone.
  context.globalCompositeOperation = 'lighter';
  context.lineCap = 'round';
  context.lineJoin = 'round';

  /** A line, and again past every edge it may cross. @param {[number, number][]} points @param {string} color @param {number} wide */
  const stroke = (points, color, wide) => {
    context.strokeStyle = color;
    context.lineWidth = wide;

    for (const right of [-MARKS, 0, MARKS]) {
      for (const down of [-MARKS, 0, MARKS]) {
        context.beginPath();
        points.forEach(([x, y], at) => (at === 0 ? context.moveTo(x + right, y + down) : context.lineTo(x + right, y + down)));
        context.stroke();
      }
    }
  };

  /** A crack wanders off, thins and forks. @param {number} x @param {number} y @param {number} heading @param {number} long @param {number} wide */
  const crack = (x, y, heading, long, wide) => {
    let [turn, thick] = [heading, wide];

    for (let gone = 0; gone < long; gone += 26) {
      /** @type {[number, number][]} */
      const points = [[x, y]];

      for (let step = 0; step < 4; step += 1) {
        turn += between(-0.55, 0.55);
        // It never turns back on itself.
        turn += (heading - turn) * 0.3;
        x += Math.cos(turn) * 6.5;
        y += Math.sin(turn) * 6.5;
        points.push([x, y]);
      }

      stroke(points, `rgb(${Math.round(between(150, 255))}, 0, 0)`, thick);
      thick = Math.max(1, thick * 0.96);

      if (random() < 0.13 && wide > 1.3) {
        crack(x, y, turn + (random() < 0.5 ? -1 : 1) * between(0.6, 1.3), long * 0.35, wide * 0.6);
      }
    }
  };

  for (let number = 0; number < 11; number += 1) {
    crack(between(0, MARKS), between(0, MARKS), between(-0.5, 0.5) + (random() < 0.6 ? Math.PI / 2 : 0), between(260, 620), between(1.8, 3.2));
  }

  // Scratches: most fine and along the body, a few deep, and swirls where it was wiped.
  for (let number = 0; number < 150; number += 1) {
    const [x, y, long] = [between(0, MARKS), between(0, MARKS), between(20, 240) * (random() < 0.12 ? 1.8 : 1)];
    const lean = between(-0.35, 0.35) + (random() < 0.1 ? 1.2 : 0);
    const bend = between(-0.1, 0.1) * long;
    /** @type {[number, number][]} */
    const points = Array.from({ length: 9 }, (_, at) => [x + Math.cos(lean) * long * (at / 8), y + Math.sin(lean) * long * (at / 8) + bend * Math.sin((at / 8) * Math.PI)]);
    stroke(points, `rgb(0, ${Math.round(between(60, 255))}, 0)`, random() < 0.1 ? between(1.8, 3) : between(0.6, 1.3));
  }

  return repeated(new CanvasTexture(sheet));
}

/** @template {import('three').Texture} T @param {T} texture @returns {T} */
function repeated(texture) {
  texture.colorSpace = NoColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
