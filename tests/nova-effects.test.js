import test from 'node:test';
import assert from 'node:assert/strict';

import { playEvents } from '../src/adapters/canvas/event-effects.js';
import { playNovaEvent } from '../src/adapters/canvas/nova-effects.js';
import { DUST_RGB, LOOT_STYLE, MODULE_STYLE, SUPER_STYLE, THEME } from '../src/adapters/canvas/theme.js';
import { Effects } from '../src/adapters/effects.js';
import { NOVA_CONFIG } from '../src/config.js';
import { createInitialState } from '../src/domain/game.js';

// What the Nova game's events leave on the board.

const config = NOVA_CONFIG;
const { width } = config;
const context = { config, random: () => 0.5 };
const calm = () => new Effects({ random: () => 0.5, reducedMotion: true });

function play(event, effects = new Effects({ random: () => 0.5 })) {
  return { effects, known: playNovaEvent(effects, event, context) };
}

const down = (overrides = {}) => ({ type: 'enemy-down', kind: 'drone', x: 200, y: 300, rx: 16, by: 'bolt', points: 30, multiplier: 1, ...overrides });
const words = (effects) => effects.labels.map((label) => label.text);

test('a ship goes up in a fireball, a heavier one in a larger, and the multiplier swells', () => {
  const small = play(down()).effects;
  const heavy = play(down({ kind: 'gunship', rx: 29, points: 80 })).effects;

  assert.equal(small.blasts.length, 1);
  assert.ok(small.particles.length > 10);
  assert.equal(small.popAmount, 1);
  assert.deepEqual(words(small), [], 'a drone is not called out: there are too many');
  assert.ok(heavy.blasts[0].size > small.blasts[0].size);
  assert.ok(heavy.shakeAmount > 0.4);
  assert.deepEqual(words(heavy), ['+80']);
  assert.deepEqual(words(play(down({ kind: 'gunship', by: 'ram', points: 0 })).effects), []);
});

test('rock and crystal break in tumbling pieces instead; with reduced motion, fewer', () => {
  const rock = play(down({ kind: 'rock', rx: 25 })).effects;

  assert.equal(rock.blasts.length, 0);
  assert.equal(rock.shards.length, 9);
  assert.equal(play(down({ kind: 'pebble', rx: 14 })).effects.shards.length, 4);
  assert.equal(play(down({ kind: 'rock', rx: 25 }), calm()).effects.shards.length, 3);
  assert.equal(play(down({ kind: 'crystal', rx: 23, points: 80 })).effects.rings.length, 1);
});

test('a pod goes up with whatever is near it, and a chain of them is called out', () => {
  const alone = play({ type: 'pod-blast', x: 200, y: 200, radius: 95, caught: 0 }).effects;
  assert.ok(alone.blasts[0].size >= 95);
  assert.deepEqual(words(alone), []);
  assert.deepEqual(words(play({ type: 'pod-blast', x: 200, y: 200, radius: 95, caught: 3 }).effects), ['CHAIN REACTION ×3']);
});

test('the boss goes down in a string of blasts, then one that fills the court', () => {
  const { effects } = play(down({ kind: 'boss', rx: 86, points: 5000, multiplier: 2 }));
  assert.equal(effects.blasts.length, 0, 'nothing yet');
  effects.update(0.3);
  assert.ok(effects.blasts.length >= 2, 'blast after blast');

  let flash = 0;
  let largest = 0;
  for (let frame = 0; frame < 16; frame += 1) {
    effects.update(0.05);
    flash = Math.max(flash, effects.flashAlpha);
    largest = Math.max(largest, ...effects.blasts.map((blast) => blast.size));
  }

  assert.ok(flash > 0.1 && largest > 120, 'then the big one');
  assert.deepEqual(words(effects), ['+5000']);
});

test('a hit enemy sparks and glints, but not the boss: it would light up the court', () => {
  const drone = play({ type: 'enemy-hit', id: 4, kind: 'gunship', x: 1, y: 2, hp: 3 }).effects;
  assert.equal(drone.particles.length, 3);
  assert.ok(drone.glints.get(4) > 0);
  assert.equal(play({ type: 'enemy-hit', id: 4, kind: 'boss', x: 1, y: 2, hp: 3 }).effects.glints.size, 0);
  assert.equal(play({ type: 'enemy-hit', id: 4, kind: 'gunship', x: 1, y: 2, hp: 3 }, calm()).effects.glints.size, 0);
});

test('what the sound tells of, or the court shows as it is, leaves nothing: it would only clutter the board', () => {
  for (const event of [{ type: 'ship-fire', x: 1, y: 2 }, { type: 'seeker-fire', x: 1, y: 2 }, { type: 'enemy-aim', kind: 'dart', x: 1, y: 2 }, { type: 'offer', kinds: [] }]) {
    const { known, effects } = play(event);
    assert.equal(known, true, event.type);
    assert.ok(!effects.active, event.type);
  }

  assert.equal(play({ type: 'enemy-fire', kind: 'drone', x: 1, y: 2, count: 1 }).effects.rings.length, 1);
  assert.ok(play({ type: 'beam', kind: 'lancer', x: 1, y: 2 }).effects.particles.length > 5);
});

test('the boss arriving is a warning with its name, and its rage is called', () => {
  const warned = play({ type: 'enemy-arrive', kind: 'boss', name: 'Hive Queen', x: 250, y: -30 }).effects;
  assert.deepEqual(words(warned), ['WARNING!', 'HIVE QUEEN']);
  assert.equal(warned.labels[0].color, `rgb(${THEME.red})`);

  assert.deepEqual(words(play({ type: 'boss-rage', phase: 1, last: false, x: 250, y: 130 }).effects), ['ENRAGED!']);
  assert.deepEqual(words(play({ type: 'boss-rage', phase: 2, last: true, x: 250, y: 130 }).effects), ['FINAL FURY!']);
});

