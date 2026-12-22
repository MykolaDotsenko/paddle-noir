import test from 'node:test';
import assert from 'node:assert/strict';

import { WARP_CONFIG } from '../src/config.js';
import { WARP_COURSES } from '../src/courses.js';
import { advanceGame, createInitialState, GAME_PHASE, startGame } from '../src/domain/game.js';
import { activateWarpControl, buildCourse, CHIP_RUN, inTrench, laneX, MAX_REDLINE, raceState, REDLINE_WINDOW, threatTo, TRICK_POINTS, warpControlStatus } from '../src/domain/warp.js';
import { TAIL_RANGE } from '../src/domain/warp-duel.js';

// The fight of a Warp race, both ways: locks and rockets from behind, rolls, mines, the hull,
// a trench and its turrets, chips, redlines and hyperspace. Each test lays out its own course.

const RULES = WARP_CONFIG.warp;
const STEP = WARP_CONFIG.fixedStepSeconds;
const REACH = (WARP_CONFIG.width - WARP_CONFIG.paddle.width) / 2;
const IDLE = { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null };
const lane = (x) => ({ ...IDLE, pointerX: WARP_CONFIG.width / 2 + x * REACH });
const PILOT = Object.freeze({ name: 'Slow', rgb: '1, 2, 3', craft: 'jet', pace: 0.9, skill: 0, trait: 'none' });
const NOTHING = { rings: 0, pads: 0, mines: 0, debris: 0, cargo: 0, ramps: 0, gates: 0, crates: 0, cells: 0 };

function game({ course = {}, items = [], rivals = [], loadout = {}, x = 0, race = {}, rules = {} } = {}) {
  const layout = { name: 'Test', theme: 'sunset', length: 3000, bends: [[3000, 0]], hills: [], every: NOTHING, pilots: [PILOT, PILOT, PILOT, PILOT], qualify: 1, ...course };
  const config = { ...WARP_CONFIG, supers: { ...WARP_CONFIG.supers, enabled: false }, warp: { ...RULES, nitroPerTrick: 0, ...rules, courses: [layout, layout], loadout: { ...RULES.loadout, damage: 0, rockets: 0, ...loadout } } };
  const started = startGame(createInitialState(config, 7), config);
  const field = rivals.map((rival, index) => ({ id: index + 1, pilot: index, z: 100, x: 0, speed: 0, line: rival.x ?? 0, lineIn: 99, boost: 0, spin: 0, bumped: 0, air: 0, mineIn: 99, hull: RULES.rivalHull, finish: 0, ...rival }));
  const state = {
    ...started,
    serveCountdown: 0,
    player: { x: config.width / 2 + x * REACH, vx: 0 },
    warp: {
      ...started.warp,
      z: 1000,
      speed: RULES.topSpeed,
      launched: true,
      nitro: 0,
      course: { ...started.warp.course, items: items.map((item, index) => ({ id: index + 1, x: 0, sway: 0, air: false, ...item })) },
      rivals: field,
      ...race,
    },
  };
  return { config, state };
}

function run({ config, state }, seconds, input = IDLE, until = () => false) {
  const events = [];
  let next = state;

  for (let step = 0; step < Math.round(seconds / STEP) && next.phase === GAME_PHASE.RUNNING; step += 1) {
    next = advanceGame(next, STEP, typeof input === 'function' ? input(next, step) : input, config);
    events.push(...next.events);
    if (until(next, events)) break;
  }

  return { state: next, config, events };
}

const named = (events, type) => events.filter((event) => event.type === type);
/** Asks for a roll in the first step, holding the craft where it is. */
const rollAt = (when) => (state) => ({ ...lane(laneX(state, WARP_CONFIG)), ...(when(state.warp) ? { roll: 1 } : {}) });
const rocket = (z, x = 0) => ({ id: 1, z, x, pilot: 0, left: 5 });

test('a rival behind and in line locks on, says so, and sends a rocket; the next lock is a while off', () => {
  const chased = game({ course: { hunt: 12 }, rivals: [{ z: 970, speed: 40 }] });
  const { state, events } = run(chased, RULES.huntSeconds + 0.2);

  assert.equal(named(events, 'hunted').length, 1);
  assert.equal(named(events, 'hostile-launch').length, 1);
  assert.equal(state.warp.hostiles.length, 1);
  assert.ok(state.warp.huntIn > 11);
  assert.equal(threatTo(state, chased.config).threat, 'rocket');

  const locking = run(chased, RULES.huntSeconds / 2);
  assert.equal(threatTo(locking.state, chased.config).threat, 'lock');
  assert.ok(Math.abs(threatTo(locking.state, chased.config).near - 0.5) < 0.05);
  assert.equal(threatTo(chased.state, chased.config).threat, 'none');
});

