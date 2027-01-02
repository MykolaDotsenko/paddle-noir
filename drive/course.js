/**
 * Where the street bends. What happens on it is reckoned as if it were straight, by how far along
 * it a thing is and how far from its middle; only here is it said which way it goes on. So lanes,
 * traffic and gates know nothing of a bend, and the picture is bent as it is drawn (`bend.js`).
 *
 * @typedef {object} Bend
 * @property {number} from where along the street it begins
 * @property {number} to
 * @property {-1 | 1} way 1 to the right
 * @property {number} tight how much it turns to a meter at its tightest, in radians
 */

/** Where each begins, how long it is, and how far the street has turned by its end; right is positive. */
const ROUTE = Object.freeze(/** @type {const} */ ([
  [150, 140, 0.5], [410, 115, -0.44], [525, 115, 0.44], [800, 195, -0.72], [1130, 130, 0.5], [1400, 125, -0.5],
  [1640, 105, 0.4], [1745, 105, -0.4], [1850, 105, 0.4], [2090, 200, 0.74], [2430, 135, -0.52], [2700, 150, -0.56], [2980, 125, 0.46],
]));
/** After as many meters they come again, each the other way round. */
export const ROUND = 3200;
/** How much of a bend goes by until it is at its tightest. */
const EASE = 0.22;

/** @param {number} distance @param {number} at which of the route, from any round @returns {Bend} */
function bendAt(distance, at) {
  const number = Math.floor(distance / ROUND) * ROUTE.length + at;
  const round = Math.floor(number / ROUTE.length);
  const [from, long, turn] = ROUTE[number - round * ROUTE.length];
  const way = /** @type {-1 | 1} */ (Math.sign(turn) * (round % 2 === 0 ? 1 : -1));
  return { from: round * ROUND + from, to: round * ROUND + from + long, way, tight: Math.abs(turn) / (long * (1 - EASE)) };
}

/** @param {number} from @param {number} to @returns {Bend[]} those that have a part in between, the nearest first */
export function bendsBetween(from, to) {
  /** @type {Bend[]} */
  const found = [];

  for (let at = -1; ; at += 1) {
    const bend = bendAt(from, at);

    if (bend.from > to) {
      return found;
    }

    if (bend.to > from) {
      found.push(bend);
    }
  }
}

/** @param {Bend} bend @param {number} distance @returns {number} how much it turns there, right being positive */
function turnIn({ from, to, way, tight }, distance) {
  const into = Math.min(distance - from, to - distance) / ((to - from) * EASE);
  const part = Math.min(1, Math.max(0, into));
  return way * tight * part * part * (3 - 2 * part);
}

/** @param {number} distance @returns {number} how much the street turns there to a meter, in radians: 0 where it is straight */
export const turnAt = (distance) => bendsBetween(distance, distance).reduce((sum, bend) => sum + turnIn(bend, distance), 0);

/** How many places along the street `trace` tells of, how far apart they are, and how far behind the first is. */
export const TRACE = Object.freeze({ count: 32, apart: 12, behind: 36 });
/** So many looks at the bend from one place to the next. */
const FINE = 4;

/**
 * How the street lies as seen from one spot of it, which is at 0 and looks straight ahead: how far
 * to the right it has gone by each place, and how steeply it is going there.
 *
 * @param {number} distance
 * @param {{ x: number, y: number }[]} places filled in
 */
export function trace(distance, places) {
  const bends = bendsBetween(distance - TRACE.behind, distance + TRACE.count * TRACE.apart);
  const turn = (/** @type {number} */ ahead) => bends.reduce((sum, bend) => sum + turnIn(bend, distance + ahead), 0);
  const here = TRACE.behind / TRACE.apart;

  for (const way of [1, -1]) {
    const step = (way * TRACE.apart) / FINE;
    let [off, steep] = [0, 0];

    for (let at = here; at >= 0 && at < TRACE.count; at += way) {
      Object.assign(places[at], { x: off, y: steep });

      for (let part = 0; part < FINE; part += 1) {
        const much = turn((at - here) * TRACE.apart + (part + 0.5) * step);
        off += steep * step + (much * step * step) / 2;
        steep += much * step;
      }
    }
  }
}

/** @param {readonly { x: number, y: number }[]} places @param {number} ahead @returns {number} how far to the right the street has gone there: the shader's own sum */
export function offAt(places, ahead) {
  const at = Math.min(TRACE.count - 1.001, Math.max(0, (ahead + TRACE.behind) / TRACE.apart));
  const from = Math.floor(at);
  const t = at - from;
  const [a, b] = [places[from], places[from + 1]];
  return a.x * (1 + 2 * t) * (1 - t) ** 2 + a.y * TRACE.apart * t * (1 - t) ** 2 + b.x * t * t * (3 - 2 * t) - b.y * TRACE.apart * t * t * (1 - t);
}
