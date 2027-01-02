import test from 'node:test';
import assert from 'node:assert/strict';

import { requireElement } from '../src/adapters/require-element.js';

test('what the page has to have is found, and what is missing or of another kind is named', () => {
  class Board {}
  const board = new Board();
  const page = { querySelector: (selector) => ({ '.board': board, '.other': {} })[selector] ?? null };
  assert.equal(requireElement(page, '.board', Board), board);
  assert.throws(() => requireElement(page, '.none', Board), /\.none is missing/);
  assert.throws(() => requireElement(page, '.other', Board), /\.other is missing/);
});
