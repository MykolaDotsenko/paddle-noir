import test from 'node:test';
import assert from 'node:assert/strict';

import { Haptics } from '../src/adapters/haptics.js';

function setup({ vibration = true, supported = true } = {}) {
  const calls = [];
  const navigator = supported ? { vibrate: (pattern) => calls.push(pattern) } : {};
  const haptics = new Haptics({ navigator, preferences: { get: () => ({ vibration }) } });

  return { haptics, calls };
}

test('the player feels their own hits, points and the end of a match', () => {
  const { haptics, calls } = setup();

  haptics.handle([
    { type: 'paddle-hit', side: 'player', x: 0, y: 0, speed: 400, spin: 0, rally: 1 },
    { type: 'paddle-hit', side: 'opponent', x: 0, y: 0, speed: 400, spin: 0, rally: 2 },
    { type: 'wall-bounce', x: 0, y: 0, speed: 400 },
    { type: 'point', scorer: 'player', x: 0, y: 0 },
    { type: 'point', scorer: 'opponent', x: 0, y: 0 },
    { type: 'game-over', winner: 'player' },
    { type: 'game-over', winner: 'opponent' },
  ]);

  assert.deepEqual(calls, [12, [18, 40, 18], 45, [30, 60, 30, 60, 120], [160]]);
});

test('firing a super thumps, answering one knocks, and a full meter taps twice, for the player only', () => {
  const { haptics, calls } = setup();
  const hit = (side, extra) => ({ type: 'paddle-hit', side, x: 0, y: 0, speed: 400, spin: 0, rally: 1, ...extra });

  haptics.handle([hit('player', { super: 'fireball' })]);
  haptics.handle([hit('player', { saved: 'zigzag' })]);
  haptics.handle([{ type: 'super-ready', side: 'player', kind: 'thunder' }]);
  haptics.handle([hit('opponent', { super: 'phantom' }), { type: 'super-ready', side: 'opponent', kind: 'zigzag' }]);

  assert.deepEqual(calls, [[25, 30, 45], 30, [12, 40, 24]]);
});

test('vibration can be switched off', () => {
  const { haptics, calls } = setup({ vibration: false });

  haptics.handle([{ type: 'point', scorer: 'player', x: 0, y: 0 }]);

  assert.deepEqual(calls, []);
});

test('devices without vibration are left alone', () => {
  const { haptics } = setup({ supported: false });

  assert.equal(haptics.supported, false);
  assert.doesNotThrow(() => haptics.handle([{ type: 'point', scorer: 'player', x: 0, y: 0 }]));
});

test('a boss\'s attack that lands is felt too', () => {
  const { haptics, calls } = setup();

  haptics.handle([{ type: 'hazard-warn', kind: 'drip', x: 0 }, { type: 'hazard-hit', kind: 'drip', x: 0, y: 0 }]);

  assert.deepEqual(calls, [35]);
});

test('in Bricks only what stands out is felt: a blast, a super landing, a bonus, a save, a wall down', () => {
  const { haptics, calls } = setup();

  haptics.handle([
    { type: 'brick-break', kind: 'plain', row: 0, x: 0, y: 0, w: 44, h: 20, by: 'ball', vx: 0, vy: 0, combo: 1, points: 10 },
    { type: 'brick-hit', kind: 'steel', row: 0, x: 0, y: 0, hp: 1 },
    { type: 'bolt-fire', x: 0, y: 0 },
    { type: 'drop-spawn', kind: 'wide', x: 0, y: 0 },
    { type: 'blast', x: 0, y: 0, radius: 62 },
    { type: 'strike', kind: 'thunder', x: 0, y: 0 },
    { type: 'drop', kind: 'wide', x: 0, y: 0 },
    { type: 'shield-save', x: 0, y: 0 },
    { type: 'level-clear', level: 0, bonus: 100, last: false },
  ]);

  assert.deepEqual(calls, [40, [20, 30, 40], 15, 30, [30, 50, 30]], 'a brick breaking, several times a second, is not');
});

test('in Nova only what stands out is felt: the ship hit, a gunship or the boss down, a bonus, a super, the boss coming', () => {
  const { haptics, calls } = setup();
  const down = (kind) => ({ type: 'enemy-down', kind, x: 0, y: 0, rx: 10, by: 'bolt', points: 10, multiplier: 1 });

  haptics.handle([
    { type: 'ship-fire', x: 0, y: 0 },
    { type: 'enemy-hit', kind: 'boss', x: 0, y: 0, hp: 3 },
    down('pebble'),
    down('drone'),
    { type: 'enemy-fire', kind: 'drone', x: 0, y: 0, count: 1 },
    { type: 'ship-hit', x: 0, y: 0 },
    down('gunship'),
    down('boss'),
    { type: 'loot', kind: 'rapid', x: 0, y: 0 },
    { type: 'super-fire', kind: 'zigzag', x: 0, y: 0 },
    { type: 'enemy-arrive', kind: 'boss', x: 0, y: 0 },
    { type: 'sector-clear', sector: 0, bonus: 300, last: false },
    { type: 'dust', run: 1, x: 0, y: 0, points: 2 },
    { type: 'pod-blast', x: 0, y: 0, radius: 95, caught: 1 },
    { type: 'graze', x: 0, y: 0, points: 10 },
    { type: 'barrel', way: 1, x: 0, y: 0 },
    { type: 'parry', x: 0, y: 0, points: 15 },
    { type: 'beam', kind: 'lancer', x: 0, y: 0 },
    { type: 'module', kind: 'rails', level: 1, x: 0, y: 0 },
  ]);

  assert.deepEqual(calls, [70, 20, [40, 40, 80, 40, 120], 15, [25, 30, 45], [20, 60, 20, 60, 20], [30, 50, 30], 25, 6, 10, [10, 20, 25], 30, [15, 30, 40]]);
});

