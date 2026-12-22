import { draw, nextId, rulesOf, shipY } from './nova-flight.js';

/**
 * What the ship of the Nova game fights with, and how it is built up: its cannons, its missiles
 * and its wingmen, and the modules it is offered between sectors, one to a third of the court.
 * Choosing is flying: the ship takes the module it is under as they arrive.
 *
 * @import { Flight } from './nova-flight.js'
 * @import { ModuleKind, NovaState, Offer, Shot } from './types.js'
 */

const BOLT_RADIUS = 3;
const SEEKER_RADIUS = 7;
const SEEKER_SPEED = 430;
/** How quickly a missile turns, in radians a second. */
const SEEKER_TURN = 5.5;
/** The ship's shots leave from its nose, this far above its center. */
export const NOSE = 18;
/** The ship's cannons are this far apart. */
const BARRELS = 11;
/** Where the wingmen fly: to the left first, then to the right, and a little behind. */
export const WINGS = Object.freeze([Object.freeze([-40, 14]), Object.freeze([40, 14])]);
/** Modules offered at a time. */
const OFFERED = 3;
const OFFER_TOP = -40;
/** What a game begins by offering: the ones that are seen at once. */
/** @type {readonly ModuleKind[]} */
const FIRST_OFFER = Object.freeze(['wingmen', 'cannons', 'seekers']);
/** They hang here through the countdown, for the player to look over. */
const FIRST_TOP = 190;

/** @type {readonly ModuleKind[]} */
export const MODULE_KINDS = Object.freeze(['cannons', 'seekers', 'wingmen', 'rails', 'aegis', 'tractor', 'capacitor']);

/** @type {NovaState['modules']} */
export const NO_MODULES = Object.freeze({ cannons: 0, seekers: 0, wingmen: 0, rails: 0, aegis: 0, tractor: 0, capacitor: 0 });

/** @returns {Offer} what a game begins by offering */
export function firstOffer() {
  return { y: FIRST_TOP, kinds: FIRST_OFFER };
}

/**
 * Modules come down for the ship to choose from: three it has room for, drawn by chance, and in
 * the first sector always the same.
 *
 * @param {Flight} flight
 */
export function makeOffer(flight) {
  const { space, config, events } = flight;
  const most = rulesOf(config).modules;
  const open = MODULE_KINDS.filter((kind) => space.modules[kind] < most[kind]);
  /** @type {ModuleKind[]} */
  const kinds = [];

  while (space.sector > 0 && kinds.length < OFFERED && open.length > 0) {
    kinds.push(...open.splice(Math.floor(draw(flight, 0, open.length)), 1));
  }

  space.offer = space.sector === 0 ? firstOffer() : kinds.length < OFFERED ? null : { y: OFFER_TOP, kinds };

  if (space.offer) {
    events.push({ type: 'offer', kinds: space.offer.kinds });
  }
}

/**
 * @param {number} x
 * @param {number} width
 * @returns {number} which third of the court that is in, from the left
 */
export function laneOf(x, width) {
  return Math.min(OFFERED - 1, Math.max(0, Math.floor((x / width) * OFFERED)));
}

/**
 * An offer comes down, and as it reaches the ship the ship takes the module it is under.
 *
 * @param {Flight} flight
 * @param {number} deltaSeconds
 */
export function bringOffer(flight, deltaSeconds) {
  const { space, state, config, events } = flight;

  if (!space.offer) {
    return;
  }

  const y = space.offer.y + rulesOf(config).offerSpeed * deltaSeconds;

  if (y < shipY(config) - NOSE) {
    space.offer = { ...space.offer, y };
    return;
  }

  const kind = space.offer.kinds[laneOf(state.player.x, config.width)];
  const level = space.modules[kind] + 1;
  space.modules = { ...space.modules, [kind]: level };
  space.offer = null;

  if (kind === 'aegis') {
    space.shield = 1;
  }

  events.push({ type: 'module', kind, level, x: state.player.x, y: shipY(config) }, { type: 'sector-start', sector: space.sector });
}

