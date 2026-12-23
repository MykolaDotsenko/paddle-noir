import { draw, FLIERS, floorOf, hurt, keepClear, leave, MOST_FOES, nextId, pick, relic, strike } from './abyss-space.js';

/**
 * What lives in the Abyss: how it is sent, how each kind comes at the hero, the Collector, and
 * what is left where one of them goes down.
 *
 * @import { Descent } from './abyss-space.js'
 * @import { Arrival, Foe, FoeKind, Species } from './types.js'
 */

/** Foes come from just outside what the board shows. */
const BEYOND = 500;
/** One left this far behind comes back in from the front. */
const LOST = 760;
/** How fast a throw wears off, per second. */
/** A front of fangles cannot stop, and a tokenjaw is on the run. */
const UNTEMPTED = new Set(/** @type {FoeKind[]} */ (['fangle', 'tokenjaw']));
/** How near a cake they get: a ring of them, with the cake in sight. */
const CAKE_RADIUS = 42;
const DRAG = 7;
/** A gloop comes apart in two halves this much smaller. */
const HALF = 0.66;
const CHAMPION = Object.freeze({ size: 1.9, hp: 14, power: 1.5, speed: 0.92 });
const RUNNER_SECONDS = 17;
/** A soul from this one is one in so many gilded. */
const GILDED_ONE_IN = 24;
/** And so many foes one, which always leaves its own. */
const GILDED_FOE_ONE_IN = 1400;
/** Seconds between souls, and until the first. */
export const SOUL_EVERY = Object.freeze({ first: 14, then: 44 });
const HEART_EVERY = 22;

/** What the Collector does, one after another, in each of its tempers. */
/** @type {readonly (readonly string[])[]} */
const TEMPERS = Object.freeze([
  ['fan', 'slam', 'fan', 'call'],
  ['ring', 'slam', 'drag', 'call', 'fan'],
  ['spiral', 'slam', 'ring', 'drag', 'call'],
]);
const COIN_SPEED = 150;

/**
 * @param {Descent} descent
 * @param {FoeKind} kind
 * @param {number} x
 * @param {number} y
 * @param {{ elite?: boolean, small?: boolean, gilded?: boolean }} [born]
 * @returns {Foe}
 */
export function bear(descent, kind, x, y, { elite = false, small = false, gilded } = {}) {
  const breed = descent.rules.breeds[kind];
  const floor = floorOf(descent);
  const boss = kind === 'collector';
  const size = elite ? CHAMPION.size : small ? HALF : 1;
  const hp = breed.hp * (boss ? 1 : floor.armor) * (elite ? CHAMPION.hp : small ? 0.4 : 1);
  /** @type {Foe} */
  const foe = {
    id: nextId(descent),
    kind,
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    face: Math.atan2(descent.space.hero.y - y, descent.space.hero.x - x),
    r: breed.r * size,
    hp,
    maxHp: hp,
    speed: breed.speed * (elite ? CHAMPION.speed : small ? 1.3 : 1) * draw(descent, 0.92, 1.08),
    power: breed.power * floor.fury * (elite ? CHAMPION.power : 1),
    chill: 0,
    age: 0,
    stage: 0,
    actIn: draw(descent, 1, 2.4),
    turns: 0,
    elite,
    gilded: gilded ?? (!boss && !small && draw(descent, 0, GILDED_FOE_ONE_IN) < 1),
    small,
  };

  descent.space.foes.push(foe);
  return foe;
}

/**
 * A spot just out of sight, on the floor, and more often than not ahead of the hero.
 *
 * @param {Descent} descent
 * @param {number} [angle]
 * @returns {{ x: number, y: number }}
 */
function beyond(descent, angle) {
  const { hero } = descent.space;
  const { width, height } = floorOf(descent);
  let best = { x: 20, y: 20 };
  let farthest = -1;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const way = angle === undefined || attempt > 0 ? draw(descent, 0, Math.PI * 2) : angle;
    // The board is taller than it is wide, so what comes from the side has less far to come.
    const reach = BEYOND * (1 - 0.36 * Math.cos(way) ** 2);
    const x = Math.min(width - 20, Math.max(20, hero.x + Math.cos(way) * reach));
    const y = Math.min(height - 20, Math.max(20, hero.y + Math.sin(way) * reach));
    const away = Math.hypot((x - hero.x) / 0.64, y - hero.y);

    if (away > farthest) {
      [best, farthest] = [{ x, y }, away];
    }

    if (away > BEYOND * 0.9) {
      break;
    }
  }

  return best;
}

