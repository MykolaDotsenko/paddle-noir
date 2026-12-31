import test from 'node:test';
import assert from 'node:assert/strict';

import { AHEAD, Band, kitOf, notesOf } from '../drive/band.js';
import { ofChord, readDrum, readLine, SONGS } from '../drive/songs.js';
import { FakeAudio } from './support/audio.js';

const bankOf = (context) => {
  const made = new Map();
  return { has: () => true, get: (name) => made.get(name) ?? made.set(name, Object.assign(context.createBuffer(2, 44100, 44100), { name })).get(name) };
};
const played = (context, name) => context.of('source').filter((source) => source.buffer.name === name);

function playing(song = SONGS[0]) {
  const context = new FakeAudio();
  const band = new Band(context, context.destination, bankOf(context));
  band.play(song, 0.05);
  const run = (seconds, next = () => null) => {
    for (const until = context.currentTime + seconds; context.currentTime < until; context.currentTime += 0.25) {
      band.schedule(next);
    }
  };
  return { context, band, run };
}

test('lines and drums read as they are written', () => {
  assert.deepEqual(readLine('0 - . 7  -5 - - .'), { steps: 8, notes: [{ step: 0, note: 0, long: 2 }, { step: 3, note: 7, long: 1 }, { step: 4, note: -5, long: 3 }] });
  assert.deepEqual(readLine('- - 3 .').notes, [{ step: 2, note: 3, long: 1 }], 'nothing to hold');
  assert.deepEqual(readDrum('x.o. x'), [1, 0, 0.4, 0, 1]);
  assert.deepEqual([0, 2, 3, 7].map((at) => ofChord([0, 3, 7], at)), [0, 7, 12, 27]);
});

test('the songs add up: whole bars, known lines, and a tune that keeps to its key', () => {
  assert.equal(new Set(SONGS.map(({ name }) => name)).size, SONGS.length);

  for (const song of SONGS) {
    for (const line of Object.values(song.lines)) {
      const { steps, notes } = readLine(line);
      assert.equal(steps % 16, 0, song.name);
      assert.ok(notes.every(({ note }) => Number.isInteger(note)));
    }

    for (const { drums = {}, lines = {} } of song.sections) {
      assert.ok(Object.values(drums).every((line) => readDrum(line).length % 16 === 0));
      assert.ok(Object.entries(lines).every(([part, line]) => song.parts[part] && song.lines[line]));
    }

    const seconds = (song.sections.reduce((bars, section) => bars + section.bars, 0) * 240) / song.bpm;
    assert.ok(seconds > 90 && seconds < 150, `${song.name} lasts ${seconds}`);
    assert.ok(song.from < song.sections.length);
    // The minor scale, and the two notes that make Chrome Teeth bite.
    const scale = new Set(song.name === 'Chrome Teeth' ? [0, 1, 2, 3, 5, 6, 7, 8, 10] : [0, 2, 3, 5, 7, 8, 10]);
    const tunes = song.sections.flatMap(({ bars, lines }) => (lines?.tune ? Array.from({ length: bars }, (_, bar) => notesOf(song, { bars, lines: { tune: lines.tune } }, bar)).flat() : []));
    assert.ok(tunes.length > 40 && tunes.every(({ note }) => scale.has((((note - song.key) % 12) + 12) % 12)), song.name);
  }
});

test('a kit holds all that its song plays', () => {
  for (const song of SONGS) {
    const kit = new Set(kitOf(song));
    const { context, run } = playing(song);
    run((song.sections.reduce((bars, section) => bars + section.bars, 0) * 240) / song.bpm);
    const heard = new Set(context.of('source').map((source) => source.buffer.name));
    assert.deepEqual([...heard].filter((name) => !kit.has(name)), []);
    assert.deepEqual([...kit].filter((name) => !heard.has(name)), []);
  }
});

test('a bass follows the chord, longer guitar notes ring, and chords are struck whole', () => {
  const [song] = SONGS;
  const third = notesOf(song, { bars: 8, lines: { bass: 'held', guitar: 'hits', chords: 'held', figure: 'run' } }, 2);
  const of = (part) => third.filter((note) => note.part === part);
  assert.equal(of('bass')[0].note, song.key - 4);
  assert.ok(of('guitar').every(({ tone, long }) => tone === (long > 1 ? 'power' : 'chug')));
  assert.deepEqual(of('chords').map(({ note }) => note - song.key - 12), song.chords[2]);
  assert.equal(of('figure')[4].note - of('figure')[1].note, 12);
});

