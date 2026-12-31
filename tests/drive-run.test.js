import test from 'node:test';
import assert from 'node:assert/strict';

import { BRINK, createDrive, EASY, laneX, PACE, ROAD } from '../drive/rules.js';
import { CHAIN, DARED, LEG, legAt, LEGS, Run, START, TURBO, worth } from '../drive/run.js';
import { nextRandom } from '../src/domain/random.js';

const FRAME = 1 / 60;
const IDLE = { throttle: 0, shift: 0 };

function source(seed) {
  let at = seed;
  return () => {
    const next = nextRandom(at);
    at = next.seed;
    return next.value;
  };
}

/** A run that is on, on a street with only the cars given. */
function setUp(cars = [], { best = 0, on = true } = {}) {
  const drive = createDrive(source(1));
  Object.assign(drive, { lane: 1, x: laneX(1), speed: PACE.top });
  const run = new Run(drive, best);

  if (on) {
    run.go(FRAME, { throttle: 1, shift: 0 });
  }

  drive.cars = cars.map(({ lane, ahead, speed = 14 }, id) => ({ id, kind: 'car', paint: 0, lane, x: laneX(lane), z: drive.distance + ahead, speed, pace: speed, passed: false, signal: 0, wait: 0, brink: Infinity }));
  return { drive, run };
}

function go(run, seconds, intent = IDLE, first = {}) {
  const events = [];

  for (let at = 0; at < Math.round(seconds * 60); at += 1) {
    events.push(...run.go(FRAME, { ...intent, ...(at === 0 ? first : {}) }));
  }

  return events;
}

const types = (events) => events.map(({ type }) => type);

test('the clock waits for the first move', () => {
  const { run, drive } = setUp([], { on: false });
  assert.deepEqual(go(run, 3), []);
  assert.deepEqual([run.state, run.clock, run.along, drive.gate], ['ready', START, 0, Infinity]);
  assert.deepEqual(run.go(FRAME, { throttle: 0, shift: 1 })[0], { type: 'start', leg: LEGS[0].name });
  assert.equal(run.state, 'on');
  assert.ok(run.clock < START);
  assert.ok(Math.abs(drive.gate - drive.distance - LEG) <= 50);
});

test('a gate gives time and points and opens the next leg, with a street of its own', () => {
  const { run, drive } = setUp();
  drive.distance = drive.gate - 5;
  const [before, gate] = [run.clock, drive.gate];
  const events = go(run, 0.3, { throttle: 1, shift: 0 });
  assert.deepEqual(types(events), ['gate']);
  assert.equal(events[0].leg, LEGS[1].name);
  assert.ok(Math.abs(run.clock - before + 0.3 - events[0].seconds) < 0.1);
  assert.deepEqual([run.gates, run.leg, drive.gate], [1, 1, gate + LEG]);
  assert.equal(drive.traffic, LEGS[1].traffic);
  assert.ok(run.points >= 1000);
});

test('each gate gives less than the one before, but there is always something', () => {
  const { run, drive } = setUp();
  const given = Array.from({ length: 30 }, () => {
    drive.cars = [];
    drive.distance = drive.gate - 0.1;
    return go(run, FRAME, { throttle: 1, shift: 0 }).find(({ type }) => type === 'gate').seconds;
  });
  assert.ok(given.every((seconds, at) => at === 0 || seconds <= given[at - 1]));
  assert.ok(given[0] > given.at(-1) && given.at(-1) >= 10);
});

test('the last seconds tick; then the run is over and the car drives itself', () => {
  const { run, drive } = setUp();
  run.points = 700;
  run.clock = 6;
  const events = go(run, 6.2, { throttle: 1, shift: 0 });
  assert.deepEqual(events, [...[5, 4, 3, 2, 1].map((left) => ({ type: 'tick', left })), { type: 'over', record: true }]);
  assert.deepEqual([run.state, run.best, drive.gate, drive.traffic], ['over', 700, Infinity, EASY]);
  drive.cars = [];
  go(run, 4, { throttle: 1, shift: 1 });
  assert.ok(Math.abs(drive.speed - PACE.cruise) < 0.1, 'whatever is held down');
  assert.equal(drive.lane, 1);
  assert.deepEqual([run.points, run.clock], [700, 0]);
});