/**
 * @param {Descent} descent
 * @param {Arrival} arrival
 */
function send(descent, { what, kind, count = 1 }) {
  const { space, events, rules } = descent;
  const { name } = rules.breeds[kind];

  if (what !== 'surge') {
    const { x, y } = beyond(descent);
    const foe = bear(descent, kind, x, y, { elite: what === 'champion' });
    foe.actIn = what === 'runner' ? RUNNER_SECONDS : foe.actIn;
    events.push({ type: 'foe-arrive', id: foe.id, kind, name, x: foe.x, y: foe.y });
    return;
  }

  events.push({ type: 'surge', name });

  if (kind === 'fangle') {
    // They cross the floor from one side to the other, in a front.
    const way = draw(descent, 0, Math.PI * 2);
    const { hero } = space;

    for (let index = 0; index < count; index += 1) {
      const row = Math.floor(index / 8);
      const aside = (index % 8 - 3.5) * 52 + (row % 2) * 26;
      const back = 440 + row * 70;
      const foe = bear(descent, kind, hero.x - Math.cos(way) * back - Math.sin(way) * aside, hero.y - Math.sin(way) * back + Math.cos(way) * aside);
      foe.face = way;
    }
    return;
  }

  // They close in from all round, with a gap to slip out by.
  const gap = draw(descent, 0, Math.PI * 2);

  for (let index = 0; index < count && space.foes.length < MOST_FOES; index += 1) {
    const { x, y } = beyond(descent, gap + 0.5 + (index / count) * (Math.PI * 2 - 1));
    bear(descent, kind, x, y);
  }
}

/**
 * Sends what the floor has to send: enough of its herds to keep it as crowded as it should be by
 * now, and its champions and surges when their time comes. Once the hatch is open they come
 * thicker and thicker, so nobody stays for good.
 *
 * @param {Descent} descent
 */
export function sendFoes(descent) {
  const { space, dt } = descent;
  const { seconds, crowd, herds, arrivals, boss } = floorOf(descent);

  while (space.sent < arrivals.length && arrivals[space.sent].at <= space.time) {
    send(descent, arrivals[space.sent]);
    space.sent += 1;
  }

  space.spawnIn -= dt;

  if (space.spawnIn > 0) {
    return;
  }

  const boss1 = boss ? space.foes.find(({ kind }) => kind === 'collector') : undefined;
  const share = boss ? 1 - (boss1 ? boss1.hp / boss1.maxHp : 1) : space.time / seconds;
  const wanted = Math.min(MOST_FOES - 20, crowd[0] + (crowd[1] - crowd[0]) * share);
  const missing = wanted - space.foes.length;
  space.spawnIn = missing > 40 ? 0.05 : missing > 20 ? 0.09 : missing > 8 ? 0.22 : 0.5;

  if (missing < 1) {
    return;
  }

  const about = herds.filter(({ from }) => from <= space.time);
  const { kind } = pick(descent, about);
  const { x, y } = beyond(descent);

  // The small ones come in handfuls.
  for (let index = kind === 'glimmit' ? 3 : kind === 'skitter' ? 2 : 1; index > 0; index -= 1) {
    bear(descent, kind, x + draw(descent, -26, 26), y + draw(descent, -26, 26));
  }
}

/** The Collector takes its seat. @param {Descent} descent */
export function seatBoss(descent) {
  const { width } = floorOf(descent);
  const boss = bear(descent, 'collector', width / 2, 300, { gilded: false });
  boss.actIn = 2.6;
  descent.events.push({ type: 'foe-arrive', id: boss.id, kind: 'collector', name: descent.rules.breeds.collector.name, x: boss.x, y: boss.y });
}

/**
 * @param {Descent} descent
 * @param {Foe} foe
 * @param {number} angle
 * @param {number} speed
 * @param {{ radius?: number, life?: number, from?: number }} [shape]
 */
function shoot(descent, foe, angle, speed, { radius = 7, life = 5, from = foe.r * 0.8 } = {}) {
  descent.space.fire.push({
    id: nextId(descent),
    x: foe.x + Math.cos(angle) * from,
    y: foe.y + Math.sin(angle) * from,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius,
    power: foe.power * 0.8,
    life,
  });
}

