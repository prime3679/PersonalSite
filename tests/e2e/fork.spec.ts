import { expect, test, type Page } from '@playwright/test';
import { promises as fs } from 'node:fs';

const ink = 'ink. there is no way back.';
const pencil = 'pencil. i could walk it back.';
type Mark = [pull: number, miss: number, reversibility: string];

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const decision = (page: Page) => page.getByRole('textbox', { name: 'what are you deciding?' });
const way = (page: Page, which: string) => page.getByRole('textbox', { name: `${which} way` });
const pull = (page: Page) => page.getByRole('slider', { name: /how hard does it pull/ });
const miss = (page: Page) => page.getByRole('slider', { name: /how much do you miss this one/ });
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();

async function nameFork(page: Page, names = ['staying put', 'taking the offer', 'asking for time']) {
  await page.goto('/lab/fork/');
  await press(page, 'draw your own');
  await decision(page).fill('choose the next chapter');
  await press(page, 'next');
  for (const [index, which] of ['first', 'second', 'third'].entries()) await way(page, which).fill(names[index]!);
  await press(page, 'next');
}

async function markOne(page: Page, [hard, much, reversibility]: Mark) {
  await pull(page).fill(String(hard));
  await miss(page).fill(String(much));
  await page.getByLabel(reversibility).check();
}
async function markFork(page: Page, marks: Mark[]) {
  for (const [index, mark] of marks.entries()) {
    await markOne(page, mark);
    await press(page, index === 2 ? 'draw the map' : 'next');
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
const kept = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('fork.v2') || 'null'));

test('fork completes the full flow and draws the required map', async ({ page }) => {
  await completeFork(page);

  await expect(page).toHaveTitle('fork | a regret map for one hard decision');
  await heading(page, 'choose the next chapter');
  await expect(page.getByRole('img', { name: 'fork map for choose the next chapter' })).toBeVisible();
  await expect(page.locator('.map-branch')).toHaveCount(3);
  await expect(page.locator('.crossing-mark')).toHaveCount(1);
  await expect(page.locator('.map-branch').nth(0)).toHaveAttribute('stroke-width', '2.5');
  await expect(page.locator('.map-branch').nth(1)).toHaveAttribute('stroke-width', '1.5');
  await expect(page.locator('.map-label')).toHaveText(['pulls today', 'missed in ten years']);
  await expect(page.locator('.observation')).toHaveText([
    'staying put pulls hardest today. in ten years you would miss taking the offer most. they change places at the cross.',
    'staying put is in ink and taking the offer is in pencil. start with taking the offer, and you can still change your mind.',
  ]);
  await expect(page.locator('main')).toContainText('one thing the map cannot show: which of these goes away if you wait?');

  // the one that would be missed most is the highest of the names
  const names = await page.locator('.branch-label').evaluateAll((all) => all.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((n) => n.textContent));
  expect(names).toEqual(['taking the offer', 'asking for time', 'staying put']);

  expect((await kept(page)).step).toBe('map');
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('the cover shows an example before it asks for anything, and says what happens to what you write', async ({ page }) => {
  await page.goto('/lab/fork/');
  await expect(page.getByRole('img', { name: /^an example map\. selling it pulls hardest today\. in ten years you would miss staying put most\./ })).toBeVisible();
  await expect(page.locator('figcaption')).toHaveText('an example: what to do with the house.');
  await expect(page.locator('main')).toContainText('send it to somebody who has to live with the answer too');
  await expect(page.locator('main')).toContainText('nothing leaves this page unless you send it');
  // an example is not a fork of anybody's
  expect(await kept(page)).toBeNull();
});

test('fork is keyboard completable with native sliders and radios', async ({ page }) => {
  await page.goto('/lab/fork/');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.type('one consequential choice');
  await page.keyboard.press('Enter');
  // enter goes from one name to the next, and then on. nothing is called missing on the way
  await page.keyboard.type('staying put');
  await page.keyboard.press('Enter');
  await expect(way(page, 'second')).toBeFocused();
  await expect(page.locator('#futures-hint')).toBeEmpty();
  await page.keyboard.type('taking the offer');
  await page.keyboard.press('Enter');
  await page.keyboard.type('asking for time');
  await page.keyboard.press('Enter');
  await heading(page, 'staying put');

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

test('enter that picks a word in another script does not go on', async ({ page }) => {
  await page.goto('/lab/fork/');
  await press(page, 'draw your own');
  await decision(page).fill('引っ越すか');
  const enter = (how: { isComposing?: boolean; keyCode?: number }) => decision(page).evaluate((field, init) => { field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })); }, how);
  await enter({ isComposing: true });
  await enter({ keyCode: 229 });
  await heading(page, 'what are you deciding?');
  await enter({ keyCode: 13 });
  await heading(page, 'name three ways it could go.');
});

test('the back button goes back a question, and the answers stay', async ({ page }) => {
  await completeFork(page);
  await page.goBack();
  await heading(page, 'asking for time');
  await expect(pull(page)).toHaveValue('58');
  await page.goBack();
  await heading(page, 'taking the offer');
  // it is still there after a reload, and so is the way back
  await page.reload();
  await heading(page, 'taking the offer');
  await expect(miss(page)).toHaveValue('94');
  await page.goBack();
  await heading(page, 'staying put');
  await page.goBack();
  await heading(page, 'name three ways it could go.');
  await expect(way(page, 'first')).toHaveValue('staying put');
  await page.goBack();
  await expect(decision(page)).toHaveValue('choose the next chapter');
  await page.goForward();
  await heading(page, 'name three ways it could go.');
  // the one on the page is the same button
  await press(page, 'back');
  await heading(page, 'what are you deciding?');
  await page.goBack();
  await heading(page, 'fork');
});

test('after starting over, back does not lead to what was erased', async ({ page }) => {
  await page.goto('/lab/');
  await completeFork(page);
  await press(page, 'start over');
  await press(page, 'this erases everything. start over.');
  await heading(page, 'fork');
  await page.goBack();
  await expect(decision(page)).toHaveValue('');
  await page.goBack();
  await heading(page, 'fork');
  await page.goBack();
  await expect(page).toHaveURL(/\/lab\/$/);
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
    const [picture] = await Promise.all([page.waitForEvent('download'), press(page, 'save the map')]);
    expect(picture.suggestedFilename()).toBe('fork-map.png');
    const drawn = await page.evaluate(() => (window as unknown as { drawn: string[] }).drawn);
    for (const name of names) expect(drawn).toContain(name);
  });
}

