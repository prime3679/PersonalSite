import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const widths = [320, 375, 390, 414];
const failures = [];
const port = Number(process.env.MOBILE_VERIFIER_PORT || 4329);
const baseUrl = process.env.MOBILE_VERIFIER_URL || `http://127.0.0.1:${port}`;
let server;

async function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`preview server did not become ready at ${url}`);
}

// the server runs in its own process group; signal the whole group
function stopServer() {
  if (!server) return;
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
}

if (!process.env.MOBILE_VERIFIER_URL) {
  // detached puts npx and the astro server it starts in their own process
  // group, so shutdown can signal the whole group; unread pipes would also
  // keep this process alive, so the server's output is ignored. --ignore-lock
  // keeps astro 7.4+ from backgrounding the server when an agent runs this.
  server = spawn('npx', ['astro', 'preview', '--ignore-lock', '--host', '127.0.0.1', '--port', String(port)], {
    stdio: 'ignore',
    detached: true,
  });
  try {
    await waitForServer(baseUrl);
  } catch (error) {
    stopServer();
    throw error;
  }
}

// wcag relative luminance and contrast, so the verifier catches ink that is
// technically present but unreadable against the paper
function luminance(rgb) {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// the homepage is the record: no header and no site footer. the header is
// verified on an inner page below.
const navPath = '/writing/';

// launch inside the try: a failed launch used to skip the cleanup below and
// leave the preview server holding the port
let browser;
try {
  browser = await chromium.launch();
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: true, deviceScaleFactor: 2 });

    // first paint: read the ink before anything could settle
    await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
    const paint = await page.evaluate(() => {
      const record = document.querySelector('[data-record]');
      if (!record) return null;
      const style = getComputedStyle(record);
      return {
        ink: style.color,
        opacity: Number(style.opacity),
        animation: style.animationName,
        paper: getComputedStyle(document.documentElement).backgroundColor,
      };
    });
    if (!paint) failures.push(`${width}: record missing`);
    else {
      if (paint.opacity !== 1) failures.push(`${width}: record paints at opacity ${paint.opacity}`);
      if (paint.animation !== 'none') failures.push(`${width}: record animates in (${paint.animation})`);
      if (luminance(paint.ink) >= luminance(paint.paper)) failures.push(`${width}: light ink ${paint.ink} on light paper ${paint.paper}`);
      const ratio = contrast(paint.ink, paint.paper);
      if (ratio < 7) failures.push(`${width}: ink contrast ${ratio.toFixed(2)} below 7:1`);
    }

    await page.waitForLoadState('networkidle');
    const closed = await page.evaluate(() => {
      const bodyText = document.body.innerText.toLowerCase();
      const record = document.querySelector('[data-record]');
      const title = document.querySelector('#work-h');
      const cuts = [...document.querySelectorAll('.home__cuts a')];
      const stage = document.querySelector('[data-stage]')?.getBoundingClientRect();
      const visibleTapTargets = Array.from(document.querySelectorAll('main a, main button, main input[type=range]')).map((el) => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const hidden = style.display === 'none' || style.visibility === 'hidden' || r.width === 0 || r.height === 0;
        return {
          text: (el.textContent || el.getAttribute('aria-label') || '').trim(),
          width: r.width,
          height: r.height,
          hidden,
        };
      }).filter((l) => !l.hidden);
      return {
        scrollWidth: document.documentElement.scrollWidth,
        chrome: Array.from(document.querySelectorAll('header.site-header, #menu-toggle, #mobile-nav, [data-theme-toggle], footer')).map((el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')),
        // the lede may break into lines; what counts is that it comes first, whole
        opening: document.querySelector('main')?.innerText.replace(/\s+/g, ' ').trim() ?? '',
        heading: document.querySelector('main h1')?.textContent.replace(/\s+/g, ' ').trim(),
        titleFont: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
        workTop: title ? title.getBoundingClientRect().top : 0,
        cuts: cuts.map((a) => a.textContent.trim()),
        cutRows: new Set(cuts.map((a) => Math.round(a.getBoundingClientRect().top))).size,
        cutsBottom: Math.max(0, ...cuts.map((a) => a.getBoundingClientRect().bottom)),
        ledgerBottom: document.querySelector('.home__ledger')?.getBoundingClientRect().bottom ?? Infinity,
        bodyFont: record ? parseFloat(getComputedStyle(record).fontSize) : 0,
        ledeFont: parseFloat(getComputedStyle(document.querySelector('main h1')).fontSize),
        lawnTop: stage?.top ?? null,
        lawnBottom: stage?.bottom ?? 0,
        scaffoldLabels: ['homepage / hero', 'lab / flagship card', 'signal room / episode log'].filter((t) => bodyText.includes(t)),
        rogueOnPage: bodyText.includes('rogue'),
        smallTargets: visibleTapTargets
          .filter((l) => l.width < 44 || l.height < 44)
          .map((l) => `${l.text || 'untitled'}:${l.width.toFixed(1)}x${l.height.toFixed(1)}`),
      };
    });

    if (closed.scrollWidth > width) failures.push(`${width}: horizontal scroll ${closed.scrollWidth}`);
    if (closed.chrome.length) failures.push(`${width}: homepage carries site chrome ${closed.chrome.join(',')}`);
    const lede = 'I’m Adrian Lumley, a product director in New York City working on enterprise AI adoption. Six months after launch, what do people still use?';
    if (closed.heading !== lede || !closed.opening.startsWith(lede)) failures.push(`${width}: opens with "${closed.opening.slice(0, 160)}", expected the lede`);
    if (closed.rogueOnPage) failures.push(`${width}: rogue appears on the homepage`);
    if (closed.cuts.join(',') !== 'work,résumé,writing,lab,contact') failures.push(`${width}: shortcuts are ${closed.cuts.join(',') || 'missing'}`);
    if (closed.cutRows !== 1) failures.push(`${width}: shortcuts wrap onto ${closed.cutRows} rows`);
    if (closed.scaffoldLabels.length) failures.push(`${width}: scaffold labels ${closed.scaffoldLabels.join(',')}`);
    if (closed.smallTargets.length) failures.push(`${width}: small tap targets ${closed.smallTargets.join(',')}`);
    // three sizes: body, title, and the lede. the lede leads the page without
    // swallowing the first screen, and the lawn starts inside it
    const ratio = closed.bodyFont ? closed.titleFont / closed.bodyFont : 0;
    if (ratio < 1.2 || ratio > 1.6) failures.push(`${width}: title ratio suspicious ${ratio.toFixed(2)} (${closed.titleFont}px over ${closed.bodyFont}px body)`);
    if (closed.ledeFont > 34) failures.push(`${width}: lede too large ${closed.ledeFont}`);
    // on a phone only where he has worked and the shortcuts come between the
    // question and the lawn that answers it. his own launches come after it
    if (closed.workTop < closed.lawnBottom) failures.push(`${width}: the work at ${closed.workTop.toFixed(0)}px comes before the lawn ends at ${closed.lawnBottom.toFixed(0)}px`);
    // on the narrowest phone the lede alone takes eight lines, so the lawn has a little further to go
    const furthest = 900 * (width < 360 ? 0.57 : 0.5);
    if (closed.lawnTop === null) failures.push(`${width}: the lawn is missing`);
    else {
      if (closed.lawnTop > furthest) failures.push(`${width}: the lawn starts at ${closed.lawnTop.toFixed(0)}px, below ${furthest.toFixed(0)}px`);
      if (Math.max(closed.ledgerBottom, closed.cutsBottom) > closed.lawnTop + 1) failures.push(`${width}: where he has worked or the shortcuts fall below the top of the lawn`);
    }

    // the shared header lives on the inner pages: wordmark and all three
    // nav links on one line at every width, no menu toggle
    await page.goto(baseUrl + navPath, { waitUntil: 'networkidle' });
    const header = await page.evaluate(() => {
      const logo = document.querySelector('.site-header__wordmark');
      const links = Array.from(document.querySelectorAll('.site-header nav a')).map((el) => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const hidden = style.display === 'none' || style.visibility === 'hidden' || r.width === 0 || r.height === 0;
        return { text: (el.textContent || '').trim(), width: r.width, height: r.height, top: Math.round(r.top), right: r.right, hidden };
      });
      const targets = [...links];
      if (logo) {
        const r = logo.getBoundingClientRect();
        targets.push({ text: logo.textContent.trim(), width: r.width, height: r.height, hidden: false });
      }
      return {
        scrollWidth: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
        legacyMenu: !!document.querySelector('#menu-toggle, #mobile-nav, [data-theme-toggle]'),
        logoPresent: !!logo,
        logoText: logo?.textContent.trim(),
        logoWhiteSpace: logo ? getComputedStyle(logo).whiteSpace : null,
        logoTop: logo ? Math.round(logo.getBoundingClientRect().top) : null,
        links,
        smallTargets: targets
          .filter((l) => !l.hidden && (l.height < 44 || l.width < 24))
          .map((l) => `${l.text || 'untitled'}:${l.width.toFixed(1)}x${l.height.toFixed(1)}`),
      };
    });
    // the inner page is set in the site's type: one family, one ink, the three
    // sizes; nothing uppercase, no text fading in
    const type = await page.evaluate(() => {
      const families = new Set();
      const sizes = new Set();
      const colors = new Set();
      const uppercase = [];
      const animated = [];
      for (const el of document.querySelectorAll('header *, main *, footer *')) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
        if (style.animationName !== 'none' || (ownText && Number(style.opacity) < 1)) animated.push(el.tagName.toLowerCase());
        if (!ownText) continue;
        families.add(style.fontFamily.split(',')[0]);
        sizes.add(style.fontSize);
        colors.add(style.color);
        if (style.textTransform === 'uppercase') uppercase.push(el.textContent.trim().slice(0, 30));
      }
      const body = getComputedStyle(document.body);
      const title = getComputedStyle(document.querySelector('main h1'));
      const thing = getComputedStyle(document.querySelector('main .title'));
      return { families: [...families], sizes: [...sizes].sort(), colors: [...colors], uppercase, animated, bodyFamily: body.fontFamily.split(',')[0], bodySize: body.fontSize, thingSize: thing.fontSize, titleSize: title.fontSize };
    });
    if (type.families.length !== 1 || type.families[0] !== type.bodyFamily) failures.push(`${width}: ${navPath} uses families ${type.families.join(', ')}`);
    if (type.colors.length !== 1) failures.push(`${width}: ${navPath} uses inks ${type.colors.join(', ')}`);
    const allowedSizes = [type.bodySize, type.thingSize, type.titleSize];
    if (type.sizes.some((size) => !allowedSizes.includes(size))) failures.push(`${width}: ${navPath} uses sizes ${type.sizes.join(', ')}`);
    if (Number.parseFloat(type.titleSize) / Number.parseFloat(type.bodySize) > 2) failures.push(`${width}: ${navPath} title ${type.titleSize} over ${type.bodySize} body`);
    if (type.uppercase.length) failures.push(`${width}: ${navPath} uppercase ${type.uppercase.join(',')}`);
    if (type.animated.length) failures.push(`${width}: ${navPath} animates in ${type.animated.join(',')}`);

    if (header.scrollWidth > width) failures.push(`${width}: ${navPath} horizontal scroll ${header.scrollWidth}`);
    if (!header.logoPresent) failures.push(`${width}: logo missing`);
    if (header.logoText !== 'adrian lumley') failures.push(`${width}: logo text changed to ${header.logoText || 'missing'}`);
    if (header.logoWhiteSpace !== 'nowrap') failures.push(`${width}: logo whitespace is ${header.logoWhiteSpace || 'missing'}, expected nowrap`);
    if (header.smallTargets.length) failures.push(`${width}: header small tap targets ${header.smallTargets.join(',')}`);

    if (header.legacyMenu) failures.push(`${width}: ${navPath} still carries a menu toggle or night shift control`);
    for (const expected of ['writing', 'lab', 'about']) {
      const link = header.links.find((l) => l.text === expected);
      if (!link || link.hidden) failures.push(`${width}: header nav missing visible ${expected}`);
      else {
        if (link.top !== header.links[0].top) failures.push(`${width}: header nav wraps at ${expected}`);
        if (link.right > header.viewport) failures.push(`${width}: header nav ${expected} runs off screen`);
      }
    }
    await page.close();
  }
} finally {
  await browser?.close();
  stopServer();
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('mobile homepage verifier passed');
