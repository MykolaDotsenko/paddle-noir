import { dealCards, moveShots, strikeArms, takeCard } from './abyss-arms.js';
import { clearFallen, HERO_RADIUS, moveFire, moveFoes, seatBoss, sendFoes, SOUL_EVERY, temperOf } from './abyss-foes.js';
import { burnPuddles, join, moveFriends, NOSE } from './abyss-friends.js';
import { chart, draw, floorOf, gift, heal, keepClear, leave, relic, REST, strike, touching } from './abyss-space.js';

/**
 * The Abyss game: under the arcade is a buried world, and the hero goes down into it, floor by
 * floor. The player only walks; the hero strikes by themselves. What they bring down leaves
 * glints to grow by, and each level is a choice of one card in three. Now and then a foe leaves
 * its soul, and comes along as a friend. Once a floor's hatch opens the way is down, and at the
 * bottom of this first world sits the Collector.
 *
 * This module is a floor and the hero on it: how they walk, gather, grow, and go down. What
 * comes at them is in `abyss-foes.js`, what they fight with in `abyss-arms.js`, and who fights
 * beside them in `abyss-friends.js`. `game.js` runs the game around it.
 *
 * @import { Descent, Space } from './abyss-space.js'
 * @import { AbyssState, GameConfig, GameEvent, GameState, InputSnapshot, Post } from './types.js'
 */

export { ARM_KINDS, ASCENDED, droneSpots, emberSpots, GIFT_KINDS, MOST_ARMS, TOP_LEVEL } from './abyss-arms.js';
export { HERO_RADIUS, temperOf } from './abyss-foes.js';
export { MOST_FRIENDS, TOP_STAGE } from './abyss-friends.js';

const HEALTH = 100;
const PACE = 172;
/** How near glints come to the hero, and how fast. */
const REACH = 58;
const DRAWN_PACE = 520;
/** A find is picked up this close. */
const PICK_UP = 30;
/** A cabinet wakes once the hero has stood this close to it this long. */
export const CABINET_REACH = 74;
const CABINET_SECONDS = 2.4;
export const HATCH_REACH = 34;
const CALM = 1.4;
const BOMB_REACH = 460;
const BOMB_POWER = 160;
const FLOOR_BONUS = 500;
const GLORY = 3.4;
/** Four bars of the song some cabinets know. */
export const DISCO_SECONDS = 8;
/** A cake does not last long among so many. */
export const CAKE_SECONDS = 7;
/** Below this share of their health the hero is in need, and hearts fall sooner. */
const IN_NEED = 0.4;

/**
 * What growing from a level takes: little at first, so the first cards come quickly.
 *
 * @param {number} level
 */
export const needAt = (level) => Math.round(4 + level * 4.2 + level ** 2 * 0.62);

/**
 * A descent as it begins, with the hero at the top of the first floor.
 *
 * @param {GameConfig} config
 * @param {number} seed
 * @returns {AbyssState | null} null in any other game
 */
export function initialAbyssState(config, seed) {
  const { abyss: rules } = config;

  if (!rules) {
    return null;
  }

  const hp = HEALTH + relic({ rules }, 'battery') + rules.loadout.rest * REST.health;

  /** @type {AbyssState} */
  const abyss = {
    floor: 0,
    time: 0,
    clock: 0,
    calm: CALM,
    glory: 0,
    disco: 0,
    cake: null,
    hurtBy: null,
    hero: { x: 0, y: 0, px: 0, py: 0, face: Math.PI / 2, walked: 0, moving: false, hp, maxHp: hp, safe: 0, shield: 0 },
    foes: [],
    friends: [],
    shots: [],
    fire: [],
    omens: [],
    puddles: [],
    glints: [],
    finds: [],
    posts: [],
    cabinets: [],
    hatch: { x: 0, y: 0, open: false },
    level: 1,
    xp: 0,
    need: needAt(1),
    owed: relic({ rules }, 'key'),
    offer: null,
    arms: { spark: 1 },
    gifts: {},
    ready: { spark: 0, arc: 0, ember: 0, drones: 0, frost: 0, rebound: 0 },
    tick: 0,
    spawnIn: 0,
    soulIn: SOUL_EVERY.first,
    heartIn: 30,
    sent: 0,
    kills: 0,
    run: 0,
    runLeft: 0,
    points: 0,
    risen: false,
    joined: [],
    relics: [],
    nextId: 1,
    blend: 1,
  };

  const descent = begin(abyss, seed, 0, config, []);
  layOut(descent);
  const { friend } = rules.loadout;

  if (friend) {
    join(descent, friend.species, friend.gilded, friend.stage);
    // They were a friend already: they are not one more to tell the den of.
    descent.space.joined = [];
  }

  return descent.space;
}

