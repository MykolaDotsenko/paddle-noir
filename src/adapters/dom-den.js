import { CUDDLES } from '../application/abyss-banter.js';
import { chooseStarter, denView, MOST_WORN, SPECIES, TOP_RELIC, wearRelic } from '../application/den.js';

/**
 * @import { AbyssConfig, Species } from '../domain/types.js'
 * @import { PreferencesPort } from '../application/ports.js'
 * @import { CreatureView, RelicView } from '../application/den.js'
 *
 * @typedef {(canvas: HTMLCanvasElement, creature: { species: Species, stage: number, gilded: boolean, known: boolean }) => boolean} Portrait
 *   draws a creature; false while its picture is not there yet
 */

/** How long before a portrait that was not there yet is asked for again. */
const RETRY_MS = 120;

/**
 * The den of the Abyss game: a dialog that opens from the menu and holds everything the player
 * ever brought up. A creature tapped sets out with the hero from then on, and tapped again is
 * petted; a relic tapped is put on, or taken off.
 */
export class DomDen {
  /**
   * @param {object} options
   * @param {HTMLElement} options.root element containing the whole game UI
   * @param {AbyssConfig} options.rules
   * @param {PreferencesPort} options.preferences
   * @param {Portrait} options.portrait
   * @param {{ setTimeout: typeof setTimeout, clearTimeout: typeof clearTimeout }} options.timers
   * @param {() => void} options.onChange has the menu drawn again
   */
  constructor({ root, rules, preferences, portrait, timers, onChange }) {
    this.root = root;
    this.rules = rules;
    this.preferences = preferences;
    this.portrait = portrait;
    this.timers = timers;
    this.onChange = onChange;
    this.dialog = /** @type {HTMLDialogElement} */ (this.find('[data-overlay="den"]'));
    /** @type {'creatures' | 'relics'} */
    this.tab = 'creatures';
    /** @type {ReturnType<typeof setTimeout> | null} */
    this.retry = null;
    /** @type {Array<[HTMLElement, EventListener]>} */
    this.listeners = [];
  }

  /**
   * @param {string} selector
   * @returns {HTMLElement}
   */
  find(selector) {
    const element = this.root.querySelector(selector);

    if (!element) {
      throw new Error(`Paddle Noir could not start because ${selector} is missing from the page.`);
    }

    return /** @type {HTMLElement} */ (element);
  }

  connect() {
    /** @param {string} selector @param {(element: HTMLElement) => void} act */
    const listen = (selector, act) => {
      for (const element of /** @type {HTMLElement[]} */ ([...this.root.querySelectorAll(selector)])) {
        const listener = () => act(element);
        element.addEventListener('click', listener);
        this.listeners.push([element, listener]);
      }
    };

    listen('[data-show-den]', () => this.show(true));
    listen('[data-dismiss-den]', () => this.show(false));
    listen('[data-den-tab]', ({ dataset }) => {
      this.tab = dataset.denTab === 'relics' ? 'relics' : 'creatures';
      this.render();
    });
  }

  disconnect() {
    for (const [element, listener] of this.listeners) {
      element.removeEventListener('click', listener);
    }

    this.listeners = [];
    this.stopWaiting();
  }

  stopWaiting() {
    if (this.retry !== null) {
      this.timers.clearTimeout(this.retry);
      this.retry = null;
    }
  }

  /** @param {boolean} visible */
  show(visible) {
    const open = this.dialog.hasAttribute('open');

    if (visible && !open) {
      this.render();

      if (typeof this.dialog.showModal === 'function') {
        this.dialog.showModal();
      } else {
        this.dialog.setAttribute('open', '');
      }
    } else if (!visible && open) {
      this.stopWaiting();

      if (typeof this.dialog.close === 'function') {
        this.dialog.close();
      } else {
        this.dialog.removeAttribute('open');
      }
    }
  }

  /** The den as it stands: read fresh, since a descent may have brought something up since. */
  render() {
    const { creatures, relics } = denView(this.rules, this.preferences.get().den);

    for (const button of /** @type {HTMLElement[]} */ ([...this.root.querySelectorAll('[data-den-tab]')])) {
      button.setAttribute('aria-pressed', String(button.dataset.denTab === this.tab));
    }

    for (const bench of /** @type {HTMLElement[]} */ ([...this.root.querySelectorAll('[data-den-bench]')])) {
      bench.hidden = bench.dataset.denBench !== this.tab;
    }

    this.fill('[data-den-creatures]', creatures.map((creature) => this.creature(creature)));
    this.fill('[data-den-relics]', relics.map((relic) => this.relic(relic)));
    this.find('[data-den-note]').textContent = this.tab === 'relics' ? relicNote(relics) : creatureNote(creatures);
    this.paint();
  }

