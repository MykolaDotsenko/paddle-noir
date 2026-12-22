import { clamp } from './physics.js';
import { damage, itemX, roll, rulesOf, takeDown, trick, TRICK_POINTS } from './warp-lap.js';

/**
 * The fight of a Warp race, both ways. A rival behind the player locks on to them and sends a
 * rocket after them; the player shakes the lock by leaving its line, outruns the rocket on
 * nitro, swerves at the last moment, takes it on a shield, drops a mine in its way, or rolls,
 * which sends it on after a rival instead. Between the walls of a trench turrets aim at where
 * the player is, and fire a moment later at where they were; the guns knock turrets out, a roll
 * returns the shot, and at the trench's end a shaft down to its core is open to a pilot lined up
 * with it. What gets through wears the craft's hull down, and a craft without one is wrecked.
 *
 * @import { CourseLayout, GameConfig, GameEvent, GameState, Racer, TrackItem, WarpConfig, WarpState } from './types.js'
 * @import { Lap, Race } from './warp-lap.js'
 */

// A rival locks on to a player this far ahead of it, and roughly in its line.
const HUNT_NEAR = 12;
const HUNT_FAR = 62;
const HUNT_AIM = 0.5;
// Nobody hunts before the field has spread out, nor again this soon after losing the player.
const HUNT_FROM = 0.1;
const SHAKEN = 5;
// A rocket after the player turns across the lane this fast, but not in its last meters: a
// swerve then is too late for it. It hits within this distance across the lane, and gives up
// after a while.
const HOSTILE_TURN = 0.85;
const HOSTILE_BLIND = 6;
const HOSTILE_REACH = 0.24;
const HOSTILE_SECONDS = 5;
// A rocket sent on by a roll looks this far ahead for a rival.
const RETURN_RANGE = 120;
// A mine the player drops waits for whoever follows, until it is this far behind.
const TRAP_REACH = 0.3;
const TRAP_GONE = 120;
const TRAP_LOOK = 34;
/** A rival this near behind is worth a mine. */
export const TAIL_RANGE = 45;
// Turrets bear on the player between these distances ahead, and what they fire at a place across
// the lane hits within this much of it.
const TURRET_NEAR = 10;
const TURRET_FAR = 66;
const STRIKE_REACH = 0.21;
// The guns reach a turret from anywhere on its half of the lane.
const TURRET_AIM = 0.85;
const TURRET_GUN_NEAR = 6;
// How far the blast of a trench's core reaches along the lane.
const CORE_BLAST = 26;

/**
 * @param {CourseLayout} layout
 * @param {number} z
 * @returns {boolean} whether the lane there runs between the walls of a trench
 */
export function inTrench(layout, z) {
  return layout.trench !== undefined && z >= layout.trench[0] && z <= layout.trench[1];
}

/**
 * The player throws the craft into a roll: for a moment nothing fired at it holds.
 *
 * @param {WarpState} race
 * @param {WarpConfig} rules
 * @param {number} way -1 to the left, 1 to the right
 * @param {number} x the player's place across the lane
 * @param {GameEvent[]} events
 */
export function startRoll(race, rules, way, x, events) {
  if (race.rollIn > 0 || race.spin > 0 || race.hyper > 0 || race.finished) {
    return;
  }

  race.roll = rules.rollSeconds;
  race.rollIn = rules.rollEvery;
  race.rollWay = way < 0 ? -1 : 1;
  race.rolled = race.air > 0;
  events.push({ type: 'roll', way: race.rollWay, z: race.z, x });
}

/**
 * @param {WarpState} race
 * @returns {Racer | undefined} the nearest rival on the player's tail
 */
export function tailOf(race) {
  return race.rivals
    .filter((rival) => rival.finish === 0 && rival.spin === 0 && rival.z < race.z && race.z - rival.z <= TAIL_RANGE)
    .sort((a, b) => b.z - a.z)[0];
}

/**
 * A rocket turned into a mine: left behind on the lane for whoever is on the player's tail, or
 * for the rocket one has sent.
 *
 * @param {WarpState} race
 * @param {number} x
 * @param {GameEvent[]} events
 */
export function dropTrap(race, x, events) {
  race.rockets -= 1;
  race.fired += 1;
  race.traps = [...race.traps, { id: race.fired, z: race.z - 2.5, x }];
  events.push({ type: 'trap', z: race.z - 2.5, x });
}

