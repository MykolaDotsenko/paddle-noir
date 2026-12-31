import { looksLike, STAGES } from './stages.js';

/**
 * What is written over the street at any time: the speed, the stages to choose from and a
 * line of news.
 *
 * @import { Drive } from './rules.js'
 */

const NEWS_SECONDS = 2.6;

export class Panel {
  /**
   * @param {Document} document
   * @param {readonly Readonly<Record<number, unknown>>[]} tables the steps of the picture, to tell which stages are written
   * @param {(stage: number) => void} onStage
   */
  constructor(document, tables, onStage) {
    const find = (/** @type {string} */ name) => /** @type {HTMLElement} */ (document.querySelector(`[data-${name}]`));
    this.tables = tables;
    this.root = find('drive');
    this.speed = find('speed');
    this.cost = find('cost');
    this.news = find('news');
    this.left = 0;
    this.buttons = STAGES.map((stage) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'stage';
      button.textContent = String(stage);
      button.setAttribute('aria-label', `Stage ${stage}`);
      button.addEventListener('click', () => onStage(stage));
      find('stages').append(button);
      return button;
    });
  }

  /** @param {number} stage the one that is up */
  showStage(stage) {
    this.root.dataset.stage = String(stage);
    this.buttons.forEach((button, at) => button.setAttribute('aria-pressed', String(at === stage)));
  }

  /** @param {number} stage the one that was asked for, and is up */
  tellStage(stage) {
    const like = looksLike(this.tables, stage);
    this.say(like === stage ? `Stage ${stage}` : `Stage ${stage} is not built yet: it looks like stage ${like}`);
  }

  /** @param {string} text @param {number} [seconds] how long it stays @param {string} [who] says it over the radio */
  say(text, seconds = NEWS_SECONDS, who = '') {
    this.news.textContent = text;
    this.news.dataset.who = who;
    this.left = seconds;
  }

  /** @param {Drive} drive @param {{ calls: number, triangles: number }} cost of the frame @param {number} seconds since the last one */
  update(drive, { calls, triangles }, seconds) {
    write(this.speed, String(Math.round(drive.speed * 3.6)));
    write(this.cost, `${calls} draw calls · ${Math.round(triangles / 1000)}k triangles`);
    this.root.dataset.lane = String(drive.lane);

    if (this.left > 0) {
      this.left -= seconds;

      if (this.left <= 0) {
        this.news.textContent = '';
        this.news.dataset.who = '';
      }
    }
  }
}

/** @param {HTMLElement} element @param {string} text */
export function write(element, text) {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}
