import { test, expect } from '@playwright/test';

test('lab page has correct title, heading, and no past the pilot ledger', async ({ page }) => {
  await page.goto('/lab');

  // Check the page title (the same canonical form base-layout.spec asserts)
  await expect(page).toHaveTitle('Lab | Adrian Lumley');

  // Check for the main heading
  await expect(page.locator('main h1')).toHaveText('lab');

  // rogue is retired: no section, no running-since claim
  await expect(page.locator('#rogue')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('rogue');

  // past the pilot came off the whole site on 2026-12-12 (Adrian)
  await expect(page.locator('#past-the-pilot')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/past the pilot|ledger/i);
  await expect(page.locator('a[href*="pastthepilot"]')).toHaveCount(0);

  const fork = page.locator('#fork');
  await expect(fork).toBeVisible();
  await expect(fork).toContainText('one hard decision, three futures, three marks each');
  await expect(fork.getByRole('link')).toHaveText(['open fork']);
  // the picture opens the tool too, for a pointer; it is not a second link to
  // anyone reading or tabbing
  await expect(fork.locator('a[aria-hidden="true"][tabindex="-1"][href="/lab/fork/"] img')).toHaveCount(1);

  const sectionIds = await page.locator('main section').evaluateAll((sections) => sections.map((section) => section.id));
  expect(sectionIds[0]).toBe('fork');
  expect(sectionIds.indexOf('fork')).toBeLessThan(sectionIds.indexOf('ink-field'));

  // one short section per tool, no "also built" list, no toy cards
  const meeting = page.locator('#meeting-price-tag');
  await expect(meeting.getByRole('link')).toHaveText(['open meeting price tag', 'why i built it']);
  await expect(meeting.getByRole('link', { name: 'open meeting price tag' })).toHaveAttribute('href', '/lab/meeting-cost/');
  await expect(meeting.getByRole('link', { name: 'why i built it' })).toHaveAttribute('href', '/writing/meeting-cost/');
  expect(sectionIds.indexOf('meeting-price-tag')).toBeGreaterThan(sectionIds.indexOf('fork'));
  await expect(page.locator('#also-built')).toHaveCount(0);
  await expect(page.locator('main .card')).toHaveCount(0);

  // the lab index is a record, not a pitch: no feedback gate, no eyebrows in
  // mono, labels in italic
  await expect(page.locator('#feedback-gate')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('send the sentence');
  await expect(page.locator('#fork .label')).toHaveText('tool');
  await expect(page.locator('#fork .label')).toHaveCSS('font-style', 'italic');
});

// every toy is its own world, but none is a dead end: each carries a visible
// way back to the lab in its own type and ink.
for (const toy of ['fork', 'ink-field', 'meeting-cost']) {
  test(`lab toy ${toy} links back to the lab`, async ({ page }) => {
    await page.goto(`/lab/${toy}/`);
    const back = page.locator('a[href="/lab/"]').filter({ hasText: 'back to lab' }).first();
    await back.scrollIntoViewIfNeeded();
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(/\/lab\/$/);
  });
}

test('meeting price tag copies the figures it shows', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only chromium lets a test read the clipboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.clock.install();
  await page.goto('/lab/meeting-cost/');
  for (let i = 0; i < 4; i++) await page.locator('[data-tier=ic][data-dir="1"]').click();
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.clock.fastForward(83_000);
  await page.getByRole('button', { name: 'end meeting' }).click();
  await page.getByRole('button', { name: 'copy results' }).click();
  await expect(page.getByRole('button', { name: 'copied!' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const id of ['resultTotal', 'resultDuration', 'resultPerMin']) {
    const shown = (await page.locator(`#${id}`).textContent())!;
    expect(shown).not.toMatch(/^\$?0(\.00)?$/);
    expect(copied).toContain(shown);
  }
  expect(copied).toContain('4 people');
});

test('meeting price tag keeps the people when a preset is pressed', async ({ page }) => {
  await page.goto('/lab/meeting-cost/');
  for (let i = 0; i < 3; i++) await page.locator('[data-tier=ic][data-dir="1"]').click();
  const rate = await page.locator('#costPerMin').textContent();
  await page.getByRole('button', { name: 'big tech' }).click();
  await expect(page.locator('#totalPeople')).toHaveText('3');
  await expect(page.locator('#costPerMin')).toHaveText(rate!);
  await page.getByRole('button', { name: 'nonprofit' }).click();
  await expect(page.locator('#totalPeople')).toHaveText('3');
  await expect(page.locator('#costPerMin')).not.toHaveText(rate!);
});

for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [1280, 800]] as const) {
  test(`ink field: every control can be reached at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/ink-field/');
    const link = (await page.getByRole('link', { name: 'back to lab' }).boundingBox())!;
    // real presses: they fail if anything else is on top, or if it cannot be scrolled to
    await page.getByRole('link', { name: 'save print' }).hover();
    await page.getByRole('button', { name: 'new pour' }).click();
    const hide = page.getByRole('button', { name: 'hide console' });
    await hide.click();
    await expect(hide).toBeHidden();
    const show = page.getByRole('button', { name: 'show console' });
    // it slides into place
    await expect.poll(async () => (await show.boundingBox())!.y, 'clear of the link').toBeGreaterThanOrEqual(link.y + link.height - 1);
    await show.click();
    await expect(page.locator('.console')).toBeVisible();
    await expect.poll(async () => (await page.locator('.console').boundingBox())!.y).toBeGreaterThanOrEqual(link.y + link.height - 1);
  });
}