test('another run begins where the car is, and only a better one is a record', () => {
  const { run, drive } = setUp([], { best: 900 });
  run.points = 700;
  run.clock = 0.01;
  assert.deepEqual(go(run, 0.1).find(({ type }) => type === 'over'), { type: 'over', record: false });
  const { distance } = drive;
  Object.assign(drive, { overtaken: 9, best: 5 });
  run.again = true;
  assert.equal(run.go(FRAME, IDLE)[0].type, 'start');
  assert.ok(drive.distance >= distance && drive.gate > distance + LEG - 60);
  assert.deepEqual([run.state, run.points, run.best, run.gates, drive.overtaken, drive.best], ['on', 0, 900, 0, 0, 0]);
  assert.equal(run.again, false);
});

test('one may just cruise, with no clock and no gates', () => {
  const { run, drive } = setUp();
  run.roam();
  const { clock } = run;
  go(run, 5, { throttle: 1, shift: 0 });
  assert.deepEqual([run.state, run.clock, run.along, drive.gate], ['free', clock, 0, Infinity]);
  assert.ok(drive.speed > PACE.cruise, 'and still drives by hand');
});

test('leaving the lane at the last moment is a close call; in good time it is not', () => {
  const closing = PACE.top - 14;
  const late = setUp([{ lane: 1, ahead: 4.5 + closing * 0.5 }]);
  const events = go(late.run, 1.2, { throttle: 1, shift: 0 }, { shift: 1 });
  assert.deepEqual(types(events), ['overtake', 'close']);
  assert.deepEqual([events[0].close, events[0].side], [true, -1]);
  assert.equal(late.run.closes, 1);

  const early = setUp([{ lane: 1, ahead: 4.5 + closing * (BRINK + 0.8) }]);
  assert.deepEqual(types(go(early.run, 2, { throttle: 1, shift: 0 }, { shift: 1 })), ['overtake']);
  assert.ok(late.run.points > early.run.points && late.run.turbo > early.run.turbo);
});

test('two cars passed at once, one on each side, are a needle threaded', () => {
  const both = setUp([{ lane: 0, ahead: 10 }, { lane: 2, ahead: 14 }]);
  assert.deepEqual(types(go(both.run, 1, { throttle: 1, shift: 0 })), ['overtake', 'overtake', 'thread']);
  const apart = setUp([{ lane: 0, ahead: 10 }, { lane: 2, ahead: 40 }]);
  assert.deepEqual(types(go(apart.run, 2, { throttle: 1, shift: 0 })), ['overtake', 'overtake']);
});

test('the turbo needs some of its fill, goes past the top speed, and burns out', () => {
  const { run, drive } = setUp();
  run.turbo = TURBO.least - 0.01;
  assert.deepEqual(run.go(FRAME, { ...IDLE, fire: true }), []);
  run.turbo = 1;
  assert.deepEqual(types(run.go(FRAME, { ...IDLE, fire: true })), ['turbo']);
  assert.equal(run.turbo, 0);
  go(run, 2);
  assert.equal(drive.speed, PACE.turbo);
  run.turbo = 1;
  assert.deepEqual(run.go(FRAME, { ...IDLE, fire: true }), [], 'one at a time');
  go(run, TURBO.seconds + 3);
  assert.equal(drive.turbo, 0);
  assert.ok(drive.speed < PACE.top);
});

test('a bump puts the turbo out and takes some of its fill', () => {
  const { run, drive } = setUp([{ lane: 1, ahead: 12 }]);
  run.turbo = 0.5;
  drive.turbo = 3;
  assert.ok(types(go(run, 1, { throttle: 1, shift: 0 })).includes('bump'));
  assert.equal(drive.turbo, 0);
  assert.ok(run.turbo < 0.5);
  assert.equal(run.bumped, true);
});

