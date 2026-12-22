import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, NOVA_CONFIG, NOVA_LIVES } from '../src/config.js';
import { advanceGame, createInitialState, GAME_PHASE, getWinner, startGame } from '../src/domain/game.js';
import { LOOT_SHARES, multiplier, shipY } from '../src/domain/nova.js';
import { NOVA_SECTORS } from '../src/sectors.js';
import { at, bolt, bossOfTest, EMPTY, enemy, game, named, RULES, run, SHIP_Y, shotAt, space, STEP } from './support/nova-space.js';

// The Nova game: the paddle is a starship. This is the ship and what happens to it; what flies
// at it is in nova-enemies.test.js, and what it fights with in nova-arsenal.test.js.

test('every other game has no space in it', () => {
  assert.equal(createInitialState(GAME_CONFIG, 1).nova, null);
  assert.equal(GAME_CONFIG.nova, null);
});

test('a Nova game starts in the first sector, with three ships, nothing in space but three modules to choose from, and no ball', () => {
  const state = createInitialState(NOVA_CONFIG, 1);

  assert.equal(state.lives, NOVA_LIVES);
  assert.equal(state.nova.sector, 0);
  assert.deepEqual([state.nova.enemies, state.nova.shots, state.nova.fire, state.nova.beams, state.nova.loot, state.nova.dust], [[], [], [], [], [], []]);
  assert.deepEqual({ points: state.nova.points, shield: state.nova.shield, chain: state.nova.chain }, { points: 0, shield: 0, chain: 0 });
  assert.equal(state.nova.offer.kinds.length, 3);
  assert.deepEqual(state.ball, { x: NOVA_CONFIG.width / 2, y: NOVA_CONFIG.height / 2, vx: 0, vy: 0, spin: 0 });
  assert.equal(shipY(NOVA_CONFIG), NOVA_CONFIG.height - NOVA_CONFIG.paddle.inset - NOVA_CONFIG.paddle.height / 2, 'the ship flies where a paddle\'s middle runs');
});

test('the countdown runs as before a match, and nothing moves during it', () => {
  const config = NOVA_CONFIG;
  const { state: after, events } = run(startGame(createInitialState(config, 3), config), config, config.startDelaySeconds - 0.1);

  assert.deepEqual(named(events, 'countdown').map((event) => event.value), [3, 2, 1]);
  assert.equal(after.nova.enemies.length, 0);
  assert.equal(after.nova.shots.length, 0, 'the ship holds its fire');
  assert.deepEqual(after.nova.offer, createInitialState(config, 3).nova.offer, 'and the modules hang where the player can look them over');
});

test('the ship flies where the player steers, nearer the walls than a paddle can', () => {
  const { config, state } = game();
  const left = run(state, config, 0.3, { input: at(0) }).state;
  const right = run(state, config, 0.3, { input: at(9999) }).state;

  assert.equal(left.player.x, config.paddle.width / 2);
  assert.equal(right.player.x, config.width - config.paddle.width / 2);
  assert.ok(config.paddle.width < GAME_CONFIG.paddle.width);
});

test('a bolt damages what it meets and is spent; an enemy with no health left goes down and scores', () => {
  const { config, state } = game({ space: { enemies: [enemy('drone', { home: 250, hp: 2 })], shots: [bolt(250, 330)] } });
  const first = run(state, config, 0.05);
  const [hit] = named(first.events, 'enemy-hit');

  assert.deepEqual([hit.kind, hit.hp, hit.id], ['drone', 1, state.nova.enemies[0].id]);
  assert.equal(first.state.nova.shots.length, 0);

  const second = run(space(first.state, { shots: [bolt(250, 330)] }), config, 0.05);
  const [down] = named(second.events, 'enemy-down');
  assert.deepEqual([down.kind, down.by, down.points, down.multiplier], ['drone', 'bolt', RULES.worth.drone, 1]);
  assert.equal(second.state.nova.enemies.length, 0);
  assert.equal(second.state.nova.points, RULES.worth.drone);
  assert.equal(second.state.nova.chain, 1);
});

