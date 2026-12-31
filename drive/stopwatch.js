/**
 * How long each pass of a frame takes. The graphics card works on its own, long after the page has
 * told it what to draw, so a clock around the telling shows nothing. Where the browser lets one ask
 * the card itself, that is done. Elsewhere the page waits after each pass until it is through:
 * that slows the drive down as long as the table is open, but still tells which pass is the slow one.
 *
 * @import { WebGLRenderer } from 'three'
 *
 * @typedef {<T>(name: string, work: () => T) => T} Timed runs a pass and minds the time
 * @typedef {{ name: string, ms: number, calls: number }} Row one pass, by the frame on average
 * @typedef {{ byCard: boolean, script: number, rows: Row[] }} Report script: how long the page itself took to tell what to draw
 *
 * @typedef {{ ms: number, calls: number }} Share
 * @typedef {{ shares: Map<string, Share>, script: number, asked: { name: string, query: WebGLQuery }[], stale: boolean }} Frame
 * @typedef {{ TIME_ELAPSED_EXT: number, GPU_DISJOINT_EXT: number }} Timer
 */

/** @type {Timed} */
export const untimed = (_, work) => work();

/** The averages are over this many frames, in which all there is to a frame comes round once. */
export const WINDOW = 45;
/** The card answers a few frames later. While as many as this are waiting, no more are asked about. */
const WAITING = 6;

export class Stopwatch {
  /** @param {WebGLRenderer} renderer @param {() => number} [now] in milliseconds */
  constructor(renderer, now = () => globalThis.performance.now()) {
    this.renderer = renderer;
    this.now = now;
    this.on = false;
    /** The passes under way, one within another. @type {string[]} */
    this.within = [];
    /** The frame being timed. @type {Frame | null} */
    this.frame = null;
    /** Those the card has yet to answer about. @type {Frame[]} */
    this.asked = [];
    /** @type {Frame[]} */
    this.done = [];
    /** @type {WebGLQuery[]} */
    this.spare = [];
    this.since = 0;
    this.calls = 0;
    /** @type {WebGL2RenderingContext | null} */
    this.gl = null;
    /** @type {Timer | null} */
    this.timer = null;
    /** @type {WebGLFramebuffer | null} */
    this.pixel = null;
  }

  /** Whether the timing itself holds the frames up. */
  get slows() {
    return this.on && !this.timer;
  }

  /** What is drawn from now on is not to be averaged with what was. */
  clear() {
    this.done = [];
    this.asked.forEach((frame) => { frame.stale = true; });
  }

  /** @param {boolean} on */
  turn(on) {
    this.on = on;
    this.clear();

    if (on && !this.gl) {
      this.gl = /** @type {WebGL2RenderingContext} */ (this.renderer.getContext());
      this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
      this.listen();
    }
  }

  /** The shadows are drawn by three in the middle of whichever pass comes first; here they are told apart from it. */
  listen() {
    const { shadowMap } = this.renderer;
    const draw = shadowMap.render;
    shadowMap.render = (...given) => {
      const work = () => draw.apply(shadowMap, given);

      if (shadowMap.enabled && (shadowMap.autoUpdate || shadowMap.needsUpdate)) {
        this.time('Shadows', work);
      } else {
        work();
      }
    };
  }

  /** @type {Timed} */
  time = (name, work) => {
    if (!this.frame) {
      return work();
    }

    this.turnTo(() => this.within.push(name));

    try {
      return work();
    } finally {
      this.turnTo(() => this.within.pop());
    }
  };

  /** Times a whole frame, pass by pass. @param {() => void} work */
  run(work) {
    if (!this.on || this.asked.length >= WAITING) {
      this.collect();
      work();
      return;
    }

    this.frame = { shares: new Map(), script: 0, asked: [], stale: false };
    this.within = [];
    const began = this.now();

    try {
      work();
    } finally {
      const { frame } = this;
      this.frame = null;
      frame.script = this.now() - began;
      (this.timer ? this.asked : this.done).push(frame);
      this.collect();
    }
  }

  /** From one pass to another: what was done until now goes to the one, what comes to the other. @param {() => void} change */
  turnTo(change) {
    const { gl, timer, renderer } = this;
    const frame = /** @type {Frame} */ (this.frame);
    const before = this.within.at(-1);

    if (!timer) {
      this.wait();
    } else if (before) {
      /** @type {WebGL2RenderingContext} */ (gl).endQuery(timer.TIME_ELAPSED_EXT);
    }

    if (before) {
      const share = this.shareOf(frame, before);
      share.calls += renderer.info.render.calls - this.calls;
      share.ms += timer ? 0 : this.now() - this.since;
    }

    change();
    const after = this.within.at(-1);

    if (after) {
      // So that they are listed in the order they begin.
      this.shareOf(frame, after);

      if (timer) {
        const query = this.spare.pop() ?? /** @type {WebGL2RenderingContext} */ (gl).createQuery();
        frame.asked.push({ name: after, query });
        /** @type {WebGL2RenderingContext} */ (gl).beginQuery(timer.TIME_ELAPSED_EXT, query);
      }
    }

    this.calls = renderer.info.render.calls;
    this.since = this.now();
  }

  /** @param {Frame} frame @param {string} name @returns {Share} */
  shareOf({ shares }, name) {
    const share = shares.get(name) ?? { ms: 0, calls: 0 };
    shares.set(name, share);
    return share;
  }

  /** Until the card has done all it was told: only reading a pixel back makes sure of that. */
  wait() {
    const gl = /** @type {WebGL2RenderingContext} */ (this.gl);
    const [draw, read] = [gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)];

    if (!this.pixel) {
      const paint = gl.createRenderbuffer();
      const bound = gl.getParameter(gl.RENDERBUFFER_BINDING);
      this.pixel = gl.createFramebuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, paint);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
      gl.bindRenderbuffer(gl.RENDERBUFFER, bound);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pixel);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, paint);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pixel);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
  }

  /** Takes in what the card has answered by now. */
  collect() {
    const { gl, timer } = this;

    if (gl && timer && this.asked.length > 0) {
      // The card was busy with something else, or changed its pace: what it measured is worth nothing.
      const upset = gl.getParameter(timer.GPU_DISJOINT_EXT);

      while (this.asked.length > 0) {
        const [frame] = this.asked;

        if (!upset && !frame.asked.every(({ query }) => gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE))) {
          break;
        }

        this.asked.shift();

        for (const { name, query } of frame.asked) {
          this.shareOf(frame, name).ms += upset ? 0 : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
          this.spare.push(query);
        }

        if (!upset && !frame.stale) {
          this.done.push(frame);
        }
      }
    }

    this.done.splice(0, this.done.length - WINDOW);
  }

  /** @returns {Report | null} null until there is something to tell */
  report() {
    const { done } = this;

    if (done.length === 0) {
      return null;
    }

    const names = new Set(done.flatMap(({ shares }) => [...shares.keys()]));
    const mean = (/** @type {(frame: Frame) => number} */ of) => done.reduce((sum, frame) => sum + of(frame), 0) / done.length;
    return {
      byCard: this.timer !== null,
      script: mean(({ script }) => script),
      rows: [...names].map((name) => ({ name, ms: mean(({ shares }) => shares.get(name)?.ms ?? 0), calls: mean(({ shares }) => shares.get(name)?.calls ?? 0) })),
    };
  }
}
