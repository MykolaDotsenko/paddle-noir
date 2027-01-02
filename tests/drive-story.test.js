import test from 'node:test';
import assert from 'node:assert/strict';

import { Door } from '../drive/door.js';
import { Hud } from '../drive/hud.js';
import { Mission, tellAim } from '../drive/mission.js';
import { Progress, STARS } from '../drive/progress.js';
import { Rival } from '../drive/rival.js';
import { createDrive, laneX, PACE, RIVAL } from '../drive/rules.js';
import { LEG, Run } from '../drive/run.js';
import { Scenes } from '../drive/scenes.js';
import { CHAPTERS, LIVERIES } from '../drive/story.js';
import { nextRandom } from '../src/domain/random.js';

const FRAME = 1 / 60;
const GAS = { throttle: 1, shift: 0 };

function source(seed) {
  let at = seed;
  return () => {
    const next = nextRandom(at);
    at = next.seed;
    return next.value;
  };
}

/** A chapter that is on, on an empty street. */
function begin(number, help = 0) {
  const drive = createDrive(source(3));
  const run = new Run(drive, 700);
  Object.assign(run, { chapter: CHAPTERS[number], help, again: true });
  const events = run.go(FRAME, GAS);
  Object.assign(drive, { items: [], cars: drive.cars.filter(({ rival }) => rival) });
  return { drive, run, events };
}

/** Drives on with nothing but the road, till so much time is over or the run is. */
function go({ run, drive }, seconds, intent = GAS) {
  const events = [];

  for (let at = 0; at < seconds * 60 && run.state === 'on'; at += 1) {
    drive.items = drive.items.filter(({ mine }) => mine);
    drive.cars = drive.cars.filter(({ rival, flung }) => rival || flung);
    events.push(...run.go(FRAME, intent));
  }

  return events;
}

const types = (events) => events.map(({ type }) => type);
const said = (events) => events.filter(({ type }) => type === 'radio').map(({ text }) => text);

test('every chapter is whole: it says who, what for and what if not, and can be won', () => {
  const cast = new Set(['Dot', 'Gus', 'Kit', 'Vex', 'Landlord']);
  const heard = new Set(['start', 'bump', 'nitro', 'gate', 'low', 'jump', 'ram', 'slip', 'token', 'overtake', 'bend', 'drift']);
  assert.equal(CHAPTERS.length, 6);

  for (const chapter of CHAPTERS) {
    const { title, before, after, failed, radio, aims, foe, goal, gates } = chapter;
    assert.ok(before.length > 1 && after.length > 1 && failed.length > 1 && aims.length === STARS - 1, title);
    assert.ok([...before, ...after, ...failed, ...radio].every(({ who, text }) => cast.has(who) && text.length < 125), title);
    assert.ok(radio.every(({ on }) => heard.has(on)), title);
    assert.ok(foe || goal || gates < 10, title);
    // It is an English game.
    assert.doesNotMatch(JSON.stringify(chapter), /\p{Script=Cyrillic}/u);
  }

  assert.ok(LIVERIES.at(-1).stars <= CHAPTERS.length * STARS);
});

test('a chapter ends at its last gate, which has a name, and the best of the endless run stays', () => {
  const on = begin(0);
  assert.equal(on.events[0].type, 'start');
  assert.equal(on.run.mission.told, 'Gate 1/3');
  assert.equal(on.drive.sign, '');
  const events = go(on, 120);
  assert.equal(on.run.gates, 3);
  assert.deepEqual(events.at(-1), { type: 'over', record: false, won: true });
  assert.ok(said(events).includes('Is that my pizza I hear, or a jet?'));
  assert.deepEqual([on.run.state, on.run.best, on.drive.sign], ['over', 700, '']);
  assert.deepEqual(on.run.mission.stars, [true, true, false], 'not one bump, but no close call either');
});

test('the gate at the end says where it leads', () => {
  const on = begin(0);
  go(on, 60, GAS);
  const { mission } = on.run;
  assert.deepEqual([0, 1, 2].map((leg) => mission.signAt(leg)), ['', '', 'LAST ARCADE']);
});

