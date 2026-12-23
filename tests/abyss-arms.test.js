import test from 'node:test';
import assert from 'node:assert/strict';

import { ARM_KINDS, ASCENDED, chooseCard, droneSpots, emberSpots, GIFT_KINDS, MOST_ARMS, TOP_LEVEL } from '../src/domain/abyss.js';
import { abyss, descent, foe, named, only, RULES, run, STEP } from './support/abyss-depths.js';

// What the hero of the Abyss game fights with: six arms that strike by themselves, the gifts that
// help them, and the cards they come from.

const armed = (arms, foes, more = {}) => descent({ abyss: { arms, foes, ...more } });
const tough = (x, y, more = {}) => foe('wardstone', { x, y, hp: 1e5, ...more });

test('every arm waits, ready, while nothing is near', () => {
  for (const arm of ARM_KINDS.filter((kind) => kind !== 'ember')) {
    const { config, state } = armed({ [arm]: 3 }, [tough(60, 60)]);
    const quiet = run(state, config, 1);
    assert.equal(named(quiet.events, 'arm').length, 0, arm);
    assert.ok(quiet.state.abyss.ready[arm] <= 0.1, arm);
  }
});

test('every arm hurts what is near, more with each level, and most once it has ascended', () => {
  for (const arm of ARM_KINDS) {
    const crowd = Array.from({ length: 12 }, (_, index) => tough(500 + Math.cos(index) * 95, 500 + Math.sin(index) * 95));
    const dealt = [1, 2, 3, 4, 5, ASCENDED].map((level) => {
      const { config, state } = armed({ [arm]: level }, crowd);
      const { foes } = run(abyss(state, { hero: { ...state.abyss.hero, safe: 99 } }), config, 6).state.abyss;
      return foes.reduce((sum, { hp }) => sum + 1e5 - hp, 0);
    });
    assert.ok(dealt[0] > 0, arm);
    assert.ok(dealt[4] > dealt[0] * 2, `${arm} ${dealt}`);
    assert.ok(dealt[5] > dealt[4] * 1.4, `${arm} ${dealt}`);
  }
});

test('sparks fly at the nearest, and spread round it when there are more of them than foes', () => {
  const { config, state } = armed({ spark: 5 }, [tough(700, 500), tough(900, 500)], {});
  const { shots } = run(state, config, STEP).state.abyss;
  assert.equal(shots.length, 3);
  const angles = shots.map(({ vx, vy }) => Math.atan2(vy, vx));
  assert.ok(Math.abs(angles[0]) < 0.01);
  assert.ok(new Set(angles.map((angle) => angle.toFixed(2))).size > 1);
});

test('a spark is gone where it hits, or off the edge; a strong one goes on through', () => {
  const row = [tough(560, 500), tough(660, 500)];
  const shot = { id: 1, kind: 'spark', x: 500, y: 500, vx: 520, vy: 0, radius: 6, power: 10, life: 0.85, hits: [] };
  const { config, state } = armed({}, row);
  assert.equal(named(run(abyss(state, { shots: [{ ...shot, pierce: 0 }] }), config, 0.6).events, 'foe-hit').length, 1);
  assert.equal(named(run(abyss(state, { shots: [{ ...shot, pierce: 1 }] }), config, 0.6).events, 'foe-hit').length, 2);
  assert.equal(run(abyss(state, { foes: [], shots: [{ ...shot, x: 990, pierce: 9 }] }), config, 0.1).state.abyss.shots.length, 0);
});

test('a disc leaps from one foe to the next, and comes back off the walls', () => {
  const { config, state } = armed({ rebound: 1 }, [tough(600, 500), tough(600, 640)]);
  const { events, state: after } = run(state, config, 2);
  assert.ok(named(events, 'disc-bounce').length >= 4);
  assert.ok(after.abyss.foes.every(({ hp }) => hp < 1e5));

  const disc = { id: 1, kind: 'disc', x: 980, y: 20, vx: 470, vy: -470, radius: 10, power: 1, life: 2, pierce: 4, hits: [] };
  const [back] = run(abyss(state, { arms: {}, foes: [], shots: [disc] }), config, 0.2).state.abyss.shots;
  assert.ok(back.vx < 0 && back.vy > 0);
  const [other] = run(abyss(state, { arms: {}, foes: [], shots: [{ ...disc, x: 20, y: 980, vx: -470, vy: 470 }] }), config, 0.2).state.abyss.shots;
  assert.ok(other.vx > 0 && other.vy < 0);
});

test('a wave of cold pushes and slows', () => {
  const { config, state } = armed({ frost: 1 }, [foe('gloop', { x: 580, hp: 900 })]);
  const { events, state: after } = run(state, config, STEP);
  assert.equal(only(events, 'arm').r, RULES.arms.frost.reach[0]);
  assert.ok(after.abyss.foes[0].chill > 1.5 && after.abyss.foes[0].vx > 100);
});

