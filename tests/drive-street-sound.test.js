import test from 'node:test';
import assert from 'node:assert/strict';

import { roomOf } from '../drive/audio-nodes.js';
import { Gearbox, IDLE, RED } from '../drive/gearbox.js';
import { createDrive, PACE } from '../drive/rules.js';
import { SONGS } from '../drive/songs.js';
import { Sound } from '../drive/sound.js';
import { StreetSound } from '../drive/street-sound.js';
import { Switches } from '../drive/switches.js';
import { FakeAudio } from './support/audio.js';

const bankOf = (context) => {
  const made = new Map();
  return { has: () => true, get: (name) => made.get(name) ?? made.set(name, Object.assign(context.createBuffer(1, 4410, 44100), { name })).get(name) };
};
const CRUISE = { throttle: 0, shift: 0 };

function street(random = () => 0.5) {
  const context = new FakeAudio();
  const sound = new StreetSound(context, context.destination, bankOf(context), random);
  const drive = createDrive(() => 0.4);
  drive.cars = [];
  const once = (name) => context.of('source').filter((source) => source.buffer.name === name && !source.loop);
  const run = (seconds, intent = CRUISE, stage = 0, events = []) => {
    for (let now = 0; now < seconds; now += 0.05) {
      context.currentTime += 0.05;
      sound.update(drive, intent, now === 0 ? events : [], stage, 0.05);
    }
  };
  return { context, sound, drive, once, run };
}

test('the gears go up as it speeds up, and the engine never past its red', () => {
  const box = new Gearbox();
  const [gears, events] = [[], []];

  for (let speed = 0; speed <= PACE.top; speed += 0.15) {
    events.push(...box.update(speed, 1, 1 / 60));
    gears.push(box.gear);
    assert.ok(box.turns >= IDLE * 0.99 && box.turns < RED * 1.12, `${box.turns} at ${speed}`);
  }

  assert.ok(events.filter((event) => event === 'up').length >= 3);
  assert.ok(gears.slice(40).every((gear, at, all) => at === 0 || gear >= all[at - 1]));
  assert.ok(box.load > 0.8);

  // At its speed it settles for a higher gear, and lets go with a bang.
  const loud = box.turns;
  const run = (seconds, speed, throttle) => {
    const heard = [];

    for (let now = 0; now < seconds; now += 1 / 60) {
      heard.push(...box.update(speed, throttle, 1 / 60));
    }

    return heard;
  };
  run(4, PACE.top, 1);
  assert.ok(box.turns < loud);
  assert.deepEqual(run(0.2, PACE.top, 0).filter((event) => event === 'lift'), ['lift']);
  run(3, PACE.cruise, 0);
  assert.ok(box.turns > 2200 && box.turns < 3600, 'cruising is quiet');
  assert.ok(run(0.5, PACE.cruise + 1, 1).includes('down'), 'kicked down');
  run(3, 0, -1);
  assert.ok(Math.abs(box.turns - IDLE) < 60 && box.load < 0.05, 'and idles at a stand');
  assert.deepEqual(box.update(0, 1, 0), []);
});

test('two loops of the engine sound at a time, at the speed it turns', () => {
  const { sound, drive, run } = street();
  drive.speed = PACE.cruise;
  run(3);
  const heard = sound.notes.flatMap((pair) => pair.map(({ level }) => level.gain.value));
  assert.ok(heard.filter((gain) => gain > 0).length <= 4 && heard.some((gain) => gain > 0.02));
  const all = sound.notes.map(([{ source }]) => source.playbackRate.value);
  assert.ok(all.every((rate, at) => Math.abs((rate * [1000, 1900, 3100, 4700, 6800][at]) / sound.gearbox.turns - 1) < 0.01));
  assert.equal(new Set(sound.notes.flat().map(({ source }) => `${source.started.time} ${source.started.offset}`)).size, 1, 'they start in step');
});

