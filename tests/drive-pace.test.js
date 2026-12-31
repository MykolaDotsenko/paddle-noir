import test from 'node:test';
import assert from 'node:assert/strict';

import { EASES, FAST, Pace, SLOW } from '../drive/pace.js';

const LAST = EASES.length - 1;

/** Drives for so many seconds. @returns the levels it went through */
function run(pace, seconds, took) {
  const seen = [];
  for (let clock = 0; clock < seconds * 1000;) {
    const frame = typeof took === 'function' ? took(EASES[pace.level], pace.level) : took;
    clock += frame;
    const eased = pace.tell(frame);
    if (eased) seen.push(EASES.indexOf(eased));
  }
  return seen;
}

test('the picture is made smaller past 25 ms, and brought back below 17', () => {
  assert.deepEqual([SLOW, FAST], [25, 17]);
  assert.ok(EASES.every(({ sharp }, at) => at === 0 || sharp <= EASES[at - 1].sharp));
  assert.deepEqual(EASES.map(({ spare }) => spare), [false, false, false, false, false, true], 'the extras go only when size alone is not enough');
});

test('a fast device gives up nothing, nor does one in between, and a pause is no slow frame', () => {
  for (const took of [8.3, 16.7, 20, 24.5]) assert.deepEqual(run(new Pace(), 20, took), []);
  const pace = new Pace();
  run(pace, 3, 16.7);
  assert.equal(pace.tell(60_000), null);
  assert.deepEqual(run(pace, 3, 16.7), []);
});

test('one hitch now and then is not a slow device', () => {
  let frame = 0;
  assert.deepEqual(run(new Pace(), 30, () => ((frame += 1) % 40 === 0 ? 300 : 16.7)), []);
});

test('it goes down until the frames are short enough, within seconds, and stays there', () => {
  // So long that most of it goes by the number of pixels.
  const device = ({ sharp }) => 4 + 36 * sharp ** 2;
  const pace = new Pace();
  assert.deepEqual(run(pace, 4, device), [1, 2]);
  assert.ok(device(EASES[2]) < SLOW && device(EASES[2]) > FAST);
  assert.deepEqual(run(pace, 60, device), []);
  const heavy = new Pace();
  assert.deepEqual(run(heavy, 5, ({ sharp }) => 5 + 75 * sharp ** 2), [2, 3, 4], 'two steps at once where it is twice too slow');
});

test('when the street gets lighter the size comes back, one step at a time', () => {
  const pace = new Pace();
  run(pace, 5, ({ sharp }) => 5 + 60 * sharp ** 2);
  assert.ok(pace.level >= 3);
  const from = pace.level;
  assert.deepEqual(run(pace, 60, 12), Array.from({ length: from }, (_, at) => from - 1 - at));
});

test('a size that proves too large each time is tried less and less often', () => {
  // As a screen of 60 frames a second does it: a frame is either in time or takes two turns.
  const device = (_, level) => (level === 0 ? 33.3 : 16.7);
  const pace = new Pace();
  const changes = [60, 60, 120, 240].map((seconds) => run(pace, seconds, device).length);
  assert.ok(changes[0] >= 3 && changes[0] <= 8, `${changes}`);
  assert.ok(changes[3] <= 4, `${changes}`);
});

test('where a smaller picture does not help it is brought back, until the street is much heavier', () => {
  // Such as a phone that saves its battery by drawing 30 frames a second, whatever they cost.
  const pace = new Pace();
  assert.deepEqual(run(pace, 20, 33.3), [1, 2, 3, 4, 5, 0]);
  assert.deepEqual(run(pace, 120, 33.3), []);
  assert.deepEqual(run(pace, 2, 50).slice(0, 1), [1]);
});

test('a device that crawls gives up all at once, and starts over at another stage', () => {
  const pace = new Pace();
  assert.deepEqual(run(pace, 5, 700), [LAST]);
  pace.reset();
  assert.equal(pace.level, 0);
  assert.deepEqual(run(pace, 5, 700), [LAST]);
  // The shaders of a stage take a while to be made, which says nothing of what comes after.
  const quick = new Pace();
  assert.deepEqual([900, 400, 300, 200].map((took) => quick.tell(took)), [null, null, null, null]);
  assert.deepEqual(run(quick, 10, 16.7), []);
});
