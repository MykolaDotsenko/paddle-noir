import { threatTo } from '../../domain/warp.js';
import { FONT, THEME } from './theme.js';
import { drawProp } from './warp-props.js';
import { hash } from './warp-scenery.js';

/**
 * The fight of the Warp game on the canvas: the chips and repairs along the lane, the gate to
 * hyperspace, the turrets on a trench's walls, where their shots will land and the shaft at its
 * end; the mines the player leaves; and what is after the player: the brackets of a lock
 * closing on their craft, and the rocket coming up from behind, which the eye cannot see until
 * it is nearly there and so is told of at the foot of the board. And hyperspace itself. Nothing
 * here is the pure white kept for the ball, and what warns blinks slower than three times a
 * second.
 *
 * @import { GameState, TrackItem, WarpConfig } from '../../domain/types.js'
 * @import { Scene, Spot, Sprite } from './warp-scenery.js'
 */

const GOLD = '251, 191, 36';
const GOLD_LIT = '253, 230, 138';
const GOLD_DARK = '146, 84, 14';
const MEND = '74, 222, 128';
const BOLT = '248, 113, 113';
const CORE_FIRE = '251, 146, 60';
const PORTAL = '129, 140, 248';
const PORTAL_LIT = '199, 210, 254';
const DARK = '5, 6, 15';
/** Over the lane and everything on it, but under what is written on the board. */
const OVER_ALL = 7.01;
/** Milliseconds a warning takes to beat once: under three times a second. */
const BEAT = 420;
/** A rocket this near will be there within a roll. */
const ROLL_NOW = 0.84;
/** The stars that run past in hyperspace. */
const STAR_LINES = 170;
/** Model units to half a lane, as the props are built. */
const HALF_LANE = 54;

/**
 * A chip: a six-sided coin of gold that spins as it hangs over the lane.
 *
 * @param {Scene} scene
 * @param {TrackItem} item
 * @param {Spot} spot
 * @param {number} unit half the lane's width there, in board units
 */
