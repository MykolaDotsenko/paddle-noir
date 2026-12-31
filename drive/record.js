/**
 * The most points in one run, kept in this browser.
 *
 * @typedef {Pick<Storage, 'getItem' | 'setItem'>} Store
 */

const KEY = 'paddle-noir:street-best';

/** @param {() => Store} open some browsers refuse it @returns {number} */
export function readBest(open) {
  try {
    const kept = Number(open().getItem(KEY));
    return Number.isSafeInteger(kept) && kept > 0 ? kept : 0;
  } catch {
    return 0;
  }
}

/** @param {() => Store} open @param {number} points */
export function keepBest(open, points) {
  try {
    open().setItem(KEY, String(points));
  } catch {
    // It holds until the page is left.
  }
}
