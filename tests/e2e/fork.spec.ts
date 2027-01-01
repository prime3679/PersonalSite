import { expect, test, type Page } from '@playwright/test';
import { promises as fs } from 'node:fs';

async function setRange(locator: ReturnType<Page['locator']>, value: number) {
  await locator.evaluate((node, nextValue) => {
    const input = node as HTMLInputElement;
    input.value = String(nextValue);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

const ink = 'ink. it writes over the rest.';
const pencil = 'pencil. i could walk it back.';
type Mark = [pull: number, sting: number, reversibility: string];

const decision = (page: Page) => page.getByRole('textbox', { name: 'what are you deciding?' });

async function nameFork(page: Page, names = ['stay put', 'take offer', 'start over']) {
  await page.goto('/lab/fork/');
  await page.getByRole('button', { name: 'draw the fork' }).click();
  await decision(page).fill('choose the next chapter');
  await page.getByRole('button', { name: 'next' }).click();
  for (const [index, way] of ['first way', 'second way', 'third way'].entries()) await page.getByRole('textbox', { name: way }).fill(names[index]!);
  await page.getByRole('button', { name: 'next' }).click();
}

async function markFork(page: Page, marks: Mark[]) {
  for (const [index, [pull, sting, reversibility]] of marks.entries()) {
    await setRange(page.getByRole('slider', { name: /how hard does it pull/ }), pull);
    await setRange(page.getByRole('slider', { name: /how much does losing this one sting/ }), sting);
    await page.getByLabel(reversibility).check();
    await page.getByRole('button', { name: index === 2 ? 'draw the map' : 'next' }).click();
  }
}

async function completeFork(page: Page, names?: string[]) {
  await nameFork(page, names);
  await markFork(page, [[92, 12, ink], [24, 94, pencil], [58, 52, pencil]]);
}

// every browser lets a page copy; only chromium lets a test read what it copied
const catchCopies = (page: Page) => page.addInitScript(() => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { Object.assign(window, { copied: text }); } } });
});
const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied: string }).copied);

test('fork completes the full flow and draws the required map', async ({ page }) => {
  await completeFork(page);

  await expect(page).toHaveTitle('fork | a regret map for one hard decision');
  await expect(page.getByRole('heading', { name: 'choose the next chapter' })).toBeVisible();
  await expect(page.getByRole('img', { name: /fork map for choose the next chapter/ })).toBeVisible();
  await expect(page.locator('.map-branch')).toHaveCount(3);
  await expect(page.locator('.crossing-mark')).toHaveCount(1);
  await expect(page.locator('.map-branch').nth(0)).toHaveAttribute('stroke-width', '2.5');
  await expect(page.locator('.map-branch').nth(1)).toHaveAttribute('stroke-width', '1.5');
  await expect(page.locator('main')).toContainText('stay put pulls hardest today. take offer would sting most to lose at ten years. those are two different futures.');
  await expect(page.locator('main')).toContainText('one question the map cannot hold: which of these doors is closing on its own, whether or not you choose?');

  const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('fork.v1') || '{}'));
  expect(stored.step).toBe('map');
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('fork is keyboard completable with native sliders and radios', async ({ page }) => {
  await page.goto('/lab/fork/');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.type('one consequential choice');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.type('stay put');
  await page.keyboard.press('Tab');
  await page.keyboard.type('take offer');
  await page.keyboard.press('Tab');
  await page.keyboard.type('start over');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');

  for (let index = 0; index < 3; index += 1) {
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
  }

  await expect(page.getByRole('img', { name: /fork map for one consequential choice/ })).toBeVisible();
});

