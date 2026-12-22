import test from 'node:test';
import assert from 'node:assert/strict';

import { drawWorldArchitecture } from '../src/adapters/canvas/warp-materials.js';
import { LOOKS } from '../src/adapters/canvas/warp-scenery.js';
import { callsNamed, createRecordingContext } from './support/fake-canvas.js';

const frame = (look, overrides = {}) => ({
  ctx: createRecordingContext(),
  look,
  config: { width: 500, height: 800 },
  view: { heading: 0.2, vanish: { x: 260, y: 272 } },
  race: { z: 680 },
  now: 1500,
  still: false,
  ...overrides,
});
test('world architecture adds coherent landmark silhouettes to every course', () => {
  const signatures = new Set();
  for (const look of Object.values(LOOKS)) {
    const scene = frame(look);
    drawWorldArchitecture(scene);
    const ctx = scene.ctx;
    assert.ok(ctx.calls.length >= 25, look.skyline);
    assert.ok(ctx.calls.length < 500, look.skyline + ' budgeted upper bound');
    assert.equal(callsNamed(ctx, 'save').length, callsNamed(ctx, 'restore').length);
    assert.equal(callsNamed(ctx, 'clip').length, 1);
    signatures.add(JSON.stringify(ctx.calls));
    for (const item of ctx.calls) {
      if (['moveTo', 'lineTo', 'fillRect', 'strokeRect', 'ellipse', 'arc'].includes(item.name)) {
        assert.ok(item.args.every((number) => Number.isFinite(number)), look.skyline + ' has finite geometry');
      }
    }
  }
  assert.equal(signatures.size, 5);
});

test('scenery is deterministic, follows road parallax and honors reduced motion', () => {
  for (const look of Object.values(LOOKS)) {
    const render = (overrides) => {
      const scene = frame(look, overrides);
      drawWorldArchitecture(scene);
      return JSON.stringify(scene.ctx.calls);
    };
    assert.equal(render({ still: true, now: 100 }), render({ still: true, now: 2000 }), look.skyline);
    assert.notEqual(render({ race: { z: 100 } }), render({ race: { z: 900 } }), look.skyline);
    assert.notEqual(render({ view: { heading: -0.3, vanish: { x: 290, y: 255 } } }), render({}), look.skyline);
  }
});
