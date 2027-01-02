import { expect, test as base } from '@playwright/test';

import { NICKNAMES } from '../src/application/nicknames.js';
import { HIGH_SCORES } from '../src/catalog.js';
import { ABYSS_CONFIG, BRICKS_CONFIG, GAME_CONFIG, NOVA_CONFIG, WARP_CONFIG } from '../src/config.js';

// A first visit opens the tutorial over the menu. Most tests model a returning player, so
// they store that choice before the page loads; the tutorial has a test of its own.
const test = base.extend({
  tutorialSeen: [true, { option: true }],
  /** Other preferences to store before the page loads, such as `{ jokes: false }`. */
  stored: [{}, { option: true }],
  context: async ({ context, tutorialSeen, stored }, use) => {
    // Runs before every page load, so it must not overwrite choices a test has since made.
    await context.addInitScript((preferences) => {
      const key = 'ping-pong-lab:preferences';

      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(key, JSON.stringify(preferences));
      }
    }, { tutorialSeen, ...stored });
    await use(context);
  },
});

const status = (page) => page.locator('[data-game-status]');
const board = (page) => page.locator('[data-game-canvas]');
const playButton = (page) => page.getByRole('button', { name: 'Play', exact: true });
const settings = (page) => page.getByRole('dialog', { name: 'Settings' });
const scores = (page) => page.getByRole('dialog', { name: 'High scores' });
/** The rows of a high-score list, each as its cells' text: rank, initials, the name if shown, hits. */
const scoreRows = (list) => list.locator('.score-row').evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent)));

/** Opens the settings from the menu, where every switch but sound lives. */
async function openSettings(page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(settings(page)).toBeVisible();
  return settings(page);
}

async function closeSettings(page) {
  await settings(page).getByRole('button', { name: 'Done' }).click();
  await expect(settings(page)).toBeHidden();
}

/**
 * Reads the player paddle's center, in board units, from the canvas pixels: the paddle's
 * core stripe has a color nothing else on the board uses. The test observes what the
 * player sees instead of reaching into application state.
 */
function readPlayerX(page) {
  const { width, height, paddle } = GAME_CONFIG;
  const rowY = height - paddle.inset - paddle.height / 2;

  return board(page).evaluate((canvas, { boardWidth, boardRowY }) => {
    const scale = canvas.width / boardWidth;
    const row = canvas.getContext('2d')
      .getImageData(0, Math.round(boardRowY * scale), canvas.width, 1).data;
    let first = -1;
    let last = -1;

    for (let x = 0; x < canvas.width; x += 1) {
      const [red, green, blue] = [row[x * 4], row[x * 4 + 1], row[x * 4 + 2]];

      if (red > 135 && red < 195 && green > 225 && blue > 235) {
        first = first < 0 ? x : first;
        last = x;
      }
    }

    return first < 0 ? null : (first + last) / 2 / scale;
  }, { boardWidth: width, boardRowY: rowY });
}

/** The top paddle's center, found the same way by its own core stripe color. */
function readOpponentX(page) {
  const { width, paddle } = GAME_CONFIG;
  const rowY = paddle.inset + paddle.height / 2;

  return board(page).evaluate((canvas, { boardWidth, boardRowY }) => {
    const scale = canvas.width / boardWidth;
    const row = canvas.getContext('2d')
      .getImageData(0, Math.round(boardRowY * scale), canvas.width, 1).data;
    let first = -1;
    let last = -1;

    for (let x = 0; x < canvas.width; x += 1) {
      const [red, green, blue] = [row[x * 4], row[x * 4 + 1], row[x * 4 + 2]];

      if (red > 240 && green > 195 && green < 220 && blue > 220) {
        first = first < 0 ? x : first;
        last = x;
      }
    }

    return first < 0 ? null : (first + last) / 2 / scale;
  }, { boardWidth: width, boardRowY: rowY });
}

/** Reads the ball's center, in board units, as the centroid of the pure-white pixels of its core. */
function readBall(page) {
  return board(page).evaluate((canvas, boardWidth) => {
    const scale = canvas.width / boardWidth;
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    let sumX = 0;
    let sumY = 0;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250) {
        const pixel = i / 4;
        count += 1;
        sumX += pixel % canvas.width;
        sumY += Math.floor(pixel / canvas.width);
      }
    }

    return count === 0 ? null : { x: sumX / count / scale, y: sumY / count / scale };
  }, GAME_CONFIG.width);
}

// A point relative to an element's top-left corner; hover() and tap() scroll it into view.
async function pointOn(locator, xFraction) {
  const box = await locator.boundingBox();
  return { position: { x: box.width * xFraction, y: box.height / 2 } };
}

// A paused fake clock makes timing exact, however fast the machine is. The installed clock
// keeps flowing until paused, so pause far enough ahead to never be in the past.
async function freezeTime(page) {
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await page.clock.pauseAt(60 * 60 * 1000);
}

test('Play, Space and the menus drive the match state machine', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Paddle Noir' })).toBeAttached();
  await expect(board(page)).toBeVisible();
  await expect(status(page)).toHaveText('First to 7. Start when ready.');

  // Clicking a control hands focus to the board, so Space pauses instead of re-clicking it.
  await playButton(page).click();
  await expect(status(page)).toContainText('You 0');
  await expect(board(page)).toBeFocused();
  await expect(playButton(page)).toBeHidden();

  await page.keyboard.press('Space');
  await expect(status(page)).toHaveText('Game paused.');
  await expect(page.getByRole('button', { name: 'Resume' }).first()).toBeVisible();

  await page.keyboard.press('Space');
  await expect(status(page)).toContainText('You 0');

  await page.keyboard.press('Escape');
  await expect(status(page)).toHaveText('Game paused.');

  await page.getByRole('button', { name: 'Menu' }).first().click();
  await expect(status(page)).toHaveText('First to 7. Start when ready.');
  await expect(playButton(page)).toBeVisible();

  await page.keyboard.press('Space');
  await expect(status(page)).toContainText('You 0');

  expect(errors).toEqual([]);
});

test('the paddle follows the mouse, and the keyboard takes over while the mouse rests on the board', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'mouse scenario; touch has its own test');

  await page.goto('/');
  await playButton(page).click();

  await board(page).hover(await pointOn(board(page), 0.75));
  await expect.poll(() => readPlayerX(page)).toBeCloseTo(0.75 * GAME_CONFIG.width, -1);

  await page.keyboard.down('ArrowLeft');
  await expect.poll(() => readPlayerX(page)).toBeLessThan(GAME_CONFIG.width / 3);
  await page.keyboard.up('ArrowLeft');
});

test('A and D steer on any keyboard layout', async ({ page }) => {
  await page.goto('/');
  await playButton(page).click();

  // With a Ukrainian layout the physical A key produces "ф".
  await board(page).dispatchEvent('keydown', { key: 'ф', code: 'KeyA', bubbles: true });
  await expect.poll(() => readPlayerX(page)).toBeLessThan(GAME_CONFIG.width / 3);
  await board(page).dispatchEvent('keyup', { key: 'ф', code: 'KeyA', bubbles: true });
});

test('on a touch screen the thumb rail below the board steers the paddle', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'touch devices only');

  await page.goto('/');
  await playButton(page).tap();

  const rail = page.locator('.rail');
  await expect(rail).toBeVisible();
  await rail.tap(await pointOn(rail, 0.25));
  await expect.poll(() => readPlayerX(page)).toBeCloseTo(0.25 * GAME_CONFIG.width, -1);

  await board(page).tap(await pointOn(board(page), 0.7));
  await expect.poll(() => readPlayerX(page)).toBeCloseTo(0.7 * GAME_CONFIG.width, -1);
});

// On a phone the layout viewport widens to fit content that overflows, so innerWidth would
// hide the overflow; clientWidth is the width of the screen itself.
const phoneLayout = (page) => page.evaluate(() => {
  const boardBox = document.querySelector('.board').getBoundingClientRect();
  const screenWidth = document.documentElement.clientWidth;
  return {
    boardHeightShare: boardBox.height / window.innerHeight,
    boardWidthShare: boardBox.width / screenWidth,
    fitsVertically: boardBox.bottom <= window.innerHeight,
    overflowsSideways: document.documentElement.scrollWidth > screenWidth,
  };
});

test('the game fills a phone screen without sideways scrolling', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'phone layout');

  await page.goto('/');
  const layout = await phoneLayout(page);

  expect(layout.boardHeightShare).toBeGreaterThan(0.6);
  expect(layout.boardWidthShare).toBeGreaterThan(0.75);
  expect(layout.fitsVertically).toBe(true);
  expect(layout.overflowsSideways).toBe(false);
});

test.describe('on the narrowest phones', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('the heads-up display tightens instead of scrolling the page sideways', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'phone layout');

    await page.goto('/');

    expect((await phoneLayout(page)).overflowsSideways).toBe(false);
    await expect(page.getByRole('button', { name: 'Sound' }).first()).toBeInViewport({ ratio: 1 });

    // The scores sit between the buttons without touching them.
    const clearance = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const parts = [...document.querySelectorAll('.scoreboard > *:not(.lives)')]
        .map((element) => element.getBoundingClientRect())
        .filter((part) => part.width > 0);
      return {
        left: Math.min(...parts.map((part) => part.left)) - box('[data-hud-pause]').right,
        right: box('.hud__group').left - Math.max(...parts.map((part) => part.right)),
      };
    });
    expect(clearance.left).toBeGreaterThanOrEqual(0);
    expect(clearance.right).toBeGreaterThanOrEqual(0);
  });
});

/**
 * The visible controls of the arena that measure under 44 by 44 CSS pixels, the least a
 * fingertip needs, and those that spill out of the screen or overlap another.
 */
const touchProblems = (page) => page.evaluate(() => {
  const controls = [...document.querySelectorAll('[data-arena] button, [data-arena] a[href]')]
    .filter((element) => element.getClientRects().length > 0 && !element.closest('[hidden]'))
    .map((element) => ({ name: (element.getAttribute('aria-label') ?? element.textContent).trim(), box: element.getBoundingClientRect() }));
  const small = controls.filter(({ box }) => box.width < 43.5 || box.height < 43.5).map(({ name }) => name);
  const outside = controls.filter(({ box }) => box.left < 0 || box.top < 0
    || box.right > document.documentElement.clientWidth || box.bottom > window.innerHeight).map(({ name }) => name);
  const overlapping = controls.flatMap((a, index) => controls.slice(index + 1)
    .filter((b) => Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1
      && Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1)
    .map((b) => `${a.name} / ${b.name}`));
  return { small, outside, overlapping };
});

const noTouchProblems = { small: [], outside: [], overlapping: [] };

