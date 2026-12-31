import { CHAPTERS, LIVERIES } from './story.js';

/**
 * How far the story has come, kept in this browser: the stars of each chapter, and the color of the car.
 *
 * @typedef {Pick<Storage, 'getItem' | 'setItem'>} Store
 */

const KEY = 'paddle-noir:street-story';
/** Stars to a chapter. */
export const STARS = 3;

export class Progress {
  /** @param {() => Store} open some browsers refuse it */
  constructor(open) {
    this.open = open;
    /** For each chapter which of its stars are there; none at all until it has come out well. @type {boolean[][]} */
    this.stars = CHAPTERS.map(() => Array(STARS).fill(false));
    this.livery = 0;

    try {
      const kept = JSON.parse(open().getItem(KEY) ?? 'null');

      if (Array.isArray(kept?.stars)) {
        this.stars = this.stars.map((none, at) => none.map((_, star) => kept.stars[at]?.[star] === true));
      }

      this.livery = Number.isInteger(kept?.livery) && this.has(kept.livery) ? kept.livery : 0;
    } catch {
      // The story begins anew.
    }
  }

  /** @returns {number} */
  get total() {
    return this.stars.flat().filter(Boolean).length;
  }

  /** @returns {number} the first chapter that has not come out well yet, or how many there are */
  get next() {
    const first = this.stars.findIndex(([done]) => !done);
    return first < 0 ? CHAPTERS.length : first;
  }

  /** @returns {number} */
  get color() {
    return LIVERIES[this.livery].color;
  }

  /** @param {number} livery @returns {boolean} whether there are stars enough for it */
  has(livery) {
    return LIVERIES[livery] !== undefined && this.total >= LIVERIES[livery].stars;
  }

  /** @param {number} chapter @param {readonly boolean[]} stars of this time; those of before stay @returns {string[]} the colors that they open */
  add(chapter, stars) {
    const before = this.total;
    this.stars[chapter] = this.stars[chapter].map((had, at) => had || stars[at] === true);
    this.keep();
    return LIVERIES.filter(({ stars: takes }) => takes > before && takes <= this.total).map(({ name }) => name);
  }

  /** @param {number} livery */
  wear(livery) {
    if (this.has(livery)) {
      this.livery = livery;
      this.keep();
    }
  }

  keep() {
    try {
      this.open().setItem(KEY, JSON.stringify({ stars: this.stars, livery: this.livery }));
    } catch {
      // It holds until the page is left.
    }
  }
}
