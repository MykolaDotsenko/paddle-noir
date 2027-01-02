import { LAST_STAGE } from './stages.js';

/**
 * The driver's hands: the arrows and WASD, a finger or the mouse on the road, and the digits
 * that change the stage of the picture. T opens the table of times, Q and M switch the sound and
 * the music, N puts on the next song. Space fires the nitro, Enter begins another run, G holds the
 * throttle down by itself.
 *
 * On a phone one thumb does it all, and the throttle holds itself: a tap or a swipe changes lanes,
 * a swipe up fires the nitro, and pulling down brakes. A gamepad does as well. Whoever keeps holding
 * the way a bend goes, by whatever it is, drifts.
 *
 * Keys are told by where they are, not by what they type, so they work in any keyboard layout.
 *
 * @import { Gamepads } from './gamepad.js'
 * @import { Intent } from './rules.js'
 *
 * @typedef {object} Finger
 * @property {number} id
 * @property {number} x where the last change of lane is measured from
 * @property {number} startX
 * @property {number} startY
 * @property {number} at when it came down
 * @property {boolean} moved whether it is a drag by now
 * @property {number} way the side it has last gone to, and still holds
 * @property {'tap' | 'swipe' | 'flick' | null} did what it has already done: changed a lane by staying or by going aside, or fired the nitro
 */

/** @type {Readonly<Record<string, 'left' | 'right' | 'faster' | 'brake' | 'fire'>>} */
const KEYS = Object.freeze({
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'faster', KeyW: 'faster', ArrowDown: 'brake', KeyS: 'brake', Space: 'fire', ShiftLeft: 'fire', ShiftRight: 'fire',
});
/** A finger that goes this far sideways, in CSS pixels, changes a lane; so much on, and it changes another. Kept there it holds that way, until it comes back by so much. */
const SWIPE = Object.freeze({ first: 24, next: 52, back: 16 });
/** This far up, and more so than sideways, fires the nitro. */
const FLICK = 44;
/** Down by less than this does nothing; by this much more it is all the way. */
const SLACK = 18;
const PULL = 60;
/** A finger that has not moved farther than this is a tap: once it is lifted, or when it has stayed so long. */
const TAP = Object.freeze({ far: 10, long: 150 });
/** No more changes of lane than this wait their turn. */
const MOST = 2;
/** @typedef {'times' | 'sound' | 'music' | 'next' | 'again' | 'auto'} Wish */
/** @type {Readonly<Record<string, Wish>>} */
const WISHES = Object.freeze({ KeyT: 'times', KeyQ: 'sound', KeyM: 'music', KeyN: 'next', Enter: 'again', KeyG: 'auto' });

export class Controls {
  /**
   * @param {object} parts
   * @param {EventTarget} parts.window where keys are heard
   * @param {HTMLElement} parts.road what a finger drives on
   * @param {(stage: number) => void} parts.onStage
   * @param {(wish: Wish) => void} [parts.onWish] what else the keys ask for
   * @param {Pick<Gamepads, 'read'>} [parts.gamepads]
   */
  constructor({ window, road, onStage, onWish, gamepads }) {
    this.gamepads = gamepads;
    /** Whether the throttle holds itself. */
    this.auto = false;
    this.road = road;
    this.onStage = onStage;
    this.onWish = onWish;
    /** @type {Set<string>} */
    this.held = new Set();
    /** @type {number[]} */
    this.shifts = [];
    /** @type {Finger | null} */
    this.finger = null;
    this.pull = 0;
    this.fires = false;

    window.addEventListener('keydown', (event) => this.press(/** @type {KeyboardEvent} */ (event)));
    window.addEventListener('keyup', (event) => this.held.delete(/** @type {KeyboardEvent} */ (event).code));
    window.addEventListener('blur', () => this.release());
    road.addEventListener('pointerdown', (event) => this.touch(event));
    road.addEventListener('pointermove', (event) => this.drag(event));
    road.addEventListener('pointerup', (event) => this.lift(event, true));
    road.addEventListener('pointercancel', (event) => this.lift(event, false));
  }

