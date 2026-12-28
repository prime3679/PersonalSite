import { test, expect } from '@playwright/test';

// names and labels hang in the first quarter of the page and content starts
// after it, on every inner page: the header, the title, the bands, the footer
test.describe('one grid across the site', () => {
  for (const path of ['/about/', '/writing/', '/lab/', '/contact/', '/writing/the-honest-record/']) {
    test(`${path} hangs its names on one line and its content on another at 1280x800`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(path);
      const x = async (selector: string) => {
        const box = await page.locator(selector).first().boundingBox();
        expect(box, selector).not.toBeNull();
        return box!.x;
      };
      const wordmark = await x('.site-header__wordmark');
      expect(Math.abs((await x('.site-footer__name')) - wordmark)).toBeLessThan(2);
      // an essay hangs its date where the other pages hang their name
      const essay = path === '/writing/the-honest-record/';
      const content = await x(essay ? 'main h1' : '.page-standfirst');
      expect(content).toBeGreaterThan(wordmark + 200);
      // the footer's first link pays for its tap target with a negative margin
      expect(Math.abs((await x('.site-footer__nav')) - content)).toBeLessThan(2);
      expect(Math.abs((await x('.page-head')) - wordmark)).toBeLessThan(2);
      if (essay) expect(Math.abs((await x('.prose')) - content)).toBeLessThan(2);
    });
  }

  test('nothing scrolls sideways between a small phone and a wide desktop', async ({ page }) => {
    for (const path of ['/', '/about/', '/lab/', '/writing/']) {
      await page.goto(path);
      for (const width of [320, 768, 1024, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth, `${path} at ${width}`).toBeLessThanOrEqual(width);
      }
    }
  });
});
