import { droneSpots, temperOf } from '../../domain/abyss.js';
import { BEINGS, GILT, HERO_RGB, SIGN_RGB, THREAT_RGB } from './abyss-style.js';
import { danceStep, drawCake, drawHat } from './abyss-party.js';
import { placeAt } from './abyss-view.js';

/**
 * Everything that stands on a floor of the Abyss game, from the back to the front: pictures of
 * the models from the studio, each turned the way it looks and in the step it is in, on its
 * shadow. Where there is no studio, a lit ball with eyes stands in.
 *
 * @import { AbyssState, FloorLayout, Foe, FoeKind, Friend, GameConfig, Species } from '../../domain/types.js'
 * @import { DepthKind } from '../model/depths.js'
 * @import { GlowSprites } from './court.js'
 * @import { World } from './abyss-style.js'
 * @import { DepthView } from './abyss-view.js'
 *
 * @typedef {{ model: DepthKind, paint: string, glow: string, size: number }} Look
 * @typedef {{ x: number, y: number, kit?: number, turn?: number, wide?: number, tall?: number, alpha?: number, glint?: number }} How
 */

const TURN = Math.PI * 2;
/** The steps of a walk: standing, one foot ahead, standing, the other. */
const STEPS = Object.freeze([0, 1, 0, 2]);
/** How often each takes a step, in steps a second. */
/** @type {Readonly<Record<string, number>>} */
const PACE = Object.freeze({ glimmit: 9, skitter: 12, fangle: 11, coilback: 5, emberling: 10, wardstone: 3.4, tokenjaw: 13 });
/** What hovers, and how far up and down it sways. */
/** @type {Readonly<Record<string, number>>} */
const SWAY = Object.freeze({ glimmit: 3.4, fangle: 4 });
/** How high the top of each one's head is, in heights of its middle: where a hat goes. */
/** @type {Readonly<Record<FoeKind, number>>} */
const CROWN = Object.freeze({ glimmit: 1.36, skitter: 1.8, gloop: 1.86, fangle: 1.2, coilback: 2.28, emberling: 1.95, wardstone: 1.62, tokenjaw: 1.62, collector: 1.6 });
/** Foes hurt and tough enough show how much they have left. */
const GAUGED = 40;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {Look} look
 * @param {How} how `turn` is how far it is turned from how its picture was built, `wide` and `tall`
 *   how it is squashed, and `glint` how brightly a hit shows on it
 * @returns {boolean} whether there was a picture
 */