/**
 * @param {AbyssState} abyss
 * @param {number} seed
 * @param {number} dt
 * @param {GameConfig} config
 * @param {GameEvent[]} events
 * @returns {Descent}
 */
function begin(abyss, seed, dt, config, events) {
  /** @type {Space} */
  const space = {
    ...abyss,
    hero: { ...abyss.hero },
    foes: abyss.foes.map((foe) => ({ ...foe, px: foe.x, py: foe.y })),
    friends: abyss.friends.map((friend) => ({ ...friend, px: friend.x, py: friend.y })),
    shots: abyss.shots.map((shot) => ({ ...shot })),
    fire: abyss.fire.map((shot) => ({ ...shot })),
    omens: abyss.omens.map((omen) => ({ ...omen })),
    puddles: abyss.puddles.map((puddle) => ({ ...puddle })),
    glints: [...abyss.glints],
    finds: [...abyss.finds],
  };

  return { space, seed, dt, config, rules: /** @type {import('./types.js').AbyssConfig} */ (config.abyss), events, cells: new Map() };
}

/**
 * Lays a floor out: what stands on it, its old machines, the hatch, far from where the hero sets
 * out, and the hero.
 *
 * @param {Descent} descent
 */
function layOut(descent) {
  const { space, events } = descent;
  const floor = floorOf(descent);
  const { width, height } = floor;
  const start = floor.boss ? { x: width / 2, y: height - 260 } : { x: width / 2, y: height / 2 };
  /** @type {{ x: number, y: number, r: number }[]} */
  const taken = [{ ...start, r: 150 }];

  /** @param {number} r @param {number} room @returns {{ x: number, y: number }} somewhere clear of the rest */
  const place = (r, room) => {
    let spot = { x: 0, y: 0 };

    for (let attempt = 0; attempt < 24; attempt += 1) {
      spot = { x: Math.round(draw(descent, 90, width - 90)), y: Math.round(draw(descent, 100, height - 90)) };

      if (taken.every((other) => Math.hypot(other.x - spot.x, other.y - spot.y) > other.r + r + room)) {
        break;
      }
    }

    taken.push({ ...spot, r });
    return spot;
  };

  // The way down is in one of the corners, so that there is a way to go.
  const corner = Math.floor(draw(descent, 0, 4));
  space.hatch = { x: corner % 2 === 0 ? 170 : width - 170, y: corner < 2 ? 190 : height - 180, open: false };
  taken.push({ x: space.hatch.x, y: space.hatch.y, r: 90 });

  space.cabinets = floor.cabinets.map((holds) => ({ ...place(80, 170), lit: 0, holds }));
  space.posts = [
    // A cabinet is itself in the way.
    ...space.cabinets.map(({ x, y }) => ({ x, y, r: 21, look: -1 })),
    ...Array.from({ length: floor.posts }, () => {
      const r = draw(descent, 20, 36);
      return /** @type {Post} */ ({ ...place(r, 58), r, look: Math.floor(draw(descent, 0, 4)) });
    }),
  ];

  const { hero } = space;
  Object.assign(hero, { x: start.x, y: start.y, px: start.x, py: start.y });
  space.friends.forEach((friend, index) => {
    friend.x = start.x + (index - 1) * 40;
    friend.y = start.y + 50;
    friend.px = friend.x;
    friend.py = friend.y;
  });
  Object.assign(space, { time: 0, calm: CALM, disco: 0, cake: null, foes: [], shots: [], fire: [], omens: [], puddles: [], glints: [], finds: [], sent: 0, spawnIn: 0 });
  events.push({ type: 'floor', floor: space.floor, name: floor.name, whisper: floor.whisper });

  if (floor.boss) {
    seatBoss(descent);
  }
}

/**
 * One step of a descent. While there are cards to choose from everything holds still.
 *
 * @param {GameState} state
 * @param {number} deltaSeconds
 * @param {GameConfig} config
 * @param {GameEvent[]} events
 * @param {InputSnapshot} input
 * @returns {GameState}
 */
