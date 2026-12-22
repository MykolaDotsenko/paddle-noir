import { build, BUILD, draw, heatOf, nextId, rulesOf, shipY, speedOf } from './nova-flight.js';

/**
 * Everything that flies at the ship in the Nova game: how a sector sends its waves in, how each
 * kind of enemy moves and attacks, and how a boss fights. Every attack that is quick shows where
 * it will strike before it does: a dart hangs and aims before it dives, and a beam is a thin line
 * before it is lit.
 *
 * @import { Flight, Space } from './nova-flight.js'
 * @import { Beam, BossAttack, BossLayout, Enemy, NovaState, SectorLayout, Wave } from './types.js'
 */

const TAU = Math.PI * 2;
// A drone weaves this often, in radians a second, and fires no nearer the ship than this.
const WEAVE = 1.4;
const HOLD_FIRE = 230;
const GUNSHIP_STRAFE = 60;
const GUNSHIP_SPREAD = 0.22;
/** A dart hangs this long before it dives, and for the last of it no longer turns. */
const DART_AIM = 0.95;
const DART_SET = 0.3;
const DART_DIVE = 600;
const LANCER_SLIDE = 75;
const LANCER_REST = 2.4;
const TURRET_REST = Object.freeze([2.4, 3.8]);
/** A wall's gap is this many of its shots wide. */
const WALL_GAP = 2;
const SPIRAL_TURN = 1.35;

/**
 * @param {NovaState} space
 * @returns {Enemy | null} the boss, while it is in space
 */
export function bossOf(space) {
  return space.enemies.find((enemy) => enemy.kind === 'boss') ?? null;
}

/**
 * @param {Pick<Enemy, 'hp' | 'maxHp'>} boss
 * @param {BossLayout} layout
 * @returns {number} which of its patterns the boss fights by, from 0: each lasts an even share of
 *   its health
 */
export function bossPhase(boss, { phases }) {
  return Math.min(phases.length - 1, Math.max(0, Math.floor((1 - boss.hp / boss.maxHp) * phases.length)));
}

/**
 * @param {NovaState} space
 * @returns {boolean} whether the boss is armored by the turrets that still stand on it
 */
export function isArmored(space) {
  return space.enemies.some((enemy) => enemy.kind === 'turret');
}

/**
 * Sends in the next enemy of a wave, where its formation puts it.
 *
 * @param {Flight} flight
 * @param {Wave} wave
 * @param {number} index its place in the wave, from 0
 */
function send(flight, wave, index) {
  const { width } = flight.config;
  const { enemies } = flight.space;
  const { rx, ry } = BUILD[wave.kind];

  switch (wave.kind) {
    case 'gunship': {
      const x = draw(flight, 90, width - 90);
      enemies.push(build(flight, 'gunship', {
        x,
        home: draw(flight, 110, 190),
        vx: GUNSHIP_STRAFE * (x < width / 2 ? 1 : -1),
        fireIn: draw(flight, 1.6, 2.6),
      }));
      return;
    }
    case 'dart':
      enemies.push(build(flight, 'dart', { x: draw(flight, 60, width - 60), home: draw(flight, 90, 230), fireIn: DART_AIM }));
      return;
    case 'lancer':
      enemies.push(build(flight, 'lancer', { x: draw(flight, 70, width - 70), home: draw(flight, 90, 170), fireIn: draw(flight, 0.2, 0.9) }));
      return;
    case 'drone': {
      const middle = (wave.count - 1) / 2;
      const side = index % 2 === 0 ? -1 : 1;
      /** @type {Record<Wave['formation'], () => Partial<Enemy> & { home: number, sway: number, phase: number }>} */
      const formations = {
        line: () => ({ home: (width * (index + 1)) / (wave.count + 1), sway: 34, phase: 0 }),
        snake: () => ({ home: width / 2, sway: 150, phase: -index * 0.55 }),
        left: () => ({ home: 120, sway: 80, phase: -index * 0.6 }),
        right: () => ({ home: width - 120, sway: 80, phase: -index * 0.6 }),
        vee: () => ({ home: width / 2 + (index - middle) * Math.min(48, 380 / wave.count), sway: 46, phase: 0, y: -ry - 4 - Math.abs(index - middle) * 22 }),
        pincer: () => ({ home: width / 2, sway: 190, phase: (side * Math.PI) / 2 - Math.floor(index / 2) * 0.5 }),
        scatter: () => ({ home: draw(flight, 90, width - 90), sway: 50, phase: draw(flight, 0, TAU) }),
      };
      const placed = formations[wave.formation]();

      enemies.push(build(flight, 'drone', { ...placed, x: placed.home + placed.sway * Math.sin(placed.phase), fireIn: draw(flight, 0.8, 3) }));
      return;
    }
    default:
      enemies.push(build(flight, wave.kind, {
        x: draw(flight, rx + 10, width - rx - 10),
        vx: draw(flight, -35, 35),
        angle: draw(flight, 0, TAU),
        spin: draw(flight, -1.6, 1.6),
      }));
  }
}