/**
 * Whether anything can touch the player now, and what stops it: a jump and a run through
 * hyperspace are out of reach of it all.
 *
 * @param {Race} race
 */
const untouchable = (race) => race.air > 0 || race.hyper > 0 || race.ghost > 0 || race.safe > 0 || race.finished;

/**
 * Something fired at the player gets there: a shield takes it, or the hull does.
 *
 * @param {Lap} lap
 * @param {'rocket' | 'bolt'} by
 * @param {number} worth
 * @param {number} x
 */
function hit(lap, by, worth, x) {
  const { race, events } = lap;
  const rules = rulesOf(lap.config);

  if (race.shieldTime > 0 || (by === 'rocket' && race.shield > 0)) {
    if (race.shieldTime === 0) {
      race.shield -= 1;
    } else if (by === 'rocket') {
      race.shieldTime = 0;
    }

    race.safe = by === 'rocket' ? 0.6 : race.safe;
    events.push({ type: 'shield-hit', z: race.z, x, left: race.shield });
    return;
  }

  race.speed *= by === 'rocket' ? rules.hostileSlow : rules.boltSlow;
  race.chain = 0;

  if (by === 'rocket') {
    race.boost = 0;
    race.nitroBurn = 0;
    race.safe = 0.8;
  }

  events.push({ type: 'hull-hit', by, z: race.z, x, left: Math.max(0, race.hull - worth) });
  damage(lap, worth, x);
}

/**
 * The rivals' side of it, for a step: whoever is behind the player and in line locks on, and
 * launches once the lock is whole; the rockets on their way close in; and the mines the player
 * has left wait for them all.
 *
 * @param {Lap} lap
 * @param {number} x the player's place across the lane
 * @param {number} deltaSeconds
 */
export function hunt(lap, x, deltaSeconds) {
  const { race, events } = lap;
  const rules = rulesOf(lap.config);
  const layout = rules.courses[race.race];

  race.huntIn = Math.max(0, race.huntIn - deltaSeconds);

  // The nearest rival behind that has the player in its line.
  const calm = !layout.hunt || race.huntIn > 0 || race.finished || race.hyper > 0 || race.spin > 0 || race.z < race.course.length * HUNT_FROM;
  const hunter = calm ? undefined : race.rivals
    .filter((rival) => rival.finish === 0 && rival.spin === 0 && rival.air === 0 && race.z - rival.z >= HUNT_NEAR && race.z - rival.z <= HUNT_FAR && Math.abs(rival.x - x) <= HUNT_AIM)
    .sort((a, b) => b.z - a.z)[0];

  if (hunter && (race.hunter === 0 || race.hunter === hunter.id)) {
    if (race.hunter === 0) {
      events.push({ type: 'hunted', pilot: hunter.pilot, z: hunter.z, x: hunter.x });
    }

    race.hunter = hunter.id;
    race.hunt += deltaSeconds / rules.huntSeconds;

    if (race.hunt >= 1) {
      race.hunt = 0;
      race.hunter = 0;
      race.huntIn = /** @type {number} */ (layout.hunt);
      race.fired += 1;
      race.hostiles.push({ id: race.fired, z: hunter.z + 2, x: hunter.x, pilot: hunter.pilot, left: HOSTILE_SECONDS });
      events.push({ type: 'hostile-launch', pilot: hunter.pilot, z: hunter.z, x: hunter.x });
    }
  } else {
    race.hunt = Math.max(0, race.hunt - (deltaSeconds * 1.6) / rules.huntSeconds);

    if (race.hunt === 0 && race.hunter > 0) {
      // Shaken off: they are a while finding the line again.
      race.hunter = 0;
      race.huntIn = Math.max(race.huntIn, SHAKEN);
    }
  }

  race.hostiles = race.hostiles.filter((rocket) => {
    const from = rocket.z;
    rocket.z += rules.hostileSpeed * deltaSeconds;
    rocket.left -= deltaSeconds;

    if (rocket.left <= 0 || race.hyper > 0) {
      return false;
    }

    const behind = race.z - rocket.z;

    if (behind > HOSTILE_BLIND) {
      const turn = HOSTILE_TURN * deltaSeconds;
      rocket.x += clamp(x - rocket.x, -turn, turn);
    }

    const trap = race.traps.find((mine) => mine.z > from && mine.z <= rocket.z && Math.abs(mine.x - rocket.x) <= TRAP_REACH);

    if (trap) {
      race.traps.splice(race.traps.indexOf(trap), 1);
      events.push({ type: 'explosion', z: trap.z, x: trap.x });
      events.push({ type: 'dodge', by: 'mine', z: race.z, x, points: trick(lap, TRICK_POINTS.dodge) });
      return false;
    }

    if (behind > 0) {
      return true;
    }

    if (race.roll > 0) {
      sendOn(lap, x);
      return false;
    }

    if (untouchable(race) || Math.abs(rocket.x - x) > HOSTILE_REACH) {
      events.push({ type: 'dodge', by: 'swerve', z: race.z, x, points: untouchable(race) ? 0 : trick(lap, TRICK_POINTS.nearMiss) });
      return false;
    }

    events.push({ type: 'explosion', z: race.z, x: rocket.x });
    hit(lap, 'rocket', rules.hostileDamage, x);
    return false;
  });

  // A mine left on the lane: a rival that sees it in time steers round it.
  race.traps = race.traps.filter((mine) => {
    for (const rival of race.rivals) {
      const { skill } = rules.courses[race.race].pilots[rival.pilot];
      const ahead = mine.z - rival.z;

      if (rival.finish > 0 || rival.spin > 0 || rival.air > 0) {
        continue;
      }

      if (ahead > 0 && ahead < TRAP_LOOK && Math.abs(rival.line - mine.x) < TRAP_REACH && roll(rival.id * 13 + race.race, mine.id) < skill * 0.75) {
        rival.line = clamp(mine.x + (mine.x > 0 ? -1 : 1) * (TRAP_REACH + 0.14), -0.9, 0.9);
      }

      if (ahead <= 0 && ahead > -rival.speed * deltaSeconds - 0.01 && Math.abs(rival.x - mine.x) <= TRAP_REACH) {
        events.push({ type: 'explosion', z: mine.z, x: mine.x });
        takeDown(lap, rival, rules.blastSpin, 'mine');
        return false;
      }
    }

    return race.z - mine.z < TRAP_GONE;
  });
}

