import { expect, test } from '@playwright/test';

const street = (page) => page.locator('[data-drive]');
const news = (page) => page.locator('[data-news]');
/** For a stage to load, build and draw without a graphics card. */
const SLOWLY = { timeout: 60_000 };
/** Out of the menu, into the run without an end. */
const endless = (page) => page.getByRole('dialog', { name: 'Street' }).getByRole('button', { name: /^Endless run/ }).click();
const speed = async (page) => Number(await page.locator('[data-speed]').textContent());

/** Errors the page throws or logs, which none of these tests should cause unless it says so. */
function listen(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}

test('the arcade\'s menu leads to the street, and the street back', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.getItem('ping-pong-lab:preferences') ?? window.localStorage.setItem('ping-pong-lab:preferences', '{"tutorialSeen":true}'));
  await page.addInitScript(() => window.localStorage.setItem('paddle-noir:street-best', '4200'));
  await page.goto('/');
  const card = page.getByRole('button', { name: /^Street/ });
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await card.click();
  // Chosen like any other game: it tells about itself, and waits for Play.
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-menu-meta]')).toHaveText('6 chapters · Best 4200 points');
  await expect(page.getByText('One night, six deliveries')).toHaveCount(2);
  await expect(play).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await play.click();
  await expect(street(page)).toBeVisible();
  await page.getByRole('link', { name: 'Back to the arcade' }).click();
  await expect(play).toBeVisible();
  await expect(card, 'and it is still the one chosen').toHaveAttribute('aria-pressed', 'true');
  // Space starts it too.
  await page.keyboard.press('Space');
  await expect(street(page)).toBeVisible();
});

test('it drives by keys and by finger', async ({ page, hasTouch }) => {
  const errors = listen(page);
  await page.goto('/drive/?stage=0');
  await endless(page);
  await expect(street(page)).toHaveAttribute('data-lane', '2');
  await page.keyboard.press('KeyA');
  await expect(street(page)).toHaveAttribute('data-lane', '1');
  await page.keyboard.press('ArrowRight');
  await expect(street(page)).toHaveAttribute('data-lane', '2');

  const { width, height } = page.viewportSize();
  const tap = (x) => (hasTouch ? page.touchscreen.tap(x, height * 0.6) : page.mouse.click(x, height * 0.6));
  await tap(width * 0.2);
  await expect(street(page)).toHaveAttribute('data-lane', '1');
  await tap(width * 0.8);
  await expect(street(page)).toHaveAttribute('data-lane', '2');

  await page.keyboard.down('ArrowDown');
  await expect.poll(() => speed(page), { timeout: 15_000 }).toBe(0);
  await page.keyboard.up('ArrowDown');
  await expect.poll(() => speed(page), { timeout: 15_000 }).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});

test('a run lasts as long as its clock, tells how it went, and the next is a press away', async ({ page }) => {
  test.slow();
  const errors = listen(page);
  await page.clock.install();
  await page.goto('/drive/?stage=0');
  await endless(page);
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  /** The street takes at most a tenth of a second at a time, however long it has been. */
  const pass = async (seconds) => {
    for (let tenth = 0; tenth < seconds * 10; tenth += 1) {
      await page.clock.fastForward(100);
    }
  };
  const run = page.locator('[data-run]');
  const result = page.locator('[data-result]');
  await pass(1);
  await expect(run).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-clock]')).toHaveText('38');

  await page.keyboard.press('Space');
  await pass(0.5);
  await expect(run).toHaveAttribute('data-state', 'on');
  await expect(page.locator('[data-nitro]')).toHaveAttribute('data-burns', '');
  await expect(result).toBeHidden();
  // Standing still it comes to no gate, so the time it has is all it gets.
  await page.keyboard.down('ArrowDown');
  await pass(39);
  await page.keyboard.up('ArrowDown');
  await expect(result).toBeVisible();
  await expect(result.getByText('Checkpoints')).toBeVisible();
  await expect(result.getByRole('button', { name: 'Drive again' })).toBeFocused();

  await result.getByRole('button', { name: 'Just cruise' }).click();
  await pass(0.3);
  await expect(result).toBeHidden();
  await expect(page.getByRole('button', { name: 'Start a run' })).toBeVisible();
  await expect(page.locator('[data-nitro]')).toBeHidden();
  await expect(page.locator('[data-points]')).toBeHidden();
  await page.keyboard.press('Enter');
  await pass(0.3);
  await expect(run).toHaveAttribute('data-state', 'on');
  expect(errors).toEqual([]);
});