/**
 * How each kind comes on: where it heads, and how fast.
 *
 * @param {Descent} descent
 * @param {Foe} foe
 * @returns {number} the share of its speed it goes ahead with, less than nothing to back away
 */
function behave(descent, foe) {
  const { space, dt, events } = descent;
  const { hero } = space;
  const dx = hero.x - foe.x;
  const dy = hero.y - foe.y;
  const away = Math.hypot(dx, dy) || 1;
  const toHero = Math.atan2(dy, dx);
  foe.actIn -= dt;

  switch (foe.kind) {
    case 'fangle':
      // Straight on, whatever happens, and gone once it is past.
      return 1;
    case 'skitter':
      // A dash and a rest, a dash and a rest.
      foe.face = toHero;
      if (foe.actIn <= 0) {
        foe.stage = 1 - foe.stage;
        foe.actIn = foe.stage === 1 ? 0.45 : draw(descent, 0.7, 1.2);
      }
      return foe.stage === 1 ? 0.25 : 1.15;
    case 'coilback':
      foe.face = toHero;
      if (foe.actIn <= 0 && away < 420) {
        const count = foe.elite ? 5 : 1;
        for (let index = 0; index < count; index += 1) {
          shoot(descent, foe, toHero + (index - (count - 1) / 2) * 0.3, 135);
        }
        foe.actIn = foe.elite ? 1.9 : draw(descent, 3, 4);
        foe.turns += 1;
        events.push({ type: 'foe-shot', kind: foe.kind, x: foe.x, y: foe.y, count });
      }
      return away < 190 ? -0.5 : away < 250 ? 0 : 1;
    case 'emberling':
      if (foe.stage === 0) {
        foe.face = toHero;
        if (away < 165 && foe.actIn <= 0) {
          // It glows, and then it goes, straight at where the hero was.
          foe.stage = 1;
          foe.actIn = 0.55;
        }
        return 1;
      }
      if (foe.stage === 1) {
        foe.face = toHero;
        if (foe.actIn <= 0) {
          foe.stage = 2;
          foe.actIn = 0.5;
          foe.turns += 1;
        }
        return 0;
      }
      if (foe.actIn <= 0) {
        foe.stage = 0;
        foe.actIn = 1.6;
      }
      return 4.6;
    case 'tokenjaw':
      // It has a chest to carry off, and wants nothing to do with the hero.
      foe.face = toHero + Math.PI + Math.sin(foe.age * 2.1 + foe.id) * 0.9;
      return away < 330 ? 1 : 0.35;
    default:
      foe.face = toHero;
      return 1;
  }
}

/**
 * There is cake: nobody has eyes for anything else.
 *
 * @param {Foe} foe
 * @param {{ x: number, y: number }} cake
 * @returns {number} as `behave` does
 */
function feast(foe, cake) {
  foe.face = Math.atan2(cake.y - foe.y, cake.x - foe.x);
  // Whatever it was about to do can wait.
  foe.stage = 0;
  foe.actIn = Math.max(foe.actIn, 0.8);
  const short = Math.hypot(cake.x - foe.x, cake.y - foe.y) - foe.r - CAKE_RADIUS;
  // Those behind push, and nobody wants to end up in it.
  return short > 0 ? 1.5 : short < -8 ? -1.5 : 0;
}

/**
 * The Collector: it drifts after the hero, and does one thing after another, faster and worse as
 * it loses its patience.
 *
 * @param {Descent} descent
 * @param {Foe} boss
 * @returns {number}
 */