for (const width of [320, 390, 414]) {
  test(`fork uses the compact portrait map at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await completeFork(page);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);

    const map = page.locator('.fork-map');
    await expect(map).toHaveAttribute('viewBox', '0 0 320 420');
    await expect(map).toHaveAttribute('width', '320');
    await expect(map).toHaveAttribute('height', '420');

    const mapBox = await map.boundingBox();
    expect(mapBox).not.toBeNull();
    expect(mapBox!.height).toBeGreaterThanOrEqual(330);
    expect(mapBox!.width).toBeLessThanOrEqual(width);

    const branchLabelHeight = await page.locator('.branch-label').first().evaluate((node) => node.getBoundingClientRect().height);
    expect(branchLabelHeight).toBeGreaterThanOrEqual(9);

    for (const button of await page.getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  });
}

for (const width of [320, 390, 1280]) {
  test(`fork names every branch in full, on the map and in the picture, at ${width}px`, async ({ page }) => {
    const names = ['Move to Barcelona', 'Move to Brussels', 'Move to Brooklyn'];
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(() => {
      const drawn: string[] = [];
      Object.assign(window, { drawn });
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...at) { drawn.push(text); return fill.call(this, text, ...at); };
    });
    await completeFork(page, names);
    const labels = page.locator('.branch-label');
    expect((await labels.allTextContents()).sort()).toEqual([...names].sort());
    const boxes = await labels.evaluateAll((all) => all.map((n) => n.getBoundingClientRect()).sort((a, b) => a.top - b.top).map((b) => [b.top, b.bottom, b.right]));
    boxes.forEach(([top, , right], i) => {
      expect(right).toBeLessThanOrEqual(width);
      if (i) expect(top).toBeGreaterThanOrEqual(boxes[i - 1]![1]! - 1);
    });
    const [picture] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /save|keep/ }).first().click()]);
    expect(picture.suggestedFilename()).toBe('fork-map.png');
    const drawn = await page.evaluate(() => (window as unknown as { drawn: string[] }).drawn);
    for (const name of names) expect(drawn).toContain(name);
  });
}

// names that end together, at the top, at the bottom, and at both
for (const width of [320, 1280]) {
  test(`no name on the map runs into another, or into the words on the axis, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const marks of ['50.2.ink-50.2.pencil-49.1.ink', '50.100.ink-50.99.pencil-49.100.ink', '98.0.ink-2.100.pencil-50.50.ink']) {
      await page.goto('/lab/fork/');
      await page.evaluate((text) => sessionStorage.setItem('fork.v1', JSON.stringify({
        step: 'map', decision: 'where to live', futures: ['Move to Barcelona', 'Counterproductive', 'Move to Brooklyn'],
        marks: text.split('-').map((mark) => { const [pull, sting, reversibility] = mark.split('.'); return { pull, sting, reversibility }; }),
      })), marks);
      await page.reload();
      await expect(page.locator('.fork-map')).toBeVisible();
      expect(await page.evaluate(() => {
        const words = [...document.querySelectorAll('.fork-map text')].map((n) => ({ text: n.textContent, box: n.getBoundingClientRect() }));
        const touching = ({ box: a }: (typeof words)[0], { box: b }: (typeof words)[0]) => Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
        return words.flatMap((a, i) => [
          ...words.slice(i + 1).filter((b) => touching(a, b)).map((b) => `${a.text} runs into ${b.text}`),
          ...(a.box.right > innerWidth ? [`${a.text} runs off the screen`] : []),
        ]);
      }), marks).toEqual([]);
    }
  });
}

