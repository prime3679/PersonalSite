import { expect, test, type Page } from '@playwright/test';

const exactTitles = [
  ['/', 'Adrian Lumley', 'https://adrianlumley.co/'],
  ['/writing', 'Writing | Adrian Lumley', 'https://adrianlumley.co/writing/'],
  ['/lab', 'Lab | Adrian Lumley', 'https://adrianlumley.co/lab/'],
  ['/about', 'About | Adrian Lumley', 'https://adrianlumley.co/about/'],
  ['/contact', 'Contact | Adrian Lumley', 'https://adrianlumley.co/contact/'],
  ['/resume', 'Résumé | Adrian Lumley', 'https://adrianlumley.co/resume/'],
] as const;

async function readStructuredData(page: Page) {
  const raw = await page.locator('script[type="application/ld+json"]').textContent();
  expect(raw).toBeTruthy();
  return JSON.parse(raw!);
}

test.describe('base layout seo', () => {
  test('homepage preserves the expected meta tags and person schema', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('Adrian Lumley');
    await expect(page.locator('main h1')).toHaveText('I’m Adrian Lumley, a product director in New York City working on enterprise AI adoption. Six months after launch, what do people still use?');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      'Adrian Lumley is a product director in New York City working on enterprise AI adoption. What he launched, whether it is still live, and what he writes and builds.',
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      'Adrian Lumley',
    );
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      'content',
      'https://adrianlumley.co/',
    );
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://adrianlumley.co/og/home.png',
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://adrianlumley.co/',
    );

    const structuredData = await readStructuredData(page);
    const person = structuredData['@graph'].find((entry: { '@type': string }) => entry['@type'] === 'Person');

    expect(person).toMatchObject({
      name: 'Adrian Lumley',
      url: 'https://adrianlumley.co',
      image: 'https://adrianlumley.co/images/adrian-lumley.jpg',
      jobTitle: 'Director of Product Management',
      homeLocation: { '@type': 'City', name: 'New York City' },
      contactPoint: { '@type': 'ContactPoint', url: 'https://adrianlumley.co/contact/' },
      description: 'Director of product management at Salesforce on the emerging technology team, working on enterprise AI adoption. Previously SiriusXM, EA Sports, Hyperscience, and Disney/ESPN.',
      knowsAbout: [
        'Product management',
        'Enterprise AI adoption',
        'Enterprise software',
        'AI agents',
      ],
      sameAs: [
        'https://www.linkedin.com/in/adrianlumley/',
        'https://github.com/prime3679',
      ],
    });
    expect(person.worksFor).toBeUndefined();
    expect(person.alumniOf.map((entry: { name: string }) => entry.name)).toEqual([
      "St. John's University",
      'Quantic School of Business and Technology',
    ]);
  });

  test('/now/ keeps the homepage identity metadata while redirecting home', async ({ page }) => {
    await page.goto('/now/');

    await expect(page).toHaveTitle('Adrian Lumley');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Adrian Lumley');
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', 'Adrian Lumley');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://adrianlumley.co/',
    );
  });

  for (const [path, title, canonical] of exactTitles) {
    test(`${path} uses the exact canonical title metadata`, async ({ page }) => {
      await page.goto(path);

      await expect(page).toHaveTitle(title);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
        'content',
        'summary_large_image',
      );
    });
  }

  test('article routes keep article schema and canonicalize trailing-slash routes', async ({ page }) => {
    await page.goto('/writing/meeting-cost');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://adrianlumley.co/writing/meeting-cost/',
    );

    const postStructuredData = await readStructuredData(page);
    const postArticle = postStructuredData['@graph'].find((entry: { '@type': string }) => entry['@type'] === 'Article');
    expect(postArticle).toMatchObject({
      url: 'https://adrianlumley.co/writing/meeting-cost/',
    });
    expect(JSON.stringify(postStructuredData)).not.toContain('worksFor');

  });
});

test('the public profile and text guide agree without JavaScript', async ({ browser, request, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto('/about/');
    const graph = (await readStructuredData(page))['@graph'];
    const profile = graph.find((item: { '@type': string }) => item['@type'] === 'ProfilePage');
    const person = graph.find((item: { '@type': string }) => item['@type'] === 'Person');
    expect(profile.url).toBe('https://adrianlumley.co/about/');
    expect(profile.mainEntity['@id']).toBe(person['@id']);
    const invitation = page.getByRole('region', { name: 'compare notes' });
    await expect(invitation.getByRole('link', { name: 'contact' })).toHaveAttribute('href', '/contact/');
    const guide = page.locator('link[type="text/plain"]');
    await expect(guide).toHaveAttribute('href', '/llms.txt');
    const response = await request.get('/llms.txt');
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('text/plain');
    const text = await response.text();
    expect(text).toContain(person.description);
    expect(text).toContain(person.contactPoint.url);
    expect(text).toContain(await invitation.locator('p').first().innerText());
    for (const id of await page.locator('#work .row').evaluateAll(rows => rows.map(row => row.id))) {
      expect(text).toContain(profile.url + '#' + id);
    }
    await page.goto('/');
    expect(text).toContain('https://adrianlumley.co/lab/');
    expect(text).not.toMatch(/past ?the ?pilot/i);
    await page.goto('/writing/');
    for (const href of await page.locator('main a[href^="/writing/"]').evaluateAll(links => links.map(a => a.getAttribute('href')))) {
      if (href && !href.includes('?')) expect(text).toContain(person.url + href);
    }
  } finally {
    await page.close();
  }
});
