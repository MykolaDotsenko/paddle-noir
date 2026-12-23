import test from 'node:test';
import assert from 'node:assert/strict';

import { MOST_FRIENDS, TOP_STAGE } from '../src/domain/abyss.js';
import { SPECIES } from '../src/application/den.js';
import { ABYSS_FLOORS } from '../src/depths.js';
import { abyss, descent, find, foe, friendOf, glint, named, only, run, STEP, walking } from './support/abyss-depths.js';

// Who fights beside the hero of the Abyss game.

const beside = (friends, foes = [], more = {}) => descent({ abyss: { friends, foes, ...more } });
const tough = (x, y) => foe('wardstone', { x, y, hp: 1e5 });
const soul = (species, more = {}) => find('soul', { species, ...more });

test('all eight creatures live somewhere in this world', () => {
  const met = new Set(ABYSS_FLOORS.flatMap(({ herds, arrivals }) => [...herds, ...arrivals].map(({ kind }) => kind)));
  assert.deepEqual([...met].sort(), [...SPECIES].sort());
});

test('a soul touched is a friend made, and one more of its kind makes it evolve', () => {
  const { config, state } = beside([], [], { finds: [soul('gloop')] });
  const { state: once, events } = run(state, config, STEP);
  assert.deepEqual(once.abyss.friends.map(({ species, stage }) => [species, stage]), [['gloop', 1]]);
  assert.equal(only(events, 'friend-join').sent, false);

  const twice = run(abyss(once, { finds: [soul('gloop', { gilded: true })] }), config, STEP);
  assert.equal(only(twice.events, 'friend-evolve').stage, 2);
  assert.equal(twice.state.abyss.friends[0].gilded, true, 'and gilded from then on, if that one was');
  assert.equal(twice.state.abyss.joined.length, 2);
});

test('at the top, or with no room, it goes to the den and leaves a little health', () => {
  const full = SPECIES.slice(0, MOST_FRIENDS).map((species, index) => friendOf(species, { id: index, stage: TOP_STAGE }));
  for (const species of [SPECIES[0], SPECIES[7]]) {
    const { config, state } = beside(full, [], { finds: [soul(species)] });
    const { state: after, events } = run(abyss(state, { hero: { ...state.abyss.hero, hp: 50 } }), config, STEP);
    assert.equal(after.abyss.friends.length, MOST_FRIENDS);
    assert.equal(only(events, 'friend-join').sent, true);
    assert.equal(after.abyss.hero.hp, 70);
    assert.equal(after.abyss.joined.length, 1);
  }
});

test('the one chosen in the den sets out with the hero, as far evolved as it is, and is no news', () => {
  const { state } = descent({ friend: { species: 'coilback', stage: 2, gilded: true } });
  assert.deepEqual(state.abyss.friends.map(({ species, stage, gilded }) => ({ species, stage, gilded })), [{ species: 'coilback', stage: 2, gilded: true }]);
  assert.deepEqual(state.abyss.joined, []);
});

test('friends keep by the hero, wherever they go', () => {
  const { config, state } = beside([friendOf('glimmit'), friendOf('gloop', { id: 51 }), friendOf('coilback', { id: 52 })]);
  const { hero, friends } = run(state, config, 2.4, { input: walking(1, -0.3) }).state.abyss;
  const away = friends.map(({ x, y }) => Math.hypot(x - hero.x, y - hero.y));
  assert.ok(away.every((far) => far > 25 && far < 95), `${away}`);
  assert.ok(new Set(friends.map(({ x, y }) => `${Math.round(x / 10)} ${Math.round(y / 10)}`)).size === 3, 'and not on top of one another');
});

test('each hurts foes in its own way, and more once it has evolved', () => {
  for (const species of SPECIES) {
    const dealt = [1, 2, 3].map((stage) => {
      const ring = Array.from({ length: 10 }, (_, index) => tough(500 + Math.cos(index * 0.63) * 100, 500 + Math.sin(index * 0.63) * 100));
      const { config, state } = beside([friendOf(species, { stage })], ring);
      const { state: after, events } = run(abyss(state, { hero: { ...state.abyss.hero, safe: 99 } }), config, 9);
      assert.ok(named(events, 'friend-act').every((event) => event.species === species));
      assert.ok(named(events, 'friend-act').length > 0, species);
      return after.abyss.foes.reduce((sum, { hp }) => sum + 1e5 - hp, 0);
    });
    assert.ok(dealt[0] > 0 && dealt[1] > dealt[0] && dealt[2] > dealt[1], `${species} ${dealt}`);
  }
});

test('with nobody near they do nothing but follow', () => {
  for (const species of SPECIES.filter((kind) => kind !== 'wardstone')) {
    const { config, state } = beside([friendOf(species)], [tough(60, 60)]);
    assert.equal(named(run(state, config, 2).events, 'friend-act').length, 0, species);
  }
});

test('a wardstone shields the hero, and again only once that is spent', () => {
  const { config, state } = beside([friendOf('wardstone')]);
  const { state: safe, events } = run(state, config, 1);
  assert.equal(safe.abyss.hero.shield, 1);
  assert.equal(named(events, 'hero-shield').length, 1);
  assert.equal(named(run(safe, config, 15).events, 'hero-shield').length, 0);
});

test('a pool a gloop leaves slows whoever wades in, and dries up', () => {
  const { config, state } = beside([], [foe('skitter', { x: 700, hp: 900 })], { puddles: [{ id: 1, x: 700, y: 500, r: 50, life: 1, power: 4 }] });
  const { state: after } = run(state, config, 0.5);
  assert.ok(after.abyss.foes[0].chill > 0 && after.abyss.foes[0].hp < 900);
  assert.equal(run(after, config, 1).state.abyss.puddles.length, 0);
});

test('a tokenjaw sniffs out glints from farther off', () => {
  const lying = { glints: [glint(575, 500)] };
  const [plain, helped] = [[], [friendOf('tokenjaw')]].map((friends) => { const { config, state } = beside(friends, [], lying); return named(run(state, config, 0.5).events, 'glint').length; });
  assert.deepEqual([plain, helped], [0, 1]);
});
