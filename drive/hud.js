import { write } from './panel.js';
import { CLOCK, DARED, NITRO, worth } from './run.js';
import { TIERS } from './slide.js';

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
 * @property {() => void} onMenu
 * @property {(text: string, seconds: number, who?: string) => void} say
 */

/** @type {Readonly<Record<import('./run.js').DareKind, (goal: number) => string>>} */
const DARES = Object.freeze({
  overtakes: (goal) => `overtake ${goal} cars`,
  closes: (goal) => `${goal} close calls, so leave the lane late`,
  nitros: () => 'fire the nitro',
  threads: () => 'slip between two cars',
  clean: () => 'not one bump',
  drifts: (goal) => `drift ${goal} times, till blue sparks fly`,
  rams: (goal) => `ram Vex ${goal} times, with nitro`,
});
/** The same in short, for under the clock. @type {Readonly<Record<import('./run.js').DareKind, string>>} */
const SHORT = Object.freeze({ overtakes: 'Overtake', closes: 'Close calls', nitros: 'Fire the nitro', threads: 'Slip between two', clean: 'Not one bump', drifts: 'Drift', rams: 'Ram Vex' });
/** How long a cheer stays, and for how long a lesser one may not take its place. */
const CHEER = 1.3;
const TAKEN = Object.freeze({ nitro: 'Nitro up!', shield: 'Shield!', time: `+${CLOCK} s`, token: '' });
/** What a drift is called, by what it was worth. */
const DRIFTS = Object.freeze(['', 'Drift!', 'Hot drift!', 'Perfect drift!']);
/** So often is one told how to drift, as long as one has not. */
const TOLD = 3;
const LOW = 10;
/** The same for hunters, in meters. */
const CLOSE = 28;
/** The button takes the focus only once nobody can still be stamping on the nitro. */
const CALM = 0.9;

/** @param {Dare} dare */
export const tellDare = ({ kind, goal }) => DARES[kind](goal);
const grouped = (/** @type {number} */ number) => String(number).replace(/\B(?=(\d{3})+$)/g, ',');

export class Hud {
  /** @param {Document} document @param {Wants} wants */
  constructor(document, { onFire, onAgain, onRoam, onMenu, say }) {
    const find = (/** @type {string} */ name) => /** @type {HTMLElement} */ (document.querySelector(`[data-${name}]`));
    this.say = say;
    this.run = find('run');
    this.clock = find('clock');
    this.way = find('way');
    this.dare = find('dare');
    this.points = find('points');
    this.worth = find('worth');
    this.nitro = /** @type {HTMLButtonElement} */ (find('nitro'));
    this.slide = find('slide');
    /** How often one is still to be told how to drift. */
    this.teaches = TOLD;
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
    document.querySelectorAll('[data-menu]').forEach((button) => button.addEventListener('click', onMenu));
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
        this.sayLeg(event.leg, run);
      } else if (event.type === 'close') {
        this.cheer(`Close! +${event.points}`, 1);
      } else if (event.type === 'thread') {
        this.cheer(`Threaded! +${event.points}`, 2);
      } else if (event.type === 'dare') {
        this.cheer(`Dare done! +${event.seconds} s`, 3, 'time');
      } else if (event.type === 'gate') {
        this.cheer(event.seconds > 0 ? `Checkpoint +${event.seconds} s` : 'Checkpoint', 4, 'time');
        this.sayLeg(event.leg, run);
      } else if (event.type === 'radio') {
        // Long enough to read it while driving.
        this.say(event.text, 2 + event.text.length * 0.055, event.who);
      } else if (event.type === 'ram') {
        this.cheer('Rammed!', 4);
      } else if (event.type === 'slip') {
        this.cheer(event.saved ? 'Shield saved you!' : 'Oil!', 3, event.saved ? 'good' : 'bad');
      } else if (event.type === 'bump' && run.state === 'on') {
        this.cheer('Bump!', 2, 'bad');

        if (!this.warned && !run.mission) {
          this.warned = true;
          this.say('Change lanes to overtake', 3);
        }
      } else if (event.type === 'nitro') {
        this.cheer(event.full ? 'Overdrive!' : 'Nitro!', event.full ? 3 : 2, event.full ? 'good' : 'time');
      } else if (event.type === 'filled' && event.full) {
        this.say('Nitro full: fire it to smash through', 3);
      } else if (event.type === 'take' && event.kind !== 'token') {
        this.cheer(TAKEN[event.kind], 2, 'time');
      } else if (event.type === 'bend' && !run.mission && this.teaches > 0) {
        this.teaches -= 1;
        this.say(`Bend ahead: hold ${event.way < 0 ? 'left' : 'right'} to drift`, 3);
      } else if (event.type === 'drift') {
        this.teaches = 0;
        this.cheer(DRIFTS[event.tier], 1 + event.tier);
      } else if (event.type === 'jump') {
        this.cheer('Jump!', 2);
      } else if (event.type === 'bounce') {
        this.cheer('Bounce!', 3);
      } else if (event.type === 'land' && event.over > 0) {
        this.cheer(event.over === 1 ? 'Over the top!' : `Over ${event.over} cars!`, 3);
      } else if (event.type === 'smash') {
        this.cheer(event.nitro ? 'Smash!' : 'Shield saved you!', 3);
      } else if (event.type === 'over' && !run.mission) {
        this.finish(run, event.record);
      }
    }
  }

  /** What a leg of the endless run is about; a chapter has said so already. @param {string} leg @param {Run} run */
  sayLeg(leg, { now }) {
    if (now.dare) {
      this.say(`${leg} · Dare: ${tellDare(now.dare)}`, 5);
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

  /** @param {Run} run */
  dareOf({ now: { dare }, done }) {
    return dare ? `${SHORT[dare.kind]}${dare.goal > 1 ? ` ${done}/${dare.goal}` : ''} · +${DARED} s` : '';
  }

  /** @param {Run} run @param {number} seconds since the last time */
  update(run, seconds) {
    const { state, clock, nitro, drive, mission } = run;
    const hunted = state === 'on' && mission?.hunted;
    this.run.dataset.state = state;
    this.run.toggleAttribute('data-hunted', Boolean(hunted));
    write(this.clock, hunted ? `${Math.ceil(mission.lead)} m` : clock > 0 && clock < LOW ? clock.toFixed(1) : String(Math.ceil(clock)));
    this.run.toggleAttribute('data-low', state === 'on' && (hunted ? mission.lead < CLOSE : clock < LOW));
    this.way.style.setProperty('--along', run.along.toFixed(3));
    write(this.dare, state === 'ready' ? 'Move to start' : mission ? mission.told : run.met ? `Dare done · +${DARED} s` : this.dareOf(run));
    this.run.toggleAttribute('data-met', run.met);

    if (state !== 'over' && !this.result.hidden) {
      this.result.hidden = true;
    }

    write(this.points, grouped(run.points));
    write(this.worth, `×${worth(drive.streak)}`);
    this.worth.toggleAttribute('data-more', worth(drive.streak) > 1);

    const { way, tier, charge } = drive.slide;
    const from = TIERS[tier - 1] ?? 0;
    this.slide.toggleAttribute('data-on', way !== 0);
    this.slide.dataset.tier = String(tier);
    this.slide.style.setProperty('--charge', (tier < TIERS.length ? (charge - from) / (TIERS[tier] - from) : 1).toFixed(2));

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
