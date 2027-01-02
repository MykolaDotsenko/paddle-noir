/**
 * One night in six chapters. The Landlord, whom the rest of the arcade knows all too well, wants
 * the Last Arcade gone by dawn, and the only one awake to stop it is a courier with a pizza.
 *
 * @import { DriveEvent, ItemKind, Traffic } from './rules.js'
 * @import { RunEvent } from './run.js'
 * @import { Foe } from './rival.js'
 * @import { Tallied } from './mission.js'
 *
 * @typedef {{ who: string, text: string }} Line
 * @typedef {{ kind: Tallied, least?: number, most?: number }} Aim what a star is given for
 *
 * @typedef {object} Chapter
 * @property {string} title
 * @property {string} hour
 * @property {string} task in a sentence
 * @property {string} sign what the gate at the end of it says
 * @property {number} clock seconds to begin with
 * @property {number} gift seconds from each gate
 * @property {number} gates
 * @property {Traffic} traffic
 * @property {readonly ItemKind[]} [strewn] what lies on the road of a leg, if not the usual
 * @property {number} [tokens] rows of them to a leg
 * @property {number} [hearts] bumps the load takes
 * @property {{ lead: number, pace: number, more: number }} [hunters] how far behind they begin, how fast they are, and how much faster after each gate
 * @property {number} [goal] tokens to gather
 * @property {Foe} [foe]
 * @property {string} [rival] what the foe is called
 * @property {readonly Aim[]} aims
 * @property {readonly Line[]} before
 * @property {readonly ({ on: (DriveEvent | RunEvent)['type'] | 'token' | 'low', at?: number } & Line)[]} radio
 * @property {readonly Line[]} after
 * @property {readonly Line[]} failed one of them, in turn
 */

/** @param {number} least @param {number} spread @param {Partial<Traffic>} [more] @returns {Traffic} */
const street = (least, spread, more = {}) => ({ least, spread, pace: 0, vans: 0.25, hop: 0, ...more });

