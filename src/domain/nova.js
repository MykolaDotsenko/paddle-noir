import { beamOver, bossPhase, burnBeams, fly, isArmored, sendWaves } from './nova-enemies.js';
import { bringOffer, firstOffer, makeOffer, NO_MODULES, NOSE, shipFires, shotFlies } from './nova-arsenal.js';
import { build, draw, multiplier, nextId, rulesOf, shipY } from './nova-flight.js';
import { chargeMeter, isLoaded } from './supers.js';

/**
 * The Nova game: the player's paddle is a starship. It fires by itself, so the player only
 * steers, as in every other mode: out of the way of what comes down the court, and under what is
 * to be shot down. Five sectors, each with a boss at its end; between them the ship is built up
 * with a module of the player's choosing. Skill is flying close: a shot that just misses scores
 * and charges the super, a barrel roll throws shots back, and what goes down leaves stardust to
 * be gathered.
 *
 * This module is the ship and what happens to it: what its shots hit, the stardust and the
 * bonuses, its shield, its rolls and its lives, and what a super does out here. What flies at it
 * is in `nova-enemies.js`, what it fights with in `nova-arsenal.js`. `game.js` runs the game
 * around it: the countdown, pause and the end.
 *
 * @import { Flight, Space } from './nova-flight.js'
 * @import {
 *   DownCause,
 *   Dust,
 *   Enemy,
 *   GameConfig,
 *   GameEvent,
 *   GameState,
 *   Loot,
 *   LootKind,
 *   NovaState,
 *   Shot,
 *   SuperKind,
 * } from './types.js'
 */

export { bossOf, bossPhase, isArmored } from './nova-enemies.js';
export { laneOf, MODULE_KINDS, WINGS } from './nova-arsenal.js';
export { multiplier, shipY } from './nova-flight.js';

/** What falls from a downed enemy, and how often, in shares of a hundred. */
/** @type {readonly (readonly [LootKind, number])[]} */
export const LOOT_SHARES = Object.freeze([['rapid', 36], ['triple', 34], ['shield', 23], ['life', 7]]);

const FIREBALL_RADIUS = 22;
const SPREAD_ARC = 1.1;
const SPREAD_POWER = 2;
const FIREBALL_SPEED = 650;
const PARRIED_SPEED = 720;
const PARRIED_POWER = 3;
// The ship catches a falling bonus this far to either side of its center, and this far up and down.
const CATCH_X = 28;
const CATCH_Y = 24;
/** Stardust drifts down, flies to the ship once it is near, and is caught this close to it. */
const DUST_FALL = 105;
const DUST_PULL = 760;
const DUST_CATCH = 20;
const MOST_DUST = 90;
const DUST_RUN_SECONDS = 0.7;

/**
 * A sector as it starts: nothing in space yet, and modules on their way down for the ship to
 * choose from. The points, the shield, the modules, the chain and the ids carry over from the
 * sector before.
 *
 * @param {GameConfig} config
 * @param {number} sector
 * @param {Partial<Pick<NovaState, 'points' | 'shield' | 'chain' | 'nextId' | 'rapid' | 'triple' | 'modules' | 'aegisIn' | 'rollIn'>>} [carry]
 * @returns {NovaState}
 */
export function sectorState(config, sector, carry = {}) {
  return {
    sector,
    time: 0,
    wave: 0,
    spawned: 0,
    spawnIn: 0,
    sinceSpawn: 0,
    bossSent: false,
    glory: 0,
    enemies: [],
    shots: [],
    fire: [],
    beams: [],
    loot: [],
    dust: [],
    dustRun: 0,
    dustIn: 0,
    offer: null,
    modules: carry.modules ?? NO_MODULES,
    fireIn: 0,
    seekIn: 0,
    wingIn: 0,
    aegisIn: carry.aegisIn ?? 0,
    rapid: carry.rapid ?? 0,
    triple: carry.triple ?? 0,
    shield: carry.shield ?? 0,
    cloak: 0,
    roll: 0,
    rollIn: carry.rollIn ?? 0,
    rollWay: 1,
    invulnerable: 0,
    calm: rulesOf(config).calmSeconds,
    chain: carry.chain ?? 0,
    flawless: true,
    points: carry.points ?? 0,
    nextId: carry.nextId ?? 1,
  };
}

/**
 * @param {GameConfig} config
 * @returns {NovaState | null} the first sector, or null in any other game
 */