test('the ship hit bursts in its color', () => {
  const { effects } = play({ type: 'ship-hit', x: 250, y: 752 });

  assert.ok(effects.particles.some((particle) => particle.color === `rgb(${THEME.side.player.rgb})`));
  assert.equal(effects.blasts.length, 1);
  assert.equal(effects.flashAlpha, 0, 'the life lost flashes the board; this does not flash it twice');
});

test('flying close is called out, one word at a time however much of it there is', () => {
  const effects = new Effects({ random: () => 0.5 });
  play({ type: 'graze', x: 3, y: 750, points: 10 }, effects);
  assert.deepEqual(words(effects), ['CLOSE! +10']);
  assert.ok(effects.labels[0].x >= 60, 'kept on the court');
  play({ type: 'parry', x: 250, y: 740, points: 30 }, effects);
  play({ type: 'parry', x: 260, y: 740, points: 30 }, effects);
  assert.deepEqual(words(effects), ['DEFLECTED! +30']);

  for (const way of [-1, 1]) {
    assert.ok(play({ type: 'barrel', way, x: 250, y: 752 }).effects.particles.length > 5);
  }
});

test('stardust sparks gold as it is caught', () => {
  const { effects } = play({ type: 'dust', run: 3, x: 250, y: 752, points: 2 });
  assert.ok(effects.particles.every((particle) => particle.color === `rgb(${DUST_RGB})`));
  assert.deepEqual(words(effects), []);
});

test('a caught bonus and a new module are called out by name, in their color, kept on the court', () => {
  for (const [kind, style] of Object.entries(LOOT_STYLE)) {
    const { effects } = play({ type: 'loot', kind, x: 250, y: 752 });
    assert.deepEqual(effects.labels.map((label) => [label.text, label.color]), [[style.label, `rgb(${style.rgb})`]]);
  }

  assert.ok(play({ type: 'loot', kind: 'rapid', x: 5, y: 752 }).effects.labels[0].x >= 90);
  assert.equal(play({ type: 'loot-spawn', kind: 'life', x: 5, y: 300 }).effects.rings.length, 1);

  for (const [kind, style] of Object.entries(MODULE_STYLE)) {
    assert.deepEqual(words(play({ type: 'module', kind, level: 1, x: 250, y: 752 }).effects), [style.label]);
    assert.deepEqual(words(play({ type: 'module', kind, level: 2, x: 250, y: 752 }).effects), [`${style.label} 2`]);
  }

  assert.deepEqual(words(play({ type: 'shield-back', x: 250, y: 752 }).effects), ['SHIELD UP']);
});

test('a super goes off with its name, in its color', () => {
  for (const [kind, style] of Object.entries(SUPER_STYLE)) {
    const { effects } = play({ type: 'super-fire', kind, x: 250, y: 734 });
    assert.deepEqual(effects.labels.map((label) => [label.text, label.color]), [[`${style.label}!`, `rgb(${style.rgb})`]]);
  }
});

test('thunder jumps from the ship to one enemy and on to the next', () => {
  const targets = [{ x: 100, y: 300 }, { x: 300, y: 200 }];
  const { effects } = play({ type: 'chain', x: 250, y: 734, targets });
  const ends = effects.bolts.map((bolt) => [bolt.points[0], bolt.points.at(-1)]);

  assert.equal(effects.bolts.length, 4, 'a bolt and its core, for each jump');
  assert.deepEqual([ends[0][0].x, ends[0][0].y, ends[0][1].x, ends[0][1].y], [250, 734, 100, 300]);
  assert.deepEqual([ends[2][0].x, ends[2][0].y, ends[2][1].x, ends[2][1].y], [100, 300, 300, 200]);
});

test('a sector is named as it begins, and the first tells how to roll', () => {
  const first = play({ type: 'sector-start', sector: 0 }).effects;
  assert.deepEqual(words(first), ['SECTOR 1', config.nova.sectors[0].name.toUpperCase()]);
  for (let frame = 0; frame < 50; frame += 1) first.update(0.1);
  assert.match(words(first).join(), /ROLL/);

  const later = play({ type: 'sector-start', sector: 2 }).effects;
  for (let frame = 0; frame < 50; frame += 1) later.update(0.1);
  assert.deepEqual(words(later), []);
});

test('a sector cleared is celebrated, flown without a scratch the more so; the last saves the galaxy', () => {
  const { effects } = play({ type: 'sector-clear', sector: 0, bonus: 300, flawless: false, last: false });
  assert.deepEqual(words(effects), ['SECTOR CLEAR!', '+300']);
  assert.equal(effects.labels[0].x, width / 2);
  effects.update(0.3);
  assert.ok(effects.particles.length > 0);

  assert.deepEqual(words(play({ type: 'sector-clear', sector: 4, bonus: 3000, flawless: true, last: true }, calm()).effects), ['GALAXY SAVED!', 'FLAWLESS! +3000']);
});

test('events of a match are not Nova\'s to draw, and the board\'s player hands Nova\'s over', () => {
  assert.equal(play({ type: 'paused' }).known, false);

  const effects = new Effects({ random: () => 0.5 });
  playEvents(effects, [down({ kind: 'rock', rx: 24 })], { config, random: () => 0.5, state: createInitialState(config, 1) });
  assert.equal(effects.shards.length, 9);
});