test('it is told once that the turbo can be fired', () => {
  const { run } = setUp();
  run.turbo = TURBO.least - 0.05;
  const events = [];
  run.fill(0.1, events);
  run.fill(0.1, events);
  assert.deepEqual(events, [{ type: 'filled' }]);
});

test('a dare met gives seconds, once to a leg', () => {
  const { run } = setUp();
  const events = [];

  for (let car = 0; car < LEGS[0].dare.goal + 3; car += 1) {
    run.overtake({ type: 'overtake', id: car, side: 1, close: false }, events);
  }

  assert.equal(events.filter(({ type }) => type === 'dare').length, 1);
  assert.ok(run.met && run.clock > START);
});

test('the leg without a bump is judged at its gate', () => {
  const clean = LEGS.findIndex(({ dare }) => dare.kind === 'clean');

  for (const bumped of [false, true]) {
    const { run, drive } = setUp();
    run.enter(clean);
    run.bumped = bumped;
    drive.distance = drive.gate - 0.1;
    assert.deepEqual(types(run.go(FRAME, IDLE)), bumped ? ['gate'] : ['dare', 'gate']);
    assert.equal(run.bumped, false);
  }

  assert.equal(DARED, 5);
});

test('overtakes in a row are worth more, up to a point', () => {
  assert.deepEqual([0, CHAIN.step - 1, CHAIN.step, CHAIN.step * 2, 500].map(worth), [1, 1, 2, 3, CHAIN.most]);
});

test('the legs come round again, fuller, but never so full that there is no way through', () => {
  for (let number = 0; number < 40; number += 1) {
    const [leg, later] = [legAt(number), legAt(number + LEGS.length)];
    assert.equal(leg.name, later.name);
    assert.ok(later.traffic.least <= leg.traffic.least && later.traffic.least >= 20);
    assert.ok(later.dare.goal >= leg.dare.goal);
  }
});

test('cars that change lanes signal first, end up in the middle of theirs, and never drive into the player or each other', () => {
  let hops = 0;

  for (let seed = 1; seed <= 6; seed += 1) {
    const drive = createDrive(source(seed));
    const run = new Run(drive);
    run.roam();
    drive.traffic = { ...LEGS[2].traffic, hop: 0.7 };
    const was = new Map();

    for (let frame = 0; frame < 60 * 60; frame += 1) {
      const events = run.go(FRAME, IDLE);
      assert.equal(events.filter(({ type }) => type === 'bump').length, 0, `seed ${seed}: nobody who only cruises is hit`);

      for (const car of drive.cars) {
        // One left behind comes back far ahead, in any lane.
        const seen = was.get(car.id);
        const before = seen && Math.abs(seen.z - car.z) < 5 ? seen : undefined;

        if (before && before.lane !== car.lane) {
          hops += 1;
          assert.equal(car.lane - before.lane, car.signal);
          assert.ok(before.signaled >= 1.2, 'long enough to be seen');
        }

        assert.ok(car.lane >= 0 && car.lane < ROAD.lanes);
        assert.ok(Math.abs(car.x - laneX(car.lane)) <= ROAD.laneWidth + 1e-9);
        was.set(car.id, { lane: car.lane, z: car.z, signaled: car.signal === 0 ? 0 : (before?.signaled ?? 0) + FRAME });
      }

      const [one, other] = drive.cars.flatMap((car, at) => drive.cars.slice(at + 1).filter((next) => Math.abs(next.z - car.z) < 4 && Math.abs(next.x - car.x) < 1.5).map((next) => [car, next]))[0] ?? [];
      assert.equal(one, undefined, `seed ${seed}, frame ${frame}: ${one?.id} is in ${other?.id}`);
    }
  }

  assert.ok(hops > 60, `${hops} lane changes`);
});
