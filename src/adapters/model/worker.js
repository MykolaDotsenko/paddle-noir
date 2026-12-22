import { paintSky, paintSkyline, SKYLINE_HIGH } from './backdrop.js';
import { craftMesh } from './crafts.js';
import { propMesh, PROPS } from './props.js';
import { frameOf, render } from './render.js';

/**
 * The darkroom of the Warp game's pictures: a worker that is sent what to picture, a craft,
 * something beside the lane, a sky or what stands on its horizon, and sends the picture back,
 * so that a race never waits for one.
 *
 * @import { CraftKind } from '../../domain/types.js'
 * @import { View, World } from './backdrop.js'
 * @import { Mesh } from './mesh.js'
 * @import { Light, Livery, Picture, Pose } from './render.js'
 *
 * @typedef {object} CraftOrder a craft, carrying so many rockets
 * @property {'craft'} what
 * @property {CraftKind} kind
 * @property {number} rockets
 * @property {Livery} livery
 * @property {Light} light
 * @property {Pose} pose
 * @property {number} scale pixels to one of the craft's units
 *
 * @typedef {{ what: 'prop', kind: string, livery: Livery, light: Light, scale: number }} PropOrder
 * @typedef {{ what: 'sky', world: World, view: View, scale: number }} SkyOrder
 * @typedef {{ what: 'skyline', world: World, scale: number }} SkylineOrder
 * @typedef {CraftOrder | PropOrder | SkyOrder | SkylineOrder} Subject
 * @typedef {Subject & { id: number }} Order
 *
 * @typedef {Picture & { x: number, y: number }} Taken a picture, and where the middle of what it
 *   shows, the horizon's left end, or the board's own corner is in it
 * @typedef {Taken & { id: number }} Print
 *
 * @typedef {object} Darkroom the part of a worker's own scope that is used
 * @property {((event: { data: Order }) => void) | null} onmessage
 * @property {(print: Print, transfer: ArrayBuffer[]) => void} postMessage
 */

/** @type {Map<string, Mesh>} */
const meshes = new Map();

/** @param {string} key @param {() => Mesh} build */
function kept(key, build) {
  const mesh = meshes.get(key) ?? build();
  meshes.set(key, mesh);
  return mesh;
}

/**
 * @param {Subject} subject
 * @returns {Taken}
 */
export function develop(subject) {
  switch (subject.what) {
    case 'sky':
      return { x: -subject.view.left * subject.scale, y: -subject.view.top * subject.scale, ...paintSky(subject.world, subject.view) };
    case 'skyline':
      return { x: 0, y: SKYLINE_HIGH * subject.scale, ...paintSkyline(subject.world, subject.scale) };
    default: {
      const craft = subject.what === 'craft';
      const { livery, light, scale } = subject;
      const pose = craft ? subject.pose : PROPS[subject.kind];
      const mesh = craft
        ? kept(`${subject.kind} ${subject.rockets}`, () => craftMesh(subject.kind, subject.rockets))
        : kept(subject.kind, () => propMesh(subject.kind));
      const frame = frameOf(mesh, pose, scale);
      return { x: frame.x, y: frame.y, ...render({ mesh, livery, light, pose, scale, ...frame }) };
    }
  }
}

/** @param {Darkroom} scope */
export function open(scope) {
  scope.onmessage = ({ data }) => {
    const print = { ...develop(data), id: data.id };
    scope.postMessage(print, [/** @type {ArrayBuffer} */ (print.data.buffer)]);
  };
}

if ('WorkerGlobalScope' in globalThis) {
  open(/** @type {Darkroom} */ (/** @type {unknown} */ (globalThis)));
}
