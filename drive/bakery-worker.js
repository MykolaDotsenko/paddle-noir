import { bake } from './bakery.js';

/** @import { Samples } from './dsp.js' */

/** The bakery on a thread of its own: names come in, sounds go out one by one, moved and not copied. */
const page = /** @type {{ onmessage: ((event: { data: string[] }) => void) | null, postMessage: (message: { name: string, channels: Samples[] }, moved: ArrayBuffer[]) => void }} */ (/** @type {unknown} */ (globalThis));

page.onmessage = ({ data }) => {
  for (const name of data) {
    const channels = bake(name);
    page.postMessage({ name, channels }, channels.map(({ buffer }) => buffer));
  }
};
