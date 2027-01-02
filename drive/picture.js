import { Material, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene } from 'three';

import { Arrows } from './arrows.js';
import { bendAll, bendMaterial, layCourse } from './bend.js';
import { Chevrons } from './chevrons.js';
import { turnAt } from './course.js';
import { Gate } from './gate.js';
import { Items } from './items.js';
import { createLight, LIGHT_STEPS } from './light.js';
import { createMaterials, disposeMaterials, MATERIAL_STEPS } from './materials.js';
import { createPost, POST_STEPS } from './post.js';
import { EASES } from './pace.js';
import { rush } from './rules.js';
import { Sparks } from './sparks.js';
import { ready } from './stages.js';
import { Stopwatch } from './stopwatch.js';
import { createWorld, WORLD_STEPS } from './world.js';

/**
 * The picture at one stage: the scene put together from the four files that make it, and the
 * camera behind the car. A stage that fails, as it is loaded, built or drawn, gives way
 * to stage 0, so a mistake in a new one never stops the drive.
 *
 * @import { WebGLRenderer } from 'three'
 * @import { Light } from './light.js'
 * @import { Host, Materials } from './materials.js'
 * @import { Post } from './post.js'
 * @import { Ease } from './pace.js'
 * @import { Drive } from './rules.js'
 * @import { World } from './world.js'
 *
 * @typedef {{ createMaterials: typeof createMaterials, createLight: typeof createLight, createWorld: typeof createWorld, createPost: typeof createPost }} Makers
 * @typedef {{ stage: number, scene: Scene, materials: Materials, light: Light, world: World, gate: Gate, arrows: Arrows, items: Items, chevrons: Chevrons, sparks: Sparks, post: Post }} Built
 */

export const TABLES = Object.freeze([WORLD_STEPS, MATERIAL_STEPS, LIGHT_STEPS, POST_STEPS]);
const MAKERS = Object.freeze({ createMaterials, createLight, createWorld, createPost });
/** Behind the car and a little above it. A tall screen sees less to the sides, so there it stands farther back. */
const EYE = Object.freeze({ up: 3.5, back: 8.2, tallUp: 4.8, tallBack: 11.5, ahead: 14 });
/** How much wider it sees with the nitro on, in degrees, and how far a bump throws it, in meters. */
const WIDER = 11;
const THROWN = 0.16;
/** How much of a jump the eye goes along with, and how far it sinks as the car lands. */
const ALONG = 0.45;
const SINKS = 0.3;
/** The eye looks into a bend, as far ahead as this, and leans with it by so much of that. */
const LOOKS = 26;
const LEANS = 0.3;
/** And a little farther while the car slides, in radians. */
const SWINGS = 0.055;

export class Picture {
  /**
   * @param {WebGLRenderer} renderer
   * @param {Host} host
   * @param {(stage: number, error: unknown) => void} onFail told when a stage gave way to stage 0
   * @param {Makers} [makers]
   * @param {typeof ready} [load]
   */
  constructor(renderer, host, onFail, makers = MAKERS, load = ready) {
    this.renderer = renderer;
    this.host = host;
    this.onFail = onFail;
    this.makers = makers;
    this.load = load;
    /** The stage asked for last: one still loading gives way to it. */
    this.wanted = 0;
    this.camera = new PerspectiveCamera(55, 1, 0.5, 600);
    this.size = { width: 1, height: 1, ratio: 1 };
    /** What it gives up to keep pace. @type {Ease} */
    this.eased = EASES[0];
    /** @type {Built | null} */
    this.built = null;
    this.eyeX = 0;
    /** How far it is turned into a bend, in radians. */
    this.turned = 0;
    /** Which way the street goes here, and where that was reckoned last. */
    this.heading = 0;
    this.was = 0;
    this.angle = 55;
    this.time = 0;
    this.high = 0;
    this.sunk = 0;
    /** What the last frame took of the graphics card, all its passes together. */
    this.cost = { calls: 0, triangles: 0 };
    this.watch = new Stopwatch(renderer);
    renderer.info.autoReset = false;

    // A shader that does not compile is only logged, and what it paints goes missing. Here it counts as a failure.
    renderer.debug.onShaderError = (gl, _program, vertex, fragment) => {
      const said = [vertex, fragment].map((shader) => gl.getShaderInfoLog(shader)).filter(Boolean).join('\n');
      throw new Error(`A shader does not compile: ${said}`);
    };
  }

  get stage() {
    return this.built?.stage ?? 0;
  }

