import { write } from './panel.js';
import { CLOCK, DARED, NITRO, worth } from './run.js';

/**
 * What is written over the street of a run: the clock and the way to the next gate, the dare, the
 * points, the nitro's button, what has just gone well, and how it all came out.
 *
 * @import { DriveEvent } from './rules.js'
 * @import { Dare, Run, RunEvent } from './run.js'
 *
 * @typedef {object} Wants
 * @property {() => void} onFire
 * @property {() => void} onAgain
 * @property {() => void} onRoam
 * @property {(text: string, seconds: number) => void} say
 */

/** @type {Readonly<Record<import('./run.js').DareKind, (goal: number) => string>>} */
const DARES = Object.freeze({
  overtakes: (goal) => `overtake ${goal} cars`,
  closes: (goal) => `${goal} close calls, so leave the lane late`,
  nitros: () => 'fire the nitro',
  threads: () => 'slip between two cars',
  clean: () => 'not one bump',
});
/** The same in short, for under the clock. @type {Readonly<Record<import('./run.js').DareKind, string>>} */
const SHORT = Object.freeze({ overtakes: 'Overtake', closes: 'Close calls', nitros: 'Fire the nitro', threads: 'Slip between two', clean: 'Not one bump' });
/** How long a cheer stays, and for how long a lesser one may not take its place. */
const CHEER = 1.3;
const TAKEN = Object.freeze({ nitro: 'Nitro up!', shield: 'Shield!', time: `+${CLOCK} s` });
const LOW = 10;
/** The button takes the focus only once nobody can still be stamping on the nitro. */
const CALM = 0.9;

/** @param {Dare} dare */
export const tellDare = ({ kind, goal }) => DARES[kind](goal);
const grouped = (/** @type {number} */ number) => String(number).replace(/\B(?=(\d{3})+$)/g, ',');

export class Hud {
  /** @param {Document} document @param {Wants} wants */
  constructor(document, { onFire, onAgain, onRoam, say }) {
    const find = (/** @type {string} */ name) => /** @type {HTMLElement} */ (document.querySelector(`[data-${name}]`));
    this.say = say;
    this.run = find('run');
    this.clock = find('clock');
    this.way = find('way');
    this.dare = find('dare');
    this.points = find('points');
    this.worth = find('worth');
    this.nitro = /** @type {HTMLButtonElement} */ (find('nitro'));
    this.cheers = find('cheer');
    this.result = find('result');
    this.title = find('result-title');
    this.total = find('result-points');
    this.best = find('result-best');
    this.list = ['gates', 'way-long', 'passed', 'closes', 'chain'].map((name) => find(`result-${name}`));
    this.begin = find('begin');
    this.again = find('again');
    this.left = 0;
    this.rank = 0;
    this.focus = 0;
    /** Whether this run has been told how not to bump. */
    this.warned = false;

    // At once under a finger; the click that follows it says nothing new, one from the keyboard does.
    this.nitro.addEventListener('pointerdown', onFire);
    this.nitro.addEventListener('click', (event) => event.detail === 0 && onFire());
    this.again.addEventListener('click', onAgain);
    this.begin.addEventListener('click', onAgain);
    find('roam').addEventListener('click', onRoam);
  }

  /** @param {string} text @param {number} rank what matters more takes the place of what matters less @param {string} [tone] */
  cheer(text, rank, tone = 'good') {
    if (this.left > 0 && rank < this.rank) {
      return;
    }

    const { cheers } = this;
    this.left = CHEER;
    this.rank = rank;
    cheers.textContent = text;
    cheers.dataset.tone = tone;
    // Read in between, so that the animation begins anew.
    cheers.classList.remove('is-up');
    void cheers.offsetWidth;
    cheers.classList.add('is-up');
  }