test('a fork can be sent, and is marked again before the first marks are seen', async ({ page, context }) => {
  await catchCopies(page);
  await completeFork(page);
  await page.getByRole('button', { name: 'copy the link' }).click();
  await expect(page.locator('.send [role="status"]')).toHaveText('copied.');
  const link = new URL(await copied(page));
  expect(link.origin + link.pathname).toBe('https://adrianlumley.co/lab/fork/');
  // the words travel after the #, which no browser sends to a server
  expect(link.search).toBe('');

  const other = await context.newPage();
  const asked: string[] = [];
  other.on('request', (request) => asked.push(request.url()));
  await catchCopies(other);
  await other.goto(`/lab/fork/${link.hash}`);
  await expect(other.getByRole('heading', { name: 'choose the next chapter' })).toBeVisible();
  await expect(other.locator('main')).toContainText('it could go three ways: stay put, take offer, or start over.');
  await expect(other.locator('.fork-map')).toHaveCount(0);
  await expect(other.locator('main')).not.toContainText(/pulls|stings|pencil/);
  expect(new URL(other.url()).hash).toBe('');
  await other.reload();
  await other.getByRole('button', { name: 'mark the three' }).click();
  await expect(other.getByRole('slider').first()).toHaveAttribute('data-set', 'false');
  await markFork(other, [[90, 20, pencil], [30, 40, pencil], [60, 90, pencil]]);

  await expect(other.locator('.map-branch')).toHaveCount(6);
  await expect(other.locator('.legend')).toHaveText(/^first marks, .+\. second marks, .+\.$/);
  await expect(other.locator('.observation')).toHaveText([
    'stay put is in ink in one set and in pencil in the other. whether you could walk it back is a fact, not a feeling. find out first.',
    'the first set would miss take offer most. the second would miss start over. start the talk there.',
    'the widest gap is over take offer. in the first set it stings like a scar at ten years. in the second it stings lightly at ten years.',
  ]);
  const [picture] = await Promise.all([other.waitForEvent('download'), other.getByRole('button', { name: 'save the map' }).click()]);
  expect(picture.suggestedFilename()).toBe('fork-map.png');
  await other.getByRole('button', { name: 'copy the link' }).click();
  await expect(other.locator('.send [role="status"]')).toHaveText('copied.');

  // and back: the first person sees both at once, with nothing left to mark
  const both = new URL(await copied(other));
  await page.goto('about:blank');
  await page.goto(`/lab/fork/${both.hash}`);
  await expect(page.locator('.map-branch')).toHaveCount(6);
  await expect(page.locator('.sr-only li').first()).toHaveText('stay put. first marks: pulls hard today, barely stings at ten years, ink. second marks: pulls hard today, barely stings at ten years, pencil.');
  await page.getByRole('button', { name: 'draw a fork of your own' }).click();
  await expect(page.getByRole('button', { name: 'draw the fork' })).toBeVisible();
  for (const url of asked.filter((url) => url.startsWith('http'))) expect(url).not.toMatch(/chapter|offer/);
});

test('where an app will not let a page copy, the link is there to copy by hand', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }));
  await completeFork(page);
  await page.getByRole('button', { name: 'copy the link' }).click();
  const field = page.getByRole('textbox', { name: 'the link' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(/^https:\/\/adrianlumley\.co\/lab\/fork\/#decide=choose\+the\+next\+chapter&/);
});

test('a link with something missing opens an ordinary fork', async ({ page }) => {
  await page.goto('/lab/fork/#decide=move&way=a&way=b&marks=1.2.ink');
  await expect(page.getByRole('button', { name: 'draw the fork' })).toBeVisible();
});

test('fork moves focus to the map heading and exposes rich map summary text', async ({ page }) => {
  await completeFork(page);

  await expect(page.getByRole('heading', { name: 'choose the next chapter' })).toBeFocused();
  await expect(page.locator('.sr-only li').nth(0)).toContainText('stay put, pulls hard today, barely stings at ten years, ink.');
  await expect(page.locator('.sr-only li').nth(1)).toContainText('take offer, pulls lightly today, stings like a scar at ten years, pencil.');
});

test('fork associates validation hints with the fields that need them', async ({ page }) => {
  await page.goto('/lab/fork/');
  await page.getByRole('button', { name: 'draw the fork' }).click();
  await page.getByRole('button', { name: 'next' }).click();

  await expect(decision(page)).toHaveAttribute('aria-describedby', 'decision-hint');
  await expect(page.locator('#decision-hint')).toBeVisible();

  await decision(page).fill('choose the next chapter');
  await expect(page.locator('#decision-hint')).toBeHidden();
  await page.getByRole('button', { name: 'next' }).click();
  await page.getByRole('textbox', { name: 'first way' }).fill('stay put');
  await page.getByRole('button', { name: 'next' }).click();
  await expect(page.locator('#futures-hint')).toBeVisible();
  // and it goes to the one that is missing
  await expect(page.getByRole('textbox', { name: 'second way' })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'second way' })).toHaveAttribute('aria-describedby', 'futures-hint');
});

