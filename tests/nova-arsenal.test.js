import test from 'node:test';
import assert from 'node:assert/strict';

import { NOVA_CONFIG } from '../src/config.js';
import { NO_MODULES, NOSE } from '../src/domain/nova-arsenal.js';
import { laneOf, MODULE_KINDS, WINGS } from '../src/domain/nova.js';
import { at, bolt, EMPTY, enemy, game, named, RULES, run, SHIP_Y, space, STEP } from './support/nova-space.js';

// What the ship of the Nova game fights with, and the modules it is built up with.

const having = (levels) => ({ ...NO_MODULES, ...levels });

test('the ship fires by itself, a bolt a fifth of a second, straight up from its nose', () => {
  const { config, state } = game({ space: { fireIn: 0 } });
  const { state: after, events } = run(state, config, 1.01, { input: at(200) });
  const fired = named(events, 'ship-fire');

  assert.equal(fired.length, 6, 'at once, then every fifth of a second');
  assert.ok(fired.slice(1).every((event) => event.x === 200 && event.y === SHIP_Y - NOSE));
  assert.ok(after.nova.shots.every((shot) => shot.kind === 'bolt' && Math.abs(shot.vx) < 1e-9 && shot.vy === -RULES.shotSpeed));
  assert.equal(run(space(after, { fireIn: 99 }), config, 1.2).state.nova.shots.length, 0, 'bolts that meet nothing leave the court');
});

test('rapid fire fires twice as fast, and the triple shot fans two more', () => {
  const { config, state } = game({ space: { fireIn: 0 } });

  assert.equal(named(run(space(state, { rapid: 5 }), config, 1.01).events, 'ship-fire').length, 11);
  const fan = run(space(state, { triple: 5 }), config, STEP).state.nova.shots.map((shot) => Math.sign(Math.round(shot.vx)));
  assert.deepEqual(fan.sort(), [-1, 0, 1]);
});

test('each cannon is one more barrel, side by side', () => {
  const { config, state } = game({ space: { fireIn: 0, modules: having({ cannons: 2 }) } });
  const { shots } = run(state, config, STEP, { input: at(250) }).state.nova;

  assert.equal(shots.length, 3);
  assert.equal(new Set(shots.map((shot) => shot.x)).size, 3);
  assert.ok(shots.every((shot) => Math.abs(shot.vx) < 1e-9));
});

test('wingmen fly beside the ship and fire too', () => {
  const { config, state } = game({ space: { wingIn: 0, modules: having({ wingmen: 2 }) } });
  const { shots } = run({ ...state, player: { x: 250, vx: 0 } }, config, STEP, { input: at(250) }).state.nova;
  assert.deepEqual(shots.map((shot) => shot.x), WINGS.map(([dx]) => 250 + dx));
});

test('rails let a bolt go through as many enemies as they have levels, hitting each once', () => {
  const column = [enemy('gunship', { y: 420, home: 420 }), enemy('gunship', { y: 300, home: 300 }), enemy('gunship', { y: 180, home: 180 })];
  const { config, state } = game({ space: { enemies: column, shots: [bolt(250, 500, { pierce: 1 })] } });
  const { state: after } = run(state, config, 0.6);
  assert.deepEqual(after.nova.enemies.map((e) => e.maxHp - e.hp), [1, 1, 0]);

  const fired = run(space(state, { shots: [], fireIn: 0, modules: having({ rails: 2 }) }), config, STEP).state.nova.shots;
  assert.equal(fired[0].pierce, 2);
});

test('missiles turn after the nearest enemy, and stay in their tubes while there is none', () => {
  const { config, state } = game({ space: { seekIn: 0, modules: having({ seekers: 1 }) } });
  assert.equal(named(run(state, config, 1).events, 'seeker-fire').length, 0);

  const target = enemy('gunship', { x: 90, y: 200, home: 200 });
  const { state: after, events } = run(space(state, { enemies: [target] }), config, 2.6, { input: at(420) });
  assert.ok(named(events, 'seeker-fire').length >= 1);
  assert.ok(named(events, 'enemy-hit').length >= 1, 'from the far side of the court');
  assert.equal(after.nova.enemies[0].maxHp - after.nova.enemies[0].hp >= RULES.seekPower, true);

  // One with nothing left to chase flies on as it was.
  const lost = run(space(state, { modules: NO_MODULES, shots: [{ ...bolt(250, 500), kind: 'seeker', vx: 0, vy: -430 }] }), config, 0.1).state.nova.shots[0];
  assert.deepEqual([lost.vx, lost.vy], [0, -430]);
});

test('an aegis raises a shield at once, and again a while after it was lost', () => {
  const taking = game({ space: { offer: { y: SHIP_Y - NOSE - 1, kinds: ['aegis', 'rails', 'tractor'] } } });
  const taken = run(taking.state, taking.config, 0.05).state.nova;
  assert.deepEqual([taken.modules.aegis, taken.shield], [1, 1]);

  const { config, state } = game({ space: { modules: having({ aegis: 1 }), aegisIn: 0.5 } });
  const { state: after, events } = run(state, config, 0.6);
  assert.equal(after.nova.shield, 1);
  assert.equal(named(events, 'shield-back').length, 1);
});

test('a tractor draws stardust from farther off', () => {
  const grain = { id: 9, x: 250, y: SHIP_Y - 130, vx: 0, vy: 0 };
  const caught = (tractor) => {
    const { config, state } = game({ space: { dust: [grain], modules: having({ tractor }) } });
    return named(run(state, config, 0.7, { input: at(330) }).events, 'dust').length;
  };
  assert.deepEqual([caught(0), caught(2)], [0, 1]);
});

test('an offer comes down, and the ship takes the module it is under as it arrives', () => {
  const kinds = ['rails', 'tractor', 'capacitor'];
  const { config, state } = game({ space: { offer: { y: 600, kinds } } });

  for (const [x, kind] of [[60, 'rails'], [250, 'tractor'], [440, 'capacitor']]) {
    const { state: after, events } = run(state, config, 1, { input: at(x) });
    assert.deepEqual(named(events, 'module').map((event) => [event.kind, event.level]), [[kind, 1]]);
    assert.equal(after.nova.modules[kind], 1);
    assert.equal(after.nova.offer, null);
    assert.equal(named(events, 'sector-start').length, 1, 'and the sector begins');
  }

  assert.deepEqual([-5, 0, 166, 168, 334, 499, 700].map((x) => laneOf(x, 500)), [0, 0, 0, 1, 2, 2, 2]);
});

test('each sector offers three modules that the ship has room for; with fewer than three left, none', () => {
  const most = RULES.modules;
  const starting = (modules, seed = 7) => {
    const { config, state } = game({ seed, sectors: [EMPTY, EMPTY, EMPTY], space: { sector: 1, time: 0, modules: having(modules) } });
    return run(state, config, STEP);
  };

  for (let seed = 1; seed < 30; seed += 1) {
    const { kinds } = starting({ cannons: most.cannons }, seed).state.nova.offer;
    assert.equal(new Set(kinds).size, 3);
    assert.ok(!kinds.includes('cannons'), 'it has all of those');
  }

  const full = starting({ ...most, rails: 0, aegis: 0 });
  assert.equal(full.state.nova.offer, null);
  assert.equal(named(full.events, 'sector-start').length, 1, 'the sector begins at once');
  assert.deepEqual(Object.keys(NOVA_CONFIG.nova.modules).sort(), [...MODULE_KINDS].sort());
});
