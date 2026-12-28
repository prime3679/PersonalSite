import { test, expect } from '@playwright/test';

test('/work/ redirects to the work record on the about page', async ({ page }) => {
  await page.goto('/work/');
  await page.waitForURL(/\/about\/#work$/);
  await expect(page.getByRole('heading', { name: 'about', level: 1 })).toBeVisible();
});

test('about page carries the work record, one row per role', async ({ page }) => {
  await page.goto('/about/');
  const work = page.locator('#work');
  await expect(work.getByRole('heading', { name: 'work' })).toBeVisible();
  await expect(work.locator('dt')).toHaveText([
    'Salesforce',
    'SiriusXM',
    'Disney/ESPN',
    'Hyperscience',
    'EA Sports',
  ]);
  // Hyperscience is back between Disney/ESPN and EA Sports (Adrian, 2026-12-15)
  await expect(page.locator('#hyperscience')).toHaveCount(1);
  // every listed role says something; no empty rows
  expect(await work.locator('dd').evaluateAll((cells) => cells.every((cell) => cell.textContent!.trim().length > 0))).toBe(true);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Director of product management at Salesforce on the emerging technology team, working on enterprise AI adoption. Previously SiriusXM, Disney/ESPN, Hyperscience, and EA Sports.',
  );
  await expect(work.getByText(/partnerships with Apple, Google, Tesla, ESPN, and Fox/)).toBeVisible();
  await expect(work.getByText(/what makes AI adoption stick after the first rollout/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'open to' })).toHaveCount(0);
  await expect(page.locator('main')).toContainText('Lumley & Associates is my holding company for advisory work, experiments, and side projects.');
  await expect(page.locator('main')).not.toContainText(/consulting|past the pilot/i);
});

test('/work/#<company> keeps its anchor on the about page', async ({ page }) => {
  await page.goto('/work/#siriusxm');
  await page.waitForURL(/\/about\/#siriusxm$/);
  await expect(page.locator('#siriusxm')).toContainText('SiriusXM');
});
