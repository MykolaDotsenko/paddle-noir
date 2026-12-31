/**
 * The three buttons for what is heard: the sound, the music and the next song.
 *
 * @typedef {'sound' | 'music'} Which
 */

export class Switches {
  /**
   * @param {Document} document
   * @param {{ get: () => Record<Which, boolean> }} choices
   * @param {(wish: Which | 'next') => void} onWish
   */
  constructor(document, choices, onWish) {
    const find = (/** @type {string} */ name) => /** @type {HTMLElement} */ (document.querySelector(`[data-${name}]`));
    this.choices = choices;
    this.buttons = { sound: find('sound'), music: find('music') };
    this.buttons.sound.addEventListener('click', () => onWish('sound'));
    this.buttons.music.addEventListener('click', () => onWish('music'));
    find('next').addEventListener('click', () => onWish('next'));
    this.show();
  }

  show() {
    const on = this.choices.get();
    this.buttons.sound.setAttribute('aria-pressed', String(on.sound));
    this.buttons.music.setAttribute('aria-pressed', String(on.music));
  }
}
