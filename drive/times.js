/**
 * The table of what each pass of a frame takes, over the street. It opens and closes with T, or
 * with a tap on the line that tells the draw calls.
 *
 * @import { Stopwatch } from './stopwatch.js'
 * @import { Ease } from './pace.js'
 */

/** It is written anew this often, in seconds: faster than that nobody reads it. */
const OFTEN = 0.5;
/** Frames are averaged over about as many. */
const SPAN = 30;

export class Times {
  /** @param {Document} document @param {Stopwatch} watch */
  constructor(document, watch) {
    const find = (/** @type {string} */ name) => /** @type {HTMLElement} */ (document.querySelector(`[data-${name}]`));
    this.document = document;
    this.watch = watch;
    this.table = find('times');
    this.button = find('cost');
    this.head = find('times-head');
    this.body = find('times-body');
    this.left = 0;
    this.frame = 0;
    this.button.addEventListener('click', () => this.toggle());
  }

  toggle() {
    const open = this.table.hidden === true;
    this.table.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    this.watch.turn(open);
    this.left = 0;
    this.head.textContent = 'Measuring…';
    this.body.replaceChildren();
  }

  /** @param {number} took milliseconds since the last frame @param {Ease} eased what is drawn by */
  update(took, { sharp, spare }) {
    // A pause is no frame.
    if (took < 3000) {
      this.frame += (took - this.frame) / (this.frame === 0 ? 1 : SPAN);
    }

    this.left -= took / 1000;

    if (this.table.hidden || this.left > 0) {
      return;
    }

    const report = this.watch.report();

    if (!report) {
      return;
    }

    this.left = OFTEN;
    const { byCard, script, rows } = report;
    const all = rows.reduce((sum, { ms }) => sum + ms, 0);
    this.head.textContent = `Frame ${this.frame.toFixed(1)} ms · resolution ${Math.round(sharp * 100)}%${spare ? ', no extras' : ''}`;
    this.body.replaceChildren(
      ...rows.map(({ name, ms, calls }) => this.row(name, ms, all, calls)),
      this.row('All passes', all, all, rows.reduce((sum, { calls }) => sum + calls, 0)),
      // Where the page waits for each pass, the wait is in the script's time as well.
      ...(byCard ? [this.row('Script', script)] : []),
    );
  }

  /** @param {string} name @param {number} ms @param {number} [all] @param {number} [calls] */
  row(name, ms, all, calls) {
    const row = this.document.createElement('tr');
    const cells = [name, ms.toFixed(1), all ? `${Math.round((ms / all) * 100)}%` : '', calls === undefined ? '' : String(Math.round(calls))];
    row.append(...cells.map((text, at) => {
      const cell = this.document.createElement(at === 0 ? 'th' : 'td');
      cell.textContent = text;
      return cell;
    }));
    return row;
  }
}