/**
 * A rocket met by a roll flies on past the craft, and after the nearest rival ahead, if any.
 *
 * @param {Lap} lap
 * @param {number} x
 */
function sendOn(lap, x) {
  const { race, events } = lap;
  const next = race.rivals
    .filter((rival) => rival.finish === 0 && rival.spin === 0 && rival.z > race.z + 4 && rival.z - race.z < RETURN_RANGE)
    .sort((a, b) => a.z - b.z)[0];

  if (next) {
    race.fired += 1;
    race.missiles.push({ id: race.fired, z: race.z + 1, x, target: next.id });
  }

  events.push({ type: 'dodge', by: 'roll', z: race.z, x, points: trick(lap, TRICK_POINTS.dodge) });
}

/**
 * The turrets of a trench, for a step. The nearest one still standing ahead marks where the
 * player is, and its shot lands there a moment later, wherever the player has gone; a roll as
 * it lands sends it back where it came from. The guns wear the nearest turret down.
 *
 * @param {Lap} lap
 * @param {number} x
 * @param {number} deltaSeconds
 */
export function runTrench(lap, x, deltaSeconds) {
  const { race, events } = lap;
  const rules = rulesOf(lap.config);
  const layout = rules.courses[race.race];

  race.strikes = race.strikes.filter((strike) => {
    strike.in -= deltaSeconds;

    if (strike.in > 0 && race.hyper === 0) {
      return true;
    }

    if (untouchable(race)) {
      return false;
    }

    if (Math.abs(strike.x - x) > STRIKE_REACH) {
      events.push({ type: 'strike-miss', z: race.z, x: strike.x });
      return false;
    }

    if (race.roll > 0) {
      const turret = race.course.items.find((item) => item.id === strike.turret);
      events.push({ type: 'deflect', z: race.z, x, points: trick(lap, TRICK_POINTS.deflect) });

      if (turret && !race.downed.includes(turret.id) && turret.z > race.z) {
        knockOut(lap, turret);
      }
      return false;
    }

    hit(lap, 'bolt', rules.boltDamage, x);
    return false;
  });

  race.aimTurret = 0;

  if (!inTrench(layout, race.z + TURRET_FAR) && !inTrench(layout, race.z)) {
    return;
  }

  race.turretIn = Math.max(0, race.turretIn - deltaSeconds);
  /** @type {TrackItem[]} */
  const standing = [];

  // What the craft has yet to pass, as far as a turret reaches.
  for (let index = race.cursor; index < race.course.items.length && race.course.items[index].z <= race.z + TURRET_FAR; index += 1) {
    const item = race.course.items[index];

    if (item.kind === 'turret' && item.z > race.z + TURRET_GUN_NEAR && !race.downed.includes(item.id)) {
      standing.push(item);
    }
  }

  const [nearest] = standing;

  if (!nearest || race.hyper > 0 || race.finished) {
    return;
  }

  const shooter = standing.find((item) => item.z > race.z + TURRET_NEAR);

  if (shooter && race.turretIn === 0 && race.spin === 0) {
    race.turretIn = rules.turretEvery;
    race.strikes.push({ turret: shooter.id, x, in: rules.strikeSeconds });
    events.push({ type: 'turret-fire', z: shooter.z, x: shooter.x });
  }

  // The guns are on a rival first, if one is in their sights.
  if (race.aim === 0 && race.air === 0 && race.spin === 0 && rules.loadout.damage > 0 && nearest.z - race.z <= rules.gunRange && Math.abs(Math.sign(nearest.x) * 0.9 - x) <= TURRET_AIM) {
    race.aimTurret = nearest.id;
    race.wear = race.wearOf === nearest.id ? race.wear : 0;
    race.wearOf = nearest.id;
    race.wear += rules.loadout.damage * (race.gunTime > 0 ? rules.overdriveDamage : 1) * deltaSeconds;

    if (race.gunIn === 0) {
      race.gunIn = rules.gunEvery;
      events.push({ type: 'gun-fire', z: nearest.z, x: nearest.x });
    }

    if (race.wear >= rules.turretHull) {
      knockOut(lap, nearest);
    }
  }
}