test('a rock splits in two pebbles that fly apart more than they fall', () => {
  const { config, state } = game({ space: { enemies: [enemy('rock', { hp: 1, vy: 100 })], shots: [bolt(250, 330)] } });
  const { state: after, events } = run(state, config, 0.05);
  const pebbles = after.nova.enemies;

  assert.equal(named(events, 'enemy-down')[0].kind, 'rock');
  assert.deepEqual(pebbles.map((pebble) => pebble.kind), ['pebble', 'pebble']);
  assert.ok(pebbles[0].vx < 0 && pebbles[1].vx > 0, 'one to each side');
  assert.ok(pebbles.every((pebble) => Math.abs(pebble.vx) > pebble.vy && pebble.vy > 0));
  assert.notEqual(pebbles[0].id, pebbles[1].id);
});

test('a pod blows up and takes what is near with it, other pods too', () => {
  const near = [enemy('pod', { hp: 1 }), enemy('drone', { x: 300, home: 300 }), enemy('pod', { x: 250, y: 220 }), enemy('drone', { x: 250, y: 130, home: 250 }), enemy('gunship', { x: 470, y: 300 })];
  const { config, state } = game({ space: { enemies: near, shots: [bolt(250, 325)] } });
  const { state: after, events } = run(state, config, 0.05);

  assert.deepEqual(named(events, 'pod-blast').map((event) => event.caught), [2, 1], 'the drone beside it and the next pod, whose blast reaches the drone above');
  assert.deepEqual(named(events, 'enemy-down').map((event) => event.by), ['bolt', 'blast', 'blast', 'blast']);
  assert.deepEqual(after.nova.enemies.map((e) => [e.kind, e.hp]), [['gunship', near[4].hp]], 'what is far off is spared');
});

test('an enemy shot that reaches the ship costs a ship, half of the chain and the enemies\' fire; the next is a while away', () => {
  const { config, state } = game({ space: { chain: 13, fire: [shotAt(250, SHIP_Y - 20), shotAt(100, 100)] } });
  const { state: after, events } = run(state, config, 0.2, { input: at(250) });

  assert.deepEqual(events.filter((event) => ['ship-hit', 'life-lost'].includes(event.type)).map((event) => event.type), ['ship-hit', 'life-lost']);
  assert.equal(after.lives, NOVA_LIVES - 1);
  assert.equal(after.nova.chain, 6);
  assert.equal(after.nova.flawless, false);
  assert.equal(after.nova.fire.length, 0, 'a moment to breathe');
  assert.ok(after.nova.invulnerable > RULES.invulnerableSeconds - 0.3);

  const again = run(space(after, { fire: [shotAt(250, SHIP_Y - 10)] }), config, 0.2, { input: at(250) });
  assert.equal(named(again.events, 'life-lost').length, 0, 'a ship just hit takes nothing');
});

test('a shot that only just misses scores and charges the super; one that passes well clear does not', () => {
  const passing = (dx, changes = {}) => {
    const { config, state } = game({ supers: true, space: { fire: [shotAt(250 + dx, SHIP_Y - 30)], ...changes } });
    return run(state, config, 0.3, { input: at(250) });
  };
  const close = passing(RULES.shipRadius + RULES.enemyShotRadius + 4);

  assert.equal(named(close.events, 'ship-hit').length, 0, 'the ship is hit as a small circle');
  assert.deepEqual(named(close.events, 'graze').map((event) => event.points), [RULES.grazeWorth]);
  assert.equal(close.state.nova.points, RULES.grazeWorth);
  assert.ok(Math.abs(close.state.meters.player.charge - RULES.grazeCharge) < 1e-9);
  assert.equal(named(passing(RULES.grazeReach + 5).events, 'graze').length, 0);
  assert.equal(named(passing(20, { cloak: 2 }).events, 'graze').length, 0, 'nor is there any skill in it for a phantom');
});

