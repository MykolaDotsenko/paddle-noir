import { MATCH_CATALOG } from './src/catalog.js';
import { GAME_CONFIG } from './src/config.js';
import { ABYSS } from './src/depths.js';
import { AudioOutput } from './src/adapters/audio-output.js';
import { BrowserDevice } from './src/adapters/browser-device.js';
import { BrowserFrameScheduler } from './src/adapters/browser-frame-scheduler.js';
import { CanvasRenderer } from './src/adapters/canvas-renderer.js';
import { DomDen } from './src/adapters/dom-den.js';
import { DomGameView } from './src/adapters/dom-game-view.js';
import { DomHangar } from './src/adapters/dom-hangar.js';
import { DomSignalLog } from './src/adapters/dom-signal-log.js';
import { Haptics } from './src/adapters/haptics.js';
import { InputController } from './src/adapters/input-controller.js';
import { LocalPreferences } from './src/adapters/local-preferences.js';
import { MusicPlayer } from './src/adapters/music-player.js';
import { MUSIC_TRACKS } from './src/adapters/music-tracks.js';
import { SoundBoard } from './src/adapters/sound-board.js';
import { WakeLock } from './src/adapters/wake-lock.js';
import { GameController } from './src/application/game-controller.js';
import { GAME_COMMAND } from './src/application/ports.js';
import { WARP_STORY } from './src/domain/warp-story.js';
// Browser globals are resolved here, once, and injected everywhere else.

/**
 * @template {Element} T
 * @param {string} selector
 * @param {{ new (): T }} type
 * @returns {T}
 */
function requireElement(selector, type) {
  const element = document.querySelector(selector);

  if (!(element instanceof type)) {
    throw new Error(`Paddle Noir could not start because ${selector} is missing from the page.`);
  }

  return element;
}

const arena = requireElement('[data-arena]', HTMLElement);
const canvas = requireElement('[data-game-canvas]', HTMLCanvasElement);
const preferences = new LocalPreferences(window);
preferences.connect();
const scheduler = new BrowserFrameScheduler(window);
const renderer = new CanvasRenderer({ canvas, window, scheduler, config: GAME_CONFIG, preferences, highScores: MATCH_CATALOG.highScores });
const haptics = new Haptics({ navigator: window.navigator, preferences });
const device = new BrowserDevice({ navigator: window.navigator, document, location: window.location });
const audio = new AudioOutput(window);
const music = new MusicPlayer({ audio, timers: window, preferences });

const controller = new GameController({
  catalog: MATCH_CATALOG,
  preferences,
  renderer,
  input: new InputController({ surface: arena, board: canvas, window, document, config: GAME_CONFIG }),
  view: new DomGameView({
    root: arena, board: canvas, preferences, canVibrate: haptics.supported, device,
    tracks: MUSIC_TRACKS, previewTrack: (track) => music.preview(track), timers: window, sign: (sign, kind) => renderer.sign(sign, kind),
  }),
  scheduler,
  feedback: [
    renderer,
    new SoundBoard({ audio, preferences }),
    music,
    haptics,
    new WakeLock(window.navigator),
  ],
  // A fresh seed per match keeps power-ups unpredictable; the core itself stays deterministic.
  seed: () => Math.floor(Math.random() * 2 ** 31),
});

// The hangar and the den save what the player picks and have the menu drawn again, so the next
// game is played with it; the Signal Log keeps the story between cups.
const redraw = () => controller.handleCommand(GAME_COMMAND.RESET);
const hangar = new DomHangar({ root: arena, catalog: MATCH_CATALOG.hangar, preferences, portrait: (stand, loadout) => renderer.portrait(stand, loadout), onChange: redraw });
controller.connect();
hangar.connect();
new DomSignalLog({ root: arena, story: WARP_STORY, decals: MATCH_CATALOG.hangar.decals, preferences }).connect();
new DomDen({ root: arena, rules: ABYSS, preferences, portrait: (canvas, creature) => renderer.creature(canvas, creature), timers: window, onChange: redraw }).connect();
