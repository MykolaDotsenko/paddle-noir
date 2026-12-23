import test from 'node:test';
import assert from 'node:assert/strict';

import { playAbyssEvents } from '../src/adapters/canvas/abyss-effects.js';
import { Effects } from '../src/adapters/effects.js';
import { ABYSS_CONFIG } from '../src/config.js';
import { ARM_KINDS } from '../src/domain/abyss.js';
import { createInitialState } from '../src/domain/game.js';

// What the Abyss game's events leave on the board.

const state = createInitialState(ABYSS_CONFIG, 1);
const at = { x: 400, y: 500 };

function play(events, { reducedMotion = false, seconds = 0 } = {}) {
  const effects = new Effects({ random: () => 0.5, reducedMotion });
  playAbyssEvents(effects, [events].flat().map((event) => ({ ...at, ...event })), { config: ABYSS_CONFIG, state, random: () => 0.5 });
  for (let time = 0; time < seconds; time += 0.05) effects.update(0.05);
  return effects;
}
const words = (effects) => effects.labels.map(({ text }) => text);
const down = (more = {}) => ({ type: 'foe-down', id: 1, kind: 'glimmit', r: 12, elite: false, gilded: false, ...more });

test('a foe leaves a puff, a gilded one more, and of a whole crowd only the first few show', () => {
  const one = play(down()).particles.length;
  assert.ok(one > 0);
  assert.ok(play(down({ gilded: true })).particles.length > one * 2);
  const crowd = play(Array.from({ length: 60 }, () => down()));
  assert.ok(crowd.particles.length <= one * 7);
  assert.deepEqual(words(crowd), [], 'nobody is called out');
  assert.equal(crowd.blasts.length, 0);
});

test('a champion goes up in fire, and the Collector blast by blast', () => {
  const champion = play(down({ elite: true, r: 30 }));
  assert.equal(champion.blasts.length, 1);
  assert.ok(champion.shakeAmount > 0.4);

  const boss = down({ kind: 'collector', r: 92 });
  assert.deepEqual(words(play(boss)), ['THE COLLECTOR IS DOWN', 'He was long overdue a holiday']);
  const effects = play(boss, { seconds: 0.4 });
  assert.ok(effects.blasts.length >= 3);
  assert.ok(play(boss, { seconds: 1.3 }).rings.length > 0, 'and the last fills the seat');
  assert.ok(play(boss, { seconds: 0.4, reducedMotion: true }).particles.length < effects.particles.length);
});

test('hits glint on whoever took them', () => {
  assert.ok(play({ type: 'foe-hit', id: 7, kind: 'gloop', r: 9 }).glints.get(7) > 0);
});

test('every arm shows what it does, and lightning goes from one to the next', () => {
  for (const arm of ARM_KINDS.filter((kind) => kind === 'spark' || kind === 'frost')) assert.ok(play({ type: 'arm', arm, r: 120, ascended: true }).particles.length > 0, arm);
  const { bolts } = play({ type: 'arm', arm: 'arc', ascended: true, targets: [{ x: 450, y: 500 }, { x: 500, y: 560 }] });
  assert.equal(bolts.length, 4);
  assert.ok(play({ type: 'disc-bounce', left: 2 }).particles.length > 0);
});

test('friends show what they do, each in its way', () => {
  const act = (species, more) => play({ type: 'friend-act', species, ...more });
  assert.equal(act('coilback', { targets: [{ x: 1, y: 2 }] }).bolts.length, 1);
  assert.equal(act('emberling', { r: 70 }).blasts.length, 1);
  assert.equal(act('wardstone', { r: 110 }).rings.length, 1);
  assert.ok(act('skitter').particles.length > 0);
});

test('what matters is called out, in its own words', () => {
  const calls = (event) => words(play(event)).join(' ');
  assert.equal(calls({ type: 'foe-arrive', kind: 'skitter', name: 'Skitter' }), 'Shift manager. Bites. CHAMPION SKITTER');
  assert.match(calls({ type: 'foe-arrive', kind: 'tokenjaw', name: 'Tokenjaw' }), /THIEF/);
  assert.equal(calls({ type: 'foe-arrive', kind: 'collector', name: 'The Collector' }), '');
  assert.equal(calls({ type: 'surge', name: 'Fangle' }), 'FANGLE SURGE!');
  assert.notEqual(calls({ type: 'foe-rage', phase: 1 }), calls({ type: 'foe-rage', phase: 2 }));
  assert.equal(calls({ type: 'friend-join', species: 'gloop', stage: 1, gilded: false, sent: false }), 'GLOOP JOINS YOU!');
  assert.equal(calls({ type: 'friend-join', species: 'gloop', stage: 1, gilded: true, sent: false }), 'GILDED GLOOP JOINS YOU!');
  assert.equal(calls({ type: 'friend-join', species: 'gloop', stage: 3, gilded: false, sent: true }), 'GLOOP BONDED');
  assert.equal(calls({ type: 'friend-evolve', species: 'gloop', stage: 2, gilded: false }), 'GLOOP EVOLVED!');
  assert.equal(calls({ type: 'relic', id: 'coin' }), 'SECOND COIN legendary relic, yours to keep');
  assert.equal(calls({ type: 'relic', id: 'gone' }), '');
  assert.equal(calls({ type: 'card', kind: 'spark', level: 6 }), 'STARSTORM!');
  assert.equal(calls({ type: 'card', kind: 'might', level: 2 }), '');
  assert.equal(calls({ type: 'find', kind: 'heart' }), 'HEALED');
  assert.equal(calls({ type: 'find', kind: 'soul' }), '');
  for (const type of ['hero-rise', 'cabinet', 'hatch-open', 'disco', 'disco-end', 'cake']) assert.ok(calls({ type }).length > 5, type);
  assert.equal(calls({ type: 'level', level: 2 }), 'LEVEL UP!');
  assert.equal(calls({ type: 'cake-end' }), 'Burp.');
  assert.equal(calls({ type: 'serve' }), '', 'nobody has had a nap yet');
  assert.equal(calls([{ type: 'level', level: 2 }, { type: 'floor-clear', floor: 0, bonus: 1, last: false }]), '', 'nothing hangs over from a floor left');
});

test('hurts, blocks, omens and bombs are seen; a little healing is not', () => {
  for (const event of [{ type: 'hero-hit', hp: 9 }, { type: 'hero-block' }, { type: 'hero-shield' }, { type: 'omen-burst', r: 60 }, { type: 'bomb', r: 400 }, { type: 'foe-shot', kind: 'coilback', count: 1 }, { type: 'boss-act', act: 'drag' }, { type: 'hero-heal', amount: 30 }]) {
    const effects = play(event);
    assert.ok(effects.particles.length + effects.rings.length > 0, event.type);
  }
  for (const event of [{ type: 'hero-heal', amount: 1 }, { type: 'boss-act', act: 'fan' }, { type: 'glint', run: 1 }]) assert.equal(play(event).particles.length, 0, event.type);
});

test('the end: the hero falls, or the lights go up for them', () => {
  assert.equal(play({ type: 'game-over', winner: 'opponent' }).blasts.length, 1);
  assert.ok(play({ type: 'game-over', winner: 'player' }, { seconds: 0.5 }).particles.length > 40);
  assert.equal(play([down(), { type: 'match-start' }]).particles.length, 0, 'a new game starts clean');
});