test('a roll lets nothing touch the ship, throws back what comes near, and has to be waited for', () => {
  const { config, state } = game({ space: { fire: [shotAt(256, SHIP_Y - 45), shotAt(400, SHIP_Y - 45)], enemies: [enemy('drone', { x: 256, y: 420, home: 256, hp: 3 })] } });
  const { state: rolled, events } = run(state, config, 0.3, { input: (next) => at(250, { roll: next.nova.rollIn === 0 ? -1 : 0 }) });
  const [parry] = named(events, 'parry');

  assert.deepEqual(named(events, 'barrel').map((event) => event.way), [-1]);
  assert.equal(parry.points, RULES.parryWorth);
  assert.equal(named(events, 'ship-hit').length, 0);
  assert.equal(rolled.nova.fire.length, 1, 'the other flies on');
  const [back] = rolled.nova.shots;
  assert.equal(back.kind, 'parried');
  assert.ok(back.vy < 0);

  const later = run(rolled, config, 0.6, { input: at(250, { roll: 1 }) });
  assert.equal(named(later.events, 'barrel').length, 0, 'not again so soon');
  assert.equal(named(later.events, 'enemy-down').length, 1, 'and what it threw back brings a drone down');
  assert.equal(later.state.nova.roll, 0);

  const again = run(later.state, config, RULES.rollEvery, { input: at(250, { roll: 1 }) });
  assert.deepEqual(named(again.events, 'barrel').map((event) => event.way), [1]);
});

test('a shield takes one hit in the ship\'s place', () => {
  const { config, state } = game({ space: { shield: 1, fire: [shotAt(250, SHIP_Y - 20)] } });
  const { state: after, events } = run(state, config, 0.2, { input: at(250) });

  assert.deepEqual(named(events, 'shield-save').map((event) => event.x), [250]);
  assert.equal(named(events, 'life-lost').length, 0);
  assert.deepEqual([after.lives, after.nova.shield, after.nova.flawless], [NOVA_LIVES, 0, false]);
});

test('an enemy that flies into the ship goes down with the blow, and scores nothing', () => {
  const { config, state } = game({ space: { enemies: [enemy('pebble', { y: SHIP_Y - 40, vy: 120 })] } });
  const { state: after, events } = run(state, config, 0.5, { input: at(250) });
  const [down] = named(events, 'enemy-down');

  assert.deepEqual({ by: down.by, points: down.points }, { by: 'ram', points: 0 });
  assert.equal(after.lives, NOVA_LIVES - 1);
  assert.deepEqual([after.nova.points, after.nova.dust.length], [0, 0]);
});

test('the last ship lost ends the game, and space falls still', () => {
  const { config, state } = game({ lives: 1, space: { fire: [shotAt(250, SHIP_Y - 20)], shots: [bolt(30, 400)] } });
  const { state: after, events } = run(state, config, 0.3, { input: at(250) });

  assert.deepEqual(events.slice(-3).map((event) => event.type), ['ship-hit', 'life-lost', 'game-over']);
  assert.equal(after.phase, GAME_PHASE.GAME_OVER);
  assert.equal(getWinner(after), 'opponent');
  assert.deepEqual([after.nova.shots, after.nova.fire], [[], []]);
});

test('enemies that get past the ship are gone, and cost nothing', () => {
  const { config, state } = game({ space: { enemies: [enemy('rock', { x: 40, y: 790, vy: 100 })] } });
  const { state: after } = run(state, config, 0.5, { input: at(400) });

  assert.equal(after.nova.enemies.length, 0);
  assert.equal(after.lives, NOVA_LIVES);
});

test('downing enemies without being hit raises the multiplier, a step every few, up to its highest', () => {
  const s = (chain) => multiplier({ chain }, RULES);
  assert.deepEqual([s(0), s(RULES.chainStep - 1), s(RULES.chainStep), s(RULES.chainStep * 2), s(1000)], [1, 1, 2, 3, RULES.maxMultiplier]);

  const { config, state } = game({ space: { chain: RULES.chainStep * 2 - 1, enemies: [enemy('pebble')], shots: [bolt(250, 320)] } });
  const [down] = named(run(state, config, 0.05).events, 'enemy-down');
  assert.deepEqual([down.multiplier, down.points], [3, RULES.worth.pebble * 3]);
});

