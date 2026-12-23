import { nextRandom } from './random.js';

/**
 * What every part of the Abyss game shares: one step's changes to a floor while they are being
 * gathered, chance, ids, who is near what, and what the hero's gifts and relics add up to.
 *
 * @import {
 *   AbyssConfig,
 *   AbyssState,
 *   Find,
 *   FindKind,
 *   Foe,
 *   FoeKind,
 *   FoeShot,
 *   Friend,
 *   GameConfig,
 *   GameEvent,
 *   GiftKind,
 *   Glint,
 *   Hero,
 *   HeroShot,
 *   Omen,
 *   Puddle,
 *   Species,
 * } from './types.js'
 *
 * @typedef {AbyssState & { hero: Hero, foes: Foe[], friends: Friend[], shots: HeroShot[], fire: FoeShot[], omens: Omen[], puddles: Puddle[], glints: Glint[], finds: Find[] }} Space
 *
 * @typedef {object} Descent one step's changes to a floor, gathered before they become a state
 * @property {Space} space
 * @property {number} seed
 * @property {number} dt seconds the step lasts
 * @property {GameConfig} config
 * @property {AbyssConfig} rules
 * @property {GameEvent[]} events
 * @property {Map<number, Foe[]>} cells the foes by the square of the floor they are in
 */

/** The side of a square that foes are looked up by: no foe but a boss is wider. */
const CELL = 90;
const ROW = 4096;
/** Kinds that pass over whatever stands on the floor. */
/** @type {ReadonlySet<FoeKind>} */
export const FLIERS = new Set(/** @type {FoeKind[]} */ (['fangle', 'collector']));
/** Kinds nothing throws back. */
/** @type {ReadonlySet<FoeKind>} */
const ROOTED = new Set(/** @type {FoeKind[]} */ (['wardstone', 'collector']));
export const MOST_FOES = 230;

/**
 * @param {Descent} descent
 * @param {number} min
 * @param {number} max
 */
export function draw(descent, min, max) {
  const roll = nextRandom(descent.seed);
  descent.seed = roll.seed;
  return min + roll.value * (max - min);
}

/**
 * One of several, each as likely as its weight.
 *
 * @template {{ weight: number }} T
 * @param {Descent} descent
 * @param {readonly T[]} among at least one
 * @returns {T}
 */
export function pick(descent, among) {
  let share = draw(descent, 0, among.reduce((sum, { weight }) => sum + weight, 0));
  return among.find(({ weight }) => (share -= weight) < 0) ?? among[among.length - 1];
}

/** @param {Descent} descent */
export function nextId({ space }) {
  space.nextId += 1;
  return space.nextId - 1;
}

/** @param {Pick<Descent, 'space' | 'rules'>} descent */
export const floorOf = ({ space, rules }) => rules.floors[space.floor];

/**
 * @param {Pick<Descent, 'space' | 'rules'>} descent
 * @param {GiftKind} kind
 * @returns {number} what the hero's gift of that kind adds, 0 without it
 */
export const gift = ({ space, rules }, kind) => (space.gifts[kind] ?? 0) * rules.gifts[kind].amount;

/**
 * @param {Pick<Descent, 'rules'>} descent
 * @param {string} id
 * @returns {number} what a relic does at the level the hero wears it at, 0 without it
 */
export function relic({ rules }, id) {
  const level = rules.loadout.relics[id] ?? 0;
  return level > 0 ? rules.relics.find((candidate) => candidate.id === id)?.amount[level - 1] ?? 0 : 0;
}

/** The most naps that still do any good. */
export const MOST_REST = 5;
/** What each is good for: a hero who has lost sets out again fresher, until they have won. */
export const REST = Object.freeze({ health: 20, might: 0.1 });

/** @param {Descent} descent @returns {number} what every hit of the hero's is multiplied by */
export const mightOf = (descent) => 1 + gift(descent, 'might') + relic(descent, 'knuckle') / 100 + descent.rules.loadout.rest * REST.might;

/** @param {Descent} descent @returns {number} what the time between strikes is multiplied by */
export const hasteOf = (descent) => (1 - gift(descent, 'haste')) * (1 - relic(descent, 'coil') / 100);

/** @param {Descent} descent @returns {number} what a friend's hits are multiplied by: they grow with the hero */
export const bondOf = (descent) => (1 + gift(descent, 'bond') + relic(descent, 'whistle') / 100) * (1 + descent.space.level * 0.05);

/** @param {number} x @param {number} y */
const cellAt = (x, y) => Math.floor(y / CELL) * ROW + Math.floor(x / CELL);

/**
 * Notes which square each foe is in. A boss, wider than a square, is noted in all it covers.
 *
 * @param {Descent} descent
 */
export function chart({ space, cells }) {
  cells.clear();

  for (const foe of space.foes) {
    const reach = foe.r > CELL / 2 ? foe.r : 0;

    for (let y = foe.y - reach; y <= foe.y + reach; y += CELL) {
      for (let x = foe.x - reach; x <= foe.x + reach; x += CELL) {
        const key = cellAt(x, y);
        const cell = cells.get(key);

        if (cell) {
          cell.push(foe);
        } else {
          cells.set(key, [foe]);
        }
      }
    }
  }
}

/**
 * The foes that touch a circle.
 *
 * @param {Descent} descent
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @returns {Foe[]}
 */