export function drawChip({ ctx, race, now, still }, item, { x, y, scale }, unit) {
  if (item.z < race.z) {
    return;
  }

  const size = Math.max(1.8, unit * 0.086);
  const turn = still ? 0.9 : Math.cos(now / 260 + item.z * 0.4);
  const wide = Math.max(0.16, Math.abs(turn));
  const cy = y - unit * 0.14;

  ctx.fillStyle = `rgba(${GOLD}, 0.16)`;
  ctx.beginPath();
  ctx.ellipse(x, y, size * 1.3, size * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  /** @param {number} grown @param {number} shift @param {string} color */
  const face = (grown, shift, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let corner = 0; corner < 6; corner += 1) {
      const angle = (Math.PI / 3) * corner + Math.PI / 6;
      const px = x + shift + Math.cos(angle) * size * grown * wide;
      const py = cy + Math.sin(angle) * size * grown;
      if (corner === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
    ctx.fill();
  };

  // Its edge, seen as it turns, then its face and the mark on it.
  face(1, (turn > 0 ? 1 : -1) * size * 0.22 * (1 - wide), `rgb(${GOLD_DARK})`);
  face(1, 0, `rgb(${GOLD})`);

  if (scale > 0.18) {
    face(0.72, 0, `rgb(${GOLD_LIT})`);
    face(0.46, 0, `rgb(${GOLD})`);
  }
}

/**
 * A repair: a canister marked with a cross, bobbing over the lane.
 *
 * @param {Scene} scene
 * @param {Spot} spot
 * @param {number} unit
 */
export function drawRepair(scene, { x, y }, unit) {
  const { ctx, glows, now, still } = scene;
  const size = unit * 0.17;
  const cy = y - unit * 0.12 - (still ? 0 : Math.sin(now / 260 + 4) * unit * 0.03);

  ctx.drawImage(glows.get(MEND), x - unit * 0.34, y - unit * 0.1, unit * 0.68, unit * 0.2);

  if (drawProp(scene, 'repair', x, cy, size / 9)) {
    return;
  }

  ctx.fillStyle = `rgba(${DARK}, 0.92)`;
  ctx.fillRect(x - size, cy - size * 1.6, size * 2, size * 1.6);
  ctx.strokeStyle = `rgb(${MEND})`;
  ctx.lineWidth = Math.max(1, size * 0.16);
  ctx.strokeRect(x - size, cy - size * 1.6, size * 2, size * 1.6);
  ctx.fillStyle = `rgb(${MEND})`;
  ctx.fillRect(x - size * 0.6, cy - size, size * 1.2, size * 0.36);
  ctx.fillRect(x - size * 0.18, cy - size * 1.4, size * 0.36, size * 1.16);
}

/**
 * A turret on the wall of a trench, or what is left of one, with the glow of its barrels as a
 * shot of its is on the way.
 *
 * @param {Scene} scene
 * @param {TrackItem} item
 * @param {Spot} spot
 * @param {number} unit
 */
export function drawTurret(scene, item, { x, y, scale }, unit) {
  const { ctx, race, glows } = scene;
  const down = race.downed.includes(item.id);
  // It stands on a ledge of the wall.
  const foot = y - unit * 0.34;
  const size = (unit * 1.25) / HALF_LANE;
  const side = Math.sign(item.x);

  if (!drawProp(scene, down ? 'turret-wreck' : 'turret', x, foot, size, { mirror: side > 0 })) {
    ctx.fillStyle = down ? '#1b1420' : '#39405a';
    ctx.fillRect(x - unit * 0.16, foot - unit * (down ? 0.14 : 0.34), unit * 0.32, unit * (down ? 0.14 : 0.34));
    if (!down) {
      ctx.fillStyle = `rgb(${THEME.red})`;
      ctx.fillRect(x - unit * 0.05 - side * unit * 0.06, foot - unit * 0.28, unit * 0.1, unit * 0.05);
    }
  }

  if (down) {
    ctx.drawImage(glows.get(CORE_FIRE), x - unit * 0.22, foot - unit * 0.3, unit * 0.44, unit * 0.4);
    return;
  }

  if (race.strikes.some((strike) => strike.turret === item.id)) {
    const reach = Math.max(5, 16 * scale);
    ctx.drawImage(glows.get(THEME.red), x - side * unit * 0.08 - reach, foot - unit * 0.36 - reach, reach * 2, reach * 2);
  }

  if (race.aimTurret === item.id && race.wear > 0) {
    ctx.strokeStyle = `rgba(${THEME.amber}, 0.9)`;
    ctx.lineWidth = Math.max(1, 1.8 * scale);
    ctx.beginPath();
    ctx.arc(x, foot - unit * 0.26, unit * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * The shaft at the end of a trench: a round hatch in the lane with fire under it, and over it
 * a sight that closes as the craft comes in, green once the craft is lined up.
 *
 * @param {Scene} scene
 * @param {TrackItem} item
 * @param {Spot} spot
 * @param {number} unit
 * @param {number} across where the player is across the lane
 */
export function drawVent({ ctx, glows, race, config, now, still }, item, { x, y, scale }, unit, across) {
  const rules = /** @type {WarpConfig} */ (config.warp);
  const ahead = item.z - race.z;
  const wide = unit * 0.26;
  const lined = Math.abs(item.x - across) <= rules.ventReach;

  // Its fire, up out of the lane.
  const beat = still ? 0.8 : 0.7 + 0.3 * Math.sin(now / 200);
  const shaft = ctx.createLinearGradient(0, y - unit * 1.1, 0, y);
  shaft.addColorStop(0, `rgba(${CORE_FIRE}, 0)`);
  shaft.addColorStop(1, `rgba(${CORE_FIRE}, ${0.5 * beat})`);
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(x - wide * 0.8, y);
  ctx.lineTo(x - wide * 1.1, y - unit * 1.1);
  ctx.lineTo(x + wide * 1.1, y - unit * 1.1);
  ctx.lineTo(x + wide * 0.8, y);
  ctx.closePath();
  ctx.fill();
  ctx.drawImage(glows.get(CORE_FIRE), x - wide * 2, y - wide * 0.7, wide * 4, wide * 1.4);

  for (const [share, color] of /** @type {const} */ ([[1.16, '#343a50'], [1, '#12141f'], [0.74, `rgb(${CORE_FIRE})`], [0.42, 'rgb(254, 240, 138)']])) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, wide * share, wide * share * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (ahead <= 0) {
    return;
  }

  // The sight: a frame that closes on the shaft, and the way to it.
  const close = Math.min(1, Math.max(0, 1 - ahead / 90));
  const rgb = lined ? THEME.lime : THEME.amber;
  const frame = Math.max(15, wide * (2.1 - close));
  const cy = y - unit * 0.12;
  ctx.strokeStyle = `rgba(${rgb}, 0.95)`;
  ctx.lineWidth = Math.max(1.4, 2.6 * scale);
  ctx.beginPath();

  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.moveTo(x + sx * frame, cy + sy * frame * 0.3);
      ctx.lineTo(x + sx * frame, cy + sy * frame * 0.62);
      ctx.lineTo(x + sx * frame * 0.62, cy + sy * frame * 0.62);
    }
  }

  ctx.stroke();
  ctx.font = `900 ${Math.round(Math.max(10, 13 * Math.min(1, scale * 1.6)))}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.fillText(lined ? 'ON TARGET' : 'CORE SHAFT', x, cy - frame * 0.62 - 5);
}

/**
 * The gate to hyperspace: a ring round a hole in space, its light winding into it.
 *
 * @param {Scene} scene
 * @param {Spot} spot
 * @param {number} unit
 */
export function drawHyperGate({ ctx, glows, now, still }, { x, y, scale }, unit) {
  const radius = unit * 0.25;
  const cy = y - radius * 1.12;
  const turn = still ? 0 : now / 420;

  ctx.drawImage(glows.get(PORTAL), x - radius * 2.2, cy - radius * 2.2, radius * 4.4, radius * 4.4);
  const hole = ctx.createRadialGradient(x, cy, 0, x, cy, radius);
  hole.addColorStop(0, `rgb(${PORTAL_LIT})`);
  hole.addColorStop(0.25, `rgba(${PORTAL}, 0.9)`);
  hole.addColorStop(0.7, 'rgb(30, 27, 75)');
  hole.addColorStop(1, 'rgb(10, 8, 32)');
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(x, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  if (scale > 0.12) {
    ctx.strokeStyle = `rgba(${PORTAL_LIT}, 0.7)`;
    ctx.lineWidth = Math.max(0.8, 1.6 * scale);
    ctx.beginPath();
    for (let arm = 0; arm < 5; arm += 1) {
      const from = turn + (arm / 5) * Math.PI * 2;
      for (let step = 0; step <= 6; step += 1) {
        const out = radius * (0.94 - step * 0.13);
        const px = x + Math.cos(from + step * 0.42) * out;
        const py = cy + Math.sin(from + step * 0.42) * out;
        if (step === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }
    }
    ctx.stroke();
  }

  ctx.strokeStyle = '#3b4266';
  ctx.lineWidth = Math.max(2, 9 * scale);
  ctx.beginPath();
  ctx.arc(x, cy, radius * 1.06, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgb(${PORTAL})`;
  ctx.lineWidth = Math.max(1, 2.4 * scale);
  ctx.beginPath();
  ctx.arc(x, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (scale > 0.16 && scale < 1.2) {
    ctx.font = `900 ${Math.round(Math.max(8, 13 * scale))}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = `rgb(${PORTAL_LIT})`;
    ctx.fillText('HYPER', x, cy - radius * 1.2);
  }
}

/**
 * What the fight has on the lane for a frame, apart from the course's own items: the mines the
 * player has dropped, the places turrets' shots are about to land, and the warnings of what
 * comes from behind, over everything.
 *
 * @param {Scene} scene
 * @param {GameState} state
 * @returns {Sprite[]}
 */
export function duel(scene, state) {
  const { view, race } = scene;
  /** @type {Sprite[]} */
  const sprites = [];

  for (const mine of race.traps) {
    const spot = view.project(mine.z, mine.x);

    if (spot) {
      sprites.push({ depth: spot.depth, draw: () => drawTrap(scene, spot) });
    }
  }

  for (const strike of race.strikes) {
    const turret = race.course.items.find((item) => item.id === strike.turret);
    const land = view.project(race.z, strike.x);
    const from = turret && turret.z > race.z ? view.project(turret.z, turret.x * 0.97, 0.52) : null;

    if (land) {
      sprites.push({ depth: OVER_ALL, draw: () => drawStrike(scene, strike.in, land, from) });
    }
  }

  for (const rocket of race.hostiles) {
    const spot = view.project(rocket.z, rocket.x, 0.12);

    if (spot) {
      sprites.push({ depth: spot.depth, draw: () => drawHostile(scene, spot) });
    }
  }

  const threat = threatTo(state, scene.config);

  if (threat.threat !== 'none') {
    sprites.push({ depth: OVER_ALL - 0.005, draw: () => drawThreat(scene, state, threat) });
  }

  return sprites;
}

/** A mine of the player's own, in the player's own colors. @param {Scene} scene @param {Spot} spot */
function drawTrap(scene, { x, y, scale }) {
  const { ctx, glows, now, still } = scene;
  const reach = 26 * scale;
  ctx.drawImage(glows.get(THEME.amber), x - reach, y - reach * 1.2, reach * 2, reach * 2);

  if (!drawProp(scene, 'mine', x, y - 2 * scale, scale * 1.5)) {
    ctx.fillStyle = '#1a1208';
    ctx.strokeStyle = `rgb(${THEME.amber})`;
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.beginPath();
    ctx.arc(x, y - 16 * scale, 11 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = `rgba(${THEME.amber}, ${still ? 0.8 : 0.5 + 0.4 * Math.sin(now / 200)})`;
  ctx.beginPath();
  ctx.arc(x, y - 18 * scale, 3 * scale, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Where a turret's shot will land: a ring on the lane beside the craft that closes as it comes,
 * and the line it comes down, thickening into the shot itself at the last.
 *
 * @param {Scene} scene
 * @param {number} left seconds before it lands
 * @param {Spot} land
 * @param {Spot | null} from
 */
function drawStrike({ ctx, view, config }, left, land, from) {
  const rules = /** @type {WarpConfig} */ (config.warp);
  const share = 1 - Math.max(0, Math.min(1, left / rules.strikeSeconds));
  const radius = view.reach * 0.21 * (1.9 - 0.9 * share);
  const y = land.y + 10;

  ctx.save();
  ctx.strokeStyle = `rgba(${BOLT}, ${0.35 + 0.6 * share})`;
  ctx.lineWidth = 1.5 + 2 * share;
  ctx.beginPath();
  ctx.ellipse(land.x, y, radius, radius * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `rgba(${THEME.red}, ${0.06 + 0.24 * share})`;
  ctx.beginPath();
  ctx.ellipse(land.x, y, view.reach * 0.21, view.reach * 0.063, 0, 0, Math.PI * 2);
  ctx.fill();

  if (from) {
    ctx.strokeStyle = `rgba(${THEME.red}, ${0.2 + 0.25 * share})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(land.x, y);
    ctx.stroke();

    // The shot: a bar of light, over the last third of the way.
    const flown = Math.max(0, (share - 0.62) / 0.38);

    if (flown > 0) {
      const tail = Math.max(0, flown - 0.3);
      ctx.lineCap = 'round';
      for (const [width, color] of /** @type {const} */ ([[9, `rgba(${THEME.red}, 0.45)`], [3.4, 'rgb(254, 202, 202)']])) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * (0.35 + 0.65 * flown);
        ctx.beginPath();
        ctx.moveTo(from.x + (land.x - from.x) * tail, from.y + (y - from.y) * tail);
        ctx.lineTo(from.x + (land.x - from.x) * flown, from.y + (y - from.y) * flown);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

/** The rocket after the player, once it is near enough to be seen. @param {Scene} scene @param {Spot} spot */
function drawHostile({ ctx, glows }, { x, y, scale }) {
  const size = 7 * Math.min(2, scale);
  ctx.drawImage(glows.get(THEME.red), x - size * 4, y - size * 4, size * 8, size * 8);
  ctx.fillStyle = '#4b5068';
  ctx.beginPath();
  ctx.moveTo(x, y - size * 2.6);
  ctx.lineTo(x + size * 0.6, y - size * 1.4);
  ctx.lineTo(x + size * 0.6, y + size);
  ctx.lineTo(x + size * 1.5, y + size * 1.8);
  ctx.lineTo(x - size * 1.5, y + size * 1.8);
  ctx.lineTo(x - size * 0.6, y + size);
  ctx.lineTo(x - size * 0.6, y - size * 1.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgb(${THEME.red})`;
  ctx.fillRect(x - size * 0.6, y - size * 1.1, size * 1.2, size * 0.5);
}

/**
 * What is after the player: round the craft, brackets that close as a lock builds; and at the
 * foot of the board, under it, an arrow where the rocket comes from, larger the nearer it is.
 *
 * @param {Scene} scene
 * @param {GameState} state
 * @param {ReturnType<typeof threatTo>} threat
 */
function drawThreat({ ctx, view, config, now, still }, state, { threat, near, x: from }) {
  const { x } = state.player;
  const y = view.craftY;
  const rocket = threat === 'rocket';
  const lit = still || Math.floor(now / BEAT) % 2 === 0;
  const rgb = rocket ? THEME.red : THEME.amber;
  const size = rocket ? 56 : 92 - 34 * near;

  ctx.save();
  ctx.strokeStyle = `rgba(${rgb}, ${rocket && !lit ? 0.45 : 0.9})`;
  ctx.lineWidth = rocket ? 3 : 2;
  ctx.lineCap = 'round';
  ctx.beginPath();

  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.moveTo(x + sx * size, y + sy * size * 0.34);
      ctx.lineTo(x + sx * size, y + sy * size * 0.52);
      ctx.lineTo(x + sx * size * 0.8, y + sy * size * 0.52);
    }
  }

  ctx.stroke();

  // Never on the craft's own row, and never off the board.
  const foot = config.height - 10;
  const spot = Math.max(16, Math.min(config.width - 16, config.width / 2 + from * view.reach));
  const arrow = rocket ? 9 + 9 * near : 7;
  ctx.fillStyle = `rgba(${rgb}, ${lit ? 0.95 : 0.45})`;
  ctx.beginPath();
  ctx.moveTo(spot, foot - arrow * 1.5);
  ctx.lineTo(spot + arrow, foot);
  ctx.lineTo(spot, foot - arrow * 0.45);
  ctx.lineTo(spot - arrow, foot);
  ctx.closePath();
  ctx.fill();

  ctx.font = `900 ${rocket ? 14 : 11}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(state.warp?.roll ? '' : !rocket ? 'LOCKED ON YOU' : near > ROLL_NOW ? 'ROLL!' : 'INCOMING!', x, y - 62);
  ctx.restore();
}

/**
 * Hyperspace: the course is gone, and the light of the stars runs past in lines from where the
 * craft is headed. It opens and closes rather than cuts. With motion reduced the lines stand.
 *
 * @param {Scene} scene
 */
export function drawHyperspace({ ctx, race, config, view, glows, now, still }) {
  const rules = /** @type {WarpConfig} */ (config.warp);
  const { width, height } = config;
  const since = rules.hyperSeconds - race.hyper;
  const open = Math.min(1, since / 0.18, race.hyper / 0.22);
  const x = width / 2;
  const y = view.vanish.y;

  ctx.save();
  ctx.globalAlpha = Math.max(0, open);
  const deep = ctx.createRadialGradient(x, y, 0, x, y, height * 0.8);
  deep.addColorStop(0, 'rgb(165, 180, 252)');
  deep.addColorStop(0.06, 'rgb(79, 70, 229)');
  deep.addColorStop(0.32, 'rgb(30, 27, 94)');
  deep.addColorStop(1, 'rgb(7, 6, 26)');
  ctx.fillStyle = deep;
  ctx.fillRect(-120, -120, width + 240, height + 240);
  ctx.lineCap = 'round';

  // Rings of paler light, far off, rushing out past the eye.
  for (let ring = 0; ring < 5; ring += 1) {
    const along = ((still ? 0 : now / 900) + ring / 5) % 1;
    const out = 24 + along * along * height;
    ctx.strokeStyle = `rgba(129, 140, 248, ${0.3 * along * (1 - along) * 4})`;
    ctx.lineWidth = 2 + along * 46;
    ctx.beginPath();
    ctx.arc(x, y, out, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let line = 0; line < STAR_LINES; line += 1) {
    const angle = line * 2.399963;
    const pace = 0.7 + hash(line, 1) * 0.9;
    const along = ((still ? 0 : (now / 560) * pace) + hash(line, 2)) % 1;
    const out = 16 + along ** 1.7 * height;
    const long = 14 + along * 330;
    ctx.strokeStyle = `rgba(${line % 6 === 0 ? '244, 194, 255' : line % 3 === 0 ? '147, 197, 253' : PORTAL_LIT}, ${0.12 + 0.78 * along})`;
    ctx.lineWidth = 0.6 + along * 3.6;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * out, y + Math.sin(angle) * out);
    ctx.lineTo(x + Math.cos(angle) * (out + long), y + Math.sin(angle) * (out + long));
    ctx.stroke();
  }

  ctx.drawImage(glows.get(PORTAL_LIT), x - 90, y - 90, 180, 180);
  ctx.restore();
}