test.describe('on the smallest phone held upright', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('every control of the menu and the pause screen is fingertip-sized and on screen', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'phone layout');

    await page.goto('/');
    expect(await touchProblems(page)).toEqual(noTouchProblems);

    // Rush has its high-score card there, the career its rival, and Bricks a card of its own.
    for (const mode of [/Rush/, /Career/, /Bricks/, /Nova/, /Warp/, /Abyss/, /Street/]) {
      await page.getByRole('button', { name: mode }).tap();
      expect(await touchProblems(page), String(mode)).toEqual(noTouchProblems);
    }

    await page.getByRole('button', { name: /Solo/ }).tap();
    await playButton(page).tap();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-overlay="pause"]')).toBeVisible();
    expect(await touchProblems(page)).toEqual(noTouchProblems);
  });
});

test.describe('on a phone held sideways', () => {
  test.use({ viewport: { width: 915, height: 412 } });

  test('the court takes the full height beside a column HUD, and the menu opens as a sheet that fits', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'phone layout');

    await page.goto('/');
    expect(await touchProblems(page)).toEqual(noTouchProblems);
    const menuFits = () => page.locator('[data-overlay="menu"]').evaluate((sheet) => sheet.scrollHeight <= sheet.clientHeight);
    expect(await menuFits()).toBe(true);

    for (const mode of [/Rush/, /Career/, /Bricks/, /Nova/, /Warp/, /Abyss/, /Street/, /Solo/]) {
      await page.getByRole('button', { name: mode }).tap();
      expect(await touchProblems(page), String(mode)).toEqual(noTouchProblems);
      expect(await menuFits(), String(mode)).toBe(true);
    }

    await playButton(page).tap();
    const layout = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      return { hud: box('.hud'), board: box('.board'), height: window.innerHeight };
    });
    expect(layout.hud.right).toBeLessThanOrEqual(layout.board.left);
    expect(layout.board.height / layout.height).toBeGreaterThan(0.8);
    expect(await touchProblems(page)).toEqual(noTouchProblems);
  });

  // Browsers from before late 2024 keep a fixed box inside the nearest size container. The court
  // is one while a match is on; as one under the menu, it would squeeze the sheet to its width.
  test('the sheets take the screen, not the narrow court, in older browsers too', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'phone layout');

    const container = () => page.locator('.board').evaluate((element) => window.getComputedStyle(element).containerType);

    await page.goto('/');
    await expect.poll(container).toBe('normal');
    await playButton(page).tap();
    await expect.poll(container).toBe('inline-size');
    await page.locator('[data-hud-pause]').tap();
    await expect(page.locator('[data-overlay="pause"]')).toBeVisible();
    await expect.poll(container).toBe('normal');
    const sheet = await page.locator('[data-overlay="pause"]').boundingBox();
    expect(sheet.width).toBeGreaterThan(915 * 0.8);
  });
});

test('starting a match on a phone keeps the whole court in view and locks scrolling', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'phone layout');

  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, 120));
  await playButton(page).tap();
  await expect(status(page)).toContainText('You 0');

  await expect.poll(() => page.evaluate(() => {
    const box = document.querySelector('.board').getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight;
  })).toBe(true);
  expect(await page.evaluate(() => window.getComputedStyle(document.documentElement).overflow)).toBe('hidden');
});

test('the ball waits at the center before the serve', async ({ page }) => {
  await freezeTime(page);
  await playButton(page).click();

  const delayMs = GAME_CONFIG.startDelaySeconds * 1000;
  const center = { x: GAME_CONFIG.width / 2, y: GAME_CONFIG.height / 2 };

  await page.clock.runFor(delayMs / 2);
  const waiting = await readBall(page);
  expect(Math.abs(waiting.x - center.x)).toBeLessThan(2);
  expect(Math.abs(waiting.y - center.y)).toBeLessThan(2);

  await page.clock.runFor(delayMs / 2 + 300);
  expect((await readBall(page)).y).toBeGreaterThan(center.y + 50);
});

test('the chosen difficulty and sound setting survive a reload', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Hard' }).click();
  await page.getByRole('button', { name: 'Sound' }).first().click();
  await page.reload();

  await expect(page.getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Sound' }).first()).toHaveAttribute('aria-pressed', 'false');
});

test.describe('with full motion', () => {
  // The plain computer, so the status lines can be checked word for word.
  test.use({ reducedMotion: 'no-preference', stored: { jokes: false } });

  test('a lost match ends on the result screen, and Play again starts a new one', async ({ page, hasTouch }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const requestFrame = window.requestAnimationFrame.bind(window);
      window.frameRequests = 0;
      window.requestAnimationFrame = (callback) => {
        window.frameRequests += 1;
        return requestFrame(callback);
      };
    });

    await freezeTime(page);
    await (hasTouch ? playButton(page).tap() : playButton(page).click());

    // Park the paddle in a corner; the computer scores seven points in about 23 seconds.
    const surface = hasTouch ? page.locator('.rail') : board(page);
    const corner = await pointOn(surface, 0.01);
    await (hasTouch ? surface.tap(corner) : surface.hover(corner));
    await page.clock.runFor(26_000);

    await expect(page.getByRole('heading', { name: 'Defeat' })).toBeVisible();
    await expect(page.locator('[data-over-score]')).toHaveText('0 : 7');
    await expect(status(page)).toHaveText('Match complete — computer won.');
    await expect(page.locator('[data-hud-pause]')).toBeDisabled();
    // Without the fun extras there is no "Continue?" countdown.
    await expect(page.locator('[data-continue]')).toBeHidden();

    // The victory fireworks need frames for a few seconds, then the screen goes quiet.
    await page.clock.runFor(6000);
    const framesAfterCelebration = await page.evaluate(() => window.frameRequests);
    await page.clock.runFor(2000);
    expect(await page.evaluate(() => window.frameRequests)).toBe(framesAfterCelebration);

    await page.getByRole('button', { name: 'Play again' }).click();
    await expect(status(page)).toHaveText('You 0 — 0 Computer');
    expect(errors).toEqual([]);
  });
});

test('losing window focus pauses a running match', async ({ page }) => {
  await page.goto('/');
  await playButton(page).click();
  await expect(status(page)).toContainText('You 0');

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(status(page)).toHaveText('Game paused.');
});

test('idle screens keep the render loop and the live region quiet', async ({ page }) => {
  await page.addInitScript(() => {
    const requestFrame = window.requestAnimationFrame.bind(window);
    window.frameRequests = 0;
    window.requestAnimationFrame = (callback) => {
      window.frameRequests += 1;
      return requestFrame(callback);
    };
  });

  await page.goto('/');
  const idleActivity = () => page.evaluate(() => new Promise((resolve) => {
    const framesBefore = window.frameRequests;
    let mutations = 0;
    const observer = new MutationObserver((records) => {
      mutations += records.length;
    });
    observer.observe(document.querySelector('[data-game-status]'), {
      childList: true,
      characterData: true,
      subtree: true,
    });
    setTimeout(() => {
      observer.disconnect();
      resolve({ frames: window.frameRequests - framesBefore, mutations });
    }, 400);
  }));

  expect(await idleActivity()).toEqual({ frames: 0, mutations: 0 });

  await playButton(page).click();
  await expect.poll(() => page.evaluate(() => window.frameRequests)).toBeGreaterThan(5);

  await page.keyboard.press('Space');
  await expect(status(page)).toHaveText('Game paused.');
  expect(await idleActivity()).toEqual({ frames: 0, mutations: 0 });
});

test('the canvas backing store matches device pixels, up to twice the CSS size', async ({ page }) => {
  await page.goto('/');

  const size = await board(page).evaluate((canvas) => ({
    backing: canvas.width,
    expected: canvas.clientWidth * Math.min(window.devicePixelRatio, 2),
  }));

  expect(Math.abs(size.backing - size.expected)).toBeLessThanOrEqual(1);
});

test('the page is installable as an app', async ({ page, request }) => {
  await page.goto('/');

  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(manifestHref)).json();

  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).ok()).toBe(true);
  }
});

test.describe('first visit', () => {
  test.use({ tutorialSeen: false });

  const tutorial = (page) => page.getByRole('dialog', { name: 'How to play' });
  const phase = (page) => page.locator('[data-arena]').getAttribute('data-phase');

  test('the tutorial opens once as a modal dialog, and Space closes it without starting a match', async ({ page }) => {
    await page.goto('/');

    await expect(tutorial(page)).toBeVisible();
    await expect(tutorial(page)).toContainText('flick as you hit to fire it');
    await expect(page.getByRole('button', { name: 'Got it' })).toBeFocused();

    // Space belongs to the dialog: it presses the focused button, and no match starts behind it.
    await page.keyboard.press('Space');
    await expect(tutorial(page)).toBeHidden();
    await expect(playButton(page)).toBeVisible();
    expect(await phase(page)).toBe('ready');

    await page.reload();
    await expect(playButton(page)).toBeVisible();
    await expect(tutorial(page)).toBeHidden();

    // It can be read again from the menu.
    await page.getByRole('button', { name: 'How to play' }).click();
    await expect(tutorial(page)).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(tutorial(page)).toBeHidden();
  });

  test('Escape closes the tutorial, counts as having seen it, and pauses nothing', async ({ page }) => {
    await page.goto('/');
    await expect(tutorial(page)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(tutorial(page)).toBeHidden();
    expect(await phase(page)).toBe('ready');

    await page.reload();
    await expect(tutorial(page)).toBeHidden();
  });
});

test('the first serve counts down from three before the ball moves', async ({ page }) => {
  await freezeTime(page);
  await playButton(page).click();

  const center = { x: GAME_CONFIG.width / 2, y: GAME_CONFIG.height / 2 };

  await page.clock.runFor(GAME_CONFIG.startDelaySeconds * 1000 - 300);
  const waiting = await readBall(page);
  expect(Math.abs(waiting.y - center.y)).toBeLessThan(2);

  await page.clock.runFor(600);
  expect(Math.abs((await readBall(page)).y - center.y)).toBeGreaterThan(30);
});

test('Rush shows the lives as hearts and ends when they run out', async ({ page, hasTouch }) => {
  await freezeTime(page);
  await page.getByRole('button', { name: /Rush/ }).click();
  await expect(page.getByRole('group', { name: 'Difficulty' })).toBeHidden();
  await expect(status(page)).toHaveText('Rush: survive as long as you can.');

  await playButton(page).click();
  await expect(page.locator('.lives__heart')).toHaveCount(3);
  await expect(page.locator('[data-label="player"]')).toHaveText('Hits');

  // Park the paddle in a corner; the computer scores every serve.
  const surface = hasTouch ? page.locator('.rail') : board(page);
  const corner = await pointOn(surface, 0.01);
  await (hasTouch ? surface.tap(corner) : surface.hover(corner));
  await page.clock.runFor(4500);
  await expect(page.locator('.lives__heart--lost')).toHaveCount(1);

  await page.clock.runFor(8500);
  await expect(page.getByRole('heading', { name: 'Run over' })).toBeVisible();
  await expect(page.locator('[data-over-score]')).toHaveText('0 hits');

  // Like an arcade cabinet, the result screen offers a few seconds to continue, then gives up.
  const countdown = page.locator('[data-continue]');
  await expect(countdown).toBeVisible();
  await expect(countdown).toHaveText(/^Continue\? \d$/);
  const left = Number((await countdown.textContent()).at(-1));
  await page.clock.runFor(1000);
  await expect(countdown).toHaveText(left > 0 ? `Continue? ${left - 1}` : 'Game over');
  await page.clock.runFor(10_000);
  await expect(countdown).toHaveText('Game over');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeEnabled();
});

test('two players get their own halves of the board and no thumb rail', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'multi-touch scenario');

  await page.goto('/');
  await page.getByRole('button', { name: /2P/ }).tap();
  await expect(page.locator('.rail')).toBeHidden();
  await expect(status(page)).toHaveText('First to 7. Start when ready.');

  await playButton(page).tap();
  await expect(status(page)).toHaveText('You 0 — 0 Player 2');

  // A tap on the top half moves the top paddle, one on the bottom half the bottom paddle.
  const box = await board(page).boundingBox();
  await board(page).tap({ position: { x: box.width * 0.2, y: box.height * 0.2 } });
  await board(page).tap({ position: { x: box.width * 0.8, y: box.height * 0.8 } });
  await expect.poll(() => readPlayerX(page)).toBeCloseTo(0.8 * GAME_CONFIG.width, -1);
  await expect.poll(() => readOpponentX(page)).toBeCloseTo(0.2 * GAME_CONFIG.width, -1);
});