/**
 * The sector's boss comes in from the top, with its turrets on it.
 *
 * @param {Flight} flight
 * @param {BossLayout} layout
 */
function sendBoss(flight, layout) {
  const { hp, rx, ry, name, turrets } = layout;
  const boss = build(flight, 'boss', { rx, ry, hp, maxHp: hp, y: -ry - 4, timers: firstTimers(layout, 0) });
  flight.space.enemies.push(boss);

  turrets.forEach(([dx, dy], index) => {
    flight.space.enemies.push(build(flight, 'turret', { host: boss.id, dx, dy, x: boss.x + dx, y: boss.y + dy, fireIn: 1.4 + index * 0.7 }));
  });

  flight.events.push({ type: 'enemy-arrive', kind: 'boss', name, x: boss.x, y: boss.y });
}

/**
 * How long each attack of a pattern waits at first: one after another, so that they never all
 * come at once.
 *
 * @param {BossLayout} layout
 * @param {number} phase
 */
function firstTimers({ phases }, phase) {
  return phases[phase].map((_, index) => 0.9 + index * 0.9);
}

/** The next wave comes once this many of the last are left. */
const FEW = 2;

/**
 * The sector's waves come in one after another: each enemy of a wave a moment after the last,
 * and the next wave once this one is all in and the court has all but cleared, or after a
 * while regardless, or at once if it comes in a rush. Once the waves are done the boss comes.
 *
 * @param {Flight} flight
 * @param {SectorLayout} sector
 * @param {number} deltaSeconds
 */
export function sendWaves(flight, sector, deltaSeconds) {
  const { space } = flight;

  if (space.offer) {
    return;
  }

  if (space.calm > 0) {
    space.calm = Math.max(0, space.calm - deltaSeconds);
    return;
  }

  space.sinceSpawn += deltaSeconds;
  const wave = sector.waves[space.wave];

  if (!wave) {
    if (sector.boss && !space.bossSent && space.enemies.length === 0) {
      space.bossSent = true;
      sendBoss(flight, sector.boss);
    }
    return;
  }

  space.spawnIn -= deltaSeconds;

  if (space.spawnIn > 0) {
    return;
  }

  if (space.spawned < wave.count) {
    send(flight, wave, space.spawned);
    space.spawned += 1;
    space.spawnIn = wave.every;
    space.sinceSpawn = 0;
  } else if (space.enemies.length <= FEW || space.sinceSpawn >= rulesOf(flight.config).waveGap || sector.waves[space.wave + 1]?.rush) {
    space.wave += 1;
    space.spawned = 0;
    space.spawnIn = 0.4;
  }
}

/**
 * @param {number} count
 * @param {number} spread
 * @returns {number[]} so many places, that far apart, about the middle
 */
const fanned = (count, spread) => Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * spread);

/**
 * Fires at the ship from a point: one shot aimed at it, or a fan of them about that aim.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 * @param {readonly number[]} angles radians off the aim, one a shot
 * @param {number} fromY
 */
function fireAtShip(flight, enemy, angles, fromY) {
  const { space, config, state } = flight;
  const speed = rulesOf(config).enemyShotSpeed * speedOf(flight) * heatOf(flight);
  const aim = Math.atan2(state.player.x - enemy.x, shipY(config) - fromY);

  for (const angle of angles) {
    space.fire.push({ id: nextId(flight), x: enemy.x, y: fromY, vx: Math.sin(aim + angle) * speed, vy: Math.cos(aim + angle) * speed });
  }

  flight.events.push({ type: 'enemy-fire', kind: enemy.kind, x: enemy.x, y: fromY, count: angles.length });
}

