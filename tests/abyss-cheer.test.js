import test from 'node:test';
import assert from 'node:assert/strict';

import { drawAbyss } from '../src/adapters/canvas/abyss.js';
import { Cheer } from '../src/adapters/canvas/abyss-cheer.js';
import { aloft, danceStep } from '../src/adapters/canvas/abyss-party.js';
import { DepthView } from '../src/adapters/canvas/abyss-view.js';
import { Effects } from '../src/adapters/effects.js';
import * as banter from '../src/application/abyss-banter.js';
import { SPECIES } from '../src/application/den.js';
import { ABYSS_CONFIG } from '../src/config.js';
import { CAKE_SECONDS, DISCO_SECONDS } from '../src/domain/abyss.js';
import { createInitialState, GAME_PHASE, startGame } from '../src/domain/game.js';
import { foe, friendOf } from './support/abyss-depths.js';
import { callsNamed, createRecordingContext, fakeGlows } from './support/fake-canvas.js';

// The bright side of the Abyss game: everybody goes home by balloon, and has something to say.

const config = ABYSS_CONFIG;
const started = startGame(createInitialState(config, 3), config);
const at = started.abyss.hero;
const near = (dx = 60, dy = 0) => ({ x: at.x + dx, y: at.y + dy, px: at.x + dx, py: at.y + dy });
const depths = (changes = {}) => ({ ...started.abyss, posts: [], cabinets: [], foes: [], friends: [], ...changes });
const down = (changes = {}) => ({ type: 'foe-down', id: 7, kind: 'gloop', x: at.x, y: at.y, r: 15, elite: false, gilded: false, ...changes });
const TALKS = { jokes: true, still: false };
const said = ({ bubbles }) => bubbles.map(({ text }) => text);

function draw(abyss, cheer, { reducedMotion = false } = {}) {
  const ctx = createRecordingContext();
  const view = new DepthView();
  view.cheer = cheer;
  const state = { ...started, phase: GAME_PHASE.RUNNING, serveCountdown: 0, abyss };
  view.update(state, config, 0, 1);
  drawAbyss(ctx, state, config, 1000, { glows: fakeGlows, effects: new Effects({ random: () => 0.5, reducedMotion }), view });
  assert.equal(callsNamed(ctx, 'save').length, callsNamed(ctx, 'restore').length);
  return ctx;
}
const layers = (ctx, name) => callsNamed(ctx, 'drawImage').filter(({ args }) => String(args[0].layer).startsWith(name)).length;
const texts = (ctx) => callsNamed(ctx, 'fillText').map(({ args }) => args[0]);

test('everybody has something to say, short enough for a bubble', () => {
  const kinds = [...SPECIES, 'collector'];
  for (const kind of kinds) assert.ok(banter.ARRIVALS[kind].length > 0 && banter.JOBS[kind], kind);
  for (const species of SPECIES) assert.ok(banter.HELLOS[species] && banter.SMALL_TALK[species].length > 0 && banter.CUDDLES[species], species);
  for (const act of ['fan', 'slam', 'ring', 'drag', 'spiral', 'call']) assert.ok(banter.COLLECTOR[act].length > 0, act);
  const lines = [...Object.values(banter.ARRIVALS), ...Object.values(banter.SMALL_TALK), ...Object.values(banter.COLLECTOR), banter.CROWD, banter.GOODBYES, banter.DANCERS, banter.GROWN, banter.PEP_TALK, Object.values(banter.HELLOS)].flat();
  assert.ok(lines.every((line) => line.length <= 36), lines.find((line) => line.length > 36));
});

test('the last word says what went wrong, and always something that went right', () => {
  assert.match(banter.lastWord({ hurtBy: 'gloop', kills: 312 }, false), /^A Gloop hugged you.*312 went home early/);
  assert.match(banter.lastWord({ hurtBy: null, kills: 0 }, false), /lie-down.*Up you get!$/);
  assert.match(banter.lastWord({ hurtBy: 'gloop', kills: 3 }, false, 2), /After this nap: \+40 health\.$/);
  assert.match(banter.lastWord({ hurtBy: 'collector', kills: 5000 }, true), /beach.*5000/);
});

