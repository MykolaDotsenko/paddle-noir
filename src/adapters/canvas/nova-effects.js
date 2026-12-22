import { DUST_RGB, ENEMY_FIRE_RGB, ENEMY_RGB, LOOT_STYLE, MODULE_STYLE, SUPER_STYLE, THEME } from './theme.js';

/**
 * What the Nova game's events look like: ships go up in fireballs, rock breaks in tumbling
 * pieces, a pod takes what is near with it, and a boss goes in a string of blasts; a shot that
 * just misses sparks, and one thrown back rings; a module is fitted, a super goes off, thunder
 * jumping from enemy to enemy; the boss arrives and rages; and a sector is cleared. `playEvents`
 * hands these events here.
 *
 * @import { EnemyKind, GameConfig, GameEvent } from '../../domain/types.js'
 * @import { Effects } from '../effects.js'
 */

/** The boss goes down in this many blasts, one after another. */
const BOSS_BLASTS = 9;
/** What is made of rock breaks; everything else burns. */
/** @type {ReadonlySet<EnemyKind>} */
const ROCK = new Set(/** @type {EnemyKind[]} */ (['rock', 'pebble', 'crystal']));
/** What it says when each of these goes down, by itself worth a word. */
/** @type {ReadonlySet<EnemyKind>} */
const NOTED = new Set(/** @type {EnemyKind[]} */ (['gunship', 'lancer', 'crystal', 'turret']));
const AMBER = `rgb(${THEME.amber})`;
const EMBER = 'rgb(255, 170, 90)';

/**
 * Pieces of something that tumble away from where it was.
 *
 * @param {Effects} effects
 * @param {{ x: number, y: number, rx: number }} from
 * @param {string} color
 * @param {number} count
 * @param {() => number} random
 */
function crumble(effects, { x, y, rx }, color, count, random) {
  const pieces = effects.reducedMotion ? Math.ceil(count / 3) : count;

  for (let piece = 0; piece < pieces; piece += 1) {
    const angle = (piece / pieces) * Math.PI * 2 + random();
    const speed = 60 + random() * 150;

    effects.shard({
      x: x + Math.cos(angle) * rx * 0.3,
      y: y + Math.sin(angle) * rx * 0.3,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed + 30,
      width: rx * (0.16 + random() * 0.24),
      height: rx * (0.12 + random() * 0.14),
      color,
      spin: (random() - 0.5) * 12,
      life: 0.6 + random() * 0.5,
      shrink: 0.7,
    });
  }
}

/**
 * The boss goes down: a string of blasts across its hull, then one that fills the court.
 *
 * @param {Effects} effects
 * @param {Extract<GameEvent, { type: 'enemy-down' }>} event
 * @param {() => number} random
 */
function bossDown(effects, { x: middle, y: line, rx, points }, random) {
  const color = `rgb(${ENEMY_RGB.boss})`;
  const blasts = effects.reducedMotion ? 4 : BOSS_BLASTS;

  for (let blast = 0; blast < blasts; blast += 1) {
    const x = middle + (random() - 0.5) * rx * 1.8;
    const y = line + (random() - 0.5) * 64;

    effects.schedule(blast * 0.09, () => {
      effects.blast({ x, y, size: 34 + random() * 30, life: 0.7 });
      effects.burst({ x, y, color: EMBER, count: 16, speed: 340, life: 0.6, size: 2.2 });
      effects.shake(0.4);
    });
  }

  effects.schedule(blasts * 0.09, () => {
    for (const [dx, dy, size] of /** @type {const} */ ([[0, 0, 1.5], [-0.7, 0.1, 1], [0.7, -0.1, 1]])) {
      effects.blast({ x: middle + dx * rx, y: line + dy * rx, size: size * rx + 30, life: 1.25 });
    }

    effects.burst({ x: middle, y: line, color: EMBER, count: 90, speed: 620, life: 1.1, size: 3 });
    effects.ring({ x: middle, y: line, color: AMBER, radius: 20, growth: 900, life: 0.8, width: 8 });
    effects.ring({ x: middle, y: line, color, radius: 10, growth: 560, life: 0.9, width: 4 });
    crumble(effects, { x: middle, y: line, rx }, 'rgb(96, 88, 100)', 16, random);
    effects.flashSparingly(EMBER, 0.3);
    effects.shake(1.2);
  });
  effects.label({ text: `+${points}`, x: middle, y: line + 50, color: AMBER, life: 1.5, size: 30, stack: true });
  effects.pop();
}

