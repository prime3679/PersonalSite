import { test, expect, type Locator, type Page } from '@playwright/test';

const LEDE = 'I’m Adrian Lumley, a product director in New York City working on enterprise AI adoption. Six months after launch, what do people still use?';
const DEK = 'If I say I want to write, but keep building surfaces where writing might eventually live, the record has that too.';

async function linkStyle(link: Locator) {
  return link.evaluate((node) => {
    const style = window.getComputedStyle(node);
    return {
      color: style.color,
      decorationLine: style.textDecorationLine,
      decorationColor: style.textDecorationColor,
      thickness: style.textDecorationThickness,
      fontStyle: style.fontStyle,
      fontFamily: style.fontFamily,
      fontWeight: Number(style.fontWeight),
      fontSize: Number.parseFloat(style.fontSize),
    };
  });
}

async function inkColor(page: Page) {
  return page.locator('main [data-record]').evaluate((node) => window.getComputedStyle(node).color);
}

function relativeLuminance(rgb: string) {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string) {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// the ink and the paper the record actually sits on, read the moment the
// document is parsed rather than after any animation could have settled
async function firstPaintInk(page: Page) {
  return page.evaluate(() => {
    const record = document.querySelector('main [data-record]')!;
    const style = window.getComputedStyle(record);
    return {
      ink: style.color,
      opacity: Number(style.opacity),
      animation: style.animationName,
      paper: window.getComputedStyle(document.documentElement).backgroundColor,
      dark: window.matchMedia('(prefers-color-scheme: dark)').matches,
    };
  });
}

test('the record is the whole homepage: no header, toggle, hamburger, or site footer', async ({ page }) => {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');

    await expect(page.locator('header.site-header')).toHaveCount(0);
    await expect(page.locator('[data-theme-toggle]')).toHaveCount(0);
    await expect(page.locator('#menu-toggle, #mobile-nav')).toHaveCount(0);
    await expect(page.locator('footer')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('adrian lumley · nyc');
    await expect(page.locator('body')).not.toContainText('night shift');

    // nothing renders before main except the skip link, and the lede is the
    // first line of main
    const shape = await page.evaluate(() => ({
      before: Array.from(document.body.children)
        .slice(0, Array.from(document.body.children).findIndex((el) => el.tagName === 'MAIN'))
        .map((el) => `${el.tagName.toLowerCase()}${el.getAttribute('href') ?? ''}`),
      // the question takes its own line on a wide screen, so join the lines
      opening: document.querySelector('main')!.innerText.trim().replace(/\s+/g, ' '),
    }));
    expect(shape.before).toEqual(['a#main']);
    expect(shape.opening.startsWith(LEDE)).toBe(true);
    await expect(page.locator('main#main')).toHaveCount(1);
  }
});

test('homepage ink is dark on light paper from the first paint', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  const paint = await firstPaintInk(page);
  expect(paint.dark).toBe(false);
  expect(paint.opacity).toBe(1);
  expect(paint.animation).toBe('none');
  expect(relativeLuminance(paint.ink)).toBeLessThan(relativeLuminance(paint.paper));
  expect(contrastRatio(paint.ink, paint.paper)).toBeGreaterThan(12);

  // every link on the record is the same dark ink
  const ink = await inkColor(page);
  expect(ink).toBe(paint.ink);
});

