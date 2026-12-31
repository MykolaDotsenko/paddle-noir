import { WebGLRenderer } from 'three';

import { Controls } from './controls.js';
import { Hud } from './hud.js';
import { Gamepads } from './gamepad.js';
import { lower, Opening } from './opening.js';
import { Pace } from './pace.js';
import { Panel } from './panel.js';
import { Picture, TABLES } from './picture.js';
import { Progress } from './progress.js';
import { keepBest, readBest } from './record.js';
import { createDrive } from './rules.js';
import { Rumble } from './rumble.js';
import { Run } from './run.js';
import { Scenes } from './scenes.js';
import { CHAPTERS } from './story.js';
import { Times } from './times.js';

// The composition root: the only file here that touches the browser's globals.

const store = () => window.localStorage;
const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector('[data-road]'));
const root = /** @type {HTMLElement} */ (document.querySelector('[data-drive]'));
const panel = new Panel(document, TABLES, pick);
const controls = new Controls({ window, road: canvas, onStage: pick, onWish: wish, gamepads: new Gamepads(() => window.navigator.getGamepads?.() ?? []) });
/** @type {Rumble | null} */
let rumble = null;
const opening = new Opening(store);
/** The stage the page has chosen by itself, until the player picks one. @type {number | null} */
let own = null;
/** The road is out of sight, and nothing moves, until the stage the street opens with is up. */
let veiled = false;
const drive = createDrive(Math.random);
const run = new Run(drive, readBest(store));
const hud = new Hud(document, { onFire: () => controls.fire(), onAgain: again, onRoam: () => run.roam(), onMenu: menu, say: (text, seconds, who) => panel.say(text, seconds, who) });
const progress = new Progress(store);
/** The chapter being driven, or driven last. */
let chapter = 0;
const scenes = new Scenes(document, progress, {
  onDrive(number) {
    run.help = number === chapter ? run.help : 0;
    chapter = number;
    run.chapter = CHAPTERS[number];
    run.again = true;

    if (number === 0) {
      // Its radio waits until one knows the way about.
      hint();
    }
  },
  onEndless() {
    run.ready();
    hint();
  },
  onRoam: () => run.roam(),
});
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

      if (stage === own && lower(stage) > 0) {
        // Nobody asked for just this one, so the next best will do.
        window.setTimeout(() => own === stage && take(lower(stage)));
        return;
      }

      own = null;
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
    rumble = new Rumble(window.navigator, () => choices.get().vibration);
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

/** Back to where one chooses, whatever has been going on. */
function menu() {
  run.ready();
  panel.say('');
  scenes.home(run.best);
}

/** Another run, if none is on; or on with the story. */
function again() {
  if (scenes.open) {
    scenes.press();
    return;
  }

  if (run.state === 'over' || run.state === 'free') {
    run.again = true;
    /** @type {HTMLElement | null} */ (document.activeElement)?.blur();
  }
}

/** @param {import('./controls.js').Wish} what */
function wish(what) {
  if (what === 'again') {
    again();
    return;
  }

  if (what === 'auto') {
    controls.auto = !controls.auto;
    panel.say(controls.auto ? 'Auto gas on' : 'Auto gas off');
    return;
  }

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

/** @param {number} stage the player's own choice */
function pick(stage) {
  own = null;
  return choose(stage);
}

/** @param {number} stage the page's choice */
function take(stage) {
  own = stage;
  return choose(stage);
}

/** @param {number} stage */
async function choose(stage) {
  opening.try(stage);
  // The textures of a stage may take a while over a slow line; the drive goes on meanwhile.
  const wait = window.setTimeout(() => panel.say(`Loading stage ${stage}…`, 60), 300);
  await picture?.choose(stage);
  window.clearTimeout(wait);
  pace.reset();

  if (picture?.stage === stage && picture.wanted === stage) {
    settle();

    if (stage === own && scenes.open) {
      // The keys are told once one drives.
      panel.say('');
    } else if (stage === own) {
      hint();
    } else {
      panel.tellStage(stage);
    }
  }
}

function hint() {
  panel.say(window.matchMedia('(pointer: coarse)').matches ? 'Tap a side to change lanes · swipe up for nitro · pull down to brake' : '← → lanes · ↑ speed · ↓ brake · Space nitro · G auto gas', 9);
}

/** @param {boolean} on */
function veil(on) {
  veiled = on;
  root.toggleAttribute('data-veiled', on);
}

function fit() {
  // Past two device pixels to one of CSS nobody sees the difference, and a phone feels it.
  picture?.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio));
}

if (picture) {
  const first = opening.begin(new URL(window.location.href).searchParams.get('stage'));
  fit();
  window.addEventListener('resize', fit);
  panel.showStage(0);

  if (first > 0) {
    veil(true);
    panel.say('Loading the street…', 60);
    // Over a slow line it is better to drive through stage 0 than to look at nothing.
    window.setTimeout(veil, 10_000, false);
    take(first);
  } else {
    hint();
  }

  scenes.home(run.best);

  // A phone may take the graphics away. From a page nobody looks at it takes them from any stage; otherwise it was too much.
  let after = 0;
  canvas.addEventListener('webglcontextlost', () => {
    after = document.hidden ? picture.stage : lower(picture.stage);
  });
  canvas.addEventListener('webglcontextrestored', () => take(after));
  window.addEventListener('pagehide', () => opening.leave());
  document.addEventListener('visibilitychange', () => document.hidden && opening.leave());

  listen();
  let last = 0;
  picture.renderer.setAnimationLoop((now) => {
    // After a pause, such as another tab, the drive goes on from where it was.
    const took = last === 0 ? 0 : now - last;
    const seconds = Math.min(0.1, took / 1000);
    last = now;

    if (veiled && own !== null && picture.stage !== own) {
      return;
    }

    const asked = controls.read(now);
    // With the run over the car drives itself.
    const intent = run.state === 'over' || scenes.open ? { throttle: 0, shift: 0 } : { ...asked, throttle: drive.nitro > 0 ? 1 : asked.throttle };
    // Nor is a frame to be judged that the table of times holds up.
    const eased = full || picture.watch.slows ? null : pace.tell(took);

    if (eased) {
      picture.ease(eased);
    }

    drive.livery = progress.color;
    const events = run.go(seconds, intent);

    for (const event of events) {
      if (event.type === 'over' && run.mission) {
        run.help = event.won ? 0 : run.help + 1;
        scenes.outcome(chapter, run.mission, event.won, run.help);
      } else if (event.type === 'over' && event.record) {
        keepBest(store, run.points);
      } else if (event.type === 'bump' && run.state !== 'on') {
        panel.say('Bump! Overtake from another lane');
      }
    }

    rumble?.tell(events);
    sound?.update(drive, intent, events, picture.stage, seconds);
    picture.watch.run(() => picture.draw(drive, intent.throttle < 0, seconds));

    if (veiled) {
      // The first picture has been drawn, however long that took.
      veil(false);
    }

    opening.drive(picture.stage, seconds);
    panel.update(drive, picture.cost, seconds);
    hud.tell(events, run);
    hud.update(run, seconds);

    if (events.some(({ type }) => type === 'over') && scenes.open) {
      panel.say('');
    }

    scenes.update(seconds, run.best);
    times?.update(took, picture.eased);
  });
}