test('the mode and the power-up switch survive a reload', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: /2P/ }).click();
  await (await openSettings(page)).getByRole('button', { name: 'Power-ups' }).click();
  await closeSettings(page);
  await page.reload();

  await expect(page.getByRole('button', { name: /2P/ })).toHaveAttribute('aria-pressed', 'true');
  await expect((await openSettings(page)).getByRole('button', { name: 'Power-ups' })).toHaveAttribute('aria-pressed', 'false');
});

test('the Supers switch says where it applies and survives a reload', async ({ page }) => {
  await page.goto('/');

  const supers = (await openSettings(page)).getByRole('button', { name: 'Supers' });
  await expect(supers).toHaveAccessibleDescription('Every mode but Rush');
  await expect(supers).toHaveAttribute('aria-pressed', 'true');
  await supers.click();
  await page.reload();

  await openSettings(page);
  await expect(supers).toHaveAttribute('aria-pressed', 'false');
});

test('the settings open over the menu as a dialog, and closing them starts nothing', async ({ page }) => {
  await page.goto('/');
  const phase = () => page.locator('[data-arena]').getAttribute('data-phase');

  await openSettings(page);
  await expect(settings(page).getByRole('button', { name: 'Sound' })).toBeFocused();

  // Space belongs to the dialog: it flips the focused switch, and no match starts behind it.
  await page.keyboard.press('Space');
  await expect(settings(page).getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'false');
  expect(await phase()).toBe('ready');

  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeHidden();
  expect(await phase()).toBe('ready');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();

  await openSettings(page);
  await closeSettings(page);
  expect(await phase()).toBe('ready');
});

test('the title screen keeps the score, the pause button and the thumb rail for the match', async ({ page, hasTouch }) => {
  await page.goto('/');
  const courtBefore = await board(page).boundingBox();

  await expect(page.locator('[data-scoreboard]')).toBeHidden();
  await expect(page.locator('[data-hud-pause]')).toBeHidden();
  await expect(page.locator('.rail')).toBeHidden();
  await expect(page.locator('.help__keys')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Sound' }).first()).toBeVisible();

  await playButton(page).click();
  await expect(page.locator('[data-scoreboard]')).toBeVisible();
  await expect(page.locator('[data-hud-pause]')).toBeVisible();
  await expect(page.locator(hasTouch ? '.rail' : '.help__keys')).toBeVisible();
  expect(await board(page).boundingBox(), 'the court stays where it was').toEqual(courtBefore);

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-overlay="pause"]')).toBeVisible();
  await expect(page.locator('.rail'), 'nothing to drag while the match is paused').toBeHidden();
  await page.locator('[data-overlay="pause"]').getByRole('button', { name: 'Menu' }).click();
  await expect(page.locator('[data-scoreboard]')).toBeHidden();
});

test('the menu stands still while the player looks through the modes, and no ball shines through it', async ({ page, hasTouch }) => {
  await page.goto('/');
  const cards = page.locator('[data-mode][aria-pressed]');
  const places = async () => ({
    court: await board(page).boundingBox(),
    play: await playButton(page).boundingBox(),
    cards: await cards.evaluateAll((all) => all.map((card) => { const { x, y } = card.getBoundingClientRect(); return [x, y]; })),
  });
  const before = await places();

  await expect(cards).toHaveCount(9);
  for (let index = 0; index < 9; index += 1) {
    await (hasTouch ? cards.nth(index).tap() : cards.nth(index).click());
    await expect(cards.nth(index)).toHaveAttribute('aria-pressed', 'true');
    expect(await places(), await cards.nth(index).textContent()).toEqual(before);
    expect(await readBall(page)).toBeNull();
  }
});

/**
 * How much of the player's color shows in the bottom-left corner of the board, below the
 * paddle and inside the court's glowing border, where the super meter sits.
 */
function readMeterCorner(page) {
  const { width, height } = GAME_CONFIG;

  return board(page).evaluate((canvas, { boardWidth, boardHeight }) => {
    const scale = canvas.width / boardWidth;
    const { data } = canvas.getContext('2d').getImageData(
      Math.round(20 * scale),
      Math.round((boardHeight - 34) * scale),
      Math.round(90 * scale),
      Math.round(22 * scale),
    );
    let lit = 0;

    for (let i = 0; i < data.length; i += 4) {
      // The player's cyan, dimmed or not: far more green and blue than red.
      if (data[i + 1] > 60 && data[i + 2] > 60 && data[i] < data[i + 2] * 0.6) {
        lit += 1;
      }
    }

    return lit;
  }, { boardWidth: width, boardHeight: height });
}

test('with supers on the player\'s meter sits in the corner of the court; with them off it is gone', async ({ page }) => {
  await page.goto('/');
  await playButton(page).click();
  await expect.poll(() => readMeterCorner(page)).toBeGreaterThan(50);

  await page.keyboard.press('Escape');
  await page.locator('[data-overlay="pause"]').getByRole('button', { name: 'Menu' }).click();
  await (await openSettings(page)).getByRole('button', { name: 'Supers' }).click();
  await closeSettings(page);
  await playButton(page).click();
  await expect.poll(() => readMeterCorner(page)).toBeLessThan(10);
});

test('the computer signs in under an arcade-club nickname, until the Fun switch is turned off', async ({ page }) => {
  await page.goto('/');

  const label = page.locator('[data-label="opponent"]');
  const nickname = await label.textContent();
  expect(NICKNAMES).toContain(nickname);

  await playButton(page).click();
  await expect(status(page)).toHaveText(`You 0 — 0 ${nickname}`);
  await page.keyboard.press('Escape');
  await page.locator('[data-overlay="pause"]').getByRole('button', { name: 'Fun' }).click();
  // The switch takes effect as play goes on.
  await page.keyboard.press('Escape');

  await expect(label).toHaveText('CPU');
  await expect(status(page)).toHaveText('You 0 — 0 Computer');
  await page.reload();
  await expect(label).toHaveText('CPU', { timeout: 5000 });
});

// Runs the paused clock in small steps until the match is over, so the test sees the moment
// it ends rather than some time after.
async function runUntilMatchOver(page) {
  for (let elapsed = 0; elapsed < 20_000; elapsed += 100) {
    if ((await status(page).textContent()).startsWith('Match complete')) {
      return;
    }

    await page.clock.runFor(100);
  }

  throw new Error(`the match is still on: ${await status(page).textContent()}`);
}

// A two-player match in which nobody moves: every serve beats the paddle it heads for, the
// points alternate, and Player 2 wins 6 : 7 after about 27 seconds. Either winner of a
// two-player match gets the finisher.
async function playIdleDuo(page, hasTouch) {
  const press = (locator) => (hasTouch ? locator.tap() : locator.click());

  await freezeTime(page);
  await press(page.getByRole('button', { name: /2P/ }));
  await press(playButton(page));
  await page.clock.runFor(26_000);
  await runUntilMatchOver(page);
  await expect(status(page)).toHaveText('Match complete — player 2 won.');
}

test('a won match ends with a Pongality before the result screen, and the next match brings the paddle back', async ({ page, hasTouch }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const result = page.locator('[data-overlay="over"]');
  const playAgain = page.getByRole('button', { name: 'Play again' });

  await playIdleDuo(page, hasTouch);
  await expect(result).toBeHidden();
  await expect(page.locator('[data-hud-pause]')).toBeDisabled();

  await page.clock.runFor(1200);
  await expect(result).toBeVisible();
  await expect(result.locator('[data-over-title]')).toHaveText('Player 2 wins');
  await expect(page.locator('.rail')).toBeHidden();
  await expect(playAgain).toBeFocused();

  // Once the pieces and the fireworks are gone, the loser's paddle is gone with them.
  await page.clock.runFor(6000);
  expect(await readPlayerX(page)).toBeNull();
  expect(await readOpponentX(page)).toBeCloseTo(GAME_CONFIG.width / 2, -1);

  await (hasTouch ? playAgain.tap() : playAgain.click());
  await page.clock.runFor(1000);
  expect(await readPlayerX(page)).toBeCloseTo(GAME_CONFIG.width / 2, -1);
  expect(errors).toEqual([]);
});

test('a tap or a key skips the Pongality to the result screen, and starts nothing else', async ({ page, hasTouch }) => {
  const result = page.locator('[data-overlay="over"]');

  await playIdleDuo(page, hasTouch);
  await expect(result).toBeHidden();
  await (hasTouch ? board(page).tap() : page.keyboard.press('Space'));
  await expect(result).toBeVisible();

  // Space at the result screen means Play again, but the press that skipped the finisher
  // must not count as one: the match stays over.
  await page.clock.runFor(2000);
  await expect(status(page)).toHaveText('Match complete — player 2 won.');
  await expect(result).toBeVisible();
});

/** The width of the player's paddle, in board units, measured on its core stripe like readPlayerX. */
function readPlayerWidth(page) {
  const { width, height, paddle } = GAME_CONFIG;
  const rowY = height - paddle.inset - paddle.height / 2;

  return board(page).evaluate((canvas, { boardWidth, boardRowY }) => {
    const scale = canvas.width / boardWidth;
    const row = canvas.getContext('2d').getImageData(0, Math.round(boardRowY * scale), canvas.width, 1).data;
    let first = -1;
    let last = -1;

    for (let x = 0; x < canvas.width; x += 1) {
      if (row[x * 4] > 135 && row[x * 4] < 195 && row[x * 4 + 1] > 225 && row[x * 4 + 2] > 235) {
        first = first < 0 ? x : first;
        last = x;
      }
    }

    return first < 0 ? 0 : (last - first) / scale;
  }, { boardWidth: width, boardRowY: rowY });
}

