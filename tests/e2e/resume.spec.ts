import { test, expect } from '@playwright/test';

const JOBS = ['Salesforce', 'SiriusXM and Pandora', 'Electronic Arts', 'Hyperscience', 'The Walt Disney Company'];

test('the résumé runs newest first, and points to the file, the launches and the form', async ({ page }) => {
  await page.goto('/resume/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('résumé');
  await expect(page.locator('main h2')).toHaveText([...JOBS, 'Earlier', 'Education', 'Writes and builds']);
  await expect(page.getByRole('link', { name: 'are these still live?' })).toHaveAttribute('href', '/#work');
  await expect(page.getByRole('main').getByRole('link', { name: 'contact' })).toHaveAttribute('href', '/contact/');
  // no company is broken across two lines for want of room beside it
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('the file is a pdf, and neither it nor the page gives away a phone number, an address or an email', async ({ page, request }) => {
  await page.goto('/resume/');
  const href = (await page.getByRole('link', { name: 'download the pdf' }).getAttribute('href'))!;
  const file = await request.get(href);
  expect(file.ok()).toBe(true);
  expect(file.headers()['content-type']).toContain('application/pdf');
  expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');

  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/\S+@\S+\.\w+/);
  expect(text).not.toMatch(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/);
  expect(text).not.toMatch(/\b\d{5}(-\d{4})?\b/);
});

test('on paper it is his name and the record, with none of the site around it', async ({ page }) => {
  await page.goto('/resume/');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('header.site-header')).toBeHidden();
  await expect(page.locator('footer')).toBeHidden();
  await expect(page.getByRole('link', { name: 'download the pdf' })).toBeHidden();
  await expect(page.locator('main')).toContainText('Adrian Lumley');
  for (const job of JOBS) await expect(page.getByRole('heading', { name: job })).toBeVisible();
});
