import { expect, test, type Page } from '@playwright/test';

// One complex visitor journey on a phone-sized screen:
//   home (mobile) -> résumé -> about, the work record -> writing index -> an essay -> contact
// Selectors use roles and visible labels, never CSS classes, so a restyle or
// restructure that keeps what visitors see and click still passes. No fixed sleeps.

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const LEDE = 'a product director in New York City working on enterprise AI adoption';
const ROLES = ['Salesforce', 'SiriusXM', 'EA Sports', 'Hyperscience', 'Disney/ESPN'];
const ESSAYS = [
  'The honest record',
  'Your meetings are a budget line. Start treating them like one.',
  'Second-order effects in product organizations',
];

async function expectNoHorizontalScroll(page: Page, where: string) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, `${where}: page is ${scrollWidth}px wide in a ${clientWidth}px viewport`).toBeLessThanOrEqual(clientWidth);
}

async function expectOk(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), `${path} should answer 200`).toBe(200);
}

test('visitor journey: mobile home to the résumé to the work record to an essay to contact', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  // 1. home on a phone
  await expectOk(page, '/');
  await expect(page.getByRole('main')).toContainText(LEDE);
  await expect(page.getByRole('banner'), 'the homepage is the record and has no header').toHaveCount(0);
  await expectNoHorizontalScroll(page, 'home');

  // 2. straight to the résumé from the top of the page, and the file it offers
  await page.getByRole('navigation', { name: 'shortcuts' }).getByRole('link', { name: 'résumé' }).click();
  await expect(page).toHaveURL(/\/resume\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('résumé');
  const pdf = await page.getByRole('link', { name: 'download the pdf' }).getAttribute('href');
  const file = await page.request.get(pdf!);
  expect(file.headers()['content-type']).toContain('application/pdf');
  await expectNoHorizontalScroll(page, 'résumé');

  // 3. to the work record on about
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'about' }).click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('about');
  const work = page.getByRole('region', { name: 'work', exact: true });
  for (const role of ROLES) {
    await expect(work.getByText(role, { exact: true }), `work record lists ${role}`).toBeVisible();
  }
  await expect(work).toContainText('partnerships with Apple, Google, Tesla, ESPN, and Fox');
  await expect(work).toContainText('U.S. government');
  await expectNoHorizontalScroll(page, 'about');

  // 4. to the writing index through the header nav
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link')).toHaveText(['writing', 'lab', 'about']);
  await nav.getByRole('link', { name: 'writing' }).click();
  await expect(page).toHaveURL(/\/writing\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('writing');
  for (const title of ESSAYS) {
    await expect(page.getByRole('main').getByRole('link', { name: title }), `writing lists "${title}"`).toBeVisible();
  }

  // 5. open an essay and read it
  await page.getByRole('main').getByRole('link', { name: 'The honest record' }).click();
  await expect(page).toHaveURL(/\/writing\/the-honest-record\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The honest record');
  await expect(page.getByRole('main')).toContainText('Nobody performs for a coding agent.');
  await expect(page.getByRole('heading', { level: 1 }), 'essay title reads in the serif').toHaveCSS('font-family', /Literata/);
  const proseFont = await page.getByRole('main').getByText('That line keeps coming back', { exact: false }).evaluate((el) => getComputedStyle(el).fontFamily);
  expect(proseFont, 'essay body reads in the serif').toMatch(/Literata/);
  await expectNoHorizontalScroll(page, 'essay');

  // 6. to contact through the footer contact link, and the form is usable
  await page.getByRole('navigation', { name: 'footer' }).getByRole('link', { name: 'contact' }).click();
  await expect(page).toHaveURL(/\/contact\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('contact');
  await expect(page.getByLabel('name *')).toBeVisible();
  await expect(page.getByLabel('email *')).toBeVisible();
  await expect(page.getByLabel('message *')).toBeVisible();
  await expect(page.getByRole('button', { name: 'send message' })).toBeVisible();
  await expectNoHorizontalScroll(page, 'contact');

  expect(pageErrors, 'no uncaught script errors along the journey').toEqual([]);
});