  /**
   * @param {number} [now] in milliseconds, by the clock events are stamped with
   * @returns {Intent & { fire: boolean }} what is asked for now; each change of lane, and the nitro, is told once
   */
  read(now = 0) {
    if (this.finger && now - this.finger.at >= TAP.long) {
      this.tap(this.finger);
    }

    const pad = this.gamepads?.read();

    if (pad?.way) {
      this.change(pad.way);
    }

    if (pad?.again) {
      this.onWish?.('again');
    }

    const holds = (/** @type {string} */ what) => [...this.held].some((code) => KEYS[code] === what);
    const keys = holds('brake') ? -1 : holds('faster') ? 1 : 0;
    const fire = this.fires || pad?.fire === true;
    this.fires = false;
    // Of two that are held the one pressed last counts.
    const turning = [...this.held].map((code) => KEYS[code]).filter((what) => what === 'left' || what === 'right').at(-1);
    const lean = turning ? (turning === 'left' ? -1 : 1) : pad?.lean || this.finger?.way || 0;
    return { throttle: keys || pad?.throttle || this.pull || (this.auto ? 1 : 0), shift: this.shifts.shift() ?? 0, lean, fire };
  }

  fire() {
    this.fires = true;
  }

  release() {
    this.held.clear();
    this.fires = false;
    this.finger = null;
    this.pull = 0;
  }

  /** @param {number} way */
  change(way) {
    if (this.shifts.length < MOST) {
      this.shifts.push(way);
    }
  }

  /** @param {KeyboardEvent} event */
  press(event) {
    const { code, repeat, ctrlKey, metaKey, altKey } = event;

    if (ctrlKey || metaKey || altKey) {
      return;
    }

    const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);

    if (digit && Number(digit[1]) <= LAST_STAGE) {
      if (!repeat) {
        this.onStage(Number(digit[1]));
      }
      return;
    }

    // A button that has the focus keeps its own Enter and space bar.
    const onButton = event.target instanceof Object && 'type' in event.target;

    if (WISHES[code]) {
      if (!repeat && !(onButton && code === 'Enter')) {
        this.onWish?.(WISHES[code]);
      }
      return;
    }

    if (!KEYS[code] || (code === 'Space' && onButton)) {
      return;
    }

    event.preventDefault();

    if (!repeat) {
      this.held.add(code);

      if (KEYS[code] === 'left' || KEYS[code] === 'right') {
        this.change(KEYS[code] === 'left' ? -1 : 1);
      } else if (KEYS[code] === 'fire') {
        this.fire();
      } else if (KEYS[code] === 'faster') {
        // Whoever takes the throttle has it.
        this.auto = false;
      }
    }
  }

  /** @param {PointerEvent} event */
  touch({ pointerId, clientX, clientY, timeStamp, button }) {
    if (this.finger || button > 0) {
      return;
    }

    this.finger = { id: pointerId, x: clientX, startX: clientX, startY: clientY, at: timeStamp, moved: false, way: 0, did: null };
    this.auto = true;
    this.road.setPointerCapture?.(pointerId);
  }

  /** @param {PointerEvent} event */
  drag({ pointerId, clientX, clientY }) {
    const { finger } = this;

    if (finger?.id !== pointerId) {
      return;
    }

    finger.moved ||= Math.hypot(clientX - finger.startX, clientY - finger.startY) > TAP.far;

    const [aside, up] = [clientX - finger.x, finger.startY - clientY];

    if (Math.abs(aside) >= (finger.did ? SWIPE.next : SWIPE.first) && Math.abs(aside) > Math.abs(up)) {
      this.change(Math.sign(aside));
      Object.assign(finger, { x: clientX, did: 'swipe', way: Math.sign(aside) });
    } else if ((finger.did ?? 'tap') === 'tap' && up >= FLICK && up > Math.abs(aside)) {
      this.fire();
      finger.did = 'flick';
    }

    if (finger.way !== 0 && -aside * finger.way > SWIPE.back) {
      // Part of the way back is enough to let go.
      finger.way = 0;
    }

    this.pull = -Math.min(1, Math.max(0, -up - SLACK) / PULL);
  }

  /** A finger on one side of the road is a change of lane to that side. @param {Finger} finger */
  tap(finger) {
    if (!finger.moved && !finger.did) {
      const { left, width } = this.road.getBoundingClientRect();
      finger.way = finger.startX < left + width / 2 ? -1 : 1;
      finger.did = 'tap';
      this.change(finger.way);
    }
  }

  /** @param {PointerEvent} event @param {boolean} done whether it was lifted, not taken away */
  lift({ pointerId }, done) {
    const { finger } = this;

    if (finger?.id !== pointerId) {
      return;
    }

    if (done) {
      this.tap(finger);
    }

    this.finger = null;
    this.pull = 0;
  }
}