test('the throttle let go at speed pops and hisses', () => {
  const { sound, drive, once, run } = street();
  drive.speed = PACE.top;
  run(1, { throttle: 1, shift: 0 });
  assert.equal(once('pop-2').length, 0);
  run(0.2);
  assert.equal(once('valve').length, 1);
  assert.ok(once('pop-2').length >= 2);
  drive.speed = 10;
  sound.gearbox.speed = 9;
  run(0.6, { throttle: 1, shift: 0 });
  drive.speed = 17;
  run(0.6, { throttle: 1, shift: 0 });
  assert.ok(once('gear').length >= 2);
});

test('speed brings the wind and the tires, the stage brings the water', () => {
  const { sound, drive, once, run } = street();
  const loud = (name) => sound.loops[name].level.gain.value;
  drive.speed = 0;
  run(0.1);
  assert.deepEqual(['road', 'wind', 'wet', 'rain', 'skid'].map(loud), [0, 0, 0, 0, 0]);
  assert.ok(loud('city') > 0);
  drive.speed = 30;
  run(0.1);
  const dry = loud('road');
  assert.ok(dry > 0.1 && loud('wind') > 0.05 && loud('wet') === 0);
  run(0.1, CRUISE, 3);
  assert.ok(loud('road') < dry && loud('wet') > 0.05 && loud('rain') === 0);
  assert.equal(once('thunder').length, 0);
  run(70, CRUISE, 5);
  assert.ok(loud('rain') > 0.1);
  assert.ok(once('thunder').length >= 1 && once('thunder').length <= 3);
  assert.ok(once('horn').length + once('horn-low').length >= 1, 'somebody far off');
});

test('tires cry under hard brakes and when thrown across at speed', () => {
  const { sound, drive, run } = street();
  const cry = () => sound.loops.skid.level.gain.value;
  drive.speed = 38;
  run(0.5);
  assert.equal(cry(), 0);

  for (let step = 0; step < 6; step += 1) {
    drive.speed -= 1.1;
    run(0.04, { throttle: -1, shift: 0 });
  }

  const dry = cry();
  assert.ok(dry > 0.1);
  drive.speed -= 1.1;
  run(0.04, { throttle: -1, shift: 0 }, 4);
  assert.ok(cry() < dry / 2);
  drive.speed = 38;
  run(1);
  drive.drift = 10;
  run(0.05);
  assert.ok(cry() > 0.02);
});

test('cars are heard from their side, higher as they come and lower as they go', () => {
  const { sound, drive, once, run } = street();
  Object.assign(drive, { speed: 30, distance: 100, x: 0, drift: 0 });
  const car = { id: 7, kind: 'car', paint: 0, lane: 2, x: 3.4, z: 112, speed: 14, pace: 14, passed: false, signal: 0, wait: 0, brink: Infinity };
  drive.cars = [car, { ...car, id: 8, kind: 'van', lane: 0, x: -3.4, z: 118 }, { ...car, id: 9, z: 300 }];
  run(0.05);
  const [one, other, ...rest] = sound.neighbors;
  assert.deepEqual([one.id, other.id, ...rest.map(({ id }) => id)], [7, 8, null, null]);
  assert.ok(one.side.pan.value > 0.1 && other.side.pan.value < -0.1);
  const [coming, far] = [one.engine.source.playbackRate.value, one.level.gain.value];
  car.z = 101;
  run(0.05);
  assert.equal(once('whoosh').length, 1);
  assert.ok(once('whoosh')[0].outs.length === 1 && one.level.gain.value > far);
  car.z = 90;
  run(0.05);
  assert.ok(one.engine.source.playbackRate.value < coming * 0.85);
  assert.equal(once('whoosh').length, 1, 'once to a car');
  car.z = 70;
  run(0.05);
  car.z = 20;
  run(0.05);
  assert.equal(one.id, null);
  assert.equal(one.level.gain.value, 0);
  car.z = 101;
  run(0.05);
  assert.equal(once('whoosh').length, 2);
});

