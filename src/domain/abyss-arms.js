import { draw, floorOf, gift, hasteOf, mightOf, nearest, nextId, strike, touching } from './abyss-space.js';

/**
 * What the hero fights with in the Abyss, all of it by itself, and the cards that make it more.
 *
 * @import { Descent } from './abyss-space.js'
 * @import { ArmKind, Card, CardKind, Foe, GiftKind, HeroShot } from './types.js'
 */

export const ARM_KINDS = Object.freeze(/** @type {ArmKind[]} */ (['spark', 'arc', 'ember', 'drones', 'frost', 'rebound']));
export const GIFT_KINDS = Object.freeze(/** @type {GiftKind[]} */ (['might', 'haste', 'vigor', 'stride', 'magnet', 'bond']));

/** A hero has hands for so many arms. */
export const MOST_ARMS = 4;
export const TOP_LEVEL = 5;
/** One past the top: an ascended arm. */
export const ASCENDED = TOP_LEVEL + 1;
export const CARDS = 3;

/** How fast the ring of fire and the drones go round, in radians a second. */
const EMBER_SPIN = 2.7;
const DRONE_SPIN = 1.1;
const EMBER_SIZE = 15;
const SHOT_SPEED = Object.freeze({ spark: 520, drone: 560, disc: 470 });

/**
 * Where each fire of the ring is.
 *
 * @param {{ x: number, y: number }} hero
 * @param {number} clock seconds
 * @param {number} count
 * @param {number} reach
 * @returns {{ x: number, y: number }[]}
 */
export function emberSpots({ x, y }, clock, count, reach) {
  return Array.from({ length: count }, (_, index) => {
    const angle = clock * EMBER_SPIN + (index / count) * Math.PI * 2;
    return { x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach };
  });
}

/**
 * Where each drone hovers.
 *
 * @param {{ x: number, y: number }} hero
 * @param {number} clock seconds
 * @param {number} count
 * @returns {{ x: number, y: number }[]}
 */
export function droneSpots({ x, y }, clock, count) {
  return Array.from({ length: count }, (_, index) => {
    const angle = -clock * DRONE_SPIN + (index / count) * Math.PI * 2;
    return { x: x + Math.cos(angle) * 46, y: y - 16 + Math.sin(angle) * 30 };
  });
}

/**
 * @param {Descent} descent
 * @param {{ x: number, y: number }} from
 * @param {number} angle
 * @param {Pick<HeroShot, 'kind' | 'radius' | 'power' | 'life' | 'pierce'> & { speed: number }} shot
 */
export function loose(descent, from, angle, { speed, ...shot }) {
  descent.space.shots.push({ id: nextId(descent), x: from.x, y: from.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, hits: [], ...shot });
}

/**
 * Every arm that is ready strikes, if there is anything to strike.
 *
 * @param {Descent} descent
 */
export function strikeArms(descent) {
  const { space, dt, rules } = descent;
  const might = mightOf(descent);
  const haste = hasteOf(descent);
  const ready = { ...space.ready };

  for (const arm of ARM_KINDS) {
    const level = space.arms[arm] ?? 0;

    if (level === 0) {
      continue;
    }

    ready[arm] -= dt;

    if (ready[arm] > 0) {
      continue;
    }

    const { every, power, count, reach } = rules.arms[arm];
    const struck = STRIKES[arm](descent, { power: power[level - 1] * might, count: count[level - 1], reach: reach[level - 1], ascended: level === ASCENDED });
    // With nothing near it waits, ready, rather than strike at the air.
    ready[arm] = struck ? every[level - 1] * (arm === 'ember' ? 1 : haste) : 0.1;
  }

  space.ready = ready;
}

/** @typedef {{ power: number, count: number, reach: number, ascended: boolean }} Blow */

