import { expect, test } from '@playwright/test';

const street = (page) => page.locator('[data-drive]');
const news = (page) => page.locator('[data-news]');
/** For a stage to load, build and draw without a graphics card. */
const SLOWLY = { timeout: 15_000 };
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

// One stage to a test: each builds a whole street, which takes seconds where the processor does the drawing.
for (const stage of [1, 2, 3, 4, 5, 6]) {
  test(`its digit brings up stage ${stage}, and a reload keeps it`, async ({ page }) => {
    const errors = listen(page);
    await page.goto('/drive/');
    await page.keyboard.press(`Digit${stage}`);
    await expect(street(page)).toHaveAttribute('data-stage', String(stage), SLOWLY);
    await expect(news(page)).toContainText(`Stage ${stage}`);

    await page.reload();
    await expect(street(page)).toHaveAttribute('data-stage', String(stage), SLOWLY);
    await expect(page.getByRole('button', { name: `Stage ${stage}` })).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });
}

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
  await page.route('**/drive/materials.js', async (route) => {
    const body = await (await route.fetch()).text();
    await route.fulfill({
      contentType: 'text/javascript',
      body: body
        .replace("import { Color,", "import { ShaderMaterial, Color,")
        .replace('  1: later(', "  2: () => ({ ...plain(), road: new ShaderMaterial({ fragmentShader: 'void main() { nonsense }' }) }),\n  1: later("),
    });
  });
  await page.goto('/drive/');
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  await page.keyboard.press('Digit2');
  await expect(news(page)).toContainText('Stage 2 failed');
  await expect(street(page)).toHaveAttribute('data-stage', '0');
  await page.keyboard.press('KeyA');
  await expect(street(page)).toHaveAttribute('data-lane', '1');
});
