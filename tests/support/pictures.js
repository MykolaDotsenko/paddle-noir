import { CraftStudio } from '../../src/adapters/model/studio.js';
import { FakeCanvas } from './fake-canvas.js';

// What the tests of the games' pictures share: what is in one, and a studio whose worker answers
// when the test says so.

/** What a picture holds: how much of it is painted, and its average color. */
export function survey({ width, height, data }) {
  let count = 0;
  const sum = [0, 0, 0];

  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] > 128) {
      count += 1;
      for (let channel = 0; channel < 3; channel += 1) sum[channel] += data[at + channel];
    }
  }

  return { share: count / (width * height), mean: sum.map((value) => value / Math.max(1, count)) };
}

/** How much there is along a picture's edges: something cut off, if more than a little. */
export const edgeAlpha = ({ width, height, data }) => {
  let most = 0;
  for (let x = 0; x < width; x += 1) most = Math.max(most, data[x * 4 + 3], data[((height - 1) * width + x) * 4 + 3]);
  for (let y = 0; y < height; y += 1) most = Math.max(most, data[y * width * 4 + 3], data[(y * width + width - 1) * 4 + 3]);
  return most;
};

export function studio({ fails = false } = {}) {
  const worker = { orders: [], onmessage: null, onerror: null, ended: false, postMessage(order) { this.orders.push(order); }, terminate() { this.ended = true; } };
  const made = new CraftStudio({
    createCanvas: () => Object.assign(new FakeCanvas(), { getContext: () => ({ createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData() {} }) }),
    createWorker: () => {
      if (fails) throw new Error('no workers here');
      return worker;
    },
  });
  /** Answers the orders in hand, and those that follow, so many at most. */
  const develops = (most = 1) => {
    for (let done = 0; done < most && worker.orders.length; done += 1) {
      const { id } = worker.orders.shift();
      worker.onmessage({ data: { id, x: 4, y: 5, width: 8, height: 9, data: new Uint8ClampedArray(8 * 9 * 4) } });
    }
  };
  return { made, worker, develops };
}
