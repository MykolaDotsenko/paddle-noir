import test from 'node:test';
import assert from 'node:assert/strict';

import { WARP_CONFIG } from '../src/config.js';
import { advanceGame, createInitialState, startGame, GAME_PHASE } from '../src/domain/game.js';
import { activateWarpAbility, WARP_ABILITIES } from '../src/domain/warp.js';

const INPUT = { horizontalAxis: 0, pointerX: null, opponentAxis: 0, opponentPointerX: null };

/** A race already under way, with a chosen craft and no competing events. */
function running(kind, changes = {}) {
  const config = {
    ...WARP_CONFIG,
    warp: {
      ...WARP_CONFIG.warp,
      loadout: { ...WARP_CONFIG.warp.loadout, kind, damage: 70, rockets: 2, nitroBars: 4, shields: kind === 'heavy' ? 1 : 0 },
    },
  };
  const started = startGame(createInitialState(config, 123), config);
  const state = {
    ...started,
    phase: GAME_PHASE.RUNNING,
    serveCountdown: 0,
    player: { ...started.player, vx: 0 },
    warp: {
      ...started.warp,
      launched: true,
      z: 150,
      speed: config.warp.topSpeed,
      nitro: 1,
      rivals: [],
      ...changes,
    },
  };
  return { config, state };
}

test('all eight airframes have a distinct signature ability and a positive cooldown', () => {
  assert.deepEqual(Object.keys(WARP_ABILITIES).sort(), ['cross', 'dart', 'heavy', 'jet', 'pod', 'saucer', 'stealth', 'wing']);
  assert.equal(new Set(Object.values(WARP_ABILITIES).map((ability) => ability.name)).size, 8);
  assert.ok(Object.values(WARP_ABILITIES).every(({ duration, cooldown }) => duration > 0 && cooldown > duration));
});

test('each signature consumes one activation, enters cooldown and announces its craft kind', () => {
  for (const kind of Object.keys(WARP_ABILITIES)) {
    const { state, config } = running(kind);
    assert.equal(state.warp.abilityCooldown, 0);
    const activated = activateWarpAbility(state, config);
    assert.notEqual(activated, state);
    assert.equal(activated.warp.abilityTime, WARP_ABILITIES[kind].duration);
    assert.equal(activated.warp.abilityCooldown, WARP_ABILITIES[kind].cooldown);
    assert.deepEqual(activated.events, [{ type: 'craft-ability', kind, z: 150, x: 0 }]);
    assert.equal(activateWarpAbility(activated, config), activated, kind + ' cannot spam its power');
    const after = advanceGame(activated, 0.1, INPUT, config);
    assert.ok(after.warp.abilityTime < activated.warp.abilityTime);
    assert.ok(after.warp.abilityCooldown < activated.warp.abilityCooldown);
    assert.ok(after.warp.abilityCooldown > 0);
  }
});

test('signature power is ignored outside flight, in a countdown, in a spin, and after finish', () => {
  const { state, config } = running('jet');
  for (const blocked of [
    { ...state, phase: GAME_PHASE.PAUSED },
    { ...state, serveCountdown: 1 },
    { ...state, warp: { ...state.warp, calm: 2 } },
    { ...state, warp: { ...state.warp, spin: 1 } },
    { ...state, warp: { ...state.warp, finished: true } },
    { ...state, warp: null },
  ]) {
    assert.equal(activateWarpAbility(blocked, config), blocked);
  }
  assert.equal(activateWarpAbility(state, { ...config, warp: null }), state);
});

