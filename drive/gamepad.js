/**
 * A gamepad at the wheel, by the standard layout: the left stick or the cross changes lanes, the
 * right trigger is the throttle and the left one the brake, A, X or either shoulder fires the
 * nitro, and Start or A begins another run.
 *
 * @typedef {{ buttons: readonly { pressed: boolean, value: number }[], axes: readonly number[] }} Pad
 * @typedef {{ way: number, lean: number, throttle: number, fire: boolean, again: boolean }} Asked
 */

const BUTTONS = Object.freeze({ fire: [0, 2, 4, 5], again: [0, 9], left: 14, right: 15, up: 12, down: 13, brake: 6, faster: 7 });
/** The stick has to go this far to change a lane, and come back this far to change another. */
const STICK = Object.freeze({ over: 0.55, back: 0.3 });
const DEAD = 0.08;

export class Gamepads {
  /** @param {() => readonly (Pad | null)[]} look at what is plugged in */
  constructor(look) {
    this.look = look;
    this.leans = 0;
    this.fires = false;
    this.begins = false;
  }

  /** @returns {Asked | null} what is asked for now, nothing without a gamepad; each press is told once */
  read() {
    const pad = this.look().find((one) => one !== null && one.buttons.length > 9);

    if (!pad) {
      return null;
    }

    const { buttons, axes } = pad;
    const holds = (/** @type {number} */ at) => buttons[at]?.pressed === true;
    const pulled = (/** @type {number} */ at) => {
      const value = buttons[at]?.value ?? 0;
      return value > DEAD ? value : 0;
    };
    const stick = axes[0] ?? 0;
    const cross = Number(holds(BUTTONS.right)) - Number(holds(BUTTONS.left));
    const leans = cross || (Math.abs(stick) > (this.leans === 0 ? STICK.over : STICK.back) ? Math.sign(stick) : 0);
    const way = leans !== this.leans ? leans : 0;
    this.leans = leans;

    const [fires, begins] = [BUTTONS.fire.some(holds), BUTTONS.again.some(holds)];
    const [fire, again] = [fires && !this.fires, begins && !this.begins];
    this.fires = fires;
    this.begins = begins;

    const brake = Math.max(pulled(BUTTONS.brake), Number(holds(BUTTONS.down)));
    return { way, lean: leans, throttle: brake > 0 ? -brake : Math.max(pulled(BUTTONS.faster), Number(holds(BUTTONS.up))), fire, again };
  }
}
