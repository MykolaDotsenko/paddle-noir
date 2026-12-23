import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';

import { playReference, SCENARIOS } from './support/reference-matches.js';

// Classic play must not change under new features: every step of these recorded bot matches
// must come out exactly as it did when the fixture was recorded. A change that is meant to
// alter classic play re-records the fixture with `npm run reference:record` and says why.

const fixtures = JSON.parse(await readFile(new URL('./fixtures/reference-matches.json', import.meta.url), 'utf8'));

for (const scenario of SCENARIOS) {
  test(`the ${scenario.name} reference match plays out exactly as recorded`, () => {
    const recorded = fixtures[scenario.name];
    assert.ok(recorded, `no fixture for ${scenario.name}; run npm run reference:record`);

    const { digest, summary } = playReference(scenario);

    assert.deepEqual(summary, recorded.summary, `${scenario.name}: the match went differently`);
    assert.equal(digest, recorded.digest, `${scenario.name}: the same summary, but some step differs`);
  });
}

test('the reference matches cover real play: points, hits and long rallies', () => {
  for (const scenario of SCENARIOS) {
    const { summary } = fixtures[scenario.name];

    if (scenario.name === 'nova') {
      // Nobody scores points in space: it is real play if enemies go down and a sector is cleared.
      assert.ok(summary.events['enemy-down'] >= 100 && summary.events['sector-clear'] >= 1, 'enemies go down and a sector is cleared');
      assert.ok(summary.events['enemy-fire'] >= 10 && summary.events['super-fire'] >= 1, 'enemies fire and supers go off');
      continue;
    }

    if (scenario.name === 'warp') {
      // Nobody scores points in a race either: it is real play if races are flown to the line
      // and the field races, through rings, round hazards and past each other.
      assert.ok(summary.events['race-finish'] >= 2 && summary.events.ring >= 30, 'races are finished, through rings');
      assert.ok(summary.events.overtake >= 10 && summary.events.crash >= 10 && summary.events['super-fire'] >= 1, 'the field races, crashes and supers go off');
      continue;
    }

    if (scenario.name === 'abyss') {
      assert.ok(summary.kills >= 500 && summary.floor >= 1, 'hordes go down, and so does the hero');
      assert.ok(summary.events.card >= 10 && summary.events['friend-join'] >= 1 && summary.events['hero-hit'] >= 10, 'they grow, make friends and are hurt');
      continue;
    }

    assert.ok(summary.hits.player + summary.hits.opponent >= 15, `${scenario.name} has hits`);
    assert.ok(summary.longestRally >= 4, `${scenario.name} has rallies`);

    if (scenario.name === 'bricks') {
      // A wall is not played for points against anyone: it is real play if walls come down.
      assert.ok(summary.events['brick-break'] >= 60 && summary.events['level-clear'] >= 1, 'bricks break and a wall comes down');
      assert.ok(summary.events['drop'] >= 1 && summary.events['blast'] >= 1, 'bonuses are caught and bombs go off');
    } else {
      assert.ok(summary.score.player + summary.score.opponent >= 1, `${scenario.name} has points`);
    }
  }
});
