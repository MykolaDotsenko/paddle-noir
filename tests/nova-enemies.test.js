import test from 'node:test';
import assert from 'node:assert/strict';

import { NOVA_CONFIG } from '../src/config.js';
import { bossOf, bossPhase, isArmored } from '../src/domain/nova.js';
import { at, bolt, bossOfTest, EMPTY, enemy, game, named, RULES, run, SHIP_Y, space, STEP, wave } from './support/nova-space.js';

// What flies at the ship in the Nova game: the waves, each kind of enemy, and the bosses.

const sending = (waves, changes = {}) => game({ sectors: [{ ...EMPTY, waves }, EMPTY], space: { calm: 0, ...changes } });

test('waves come in one after another: each enemy a moment after the last, the next wave once few are left', () => {
  const { config, state } = sending([wave('drone', 5, 0.3, 'line'), wave('rock', 2, 0.3)]);
  const first = run(state, config, 1.3);

  assert.deepEqual(first.state.nova.enemies.map((e) => e.kind), Array(5).fill('drone'));
  assert.deepEqual(first.state.nova.enemies.map((e) => Math.round(e.home)), [83, 167, 250, 333, 417], 'abreast, across the court');

  const waiting = run(first.state, config, 2);
  assert.equal(waiting.state.nova.wave, 0, 'the next waits while the first is still about');
  const next = run(space(first.state, { enemies: first.state.nova.enemies.slice(0, 2) }), config, 1);
  assert.equal(next.state.nova.wave, 1, 'until all but two are gone');
  assert.ok(next.state.nova.enemies.some((e) => e.kind === 'rock'));
  assert.equal(run(first.state, config, RULES.waveGap + 0.5).state.nova.wave, 1, 'or for long enough');
});

test('a wave in a rush comes at once behind the last', () => {
  const { config, state } = sending([wave('gunship', 3, 0.1), wave('dart', 2, 0.1, 'scatter', true)]);
  assert.deepEqual(new Set(run(state, config, 1.2).state.nova.enemies.map((e) => e.kind)), new Set(['gunship', 'dart']));
});

test('nothing comes in while the modules are on their way or in the calm after them', () => {
  const { config, state } = sending([wave('rock', 4, 0.1)], { offer: { y: 0, kinds: ['rails', 'aegis', 'tractor'] }, calm: 0.5 });
  assert.equal(run(state, config, 2).state.nova.enemies.length, 0);
  assert.equal(run(space(state, { offer: null }), config, 0.4).state.nova.enemies.length, 0);
  assert.ok(run(space(state, { offer: null }), config, 1).state.nova.enemies.length > 0);
});

test('every drone formation comes in where it should', () => {
  const placed = (formation, count = 3) => {
    const { config, state } = sending([wave('drone', count, 0.01, formation)]);
    return run(state, config, 0.1).state.nova.enemies;
  };

  assert.ok(placed('snake').every((d) => d.home === 250 && d.sway === 150), 'down the middle');
  assert.ok(placed('snake')[1].phase < placed('snake')[0].phase, 'one behind the other');
  assert.ok(placed('left').every((d) => d.home < 250));
  assert.ok(placed('right').every((d) => d.home > 250));
  assert.equal(new Set(placed('scatter').map((d) => d.home)).size, 3, 'anywhere');

  const [left, tip, right] = placed('vee');
  assert.ok(left.home < tip.home && tip.home < right.home && tip.y > left.y && tip.y > right.y, 'an arrow, its tip ahead');
  const [one, other] = placed('pincer', 2);
  assert.ok(one.x < 100 && other.x > 400, 'from both sides');
});

test('rocks drift down, turn and come off the side walls', () => {
  const { config, state } = game({ space: { enemies: [enemy('rock', { x: 30, y: 100, vx: -60, vy: 80, spin: 1 })] } });
  const [moved] = run(state, config, 0.5, { input: at(450) }).state.nova.enemies;

  assert.ok(moved.vx > 0, 'off the wall');
  assert.ok(moved.y > 130 && moved.angle > 0.4);
});

