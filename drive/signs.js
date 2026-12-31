import { CanvasTexture, Color, SRGBColorSpace } from 'three';

import { CENTER, TRADES } from './city-plan.js';

/**
 * The words of the city, painted once on one sheet: each upright, for the signs that stand out
 * from the walls, and lying, for the boards over the shops. A sign shows its own part of the sheet.
 *
 * @typedef {{ word: string, board: number, ink: number, upright: boolean, x: number, y: number, wide: number, tall: number }} Cell
 */

export const SHEET = Object.freeze({ wide: 1024, tall: 2048 });
/** A letter of an upright word, and the height of a lying one. */
const LETTER = 76;
const LINE = 72;
/** Around every word its own color goes on, so that seen from afar it takes nothing from its neighbors. */
const EDGE = 4;
const FONT = '"Arial Narrow", "Helvetica Neue", Arial, "Liberation Sans", sans-serif';

/** @param {string} word @param {boolean} upright */
export const cellName = (word, upright) => `${word} ${upright ? 'upright' : 'lying'}`;

/** @returns {Map<string, Cell>} where on the sheet each word is */
export function layOut() {
  /** @type {Map<string, Cell>} */
  const cells = new Map();
  const words = [...TRADES].sort((a, b) => b.word.length - a.word.length);
  const step = LETTER + EDGE * 2;
  const columns = Math.floor(SHEET.wide / step);
  const used = new Array(columns).fill(0);

  // Upright words fill the emptiest column each, the longest first.
  for (const { word, board, ink } of words) {
    const column = used.indexOf(Math.min(...used));
    cells.set(cellName(word, true), { word, board, ink, upright: true, x: column * step + EDGE, y: used[column] + EDGE, wide: LETTER, tall: word.length * LETTER });
    used[column] += word.length * LETTER + EDGE * 2;
  }

  let [x, y] = [0, Math.max(...used)];

  for (const { word, board, ink } of [CENTER, ...words]) {
    const wide = Math.round(word.length * LINE * 0.86);

    if (x + wide + EDGE * 2 > SHEET.wide) {
      x = 0;
      y += LINE + EDGE * 2;
    }

    cells.set(cellName(word, false), { word, board, ink, upright: false, x: x + EDGE, y: y + EDGE, wide, tall: LINE });
    x += wide + EDGE * 2;
  }

  return cells;
}

/** What a sign shines in: the stronger of its two colors, as pure as a tube of gas has it. @param {{ board: number, ink: number }} sign */
export function neonOf({ board, ink }) {
  const [one, other] = [board, ink].map((color) => new Color(color).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace));
  // A board nearly black or gray has its color in the letters.
  const { h } = one.s * Math.min(one.l, 0.3) > 0.09 ? one : other;
  return new Color().setHSL(h, 1, 0.5, SRGBColorSpace);
}

/**
 * @param {(width: number, height: number) => HTMLCanvasElement} canvas
 * @param {boolean} [lit] the same words as they shine at night: tubes along the letters, and round an upright sign
 * @returns {CanvasTexture}
 */
export function paintSigns(canvas, lit = false) {
  const sheet = canvas(SHEET.wide, SHEET.tall);
  const context = sheet.getContext('2d');

  if (!context) {
    throw new Error('No canvas to paint the signs on');
  }

  const css = (/** @type {number} */ color) => `#${new Color(color).getHexString()}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  for (const { word, board, ink, upright, x, y, wide, tall } of layOut().values()) {
    const neon = neonOf({ board, ink });
    context.fillStyle = lit ? css(neon.clone().multiplyScalar(0.012).getHex()) : css(board);
    context.fillRect(x - EDGE, y - EDGE, wide + EDGE * 2, tall + EDGE * 2);
    context.font = `700 ${upright ? 69 : 63}px ${FONT}`;

    const write = (/** @type {'fillText' | 'strokeText'} */ how) => {
      if (upright) {
        [...word].forEach((letter, at) => context[how](letter, x + wide / 2, y + (at + 0.54) * LETTER, LETTER * 0.86));
      } else {
        context[how](word, x + wide / 2, y + tall * 0.54, wide * 0.92);
      }
    };

    if (lit) {
      // The glass is nearly white where the gas burns, and its color shows round it.
      context.lineJoin = 'round';
      context.strokeStyle = css(neon.getHex());
      context.lineWidth = 5;
      write('strokeText');

      if (upright) {
        context.strokeRect(x + 3, y + 3, wide - 6, tall - 6);
      }

      context.fillStyle = css(neon.clone().lerp(new Color(1, 1, 1), 0.22).getHex());
    } else {
      context.fillStyle = css(ink);
    }

    write('fillText');
  }

  const texture = new CanvasTexture(sheet);
  texture.colorSpace = SRGBColorSpace;
  // Signs are read along the street, at a slant.
  texture.anisotropy = 8;
  return texture;
}
