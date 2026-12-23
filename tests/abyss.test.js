import test from 'node:test';
import assert from 'node:assert/strict';

import { ABYSS_CONFIG, GAME_CONFIG } from '../src/config.js';
import { CABINET_REACH, CAKE_SECONDS, chooseCard, DISCO_SECONDS, HERO_RADIUS, needAt } from '../src/domain/abyss.js';
import { REST } from '../src/domain/abyss-space.js';
import { createInitialState, GAME_PHASE, getWinner } from '../src/domain/game.js';
import { abyss, descent, find, floor, foe, glint, named, only, RULES, run, STEP, walking } from './support/abyss-depths.js';

// The Abyss game: a hero who walks where the player wants and strikes by themselves. This is the
// floor and what lies on it; foes are in abyss-foes.test.js, arms and cards in abyss-arms.test.js,
// friends in abyss-friends.test.js.

const RIGHT = walking(1, 0);

test('every other game has nothing of the Abyss in it', () => {
  assert.equal(createInitialState(GAME_CONFIG, 1).abyss, null);
  assert.equal(GAME_CONFIG.abyss, null);
});

test('a descent starts on the first floor, in its middle, with one arm, and the way down shut and far off', () => {
  for (let seed = 1; seed < 12; seed += 1) {
    const { abyss: start } = createInitialState(ABYSS_CONFIG, seed);
    const [first] = RULES.floors;

    assert.deepEqual([start.floor, start.level, start.points, start.arms], [0, 1, 0, { spark: 1 }]);
    assert.deepEqual([start.hero.x, start.hero.y], [first.width / 2, first.height / 2]);
    assert.equal(start.hatch.open, false);
    assert.ok(Math.hypot(start.hatch.x - start.hero.x, start.hatch.y - start.hero.y) > 400);
    assert.deepEqual(start.cabinets.map(({ holds }) => holds), first.cabinets);
    assert.equal(start.posts.length, first.posts + first.cabinets.length, 'a cabinet is in the way too');
    assert.ok(start.posts.every(({ x, y, r }) => Math.hypot(x - start.hero.x, y - start.hero.y) > 100 + r), 'nothing stands on the hero');
    assert.ok(start.posts.every(({ x, y }) => Math.hypot(x - start.hatch.x, y - start.hatch.y) > 60), 'or on the way down');
  }
});

test('the same seed is the same descent', () => {
  const [one, two] = [1, 2].map(() => {
    const { state } = run(...Object.values(descent({ floors: [...RULES.floors], abyss: { arms: { spark: 3, frost: 2 } } })).reverse(), 20, { input: walking(0.6, 0.3) });
    return state;
  });
  assert.deepEqual(one, two);
});

test('the hero walks any way at one pace, slower with the stick half pushed, and stays put without it', () => {
  const { config, state } = descent();
  const walked = (input) => {
    const { hero } = run(state, config, 1, { input }).state.abyss;
    return Math.hypot(hero.x - 500, hero.y - 500);
  };

  assert.ok(Math.abs(walked(RIGHT) - 172) < 2);
  assert.ok(Math.abs(walked(walking(1, 1)) - 172) < 2, 'no faster across');
  assert.ok(Math.abs(walked(walking(0.5, 0)) - 86) < 2);
  assert.equal(walked(walking()), 0);

  const { hero } = run(state, config, STEP, { input: walking(0, -1) }).state.abyss;
  assert.equal(hero.face, -Math.PI / 2);
  assert.equal(hero.moving, true);
  assert.equal(hero.py, 500, 'and where they were is kept, to draw between');
});

test('nobody walks through the walls or what stands on the floor', () => {
  const { config, state } = descent({ abyss: { posts: [{ x: 600, y: 500, r: 30, look: 0 }] } });
  const stopped = run(state, config, 2, { input: RIGHT }).state.abyss.hero;
  assert.ok(Math.hypot(stopped.x - 600, stopped.y - 500) >= 30 + HERO_RADIUS);

  const cornered = run(state, config, 8, { input: walking(-1, -1) }).state.abyss.hero;
  assert.ok(cornered.x > HERO_RADIUS && cornered.y > HERO_RADIUS && cornered.x < 20 && cornered.y < 20);
});