test('a drone weaves down about its line and fires at the ship, never from close by', () => {
  const { config, state } = game({ space: { enemies: [enemy('drone', { y: 100, vy: 80, home: 250, sway: 60, fireIn: 0.01 })] } });
  const { state: after, events } = run(state, config, 1, { input: at(120) });
  const [fired] = named(events, 'enemy-fire');
  const [shot] = after.nova.fire;

  assert.ok(Math.abs(after.nova.enemies[0].x - 250) > 30 && Math.abs(after.nova.enemies[0].x - 250) <= 60, 'it weaves');
  assert.deepEqual({ kind: fired.kind, count: fired.count }, { kind: 'drone', count: 1 });
  assert.ok(shot.vx < 0, 'toward where the ship is');
  assert.ok(Math.abs(Math.hypot(shot.vx, shot.vy) - RULES.enemyShotSpeed) < 1e-6);

  const close = enemy('drone', { y: SHIP_Y - 150, vy: 80, home: 250, fireIn: 0.01 });
  assert.equal(named(run(space(state, { enemies: [close] }), config, 0.1, { input: at(400) }).events, 'enemy-fire').length, 0);
});

test('the better the player flies, the faster the enemies\' fire, and the thicker', () => {
  const firing = (chain) => {
    const { config, state } = game({ space: { chain, enemies: [enemy('gunship', { y: 150, home: 150, vx: 0, fireIn: 0.01 })] } });
    const { state: after, events } = run(state, config, 9, { input: at(480), until: (next) => next.nova.time > 9.9 });
    return { speed: Math.hypot(run(state, config, 0.05).state.nova.fire[0].vx, run(state, config, 0.05).state.nova.fire[0].vy), volleys: named(events, 'enemy-fire').length, after };
  };
  const [cool, hot] = [firing(0), firing(RULES.chainStep * 4)];

  assert.ok(Math.abs(cool.speed - RULES.enemyShotSpeed) < 1e-6);
  assert.ok(Math.abs(hot.speed / cool.speed - (1 + 4 * RULES.heatPerStep)) < 1e-6);
  assert.ok(hot.volleys >= cool.volleys);
});

test('a gunship comes down to its line, then strafes from side to side and fires in threes', () => {
  const { config, state } = game({ space: { enemies: [enemy('gunship', { x: 420, y: -10, vy: 75, home: 150, vx: 60, fireIn: 2.8 })] } });
  const { state: after, events } = run(state, config, 3, { input: at(100) });
  const [moved] = after.nova.enemies;

  assert.equal(moved.y, 150, 'it stops at its line');
  assert.ok(moved.vx < 0, 'and turns at the edge');
  assert.deepEqual(named(events, 'enemy-fire').map((event) => event.count), [3]);
  assert.equal(after.nova.fire.length, 3);
});

test('a dart comes down, hangs and aims, then dives where the ship was a moment ago', () => {
  const { config, state } = sending([wave('dart')]);
  const aiming = run(state, config, 4, { input: at(420), until: (_, seen) => named(seen, 'enemy-aim').length > 0 });
  const hung = aiming.state.nova.enemies[0];
  assert.equal(hung.stage, 1);

  // It follows the ship while it aims, but not at the last.
  const set = run(aiming.state, config, 0.8, { input: at(420) }).state;
  const line = set.nova.enemies[0].angle;
  const still = run(set, config, 0.1, { input: at(60) }).state.nova.enemies[0];
  assert.equal(still.angle, line, 'a player who moves as it is about to dive gets away');
  assert.ok(Math.abs(hung.x + Math.tan(line) * (SHIP_Y - hung.y) - 420) < 30, 'at the ship');

  const dive = run(set, config, 0.4, { input: at(60) }).state.nova.enemies[0];
  assert.equal(dive.stage, 2);
  assert.ok(dive.vy > 300 && dive.y > hung.y + 50);
});

