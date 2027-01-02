import test from 'node:test';
import assert from 'node:assert/strict';

import { BRINK, createDrive, EASY, laneX, PACE, ROAD } from '../drive/rules.js';
import { CHAIN, CLOCK, DARED, LEG, legAt, LEGS, Run, START, NITRO, worth } from '../drive/run.js';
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

  drive.items = [];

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

/** What has happened, but for the bends that came in sight. */
const types = (events) => events.map(({ type }) => type).filter((type) => type !== 'bend');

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
  assert.ok(given[0] > given.at(-1) && given.at(-1) >= 8);
});

test('the last seconds tick; then the run is over and the car drives itself', () => {
  const { run, drive } = setUp();
  run.points = 700;
  run.clock = 6;
  const events = go(run, 6.2, { throttle: 1, shift: 0 }).filter(({ type }) => type !== 'bend');
  assert.deepEqual(events, [...[5, 4, 3, 2, 1].map((left) => ({ type: 'tick', left })), { type: 'over', record: true, won: false }]);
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
  assert.deepEqual(go(run, 0.1).find(({ type }) => type === 'over'), { type: 'over', record: false, won: false });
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

const lying = (drive, kind, ahead, lane = drive.lane) => drive.items.push({ kind, lane, z: drive.distance + ahead });

test('what lies on the road is taken by driving over it: nitro, a shield, seconds', () => {
  const { run, drive } = setUp();
  run.nitro = 0;
  lying(drive, 'nitro', 10);
  lying(drive, 'shield', 20);
  lying(drive, 'time', 30);
  lying(drive, 'time', 15, 0);
  const events = go(run, 1, { throttle: 1, shift: 0 });
  assert.deepEqual(events.filter(({ type }) => type === 'take').map(({ kind }) => kind), ['nitro', 'shield', 'time']);
  assert.ok(Math.abs(run.nitro - NITRO.can) < 1e-9 && drive.shield);
  assert.ok(Math.abs(run.clock - START - CLOCK + 1) < 0.1);
  assert.equal(drive.items.length, 0, 'what is behind is gone too');
});

test('a jump flies over the traffic, and tells how many it went over', () => {
  const { run, drive } = setUp([{ lane: 1, ahead: 22 }, { lane: 1, ahead: 34, speed: 13 }]);
  lying(drive, 'jump', 4);
  let highest = 0;
  const events = [];

  for (let frame = 0; frame < 240 && (frame < 5 || drive.up > 0); frame += 1) {
    events.push(...run.go(FRAME, { throttle: 1, shift: 0 }));
    highest = Math.max(highest, drive.up);
  }

  assert.ok(highest > 2.4 && highest < 4, `${highest} m`);
  assert.deepEqual(types(events).filter((type) => type !== 'filled').slice(0, 2), ['jump', 'overtake']);
  assert.ok(events.find(({ type }) => type === 'overtake').leapt);
  assert.ok(events.find(({ type }) => type === 'land').over >= 1);
  assert.ok(!types(events).includes('bump'));
  assert.deepEqual([drive.up, drive.rise, drive.leapt], [0, 0, 0]);
});

test('coming down on a roof throws the car up again', () => {
  const { run, drive } = setUp([{ lane: 1, ahead: 2, speed: PACE.top }]);
  Object.assign(drive, { up: 1.6, rise: -4 });
  const events = go(run, 0.3, { throttle: 1, shift: 0 });
  assert.deepEqual(types(events), ['bounce']);
  assert.ok(drive.up > 1.5);
  assert.ok(run.points >= 300);
});

test('a shield takes one bump, and the car is knocked away', () => {
  const { run, drive } = setUp([{ lane: 1, ahead: 12 }]);
  drive.shield = true;
  drive.streak = 3;
  const events = go(run, 0.6, { throttle: 1, shift: 0 });
  assert.deepEqual(events, [{ type: 'smash', id: 0, nitro: false }]);
  assert.deepEqual([drive.shield, drive.streak, drive.shaken], [false, 4, 0]);
  assert.ok(drive.speed > PACE.top - 1);
  const [car] = drive.cars;
  assert.ok(car.flung.up > 0.5 && Math.abs(car.flung.roll) > 1);
  go(run, 6, { throttle: 1, shift: 0 });
  assert.equal(car.flung.up, 0);
  assert.ok(Math.abs(car.x) <= 8.6 && Math.abs(Math.sin(car.flung.roll / 2)) < 0.01, 'on its wheels again');
  assert.ok(!drive.cars.includes(car) && drive.cars[0].id === 0, 'and another comes in its place');
});

test('full nitro clears the way for as long as it burns, some of it does not', () => {
  for (const [nitro, told] of [[1, 'smash'], [0.6, 'bump']]) {
    const { run } = setUp([{ lane: 1, ahead: 20 }]);
    run.nitro = nitro;
    const events = go(run, 1.2, { throttle: 1, shift: 0 }, { fire: true });
    assert.deepEqual([events[0].type, events[0].full], ['nitro', nitro === 1]);
    assert.ok(types(events).includes(told));
    go(run, NITRO.over, { throttle: 1, shift: 0 });
    assert.equal(run.drive.smashing, false);
  }
});

test('after a bump the car does not run into the same one again by itself, until the driver asks for it', () => {
  const bumps = (events) => types(events).filter((type) => type === 'bump').length;
  const { run, drive } = setUp([{ lane: 1, ahead: 12 }]);
  const flatOut = { throttle: 1, shift: 0 };
  assert.equal(bumps(go(run, 12, flatOut)), 1, 'however long the throttle holds itself');
  assert.ok(drive.cars[0].z - drive.distance < 40, 'it stays behind the car');
  go(run, 0.1, { throttle: 0, shift: 0 });
  assert.equal(bumps(go(run, 4, flatOut)), 1, 'who lets go and presses again, means it');

  const other = setUp([{ lane: 1, ahead: 12 }]);
  go(other.run, 3, flatOut);
  go(other.run, FRAME, { throttle: 1, shift: -1 });
  assert.equal(bumps(go(other.run, 3, flatOut)), 0);
  assert.ok(other.drive.speed > PACE.top - 1, 'a change of lane sets it free');
});

test('a shield and the overdrive guard the sides as well, not the back alone', () => {
  for (const guard of [{ shield: true }, { smashing: true, nitro: 3 }]) {
    const { run, drive } = setUp([{ lane: 1, ahead: -3, speed: PACE.top }]);
    Object.assign(drive, { x: 1.8, speed: PACE.top }, guard);
    const events = go(run, FRAME, { throttle: 1, shift: 0 });
    assert.deepEqual(types(events), ['smash']);
    assert.deepEqual([drive.shaken, drive.shield], [0, false]);
    assert.ok(drive.speed > PACE.top - 1);
  }
});

test('one that comes up from behind does not use up the shield', () => {
  const { run, drive } = setUp([{ lane: 1, ahead: -4.4, speed: PACE.top }]);
  Object.assign(drive, { shield: true, speed: PACE.top });
  assert.deepEqual(types(go(run, FRAME, { throttle: 1, shift: 0 })), []);
  assert.equal(drive.shield, true);
});

test('every leg has all of it on the road, never two in a row in one lane, and none once the run is over', () => {
  for (let seed = 1; seed < 20; seed += 1) {
    const drive = createDrive(source(seed));
    const run = new Run(drive);
    run.start();
    const things = drive.items.filter(({ kind }) => kind !== 'token');
    const tokens = drive.items.filter(({ kind }) => kind === 'token');
    assert.equal(things.length, 12, 'this leg and the next');
    assert.ok(tokens.length >= 16 && tokens.every((one) => things.every(({ lane, z }) => lane !== one.lane || Math.abs(z - one.z) >= 7)));

    for (const leg of [things.slice(0, 6), things.slice(6)]) {
      assert.deepEqual(leg.map(({ kind }) => kind).sort(), ['jump', 'jump', 'nitro', 'nitro', 'shield', 'time']);
      assert.ok(leg.every(({ lane, z }, at) => at === 0 || (lane !== leg[at - 1].lane && z > leg[at - 1].z + 50)));
    }

    assert.ok(drive.items[0].z > drive.distance + 30);
    run.roam();
    assert.deepEqual(drive.items, []);
  }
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
  assert.ok(late.run.points > early.run.points && late.run.nitro > early.run.nitro);
});

test('two cars passed at once, one on each side, are a needle threaded', () => {
  const both = setUp([{ lane: 0, ahead: 10 }, { lane: 2, ahead: 14 }]);
  assert.deepEqual(types(go(both.run, 1, { throttle: 1, shift: 0 })), ['overtake', 'overtake', 'thread']);
  const apart = setUp([{ lane: 0, ahead: 10 }, { lane: 2, ahead: 40 }]);
  assert.deepEqual(types(go(apart.run, 2, { throttle: 1, shift: 0 })), ['overtake', 'overtake']);
});

test('the nitro needs some of its fill, goes past the top speed, and burns out', () => {
  const { run, drive } = setUp();
  run.nitro = NITRO.least - 0.01;
  assert.deepEqual(run.go(FRAME, { ...IDLE, fire: true }), []);
  run.nitro = 1;
  assert.deepEqual(types(run.go(FRAME, { ...IDLE, fire: true })), ['nitro']);
  assert.equal(run.nitro, 0);
  go(run, 2);
  assert.equal(drive.speed, PACE.nitro);
  run.nitro = 1;
  assert.deepEqual(run.go(FRAME, { ...IDLE, fire: true }), [], 'one at a time');
  go(run, NITRO.seconds + 3);
  assert.equal(drive.nitro, 0);
  assert.ok(drive.speed < PACE.top);
});

test('a bump puts the nitro out and takes some of its fill', () => {
  const { run, drive } = setUp([{ lane: 1, ahead: 12 }]);
  run.nitro = 0.5;
  drive.nitro = 3;
  assert.ok(types(go(run, 1, { throttle: 1, shift: 0 })).includes('bump'));
  assert.equal(drive.nitro, 0);
  assert.ok(run.nitro < 0.5);
  assert.equal(run.bumped, true);
});

test('it is told once that the nitro can be fired, and once that it is full', () => {
  const { run } = setUp();
  run.nitro = NITRO.least - 0.05;
  const events = [];
  run.fill(0.1, events);
  run.fill(0.1, events);
  run.fill(1, events);
  assert.deepEqual(events, [{ type: 'filled', full: false }, { type: 'filled', full: true }]);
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
