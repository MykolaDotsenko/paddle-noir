import { bondOf, heal, nearest, nextId, strike, touching } from './abyss-space.js';
import { loose } from './abyss-arms.js';

/**
 * The creatures at the hero's side in the Abyss: who joins, how they evolve, and what each kind
 * does in a fight.
 *
 * @import { Descent } from './abyss-space.js'
 * @import { Foe, Friend, Species } from './types.js'
 */

export const MOST_FRIENDS = 3;
export const TOP_STAGE = 3;
/** What each stage of a friend's hits are multiplied by. */
const STAGES = Object.freeze([1, 2, 3.8]);
const PACE = 250;

/** Seconds between what each kind does, by its stage. */
/** @type {Readonly<Record<Species, readonly number[]>>} */
const EVERY = Object.freeze({
  glimmit: [0.85, 0.75, 0.6],
  skitter: [0.7, 0.6, 0.48],
  gloop: [2.6, 2.3, 1.9],
  fangle: [0.3, 0.26, 0.22],
  coilback: [2.2, 1.9, 1.6],
  emberling: [2.8, 2.4, 2],
  wardstone: [13, 10.5, 8],
  tokenjaw: [0.9, 0.8, 0.65],
});

/**
 * A creature comes along: a new one if there is room at the hero's side; one of a kind that is
 * there already goes into it, and it evolves. For any other there is no room: it goes up to the
 * den, and leaves the hero a little of its strength.
 *
 * @param {Descent} descent
 * @param {Species} species
 * @param {boolean} gilded
 * @param {number} [stage]
 */
export function join(descent, species, gilded, stage = 1) {
  const { space, events } = descent;
  const { hero } = space;
  const known = space.friends.find((friend) => friend.species === species);
  const at = { x: hero.x, y: hero.y };

  if (known) {
    const grown = known.stage < TOP_STAGE;
    known.stage = Math.min(TOP_STAGE, known.stage + 1);
    known.gilded ||= gilded;
    space.joined = [...space.joined, { species, gilded, stage: known.stage }];
    events.push(grown
      ? { type: 'friend-evolve', species, stage: known.stage, gilded: known.gilded, x: known.x, y: known.y }
      : { type: 'friend-join', species, stage: known.stage, gilded, sent: true, ...at });

    if (!grown) {
      heal(descent, 20);
    }
    return;
  }

  const sent = space.friends.length >= MOST_FRIENDS;
  space.joined = [...space.joined, { species, gilded, stage }];
  events.push({ type: 'friend-join', species, stage, gilded, sent, ...at });

  if (sent) {
    heal(descent, 20);
    return;
  }

  space.friends.push({ id: nextId(descent), species, stage, gilded, x: hero.x, y: hero.y + 30, px: hero.x, py: hero.y + 30, face: 0, actIn: 0.6, lunge: 0 });
}

/**
 * Every friend keeps near the hero, goes for what is near, and does what its kind does.
 *
 * @param {Descent} descent
 */
export function moveFriends(descent) {
  const { space, dt } = descent;

  space.friends.forEach((friend, index) => {
    const power = STAGES[friend.stage - 1] * bondOf(descent) * (friend.gilded ? 1.25 : 1);
    const every = EVERY[friend.species][friend.stage - 1];
    friend.lunge = Math.max(0, friend.lunge - dt * 4);
    friend.actIn -= dt;

    const target = HABITS[friend.species](descent, friend, power, index);
    const goal = target ?? besides(descent, index);
    const dx = goal.x - friend.x;
    const dy = goal.y - friend.y;
    const away = Math.hypot(dx, dy);

    if (away > 5) {
      // It hurries when it has been left behind.
      const step = Math.min(away, PACE * (away > 220 ? 2.4 : away > 90 ? 1.3 : 0.9) * dt);
      friend.x += (dx / away) * step;
      friend.y += (dy / away) * step;
      friend.face = Math.atan2(dy, dx);
    }

    if (friend.actIn <= 0) {
      friend.actIn = every * 0.25;
    }
  });
}

/**
 * Its place beside the hero: the friends spread out behind them.
 *
 * @param {Descent} descent
 * @param {number} index
 */
function besides({ space }, index) {
  const { hero } = space;
  const angle = hero.face + Math.PI + (index - (space.friends.length - 1) / 2) * 1.15;
  return { x: hero.x + Math.cos(angle) * 60, y: hero.y + Math.sin(angle) * 60 };
}

/**
 * The foe a friend that fights with tooth and claw goes for: the nearest to it, not far from the hero.
 *
 * @param {Descent} descent
 * @param {Friend} friend
 * @returns {Foe | undefined}
 */
function prey(descent, friend) {
  const { hero } = descent.space;
  return nearest(descent, friend.x, friend.y, 190, 1).find((foe) => Math.hypot(foe.x - hero.x, foe.y - hero.y) < 270 + foe.r);
}

/**
 * Goes for its prey and strikes once it is there.
 *
 * @param {Descent} descent
 * @param {Friend} friend
 * @param {number} power
 * @returns {{ x: number, y: number } | null} where it is going
 */
function bite(descent, friend, power) {
  const foe = prey(descent, friend);

  if (!foe) {
    return null;
  }

  if (friend.actIn <= 0 && Math.hypot(foe.x - friend.x, foe.y - friend.y) < foe.r + 26) {
    strike(descent, foe, power, { from: friend, push: 120 });
    friend.actIn = EVERY[friend.species][friend.stage - 1];
    friend.lunge = 1;
    descent.events.push({ type: 'friend-act', species: friend.species, x: foe.x, y: foe.y });
  }

  return foe;
}