test.describe('the career', () => {
  // The first three rivals are beaten, so the ladder is open up to the first boss.
  test.use({ stored: { mode: 'career', careerStars: [3, 2, 1] } });

  test('opens the ladder as far as the rivals beaten, and names the rival as a match starts', async ({ page, hasTouch }) => {
    const press = (locator) => (hasTouch ? locator.tap() : locator.click());
    const next = page.getByRole('button', { name: 'Next rival' });

    await freezeTime(page);
    await expect(page.getByRole('group', { name: 'Difficulty' })).toBeHidden();
    await expect(page.locator('[data-rival-name]')).toHaveText('Rookie Roma');
    await expect(page.getByRole('button', { name: 'Previous rival' })).toBeDisabled();
    await expect(page.locator('[data-rival-stars]')).toContainText('3 of 3 stars');

    for (const name of ['Aunt Halyna', 'Twisty Taras', 'The Janitor']) {
      await press(next);
      await expect(page.locator('[data-rival-name]')).toHaveText(name);
    }

    await expect(next).toBeDisabled();
    await expect(page.locator('[data-rival-boss]')).toBeVisible();
    await expect(page.locator('[data-menu-meta]')).toContainText('bucket');
    await expect(page.locator('[data-rival-emblem]')).toHaveAttribute('href', '#emblem-bucket');

    await press(playButton(page));
    await expect(status(page)).toHaveText('You 0 — 0 The Janitor');
    await expect(page.locator('[data-label="opponent"]')).toHaveText('Janitor');

    // The versus card: the rival's emblem and name over the player's, for half the countdown.
    const versus = page.locator('[data-versus]');
    await expect(versus).toBeVisible();
    await expect(versus.locator('[data-versus-name]')).toHaveText('The Janitor');
    await expect(versus.locator('[data-versus-tag]')).toHaveText('Boss');
    await expect(versus.locator('[data-versus-emblem]')).toHaveAttribute('href', '#emblem-bucket');
    await expect(versus.locator('[data-versus-you]')).toHaveText('You');

    // It takes no touch for itself: the paddle steers under it.
    const surface = hasTouch ? page.locator('.rail') : board(page);
    const left = await pointOn(surface, 0.2);
    await (hasTouch ? surface.tap(left) : surface.hover(left));
    await page.clock.runFor(1000);
    await expect(versus).toBeVisible();
    expect(await readPlayerX(page)).toBeCloseTo(0.2 * GAME_CONFIG.width, -1);

    // And it is gone with half the countdown left, the ball still waiting to be served.
    await page.clock.runFor(600);
    await expect(versus).toBeHidden();
    expect(Math.abs((await readBall(page)).y - GAME_CONFIG.height / 2)).toBeLessThan(5);
    expect(GAME_CONFIG.startDelaySeconds).toBeGreaterThanOrEqual(3);
  });

  test.describe('against the first boss', () => {
    test.use({ stored: { mode: 'career', careerStars: [3, 2, 1], rival: 3 } });

    test('a drip from the boss shrinks the paddle of a player who stands still', async ({ page, hasTouch }) => {
      // A fixed seed makes the match replay the same way: a point clears drips still falling,
      // so the seed decides which volley lands.
      await page.addInitScript(() => {
        Math.random = () => 0.5;
      });
      await freezeTime(page);
      await (hasTouch ? playButton(page).tap() : playButton(page).click());

      // Stand still in the middle: one drip of every attack is aimed at the player.
      const surface = hasTouch ? page.locator('.rail') : board(page);
      const middle = await pointOn(surface, 0.5);
      await (hasTouch ? surface.tap(middle) : surface.hover(middle));
      await page.clock.runFor(3000);

      const normal = await readPlayerWidth(page);
      expect(normal).toBeGreaterThan(80);

      // The first attack comes seven to ten seconds into play, after any serve pauses, and a
      // drip takes over a second to fall; with this seed the first volley lands.
      let shrunk = normal;

      for (let elapsed = 0; elapsed < 27_000 && shrunk > normal * 0.8; elapsed += 250) {
        await page.clock.runFor(250);
        shrunk = await readPlayerWidth(page);
      }

      expect(shrunk).toBeLessThan(normal * 0.8);
    });
  });

  test.describe('with the nine regulars beaten', () => {
    test.use({ stored: { mode: 'career', careerStars: [3, 3, 3, 3, 3, 3, 3, 3, 3], rival: 9 } });

    test('the landlord waits at the top of the ladder as the final boss, and plays a real match', async ({ page, hasTouch }) => {
      await freezeTime(page);
      await expect(page.locator('[data-rival-name]')).toHaveText('The Landlord');
      await expect(page.locator('[data-rival-place]')).toHaveText('10/10');
      await expect(page.locator('[data-rival-boss]')).toHaveText('Final boss');
      await expect(page.getByRole('button', { name: 'Next rival' })).toBeDisabled();

      await (hasTouch ? playButton(page).tap() : playButton(page).click());
      await expect(status(page)).toHaveText('You 0 — 0 The Landlord');
      await expect(page.locator('[data-versus-tag]')).toHaveText('Final boss');
      await expect(page.locator('[data-versus-name]')).toHaveText('The Landlord');
      await expect(page.locator('[data-label="opponent"]')).toHaveText('Landlord');

      // The countdown ends in the first serve, and the match plays on.
      await page.clock.runFor(GAME_CONFIG.startDelaySeconds * 1000 + 500);
      expect(Math.abs((await readBall(page)).y - GAME_CONFIG.height / 2)).toBeGreaterThan(30);
    });
  });

  test('a lost career match counts down to game over, and the same rival waits for a rematch', async ({ page, hasTouch }) => {
    await freezeTime(page);
    await (hasTouch ? playButton(page).tap() : playButton(page).click());

    // Park the paddle in a corner; Rookie Roma's slow ball scores seven points in about 40 seconds.
    const surface = hasTouch ? page.locator('.rail') : board(page);
    const corner = await pointOn(surface, 0.01);
    await (hasTouch ? surface.tap(corner) : surface.hover(corner));
    await page.clock.runFor(30_000);
    await runUntilMatchOver(page);

    await expect(page.getByRole('heading', { name: 'Defeat' })).toBeVisible();
    await expect(page.locator('[data-over-difficulty]')).toHaveText('Career 1/10 · vs Rookie Roma');
    // The winner has a word to say, beside its emblem.
    await expect(page.locator('[data-over-quote]')).toHaveText('“I won? Do not tell my mom I was here.”');
    await expect(page.locator('[data-over-quote-emblem]')).toHaveAttribute('href', '#emblem-wrap');
    await expect(page.locator('[data-continue]')).toBeVisible();
    await expect(page.locator('[data-over-stars]')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  });
});

// The Rush high-score table.

test('Rush shows the high-score table the arcade left, with the row to beat first', async ({ page, hasTouch }) => {
  const press = (locator) => (hasTouch ? locator.tap() : locator.click());

  await page.goto('/');
  await press(page.getByRole('button', { name: /Rush/ }));

  const card = page.getByRole('button', { name: /High scores/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText('No run yet');
  await expect(card).toContainText(`Next: ROM · ${HIGH_SCORES.at(-1).hits} hits`);

  await press(card);
  await expect(scores(page)).toBeVisible();
  await expect(scores(page).getByRole('button', { name: 'Done' })).toBeFocused();
  expect(await scoreRows(scores(page))).toEqual(HIGH_SCORES.map((row, index) => [String(index + 1), row.initials, row.name, String(row.hits)]));

  // Closing it starts nothing, and the other modes do not show the card.
  await page.keyboard.press('Escape');
  await expect(scores(page)).toBeHidden();
  await expect(status(page)).toHaveText('Rush: survive as long as you can.');
  await press(page.getByRole('button', { name: /Solo/ }));
  await expect(card).toBeHidden();
});

test.describe('with a Rush run on the table', () => {
  test.use({ stored: { mode: 'rush', bestRush: 21 } });

  test('the player signs the table with three letters, which are remembered', async ({ page, hasTouch }) => {
    const press = (locator) => (hasTouch ? locator.tap() : locator.click());
    const card = page.getByRole('button', { name: /High scores/ });

    await page.goto('/');
    await expect(card).toContainText('#8 · YOU · 21 hits');
    await expect(card).toContainText('Next: JAN · 22 hits');

    await press(card);
    expect((await scoreRows(scores(page)))[7]).toEqual(['8', 'YOU', 'You', '21']);
    await press(scores(page).getByRole('button', { name: 'Enter initials' }));

    // On a touch screen the letters are tapped; with a keyboard they are typed, and the
    // game's own keys (A and D steer, Space starts) mean letters and nothing else here.
    const slots = scores(page).locator('[data-sign-slots]');
    const ok = scores(page).getByRole('button', { name: 'OK' });
    await expect(slots).toHaveText('___');
    await expect(ok).toBeDisabled();

    if (hasTouch) {
      for (const letter of ['D', 'A', 'X']) {
        await scores(page).getByRole('button', { name: letter, exact: true }).tap();
      }
      await scores(page).getByRole('button', { name: 'Delete the last letter' }).tap();
      await scores(page).getByRole('button', { name: 'D', exact: true }).tap();
    } else {
      await page.keyboard.type('dax');
      await page.keyboard.press('Backspace');
      await page.keyboard.type('d');
    }

    await expect(slots).toHaveText('DAD');
    await expect(ok).toBeEnabled();
    await (hasTouch ? ok.tap() : page.keyboard.press('Enter'));

    // The table comes back with the row signed, and nothing has started behind the dialog.
    expect((await scoreRows(scores(page)))[7]).toEqual(['8', 'DAD', 'You', '21']);
    await expect(scores(page).locator('.score-row--own')).toHaveCount(1);
    await expect(scores(page).getByRole('button', { name: 'Change initials' })).toBeVisible();
    await press(scores(page).getByRole('button', { name: 'Done' }));
    await expect(scores(page)).toBeHidden();
    await expect(status(page)).toHaveText('Rush: survive as long as you can.');
    await expect(card).toContainText('#8 · DAD · 21 hits');

    await page.reload();
    await expect(card).toContainText('#8 · DAD · 21 hits');

    // Solo names the player by them on the scoreboard.
    await press(page.getByRole('button', { name: /Solo/ }));
    await press(playButton(page));
    await expect(page.locator('[data-label="player"]')).toHaveText('DAD');
  });

  test('a run short of the best shows the standing and how far the next row is, and a tap signs it', async ({ page, hasTouch }) => {
    const press = (locator) => (hasTouch ? locator.tap() : locator.click());

    await freezeTime(page);
    await press(playButton(page));

    // Park the paddle in a corner: the run ends with no hits, so the table stays as it was.
    const surface = hasTouch ? page.locator('.rail') : board(page);
    const corner = await pointOn(surface, 0.01);
    await (hasTouch ? surface.tap(corner) : surface.hover(corner));
    await page.clock.runFor(13_000);
    await expect(page.getByRole('heading', { name: 'Run over' })).toBeVisible();
    await expect(status(page)).toHaveText('Run over — 0 hits.');

    const standing = page.locator('[data-over-scores]');
    await expect(standing).toBeVisible();
    expect(await scoreRows(standing)).toEqual([['7', 'JAN', '22'], ['8', 'YOU', '21'], ['9', 'TAR', '18']]);
    await expect(standing.locator('.score-row--own')).toHaveText(/YOU/);
    await expect(standing).toContainText('2 more to pass JAN');
    await expect(standing.getByText('Tap to sign your score')).toBeVisible();
    await expect(page.locator('[data-over-meta]')).toBeHidden();
    await expect(page.locator('[data-over-best-rush]')).toBeHidden();

    // The unsigned standing opens on the letters; signing changes the row and starts nothing.
    await press(standing);
    await expect(scores(page).locator('[data-sign-slots]')).toHaveText('___');
    for (const letter of ['Z', 'O', 'E']) {
      await press(scores(page).getByRole('button', { name: letter, exact: true }));
    }
    await press(scores(page).getByRole('button', { name: 'OK' }));
    expect((await scoreRows(scores(page)))[7]).toEqual(['8', 'ZOE', 'You', '21']);
    await press(scores(page).getByRole('button', { name: 'Done' }));

    await expect(page.getByRole('heading', { name: 'Run over' })).toBeVisible();
    expect((await scoreRows(standing))[1]).toEqual(['8', 'ZOE', '21']);
    await expect(standing.getByText('Tap to sign your score')).toBeHidden();
    await expect(status(page)).toHaveText('Run over — 0 hits.');

    // The signed standing opens the table, and Play again still starts the next run.
    await press(standing);
    await expect(scores(page).locator('.scores')).toBeVisible();
    await press(scores(page).getByRole('button', { name: 'Done' }));
    await press(page.getByRole('button', { name: 'Play again' }));
    await expect(status(page)).toHaveText('0 hits, 3 lives left');
  });
});

test.describe('one hit short of the table', () => {
  // Level with the table's last row, which a run has to beat.
  test.use({ stored: { mode: 'rush', bestRush: HIGH_SCORES.at(-1).hits, jokes: false } });

  test('a run that beats the last row puts the player on the table and names who it passed', async ({ page, hasTouch }) => {
    // The test plays a real run, a step at a time.
    test.setTimeout(120_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // A fixed seed makes the run replay the same way.
    await page.addInitScript(() => {
      Math.random = () => 0.5;
    });
    await freezeTime(page);

    const card = page.getByRole('button', { name: /High scores/ });
    await expect(card).toContainText('YOU · 8 hits');
    await expect(card).toContainText('Next: ROM · 8 hits');
    await (hasTouch ? playButton(page).tap() : playButton(page).click());

    // Stand where the ball is going to land, until the run is one hit past the row.
    const surface = hasTouch ? page.locator('.rail') : board(page);
    const box = await surface.boundingBox();
    const steer = (x) => {
      const at = [box.x + box.width * Math.min(0.98, Math.max(0.02, x / GAME_CONFIG.width)), box.y + box.height / 2];
      return hasTouch ? page.touchscreen.tap(...at) : page.mouse.move(...at);
    };
    const hits = page.locator('[data-score="player"]');
    const target = HIGH_SCORES.at(-1).hits + 1;
    const { width, height, paddle, ball: { radius } } = GAME_CONFIG;
    const face = height - paddle.inset - paddle.height - radius;
    const step = 100;
    let previous = null;

    for (let elapsed = 0; elapsed < 90_000 && Number(await hits.textContent()) < target; elapsed += step) {
      await page.clock.runFor(step);
      const ball = await readBall(page);

      if (!ball) {
        continue;
      }

      const vx = previous ? (ball.x - previous.x) / step : 0;
      const vy = previous ? (ball.y - previous.y) / step : 0;
      let landing = ball.x;

      if (vy > 0) {
        // Where it crosses the paddle's line, its path folded at the side walls.
        const span = width - 2 * radius;
        const travelled = ((ball.x + vx * ((face - ball.y) / vy) - radius) % (2 * span) + 2 * span) % (2 * span);
        landing = radius + (travelled > span ? 2 * span - travelled : travelled);
      }

      await steer(landing);
      previous = ball;
    }

    expect(Number(await hits.textContent())).toBe(target);

    // Then stand aside, wherever the ball is served, until the lives run out.
    for (let elapsed = 0; elapsed < 60_000 && !(await status(page).textContent()).startsWith('Run over'); elapsed += 250) {
      const ball = await readBall(page);
      await steer(ball && ball.x < width / 2 ? width : 0);
      await page.clock.runFor(250);
    }

    await expect(page.getByRole('heading', { name: 'Run over' })).toBeVisible();
    const run = Number(await hits.textContent());
    expect(run).toBeGreaterThanOrEqual(target);
    const place = HIGH_SCORES.filter((row) => row.hits >= run).length + 1;
    const passed = HIGH_SCORES.filter((row) => row.hits < run);

    await expect(status(page)).toHaveText(`Run over — ${run} hits. Number ${place} on the high-score table.`);
    const standing = page.locator('[data-over-scores]');
    await expect(standing.locator('.score-row--own')).toHaveText(new RegExp(`^${place}YOU${run}$`));
    await expect(standing).toContainText(passed.length === 1 ? `You passed ${passed[0].name}!` : `You passed ${passed.length} regulars!`);
    await expect(page.locator('[data-over-best-rush]')).toBeVisible();

    // Back in the menu the card has the new place, and the table has dropped its last row.
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(card).toContainText(`#${place} · YOU · ${run} hits`);
    await card.click();
    const rows = await scoreRows(scores(page));
    expect(rows).toHaveLength(HIGH_SCORES.length);
    expect(rows[place - 1]).toEqual([String(place), 'YOU', 'You', String(run)]);
    expect(rows.flat()).not.toContain('ROM');
    expect(errors).toEqual([]);
  });
});

test('Escape and the pause screen expose music and sound switches', async ({ page }) => {
  await page.goto('/');
  await playButton(page).click();
  await page.keyboard.press('Escape');

  const pause = page.locator('[data-overlay="pause"]');
  await expect(pause).toBeVisible();
  await expect(pause.getByRole('button', { name: 'Music', exact: true })).toBeVisible();
  await expect(pause.getByRole('button', { name: 'Sound' })).toBeVisible();
});

test('the track button cycles the music, plays a sample of each track and remembers the pick', async ({ page }) => {
  // Count the notes the page schedules, to hear the preview without speakers.
  await page.addInitScript(() => {
    window.scheduledNotes = 0;
    const create = window.AudioContext.prototype.createOscillator;
    window.AudioContext.prototype.createOscillator = function createOscillator() {
      window.scheduledNotes += 1;
      return create.call(this);
    };
  });
  await page.goto('/');

  const track = (await openSettings(page)).getByRole('button', { name: /^Music track:/ });
  await expect(track).toHaveAccessibleName('Music track: Neon');

  await track.click();
  await expect(track).toHaveAccessibleName('Music track: Arena');
  await expect(track).toContainText('Arena');
  await expect.poll(() => page.evaluate(() => window.scheduledNotes)).toBeGreaterThan(0);

  for (const name of ['Anthem', 'Contender', 'Iron', 'Eurodance', 'Rave', 'Trance', 'Rondo', 'Cancan', 'Ode', 'Shchedryk', 'Outlaw Rock', 'Redline Riot', 'Rift Thunder', 'Night Shift', 'Neon', 'Arena']) {
    await track.click();
    await expect(track).toHaveAccessibleName(`Music track: ${name}`);
  }

  await page.reload();
  await expect((await openSettings(page)).getByRole('button', { name: /^Music track:/ })).toHaveAccessibleName('Music track: Arena');
  await closeSettings(page);

  await playButton(page).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-overlay="pause"]').getByRole('button', { name: 'Music track: Arena' })).toBeVisible();
});

// Bricks: the second game, the paddle against a wall.

/** How many pixels of the board's upper half are lit: the wall, when nothing else is up there. */
function wallPixels(page) {
  return board(page).evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, Math.round(canvas.height * 0.07), canvas.width, Math.round(canvas.height * 0.36));
    let lit = 0;

    for (let i = 0; i < data.length; i += 4) {
      lit += data[i] + data[i + 1] + data[i + 2] > 240 ? 1 : 0;
    }

    return lit;
  });
}