/**
 * An enemy goes down.
 *
 * @param {Effects} effects
 * @param {Extract<GameEvent, { type: 'enemy-down' }>} event
 * @param {GameConfig} config
 * @param {() => number} random
 */
function downed(effects, event, config, random) {
  const { kind, x, y, rx: size, points } = event;

  if (kind === 'boss') {
    bossDown(effects, event, random);
    return;
  }

  const color = `rgb(${ENEMY_RGB[kind]})`;
  const heavy = kind === 'gunship' || kind === 'lancer' || kind === 'turret';

  if (ROCK.has(kind)) {
    crumble(effects, event, kind === 'crystal' ? color : 'rgb(116, 102, 98)', kind === 'pebble' ? 4 : 9, random);
    effects.burst({ x, y, color, count: Math.round(6 + size * 0.7), speed: 130 + size * 6, life: 0.5, size: 1.8 });

    if (kind === 'crystal') {
      effects.ring({ x, y, color, radius: 8, growth: 360, life: 0.45, width: 4 });
      effects.shake(0.25);
    }
  } else {
    effects.blast({ x, y, size: heavy ? size * 2.3 : size * 1.9 + 8, life: heavy ? 0.95 : 0.6 });
    effects.burst({ x, y, color: EMBER, count: Math.round(10 + size * 0.8), speed: 160 + size * 7, life: 0.5, size: 2 });
    crumble(effects, event, color, heavy ? 8 : 3, random);

    if (heavy) {
      effects.ring({ x, y, color, radius: size * 0.4, growth: 460, life: 0.45, width: 4 });
      effects.shake(0.55);
    }
  }

  if (points > 0 && NOTED.has(kind)) {
    effects.label({ text: `+${points}`, x: Math.min(Math.max(x, 40), config.width - 40), y: y - 20, color: AMBER, life: 0.7, size: 19, stack: true });
  }

  effects.pop();
}

/**
 * @param {Effects} effects
 * @param {GameEvent} event
 * @param {{ config: GameConfig, random: () => number }} context
 * @returns {boolean} whether the event was one of the Nova game's
 */