export function advanceAbyss(state, deltaSeconds, config, events, { move }) {
  const abyss = /** @type {AbyssState} */ (state.abyss);

  if (abyss.offer) {
    return state;
  }

  const descent = begin(abyss, state.seed, deltaSeconds, config, events);
  const { space } = descent;
  const { hero } = space;

  if (space.owed > 0) {
    space.offer = dealCards(descent);
    return { ...state, seed: descent.seed, abyss: space };
  }

  space.clock += deltaSeconds;
  space.runLeft = Math.max(0, space.runLeft - deltaSeconds);
  space.run = space.runLeft > 0 ? space.run : 0;
  hero.safe = Math.max(0, hero.safe - deltaSeconds);

  if (space.disco > 0 && (space.disco = Math.max(0, space.disco - deltaSeconds)) === 0) {
    events.push({ type: 'disco-end' });
  }

  if (space.cake && space.disco === 0) {
    const { x, y, left } = space.cake;
    space.cake = left > deltaSeconds ? { x, y, left: left - deltaSeconds } : null;

    if (!space.cake) {
      events.push({ type: 'cake-end', x, y });
    }
  }

  walk(descent, move);

  if (space.calm > 0) {
    space.calm = Math.max(0, space.calm - deltaSeconds);
  } else {
    space.time += deltaSeconds;
    space.soulIn = Math.max(0, space.soulIn - deltaSeconds);
    space.heartIn = Math.max(0, space.heartIn - deltaSeconds * (hero.hp < hero.maxHp * IN_NEED ? 2.5 : 1));

    if (space.glory === 0 && !fallenBoss(descent)) {
      sendFoes(descent);
    }
  }

  chart(descent);
  moveFoes(descent);
  space.tick -= deltaSeconds;
  const burn = space.tick <= 0;
  space.tick = burn ? 0.25 : space.tick;
  strikeArms(descent);
  moveFriends(descent);
  burnPuddles(descent, burn);
  moveShots(descent);
  moveFire(descent);
  rage(descent, abyss);
  clearFallen(descent);
  gather(descent);
  pickUp(descent);
  wakeCabinets(descent);
  grow(descent);
  settle(descent);

  return { ...state, seed: descent.seed, lives: hero.hp > 0 ? state.lives : 0, abyss: space };
}

/** @param {Descent} descent @returns {boolean} whether this floor's boss is down */
const fallenBoss = (descent) => floorOf(descent).boss && !bossAmong(descent.space.foes);

/**
 * @param {Descent} descent
 * @param {InputSnapshot['move']} move
 */
function walk(descent, move) {
  const { space, dt } = descent;
  const { hero } = space;
  const long = move ? Math.hypot(move.x, move.y) : 0;
  hero.px = hero.x;
  hero.py = hero.y;
  hero.moving = long > 0.05;

  if (move && hero.moving) {
    const pace = PACE * (1 + gift(descent, 'stride') + relic(descent, 'soles') / 100) * Math.min(1, long);
    hero.x += (move.x / long) * pace * dt;
    hero.y += (move.y / long) * pace * dt;
    hero.face = Math.atan2(move.y, move.x);
    hero.walked += pace * dt;
  }

  keepClear(descent, hero, HERO_RADIUS + 3);
}

/**
 * The Collector loses its patience at each third of its health.
 *
 * @param {Descent} descent
 * @param {AbyssState} before
 */
function rage({ space, events }, before) {
  const boss = bossAmong(space.foes);
  const was = bossAmong(before.foes);

  if (boss && was && boss.hp > 0) {
    const [now, then] = [temperOf(boss), temperOf(was)];

    if (now > then) {
      boss.stage = 0;
      boss.turns = 0;
      boss.actIn = 1.5;
      space.fire = [];
      events.push({ type: 'foe-rage', phase: now, x: boss.x, y: boss.y });
    }
  }
}

/** @param {readonly import('./types.js').Foe[]} foes */
const bossAmong = (foes) => foes.find(({ kind }) => kind === 'collector');

/**
 * Glints near the hero fly to them, and make them grow. Gathered quickly one after another, they
 * chime up a scale.
 *
 * @param {Descent} descent
 */