export function drawFigure(ctx, { studio }, world, { model, paint, glow, size }, { x, y, kit = 0, turn = 0, wide = 1, tall = 1, alpha = 1, glint = 0 }) {
  const shot = studio?.figure({ kind: model, paint, glow, kit }, world, size, turn) ?? null;

  if (!shot) {
    return false;
  }

  const by = size / shot.scale;
  const [w, h] = [shot.canvas.width * by * wide, shot.canvas.height * by * tall];
  const [left, top] = [x - shot.x * by * wide, y - shot.y * by * tall];

  if (alpha < 1) {
    ctx.globalAlpha = alpha;
  }

  ctx.drawImage(shot.canvas, left, top, w, h);

  if (glint > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = glint * 0.75;
    ctx.drawImage(shot.canvas, left, top, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.globalAlpha = 1;
  return true;
}

/**
 * Stands in for a creature with no picture.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} rgb
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
function drawBall(ctx, rgb, x, y, r) {
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.beginPath();
  ctx.arc(x, y - r * 0.8, r, 0, TURN);
  ctx.fill();
  ctx.fillStyle = 'rgb(16, 14, 26)';

  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * r * 0.36, y - r * 0.8, r * 0.17, 0, TURN);
    ctx.fill();
  }
}

/**
 * One soft shadow for everything: a stretched copy each.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
function drawShade(ctx, glows, x, y, r) {
  const shade = glows.layer('abyss shade', '', 64, 64, (paint) => {
    const dark = paint.createRadialGradient(32, 32, 4, 32, 32, 32);
    dark.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    dark.addColorStop(0.6, 'rgba(0, 0, 0, 0.36)');
    dark.addColorStop(1, 'rgba(0, 0, 0, 0)');
    paint.fillStyle = dark;
    paint.fillRect(0, 0, 64, 64);
  });
  ctx.drawImage(shade, x - r * 1.3, y - r * 0.8, r * 2.6, r * 1.6);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {Foe} foe
 * @param {{ x: number, y: number }} at
 * @param {{ base: number, still: boolean, glint: number, hero: { x: number, y: number }, disco: boolean, clock: number }} how
 */
function drawFoe(ctx, glows, world, foe, { x, y }, { base, still, glint, hero, disco, clock }) {
  const { kind, elite, gilded, small, id, age } = foe;
  const being = BEINGS[kind];
  const phase = age + id * 0.37;
  const paint = gilded ? GILT : elite ? '130, 26, 44' : being.paint;

  if (kind === 'collector') {
    drawCollector(ctx, glows, world, foe, { x, y }, { still, glint, hero });
    return;
  }

  let [wide, tall, lift, alpha] = [1, 1, 0, Math.min(1, age * 4)];

  const dance = disco && !still ? danceStep(clock, id) : null;

  if (dance) {
    [wide, tall, lift] = [dance.wide, dance.tall, dance.lift];
  } else if (!still) {
    if (kind === 'gloop') {
      // It squashes as it goes.
      const squash = Math.sin(phase * 5.4) * 0.09;
      wide = 1 + squash;
      tall = 1 - squash;
    } else {
      lift = SWAY[kind] ? Math.sin(phase * 4.4) * SWAY[kind] : Math.abs(Math.sin(phase * PACE[kind] * 0.5 * Math.PI)) * 1.6;
    }
  }

  if (small) {
    // Half of one is its picture made smaller: it is only about for a moment.
    const share = foe.r / base;
    wide *= share;
    tall *= share;
  }

  const kindled = kind === 'emberling' && foe.stage > 0;
  const primed = kind === 'coilback' && !disco && foe.actIn < 0.5 && Math.hypot(hero.x - x, hero.y - y) < 420;

  if (elite || gilded || kindled || primed) {
    const rgb = gilded ? GILT : elite && !kindled ? THREAT_RGB : being.glow;
    const swell = 1 + 0.08 * Math.sin(phase * 5);
    const reach = foe.r * (elite ? 2.7 : 2.4) * swell;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = kindled || primed ? 0.9 : 0.6;
    ctx.drawImage(glows.get(rgb), x - reach, y - being.high * 0.4 - reach * 0.9, reach * 2, reach * 1.8);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  const kit = being.walks ? STEPS[Math.floor(phase * PACE[kind]) % 4] : 0;
  const look = { model: kind, paint: being.paint, glow: being.glow, size: being.size };
  const grown = elite ? foe.r / base : 1;
  const how = { x, y: y + 2 - lift, kit, turn: dance ? Math.PI + dance.twist : foe.face + Math.PI / 2, wide, tall, alpha, glint };
  // A champion looks like any other of its kind until its own pictures are there.
  const drawn = drawFigure(ctx, glows, world, { ...look, paint, size: being.size * grown }, how)
    || ((elite || gilded) && drawFigure(ctx, glows, world, look, { ...how, wide: wide * grown, tall: tall * grown }));

  if (!drawn) {
    drawBall(ctx, being.glow, x, y, foe.r);
  }

  if (elite || disco) {
    drawHat(ctx, glows, disco ? 'party' : 'bowler', x, y - lift - being.high * CROWN[kind] * (foe.r / base) * tall, (disco ? 17 : 21) * (elite ? 1.7 : 1), id);
  }

  if (foe.chill > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55;
    ctx.drawImage(glows.get(SIGN_RGB.frost), x - foe.r * 1.5, y - being.high - foe.r * 1.3, foe.r * 3, foe.r * 3);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  if (foe.hp < foe.maxHp && (elite || kind === 'tokenjaw' || kind === 'wardstone' && foe.maxHp > GAUGED)) {
    const half = elite ? 30 : 17;
    const top = y - being.high * 2.2 * (elite ? foe.r / base : 1) - 12;
    ctx.fillStyle = 'rgba(5, 6, 15, 0.7)';
    ctx.fillRect(x - half - 1, top - 1, half * 2 + 2, elite ? 7 : 5);
    ctx.fillStyle = elite ? `rgb(${THREAT_RGB})` : 'rgb(251, 191, 36)';
    ctx.fillRect(x - half, top, half * 2 * Math.max(0, foe.hp / foe.maxHp), elite ? 5 : 3);
  }
}

/** The glow of its screens in each of the Collector's tempers. */
const TEMPER_GLOW = Object.freeze(['255, 190, 70', '255, 110, 50', '255, 50, 80']);

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {Foe} boss
 * @param {{ x: number, y: number }} at
 * @param {{ still: boolean, glint: number, hero: { x: number, y: number } }} how
 */
function drawCollector(ctx, glows, world, boss, { x, y }, { still, glint, hero }) {
  const being = BEINGS.collector;
  const glow = TEMPER_GLOW[temperOf(boss)];
  // It breathes, and swells before it strikes.
  const breath = still ? 0 : Math.sin(boss.age * 2.1) * 0.012 + (boss.stage === 1 ? 0.025 * Math.sin(boss.age * 26) : 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = boss.stage === 1 ? 0.85 : 0.5;
  ctx.drawImage(glows.get(glow), x - 250, y - 250, 500, 420);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const turn = -Math.max(-0.4, Math.min(0.4, (hero.x - x) / 420));

  if (!drawFigure(ctx, glows, world, { model: 'collector', paint: being.paint, glow, size: being.size }, { x, y: y + 44, kit: boss.stage === 1 ? 1 : 0, turn, wide: 1 + breath, tall: 1 - breath, glint: glint * 0.5 })) {
    drawBall(ctx, glow, x, y + 40, boss.r);
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {Friend} friend
 * @param {{ x: number, y: number }} at
 * @param {{ clock: number, still: boolean }} how
 */
function drawFriend(ctx, glows, world, friend, { x, y }, { clock, still }) {
  const { species, stage, gilded, lunge, id } = friend;
  const being = BEINGS[species];
  const phase = clock + id * 0.6;
  const moved = Math.hypot(friend.x - friend.px, friend.y - friend.py) > 0.12;
  const lift = still ? 0 : SWAY[species] ? Math.sin(phase * 4.4) * SWAY[species] : moved ? Math.abs(Math.sin(phase * PACE[species] * 0.5 * Math.PI || 0)) * 2 : 0;
  const reach = Math.sin(Math.min(1, lunge) * Math.PI) * 9;
  const kit = (being.walks && moved ? STEPS[Math.floor(phase * PACE[species]) % 4] : 0) + (stage - 1) * 4;
  const size = being.size * (0.86 + stage * 0.07);

  const how = { x: x + Math.cos(friend.face) * reach, y: y + 2 + Math.sin(friend.face) * reach - lift, kit, turn: friend.face + Math.PI / 2 };

  if (!drawFigure(ctx, glows, world, { model: species, paint: gilded ? GILT : being.paint, glow: being.glow, size }, how)
    && !drawFigure(ctx, glows, world, { model: species, paint: being.paint, glow: being.glow, size: being.size }, { ...how, kit: 0 })) {
    drawBall(ctx, being.glow, x, y, 12);
  }
}

/** The ring underfoot that tells a friend, and the hero, from a foe. */
/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} r @param {string} color */
function drawRing(ctx, x, y, r, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.72, 0, 0, TURN);
  ctx.stroke();
}

/**
 * The hero's picture before any other, and then those of what is to come on this floor, ordered a
 * few a frame before any of it is about.
 *
 * @param {GlowSprites} glows
 * @param {World} world
 * @param {readonly FloorLayout[]} floors this one, and the one below once it is near
 * @param {DepthView} view
 */
export function prepareBeings({ studio }, world, floors, view) {
  const { paint, glow, size } = BEINGS.hero;
  studio?.figure({ kind: 'hero', paint, glow, kit: 0 }, world, size, Math.PI);

  const kinds = [...new Set(floors.flatMap(({ herds, arrivals, boss }) => [...herds.map(({ kind }) => kind), ...arrivals.map(({ kind }) => kind), ...(boss ? [/** @type {const} */ ('collector')] : [])]))];
  const kits = kinds.flatMap((kind) => (kind === 'collector' ? [0, 1] : BEINGS[kind].walks ? [0, 1, 2] : [0]).map((kit) => ({ kind, kit })));
  const { kind, kit } = kits[view.turn % kits.length];
  const being = BEINGS[kind];
  studio?.figure({ kind, paint: being.paint, glow: kind === 'collector' ? TEMPER_GLOW[0] : being.glow, kit }, world, being.size, kind === 'collector' ? 0 : Math.PI);
}

/**
 * Everything that stands, the farthest back first.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {GameConfig} config
 * @param {World} world
 * @param {GlowSprites} glows
 * @param {{ view: DepthView, glints: ReadonlyMap<number, number>, still: boolean, now: number }} how
 */
export function drawBeings(ctx, abyss, config, world, glows, { view, glints, still, now }) {
  const { hero, blend, clock } = abyss;
  const breeds = /** @type {import('../../domain/types.js').AbyssConfig} */ (config.abyss).breeds;
  const at = placeAt(hero, blend);
  /** @param {number} x @param {number} y @param {number} r */
  const seen = (x, y, r) => x > view.x - r && x < view.x + config.width + r && y > view.y - r && y < view.y + config.height + r * 1.8;
  /** @type {{ y: number, draw: () => void }[]} */
  const standing = [];

  for (const { x, y, r, look } of abyss.posts) {
    if (look < 0 || !seen(x, y, 90)) {
      continue;
    }

    const { size, ...post } = world.posts[look % world.posts.length];
    const share = r / 30;
    drawShade(ctx, glows, x, y + 4, r * 1.5);
    standing.push({ y, draw: () => {
      if (!drawFigure(ctx, glows, world, { ...post, size }, { x, y: y + r * 0.3, turn: ((Math.round(x + y) % 4) * Math.PI) / 2, wide: share, tall: share })) {
        ctx.fillStyle = world.wall;
        ctx.beginPath();
        ctx.ellipse(x, y - r * 0.1, r, r * 0.8, 0, 0, TURN);
        ctx.fill();
      }
    } });
  }

  for (const { x, y, lit } of abyss.cabinets) {
    if (seen(x, y, 90)) {
      drawShade(ctx, glows, x, y + 4, 32);
      standing.push({ y, draw: () => {
        const awake = lit >= 1;
        if (lit > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = lit * 0.7;
          ctx.drawImage(glows.get('130, 230, 255'), x - 90, y - 110, 180, 180);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
        drawFigure(ctx, glows, world, { model: 'cabinet', paint: '70, 50, 140', glow: '130, 230, 255', size: 1.4 }, { x, y: y + 12, kit: awake ? 1 : 0 });
      } });
    }
  }

  if (abyss.cake) {
    const { cake } = abyss;
    standing.push({ y: cake.y, draw: () => drawCake(ctx, cake, glows, clock, still) });
  }

  for (const foe of abyss.foes) {
    const place = placeAt(foe, blend);

    if (seen(place.x, place.y, foe.r + 40)) {
      drawShade(ctx, glows, place.x, place.y + 3, foe.kind === 'collector' ? foe.r * 1.2 : foe.r);
      standing.push({ y: place.y, draw: () => drawFoe(ctx, glows, world, foe, place, { base: breeds[foe.kind].r, still, glint: glints.get(foe.id) ?? 0, hero: at, disco: abyss.disco > 0, clock }) });
    }
  }

  for (const friend of abyss.friends) {
    const place = placeAt(friend, blend);
    drawShade(ctx, glows, place.x, place.y + 3, 13);
    drawRing(ctx, place.x, place.y + 2, 15, friend.gilded ? `rgba(${GILT}, 0.9)` : `rgba(${HERO_RGB}, 0.7)`);
    standing.push({ y: place.y, draw: () => drawFriend(ctx, glows, world, friend, place, { clock, still }) });
  }

  if (hero.hp > 0) {
    drawShade(ctx, glows, at.x, at.y + 2, 15);
    drawRing(ctx, at.x, at.y + 2, 18, `rgba(${HERO_RGB}, 0.95)`);
    standing.push({ y: at.y, draw: () => drawHero(ctx, abyss, world, glows, at, now, still) });
  }

  standing.sort((a, b) => a.y - b.y);

  for (const { draw } of standing) {
    draw();
  }

  const drones = abyss.arms.drones ?? 0;

  if (drones > 0 && hero.hp > 0) {
    const count = /** @type {import('../../domain/types.js').AbyssConfig} */ (config.abyss).arms.drones.count[drones - 1];

    for (const spot of droneSpots(at, clock, count)) {
      drawDrone(ctx, glows, spot.x, spot.y - 14, now);
    }
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {World} world
 * @param {GlowSprites} glows
 * @param {{ x: number, y: number }} at
 * @param {number} now
 * @param {boolean} still
 */
function drawHero(ctx, { hero }, world, glows, { x, y }, now, still) {
  const kit = hero.moving ? STEPS[Math.floor(hero.walked / 17) % 4] : 0;
  const bob = still ? 0 : hero.moving ? Math.abs(Math.sin((hero.walked / 34) * Math.PI)) * 1.8 : 0;
  // Just hurt, they show through, three times a second at most.
  const alpha = hero.safe > 0 && !still ? 0.62 + 0.38 * Math.cos(now / 110) ** 2 : 1;
  const { paint, glow, size } = BEINGS.hero;

  if (!drawFigure(ctx, glows, world, { model: 'hero', paint, glow, size }, { x, y: y + 4 - bob, kit, turn: hero.face + Math.PI / 2, alpha })) {
    drawBall(ctx, HERO_RGB, x, y, 13);
  }

  if (hero.shield > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(glows.get('167, 139, 250'), x - 44, y - 64, 88, 88);
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = 'rgb(196, 181, 253)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y - 18, 29, 0, TURN);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // How much they have left, right by them, where the player looks.
  const share = Math.max(0, hero.hp / hero.maxHp);
  ctx.fillStyle = 'rgba(5, 6, 15, 0.8)';
  ctx.fillRect(x - 23, y + 14, 46, 7);
  ctx.fillStyle = share > 0.5 ? 'rgb(74, 222, 128)' : share > 0.25 ? 'rgb(251, 191, 36)' : 'rgb(251, 90, 110)';
  ctx.fillRect(x - 22, y + 15, 44 * share, 5);
}

/** @param {CanvasRenderingContext2D} ctx @param {GlowSprites} glows @param {number} x @param {number} y @param {number} now */
function drawDrone(ctx, glows, x, y, now) {
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.7;
  ctx.drawImage(glows.get(SIGN_RGB.drones), x - 15, y - 15, 30, 30);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgb(38, 52, 64)';
  ctx.beginPath();
  ctx.ellipse(x, y, 6, 4.4, 0, 0, TURN);
  ctx.fill();
  ctx.fillStyle = `rgb(${SIGN_RGB.drones})`;
  ctx.beginPath();
  ctx.arc(x, y + 0.6, 2, 0, TURN);
  ctx.fill();
  ctx.strokeStyle = 'rgba(210, 240, 236, 0.7)';
  ctx.lineWidth = 1.4;
  const spin = Math.cos(now / 34) * 5;

  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + side * 7 - spin, y - 4);
    ctx.lineTo(x + side * 7 + spin, y - 4);
    ctx.stroke();
  }
}

/** The look of a creature for its portrait in the den. @param {Species} species @param {number} stage @param {boolean} gilded @returns {Look & { kit: number }} */
export function portraitOf(species, stage, gilded) {
  const { paint, glow } = BEINGS[species];
  return { model: species, paint: gilded ? GILT : paint, glow, size: 1, kit: (stage - 1) * 4 };
}