test('what goes down leaves stardust, which drifts down, flies to the ship once near, and scores more run after run', () => {
  const { config, state } = game({ supers: true, space: { enemies: [enemy('crystal', { x: 250, y: 560, hp: 1 })], shots: [bolt(250, 590)] } });
  const shed = run(state, config, 0.1, { input: at(250) });
  assert.equal(shed.state.nova.dust.length, RULES.stardust.crystal);

  const far = run(shed.state, config, 6, { input: at(30) });
  assert.equal(far.state.nova.dust.length, 0, 'what is not caught is gone');

  const gathered = run({ ...shed.state, meters: { ...shed.state.meters, player: { charge: 0, kind: 'fireball' } } }, config, 4, { input: at(250) });
  const grains = named(gathered.events, 'dust');
  assert.ok(grains.length >= RULES.stardust.crystal - 2, `${grains.length} caught by staying under it`);
  assert.equal(grains[0].run, 1);
  assert.ok(Math.max(...grains.map((grain) => grain.run)) >= 3, 'a run of them');
  assert.ok(grains.every((grain) => grain.points === RULES.dustWorth));
  assert.ok(Math.abs(gathered.state.meters.player.charge - grains.length * RULES.dustCharge) < 1e-9);
});

test('a sector is over once its boss is down: a moment to gather, a bonus, twice that if the ship was never hit, then the next', () => {
  const layout = bossOfTest({ hp: 1 });
  const sectors = [{ ...EMPTY, boss: layout }, EMPTY];
  const boss = enemy('boss', { y: 150, rx: 60, ry: 40, hp: 1, maxHp: 1, timers: [9] });
  const clear = (flawless) => {
    const { config, state } = game({ sectors, space: { calm: 0, bossSent: true, flawless, shield: 1, chain: 4, points: 50, rapid: 9, modules: { ...game().state.nova.modules, rails: 1 }, enemies: [boss, enemy('drone')], fire: [shotAt(40, 100)], shots: [bolt(250, 200)] } });
    return { config, ...run(state, config, 5, { input: at(480), until: (_, seen) => named(seen, 'sector-clear').length > 0 }) };
  };
  const { config, state: after, events } = clear(true);

  assert.deepEqual(named(events, 'enemy-down').map((event) => event.kind), ['boss', 'drone'], 'what it had with it goes up too');
  assert.equal(named(events, 'enemy-down')[0].points, layout.worth);
  assert.equal(named(events, 'ship-hit').length, 0);
  assert.deepEqual(named(events, 'sector-clear'), [{ type: 'sector-clear', sector: 0, bonus: RULES.sectorBonus + RULES.flawlessBonus, flawless: true, last: false }]);
  assert.deepEqual(named(clear(false).events, 'sector-clear').map((event) => [event.bonus, event.flawless]), [[RULES.sectorBonus, false]]);

  assert.equal(after.nova.sector, 1);
  assert.deepEqual([after.nova.shield, after.nova.chain, after.nova.modules.rails], [1, 6, 1], 'the shield, the chain and the modules are kept');
  assert.ok(after.nova.rapid > 6);
  assert.equal(after.phase, GAME_PHASE.RUNNING);

  const next = run(after, config, STEP * 2);
  assert.equal(named(next.events, 'offer').length, 1, 'and the next sector begins with modules to choose from');
});

test('the last boss down saves the galaxy', () => {
  const boss = enemy('boss', { y: 150, rx: 60, ry: 40, hp: 1, maxHp: 100, timers: [9, 9] });
  const { config, state } = game({ sectors: [{ ...EMPTY, boss: bossOfTest() }], space: { calm: 0, bossSent: true, enemies: [boss], shots: [bolt(250, 200)] } });
  const { state: won, events } = run(state, config, 5, { input: at(480) });

  assert.deepEqual(events.slice(-2).map((event) => event.type), ['sector-clear', 'game-over']);
  assert.equal(named(events, 'sector-clear')[0].last, true);
  assert.equal(won.phase, GAME_PHASE.GAME_OVER);
  assert.equal(getWinner(won), 'player');
});

