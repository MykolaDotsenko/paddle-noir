import test from 'node:test';
import assert from 'node:assert/strict';

import { chooseStarter, denView, describeCard, EMPTY_DEN, loadoutOfDen, MOST_WORN, SPECIES, stageOf, TOP_RELIC, wearRelic, withFriend, withNap, withRelic } from '../src/application/den.js';
import { ABYSS } from '../src/depths.js';
import { ARM_KINDS, ASCENDED, GIFT_KINDS, TOP_LEVEL } from '../src/domain/abyss.js';

// The den of the Abyss game: what a player keeps, what they take down with them, and how the
// cards read.

const friend = (species, more = {}) => ({ species, stage: 1, gilded: false, ...more });

test('the first creature to come along sets out from then on, and others only once chosen', () => {
  const den = withFriend(withFriend(EMPTY_DEN, friend('gloop')), friend('fangle', { stage: 2, gilded: true }));
  assert.equal(den.starter, 'gloop');
  assert.deepEqual([den.bonds, den.stages, den.gilded], [{ gloop: 1, fangle: 1 }, { gloop: 1, fangle: 2 }, ['fangle']]);
  assert.equal(chooseStarter(den, 'fangle').starter, 'fangle');
  assert.equal(chooseStarter(den, 'wardstone'), null, 'nobody sets out with one they have not met');
  assert.deepEqual(withFriend(den, friend('fangle', { gilded: true })).gilded, ['fangle']);
  assert.deepEqual(EMPTY_DEN.bonds, {}, 'and what was there is not touched');
});

test('one that has come along often sets out evolved', () => {
  assert.deepEqual([0, 4, 5, 14, 15, 400].map(stageOf), [1, 1, 2, 2, 3, 3]);
  const { creatures } = denView(ABYSS, { ...EMPTY_DEN, bonds: { gloop: 3, skitter: 20 } });
  assert.equal(creatures.find(({ species }) => species === 'gloop').next, 2);
  assert.equal(creatures.find(({ species }) => species === 'skitter').next, 0);
});

test('a relic found is worn while there is room, and found again gets stronger, up to its top', () => {
  const ids = ABYSS.relics.map(({ id }) => id);
  let den = ids.slice(0, 4).reduce(withRelic, EMPTY_DEN);
  assert.deepEqual(den.worn, ids.slice(0, MOST_WORN));
  for (let time = 0; time < 9; time += 1) den = withRelic(den, ids[0]);
  assert.equal(den.relics[ids[0]], TOP_RELIC);
  assert.equal(den.worn.length, MOST_WORN, 'not worn twice');
});

test('a relic is put on and taken off; with no room the one worn longest makes way', () => {
  const den = { ...EMPTY_DEN, relics: { coil: 1, coin: 1, key: 1, slot: 1 }, worn: ['coil', 'coin', 'key'] };
  assert.deepEqual(wearRelic(den, 'coin').worn, ['coil', 'key']);
  assert.deepEqual(wearRelic(den, 'slot').worn, ['coin', 'key', 'slot']);
  assert.equal(wearRelic(den, 'fuse'), null);
});

test('only what the player has and the game knows goes down with them', () => {
  const den = { starter: 'gloop', bonds: { gloop: 5 }, stages: {}, gilded: ['gloop'], relics: { coil: 9, coin: 2, old: 3 }, worn: ['coil', 'old', 'key'], naps: 0 };
  assert.deepEqual(loadoutOfDen(ABYSS, den), { relics: { coil: TOP_RELIC }, friend: { species: 'gloop', stage: 2, gilded: true }, rest: 0 });
  assert.deepEqual(loadoutOfDen(ABYSS, { ...den, starter: 'dragon' }).friend, null);
  assert.deepEqual(loadoutOfDen(ABYSS, { ...den, starter: 'skitter' }).friend, null);
  assert.deepEqual(loadoutOfDen(ABYSS, EMPTY_DEN), { relics: {}, friend: null, rest: 0 });
});

test('the den shows every creature and relic there is, those not yet met as a riddle', () => {
  const { creatures, relics } = denView(ABYSS, { ...EMPTY_DEN, starter: 'gloop', bonds: { gloop: 1 }, relics: { knuckle: 2 }, worn: ['knuckle', 'coin'] });
  assert.deepEqual(creatures.map(({ species }) => species), SPECIES);
  assert.deepEqual(creatures.filter(({ known }) => known).map(({ name, chosen }) => [name, chosen]), [['Gloop', true]]);
  assert.ok(creatures.filter(({ known }) => !known).every(({ name }) => name === '???'));
  assert.equal(relics.length, ABYSS.relics.length);
  assert.deepEqual(relics.filter(({ worn }) => worn).map(({ id, text }) => [id, text]), [['knuckle', 'Hit 10% harder']]);
});

test('every card says what it is and what it does, in words that fit it', () => {
  const read = (kind, type, level) => describeCard(ABYSS, { kind, type, level });

  for (const arm of ARM_KINDS) {
    for (let level = 1; level <= ASCENDED; level += 1) {
      const card = read(arm, 'arm', level);
      assert.ok(card.title.length > 0 && card.title.length <= 14, card.title);
      assert.ok(card.text.length > 5 && card.text.length <= 48, card.text);
      assert.doesNotMatch(`${card.text}${card.partner}`, /undefined|NaN|#/);
      assert.equal(card.ascended, level === ASCENDED);
    }
    assert.match(read(arm, 'arm', 1).partner, /^Ascends with /);
  }
  for (const gift of GIFT_KINDS) {
    for (let level = 1; level <= TOP_LEVEL; level += 1) {
      assert.match(read(gift, 'gift', level).text, /\d/);
      assert.match(read(gift, 'gift', level).partner, /^Ascends /);
    }
  }

  assert.deepEqual([read('spark', 'arm', 1).tag, read('spark', 'arm', 3).tag, read('spark', 'arm', ASCENDED).tag], ['New', 'Level 3', 'Ascend']);
  assert.equal(read('spark', 'arm', ASCENDED).title, 'Starstorm');
  assert.equal(read('spark', 'arm', 2).text, '+20% harder, one more spark');
  assert.equal(read('spark', 'arm', 3).text, '+17% harder, faster');
  assert.match(read('frost', 'arm', 2).text, /wider$/);
  assert.equal(read('snack', 'snack', 1).title, 'Hot Snack');
});

test('every descent lost is a nap that does good, up to a point, and a win wakes the hero up', () => {
  const lost = (times) => Array.from({ length: times }).reduce((den) => withNap(den, false), EMPTY_DEN);
  assert.equal(loadoutOfDen(ABYSS, lost(2)).rest, 2);
  assert.equal(loadoutOfDen(ABYSS, lost(9)).rest, 5);
  assert.equal(withNap(lost(3), true).naps, 0);
});
