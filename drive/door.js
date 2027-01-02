import { readBest } from './record.js';

/**
 * The way in from the arcade's menu. It knows no more of the game than the menu tells, so that
 * nothing of it is loaded until someone goes there.
 */
export class Door {
  /** @param {Pick<Window, 'localStorage' | 'location' | 'addEventListener'>} window */
  constructor(window) {
    this.window = window;
    /** Of the story; `story.js` has them all. */
    this.chapters = 6;
  }

  /** @returns {number} the most points of the endless run */
  best() {
    return readBest(() => this.window.localStorage);
  }

  open() {
    this.window.location.assign('drive/index.html');
  }

  /**
   * The browser's own way back brings the menu as it was left, but the record may be another.
   *
   * @param {() => void} then
   */
  onReturn(then) {
    this.window.addEventListener('pageshow', ({ persisted }) => persisted && then());
  }
}