test('nobody hunts where a course says not to, early in a race, from too near or far, or out of line', () => {
  const quiet = [
    game({ rivals: [{ z: 970, speed: 40 }] }),
    game({ course: { hunt: 12 }, rivals: [{ z: 70, speed: 40 }], race: { z: 100 } }),
    game({ course: { hunt: 12 }, rivals: [{ z: 995, x: 0.8, speed: 40 }] }),
    game({ course: { hunt: 12 }, rivals: [{ z: 900, speed: 40 }] }),
    game({ course: { hunt: 12 }, rivals: [{ z: 1020, speed: 40 }] }),
  ];

  for (const [index, set] of quiet.entries()) {
    assert.equal(named(run(set, 1).events, 'hunted').length, 0, `case ${index}`);
  }
});

test('leaving the hunter\'s line shakes the lock, and it is a while before anyone finds it again', () => {
  const locked = run(game({ course: { hunt: 12 }, rivals: [{ z: 970, speed: 40 }] }), RULES.huntSeconds * 0.6);
  const { state, events } = run(locked, 1.6, lane(0.95));

  assert.equal(named(events, 'hostile-launch').length, 0);
  assert.deepEqual([state.warp.hunt, state.warp.hunter], [0, 0]);
  assert.ok(state.warp.huntIn > 1);
});

test('a rocket that gets there wears the hull, slows the craft and takes its boost', () => {
  const hit = run(game({ race: { hostiles: [rocket(990)], boost: 1 } }), 1.2, IDLE, (_, events) => named(events, 'hull-hit').length > 0);

  assert.equal(named(hit.events, 'hull-hit')[0].by, 'rocket');
  assert.equal(hit.state.warp.hull, RULES.loadout.hull - RULES.hostileDamage);
  assert.equal(hit.state.warp.boost, 0);
  assert.ok(hit.state.warp.speed < RULES.topSpeed);
  assert.equal(hit.state.warp.hostiles.length, 0);
});

test('a shield takes a rocket in the hull\'s place, whether switched on or carried', () => {
  const carried = run(game({ race: { hostiles: [rocket(992)], shield: 1 } }), 1);
  assert.deepEqual([carried.state.warp.shield, carried.state.warp.hull], [0, RULES.loadout.hull]);
  assert.equal(named(carried.events, 'shield-hit').length, 1);

  const raised = run(game({ race: { hostiles: [rocket(992)], shieldTime: 3 } }), 1);
  assert.deepEqual([raised.state.warp.shieldTime, raised.state.warp.hull], [0, RULES.loadout.hull]);
});

test('a roll as a rocket arrives sends it on after the nearest rival ahead', () => {
  const near = (race) => race.hostiles.some((one) => race.z - one.z < 6);
  const set = game({ rivals: [{ z: 1050, x: 0.3, speed: 40 }, { z: 1090, speed: 40 }], race: { hostiles: [rocket(985)] } });
  const { state, events } = run(set, 1.4, rollAt(near), (_, seen) => named(seen, 'dodge').length > 0);

  assert.deepEqual(named(events, 'roll').map((event) => event.way), [1]);
  assert.equal(named(events, 'dodge')[0].by, 'roll');
  assert.ok(named(events, 'dodge')[0].points >= TRICK_POINTS.dodge);
  assert.equal(state.warp.missiles[0].target, 1);
  assert.equal(state.warp.hull, RULES.loadout.hull);
  assert.ok(named(run({ config: set.config, state }, 4).events, 'takedown').some((event) => event.by === 'rocket'));

  const alone = run(game({ race: { hostiles: [rocket(985)] } }), 1.4, rollAt(near));
  assert.equal(named(alone.events, 'dodge')[0].by, 'roll');
  assert.equal(alone.state.warp.missiles.length, 0, 'with nobody ahead it is gone');
});

test('a swerve at the last moment leaves the rocket behind, and nitro outruns one', () => {
  const swerving = (state) => (state.warp.hostiles.some((one) => state.warp.z - one.z < 5) ? lane(0.9) : lane(0));
  const dodged = run(game({ race: { hostiles: [rocket(990)] } }), 1.3, swerving);
  assert.equal(named(dodged.events, 'dodge')[0].by, 'swerve');
  assert.equal(dodged.state.warp.hull, RULES.loadout.hull);

  const fast = game({ race: { hostiles: [rocket(960)], nitro: 3 }, rules: { nitroSpeed: 70 }, loadout: { nitroSeconds: 9 } });
  const { state } = run(fast, 5.2, (_, step) => ({ ...IDLE, action: step === 0 }));
  assert.equal(state.warp.hostiles.length, 0, 'it gives up');
  assert.equal(state.warp.hull, RULES.loadout.hull);
});