/** @type {Readonly<Record<ArmKind, (descent: Descent, blow: Blow) => boolean>>} */
const STRIKES = Object.freeze({
  spark(descent, { power, count, reach, ascended }) {
    const { hero } = descent.space;
    const targets = nearest(descent, hero.x, hero.y, reach, count);

    if (targets.length === 0) {
      return false;
    }

    for (let index = 0; index < count; index += 1) {
      const target = targets[index % targets.length];
      // More sparks than foes fan out round the same one.
      const aside = index < targets.length ? 0 : (index % 2 === 0 ? 1 : -1) * 0.16 * Math.ceil(index / 2);
      const angle = Math.atan2(target.y - hero.y, target.x - hero.x) + aside;
      loose(descent, hero, angle, { kind: 'spark', speed: SHOT_SPEED.spark, radius: ascended ? 9 : 6, power, life: 0.85, pierce: ascended ? 4 : count > 2 ? 1 : 0 });
    }

    descent.events.push({ type: 'arm', arm: 'spark', x: hero.x, y: hero.y, ascended });
    return true;
  },

  arc(descent, { power, count, reach, ascended }) {
    const { hero } = descent.space;
    const near = nearest(descent, hero.x, hero.y, reach, count * 2 + 4);

    if (near.length === 0) {
      return false;
    }

    // Among those near, whichever it finds: it is lightning.
    /** @type {Foe[]} */
    const targets = [];
    while (near.length > 0 && targets.length < count) {
      targets.push(...near.splice(Math.floor(draw(descent, 0, near.length)), 1));
    }

    for (const foe of targets) {
      strike(descent, foe, power, { from: hero, push: 40 });
    }

    descent.events.push({ type: 'arm', arm: 'arc', x: hero.x, y: hero.y, ascended, targets: targets.map(({ x, y }) => ({ x, y })) });
    return true;
  },

  ember(descent, { power, count, reach, ascended }) {
    const { hero, clock } = descent.space;

    for (const { x, y } of emberSpots(hero, clock, count, reach)) {
      for (const foe of touching(descent, x, y, ascended ? EMBER_SIZE * 1.4 : EMBER_SIZE)) {
        strike(descent, foe, power, { from: hero, push: 70 });
      }
    }

    return true;
  },

  drones(descent, { power, count, reach, ascended }) {
    const { hero, clock } = descent.space;
    let struck = false;

    for (const spot of droneSpots(hero, clock, count)) {
      const [target] = nearest(descent, spot.x, spot.y, reach, 1);

      if (target) {
        loose(descent, spot, Math.atan2(target.y - spot.y, target.x - spot.x), { kind: 'drone', speed: SHOT_SPEED.drone, radius: 5, power, life: 0.6, pierce: ascended ? 1 : 0 });
        struck = true;
      }
    }

    if (struck) {
      descent.events.push({ type: 'arm', arm: 'drones', x: hero.x, y: hero.y, ascended });
    }

    return struck;
  },

  frost(descent, { power, reach, ascended }) {
    const { hero } = descent.space;
    const near = touching(descent, hero.x, hero.y, reach);

    if (near.length === 0) {
      return false;
    }

    for (const foe of near) {
      strike(descent, foe, power, { from: hero, push: 190, chill: ascended ? 3.2 : 1.8 });
    }

    descent.events.push({ type: 'arm', arm: 'frost', x: hero.x, y: hero.y, r: reach, ascended });
    return true;
  },

  rebound(descent, { power, count, reach, ascended }) {
    const { hero } = descent.space;
    const targets = nearest(descent, hero.x, hero.y, 380, count);

    if (targets.length === 0) {
      return false;
    }

    for (let index = 0; index < count; index += 1) {
      const target = targets[index % targets.length];
      loose(descent, hero, Math.atan2(target.y - hero.y, target.x - hero.x) + (index < targets.length ? 0 : index * 0.4), { kind: 'disc', speed: SHOT_SPEED.disc, radius: ascended ? 14 : 10, power, life: 2.6, pierce: reach });
    }

    descent.events.push({ type: 'arm', arm: 'rebound', x: hero.x, y: hero.y, ascended });
    return true;
  },
});

/**
 * What was loosed flies on, and hits what it meets. A disc turns to the next foe each time.
 *
 * @param {Descent} descent
 */