// names that end together, at the top, at the bottom, and at both, and names as long as they can be
for (const width of [320, 1280]) {
  test(`no words on a map run into each other or off the screen, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const short = ['Move to Barcelona', 'Counterproductive', 'Move to Brooklyn'];
    const long = ['keeping the old one for two years', 'W'.repeat(32), 'selling all of it to the partner'];
    const sets = (text: string) => text.split('-').map((mark) => { const [pull, miss, reversibility] = mark.split('.'); return { pull, miss, reversibility, pullSet: true, missSet: true }; });
    for (const futures of [short, long]) for (const marks of ['50.2.ink-50.2.pencil-49.1.ink', '50.100.ink-50.99.pencil-49.100.ink', '98.0.ink-2.100.pencil-50.50.ink']) {
      for (const first of [null, { marks: sets('50.3.pencil-50.99.pencil-49.50.ink'), by: 'Maximilianus', on: '2026-12-01' }]) {
        // a map that is open gets its step from the page before it in the history, so come in from outside
        await page.goto('/lab/');
        await page.evaluate((state) => sessionStorage.setItem('fork.v2', JSON.stringify(state)), { step: 'map', decision: 'where to live', futures, marks: sets(marks), first });
        await page.goto('/lab/fork/');
        await expect(page.locator('.fork-map')).toBeVisible();
        expect(await page.evaluate(() => {
          const words = [...document.querySelectorAll('.fork-map text')].map((n) => ({ text: n.textContent, box: n.getBoundingClientRect() }));
          const touching = ({ box: a }: (typeof words)[0], { box: b }: (typeof words)[0]) => Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
          return words.flatMap((a, i) => [
            ...words.slice(i + 1).filter((b) => touching(a, b)).map((b) => `${a.text} runs into ${b.text}`),
            ...(a.box.right > innerWidth ? [`${a.text} runs off the screen`] : []),
          ]);
        }), `${futures[0]} ${marks} ${first ? 'two sets' : 'one set'}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    }
  });
}