export function initialNovaState(config) {
  return config.nova ? { ...sectorState(config, 0), offer: firstOffer() } : null;
}

/**
 * Points for something flown well, times the multiplier.
 *
 * @param {Flight} flight
 * @param {number} worth
 * @returns {number} what it scored
 */
function score(flight, worth) {
  const points = worth * multiplier(flight.space, rulesOf(flight.config));
  flight.space.points += points;
  return points;
}

/**
 * Now and then a downed enemy lets a bonus fall.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 */
function letFall(flight, enemy) {
  const { lootChance } = rulesOf(flight.config);
  const tough = enemy.kind === 'gunship' || enemy.kind === 'lancer' || enemy.kind === 'turret';
  const chance = enemy.kind === 'crystal' ? 1 : enemy.kind === 'boss' ? 0 : tough ? lootChance * 5 : lootChance;

  if (draw(flight, 0, 1) >= chance) {
    return;
  }

  let share = draw(flight, 0, 100);
  const [kind] = LOOT_SHARES.find(([, weight]) => (share -= weight) < 0) ?? LOOT_SHARES[0];

  flight.space.loot.push({ id: nextId(flight), kind, x: enemy.x, y: enemy.y });
  flight.events.push({ type: 'loot-spawn', kind, x: enemy.x, y: enemy.y });
}

/**
 * A downed enemy lets its stardust go.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 */
