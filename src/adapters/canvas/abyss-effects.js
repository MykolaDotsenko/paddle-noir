import { JOBS } from '../../application/abyss-banter.js';
import { REST } from '../../domain/abyss-space.js';
import { BEINGS, GILT, GLINT_RGB, HERO_RGB, RARITY_RGB, SIGN_RGB, THREAT_RGB } from './abyss-style.js';
import { THEME } from './theme.js';

/**
 * What the Abyss game's events look like. They happen on the floor, in its own places; what is
 * called out is called out on the board. So much goes down at once that each foe leaves only a
 * puff, and the few big things get the light.
 *
 * @import { AbyssConfig, GameConfig, GameEvent, GameState } from '../../domain/types.js'
 * @import { Effects } from '../effects.js'
 */

/** One step may bring down dozens: only so many of them show. */
const MOST_PUFFS = 7;
const CALLOUT = 236;
const TITLES = Object.freeze({ soul: '', chest: '', heart: 'HEALED', lodestone: 'ALL GLINTS!', bomb: 'BOOM!' });

/** @param {string} rgb */
const solid = (rgb) => `rgb(${rgb})`;

/**
 * @param {Effects} effects
 * @param {readonly GameEvent[]} events
 * @param {{ config: GameConfig, state?: GameState, random: () => number }} context
 */
