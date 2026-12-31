import { test, expect, type Locator, type Page } from '@playwright/test';

const LEDE = 'I’m Adrian Lumley, a product director in New York City working on enterprise AI adoption. Six months after launch, what do people still use?';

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

/** where the grass starts. without webgl a picture stands here, and its clear edge hangs over the words above it */
const lawnTop = (page: Page) => page.locator('[data-stage]').evaluate((node) => {
  const edge = node.closest('[data-park="still"]') ? -Number.parseFloat(window.getComputedStyle(node).marginTop) : 0;
  return node.getBoundingClientRect().top + window.scrollY + edge;
});

test('the first screen says who he is, where he has worked and how to get to the rest, over the lawn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  const record = page.locator('main [data-record]');
  await expect(page.locator('main h1')).toHaveText(LEDE);
  await expect(page.getByRole('link', { name: 'Adrian Lumley' })).toHaveAttribute('href', '/about/');

  // one click from the top to anything someone came for
  const cuts = page.getByRole('navigation', { name: 'shortcuts' }).getByRole('link');
  await expect(cuts).toHaveText(['work', 'résumé', 'writing', 'lab', 'contact']);
  const hrefs = await cuts.evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
  expect(hrefs).toEqual(['#work', '/resume/', '#writing', '#lab', '/contact/']);
  for (const href of hrefs.filter((h) => h.startsWith('#'))) await expect(page.locator(href)).toHaveCount(1);

  // all of it, and most of the screen left for the lawn, without scrolling
  const lawn = await lawnTop(page);
  for (const part of ['main h1', '.home__ledger', '.home__cuts']) {
    const box = (await page.locator(part).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(lawn + 1);
  }
  expect(lawn).toBeLessThan(800 * 0.4);

  // three sizes and no more: body, title, display (the lede)
  const px = (locator: Locator) => locator.evaluate((node) => Number.parseFloat(window.getComputedStyle(node).fontSize));
  const body = await px(record);
  const title = await px(page.locator('#work-h'));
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

  const style = await linkStyle(cuts.first());
  expect(style.fontWeight).toBe(400);
  expect(style.fontFamily).toContain('Schibsted Grotesk');
  expect(style.fontFamily).not.toContain('Literata');
});

// a folding phone is three screens: closed, open, and open on its side. the
// others are a small phone, a common one, and both sides of the two breakpoints, and an upright tablet
for (const [width, height] of [[320, 640], [390, 664], [466, 678], [639, 900], [640, 900], [669, 951], [834, 1194], [943, 700], [944, 700], [951, 669]] as const) {
  test(`homepage at ${width} by ${height}: who, where and how to reach the rest come first, and then the lawn`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    const bottom = async (selector: string) => { const b = await box(selector); return b.y + b.height; };
    const stage = await box('[data-stage]');
    const lawn = await lawnTop(page);
    for (const part of ['main h1', '.home__ledger', '.home__cuts']) expect(await bottom(part)).toBeLessThanOrEqual(lawn + 1);
    await expect(page.getByRole('navigation', { name: 'shortcuts' }).getByRole('link', { name: 'résumé' })).toBeInViewport({ ratio: 1 });
    // the shortcuts are one row, or one column beside the lede
    const cuts = await page.locator('.home__cuts li').evaluateAll((items) => items.map((li) => li.getBoundingClientRect()).map(({ x, y }) => [Math.round(x), Math.round(y)]));
    expect(new Set(cuts.map(([x, y]) => (width >= 944 ? x : y))).size).toBe(1);

    // at least a third of the first screen is lawn. on the smallest phone the lede alone takes eight lines
    expect(height - lawn).toBeGreaterThan(height / (width < 360 ? 5 : 3));

    // then his own launches, the writing and the lab, in that order
    const order = await Promise.all(['[data-stage]', '#work', '#writing', '#lab', '.home__off'].map(box));
    for (let i = 1; i < order.length; i += 1) expect(order[i]!.y).toBeGreaterThan(order[i - 1]!.y);
    // (without webgl a still stands here, and the page takes back 5vw of the bare ground under it)
    expect(order[1]!.y).toBeGreaterThan(stage.y + stage.height - width * 0.05);
    const controls = await page.locator('.park__bar').boundingBox();
    if (controls) expect(controls.y + controls.height).toBeLessThanOrEqual(order[1]!.y);

    // a company keeps its name on one line
    for (const name of await page.locator('.home__ledger .home__whole').all()) {
      expect(await name.evaluate((node) => node.getClientRects().length)).toBe(1);
    }
  });
}