test('a downed enemy may let a bonus fall, which the ship catches by flying into it; a crystal always does', () => {
  const { config, state } = game({ nova: { lootChance: 0 }, space: { enemies: [enemy('crystal', { hp: 1 })], shots: [bolt(250, 330)] } });
  const dropped = run(state, config, 0.05, { input: at(400) });
  const [spawned] = named(dropped.events, 'loot-spawn');

  assert.ok(LOOT_SHARES.some(([kind]) => kind === spawned.kind));
  assert.equal(dropped.state.nova.loot.length, 1);
  assert.equal(named(run(space(state, { enemies: [enemy('drone', { hp: 1, home: 250 })] }), config, 0.05).events, 'loot-spawn').length, 0);

  const missed = run(dropped.state, config, 5, { input: at(450) });
  assert.equal(missed.state.nova.loot.length, 0, 'it falls out of the court');
  assert.equal(named(missed.events, 'loot').length, 0);

  const caught = run(dropped.state, config, 5, { input: at(250), until: (_, seen) => named(seen, 'loot').length > 0 });
  assert.deepEqual(named(caught.events, 'loot').map((e) => e.kind), [spawned.kind]);
});

test('every bonus does what it says', () => {
  const catching = (kind, lives = NOVA_LIVES) => {
    const { config, state } = game({ lives, space: { loot: [{ id: 1, kind, x: 250, y: SHIP_Y - 30 }] } });
    return run(state, config, 0.5, { input: at(250), until: (_, seen) => named(seen, 'loot').length > 0 }).state;
  };

  assert.equal(catching('rapid').nova.rapid, RULES.powerSeconds);
  assert.equal(catching('triple').nova.triple, RULES.powerSeconds);
  assert.equal(catching('shield').nova.shield, 1);
  assert.equal(catching('life').lives, NOVA_LIVES + 1);
  assert.equal(catching('life', RULES.maxLives).lives, RULES.maxLives, 'no more ships than a player can hold');
  assert.equal(LOOT_SHARES.reduce((sum, [, share]) => sum + share, 0), 100);
});

test('with supers on, downed enemies charge the meter, faster with the capacitor; with them off nothing does', () => {
  const downing = (supers, capacitor = 0) => {
    const { config, state } = game({ supers, space: { modules: { ...game().state.nova.modules, capacitor }, enemies: [enemy('pebble')], shots: [bolt(250, 320)] } });
    return run(state, config, 0.05, { input: at(400) }).state.meters.player.charge;
  };

  assert.ok(Math.abs(downing(true) - RULES.chargePerKill) < 1e-9);
  assert.ok(Math.abs(downing(true, 2) - RULES.chargePerKill * (1 + 2 * RULES.capacitorShare)) < 1e-9);
  assert.equal(downing(false), 0);
});

/** A full meter, and a flick of the ship. */
function firing(kind, changes = {}) {
  const { config, state } = game({ supers: true, space: changes });
  const loaded = { ...state, meters: { ...state.meters, player: { charge: 1, kind } }, player: { x: 250, vx: config.supers.flickSpeed * 4 } };
  const { state: after, events } = run(loaded, config, STEP, { input: at(250) });
  return { config, after, events };
}

test('a full meter fires its super with a flick, or when it is asked for; a still ship keeps it', () => {
  const fired = firing('fireball');
  assert.deepEqual(named(fired.events, 'super-fire').map((e) => [e.kind, e.x]), [['fireball', 250]]);
  assert.deepEqual(fired.after.meters.player, { charge: 0, kind: 'fireball' });

  const { config, state } = game({ supers: true });
  const still = { ...state, meters: { ...state.meters, player: { charge: 1, kind: 'fireball' } }, player: { x: 250, vx: 0 } };
  const kept = run(still, config, 0.2, { input: at(250) });
  assert.equal(named(kept.events, 'super-fire').length, 0);
  assert.equal(kept.state.meters.player.charge, 1);
  assert.equal(named(run(still, config, STEP, { input: at(250, { action: true }) }).events, 'super-fire').length, 1);
});

test('a fireball goes through everything in its way, hitting each once', () => {
  const column = [enemy('drone', { y: 500, home: 250 }), enemy('gunship', { y: 380 }), enemy('rock', { y: 250 })];
  const { config, after } = firing('fireball', { enemies: column });
  const [ball] = after.nova.shots.filter((shot) => shot.kind === 'fireball');

  assert.equal(ball.power, RULES.fireballPower);
  const { state: flown, events } = run(after, config, 1.2, { input: at(250) });
  const downed = named(events, 'enemy-down').filter((e) => e.by === 'super').map((e) => e.kind);

  assert.deepEqual(downed.slice(0, 3), ['drone', 'gunship', 'rock']);
  assert.ok(downed.slice(3).every((kind) => kind === 'pebble'), 'and the rock\'s pebbles too, if they are still in its way');
  assert.ok(flown.nova.enemies.every((e) => e.kind === 'pebble'));
});

