import { CAKE_SECONDS, DISCO_SECONDS } from '../../domain/abyss.js';
import { BEINGS, GILT } from './abyss-style.js';
import { placeAt } from './abyss-view.js';
import { FONT, roundedRect } from './theme.js';

/**
 * How the bright side of the Abyss game looks: balloons that take everybody home, what is being
 * said, hats, the dance floor a cabinet makes when it still knows a song, and the cake.
 *
 * @import { AbyssState, GameConfig } from '../../domain/types.js'
 * @import { Leaver } from './abyss-cheer.js'
 * @import { GlowSprites } from './court.js'
 * @import { DepthView } from './abyss-view.js'
 */

const TURN = Math.PI * 2;
const BALLOONS = Object.freeze(['255, 92, 138', '80, 200, 255', '255, 196, 60', '120, 226, 130', '190, 130, 255']);
/** Beats a second of the song. */
const TEMPO = 2;

/**
 * Where a leaver is by now: up, faster and faster, and a little from side to side.
 *
 * @param {Leaver} leaver
 */
export function aloft({ id, x, y, age, life }) {
  const share = Math.max(0, age) / life;
  return { x: x + Math.sin(age * 3 + id) * 9 * share, y: y - 20 * Math.min(1, share * 5) - 150 * share ** 1.6, alpha: Math.min(1, (1 - share) * 3) };
}

/** @param {GlowSprites} glows @param {string} rgb */
const balloonOf = (glows, rgb) => glows.layer(`balloon ${rgb}`, '', 66, 84, (ctx) => {
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.beginPath();
  ctx.ellipse(33, 36, 27, 32, 0, 0, TURN);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(33, 65);
  ctx.lineTo(26, 76);
  ctx.lineTo(40, 76);
  ctx.closePath();
  ctx.fill();
  // Round, and lit from above.
  const shade = ctx.createRadialGradient(24, 24, 4, 33, 38, 36);
  shade.addColorStop(0, 'rgba(255, 250, 235, 0.72)');
  shade.addColorStop(0.3, 'rgba(255, 250, 235, 0.08)');
  shade.addColorStop(1, 'rgba(10, 6, 30, 0.5)');
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.ellipse(33, 36, 27, 32, 0, 0, TURN);
  ctx.fill();
});

/**
 * Those on their way home, each under a balloon, and the Collector under a bunch of them.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {readonly Leaver[]} leavers
 * @param {GlowSprites} glows
 * @param {(leaver: Leaver, at: { x: number, y: number, alpha: number }) => void} drawBody
 */
export function drawLeavers(ctx, leavers, glows, drawBody) {
  for (const leaver of leavers) {
    if (leaver.age < 0) {
      continue;
    }

    const at = aloft(leaver);
    const top = at.y - BEINGS[leaver.kind].high * 2 * leaver.size;
    const bunch = leaver.kind === 'collector' ? 5 : 1;
    const by = leaver.kind === 'collector' ? 1.5 : 0.62 * Math.max(0.8, leaver.size);
    ctx.globalAlpha = at.alpha;
    ctx.strokeStyle = 'rgba(226, 222, 244, 0.75)';
    ctx.lineWidth = 1;

    for (let index = 0; index < bunch; index += 1) {
      const aside = (index - (bunch - 1) / 2) * 34;
      const [x, y] = [at.x + aside + Math.sin(leaver.age * 2.2 + index) * 2, top - 22 * by - (bunch > 1 ? 70 - Math.abs(aside) * 0.6 : 8)];
      ctx.beginPath();
      ctx.moveTo(at.x, top + 4);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.drawImage(balloonOf(glows, leaver.gilded ? GILT : BALLOONS[(leaver.id + index) % BALLOONS.length]), x - 16.5 * by, y - 38 * by, 33 * by, 42 * by);
    }

    ctx.globalAlpha = 1;
    drawBody(leaver, at);
  }
}

/**
 * Where whoever is talking has their head and their feet, or null once they are gone.
 *
 * @param {string} who
 * @param {AbyssState} abyss
 * @param {GameConfig} config
 * @param {readonly Leaver[]} leavers
 */
function headOf(who, { foes, friends, blend }, config, leavers) {
  const [what, name] = who.split(' ');

  if (what === 'home') {
    const leaver = leavers.find(({ id }) => id === Number(name));
    const at = leaver && aloft(leaver);
    return at ? { x: at.x, y: at.y - BEINGS[leaver.kind].high * 2 - 30, foot: at.y } : null;
  }

  if (what === 'friend') {
    const friend = friends.find(({ species }) => species === name);
    const at = friend && placeAt(friend, blend);
    return at ? { x: at.x, y: at.y - BEINGS[friend.species].high * 2.2, foot: at.y } : null;
  }

  const foe = foes.find(({ id }) => id === Number(name));

  if (!foe) {
    return null;
  }

  const at = placeAt(foe, blend);
  const grown = foe.r / /** @type {import('../../domain/types.js').AbyssConfig} */ (config.abyss).breeds[foe.kind].r;
  return { x: at.x, y: at.y - BEINGS[foe.kind].high * (foe.kind === 'collector' ? 1.6 : 2.2) * grown - (foe.elite ? 26 : 0), foot: at.y };
}