test('the story goes from the menu to a chapter, and from one that went wrong to another try', async ({ page }) => {
  test.slow();
  const errors = listen(page);
  await page.clock.install();
  await page.goto('/drive/?stage=0');
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  const pass = async (seconds) => {
    for (let tenth = 0; tenth < seconds * 10; tenth += 1) {
      await page.clock.fastForward(100);
    }
  };
  const run = page.locator('[data-run]');
  const menu = page.getByRole('dialog', { name: 'Street' });
  await expect(menu.getByRole('button', { name: 'Start the story' })).toBeFocused();
  await expect(menu.getByRole('button', { name: 'Chapter 2, locked' })).toBeDisabled();
  await page.keyboard.press('Enter');
  const brief = page.getByRole('dialog', { name: 'Extra cheese' });
  await expect(brief).toContainText('One pizza for old Gus');
  await brief.getByRole('button', { name: 'Drive' }).click();
  await pass(0.5);
  await expect(brief).toBeHidden();
  await expect(run).toHaveAttribute('data-state', 'on');
  await expect(page.locator('[data-dare]')).toHaveText('Gate 1/3');
  await page.keyboard.down('ArrowDown');
  await pass(41);
  await page.keyboard.up('ArrowDown');
  const lost = page.getByRole('dialog', { name: 'Out of time' });
  await expect(lost).toContainText('frisbee');
  await lost.getByRole('button', { name: 'Try again' }).click();
  await pass(0.3);
  await expect(run).toHaveAttribute('data-state', 'on');
  await expect(page.locator('[data-clock]')).toHaveText('45');
  expect(errors).toEqual([]);
});

test('stars and the color they opened are there after a reload, and the menu fits the screen', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('paddle-noir:street-story', JSON.stringify({ stars: [[true, true, false], [true, false, false]], livery: 0 })));
  await page.goto('/drive/?stage=0');
  const menu = page.getByRole('dialog', { name: 'Street' });
  await expect(menu.getByRole('button', { name: 'Chapter 1: Extra cheese, 2 of 3 stars' })).toBeEnabled();
  const gold = menu.getByRole('button', { name: 'Token gold' });
  await gold.click();
  await expect(gold).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByRole('button', { name: 'Joystick blue, takes 6 stars' })).toBeDisabled();
  expect(await page.evaluate(() => JSON.parse(window.localStorage.getItem('paddle-noir:street-story')).livery)).toBe(1);

  await menu.getByRole('button', { name: 'Continue the story' }).click();
  await expect(page.getByRole('dialog', { name: 'No parking' })).toBeVisible();
  const [box, { width, height }] = [await page.locator('[data-scene]').boundingBox(), page.viewportSize()];
  expect(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height).toBe(true);
});

test('one finger does it all: the throttle holds itself, up is the nitro, down is the brake', async ({ page }) => {
  await page.goto('/drive/?stage=0');
  await endless(page);
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  const { width, height } = page.viewportSize();
  // A thumb that rests on the left changes the lane, and swipes up from there.
  await page.mouse.move(width * 0.4, height * 0.6);
  await page.mouse.down();
  await expect(street(page)).toHaveAttribute('data-lane', '1');
  await page.mouse.move(width * 0.4, height * 0.6 - 90, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('[data-nitro]')).toHaveAttribute('data-burns', '');
  await expect.poll(() => speed(page), { timeout: 15_000 }).toBeGreaterThan(110);
  await page.mouse.move(width * 0.4, height * 0.6);
  await page.mouse.down();
  await page.mouse.move(width * 0.4, height * 0.6 + 120, { steps: 4 });
  await expect.poll(() => speed(page), { timeout: 15_000 }).toBeLessThan(20);
  await page.mouse.up();
  await expect.poll(() => speed(page), { timeout: 15_000 }).toBeGreaterThan(60);
});

