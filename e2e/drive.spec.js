import { expect, test } from '@playwright/test';

const street = (page) => page.locator('[data-drive]');
const news = (page) => page.locator('[data-news]');
/** For a stage to load, build and draw without a graphics card. */
const SLOWLY = { timeout: 60_000 };
const speed = async (page) => Number(await page.locator('[data-speed]').textContent());

/** Errors the page throws or logs, which none of these tests should cause unless it says so. */
function listen(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}

test('the arcade\'s menu leads to the street, and the street back', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('ping-pong-lab:preferences', '{"tutorialSeen":true}'));
  await page.goto('/');
  await page.getByRole('link', { name: 'Street' }).click();
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  await page.getByRole('link', { name: 'Back to the arcade' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('it drives by keys and by finger', async ({ page, hasTouch }) => {
  const errors = listen(page);
  await page.goto('/drive/');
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

// One stage to a test: each builds a whole street, which takes seconds where the processor does the drawing,
// and from stage 2 on many of them.
for (const stage of [1, 2, 3, 4, 5, 6]) {
  test(`its digit brings up stage ${stage}`, async ({ page }) => {
    test.slow(stage > 1);
    const errors = listen(page);
    await page.goto('/drive/');
    await page.keyboard.press(`Digit${stage}`);
    await expect(street(page)).toHaveAttribute('data-stage', String(stage), SLOWLY);
    await expect(news(page)).toContainText(`Stage ${stage}`);
    await expect(page.locator('[data-cost]')).toHaveText(/^\d+ draw calls/, SLOWLY);
    expect(errors).toEqual([]);
  });
}

test('a reload keeps the stage', async ({ page }) => {
  const errors = listen(page);
  await page.goto('/drive/');
  await page.getByRole('button', { name: 'Stage 1' }).click();
  await expect(street(page)).toHaveAttribute('data-stage', '1', SLOWLY);
  await page.reload();
  await expect(street(page)).toHaveAttribute('data-stage', '1', SLOWLY);
  await expect(page.getByRole('button', { name: 'Stage 1' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('stage 2 needs nothing from the network but the game itself', async ({ page, baseURL }) => {
  test.slow();
  const errors = listen(page);
  const asked = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto('/drive/?stage=2');
  await expect(street(page)).toHaveAttribute('data-stage', '2', SLOWLY);
  await expect(page.locator('[data-cost]')).toHaveText(/^[56]\d draw calls · 2\d\dk triangles$/, SLOWLY);
  expect(asked.filter((url) => url.endsWith('.jpg'))).toHaveLength(12);
  expect(asked.filter((url) => !url.startsWith(`${baseURL}/`) && !url.startsWith('blob:') && !url.startsWith('data:'))).toEqual([]);
  expect(errors).toEqual([]);
});

test('stage 3 mirrors the street, in about a hundred draw calls', async ({ page }) => {
  test.slow();
  const errors = listen(page);
  await page.goto('/drive/?stage=3');
  await expect(street(page)).toHaveAttribute('data-stage', '3', SLOWLY);
  await expect(page.locator('[data-cost]')).toHaveText(/^(9|10|11)\d draw calls/, SLOWLY);
  expect(errors).toEqual([]);
});

test('a texture that does not load falls back to stage 0', async ({ page }) => {
  await page.route('**/textures/brick-relief.jpg', (route) => route.abort());
  await page.goto('/drive/');
  await page.keyboard.press('Digit2');
  await expect(news(page)).toContainText('Stage 2 failed', SLOWLY);
  await expect(street(page)).toHaveAttribute('data-stage', '0');
});

test('the buttons change the stage too, back to stage 0 as well', async ({ page }) => {
  const errors = listen(page);
  await page.goto('/drive/');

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
  await expect(page.locator('[data-cost]')).toHaveText(/^[23]\d draw calls · 1\d\dk triangles$/);
  expect(errors).toEqual([]);
});

test('a stage whose file is broken falls back to stage 0', async ({ page }) => {
  await page.route('**/drive/city.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export const city = {{{' }));
  await page.goto('/drive/');
  await page.keyboard.press('Digit1');
  await expect(news(page)).toContainText('Stage 1 failed');
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  await page.keyboard.press('KeyA');
  await expect(street(page)).toHaveAttribute('data-lane', '1');
});

test('a stage with a broken shader falls back to stage 0, and the drive goes on', async ({ page }) => {
  test.slow();
  await page.route('**/drive/surface.js', async (route) => {
    const body = await (await route.fetch()).text();
    await route.fulfill({ contentType: 'text/javascript', body: body.replace('void make(vec3 paint) {', 'void make(vec3 paint) { nonsense') });
  });
  await page.goto('/drive/');
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  await page.keyboard.press('Digit2');
  await expect(news(page)).toContainText('Stage 2 failed', SLOWLY);
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  await page.keyboard.press('KeyA');
  await expect(street(page)).toHaveAttribute('data-lane', '1');
});