/**
 * What is being said, each in its bubble. A talker who is off the board is not heard.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {GameConfig} config
 * @param {DepthView} view
 */
export function drawBubbles(ctx, abyss, config, view) {
  for (const { who, text, age, life } of view.cheer.bubbles) {
    const head = headOf(who, abyss, config, view.cheer.leavers);

    if (!head || head.x < view.x || head.x > view.x + config.width || head.foot < view.y + 40 || head.y > view.y + config.height) {
      continue;
    }

    ctx.save();
    ctx.font = `700 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapped(ctx, text, 178);
    const wide = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 22;
    const high = lines.length * 19 + 13;
    const left = Math.min(view.x + config.width - wide - 8, Math.max(view.x + 8, head.x - wide / 2));
    const top = Math.max(view.y + 76, head.y - high - 12);
    const swell = Math.min(1, 0.5 + age * 5);
    ctx.globalAlpha = Math.min(1, age * 8, (life - age) * 5) * 0.95;
    ctx.translate(head.x, top + high);
    ctx.scale(swell, swell);
    ctx.translate(-head.x, -top - high);
    ctx.fillStyle = 'rgb(240, 235, 222)';
    roundedRect(ctx, left, top, wide, high, 11);
    ctx.fill();
    const tail = Math.min(left + wide - 18, Math.max(left + 18, head.x));
    ctx.beginPath();
    ctx.moveTo(tail - 7, top + high - 1);
    ctx.lineTo(tail + 7, top + high - 1);
    ctx.lineTo(head.x, top + high + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgb(30, 24, 52)';
    lines.forEach((line, index) => ctx.fillText(line, left + wide / 2, top + 16.5 + index * 19));
    ctx.restore();
  }
}

/** @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} most @returns {string[]} */
function wrapped(ctx, text, most) {
  const lines = [''];

  for (const word of text.split(' ')) {
    const tried = `${lines[lines.length - 1]} ${word}`.trim();

    if (lines[lines.length - 1] && ctx.measureText(tried).width > most) {
      lines.push(word);
    } else {
      lines[lines.length - 1] = tried;
    }
  }

  return lines;
}

/** @param {number} disco seconds of the song left @returns {number} how far the lights are up, from 0 to 1 */
const upFor = (disco) => Math.min(1, disco * 1.4, (DISCO_SECONDS - disco) * 2.5);

/**
 * The colored lights of the dance floor. They sweep, and never blink.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {GlowSprites} glows
 * @param {DepthView} view
 * @param {GameConfig} config
 * @param {boolean} still
 */
export function drawDanceFloor(ctx, { disco, clock }, glows, view, { width, height }, still) {
  if (disco <= 0) {
    return;
  }

  const time = still ? 0 : clock;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = upFor(disco) * 0.95;

  for (let index = 0; index < 10; index += 1) {
    const x = view.x + width * (0.5 + 0.5 * Math.sin(time * (0.7 + (index % 3) * 0.23) + index * 1.9));
    const y = view.y + height * (0.5 + 0.46 * Math.cos(time * (0.5 + (index % 4) * 0.17) + index * 2.6));
    ctx.drawImage(glows.get(BALLOONS[index % BALLOONS.length]), x - 125, y - 90, 250, 180);
  }

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * The mirror ball, let down from the dark while the song lasts.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {AbyssState} abyss
 * @param {DepthView} view
 * @param {GameConfig} config
 * @param {boolean} still
 */
export function drawMirrorBall(ctx, { disco, clock }, view, { width }, still) {
  if (disco <= 0) {
    return;
  }

  const r = 30;
  const [x, y] = [view.x + width / 2, view.y - 40 + 142 * upFor(disco)];
  const turn = still ? 0 : clock * 0.9;
  ctx.strokeStyle = 'rgba(200, 200, 226, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, view.y);
  ctx.lineTo(x, y - r);
  ctx.stroke();
  ctx.fillStyle = 'rgb(52, 50, 84)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TURN);
  ctx.fill();

  // Its little mirrors, row by row, each in the light of one of the lamps.
  for (let row = -3; row <= 3; row += 1) {
    const slope = (row / 7) * Math.PI;
    const round = Math.cos(slope) * r;

    for (let column = 0; column < 14; column += 1) {
      const angle = (((column / 14) * TURN + turn) % TURN) - Math.PI;

      if (Math.abs(angle) > 1.45) {
        continue;
      }

      const facing = Math.cos(angle);
      ctx.fillStyle = `rgb(${BALLOONS[(column + row + 21) % BALLOONS.length]})`;
      ctx.globalAlpha = 0.25 + 0.7 * facing ** 3;
      ctx.fillRect(x + Math.sin(angle) * round - 4.4 * facing, y + Math.sin(slope) * r - 3.6, 8.4 * facing, 7.2);
    }
  }

  ctx.globalAlpha = 0.8;
  ctx.fillStyle = 'rgb(244, 240, 228)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.36, y - r * 0.42, 5, 3.4, -0.6, 0, TURN);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** How much of a cake is still there, as a share. @param {{ left: number }} cake */
const leftOf = ({ left }) => Math.min(1, left / (CAKE_SECONDS - 0.8));

/**
 * The cake, a slice less every second, with its candles lit until the last one.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, left: number }} cake
 * @param {GlowSprites} glows
 * @param {number} clock seconds
 * @param {boolean} still
 */
export function drawCake(ctx, cake, glows, clock, still) {
  const slices = 8;
  const eaten = Math.min(slices - 1, Math.floor((1 - leftOf(cake)) * slices));
  // It pops up, a little too fast.
  const age = CAKE_SECONDS - cake.left;
  const swell = still ? 1 : Math.min(1, age * 5) * (1 + 0.16 * Math.exp(-age * 5) * Math.sin(age * 22));
  const size = 112 * swell;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.6;
  ctx.drawImage(glows.get('255, 190, 120'), cake.x - 95, cake.y - 95, 190, 170);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const picture = glows.layer(`cake ${eaten}`, '', 184, 184, (paint) => paintCake(paint, slices, eaten));
  ctx.drawImage(picture, cake.x - size / 2, cake.y - size * 0.62, size, size);

  for (const [index, [dx, dy]] of CANDLES.entries()) {
    if (index < CANDLES.length - eaten / 2) {
      const flicker = still ? 0 : Math.sin(clock * 11 + index * 2) * 1.2;
      ctx.drawImage(glows.get('255, 214, 120'), cake.x + (dx * size) / 184 - 8, cake.y - size * 0.62 + ((dy - 4) * size) / 184 - 9 - flicker, 16, 18 + flicker);
    }
  }
}

/** Where the candles' flames are on the cake's picture, from its middle and from its top. */
const CANDLES = Object.freeze(/** @type {[number, number][]} */ ([[-20, 26], [0, 18], [20, 26], [0, 36]]));

/**
 * A cake of two tiers, seen from a little above.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} slices
 * @param {number} eaten
 */
function paintCake(ctx, slices, eaten) {
  /** @param {number} y @param {number} wide @param {number} high @param {string} side @param {string} top @param {number} gone from the front, in radians */
  const tier = (y, wide, high, side, top, gone) => {
    const flat = wide * 0.46;
    const [from, to] = [Math.PI / 2 + gone / 2, Math.PI / 2 - gone / 2 + TURN];
    /** @param {number} dy */
    const outline = (dy) => {
      ctx.beginPath();
      if (gone > 0) ctx.moveTo(92, y + dy);
      ctx.ellipse(92, y + dy, wide, flat, 0, from, to);
      ctx.closePath();
    };
    // Its body, a slice at a time from the plate up: sponge, a line of jam, icing.
    for (let dy = high; dy > 0; dy -= 1) {
      const share = dy / high;
      ctx.fillStyle = gone > 0 && Math.abs(share - 0.5) < 0.1 ? 'rgb(208, 44, 84)' : share < 0.24 ? top : side;
      outline(dy);
      ctx.fill();
    }
    ctx.fillStyle = top;
    outline(0);
    ctx.fill();
    // Icing that runs over the edge, and cherries round the top.
    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * TURN;
      const apart = Math.abs(((angle - Math.PI / 2 + Math.PI * 3) % TURN) - Math.PI);
      if (apart < gone / 2 + 0.1 || Math.sin(angle) < -0.2) continue;
      const [x, edge] = [92 + Math.cos(angle) * (wide - 1), y + Math.sin(angle) * (flat - 1)];
      ctx.fillStyle = top;
      ctx.beginPath();
      ctx.ellipse(x, edge + high * 0.24, wide * 0.1, high * (0.2 + 0.14 * (index % 3)), 0, 0, TURN);
      ctx.fill();
    }
    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * TURN + 0.3;
      const apart = Math.abs(((angle - Math.PI / 2 + Math.PI * 3) % TURN) - Math.PI);
      if (apart < gone / 2 + 0.16) continue;
      ctx.fillStyle = 'rgb(214, 34, 66)';
      ctx.beginPath();
      ctx.arc(92 + Math.cos(angle) * wide * 0.84, y + Math.sin(angle) * flat * 0.84 - 3, 4.6, 0, TURN);
      ctx.fill();
      ctx.fillStyle = 'rgba(250, 226, 220, 0.9)';
      ctx.beginPath();
      ctx.arc(90.6 + Math.cos(angle) * wide * 0.84, y + Math.sin(angle) * flat * 0.84 - 4.6, 1.4, 0, TURN);
      ctx.fill();
    }
  };

  // The plate.
  ctx.fillStyle = 'rgba(8, 4, 20, 0.45)';
  ctx.beginPath();
  ctx.ellipse(92, 146, 84, 34, 0, 0, TURN);
  ctx.fill();
  ctx.fillStyle = 'rgb(196, 204, 226)';
  ctx.beginPath();
  ctx.ellipse(92, 138, 82, 36, 0, 0, TURN);
  ctx.fill();
  ctx.fillStyle = 'rgb(226, 230, 244)';
  ctx.beginPath();
  ctx.ellipse(92, 135, 74, 31, 0, 0, TURN);
  ctx.fill();

  const gone = (eaten / slices) * TURN;
  tier(98, 62, 36, 'rgb(236, 188, 120)', 'rgb(255, 170, 200)', gone);

  // The upper tier goes first of all, once half of it is eaten.
  if (eaten < slices / 2) {
    tier(66, 38, 30, 'rgb(236, 188, 120)', 'rgb(244, 232, 214)', eaten > 1 ? gone * 1.4 : 0);
    for (const [index, [dx, dy]] of CANDLES.entries()) {
      ctx.fillStyle = `rgb(${BALLOONS[index]})`;
      ctx.fillRect(89.5 + dx, dy, 5, 24);
      ctx.fillStyle = 'rgba(250, 244, 226, 0.7)';
      ctx.fillRect(89.5 + dx, dy + 6, 5, 3);
      ctx.fillRect(89.5 + dx, dy + 14, 5, 3);
    }
  }
}

/**
 * How somebody dances: a hop on every beat, a twist this way and that, in time with everybody.
 *
 * @param {number} clock seconds
 * @param {number} id
 */
export function danceStep(clock, id) {
  const beat = clock * TEMPO * Math.PI;
  const squash = Math.cos(beat * 2) * 0.07;
  return { lift: Math.abs(Math.sin(beat)) * 8, twist: Math.sin(beat + (id % 2) * Math.PI) * 0.75, wide: 1 + squash, tall: 1 - squash };
}

/**
 * A party hat, or the bowler a champion wears to work.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {GlowSprites} glows
 * @param {'party' | 'bowler'} kind
 * @param {number} x
 * @param {number} y where its brim sits
 * @param {number} wide
 * @param {number} [id]
 */
export function drawHat(ctx, glows, kind, x, y, wide, id = 0) {
  const rgb = BALLOONS[id % BALLOONS.length];
  const hat = kind === 'party'
    ? glows.layer(`party hat ${rgb}`, '', 48, 60, (paint) => {
      paint.fillStyle = `rgb(${rgb})`;
      paint.beginPath();
      paint.moveTo(24, 8);
      paint.lineTo(42, 54);
      paint.quadraticCurveTo(24, 62, 6, 54);
      paint.closePath();
      paint.fill();
      paint.save();
      paint.clip();
      paint.strokeStyle = 'rgba(255, 246, 214, 0.85)';
      paint.lineWidth = 5;
      for (const row of [22, 38, 54]) {
        paint.beginPath();
        paint.moveTo(2, row);
        paint.lineTo(46, row - 10);
        paint.stroke();
      }
      paint.restore();
      paint.fillStyle = 'rgb(250, 236, 160)';
      paint.beginPath();
      paint.arc(24, 8, 6.5, 0, TURN);
      paint.fill();
    })
    : glows.layer('bowler', '', 72, 60, (paint) => {
      paint.fillStyle = 'rgb(92, 82, 128)';
      paint.beginPath();
      paint.arc(36, 40, 22, Math.PI, 0);
      paint.lineTo(58, 50);
      paint.lineTo(14, 50);
      paint.closePath();
      paint.fill();
      paint.fillStyle = 'rgb(255, 196, 60)';
      paint.fillRect(14, 41, 44, 7);
      paint.fillStyle = 'rgb(116, 104, 156)';
      paint.beginPath();
      paint.ellipse(36, 51, 34, 7, 0, 0, TURN);
      paint.fill();
      paint.fillStyle = 'rgba(214, 214, 240, 0.35)';
      paint.beginPath();
      paint.ellipse(28, 28, 8, 5, -0.6, 0, TURN);
      paint.fill();
    });
  const high = (wide * 60) / (kind === 'party' ? 48 : 72);
  ctx.drawImage(hat, x - wide / 2, y - high * 0.9, wide, high);
}
