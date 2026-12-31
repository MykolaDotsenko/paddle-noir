import { NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene } from 'three';

import { createLight } from './light.js';
import { createMaterials, disposeMaterials } from './materials.js';
import { createPost } from './post.js';
import { createWorld } from './world.js';

/**
 * The picture at one stage: the scene put together from the four files that make it, and the
 * camera behind the car. A stage that fails, while it is built or while it is drawn, gives way
 * to stage 0, so a mistake in a new one never stops the drive.
 *
 * @import { WebGLRenderer } from 'three'
 * @import { Light } from './light.js'
 * @import { Materials } from './materials.js'
 * @import { Post } from './post.js'
 * @import { Drive } from './rules.js'
 * @import { World } from './world.js'
 *
 * @typedef {{ createMaterials: typeof createMaterials, createLight: typeof createLight, createWorld: typeof createWorld, createPost: typeof createPost }} Makers
 * @typedef {{ stage: number, scene: Scene, materials: Materials, light: Light, world: World, post: Post }} Built
 */

const MAKERS = Object.freeze({ createMaterials, createLight, createWorld, createPost });
/** Behind the car and a little above it. A tall screen sees less to the sides, so there it stands farther back. */
const EYE = Object.freeze({ up: 3.5, back: 8.2, tallUp: 4.8, tallBack: 11.5, ahead: 14 });

export class Picture {
  /**
   * @param {WebGLRenderer} renderer
   * @param {(stage: number, error: unknown) => void} onFail told when a stage gave way to stage 0
   * @param {Makers} [makers]
   */
  constructor(renderer, onFail, makers = MAKERS) {
    this.renderer = renderer;
    this.onFail = onFail;
    this.makers = makers;
    this.camera = new PerspectiveCamera(55, 1, 0.1, 600);
    this.size = { width: 1, height: 1, ratio: 1 };
    /** @type {Built | null} */
    this.built = null;
    this.eyeX = 0;

    // A shader that does not compile is only logged, and what it paints goes missing. Here it counts as a failure.
    renderer.debug.onShaderError = (gl, _program, vertex, fragment) => {
      const said = [vertex, fragment].map((shader) => gl.getShaderInfoLog(shader)).filter(Boolean).join('\n');
      throw new Error(`A shader does not compile: ${said}`);
    };
  }

  get stage() {
    return this.built?.stage ?? 0;
  }

  /** @param {number} stage */
  show(stage) {
    try {
      this.build(stage);
    } catch (error) {
      if (stage === 0) {
        throw error;
      }

      this.build(0);
      this.onFail(stage, error);
    }
  }

  /** @param {number} stage */
  build(stage) {
    this.clear();
    const { renderer, camera, makers, size } = this;
    const scene = new Scene();
    /** @type {Partial<Built>} so that whatever was made before a failure can be let go of */
    const parts = { stage, scene };
    this.built = /** @type {Built} */ (parts);
    parts.materials = makers.createMaterials(stage);
    parts.light = makers.createLight(stage, scene, renderer);
    parts.world = makers.createWorld(stage, scene, parts.materials);
    parts.post = makers.createPost(stage, { renderer, scene, camera });
    parts.post.resize(size.width, size.height, size.ratio);
  }

  /** Lets go of the stage that is up, and puts the renderer back as stage 0 expects it. */
  clear() {
    const { built, renderer } = this;
    this.built = null;

    for (const part of [built?.post, built?.world, built?.light]) {
      attempt(() => part?.dispose());
    }

    if (built?.materials) {
      attempt(() => disposeMaterials(built.materials));
    }

    renderer.setRenderTarget(null);
    renderer.toneMapping = NoToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.autoClear = true;
  }

  /** @param {number} width @param {number} height @param {number} ratio device pixels to a CSS pixel */
  resize(width, height, ratio) {
    this.size = { width, height, ratio };
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 68 : 55;
    this.camera.updateProjectionMatrix();
    this.built?.post.resize(width, height, ratio);
  }

  /** @param {Drive} drive @param {boolean} braking @param {number} seconds since the last frame */
  draw(drive, braking, seconds) {
    const { stage } = this;

    try {
      this.paint(drive, braking, seconds);
    } catch (error) {
      if (stage === 0) {
        throw error;
      }

      this.show(0);
      this.onFail(stage, error);
      this.paint(drive, braking, seconds);
    }
  }

  /** @param {Drive} drive @param {boolean} braking @param {number} seconds */
  paint(drive, braking, seconds) {
    const { camera, built } = this;
    const tall = camera.aspect < 1;

    // The eye goes over with the car, a little later and not quite as far.
    this.eyeX += (drive.x * 0.8 - this.eyeX) * (1 - Math.exp(-seconds * 6));
    camera.position.set(this.eyeX, tall ? EYE.tallUp : EYE.up, tall ? EYE.tallBack : EYE.back);
    camera.lookAt(this.eyeX, 1, -EYE.ahead);

    built?.world.update(drive, braking);
    built?.post.render(seconds);
  }
}

/** A stage that broke may break again as it is taken down. @param {() => void} work */
function attempt(work) {
  try {
    work();
  } catch {
    // Nothing of it is used again.
  }
}