export function playAbyssEvents(effects, events, { config, state, random }) {
  const rules = /** @type {AbyssConfig} */ (config.abyss);
  const middle = config.width / 2;
  const hero = state?.abyss?.hero ?? { x: 0, y: 0 };
  let puffs = 0;
  let hits = 0;

  /** @param {string} text @param {string} rgb @param {{ size?: number, life?: number, y?: number, stack?: boolean, key?: string }} [style] */
  const call = (text, rgb, { size = 30, life = 1.3, y = CALLOUT, stack = true, key = 'call' } = {}) => effects.label({ text, x: middle, y, color: solid(rgb), life, size, stack, key });
  /** @param {{ x: number, y: number }} at @param {string} rgb @param {number} growth @param {number} [life] @param {number} [width] @param {number} [radius] */
  const ring = ({ x, y }, rgb, growth, life = 0.4, width = 3, radius = 6) => effects.ring({ x, y, color: `rgba(${rgb}, 0.9)`, radius, growth, life, width });

  /** @param {string} text under what is called out @param {string} rgb @param {number} life */
  const note = (text, rgb, life) => effects.label({ text, x: middle, y: CALLOUT + 30, color: solid(rgb), life, size: 17, stack: true, key: 'note' });

  for (const event of events) {
    switch (event.type) {
      case 'match-start':
        effects.clear();
        break;
      case 'foe-hit':
        effects.glint(event.id, 0.8);
        if ((hits += 1) <= 4) {
          effects.burst({ x: event.x, y: event.y - 10, color: 'rgb(255, 236, 190)', count: 2, speed: 150, life: 0.22, size: 1.6 });
        }
        break;
      case 'foe-down': {
        const { x, y, r, elite, gilded, kind } = event;
        const rgb = gilded ? GILT : BEINGS[kind].glow;

        if (kind === 'collector') {
          fall(effects, event, random);
          call('THE COLLECTOR IS DOWN', '255, 214, 120', { size: 34, life: 2.6 });
          note('He was long overdue a holiday', '255, 214, 120', 2.6);
          break;
        }

        if (elite) {
          effects.blast({ x, y: y - 14, size: r * 2.1, life: 0.8 });
          effects.burst({ x, y: y - 14, color: solid(rgb), count: 40, speed: 380, life: 0.7, size: 2.6 });
          ring({ x, y }, rgb, 520, 0.55, 6, r);
          effects.shake(0.6);
          break;
        }

        if ((puffs += 1) > MOST_PUFFS) {
          break;
        }

        effects.burst({ x, y: y - 10, color: solid(rgb), count: gilded ? 30 : 6, speed: 170 + r * 3, life: 0.4, size: 2.4 });
        if (puffs <= 3) {
          effects.ring({ x, y: y - 8, color: `rgba(${rgb}, 0.7)`, radius: r * 0.4, growth: 130, life: 0.22, width: 3 });
        }
        break;
      }
      case 'foe-arrive':
        if (event.kind === 'collector') {
          effects.shake(0.9);
          ring(event, THREAT_RGB, 700, 0.9, 6, 60);
        } else {
          note(JOBS[event.kind], '240, 226, 236', 2.2);
          call(event.kind === 'tokenjaw' ? 'TOKEN THIEF! CATCH IT!' : `CHAMPION ${event.name.toUpperCase()}`, event.kind === 'tokenjaw' ? '255, 200, 90' : THREAT_RGB, { size: 26, life: 1.8 });
        }
        break;
      case 'surge':
        call(`${event.name.toUpperCase()} SURGE!`, THREAT_RGB, { size: 28, life: 1.6 });
        effects.shake(0.3);
        break;
      case 'foe-shot':
        effects.burst({ x: event.x, y: event.y - 12, color: solid(THREAT_RGB), count: 5, speed: 120, life: 0.25, size: 1.8 });
        break;
      case 'omen-burst':
        effects.blast({ x: event.x, y: event.y - 8, size: event.r * 1.05, life: 0.6 });
        effects.burst({ x: event.x, y: event.y, color: 'rgb(255, 206, 100)', count: 14, speed: 300, life: 0.5, size: 2.4 });
        ring(event, THREAT_RGB, 260, 0.35, 4, event.r * 0.5);
        effects.shake(0.3);
        break;
      case 'boss-act':
        if (event.act === 'drag') {
          effects.implode({ x: event.x, y: event.y, color: solid(THREAT_RGB), count: 40, radius: 320, life: 0.9, size: 2.4 });
        }
        break;
      case 'foe-rage':
        ring(event, THREAT_RGB, 760, 0.8, 8, 40);
        effects.burst({ x: event.x, y: event.y - 40, color: solid(THREAT_RGB), count: 50, speed: 460, life: 0.8, size: 2.6 });
        effects.flashSparingly(solid(THREAT_RGB), 0.2);
        effects.shake(0.9);
        call(event.phase === 1 ? '"THAT WAS MY GOOD SCREEN!"' : '"I WANT YOUR MANAGER!"', '255, 150, 120', { size: 26, life: 1.8 });
        break;
      case 'hero-hit':
        effects.burst({ x: event.x, y: event.y - 16, color: solid(THREAT_RGB), count: 16, speed: 260, life: 0.4, size: 2.2 });
        ring(event, THREAT_RGB, 180, 0.3, 4, 14);
        effects.flashSparingly(solid(THREAT_RGB), 0.13);
        effects.shake(0.42);
        break;
      case 'hero-block':
        ring({ x: event.x, y: event.y - 18 }, '196, 181, 253', 260, 0.4, 5, 26);
        effects.burst({ x: event.x, y: event.y - 18, color: 'rgb(196, 181, 253)', count: 18, speed: 260, life: 0.4 });
        break;
      case 'hero-shield':
        ring({ x: event.x, y: event.y - 18 }, '196, 181, 253', -60, 0.4, 4, 58);
        break;
      case 'hero-heal':
        if (event.amount > 5) {
          effects.burst({ x: event.x, y: event.y - 14, color: 'rgb(120, 240, 150)', count: 16, speed: 130, life: 0.7, size: 2.4, gravity: -160 });
        }
        break;
      case 'hero-rise':
        call('SECOND COIN!', '251, 191, 36', { size: 38, life: 1.9 });
        ring(event, '251, 191, 36', 900, 0.8, 9, 20);
        effects.flashSparingly(solid('251, 191, 36'), 0.24);
        break;
      case 'arm':
        strike(effects, event);
        break;
      case 'disc-bounce':
        effects.burst({ x: event.x, y: event.y - 12, color: solid(SIGN_RGB.rebound), count: 7, speed: 210, life: 0.25, size: 2 });
        break;
      case 'friend-act':
        act(effects, event);
        break;
      case 'level':
        call('LEVEL UP!', GLINT_RGB, { size: 34, life: 0.9, y: 300 });
        ring(event, GLINT_RGB, 520, 0.5, 6, 16);
        effects.burst({ x: event.x, y: event.y - 16, color: solid(GLINT_RGB), count: 26, speed: 260, life: 0.6, size: 2.2 });
        effects.pop();
        break;
      case 'card': {
        effects.clearLabels();
        const rgb = SIGN_RGB[event.kind];
        const arm = Object.hasOwn(rules.arms, event.kind) ? rules.arms[/** @type {import('../../domain/types.js').ArmKind} */ (event.kind)] : null;
        ring(event, rgb, 460, 0.5, 5, 14);

        if (arm && event.level > 5) {
          call(`${arm.ascended.toUpperCase()}!`, rgb, { size: 44, life: 2.2, y: 270 });
          ring(event, rgb, 980, 0.9, 10, 14);
          effects.flashSparingly(solid(rgb), 0.22);
          effects.shake(0.6);
        }
        break;
      }
      case 'find':
        ring(event, HERO_RGB, 220, 0.35, 3, 10);
        if (TITLES[event.kind]) {
          call(TITLES[event.kind], event.kind === 'heart' ? '120, 240, 150' : '253, 224, 130', { size: 26, life: 0.9 });
        }
        break;
      case 'bomb':
        effects.blast({ x: event.x, y: event.y - 10, size: 190, life: 0.9 });
        ring(event, '255, 170, 90', event.r * 1.7, 0.55, 12, 20);
        effects.flashSparingly('rgb(255, 170, 90)', 0.24);
        effects.shake(1);
        break;
      case 'friend-join': {
        const { name } = rules.breeds[event.species];
        const rgb = event.gilded ? GILT : '125, 255, 214';
        call(event.sent ? `${name.toUpperCase()} BONDED` : `${event.gilded ? 'GILDED ' : ''}${name.toUpperCase()} JOINS YOU!`, rgb, { size: 32, life: 2 });
        ring(event, rgb, 420, 0.6, 6, 10);
        effects.burst({ x: event.x, y: event.y - 14, color: solid(rgb), count: 34, speed: 260, life: 0.8, size: 2.4 });
        break;
      }
      case 'friend-evolve': {
        const { name } = rules.breeds[event.species];
        call(`${name.toUpperCase()} EVOLVED!`, GILT, { size: 36, life: 2.2 });
        ring(event, GILT, 640, 0.8, 8, 10);
        effects.implode({ x: event.x, y: event.y - 14, color: solid(GILT), count: 30, radius: 120, life: 0.4, size: 2.4 });
        effects.flashSparingly(solid(GILT), 0.14);
        break;
      }
      case 'relic': {
        const relic = rules.relics.find(({ id }) => id === event.id);
        if (relic) {
          const rgb = RARITY_RGB[relic.rarity];
          call(`${relic.name.toUpperCase()}`, rgb, { size: 34, life: 2.4, key: 'relic' });
          effects.label({ text: `${relic.rarity} relic, yours to keep`, x: middle, y: CALLOUT + 32, color: solid(rgb), life: 2.4, size: 16, stack: true, key: 'relic-note' });
          ring(event, rgb, 560, 0.8, 8, 14);
          effects.burst({ x: event.x, y: event.y - 12, color: solid(rgb), count: 44, speed: 330, life: 0.9, size: 2.6 });
        }
        break;
      }
      case 'cabinet':
        call('IT STILL WORKS!', '130, 230, 255', { size: 26, life: 1.2 });
        ring(event, '130, 230, 255', 420, 0.5, 5, 20);
        break;
      case 'serve': {
        const { rest } = rules.loadout;
        if (rest > 0) {
          call('WELL RESTED!', '150, 235, 170', { size: 30, life: 2.4 });
          note(`${rest === 1 ? 'One nap' : `${rest} naps`}: +${rest * REST.health} health, hit ${Math.round(rest * REST.might * 100)}% harder`, '214, 246, 220', 3);
        }
        break;
      }
      case 'disco':
        call('DANCE BREAK!', '255, 150, 220', { size: 46, life: 2.4 });
        note('Nobody can hurt you, and everybody tips double', '255, 206, 240', 3);
        ring(event, '255, 150, 220', 620, 0.9, 8, 20);
        break;
      case 'disco-end':
        call('BACK TO WORK...', '190, 190, 220', { size: 24, life: 1.2 });
        break;
      case 'cake':
        call('CAKE!', '255, 190, 210', { size: 50, life: 2.4 });
        note('So there WAS cake. They only have eyes for it', '255, 224, 200', 3);
        ring(event, '255, 190, 210', 420, 0.8, 7, 20);
        break;
      case 'cake-end':
        effects.burst({ x: event.x, y: event.y - 10, color: 'rgb(255, 206, 170)', count: 18, speed: 170, life: 0.6, size: 3 });
        call('Burp.', '255, 224, 200', { size: 26, life: 1.4 });
        break;
      case 'hatch-open':
        call('THE HATCH IS OPEN', HERO_RGB, { size: 30, life: 2.2 });
        ring(event, HERO_RGB, 700, 1, 6, 30);
        break;
      case 'floor-clear':
        effects.clearLabels();
        if (!event.last) {
          effects.flashSparingly('rgb(5, 6, 15)', 0.95);
        }
        break;
      case 'game-over':
        if (event.winner === 'opponent') {
          effects.blast({ x: hero.x, y: hero.y - 14, size: 60, life: 0.9 });
          effects.burst({ x: hero.x, y: hero.y - 14, color: solid(HERO_RGB), count: 50, speed: 360, life: 1.1, size: 2.6 });
          effects.flashSparingly(solid(THEME.red), 0.2);
          effects.shake(0.9);
        } else {
          for (let index = 0; index < 8; index += 1) {
            const at = { x: hero.x + (random() - 0.5) * 420, y: hero.y - 60 + (random() - 0.5) * 420 };
            effects.schedule(index * 0.2, () => {
              effects.burst({ ...at, color: solid(index % 2 ? GILT : HERO_RGB), count: 40, speed: 300, life: 1, size: 2.4, gravity: 120 });
              ring(at, index % 2 ? GILT : HERO_RGB, 240, 0.5);
            });
          }
        }
        break;
      default:
        break;
    }
  }
}