test('Bricks puts a wall where the opponent was, and a lost ball costs a life until the game is over', async ({ page, hasTouch }) => {
  await freezeTime(page);
  await page.getByRole('button', { name: /Bricks/ }).click();
  await expect(page.getByRole('group', { name: 'Difficulty' })).toBeHidden();
  await expect(status(page)).toHaveText(`Bricks: break all ${BRICKS_CONFIG.bricks.levels.length} walls.`);
  await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${BRICKS_CONFIG.bricks.levels.length} walls · Best 0 points`);

  await playButton(page).click();
  await expect(page.locator('.lives__heart')).toHaveCount(3);
  await expect(page.locator('[data-label="player"]')).toHaveText('Score');
  await expect(page.locator('[data-label="opponent"]')).toHaveText('Wall');
  await expect(page.locator('[data-score="player"]')).toHaveText('0');
  await expect(page.locator('[data-score="opponent"]')).toHaveText('1');

  // The wall is up, and no paddle at the far end.
  await page.clock.runFor(1500);
  expect(await wallPixels(page)).toBeGreaterThan(2000);
  expect(await readOpponentX(page)).toBeNull();
  expect(await readPlayerX(page)).not.toBeNull();

  // Park the paddle in a corner: every serve gets past it.
  const surface = hasTouch ? page.locator('.rail') : board(page);
  const corner = await pointOn(surface, 0.01);
  await (hasTouch ? surface.tap(corner) : surface.hover(corner));
  await page.clock.runFor(3000);
  await expect(page.locator('.lives__heart--lost')).toHaveCount(1);

  await page.clock.runFor(6000);
  await expect(page.getByRole('heading', { name: 'Game over' })).toBeVisible();
  await expect(page.locator('[data-over-score]')).toHaveText('0');
  await expect(page.locator('[data-over-wall]')).toHaveText(`points · wall 1 of ${BRICKS_CONFIG.bricks.levels.length} · ${BRICKS_CONFIG.bricks.levels[0].name}`);
  await expect(page.locator('[data-over-meta]')).toBeHidden();
  await expect(page.locator('[data-over-best-bricks]')).toBeHidden();
  await expect(page.locator('[data-continue]')).toHaveText(/^Continue\? \d$/);
  await expect(page.getByRole('button', { name: 'Play again' })).toBeEnabled();
});

test.describe('with a Bricks record to beat', () => {
  test.use({ stored: { mode: 'bricks', bestBricks: 20, jokes: false } });

  test('a real game breaks bricks, scores them with the combo, and keeps a new record', async ({ page, hasTouch }) => {
    // The test plays a real game, a step at a time.
    test.setTimeout(120_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // A fixed seed makes the game replay the same way.
    await page.addInitScript(() => {
      Math.random = () => 0.5;
    });
    await freezeTime(page);

    await expect(page.getByRole('button', { name: /Bricks/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${BRICKS_CONFIG.bricks.levels.length} walls · Best 20 points`);
    await (hasTouch ? playButton(page).tap() : playButton(page).click());

    // Stand where the ball is going to land, until a few bricks are down.
    const surface = hasTouch ? page.locator('.rail') : board(page);
    const box = await surface.boundingBox();
    const steer = (x) => {
      const at = [box.x + box.width * Math.min(0.98, Math.max(0.02, x / GAME_CONFIG.width)), box.y + box.height / 2];
      return hasTouch ? page.touchscreen.tap(...at) : page.mouse.move(...at);
    };
    const points = page.locator('[data-score="player"]');
    const { width, height, paddle, ball: { radius } } = GAME_CONFIG;
    const face = height - paddle.inset - paddle.height - radius;
    const step = 100;
    let previous = null;

    for (let elapsed = 0; elapsed < 60_000 && Number(await points.textContent()) < 60; elapsed += step) {
      await page.clock.runFor(step);
      const ball = await readBall(page);

      if (!ball) {
        continue;
      }

      const vx = previous ? (ball.x - previous.x) / step : 0;
      const vy = previous ? (ball.y - previous.y) / step : 0;
      let landing = ball.x;

      if (vy > 0) {
        // Where it crosses the paddle's line, its path folded at the side walls.
        const span = width - 2 * radius;
        const travelled = ((ball.x + vx * ((face - ball.y) / vy) - radius) % (2 * span) + 2 * span) % (2 * span);
        landing = radius + (travelled > span ? 2 * span - travelled : travelled);
      }

      await steer(landing);
      previous = ball;
    }

    const made = Number(await points.textContent());
    expect(made).toBeGreaterThanOrEqual(60);
    await expect(page.locator('.lives__heart:not(.lives__heart--lost)')).not.toHaveCount(0);
    await expect(status(page)).toHaveText(new RegExp(`^Wall 1, ${BRICKS_CONFIG.bricks.levels[0].name}: \\d+ points, \\d balls? left$`));

    // Give the game up: the points stand as the new record.
    const corner = await pointOn(surface, 0.01);
    const lost = page.getByRole('heading', { name: 'Game over' });

    for (let elapsed = 0; elapsed < 40_000 && !(await lost.isVisible()); elapsed += 500) {
      await (hasTouch ? surface.tap(corner) : surface.hover(corner));
      await page.clock.runFor(500);
    }

    await expect(lost).toBeVisible();
    const final = Number(await page.locator('[data-over-score]').textContent());
    expect(final).toBeGreaterThanOrEqual(made);
    await expect(page.locator('[data-over-best-bricks]')).toBeVisible();

    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${BRICKS_CONFIG.bricks.levels.length} walls · Best ${final} points`);
    await page.reload();
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${BRICKS_CONFIG.bricks.levels.length} walls · Best ${final} points`);
    expect(errors).toEqual([]);
  });

  test('How to play tells of the wall in Bricks, and of power-ups in a match', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'How to play' }).click();
    const help = page.getByRole('dialog', { name: 'How to play' });

    await expect(help.getByText('Break every wall.')).toBeVisible();
    await expect(help.getByText('Grab power-ups')).toBeHidden();
    await help.getByRole('button', { name: 'Got it' }).click();

    await page.getByRole('button', { name: /Solo/ }).click();
    await page.getByRole('button', { name: 'How to play' }).click();
    await expect(help.getByText('Grab power-ups')).toBeVisible();
    await expect(help.getByText('Break every wall.')).toBeHidden();
  });
});

