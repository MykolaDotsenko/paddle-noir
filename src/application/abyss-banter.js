import { REST } from '../domain/abyss-space.js';

/**
 * What everybody in the Abyss game has to say. Nobody down there is wicked: they have worked
 * overtime for the Collector since 1987, and whoever the hero brings down gets to go home.
 *
 * @import { AbyssState, FoeKind, Species } from '../domain/types.js'
 */

/** What each does for a living, told under its name when it comes as a champion. */
/** @type {Readonly<Record<FoeKind, string>>} */
export const JOBS = Object.freeze({
  glimmit: 'Light bulb of the month, 37 years running',
  skitter: 'Shift manager. Bites.',
  gloop: 'Head of human resources. Mostly slime.',
  fangle: 'Air mail. Never on time.',
  coilback: 'Chief electrician. Not grounded.',
  emberling: 'Fire safety officer. Yes, really.',
  wardstone: 'Head of security. Last moved in 1994.',
  tokenjaw: 'Accounts. Please do not ask.',
  collector: 'Owner. No refunds.',
});

/** @type {Readonly<Record<FoeKind, readonly string[]>>} */
export const ARRIVALS = Object.freeze({
  glimmit: ['Who turned me on?', 'Bright idea, coming here!'],
  skitter: ['Who approved this break?', 'Back to work, all of you!'],
  gloop: ['We need to talk. Stickily.', 'Your hug is at three. It is three.'],
  fangle: ['Parcel for you!', 'Mind the wings!'],
  coilback: ['Have you tried turning it off?', 'This may tingle!'],
  emberling: ['This is only a drill! I think.', 'I AM the fire exit!'],
  wardstone: ['No running in the corridor.', 'Badge, please.'],
  tokenjaw: ['Finders keepers!', 'I am only minding it!', 'You saw nothing!'],
  collector: ['Do you have a reservation?'],
});

/** What somebody in the crowd may say as they come. */
export const CROWD = Object.freeze([
  'Is it Friday yet?',
  'My shift ended in 1991.',
  'Nothing personal!',
  'Nice helmet!',
  'Sorry! Company policy.',
  'First day. Be gentle.',
  'I only work weekends.',
  'Are you from upstairs?',
  'I left the oven on!',
  'Which way is the canteen?',
  'I was told there would be cake.',
  'Do you validate parking?',
]);

/** What they say on their way home. */
export const GOODBYES = Object.freeze(['Weekend!', 'Freedom!', 'Finally!', 'Bye, boss!', 'I can see my house!', 'Best shift ever!', 'Mom! I am coming!', 'Up we go!', 'Thank you!']);

export const GUESTS = Object.freeze(['CAKE!', 'They did not lie!', 'A corner piece, please!', 'Is there any left?', 'My diet starts Monday.', 'Who has the forks?']);

export const DANCERS = Object.freeze(['This is my song!', 'Watch this!', 'Best. Shift. Ever.', 'I have two left feet. All six.', 'Do the robot!', 'Nobody tell the boss!']);

/** @type {Readonly<Record<Species, string>>} */
export const HELLOS = Object.freeze({
  glimmit: 'I glow when I am happy. Look!',
  skitter: 'I bite! But only for you.',
  gloop: 'Hug? Hug. HUG.',
  fangle: 'Upside down is the right way up!',
  coilback: 'Shocked to meet you!',
  emberling: 'I am warm AND friendly!',
  wardstone: 'I was due a holiday.',
  tokenjaw: 'I will pay you back. Probably.',
});

/** What a friend says when there is nothing to say. */
/** @type {Readonly<Record<Species, readonly string[]>>} */
export const SMALL_TALK = Object.freeze({
  glimmit: ['Follow me! I have no idea where.', 'Boop.'],
  skitter: ['Can I keep this one?', 'Nom.'],
  gloop: ['I stepped in something. It was me.', 'Blorp.'],
  fangle: ['Wheee!', 'I meant to hit that wall.'],
  coilback: ['Watt a day!', 'I am feeling positive.'],
  emberling: ['Who wants toast?', 'Is it hot in here, or is it me?'],
  wardstone: ['Rock solid plan.', '...'],
  tokenjaw: ['Is that coin yours? Was it?', 'I can stop any time.'],
});

export const GROWN = Object.freeze(['I feel TALL.', 'New me! Same appetite.', 'Do I get a raise?', 'Mom, look!']);
/** What a friend says when the hero is nearly down. */
export const PEP_TALK = Object.freeze(['You have got this!', 'Hearts! Look for hearts!', 'Behind me, boss!', 'Breathe! Then run!']);

/** What the Collector says as it does each of its things. */
/** @type {Readonly<Record<string, readonly string[]>>} */
export const COLLECTOR = Object.freeze({
  fan: ['Exact change only!', 'Keep the change!'],
  slam: ['Mind your head!'],
  ring: ['Service charge!'],
  drag: ['Come in, come in...'],
  spiral: ['Everything must go!'],
  call: ['Security!', 'Overtime, everybody!'],
});

/** What a friend in the den does when it is petted. */
/** @type {Readonly<Record<Species, string>>} */
export const CUDDLES = Object.freeze({
  glimmit: 'Glimmit lights up. You can read by it now.',
  skitter: 'Skitter nibbles your finger. Politely.',
  gloop: 'Gloop wobbles with joy. Your hand is stuck.',
  fangle: 'Fangle hangs from your thumb and squeaks.',
  coilback: 'Coilback purrs. So does your hair, standing up.',
  emberling: 'Emberling is delighted. Mind your sleeve.',
  wardstone: 'Wardstone did not notice. Wait. It smiled.',
  tokenjaw: 'Tokenjaw loves this. Check your pockets.',
});

/** @type {Readonly<Record<FoeKind, string>>} */
const LAST_STRAWS = Object.freeze({
  glimmit: 'A Glimmit bumped into you. It says sorry.',
  skitter: 'A Skitter had a nibble. You taste of pennies.',
  gloop: 'A Gloop hugged you. For a long time.',
  fangle: 'A Fangle did not see you there.',
  coilback: 'A Coilback shook your hand. Shocking.',
  emberling: 'An Emberling got a little too friendly.',
  wardstone: 'A Wardstone sat down. You were there.',
  tokenjaw: 'A Tokenjaw borrowed your balance.',
  collector: 'The Collector charged you a late fee.',
});

/**
 * How a descent is summed up once it is over: what went wrong, if anything did, and then what
 * went right, which is always something.
 *
 * @param {Pick<AbyssState, 'hurtBy' | 'kills'>} abyss
 * @param {boolean} won
 * @param {number} [naps] how rested the hero is for the next one
 * @returns {string}
 */
export function lastWord({ hurtBy, kills }, won, naps = 0) {
  if (won) {
    return `The Collector is off to the beach, and ${kills} of his staff have the week off.`;
  }

  const straw = hurtBy ? LAST_STRAWS[hurtBy] : 'You needed a lie-down.';
  const nap = naps > 0 ? ` After this nap: +${naps * REST.health} health.` : '';
  return `${straw} ${kills > 0 ? `Still, ${kills} went home early thanks to you!` : 'Up you get!'}${nap}`;
}
