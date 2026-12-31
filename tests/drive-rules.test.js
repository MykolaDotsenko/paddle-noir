import test from 'node:test';
import assert from 'node:assert/strict';

import { advance, createDrive, laneX, PACE, ROAD, SIZES } from '../drive/rules.js';
import { nextRandom } from '../src/domain/random.js';

const FRAME = 1 / 60;

function source(seed) {
  let at = seed;
  return () => {
    const next = nextRandom(at);
    at = next.seed;
    return next.value;
  };
}

/** A drive with only the cars given, each as `{ lane, ahead, speed }`. */
function street(cars, lane = 1) {
  const drive = createDrive(source(1));
  Object.assign(drive, { lane, x: laneX(lane), speed: PACE.cruise });
  drive.cars = cars.map(({ lane: at, ahead, speed, kind = 'car' }, id) => ({ id, kind, paint: 0, lane: at, x: laneX(at), z: ahead, speed, pace: speed, passed: false, signal: 0, wait: 0, brink: Infinity }));
  return drive;
}

/** Drives on for a while; the lane changes only with the first frame. */
function go(drive, seconds, { throttle = 0, shift = 0 } = {}) {
  const events = [];

  for (let at = 0; at < seconds * 60; at += 1) {
    events.push(...advance(drive, FRAME, { throttle, shift: at === 0 ? shift : 0 }));
  }

  return events;
}

test('the car keeps its lane and its pace when nothing is asked of it', () => {
  const drive = street([]);
  go(drive, 5);
  assert.equal(drive.lane, 1);
  assert.equal(drive.x, laneX(1));
  assert.ok(Math.abs(drive.speed - PACE.cruise) < 0.01);
});

test('it goes over one lane at a time, settles in the middle of it, and never leaves the road', () => {
  const drive = street([]);
  go(drive, 1.5, { shift: 1 });
  assert.equal(drive.lane, 2);
  assert.ok(Math.abs(drive.x - laneX(2)) < 0.05);
  go(drive, 1.5, { shift: 1 });
  assert.equal(drive.lane, ROAD.lanes - 1);
  assert.ok(drive.x < laneX(2) + 0.05);
});

test('the throttle takes it to the top speed and the brake to a stop', () => {
  const drive = street([]);
  go(drive, 6, { throttle: 1 });
  assert.equal(drive.speed, PACE.top);
  go(drive, 4, { throttle: -1 });
  assert.equal(drive.speed, 0);
});

test('left to itself it follows a slower car without touching it', () => {
  const drive = street([{ lane: 1, ahead: 60, speed: 12 }]);
  assert.deepEqual(go(drive, 20), []);
  assert.ok(Math.abs(drive.speed - 12) < 0.5, `follows at ${drive.speed}`);
  assert.ok(drive.cars[0].z - drive.distance > SIZES.car.long);
});

test('going round a slower car counts once, and makes a streak', () => {
  const drive = street([{ lane: 1, ahead: 40, speed: 12 }, { lane: 1, ahead: 70, speed: 12 }]);
  const events = go(drive, 8, { shift: 1 });
  assert.deepEqual(events.map(({ type }) => type), ['overtake', 'overtake']);
  assert.equal(drive.overtaken, 2);
  assert.equal(drive.streak, 2);
});

test('driving into the back of a car is one bump: it costs the speed and the streak', () => {
  const drive = street([{ lane: 1, ahead: 25, speed: 12 }]);
  drive.streak = 3;
  const events = go(drive, 3, { throttle: 1 });
  assert.equal(events[0].type, 'bump');
  assert.equal(events[0].side, false);
  assert.equal(drive.streak, 0);
  assert.ok(drive.cars[0].z - drive.distance >= SIZES.car.long - 1e-6, 'it stays behind');
});

test('turning into a car beside it pushes it back to a free lane', () => {
  const drive = street([{ lane: 0, ahead: 0, speed: PACE.cruise }]);
  const events = go(drive, 1, { shift: -1 });
  assert.equal(events[0].type, 'bump');
  assert.equal(events[0].side, true);
  assert.equal(drive.lane, 1);
});

test('a second change of lane begun too soon does not send it back into the car it hit', () => {
  const drive = street([{ lane: 1, ahead: 0, speed: PACE.cruise }], 2);
  advance(drive, FRAME, { throttle: 0, shift: -1 });
  advance(drive, FRAME, { throttle: 0, shift: -1 });
  assert.equal(drive.lane, 0);
  assert.equal(go(drive, 1)[0].type, 'bump');
  assert.equal(drive.lane, 2);
});

test('three abreast make way', () => {
  const drive = street([0, 1, 2].map((lane) => ({ lane, ahead: 40, speed: 12 })));
  go(drive, 6);
  const [left, , right] = drive.cars;
  assert.ok(left.z - right.z > 14);
});

test('a slow frame ends about where many quick ones do', () => {
  const [slow, quick] = [createDrive(source(5)), createDrive(source(5))];
  for (let at = 0; at < 60; at += 1) advance(slow, 0.1, { throttle: 0, shift: 0 });
  for (let at = 0; at < 360; at += 1) advance(quick, FRAME, { throttle: 0, shift: 0 });
  assert.ok(Math.abs(slow.distance - quick.distance) < 0.01);
});

test('minutes of traffic: always cars ahead, none inside another, and always a way through', () => {
  for (let seed = 1; seed <= 6; seed += 1) {
    const drive = createDrive(source(seed));

    for (let at = 0; at < 60 * 60; at += 1) {
      // A plain driver: out of the lane when it closes up, into whichever is freest.
      const free = (lane) => Math.min(200, ...drive.cars.filter((car) => car.lane === lane && car.z > drive.distance - 9).map((car) => car.z - drive.distance));
      const settled = Math.abs(drive.x - laneX(drive.lane)) < 0.3;
      const best = [drive.lane - 1, drive.lane + 1].filter((lane) => lane >= 0 && lane < ROAD.lanes).sort((a, b) => free(b) - free(a))[0];
      const shift = settled && free(drive.lane) < 45 && free(best) > Math.max(12, free(drive.lane) + 6) ? best - drive.lane : 0;
      advance(drive, FRAME, { throttle: 0, shift });
    }

    assert.ok(drive.cars.some((car) => car.z > drive.distance));
    assert.ok(drive.overtaken >= 5, `seed ${seed}: ${drive.overtaken} overtaken in a minute`);

    for (const one of drive.cars) {
      for (const other of drive.cars) {
        assert.ok(one === other || one.lane !== other.lane || Math.abs(one.z - other.z) > (SIZES[one.kind].long + SIZES[other.kind].long) / 2 - 0.05);
      }
    }
  }
});
