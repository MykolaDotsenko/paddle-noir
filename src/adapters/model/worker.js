import { renderAirframe } from './airframe.js';
import { paintSky, paintSkyline, SKYLINE_HIGH } from './backdrop.js';
import { paintBlast } from './blast.js';
import { craftMesh } from './crafts.js';
import { paintDeep } from './deep-space.js';
import { depthMesh, DEPTHS } from './depths.js';
import { paintGround } from './ground.js';
import { fleetMesh } from './fleet.js';
import { paintPlume } from './plume.js';
import { propMesh, PROPS } from './props.js';
import { frameOf, render } from './render.js';

/**
 * The darkroom of the Warp and Nova games' pictures: a worker that is sent what to picture, a
 * craft, something beside the lane, a ship of the fleet, a sky, what stands on its horizon or a
 * fireball, and sends the picture back, so that a game never waits for one.
 *
 * @import { CraftKind } from '../../domain/types.js'
 * @import { View, World } from './backdrop.js'
 * @import { DeepKind } from './deep-space.js'
 * @import { DepthKind } from './depths.js'
 * @import { FleetKind } from './fleet.js'
 * @import { FloorLook } from '../../domain/types.js'
 * @import { Mesh } from './mesh.js'
 * @import { Light, Livery, Picture, Pose, Rgb } from './render.js'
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
 * @typedef {{ what: 'deep', kind: DeepKind, scale: number }} DeepOrder the space round a sector of the Nova game
 * @typedef {{ what: 'ground', look: FloorLook, scale: number, strip?: number }} GroundOrder a strip of a stretch of an Abyss floor, to be laid end to end
 * @typedef {{ what: 'plume', glow: Rgb, burning: boolean, scale: number }} PlumeOrder the fire out of an engine, every frame of it
 * @typedef {{ what: 'blast', seed: number, scale: number }} BlastOrder a fireball, every frame of it
 *
 * @typedef {object} FigureOrder something that flies in the Nova game, or lives in the Abyss
 * @property {'figure'} what
 * @property {FleetKind | DepthKind} kind
 * @property {number} kit what it carries
 * @property {Livery} livery
 * @property {Light} light
 * @property {Pose} pose
 * @property {number} scale pixels to one of its units
 *
 * @typedef {CraftOrder | FigureOrder | PropOrder | SkyOrder | SkylineOrder | DeepOrder | GroundOrder | BlastOrder | PlumeOrder} Subject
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

/** @param {FleetKind | DepthKind} kind @returns {kind is DepthKind} */
const isDeep = (kind) => kind in DEPTHS;

/**
 * @param {Mesh} mesh
 * @param {{ livery: Livery, light: Light, scale: number }} order
 * @param {Pose} pose
 * @param {typeof render} [paint] how it is finished
 * @returns {Taken}
 */
function pictured(mesh, { livery, light, scale }, pose, paint = render) {
  const frame = frameOf(mesh, pose, scale);
  return { x: frame.x, y: frame.y, ...paint({ mesh, livery, light, pose, scale, ...frame }) };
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
    case 'deep':
      return { x: 0, y: 0, ...paintDeep(subject.kind, subject.scale) };
    case 'ground':
      return { x: 0, y: 0, ...paintGround(subject.look, subject.scale, subject.strip) };
    case 'blast':
      return { x: 0, y: 0, ...paintBlast(subject.seed, subject.scale) };
    case 'plume':
      return { x: 0, y: 0, ...paintPlume(subject.glow, subject.burning) };
    case 'craft':
      return pictured(kept(`${subject.kind} ${subject.rockets}`, () => craftMesh(subject.kind, subject.rockets)), subject, subject.pose, renderAirframe);
    case 'figure':
      return pictured(kept(`fleet ${subject.kind} ${subject.kit}`, () => (isDeep(subject.kind) ? depthMesh(subject.kind, subject.kit) : fleetMesh(subject.kind, subject.kit))), subject, subject.pose);
    default:
      return pictured(kept(subject.kind, () => propMesh(subject.kind)), subject, PROPS[subject.kind]);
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