test('a finger held on the road is the throttle, and nothing written over it is under another', async ({ page }) => {
  await page.goto('/drive/?stage=0');
  await endless(page);
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  const { width, height } = page.viewportSize();
  await page.mouse.move(width * 0.4, height * 0.6);
  await page.mouse.down();
  await expect.poll(() => speed(page), { timeout: 15_000 }).toBeGreaterThan(100);
  await page.mouse.up();

  // What a picture is made of is no business of a run.
  await expect(page.locator('.stages')).toBeHidden();
  await expect(page.locator('[data-cost]')).toBeHidden();
  const boxes = await Promise.all(['.back', '.run', '.tunes', '.nitro', '.dials', '.news'].map((name) => page.locator(name).first().boundingBox()));
  const apart = (one, other) => one.x + one.width <= other.x + 0.5 || other.x + other.width <= one.x + 0.5 || one.y + one.height <= other.y + 0.5 || other.y + other.height <= one.y + 0.5;
  boxes.forEach((box, at) => boxes.slice(at + 1).forEach((other, next) => expect(apart(box, other), `${at} and ${at + 1 + next}`).toBe(true)));
  expect(Math.min(boxes[3].width, boxes[3].height)).toBeGreaterThanOrEqual(44);
});

test('whoever holds the way a bend goes drifts through it, by key and by finger', async ({ page }) => {
  const errors = listen(page);
  // The street begins shortly before its first bend, which goes to the right.
  await page.route('**/drive/main.js', async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: `${await answer.text()}\nwindow.toBend = () => { drive.cars = []; drive.items = []; drive.distance = 150; };` });
  });
  await page.goto('/drive/?stage=0');
  await endless(page);
  await page.keyboard.press('KeyG');
  const slide = page.locator('[data-slide]');

  await page.evaluate(() => window.toBend());
  await page.keyboard.down('ArrowRight');
  await expect(slide).toHaveAttribute('data-on', '');
  await expect(slide).toHaveAttribute('data-tier', '1');
  await page.keyboard.up('ArrowRight');
  await expect(slide).not.toHaveAttribute('data-on', /.*/);
  await expect(page.locator('[data-cheer]')).toHaveText(/drift!/i);

  const { width, height } = page.viewportSize();
  await page.evaluate(() => window.toBend());
  await page.mouse.move(width * 0.5, height * 0.6);
  await page.mouse.down();
  await page.mouse.move(width * 0.5 + 40, height * 0.6, { steps: 3 });
  await expect(slide).toHaveAttribute('data-tier', '2');
  await page.mouse.up();
  await expect(slide).not.toHaveAttribute('data-on', /.*/);
  expect(errors).toEqual([]);
});