  /**
   * Puts new buttons in the place of the old, and the focus back on the one that had it.
   *
   * @param {string} selector
   * @param {HTMLElement[]} buttons
   */
  fill(selector, buttons) {
    const list = this.find(selector);
    const focused = [...list.children].indexOf(/** @type {Element} */ (list.ownerDocument.activeElement));
    list.replaceChildren(...buttons);

    if (focused >= 0) {
      buttons[focused]?.focus({ preventScroll: true });
    }
  }

  /** The portraits, and again in a moment for those still on their way. */
  paint() {
    this.stopWaiting();

    if (this.tab !== 'creatures') {
      return;
    }

    const { creatures } = denView(this.rules, this.preferences.get().den);
    const canvases = /** @type {HTMLCanvasElement[]} */ ([...this.find('[data-den-creatures]').querySelectorAll('canvas')]);
    // All of them are asked for, whether or not one before is still to come.
    const ready = canvases.map((canvas, index) => {
      const { species, stage, gilded, known } = creatures[index];
      return this.portrait(canvas, { species, stage, gilded, known });
    });

    if (ready.includes(false)) {
      this.retry = this.timers.setTimeout(() => this.paint(), RETRY_MS);
    }
  }

  /** @param {CreatureView} creature @returns {HTMLElement} */
  creature({ species, name, known, gilded, chosen, bonds, stage }) {
    const document = this.root.ownerDocument;
    const button = document.createElement('button');
    const canvas = document.createElement('canvas');
    const title = document.createElement('strong');
    const marks = document.createElement('span');

    button.setAttribute('type', 'button');
    button.className = 'den__creature';
    button.dataset.known = String(known);
    button.dataset.gilded = String(gilded);
    button.dataset.species = species;
    button.setAttribute('aria-pressed', String(chosen));
    button.setAttribute('aria-label', known ? `${name}, stage ${stage}, came along ${bonds} ${bonds === 1 ? 'time' : 'times'}` : 'A creature you have not met');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = 176;
    canvas.height = 176;
    title.textContent = name;
    marks.textContent = known ? '★'.repeat(stage) + '☆'.repeat(3 - stage) : '· · ·';
    button.replaceChildren(canvas, title, marks);
    button.addEventListener('click', () => {
      if (chosen) {
        this.pet(button, species);
      } else {
        this.save(chooseStarter(this.preferences.get().den, species));
      }
    });
    return button;
  }

  /** It hops, it loves it, and it says so. @param {HTMLElement} button @param {Species} species */
  pet(button, species) {
    button.removeAttribute('data-petted');
    // Read, so that the hop starts over if it is still at it.
    void button.offsetWidth;
    button.setAttribute('data-petted', '');
    this.find('[data-den-note]').textContent = CUDDLES[species];
  }

  /** @param {RelicView} relic @returns {HTMLElement} */
  relic({ id, name, rarity, level, text, worn }) {
    const document = this.root.ownerDocument;
    const button = document.createElement('button');
    const title = document.createElement('strong');
    const marks = document.createElement('span');
    const words = document.createElement('span');

    button.setAttribute('type', 'button');
    button.className = 'den__relic';
    button.dataset.rarity = rarity;
    button.dataset.relic = id;
    button.setAttribute('aria-pressed', String(worn));
    button.toggleAttribute('disabled', level === 0);
    title.textContent = level > 0 ? name : '???';
    marks.textContent = level > 0 ? `${worn ? 'Worn · ' : ''}${level}/${TOP_RELIC}` : rarity;
    words.textContent = level > 0 ? text : 'Still down there, in a chest';
    button.replaceChildren(title, marks, words);
    button.addEventListener('click', () => this.save(wearRelic(this.preferences.get().den, id)));
    return button;
  }

  /** @param {ReturnType<typeof wearRelic>} den null changes nothing */
  save(den) {
    if (den) {
      this.preferences.set({ den });
      this.render();
      this.onChange();
    }
  }
}

/** @param {readonly CreatureView[]} creatures */
function creatureNote(creatures) {
  const chosen = creatures.find((creature) => creature.chosen);

  if (!chosen) {
    return `${SPECIES.length} creatures live down there. Beat a champion and touch its soul to win one over.`;
  }

  const further = chosen.next > 0 ? ` ${chosen.next} more and it evolves.` : '';
  return `${chosen.name} sets out with you. ${chosen.deed}.${further} Tap again to pet it.`;
}

/** @param {readonly RelicView[]} relics */
function relicNote(relics) {
  const worn = relics.filter((relic) => relic.worn).length;
  return relics.some(({ level }) => level > 0)
    ? `${worn} of ${MOST_WORN} worn. Finding one again makes it stronger.`
    : 'Relics lie in chests. Champions and token thieves carry them.';
}