test('dark mode follows the system and remaps paper with ink; it never leaks light ink onto light ground', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  const paint = await firstPaintInk(page);
  expect(paint.dark).toBe(true);
  expect(paint.opacity).toBe(1);
  expect(relativeLuminance(paint.ink)).toBeGreaterThan(relativeLuminance(paint.paper));
  expect(contrastRatio(paint.ink, paint.paper)).toBeGreaterThan(12);
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveAttribute('content', '#10161a');
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')).toHaveAttribute('content', '#e6e8e1');

  // no toggle and no stored preference: the page carries no theme script
  await expect(page.locator('[data-theme-toggle]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(false);
});

test('homepage first screen carries the lede, the latest essay, and the lawn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  const record = page.locator('main [data-record]');
  await expect(page.locator('main h1')).toHaveText(LEDE);
  await expect(page.getByRole('link', { name: 'Adrian Lumley' })).toHaveAttribute('href', '/about/');

  const feature = page.locator('[data-record-feature]:visible');
  const featureLink = feature.getByRole('link', { name: 'The honest record' });
  // page links carry the canonical trailing slash so the click is one request
  await expect(featureLink).toHaveAttribute('href', '/writing/the-honest-record/');
  await expect(feature.locator('time')).toHaveText('July 2026');
  await expect(feature.locator('time')).toHaveCSS('font-style', 'normal');
  await expect(feature.getByText(DEK)).toBeVisible();
  await expect(feature.locator('a')).toHaveCount(1);

  // the featured essay is fully inside the first viewport, and so is most of the lawn
  const featureBox = (await feature.boundingBox())!;
  expect(featureBox.y + featureBox.height).toBeLessThan(800);
  const stage = (await page.locator('[data-stage]').boundingBox())!;
  expect(800 - stage.y).toBeGreaterThan(stage.height * 0.75);

  // three sizes and no more: body, title (things you can open), display (the lede)
  const px = (locator: Locator) => locator.evaluate((node) => Number.parseFloat(window.getComputedStyle(node).fontSize));
  const body = await px(record);
  const title = await px(featureLink);
  const display = await px(page.locator('main h1'));
  expect(title / body).toBeGreaterThan(1.2);
  expect(title / body).toBeLessThan(1.6);
  expect(display / title).toBeGreaterThan(1.4);
  const sizes = await record.evaluate((node) => {
    const seen = new Set<number>();
    for (const el of node.querySelectorAll<HTMLElement>('*')) {
      const own = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (own) seen.add(Number.parseFloat(window.getComputedStyle(el).fontSize));
    }
    return [...seen].sort((a, b) => a - b);
  });
  expect(sizes).toEqual([body, title, display]);

  const style = await linkStyle(featureLink);
  expect(style.fontWeight).toBe(400);
  expect(style.fontFamily).toContain('Schibsted Grotesk');
  expect(style.fontFamily).not.toContain('Literata');

  // the featured essay is not duplicated in the archive
  await expect(page.locator('main a[href^="/writing/the-honest-record"]:visible')).toHaveCount(1);
});

// a folding phone is three screens: closed, open, and open on its side. the
// others are a small phone, a common one, and both sides of the two breakpoints, and an upright tablet
for (const [width, height] of [[320, 640], [390, 664], [466, 678], [639, 900], [640, 900], [669, 951], [834, 1194], [943, 700], [944, 700], [951, 669]] as const) {
  test(`homepage at ${width} by ${height}: the latest essay is shown once, where it does not hold up the lawn`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const essay = page.locator('main a[href="/writing/the-honest-record/"]:visible');
    await expect(essay).toHaveCount(1);
    await expect(page.getByText(DEK).filter({ visible: true })).toHaveCount(1);
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    const link = (await essay.boundingBox())!;
    const lede = await box('main h1');
    const stage = await box('[data-stage]');
    const jobs = await box('.home__ledger');
    if (width < 944) expect(jobs.y).toBeGreaterThan(stage.y + stage.height);
    else expect(jobs.y).toBeLessThan(stage.y);
    if (width >= 944) {
      // beside the lede, their first lines on one baseline
      expect(link.height).toBeLessThan(60);
      expect(link.x).toBeGreaterThan(lede.x + lede.width);
      expect(link.y).toBeLessThan(stage.y);
    } else {
      // first in the list of writing, so the question runs straight into the lawn
      // (without webgl a still stands here, and the page takes back 5vw of the bare ground under it)
      expect(link.y).toBeGreaterThan(stage.y + stage.height - width * 0.05);
      await expect(page.locator('.home__writing li').first().getByRole('link')).toHaveAttribute('href', '/writing/the-honest-record/');
    }
    // at least a third of the first screen is lawn
    expect(height - stage.y).toBeGreaterThan(height / 3);

    const writing = await box('.home__writing');
    const lab = await box('.home__lab');
    if (width >= 640) expect(Math.abs(writing.y - lab.y)).toBeLessThan(2);
    else expect(lab.y).toBeGreaterThan(writing.y + writing.height);

    // a company keeps its name on one line
    for (const name of await page.locator('.home__ledger .home__whole').all()) {
      expect(await name.evaluate((node) => node.getClientRects().length)).toBe(1);
    }
  });
}

