import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';

import { lightHeads, storming } from '../drive/air-light.js';
import { Chevrons, chevronsAt } from '../drive/chevrons.js';
import { bendsBetween, offAt, ROUND, TRACE, trace, turnAt } from '../drive/course.js';
import { Hud } from '../drive/hud.js';
import { advance, createDrive, laneX, PACE } from '../drive/rules.js';
import { LEG, LEGS, NITRO, Run } from '../drive/run.js';
import { SLEW, slideOn, TIERS, yawOf } from '../drive/slide.js';
import { HEAT, Sparks } from '../drive/sparks.js';
import { CHAPTERS } from '../drive/story.js';

const FRAME = 1 / 60;
const spots = () => Array.from({ length: TRACE.count }, () => ({ x: 0, y: 0 }));
/** In the middle of the first bend to the right, nobody else about. */
const [FIRST] = bendsBetween(0, 400);

function inBend({ at = FIRST.from + 20, lane = 2 } = {}) {
  const drive = createDrive(() => 0.4);
  return Object.assign(drive, { cars: [], distance: at, speed: 30, lane, x: laneX(lane) });
}

function hold(drive, seconds, lean, more = {}) {
  const events = [];

  for (let now = 0; now < seconds - 1e-9; now += FRAME) {
    events.push(...advance(drive, FRAME, { throttle: 0.5, shift: 0, lean, ...more }));
  }
  return events;
}

test('the street bends now one way, now the other, and is straight in between', () => {
  const bends = bendsBetween(0, ROUND * 2);
  assert.ok(bends.length > 20);
  bends.forEach((bend, at) => {
    assert.ok(at === 0 || bend.from >= bends[at - 1].to, 'one after another');
    assert.equal(Math.sign(turnAt((bend.from + bend.to) / 2)), bend.way);
    assert.ok(Math.abs(turnAt(bend.from)) < 1e-9 && Math.abs(turnAt(bend.to)) < 1e-9);
    // A car that slides must be able to see where to, and a finger to hold for long enough.
    assert.ok(1 / bend.tight > 180 && bend.to - bend.from > 100, `${bend.from}`);
  });
  assert.equal(turnAt(20), 0);
  // The second round is the first one mirrored: the street comes back to where it was headed.
  assert.ok(Math.abs(turnAt(FIRST.from + 70) + turnAt(ROUND + FIRST.from + 70)) < 1e-12);

  for (let from = 0; from < ROUND * 2; from += 50) {
    assert.ok(bendsBetween(from, from + LEG).length >= 2, 'no leg without one');
  }
});

test('how the street lies ahead follows from how it turns, without a kink', () => {
  const places = spots();
  trace(20, places);
  assert.deepEqual(places.slice(0, 8).map(({ x }) => Math.round(x * 1e6)), Array(8).fill(0), 'straight ahead');
  const from = FIRST.from + 30;
  trace(from, places);
  // The same by small steps.
  let [off, steep] = [0, 0];

  for (let ahead = 0; ahead < 240; ahead += 0.5) {
    assert.ok(Math.abs(offAt(places, ahead) - off) < 0.03, `${offAt(places, ahead)} for ${off} at ${ahead}`);
    const turn = turnAt(from + ahead + 0.25);
    off += steep * 0.5 + turn * 0.125;
    steep += turn * 0.5;
  }

  assert.ok(off > 20, 'well to the right by now');
  assert.ok(Math.abs(offAt(places, 0)) < 1e-9 && Math.abs(offAt(places, -20)) < 2, 'and the car is where it was');

  // A frame later it lies nearly the same: nothing jumps.
  const later = spots();
  trace(from + 0.6, later);
  places.forEach(({ x }, at) => assert.ok(Math.abs(x - later[at].x) < 1.2));
});

