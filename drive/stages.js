/**
 * The steps the picture is built up in, 0 to 6. The street plays the same at every one of them.
 *
 * Each file that makes part of the picture (world, materials, light, post) keeps a table of its
 * own steps by number. A stage takes from each table the last step at or below it, so a stage
 * that adds only light keeps the materials of the stage before it, and one nobody has written yet
 * looks like the last that is there. Step 0 is in every table and leans on none of the others.
 */

export const LAST_STAGE = 6;
export const STAGES = Object.freeze(Array.from({ length: LAST_STAGE + 1 }, (_, stage) => stage));

/**
 * A step written in a file of its own, which is fetched the first time a stage asks for it. Should
 * the file not load, or not even parse, only the stages that need it are lost.
 *
 * @template {(...args: any[]) => any} Step
 * @param {(host: any) => Promise<Step>} fetch given whatever `ready` was
 * @returns {Step & { load: (host?: unknown) => Promise<void> }}
 */
export function later(fetch) {
  /** @type {Step | null} */
  let made = null;
  const step = (/** @type {any[]} */ ...args) => {
    if (!made) {
      throw new Error('This step has not been loaded');
    }

    return made(...args);
  };
  const load = async (/** @type {unknown} */ host) => {
    made ??= await fetch(host);
  };
  return /** @type {Step & { load: (host?: unknown) => Promise<void> }} */ (Object.assign(step, { load }));
}

/**
 * Loads whatever a stage needs and is not there yet.
 *
 * @param {readonly Readonly<Record<number, unknown>>[]} tables
 * @param {number} stage
 * @param {unknown} [host] what the steps need of the browser to fetch what is theirs
 */
export async function ready(tables, stage, host) {
  await Promise.all(tables.map((steps) => /** @type {{ load?: (host: unknown) => Promise<void> }} */ (stepFor(steps, stage)).load?.(host)));
}

/**
 * @template T
 * @param {Readonly<Record<number, T>>} steps by the stage each begins at
 * @param {number} stage
 * @returns {T} the last one at or below the stage
 */
export function stepFor(steps, stage) {
  for (let at = stage; at > 0; at -= 1) {
    if (steps[at]) {
      return steps[at];
    }
  }

  return steps[0];
}

/**
 * @param {readonly Readonly<Record<number, unknown>>[]} tables
 * @param {number} stage
 * @returns {number} the stage it looks like: itself, or the last written before it
 */
export function looksLike(tables, stage) {
  let at = stage;

  while (at > 0 && !tables.some((steps) => steps[at])) {
    at -= 1;
  }

  return at;
}
