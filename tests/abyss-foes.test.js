import test from 'node:test';
import assert from 'node:assert/strict';

import { temperOf } from '../src/domain/abyss.js';
import { MOST_FOES } from '../src/domain/abyss-space.js';
import { abyss, descent, find, floor, foe, named, only, RULES, run, STEP, walking } from './support/abyss-depths.js';

// Who comes at the hero of the Abyss game, how each of them moves and fights, and what they
// leave when they fall.

const far = ({ x, y }, hero) => Math.hypot(x - hero.x, y - hero.y);
const alone = (being, more = {}) => descent({ abyss: { foes: [being], ...more } });

test('a floor fills up out of sight, as thickly as it says, and more thickly with time', () => {
  const { config, state } = descent({ floors: [floor({ width: 1600, height: 1600, crowd: [20, 80], seconds: 60 })] });
  const early = run(state, config, STEP).state.abyss;
  assert.ok(early.foes.length > 0);
  assert.ok(early.foes.every((being) => far(being, early.hero) > 260));

  const count = (time) => run(abyss(state, { time, hero: { ...state.abyss.hero, safe: 99, hp: 1e6 } }), config, 7).state.abyss.foes.length;
  const [sparse, dense] = [count(0), count(52)];
  assert.ok(sparse >= 18 && sparse < 36, `${sparse}`);
  assert.ok(dense >= 60, `${dense}`);
});

test('who comes on a floor comes in its time', () => {
  const herds = [{ kind: 'skitter', from: 0, weight: 1 }, { kind: 'coilback', from: 30, weight: 500 }];
  const { config, state } = descent({ floors: [floor({ crowd: [30, 30], herds })] });
  const kinds = (time) => new Set(run(abyss(state, { time }), config, 2).state.abyss.foes.map(({ kind }) => kind));
  assert.deepEqual([...kinds(0)], ['skitter']);
  assert.ok(kinds(31).has('coilback'));
});

test('champions, runners and surges come when the floor says', () => {
  const arrivals = [{ at: 0, what: 'champion', kind: 'skitter' }, { at: 0, what: 'runner', kind: 'tokenjaw' }, { at: 0.5, what: 'surge', kind: 'glimmit', count: 24 }, { at: 0.8, what: 'surge', kind: 'fangle', count: 10 }];
  const { config, state } = descent({ floors: [floor({ width: 1500, height: 1500, arrivals })], hero: { safe: 99 } });
  const { state: after, events } = run(state, config, 1);
  const { foes, hero, sent } = after.abyss;

  assert.equal(sent, 4);
  assert.deepEqual(named(events, 'foe-arrive').map(({ name }) => name), ['Skitter', 'Tokenjaw']);
  assert.deepEqual(named(events, 'surge').map(({ name }) => name), ['Glimmit', 'Fangle']);
  const [champion] = foes.filter(({ elite }) => elite);
  assert.ok(champion.hp > RULES.breeds.skitter.hp * 10 && champion.r > RULES.breeds.skitter.r * 1.5);

  const ring = foes.filter(({ kind }) => kind === 'glimmit').map((being) => Math.atan2(being.y - hero.y, being.x - hero.x)).sort((a, b) => a - b);
  const gaps = ring.map((angle, index) => (index === 0 ? ring[0] + Math.PI * 2 - ring[ring.length - 1] : angle - ring[index - 1]));
  assert.equal(ring.length, 24);
  assert.ok(Math.max(...gaps) > 0.7, 'the ring has a way out');
  assert.equal(new Set(foes.filter(({ kind }) => kind === 'fangle').map(({ face }) => face)).size, 1, 'a front flies one way');
});

test('no floor ever holds more than it can', () => {
  const crowd = Array.from({ length: MOST_FOES - 4 }, (_, index) => foe('glimmit', { x: 20 + (index % 40) * 20, y: 900 + Math.floor(index / 40) * 10 }));
  const { config, state } = descent({ floors: [floor({ crowd: [999, 999], arrivals: [{ at: 0, what: 'surge', kind: 'glimmit', count: 50 }] })], abyss: { foes: crowd } });
  assert.ok(run(state, config, 1).state.abyss.foes.length <= MOST_FOES);
});