/**
 * @param {Lap} lap
 * @param {TrackItem} turret
 */
function knockOut({ race, events, ...lap }, turret) {
  race.downed.push(turret.id);
  race.strikes = race.strikes.filter((strike) => strike.turret !== turret.id);
  events.push({ type: 'explosion', z: turret.z, x: turret.x });
  events.push({ type: 'turret-down', z: turret.z, x: turret.x, points: trick({ race, events, ...lap }, TRICK_POINTS.turret) });
}

/**
 * The shaft at the end of a trench: a craft lined up with it as it flies over sends a torpedo
 * down it. The core goes up, takes the rivals near with it, and throws the craft on.
 *
 * @param {Lap} lap
 * @param {TrackItem} item
 * @param {number} x
 */
export function passVent(lap, item, x) {
  const { race, events } = lap;
  const rules = rulesOf(lap.config);
  const across = itemX(item, race.time);

  if (Math.abs(across - x) > rules.ventReach || race.spin > 0) {
    events.push({ type: 'vent', grade: 'miss', z: item.z, x: across, points: 0 });
    return;
  }

  events.push({ type: 'vent', grade: 'perfect', z: item.z, x: across, points: trick(lap, TRICK_POINTS.vent) });
  race.boost = Math.max(race.boost, rules.ventBoost);
  race.nitro = Math.min(rules.loadout.nitroBars, race.nitro + 1);

  for (const rival of race.rivals) {
    if (rival.finish === 0 && rival.spin === 0 && Math.abs(rival.z - item.z) <= CORE_BLAST) {
      takeDown(lap, rival, rules.blastSpin, 'core');
    }
  }
}

/**
 * @param {GameState} state
 * @param {GameConfig} config
 * @returns {{ threat: 'none' | 'lock' | 'rocket', near: number, x: number }} what is after the player:
 *   a lock on them, and how whole it is, or a rocket, and how near it is, from 0 to 1
 */
export function threatTo(state, config) {
  const race = /** @type {WarpState} */ (state.warp);
  const rules = /** @type {WarpConfig} */ (config.warp);
  const nearest = [...race.hostiles].sort((a, b) => b.z - a.z)[0];

  if (nearest) {
    return { threat: 'rocket', near: clamp(1 - (race.z - nearest.z) / HUNT_FAR, 0, 1), x: nearest.x };
  }

  const hunter = race.hunter > 0 && rules.courses[race.race].hunt ? race.rivals.find((rival) => rival.id === race.hunter) : undefined;
  return hunter ? { threat: 'lock', near: clamp(race.hunt, 0, 1), x: hunter.x } : { threat: 'none', near: 0, x: 0 };
}