test('glints near the hero fly to them, those far off wait, and gathered quickly they chime up a scale', () => {
  const { config, state } = descent({ abyss: { glints: [glint(530, 500), glint(545, 500), glint(700, 500)] } });
  const { state: after, events } = run(state, config, 0.5);

  assert.deepEqual(named(events, 'glint').map(({ run: chime }) => chime), [1, 2]);
  assert.deepEqual(after.abyss.glints.map(({ x }) => x), [700]);
  assert.equal(after.abyss.xp, 2);
  assert.equal(after.abyss.points, 2);
  assert.equal(run(after, config, 1).state.abyss.run, 0, 'and the scale starts over after a while');
});

test('enough glints make a level, which holds everything still until a card is chosen', () => {
  const { config, state } = descent({ abyss: { glints: [glint(510, 500, needAt(1) + 1)], foes: [foe('skitter', { speed: 90 })] } });
  const { state: offered, events } = run(state, config, 0.5, { cards: false, until: (next) => next.abyss.offer !== null });

  assert.equal(only(events, 'level').level, 2);
  assert.equal(offered.abyss.offer.length, 3);
  assert.equal(offered.abyss.xp, 1, 'what was over counts towards the next');

  const held = run(offered, config, 1, { cards: false, input: RIGHT });
  assert.equal(held.state.abyss, offered.abyss, 'nobody moves');

  const taken = chooseCard(offered, config, 1);
  assert.equal(taken.abyss.offer, null);
  assert.equal(only(taken.events, 'card').kind, offered.abyss.offer[1].kind);
  assert.ok(taken.abyss.hero.safe >= 0.5, 'and nothing hurts for a moment');
});

test('two levels at once are two choices, one after the other', () => {
  const { config, state } = descent({ abyss: { glints: [glint(510, 500, needAt(1) + needAt(2))] } });
  const { state: offered } = run(state, config, 0.5, { cards: false, until: (next) => next.abyss.offer !== null });
  const once = chooseCard(offered, config, 0);
  assert.ok(once.abyss.offer);
  assert.equal(chooseCard(once, config, 0).abyss.offer, null);
});

test('a card that is not there, or not on offer, changes nothing', () => {
  const { config, state } = descent();
  assert.equal(chooseCard(state, config, 0), state);
  const offered = abyss(state, { offer: [{ kind: 'might', type: 'gift', level: 1 }] });
  assert.equal(chooseCard(offered, config, 2), offered);
  assert.equal(chooseCard({ ...offered, phase: GAME_PHASE.PAUSED }, config, 0).abyss, offered.abyss);
  const other = createInitialState(GAME_CONFIG, 1);
  assert.equal(chooseCard(other, GAME_CONFIG, 0), other);
});

test('each level takes more than the one before', () => {
  for (let level = 1; level < 40; level += 1) assert.ok(needAt(level + 1) > needAt(level));
});

test('a heart heals, a lodestone draws every glint, and a bomb clears the floor about the hero', () => {
  const near = foe('glimmit', { x: 700 });
  const { config, state } = descent({
    hero: { hp: 50 },
    abyss: { finds: [find('heart'), find('lodestone', { id: 61 }), find('bomb', { id: 62 })], glints: [glint(900, 900)], foes: [near, foe('wardstone', { x: 40, y: 40, hp: 900 })], fire: [{ id: 5, x: 900, y: 100, vx: 0, vy: 0, radius: 7, power: 5, life: 5 }] },
  });
  const { state: after, events } = run(state, config, STEP * 2);

  assert.deepEqual(named(events, 'find').map(({ kind }) => kind), ['heart', 'lodestone', 'bomb']);
  assert.equal(after.abyss.hero.hp, 80);
  assert.ok(after.abyss.glints[0].drawn);
  assert.equal(only(events, 'foe-down').id, near.id);
  assert.equal(after.abyss.foes[0].hp, 900, 'what is far off is spared');
  assert.deepEqual(after.abyss.fire, []);
});

test('a chest holds a relic to keep, and a level here and now', () => {
  const { config, state } = descent({ abyss: { finds: [find('chest')] } });
  const { state: after, events } = run(state, config, STEP * 2, { cards: false });
  const { id } = only(events, 'relic');

  assert.deepEqual(after.abyss.relics, [id]);
  assert.ok(RULES.relics.some((relic) => relic.id === id));
  assert.equal(after.abyss.level, 2);
  assert.ok(after.abyss.offer);
});