test('most of them simply come for the hero, and one that is touched hurts, but not at every step', () => {
  const { config, state } = alone(foe('gloop', { x: 640, speed: 44 }));
  const near = run(state, config, 1).state.abyss.foes[0];
  assert.ok(Math.abs(near.x - 596) < 2);

  const { state: after, events } = run(state, config, 4.2);
  assert.ok(named(events, 'hero-hit').length >= 1 && named(events, 'hero-hit').length <= 4);
  assert.equal(after.abyss.hero.hp, 100 - RULES.breeds.gloop.power * named(events, 'hero-hit').length);
});

test('a shield takes one hit', () => {
  const { config, state } = descent({ hero: { shield: 1 }, abyss: { foes: [foe('gloop', { x: 505 })] } });
  const { state: after, events } = run(state, config, 0.3);
  assert.equal(named(events, 'hero-block').length, 1);
  assert.deepEqual([after.abyss.hero.hp, after.abyss.hero.shield], [100, 0]);
});

test('thorns hurt whoever touches', () => {
  const { config, state } = descent({ relics: { thorns: 1 }, abyss: { foes: [foe('glimmit', { x: 505 })] } });
  assert.equal(named(run(state, config, 0.1).events, 'foe-down').length, 1);
});

test('a skitter dashes and rests', () => {
  const { config, state } = alone(foe('skitter', { x: 900, speed: 96, actIn: 0.5 }));
  const steps = [];
  let before = 900;
  run(state, config, 3, { until: (next) => { const { x } = next.abyss.foes[0]; steps.push((before - x) / STEP); before = x; return false; } });
  assert.ok(steps.some((pace) => pace > 100) && steps.some((pace) => pace < 30));
});

test('a coilback keeps its distance and shoots, a champion of its kind in a fan', () => {
  const { config, state } = alone(foe('coilback', { x: 720, speed: 40, actIn: 0.1 }));
  const { state: after, events } = run(state, config, 0.5);
  assert.deepEqual({ count: only(events, 'foe-shot').count, fire: after.abyss.fire.length }, { count: 1, fire: 1 });
  assert.ok(after.abyss.fire[0].vx < 0);
  const hit = run(after, config, 3);
  assert.equal(named(hit.events, 'hero-hit').length, 1);

  const close = run(abyss(state, { foes: [foe('coilback', { x: 620, speed: 40 })] }), config, 0.5).state.abyss.foes[0];
  assert.ok(close.x > 620, 'it backs off');
  assert.equal(run(abyss(state, { foes: [foe('coilback', { x: 720, actIn: 0, elite: true })] }), config, STEP).state.abyss.fire.length, 5);
  assert.equal(named(run(abyss(state, { foes: [foe('coilback', { x: 960, actIn: 0 })] }), config, 0.2).events, 'foe-shot').length, 0, 'from too far it holds its fire');
});

test('an emberling glows before it goes, straight at where the hero was', () => {
  const { config, state } = alone(foe('emberling', { x: 640, speed: 72, actIn: 0 }));
  const { state: glowing } = run(state, config, 0.3);
  assert.equal(glowing.abyss.foes[0].stage, 1);
  const { state: gone, events } = run(glowing, config, 0.7, { input: walking(0, 1) });
  assert.equal(gone.abyss.foes[0].turns, 1);
  assert.ok(gone.abyss.foes[0].x < 560);
  assert.equal(named(events, 'hero-hit').length, 0, 'stepping aside is enough');
  assert.equal(run(gone, config, 0.4).state.abyss.foes[0].stage, 0, 'and it has to catch its breath');
});

test('a fangle flies straight on, over everything, and is gone once it is past', () => {
  const { config, state } = alone(foe('fangle', { x: 100, y: 300, face: 0, speed: 165 }), { posts: [{ x: 300, y: 300, r: 30, look: 0 }] });
  const mid = run(state, config, 2).state.abyss.foes[0];
  assert.equal(mid.y, 300);
  assert.ok(Math.abs(mid.x - 430) < 3);
  const { state: after, events } = run(state, config, 8);
  assert.equal(after.abyss.foes.length, 0);
  assert.equal(named(events, 'foe-down').length, 0, 'nobody gets anything for it');
});

test('a tokenjaw runs from the hero, gets away in the end, and pays well if caught', () => {
  const { config, state } = alone(foe('tokenjaw', { x: 600, speed: 150, actIn: 2 }));
  const { state: after } = run(state, config, 1);
  assert.ok(far(after.abyss.foes[0], after.abyss.hero) > 150);
  const { state: empty, events } = run(state, config, 2.5);
  assert.deepEqual([empty.abyss.foes.length, only(events, 'foe-gone').kind], [0, 'tokenjaw']);

  const caught = run(abyss(state, { foes: [foe('tokenjaw', { x: 800, hp: 0 })] }), config, STEP);
  assert.ok(named(caught.events, 'find-spawn').some(({ kind }) => kind === 'chest'));
});

