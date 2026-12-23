import { ARRIVALS, COLLECTOR, CROWD, DANCERS, GOODBYES, GROWN, GUESTS, HELLOS, PEP_TALK, SMALL_TALK } from '../../application/abyss-banter.js';

/**
 * The bright side of the Abyss game: who is on their way home, for whoever goes down does, and who
 * is saying what. The game never reads any of it; `abyss-party.js` draws it.
 *
 * @import { AbyssState, FoeKind, GameEvent } from '../../domain/types.js'
 *
 * @typedef {object} Leaver somebody on their way home
 * @property {number} id
 * @property {FoeKind} kind
 * @property {number} x where they set out from
 * @property {number} y
 * @property {number} size how large they are, to the picture of their kind
 * @property {boolean} gilded
 * @property {number} age seconds; less than nothing before they set out
 * @property {number} life
 *
 * @typedef {object} Bubble
 * @property {string} who whose words they are: a foe or a leaver by its id, or a friend by its species
 * @property {string} text
 * @property {number} age
 * @property {number} life
 */

/** Balloons in the air at once, at most: past that they go home by the stairs. */
const MOST_LEAVERS = 16;
const LEAVING = 1.9;
/** The Collector is heavy, and has a cloud of smoke to come out of first. */
const COLLECTOR_LEAVES = Object.freeze({ after: 1.1, life: 3.2 });
const MOST_BUBBLES = 2;
const SAID = 2.5;
/** Seconds between one bit of chatter and the next, and how much longer it may be. */
const QUIET = Object.freeze({ least: 6, more: 7 });
/** How near the hero somebody has to be to be heard. */
const EARSHOT = 230;

export class Cheer {
  /** @param {() => number} [random] */
  constructor(random = Math.random) {
    this.random = random;
    /** @type {Leaver[]} */
    this.leavers = [];
    /** @type {Bubble[]} */
    this.bubbles = [];
    /** Seconds before anybody says anything of their own accord. */
    this.quiet = Number(QUIET.least);
    /** Seconds before a friend may worry aloud again. */
    this.worry = 0;
    /** @type {Map<readonly string[], string>} the last of each list that was said */
    this.said = new Map();
  }

  /** @param {readonly string[]} lines @returns {string} one of them, and not the one before again */
  one(lines) {
    const fresh = lines.length > 1 ? lines.filter((line) => line !== this.said.get(lines)) : lines;
    const line = fresh[Math.min(fresh.length - 1, Math.floor(this.random() * fresh.length))];
    this.said.set(lines, line);
    return line;
  }

  /**
   * @param {string} who
   * @param {string} text
   * @param {boolean} [first] whether somebody else is cut short for it
   */
  say(who, text, first = false) {
    const others = this.bubbles.filter((bubble) => bubble.who !== who);

    if (others.length < MOST_BUBBLES || first) {
      this.bubbles = [...others.slice(1 - MOST_BUBBLES), { who, text, age: 0, life: SAID }];
      this.quiet = Math.max(this.quiet, QUIET.least);
    }
  }

  /**
   * @param {readonly GameEvent[]} events
   * @param {AbyssState | null | undefined} abyss
   * @param {{ jokes: boolean, still: boolean }} how `jokes` lets them talk, and `still` keeps the balloons down
   */
  note(events, abyss, { jokes, still }) {
    for (const event of events) {
      if (event.type === 'foe-down') {
        this.sendHome(event, abyss, jokes, still);
      } else if (event.type === 'floor' || event.type === 'match-start') {
        this.leavers = [];
        this.bubbles = [];
      } else if (jokes && abyss) {
        this.answer(event, abyss);
      }
    }
  }