function collect(descent, boss) {
  const { space, dt, events } = descent;
  const { hero } = space;
  const toHero = Math.atan2(hero.y - boss.y, hero.x - boss.x);
  const temper = temperOf(boss);
  const act = TEMPERS[temper][boss.turns % TEMPERS[temper].length];
  const before = boss.actIn;
  boss.actIn -= dt;
  boss.face = toHero;

  /** @param {number} every seconds @returns {boolean} whether that long has passed again since it began */
  const beat = (every) => Math.floor(before / every) !== Math.floor(boss.actIn / every);
  /** @param {number} seconds until it does the next */
  const rest = (seconds) => {
    boss.stage = 0;
    boss.turns += 1;
    boss.actIn = seconds * (1 - temper * 0.2);
  };

  if (boss.stage === 0) {
    if (boss.actIn <= 0) {
      boss.stage = 1;
      boss.actIn = act === 'drag' ? 2.6 : act === 'spiral' ? 3.2 : 0.7;
      events.push({ type: 'boss-act', act, x: boss.x, y: boss.y });
    }
    return Math.hypot(hero.x - boss.x, hero.y - boss.y) > boss.r + 60 ? 1 : 0;
  }

  switch (act) {
    case 'fan':
      if (boss.actIn <= 0) {
        const count = 7 + temper * 2;
        for (let index = 0; index < count; index += 1) {
          shoot(descent, boss, toHero + (index - (count - 1) / 2) * 0.2, COIN_SPEED * 1.15, { radius: 9 });
        }
        events.push({ type: 'foe-shot', kind: boss.kind, x: boss.x, y: boss.y, count });
        rest(1.7);
      }
      return 0;
    case 'ring':
      if (boss.actIn <= 0) {
        const count = 22;
        const gap = draw(descent, 0, Math.PI * 2);
        // A ring all round, with two ways through.
        for (let index = 0; index < count; index += 1) {
          if (index % 11 > 2) {
            shoot(descent, boss, gap + (index / count) * Math.PI * 2, COIN_SPEED, { radius: 9 });
          }
        }
        events.push({ type: 'foe-shot', kind: boss.kind, x: boss.x, y: boss.y, count });
        rest(1.6);
      }
      return 0;
    case 'spiral':
      if (beat(0.16)) {
        for (const arm of [0, 1, 2]) {
          shoot(descent, boss, boss.actIn * 1.5 + (arm / 3) * Math.PI * 2, COIN_SPEED * 0.9, { radius: 9 });
        }
        events.push({ type: 'foe-shot', kind: boss.kind, x: boss.x, y: boss.y, count: 3 });
      }
      if (boss.actIn <= 0) {
        rest(1.8);
      }
      return 0;
    case 'slam':
      if (boss.actIn <= 0) {
        const count = 4 + temper * 2;
        for (let index = 0; index < count; index += 1) {
          // One on the hero, the rest round them.
          const way = draw(descent, 0, Math.PI * 2);
          const out = index === 0 ? 0 : draw(descent, 100, 250);
          foretell(descent, hero.x + Math.cos(way) * out, hero.y + Math.sin(way) * out, 62, 1 + index * 0.12, boss.power);
        }
        rest(2.3);
      }
      return 0;
    case 'drag': {
      // It breathes in. A hero who walks away from it holds their own.
      const away = Math.hypot(boss.x - hero.x, boss.y - hero.y) || 1;
      if (away > boss.r + 24) {
        hero.x += ((boss.x - hero.x) / away) * 105 * dt;
        hero.y += ((boss.y - hero.y) / away) * 105 * dt;
      }
      if (boss.actIn <= 0) {
        foretell(descent, boss.x, boss.y, boss.r + 74, 0.75, boss.power);
        rest(2.2);
      }
      return 0;
    }
    default:
      if (boss.actIn <= 0) {
        for (let index = 0; index < 7 + temper * 3 && space.foes.length < MOST_FOES; index += 1) {
          const way = (index / (7 + temper * 3)) * Math.PI * 2;
          bear(descent, index % 3 === 2 ? 'skitter' : 'glimmit', boss.x + Math.cos(way) * (boss.r + 20), boss.y + Math.sin(way) * (boss.r + 20));
        }
        rest(1.9);
      }
      return 0;
  }
}

/** @param {Pick<Foe, 'hp' | 'maxHp'>} boss @returns {number} which of its tempers it is in, from 0 */
export function temperOf({ hp, maxHp }) {
  return Math.min(TEMPERS.length - 1, Math.floor((1 - Math.max(0, hp) / maxHp) * TEMPERS.length));
}

/**
 * Shows where something is about to come down.
 *
 * @param {Descent} descent
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} seconds
 * @param {number} power
 */
function foretell(descent, x, y, r, seconds, power) {
  descent.space.omens.push({ id: nextId(descent), x, y, r, left: seconds, total: seconds, power });
  descent.events.push({ type: 'omen', x, y, r });
}

/**
 * Every foe takes its step, keeps clear of the next, and hurts the hero if it reaches them.
 *
 * @param {Descent} descent
 */