test('foes keep off one another and off what stands on the floor, and one left far behind comes round again', () => {
  const pair = [foe('gloop', { x: 763, y: 495 }), foe('gloop', { x: 767, y: 495 }), foe('gloop', { x: 300, y: 300 })];
  const { config, state } = descent({ abyss: { foes: pair, posts: [{ x: 304, y: 300, r: 30, look: 0 }] } });
  const { foes } = run(state, config, 0.5).state.abyss;
  assert.ok(Math.abs(foes[0].x - foes[1].x) > 25);
  assert.ok(Math.hypot(foes[2].x - 304, foes[2].y - 300) >= 30);

  const wide = descent({ floors: [floor({ width: 2400, height: 2400 })], abyss: { foes: [foe('gloop', { x: 60, y: 60 })] } });
  const [back] = run(wide.state, wide.config, STEP).state.abyss.foes;
  assert.ok(far(back, { x: 1200, y: 1200 }) < 620);
  assert.deepEqual([back.px, back.py], [back.x, back.y], 'without a streak across the board');
});

test('a foe that falls leaves glints and points, a gloop two small ones, a champion a chest', () => {
  const fallen = (being, more) => { const { config, state } = alone(being, more); return run(state, config, STEP); };

  const plain = fallen(foe('skitter', { x: 800, hp: 0 }));
  assert.deepEqual([plain.state.abyss.kills, plain.state.abyss.points, plain.state.abyss.glints.length], [1, 15, 1]);
  assert.equal(only(plain.events, 'foe-down').kind, 'skitter');

  const { foes } = fallen(foe('gloop', { x: 800, hp: 0 })).state.abyss;
  assert.deepEqual(foes.map(({ kind, small }) => [kind, small]), [['gloop', true], ['gloop', true]]);
  assert.equal(fallen(foe('gloop', { x: 800, hp: 0, small: true })).state.abyss.foes.length, 0);

  const champion = fallen(foe('skitter', { x: 800, hp: 0, elite: true }));
  assert.ok(named(champion.events, 'find-spawn').some(({ kind }) => kind === 'chest'));
  assert.equal(champion.state.abyss.points, 150);
  assert.equal(champion.state.abyss.glints.reduce((sum, { worth }) => sum + worth, 0), 9);
});

test('so many glints and no more: what falls after makes those there worth more', () => {
  const glints = Array.from({ length: 130 }, (_, index) => ({ id: index, x: 20, y: 20, worth: 1, drawn: false }));
  const { config, state } = alone(foe('wardstone', { x: 800, hp: 0 }), { glints });
  const after = run(state, config, STEP).state.abyss.glints;
  assert.equal(after.length, 130);
  assert.equal(after.reduce((sum, { worth }) => sum + worth, 0), 136);
});

test('now and then one leaves its soul or a heart, and a gilded one always its soul', () => {
  const { config, state } = descent();
  const left = (being, more) => run(abyss(state, { foes: [being], ...more }), config, STEP).state.abyss;
  const due = left(foe('skitter', { x: 800, hp: 0 }), { soulIn: 0, heartIn: 0 });
  assert.deepEqual(due.finds.map(({ kind, species }) => [kind, species]), [['soul', 'skitter'], ['heart', null]]);
  assert.ok(due.soulIn > 30, 'the next is a while off');

  assert.deepEqual(left(foe('skitter', { x: 800, hp: 0 })).finds, []);
  assert.equal(left(foe('skitter', { x: 800, hp: 0, gilded: true })).finds[0].gilded, true);
  assert.equal(left(foe('skitter', { x: 800, hp: 0 }), { soulIn: 0, finds: [find('soul', { x: 90, y: 90, species: 'gloop' })] }).finds.length, 1, 'one at a time');
  assert.equal(left(foe('gloop', { x: 800, hp: 0, small: true }), { soulIn: 0 }).finds.length, 0, 'half a gloop has none');
});