  /**
   * Shows a stage as soon as what it needs has loaded; until then the one before stays up.
   *
   * @param {number} stage
   */
  async choose(stage) {
    this.wanted = stage;

    try {
      await this.load(TABLES, stage, this.host);
    } catch (error) {
      if (this.wanted === stage) {
        this.show(0);
        this.onFail(stage, error);
      }

      return;
    }

    if (this.wanted === stage) {
      this.show(stage);
    }
  }

  /** @param {number} stage whose files are there */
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
    parts.materials = makers.createMaterials(stage, this.host);
    parts.light = makers.createLight(stage, scene, renderer);
    parts.world = makers.createWorld(stage, scene, parts.materials);
    parts.gate = new Gate(stage, scene, this.host);
    parts.arrows = new Arrows(stage, scene);
    parts.items = new Items(stage, scene);
    parts.chevrons = new Chevrons(stage, scene);
    parts.sparks = new Sparks(stage, scene);
    // Some are put on only later.
    Object.values(parts.materials).flat().forEach((one) => one instanceof Material && bendMaterial(one));
    bendAll(scene);
    parts.post = makers.createPost(stage, { renderer, scene, camera, materials: parts.materials, world: parts.world, time: this.watch.time, still: this.host.still });
    this.eased = EASES[0];
    this.resize(size.width, size.height, size.ratio);
  }

  /** Lets go of the stage that is up, and puts the renderer back as stage 0 expects it. */
  clear() {
    const { built, renderer } = this;
    this.built = null;

    for (const part of [built?.post, built?.gate, built?.arrows, built?.items, built?.chevrons, built?.sparks, built?.world, built?.light]) {
      attempt(() => part?.dispose());
    }

    if (built?.materials) {
      attempt(() => disposeMaterials(built.materials));
    }

    renderer.setRenderTarget(null);
    renderer.toneMapping = NoToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.autoUpdate = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.autoClear = true;
  }

  /** @param {number} width @param {number} height @param {number} ratio device pixels to a CSS pixel */
  resize(width, height, ratio) {
    this.size = { width, height, ratio };
    this.watch.clear();
    const drawn = ratio * this.eased.sharp;
    this.renderer.setPixelRatio(drawn);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.angle = width < height ? 68 : 55;
    this.camera.fov = this.angle;
    this.camera.updateProjectionMatrix();
    this.built?.post?.resize(width, height, drawn);
  }

  /** @param {Ease} eased what to draw by from now on, until another stage */
  ease(eased) {
    this.eased = eased;
    this.built?.post.ease?.(eased.spare);
    this.resize(this.size.width, this.size.height, this.size.ratio);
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
    // Of a jump it sees enough to keep the car in the picture, and the landing pushes it down.
    this.sunk = drive.up === 0 && this.high > 0 ? SINKS : this.sunk * Math.exp(-seconds * 9);
    this.high = drive.up;
    const lift = drive.up * ALONG - (this.host.still ? 0 : this.sunk);
    camera.position.set(this.eyeX, (tall ? EYE.tallUp : EYE.up) + lift, tall ? EYE.tallBack : EYE.back);
    const turn = turnAt(drive.distance);
    layCourse(drive.distance);
    this.turned += (turn * LOOKS + drive.slew * SWINGS - this.turned) * (1 - Math.exp(-seconds * 4));
    camera.lookAt(this.eyeX + Math.tan(this.turned) * (EYE.ahead + camera.position.z), 1 + lift, -EYE.ahead);
    // The sky stays where it is while the street turns under it.
    this.heading = (this.heading + turn * (drive.distance - this.was)) % (Math.PI * 2);
    this.was = drive.distance;
    built?.scene.backgroundRotation.set(0, this.heading, 0);

    // Someone who asks for less motion is spared both.
    if (!this.host.still) {
      camera.rotateZ(-this.turned * LEANS);
      this.time += seconds;
      const thrown = THROWN * Math.max(0, drive.shaken - 0.6) ** 2;
      camera.position.x += thrown * Math.sin(this.time * 71);
      camera.position.y += thrown * Math.sin(this.time * 93 + 1);
      const angle = this.angle + WIDER * rush(drive.speed);

      if (Math.abs(angle - camera.fov) > 0.01) {
        camera.fov = angle;
        camera.updateProjectionMatrix();
      }
    }

    const { info } = this.renderer;
    info.reset();
    built?.light.update?.(drive);
    built?.world.update(drive, braking);
    built?.gate.update(drive);
    built?.arrows.update(drive);
    built?.items.update(drive);
    built?.chevrons.update(drive);
    built?.sparks.update(drive, seconds);
    built?.post.render(seconds, drive);
    this.cost = { calls: info.render.calls, triangles: info.render.triangles };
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