test('a lancer slides over the ship, holds still, shows where its beam will be, and only then burns', () => {
  const { config, state } = game({ space: { enemies: [enemy('lancer', { x: 300, y: 120, home: 120, fireIn: 1 })] } });
  const aimed = run(state, config, 3, { input: at(250), until: (_, seen) => named(seen, 'enemy-aim').length > 0 });
  const [beam] = aimed.state.nova.beams;

  assert.ok(Math.abs(aimed.state.nova.enemies[0].x - 250) < 5);
  assert.deepEqual([beam.x, beam.hold], [aimed.state.nova.enemies[0].x, RULES.beamHold]);
  assert.ok(Math.abs(beam.aim - RULES.beamAim) < 0.01);

  // Standing under it costs a ship, but only once it is lit.
  const waiting = run(aimed.state, config, RULES.beamAim - 0.05, { input: at(250) });
  assert.equal(named(waiting.events, 'ship-hit').length, 0);
  const lit = run(waiting.state, config, 0.2, { input: at(250) });
  assert.deepEqual([named(lit.events, 'beam').length, named(lit.events, 'ship-hit').length], [1, 1]);
  assert.equal(lit.state.nova.enemies[0].x, aimed.state.nova.enemies[0].x, 'it does not sweep');

  const aside = run(waiting.state, config, 1.2, { input: at(100) });
  assert.equal(named(aside.events, 'ship-hit').length, 0, 'moving aside is enough');
  assert.deepEqual([aside.state.nova.beams.length, aside.state.nova.enemies[0].stage], [0, 0], 'it burns out, and the lancer slides again');
});

test('a beam goes out with whoever fires it', () => {
  const lancer = enemy('lancer', { y: 120, home: 120, stage: 1, hp: 1 });
  const { config, state } = game({ space: { enemies: [lancer], beams: [{ id: 5, host: lancer.id, dx: 0, x: 250, y: 140, half: 13, aim: 0, hold: 0.5 }], shots: [bolt(250, 150)] } });
  assert.equal(run(state, config, 0.1).state.nova.beams.length, 0);
});

/** The boss of a test, in its place, in the pattern asked for. */
function facing(phases, { phase = 0, changes = {}, layout = {} } = {}) {
  const sector = { ...EMPTY, boss: bossOfTest({ phases, ...layout }) };
  const count = phases.length;
  const hp = 100 * (1 - (phase + 0.5) / count);
  const boss = enemy('boss', { y: 150, rx: 60, ry: 40, hp, maxHp: 100, phase, home: 1, timers: phases[phase].map(() => 0.02) });
  return { boss, ...game({ sectors: [sector, EMPTY], space: { bossSent: true, enemies: [boss], ...changes } }) };
}

test('the boss comes once the waves are down, takes its place and swings, and its patterns share its health', () => {
  const layout = bossOfTest();
  const { config, state } = game({ sectors: [{ ...EMPTY, boss: layout }, EMPTY], space: { calm: 0 } });
  const arrived = run(state, config, 0.1);
  const boss = bossOf(arrived.state.nova);

  assert.deepEqual(named(arrived.events, 'enemy-arrive').map((e) => [e.kind, e.name]), [['boss', 'Test Boss']]);
  assert.deepEqual([boss.hp, boss.rx, boss.ry], [layout.hp, layout.rx, layout.ry]);
  assert.equal(bossOf(state.nova), null);

  const swinging = run(arrived.state, config, 5.5);
  assert.equal(bossOf(swinging.state.nova).y, layout.top);
  assert.notEqual(bossOf(swinging.state.nova).x, 250);
  assert.ok(named(swinging.events, 'enemy-fire').some((e) => e.count === 3), 'fans aimed at the ship');
  assert.deepEqual([100, 51, 49, 1, 0].map((hp) => bossPhase({ hp, maxHp: 100 }, layout)), [0, 0, 1, 1, 1]);
});

test('hurt into its next pattern the boss rages, catches its breath, and attacks by it', () => {
  const { config, state } = facing([[{ kind: 'aimed', every: 1, count: 1 }], [{ kind: 'ring', every: 1, count: 12 }]], { changes: { fire: [] } });
  const near = space(state, { enemies: [{ ...state.nova.enemies[0], hp: 50.5, timers: [9] }], shots: [bolt(state.nova.enemies[0].x, 200)] });
  const { state: after, events } = run(near, config, 1.2, { input: at(480) });

  assert.deepEqual(named(events, 'boss-rage').map((e) => [e.phase, e.last]), [[1, true]]);
  assert.deepEqual(named(events, 'enemy-fire').map((e) => e.count), [12]);
  assert.equal(bossOf(after.nova).phase, 1);
});