test('chests hold common relics most often and legendary ones hardly ever', () => {
  const found = { common: 0, rare: 0, epic: 0, legendary: 0 };
  for (let seed = 1; seed <= 600; seed += 1) {
    const { config, state } = descent({ seed: seed * 977, abyss: { finds: [find('chest')] } });
    const [id] = run(state, config, STEP, { cards: false }).state.abyss.relics;
    found[RULES.relics.find((relic) => relic.id === id).rarity] += 1;
  }
  assert.ok(found.common > found.rare && found.rare > found.epic && found.epic > found.legendary && found.legendary > 0, JSON.stringify(found));
});

test('an old machine wakes when stood by for a while, once, and nods off when left', () => {
  const machine = { x: 500 + CABINET_REACH - 10, y: 500, lit: 0, holds: 'heart' };
  const { config, state } = descent({ abyss: { cabinets: [machine, { ...machine, x: 60, y: 60 }] } });

  const half = run(state, config, 1.2).state;
  assert.ok(half.abyss.cabinets[0].lit > 0.4 && half.abyss.cabinets[0].lit < 0.6);
  assert.equal(half.abyss.cabinets[1].lit, 0);
  assert.ok(run(half, config, 2, { input: walking(-1, 0) }).state.abyss.cabinets[0].lit < 0.3);

  const { state: lit, events } = run(half, config, 3);
  assert.equal(lit.abyss.cabinets[0].lit, 1);
  assert.equal(only(events, 'find-spawn').kind, 'heart');
  assert.equal(named(events, 'cabinet').length, 1);
});

test('a machine that knows a song has every foe dance to it: nobody comes on, hurts or shoots, and all tip double', () => {
  const machine = { x: 500 + CABINET_REACH - 10, y: 500, lit: 0.99, holds: 'disco' };
  const near = foe('skitter', { x: 512, y: 500, speed: 90 });
  const coil = foe('coilback', { x: 700, y: 500, actIn: 0.1 });
  const { config, state } = descent({ abyss: { cabinets: [machine], foes: [foe('gloop', { x: 640, y: 380, speed: 90 })], fire: [{ id: 5, x: 900, y: 900, vx: 0, vy: 0, radius: 7, power: 5, life: 9 }] } });
  const { state: on, events } = run(state, config, 0.1);
  assert.ok(named(events, 'disco').length === 1 && named(events, 'cabinet').length === 1 && named(events, 'find-spawn').length === 0);
  assert.equal(on.abyss.fire.length, 0, 'what was in the air is gone');
  assert.ok(on.abyss.disco > DISCO_SECONDS - 0.2);

  const party = run(abyss(on, { foes: [near, coil] }), config, 3);
  assert.equal(party.state.abyss.hero.hp, state.abyss.hero.hp);
  assert.equal(named(party.events, 'foe-shot').length, 0);
  const [, still] = party.state.abyss.foes;
  assert.ok(Math.hypot(still.x - 700, still.y - 500) < 1, 'it stays where it dances');

  const tips = (disco) => run(abyss(state, { cabinets: [], disco, foes: [foe('wardstone', { x: 800, y: 500, hp: 0 })] }), config, STEP).state.abyss.glints.reduce((sum, { worth }) => sum + worth, 0);
  assert.equal(tips(5), tips(0) * 2);

  const after = run(party.state, config, DISCO_SECONDS);
  assert.equal(named(after.events, 'disco-end').length, 1);
  assert.ok(named(after.events, 'hero-hit').length > 0, 'back to work');
});

