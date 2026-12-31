import test from 'node:test';
import assert from 'node:assert/strict';

import { bake, bakeAll, Bank, engineName, STREET } from '../drive/bakery.js';
import { chain, draw, filter, looped, loudness, peak, pipe, pitch, RATE, saw, seeded, sine, sweep } from '../drive/dsp.js';
import { ENGINES, engineNote, loopOf, TURNS } from '../drive/engine-note.js';
import { DRUMS, instrument, soundFor, TONES } from '../drive/instruments.js';
import { LOOPS, NOISES } from '../drive/noises.js';

/** How strong a frequency is in a sound. */
function strength(samples, frequency) {
  let [real, imaginary] = [0, 0];
  samples.forEach((sample, at) => {
    const turn = (2 * Math.PI * frequency * at) / RATE;
    real += sample * Math.cos(turn);
    imaginary += sample * Math.sin(turn);
  });
  return (2 * Math.hypot(real, imaginary)) / samples.length;
}

test('the filters let through what they say', () => {
  const heard = (make, note) => {
    const [stage, voice] = [make(), sine()];
    return strength(draw(0.3, () => stage(voice(note))), note);
  };
  const cases = [[() => filter('low', 500), 100, 5000], [() => filter('high', 500), 5000, 50], [() => filter('band', 1000, 2), 1000, 100], [() => filter('peak', 1000, 1, 12), 1000, 60]];

  for (const [make, through, held] of cases) {
    assert.ok(heard(make, through) > heard(make, held) * 3);
  }

  const swept = () => {
    const open = sweep(0.2);
    return (x) => open(x, 400);
  };
  assert.ok(heard(swept, 100) > 0.8 && heard(swept, 6000) < 0.02);
  assert.equal(chain((x) => x + 1, (x) => x * 2)(3), 8);
});

test('a saw is in tune, and what is above it does not fold back', () => {
  const tooth = saw();
  const made = draw(0.5, () => tooth(pitch(93)));
  assert.equal(pitch(69), 440);
  assert.ok(Math.abs(strength(made, pitch(93)) - 2 / Math.PI) < 0.02);
  assert.ok(peak([made]) < 1.1);
  // The 13th overtone would be at 22880, past the top, and come back down at 21220.
  // A plain saw has 0.049 there.
  assert.ok(strength(made, 21220) < 0.025);
});

test('a pipe gives back what goes in, later', () => {
  const way = pipe(100 / RATE, 0.5, 0);
  const made = Array.from({ length: 301 }, (_, at) => way(at === 0 ? 1 : 0));
  assert.deepEqual([0, 100, 200, 300].map((at) => +made[at].toFixed(3)), [1, 0.5, 0.25, 0.125]);
  assert.equal(made[50], 0);
});

test('chance is the same each time', () => {
  const [one, other] = [seeded(4), seeded(4)];
  const drawn = Array.from({ length: 500 }, one);
  assert.deepEqual(drawn, Array.from({ length: 500 }, other));
  assert.ok(Math.min(...drawn) < 0.02 && Math.max(...drawn) > 0.98 && Math.max(...drawn) < 1);
});

test('a loop goes round without a click', () => {
  const voice = sine();
  const made = looped(draw(1.1, () => voice(441)), RATE, true);
  assert.equal(made.length, RATE);
  assert.ok(Math.abs(made[0] - made[RATE - 1]) < 0.07);
});

test('the engine turns whole cycles at the speed it is asked for, and rasps with the throttle open', () => {
  for (const turns of TURNS) {
    const { cycles, long } = loopOf(turns, 1);
    assert.ok(Number.isInteger(cycles) && Math.abs((cycles * 120) / (long / RATE) / turns - 1) < 1e-4);
  }

  const [idle, open] = [0, 1].map((load) => engineNote(ENGINES.racer, 3100, load, 0.5));
  // Four strokes a turn: 3100 a minute sound at 207 Hz.
  const note = (3100 / 60) * 4;

  for (const samples of [idle, open]) {
    assert.ok(samples.every(Number.isFinite));
    assert.ok(strength(samples, note) > strength(samples, note * 1.13) * 5);
    // Uneven as an eight is, there is something between its strokes too.
    assert.ok(strength(samples, (note * 3) / 8) > 0.005);
  }

  const bright = (samples) => samples.reduce((sum, sample, at) => sum + (at ? Math.abs(sample - samples[at - 1]) : 0), 0) / samples.length / loudness([samples]);
  assert.ok(bright(open) > bright(idle) * 1.2);
});