test('a bump is a crash and a scrape is not, and the other one sounds the horn', () => {
  const { drive, once, run } = street();
  Object.assign(drive, { speed: 30, distance: 100 });
  drive.cars = [{ id: 1, kind: 'van', paint: 0, lane: 2, x: 3.4, z: 105, speed: 12, pace: 12, passed: false, signal: 0, wait: 0, brink: Infinity }];
  run(0.05);
  run(0.05, CRUISE, 0, [{ type: 'bump', id: 1, side: false }, { type: 'overtake', id: 2 }]);
  assert.deepEqual([once('crash').length, once('scrape').length, once('horn-low').length], [1, 0, 2]);
  run(0.05, CRUISE, 0, [{ type: 'bump', id: 5, side: true }]);
  assert.deepEqual([once('crash').length, once('scrape').length, once('horn').length + once('horn-low').length], [1, 1, 2], 'not again at once');
});

test('a room answers at the rate of the device, as loudly', () => {
  const context = new FakeAudio({ sampleRate: 48000 });
  const answer = context.createBuffer(1, 44100, 44100);
  answer.getChannelData(0).fill(0.001);
  const room = roomOf(context, answer);
  assert.equal(room.normalize, false);
  assert.equal(room.buffer.sampleRate, 48000);
  assert.ok(Math.abs(room.buffer.getChannelData(0).reduce((sum, sample) => sum + sample, 0) - 44.1) < 0.05);
});

/** The whole of it, with sounds that are there at once. */
function whole({ state = 'suspended', on = { sound: true, music: true }, open } = {}) {
  const context = new FakeAudio({ state });
  const worker = { postMessage: (names) => names.forEach((name) => worker.onmessage({ data: { name, channels: [new Float32Array(4410)] } })), terminate() {} };
  const [errors, songs] = [[], []];
  const sound = new Sound({
    open: open === undefined ? () => context : open,
    hire: () => worker,
    later: () => {},
    choices: { get: () => ({ ...on }), set: (change) => Object.assign(on, change) },
    random: () => 0,
    onSong: (name) => songs.push(name),
    onError: (error) => errors.push(error),
  });
  const drive = createDrive(() => 0.4);
  const run = (events = []) => sound.update(drive, CRUISE, events, 5, 0.02);
  return { context, sound, drive, run, on, errors, songs };
}

test('nothing is opened before the first touch, and then street and band begin', () => {
  const { context, sound, run, errors } = whole();
  run();
  assert.equal(sound.context, null);
  sound.wake();
  assert.deepEqual(context.asked, ['resume']);
  run();
  assert.ok(sound.street && sound.band);
  assert.equal(sound.band.song, SONGS[0]);
  run([{ type: 'bump', id: 0, side: true }, { type: 'overtake', id: 1 }]);
  assert.ok(sound.band.shut > 0);
  sound.wake();
  assert.equal(context.asked.length, 1, 'it is awake already');
  assert.deepEqual(errors, []);
});

test('the switches turn each off by itself, and are kept', () => {
  const { sound, run, on, songs } = whole({ on: { sound: false, music: true } });
  sound.wake();
  run();
  assert.equal(sound.buses.sound.gain.value, 0);
  assert.equal(sound.toggle('sound'), true);
  assert.ok(sound.buses.sound.gain.value > 0);
  assert.equal(sound.toggle('music'), false);
  run();
  assert.equal(sound.band.song, null);
  assert.deepEqual(on, { sound: true, music: false });

  sound.skip();
  assert.deepEqual(songs, [SONGS[1].name]);
  assert.equal(on.music, true, 'the next song puts the music on');
  run();
  assert.equal(sound.band.song, SONGS[1]);
});

test('what another tab switches is heard here as well', () => {
  const { sound, run, on } = whole({ on: { sound: true, music: false } });
  sound.wake();
  run();
  const { sound: street, music } = sound.buses;
  run();
  assert.equal(street.gain.told.length + music.gain.told.length, 0, 'nothing to do');
  Object.assign(on, { sound: false, music: true });
  run();
  assert.equal(street.gain.value, 0);
  assert.ok(music.gain.value > 0 && sound.band.song);
});

test('a song that is not ready is not put on', () => {
  const { sound, run, songs } = whole();
  sound.wake();
  run();
  sound.bank.kept.delete('growl:30');
  assert.equal(sound.after(), null);
  sound.skip();
  assert.deepEqual(songs, [SONGS[0].name]);
  assert.equal(sound.band.song, SONGS[0]);
});

