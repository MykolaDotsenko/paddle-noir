import { tellAim } from './mission.js';
import { CHAPTERS, LIVERIES } from './story.js';

/**
 * What stands between two drives: the menu, and before and after a chapter who says what. All of it
 * is one dialog that is filled anew, while the car drives itself down the street behind it.
 *
 * @import { Mission } from './mission.js'
 * @import { Progress } from './progress.js'
 * @import { Line } from './story.js'
 *
 * @typedef {{ text: string, act: () => void }} Choice
 * @typedef {{ text: string, met?: boolean }} Goal
 *
 * @typedef {object} Scene
 * @property {string} kicker
 * @property {string} title
 * @property {string} [text]
 * @property {readonly Line[]} [lines]
 * @property {readonly Goal[]} [goals]
 * @property {readonly Choice[]} choices the first is the one to take
 *
 * @typedef {object} Wants
 * @property {(chapter: number) => void} onDrive
 * @property {() => void} onEndless
 * @property {() => void} onRoam
 */

/** Whoever was still stamping on the nitro does not skip the end. In seconds. */
const CALM = 0.7;

export class Scenes {
  /** @param {Document} document @param {Progress} progress @param {Wants} wants */
  constructor(document, progress, wants) {
    const find = (/** @type {string} */ name) => /** @type {HTMLElement} */ (document.querySelector(`[data-${name}]`));
    this.document = document;
    this.progress = progress;
    this.wants = wants;
    this.root = find('drive');
    this.whole = find('scene');
    this.kicker = find('scene-kicker');
    this.title = find('scene-title');
    this.text = find('scene-text');
    this.lines = find('scene-lines');
    this.goals = find('scene-goals');
    this.chapters = find('scene-chapters');
    this.colors = find('scene-colors');
    this.choices = find('scene-choices');
    this.calm = 0;
    this.best = 0;
    /** @type {(() => void) | null} */
    this.first = null;
  }

  get open() {
    return !this.whole.hidden;
  }

  /** @param {number} best points of the endless run */
  home(best) {
    this.best = best;
    const { progress, wants } = this;
    const { next } = progress;
    const all = next === CHAPTERS.length;
    this.show({
      kicker: 'Paddle Noir',
      title: 'Street',
      text: all ? 'The Last Arcade is saved. There are still stars to be had.' : next > 0 ? 'The night is not over yet.' : 'One night, six deliveries, and an arcade to save before dawn.',
      choices: [
        { text: all ? 'Play the story again' : `${next > 0 ? 'Continue the story' : 'Start the story'}`, act: () => this.brief(all ? 0 : next) },
        { text: best > 0 ? `Endless run · best ${best.toLocaleString('en-US')}` : 'Endless run', act: () => this.close(wants.onEndless) },
        { text: 'Just cruise', act: () => this.close(wants.onRoam) },
      ],
    });
    this.fillChapters();
    this.fillColors();
  }

  /** @param {number} number of the chapter */
  brief(number) {
    const chapter = CHAPTERS[number];
    this.show({
      kicker: `Chapter ${number + 1} · ${chapter.hour}`,
      title: chapter.title,
      lines: chapter.before,
      text: chapter.task,
      goals: chapter.aims.map((aim, at) => ({ text: tellAim(aim), met: this.progress.stars[number][at + 1] })),
      choices: [{ text: 'Drive', act: () => this.close(() => this.wants.onDrive(number)) }, { text: 'Back', act: () => this.home(this.best) }],
    });
  }

  /** @param {number} number @param {Mission} mission @param {boolean} won @param {number} tries how often it has gone wrong in a row */
  outcome(number, mission, won, tries) {
    const chapter = CHAPTERS[number];
    const menu = { text: 'Menu', act: () => this.home(this.best) };
    const again = { text: won ? 'Drive it again' : 'Try again', act: () => this.close(() => this.wants.onDrive(number)) };

    if (!won) {
      this.show({
        kicker: `Chapter ${number + 1} · ${chapter.title}`,
        title: mission.hearts === 0 ? 'Tilt!' : mission.hunted ? 'Hooked!' : 'Out of time',
        lines: [chapter.failed[(tries - 1) % chapter.failed.length]],
        text: 'Next time it gets a little easier.',
        choices: [again, menu],
      });
    } else {
      const { stars } = mission;
      const colors = this.progress.add(number, stars);
      const last = number === CHAPTERS.length - 1;
      this.show({
        kicker: last ? 'The end · 6:00 AM' : `Chapter ${number + 1} done`,
        title: last ? 'The Last Arcade stays!' : chapter.title,
        lines: chapter.after,
        text: colors.length > 0 ? `New color for your car: ${colors.join(', ')}` : '',
        goals: [{ text: 'Chapter done', met: true }, ...chapter.aims.map((aim, at) => ({ text: tellAim(aim), met: stars[at + 1] }))],
        choices: last ? [menu, again] : [{ text: 'Next chapter', act: () => this.brief(number + 1) }, again, menu],
      });
    }

    this.calm = CALM;
  }