test('in Warp only what the craft feels is felt: its crash, a bump, a takedown, a landing, a rocket start and a race gone through', () => {
  const { haptics, calls } = setup();

  haptics.handle([
    { type: 'ring', grade: 'perfect', chain: 2, z: 0, x: 0, points: 100 },
    { type: 'overtake', place: 2, pilot: 0, points: 50 },
    { type: 'crash', z: 0, x: 0, kind: 'mine', pilot: 2 },
    { type: 'crash', z: 0, x: 0, kind: 'mine' },
    { type: 'bump', z: 0, x: 0 },
    { type: 'takedown', pilot: 1, z: 0, x: 0, points: 150, by: 'guns' },
    { type: 'race-finish', race: 0, place: 5, points: 100, qualified: false, last: false, margin: 1 },
    { type: 'race-finish', race: 0, place: 1, points: 1000, qualified: true, last: false, margin: 1 },
    { type: 'land', z: 0, x: 0, points: 60 },
    { type: 'boost', z: 0, x: 0, by: 'pad' },
    { type: 'boost', z: 0, x: 0, by: 'start' },
  ]);

  assert.deepEqual(calls, [70, 25, 20, [30, 50, 30], 18, [20, 30, 30]]);
});

test('the craft\'s weapons are felt when they do something once, never the guns that fire all the time', () => {
  const { haptics, calls } = setup();

  haptics.handle([
    { type: 'gun-fire', z: 0, x: 0 },
    { type: 'nitro', z: 0, x: 0 },
    { type: 'rocket-launch', pilot: 1, z: 0, x: 0 },
    { type: 'explosion', z: 0, x: 0 },
    { type: 'shield-hit', z: 0, x: 0, left: 1 },
    { type: 'ammo', kind: 'rocket', z: 0, x: 0 },
    { type: 'takedown', pilot: 1, z: 0, x: 0, points: 150, by: 'ram' },
    { type: 'takedown', pilot: 1, z: 0, x: 0, points: 150, by: 'rocket' },
    { type: 'craft-ability', kind: 'heavy', z: 0, x: 0 },
    { type: 'warp-system', system: 'guns', z: 0, x: 0 },
    { type: 'story-complete', race: 2, points: 260, reward: 'nitro' },
  ]);

  assert.deepEqual(calls, [[15, 20, 40], 15, 30, 45, 12, [25, 20, 35], 20, [20, 30, 20, 30, 50], 18, [15, 40, 15]]);
});

test('the fight is felt: a lock, a rocket coming, a hit, a wreck; a miss that was never close is not', () => {
  const { haptics, calls } = setup();
  const at = { z: 0, x: 0, points: 80 };

  haptics.handle([
    { type: 'hunted', pilot: 0, ...at }, { type: 'hostile-launch', pilot: 0, ...at }, { type: 'roll', way: 1, ...at },
    { type: 'dodge', by: 'roll', ...at }, { type: 'dodge', by: 'swerve', ...at, points: 0 }, { type: 'deflect', ...at },
    { type: 'hull-hit', by: 'rocket', left: 10, ...at }, { type: 'hull-hit', by: 'bolt', left: 10, ...at }, { type: 'wreck', ...at },
    { type: 'vent', grade: 'perfect', ...at }, { type: 'vent', grade: 'miss', ...at }, { type: 'hyper', ...at },
    { type: 'chip', run: 1, whole: false, ...at }, { type: 'chip', run: 6, whole: true, ...at }, { type: 'redline', level: 1, ...at },
    { type: 'turret-fire', ...at }, { type: 'strike-miss', ...at },
  ]);

  assert.deepEqual(calls, [[12, 60, 12], [20, 40, 20, 40, 20], 10, 15, [10, 20, 25], 80, 40, [60, 40, 120], [40, 40, 80, 40, 60], [20, 20, 40, 20, 80], 15, [15, 20, 40]]);
});

test('in the Abyss the hero\'s hurts and finds are felt, and not the crowd that falls', () => {
  const { haptics, calls } = setup();
  const at = { x: 0, y: 0 };
  const felt = (event) => { const before = calls.length; haptics.handle([{ ...at, ...event }]); return calls.length > before; };

  for (const event of [
    { type: 'hero-hit', hp: 1 }, { type: 'hero-block' }, { type: 'hero-rise' }, { type: 'foe-down', kind: 'gloop', elite: true }, { type: 'foe-down', kind: 'collector', elite: false }, { type: 'foe-rage', phase: 1 },
    { type: 'omen-burst', r: 9 }, { type: 'level', level: 2 }, { type: 'card', kind: 'arc', level: 1 }, { type: 'card', kind: 'arc', level: 6 }, { type: 'bomb', r: 9 }, { type: 'friend-join' }, { type: 'friend-evolve' },
    { type: 'relic', id: 'coin' }, { type: 'hatch-open' }, { type: 'floor-clear' },
  ]) assert.ok(felt(event), event.type);

  for (const event of [{ type: 'foe-down', kind: 'glimmit', elite: false }, { type: 'foe-hit' }, { type: 'glint', run: 1 }, { type: 'arm', arm: 'spark' }]) assert.ok(!felt(event), event.type);
});