test('there is cake: everybody goes for it, whatever they were about, and nobody minds the hero until it is gone', () => {
  const machine = { x: 500 + CABINET_REACH - 10, y: 500, lit: 0.99, holds: 'cake' };
  const kinds = ['skitter', 'gloop', 'coilback', 'emberling', 'wardstone'];
  const crowd = kinds.map((kind, index) => foe(kind, { x: 300 + index * 110, y: 760, speed: 120, stage: kind === 'emberling' ? 2 : 0, actIn: 0.2 }));
  const strays = [foe('tokenjaw', { x: 420, y: 420, speed: 100 }), foe('fangle', { x: 700, y: 300, speed: 100, face: 0 })];
  const { config, state } = descent({ abyss: { cabinets: [machine], foes: [...crowd, ...strays, foe('gloop', { x: 505, y: 505, speed: 0 })], fire: [{ id: 5, x: 900, y: 900, vx: 0, vy: 0, radius: 7, power: 5, life: 9 }] } });
  const { state: on, events } = run(state, config, 0.1);
  assert.equal(named(events, 'find-spawn').length, 0);
  const at = only(events, 'cake');
  assert.deepEqual([on.abyss.cake.x, on.abyss.cake.y, on.abyss.fire.length], [at.x, at.y, 0]);

  const feast = run(on, config, 4);
  assert.equal(feast.state.abyss.hero.hp, on.abyss.hero.hp);
  assert.equal(named(feast.events, 'foe-shot').length, 0);
  for (const { id, kind } of crowd) {
    const { x, y, r } = feast.state.abyss.foes.find((one) => one.id === id);
    assert.ok(Math.hypot(x - at.x, y - at.y) < r + 110, `${kind} is there`);
  }
  const jaw = feast.state.abyss.foes.find(({ kind }) => kind === 'tokenjaw');
  assert.ok(Math.hypot(jaw.x - at.x, jaw.y - at.y) > 200, 'who is on the run stays on the run');

  const after = run(feast.state, config, CAKE_SECONDS);
  assert.equal(only(after.events, 'cake-end').x, at.x);
  assert.equal(after.state.abyss.cake, null);
  assert.ok(named(after.events, 'hero-hit').length > 0);
});

test('a hero who has had their naps sets out healthier and hits harder', () => {
  const fresh = descent({ rest: 3 }).state.abyss.hero;
  assert.equal(fresh.maxHp, descent().state.abyss.hero.maxHp + 3 * REST.health);
  const left = (rest) => {
    const { config, state } = descent({ rest, abyss: { arms: { spark: 1 }, foes: [foe('wardstone', { x: 640, y: 500, hp: 900 })] } });
    return run(state, config, 1).state.abyss.foes[0].hp;
  };
  assert.ok(left(5) < left(0));
});

test('hearts fall sooner for a hero in need', () => {
  const soon = (hp) => { const { config, state } = descent({ hero: { hp }, abyss: { heartIn: 100 } }); return run(state, config, 1).state.abyss.heartIn; };
  assert.ok(soon(20) < soon(100) - 1);
});

test('with the Collector down there is nothing left to choose a card for', () => {
  const { config, state } = descent({ floors: [floor({ boss: true })], abyss: { foes: [], finds: [find('chest')], glints: Array.from({ length: 30 }, () => glint(500, 500, 40)) } });
  const { state: end, events } = run(state, config, 5, { cards: false });
  assert.ok(named(events, 'level').length > 0);
  assert.equal(end.phase, GAME_PHASE.GAME_OVER);
  assert.equal(getWinner(end), 'player');
});

test('who hurt the hero last is remembered, whatever it was with', () => {
  const by = (placed, floors) => { const { config, state } = descent({ floors, abyss: placed }); return run(state, config, STEP * 2).state.abyss.hurtBy; };
  const shot = { id: 5, x: 500, y: 500, vx: 0, vy: 0, radius: 7, power: 5, life: 9 };
  assert.equal(by({}), null);
  assert.equal(by({ foes: [foe('gloop', { x: 505, y: 500 })] }), 'gloop');
  assert.equal(by({ fire: [shot] }), 'coilback');
});

test('the hatch opens when the floor has been held long enough, and leads down', () => {
  const soul = find('soul', { x: 100, y: 100, species: 'gloop' });
  const { config, state } = descent({ hero: { hp: 40 }, abyss: { time: 59.99, hatch: { x: 560, y: 500, open: false }, finds: [soul], glints: [glint(100, 900, 4)] } });
  const { state: open, events } = run(state, config, 0.1);
  assert.equal(named(events, 'hatch-open').length, 1);
  assert.equal(open.abyss.floor, 0, 'nobody is dragged down it');

  const { state: below, events: down } = run(open, config, 1, { input: RIGHT, until: (next) => next.abyss.floor === 1 });
  assert.deepEqual({ ...only(down, 'floor-clear') }, { type: 'floor-clear', floor: 0, bonus: 500, last: false });
  assert.equal(only(down, 'floor').name, 'Below');
  assert.deepEqual([below.abyss.time, below.abyss.foes, below.abyss.finds, below.abyss.hatch.open], [0, [], [], false]);
  assert.equal(below.abyss.hero.hp, 70, 'a breath on the way');
  assert.equal(below.abyss.xp, 2, 'half of what was left lying comes along');
  assert.deepEqual(below.abyss.friends.map(({ species }) => species), ['gloop'], 'and a soul nobody picked up');
});