test('who holds the way a bend goes slides, and the sparks get hotter', () => {
  const drive = inBend();
  const events = hold(drive, 2.6, 1);
  assert.deepEqual(events.map(({ type, tier }) => (tier ? `${type} ${tier}` : type)), ['slide', 'spark 1', 'spark 2', 'spark 3']);
  assert.ok(drive.slew > 0.9 && yawOf(drive) > SLEW * 0.9, 'its nose into the bend');
  assert.ok(Math.abs(drive.x - laneX(2)) < 0.01, 'still in its lane');

  const [paid] = hold(drive, FRAME, 0);
  assert.deepEqual(paid, { type: 'drift', tier: 3, way: 1 });
  hold(drive, 0.8, 0, { throttle: 1 });
  assert.ok(drive.speed > PACE.top + 2, 'faster than flat out');
  assert.ok(Math.abs(drive.slew) < 0.05);
  hold(drive, 3, 0, { throttle: 1 });
  assert.ok(drive.speed <= PACE.top + 0.1, 'and not for ever');
});

test('the end of the bend pays as well, and little comes of little', () => {
  const late = inBend({ at: FIRST.to - 60 });
  assert.equal(hold(late, 4, 1).filter(({ type }) => type === 'drift').length, 1);
  assert.equal(late.slide.way, 0);
  const short = inBend();
  hold(short, 0.16 + TIERS[0] * 0.7, 1);
  assert.equal(short.slide.way, 1);
  assert.deepEqual(hold(short, 0.1, 0), []);
  assert.equal(short.burst, 0);
});

test('a tap, the wrong way, a straight street, a crawl or a jump make no drift', () => {
  const none = (drive, seconds, lean, more) => assert.equal(hold(drive, seconds, lean, more).some(({ type }) => type === 'slide'), false);
  none(inBend(), 0.12, 1);
  none(inBend(), 1, -1);
  none(inBend({ at: 20 }), 1, 1);
  none(Object.assign(inBend(), { speed: 5 }), 0.5, 1, { throttle: -1 });
  none(Object.assign(inBend(), { up: 2, rise: 4 }), 0.4, 1);
});

test('a bump puts the sparks out for nothing', () => {
  const drive = inBend();
  hold(drive, 1.2, 1);
  assert.ok(drive.slide.tier > 0);
  drive.shaken = 1;
  const events = [];
  slideOn(drive, FRAME, 1, events);
  assert.deepEqual([drive.slide.way, drive.slide.tier, drive.burst, events], [0, 0, 0, []]);
  hold(drive, 0.3, 1);
  assert.equal(drive.slide.way, 0, 'nor does it slide while it is shaken');
});

test('in a run a bend is told of in time, and a drift gives points, nitro and its dare', () => {
  const drive = inBend({ at: 40 });
  const run = new Run(drive);
  const go = (seconds, lean) => Array.from({ length: Math.round(seconds * 60) }, () => run.go(FRAME, { throttle: 1, shift: 0, lean })).flat();
  run.go(FRAME, { throttle: 1, shift: 0 });
  Object.assign(run, { now: { ...LEGS.find(({ dare }) => dare.kind === 'drifts') } });
  Object.assign(drive, { cars: [], items: [] });
  const told = go(1.5, 0).filter(({ type }) => type === 'bend');
  assert.deepEqual(told, [{ type: 'bend', way: 1 }]);
  assert.ok(FIRST.from - drive.distance > 25, 'with road left before it');
  drive.distance = FIRST.from + 25;
  const [points, nitro] = [run.points, run.nitro];
  go(1, 1);
  drive.cars = [];
  go(0.1, 0);
  assert.equal(run.points - points, 200);
  assert.ok(Math.abs(run.nitro - nitro - NITRO.drift[1]) < 1e-9);
  assert.equal(run.done, 1);
  drive.distance = FIRST.from + 25;
  drive.cars = [];
  go(1, 1);
  assert.ok(go(0.1, 0).some(({ type }) => type === 'dare'));
});

test('the radio of the first chapter tells how it is done', () => {
  assert.match(CHAPTERS[0].radio.find(({ on }) => on === 'bend').text, /Hold the way it goes/);
});