/**
 * @param {Flight} flight
 * @param {number} x
 * @param {number} y
 * @param {number} angle radians off straight up
 */
function bolt(flight, x, y, angle) {
  const { space, config } = flight;
  const { shotSpeed } = rulesOf(config);
  space.shots.push({ id: nextId(flight), kind: 'bolt', x, y, vx: Math.sin(angle) * shotSpeed, vy: -Math.cos(angle) * shotSpeed, power: 1, radius: BOLT_RADIUS, hits: [], pierce: space.modules.rails });
}

/**
 * The ship fires: its cannons side by side, two more that lean out with the triple shot, its
 * missiles, and its wingmen.
 *
 * @param {Flight} flight
 * @param {number} deltaSeconds
 */
export function shipFires(flight, deltaSeconds) {
  const { space, config, state, events } = flight;
  const rules = rulesOf(config);
  const { x } = state.player;
  const y = shipY(config) - NOSE;
  space.fireIn -= deltaSeconds;
  space.seekIn -= deltaSeconds;
  space.wingIn -= deltaSeconds;

  if (space.fireIn <= 0) {
    space.fireIn += space.rapid > 0 ? rules.rapidEvery : rules.fireEvery;
    const barrels = 1 + space.modules.cannons;

    for (let barrel = 0; barrel < barrels; barrel += 1) {
      const out = barrel - (barrels - 1) / 2;
      bolt(flight, x + out * BARRELS, y + Math.abs(out) * 6, 0);
    }

    if (space.triple > 0) {
      bolt(flight, x, y, -rules.tripleSpread);
      bolt(flight, x, y, rules.tripleSpread);
    }

    events.push({ type: 'ship-fire', x, y });
  }

  if (space.wingIn <= 0) {
    space.wingIn = space.rapid > 0 ? rules.wingEvery / 2 : rules.wingEvery;

    for (const [dx, dy] of WINGS.slice(0, space.modules.wingmen)) {
      bolt(flight, x + dx, shipY(config) + dy - NOSE * 0.7, 0);
    }
  }

  if (space.seekIn <= 0 && space.modules.seekers > 0 && space.enemies.some((enemy) => enemy.y > 0)) {
    space.seekIn = rules.seekEvery[space.modules.seekers - 1];
    // From under one wing and then the other.
    const side = space.nextId % 2 === 0 ? -1 : 1;
    space.shots.push({ id: nextId(flight), kind: 'seeker', x: x + side * 14, y: y + 14, vx: side * SEEKER_SPEED * 0.5, vy: -SEEKER_SPEED * 0.85, power: rules.seekPower, radius: SEEKER_RADIUS, hits: [] });
    events.push({ type: 'seeker-fire', x: x + side * 14, y: y + 14 });
  }
}

/**
 * Where a shot flies next: straight on, or for a missile round toward the nearest enemy.
 *
 * @param {Flight} flight
 * @param {Shot} shot
 * @param {number} deltaSeconds
 * @returns {Shot}
 */
export function shotFlies(flight, shot, deltaSeconds) {
  let { vx, vy } = shot;

  if (shot.kind === 'seeker') {
    let near = Infinity;
    let target = null;

    for (const enemy of flight.space.enemies) {
      const far = Math.hypot(enemy.x - shot.x, enemy.y - shot.y);

      if (enemy.y > 0 && far < near) {
        near = far;
        target = enemy;
      }
    }

    if (target) {
      const heading = Math.atan2(vy, vx);
      const off = Math.atan2(target.y - shot.y, target.x - shot.x) - heading;
      const turn = Math.atan2(Math.sin(off), Math.cos(off));
      const most = SEEKER_TURN * deltaSeconds;
      const next = heading + Math.max(-most, Math.min(most, turn));
      vx = Math.cos(next) * SEEKER_SPEED;
      vy = Math.sin(next) * SEEKER_SPEED;
    }
  }

  return { ...shot, vx, vy, x: shot.x + vx * deltaSeconds, y: shot.y + vy * deltaSeconds };
}