// Nova: the paddle as a starship.

test.describe('in Nova', () => {
  test.use({ stored: { mode: 'nova', bestNova: 10, jokes: false } });

  test('the ship flies where the player steers, fires by itself, downs what comes, and keeps a record', async ({ page, hasTouch }) => {
    test.setTimeout(120_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Math.random = () => 0.5;
    });
    await freezeTime(page);
    const sectors = NOVA_CONFIG.nova.sectors;

    await expect(page.getByRole('button', { name: /Nova/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(status(page)).toHaveText(`Nova: fly through all ${sectors.length} sectors.`);
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${sectors.length} sectors · Best 10 points`);
    await (hasTouch ? playButton(page).tap() : playButton(page).click());
    await expect(page.locator('.lives__heart')).toHaveCount(3);
    await expect(page.locator('[data-label="player"]')).toHaveText('Score');
    await expect(page.locator('[data-label="opponent"]')).toHaveText('Sector');

    // The ship is where a paddle would be, and there is no ball and no paddle across the court.
    await page.clock.runFor(3500);
    const surface = hasTouch ? page.locator('.rail') : board(page);
    const box = await surface.boundingBox();
    const steer = (x) => {
      const at = [box.x + box.width * Math.min(0.98, Math.max(0.02, x / GAME_CONFIG.width)), box.y + box.height / 2];
      return hasTouch ? page.touchscreen.tap(...at) : page.mouse.move(...at);
    };
    await steer(150);
    await page.clock.runFor(400);
    expect(Math.abs(await readPlayerX(page) - 150)).toBeLessThan(15);
    expect(await readOpponentX(page)).toBeNull();
    expect(await readBall(page)).toBeNull();

    // Sweep slowly across the court: the ship's fire downs what comes.
    const points = page.locator('[data-score="player"]');

    for (let elapsed = 0; elapsed < 40_000 && Number(await points.textContent()) < 100; elapsed += 250) {
      await steer(250 + 200 * Math.sin(elapsed / 2500));
      await page.clock.runFor(250);
    }

    expect(Number(await points.textContent())).toBeGreaterThanOrEqual(100);
    await expect(status(page)).toHaveText(new RegExp(`^Sector \\d, [A-Za-z ]+: \\d+ points, \\d ships? left$`));

    // Stop steering and wait: the ship goes down in the end.
    const lost = page.getByRole('heading', { name: 'Ship lost' });
    const won = page.getByRole('heading', { name: 'Galaxy saved' });

    for (let elapsed = 0; elapsed < 400_000 && !(await lost.isVisible()) && !(await won.isVisible()); elapsed += 2000) {
      await page.clock.runFor(2000);
    }

    await expect(lost).toBeVisible();
    const final = Number(await page.locator('[data-over-score]').textContent());
    expect(final).toBeGreaterThanOrEqual(100);
    await expect(page.locator('[data-over-wall]')).toHaveText(new RegExp(`^points · sector \\d of ${sectors.length} · `));
    await expect(page.locator('[data-over-best-nova]')).toBeVisible();

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.reload();
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${sectors.length} sectors · Best ${final} points`);
    expect(errors).toEqual([]);
  });

  test('How to play tells of the ship', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'How to play' }).click();
    const help = page.getByRole('dialog', { name: 'How to play' });

    await expect(help.getByText('Your paddle is a starship.')).toBeVisible();
    await expect(help.getByText('Grab power-ups')).toBeHidden();
    await expect(help.getByText('Break every wall.')).toBeHidden();
  });
});

// The Abyss: a hero who walks any way.