/**
 * Fires shots all round, evenly apart.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 * @param {number} count
 * @param {number} turn radians the first of them is off straight down
 */
function fireRound(flight, enemy, count, turn) {
  const speed = rulesOf(flight.config).enemyShotSpeed * 0.8 * heatOf(flight);
  const y = enemy.y + enemy.ry * 0.5;

  for (let index = 0; index < count; index += 1) {
    const angle = turn + (index / count) * TAU;
    flight.space.fire.push({ id: nextId(flight), x: enemy.x, y, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed });
  }

  flight.events.push({ type: 'enemy-fire', kind: enemy.kind, x: enemy.x, y, count });
}

/**
 * A wall of shots from side to side, coming straight down, with a gate in it for the ship.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 * @param {number} count
 */
function fireWall(flight, enemy, count) {
  const { width } = flight.config;
  const speed = rulesOf(flight.config).enemyShotSpeed * 0.76 * heatOf(flight);
  const gate = Math.floor(draw(flight, 0, count - WALL_GAP + 1));
  const y = enemy.y + enemy.ry;

  for (let index = 0; index < count; index += 1) {
    if (index < gate || index >= gate + WALL_GAP) {
      flight.space.fire.push({ id: nextId(flight), x: ((index + 0.5) * width) / count, y, vx: 0, vy: speed });
    }
  }

  flight.events.push({ type: 'enemy-fire', kind: enemy.kind, x: enemy.x, y, count: count - WALL_GAP });
}

/**
 * Takes aim with a beam: a thin line down the court, that is lit a moment later.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 * @param {readonly number[]} offsets how far to the side of the enemy each beam is
 */
function takeAim(flight, enemy, offsets) {
  const { beamAim, beamHold, beamHalf } = rulesOf(flight.config);

  for (const dx of offsets) {
    flight.space.beams.push({ id: nextId(flight), host: enemy.id, dx, x: enemy.x + dx, y: enemy.y + enemy.ry * 0.8, half: beamHalf, aim: beamAim, hold: beamHold });
  }

  flight.events.push({ type: 'enemy-aim', kind: enemy.kind, x: enemy.x, y: enemy.y + enemy.ry });
}

/**
 * Every beam stays with whoever fires it, is lit once it has taken aim, burns, and goes out;
 * it goes out at once if they are gone.
 *
 * @param {Flight} flight
 * @param {number} deltaSeconds
 */
export function burnBeams(flight, deltaSeconds) {
  const { space, events } = flight;
  /** @type {Beam[]} */
  const lit = [];

  for (const beam of space.beams) {
    const host = space.enemies.find((enemy) => enemy.id === beam.host);

    if (!host) {
      continue;
    }

    const moved = { ...beam, x: host.x + beam.dx, y: host.y + host.ry * 0.8 };

    if (moved.aim > 0) {
      moved.aim = Math.max(0, moved.aim - deltaSeconds);

      if (moved.aim === 0) {
        events.push({ type: 'beam', kind: host.kind, x: moved.x, y: moved.y });
      }
    } else {
      moved.hold -= deltaSeconds;
    }

    if (moved.hold > 0) {
      lit.push(moved);
    }
  }

  space.beams = lit;
}

/**
 * One of a boss's attacks.
 *
 * @param {Flight} flight
 * @param {Enemy} boss
 * @param {BossAttack} attack
 */