test('with no health left the descent is over, and what was won stays won', () => {
  const { config, state } = descent({ hero: { hp: 5 }, abyss: { foes: [foe('gloop', { x: 505 })], relics: ['coil'], owed: 0 } });
  const { state: after, events } = run(state, config, 1);

  assert.equal(after.phase, GAME_PHASE.GAME_OVER);
  assert.equal(getWinner(after), 'opponent');
  assert.equal(only(events, 'hero-hit').hp, 0);
  assert.deepEqual(after.abyss.relics, ['coil']);
});

test('a second coin gets the hero up again, once', () => {
  const { config, state } = descent({ relics: { coin: 1 }, hero: { hp: 5 }, abyss: { foes: [foe('gloop', { x: 505, hp: 900 })] } });
  const { state: up, events } = run(state, config, STEP);
  assert.equal(only(events, 'hero-rise').type, 'hero-rise');
  assert.equal(up.abyss.hero.hp, 40);
  assert.ok(up.abyss.foes[0].vx > 300, 'and throws back whoever did it');

  const again = run(abyss(up, { hero: { ...up.abyss.hero, hp: 1, safe: 0 }, foes: [foe('gloop', { x: up.abyss.hero.x })] }), config, 0.5);
  assert.equal(again.state.phase, GAME_PHASE.GAME_OVER);
});

test('relics worn help from the first step', () => {
  const plain = createInitialState(descent().config, 1).abyss;
  const worn = createInitialState(descent({ relics: { battery: 2, key: 2 } }).config, 1).abyss;
  assert.equal(worn.hero.maxHp, plain.hero.maxHp + 20);
  assert.equal(worn.owed, 2);
  assert.equal(createInitialState(descent({ relics: { 'long-gone': 3 } }).config, 1).abyss.hero.maxHp, plain.hero.maxHp, 'one the game no longer has does nothing');

  const { config, state } = descent({ relics: { overclock: 1 }, abyss: { glints: [glint(510, 500, needAt(1))], foes: [foe('glimmit', { x: 620 })] } });
  assert.equal(named(run(state, config, 0.3).events, 'foe-down').length, 1, 'a level sets off a wave');
});

test('nobody comes and the clock stands while a floor is new', () => {
  const { config, state } = descent({ floors: [floor({ crowd: [20, 20] })], abyss: { calm: 1 } });
  const { abyss: calm } = run(state, config, 0.9).state;
  assert.deepEqual([calm.time, calm.foes.length], [0, 0]);
  assert.ok(run(state, config, 2).state.abyss.foes.length > 0);
});

test('with the Collector down the world is won: everything comes to the hero, and nobody leaves without the chest', () => {
  const { config, state } = descent({ floors: [floor({ boss: true })] });
  const boss = foe('collector', { x: 500, y: 200, hp: 1 });
  const placed = abyss(state, { arms: { arc: 6 }, foes: [boss, foe('glimmit', { x: 900, y: 900 })], hero: { ...state.abyss.hero, x: 500, y: 400 }, glints: [glint(100, 900)], omens: [{ id: 1, x: 500, y: 400, r: 60, left: 1, total: 1, power: 500 }] });
  const { state: after, events } = run(placed, config, 6);

  assert.equal(after.phase, GAME_PHASE.GAME_OVER);
  assert.equal(getWinner(after), 'player');
  assert.equal(named(events, 'foe-down').length, 2, 'the rest go with it');
  assert.equal(only(events, 'floor-clear').last, true);
  assert.equal(named(events, 'hero-hit').length, 0, 'and nothing can hurt any more');
  assert.notEqual(RULES.relics.find(({ id }) => id === only(events, 'relic').id).rarity, 'common');
  assert.ok(named(events, 'glint').length > 0);
});