test('a fork can be sent, and is marked again before the first marks are seen', async ({ page, context }) => {
  await catchCopies(page);
  await completeFork(page);
  await page.getByRole('textbox', { name: 'your name (optional)' }).fill('sam');
  await press(page, 'copy the link');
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
  await heading(other, 'choose the next chapter');
  await expect(other.locator('main')).toContainText('sam is deciding this, and wants your marks too. it could go three ways: staying put, taking the offer, or asking for time.');
  // nothing on the page says how it was marked
  await expect(other.locator('.fork-map')).toHaveCount(0);
  await expect(other.locator('main')).not.toContainText(/pulls|missed|pencil/);
  expect(new URL(other.url()).hash).toBe('');
  await other.reload();
  await press(other, 'mark the three');
  await expect(pull(other)).toHaveAttribute('data-set', 'false');
  await markFork(other, [[90, 20, pencil], [30, 40, pencil], [60, 90, pencil]]);

  await expect(other.locator('.map-branch')).toHaveCount(6);
  await expect(other.locator('.legend')).toHaveText(/^sam’s marks, .+\. your marks, .+\.$/);
  expect((await other.locator('.both-who').allTextContents()).sort()).toEqual(['sam', 'sam', 'sam', 'you', 'you', 'you']);
  await expect(other.locator('.observation')).toHaveText([
    'the two sets disagree on whether staying put can be walked back. that can be found out, so start there.',
    'sam would miss taking the offer most, and you would miss asking for time.',
    'the widest gap is over taking the offer. sam would miss it badly, and you would miss it a little.',
  ]);
  const [picture] = await Promise.all([other.waitForEvent('download'), press(other, 'save the map')]);
  expect(picture.suggestedFilename()).toBe('fork-map.png');
  await other.getByRole('textbox', { name: 'your name (optional)' }).fill('kim');
  await press(other, 'copy the link');
  await expect(other.locator('.send [role="status"]')).toHaveText('copied.');

  // and back: the first person sees both at once, with nothing left to mark
  const both = new URL(await copied(other));
  await page.goto('about:blank');
  await page.goto(`/lab/fork/${both.hash}`);
  await expect(page.locator('.map-branch')).toHaveCount(6);
  await expect(page.locator('.legend')).toHaveText(/^sam’s marks, .+\. kim’s marks, .+\.$/);
  await expect(page.locator('.sr-only li').first()).toHaveText('staying put. sam’s marks: pulls hard today, hardly missed in ten years, ink. kim’s marks: pulls hard today, hardly missed in ten years, pencil.');
  await press(page, 'draw a fork of your own');
  await expect(page.getByRole('button', { name: 'draw your own' })).toBeVisible();
  for (const url of asked.filter((url) => url.startsWith('http'))) expect(url).not.toMatch(/chapter|offer|sam/);
});

test('another link put in the same address opens that fork', async ({ page }) => {
  await completeFork(page);
  await page.evaluate(() => { location.hash = '#decide=where+to+eat&way=in&way=out&way=later&marks=1.2.ink-3.4.ink-5.6.pencil&on=2027-01-01'; });
  await heading(page, 'where to eat');
  await expect(page.locator('main')).toContainText('somebody is deciding this, and wants your marks too.');
  expect(new URL(page.url()).hash).toBe('');
});