export function playNovaEvent(effects, event, { config, random }) {
  const { width, height } = config;
  /** @param {number} x @param {number} [room] @returns {number} where a word over there still fits the court */
  const fit = (x, room = 90) => Math.min(Math.max(x, room), width - room);

  switch (event.type) {
    // The sound tells of these, or the court shows them as they are.
    case 'ship-fire':
    case 'seeker-fire':
    case 'enemy-aim':
    case 'offer':
      return true;
    case 'enemy-hit':
      effects.burst({ x: event.x + (random() - 0.5) * 14, y: event.y + 8, color: `rgb(${ENEMY_RGB[event.kind]})`, count: 3, speed: 190, direction: Math.PI / 2, spread: 2.4, life: 0.22, size: 1.5 });

      // A whole boss that glints would light up a good part of the court.
      if (event.kind !== 'boss') {
        effects.glint(event.id, 0.6);
      }
      return true;
    case 'enemy-down':
      downed(effects, event, config, random);
      return true;
    case 'pod-blast': {
      const { x, y, radius, caught } = event;
      effects.blast({ x, y, size: radius * 1.15, life: 0.9 });
      effects.ring({ x, y, color: AMBER, radius: 14, growth: radius * 5, life: 0.35, width: 6 });
      effects.burst({ x, y, color: EMBER, count: 26, speed: 420, life: 0.6, size: 2.4 });
      effects.flashSparingly(EMBER, 0.1);
      effects.shake(0.5);

      if (caught > 1) {
        effects.label({ text: `CHAIN REACTION ×${caught}`, x: fit(x, 130), y: y - 40, color: AMBER, life: 1, size: 22, stack: true });
      }
      return true;
    }
    case 'enemy-fire':
      effects.ring({ x: event.x, y: event.y, color: `rgba(${ENEMY_FIRE_RGB}, 0.8)`, radius: 3, growth: 90, life: 0.2, width: 2 });
      return true;
    case 'beam':
      effects.burst({ x: event.x, y: event.y, color: `rgb(${ENEMY_FIRE_RGB})`, count: 14, speed: 300, direction: Math.PI / 2, spread: 2.6, life: 0.35, size: 2 });
      effects.shake(0.28);
      return true;
    case 'enemy-arrive': {
      const red = `rgb(${THEME.red})`;
      effects.label({ text: 'WARNING!', x: width / 2, y: height * 0.42, color: red, life: 1.7, size: 40 });
      effects.label({ text: event.name.toUpperCase(), x: width / 2, y: height * 0.42 + 42, color: `rgb(${THEME.text})`, life: 1.7, size: 24, stack: true });
      effects.ring({ x: width / 2, y: height * 0.42, color: red, radius: 30, growth: 700, life: 0.9, width: 6 });
      effects.flashSparingly(red, 0.14);
      effects.shake(0.5);
      return true;
    }
    case 'boss-rage': {
      const red = `rgb(${THEME.red})`;
      effects.blast({ x: event.x + (random() - 0.5) * 50, y: event.y, size: 52, life: 0.8 });
      effects.ring({ x: event.x, y: event.y, color: red, radius: 40, growth: 520, life: 0.6, width: 5 });
      effects.label({ text: event.last ? 'FINAL FURY!' : 'ENRAGED!', x: width / 2, y: height * 0.36, color: red, life: 1, size: 32 });
      effects.shake(0.6);
      return true;
    }
    case 'ship-hit': {
      // The life it costs flashes the board: once is enough.
      const cyan = `rgb(${THEME.side.player.rgb})`;
      effects.blast({ x: event.x, y: event.y, size: 58, life: 0.8 });
      effects.burst({ x: event.x, y: event.y, color: cyan, count: 40, speed: 380, life: 0.7, size: 2.4 });
      effects.burst({ x: event.x, y: event.y, color: EMBER, count: 20, speed: 260, life: 0.5, size: 2 });
      effects.ring({ x: event.x, y: event.y, color: cyan, radius: 12, growth: 620, life: 0.55, width: 5 });
      effects.shake(0.9);
      return true;
    }
    case 'graze': {
      const gold = `rgb(${DUST_RGB})`;
      effects.burst({ x: event.x, y: event.y, color: gold, count: 7, speed: 210, direction: Math.PI / 2, spread: 1.6, life: 0.3, size: 1.7 });
      effects.label({ text: `CLOSE! +${event.points}`, x: fit(event.x, 60), y: event.y - 44, color: gold, life: 0.6, size: 15, stack: true, key: 'near' });
      return true;
    }
    case 'barrel':
      effects.burst({ x: event.x, y: event.y, color: `rgb(${THEME.side.player.rgb})`, count: 12, speed: 260, direction: event.way > 0 ? Math.PI : 0, spread: 1.2, life: 0.35, size: 1.8 });
      return true;
    case 'parry': {
      const gold = `rgb(${DUST_RGB})`;
      effects.ring({ x: event.x, y: event.y, color: gold, radius: 5, growth: 260, life: 0.28, width: 3 });
      effects.burst({ x: event.x, y: event.y, color: gold, count: 12, speed: 320, direction: -Math.PI / 2, spread: 2, life: 0.35, size: 2 });
      effects.label({ text: `DEFLECTED! +${event.points}`, x: fit(event.x), y: event.y - 60, color: gold, life: 0.75, size: 18, stack: true, key: 'near' });
      return true;
    }
    case 'dust':
      effects.burst({ x: event.x, y: event.y, color: `rgb(${DUST_RGB})`, count: 2, speed: 130, direction: -Math.PI / 2, spread: 2.4, life: 0.22, size: 1.4 });
      return true;
    case 'loot-spawn':
      effects.ring({ x: event.x, y: event.y, color: `rgba(${LOOT_STYLE[event.kind].rgb}, 0.9)`, radius: 4, growth: 190, life: 0.4, width: 2 });
      return true;
    case 'loot': {
      const style = LOOT_STYLE[event.kind];
      const color = `rgb(${style.rgb})`;

      effects.burst({ x: event.x, y: event.y, color, count: 30, speed: 300, direction: -Math.PI / 2, spread: Math.PI, life: 0.55, size: 2.2 });
      effects.ring({ x: event.x, y: event.y, color, radius: 10, growth: 420, life: 0.45, width: 4 });
      effects.label({ text: style.label, x: fit(event.x), y: event.y - 60, color, size: 24 });
      return true;
    }
    case 'module': {
      const style = MODULE_STYLE[event.kind];
      const color = `rgb(${style.rgb})`;

      effects.burst({ x: event.x, y: event.y, color, count: 44, speed: 360, life: 0.7, size: 2.4 });
      effects.ring({ x: event.x, y: event.y, color, radius: 60, growth: -90, life: 0.5, width: 4 });
      effects.ring({ x: event.x, y: event.y, color, radius: 10, growth: 520, life: 0.6, width: 5 });
      effects.label({ text: event.level > 1 ? `${style.label} ${event.level}` : style.label, x: fit(event.x, 100), y: event.y - 64, color, life: 1.1, size: 28 });
      effects.flashSparingly(color, 0.12);
      return true;
    }
    case 'shield-back': {
      const violet = `rgb(${LOOT_STYLE.shield.rgb})`;
      effects.ring({ x: event.x, y: event.y, color: violet, radius: 70, growth: -80, life: 0.45, width: 4 });
      effects.label({ text: 'SHIELD UP', x: fit(event.x), y: event.y - 56, color: violet, life: 0.8, size: 17, stack: true });
      return true;
    }
    case 'super-fire': {
      const style = SUPER_STYLE[event.kind];
      const color = `rgb(${style.rgb})`;

      effects.label({ text: `${style.label}!`, x: width / 2, y: height * 0.62, color, size: 38 });
      effects.burst({ x: event.x, y: event.y, color, count: 46, speed: 460, direction: -Math.PI / 2, spread: 2.6, life: 0.6, size: 2.6 });
      effects.ring({ x: event.x, y: event.y, color, radius: 10, growth: 700, life: 0.5, width: 5 });
      effects.flashSparingly(color, 0.14);
      effects.shake(0.45);
      return true;
    }
    case 'chain': {
      const color = `rgb(${SUPER_STYLE.thunder.rgb})`;
      let from = { x: event.x, y: event.y };

      // From the ship to the nearest enemy, and on from one to the next.
      for (const target of event.targets) {
        effects.bolt({ x1: from.x, y1: from.y, x2: target.x, y2: target.y, color, segments: 7, jag: 14, life: 0.4, width: 3 });
        effects.bolt({ x1: from.x, y1: from.y, x2: target.x, y2: target.y, color: THEME.spark, segments: 5, jag: 8, life: 0.25, width: 1.5 });
        from = target;
      }
      return true;
    }
    case 'sector-start': {
      const sector = config.nova?.sectors[event.sector];
      effects.label({ text: `SECTOR ${event.sector + 1}`, x: width / 2, y: height * 0.36, color: `rgb(${THEME.side.player.rgb})`, life: 1.6, size: 34, stack: true });
      effects.label({ text: sector?.name.toUpperCase() ?? '', x: width / 2, y: height * 0.36 + 34, color: `rgb(${THEME.text})`, life: 1.6, size: 20, stack: true });

      if (event.sector === 0) {
        // The one move the ship has that a paddle has not.
        effects.schedule(4.5, () => effects.label({ text: 'STEER TWICE THE SAME WAY TO ROLL', x: width / 2, y: height * 0.7, color: `rgb(${THEME.text})`, life: 2.6, size: 18, stack: true }));
      }
      return true;
    }
    case 'sector-clear': {
      const lime = `rgb(${THEME.lime})`;

      for (let shell = 0; shell < (effects.reducedMotion ? 2 : 5); shell += 1) {
        const x = width * (0.15 + random() * 0.7);
        const y = height * (0.12 + random() * 0.3);
        const color = `rgb(${Object.values(LOOT_STYLE)[shell % 4].rgb})`;

        effects.schedule(shell * 0.12, () => {
          effects.burst({ x, y, color, count: 30, speed: 330, life: 0.9, size: 2.2, gravity: 220 });
          effects.ring({ x, y, color, radius: 6, growth: 300, life: 0.5, width: 3 });
        });
      }

      effects.flashSparingly(lime, 0.14);
      effects.label({ text: event.last ? 'GALAXY SAVED!' : 'SECTOR CLEAR!', x: width / 2, y: height * 0.42, color: lime, life: 1.5, size: 38 });
      effects.label({ text: event.flawless ? `FLAWLESS! +${event.bonus}` : `+${event.bonus}`, x: width / 2, y: height * 0.42 + 40, color: event.flawless ? `rgb(${DUST_RGB})` : AMBER, life: 1.5, size: 24, stack: true });
      return true;
    }
    default:
      return false;
  }
}