test('whoever goes down goes up, under a balloon, and is soon out of sight', () => {
  const cheer = new Cheer(() => 0.9);
  cheer.note([down(), down({ id: 8, gilded: true }), down({ id: 9, elite: true, r: 30 })], depths(), TALKS);
  assert.equal(cheer.leavers.length, 3);
  assert.equal(said(cheer).length, 1, 'a champion says goodbye');
  cheer.update(depths(), 0.8, true);
  const [first] = cheer.leavers;
  assert.ok(aloft(first).y < at.y - 20);
  assert.equal(layers(draw(depths(), cheer), 'balloon'), 3);
  cheer.update(depths(), 0, true);
  assert.equal(cheer.leavers.length, 3, 'time stands still in a pause');
  cheer.update(depths(), 5, true);
  assert.equal(cheer.leavers.length, 0);
});

test('a crowd does not fill the sky, less motion keeps it empty, and a new floor clears it', () => {
  const cheer = new Cheer(() => 0.9);
  const crowd = Array.from({ length: 60 }, (_, id) => down({ id }));
  cheer.note(crowd, depths(), TALKS);
  assert.ok(cheer.leavers.length <= 16);
  cheer.note([down({ id: 99, elite: true })], depths(), TALKS);
  assert.equal(cheer.leavers.at(-1).id, 99, 'there is always room for a champion');
  cheer.note([{ type: 'floor' }], depths(), TALKS);
  assert.deepEqual([cheer.leavers, cheer.bubbles], [[], []]);
  cheer.note(crowd, depths(), { jokes: true, still: true });
  assert.equal(cheer.leavers.length, 0);
});

test('the Collector comes out of the smoke, and takes a whole bunch of balloons', () => {
  const cheer = new Cheer(() => 0.9);
  cheer.note([down({ kind: 'collector', r: 60 })], depths(), TALKS);
  assert.equal(layers(draw(depths(), cheer), 'balloon'), 0, 'not yet');
  cheer.update(depths(), 2, true);
  assert.equal(layers(draw(depths(), cheer), 'balloon'), 5);
});

test('foes, friends and the Collector speak up when something happens to them, two at a time at most', () => {
  const cheer = new Cheer(() => 0);
  const boss = foe('collector', { ...near(0, -200), id: 3 });
  const abyss = depths({ foes: [foe('skitter', { ...near(), id: 1, elite: true }), boss], friends: [friendOf('gloop', near(-60))] });
  const answers = (event) => { cheer.bubbles = []; cheer.note([event], abyss, TALKS); return said(cheer); };
  assert.deepEqual(answers({ type: 'foe-arrive', id: 1, kind: 'skitter' }), [banter.ARRIVALS.skitter[0]]);
  assert.deepEqual(answers({ type: 'friend-join', species: 'gloop', sent: false }), [banter.HELLOS.gloop]);
  assert.deepEqual(answers({ type: 'friend-join', species: 'gloop', sent: true }), []);
  assert.deepEqual(answers({ type: 'friend-evolve', species: 'gloop' }), [banter.GROWN[0]]);
  assert.deepEqual(answers({ type: 'boss-act', act: 'slam' }), [banter.COLLECTOR.slam[0]]);
  assert.deepEqual(answers({ type: 'hero-hit', hp: 90 }), []);
  assert.deepEqual(answers({ type: 'hero-hit', hp: 9 }), [banter.PEP_TALK[0]]);
  assert.deepEqual(answers({ type: 'hero-hit', hp: 8 }), [], 'and does not go on about it');
  assert.deepEqual(answers({ type: 'glint', run: 1 }), []);

  for (const who of ['foe 1', 'foe 2', 'foe 3']) cheer.say(who, who, true);
  assert.deepEqual(said(cheer), ['foe 2', 'foe 3']);
  cheer.say('foe 4', 'foe 4');
  assert.deepEqual(said(cheer), ['foe 2', 'foe 3'], 'nobody is cut short for small talk');

  cheer.bubbles = [];
  cheer.note([{ type: 'foe-arrive', id: 1, kind: 'skitter' }, down({ elite: true })], abyss, { jokes: false, still: false });
  assert.deepEqual(said(cheer), [], 'without the fun extras nobody talks');
  assert.equal(cheer.leavers.length, 1, 'but they still go home');
});