export function moveFoes(descent) {
  const { space, dt } = descent;
  const { hero } = space;
  const thorns = relic(descent, 'thorns');
  const wear = Math.exp(-DRAG * dt);
  const dancing = space.disco > 0;
  const { cake } = space;

  for (const foe of space.foes) {
    const pace = foe.kind === 'collector' ? collect(descent, foe) : dancing ? 0 : cake && !UNTEMPTED.has(foe.kind) ? feast(foe, cake) : behave(descent, foe);
    const step = foe.speed * pace * (foe.chill > 0 ? 0.45 : 1) * dt;
    foe.age += dt;
    foe.chill = Math.max(0, foe.chill - dt);
    foe.x += Math.cos(foe.face) * step + foe.vx * dt;
    foe.y += Math.sin(foe.face) * step + foe.vy * dt;
    foe.vx *= wear;
    foe.vy *= wear;

    if (foe.kind === 'fangle') {
      continue;
    }

    if (!FLIERS.has(foe.kind)) {
      keepClear(descent, foe, foe.r * 0.8);
    }

    if (foe.kind !== 'collector' && Math.hypot(foe.x - hero.x, foe.y - hero.y) > LOST) {
      const { x, y } = beyond(descent);
      Object.assign(foe, { x, y, px: x, py: y });
    }
  }

  spread(descent);

  if (dancing || cake) {
    // Nobody means any harm on a dance floor, or with cake about.
    return;
  }

  for (const foe of space.foes) {
    if ((foe.x - hero.x) ** 2 + (foe.y - hero.y) ** 2 < (foe.r * 0.82 + HERO_RADIUS) ** 2 && foe.hp > 0 && hurt(descent, foe.power, foe.kind) && thorns > 0) {
      strike(descent, foe, thorns, { from: hero, push: 260 });
    }
  }
}

/** The hero as they are hit, smaller than they are drawn. */
export const HERO_RADIUS = 11;

/**
 * Foes that have run into each other step apart, so a crowd is a crowd and not a pile. Half of
 * them look about them at each step, which is often enough.
 *
 * @param {Descent} descent
 */
function spread({ space, cells }) {
  const half = Math.floor(space.clock * 120) % 2;

  for (const cell of cells.values()) {
    for (let index = half; index < cell.length; index += 2) {
      const foe = cell[index];

      if (FLIERS.has(foe.kind)) {
        continue;
      }

      for (const other of cell) {
        if (other === foe || FLIERS.has(other.kind)) {
          continue;
        }

        const dx = foe.x - other.x;
        const dy = foe.y - other.y;
        const apart = (foe.r + other.r) * 0.86;
        const far = dx * dx + dy * dy;

        if (far < apart * apart && far > 0.0001) {
          const away = Math.sqrt(far);
          // The heavier one gives less way.
          const share = ((apart - away) / away) * 0.5 * (other.r / (foe.r + other.r));
          foe.x += dx * share;
          foe.y += dy * share;
        }
      }
    }
  }
}

/**
 * What the foes have thrown flies, and what was foretold comes down.
 *
 * @param {Descent} descent
 */
export function moveFire(descent) {
  const { space, dt, events } = descent;
  const { hero } = space;
  const { width, height, boss } = floorOf(descent);
  // Only these two throw anything.
  const by = boss ? 'collector' : 'coilback';

  space.fire = space.fire.filter((shot) => {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.life -= dt;

    if ((shot.x - hero.x) ** 2 + (shot.y - hero.y) ** 2 < (shot.radius + HERO_RADIUS) ** 2 && hurt(descent, shot.power, by)) {
      return false;
    }

    return shot.life > 0 && shot.x > 0 && shot.y > 0 && shot.x < width && shot.y < height;
  });

  space.omens = space.omens.filter((omen) => {
    omen.left -= dt;

    if (omen.left > 0) {
      return true;
    }

    events.push({ type: 'omen-burst', x: omen.x, y: omen.y, r: omen.r });

    if ((omen.x - hero.x) ** 2 + (omen.y - hero.y) ** 2 < (omen.r + HERO_RADIUS * 0.5) ** 2) {
      hurt(descent, omen.power, by);
    }

    return false;
  });
}

/**
 * Takes away the foes that are down, with what each leaves behind, and those that have got away.
 *
 * @param {Descent} descent
 */