test('lightning tells where it struck, so that it can be drawn', () => {
  const { config, state } = armed({ arc: 1 }, [tough(600, 500), tough(400, 500), tough(500, 640)]);
  assert.equal(only(run(state, config, STEP).events, 'arm').targets.length, RULES.arms.arc.count[0]);
});

test('fires and drones go round the hero where the picture shows them', () => {
  const fires = emberSpots({ x: 100, y: 100 }, 3, 4, 70);
  assert.equal(fires.length, 4);
  assert.ok(fires.every(({ x, y }) => Math.abs(Math.hypot(x - 100, y - 100) - 70) < 1e-9));
  assert.equal(droneSpots({ x: 0, y: 0 }, 1, 3).length, 3);
});

test('gifts and relics count: might and a knuckle hit harder, haste and a coil strike more often', () => {
  const dealt = (relics, gifts) => {
    const { config, state } = descent({ relics, abyss: { arms: { arc: 1 }, gifts, foes: [tough(600, 500)] } });
    const { events, state: after } = run(state, config, 8);
    return { each: (1e5 - after.abyss.foes[0].hp) / named(events, 'foe-hit').length, times: named(events, 'arm').length };
  };
  const plain = dealt({}, {});
  assert.ok(dealt({}, { might: 5 }).each > plain.each * 1.5);
  assert.ok(dealt({ knuckle: 5 }, {}).each > plain.each * 1.2);
  assert.ok(dealt({ coil: 5 }, { haste: 5 }).times > plain.times * 1.5);
});

// Cards.

const offered = (more, seed = 7) => {
  const { config, state } = descent({ seed, abyss: { owed: 1, ...more } });
  return { config, state: run(state, config, STEP, { cards: false }).state };
};
const hand = (more, seed) => offered(more, seed).state.abyss.offer;

test('three different cards are offered, for things that can still grow', () => {
  for (let seed = 1; seed < 60; seed += 1) {
    const cards = hand({ arms: { spark: 2, arc: TOP_LEVEL }, gifts: { might: TOP_LEVEL } }, seed);
    assert.equal(new Set(cards.map(({ kind }) => kind)).size, 3);
    assert.ok(cards.every(({ kind }) => kind !== 'arc' && kind !== 'might'));
    assert.ok(cards.every(({ kind, level }) => level === (kind === 'spark' ? 3 : 1)));
  }
});

test('with all its hands full the hero is offered no other arm', () => {
  const arms = Object.fromEntries(ARM_KINDS.slice(0, MOST_ARMS).map((kind) => [kind, 2]));
  for (let seed = 1; seed < 60; seed += 1) {
    assert.ok(hand({ arms }, seed).every(({ kind, type }) => type !== 'arm' || kind in arms));
  }
});

test('an arm at its top ascends as soon as the gift that goes with it is there, and that is always on offer', () => {
  for (const arm of ARM_KINDS) {
    const { partner } = RULES.arms[arm];
    for (let seed = 1; seed < 10; seed += 1) {
      assert.ok(!hand({ arms: { [arm]: TOP_LEVEL } }, seed).some(({ level }) => level === ASCENDED));
      assert.deepEqual(hand({ arms: { [arm]: TOP_LEVEL }, gifts: { [partner]: 1 } }, seed)[0], { kind: arm, type: 'arm', level: ASCENDED });
    }
  }
  assert.equal(new Set(ARM_KINDS.map((arm) => RULES.arms[arm].partner)).size, ARM_KINDS.length, 'each has one of its own');
});

test('with everything grown there is still something to eat', () => {
  const arms = Object.fromEntries(ARM_KINDS.slice(0, MOST_ARMS).map((kind) => [kind, ASCENDED]));
  const { config, state } = offered({ arms, gifts: Object.fromEntries(GIFT_KINDS.map((kind) => [kind, TOP_LEVEL])) });
  assert.deepEqual(state.abyss.offer, [{ kind: 'snack', type: 'snack', level: 1 }]);
  const fed = chooseCard(abyss(state, { hero: { ...state.abyss.hero, hp: 30 } }), config, 0);
  assert.equal(fed.abyss.hero.hp, 70);
});

test('a card does what it says: an arm is there and ready, and vigor is health at once', () => {
  const { config, state } = descent();
  const take = (card) => chooseCard(abyss(state, { offer: [card] }), config, 0).abyss;
  const arm = take({ kind: 'frost', type: 'arm', level: 1 });
  assert.deepEqual([arm.arms, arm.ready.frost], [{ frost: 1 }, 0]);
  const hardy = take({ kind: 'vigor', type: 'gift', level: 1 });
  assert.deepEqual([hardy.hero.maxHp, hardy.hero.hp, hardy.gifts], [120, 120, { vigor: 1 }]);
});