test('every sound of the street is whole, fits, and a loop has no seam', () => {
  for (const [name, make] of Object.entries(NOISES)) {
    const channels = make();
    assert.ok(channels.length >= 1 && channels.length <= 2, name);
    assert.ok(channels.every((samples) => samples.length > 1000 && samples.length === channels[0].length && samples.every(Number.isFinite)), name);
    assert.ok(peak(channels) <= 0.951 && peak(channels) > 0.01, name);

    if (LOOPS.has(name)) {
      const steps = channels[0].reduce((most, sample, at) => (at ? Math.max(most, Math.abs(sample - channels[0][at - 1])) : 0), 0);
      assert.ok(Math.abs(channels[0][0] - channels[0].at(-1)) <= steps, name);
      assert.ok(loudness(channels) > 0.1, name);
    } else {
      assert.ok(Math.abs(channels[0].at(-1)) < 0.01, `${name} ends in silence`);
    }
  }
});

test('the instruments are in tune', () => {
  for (const tone of Object.keys(TONES)) {
    const channels = instrument(`${tone}:48`);
    const samples = channels[0].slice(2000, 2000 + Math.min(channels[0].length - 2000, RATE / 2));
    assert.ok(channels.every((all) => all.every(Number.isFinite)) && peak(channels) <= 0.951, tone);
    // The second overtone is there in all of them; a quarter tone off there is far less.
    const right = Math.max(...[-0.012, -0.006, 0, 0.006, 0.012].map((off) => strength(samples, pitch(60) * (1 + off))));
    const wrong = Math.max(strength(samples, pitch(60.7)), strength(samples, pitch(59.3)));
    assert.ok(right > wrong * 2, `${tone} ${right} ${wrong}`);
  }

  assert.deepEqual(soundFor('bass', 40), { name: 'bass:39', rate: 2 ** (1 / 12) });
  assert.equal(soundFor('lead', 72).rate, 1);
});

test('the drums hit at once and die away', () => {
  for (const name of Object.keys(DRUMS)) {
    const channels = instrument(name);
    assert.ok(Math.abs(peak(channels) - 0.95) < 1e-6, name);

    if (name !== 'riser') {
      const long = channels[0].length;
      assert.ok(loudness([channels[0].slice(0, long / 4)]) > loudness([channels[0].slice(-long / 4)]) * 3, name);
    }
  }
});

test('the bakery knows every name, and the bank keeps what it is given', () => {
  assert.equal(new Set(STREET).size, STREET.length);
  assert.deepEqual(Object.keys(DRUMS).filter((name) => STREET.includes(name)), [], 'no drum goes by the name of something on the street');
  assert.equal(STREET[0], engineName(TURNS[0], 0));
  assert.ok(bake(engineName(1000, 1))[0].length > RATE);
  assert.equal(bake('traffic').length, 1);
  assert.equal(bake('hat').length, 2);

  let made = 0;
  const bank = new Bank((channels, length) => {
    made += 1;
    const kept = [];
    return { channels, length, kept, copyToChannel: (samples, at) => { kept[at] = samples; } };
  });
  assert.throws(() => bank.get('gear'), /gear is not ready/);
  bank.put('gear', bake('gear'));
  assert.ok(bank.has('gear') && !bank.has('horn'));
  assert.equal(bank.get('gear'), bank.get('gear'));
  assert.equal(made, 1);
});

test('a worker bakes, and lets the page do it should it fail', () => {
  const hired = [];
  const hire = () => {
    const worker = { postMessage: (names) => { worker.names = names; }, terminate: () => { worker.gone = true; } };
    hired.push(worker);
    return worker;
  };
  const later = (work) => work();
  const done = [];
  bakeAll(['gear', 'hat'], (name) => done.push(name), { hire, later });
  assert.deepEqual(hired[0].names, ['gear', 'hat']);
  hired[0].onmessage({ data: { name: 'gear', channels: [] } });
  assert.ok(!hired[0].gone);
  // What it did not get to is done here, and nothing twice.
  hired[0].onerror();
  assert.ok(hired[0].gone);
  assert.deepEqual(done, ['gear', 'hat']);

  bakeAll(['gear'], (name) => done.push(name), { hire, later });
  hired[1].onmessage({ data: { name: 'gear', channels: [] } });
  assert.ok(hired[1].gone);

  bakeAll(['kick'], (name, channels) => done.push(name, channels.length), { hire: () => { throw new Error('no workers'); }, later });
  assert.deepEqual(done.slice(3), ['kick', 1]);
});

test('the worker sends each sound as it is ready', async () => {
  const sent = [];
  const before = globalThis.postMessage;
  globalThis.postMessage = (message, moved) => sent.push([message.name, message.channels.length, moved.length]);
  await import('../drive/bakery-worker.js');
  globalThis.onmessage({ data: ['gear', 'hat'] });
  assert.deepEqual(sent, [['gear', 1, 1], ['hat', 2, 2]]);
  globalThis.postMessage = before;
  delete globalThis.onmessage;
});