test('a load takes only so many bumps, and one more after each time it went wrong', () => {
  for (const help of [0, 2]) {
    const on = begin(1, help);
    const { mission } = on.run;
    assert.equal(mission.hearts, 6 + help);
    mission.tally.bumps = 5 + help;
    assert.match(mission.told, /♥♡/);
    assert.equal(mission.lost, false);
    mission.hear([{ type: 'bump', id: 1 }], on.run);
    assert.equal(mission.lost, true);
    assert.deepEqual(go(on, 1).at(-1), { type: 'over', record: false, won: false });
  }
});

test('hunters come nearer when one is slow, fall back when one is fast, and the clock stands', () => {
  const on = begin(2);
  const { mission, clock } = on.run;
  const first = mission.lead;
  go(on, 8);
  const { lead } = mission;
  assert.ok(lead > first && lead <= CHAPTERS[2].hunters.lead * 1.25);
  const events = go(on, 30, { throttle: -1, shift: 0 });
  assert.ok(types(events).includes('tick'));
  assert.ok(said(events).includes('They are right behind you! Nitro, now!'));
  assert.deepEqual([events.at(-1).won, mission.lead], [false, 0]);
  assert.equal(on.run.clock, clock);
  assert.ok(begin(2, 9).run.mission.lead > first, 'and with a bit more of a lead next time');
});

test('the black car is caught with nitro, shoots ahead after each ram, and loses the last', () => {
  const on = begin(3);
  const { run, drive } = on;
  const { car } = run.rival;
  const rams = [];

  for (let at = 0; at < 60 * 60 && run.state === 'on'; at += 1) {
    drive.cars = drive.cars.filter(({ rival, id }) => rival || id === RIVAL);
    drive.items = [];
    run.clock = 50;
    run.nitro = 1;
    const near = car.z - drive.distance < 30;
    const shift = at % 15 === 0 && drive.lane !== car.lane ? Math.sign(car.lane - drive.lane) : 0;
    const events = run.go(FRAME, { throttle: 1, shift, fire: near && drive.lane === car.lane });
    rams.push(...events.filter(({ type }) => type === 'ram').map(() => car.speed > drive.speed));
    assert.ok(!types(events).includes('bump') && !types(events).includes('smash'));
  }

  assert.deepEqual(rams.slice(0, 3), [true, true, true]);
  assert.equal(rams.length, 4);
  assert.equal(run.state, 'over');
  assert.deepEqual(run.mission.stars, [true, true, true]);
  assert.ok(car.flung && !car.rival);
});

test('the rival waits for nobody, but is never lost for good; it shoves others away and leaks oil', () => {
  const drive = createDrive(source(5));
  Object.assign(drive, { distance: 0, speed: PACE.top, cars: [] });
  const rival = new Rival(drive, { kind: 'van', hits: 2, oil: 1 });
  rival.car.z = 60;
  drive.cars.push({ ...rival.car, id: 4, kind: 'car', rival: undefined, z: 66, speed: 10 });
  delete drive.cars[1].rival;
  rival.thinks = 9;
  let [least, most] = [Infinity, 0];

  for (let at = 0; at < 60 * 30; at += 1) {
    drive.distance += drive.speed * FRAME;
    rival.go(FRAME);
    [least, most] = [Math.min(least, rival.gap), Math.max(most, rival.gap)];
  }

  assert.ok(drive.cars[1].flung, 'whoever is in its way');
  assert.ok(least > 5 && most < 100, `${least} to ${most}`);
  assert.ok(drive.items.length > 5 && drive.items.every(({ kind, lane }) => kind === 'oil' && lane >= 0 && lane < 3));

  drive.distance = rival.car.z + 30;
  drive.speed = 0;
  const { gap } = rival;
  rival.go(1);
  assert.ok(rival.car.speed > 12 && rival.gap > gap, 'it overtakes one who has got ahead');
  rival.leave();
  const { z } = rival.car;
  rival.go(1);
  assert.equal(rival.car.z, z, 'then it is a car like any other');
});