test('his own launches answer the question too, and every yes can be checked', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const work = page.locator('#work');
  await expect(work.getByRole('heading', { level: 2 })).toHaveText('what do people still use? i should have to answer that too.');

  const jobs = work.getByRole('listitem');
  await expect(jobs.getByRole('heading')).toHaveText(['Salesforce', 'SiriusXM', 'EA Sports', 'Hyperscience', 'Disney/ESPN']);
  const answers = work.locator('.record__still');
  await expect(answers).toHaveCount(5);
  for (const answer of await answers.all()) {
    await expect(answer).toHaveText(/^still live\? \S/);
    const link = answer.getByRole('link');
    await expect(link).toHaveCount(1);
    const href = (await link.getAttribute('href'))!;
    if (/^still live\? yes\./.test((await answer.textContent())!)) {
      // somewhere other than here, in a tab of its own
      expect(href).toMatch(/^https:\/\//);
      expect(href).not.toContain('adrianlumley');
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
    } else {
      expect(href).toMatch(/^\/contact\/\?about=[a-z]+$/);
    }
  }
  // the day it was last looked up, which cannot be a day that has not come yet
  const day = (await work.locator('time').getAttribute('datetime'))!;
  expect(Date.parse(day)).toBeLessThan(Date.now() + 864e5);
  await expect(work.getByRole('link', { name: 'résumé' })).toHaveAttribute('href', '/resume/');
});

