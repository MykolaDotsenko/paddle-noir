import test from 'node:test';
import assert from 'node:assert/strict';

import { DomDen } from '../src/adapters/dom-den.js';
import { EMPTY_DEN, SPECIES } from '../src/application/den.js';
import { ABYSS } from '../src/depths.js';

// The den's dialog: the creatures and the relics the player has brought up, and what a tap on
// each does.

class FakeElement extends EventTarget {
  constructor(attributes = {}, document = null) {
    super();
    this.attributes = new Map(Object.entries(attributes));
    this.dataset = {};
    this.children = [];
    this.hidden = false;
    this.textContent = '';
    this.ownerDocument = document;
    for (const [name, value] of this.attributes) {
      this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
    }
  }

  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute(name, force) { if (force) this.attributes.set(name, ''); else this.attributes.delete(name); }
  focus() { this.ownerDocument.activeElement = this; }
  querySelectorAll(tag) { return this.children.flatMap((child) => [...(child.tag === tag ? [child] : []), ...child.querySelectorAll(tag)]); }

  matches(selector) {
    const [, name, value] = selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/) ?? [];
    return this.attributes.has(name) && (value === undefined || this.attributes.get(name) === value);
  }
}

const PARTS = {
  dialog: { 'data-overlay': 'den' }, card: { 'data-show-den': '' }, done: { 'data-dismiss-den': '' },
  creaturesTab: { 'data-den-tab': 'creatures' }, relicsTab: { 'data-den-tab': 'relics' },
  creaturesBench: { 'data-den-bench': 'creatures' }, relicsBench: { 'data-den-bench': 'relics' },
  creatures: { 'data-den-creatures': '' }, relics: { 'data-den-relics': '' }, note: { 'data-den-note': '' },
};

function setup({ den = EMPTY_DEN, modal = true, ready = () => true, without = [] } = {}) {
  let values = { den };
  const preferences = { get: () => values, set: (changes) => { values = { ...values, ...changes }; } };
  const document = { activeElement: null, createElement: (tag) => Object.assign(new FakeElement({}, document), { tag }) };
  const parts = Object.fromEntries(Object.entries(PARTS).filter(([name]) => !without.includes(name)).map(([name, attributes]) => [name, new FakeElement(attributes, document)]));
  if (modal && parts.dialog) Object.assign(parts.dialog, { showModal() { this.setAttribute('open', ''); }, close() { this.removeAttribute('open'); } });
  const all = Object.values(parts);
  const timers = { pending: new Map(), next: 1, setTimeout(callback) { this.pending.set(this.next, callback); return this.next++; }, clearTimeout(id) { this.pending.delete(id); }, fire() { const due = [...this.pending.values()]; this.pending.clear(); due.forEach((callback) => callback()); } };
  const portraits = [];
  const changes = [];
  const root = { ownerDocument: document, querySelector: (selector) => all.find((element) => element.matches(selector)) ?? null, querySelectorAll: (selector) => all.filter((element) => element.matches(selector)) };
  const view = new DomDen({ root, rules: ABYSS, preferences, portrait: (canvas, creature) => { portraits.push(creature); return ready(portraits.length); }, timers, onChange: () => changes.push(values.den) });
  view.connect();
  return { ...parts, view, preferences, document, timers, portraits, changes };
}

const click = (element) => element.dispatchEvent(new Event('click'));
const words = ({ children }) => children.map(({ textContent }) => textContent);
const DEN = { ...EMPTY_DEN, starter: 'gloop', bonds: { gloop: 6, skitter: 1 }, gilded: ['skitter'], relics: { knuckle: 2, coil: 1 }, worn: ['knuckle'] };

test('the card in the menu opens the den, and Done shuts it, also where dialogs are not known', () => {
  for (const modal of [true, false]) {
    const { card, done, dialog } = setup({ modal });
    click(card);
    assert.ok(dialog.hasAttribute('open'));
    click(card);
    click(done);
    assert.ok(!dialog.hasAttribute('open'));
    click(done);
  }
});