test('homepage links share one ink and one hairline underline; labels alone are italic', async ({ page }) => {
  await page.goto('/');

  const ink = await inkColor(page);
  const links = page.locator('main [data-record] a:visible');
  const count = await links.count();
  expect(count).toBeGreaterThan(5);

  for (let i = 0; i < count; i += 1) {
    const style = await linkStyle(links.nth(i));
    expect(style.color).toBe(ink);
    expect(style.decorationLine).toBe('underline');
    expect(style.decorationColor).toBe(ink);
    expect(style.thickness).toBe('1px');
    expect(style.fontStyle).toBe(await links.nth(i).evaluate(a => a.closest('.label') ? 'italic' : 'normal'));
  }

  // italic only on the section labels
  const italics = await page.locator('main [data-record] *').evaluateAll((nodes) =>
    nodes
      .filter((node) => !node.matches('a') && window.getComputedStyle(node).fontStyle === 'italic')
      .map((node) => node.textContent?.trim()),
  );
  expect(italics.sort()).toEqual(['a simulation', 'currently', 'lab', 'past', 'writing']);

  // hover keeps the ink, the rule, and the type where they are
  const first = links.first();
  const before = { style: await linkStyle(first), box: await first.boundingBox() };
  await first.hover();
  const after = { style: await linkStyle(first), box: await first.boundingBox() };
  expect(after.style.color).toBe(before.style.color);
  expect(after.style.decorationLine).toBe('underline');
  expect(after.box).toEqual(before.box);
});

test('the lawn leads to the listening example on about', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'what happens when you park the car?' }).click();
  await expect(page).toHaveURL(/\/about\/#parked$/);
  await expect(page.locator('#parked')).toBeInViewport();
  await expect(page.locator('#parked')).toContainText('SiriusXM');
  await expect(page.locator('main')).toContainText('Lumley & Associates');
});

