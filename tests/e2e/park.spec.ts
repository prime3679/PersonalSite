import { test, expect, type Page } from '@playwright/test';

// the lawn on the homepage. it is drawn with webgl2, which a test machine may
// not have, so the live tests skip there; the still is tested everywhere.

test.use({ viewport: { width: 1280, height: 800 } });

const park = (page: Page) => page.locator('[data-park]');

async function live(page: Page) {
  await page.goto('/');
  await expect(park(page)).not.toHaveAttribute('data-park', 'wait', { timeout: 20_000 });
  test.skip((await park(page).getAttribute('data-park')) !== 'live', 'no webgl2 on this machine');
}

test.describe('the lawn, live', () => {
  // one pass of the year takes a while on a software renderer
  test.slow();
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('holds still at six months when motion is reduced, and the slider still moves the year', async ({ page }) => {
    await live(page);
    const slider = page.getByRole('slider', { name: 'time since launch' });
    await expect(slider).toHaveAttribute('aria-valuetext', 'six months');
    await expect(page.getByRole('button', { name: 'play', exact: true })).toBeVisible();

    await slider.focus();
    await page.keyboard.press('Home');
    await expect(slider).toHaveAttribute('aria-valuetext', 'launch');
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuetext', 'week 1');
    await expect(page.locator('.park__week')).toHaveText('week 1');
  });

  test('trees can be planted up to a limit and cleared, and focus is never lost', async ({ page }) => {
    await live(page);
    const plant = page.getByRole('button', { name: 'plant a tree' });
    const clear = page.getByRole('button', { name: 'clear', exact: true });
    await expect(clear).toBeHidden();
    for (let i = 0; i < 5; i += 1) await plant.click();
    await expect(plant).toBeDisabled();
    await clear.press('Enter');
    await expect(clear).toBeHidden();
    await expect(plant).toBeEnabled();
    await expect(plant).toBeFocused();
  });

  test('nothing on the canvas gets between a visitor and a link', async ({ page }) => {
    await live(page);
    for (const name of ['Adrian Lumley', 'The honest record', 'Your meetings are a budget line', 'email']) {
      const link = page.getByRole('main').getByRole('link', { name, exact: true });
      await link.scrollIntoViewIfNeeded();
      expect(await link.evaluate((node) => {
        const box = node.getClientRects()[0]!;
        return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      }), name).toBe(true);
    }
  });
});

test.describe('the lawn, still', () => {
  const expectStill = async (page: Page) => {
    const still = page.getByRole('img', { name: /^A lawn seen from directly above, with a path worn/ });
    await still.scrollIntoViewIfNeeded();
    await expect(still).toBeVisible();
    await expect.poll(() => still.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
    // no picture of a slider that does nothing
    await expect(page.locator('.park__bar')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  };

  test('stands in when there is no webgl', async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind === 'webgl2' ? null : (real as (...args: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
    await page.goto('/');
    await expect(park(page)).toHaveAttribute('data-park', 'still');
    await expectStill(page);
  });

  test('stands in when a file it needs does not arrive', async ({ page }) => {
    await page.route('**/park/leaves.*', (route) => route.abort());
    await page.goto('/');
    await expect(park(page)).toHaveAttribute('data-park', 'still', { timeout: 20_000 });
    await expectStill(page);
  });
});

test('the lawn runs where avif will not decode', async ({ page }) => {
  await page.route('**/park/*.avif', (route) => route.fulfill({ contentType: 'image/avif', body: 'not a picture' }));
  await page.goto('/');
  await expect(page.locator('.park')).toHaveAttribute('data-park', 'live', { timeout: 20_000 });
});

test('the lawn is a picture without javascript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL, viewport: { width: 390, height: 844 } });
  await page.goto('/');
  await expect(page.getByRole('img', { name: /^A lawn seen from directly above, with a path worn/ })).toBeVisible();
  await expect(page.locator('.park__bar')).toBeHidden();
  await page.close();
});