function strike(flight, boss, { kind, count, spread = 0 }) {
  const { width } = flight.config;
  const { enemies } = flight.space;

  switch (kind) {
    case 'aimed':
      fireAtShip(flight, boss, fanned(count, spread), boss.y + boss.ry);
      return;
    case 'ring':
      fireRound(flight, boss, count, boss.age * 0.7);
      return;
    case 'spiral':
      fireRound(flight, boss, count, boss.age * SPIRAL_TURN);
      return;
    case 'wall':
      fireWall(flight, boss, count);
      return;
    case 'beam':
      takeAim(flight, boss, fanned(count, spread));
      return;
    case 'drones':
      for (const side of fanned(count, 2 / Math.max(1, count - 1))) {
        enemies.push(build(flight, 'drone', { x: boss.x + side * boss.rx * 0.7, y: boss.y, home: width / 2 + side * 150, sway: 50, fireIn: draw(flight, 1.5, 3) }));
      }
      return;
    case 'darts':
      for (const side of fanned(count, 2 / Math.max(1, count - 1))) {
        enemies.push(build(flight, 'dart', { x: width / 2 + side * 190, home: draw(flight, 180, 260), fireIn: DART_AIM }));
      }
      return;
    case 'rocks':
    default:
      for (const side of fanned(count, 1)) {
        enemies.push(build(flight, 'pebble', {
          x: boss.x + side * boss.rx * 0.8,
          y: boss.y + boss.ry * 0.7,
          vx: (flight.state.player.x - boss.x) * 0.22 + side * draw(flight, 40, 90),
          vy: draw(flight, 150, 190),
          spin: side * 3,
        }));
      }
  }
}

/**
 * The boss comes down to its place near the top, then swings from side to side and attacks, by
 * the pattern its health has come to.
 *
 * @param {Flight} flight
 * @param {Enemy} boss
 * @param {BossLayout} layout
 * @param {number} deltaSeconds
 */
function bossFlies(flight, boss, layout, deltaSeconds) {
  if (boss.y < layout.top) {
    boss.y = Math.min(layout.top, boss.y + boss.vy * deltaSeconds);
    return;
  }

  boss.home += deltaSeconds;
  const middle = flight.config.width / 2;
  const before = boss.x;

  // It holds still while it aims and burns: a beam strikes where it said it would.
  if (!flight.space.beams.some((beam) => beam.host === boss.id)) {
    boss.sway += layout.pace * deltaSeconds;
  }

  boss.x = middle + layout.swing * Math.sin(boss.sway);
  boss.vx = (boss.x - before) / deltaSeconds;
  const phase = bossPhase(boss, layout);

  if (phase !== boss.phase) {
    // A new pattern begins with a breath.
    boss.phase = phase;
    boss.timers = firstTimers(layout, phase);
  }

  const attacks = layout.phases[phase];
  boss.timers = (boss.timers ?? []).map((left, index) => {
    if (left > deltaSeconds) {
      return left - deltaSeconds;
    }

    strike(flight, boss, attacks[index]);
    return attacks[index].every / heatOf(flight);
  });
}

/**
 * Moves an enemy for one step, and lets it attack.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 * @param {BossLayout | null} layout the sector's boss
 * @param {number} deltaSeconds
 */
