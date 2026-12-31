import { WebGLRenderer } from 'three';

import { Controls } from './controls.js';
import { Pace } from './pace.js';
import { Panel } from './panel.js';
import { Picture, TABLES } from './picture.js';
import { advance, createDrive } from './rules.js';
import { LAST_STAGE } from './stages.js';
import { Times } from './times.js';

// The composition root: the only file here that touches the browser's globals.

const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector('[data-road]'));
const panel = new Panel(document, TABLES, choose);
const controls = new Controls({ window, road: canvas, onStage: choose, onWish: wish });
const drive = createDrive(Math.random);
const picture = start();
const times = picture && new Times(document, picture.watch);
const pace = new Pace();
/** @type {import('./sound.js').Sound | null} */
let sound = null;
/** @type {import('./switches.js').Switches | null} */
let switches = null;
/** `?quality=full` keeps every pixel however slow it gets, for pictures of the game. */
const full = new URL(window.location.href).searchParams.get('quality') === 'full';

/** @returns {Picture | null} null where the browser has no WebGL */
function start() {
  try {
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const host = {
      still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      canvas: (/** @type {number} */ width, /** @type {number} */ height) => Object.assign(document.createElement('canvas'), { width, height }),
      async image(/** @type {string} */ url) {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
      },
    };
    const made = new Picture(renderer, host, (stage, error) => {
      console.error(`Stage ${stage} failed`, error);
      settle();
      panel.say(`Stage ${stage} failed, back to stage 0`, 6);
    });
    made.show(0);
    return made;
  } catch (error) {
    console.error(error);
    panel.say('This browser cannot draw 3D: WebGL is off', Infinity);
    return null;
  }
}

/** Shows which stage is up, and keeps it in the address, so a reload comes back to it. */
function settle() {
  if (picture) {
    const address = new URL(window.location.href);
    address.searchParams.set('stage', String(picture.stage));
    window.history.replaceState(null, '', address);
    panel.showStage(picture.stage);
  }
}

/** What is heard is not needed to drive: should it not load, or fail, only the sound is lost. */
async function listen() {
  let touched = false;

  // A press counts for some browsers, the finger's lift for others. The first may come before the sound has loaded.
  for (const act of ['keydown', 'pointerdown', 'pointerup']) {
    window.addEventListener(act, () => {
      touched = true;
      sound?.wake();
    });
  }

  try {
    const [{ Sound }, { Switches }, { LocalPreferences }] = await Promise.all([import('./sound.js'), import('./switches.js'), import('../src/adapters/local-preferences.js')]);
    const choices = new LocalPreferences(window);
    choices.connect();
    const made = new Sound({
      open: 'AudioContext' in window ? () => new window.AudioContext({ latencyHint: 'balanced' }) : null,
      hire: () => new window.Worker(new URL('bakery-worker.js', import.meta.url), { type: 'module' }),
      later: (work) => window.setTimeout(work, 30),
      choices,
      random: Math.random,
      onSong: (name) => panel.say(`♪ ${name}`),
      onError: silence,
    });
    sound = made;
    switches = new Switches(document, choices, wish);
    // Switched in another tab; the choices have heard of it by now.
    window.addEventListener('storage', () => switches?.show());

    if (touched) {
      made.wake();
    }

    document.addEventListener('visibilitychange', () => made.hide(document.hidden));
  } catch (error) {
    silence(error);
  }
}

/** @param {unknown} error */
function silence(error) {
  console.error('The sound failed', error);
  /** @type {HTMLElement} */ (document.querySelector('[data-tunes]')).hidden = true;
}

/** @param {import('./controls.js').Wish} what */
function wish(what) {
  if (what === 'times') {
    times?.toggle();
  } else if (what === 'next') {
    sound?.skip();
  } else if (sound) {
    const on = sound.toggle(what);
    panel.say(`${what === 'sound' ? 'Sound effects' : 'Music'} ${on ? 'on' : 'off'}`);
  }

  switches?.show();
}

/** @param {number} stage */
async function choose(stage) {
  // The textures of a stage may take a while over a slow line; the drive goes on meanwhile.
  const wait = window.setTimeout(() => panel.say(`Loading stage ${stage}…`, 60), 300);
  await picture?.choose(stage);
  window.clearTimeout(wait);
  pace.reset();

  if (picture?.stage === stage && picture.wanted === stage) {
    settle();
    panel.tellStage(stage);
  }
}

function fit() {
  // Past two device pixels to one of CSS nobody sees the difference, and a phone feels it.
  picture?.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio));
}

if (picture) {
  const asked = Number(new URL(window.location.href).searchParams.get('stage'));
  fit();
  window.addEventListener('resize', fit);
  panel.showStage(0);

  if (Number.isInteger(asked) && asked > 0 && asked <= LAST_STAGE) {
    choose(asked);
  } else {
    panel.say(window.matchMedia('(pointer: coarse)').matches ? 'Swipe or tap a side to change lanes · slide up for speed, down to brake' : '← → change lanes · ↑ speed · ↓ brake · 0–6 stages', 7);
  }

  // A phone may take the graphics away; stage 0 asks the least of it when they come back.
  canvas.addEventListener('webglcontextrestored', () => choose(0));

  listen();
  let last = 0;
  picture.renderer.setAnimationLoop((now) => {
    // After a pause, such as another tab, the drive goes on from where it was.
    const took = last === 0 ? 0 : now - last;
    const seconds = Math.min(0.1, took / 1000);
    last = now;
    const intent = controls.read();
    // Nor is a frame to be judged that the table of times holds up.
    const eased = full || picture.watch.slows ? null : pace.tell(took);

    if (eased) {
      picture.ease(eased);
    }

    const events = advance(drive, seconds, intent);

    for (const event of events) {
      if (event.type === 'bump') {
        panel.say('Bump! Overtake from another lane');
      }
    }

    sound?.update(drive, intent, events, picture.stage, seconds);
    picture.watch.run(() => picture.draw(drive, intent.throttle < 0, seconds));
    panel.update(drive, picture.cost, seconds);
    times?.update(took, picture.eased);
  });
}