test('out of sight it is quiet, and comes back', () => {
  const { context, sound } = whole();
  sound.hide(true);
  sound.hide(false);
  assert.deepEqual(context.asked, []);
  sound.wake();
  sound.hide(true);
  sound.wake();
  sound.hide(false);
  assert.deepEqual(context.asked, ['resume', 'suspend', 'resume']);
});

test('whatever fails costs the sound only, and is told once', () => {
  const { context, sound, run, errors } = whole();
  sound.wake();
  context.createConvolver = () => { throw new Error('no rooms'); };
  run();
  run();
  sound.toggle('music');
  assert.deepEqual(errors.map(({ message }) => message), ['no rooms']);
  assert.ok(context.asked.includes('close'));

  const silent = whole({ open: null });
  silent.sound.wake();
  silent.run();
  silent.sound.skip();
  assert.equal(silent.sound.context, null);
});

test('the buttons ask, and show what is on', () => {
  const button = () => ({ marks: {}, addEventListener(_, act) { this.click = act; }, setAttribute(name, value) { this.marks[name] = value; } });
  const buttons = { sound: button(), music: button(), next: button() };
  const on = { sound: true, music: false };
  const asked = [];
  const switches = new Switches({ querySelector: (query) => buttons[/data-(\w+)/.exec(query)[1]] }, { get: () => on }, (wish) => asked.push(wish));
  assert.deepEqual([buttons.sound.marks['aria-pressed'], buttons.music.marks['aria-pressed']], ['true', 'false']);
  Object.values(buttons).forEach(({ click }) => click());
  assert.deepEqual(asked, ['sound', 'music', 'next']);
  on.music = true;
  switches.show();
  assert.equal(buttons.music.marks['aria-pressed'], 'true');
});

test('whatever a run brings is heard', () => {
  const heard = [
    [{ type: 'close', points: 150, side: 1 }, 'zip'], [{ type: 'thread', points: 300 }, 'zip'], [{ type: 'nitro', full: false }, 'nitro'], [{ type: 'nitro', full: true }, 'nitro'],
    [{ type: 'filled', full: false }, 'ready'], [{ type: 'filled', full: true }, 'ready'], [{ type: 'take', kind: 'shield' }, 'ready'], [{ type: 'dare', seconds: 5 }, 'ready'],
    [{ type: 'smash', id: 1, nitro: true }, 'crash'], [{ type: 'jump' }, 'spring'], [{ type: 'bounce', id: 1 }, 'spring'], [{ type: 'land', over: 2 }, 'landing'],
    [{ type: 'gate', seconds: 20, leg: 'Rush hour' }, 'gate'], [{ type: 'start', leg: 'Downtown' }, 'gate'], [{ type: 'tick', left: 3 }, 'tick'], [{ type: 'tick', left: 1 }, 'tick'], [{ type: 'over', record: false, won: false }, 'over'],
    [{ type: 'over', record: false, won: true }, 'coin'], [{ type: 'take', kind: 'token' }, 'coin'], [{ type: 'ram', id: 90 }, 'crash'], [{ type: 'slip', saved: false }, 'slide'], [{ type: 'slip', saved: true }, 'ready'], [{ type: 'radio', who: 'Dot', text: 'Hello' }, 'radio'],
  ];

  for (const [event, name] of heard) {
    const { drive, once, run } = street();
    drive.cars = [];
    run(0.05);
    const before = once(name).length;
    run(0.05, CRUISE, 0, [event]);
    assert.ok(once(name).length > before, `${event.type}: ${name}`);
  }
});

test('tokens one after another ring up a scale, which begins again after a while', () => {
  const { once, run } = street();
  const coin = [{ type: 'take', kind: 'token' }];
  run(0.1, CRUISE, 0, coin);
  run(0.1, CRUISE, 0, coin);
  run(3);
  run(0.1, CRUISE, 0, coin);
  const [first, second, third] = once('coin').map(({ playbackRate }) => playbackRate.value);
  assert.ok(second > first);
  assert.equal(third, first);
});