test('a rocket passes under a craft in the air, for no points', () => {
  const { state, events } = run(game({ race: { hostiles: [rocket(994)], air: 1.4 } }), 0.7);

  assert.equal(named(events, 'dodge')[0].points, 0);
  assert.equal(state.warp.hull, RULES.loadout.hull);
});

test('a craft rolls the way it is asked, not again too soon, nor while it spins', () => {
  const set = game();
  const once = run(set, STEP, { ...IDLE, roll: -1 });

  assert.equal(once.state.warp.rollWay, -1);
  assert.ok(once.state.warp.roll > 0 && once.state.warp.rollIn > 2);
  assert.equal(named(run(once, 1, { ...IDLE, roll: 1 }).events, 'roll').length, 0);
  assert.equal(named(run(once, RULES.rollEvery + 0.1, { ...IDLE, roll: 1 }).events, 'roll').length, 1);
  assert.equal(named(run(game({ race: { spin: 1 } }), STEP, { ...IDLE, roll: 1 }).events, 'roll').length, 0);
});

test('a roll in a jump doubles what the landing is worth', () => {
  const landing = (input) => named(run(game({ race: { air: 0.3 } }), 0.5, input).events, 'land')[0];
  const plain = landing(IDLE);
  const rolled = landing((_, step) => ({ ...IDLE, roll: step === 2 ? 1 : 0 }));

  assert.deepEqual([plain.rolled, rolled.rolled], [false, true]);
  assert.equal(rolled.points, plain.points * 2);
});

test('with nobody ahead a rocket drops as a mine: it stops a rocket on the way, or whoever follows', () => {
  const set = game({ loadout: { rockets: 2 }, race: { rockets: 2, hostiles: [rocket(970)] } });
  assert.deepEqual([warpControlStatus(set.state, set.config).rockets.ready, warpControlStatus(set.state, set.config).rockets.status], [true, '2 MINE']);

  const armed = activateWarpControl(set.state, set.config, 'rockets');
  assert.equal(armed.warp.rockets, 1);
  assert.equal(armed.warp.traps.length, 1);
  assert.ok(named(armed.events, 'trap').length === 1);

  const stopped = run({ config: set.config, state: armed }, 1.5);
  assert.equal(named(stopped.events, 'dodge')[0].by, 'mine');
  assert.deepEqual([stopped.state.warp.traps.length, stopped.state.warp.hostiles.length], [0, 0]);

  const tailed = game({ loadout: { rockets: 1 }, race: { rockets: 1 }, rivals: [{ z: 980, speed: 40 }] });
  const mined = run({ config: tailed.config, state: activateWarpControl(tailed.state, tailed.config, 'rockets') }, 1);
  assert.equal(named(mined.events, 'takedown')[0].by, 'mine');

  const alone = game({ loadout: { rockets: 1 }, race: { rockets: 1 }, rivals: [{ z: 1000 - TAIL_RANGE - 5, speed: 0 }] });
  assert.equal(activateWarpControl(alone.state, alone.config, 'rockets').warp.traps.length, 0, 'and none for nobody');
});

test('a rival that sees a mine in time steers round it, and one left far behind is gone', () => {
  const careful = { ...PILOT, skill: 2 };
  const set = game({ course: { pilots: [careful] }, rivals: [{ z: 975, speed: 40 }], race: { traps: [{ id: 3, z: 998, x: 0 }] } });
  const { state, events } = run(set, 1.4);

  assert.equal(named(events, 'takedown').length, 0);
  assert.notEqual(state.warp.rivals[0].line, 0);
  assert.equal(run(game({ race: { traps: [{ id: 3, z: 870, x: 0 }] } }), 0.2).state.warp.traps.length, 0);
});

test('crashes wear the hull too, and a craft with none left is wrecked: it spins longer and gets a new hull', () => {
  const mine = [{ kind: 'mine', z: 1010 }];
  const once = run(game({ items: mine }), 0.6);
  assert.equal(once.state.warp.hull, RULES.loadout.hull - RULES.crashDamage);

  const { state, events } = run(game({ items: mine, race: { hull: 5 } }), 0.6, IDLE, (_, seen) => named(seen, 'wreck').length > 0);
  assert.equal(named(events, 'wreck').length, 1);
  assert.deepEqual([state.warp.hull, state.warp.wrecks], [RULES.loadout.hull, 1]);
  assert.ok(state.warp.spin > RULES.spinSeconds && state.warp.safe > state.warp.spin);
});

