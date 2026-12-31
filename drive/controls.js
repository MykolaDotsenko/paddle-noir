import { LAST_STAGE } from './stages.js';

/**
 * The driver's hands: the arrows and WASD, a finger or the mouse on the road, and the digits
 * that change the stage of the picture. T opens the table of times, Q and M switch the sound and
 * the music, N puts on the next song. Space fires the turbo, Enter begins another run.
 *
 * On a phone one thumb does it all: a tap or a swipe changes lanes, holding the finger down is the
 * throttle, and pulling it down the brake.
 *
 * Keys are told by where they are, not by what they type, so they work in any keyboard layout.
 *
 * @import { Intent } from './rules.js'
 *
 * @typedef {object} Finger
 * @property {number} id
 * @property {number} x where the last change of lane is measured from
 * @property {number} startX
 * @property {number} startY
 * @property {number} at when it came down
 * @property {boolean} moved whether it is a drag by now
 */

/** @type {Readonly<Record<string, 'left' | 'right' | 'faster' | 'brake' | 'fire'>>} */
const KEYS = Object.freeze({
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'faster', KeyW: 'faster', ArrowDown: 'brake', KeyS: 'brake', Space: 'fire', ShiftLeft: 'fire', ShiftRight: 'fire',
});
/** A finger that goes this far sideways, in CSS pixels, changes a lane; on, and it changes another. */
const SWIPE = 38;
/** Up or down by less than this does nothing; by this much more it is all the way. */
const SLACK = 22;
const PULL = 90;
const TAP = Object.freeze({ far: 12, long: 280 });
/** No more changes of lane than this wait their turn. */
const MOST = 2;
/** @typedef {'times' | 'sound' | 'music' | 'next' | 'again'} Wish */
/** @type {Readonly<Record<string, Wish>>} */
const WISHES = Object.freeze({ KeyT: 'times', KeyQ: 'sound', KeyM: 'music', KeyN: 'next', Enter: 'again' });

export class Controls {
  /**
   * @param {object} parts
   * @param {EventTarget} parts.window where keys are heard
   * @param {HTMLElement} parts.road what a finger drives on
   * @param {(stage: number) => void} parts.onStage
   * @param {(wish: Wish) => void} [parts.onWish] what else the keys ask for
   */
  constructor({ window, road, onStage, onWish }) {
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
   * @returns {Intent & { fire: boolean }} what is asked for now; each change of lane, and the turbo, is told once
   */
  read(now = 0) {
    const holds = (/** @type {string} */ what) => [...this.held].some((code) => KEYS[code] === what);
    const keys = holds('brake') ? -1 : holds('faster') ? 1 : 0;
    // A finger that stays is the throttle, but not before it can no longer be a tap.
    const thumb = this.pull < 0 ? this.pull : this.finger && now - this.finger.at >= TAP.long ? 1 : this.pull;
    const fire = this.fires;
    this.fires = false;
    return { throttle: keys === 0 ? thumb : keys, shift: this.shifts.shift() ?? 0, fire };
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
      }
    }
  }

  /** @param {PointerEvent} event */
  touch({ pointerId, clientX, clientY, timeStamp, button }) {
    if (this.finger || button > 0) {
      return;
    }

    this.finger = { id: pointerId, x: clientX, startX: clientX, startY: clientY, at: timeStamp, moved: false };
    this.road.setPointerCapture?.(pointerId);
  }

  /** @param {PointerEvent} event */
  drag({ pointerId, clientX, clientY }) {
    const { finger } = this;

    if (finger?.id !== pointerId) {
      return;
    }

    finger.moved ||= Math.hypot(clientX - finger.startX, clientY - finger.startY) > TAP.far;

    if (Math.abs(clientX - finger.x) >= SWIPE) {
      this.change(Math.sign(clientX - finger.x));
      finger.x = clientX;
    }

    const up = finger.startY - clientY;
    this.pull = Math.sign(up) * Math.min(1, Math.max(0, Math.abs(up) - SLACK) / PULL);
  }

  /** @param {PointerEvent} event @param {boolean} done whether it was lifted, not taken away */
  lift({ pointerId, clientX, timeStamp }, done) {
    const { finger } = this;

    if (finger?.id !== pointerId) {
      return;
    }

    // A tap on one side of the road is a change of lane to that side.
    if (done && !finger.moved && timeStamp - finger.at < TAP.long) {
      const { left, width } = this.road.getBoundingClientRect();
      this.change(clientX < left + width / 2 ? -1 : 1);
    }

    this.finger = null;
    this.pull = 0;
  }
}