test('a warm fuse heals at every fifteenth foe down', () => {
  const { config, state } = descent({ relics: { fuse: 3 }, hero: { hp: 50 }, abyss: { kills: 13, foes: [foe('skitter', { x: 800, hp: 0 })] } });
  const once = run(state, config, STEP).state;
  assert.equal(once.abyss.hero.hp, 50);
  assert.equal(run(abyss(once, { foes: [foe('skitter', { x: 800, hp: 0 })] }), config, STEP).state.abyss.hero.hp, 53);
});

// The Collector.

const seat = (boss = {}, more = {}) => {
  const made = descent({ floors: [floor({ boss: true })] });
  return { config: made.config, state: abyss(made.state, { foes: [foe('collector', { x: 500, y: 300, ...boss })], hero: { ...made.state.abyss.hero, x: 500, y: 640 }, ...more }) };
};

test('the Collector sits on its own floor from the start, across from the hero', () => {
  const { state } = descent({ floors: [floor({ boss: true })] });
  const [boss] = state.abyss.foes;
  assert.equal(boss.kind, 'collector');
  assert.ok(far(boss, state.abyss.hero) > 300);
});

test('it loses its patience at each third of its health, and says so', () => {
  assert.deepEqual([1, 0.7, 0.6, 0.3, 0].map((share) => temperOf({ hp: share * 90, maxHp: 90 })), [0, 0, 1, 2, 2]);
  const { config, state } = seat({ hp: 0.67 * 900, maxHp: 900, stage: 1, turns: 2 }, { arms: { arc: 6 } });
  const { events, state: after } = run(state, config, 0.2);
  assert.equal(only(events, 'foe-rage').phase, 1);
  assert.equal(after.abyss.foes[0].turns, 0);
});

/** Its act by its place in the list of a temper, run through once. */
function act(temper, turn, input = walking(), seconds = 5) {
  const { config, state } = seat({ hp: [90, 50, 20][temper], maxHp: 90, turns: turn, actIn: 0 }, { hero: { ...seat().state.abyss.hero, hp: 1e6 } });
  return run(state, config, seconds, { input, until: (next) => next.abyss.foes[0].turns > turn });
}

test('it throws coins in a fan, in a ring with two ways through, and in a spiral', () => {
  const fan = act(0, 0);
  assert.equal(only(fan.events, 'boss-act').act, 'fan');
  assert.equal(fan.state.abyss.fire.length, 7);

  const ring = act(1, 0);
  assert.equal(only(ring.events, 'boss-act').act, 'ring');
  assert.equal(ring.state.abyss.fire.length, 16);

  const spiral = act(2, 0);
  assert.equal(only(spiral.events, 'boss-act').act, 'spiral');
  assert.ok(named(spiral.events, 'foe-shot').length >= 15);
});

test('it slams the floor where the hero is, with warning enough to walk away', () => {
  const { state, events } = act(0, 1);
  assert.equal(only(events, 'boss-act').act, 'slam');
  assert.equal(named(events, 'omen').length, 4);
  const [first] = state.abyss.omens;
  assert.deepEqual([first.x, first.y], [state.abyss.hero.x, state.abyss.hero.y]);

  const { config } = seat();
  const lone = abyss(state, { omens: [first] });
  assert.equal(named(run(lone, config, 1.2).events, 'hero-hit').length, 1);
  const dodged = run(lone, config, 1.2, { input: walking(1, 0) });
  assert.deepEqual([named(dodged.events, 'hero-hit').length, named(dodged.events, 'omen-burst').length], [0, 1]);
});

test('it breathes in, and who walks away from it holds their own', () => {
  const { state, events } = act(1, 2, walking(), 4);
  assert.equal(only(events, 'boss-act').act, 'drag');
  assert.ok(state.abyss.hero.y < 640 - 150);
  assert.ok(act(1, 2, walking(0, 1), 4).state.abyss.hero.y > 640);
});

test('it calls for company', () => {
  const { state, events } = act(0, 3);
  assert.equal(only(events, 'boss-act').act, 'call');
  assert.equal(state.abyss.foes.length, 1 + 7);
});

test('nothing pushes it, cold hardly slows it', () => {
  const { config, state } = seat({ hp: 9000, maxHp: 9000 }, { arms: { frost: 6 }, hero: { ...seat().state.abyss.hero, y: 430 } });
  const [boss] = run(state, config, 0.1).state.abyss.foes;
  assert.ok(boss.hp < 9000);
  assert.deepEqual([boss.vx, boss.vy], [0, 0]);
  assert.ok(boss.chill < 1);
});