  /** @param {Scene} scene */
  show({ kicker, title, text = '', lines = [], goals = [], choices }) {
    const make = (/** @type {string} */ tag, /** @type {string} */ name, /** @type {string} */ words) => {
      const element = this.document.createElement(tag);
      element.className = name;
      element.textContent = words;
      return element;
    };
    this.kicker.textContent = kicker;
    this.title.textContent = title;
    this.text.textContent = text;
    this.lines.replaceChildren(...lines.map(({ who, text: says }, at) => {
      const line = make('p', 'scene__line', '');
      line.dataset.who = who;
      line.style.setProperty('--at', String(at));
      line.append(make('strong', '', who), make('span', '', ` ${says}`));
      return line;
    }));
    this.goals.replaceChildren(...goals.map(({ text: words, met = false }) => {
      const goal = make('li', met ? 'is-met' : '', '');
      const star = make('span', 'scene__star', met ? '★' : '☆');
      star.setAttribute('role', 'img');
      star.setAttribute('aria-label', met ? 'Star won' : 'Star open');
      goal.append(star, make('span', '', words));
      return goal;
    }));
    this.chapters.replaceChildren();
    this.colors.replaceChildren();
    this.choices.replaceChildren(...choices.map(({ text: words, act }, at) => {
      const button = this.button(words, act);
      button.className = at === 0 ? 'scene__first' : '';
      return button;
    }));
    this.first = choices[0].act;
    this.whole.hidden = false;
    this.whole.scrollTop = 0;
    this.root.toggleAttribute('data-staged', true);
    this.calm = 0;
    /** @type {HTMLElement} */ (this.choices.firstElementChild)?.focus({ preventScroll: true });
  }

  /** @param {string} words @param {() => void} act */
  button(words, act) {
    const button = this.document.createElement('button');
    button.type = 'button';
    button.textContent = words;
    button.addEventListener('click', () => this.calm <= 0 && act());
    return button;
  }

  fillChapters() {
    const { progress } = this;
    this.chapters.replaceChildren(...CHAPTERS.map(({ title }, number) => {
      const stars = progress.stars[number].filter(Boolean).length;
      const button = this.button(String(number + 1), () => this.brief(number));
      button.disabled = number > progress.next;
      button.setAttribute('aria-label', button.disabled ? `Chapter ${number + 1}, locked` : `Chapter ${number + 1}: ${title}, ${stars} of 3 stars`);
      button.dataset.stars = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      return button;
    }));
  }

  fillColors() {
    const { progress } = this;
    this.colors.replaceChildren(...LIVERIES.map(({ name, color, stars }, at) => {
      const button = this.button('', () => {
        progress.wear(at);
        this.fillColors();
        /** @type {HTMLElement} */ (this.colors.children[at])?.focus({ preventScroll: true });
      });
      button.disabled = !progress.has(at);
      button.style.setProperty('--color', `#${color.toString(16).padStart(6, '0')}`);
      button.setAttribute('aria-label', button.disabled ? `${name}, takes ${stars} stars` : name);
      button.setAttribute('aria-pressed', String(at === progress.livery));
      button.title = button.disabled ? `${name}: ${stars} ★` : name;
      button.dataset.takes = button.disabled ? `${stars}★` : '';
      return button;
    }));
  }

  /** @param {() => void} [then] */
  close(then) {
    this.whole.hidden = true;
    this.root.toggleAttribute('data-staged', false);
    /** @type {HTMLElement | null} */ (this.document.activeElement)?.blur();
    then?.();
  }

  /** Does what the first button would. */
  press() {
    if (this.calm <= 0) {
      this.first?.();
    }
  }

  /** @param {number} seconds since the last time @param {number} best */
  update(seconds, best) {
    this.best = best;
    this.calm = Math.max(0, this.calm - seconds);
  }
}