test('a repair mends the hull, never past whole', () => {
  const mended = (hull) => run(game({ items: [{ kind: 'repair', z: 1008 }], race: { hull } }), 0.4);

  assert.equal(mended(20).state.warp.hull, 20 + RULES.repairHull);
  assert.equal(mended(RULES.loadout.hull - 5).state.warp.hull, RULES.loadout.hull);
  assert.deepEqual(named(mended(20).events, 'ammo').map((event) => event.kind), ['repair']);
  assert.equal(run(game({ items: [{ kind: 'repair', z: 1008, x: 0.7 }], race: { hull: 20 } }), 0.4).state.warp.hull, 20);
});

test('chips pay a little each and a whole run pays as a trick; one left behind breaks it', () => {
  const chips = (count, skipped = -1) => Array.from({ length: count }, (_, at) => ({ kind: 'chip', z: 1006 + at * 6, x: at === skipped ? 0.7 : 0 }));
  const whole = run(game({ items: chips(CHIP_RUN) }), 1.4);

  assert.equal(whole.state.warp.chips, CHIP_RUN);
  assert.deepEqual(named(whole.events, 'chip').map((event) => event.whole), [false, false, false, false, false, true]);
  assert.equal(named(whole.events, 'chip').reduce((sum, event) => sum + event.points, 0), (CHIP_RUN - 1) * RULES.chipPoints + TRICK_POINTS.chips);
  assert.ok(whole.state.warp.points >= CHIP_RUN * RULES.chipPoints + TRICK_POINTS.chips);

  const broken = run(game({ items: chips(CHIP_RUN, 2) }), 1.4);
  assert.equal(broken.state.warp.chips, CHIP_RUN - 1);
  assert.ok(named(broken.events, 'chip').every((event) => !event.whole));
});

const TRENCH = { trench: [980, 1300] };
const turret = (changes = {}) => ({ kind: 'turret', z: 1060, x: 1.14, ...changes });

test('a turret marks where the player is and hits it a moment later, unless they have moved on', () => {
  const standing = run(game({ course: TRENCH, items: [turret()] }), RULES.strikeSeconds + 0.35);
  assert.ok(named(standing.events, 'turret-fire').length >= 1);
  assert.equal(named(standing.events, 'hull-hit')[0].by, 'bolt');
  assert.equal(standing.state.warp.hull, RULES.loadout.hull - RULES.boltDamage);

  const moved = run(game({ course: TRENCH, items: [turret()] }), RULES.strikeSeconds + 0.35, (state) => lane(state.warp.strikes.length ? -0.8 : 0));
  assert.equal(moved.state.warp.hull, RULES.loadout.hull);
  assert.ok(named(moved.events, 'strike-miss').length >= 1);

  assert.equal(inTrench({ ...TRENCH }, 1000), true);
  assert.equal(inTrench({}, 1000), false);
  assert.equal(named(run(game({ items: [turret()] }), 1).events, 'turret-fire').length, 0, 'none fires outside a trench');
});

test('a roll sends a turret\'s shot back and knocks it out', () => {
  const set = game({ course: TRENCH, items: [turret({ z: 1090 })] });
  const { state, events } = run(set, 1.6, rollAt((race) => race.strikes.some((strike) => strike.in < 0.2)), (_, seen) => named(seen, 'deflect').length > 0);

  assert.equal(named(events, 'deflect').length, 1);
  assert.deepEqual(state.warp.downed, [1]);
  assert.equal(named(events, 'turret-down').length, 1);
  assert.equal(state.warp.hull, RULES.loadout.hull);
});

test('the guns wear a turret down from its side of the lane', () => {
  const guns = { damage: 55 };
  const { state, events } = run(game({ course: TRENCH, items: [turret()], loadout: guns, x: 0.6 }), 1, lane(0.6), (_, seen) => named(seen, 'turret-down').length > 0);

  assert.ok(named(events, 'gun-fire').length > 1);
  assert.deepEqual(state.warp.downed, [1]);
  assert.equal(run(game({ course: TRENCH, items: [turret()], loadout: guns, x: -0.7 }), 0.7, lane(-0.7)).state.warp.downed.length, 0, 'not from across it');
});

