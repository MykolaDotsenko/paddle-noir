import { ASCENDED } from '../domain/abyss.js';
import { MOST_REST } from '../domain/abyss-space.js';

/**
 * The den of the Abyss game: everything the player has brought back up. The creatures that came
 * along, how many times each has, and the one that sets out with them; and the relics out of the
 * chests, with the few they wear. All of it stays, however a descent ends.
 *
 * @import { AbyssConfig, AbyssLoadout, ArmKind, Card, GiftKind, Rarity, Species } from '../domain/types.js'
 * @import { CardView, DenChoices } from './ports.js'
 *
 * @typedef {object} CreatureView
 * @property {Species} species
 * @property {string} name what it is called, or a dash until it has come along once
 * @property {boolean} known
 * @property {boolean} gilded
 * @property {boolean} chosen
 * @property {number} bonds how many times it has come along
 * @property {number} stage how far evolved it sets out
 * @property {number} next how many times more until it sets out evolved further; 0 at the top
 * @property {string} deed what it does in a fight
 *
 * @typedef {object} RelicView
 * @property {string} id
 * @property {string} name
 * @property {Rarity} rarity
 * @property {number} level 0 until it is found
 * @property {string} text what it does at that level
 * @property {boolean} worn
 */

/** The creatures of the first world, in the order the den shows them. */
export const SPECIES = Object.freeze(/** @type {Species[]} */ (['glimmit', 'skitter', 'gloop', 'fangle', 'coilback', 'emberling', 'wardstone', 'tokenjaw']));
export const MOST_WORN = 3;
export const TOP_RELIC = 5;
/** A creature that has come along this often sets out evolved. */
const BONDS = Object.freeze([5, 15]);

/** @type {Readonly<Record<Species, string>>} */
const DEEDS = Object.freeze({
  glimmit: 'Throws light at whatever is nearest',
  skitter: 'Runs in and bites',
  gloop: 'Leaves pools that burn and slow',
  fangle: 'Wheels round you and cuts',
  coilback: 'Lightning from one foe to the next',
  emberling: 'Runs in and goes up in flame',
  wardstone: 'Shields you from a hit, and stamps',
  tokenjaw: 'Bites hard and sniffs out glints',
});

/** @type {Readonly<DenChoices>} */
export const EMPTY_DEN = Object.freeze({ starter: '', bonds: Object.freeze({}), stages: Object.freeze({}), gilded: Object.freeze([]), relics: Object.freeze({}), worn: Object.freeze([]), naps: 0 });

/** @param {number} bonds @returns {number} */
export const stageOf = (bonds) => 1 + BONDS.filter((step) => bonds >= step).length;

/**
 * What the player takes down with them: the relics they wear and the creature they chose, as far
 * as the game still knows them.
 *
 * @param {AbyssConfig} rules
 * @param {DenChoices} den
 * @returns {AbyssLoadout}
 */
export function loadoutOfDen(rules, den) {
  const species = SPECIES.find((candidate) => candidate === den.starter && (den.bonds[candidate] ?? 0) > 0);

  return {
    relics: Object.fromEntries(rules.relics
      .filter(({ id }) => den.worn.includes(id) && (den.relics[id] ?? 0) > 0)
      .slice(0, MOST_WORN)
      .map(({ id }) => [id, Math.min(TOP_RELIC, den.relics[id])])),
    friend: species ? { species, stage: stageOf(den.bonds[species] ?? 0), gilded: den.gilded.includes(species) } : null,
    rest: Math.min(MOST_REST, den.naps),
  };
}

/**
 * A descent is over. Lost, it was a nap, and the hero sets out again fresher; won, they are wide awake.
 *
 * @param {DenChoices} den
 * @param {boolean} won
 * @returns {DenChoices}
 */
export function withNap(den, won) {
  return { ...den, naps: won ? 0 : Math.min(MOST_REST, den.naps + 1) };
}

/**
 * A creature has come along. The first ever is the one that sets out from then on, until the
 * player chooses another.
 *
 * @param {DenChoices} den
 * @param {{ species: Species, stage: number, gilded: boolean }} friend
 * @returns {DenChoices}
 */
export function withFriend(den, { species, stage, gilded }) {
  return {
    ...den,
    starter: den.starter || species,
    bonds: { ...den.bonds, [species]: (den.bonds[species] ?? 0) + 1 },
    stages: { ...den.stages, [species]: Math.max(den.stages[species] ?? 0, stage) },
    gilded: gilded && !den.gilded.includes(species) ? [...den.gilded, species] : den.gilded,
  };
}

/**
 * A relic out of a chest: a new one, worn at once if there is room, or one more level of one
 * the player has.
 *
 * @param {DenChoices} den
 * @param {string} id
 * @returns {DenChoices}
 */
export function withRelic(den, id) {
  const level = den.relics[id] ?? 0;

  return {
    ...den,
    relics: { ...den.relics, [id]: Math.min(TOP_RELIC, level + 1) },
    worn: level === 0 && den.worn.length < MOST_WORN ? [...den.worn, id] : den.worn,
  };
}

/**
 * Puts a relic on or takes it off. With no room left, the one worn longest makes way.
 *
 * @param {DenChoices} den
 * @param {string} id
 * @returns {DenChoices | null} null for one the player does not have
 */