test.describe('in the Abyss', () => {
  test.use({ stored: { mode: 'abyss', bestAbyss: 10, jokes: false } });

  test('the hero walks and fights, grows by the cards the player takes, falls, and keeps a record', async ({ page, hasTouch }) => {
    test.setTimeout(180_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Math.random = () => 0.5;
    });
    await freezeTime(page);
    const { floors } = ABYSS_CONFIG.abyss;

    await expect(page.getByRole('button', { name: /Abyss/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(status(page)).toHaveText(`The Abyss: go down ${floors.length} floors, and see who sits at the bottom.`);
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${floors.length} floors · Best 10 points`);
    await expect(page.locator('[data-den-starter]')).toHaveText('Nobody yet');
    await (hasTouch ? playButton(page).tap() : playButton(page).click());
    await expect(page.locator('[data-label="player"]')).toHaveText('Score');
    await expect(page.locator('[data-label="opponent"]')).toHaveText('Floor');
    await page.clock.runFor(3500);
    await expect(status(page)).toHaveText(`Floor 1, ${floors[0].name}: level 1`);
    expect(await readBall(page)).toBeNull();

    // A stick comes up under the finger, or the mouse held down, wherever it is.
    const box = await board(page).boundingBox();
    const middle = [box.x + box.width / 2, box.y + box.height * 0.7];
    const stick = page.locator('[data-flight-stick]');
    await expect(stick).toBeHidden();
    await page.mouse.move(...middle);
    await page.mouse.down();
    await expect(stick).toBeVisible();
    await page.mouse.move(middle[0] + 40, middle[1]);
    await page.clock.runFor(1000);
    await page.mouse.up();
    await expect(stick).toBeHidden();

    // Walk round and round through what the hero brings down, until there is enough to grow by.
    const cards = page.locator('[data-cards]');
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
    const walk = async () => {
      for (let turn = 0; turn < 160 && !(await cards.isVisible()); turn += 1) {
        const key = keys[turn % keys.length];
        await page.keyboard.down(key);
        await page.clock.runFor(500);
        await page.keyboard.up(key);
      }
    };
    await walk();
    await expect(cards).toBeVisible();
    expect(await readBall(page), 'nothing down there is the white of the ball').toBeNull();
    await expect(page.locator('[data-cards-level]')).toHaveText('Level 2');
    await expect(status(page)).toHaveText('Level 2. Choose a card.');
    await expect(cards.locator('[data-card]:visible')).toHaveCount(3);

    // The game waits for the choice, and does not take a thumb that was only steering for one.
    const points = page.locator('[data-score="player"]');
    const first = page.locator('[data-command="card-1"]');
    const before = await points.textContent();
    await (hasTouch ? first.tap() : first.click());
    await expect(cards).toBeVisible();
    await page.clock.runFor(3000);
    await expect(points).toHaveText(before);
    await (hasTouch ? first.tap() : first.click());
    await expect(cards).toBeHidden();
    await walk();
    await expect(page.locator('[data-cards-level]')).toHaveText('Level 3');
    await page.keyboard.press('2');
    await expect(cards).toBeHidden();

    // Stand still, and the crowd has the hero in the end.
    const over = page.getByRole('heading', { name: 'Nap time!' });

    for (let elapsed = 0; elapsed < 240_000 && !(await over.isVisible()); elapsed += 1000) {
      if (await cards.isVisible()) {
        await page.keyboard.press('1');
      }
      await page.clock.runFor(1000);
    }

    await expect(over).toBeVisible();
    const final = Number(await page.locator('[data-over-score]').textContent());
    expect(final).toBeGreaterThan(100);
    await expect(page.locator('[data-over-wall]')).toHaveText(`points · floor 1 of ${floors.length} · ${floors[0].name}`);
    await expect(page.locator('[data-over-best-abyss]')).toBeVisible();
    await expect(page.locator('[data-over-last-word]')).toHaveText(/Still, \d+ went home early thanks to you! After this nap: \+20 health\.$/);

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.reload();
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${floors.length} floors · Best ${final} points`);
    expect(errors).toEqual([]);
  });

  test('How to play tells of the hero', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'How to play' }).click();
    const help = page.getByRole('dialog', { name: 'How to play' });

    await expect(help.getByText('Just walk.')).toBeVisible();
    await expect(help.getByText('Your paddle is a starship.')).toBeHidden();
  });

  test.describe('with a den', () => {
    test.use({ stored: { mode: 'abyss', den: { starter: '', bonds: { gloop: 6, coilback: 1 }, gilded: [], relics: { knuckle: 2, coil: 1 }, worn: [] } } });

    test('the player picks who sets out with them and what they wear, and it is kept', async ({ page, hasTouch }) => {
      await page.goto('/');
      const press = (target) => (hasTouch ? target.tap() : target.click());
      await expect(page.locator('[data-den-count]')).toHaveText('2/8 creatures · 2 relics');
      await press(page.locator('[data-show-den]'));
      const den = page.locator('dialog[data-overlay="den"]');
      await expect(den).toBeVisible();
      const small = await den.getByRole('button').evaluateAll((all) => all.map((button) => button.getBoundingClientRect()).filter(({ width, height }) => width > 0 && (width < 44 || height < 44)).length);
      expect(hasTouch ? small : 0, 'every button is fingertip-sized').toBe(0);

      const gloop = den.getByRole('button', { name: /^Gloop/ });
      const drawn = () => gloop.locator('canvas').evaluate((canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value > 0));
      await expect.poll(drawn, { message: 'its portrait is drawn' }).toBe(true);
      await press(gloop);
      await expect(gloop).toHaveAttribute('aria-pressed', 'true');
      await expect(den.locator('[data-den-note]')).toHaveText(/Tap again to pet it\.$/);
      await press(gloop);
      await expect(den.locator('[data-den-note]')).toHaveText(/^Gloop wobbles with joy/);
      await press(den.getByRole('button', { name: 'Relics' }));
      await press(den.getByRole('button', { name: /Brass Knuckle/ }));
      await expect(den.getByRole('button', { name: /Brass Knuckle/ })).toHaveAttribute('aria-pressed', 'true');
      await press(den.getByRole('button', { name: 'Done' }));
      await expect(den).toBeHidden();

      await page.reload();
      await expect(page.locator('[data-den-starter]')).toHaveText('Gloop');
      await press(page.locator('[data-show-den]'));
      await expect(den.getByRole('button', { name: /^Gloop/ })).toHaveAttribute('aria-pressed', 'true');
    });
  });
});

// Warp: the paddle as a racing craft.