export function moveShots(descent) {
  const { space, dt, events } = descent;
  const { width, height } = floorOf(descent);

  space.shots = space.shots.filter((shot) => {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.life -= dt;

    if (shot.life <= 0) {
      return false;
    }

    if (shot.x < 0 || shot.x > width || shot.y < 0 || shot.y > height) {
      if (shot.kind !== 'disc') {
        return false;
      }

      // Off the wall, as it should.
      shot.vx = shot.x < 0 ? Math.abs(shot.vx) : shot.x > width ? -Math.abs(shot.vx) : shot.vx;
      shot.vy = shot.y < 0 ? Math.abs(shot.vy) : shot.y > height ? -Math.abs(shot.vy) : shot.vy;
    }

    for (const foe of touching(descent, shot.x, shot.y, shot.radius)) {
      if (shot.hits.includes(foe.id)) {
        continue;
      }

      strike(descent, foe, shot.power, { from: { x: shot.x - shot.vx, y: shot.y - shot.vy }, push: shot.kind === 'disc' ? 150 : 80 });
      shot.pierce -= 1;

      if (shot.pierce < 0) {
        return false;
      }

      if (shot.kind !== 'disc') {
        shot.hits = [...shot.hits, foe.id];
        continue;
      }

      // Only the last one is out of its reach, so it can go back and forth between two.
      shot.hits = [foe.id];
      events.push({ type: 'disc-bounce', x: shot.x, y: shot.y, left: shot.pierce });
      const next = nearest(descent, shot.x, shot.y, 300, 2).find(({ id, hp }) => id !== foe.id && hp > 0);
      const angle = next ? Math.atan2(next.y - shot.y, next.x - shot.x) : Math.atan2(-shot.vy, -shot.vx) + draw(descent, -0.7, 0.7);
      shot.vx = Math.cos(angle) * SHOT_SPEED.disc;
      shot.vy = Math.sin(angle) * SHOT_SPEED.disc;
      shot.life = Math.max(shot.life, 0.9);
      break;
    }

    return true;
  });
}

/**
 * The cards a level brings: three different ones, of arms and gifts the hero can still be given
 * more of. An arm at its top whose partner is there can ascend, and that is always among them.
 *
 * @param {Descent} descent
 * @returns {Card[]}
 */
export function dealCards(descent) {
  const { arms, gifts } = descent.space;
  /** @type {(Card & { weight: number })[]} */
  const deck = [];
  /** @type {Card[]} */
  const hand = [];
  const held = ARM_KINDS.filter((kind) => arms[kind]).length;

  for (const kind of ARM_KINDS) {
    const level = arms[kind] ?? 0;

    if (level === TOP_LEVEL && gifts[descent.rules.arms[kind].partner]) {
      hand.push({ kind, type: 'arm', level: ASCENDED });
    } else if (level > 0 && level < TOP_LEVEL) {
      deck.push({ kind, type: 'arm', level: level + 1, weight: 3 });
    } else if (level === 0 && held < MOST_ARMS) {
      deck.push({ kind, type: 'arm', level: 1, weight: held < 2 ? 5 : 2 });
    }
  }

  for (const kind of GIFT_KINDS) {
    const level = gifts[kind] ?? 0;

    if (level < TOP_LEVEL) {
      // What an arm at hand needs to ascend turns up a little more often.
      const wanted = ARM_KINDS.some((arm) => (arms[arm] ?? 0) >= 3 && descent.rules.arms[arm].partner === kind) && level === 0;
      deck.push({ kind, type: 'gift', level: level + 1, weight: wanted ? 4 : held < 2 ? 1 : 1.8 });
    }
  }

  hand.splice(CARDS);

  while (hand.length < CARDS && deck.length > 0) {
    let share = draw(descent, 0, deck.reduce((sum, { weight }) => sum + weight, 0));
    const index = Math.max(0, deck.findIndex(({ weight }) => (share -= weight) < 0));
    const [{ kind, type, level }] = deck.splice(index, 1);
    hand.push({ kind, type, level });
  }

  return hand.length > 0 ? hand : [{ kind: 'snack', type: 'snack', level: 1 }];
}

/**
 * The hero takes a card.
 *
 * @param {Descent} descent
 * @param {Card} card
 */
export function takeCard(descent, { kind, type, level }) {
  const { space } = descent;
  const { hero } = space;

  if (type === 'arm') {
    space.arms = { ...space.arms, [/** @type {ArmKind} */ (kind)]: level };
    space.ready = { ...space.ready, [/** @type {ArmKind} */ (kind)]: 0 };
  } else if (type === 'gift') {
    const before = gift(descent, 'vigor');
    space.gifts = { ...space.gifts, [/** @type {GiftKind} */ (kind)]: level };
    const more = gift(descent, 'vigor') - before;
    hero.maxHp += more;
    hero.hp += more;
  } else {
    hero.hp = Math.min(hero.maxHp, hero.hp + 40);
  }

  descent.events.push({ type: 'card', kind: /** @type {CardKind} */ (kind), level, x: hero.x, y: hero.y });
}
