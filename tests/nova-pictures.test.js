import test from 'node:test';
import assert from 'node:assert/strict';

import { FIGURES } from '../src/adapters/canvas/nova-fleet.js';
import { skyOf } from '../src/adapters/canvas/nova-sky.js';
import { BLAST_CELL, BLAST_COLUMNS, BLAST_FRAMES } from '../src/adapters/model/blast.js';
import { DEEP_HEIGHT, DEEP_WIDTH } from '../src/adapters/model/deep-space.js';
import { FLEET, fleetMesh } from '../src/adapters/model/fleet.js';
import { develop } from '../src/adapters/model/worker.js';
import { NOVA_SECTORS } from '../src/sectors.js';
import { edgeAlpha, studio, survey } from './support/pictures.js';

// The pictures of the Nova game: solid models of everything that flies in it, each sector's sky
// and the fireballs, all worked out by the worker a pixel at a time.

const SKIES = NOVA_SECTORS.map((_, sector) => skyOf(sector));
const { light } = SKIES[0].world;
const rgb = (text) => text.split(',').map(Number);
const picture = ({ model, paint, glow }, changes = {}) => {
  const { raise, yaw, span } = FLEET[model];
  return develop({ what: 'figure', kind: model, kit: 0, livery: { paint: rgb(paint), glow: rgb(glow), decal: 'none', span }, light, pose: { raise, yaw, roll: 0 }, scale: 1, ...changes });
};
const whitest = ({ data }) => {
  let most = 0;
  for (let at = 0; at < data.length; at += 4) if (data[at + 3] > 200) most = Math.max(most, Math.min(data[at], data[at + 1], data[at + 2]));
  return most;
};

test('everything that flies is a whole solid, pictured in full, and never the white kept for the ball', () => {
  for (const [name, figure] of Object.entries(FIGURES)) {
    const mesh = fleetMesh(figure.model, 0);
    const shot = picture(figure);
    const { share } = survey(shot);

    assert.ok(mesh.positions.length > 150 && mesh.positions.every(Number.isFinite), name);
    assert.ok(share > 0.1 && share < 0.98, `${name} fills ${share} of its picture`);
    assert.ok(edgeAlpha(shot) < 60, `${name} is not cut off`);
    assert.ok(whitest(shot) <= 250, name);
  }
});

test('the ship shows what it carries: more cannons, and missiles under its wings', () => {
  const parts = (kit) => fleetMesh('ship', kit).positions.length;

  assert.ok(parts(0) < parts(1) && parts(1) < parts(3));
  assert.ok(parts(4) > parts(0));
});

test('a rock comes in several shapes, the same every time', () => {
  const corners = (kind) => [...fleetMesh(kind, 0).positions.slice(0, 60)].map((value) => value.toFixed(3)).join();

  assert.equal(corners('rock'), corners('rock'));
  assert.equal(new Set(['rock', 'boulder', 'stone'].map(corners)).size, 3);
});

test('every sector has its own sky, painted to the edges, darker than what is in it, and nowhere as white as the ball', () => {
  const seen = new Set();

  for (const { kind } of SKIES) {
    const sky = develop({ what: 'deep', kind, scale: 0.12 });
    const { share, mean } = survey(sky);

    assert.deepEqual([sky.width, sky.height], [Math.round(DEEP_WIDTH * 0.12), Math.round(DEEP_HEIGHT * 0.12)]);
    assert.ok(share > 0.99, `${kind} covers its picture`);
    assert.ok(Math.max(...mean) < 110, `${kind} is dark enough to see a shot against: ${mean.map(Math.round)}`);
    assert.ok(whitest(sky) <= 250, kind);
    seen.add(mean.map(Math.round).join());
  }

  assert.equal(seen.size, SKIES.length, 'no two alike');
});

test('a fireball is a sheet of frames: it swells, burns and is gone', () => {
  const sheet = develop({ what: 'blast', seed: 1, scale: 0.5 });
  const cell = Math.round(BLAST_CELL * 0.5);
  const lit = (frame) => {
    let sum = 0;
    const [left, top] = [(frame % BLAST_COLUMNS) * cell, Math.floor(frame / BLAST_COLUMNS) * cell];
    for (let y = top; y < top + cell; y += 1) for (let x = left; x < left + cell; x += 1) sum += sheet.data[(y * sheet.width + x) * 4 + 3];
    return sum / (cell * cell);
  };

  assert.equal(sheet.width, cell * BLAST_COLUMNS);
  assert.equal(sheet.height, cell * Math.ceil(BLAST_FRAMES / BLAST_COLUMNS));
  assert.ok(lit(7) > lit(0) && lit(7) > lit(BLAST_FRAMES - 1) * 2);
  assert.ok(whitest(sheet) <= 250);
  assert.notDeepEqual([...sheet.data], [...develop({ what: 'blast', seed: 4, scale: 0.5 }).data], 'and no two need look the same');
});

test('the studio has a figure pictured from every side it turns to, and a rock round and round', () => {
  const { made, worker, develops } = studio();
  const sky = SKIES[0].world;
  const { model: kind, paint, glow } = FIGURES.rock;

  assert.equal(made.figure({ kind, paint, glow }, sky, 1, 1), null);
  const [order] = worker.orders;
  assert.deepEqual([order.what, order.kind, order.kit], ['figure', kind, 0]);
  develops(40);
  assert.ok(Math.abs(made.figure({ kind, paint, glow }, sky, 1, 1).roll - 1) < 0.25);

  const ship = FIGURES.ship;
  made.figure({ kind: ship.model, paint: ship.paint, glow: ship.glow, kit: 2 }, sky, 1);
  assert.ok(worker.orders.some((sent) => sent.kind === 'ship' && sent.kit === 2 && sent.pose.roll === 0));

  const none = studio({ fails: true });
  assert.equal(none.made.figure({ kind, paint, glow }, sky, 1), null);
});