test.describe('the last line, for whoever is reading', () => {
  // the lawn has no part in this, and is slow to draw in software. analytics count
  // the visit, as on any page: here they are left out, and only listen
  test.beforeEach(async ({ page }) => {
    await page.route(/umami/, (route) => route.abort());
    await page.addInitScript(() => {
      const heard: unknown[] = [];
      const hear = (...args: unknown[]) => { heard.push(args); };
      Object.assign(window, { heard, umami: { track: hear, identify: hear } });
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind === 'webgl2' ? null : (real as (...args: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
    await page.clock.install();
    await page.goto('/');
  });
  const stay = async (page: Page, seconds: number) => {
    for (let t = 0; t < seconds; t += 10) {
      await page.mouse.move(200 + t, 300);
      await page.clock.runFor(Math.min(10, seconds - t) * 1000);
    }
  };
  const last = (page: Page) => page.locator('[data-stayed]');

  test('says what they stayed with, and neither keeps nor sends it', async ({ page, context }) => {
    const sent: string[] = [];
    page.on('request', (request) => { if (request.method() !== 'GET') sent.push(request.url()); });
    await page.locator('#work').evaluate((node) => node.scrollIntoView());
    await stay(page, 40);
    await page.locator('#writing').evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await stay(page, 12);
    await last(page).evaluate((node) => node.scrollIntoView());
    await stay(page, 1);
    await expect(last(page)).toBeVisible();
    await expect(last(page)).toHaveText(/^as for you about 4[05] seconds with the work and (9|1[0-3]) with the writing\. that isn’t saved or sent anywhere\.$/);
    expect(sent).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    expect(await context.cookies()).toEqual([]);
  });

  test('says nothing to someone passing through, and does not move the page either way', async ({ page }) => {
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    const before = await height();
    await last(page).evaluate((node) => node.scrollIntoView());
    await stay(page, 3);
    await expect(last(page)).toBeHidden();
    expect(await height()).toBe(before);
  });
});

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
  expect([...new Set(italics)].sort()).toEqual(['a simulation', 'as for you', 'compare notes', 'currently', 'lab', 'off the clock', 'past', 'shortcuts', 'still live?', 'writing']);

  // hover keeps the ink, the rule, and the type where they are
  const first = links.first();
  const before = { style: await linkStyle(first), box: await first.boundingBox() };
  await first.hover();
  const after = { style: await linkStyle(first), box: await first.boundingBox() };
  expect(after.style.color).toBe(before.style.color);
  expect(after.style.decorationLine).toBe('underline');
  expect(after.box).toEqual(before.box);
});

test('homepage ledger, archive, lab rows, and footer are reconciled', async ({ page }) => {
  await page.goto('/');
  const main = page.locator('main');

  const ledger = page.locator('.home__ledger');
  await expect(ledger.locator('dt')).toHaveText(['currently', 'past']);
  await expect(ledger.locator('dd')).toHaveText(['Salesforce.', 'SiriusXM, EA Sports, Hyperscience, Disney/ESPN.']);
  await expect(main).not.toContainText('diligence');
  await expect(main).not.toContainText('case studies');

  // writing: a line from each essay, newest first, then its short title and month
  const writing = page.getByRole('region', { name: 'writing' });
  await expect(writing.locator('time')).toHaveText(['July 2026', 'March 2026', 'March 2026']);
  await expect(writing.locator('li > p').first()).toHaveText('“Intention writes the story. Attention leaves receipts.”');
  // page links carry the canonical trailing slash so the click is one request
  await expect(writing.getByRole('link', { name: 'The honest record' })).toHaveAttribute('href', '/writing/the-honest-record/');
  await expect(writing.getByRole('link', { name: 'Your meetings are a budget line' })).toHaveAttribute('href', '/writing/meeting-cost/');
  await expect(writing.getByRole('link', { name: 'Second-order effects in product organizations' })).toHaveAttribute('href', '/writing/second-order-effects/');

  // lab: sentence case, existing hrefs, no dates.
  // past the pilot came off the homepage on 2026-12-12 (Adrian)
  const lab = page.getByRole('region', { name: 'lab' });
  await expect(lab.locator('time')).toHaveCount(0);
  await expect(writing.locator('h2 a')).toHaveAttribute('href', '/writing/');
  await expect(lab.locator('h2 a')).toHaveAttribute('href', '/lab/');
  await expect(lab.locator('li h3 a')).toHaveText(['Meeting price tag', 'Fork', 'Ink field']);
  await expect(lab.locator('li picture')).toHaveCount(3);
  await expect(page.locator('main')).not.toContainText(/past the pilot/i);
  await expect(page.locator('a[href*="pastthepilot"]')).toHaveCount(0);
  await expect(lab.getByRole('link', { name: 'Meeting price tag' })).toHaveAttribute('href', '/lab/meeting-cost/');
  await expect(lab.getByRole('link', { name: 'Fork' })).toHaveAttribute('href', '/lab/fork/');
  await expect(lab.getByRole('link', { name: 'Ink field' })).toHaveAttribute('href', '/lab/ink-field/');

  await expect(lab).toContainText('one hard decision, three futures');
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
  // the only pictures are the lawn's own still and the three tools
  await expect(main.locator('img')).toHaveCount(4);
});

test('the homepage link style is the site link style', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const homeLink = await linkStyle(page.locator('.home__cuts a').first());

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
for (const path of ['/writing/', '/about/', '/lab/', '/contact/', '/resume/', '/privacy/']) {
  test(`${path} is set in the site's type system`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const home = await page.evaluate(() => {
      const of = (selector: string) => window.getComputedStyle(document.querySelector(selector)!);
      return {
        family: of('main [data-record]').fontFamily.split(',')[0],
        color: of('main [data-record]').color,
        sizes: ['main [data-record]', '#work-h', 'main h1'].map((selector) => of(selector).fontSize),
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
        // not on the screen, or inside something that is not: the résumé has a heading for paper only
        if (style.visibility === 'hidden' || !el.getClientRects().length) continue;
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