test('the rival signals before it changes to the emptier lane, and freezes with nitro behind it', () => {
  const setUp = (nitro) => {
    const drive = createDrive(() => 0.5);
    Object.assign(drive, { distance: 0, speed: 30, nitro, lane: 0, cars: [] });
    const rival = new Rival(drive, { kind: 'car', hits: 2, oil: 99 });
    rival.car.z = 40;
    drive.cars.push({ ...rival.car, id: 4, z: 75, speed: 34 });
    delete drive.cars[1].rival;
    rival.thinks = 0.1;
    return rival;
  };
  const free = setUp(0);
  [0, 1, 2, 3, 4, 5, 6, 7].forEach(() => free.go(FRAME));
  assert.deepEqual([free.car.signal, free.car.lane], [1, 1]);

  for (let at = 0; at < 90; at += 1) {
    free.go(FRAME);
  }

  assert.deepEqual([free.car.signal, free.car.lane, free.car.x], [0, 2, laneX(2)]);
  const chased = setUp(3);
  [0, 1, 2, 3, 4, 5, 6, 7].forEach(() => chased.go(FRAME));
  assert.equal(chased.car.signal, 0);
});

test('oil makes it slip, a shield does not', () => {
  for (const shield of [false, true]) {
    const on = begin(4);
    on.drive.shield = shield;
    on.drive.speed = 30;
    on.drive.items = [{ kind: 'oil', lane: on.drive.lane, z: on.drive.distance + 6, mine: true }];
    const events = go(on, 0.5);
    assert.deepEqual(events.find(({ type }) => type === 'slip'), { type: 'slip', saved: shield });
    assert.equal(on.drive.speed < 25, !shield);
    assert.equal(on.drive.shield, false);
    assert.equal(on.run.mission.tally.slips, 1);
  }
});

test('with tokens enough the next gate is the end, before that it is a gate like any other', () => {
  const on = begin(4);
  const { run, drive } = on;
  assert.equal(drive.sign, 'CITY BANK');
  drive.distance = drive.gate - 30;
  go(on, 2);
  assert.deepEqual([run.gates, run.state], [1, 'on']);
  drive.items = Array.from({ length: 45 }, (_, at) => ({ kind: 'token', lane: drive.lane, z: drive.distance + 5 + at * 0.4, mine: true }));
  const events = go(on, 2);
  assert.equal(run.tokens, 45);
  assert.equal(run.mission.told, 'Tokens 45/45 · to the gate!');
  assert.ok(said(events).includes('That is enough! Through the next gate!'));
  drive.distance = drive.gate - 30;
  assert.equal(go(on, 3).at(-1).won, true);
});

test('the endless run meets Vex too, and after it the menu begins anew', () => {
  const drive = createDrive(source(3));
  const run = new Run(drive);
  run.start();
  run.enter(6);
  assert.equal(run.now.name, 'Vex is back');
  assert.ok(run.rival && drive.cars.some(({ rival }) => rival));
  run.enter(7);
  assert.ok(run.rival === null && !drive.cars.some(({ rival }) => rival));
  // Left behind, the black car is gone for good.
  drive.distance += LEG;
  run.go(FRAME, GAS);
  assert.ok(!drive.cars.some(({ id }) => id === RIVAL));
  run.ready();
  assert.deepEqual([run.state, run.clock, run.mission, drive.items.length], ['ready', 38, null, 0]);
});

test('aims are told in words', () => {
  assert.deepEqual([{ kind: 'bumps', most: 0 }, { kind: 'bumps', most: 2 }, { kind: 'slips', most: 1 }, { kind: 'tokens', least: 60 }, { kind: 'left', least: 15 }].map(tellAim), ['Not one bump', 'At most 2 bumps', 'At most 1 slip', 'Collect 60 tokens', '15 seconds to spare']);
  assert.ok(CHAPTERS.flatMap(({ aims }) => aims.map(tellAim)).every((text) => !text.includes('undefined')));
});

function shelf(first = {}) {
  const kept = new Map(Object.entries(first));
  return { kept, open: () => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }) };
}

