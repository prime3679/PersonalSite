import { expect, test } from '@playwright/test';

test.describe('technical canonicals and indexing', () => {
  test('robots.txt allows all crawlers and points at sitemap.xml', async ({ page }) => {
    const response = await page.request.get('/robots.txt');
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://adrianlumley.co/sitemap.xml\n',
    );
  });

  test('sitemap.xml includes canonical public routes and excludes non-indexable paths', async ({ page }) => {
    const response = await page.request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/xml/);

    const xml = await response.text();
    expect(xml).toContain('<loc>https://adrianlumley.co/</loc>');
    expect(xml).toContain('<loc>https://adrianlumley.co/about/</loc>');
    expect(xml).toContain('<loc>https://adrianlumley.co/writing/meeting-cost/</loc>');
    expect(xml).not.toContain('/signal-room');
    expect(xml).toContain('<loc>https://adrianlumley.co/lab/fork/</loc>');
    expect(xml).not.toContain('/360');
    expect(xml).not.toContain('/404');
    expect(xml).not.toContain('/rss.xml');
    expect(xml).not.toContain('/blog');
    expect(xml).not.toContain('/og/home.png');
    expect(xml).not.toContain('sitemap-index.xml');
  });

  test('sitemap.xml is the only sitemap', async ({ page }) => {
    // a second, generated sitemap once listed pages this one leaves out
    for (const path of ['/sitemap-index.xml', '/sitemap-0.xml']) {
      expect((await page.request.get(path)).status(), path).toBe(404);
    }
  });

  test('indexable static html lab routes expose canonical og and twitter metadata', async ({ page }) => {
    await page.goto('/lab/fork');

    await expect(page).toHaveTitle('fork | a regret map for one hard decision');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://adrianlumley.co/lab/fork/',
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      'fork | a regret map for one hard decision',
    );
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      'content',
      'https://adrianlumley.co/lab/fork/',
    );
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://adrianlumley.co/images/lab/fork-card.png',
    );
    const card = await page.request.get('/images/lab/fork-card.png');
    expect(card.status()).toBe(200);
    expect(card.headers()['content-type']).toBe('image/png');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
  });

  test('the homepage stays indexable', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });

  test('the 404 page is noindex and names no canonical', async ({ page }) => {
    await page.goto('/this-route-does-not-exist/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  });
});