test('the shaft: over it dead on, the core goes up, takes the rivals near with it and throws the craft on', () => {
  const at = (x) => run(game({ course: TRENCH, items: [{ kind: 'vent', z: 1010 }], rivals: [{ z: 1016, x: 0.6, speed: 40 }, { z: 1200, speed: 40 }], x }), 0.5, lane(x));
  const hit = at(0);

  assert.equal(named(hit.events, 'vent')[0].grade, 'perfect');
  assert.deepEqual(named(hit.events, 'takedown').map((event) => [event.pilot, event.by]), [[0, 'core']]);
  assert.ok(hit.state.warp.boost > 1 && hit.state.warp.nitro === 1);

  const missed = at(0.5);
  assert.deepEqual([named(missed.events, 'vent')[0].grade, named(missed.events, 'takedown').length, missed.state.warp.hull], ['miss', 0, RULES.loadout.hull]);
});

test('nitro lit again as the last bar burns out makes a redline, faster step by step; lit late it starts over', () => {
  const lit = (state) => ({ ...IDLE, action: state.warp.nitro >= 1 && state.warp.nitroBurn < REDLINE_WINDOW * 0.8 });
  const set = () => game({ race: { nitro: 5 }, loadout: { nitroBars: 5 } });
  const { events, state } = run(set(), RULES.loadout.nitroSeconds * 4.4, lit);

  assert.equal(named(events, 'nitro').length, 1);
  assert.deepEqual(named(events, 'redline').map((event) => event.level), [1, 2, MAX_REDLINE, MAX_REDLINE]);
  assert.ok(state.warp.speed > run(set(), 1, (_, step) => ({ ...IDLE, action: step === 0 })).state.warp.speed);

  const late = run(set(), RULES.loadout.nitroSeconds * 2 + 1, (now) => ({ ...IDLE, action: now.warp.nitroBurn === 0 }));
  assert.equal(named(late.events, 'redline').length, 0);

  const burning = game({ race: { nitro: 2, nitroBurn: REDLINE_WINDOW / 2 } });
  assert.deepEqual([warpControlStatus(burning.state, burning.config).nitro.ready, warpControlStatus(burning.state, burning.config).nitro.status], [true, 'REDLINE!']);
  const early = game({ race: { nitro: 2, nitroBurn: 1.2 } });
  assert.equal(warpControlStatus(early.state, early.config).nitro.ready, false);
});

test('the gate to hyperspace: over everything, past anyone, out with a little boost and safe for a moment', () => {
  const items = [{ kind: 'hyper', z: 1008 }, { kind: 'mine', z: 1050 }, { kind: 'cargo', z: 1070 }];
  const { state, events } = run(game({ items, rivals: [{ z: 1040, speed: 40 }], race: { hostiles: [rocket(990)] } }), RULES.hyperSeconds + 0.4, IDLE, (_, seen) => named(seen, 'hyper-exit').length > 0);

  assert.equal(named(events, 'hyper').length, 1);
  assert.deepEqual([named(events, 'crash').filter((event) => event.pilot === undefined).length, named(events, 'bump').length, state.warp.hostiles.length], [0, 0, 0]);
  assert.ok(state.warp.z > 1100 && state.warp.place === 1);
  assert.ok(state.warp.safe > 0 && state.warp.boost > 0);
  assert.equal(named(run(game({ items, x: 0.6 }), 0.5, lane(0.6)).events, 'hyper').length, 0);
});

test('the cup\'s courses have what there is to fight over, and nothing stands in its way', () => {
  WARP_COURSES.forEach((written, index) => {
    const { items } = buildCourse(WARP_CONFIG, index);
    const of = (kind) => items.filter((item) => item.kind === kind);

    assert.ok(of('chip').length >= 40 && of('repair').length >= 1, written.name);
    assert.ok(written.hunt > 0);
    assert.equal(of('hyper').length, written.hyper ? 1 : 0, written.name);
    assert.equal(of('vent').length, written.trench ? 1 : 0, written.name);
    assert.equal(of('turret').length > 6, Boolean(written.trench), written.name);
    assert.ok(written.trench || written.hyper, `${written.name} has one or the other`);

    if (written.trench) {
      const inside = items.filter((item) => inTrench(written, item.z));
      assert.ok(inside.every((item) => !['ramp', 'gate', 'cargo', 'debris'].includes(item.kind)), written.name);
      const sides = of('turret').map((item) => Math.sign(item.x));
      assert.ok(sides.every((side, at) => at === 0 || side !== sides[at - 1]), 'one side, then the other');
    }

    for (const gate of of('hyper')) {
      assert.ok(items.every((item) => item === gate || Math.abs(item.z - gate.z) > 6), written.name);
    }
  });

  assert.equal(raceState(WARP_CONFIG, 0).hull, RULES.loadout.hull);
});