test('a slider nobody touched does not count as an answer, and one left in the middle on purpose does', async ({ page }) => {
  await nameFork(page);
  const pull = page.getByRole('slider', { name: /how hard does it pull/ });
  const sting = page.getByRole('slider', { name: /how much does losing this one sting/ });
  const hint = page.getByText('mark both lines and choose pencil or ink.');
  await page.getByLabel(pencil).check();
  await page.getByRole('button', { name: 'next' }).click();
  await expect(page.getByRole('heading', { name: 'stay put' })).toBeVisible();
  await expect(pull).toBeFocused();
  // pressed where it already is
  await pull.click();
  await expect(pull).toHaveAttribute('data-set', 'true');
  await expect(hint).toBeVisible();
  await sting.focus();
  await page.keyboard.press('Space');
  await expect(hint).toBeHidden();
  await page.getByRole('button', { name: 'next' }).click();
  await expect(page.getByRole('heading', { name: 'take offer' })).toBeVisible();
});

test('fork announces slider values as they change and restores marked sliders', async ({ page }) => {
  await nameFork(page);

  const pull = page.locator('input[type="range"]').first();
  await expect(pull).toHaveAttribute('aria-valuetext', 'about 5 of 10, from barely to hard');
  await setRange(pull, 72);
  await expect(pull).toHaveAttribute('aria-valuetext', 'about 7 of 10, from barely to hard');
  await page.reload();
  await expect(page.locator('input[type="range"]').first()).toHaveAttribute('aria-valuetext', 'about 7 of 10, from barely to hard');
});

test('fork downloads a legible 1080 by 1350 png', async ({ page }, testInfo) => {
  await completeFork(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'save the map' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('fork-map.png');

  const filePath = testInfo.outputPath('fork-map.png');
  await download.saveAs(filePath);
  const buffer = await fs.readFile(filePath);
  expect(buffer.subarray(1, 4).toString('ascii')).toBe('PNG');
  expect(buffer.readUInt32BE(16)).toBe(1080);
  expect(buffer.readUInt32BE(20)).toBe(1350);
});

test('fork only requests same-origin html and script', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await completeFork(page);
  await page.getByRole('button', { name: 'save the map' }).click();

  const urls = requests.filter((url) => url.startsWith('http'));
  expect(urls.length).toBeGreaterThanOrEqual(2);
  for (const url of urls) {
    const parsed = new URL(url);
    expect(parsed.origin).toBe(new URL(page.url()).origin);
  }
  expect(urls.map((url) => new URL(url).pathname).sort()).toEqual(['/lab/fork/', '/lab/fork/fork-logic.js']);
});

test('fork renders reduced motion immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await completeFork(page);

  const animationCount = await page.locator('.map-branch').first().evaluate((node) => node.getAnimations().length);
  expect(animationCount).toBe(0);
  await expect(page.locator('.map-branch').first()).toHaveCSS('stroke-dashoffset', '0px');
});

test('fork start over is confirmed and removes session state', async ({ page }) => {
  await completeFork(page);
  await page.getByRole('button', { name: 'start over' }).click();
  await expect(page.getByRole('button', { name: 'this erases everything. start over.' })).toBeFocused();
  expect(await page.evaluate(() => sessionStorage.getItem('fork.v1'))).not.toBeNull();

  await page.getByRole('button', { name: 'this erases everything. start over.' }).click();
  await expect(page.getByRole('heading', { name: 'fork' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('fork.v1'))).toBeNull();
});
