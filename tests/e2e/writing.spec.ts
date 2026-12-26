import { test, expect, type Page } from '@playwright/test';

test('writing: the index is dated entries, newest first, with a dek and tags under each title', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/writing');

  const rows = page.locator('#post-list .blog-post');
  await expect(rows).toHaveCount(3);

  const first = rows.first();
  await expect(first.locator('time')).toHaveText('July 2026');
  await expect(first.getByRole('link', { name: 'The honest record' })).toHaveAttribute('href', '/writing/the-honest-record/');
  await expect(first.locator('p').first()).toHaveText('People lie in journals. They perform in therapy. Nobody performs for a coding agent.');
  await expect(first.locator('a[href="/writing/?tag=writing"]')).toHaveText('writing');

  // dates hang in the margin; every title starts at the same x
  const titleXs = await page.locator('#post-list h2').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().x));
  expect(new Set(titleXs.map((x) => Math.round(x))).size).toBe(1);

  // no reading times; the filter and the rss line are present
  await expect(page.locator('main')).not.toContainText('min read');
  await expect(page.locator('#tag-filters button.chip')).toHaveCount(6);
  await expect(page.locator('main a[href="/rss.xml"]')).toBeVisible();
});

test('writing: tag chip filters posts and syncs the URL', async ({ page }) => {
  await page.goto('/writing');

  const systemsPost = page.locator('.blog-post:has(a[href="/writing/second-order-effects/"])');
  const otherPost = page.locator('.blog-post:has(a[href="/writing/meeting-cost/"])');

  await expect(systemsPost).toBeVisible();
  await expect(otherPost).toBeVisible();

  await page.locator('button.chip[data-tag="systems"]').click();

  await expect(systemsPost).toBeVisible(); // second-order-effects is tagged systems
  await expect(otherPost).toHaveClass(/hidden/); // meeting-cost is product and cost only
  await expect(otherPost).toBeHidden();
  await expect(page).toHaveURL(/\?tag=systems/);
  await expect(page.locator('button.chip[data-tag="systems"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('button.chip[data-tag="all"]')).toHaveAttribute('aria-pressed', 'false');

  await page.locator('button.chip[data-tag="all"]').click();
  await expect(otherPost).toBeVisible();
  await expect(page).not.toHaveURL(/\?tag=/);
});

test('writing: ?tag= deep link applies the filter on load', async ({ page }) => {
  await page.goto('/writing/?tag=systems');

  await expect(page.locator('.blog-post:has(a[href="/writing/second-order-effects/"])')).toBeVisible();
  await expect(page.locator('.blog-post:has(a[href="/writing/meeting-cost/"])')).toHaveClass(/hidden/);
  await expect(page.locator('button.chip[data-tag="systems"]')).toHaveAttribute('aria-pressed', 'true');
});

test('writing: a per-post tag link is a deep link into the filter', async ({ page }) => {
  await page.goto('/writing');
  await page.locator('.blog-post:has(a[href="/writing/meeting-cost/"]) a[href="/writing/?tag=cost"]').click();
  await expect(page).toHaveURL(/\/writing\/\?tag=cost$/);
  await expect(page.locator('button.chip[data-tag="cost"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.blog-post:has(a[href="/writing/the-honest-record/"])')).toHaveClass(/hidden/);
});

test('writing: the index lists exactly the published posts', async ({ page }) => {
  await page.goto('/writing');
  await expect(page.locator('#post-list .blog-post')).toHaveCount(3);
});

test('writing: an essay reads in the serif with a date line, inside the site chrome', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/writing/the-honest-record/');

  const title = page.locator('main h1');
  await expect(title).toHaveText('The honest record');
  await expect(title).toHaveCSS('font-family', /Literata/);
  await expect(page.locator('.page-head')).toHaveText('July 8, 2026');
  await expect(page.locator('main')).not.toContainText('min read');
  await expect(page.locator('main')).not.toContainText('more on');

  const prose = page.locator('.prose p').first();
  await expect(prose).toHaveCSS('font-family', /Literata/);
  expect(await prose.evaluate((n) => Number.parseFloat(window.getComputedStyle(n).fontSize))).toBe(19);

  // the serif face is preloaded on this page and nowhere in the chrome
  await expect(page.locator('head link[rel="preload"][href*="literata"]')).toHaveCount(1);
  await expect(page.locator('.site-header__wordmark')).toHaveCSS('font-family', /Schibsted Grotesk/);
  await expect(page.locator('main footer dt').first()).toHaveCSS('font-family', /Schibsted Grotesk/);

  // pages that are not long-form neither preload nor use the serif
  await page.goto('/about/');
  await expect(page.locator('head link[rel="preload"][href*="literata"]')).toHaveCount(0);
  await expect(page.locator('main h1')).toHaveCSS('font-family', /Schibsted Grotesk/);
});

test('writing: post prev/next navigation walks the archive in date order', async ({ page }) => {
  await page.goto('/writing');
  // Newest post has no "newer" row; it links back in time only.
  const newestHref = await page.locator('#post-list h2 a').first().getAttribute('href');
  await page.goto(newestHref!);

  const postNav = page.locator('main footer nav[aria-label="post navigation"]');
  await expect(postNav).toBeVisible();
  await expect(postNav.locator('dt')).toHaveText(['older', 'index']);

  const olderHref = await postNav.locator('a').first().getAttribute('href');
  expect(olderHref).toBeTruthy();
  await page.goto(olderHref!);
  await expect(page).toHaveURL(new RegExp(`${olderHref}$`));

  // From the older post, the newer row leads back to the newest.
  const olderPostNav = page.locator('main footer nav[aria-label="post navigation"]');
  await expect(olderPostNav.locator('dt')).toHaveText(['older', 'newer', 'index']);
  await expect(olderPostNav.locator(`a[href="${newestHref}"]`)).toBeVisible();
  await expect(olderPostNav.locator('a[href="/writing/"]')).toHaveText('all writing');
});

// the page hears of a scroll with the next picture, and the clock in these tests can run ahead of that
const scroll = (page: Page, y: number) => page.evaluate((to) => new Promise<void>((heard) => {
  if (Math.abs(window.scrollY - to) < 1) return heard();
  window.addEventListener('scroll', () => heard(), { once: true });
  window.scrollTo(0, to);
}), y);

test('writing: the margin wears where an essay is read, and nothing is kept', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.install();
  await page.goto('/writing/the-honest-record/');
  const trail = page.locator('[data-trail]');
  await expect(trail).toHaveAttribute('aria-hidden', 'true');
  const earth = () => trail.evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    return data.reduce((n, v, i) => n + (i % 4 === 3 && v ? 1 : 0), 0);
  });
  expect(await earth()).toBe(0);
  const sent: string[] = [];
  // the browser asks for its tab icon whenever it likes
  page.on('request', (r) => { if (!r.url().endsWith('/favicon.svg')) sent.push(r.url()); });

  // read it at a steady pace, and stop at the seventh paragraph
  const stop = await page.locator('.prose p').nth(6).evaluate((p) => p.getBoundingClientRect().top + scrollY - innerHeight * 0.38);
  const end = await page.locator('.prose').evaluate((p) => p.getBoundingClientRect().bottom + scrollY - innerHeight * 0.9);
  for (let y = 0; y < end + 60; y += 60) {
    await scroll(page, Math.min(y, end));
    await page.clock.runFor(Math.abs(y - stop) < 31 ? 22_000 : 4000);
  }
  expect(await earth()).toBeGreaterThan(500);
  const said = page.locator('[data-stayed]');
  await expect(said).toHaveText('up to here you stayed longest around “Advice I can ignore. Advice is…”. nothing is saved or sent.');
  await said.getByRole('link').click();
  await expect(page.locator('.prose p').nth(6)).toBeInViewport();

  expect(sent).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await context.cookies()).toEqual([]);
});

for (const [width, height] of [[1280, 900], [390, 844]] as const) {
  test(`writing: a steady reader is not told they stopped somewhere, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    for (const slug of ['the-honest-record', 'meeting-cost']) {
      await page.goto(`/writing/${slug}/`);
      const end = await page.locator('.prose').evaluate((p) => p.getBoundingClientRect().bottom + scrollY - innerHeight * 0.9);
      // then the last screen, read without scrolling
      for (let y = 0; y < end + 60; y += 60) {
        await scroll(page, Math.min(y, end));
        await page.clock.runFor(y < end ? 3000 : 20_000);
      }
      await expect(page.locator('[data-stayed]'), slug).toBeEmpty();
    }
  });
}

test('writing: someone who scrolls past is told nothing', async ({ page }) => {
  await page.goto('/writing/the-honest-record/');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(700);
  await expect(page.locator('[data-stayed]')).toBeEmpty();
});