function gather(descent) {
  const { space, dt, events } = descent;
  const { hero } = space;
  const nose = space.friends.find(({ species }) => species === 'tokenjaw');
  const reach = REACH * (1 + gift(descent, 'magnet') + relic(descent, 'lint') / 100 + (nose ? NOSE[nose.stage - 1] : 0));
  const worth = 1 + relic(descent, 'slot') / 100 + (space.gifts.magnet ?? 0) * 0.05;
  // Once the boss is down everything comes.
  const all = space.glory > 0;

  /** @type {import('./types.js').Glint[]} */
  const left = [];

  for (const glint of space.glints) {
    const dx = hero.x - glint.x;
    const dy = hero.y - glint.y;

    if (!glint.drawn && !all && dx * dx + dy * dy > reach * reach) {
      left.push(glint);
      continue;
    }

    const away = Math.hypot(dx, dy);
    const step = DRAWN_PACE * dt;

    if (away > step + 10) {
      left.push({ ...glint, x: glint.x + (dx / away) * step, y: glint.y + (dy / away) * step, drawn: true });
      continue;
    }

    space.xp += glint.worth * worth;
    space.points += Math.ceil(glint.worth);
    space.run = Math.min(24, space.run + 1);
    space.runLeft = 0.7;
    events.push({ type: 'glint', run: space.run, x: hero.x, y: hero.y });
  }

  space.glints = left;
}

/**
 * The hero walks over what lies there.
 *
 * @param {Descent} descent
 */
function pickUp(descent) {
  const { space, events, rules } = descent;
  const { hero } = space;
  const near = space.finds.filter(({ x, y }) => Math.hypot(x - hero.x, y - hero.y) < PICK_UP);

  if (near.length === 0) {
    return;
  }

  space.finds = space.finds.filter((find) => !near.includes(find));

  for (const { kind, x, y, species, gilded } of near) {
    events.push({ type: 'find', kind, x, y });

    switch (kind) {
      case 'soul':
        join(descent, /** @type {import('./types.js').Species} */ (species), gilded);
        break;
      case 'heart':
        heal(descent, 30);
        break;
      case 'lodestone':
        space.glints = space.glints.map((glint) => ({ ...glint, drawn: true }));
        break;
      case 'bomb':
        for (const foe of touching(descent, hero.x, hero.y, BOMB_REACH)) {
          strike(descent, foe, BOMB_POWER * (1 + space.floor), { from: hero, push: 300 });
        }
        space.fire = [];
        events.push({ type: 'bomb', x: hero.x, y: hero.y, r: BOMB_REACH });
        break;
      default: {
        // A relic to keep, and a level here and now. A boss's chest never holds the commonest.
        const fine = floorOf(descent).boss ? rules.relics.filter(({ rarity }) => rarity !== 'common') : rules.relics;
        const shares = fine.map((entry) => ({ entry, weight: rules.rarities[entry.rarity] / fine.filter(({ rarity }) => rarity === entry.rarity).length }));
        let share = draw(descent, 0, shares.reduce((sum, { weight }) => sum + weight, 0));
        const { entry } = shares.find(({ weight }) => (share -= weight) < 0) ?? shares[0];
        space.relics = [...space.relics, entry.id];
        events.push({ type: 'relic', id: entry.id, x, y });

        if (!floorOf(descent).boss) {
          space.owed += 1;
          space.level += 1;
          space.need = needAt(space.level);
        }
      }
    }
  }
}

/**
 * An old machine wakes while the hero stands by it, and goes back to sleep if they leave too soon.
 *
 * @param {Descent} descent
 */
function wakeCabinets(descent) {
  const { space, dt, events } = descent;
  const { hero } = space;

  if (!space.cabinets.some(({ lit }) => lit < 1)) {
    return;
  }

  space.cabinets = space.cabinets.map((cabinet) => {
    if (cabinet.lit === 1) {
      return cabinet;
    }

    const near = Math.hypot(cabinet.x - hero.x, cabinet.y - hero.y) < CABINET_REACH;
    const lit = Math.max(0, Math.min(1, cabinet.lit + (near ? dt / CABINET_SECONDS : -dt / 6)));

    if (lit < 1) {
      return lit === cabinet.lit ? cabinet : { ...cabinet, lit };
    }

    events.push({ type: 'cabinet', x: cabinet.x, y: cabinet.y });

    if (cabinet.holds === 'disco') {
      space.disco = DISCO_SECONDS;
      space.fire = [];
      events.push({ type: 'disco', x: cabinet.x, y: cabinet.y });
    } else if (cabinet.holds === 'cake') {
      // On the floor before it, clear of the machine, with room for everybody.
      space.cake = { x: cabinet.x, y: cabinet.y + 62, left: CAKE_SECONDS };
      space.fire = [];
      events.push({ type: 'cake', x: cabinet.x, y: cabinet.y + 62 });
    } else {
      leave(descent, cabinet.holds, cabinet.x, cabinet.y + 46);
    }

    return { ...cabinet, lit: 1 };
  });
}