test('stars add up, open colors, and are kept; nonsense and a closed browser begin anew', () => {
  const { kept, open } = shelf();
  const progress = new Progress(open);
  assert.deepEqual([progress.next, progress.total, progress.color], [0, 0, LIVERIES[0].color]);
  progress.wear(1);
  assert.equal(progress.livery, 0);
  assert.deepEqual(progress.add(0, [true, false, true]), []);
  assert.deepEqual(progress.add(0, [true, true, false]), ['Token gold']);
  progress.wear(1);
  const again = new Progress(open);
  assert.deepEqual([again.next, again.total, again.livery], [1, 3, 1]);
  CHAPTERS.forEach((_, at) => again.add(at, [true, true, true]));
  assert.deepEqual([again.next, again.total], [CHAPTERS.length, 18]);

  const [key] = kept.keys();

  for (const text of ['{', '7', '{"stars":[4,[1,"a"]],"livery":5}', '{"stars":[],"livery":-1}']) {
    assert.deepEqual([new Progress(shelf({ [key]: text }).open)].map(({ total, livery }) => [total, livery]), [[0, 0]]);
  }

  const shut = new Progress(() => { throw new Error('no'); });
  shut.add(0, [true, true, true]);
  assert.equal(shut.total, 3);
});

/** Just as much of a page as the dialog needs. */
function page() {
  const parts = new Map();
  const document = {
    activeElement: null,
    createElement(tag) {
      const listeners = [];
      return {
        tag, children: [], dataset: {}, attributes: {}, textContent: '', className: '', hidden: false, disabled: false,
        style: { setProperty() {} },
        get firstElementChild() { return this.children[0]; },
        append(...more) { this.children.push(...more); },
        replaceChildren(...more) { this.children = more; },
        setAttribute(name, value) { this.attributes[name] = value; },
        toggleAttribute(name, on) { this.attributes[name] = on; },
        addEventListener: (_, act) => listeners.push(act),
        click() { listeners.forEach((act) => act()); },
        focus() { document.activeElement = this; },
        blur() { document.activeElement = null; },
      };
    },
    querySelector: (name) => parts.get(name) ?? parts.set(name, document.createElement('div')).get(name),
  };
  return { document, find: (name) => document.querySelector(`[data-${name}]`) };
}

function stage() {
  const { document, find } = page();
  const asked = [];
  find('scene').hidden = true;
  const progress = new Progress(shelf().open);
  const scenes = new Scenes(document, progress, { onDrive: (number) => asked.push(number), onEndless: () => asked.push('endless'), onRoam: () => asked.push('roam') });
  const choice = (at) => find('scene-choices').children[at];
  return { document, find, asked, progress, scenes, choice, title: () => find('scene-title').textContent };
}

test('the menu leads to the story, the endless run and the cruise', () => {
  const { document, find, asked, progress, scenes, choice, title } = stage();
  scenes.home(0);
  assert.ok(scenes.open);
  assert.equal(title(), 'Street');
  assert.equal(document.activeElement, choice(0));
  assert.deepEqual(find('scene-chapters').children.map(({ disabled }) => disabled), [false, true, true, true, true, true]);
  choice(1).click();
  assert.equal(scenes.open, false);
  scenes.home(12345);
  assert.equal(choice(1).textContent, 'Endless run · best 12,345');
  choice(2).click();
  scenes.home(0);
  scenes.press();
  assert.equal(title(), CHAPTERS[0].title);
  assert.equal(find('scene-lines').children.length, CHAPTERS[0].before.length);
  choice(1).click();
  assert.equal(title(), 'Street');
  find('scene-chapters').children[0].click();
  scenes.press();
  assert.deepEqual(asked, ['endless', 'roam', 0]);

  progress.add(0, [true, true, true]);
  scenes.home(0);
  assert.equal(choice(0).textContent, 'Continue the story');
  find('scene-colors').children[1].click();
  assert.equal(progress.livery, 1);
  CHAPTERS.forEach((_, at) => progress.add(at, [true, false, false]));
  scenes.home(0);
  assert.equal(choice(0).textContent, 'Play the story again');
});