test('the signs stand on the outside of a bend, point the way, and keep clear of crossings and gates', () => {
  for (const from of [0, 400, 1900, ROUND + 100]) {
    for (const { z, way } of chevronsAt(from)) {
      const spot = ((z % 100) + 100) % 100;
      assert.ok(spot < 84 && Math.abs(spot - 64) > 8, `${spot}`);
      assert.equal(way, bendsBetween(z, z + 20).at(-1).way);
    }
  }

  for (const stage of [0, 6]) {
    const scene = new Scene();
    const signs = new Chevrons(stage, scene);
    const drive = inBend({ at: FIRST.from - 40 });
    signs.update(drive);
    assert.ok(signs.mesh.visible && signs.mesh.count >= 4);
    const [turned, x, z] = [0, 12, 14].map((at) => signs.mesh.instanceMatrix.array[at]);
    assert.ok(turned === 1 && x < -6 && z < 0, 'to the left of a bend to the right');
    signs.update(Object.assign(drive, { distance: 2260 }));
    signs.update(Object.assign(drive, { distance: 1960 }));
    assert.equal(signs.mesh.count, chevronsAt(1960).length);
    signs.dispose();
  }
});

test('sparks fly while it slides, in the color of what it is worth, and go out', () => {
  const scene = new Scene();
  const sparks = new Sparks(6, scene, () => 0.5);
  const drive = inBend();
  sparks.update(drive, FRAME);
  assert.deepEqual([sparks.mesh.visible, sparks.glow.visible], [false, false]);

  for (let now = 0; now < 1; now += FRAME) {
    hold(drive, FRAME, 1);
    sparks.update(drive, FRAME);
  }

  assert.ok(sparks.mesh.visible && sparks.glow.visible);
  assert.equal(sparks.all.at(-1).tier, drive.slide.tier);
  assert.ok(sparks.all.every(({ y, z }) => y >= 0.03 && z < drive.distance), 'behind the car, over the road');
  assert.equal(HEAT.length, TIERS.length + 1);
  const before = sparks.all.length;
  hold(drive, FRAME, 0);
  sparks.update(drive, FRAME);
  assert.ok(sparks.all.length > before, 'more at once as it pays');

  for (let now = 0; now < 3; now += FRAME) {
    hold(drive, FRAME, 0);
    sparks.update(drive, FRAME);
  }

  assert.deepEqual([sparks.mesh.visible, sparks.glow.visible, sparks.all.length], [false, false, 0]);
  sparks.dispose();
});

test('the headlights swing into the bend with the car', () => {
  const [storm, drive] = [storming(), inBend()];
  lightHeads(storm, drive);
  assert.equal(storm.heads.value[0].z, 0);
  hold(drive, 1, 1);
  lightHeads(storm, drive);
  assert.ok(storm.heads.value[0].z > 0.25);
});

test('what a drift is worth is shown, and how to do it told until one has', () => {
  const parts = new Map();
  const element = () => Object.assign(new EventTarget(), { dataset: {}, attributes: new Set(), style: { setProperty(name, value) { this[name] = value; } }, classList: { add() {}, remove() {} }, toggleAttribute(name, on) { this.attributes[on ? 'add' : 'delete'](name); } });
  const document = { querySelector: (name) => parts.get(name) ?? parts.set(name, element()).get(name), querySelectorAll: () => [] };
  const said = [];
  const hud = new Hud(document, { onFire() {}, onAgain() {}, onRoam() {}, onMenu() {}, say: (text) => said.push(text) });
  const drive = inBend();
  const run = new Run(drive);
  hud.tell([{ type: 'bend', way: -1 }], run);
  assert.match(said.at(-1), /hold left to drift/);
  Object.assign(drive.slide, { way: 1, tier: 1, charge: (TIERS[0] + TIERS[1]) / 2 });
  hud.update(run, FRAME);
  const bar = parts.get('[data-slide]');
  assert.deepEqual([bar.attributes.has('data-on'), bar.dataset.tier, bar.style['--charge']], [true, '1', '0.50']);
  Object.assign(drive.slide, { tier: 3, charge: 9 });
  hud.update(run, FRAME);
  assert.equal(bar.style['--charge'], '1.00');
  hud.tell([{ type: 'drift', tier: 3, way: 1 }], run);
  assert.equal(parts.get('[data-cheer]').textContent, 'Perfect drift!');
  const count = said.length;
  hud.tell([{ type: 'bend', way: 1 }], run);
  assert.equal(said.length, count, 'known by now');
});