/** What each kind does; what it returns is where it wants to be, or null for the hero's side. */
/** @type {Readonly<Record<Species, (descent: Descent, friend: Friend, power: number, index: number) => { x: number, y: number } | null>>} */
const HABITS = Object.freeze({
  // Throws light at whatever is nearest.
  glimmit(descent, friend, power) {
    const [foe] = friend.actIn <= 0 ? nearest(descent, friend.x, friend.y, 300, 1) : [];

    if (foe) {
      loose(descent, friend, Math.atan2(foe.y - friend.y, foe.x - friend.x), { kind: 'friend', speed: 480, radius: 6, power: 9 * power, life: 0.75, pierce: friend.stage - 1 });
      friend.actIn = EVERY.glimmit[friend.stage - 1];
      friend.lunge = 1;
      descent.events.push({ type: 'friend-act', species: 'glimmit', x: friend.x, y: friend.y });
    }

    return null;
  },

  skitter: (descent, friend, power) => bite(descent, friend, 13 * power),

  // Leaves puddles that burn and slow whatever wades in.
  gloop(descent, friend, power) {
    const [foe] = friend.actIn <= 0 ? nearest(descent, friend.x, friend.y, 210, 1) : [];

    if (foe) {
      descent.space.puddles.push({ id: nextId(descent), x: foe.x, y: foe.y, r: 40 + friend.stage * 9, life: 3.6, power: 3.4 * power });
      friend.actIn = EVERY.gloop[friend.stage - 1];
      friend.lunge = 1;
      descent.events.push({ type: 'friend-act', species: 'gloop', x: foe.x, y: foe.y });
    }

    return null;
  },

  // Wheels round the hero, and cuts whatever it passes.
  fangle(descent, friend, power) {
    const { hero, clock } = descent.space;
    const angle = clock * 3.1 + friend.id;
    const out = 74 + friend.stage * 10;

    if (friend.actIn <= 0) {
      const cut = touching(descent, friend.x, friend.y, 17 + friend.stage * 3);

      for (const foe of cut) {
        strike(descent, foe, 7 * power, { from: hero, push: 60 });
      }

      if (cut.length > 0) {
        friend.lunge = 1;
        descent.events.push({ type: 'friend-act', species: 'fangle', x: friend.x, y: friend.y });
      }

      friend.actIn = EVERY.fangle[friend.stage - 1];
    }

    return { x: hero.x + Math.cos(angle) * out, y: hero.y + Math.sin(angle) * out };
  },

  // Lightning from one to the next.
  coilback(descent, friend, power) {
    const targets = friend.actIn <= 0 ? nearest(descent, friend.x, friend.y, 260, 2 + friend.stage) : [];

    if (targets.length > 0) {
      for (const foe of targets) {
        strike(descent, foe, 15 * power, { from: friend, push: 30 });
      }

      friend.actIn = EVERY.coilback[friend.stage - 1];
      friend.lunge = 1;
      descent.events.push({ type: 'friend-act', species: 'coilback', x: friend.x, y: friend.y, targets: targets.map(({ x, y }) => ({ x, y })) });
    }

    return null;
  },

  // Runs in among them and goes up in flame, which does it no harm.
  emberling(descent, friend, power) {
    const foe = prey(descent, friend);

    if (!foe || friend.actIn > 0.6) {
      return null;
    }

    if (friend.actIn <= 0 && Math.hypot(foe.x - friend.x, foe.y - friend.y) < foe.r + 40) {
      const r = 58 + friend.stage * 12;

      for (const caught of touching(descent, friend.x, friend.y, r)) {
        strike(descent, caught, 30 * power, { from: friend, push: 180 });
      }

      friend.actIn = EVERY.emberling[friend.stage - 1];
      friend.lunge = 1;
      descent.events.push({ type: 'friend-act', species: 'emberling', x: friend.x, y: friend.y, r });
    }

    return foe;
  },

  // Puts a shield before the hero, and stamps when it does.
  wardstone(descent, friend, power) {
    const { hero } = descent.space;

    if (friend.actIn <= 0 && hero.shield === 0) {
      hero.shield = 1;
      friend.actIn = EVERY.wardstone[friend.stage - 1];
      friend.lunge = 1;

      for (const foe of touching(descent, friend.x, friend.y, 110)) {
        strike(descent, foe, 20 * power, { from: friend, push: 260 });
      }

      descent.events.push({ type: 'hero-shield', x: hero.x, y: hero.y });
      descent.events.push({ type: 'friend-act', species: 'wardstone', x: friend.x, y: friend.y, r: 110 });
    }

    return null;
  },

  // Bites hard. Its nose for glints is seen to where they are gathered.
  tokenjaw: (descent, friend, power) => bite(descent, friend, 24 * power),
});

/** What a tokenjaw at the hero's side adds to how far glints come from, by its stage. */
export const NOSE = Object.freeze([0.4, 0.7, 1.1]);

/**
 * Puddles burn what stands in them, four times a second, until they dry.
 *
 * @param {Descent} descent
 * @param {boolean} burn
 */
export function burnPuddles(descent, burn) {
  const { space, dt } = descent;

  space.puddles = space.puddles.filter((puddle) => {
    puddle.life -= dt;

    if (burn) {
      for (const foe of touching(descent, puddle.x, puddle.y, puddle.r)) {
        strike(descent, foe, puddle.power, { chill: 0.5 });
      }
    }

    return puddle.life > 0;
  });
}