/** @param {Descent} descent */
function grow(descent) {
  const { space, events } = descent;
  const { hero } = space;

  while (space.xp >= space.need) {
    space.xp -= space.need;
    space.level += 1;
    space.owed += 1;
    space.need = needAt(space.level);
    events.push({ type: 'level', level: space.level, x: hero.x, y: hero.y });
    const wave = relic(descent, 'overclock');

    if (wave > 0) {
      for (const foe of touching(descent, hero.x, hero.y, 210)) {
        strike(descent, foe, wave, { from: hero, push: 240 });
      }
    }
  }
}

/**
 * What the step comes to: a hero who is down gets up again if they carry a second coin; the
 * hatch opens when it is time, and takes the hero down; and with the Collector gone the world is
 * the hero's.
 *
 * @param {Descent} descent
 */
function settle(descent) {
  const { space, dt, events } = descent;
  const { hero, hatch } = space;
  const floor = floorOf(descent);
  const coin = relic(descent, 'coin');

  if (hero.hp <= 0) {
    if (coin === 0 || space.risen) {
      space.offer = null;
      space.owed = 0;
      return;
    }

    space.risen = true;
    hero.hp = Math.round((hero.maxHp * coin) / 100);
    hero.safe = 3;
    for (const foe of touching(descent, hero.x, hero.y, 260)) {
      strike(descent, foe, 40, { from: hero, push: 700 });
    }
    events.push({ type: 'hero-rise', x: hero.x, y: hero.y });
  }

  if (floor.boss) {
    if (space.glory > 0 || fallenBoss(descent)) {
      // There is nothing left to choose a card for.
      space.owed = 0;
    }

    if (space.glory > 0) {
      space.glory = Math.max(0, space.glory - dt);
      const chest = space.finds.find(({ kind }) => kind === 'chest');

      if (space.glory === 0) {
        if (chest) {
          // Nobody leaves without it.
          hero.x = chest.x;
          hero.y = chest.y;
          pickUp(descent);
        }
        clearFloor(descent, true);
      }
    } else if (fallenBoss(descent)) {
      space.glory = GLORY;
      space.fire = [];
      space.omens = [];
      for (const foe of space.foes) {
        foe.hp = 0;
      }
      clearFallen(descent);
    }
    return;
  }

  if (!hatch.open && space.time >= floor.seconds) {
    space.hatch = { ...hatch, open: true };
    events.push({ type: 'hatch-open', x: hatch.x, y: hatch.y });
  } else if (hatch.open && Math.hypot(hatch.x - hero.x, hatch.y - hero.y) < HATCH_REACH) {
    clearFloor(descent, false);
    space.floor += 1;
    // What was left lying is not lost: it goes to the hero as they go down.
    space.xp += space.glints.reduce((sum, { worth }) => sum + worth, 0) * 0.5;
    for (const { kind, species, gilded } of space.finds) {
      if (kind === 'soul' && species) {
        join(descent, species, gilded);
      }
    }
    heal(descent, 30);
    layOut(descent);
  }
}

/**
 * @param {Descent} descent
 * @param {boolean} last
 */
function clearFloor({ space, events }, last) {
  const bonus = FLOOR_BONUS * (space.floor + 1);
  space.points += bonus;
  events.push({ type: 'floor-clear', floor: space.floor, bonus, last });
}

/**
 * The player takes one of the cards on offer.
 *
 * @param {GameState} state
 * @param {GameConfig} config
 * @param {number} index
 * @returns {GameState} the same state if there is no such card
 */
export function chooseCard(state, config, index) {
  const card = state.abyss?.offer?.[index];

  if (!state.abyss || !card || state.phase !== 'running') {
    return state;
  }

  /** @type {GameEvent[]} */
  const events = [];
  const descent = begin(state.abyss, state.seed, 0, config, events);
  const { space } = descent;
  takeCard(descent, card);
  space.owed -= 1;
  space.offer = null;
  // A moment to find their feet again.
  space.hero.safe = Math.max(space.hero.safe, 0.5);

  if (space.owed > 0) {
    space.offer = dealCards(descent);
  }

  return { ...state, seed: descent.seed, abyss: space, events };
}