test('now and then somebody near says something, and never the same thing twice in a row', () => {
  let turn = 0;
  const cheer = new Cheer(() => [0.1, 0.7, 0.4, 0.9][(turn += 1) % 4]);
  const abyss = depths({ foes: [foe('skitter', { ...near(), id: 1 })], friends: [friendOf('gloop', near(-60))] });
  const heard = [];
  for (let second = 0; second < 1200; second += 1) {
    cheer.update(abyss, 0.1, true);
    if (cheer.bubbles[0] && cheer.bubbles[0].age === 0) heard.push(cheer.bubbles[0].text);
  }
  assert.ok(heard.length >= 8 && heard.length <= 20, `${heard.length} in two minutes`);
  for (const lines of [banter.CROWD, banter.SMALL_TALK.gloop]) {
    const those = heard.filter((line) => lines.includes(line));
    assert.ok(those.every((line, index) => line !== those[index - 1]));
  }

  const alone = new Cheer(() => 0.9);
  alone.update(depths(), 30, true);
  alone.update(depths({ foes: [foe('gloop', near(900))] }), 30, true);
  alone.update(abyss, 30, false);
  assert.deepEqual(alone.bubbles, []);

  alone.note([{ type: 'cake' }], abyss, TALKS);
  alone.update(depths({ ...abyss, cake: { x: at.x, y: at.y, left: 5 } }), 1, true);
  assert.ok(banter.GUESTS.includes(said(alone)[0]));
  alone.bubbles = [];

  alone.note([{ type: 'disco' }], abyss, TALKS);
  alone.update(depths({ foes: abyss.foes, disco: 6 }), 1, true);
  assert.ok(banter.DANCERS.includes(said(alone)[0]));
});

test('a bubble hangs over whoever is talking, in lines, and goes when they do', () => {
  const cheer = new Cheer(() => 0);
  const abyss = depths({ foes: [foe('gloop', { ...near(), id: 1, elite: true })], friends: [friendOf('coilback', near(-60))] });
  const shown = (who, there = abyss) => { cheer.bubbles = [{ who, text: 'Bye, boss!', age: 1, life: 2 }]; return texts(draw(there, cheer)).includes('Bye, boss!'); };
  assert.ok(shown('foe 1') && shown('friend coilback'));
  assert.ok(!shown('foe 2') && !shown('friend gloop') && !shown('home 7'));
  assert.ok(!shown('foe 1', depths({ foes: [foe('gloop', { ...near(900), id: 1 })] })), 'not from off the board');
  const boss = foe('collector', { ...near(0, -330), id: 3 });
  assert.ok(shown('foe 3', depths({ foes: [boss] })), 'the Collector is heard with its head above the board');
  cheer.leavers = [{ id: 7, kind: 'gloop', x: at.x, y: at.y, size: 1, gilded: false, age: 0.2, life: 2 }];
  assert.ok(shown('home 7'));

  cheer.bubbles = [{ who: 'foe 1', text: 'I was told there would be cake.', age: 1, life: 2 }];
  assert.ok(!texts(draw(abyss, cheer)).includes('I was told there would be cake.'), 'too long for one line');
});

test('while the song lasts there are hats, lights and a mirror ball; otherwise only champions wear a bowler', () => {
  const foes = [foe('gloop', near()), foe('skitter', { ...near(-60), elite: true })];
  for (const reducedMotion of [false, true]) {
    const party = draw(depths({ foes, disco: DISCO_SECONDS / 2 }), new Cheer(), { reducedMotion });
    assert.deepEqual([layers(party, 'party hat'), layers(party, 'bowler')], [2, 0]);
    const work = draw(depths({ foes }), new Cheer(), { reducedMotion });
    assert.deepEqual([layers(work, 'party hat'), layers(work, 'bowler')], [0, 1]);
    assert.ok(callsNamed(party, 'fillRect').length > callsNamed(work, 'fillRect').length + 20, 'the mirrors');
  }
});

test('the cake is eaten slice by slice, and its candles go with it', () => {
  const cakes = (left, reducedMotion = false) => draw(depths({ cake: { x: at.x, y: at.y - 80, left } }), new Cheer(), { reducedMotion });
  const slice = (ctx) => callsNamed(ctx, 'drawImage').map(({ args }) => String(args[0].layer)).filter((layer) => layer.startsWith('cake'));
  const seen = Array.from({ length: 70 }, (_, index) => slice(cakes(CAKE_SECONDS - index / 10, index % 2 === 0)));
  assert.ok(seen.every(({ length }) => length === 1));
  assert.equal(new Set(seen.flat()).size, 8);
  const lit = (left) => callsNamed(cakes(left), 'drawImage').length;
  assert.ok(lit(6) > lit(0.5));
  assert.deepEqual(slice(draw(depths(), new Cheer())), []);
});

test('everybody hops on the beat, two a second', () => {
  assert.ok(danceStep(0.5, 1).lift < 1e-6 && danceStep(1, 2).lift < 1e-6);
  assert.ok(danceStep(0.25, 1).lift > 7.9);
  assert.ok(danceStep(0.25, 1).twist * danceStep(0.25, 2).twist < 0);
});