  /** @param {Extract<GameEvent, { type: 'foe-down' }>} event @param {AbyssState | null | undefined} abyss @param {boolean} jokes @param {boolean} still */
  sendHome({ id, kind, x, y, r, elite, gilded }, abyss, jokes, still) {
    if (still) {
      return;
    }

    if (kind === 'collector') {
      // Where the hero is sure to see it go.
      const near = abyss ? { x: Math.min(abyss.hero.x + 150, Math.max(abyss.hero.x - 150, x)), y: Math.max(abyss.hero.y - 150, y) } : { x, y };
      this.leavers.push({ id, kind, ...near, size: 0.62, gilded, age: -COLLECTOR_LEAVES.after, life: COLLECTOR_LEAVES.life });
      return;
    }

    if (this.leavers.length >= MOST_LEAVERS && !elite) {
      return;
    }

    this.leavers.push({ id, kind, x, y, size: elite ? 1.3 : Math.min(0.8, r / 15), gilded, age: 0, life: LEAVING * (elite ? 1.4 : 1) });

    if (jokes && (elite || (this.quiet < QUIET.least && this.bubbles.length === 0 && this.random() < 0.12))) {
      this.say(`home ${id}`, this.one(GOODBYES), elite);
    }
  }

  /** @param {GameEvent} event @param {AbyssState} abyss */
  answer(event, abyss) {
    switch (event.type) {
      case 'foe-arrive':
        this.say(`foe ${event.id}`, this.one(ARRIVALS[event.kind]), true);
        break;
      case 'boss-act': {
        const boss = abyss.foes.find(({ kind }) => kind === 'collector');
        if (boss && this.random() < 0.45) {
          this.say(`foe ${boss.id}`, this.one(COLLECTOR[event.act]));
        }
        break;
      }
      case 'friend-join':
        if (!event.sent) {
          this.say(`friend ${event.species}`, HELLOS[event.species], true);
        }
        break;
      case 'friend-evolve':
        this.say(`friend ${event.species}`, this.one(GROWN), true);
        break;
      case 'hero-hit': {
        const [friend] = abyss.friends;
        if (friend && this.worry === 0 && event.hp > 0 && event.hp < abyss.hero.maxHp * 0.3) {
          this.worry = 20;
          this.say(`friend ${friend.species}`, this.one(PEP_TALK), true);
        }
        break;
      }
      case 'disco':
      case 'cake':
        // Somebody has been waiting for this.
        this.quiet = 0.7;
        break;
      default:
        break;
    }
  }

  /**
   * @param {AbyssState} abyss
   * @param {number} deltaSeconds
   * @param {boolean} jokes
   */
  update(abyss, deltaSeconds, jokes) {
    if (deltaSeconds <= 0) {
      return;
    }

    for (const being of [...this.leavers, ...this.bubbles]) {
      being.age += deltaSeconds;
    }

    this.leavers = this.leavers.filter(({ age, life }) => age < life);
    this.bubbles = this.bubbles.filter(({ age, life }) => age < life);
    this.worry = Math.max(0, this.worry - deltaSeconds);
    this.quiet -= deltaSeconds;

    if (this.quiet <= 0 && jokes && abyss.hero.hp > 0) {
      this.quiet = QUIET.least + this.random() * QUIET.more;
      this.chat(abyss);
    }
  }

  /** Somebody within earshot says something. @param {AbyssState} abyss */
  chat({ foes, friends, hero, disco, cake }) {
    const friend = friends[Math.floor(this.random() * friends.length)];

    if (friend && disco === 0 && !cake && this.random() < 0.5) {
      this.say(`friend ${friend.species}`, this.one(SMALL_TALK[friend.species]));
      return;
    }

    const near = foes.filter(({ kind, small, x, y }) => kind !== 'collector' && !small && Math.hypot(x - hero.x, y - hero.y) < EARSHOT);

    if (near.length > 0) {
      const { id } = near[Math.min(near.length - 1, Math.floor(this.random() * near.length))];
      this.say(`foe ${id}`, this.one(disco > 0 ? DANCERS : cake ? GUESTS : CROWD));
    }
  }
}