test('Hornet phases through hazards, Manta gains boost, Bulwark deploys armour and Halo refills nitro', () => {
  const hornet = running('dart');
  const dodged = activateWarpAbility(hornet.state, hornet.config);
  assert.equal(dodged.warp.ghost, WARP_ABILITIES.dart.duration);
  assert.ok(dodged.warp.boost >= 0.75);

  const manta = running('wing');
  const surged = activateWarpAbility(manta.state, manta.config);
  assert.equal(surged.warp.boost, WARP_ABILITIES.wing.duration);
  const after = advanceGame(surged, 0.15, INPUT, manta.config);
  assert.ok(after.warp.speed > manta.state.warp.speed, 'surge accelerates');

  const bulwark = running('heavy');
  assert.equal(activateWarpAbility(bulwark.state, bulwark.config).warp.shield, 2);
  const maxed = { ...bulwark.state, warp: { ...bulwark.state.warp, shield: 2 } };
  assert.equal(activateWarpAbility(maxed, bulwark.config).warp.shield, 2, 'armour cannot exceed cap');

  const halo = running('saucer');
  assert.equal(activateWarpAbility(halo.state, halo.config).warp.nitro, 2);
  const full = { ...halo.state, warp: { ...halo.state.warp, nitro: halo.config.warp.loadout.nitroBars } };
  assert.equal(activateWarpAbility(full, halo.config).warp.nitro, full.warp.nitro, 'energy cannot overflow');
});

const racer = (id, z, changes = {}) => ({
  id, pilot: id - 1, z, x: 0.6, line: 0.6, lineIn: 100, speed: 0,
  boost: 0, spin: 0, bumped: 0, air: 0, mineIn: 100, hull: WARP_CONFIG.warp.rivalHull, finish: 0, ...changes,
});

test('Tempest sends a rocket of its own after each of the three nearest rivals ahead', () => {
  const rivals = [racer(1, 240), racer(2, 190), racer(3, 210), racer(4, 225), racer(5, 120)];
  const { state, config } = running('cross', { rivals, rockets: 1 });
  const { warp, events } = activateWarpAbility(state, config);

  assert.deepEqual(warp.missiles.map((missile) => missile.target), [2, 3, 4], 'the nearest first, and nobody behind');
  assert.equal(new Set(warp.missiles.map((missile) => missile.id)).size, 3);
  assert.equal(warp.fired, state.warp.fired + 3);
  assert.equal(warp.rockets, 1, 'none of them out of the racks');
  assert.deepEqual(events.map((event) => event.type), ['craft-ability', 'rocket-launch'], 'they leave as one');
  assert.deepEqual(state.warp.missiles, [], 'and the race before is left as it was');

  let flown = { ...state, warp, events: [] };
  const down = new Set();
  for (let step = 0; step < 240; step += 1) {
    flown = advanceGame(flown, 1 / 60, INPUT, config);
    flown.events.filter((event) => event.type === 'takedown').forEach((event) => down.add(event.pilot));
  }
  assert.ok([1, 2, 3].every((pilot) => down.has(pilot)), 'each of them goes down');

  // A rival already hunted, spinning, in the air or home is passed over.
  const busy = running('cross', { rivals: [racer(1, 190), racer(2, 190, { spin: 1 }), racer(3, 190, { air: 1 }), racer(4, 190, { finish: 9 }), racer(5, 500)], missiles: [{ id: 1, z: 160, x: 0, target: 1 }], fired: 1 });
  assert.equal(activateWarpAbility(busy.state, busy.config).warp.missiles.length, 1);
});

test('Tempest with nobody ahead puts a rocket in its racks, as far as they go', () => {
  const { state, config } = running('cross', { rockets: 1 });
  const once = activateWarpAbility(state, config);
  assert.equal(once.warp.rockets, 2);
  assert.deepEqual(once.events.map((event) => event.type), ['craft-ability']);
  const full = { ...state, warp: { ...state.warp, rockets: 2 } };
  assert.equal(activateWarpAbility(full, config).warp.rockets, 2);
});

