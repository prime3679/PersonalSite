import { expect, test, type Page } from '@playwright/test';

// Visitor journeys for the rest of the confirmed list, on a phone-sized screen:
//   old URLs (/work/, /blog/, /now/, /services/, old /blog/<essay>/) reach their current pages
//   every lab tool opens from the lab and links back to /lab/
//   every essay opens from the writing index, and prev/next walk the archive
//   contact is reachable from the homepage and from about
// Role and label selectors only, no fixed waits.

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const OLD_URLS = [
  { from: '/work/', to: /\/about\/#work$/, heading: 'about' },
  { from: '/services/', to: /\/about\/$/, heading: 'about' },
  { from: '/blog/', to: /\/writing\/$/, heading: 'writing' },
  { from: '/now/', to: /\/$/, heading: null },
  { from: '/blog/meeting-cost/', to: /\/writing\/meeting-cost\/$/, heading: 'Your meetings are a budget line. Start treating them like one.' },
  { from: '/blog/the-honest-record/', to: /\/writing\/the-honest-record\/$/, heading: 'The honest record' },
  { from: '/blog/second-order-effects/', to: /\/writing\/second-order-effects\/$/, heading: 'Second-order effects in product organizations' },
];

for (const { from, to, heading } of OLD_URLS) {
  test(`old URL ${from} reaches its current page`, async ({ page }) => {
    const response = await page.goto(from);
    expect(response?.status(), `${from} should answer, not 404`).toBeLessThan(400);
    await page.waitForURL(to);
    await expect(page).toHaveURL(to);
    // /$/ alone would also match /about/, so pin the whole path
    expect(new URL(page.url()).pathname + new URL(page.url()).hash, `${from} should land on ${to}`).toBe(
      { '/work/': '/about/#work', '/services/': '/about/', '/blog/': '/writing/', '/now/': '/' }[from] ?? `/writing/${from.split('/')[2]}/`,
    );
    if (heading) {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    } else {
      await expect(page.getByRole('main')).toContainText('a product director in New York City');
    }
    if (from === '/work/') {
      await expect(page.getByRole('region', { name: 'work', exact: true })).toBeInViewport();
    }
  });
}

const TOOLS = [
  { link: /^open fork$/i, path: /\/lab\/fork\/$/, heading: 'fork' },
  { link: /^open ink field$/i, path: /\/lab\/ink-field\/$/, heading: 'ink field' },
  { link: /^open meeting price tag$/i, path: /\/lab\/meeting-cost\/$/, heading: 'meeting price tag' },
];

for (const tool of TOOLS) {
  test(`lab tool ${tool.heading} opens from the lab and links back to /lab/`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto('/lab/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lab');
    await page.getByRole('main').getByRole('link', { name: tool.link }).click();
    await expect(page).toHaveURL(tool.path);
    // ink field's h1 sits in an aria-hidden opening overlay, so match the visible heading by name
    await expect(page.getByRole('heading', { name: tool.heading, exact: true }).first()).toBeVisible();
    await page.getByRole('link', { name: 'back to lab' }).first().click();
    await expect(page).toHaveURL(/\/lab\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lab');
    expect(pageErrors, `no uncaught script errors in ${tool.heading}`).toEqual([]);
  });
}

const ESSAYS = [
  'The honest record',
  'Your meetings are a budget line. Start treating them like one.',
  'Second-order effects in product organizations',
];

for (const title of ESSAYS) {
  test(`writing: "${title}" opens from the writing index and reads in the serif`, async ({ page }) => {
    await page.goto('/writing/');
    await page.getByRole('main').getByRole('link', { name: title }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Literata/);
    await expect(page.getByRole('navigation', { name: 'footer' }).getByRole('link', { name: 'contact' })).toBeVisible();
  });
}

test('writing: older and newer walk the three essays in date order', async ({ page }) => {
  const posts = (p: Page) => p.getByRole('navigation', { name: 'post navigation' });
  await page.goto('/writing/the-honest-record/');
  // newest first: the honest record (July 2026) is newest, so it has no newer essay
  await expect(posts(page).getByText('newer', { exact: true })).toHaveCount(0);
  await posts(page).getByRole('link', { name: 'Your meetings are a budget line. Start treating them like one.' }).click();
  await expect(page).toHaveURL(/\/writing\/meeting-cost\/$/);
  await posts(page).getByRole('link', { name: 'Second-order effects in product organizations' }).click();
  await expect(page).toHaveURL(/\/writing\/second-order-effects\/$/);
  await expect(posts(page).getByText('older', { exact: true }), 'the oldest essay has no older link').toHaveCount(0);
  await posts(page).getByRole('link', { name: 'Your meetings are a budget line. Start treating them like one.' }).click();
  await expect(page).toHaveURL(/\/writing\/meeting-cost\/$/);
  await posts(page).getByRole('link', { name: 'The honest record' }).click();
  await expect(page).toHaveURL(/\/writing\/the-honest-record\/$/);
});

async function expectContactForm(page: Page) {
  await expect(page).toHaveURL(/\/contact\/(\?about=[a-z]+)?$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('contact');
  for (const label of ['name *', 'email *', 'message *']) {
    await expect(page.getByLabel(label), `contact form has ${label}`).toBeEditable();
  }
  await expect(page.getByRole('button', { name: 'send message' })).toBeEnabled();
}

for (const where of ['navigation', 'region'] as const) {
  const name = where === 'navigation' ? 'shortcuts' : 'compare notes';
  test(`contact: the homepage contact link under "${name}" reaches a usable contact form`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole(where, { name }).getByRole('link', { name: 'contact', exact: true }).click();
    await expectContactForm(page);
  });
}

for (const [ask, company] of [['ask me what i’ve learned', 'Salesforce'], ['ask me', 'Hyperscience']] as const) {
  test(`contact: “${ask}” on the homepage opens the form with ${company} already in it`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('main').getByRole('link', { name: ask, exact: true }).click();
    await expectContactForm(page);
    await expect(page.getByLabel('message *')).toHaveValue(new RegExp(`your work at ${company}`));
  });
}

test('contact: the about "contact" link reaches a usable contact form', async ({ page }) => {
  await page.goto('/about/');
  await page.getByRole('main').getByRole('link', { name: 'contact' }).click();
  await expectContactForm(page);
});