test('it writes a little ahead, on the beat, and goes on after a hold-up without a rush', () => {
  const { context, band, run } = playing();
  band.schedule(() => null);
  const kicks = () => played(context, 'kick').map(({ started }) => started.time);
  const beat = 60 / SONGS[0].bpm;
  assert.ok(kicks().at(-1) < AHEAD && kicks().at(-1) > AHEAD - beat * 1.1);
  kicks().forEach((time, at) => assert.ok(Math.abs(time - 0.05 - at * beat) < 1e-9));

  const before = context.of('source').length;
  context.currentTime = 9;
  band.schedule(() => null);
  const late = context.of('source').slice(before);
  assert.ok(late.length < before * 1.7);
  assert.ok(late.every(({ started }) => started.time >= 9));
  run(6);
  assert.equal(played(context, 'cymbal').length, 1);
});

test('the kick pushes the others down, and the sound opens up to the drop', () => {
  const { context, band, run } = playing();
  run(7.2);
  const { told } = band.duck.gain;
  assert.ok(told.length >= played(context, 'kick').length * 2);
  assert.ok(told[0].value < 0.5 && told[1].value === 1);
  const [start, end] = band.swell.frequency.told;
  assert.ok(start.value < 2000 && end.value > 15000 && end.how === 'ramp');
  // The riser ends where the next section begins.
  const [riser] = played(context, 'riser');
  const drop = 0.05 + (4 * 240) / SONGS[0].bpm;
  assert.ok(Math.abs(riser.started.time + riser.buffer.duration / riser.playbackRate.value - drop) < 1e-6);
  assert.ok(Math.abs(played(context, 'cymbal')[0].started.time - drop) < 1e-6);
});

test('when a song ends the next begins, or it goes round again', () => {
  const long = (SONGS[0].sections.reduce((bars, section) => bars + section.bars, 0) * 240) / SONGS[0].bpm;
  const again = playing();
  again.run(long + 1);
  assert.equal(again.band.song, SONGS[0]);
  assert.equal(again.band.at.section, SONGS[0].from);

  const other = playing();
  const first = other.band.desk;
  other.run(long + 1, () => SONGS[1]);
  assert.equal(other.band.song, SONGS[1]);
  assert.equal(first.gain.told.length, 0, 'the first rings out');
});

test('stopped, it falls silent and writes no more', () => {
  const { context, band } = playing();
  const { desk } = band;
  band.stop();
  assert.equal(desk.gain.value, 0);
  assert.equal(band.beat, 0);
  band.stop();
  const before = context.of('source').length;
  band.schedule(() => null);
  band.ring(2);
  assert.equal(context.of('source').length, before);
});

test('slow is dull, a bump shuts the door for a moment', () => {
  const { band } = playing();
  const at = (energy, seconds) => {
    for (let now = 0; now < seconds; now += 0.05) {
      band.feel(energy, 0.05);
    }

    return band.door.frequency.value;
  };
  const fast = at(1, 5);
  assert.ok(fast > 15000);
  assert.ok(at(0, 5) < 2000);
  at(1, 5);
  band.stumble();
  assert.ok(at(1, 0.2) < 1000);
  assert.ok(at(1, 1) > 15000);
});

test('an overtake rings on a step, in the chord, higher each time', () => {
  const { context, band, run } = playing();
  run(5);
  const notes = [1, 2, 3].map((streak) => {
    const before = context.of('source').length;
    band.ring(streak);
    band.ring(streak);
    context.currentTime += 0.3;
    band.schedule(() => null);
    const rung = context.of('source').slice(before).filter(({ stopped, buffer }) => buffer.name.startsWith('pluck') && stopped === undefined);
    assert.equal(rung.length, 1, 'once to a step');
    const steps = (rung[0].started.time - 0.05) / band.beat;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6);
    return Number(rung[0].buffer.name.split(':')[1]) + 12 * Math.log2(rung[0].playbackRate.value);
  });
  assert.ok(notes[0] < notes[1] && notes[1] < notes[2]);
  assert.equal(band.barAt(1, 0, -3), SONGS[0].sections[0].bars - 1);
  assert.equal(band.barAt(0, 0, -3), 0);
});