test('a reload keeps the stage', async ({ page }) => {
  const errors = listen(page);
  await page.goto('/drive/?stage=0');
  await page.getByRole('button', { name: 'Stage 1' }).click();
  await expect(street(page)).toHaveAttribute('data-stage', '1', SLOWLY);
  await page.reload();
  await expect(street(page)).toHaveAttribute('data-stage', '1', SLOWLY);
  await expect(page.getByRole('button', { name: 'Stage 1' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('the buttons change the stage too, back to stage 0 as well', async ({ page }) => {
  const errors = listen(page);
  await page.goto('/drive/?stage=0');

  for (const stage of [1, 0]) {
    await page.getByRole('button', { name: `Stage ${stage}` }).click();
    await expect(street(page)).toHaveAttribute('data-stage', String(stage), SLOWLY);
    await expect(news(page)).toContainText(`Stage ${stage}`);
  }

  expect(errors).toEqual([]);
});

test('stage 1 is a whole city in a few dozen draw calls', async ({ page }) => {
  const errors = listen(page);
  await page.goto('/drive/?stage=1');
  await expect(street(page)).toHaveAttribute('data-stage', '1', SLOWLY);
  await expect(page.locator('[data-cost]')).toHaveText(/^[23]\d draw calls · [12]\d\dk triangles$/);
  expect(errors).toEqual([]);
});

test('sound and music are heard after the first touch, and stay off once they are off', async ({ page }) => {
  const errors = listen(page);
  await page.addInitScript(() => {
    const { AudioContext } = window;
    window.AudioContext = class extends AudioContext {
      constructor(...given) {
        super(...given);
        window.heard = this.createAnalyser();
      }

      createDynamicsCompressor() {
        const limiter = super.createDynamicsCompressor();
        limiter.connect(window.heard);
        return limiter;
      }
    };
  });
  await page.goto('/drive/?stage=0');
  await endless(page);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const loud = () => page.evaluate(() => {
    const samples = new Float32Array(2048);
    window.heard?.getFloatTimeDomainData(samples);
    return Math.max(...samples.map(Math.abs));
  });
  await page.keyboard.press('KeyA');
  await expect.poll(loud, SLOWLY).toBeGreaterThan(0.02);

  await button('Next song').click();
  await expect(news(page)).toContainText('♪');
  await button('Music').click();
  await expect(button('Music')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('KeyQ');
  await expect(button('Sound effects')).toHaveAttribute('aria-pressed', 'false');
  await expect(news(page)).toContainText('Sound effects off');
  await expect.poll(loud, SLOWLY).toBeLessThan(0.002);

  await page.reload();
  await expect(button('Music')).toHaveAttribute('aria-pressed', 'false');
  await expect(button('Sound effects')).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('without its sound the drive goes on', async ({ page }) => {
  await page.route('**/drive/band.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export const Band = {{{' }));
  await page.goto('/drive/?stage=0');
  await endless(page);
  await expect(page.locator('[data-tunes]')).toBeHidden();
  await page.keyboard.press('KeyA');
  await expect(street(page)).toHaveAttribute('data-lane', '1');
});

test('a stage whose file is broken falls back to stage 0', async ({ page }) => {
  await page.route('**/drive/city.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export const city = {{{' }));
  await page.goto('/drive/?stage=0');
  await endless(page);
  await page.keyboard.press('Digit1');
  await expect(news(page)).toContainText('Stage 1 failed');
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  await page.keyboard.press('KeyA');
  await expect(street(page)).toHaveAttribute('data-lane', '1');
});

// Here the processor does the drawing, and from stage 2 on that takes it seconds to a frame. What these
// tests ask does not depend on the size of the picture, so it is a small one.
test.describe('the stages that take long to draw', () => {
  test.use({ viewport: { width: 360, height: 240 }, deviceScaleFactor: 1 });
  test.slow();

  // One stage to a test, each with the draw calls it may take.
  const calls = { 1: '[23]\\d', 2: '[56]\\d', 3: '([789]|1[01])\\d', 4: '([89]|1[012])\\d', 5: '(9|1[012])\\d', 6: '(9|1[012])\\d' };

  for (const [stage, few] of Object.entries(calls)) {
    test(`its digit brings up stage ${stage}`, async ({ page }) => {
      const errors = listen(page);
      await page.goto('/drive/?stage=0');
      await page.keyboard.press(`Digit${stage}`);
      await expect(street(page)).toHaveAttribute('data-stage', stage, SLOWLY);
      await expect(news(page)).toContainText(`Stage ${stage}`);
      await expect(page.locator('[data-cost]')).toHaveText(new RegExp(`^${few} draw calls`), SLOWLY);
      expect(errors).toEqual([]);
    });
  }

  test('the street opens with its best stage when none is asked for', async ({ page }) => {
    const errors = listen(page);
    // Held back, so that what is shown meanwhile can be seen.
    let go;
    const held = new Promise((resolve) => { go = resolve; });
    await page.route('**/drive/film.js', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/drive/index.html');
    await expect(news(page)).toContainText('Loading');
    await expect(street(page)).toHaveAttribute('data-veiled');
    go();
    await expect(street(page)).toHaveAttribute('data-stage', '6', SLOWLY);
    await expect(street(page)).not.toHaveAttribute('data-veiled', /.*/, SLOWLY);
    expect(errors).toEqual([]);
  });

  test('where the best stage fails, the next best opens in its place', async ({ page }) => {
    await page.route('**/drive/film.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export const film = {{{' }));
    await page.goto('/drive/');
    await expect(street(page)).toHaveAttribute('data-stage', '3', SLOWLY);
    await expect(street(page)).not.toHaveAttribute('data-veiled', /.*/, SLOWLY);
  });

  test('the table of times opens with T and closes with a tap on the draw calls', async ({ page }) => {
    const errors = listen(page);
    await page.goto('/drive/?stage=0');
    // Out of the menu while a frame still takes no time.
    await endless(page);
    await page.keyboard.press('Digit6');
    await expect(street(page)).toHaveAttribute('data-stage', '6', SLOWLY);
    const table = page.getByRole('table');
    await expect(table).toBeHidden();
    await page.keyboard.press('KeyT');

    // All at once, and the tap where a frame takes no time: each question waits for frames to be drawn.
    const passes = ['Shadows', 'Road mirror', 'Car reflections', 'Street', 'Bloom', 'Light in the air', 'Film', 'All passes'];
    await expect.poll(async () => {
      const shown = await table.getByRole('rowheader').allInnerTexts();
      return passes.filter((pass) => !shown.includes(pass));
    }, SLOWLY).toEqual([]);
    await expect(table).toContainText(/Frame [\d.]+ ms · resolution \d+%/, SLOWLY);
    await page.keyboard.press('Digit0');
    await expect(street(page)).toHaveAttribute('data-stage', '0', SLOWLY);
    await expect(table, 'it stays open from stage to stage').toBeVisible();
    await page.locator('[data-cost]').click();
    await expect(table).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('stage 2 needs nothing from the network but the game itself', async ({ page, baseURL }) => {
    const errors = listen(page);
    const asked = [];
    page.on('request', (request) => asked.push(request.url()));
    await page.goto('/drive/?stage=2');
    await expect(street(page)).toHaveAttribute('data-stage', '2', SLOWLY);
    await expect(page.locator('[data-cost]')).toHaveText(/^[56]\d draw calls · [34]\d\dk triangles$/, SLOWLY);
    expect(asked.filter((url) => url.endsWith('.jpg'))).toHaveLength(12);
    expect(asked.filter((url) => !url.startsWith(`${baseURL}/`) && !url.startsWith('blob:') && !url.startsWith('data:'))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a texture that does not load falls back to stage 0', async ({ page }) => {
    await page.route('**/textures/brick-relief.jpg', (route) => route.abort());
    await page.goto('/drive/?stage=0');
    await page.keyboard.press('Digit2');
    await expect(news(page)).toContainText('Stage 2 failed', SLOWLY);
    await expect(street(page)).toHaveAttribute('data-stage', '0');
  });

  test('a stage with a broken shader falls back to stage 0, and the drive goes on', async ({ page }) => {
    await page.route('**/drive/surface.js', async (route) => {
      const body = await (await route.fetch()).text();
      await route.fulfill({ contentType: 'text/javascript', body: body.replace('void make(vec3 paint) {', 'void make(vec3 paint) { nonsense') });
    });
    await page.goto('/drive/?stage=0');
    await endless(page);
    await expect(street(page)).toHaveAttribute('data-stage', '0');
    await page.keyboard.press('Digit2');
    await expect(news(page)).toContainText('Stage 2 failed', SLOWLY);
    await expect(street(page)).toHaveAttribute('data-stage', '0');
    await page.keyboard.press('KeyA');
    await expect(street(page)).toHaveAttribute('data-lane', '1');
  });
});
