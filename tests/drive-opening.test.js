import assert from 'node:assert/strict';
import test from 'node:test';

import { HELD, lower, Opening } from '../drive/opening.js';

function shelf() {
  const kept = new Map();
  const store = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  return { kept, visit: () => new Opening(() => store) };
}

test('the street opens with its best stage, or the one in the address', () => {
  const { visit } = shelf();
  assert.equal(visit().begin(null), 6);

  for (const stage of [0, 2, 6]) {
    assert.equal(visit().begin(String(stage)), stage);
  }

  for (const odd of ['', ' ', '7', '-1', '1.5', 'best']) {
    assert.equal(visit().begin(odd), 6, odd);
  }
});

test('a stage that took the page down is not tried again, down to stage 0', () => {
  const { visit } = shelf();
  const seen = [];

  for (let at = 0; at < 5; at += 1) {
    const opening = visit();
    const stage = opening.begin(null);
    seen.push(stage);
    opening.try(stage);
  }

  assert.deepEqual(seen, [6, 3, 1, 0, 0]);
  assert.deepEqual([6, 3, 1, 0].map(lower), [3, 1, 0, 0]);
});

test('nor is it when the page had written it in the address', () => {
  const { visit } = shelf();
  visit().try(6);
  assert.equal(visit().begin('6'), 3);
  assert.equal(visit().begin('6'), 6, 'the next time it is the player who asks');
});

test('leaving early says nothing against a stage', () => {
  const { visit, kept } = shelf();
  const opening = visit();
  opening.try(opening.begin(null));
  opening.leave();
  assert.equal(kept.size, 0);
  assert.equal(visit().begin(null), 6);
});

test('a stage that holds after all is opened with again', () => {
  const { visit } = shelf();
  visit().try(6);
  const opening = visit();
  assert.equal(opening.begin(null), 3);
  opening.try(5);
  opening.drive(3, HELD * 2);
  opening.drive(5, HELD / 2);
  assert.equal(opening.trying, 5, 'not driven through for long enough');
  opening.drive(5, HELD / 2);
  opening.drive(5, HELD);
  assert.equal(opening.trying, null);
  assert.equal(visit().begin(null), 5);
});

test('it opens where the browser refuses to keep anything', () => {
  const opening = new Opening(() => {
    throw new Error('refused');
  });
  assert.equal(opening.begin(null), 6);
  opening.try(6);
  opening.drive(6, HELD);
  assert.equal(opening.trying, null);
});