test.describe('in Warp', () => {
  test.use({ stored: { mode: 'warp', bestWarp: 10, jokes: false } });


  test('three steering modes cycle during flight and the choice survives a new visit', async ({ page }) => {
    await freezeTime(page);
    await playButton(page).click();
    await page.clock.runFor(3500);

    const switcher = page.locator('[data-warp-steering-switch]');
    const left = page.locator('[data-warp-steer="left"]');
    const right = page.locator('[data-warp-steer="right"]');
    const stick = page.locator('[data-flight-stick]');

    await expect(switcher).toBeVisible();
    // Regression: the mode switch must live BELOW the track, or beside it where a wide window
    // has the room, not cover the visible craft near the bottom center of the canvas.
    await expect(page.locator('.board [data-warp-steering-switch]')).toHaveCount(0);
    await expect(page.locator('.rail [data-warp-steering-switch]')).toBeVisible();
    const trackBox = await page.locator('.board').boundingBox();
    const selectorBox = await switcher.boundingBox();
    expect(trackBox).not.toBeNull();
    expect(selectorBox).not.toBeNull();
    const below = selectorBox.y - (trackBox.y + trackBox.height);
    const beside = selectorBox.x - (trackBox.x + trackBox.width);
    expect(Math.max(below, beside)).toBeGreaterThanOrEqual(-1);
    await expect(switcher).toContainText('LEFT / RIGHT');
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();

    await switcher.click();
    await expect(switcher).toContainText('FLOATING STICK');
    await expect(left).toBeHidden();
    await expect(right).toBeHidden();

    const rect = await page.locator('[data-game-canvas]').boundingBox();
    const x = rect.x + rect.width * 0.28;
    const y = rect.y + rect.height * 0.78;
    await page.locator('[data-game-canvas]').dispatchEvent('pointerdown', {
      pointerId: 33, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, bubbles: true,
    });
    await expect(stick).toBeVisible();
    await page.locator('[data-game-canvas]').dispatchEvent('pointermove', {
      pointerId: 33, pointerType: 'touch', clientX: x + 52, clientY: y, isPrimary: true, bubbles: true,
    });
    await page.locator('[data-game-canvas]').dispatchEvent('pointerup', {
      pointerId: 33, pointerType: 'touch', clientX: x + 52, clientY: y, isPrimary: true, bubbles: true,
    });
    await expect(stick).toBeHidden();

    await switcher.click();
    await expect(switcher).toContainText('CLASSIC DRAG');
    await expect(left).toBeHidden();
    await expect(page.locator('[data-arena]')).toHaveAttribute('data-warp-steering', 'drag');

    await page.reload();
    await playButton(page).click();
    await expect(page.locator('[data-warp-steering-switch]')).toContainText('CLASSIC DRAG');
  });

  test('Warp story campaign displays a chapter mission and non-blocking radio after launch', async ({ page }) => {
    await freezeTime(page);
    const chapter = page.locator('[data-warp-mission]');
    const radio = page.locator('[data-warp-radio]');
    await expect(chapter).toBeHidden();
    await playButton(page).click();
    await page.clock.runFor(3500);
    await expect(chapter).toBeVisible();
    await expect(chapter).toContainText('THE GHOST SIGNAL');
    await expect(chapter).toContainText('rings dead center');
    await page.clock.runFor(1500);
    await expect(radio).toBeVisible();
    await expect(radio).toContainText('ECHO');
    await expect(radio).toContainText('HORIZON');
    const pointer = await radio.evaluate((element) => element.ownerDocument.defaultView.getComputedStyle(element).pointerEvents);
    expect(pointer).toBe('none', 'radio transmission must never steal touch steering');
    await page.keyboard.press('Escape');
    await expect(chapter).toBeHidden();
    await expect(radio).toBeHidden();
  });

  test('starship bridge shows five side controls with real ready, firing, shielding and warp states', async ({ page }) => {
    await freezeTime(page);
    const panels = page.locator('[data-warp-console]');
    const button = (name) => page.locator('[data-warp-control="' + name + '"]');

    await expect(panels).toHaveCount(2);
    await expect(panels.first()).toBeHidden();
    await playButton(page).click();
    await expect(panels.first()).toBeVisible();
    await expect(panels.last()).toBeVisible();
    await expect(page.locator('[data-warp-control]')).toHaveCount(5);
    await expect(button('shield')).toBeDisabled();

    await page.clock.runFor(3600);
    await expect(button('nitro')).toBeEnabled();
    await expect(button('guns')).toBeEnabled();
    await expect(button('shield')).toBeEnabled();
    await expect(button('warp')).toBeEnabled();

    await button('shield').click();
    await expect(button('shield')).toContainText('ONLINE');
    await expect(button('shield')).toBeDisabled();

    await button('guns').click();
    await expect(button('guns')).toContainText('FIRING');
    await expect(button('guns')).toBeDisabled();

    await button('nitro').click();
    await expect(button('nitro')).toContainText('BURNING');

    await page.keyboard.press('e');
    await expect(button('warp')).toContainText('ACTIVE');
    await expect(button('warp')).toBeDisabled();

    await page.keyboard.press('Escape');
    await expect(panels.first()).toBeHidden();
    await expect(panels.last()).toBeHidden();
    await page.locator('[data-overlay="pause"]').getByRole('button', { name: 'Menu' }).click();
    await expect(panels.first()).toBeHidden();
  });

  test('the craft races where the player steers and scores, and the rumble strips cost the credits', async ({ page, hasTouch }) => {
    test.setTimeout(600_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Math.random = () => 0.5;
    });
    await freezeTime(page);
    const courses = WARP_CONFIG.warp.courses;

    await expect(page.getByRole('button', { name: /Warp/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(status(page)).toHaveText(`Warp: race all ${courses.length} courses of the cup.`);
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${courses.length} races · Best 10 points`);
    await (hasTouch ? playButton(page).tap() : playButton(page).click());
    await expect(page.locator('.lives__heart')).toHaveCount(4);
    await expect(page.locator('[data-label="player"]')).toHaveText('Score');
    await expect(page.locator('[data-label="opponent"]')).toHaveText('Race');

    // The craft is where a paddle would be, and there is no ball and no paddle across the court.
    await page.clock.runFor(3500);
    if (hasTouch) {
      const steering = page.locator('[data-warp-steering-switch]');
      await steering.tap();
      await steering.tap();
      await expect(steering).toContainText('CLASSIC DRAG');
    }
    const surface = board(page);
    const box = await surface.boundingBox();
    // Below the bridge's consoles, which stand over the lane's edges on a phone: a touch there
    // presses their buttons and steers nothing.
    const steer = (x) => {
      const at = [box.x + box.width * Math.min(0.99, Math.max(0.01, x / GAME_CONFIG.width)), box.y + box.height * 0.9];
      return hasTouch ? page.touchscreen.tap(...at) : page.mouse.move(...at);
    };
    await steer(170);
    await page.clock.runFor(400);
    expect(Math.abs(await readPlayerX(page) - 170)).toBeLessThan(15);
    expect(await readOpponentX(page)).toBeNull();
    expect(await readBall(page)).toBeNull();

    // Weave across the lane: rings, near misses and overtakes score.
    const points = page.locator('[data-score="player"]');

    for (let elapsed = 0; elapsed < 30_000 && Number(await points.textContent()) < 100; elapsed += 250) {
      await steer(250 + 120 * Math.sin(elapsed / 1800));
      await page.clock.runFor(250);
    }

    expect(Number(await points.textContent())).toBeGreaterThanOrEqual(100);
    await expect(status(page)).toHaveText(/^Race \d, [A-Za-z ]+: place \d, \d+ points, \d credits? left$/);

    // A pause hides the bridge and the steering, and the race picks up again.
    await page.keyboard.press('Escape');
    await expect(status(page)).toHaveText('Game paused.');
    await expect(page.locator('[data-warp-console]').first()).toBeHidden();
    await page.keyboard.press('Escape');

    // Ride the rumble strips at the lane's edge: too slow to go through, so the credits go.
    await steer(GAME_CONFIG.width);
    await page.clock.runFor(1000);
    expect(await readPlayerX(page)).toBeGreaterThan(GAME_CONFIG.width * 0.85);
    const out = page.getByRole('heading', { name: 'Out of credits' });

    for (let elapsed = 0; elapsed < 900_000 && !(await out.isVisible()); elapsed += 5000) {
      await page.clock.runFor(5000);
    }

    await expect(out).toBeVisible();
    // A race flown again starts from the points the cup had before it, so what stands at the end
    // is what the last attempt scored: the scoreboard's own number, and more than the record of 10.
    const final = Number(await page.locator('[data-over-score]').textContent());
    expect(final).toBe(Number(await points.textContent()));
    expect(final).toBeGreaterThan(10);
    await expect(page.locator('[data-over-wall]')).toHaveText(new RegExp(`^points · race \\d of ${courses.length} · `));
    await expect(page.locator('[data-over-best-warp]')).toBeVisible();
    // Lost or won, the cup pays out tickets for the hangar; the story's ending is for a cup won.
    await expect(page.locator('[data-over-tickets]')).toHaveText(/^\+\d+ tickets for the hangar$/);
    await expect(page.locator('[data-warp-ending]')).toBeHidden();
    const paid = Number((await page.locator('[data-over-tickets]').textContent()).match(/\d+/)[0]);
    expect(paid).toBeGreaterThanOrEqual(Math.floor(final / 25));

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.reload();
    await expect(page.locator('[data-menu-meta]').first()).toHaveText(`${courses.length} races · Best ${final} points`);
    await expect(page.getByRole('button', { name: /Hangar/ })).toContainText(`${paid} tickets`);
    expect(errors).toEqual([]);
  });

  test('a bridge control answers a second finger while the first holds a steering button', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'two fingers need a touch screen');
    // The steering buttons are what a touch screen starts with.
    await freezeTime(page);
    await playButton(page).tap();
    await page.clock.runFor(3600);

    const cdp = await page.context().newCDPSession(page);
    const centre = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const right = await centre('[data-warp-steer="right"]');
    const shield = await centre('[data-warp-control="shield"]');
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point, id) => ({ ...point, id: point.id ?? id })) });
    const before = await readPlayerX(page);

    // The thumb holds RIGHT; the other thumb taps SHIELD and lifts, RIGHT still held.
    await touch('touchStart', [{ ...right, id: 1 }]);
    await page.clock.runFor(300);
    await touch('touchStart', [{ ...right, id: 1 }, { ...shield, id: 2 }]);
    await touch('touchMove', [{ ...right, id: 1 }]);
    await page.clock.runFor(100);
    await expect(page.locator('[data-warp-control="shield"]')).toContainText('ONLINE');
    await page.clock.runFor(300);
    await touch('touchEnd', []);
    expect(await readPlayerX(page)).toBeGreaterThan(before + 60);
  });

  test('on a small phone, upright or sideways, no control covers another or the lane', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'the touch layout');
    const overlaps = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1
      && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;

    for (const size of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
      await page.setViewportSize(size);
      await freezeTime(page);
      await playButton(page).tap();
      await page.clock.runFor(3600);

      const controls = await page.locator('[data-warp-control], [data-warp-steer], [data-warp-steering-switch]').evaluateAll((elements) => elements
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => { const box = element.getBoundingClientRect(); return { name: element.getAttribute('aria-label'), x: box.x, y: box.y, width: box.width, height: box.height }; }));
      const lane = await board(page).boundingBox();
      // The lane runs up the middle third of the board, from the horizon to the craft.
      const middle = { x: lane.x + lane.width / 3, y: lane.y + lane.height * 0.34, width: lane.width / 3, height: lane.height * 0.66 };

      expect(controls.length, JSON.stringify(size)).toBe(8);

      for (const [index, control] of controls.entries()) {
        expect(control.width >= 43.5 && control.height >= 43.5, `${control.name} is large enough at ${size.width}x${size.height}`).toBe(true);
        expect(overlaps(control, middle), `${control.name} clear of the lane at ${size.width}x${size.height}`).toBe(false);

        for (const other of controls.slice(index + 1)) {
          expect(overlaps(control, other), `${control.name} / ${other.name} at ${size.width}x${size.height}`).toBe(false);
        }
      }
    }
  });

  test.describe('with the original five fragments recovered', () => {
    test.use({ stored: { mode: 'warp', signal: 0b11111, jokes: false } });

    test('the Signal Log keeps the story between cups, and its decal is waiting in the hangar', async ({ page, hasTouch }) => {
      await page.goto('/');
      const press = (locator) => (hasTouch ? locator.tap() : locator.click());
      const card = page.getByRole('button', { name: /Signal Log/ });
      const log = page.getByRole('dialog', { name: 'The Last Signal' });

      await expect(card).toContainText('5/8');
      await press(card);
      await expect(log).toBeVisible();
      await expect(log.locator('[data-signal-summary]')).toHaveText('5 of 8 fragments recovered');
      await expect(log.locator('li')).toHaveCount(8);
      await expect(log.locator('li').first()).toContainText('This is HORIZON.');
      await expect(log.locator('[data-signal-reward]')).toContainText('Signal decal');
      await press(log.getByRole('button', { name: 'Close' }));
      await expect(log).toBeHidden();

      await press(page.getByRole('button', { name: /Hangar/ }));
      const hangar = page.getByRole('dialog', { name: 'Hangar' });
      await press(hangar.getByRole('button', { name: 'Paint', exact: true }));
      await expect(hangar.locator('[data-hangar-decal="signal"]')).toBeEnabled();
      await press(hangar.locator('[data-hangar-decal="signal"]'));
      await expect(hangar.locator('[data-hangar-decal="signal"]')).toHaveAttribute('aria-pressed', 'true');
    });
  });

  test.describe('with tickets to spend', () => {
    test.use({ stored: { mode: 'warp', tickets: 9000, jokes: false } });

    test('the hangar sells, tunes and paints a craft, and the cup is flown in it', async ({ page, hasTouch }) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await freezeTime(page);
      const press = (locator) => (hasTouch ? locator.tap() : locator.click());
      const card = page.getByRole('button', { name: /Hangar/ });
      const hangar = page.getByRole('dialog', { name: 'Hangar' });

      await expect(card).toContainText('Kestrel');
      await expect(card).toContainText('9000 tickets');
      await press(card);
      await expect(hangar).toBeVisible();
      await expect(hangar.locator('[data-hangar-name]')).toHaveText('Kestrel');
      await expect(hangar.locator('[data-hangar-tag]')).toHaveText('Flying');
      await expect(hangar.getByRole('button', { name: /^Tune engine to level 1 of 3 for 500 tickets$/ })).toBeEnabled();

      // On to a dear craft: not owned, so it shows its price, and nothing of it can be tuned.
      for (let step = 0; step < 6; step += 1) {
        await press(hangar.getByRole('button', { name: 'Next craft' }));
      }

      await expect(hangar.locator('[data-hangar-name]')).toHaveText('Halo');
      await expect(hangar.locator('[data-hangar-tag]')).toHaveText('8000 tickets');
      await expect(hangar.locator('[data-hangar-tune="nitro"]')).toBeHidden();
      await press(hangar.getByRole('button', { name: 'Buy · 8000' }));
      await expect(hangar.locator('[data-hangar-tag]')).toHaveText('Flying');
      await expect(hangar.locator('[data-hangar-wallet]')).toHaveText('1000');

      // Tune it, paint it the color of a paddle's core's own neon, and light it.
      await press(hangar.locator('[data-hangar-tune="nitro"]'));
      await expect(hangar.locator('[data-hangar-wallet]')).toHaveText('500');
      await expect(hangar.getByRole('img', { name: 'Nitro 6 of 8' })).toBeVisible();
      await expect(hangar.locator('[data-hangar-tune="nitro"]')).toBeDisabled();
      await press(hangar.getByRole('button', { name: 'Paint', exact: true }));
      await press(hangar.getByRole('group', { name: 'Paint' }).getByRole('button', { name: 'Cyan' }));
      await press(hangar.getByRole('button', { name: 'Flames' }));
      await expect(hangar.getByRole('button', { name: 'Flames' })).toHaveAttribute('aria-pressed', 'true');
      await press(hangar.getByRole('button', { name: 'Glow', exact: true }));
      await press(hangar.locator('[data-hangar-glow="amber"]'));
      await expect(hangar.locator('[data-hangar-glow="amber"]')).toHaveAttribute('aria-pressed', 'true');
      await press(hangar.getByRole('button', { name: 'Done' }));
      await expect(hangar).toBeHidden();
      await expect(card).toContainText('Halo');
      await expect(card).toContainText('500 tickets');

      // It is all kept.
      await page.reload();
      await expect(card).toContainText('Halo');
      await expect(card).toContainText('500 tickets');

      // The cup is flown in it: whatever the craft and its paint, it is found where a paddle would be.
      await press(playButton(page));
      await page.clock.runFor(3500);
      // New touch default is two direction buttons. This particular legacy
      // test verifies classic absolute dragging, so select that mode first.
      if (hasTouch) {
        const steering = page.locator('[data-warp-steering-switch]');
        await steering.tap();
        await steering.tap();
        await expect(steering).toContainText('CLASSIC DRAG');
      }
      const surface = board(page);
      const box = await surface.boundingBox();
      const at = [box.x + box.width * (170 / GAME_CONFIG.width), box.y + box.height / 2];
      await (hasTouch ? page.touchscreen.tap(...at) : page.mouse.move(...at));
      await page.clock.runFor(400);
      expect(Math.abs(await readPlayerX(page) - 170)).toBeLessThan(15);
      expect(await readBall(page)).toBeNull();
      expect(errors).toEqual([]);
    });
  });

  test('How to play tells of the race', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'How to play' }).click();
    const help = page.getByRole('dialog', { name: 'How to play' });

    await expect(help.getByText('Your paddle is a racing craft.')).toBeVisible();
    await expect(help.getByText('Fight for your place.')).toBeVisible();
    await expect(help.getByText('Grab power-ups')).toBeHidden();
    await expect(help.getByText('Your paddle is a starship.')).toBeHidden();
    // There is no ball to curve.
    await expect(help.getByText('sideways as the ball lands')).toBeHidden();
  });
});