test('where an app will not let a page copy, the link is there to copy by hand', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }));
  await completeFork(page);
  await press(page, 'copy the link');
  const field = page.getByRole('textbox', { name: 'the link' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(/^https:\/\/adrianlumley\.co\/lab\/fork\/#decide=choose\+the\+next\+chapter&/);
});

test('a link with something missing opens an ordinary fork', async ({ page }) => {
  await page.goto('/lab/fork/#decide=move&way=a&way=b&marks=1.2.ink');
  await expect(page.getByRole('button', { name: 'draw your own' })).toBeVisible();
});

test('fork moves focus to the map heading and exposes rich map summary text', async ({ page }) => {
  await completeFork(page);

  await expect(page.getByRole('heading', { name: 'choose the next chapter' })).toBeFocused();
  await expect(page.locator('.sr-only li').nth(0)).toHaveText('staying put: pulls hard today, hardly missed in ten years, ink.');
  await expect(page.locator('.sr-only li').nth(1)).toHaveText('taking the offer: pulls lightly today, missed badly in ten years, pencil.');
});

test('fork says what is missing beside the field that needs it, and not before it is asked to go on', async ({ page }) => {
  await page.goto('/lab/fork/');
  await press(page, 'draw your own');
  await expect(page.locator('#decision-hint')).toBeEmpty();
  await press(page, 'next');

  await expect(decision(page)).toHaveAttribute('aria-describedby', 'decision-hint');
  await expect(decision(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#decision-hint')).toHaveText('give it a name, even a rough one.');

  await decision(page).fill('choose the next chapter');
  await expect(page.locator('#decision-hint')).toBeEmpty();
  await expect(decision(page)).toHaveAttribute('aria-invalid', 'false');
  await press(page, 'next');
  await way(page, 'first').fill('staying put');
  await press(page, 'next');
  await expect(page.locator('#futures-hint')).toHaveText('give each of the three a name.');
  // and it goes to the one that is missing
  await expect(way(page, 'second')).toBeFocused();
  await expect(way(page, 'second')).toHaveAttribute('aria-describedby', 'futures-hint');
});

test('a name that is as long as it can be says so, and a long decision stays in sight', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await page.goto('/lab/fork/');
  await press(page, 'draw your own');
  const one = await decision(page).evaluate((field) => field.clientHeight);
  await decision(page).pressSequentially(`${'a long decision '.repeat(4)}that goes on and on`);
  await expect(page.locator('#decision-hint')).toHaveText('80 letters is as long as this can be.');
  // safari on the machine that runs this may be one that cannot do it yet
  const grows = await page.evaluate(() => CSS.supports('field-sizing', 'content'));
  if (browserName === 'chromium') expect(grows).toBe(true);
  if (grows) {
    const [height, inside] = await decision(page).evaluate((field) => [field.clientHeight, field.scrollHeight]);
    expect(height).toBeGreaterThan(one + 15);
    expect(inside).toBeLessThanOrEqual(height + 1);
  }
  await press(page, 'next');
  await way(page, 'first').pressSequentially('selling it to a partner who wants it');
  await expect(way(page, 'first')).toHaveValue('selling it to a partner who want');
  await expect(page.locator('#futures-hint')).toHaveText('32 letters is as long as this can be.');
});

test('a slider nobody touched does not count as an answer, and one left in the middle on purpose does', async ({ page }) => {
  await nameFork(page);
  const hint = page.locator('#rate-hint-0');
  const said = page.locator('.said');
  await expect(said).toHaveText(['not marked yet', 'not marked yet']);
  await expect(pull(page)).toHaveAttribute('aria-valuetext', 'not marked yet');
  await expect(hint).toBeEmpty();
  await page.getByLabel(pencil).check();
  await press(page, 'next');
  await heading(page, 'staying put');
  // only what is missing
  await expect(hint).toHaveText('not marked yet: how hard it pulls and how much you would miss it.');
  await expect(pull(page)).toBeFocused();
  // pressed where it already is
  await pull(page).click();
  await expect(pull(page)).toHaveAttribute('data-set', 'true');
  await expect(said).toHaveText(['5 of 10', 'not marked yet']);
  await expect(hint).toHaveText('not marked yet: how much you would miss it.');
  await miss(page).focus();
  await page.keyboard.press('Space');
  await expect(hint).toBeEmpty();
  await press(page, 'next');
  await heading(page, 'taking the offer');
});

test('fork announces slider values as they change and restores marked sliders', async ({ page }) => {
  await nameFork(page);

  await pull(page).fill('72');
  await expect(pull(page)).toHaveAttribute('aria-valuetext', 'about 7 of 10, from barely to hard');
  await page.reload();
  await expect(pull(page)).toHaveAttribute('aria-valuetext', 'about 7 of 10, from barely to hard');
  await expect(miss(page)).toHaveAttribute('aria-valuetext', 'not marked yet');
});

test('fork downloads a legible 1080 by 1350 png', async ({ page }, testInfo) => {
  await completeFork(page);
  const downloadPromise = page.waitForEvent('download');
  await press(page, 'save the map');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('fork-map.png');
  await expect(page.getByText('downloading fork-map.png.')).toBeVisible();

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
  await press(page, 'save the map');

  const urls = requests.filter((url) => url.startsWith('http'));
  expect(urls.length).toBeGreaterThanOrEqual(2);
  for (const url of urls) {
    const parsed = new URL(url);
    expect(parsed.origin).toBe(new URL(page.url()).origin);
  }
  expect(urls.map((url) => new URL(url).pathname).sort()).toEqual(['/lab/fork/', '/lab/fork/fork-logic.js']);
});

test('no browser is asked to check the spelling of what is written here', async ({ page }) => {
  // some of them send it to a server to do that
  await page.goto('/lab/fork/');
  await press(page, 'draw your own');
  await expect(decision(page)).toHaveAttribute('spellcheck', 'false');
  await decision(page).fill('a');
  await press(page, 'next');
  for (const which of ['first', 'second', 'third']) await expect(way(page, which)).toHaveAttribute('spellcheck', 'false');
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
  await press(page, 'start over');
  await expect(page.getByRole('button', { name: 'this erases everything. start over.' })).toBeFocused();
  expect(await kept(page)).not.toBeNull();

  await press(page, 'this erases everything. start over.');
  await heading(page, 'fork');
  expect(await kept(page)).toBeNull();
});