/** @type {readonly Readonly<Chapter>[]} */
export const CHAPTERS = Object.freeze([
  {
    title: 'Extra cheese', hour: '11:10 PM', task: 'Reach the Last Arcade before the pizza gets cold.', sign: 'LAST ARCADE',
    clock: 40, gift: 17, gates: 3, traffic: street(36, 48),
    aims: [{ kind: 'bumps', most: 1 }, { kind: 'closes', least: 3 }],
    before: [
      { who: 'Dot', text: 'Dot’s Deliveries, night shift. One pizza for old Gus at the Last Arcade.' },
      { who: 'Dot', text: 'He tips in arcade tokens. Do not try to pay rent with them. I have.' },
    ],
    radio: [
      { on: 'overtake', who: 'Dot', text: 'Overtake from the next lane, just like that. End of the training course.' },
      { on: 'bump', who: 'Dot', text: 'That was a car. We go around those.' },
      { on: 'bend', who: 'Dot', text: 'A bend! Hold the way it goes and she slides. Let go when the sparks get hot.' },
      { on: 'drift', who: 'Dot', text: 'Sideways! The pizza is oval now. Still counts.' },
      { on: 'nitro', who: 'Dot', text: 'Was that the nitro? Mind the cheese!' },
      { on: 'gate', who: 'Gus', text: 'Is that my pizza I hear, or a jet?' },
      { on: 'gate', at: 2, who: 'Dot', text: 'One more gate. The big sign is his.' },
      { on: 'low', who: 'Dot', text: 'It is getting cold. So is my voice.' },
    ],
    after: [
      { who: 'Gus', text: 'Best pizza I ever cried into. The Landlord flattens my arcade at dawn. He wants a parking lot.' },
      { who: 'Gus', text: 'Only the old deed can stop him. It is hidden in the pinball machine. The lock rusted shut in 1987.' },
      { who: 'Dot', text: 'Then load the pinball machine. This shift just got interesting.' },
    ],
    failed: [{ who: 'Gus', text: 'It is a frisbee now. A good one, though. Try again?' }, { who: 'Dot', text: 'Late, but stylish. Mostly late.' }],
  },
  {
    title: 'Do not tilt', hour: '12:30 AM', task: 'Take the pinball machine to Kit’s workshop. Six bumps and it is scrap.', sign: 'KIT’S WORKSHOP',
    clock: 48, gift: 20, gates: 4, traffic: street(40, 52, { hop: 6 }), hearts: 6, strewn: ['shield', 'jump', 'nitro', 'shield', 'jump', 'time'],
    aims: [{ kind: 'bumps', most: 1 }, { kind: 'jumps', least: 3 }],
    before: [
      { who: 'Gus', text: 'My niece Kit can open anything. Jars, safes, that one window at school.' },
      { who: 'Dot', text: 'The machine is on your roof rack. It is glass, springs and forty years of feelings. No bumps.' },
    ],
    radio: [
      { on: 'start', who: 'Kit', text: 'Amber arrows mean a car is changing lanes. Believe them.' },
      { on: 'bump', who: 'Gus', text: 'I felt that from here. Easy!' },
      { on: 'bump', at: 4, who: 'Gus', text: 'It is playing its game over song. Please, no more!' },
      { on: 'jump', who: 'Kit', text: 'You jumped? With a pinball machine? …Do it again.' },
      { on: 'gate', at: 2, who: 'Gus', text: 'It still says INSERT COIN. That is a good sign.' },
      { on: 'gate', at: 3, who: 'Kit', text: 'Garage is open. Crowbar is warm.' },
    ],
    after: [
      { who: 'Kit', text: 'Got it open! One deed, nine gum wrappers and a sandwich from 1987.' },
      { who: 'Landlord', text: 'This is the Landlord. That paper is mine. So is the sandwich.' },
      { who: 'Kit', text: 'How is he on our channel? Never mind. Tow trucks outside. DRIVE!' },
    ],
    failed: [{ who: 'Gus', text: 'TILT. She will forgive you. Give me a minute with the glue.' }, { who: 'Kit', text: 'I can fix that. I can also watch you do it better.' }],
  },
  {
    title: 'No parking', hour: '1:45 AM', task: 'Outrun the tow trucks. Your lead is your clock: slow down and they hook you.', sign: 'OLD HARBOR',
    clock: 60, gift: 0, gates: 5, traffic: street(36, 46, { hop: 5 }), strewn: ['nitro', 'jump', 'shield', 'nitro', 'jump', 'nitro'],
    hunters: { lead: 90, pace: 26, more: 0.6 },
    aims: [{ kind: 'bumps', most: 2 }, { kind: 'nitros', least: 4 }],
    before: [
      { who: 'Landlord', text: 'You are parked illegally.' },
      { who: 'Dot', text: 'They are doing a hundred and forty!' },
      { who: 'Landlord', text: 'Illegally AND in motion. Tow them.' },
    ],
    radio: [
      { on: 'start', who: 'Dot', text: 'No clock this time, just hooks. Stay fast!' },
      { on: 'low', who: 'Dot', text: 'They are right behind you! Nitro, now!' },
      { on: 'bump', who: 'Landlord', text: 'I shall add that dent to your bill.' },
      { on: 'gate', at: 2, who: 'Landlord', text: 'My trucks never sleep. Neither do I. It shows.' },
      { on: 'gate', at: 4, who: 'Kit', text: 'Last gate! Their engines are boiling. Mine never do.' },
    ],
    after: [
      { who: 'Dot', text: 'They ran out of road, then out of petrol, then out of excuses.' },
      { who: 'Vex', text: 'Nice driving. Thanks for leaving the window open.' },
      { who: 'Kit', text: 'The black car! That was Vex, the Landlord’s best driver. And the deed is gone!' },
    ],
    failed: [{ who: 'Landlord', text: 'Hooked. The fee is four hundred and your dignity.' }, { who: 'Dot', text: 'I paid the fine in tokens. They were not happy. Go!' }],
  },
  {
    title: 'The black car', hour: '3:00 AM', task: 'Catch Vex. Get close, fire the nitro and ram the car four times.', sign: '',
    clock: 60, gift: 19, gates: 99, traffic: street(40, 52, { hop: 6 }), strewn: ['nitro', 'nitro', 'shield', 'nitro', 'jump', 'time'],
    foe: { kind: 'car', hits: 4, oil: 5 }, rival: 'Vex',
    aims: [{ kind: 'slips', most: 1 }, { kind: 'left', least: 15 }],
    before: [
      { who: 'Vex', text: 'You drive a pizza car. I drive a poem.' },
      { who: 'Kit', text: 'Flat out you can only get near. Save the nitro until you are right behind, then let go.' },
      { who: 'Dot', text: 'And mind the oil. That poem leaks.' },
    ],
    radio: [
      { on: 'start', who: 'Kit', text: 'The red arrow is Vex. Go get that deed!' },
      { on: 'ram', who: 'Vex', text: 'My paint! It is hand-mixed! It is called Midnight Regret!' },
      { on: 'ram', at: 2, who: 'Dot', text: 'Halfway! That bumper was decorative anyway.' },
      { on: 'ram', at: 3, who: 'Vex', text: 'Can we talk about this? At a lower speed?' },
      { on: 'slip', who: 'Vex', text: 'Slippery when Vex.' },
      { on: 'low', who: 'Kit', text: 'Running out of time! Use everything!' },
    ],
    after: [
      { who: 'Vex', text: 'Fine. Take the deed. He never even let me choose the radio station.' },
      { who: 'Dot', text: 'City Hall opens at dawn, and the clerk wants a filing fee. In cash. We have… tokens.' },
      { who: 'Gus', text: 'Then I make a few calls. This whole street learned to lose gracefully in my arcade.' },
    ],
    failed: [{ who: 'Vex', text: 'That was my slow gear. Better luck next poem.' }, { who: 'Kit', text: 'Wait until you are right behind, and only then the nitro.' }],
  },
  {
    title: 'Small change', hour: '4:20 AM', task: 'The neighbors throw tokens from their windows. Gather 45, then drive through a gate.', sign: 'CITY BANK',
    clock: 42, gift: 15, gates: 99, traffic: street(26, 32, { hop: 3, vans: 0.4 }), tokens: 4, goal: 45,
    aims: [{ kind: 'tokens', least: 55 }, { kind: 'bumps', most: 2 }],
    before: [
      { who: 'Gus', text: 'Everybody who ever got a high score is at the window. Look at the road!' },
      { who: 'Dot', text: 'It is raining tokens. And rain. Mostly rain.' },
    ],
    radio: [
      { on: 'start', who: 'Gus', text: 'Follow the gold. They come in rows.' },
      { on: 'token', at: 10, who: 'Gus', text: 'Those are from Mrs. Pike, number 12. Champion of 1991!' },
      { on: 'token', at: 25, who: 'Dot', text: 'Someone threw a sock. We are keeping the sock.' },
      { on: 'token', at: 45, who: 'Gus', text: 'That is enough! Through the next gate!' },
      { on: 'bump', who: 'Dot', text: 'Careful, you are a piggy bank now.' },
      { on: 'low', who: 'Dot', text: 'The clock! It does not take tokens!' },
    ],
    after: [
      { who: 'Dot', text: 'The bank counted it twice. It is the exact fee, and one sock.' },
      { who: 'Landlord', text: 'Enough. If you want something flattened properly, you do it yourself.' },
      { who: 'Kit', text: 'He is in the big black van, and he is heading for City Hall.' },
    ],
    failed: [{ who: 'Gus', text: 'They are still throwing. Mrs. Pike has a bucket.' }, { who: 'Dot', text: 'Short of change. Story of my life. Again!' }],
  },
  {
    title: 'Before dawn', hour: '5:40 AM', task: 'Stop the Landlord’s van: ram it six times before the sun is up.', sign: '',
    clock: 66, gift: 18, gates: 99, traffic: street(34, 42, { hop: 4 }), strewn: ['nitro', 'nitro', 'shield', 'nitro', 'jump', 'time'],
    foe: { kind: 'van', hits: 6, oil: 3.4 }, rival: 'the Landlord',
    aims: [{ kind: 'bumps', most: 2 }, { kind: 'left', least: 15 }],
    before: [
      { who: 'Landlord', text: 'Two hundred parking spaces! Think of them! Empty! Mine!' },
      { who: 'Vex', text: 'Pizza car? It is me. He brakes for nobody, but his back doors never close. Hit those.' },
      { who: 'Dot', text: 'You heard the poem. One last delivery.' },
    ],
    radio: [
      { on: 'start', who: 'Gus', text: 'For every kid who ever ran out of tokens!' },
      { on: 'ram', who: 'Landlord', text: 'You dented my reserved space!' },
      { on: 'ram', at: 2, who: 'Vex', text: 'Beautiful. I should have quit years ago.' },
      { on: 'ram', at: 3, who: 'Landlord', text: 'I will raise your rent! ALL your rents!' },
      { on: 'ram', at: 4, who: 'Kit', text: 'Doors are off! Two more!' },
      { on: 'ram', at: 5, who: 'Landlord', text: 'Wait. We could share the parking lot?' },
      { on: 'low', who: 'Dot', text: 'I can see the sun! Go, go, go!' },
    ],
    after: [
      { who: 'Dot', text: 'Stamped at 5:59 AM. The Last Arcade stays!' },
      { who: 'Landlord', text: 'And my van?' },
      { who: 'Kit', text: 'Parked illegally. Towed.' },
      { who: 'Gus', text: 'Free play till breakfast! And somebody order a pizza.' },
    ],
    failed: [{ who: 'Landlord', text: 'Dawn! My favorite time to flatten things.' }, { who: 'Gus', text: 'The sun is stuck behind a cloud. Quick, once more!' }],
  },
]);

/** The colors the player's car may have, and the stars they take. */
export const LIVERIES = Object.freeze([
  { name: 'Pizza red', color: 0xe23b2e, stars: 0 },
  { name: 'Token gold', color: 0xf0a81c, stars: 3 },
  { name: 'Joystick blue', color: 0x1f6fe0, stars: 6 },
  { name: 'Extra lime', color: 0x5fc22e, stars: 9 },
  { name: 'High score violet', color: 0x8a3ff0, stars: 12 },
  { name: 'Free play white', color: 0xf2f4f7, stars: 16 },
]);