test('Comet burns nitro at a redline and keeps what is in its tank', () => {
  const { state, config } = running('pod', { nitro: 2 });
  const burning = activateWarpAbility(state, config);
  assert.equal(burning.warp.nitro, 2);
  assert.equal(burning.warp.nitroBurn, WARP_ABILITIES.pod.duration);
  assert.equal(burning.warp.redline, 1);

  const lit = { ...state, warp: { ...state.warp, nitroBurn: 1.5, redline: 0 } };
  const fly = (from) => { let now = from; for (let step = 0; step < 60; step += 1) now = advanceGame(now, 1 / 60, INPUT, config); return now.warp.speed; };
  assert.ok(fly(burning) > fly(lit), 'faster than plain nitro');
  const hotter = { ...state, warp: { ...state.warp, nitroBurn: 4, redline: 3 } };
  assert.deepEqual([activateWarpAbility(hotter, config).warp.nitroBurn, activateWarpAbility(hotter, config).warp.redline], [4, 3], 'and never cuts a better burn short');
});

test('Wraith slips every lock and every shot already on its way, and stays out of reach while cloaked', () => {
  const hunted = { hunter: 1, hunt: 0.8, huntIn: 0, hostiles: [{ id: 9, z: 140, x: 0, pilot: 0, left: 5 }], strikes: [{ turret: 3, x: 0, in: 0.4 }] };
  const { state, config } = running('stealth', hunted);
  const gone = activateWarpAbility(state, config);
  const { duration } = WARP_ABILITIES.stealth;
  assert.deepEqual([gone.warp.hunter, gone.warp.hunt, gone.warp.hostiles.length, gone.warp.strikes.length], [0, 0, 0, 0]);
  assert.equal(gone.warp.ghost, duration);
  assert.equal(gone.warp.huntIn, duration, 'nobody finds it before the cloak is down');

  let flown = gone;
  for (let step = 0; step < 60 * (duration - 0.2); step += 1) {
    flown = advanceGame(flown, 1 / 60, INPUT, config);
    assert.ok(!flown.events.some((event) => ['crash', 'hull-hit', 'hunted'].includes(event.type)));
  }
  assert.equal(flown.warp.hull, gone.warp.hull);
});

test('Kestrel target link acquires a rival outside normal gun alignment and lock speed', () => {
  const { state, config } = running('jet');
  const rival = {
    id: 1, pilot: 0, z: 175, x: 0.2, line: 0.2, lineIn: 100, speed: 0,
    boost: 0, spin: 0, bumped: 0, air: 0, mineIn: 100, hull: config.warp.rivalHull, finish: 0,
  };
  const withTarget = { ...state, warp: { ...state.warp, rivals: [rival], rockets: 1, lock: 0, lockOn: 0 } };
  const normal = advanceGame(withTarget, 0.15, INPUT, config);
  const enhanced = advanceGame(activateWarpAbility(withTarget, config), 0.15, INPUT, config);

  assert.equal(normal.warp.aim, 0, 'without the power the target is outside gun alignment');
  assert.equal(enhanced.warp.aim, rival.id, 'target link widens the aiming cone');
  assert.ok(enhanced.warp.rivals[0].hull < normal.warp.rivals[0].hull, 'it deals meaningful damage');
  assert.ok(enhanced.warp.lock > normal.warp.lock, 'rocket target acquisition is faster');
});

test('Bulwark power raises turret damage for the active window, but not after its duration', () => {
  const { state, config } = running('heavy');
  const rival = {
    id: 1, pilot: 0, z: 182, x: 0, line: 0, lineIn: 100, speed: 0,
    boost: 0, spin: 0, bumped: 0, air: 0, mineIn: 100, hull: config.warp.rivalHull, finish: 0,
  };
  const field = { ...state, warp: { ...state.warp, rivals: [rival] } };
  const plain = advanceGame(field, 0.12, INPUT, config);
  const powered = advanceGame(activateWarpAbility(field, config), 0.12, INPUT, config);
  assert.ok(powered.warp.rivals[0].hull < plain.warp.rivals[0].hull);
  const expired = { ...powered, warp: { ...powered.warp, abilityTime: 0 } };
  const cooled = advanceGame(expired, 0.12, INPUT, config);
  assert.ok(cooled.warp.abilityCooldown < expired.warp.abilityCooldown);
});
