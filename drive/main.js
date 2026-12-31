import { WebGLRenderer } from 'three';

import { Controls } from './controls.js';
import { LIGHT_STEPS } from './light.js';
import { MATERIAL_STEPS } from './materials.js';
import { Panel } from './panel.js';
import { Picture } from './picture.js';
import { POST_STEPS } from './post.js';
import { advance, createDrive } from './rules.js';
import { LAST_STAGE } from './stages.js';
import { WORLD_STEPS } from './world.js';

// The composition root: the only file here that touches the browser's globals.

const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector('[data-road]'));
const panel = new Panel(document, [WORLD_STEPS, MATERIAL_STEPS, LIGHT_STEPS, POST_STEPS], choose);
const controls = new Controls({ window, road: canvas, onStage: choose });
const drive = createDrive(Math.random);
const picture = start();

/** @returns {Picture | null} null where the browser has no WebGL */
function start() {
  try {
    const made = new Picture(new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }), (stage, error) => {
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

/** @param {number} stage */
function choose(stage) {
  if (picture) {
    picture.show(stage);

    if (picture.stage === stage) {
      settle();
      panel.tellStage(stage);
    }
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

  let last = 0;
  picture.renderer.setAnimationLoop((now) => {
    // After a pause, such as another tab, the drive goes on from where it was.
    const seconds = last === 0 ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    const intent = controls.read();

    for (const event of advance(drive, seconds, intent)) {
      if (event.type === 'bump') {
        panel.say('Bump! Overtake from another lane');
      }
    }

    picture.draw(drive, intent.throttle < 0, seconds);
    panel.update(drive, seconds);
  });
}