test('a chapter that went wrong says so and is tried again, one that went well leads on', () => {
  const { find, asked, progress, scenes, choice, title } = stage();
  const mission = (number) => new Mission(CHAPTERS[number], createDrive(() => 0.4));
  const [tilt, late, hooked] = [mission(1), mission(0), mission(2)];
  tilt.tally.bumps = 6;
  hooked.lead = 0;

  for (const [number, one, told] of [[1, tilt, 'Tilt!'], [0, late, 'Out of time'], [2, hooked, 'Hooked!']]) {
    scenes.outcome(number, one, false, 2);
    assert.equal(title(), told);
    assert.equal(find('scene-lines').children[0].children[1].textContent, ` ${CHAPTERS[number].failed[1].text}`);
  }

  // Whoever is still pressing skips nothing.
  choice(0).click();
  scenes.press();
  assert.deepEqual(asked, []);
  scenes.update(1, 0);
  choice(0).click();
  assert.deepEqual(asked, [2]);

  const well = mission(0);
  well.tally.closes = 3;
  scenes.outcome(0, well, true, 0);
  assert.equal(progress.total, 3);
  assert.match(find('scene-text').textContent, /Token gold/);
  assert.deepEqual(find('scene-goals').children.map(({ className }) => className), ['is-met', 'is-met', 'is-met']);
  scenes.update(1, 0);
  scenes.press();
  assert.equal(title(), CHAPTERS[1].title);

  scenes.outcome(5, mission(5), true, 0);
  assert.equal(title(), 'The Last Arcade stays!');
  scenes.update(1, 0);
  scenes.press();
  assert.equal(title(), 'Street');
});

test('the display follows a chapter: hunters in meters, the radio by name, no dares', () => {
  const { document, find } = page();
  Object.assign(document, { querySelectorAll: () => [] });
  Object.values(['run', 'cheer', 'nitro']).forEach((name) => Object.assign(find(name), { classList: { add() {}, remove() {} } }));
  const told = [];
  const hud = new Hud(document, { onFire() {}, onAgain() {}, onRoam() {}, onMenu() {}, say: (text, seconds, who) => told.push([who, seconds > 3]) });
  const { run } = begin(2);
  run.mission.lead = 20;
  hud.update(run, 0.1);
  assert.equal(find('clock').textContent, '20 m');
  assert.deepEqual([find('run').attributes['data-hunted'], find('run').attributes['data-low']], [true, true]);
  assert.equal(find('dare').textContent, 'Gate 1/5 · Keep ahead');
  hud.tell([{ type: 'start', leg: 'No parking' }, { type: 'radio', who: 'Vex', text: 'Slippery when Vex, as they say.' }, { type: 'ram', id: 90 }, { type: 'slip', saved: false }, { type: 'slip', saved: true }, { type: 'over', record: false, won: true }], run);
  assert.deepEqual(told, [['Vex', true]]);
});

test('what happens in the very frame of the last gate or the last second still counts', () => {
  const crash = begin(1);
  crash.run.mission.tally.bumps = 5;
  crash.run.gates = 3;
  crash.drive.shaken = 0;
  crash.drive.speed = 30;
  crash.drive.distance = crash.drive.gate - 0.1;
  crash.drive.cars = [{ id: 1, kind: 'car', paint: 0, lane: crash.drive.lane, x: crash.drive.x, z: crash.drive.distance + 3, speed: 5, pace: 5, passed: false, signal: 0, wait: 0, brink: 0 }];
  const lost = crash.run.go(FRAME, GAS);
  assert.ok(types(lost).includes('bump'));
  assert.equal(lost.at(-1).won, false, 'the load is scrap, gate or not');
  assert.equal(crash.run.mission.tally.bumps, 6, 'and no bump counts twice');

  const late = begin(3);
  late.run.mission.hits = 3;
  late.run.clock = FRAME / 2;
  Object.assign(late.run.rival.car, { lane: late.drive.lane, x: late.drive.x, z: late.drive.distance + 3 });
  const won = late.run.go(FRAME, GAS);
  assert.ok(types(won).includes('ram'));
  assert.deepEqual([won.at(-1).won, late.run.mission.hits], [true, 4]);
});

test('the way in from the arcade knows the story\'s length and the record, and says when one is back', () => {
  const window = Object.assign(new EventTarget(), { went: [], localStorage: { getItem: (key) => (key === 'paddle-noir:street-best' ? '4200' : null) } });
  window.location = { assign: (to) => window.went.push(to) };
  const door = new Door(window);
  assert.deepEqual([door.chapters, door.best()], [CHAPTERS.length, 4200]);
  door.open();
  assert.deepEqual(window.went, ['drive/index.html']);
  let back = 0;
  door.onReturn(() => { back += 1; });
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  assert.equal(back, 1, 'a fresh page has read it anyway');
});