test('an empty den shows eight riddles and says how to begin', () => {
  const { card, creatures, relics, note, relicsTab } = setup();
  click(card);
  assert.equal(creatures.children.length, SPECIES.length);
  assert.ok(creatures.children.every((button) => words(button)[1] === '???' && button.dataset.known === 'false'));
  assert.match(note.textContent, /^8 creatures live down there/);
  click(relicsTab);
  assert.match(note.textContent, /^Relics lie in chests/);
  assert.ok(relics.children.every((button) => button.hasAttribute('disabled')));
});

test('what has come along is there with its stars, and a tap chooses who sets out', () => {
  const { card, creatures, note, preferences, changes, document } = setup({ den: DEN });
  click(card);
  const [, skitter, gloop, fangle] = creatures.children;
  assert.deepEqual(words(gloop).slice(1), ['Gloop', '★★☆']);
  assert.equal(gloop.getAttribute('aria-pressed'), 'true');
  assert.equal(gloop.getAttribute('aria-label'), 'Gloop, stage 2, came along 6 times');
  assert.equal(skitter.getAttribute('aria-label'), 'Skitter, stage 1, came along 1 time');
  assert.equal(skitter.dataset.gilded, 'true');
  assert.match(note.textContent, /^Gloop sets out with you\..* 9 more and it evolves\. Tap again to pet it\.$/);

  skitter.focus();
  click(skitter);
  assert.equal(preferences.get().den.starter, 'skitter');
  assert.equal(changes.length, 1);
  assert.strictEqual(document.activeElement, creatures.children[1], 'the focus is where it was');
  click(fangle);
  assert.equal(changes.length, 1, 'nobody goes who has not come');
});

test('the one who sets out is petted with another tap, and changes nothing but its mood', () => {
  const { card, creatures, note, preferences, changes } = setup({ den: DEN });
  click(card);
  const gloop = creatures.children[2];
  for (let pat = 0; pat < 2; pat += 1) {
    click(gloop);
    assert.ok(gloop.hasAttribute('data-petted'));
    assert.match(note.textContent, /^Gloop wobbles with joy/);
  }
  assert.strictEqual(preferences.get().den, DEN);
  assert.equal(changes.length, 0);
});

test('relics are put on and taken off with a tap', () => {
  const { card, relicsTab, creaturesTab, creaturesBench, relicsBench, relics, note, preferences } = setup({ den: DEN });
  click(card);
  click(relicsTab);
  assert.deepEqual([creaturesBench.hidden, relicsBench.hidden, relicsTab.getAttribute('aria-pressed')], [true, false, 'true']);
  const of = (id) => relics.children.find(({ dataset }) => dataset.relic === id);
  assert.deepEqual(words(of('knuckle')), ['Brass Knuckle', 'Worn · 2/5', 'Hit 10% harder']);
  assert.deepEqual(words(of('coin')), ['???', 'legendary', 'Still down there, in a chest']);
  assert.match(note.textContent, /^1 of 3 worn/);
  click(of('coil'));
  assert.deepEqual(preferences.get().den.worn, ['knuckle', 'coil']);
  click(of('knuckle'));
  assert.deepEqual(preferences.get().den.worn, ['coil']);
  click(creaturesTab);
  assert.equal(creaturesBench.hidden, false);
});

test('portraits not there yet are asked for again, until they are or nobody is looking', () => {
  const { card, done, timers, portraits, relicsTab } = setup({ ready: (count) => count > 10 });
  click(card);
  assert.equal(portraits.length, 8, 'all of them at once');
  assert.equal(timers.pending.size, 1);
  timers.fire();
  timers.fire();
  assert.equal(timers.pending.size, 0);
  assert.ok(portraits.every(({ known }) => known === false));

  const waiting = setup({ ready: () => false });
  click(waiting.card);
  click(waiting.done);
  assert.equal(waiting.timers.pending.size, 0);
  click(waiting.card);
  click(waiting.relicsTab);
  assert.equal(waiting.timers.pending.size, 0);
  assert.ok(done && relicsTab);
});

test('a page without the den says so, and a den put away answers nothing', () => {
  assert.throws(() => setup({ without: ['dialog'] }), /data-overlay="den"/);
  const { view, card, dialog } = setup();
  view.disconnect();
  click(card);
  assert.ok(!dialog.hasAttribute('open'));
});