export function touching({ cells }, x, y, r) {
  /** @type {Foe[]} */
  const found = [];
  const reach = r + CELL / 2;
  const right = Math.floor((x + reach) / CELL);
  const bottom = Math.floor((y + reach) / CELL);

  for (let row = Math.floor((y - reach) / CELL); row <= bottom; row += 1) {
    for (let column = Math.floor((x - reach) / CELL); column <= right; column += 1) {
      for (const foe of cells.get(row * ROW + column) ?? []) {
        if (foe.hp > 0 && (foe.x - x) ** 2 + (foe.y - y) ** 2 <= (r + foe.r) ** 2 && !(foe.r > CELL / 2 && found.includes(foe))) {
          found.push(foe);
        }
      }
    }
  }

  return found;
}

/**
 * The foes nearest a point, the nearest first.
 *
 * @param {Descent} descent
 * @param {number} x
 * @param {number} y
 * @param {number} reach
 * @param {number} count
 * @returns {Foe[]}
 */
export function nearest(descent, x, y, reach, count) {
  const found = touching(descent, x, y, reach);
  /** @param {Foe} foe */
  const far = (foe) => Math.hypot(foe.x - x, foe.y - y) - foe.r;

  if (count === 1) {
    let [best, least] = [found[0], Infinity];

    for (const foe of found) {
      const away = far(foe);

      if (away < least) {
        [best, least] = [foe, away];
      }
    }

    return best ? [best] : [];
  }

  return found.sort((a, b) => far(a) - far(b)).slice(0, count);
}

/**
 * A foe is hit: it takes the damage, and is thrown back a little unless it stands too firmly.
 * What becomes of one with nothing left is settled at the end of the step.
 *
 * @param {Descent} descent
 * @param {Foe} foe
 * @param {number} power
 * @param {{ from?: { x: number, y: number }, push?: number, chill?: number }} [how]
 */
export function strike({ events }, foe, power, { from, push = 0, chill = 0 } = {}) {
  if (foe.hp <= 0) {
    return;
  }

  foe.hp -= power;
  foe.chill = Math.max(foe.chill, foe.kind === 'collector' ? chill * 0.25 : chill);

  if (from && push > 0 && !ROOTED.has(foe.kind)) {
    const away = Math.hypot(foe.x - from.x, foe.y - from.y) || 1;
    const thrown = foe.elite ? push * 0.25 : push;
    foe.vx += ((foe.x - from.x) / away) * thrown;
    foe.vy += ((foe.y - from.y) / away) * thrown;
  }

  events.push({ type: 'foe-hit', id: foe.id, kind: foe.kind, x: foe.x, y: foe.y, r: foe.r });
}

/**
 * @param {Descent} descent
 * @param {FindKind} kind
 * @param {number} x
 * @param {number} y
 * @param {{ species?: Species | null, gilded?: boolean }} [whose]
 */
export function leave(descent, kind, x, y, { species = null, gilded = false } = {}) {
  const { width, height } = floorOf(descent);
  const at = { x: Math.min(width - 40, Math.max(40, x)), y: Math.min(height - 40, Math.max(40, y)) };
  descent.space.finds.push({ id: nextId(descent), kind, ...at, species, gilded });
  descent.events.push({ type: 'find-spawn', kind, ...at });
}

/**
 * @param {Descent} descent
 * @param {number} amount
 */
export function heal({ space, events }, amount) {
  const { hero } = space;
  const before = hero.hp;
  hero.hp = Math.min(hero.maxHp, hero.hp + amount);

  if (hero.hp - before >= 1) {
    events.push({ type: 'hero-heal', x: hero.x, y: hero.y, amount: Math.round(hero.hp - before) });
  }
}

/**
 * The hero is hurt, unless something keeps them from it. After a hit they are safe for a moment.
 *
 * @param {Descent} descent
 * @param {number} power
 * @param {import('./types.js').FoeKind} by
 * @returns {boolean} whether it was felt, by them or by their shield
 */
export function hurt({ space, events }, power, by) {
  const { hero } = space;

  if (hero.safe > 0 || hero.hp <= 0 || space.glory > 0 || power <= 0) {
    return false;
  }

  if (hero.shield > 0) {
    hero.shield -= 1;
    hero.safe = 0.8;
    events.push({ type: 'hero-block', x: hero.x, y: hero.y });
    return true;
  }

  hero.hp = Math.max(0, hero.hp - power);
  hero.safe = 0.65;
  space.hurtBy = by;
  events.push({ type: 'hero-hit', x: hero.x, y: hero.y, hp: hero.hp });
  return true;
}

/**
 * Moves something round out of whatever it has walked into, and keeps it on the floor.
 *
 * @param {Descent} descent
 * @param {{ x: number, y: number }} body
 * @param {number} r
 */
export function keepClear(descent, body, r) {
  const { width, height } = floorOf(descent);

  for (const post of descent.space.posts) {
    const dx = body.x - post.x;
    const dy = body.y - post.y;
    const reach = post.r + r;

    if (Math.abs(dx) < reach && Math.abs(dy) < reach) {
      const away = Math.hypot(dx, dy) || 1;

      if (away < reach) {
        body.x = post.x + (dx / away) * reach;
        body.y = post.y + (dy / away) * reach;
      }
    }
  }

  body.x = Math.min(width - r, Math.max(r, body.x));
  body.y = Math.min(height - r, Math.max(r, body.y));
}