/** @param {Effects} effects @param {Extract<GameEvent, { type: 'arm' }>} event */
function strike(effects, { arm, x, y, r = 0, ascended, targets = [] }) {
  const rgb = SIGN_RGB[arm];

  if (arm === 'arc') {
    let from = { x, y: y - 22 };

    for (const target of targets) {
      const to = { x: target.x, y: target.y - 10 };
      effects.bolt({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, color: `rgba(${rgb}, 0.45)`, width: ascended ? 9 : 7, jag: 20, life: 0.24 });
      effects.bolt({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, color: 'rgb(226, 230, 248)', width: 2, jag: 14, life: 0.2 });
      effects.burst({ ...to, color: solid(rgb), count: 5, speed: 190, life: 0.25, size: 1.8 });
      // From one to the next, as lightning goes.
      from = to;
    }
  } else if (arm === 'frost') {
    const life = 0.42;
    effects.ring({ x, y: y - 6, color: `rgba(${rgb}, 0.95)`, radius: 14, growth: (r - 14) / life, life, width: ascended ? 14 : 9 });
    effects.ring({ x, y: y - 6, color: 'rgba(226, 238, 248, 0.8)', radius: 6, growth: (r - 20) / life, life, width: 3 });
    effects.burst({ x, y: y - 6, color: 'rgb(200, 228, 248)', count: 22, speed: r * 3.2, life: 0.45, size: 2 });
  } else if (arm === 'spark') {
    effects.burst({ x, y: y - 16, color: solid(rgb), count: 3, speed: 130, life: 0.16, size: 1.6 });
  }
}