export function wearRelic(den, id) {
  if (!den.relics[id]) {
    return null;
  }

  return { ...den, worn: den.worn.includes(id) ? den.worn.filter((worn) => worn !== id) : [...den.worn, id].slice(-MOST_WORN) };
}

/**
 * @param {DenChoices} den
 * @param {string} species
 * @returns {DenChoices | null} null for one that has never come along
 */
export function chooseStarter(den, species) {
  return den.bonds[species] ? { ...den, starter: species } : null;
}

/**
 * @param {AbyssConfig} rules
 * @param {DenChoices} den
 * @returns {{ creatures: CreatureView[], relics: RelicView[] }}
 */
export function denView(rules, den) {
  return {
    creatures: SPECIES.map((species) => {
      const bonds = den.bonds[species] ?? 0;

      return {
        species,
        name: bonds > 0 ? rules.breeds[species].name : '???',
        known: bonds > 0,
        gilded: den.gilded.includes(species),
        chosen: bonds > 0 && den.starter === species,
        bonds,
        stage: stageOf(bonds),
        next: Math.max(0, (BONDS.find((step) => step > bonds) ?? bonds) - bonds),
        deed: DEEDS[species],
      };
    }),
    relics: rules.relics.map(({ id, name, rarity, blurb, amount }) => {
      const level = Math.min(TOP_RELIC, den.relics[id] ?? 0);
      return { id, name, rarity, level, text: blurb.replace('#', String(amount[Math.max(0, level - 1)])), worn: level > 0 && den.worn.includes(id) };
    }),
  };
}

/** What each arm does, on its card when it is new. */
/** @type {Readonly<Record<ArmKind, string>>} */
const ARM_WORDS = Object.freeze({
  spark: 'Sparks fly at the nearest foe',
  arc: 'Lightning strikes several foes at once',
  ember: 'Balls of fire circle you',
  drones: 'Drones hover by you and shoot',
  frost: 'A wave of cold hurts and slows all round',
  rebound: 'A disc bounces from foe to foe',
});

/**
 * What an arm turns into once its partner lets it ascend.
 *
 * @type {Readonly<Record<ArmKind, string>>}
 */
const ASCENDED_WORDS = Object.freeze({
  spark: 'Five sparks at once, straight through the crowd',
  arc: 'A storm that strikes eleven foes every second',
  ember: 'Eight great fires in a wider ring',
  drones: 'Five drones, and shots that go through',
  frost: 'Winter over half the board, twice as often',
  rebound: 'Five great discs that hardly ever stop',
});

/** What an arm's next level adds, where its numbers say so. */
/** @type {Readonly<Record<ArmKind, string>>} */
const ARM_MORE = Object.freeze({
  spark: 'one more spark',
  arc: 'one more foe struck',
  ember: 'one more fire',
  drones: 'one more drone',
  frost: '',
  rebound: 'one more disc',
});

/** @type {Readonly<Record<GiftKind, string>>} */
const GIFT_WORDS = Object.freeze({
  might: 'You hit #% harder',
  haste: 'You strike #% more often',
  vigor: '# more health, right away',
  stride: 'You walk #% faster',
  magnet: 'Glints come from #% farther, and are worth more',
  bond: 'Your friends hit #% harder',
});

/**
 * A card as the player reads it.
 *
 * @param {AbyssConfig} rules
 * @param {Card} card
 * @returns {CardView}
 */
export function describeCard(rules, { kind, type, level }) {
  if (type === 'snack') {
    return { kind, type, title: 'Hot Snack', tag: 'Health', text: 'Heals 40', level, ascended: false, partner: '' };
  }

  if (type === 'gift') {
    const { name, amount } = rules.gifts[/** @type {GiftKind} */ (kind)];
    const by = String(amount < 1 ? Math.round(amount * 100) : amount);
    const arm = Object.values(rules.arms).find(({ partner }) => partner === kind);
    return { kind, type, title: name, tag: level === 1 ? 'New' : `Level ${level}`, text: GIFT_WORDS[/** @type {GiftKind} */ (kind)].replace('#', by), level, ascended: false, partner: arm ? `Ascends ${arm.name}` : '' };
  }

  const arm = /** @type {ArmKind} */ (kind);
  const { name, ascended, partner, power, count, every, reach } = rules.arms[arm];

  if (level === ASCENDED) {
    return { kind, type, title: ascended, tag: 'Ascend', text: ASCENDED_WORDS[arm], level, ascended: true, partner: '' };
  }

  const pair = `Ascends with ${rules.gifts[partner].name}`;

  if (level === 1) {
    return { kind, type, title: name, tag: 'New', text: ARM_WORDS[arm], level, ascended: false, partner: pair };
  }

  const [now, then] = [level - 1, level - 2];
  const gains = [`+${Math.round((power[now] / power[then] - 1) * 100)}% harder`];

  if (count[now] > count[then]) {
    gains.push(ARM_MORE[arm]);
  } else if (every[now] < every[then]) {
    gains.push('faster');
  }

  if (arm === 'frost' && reach[now] > reach[then]) {
    gains.push('wider');
  }

  return { kind, type, title: name, tag: `Level ${level}`, text: gains.join(', '), level, ascended: false, partner: pair };
}