function shed(flight, enemy) {
  const { dust } = flight.space;

  for (let grain = rulesOf(flight.config).stardust[enemy.kind]; grain > 0 && dust.length < MOST_DUST; grain -= 1) {
    const angle = draw(flight, 0, Math.PI * 2);
    const speed = draw(flight, 40, 90 + enemy.rx * 2);
    dust.push({ id: nextId(flight), x: enemy.x, y: enemy.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
  }
}

/**
 * An enemy is hit: it takes the damage, and when it has none left it goes down. A downed
 * enemy scores, times the multiplier, unless it went down ramming the ship; it charges the
 * super meter; it lets stardust go, and maybe a bonus; a rock splits in two pebbles that fly
 * apart, and a pod blows up.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 * @param {number} power
 * @param {DownCause} by
 */
function damage(flight, enemy, power, by) {
  const { space, events } = flight;
  const index = space.enemies.indexOf(enemy);

  if (index < 0) {
    return;
  }

  const rules = rulesOf(flight.config);
  const layout = rules.sectors[space.sector].boss;
  const dealt = enemy.kind === 'boss' && isArmored(space) ? power * rules.turretArmor : power;
  enemy.hp -= dealt;

  if (enemy.hp > 0) {
    events.push({ type: 'enemy-hit', id: enemy.id, kind: enemy.kind, x: enemy.x, y: enemy.y, hp: enemy.hp });

    if (enemy.kind === 'boss' && layout) {
      const phase = bossPhase(enemy, layout);

      if (phase !== bossPhase({ ...enemy, hp: Math.min(enemy.maxHp, enemy.hp + dealt) }, layout)) {
        events.push({ type: 'boss-rage', phase, last: phase === layout.phases.length - 1, x: enemy.x, y: enemy.y });
      }
    }
    return;
  }

  space.enemies.splice(index, 1);
  const { kind, x, y, rx } = enemy;

  if (by === 'ram') {
    events.push({ type: 'enemy-down', kind, x, y, rx, by, points: 0, multiplier: multiplier(space, rules) });
  } else {
    space.chain += 1;
    const points = score(flight, kind === 'boss' && layout ? layout.worth : rules.worth[kind]);
    flight.charge += rules.chargePerKill;
    events.push({ type: 'enemy-down', kind, x, y, rx, by, points, multiplier: multiplier(space, rules) });
    shed(flight, enemy);
    letFall(flight, enemy);
  }

  if (kind === 'rock') {
    // The pebbles fly apart more than they fall, so that a rock shot just above the ship leaves it
    // a moment to get out from under them.
    for (const side of [-1, 1]) {
      space.enemies.push(build(flight, 'pebble', { x: x + side * 8, y, vx: side * draw(flight, 80, 120), vy: enemy.vy * 0.55, spin: side * 2 }));
    }
  } else if (kind === 'pod') {
    blowUp(flight, x, y);
  } else if (kind === 'boss') {
    fallSilent(flight);
  }
}

/**
 * A pod's fuel goes up: everything near is caught in the blast, other pods too.
 *
 * @param {Flight} flight
 * @param {number} x
 * @param {number} y
 */
function blowUp(flight, x, y) {
  const { blastRadius, blastPower } = rulesOf(flight.config);
  const caught = flight.space.enemies.filter((enemy) => Math.hypot(enemy.x - x, enemy.y - y) <= blastRadius + enemy.rx * 0.6);
  flight.events.push({ type: 'pod-blast', x, y, radius: blastRadius, caught: caught.length });

  for (const enemy of caught) {
    damage(flight, enemy, blastPower, 'blast');
  }
}

/**
 * The boss is down: its fire is gone, whatever it had with it goes up too, and the ship has a
 * moment to gather what it left.
 *
 * @param {Flight} flight
 */
function fallSilent(flight) {
  const { space } = flight;
  space.fire = [];
  space.beams = [];
  space.glory = rulesOf(flight.config).glorySeconds;

  for (const enemy of [...space.enemies]) {
    damage(flight, enemy, enemy.hp, 'blast');
  }
}

/**
 * Whether a point lies within an enemy grown by a radius, the enemy taken as an ellipse.
 *
 * @param {Enemy} enemy
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 */
function inside(enemy, x, y, radius) {
  return ((x - enemy.x) / (enemy.rx + radius)) ** 2 + ((y - enemy.y) / (enemy.ry + radius)) ** 2 <= 1;
}

/**
 * A super out here, fired with a flick of the ship, or when asked for, while the meter is full: a
 * fireball that goes through everything in its way, a zigzag's fan of bolts, thunder that jumps
 * from the ship to the nearest enemies, or a phantom, which keeps the ship out of harm's way a
 * while and fires fast.
 *
 * @param {Flight} flight
 * @param {SuperKind} kind
 */
function fireSuper(flight, kind) {
  const { space, config, state, events } = flight;
  const rules = rulesOf(config);
  const { x } = state.player;
  const y = shipY(config) - NOSE;

  events.push({ type: 'super-fire', kind, x, y });

  switch (kind) {
    case 'fireball':
      space.shots.push({ id: nextId(flight), kind: 'fireball', x, y, vx: 0, vy: -FIREBALL_SPEED, power: rules.fireballPower, radius: FIREBALL_RADIUS, hits: [] });
      return;
    case 'zigzag':
      for (let index = 0; index < rules.spreadCount; index += 1) {
        const angle = -SPREAD_ARC / 2 + (SPREAD_ARC * index) / (rules.spreadCount - 1);
        space.shots.push({ id: nextId(flight), kind: 'spread', x, y, vx: Math.sin(angle) * rules.shotSpeed, vy: -Math.cos(angle) * rules.shotSpeed, power: SPREAD_POWER, radius: 3, hits: [] });
      }
      return;
    case 'thunder': {
      const targets = space.enemies
        .filter((enemy) => enemy.y > 0)
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
        .slice(0, rules.chainTargets);

      events.push({ type: 'chain', x, y, targets: targets.map((enemy) => ({ x: enemy.x, y: enemy.y })) });

      for (const enemy of targets) {
        damage(flight, enemy, rules.chainPower, 'super');
      }
      return;
    }
    case 'phantom':
    default:
      space.cloak = rules.cloakSeconds;
      space.rapid = Math.max(space.rapid, rules.cloakSeconds);
  }
}

/**
 * @param {Space} space
 * @returns {boolean} whether nothing can hit the ship just now
 */
function untouchable(space) {
  return space.cloak > 0 || space.roll > 0 || space.invulnerable > 0 || space.glory > 0;
}

/**
 * The ship is hit. A phantom, a ship in a roll or one just hit takes nothing; a shield takes the
 * hit in its place; otherwise a ship is lost, half of the chain goes with it, and the enemy fire
 * on the court is cleared, as an arcade gives a player a moment to breathe.
 *
 * @param {Flight} flight
 * @returns {boolean} whether it took the hit, shield or ship
 */
function shipHit(flight) {
  const { space, config, state, events } = flight;
  const rules = rulesOf(config);

  if (untouchable(space) || flight.lives === 0) {
    return false;
  }

  const { x } = state.player;
  const y = shipY(config);
  space.flawless = false;

  if (space.shield > 0) {
    space.shield -= 1;
    space.invulnerable = 0.8;
    space.aegisIn = rules.aegisEvery[Math.max(0, space.modules.aegis - 1)];
    events.push({ type: 'shield-save', x, y });
    return true;
  }

  flight.lives -= 1;
  space.invulnerable = rules.invulnerableSeconds;
  space.chain = Math.floor(space.chain / 2);
  flight.mercy = true;
  events.push({ type: 'ship-hit', x, y }, { type: 'life-lost', lives: flight.lives });
  return true;
}

/**
 * What a caught bonus does: rapid fire and the triple shot for a while, a shield that takes
 * one hit, or one more ship.
 *
 * @param {Flight} flight
 * @param {Loot} loot
 */
function catchLoot(flight, loot) {
  const { space } = flight;
  const rules = rulesOf(flight.config);
  flight.events.push({ type: 'loot', kind: loot.kind, x: loot.x, y: loot.y });

  switch (loot.kind) {
    case 'rapid':
      space.rapid = rules.powerSeconds;
      break;
    case 'triple':
      space.triple = rules.powerSeconds;
      break;
    case 'shield':
      space.shield = 1;
      break;
    case 'life':
    default:
      flight.lives = Math.min(flight.lives + 1, rules.maxLives);
  }
}

/**
 * Everything that wears off or comes back with time: bonuses, a roll, the shield.
 *
 * @param {Flight} flight
 * @param {number} deltaSeconds
 */
function tick(flight, deltaSeconds) {
  const { space, state, config, events } = flight;
  space.time += deltaSeconds;

  for (const timer of /** @type {const} */ (['rapid', 'triple', 'cloak', 'invulnerable', 'roll', 'rollIn', 'glory', 'dustIn'])) {
    space[timer] = Math.max(0, space[timer] - deltaSeconds);
  }

  if (space.dustIn === 0) {
    space.dustRun = 0;
  }

  if (space.modules.aegis > 0 && space.shield === 0 && (space.aegisIn -= deltaSeconds) <= 0) {
    space.shield = 1;
    events.push({ type: 'shield-back', x: state.player.x, y: shipY(config) });
  }
}

/**
 * The ship's shots fly, and hit what they meet.
 *
 * @param {Flight} flight
 * @param {number} deltaSeconds
 */
function shotsHit(flight, deltaSeconds) {
  const { space, config } = flight;
  const flown = space.shots;
  space.shots = [];

  for (const shot of flown) {
    /** @type {Shot} */
    const moved = shotFlies(flight, shot, deltaSeconds);
    let spent = false;

    for (const enemy of [...space.enemies]) {
      if (moved.hits.includes(enemy.id) || !inside(enemy, moved.x, moved.y, moved.radius)) {
        continue;
      }

      damage(flight, enemy, moved.power, moved.kind === 'fireball' || moved.kind === 'spread' ? 'super' : 'bolt');

      if (moved.kind === 'fireball' || (moved.pierce ?? 0) > 0) {
        moved.hits = [...moved.hits, enemy.id];
        moved.pierce = Math.max(0, (moved.pierce ?? 0) - 1);
      } else {
        spent = true;
        break;
      }
    }

    if (!spent && moved.y > -moved.radius && moved.y < config.height && moved.x > -moved.radius && moved.x < config.width + moved.radius) {
      space.shots.push(moved);
    }
  }
}

/**
 * The enemies' fire flies. A shot may hit the ship; one that comes near it as it rolls is thrown
 * back; and one that only just misses it scores, and charges its super.
 *
 * @param {Flight} flight
 * @param {{ x: number, y: number }} ship
 * @param {number} deltaSeconds
 */
function fireComes(flight, ship, deltaSeconds) {
  const { space, config, events } = flight;
  const rules = rulesOf(config);
  const incoming = space.fire;
  const reach = rules.shipRadius + rules.enemyShotRadius;
  space.fire = [];

  for (const shot of incoming) {
    const moved = { ...shot, x: shot.x + shot.vx * deltaSeconds, y: shot.y + shot.vy * deltaSeconds };
    const far = Math.hypot(moved.x - ship.x, moved.y - ship.y);

    if (space.roll > 0 && far <= rules.parryReach) {
      const points = score(flight, rules.parryWorth);
      flight.charge += rules.grazeCharge;
      space.shots.push({ id: nextId(flight), kind: 'parried', x: moved.x, y: moved.y, vx: (moved.x - ship.x) * 4, vy: -PARRIED_SPEED, power: PARRIED_POWER, radius: 5, hits: [] });
      events.push({ type: 'parry', x: moved.x, y: moved.y, points });
      continue;
    }

    if (far <= reach && shipHit(flight)) {
      continue;
    }

    if (shot.y <= ship.y && moved.y > ship.y && far > reach && far <= rules.grazeReach && !untouchable(space)) {
      flight.charge += rules.grazeCharge;
      events.push({ type: 'graze', x: moved.x, y: moved.y, points: score(flight, rules.grazeWorth) });
    }

    if (moved.y < config.height + 10 && moved.y > -10 && moved.x > -10 && moved.x < config.width + 10) {
      space.fire.push(moved);
    }
  }
}

/**
 * Bonuses fall, and the ship catches what it flies into.
 *
 * @param {Flight} flight
 * @param {{ x: number, y: number }} ship
 * @param {number} deltaSeconds
 */
function lootFalls(flight, ship, deltaSeconds) {
  const { space, config } = flight;
  const rules = rulesOf(config);
  const falling = space.loot;
  space.loot = [];

  for (const loot of falling) {
    const y = loot.y + rules.lootSpeed * deltaSeconds;

    if (Math.abs(loot.x - ship.x) <= CATCH_X && Math.abs(y - ship.y) <= CATCH_Y) {
      catchLoot(flight, { ...loot, y });
    } else if (y - rules.lootRadius <= config.height) {
      space.loot.push({ ...loot, y });
    }
  }
}

/**
 * Stardust drifts down, and flies to the ship from as far as it draws it: all of it, once a boss
 * is down.
 *
 * @param {Flight} flight
 * @param {{ x: number, y: number }} ship
 * @param {number} deltaSeconds
 */
function dustDrifts(flight, ship, deltaSeconds) {
  const { space, config, events } = flight;
  const rules = rulesOf(config);
  const reach = space.glory > 0 ? Infinity : rules.dustReach + space.modules.tractor * rules.tractorReach;
  /** @type {Dust[]} */
  const left = [];

  for (const grain of space.dust) {
    const [dx, dy] = [ship.x - grain.x, ship.y - grain.y];
    const far = Math.hypot(dx, dy);

    if (far <= DUST_CATCH) {
      space.dustRun += 1;
      space.dustIn = DUST_RUN_SECONDS;
      flight.charge += rules.dustCharge;
      events.push({ type: 'dust', run: space.dustRun, x: grain.x, y: grain.y, points: score(flight, rules.dustWorth) });
      continue;
    }

    const drawn = far <= reach;
    const ease = Math.min(1, (drawn ? 7 : 2.4) * deltaSeconds);
    const vx = grain.vx + ((drawn ? (dx / far) * DUST_PULL : 0) - grain.vx) * ease;
    const vy = grain.vy + ((drawn ? (dy / far) * DUST_PULL : DUST_FALL) - grain.vy) * ease;
    const y = grain.y + vy * deltaSeconds;

    if (y < config.height + 8) {
      left.push({ ...grain, vx, vy, x: Math.min(config.width - 6, Math.max(6, grain.x + vx * deltaSeconds)), y });
    }
  }

  space.dust = left;
}

/**
 * One step of the Nova game, once the ship has moved: the sector sends its waves in, every
 * enemy moves and attacks, the ship fires, shots fly and hit, the ship is hit or not, stardust
 * and bonuses are caught, and a sector whose boss is down is cleared. The state it returns
 * has the lives left; `game.js` ends the game when none are, or when the last sector is clear.
 *
 * @param {GameState} state
 * @param {number} deltaSeconds
 * @param {GameConfig} config
 * @param {GameEvent[]} events
 * @param {{ action?: boolean, roll?: number }} [asked] whether the player has just asked for the
 *   super, and which way for a roll
 * @returns {GameState}
 */
export function advanceNova(state, deltaSeconds, config, events, { action = false, roll = 0 } = {}) {
  const rules = rulesOf(config);
  const before = /** @type {NovaState} */ (state.nova);
  /** @type {Flight} */
  const flight = {
    state,
    space: {
      ...before,
      enemies: before.enemies.map((enemy) => ({ ...enemy })),
      shots: [...before.shots],
      fire: [...before.fire],
      beams: [...before.beams],
      loot: [...before.loot],
      dust: [...before.dust],
    },
    seed: state.seed,
    lives: state.lives,
    charge: 0,
    mercy: false,
    config,
    events,
  };
  const { space } = flight;
  const sector = rules.sectors[space.sector];
  const ship = { x: state.player.x, y: shipY(config) };
  let { meters } = state;

  if (space.time === 0) {
    makeOffer(flight);

    if (!space.offer) {
      events.push({ type: 'sector-start', sector: space.sector });
    }
  }

  tick(flight, deltaSeconds);

  if (roll !== 0 && space.rollIn === 0) {
    space.roll = rules.rollSeconds;
    space.rollIn = rules.rollEvery;
    space.rollWay = Math.sign(roll);
    events.push({ type: 'barrel', way: space.rollWay, x: ship.x, y: ship.y });
  }

  // A super, with a flick of the ship or when it is asked for, while the meter is full.
  if (config.supers.enabled && isLoaded(meters.player) && (action || Math.abs(state.player.vx) >= config.supers.flickSpeed)) {
    const kind = /** @type {SuperKind} */ (meters.player.kind);
    meters = { ...meters, player: { charge: 0, kind } };
    fireSuper(flight, kind);
  }

  bringOffer(flight, deltaSeconds);
  shipFires(flight, deltaSeconds);

  if (space.glory === 0) {
    sendWaves(flight, sector, deltaSeconds);
  }

  for (const enemy of [...space.enemies]) {
    fly(flight, enemy, sector.boss, deltaSeconds);
  }

  burnBeams(flight, deltaSeconds);
  shotsHit(flight, deltaSeconds);
  fireComes(flight, ship, deltaSeconds);

  if (beamOver(space, ship.x, rules.shipRadius * 0.6)) {
    shipHit(flight);
  }

  // An enemy that flies into the ship goes down with the blow, unless it is the boss.
  for (const enemy of [...space.enemies]) {
    if (enemy.kind !== 'boss' && inside(enemy, ship.x, ship.y, rules.shipRadius) && shipHit(flight)) {
      damage(flight, enemy, enemy.hp, 'ram');
    }
  }

  // A ship lost clears the enemies' fire, as an arcade gives a player a moment to breathe.
  if (flight.mercy) {
    space.fire = [];
  }

  // Enemies that got past the ship are gone.
  space.enemies = space.enemies.filter((enemy) => enemy.y - enemy.ry <= config.height);

  lootFalls(flight, ship, deltaSeconds);
  dustDrifts(flight, ship, deltaSeconds);

  const cleared = !space.offer && space.calm === 0 && space.glory === 0 && space.wave >= sector.waves.length && space.enemies.length === 0 && (!sector.boss || space.bossSent);
  /** @type {GameState} */
  let next = { ...state, seed: flight.seed, lives: flight.lives, meters, nova: space };

  if (config.supers.enabled && flight.charge > 0) {
    next = chargeMeter(next, 'player', flight.charge * (1 + space.modules.capacitor * rules.capacitorShare), events);
  }

  return cleared && flight.lives > 0 ? clearSector(next, config, events) : next;
}

/**
 * A sector is clear: a bonus, larger each sector, and another if the ship was never hit in it.
 * After the last one the game is won; otherwise the next sector begins, with modules to choose
 * from. The ship keeps its points, its modules, its shield, its chain and what is left of its
 * bonuses.
 *
 * @param {GameState} state
 * @param {GameConfig} config
 * @param {GameEvent[]} events
 * @returns {GameState}
 */
function clearSector(state, config, events) {
  const rules = rulesOf(config);
  const space = /** @type {NovaState} */ (state.nova);
  const { flawless, sector } = space;
  const bonus = (rules.sectorBonus + (flawless ? rules.flawlessBonus : 0)) * (sector + 1);
  const last = sector + 1 >= rules.sectors.length;
  const points = space.points + bonus;

  events.push({ type: 'sector-clear', sector, bonus, flawless, last });

  if (last) {
    return { ...state, nova: { ...space, points, shots: [], fire: [], loot: [], dust: [] } };
  }

  const { shield, chain, nextId: id, rapid, triple, modules, aegisIn, rollIn } = space;
  return { ...state, nova: sectorState(config, sector + 1, { points, shield, chain, nextId: id, rapid, triple, modules, aegisIn, rollIn }) };
}