test('a zigzag fans bolts across the court', () => {
  const { after } = firing('zigzag');
  const spread = after.nova.shots.filter((shot) => shot.kind === 'spread');

  assert.equal(spread.length, RULES.spreadCount);
  assert.ok(spread.some((shot) => shot.vx < -300) && spread.some((shot) => shot.vx > 300));
  assert.ok(spread.every((shot) => shot.vy < 0 && shot.power === 2));
});

test('thunder jumps from the ship to the nearest enemies, striking each', () => {
  const near = [1, 2, 3, 4, 5, 6, 7].map((n) => enemy('gunship', { id: n, x: 40 + n * 50, y: 600 - n * 60, hp: 20, maxHp: 20 }));
  const { after, events } = firing('thunder', { enemies: near });
  const [chain] = named(events, 'chain');

  assert.equal(chain.targets.length, RULES.chainTargets);
  assert.deepEqual([chain.x, chain.y], [250, SHIP_Y - 18]);
  assert.equal(after.nova.enemies.filter((e) => e.hp === 20 - RULES.chainPower).length, RULES.chainTargets);
  assert.equal(after.nova.enemies.filter((e) => e.hp === 20).length, 1, 'the farthest is spared');
});

test('a phantom keeps the ship out of harm\'s way a while, and fires fast', () => {
  const { config, after } = firing('phantom');

  assert.ok(after.nova.cloak > RULES.cloakSeconds - 0.1);
  assert.ok(after.nova.rapid > RULES.cloakSeconds - 0.1);

  const shot = run(space(after, { fire: [shotAt(250, SHIP_Y - 20)] }), config, 0.3, { input: at(250) });
  assert.equal(named(shot.events, 'life-lost').length, 0);
});

test('the game\'s own sectors are well made: named, plenty to shoot, each with a boss of its own', () => {
  assert.equal(NOVA_SECTORS.length, 5);
  assert.equal(new Set(NOVA_SECTORS.map((sector) => sector.name)).size, NOVA_SECTORS.length);
  assert.equal(new Set(NOVA_SECTORS.map((sector) => sector.boss.look)).size, NOVA_SECTORS.length);

  for (const { name, waves, boss } of NOVA_SECTORS) {
    assert.ok(waves.length >= 6, name);
    assert.ok(waves.every(({ count, every }) => count > 0 && every > 0), name);
    assert.ok(boss.phases.length >= 2 && boss.phases.every((attacks) => attacks.length > 0), boss.name);
    assert.ok(boss.swing + boss.rx < NOVA_CONFIG.width / 2, `${boss.name} stays on the court`);
  }

  const toughness = NOVA_SECTORS.map((sector) => sector.boss.hp);
  assert.deepEqual([...toughness].sort((a, b) => a - b), toughness, 'each tougher than the last');
});

test('the same seed and the same hands fly the same game', () => {
  const fly = (seed) => {
    const config = { ...NOVA_CONFIG, supers: { ...NOVA_CONFIG.supers, enabled: true } };
    let state = startGame(createInitialState(config, seed), config);
    const trace = [];

    for (let step = 0; step < 120 * 40 && state.phase === GAME_PHASE.RUNNING; step += 1) {
      const target = state.nova.enemies.find((e) => e.y > 0)?.x ?? 250;
      state = advanceGame(state, STEP, at(target + Math.sin(step / 29) * 60, { roll: step % 400 === 0 ? 1 : 0 }), config);
      trace.push(...state.events.map((event) => event.type));
    }

    return { trace: trace.join(','), points: state.nova.points, seed: state.seed };
  };

  const first = fly(11);
  assert.deepEqual(fly(11), first);
  assert.ok(first.points > 300, 'and it is a real game: enemies go down');
});