test('each of a boss\'s attacks', () => {
  const attack = (kind, count, spread) => {
    const { config, state, boss } = facing([[{ kind, every: 9, count, spread }]]);
    return { boss, ...run(state, config, 0.04, { input: at(480) }) };
  };

  assert.equal(attack('aimed', 3, 0.2).state.nova.fire.length, 3);

  const ring = attack('ring', 12).state.nova.fire;
  assert.equal(ring.length, 12);
  assert.ok(ring.some((s) => s.vy < 0) && ring.some((s) => s.vy > 0), 'all round');
  assert.equal(attack('spiral', 4).state.nova.fire.length, 4);

  const wall = attack('wall', 9).state.nova.fire;
  assert.equal(wall.length, 7);
  assert.ok(wall.every((s) => s.vx === 0 && s.vy === wall[0].vy), 'straight down, side by side');
  const gaps = [...wall.map((s) => s.x), NOVA_CONFIG.width + NOVA_CONFIG.width / 18].map((x, index, all) => x - (index === 0 ? -NOVA_CONFIG.width / 18 : all[index - 1]));
  assert.ok(Math.max(...gaps) > 150, 'with a gate wide enough for the ship');

  const beams = attack('beam', 3, 150).state.nova;
  assert.deepEqual(beams.beams.map((b) => Math.round(b.x - bossOf(beams).x)), [-150, 0, 150]);

  assert.deepEqual(attack('drones', 2).state.nova.enemies.map((e) => e.kind), ['boss', 'drone', 'drone']);
  assert.deepEqual(attack('darts', 2).state.nova.enemies.map((e) => e.kind), ['boss', 'dart', 'dart']);
  const rocks = attack('rocks', 2);
  assert.deepEqual(rocks.state.nova.enemies.map((e) => e.kind), ['boss', 'pebble', 'pebble']);
  assert.ok(rocks.state.nova.enemies[1].y > 150);
});

test('the boss holds still while a beam of its own aims and burns', () => {
  const { config, state } = facing([[{ kind: 'beam', every: 9, count: 1 }]]);
  const aiming = run(state, config, 0.1).state;
  const x = bossOf(aiming.nova).x;

  assert.equal(bossOf(run(aiming, config, RULES.beamAim + RULES.beamHold - 0.3).state.nova).x, x);
  assert.notEqual(bossOf(run(aiming, config, RULES.beamAim + RULES.beamHold + 0.5).state.nova).x, x);
});

test('turrets ride on the boss, fire at the ship, and armor it while they stand', () => {
  const layout = bossOfTest({ turrets: [[-40, 20], [40, 20]], phases: [[{ kind: 'aimed', every: 99, count: 1 }]] });
  const { config, state } = game({ sectors: [{ ...EMPTY, boss: layout }, EMPTY], space: { calm: 0 } });
  const { state: up, events } = run(state, config, 6, { input: at(480) });
  const boss = bossOf(up.nova);
  const turrets = up.nova.enemies.filter((e) => e.kind === 'turret');

  assert.equal(turrets.length, 2);
  assert.ok(isArmored(up.nova));
  // They go where it goes: where it was as each was moved.
  assert.ok(Math.abs(turrets[0].x - (boss.x - 40)) < 2 && Math.abs(turrets[1].y - (boss.y + 20)) < 2);
  assert.ok(named(events, 'enemy-fire').some((e) => e.kind === 'turret'));

  const struck = (enemies) => {
    const placed = space(up, { enemies, fire: [], shots: [bolt(boss.x, boss.y + 45, { power: 10 })] });
    return bossOf(run(placed, config, STEP * 2, { input: at(480) }).state.nova).hp;
  };
  assert.ok(Math.abs(boss.hp - struck([boss, ...turrets]) - 10 * RULES.turretArmor) < 1e-9);
  assert.ok(Math.abs(boss.hp - struck([boss]) - 10) < 1e-9);
});

test('the boss is called enraged once for each pattern, armored or not', () => {
  const { config, state } = game({ sectors: [{ ...EMPTY, boss: bossOfTest({ turrets: [[-54, 20]] }) }, EMPTY] });
  // Struck by one shot after another, across the line between its patterns.
  const boss = enemy('boss', { id: 9, x: 250, y: 200, hp: 52, maxHp: 100 });
  const turret = enemy('turret', { id: 10, x: 40, y: 60, host: 9, hp: 99, maxHp: 99 });
  const shots = Array.from({ length: 12 }, (_, index) => bolt(250, 320 + index * 30, { id: 20 + index, power: 1 }));
  const { events } = run(space(state, { enemies: [boss, turret], shots, bossSent: true }), config, 0.6);

  assert.ok(named(events, 'enemy-hit').length > 8);
  assert.equal(named(events, 'boss-rage').length, 1);
});