test('homepage ledger, archive, lab rows, and footer are reconciled', async ({ page }) => {
  await page.goto('/');
  const main = page.locator('main');

  const ledger = page.locator('.home__ledger');
  await expect(ledger.locator('dt')).toHaveText(['currently', 'past']);
  await expect(ledger.locator('dd')).toHaveText(['Salesforce.', 'SiriusXM, Disney/ESPN, Hyperscience, EA Sports.']);
  await expect(main).not.toContainText('director of product');
  await expect(main).not.toContainText('diligence');
  await expect(main).not.toContainText('case studies');

  // writing archive on a wide screen: two dated rows, real posts, short titles
  const writing = page.getByRole('region', { name: 'writing' });
  await expect(writing.locator('time:visible')).toHaveText(['March 2026', 'March 2026']);
  await expect(writing.getByRole('link', { name: 'Your meetings are a budget line' })).toHaveAttribute('href', '/writing/meeting-cost/');
  await expect(writing.getByRole('link', { name: 'Second-order effects in product organizations' })).toHaveAttribute('href', '/writing/second-order-effects/');

  // lab: sentence case, existing hrefs, no dates.
  // past the pilot came off the homepage on 2026-12-12 (Adrian)
  const lab = page.getByRole('region', { name: 'lab' });
  await expect(lab.locator('time')).toHaveCount(0);
  await expect(writing.locator('h2 a')).toHaveAttribute('href', '/writing/');
  await expect(lab.locator('h2 a')).toHaveAttribute('href', '/lab/');
  await expect(lab.locator('li a')).toHaveText(['Meeting price tag', 'Fork', 'Ink field']);
  await expect(page.locator('main')).not.toContainText(/past the pilot/i);
  await expect(page.locator('a[href*="pastthepilot"]')).toHaveCount(0);
  await expect(lab.getByRole('link', { name: 'Meeting price tag' })).toHaveAttribute('href', '/lab/meeting-cost/');
  await expect(lab.getByRole('link', { name: 'Fork' })).toHaveAttribute('href', '/lab/fork/');
  await expect(lab.getByRole('link', { name: 'Ink field' })).toHaveAttribute('href', '/lab/ink-field/');

  await expect(lab).toContainText('compare three futures');
  await expect(lab).toContainText('make a print');
  await expect(main).not.toContainText('Lumley & Associates');
  // footer: one line, commas, four text links
  const footer = page.locator('.home__links');
  await expect(footer).toHaveText('contact, LinkedIn, GitHub, about');
  await expect(footer.getByRole('link', { name: 'contact' })).toHaveAttribute('href', '/contact/');
  await expect(footer.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/in/adrianlumley/');
  await expect(footer.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/prime3679');
  await expect(footer.getByRole('link', { name: 'about' })).toHaveAttribute('href', '/about/');

  // no pitch, no instrument, no numbered rails
  await expect(main).not.toContainText("let's talk");
  await expect(main).not.toContainText('earn its adoption');
  await expect(main.locator('[data-signal-trace], [data-live-status], .instrument-panel')).toHaveCount(0);
  await expect(main).not.toContainText(/\b0[1-4]\b/);
  // the only picture is the lawn's own still
  await expect(main.locator('img')).toHaveCount(1);
});

test('the homepage link style is the site link style', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const homeLink = await linkStyle(page.locator('.home__index a').first());

  // the homepage carries no header or footer, so read the chrome link
  // style from an inner page, skipping the current-page rule on its own tab
  await page.goto('/about/');
  const navLink = await linkStyle(page.locator('header.site-header nav a[href="/lab/"]'));
  const footerLink = await linkStyle(page.locator('footer nav a[href="/lab/"]'));

  await page.goto('/writing/the-honest-record/');
  const proseLink = page.locator('main .prose a').first();
  const essayLink = (await proseLink.count()) ? await linkStyle(proseLink) : await linkStyle(page.locator('main a').first());

  await page.goto('/lab/');
  const labLink = await linkStyle(page.locator('main a').first());

  for (const style of [navLink, footerLink, essayLink, labLink]) {
    expect(style.color).toBe(homeLink.color);
    expect(style.decorationLine).toBe('underline');
    expect(style.decorationColor).toBe(homeLink.decorationColor);
    expect(style.thickness).toBe(homeLink.thickness);
  }
  // chrome links share the record's family; essay prose is the serif reading face
  for (const style of [navLink, footerLink, labLink]) {
    expect(style.fontFamily).toBe(homeLink.fontFamily);
  }
});

// connected pages share one system: the same sans, one ink, the same three
// sizes, the page title at the display size, italic reserved for labels.
// essays read in the serif and have their own spec (writing.spec).
for (const path of ['/writing/', '/about/', '/lab/', '/contact/']) {
  test(`${path} is set in the site's type system`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const home = await page.evaluate(() => {
      const of = (selector: string) => window.getComputedStyle(document.querySelector(selector)!);
      return {
        family: of('main [data-record]').fontFamily.split(',')[0],
        color: of('main [data-record]').color,
        sizes: ['main [data-record]', '[data-record-feature] h2', 'main h1'].map((selector) => of(selector).fontSize),
      };
    });

    await page.goto(path);
    const measured = await page.evaluate(() => {
      const families = new Set<string>();
      const sizes = new Map<string, string[]>();
      const colors = new Set<string>();
      const italics: string[] = [];
      const transforms: string[] = [];
      const animated: string[] = [];
      const nodes = document.querySelectorAll<HTMLElement>('header, main, footer, header *, main *, footer *');
      for (const el of nodes) {
        const ownText = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        if (style.animationName !== 'none' || (ownText && Number(style.opacity) < 1)) animated.push(el.tagName.toLowerCase());
        if (!ownText) continue;
        const text = (el.textContent ?? '').trim().slice(0, 40);
        families.add(style.fontFamily.split(',')[0]);
        sizes.set(style.fontSize, [...(sizes.get(style.fontSize) ?? []), text]);
        colors.add(style.color);
        if (style.fontStyle === 'italic') italics.push(text);
        if (style.textTransform === 'uppercase') transforms.push(text);
      }
      return {
        families: [...families],
        sizes: Object.fromEntries(sizes),
        colors: [...colors],
        italics,
        transforms,
        animated,
        gradient: window.getComputedStyle(document.body).backgroundImage,
      };
    });

    expect(measured.families).toEqual([home.family]);
    expect(measured.colors).toEqual([home.color]);
    for (const size of Object.keys(measured.sizes)) expect(home.sizes).toContain(size);
    // the page's name is the one line at the display size
    expect(measured.sizes[home.sizes[2]]).toHaveLength(1);
    expect(measured.transforms).toEqual([]);
    expect(measured.animated).toEqual([]);
    expect(measured.gradient).toBe('none');
    // italic is for labels: short, no sentence punctuation, never a link
    for (const label of measured.italics) {
      expect(label.length).toBeLessThan(40);
      expect(label).not.toMatch(/[.!?]$/);
    }
    const italicLinks = await page.locator('main a').evaluateAll((links) => links.filter((a) => window.getComputedStyle(a).fontStyle === 'italic').length);
    expect(italicLinks).toBe(0);
  });
}