/** @param {Effects} effects @param {Extract<GameEvent, { type: 'friend-act' }>} event */
function act(effects, { species, x, y, r = 40, targets = [] }) {
  const rgb = BEINGS[species].glow;

  if (species === 'coilback') {
    for (const target of targets) {
      effects.bolt({ x1: x, y1: y - 24, x2: target.x, y2: target.y - 10, color: `rgba(${rgb}, 0.9)`, width: 3, jag: 14, life: 0.2 });
    }
  } else if (species === 'emberling') {
    effects.blast({ x, y: y - 10, size: r * 1.05, life: 0.55 });
    effects.ring({ x, y, color: `rgba(${rgb}, 0.9)`, radius: 10, growth: r * 2.4, life: 0.35, width: 5 });
  } else if (species === 'wardstone') {
    effects.ring({ x, y, color: `rgba(${rgb}, 0.9)`, radius: 12, growth: r * 2.6, life: 0.4, width: 6 });
    effects.shake(0.14);
  } else {
    effects.burst({ x, y: y - 10, color: solid(rgb), count: 5, speed: 170, life: 0.22, size: 2 });
  }
}

/** The Collector comes apart. @param {Effects} effects @param {{ x: number, y: number, r: number }} event @param {() => number} random */
function fall(effects, { x, y, r }, random) {
  const blasts = effects.reducedMotion ? 4 : 12;

  for (let index = 0; index < blasts; index += 1) {
    const at = { x: x + (random() - 0.5) * r * 2, y: y - 20 + (random() - 0.5) * r * 1.6 };
    effects.schedule(index * 0.1, () => {
      effects.blast({ ...at, size: 44 + random() * 34, life: 0.8 });
      effects.burst({ ...at, color: solid(GILT), count: 22, speed: 380, life: 0.9, size: 3, gravity: 320 });
      effects.shake(0.4);
    });
  }

  effects.schedule(blasts * 0.1, () => {
    effects.blast({ x, y: y - 20, size: r * 2.1, life: 1.3 });
    effects.burst({ x, y: y - 20, color: solid(GILT), count: 120, speed: 640, life: 1.4, size: 3.4, gravity: 260 });
    effects.ring({ x, y, color: `rgba(${GILT}, 0.95)`, radius: 30, growth: 900, life: 0.9, width: 12 });
    effects.flashSparingly('rgb(255, 190, 90)', 0.3);
    effects.shake(1.2);
  });
}