export function fly(flight, enemy, layout, deltaSeconds) {
  const { width } = flight.config;
  const { player } = flight.state;
  enemy.age += deltaSeconds;

  switch (enemy.kind) {
    case 'drone':
      enemy.y += enemy.vy * deltaSeconds;
      enemy.vx = enemy.sway * WEAVE * Math.cos(WEAVE * enemy.age + enemy.phase);
      enemy.x = enemy.home + enemy.sway * Math.sin(WEAVE * enemy.age + enemy.phase);
      enemy.fireIn -= deltaSeconds;

      if (enemy.fireIn <= 0) {
        enemy.fireIn = draw(flight, 2, 3.6) / heatOf(flight);

        if (enemy.y > 0 && shipY(flight.config) - enemy.y > HOLD_FIRE) {
          fireAtShip(flight, enemy, [0], enemy.y + enemy.ry);
        }
      }
      return;
    case 'dart':
      if (enemy.stage === 0) {
        enemy.y = Math.min(enemy.home, enemy.y + enemy.vy * deltaSeconds);

        if (enemy.y === enemy.home) {
          enemy.stage = 1;
          flight.events.push({ type: 'enemy-aim', kind: 'dart', x: enemy.x, y: enemy.y });
        }
      } else if (enemy.stage === 1) {
        enemy.fireIn -= deltaSeconds;

        if (enemy.fireIn > DART_SET) {
          const aim = Math.atan2(player.x - enemy.x, shipY(flight.config) - enemy.y);
          enemy.angle += (aim - enemy.angle) * Math.min(1, 9 * deltaSeconds);
        } else if (enemy.fireIn <= 0) {
          enemy.stage = 2;
          enemy.vx = Math.sin(enemy.angle) * DART_DIVE * speedOf(flight);
          enemy.vy = Math.cos(enemy.angle) * DART_DIVE * speedOf(flight);
        }
      } else {
        enemy.x += enemy.vx * deltaSeconds;
        enemy.y += enemy.vy * deltaSeconds;
      }
      return;
    case 'gunship':
      if (enemy.y < enemy.home) {
        enemy.y = Math.min(enemy.home, enemy.y + enemy.vy * deltaSeconds);
      } else {
        enemy.x += enemy.vx * deltaSeconds;

        if ((enemy.x < 60 && enemy.vx < 0) || (enemy.x > width - 60 && enemy.vx > 0)) {
          enemy.vx = -enemy.vx;
        }
      }

      enemy.fireIn -= deltaSeconds;

      if (enemy.fireIn <= 0) {
        enemy.fireIn = draw(flight, 2.2, 3) / heatOf(flight);
        fireAtShip(flight, enemy, [-GUNSHIP_SPREAD, 0, GUNSHIP_SPREAD], enemy.y + enemy.ry);
      }
      return;
    case 'lancer':
      lancerFlies(flight, enemy, deltaSeconds);
      return;
    case 'turret': {
      const host = flight.space.enemies.find((other) => other.id === enemy.host);
      enemy.x = (host?.x ?? enemy.x) + (enemy.dx ?? 0);
      enemy.y = (host?.y ?? enemy.y) + (enemy.dy ?? 0);
      enemy.angle = Math.atan2(player.x - enemy.x, shipY(flight.config) - enemy.y);

      if (host && host.home > 0 && (enemy.fireIn -= deltaSeconds) <= 0) {
        enemy.fireIn = draw(flight, TURRET_REST[0], TURRET_REST[1]) / heatOf(flight);
        fireAtShip(flight, enemy, [0], enemy.y + enemy.ry);
      }
      return;
    }
    case 'boss':
      if (layout) {
        bossFlies(flight, enemy, layout, deltaSeconds);
      }
      return;
    default:
      enemy.x += enemy.vx * deltaSeconds;
      enemy.y += enemy.vy * deltaSeconds;
      enemy.angle += enemy.spin * deltaSeconds;

      // Off the side walls, as the ball does.
      if ((enemy.x < enemy.rx && enemy.vx < 0) || (enemy.x > width - enemy.rx && enemy.vx > 0)) {
        enemy.vx = -enemy.vx;
      }
  }
}

/**
 * A lancer comes down to its line and slides over the ship; then it holds still, takes aim and
 * burns the column under it, rests, and slides over the ship again.
 *
 * @param {Flight} flight
 * @param {Enemy} enemy
 * @param {number} deltaSeconds
 */
function lancerFlies(flight, enemy, deltaSeconds) {
  if (enemy.stage === 1) {
    if (!flight.space.beams.some((beam) => beam.host === enemy.id)) {
      enemy.stage = 0;
      enemy.fireIn = LANCER_REST;
    }
    return;
  }

  const off = flight.state.player.x - enemy.x;
  const step = Math.min(Math.abs(off), LANCER_SLIDE * deltaSeconds);
  enemy.x += Math.sign(off) * step;
  enemy.vx = Math.sign(off) * (step > 0 ? LANCER_SLIDE : 0);

  if (enemy.y < enemy.home) {
    enemy.y = Math.min(enemy.home, enemy.y + enemy.vy * deltaSeconds);
    return;
  }

  enemy.fireIn -= deltaSeconds;

  if (enemy.fireIn <= 0) {
    enemy.stage = 1;
    enemy.vx = 0;
    takeAim(flight, enemy, [0]);
  }
}

/**
 * @param {Space} space
 * @param {number} x the ship
 * @param {number} radius
 * @returns {Beam | null} the lit beam that the ship is in
 */
export function beamOver(space, x, radius) {
  return space.beams.find((beam) => beam.aim === 0 && Math.abs(beam.x - x) < beam.half + radius) ?? null;
}