  /** @param {readonly (DriveEvent | RunEvent)[]} events @param {Run} run */
  tell(events, run) {
    for (const event of events) {
      if (event.type === 'start') {
        this.result.hidden = true;
        this.warned = false;
        this.cheer('Go!', 3);
        this.say(`${event.leg} · Dare: ${tellDare(run.now.dare)}`, 5);
      } else if (event.type === 'close') {
        this.cheer(`Close! +${event.points}`, 1);
      } else if (event.type === 'thread') {
        this.cheer(`Threaded! +${event.points}`, 2);
      } else if (event.type === 'dare') {
        this.cheer(`Dare done! +${event.seconds} s`, 3, 'time');
      } else if (event.type === 'gate') {
        this.cheer(`Checkpoint +${event.seconds} s`, 4, 'time');
        this.say(`${event.leg} · Dare: ${tellDare(run.now.dare)}`, 5);
      } else if (event.type === 'bump' && run.state === 'on') {
        this.cheer('Bump!', 2, 'bad');

        if (!this.warned) {
          this.warned = true;
          this.say('Change lanes to overtake', 3);
        }
      } else if (event.type === 'nitro') {
        this.cheer(event.full ? 'Overdrive!' : 'Nitro!', event.full ? 3 : 2, event.full ? 'good' : 'time');
      } else if (event.type === 'filled' && event.full) {
        this.say('Nitro full: fire it to smash through', 3);
      } else if (event.type === 'take') {
        this.cheer(TAKEN[event.kind], 2, 'time');
      } else if (event.type === 'jump') {
        this.cheer('Jump!', 2);
      } else if (event.type === 'bounce') {
        this.cheer('Bounce!', 3);
      } else if (event.type === 'land' && event.over > 0) {
        this.cheer(event.over === 1 ? 'Over the top!' : `Over ${event.over} cars!`, 3);
      } else if (event.type === 'smash') {
        this.cheer(event.nitro ? 'Smash!' : 'Shield saved you!', 3);
      } else if (event.type === 'over') {
        this.finish(run, event.record);
      }
    }
  }

  /** @param {Run} run @param {boolean} record */
  finish(run, record) {
    write(this.title, record ? 'New record!' : 'Time’s up');
    write(this.total, grouped(run.points));
    write(this.best, record ? 'Your best run yet' : run.best > 0 ? `Best ${grouped(run.best)}` : 'Change lanes to overtake');
    const { overtaken, best } = run.drive;
    [run.gates, `${(run.length / 1000).toFixed(1)} km`, overtaken, run.closes, best].forEach((value, at) => write(this.list[at], String(value)));
    this.result.hidden = false;
    this.focus = CALM;
    this.say('', 0);
  }

  /** @param {Run} run @param {number} seconds since the last time */
  update(run, seconds) {
    const { state, clock, now, nitro, drive } = run;
    this.run.dataset.state = state;
    write(this.clock, clock > 0 && clock < LOW ? clock.toFixed(1) : String(Math.ceil(clock)));
    this.run.toggleAttribute('data-low', state === 'on' && clock < LOW);
    this.way.style.setProperty('--along', run.along.toFixed(3));
    write(this.dare, state === 'ready' ? 'Move to start' : run.met ? `Dare done · +${DARED} s` : `${SHORT[now.dare.kind]}${now.dare.goal > 1 ? ` ${run.done}/${now.dare.goal}` : ''} · +${DARED} s`);
    this.run.toggleAttribute('data-met', run.met);

    if (state !== 'over' && !this.result.hidden) {
      this.result.hidden = true;
    }

    write(this.points, grouped(run.points));
    write(this.worth, `×${worth(drive.streak)}`);
    this.worth.toggleAttribute('data-more', worth(drive.streak) > 1);

    const burns = drive.nitro > 0;
    this.nitro.style.setProperty('--full', (burns ? drive.nitro / (drive.smashing ? NITRO.over : NITRO.seconds) : nitro).toFixed(3));
    this.nitro.toggleAttribute('data-ready', !burns && nitro >= NITRO.least);
    this.nitro.toggleAttribute('data-burns', burns);
    this.nitro.toggleAttribute('data-full', nitro === 1 || drive.smashing);

    if (this.left > 0) {
      this.left -= seconds;

      if (this.left <= 0) {
        this.cheers.classList.remove('is-up');
      }
    }

    if (this.focus > 0) {
      this.focus -= seconds;

      if (this.focus <= 0 && !this.result.hidden) {
        this.again.focus({ preventScroll: true });
      }
    }
  }
}