export function clearFallen(descent) {
  const { space, events, rules } = descent;
  /** @type {Foe[]} */
  const fallen = [];

  space.foes = space.foes.filter((foe) => {
    if (foe.hp <= 0) {
      fallen.push(foe);
      return false;
    }

    // A front of fangles flies on until it is out of sight; a runner gets away in the end.
    const gone = foe.kind === 'fangle'
      ? foe.age > 2 && Math.hypot(foe.x - space.hero.x, foe.y - space.hero.y) > 560
      : foe.kind === 'tokenjaw' && foe.actIn <= 0;

    if (gone && foe.kind === 'tokenjaw') {
      events.push({ type: 'foe-gone', kind: foe.kind, x: foe.x, y: foe.y });
    }

    return !gone;
  });

  for (const foe of fallen) {
    const { kind, x, y, r, elite, gilded } = foe;
    const breed = rules.breeds[kind];
    space.kills += 1;
    space.points += Math.round(breed.worth * (elite ? 10 : foe.small ? 0.4 : 1) * (1 + space.floor * 0.5));
    events.push({ type: 'foe-down', id: foe.id, kind, x, y, r, elite, gilded });
    // Whoever goes home dancing tips double.
    shed(descent, x, y, breed.glints * (elite ? 9 : 1) * (space.disco > 0 ? 2 : 1), r);

    if (kind === 'collector') {
      leave(descent, 'chest', x, y + 30);
      continue;
    }

    if (kind === 'gloop' && !foe.small && !elite) {
      for (const side of [-1, 1]) {
        bear(descent, 'gloop', x + side * 10, y, { small: true }).vx = side * 160;
      }
    }

    const relicFuse = relic(descent, 'fuse');

    if (relicFuse > 0 && space.kills % 15 === 0) {
      space.hero.hp = Math.min(space.hero.maxHp, space.hero.hp + relicFuse);
    }

    if (elite || kind === 'tokenjaw') {
      leave(descent, 'chest', x, y);
    }

    leaveSoul(descent, foe);

    if (space.heartIn <= 0) {
      space.heartIn = HEART_EVERY;
      leave(descent, 'heart', x + draw(descent, -20, 20), y + draw(descent, -20, 20));
    }
  }
}

/**
 * Every so often the next to fall leaves its soul, and so does every gilded one, now and then a
 * champion, and a tokenjaw as a rule. One of a kind not at the hero's side yet is the likelier.
 *
 * @param {Descent} descent
 * @param {Foe} foe
 */
function leaveSoul(descent, { kind, x, y, elite, gilded, small }) {
  const { space } = descent;
  const due = space.soulIn <= 0 && !small && (!space.friends.some(({ species }) => species === kind) || draw(descent, 0, 1) < 0.3);
  const sure = gilded || (kind === 'tokenjaw' && draw(descent, 0, 1) < 0.7) || (elite && draw(descent, 0, 1) < 0.45);

  if ((!due && !sure) || space.finds.some((find) => find.kind === 'soul' && !sure)) {
    return;
  }

  space.soulIn = due ? SOUL_EVERY.then : space.soulIn;
  leave(descent, 'soul', x, y - (elite ? 34 : 0), { species: /** @type {Species} */ (kind), gilded: gilded || draw(descent, 0, GILDED_ONE_IN) < 1 });
}

/** Glints lying about at once, at most: past that the nearest grows instead. */
const MOST_GLINTS = 130;

/**
 * @param {Descent} descent
 * @param {number} x
 * @param {number} y
 * @param {number} count
 * @param {number} r
 */
function shed(descent, x, y, count, r) {
  const { glints } = descent.space;

  if (count <= 0) {
    return;
  }

  // A few large ones rather than many small.
  const pieces = Math.min(count, count > 8 ? 9 : count > 3 ? 2 : 1);

  for (let index = 0; index < pieces; index += 1) {
    const worth = count / pieces;

    if (glints.length >= MOST_GLINTS) {
      const last = glints[(descent.space.kills * 7 + index) % glints.length];
      glints[glints.indexOf(last)] = { ...last, worth: last.worth + worth };
    } else {
      const spreadOut = pieces > 1 ? r + 8 : 4;
      glints.push({ id: nextId(descent), x: x + draw(descent, -spreadOut, spreadOut), y: y + draw(descent, -spreadOut, spreadOut), worth, drawn: false });
    }
  }
}
