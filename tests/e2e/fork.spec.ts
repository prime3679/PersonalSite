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
// the fork that is open. the ones that were put away come after it
const kept = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('fork.v2') || '[null]')[0]);
// a reload as the browser does it. page.reload() in playwright's firefox is a new visit:
// one more entry in the history, and nothing in it of what was there
const reload = (page: Page) => Promise.all([page.waitForEvent('load'), page.evaluate(() => { setTimeout(() => location.reload()); })]);
const WHERE_TO_EAT = '#decide=where+to+eat&way=in&way=out&way=later&marks=1.2.ink-3.4.ink-5.6.pencil&on=2027-01-01';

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
  await expect(page.locator('figcaption')).toHaveText('an example: what to do with the house. in ink, there is no way back.');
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
  await reload(page);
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

test('starting over puts a map away, and a button or the back button brings it back', async ({ page }) => {
  await page.goto('/lab/');
  await completeFork(page);
  const branches = page.locator('.map-branch');
  // one press, or two quick ones: nothing is erased, so nothing asks whether it is sure
  await page.getByRole('button', { name: 'start over' }).dblclick();
  await heading(page, 'fork');
  await page.goBack();
  await heading(page, 'choose the next chapter');
  await expect(branches).toHaveCount(3);

  // with another one begun, and a reload
  await press(page, 'start over');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await press(page, 'draw your own');
  await decision(page).fill('where to live');
  await reload(page);
  await expect(decision(page)).toHaveValue('where to live');
  await press(page, 'start over');
  await expect(page.getByRole('button', { name: /^bring back/ })).toHaveText(['bring back “where to live”', 'bring back “choose the next chapter”']);
  await press(page, 'bring back “choose the next chapter”');
  await expect(branches).toHaveCount(3);
  await reload(page);
  await expect(branches).toHaveCount(3);

  // back goes through both of them, and out
  await page.goBack();
  await heading(page, 'fork');
  await page.goBack();
  await expect(decision(page)).toHaveValue('where to live');
  await page.goBack();
  await heading(page, 'fork');
  await page.goBack();
  await expect(branches).toHaveCount(3);
  for (const name of ['asking for time', 'taking the offer', 'staying put', 'name three ways it could go.', 'what are you deciding?', 'fork']) {
    await page.goBack();
    await heading(page, name);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/lab\/$/);
});

test('a tab keeps the last five forks that were put away, and back passes over the ones before', async ({ page }) => {
  await page.goto('/lab/');
  await completeFork(page);
  await press(page, 'start over');
  for (const name of ['two', 'three', 'four', 'five', 'six', 'seven']) {
    await press(page, 'draw your own');
    await decision(page).fill(name);
    await press(page, 'start over');
  }
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('fork.v2')!).map((one: { decision: string }) => one.decision))).toEqual(['', 'seven', 'six', 'five', 'four', 'three']);
  await expect(page.getByRole('button', { name: /^bring back/ })).toHaveText(['bring back “seven”', 'bring back “six”', 'bring back “five”']);

  // the words of the second are gone, and only its first question is still there
  for (const words of ['seven', 'six', 'five', 'four', 'three', '']) {
    await page.goBack();
    await expect(decision(page)).toHaveValue(words);
    await page.goBack();
    await heading(page, 'fork');
  }
  // so is the first one, and its map and four of its questions with it: one step back is all it takes
  await page.goBack();
  await expect(decision(page)).toHaveValue('');
  await page.goBack();
  await heading(page, 'fork');
  await page.goBack();
  await expect(page).toHaveURL(/\/lab\/$/);
});

test('two quick clicks answer one question, and a key held down does too', async ({ page }) => {
  const untouched = async (name: string) => {
    await heading(page, name);
    await page.waitForTimeout(100);
    await expect(page.locator('input[type="radio"]:checked')).toHaveCount(0);
    await expect(page.locator('[data-set="true"]')).toHaveCount(0);
  };
  for (const [width, height] of [[390, 664], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/lab/');
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/lab/fork/');
    await press(page, 'draw your own');
    await decision(page).fill('choose the next chapter');
    await press(page, 'next');
    for (const [index, which] of ['first', 'second', 'third'].entries()) await way(page, which).fill(['a', 'b', 'c'][index]!);
    await page.getByRole('button', { name: 'next', exact: true }).dblclick();
    await untouched('a');
    await markOne(page, [92, 12, ink]);
    await page.getByRole('button', { name: 'next', exact: true }).dblclick();
    await untouched('b');
  }
  await press(page, 'back');
  await press(page, 'back');
  await way(page, 'third').focus();
  for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await heading(page, 'a');
  await expect(page.locator('#rate-hint-0')).toBeEmpty();
});

test('pressing twice to change the marks changes none', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 });
  await completeFork(page);
  await page.getByRole('button', { name: 'change my marks' }).dblclick();
  await heading(page, 'staying put');
  await page.waitForTimeout(100);
  await expect(pull(page)).toHaveValue('92');
  await expect(miss(page)).toHaveValue('12');
  await expect(page.getByLabel(ink)).toBeChecked();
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
      const given = { marks: sets('50.3.pencil-50.99.pencil-49.50.ink'), by: 'Maximilianus', on: '2026-12-01' };
      for (const [first, here, by] of [[null, true, ''], [given, true, ''], [given, false, 'Wilhelmina M'], [{ ...given, by: '王'.repeat(12) }, false, '李'.repeat(12)]] as const) {
        // a map that is open gets its step from the page before it in the history, so come in from outside
        await page.goto('/lab/');
        await page.evaluate((state) => sessionStorage.setItem('fork.v2', JSON.stringify(state)), { step: 'map', decision: 'where to live', futures, marks: sets(marks), first, here, by });
        await page.goto('/lab/fork/');
        await expect(page.locator('.fork-map')).toBeVisible();
        expect(await page.evaluate(() => {
          const words = [...document.querySelectorAll('.fork-map text')].map((n) => ({ text: n.textContent, box: n.getBoundingClientRect() }));
          const touching = ({ box: a }: (typeof words)[0], { box: b }: (typeof words)[0]) => Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
          return words.flatMap((a, i) => [
            ...words.slice(i + 1).filter((b) => touching(a, b)).map((b) => `${a.text} runs into ${b.text}`),
            ...(a.box.right > innerWidth ? [`${a.text} runs off the screen`] : []),
          ]);
        }), `${futures[0]} ${marks} ${first ? 'two sets' : 'one set'} ${by}`).toEqual([]);
        // what is said about ink and pencil is right under its own name, also beside a longer one
        const under = await page.locator('.both-name').evaluateAll((all) => all.map((name) => {
          const line = (node: Element | null) => Number(node!.getAttribute('y'));
          return line(name.nextElementSibling!.firstElementChild) - line(name.lastElementChild);
        }));
        expect(under, futures[0]).toEqual(first ? [17, 17, 17] : []);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    }
  });
}

// safari's engine ran two lines of arabic into each other, and measured them as if it had not
test('a name that is read from the right keeps its words in order over two lines', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/lab/');
  const marks = [{ pull: '90', miss: '10' }, { pull: '30', miss: '90' }, { pull: '50', miss: '50' }].map((mark) => ({ ...mark, reversibility: 'pencil', pullSet: true, missSet: true }));
  await page.evaluate((state) => sessionStorage.setItem('fork.v2', JSON.stringify(state)), { step: 'map', decision: 'where to live', futures: ['البقاء هنا سنة أخرى', 'להישאר כאן עוד שנה', 'move to תל אביב for good'], marks, first: null, here: true, by: '' });
  await page.goto('/lab/fork/');
  const names = page.locator('.branch-label');
  await expect(names).toHaveCount(3);
  for (const lines of await names.evaluateAll((all) => all.map((name) => name.childElementCount))) expect(lines).toBeGreaterThan(1);
  const map = page.locator('.fork-map');
  const drawn = await map.screenshot();
  // the same lines, each of them alone
  await names.evaluateAll((all) => all.forEach((name) => {
    name.replaceWith(...[...name.children].map((line) => {
      const alone = name.cloneNode(false) as Element;
      alone.append(Object.assign(line.cloneNode(false), { textContent: line.textContent!.trim() }));
      return alone;
    }));
  }));
  expect(drawn.equals(await map.screenshot()), 'looks the same as line by line').toBe(true);
});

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
  await expect(page.locator('.legend')).toHaveText(/^this came in a link\. sam’s marks, .+\. kim’s marks, .+\.$/);
  await expect(page.locator('.sr-only li').first()).toHaveText('staying put. sam’s marks: pulls hard today, hardly missed in ten years, ink. kim’s marks: pulls hard today, hardly missed in ten years, pencil.');
  // it opens on somebody's words, and says so before anything else
  await expect(page.locator('#screen-body > :first-child')).toHaveText(/^this came in a link\. sam’s marks, /);
  await press(page, 'draw a fork of your own');
  await expect(page.getByRole('button', { name: 'draw your own' })).toBeVisible();
  // one press too many is not the end of it
  await page.goBack();
  await expect(page.locator('.map-branch')).toHaveCount(6);
  for (const url of asked.filter((url) => url.startsWith('http'))) expect(url).not.toMatch(/chapter|offer|sam/);
});

test('another link put in the same address opens that fork', async ({ page }) => {
  await completeFork(page);
  await page.evaluate((hash) => { location.hash = hash; }, WHERE_TO_EAT);
  await heading(page, 'where to eat');
  await expect(page.locator('main')).toContainText('somebody is deciding this, and wants your marks too.');
  expect(new URL(page.url()).hash).toBe('');
  await page.goBack();
  await expect(page.locator('.map-branch')).toHaveCount(3);
});

test('a link opened over a map puts the map away, and opened again it goes on with what was marked', async ({ page }) => {
  await completeFork(page);
  await page.goto('/lab/');
  await page.goto(`/lab/fork/${WHERE_TO_EAT}`);
  await heading(page, 'where to eat');
  await press(page, 'mark the three');
  await markOne(page, [10, 90, ink]);
  await page.goto('/lab/');
  await page.goto(`/lab/fork/${WHERE_TO_EAT}`);
  await heading(page, 'in');
  await expect(pull(page)).toHaveValue('10');
  await press(page, 'start over');
  await press(page, 'bring back “choose the next chapter”');
  await expect(page.locator('.map-branch')).toHaveCount(3);
  // your own link, opened in your own tab, asks for a second set and keeps the first
  await page.evaluate(() => {
    const [{ decision, futures, marks, on }] = JSON.parse(sessionStorage.getItem('fork.v2')!);
    const q = new URLSearchParams([['decide', decision], ...futures.map((way: string) => ['way', way]), ['marks', marks.map((m: Record<string, unknown>) => `${m.pull}.${m.miss}.${m.reversibility}`).join('-')], ['on', on]]);
    location.hash = `#${q}`;
  });
  await expect(page.getByRole('button', { name: 'mark the three' })).toBeVisible();
  await press(page, 'bring back “choose the next chapter”');
  await expect(page.locator('.map-branch')).toHaveCount(3);
});

test('a link that was cut short says so, and leaves a map that is there alone', async ({ page }) => {
  await page.goto(`/lab/fork/${WHERE_TO_EAT.slice(0, 60)}`);
  await heading(page, 'fork');
  await expect(page.locator('main')).toContainText('the link was cut short on its way here');
  await reload(page);
  await expect(page.locator('main')).not.toContainText('cut short');
  await completeFork(page);
  await page.evaluate((hash) => { location.hash = hash; }, WHERE_TO_EAT.slice(0, 60));
  await expect(page.locator('main')).toContainText('the link was cut short on its way here');
  await press(page, 'bring back “choose the next chapter”');
  await expect(page.locator('.map-branch')).toHaveCount(3);
});

test('where an app will not let a page copy, the link is there to copy by hand', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }));
  await completeFork(page);
  await press(page, 'copy the link');
  const field = page.getByRole('textbox', { name: 'the link' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(/^https:\/\/adrianlumley\.co\/lab\/fork\/#decide=choose\+the\+next\+chapter&/);
  // and not any longer once it says something else
  await page.getByRole('textbox', { name: 'your name (optional)' }).fill('sam');
  await expect(field).toBeHidden();
  await press(page, 'copy the link');
  await expect(field).toHaveValue(/&by=sam$/);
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
  await reload(page);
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

test('printed, the map is the one that was on the screen', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only chromium prints from a test');
  await completeFork(page);
  // drawn again for the narrower paper, it came out taller than the pages that had been counted for it
  await page.evaluate(() => { new MutationObserver(() => Object.assign(window, { redrawn: true })).observe(document.querySelector('.fork-map')!, { childList: true }); });
  await page.pdf({ format: 'A4', margin: { top: '1cm', right: '1cm', bottom: '1cm', left: '1cm' } });
  expect(await page.evaluate(() => 'redrawn' in window)).toBe(false);
});

test('with the system’s own colours, nothing on a map is dark on dark', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only chromium can be asked for them');
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark', reducedMotion: 'reduce' });
  for (const where of ['', WHERE_TO_EAT.replace(/$/, '&marks=90.80.pencil-10.20.ink-50.60.pencil&on=2027-01-02')]) {
    await page.goto('/lab/');
    await page.goto(`/lab/fork/${where}`);
    const faint = await page.evaluate(() => {
      const light = (colour: string) => { const [red, green, blue] = colour.match(/[\d.]+/g)!.map((n) => (Number(n) / 255) ** 2.2); return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue! + 0.05; };
      const paper = light(getComputedStyle(document.body).backgroundColor.replace('rgba(0, 0, 0, 0)', getComputedStyle(document.documentElement).backgroundColor));
      return [...document.querySelectorAll('.fork-map text, .fork-map [stroke]')]
        .map((part) => [part.getAttribute('class'), getComputedStyle(part)[part.tagName === 'text' ? 'fill' : 'stroke']] as const)
        .filter(([, colour]) => { const ratio = light(colour) / paper; return Math.max(ratio, 1 / ratio) < 3; });
    });
    expect(faint).toEqual([]);
  }
});

test('the picture holds the longest words there can be', async ({ page }) => {
  await page.goto('/lab/fork/');
  const marks = (text: string) => text.split('-').map((mark) => { const [pull, miss, reversibility] = mark.split('.'); return { pull, miss, reversibility, pullSet: true, missSet: true }; });
  const long = { decision: '我应该现在就离开这份做了十年的工作'.repeat(5), futures: ['留'.repeat(32), 'W'.repeat(32), 'selling all of it to the partner'], marks: marks('92.12.ink-24.94.pencil-58.52.pencil'), on: '2027-01-02', by: 'W'.repeat(12) };
  for (const first of [null, { marks: marks('12.92.pencil-94.24.ink-10.90.ink'), on: '2026-12-01', by: 'M'.repeat(12) }]) {
    const { height, outside, written, words } = await page.evaluate(async (state) => {
      const from = '/lab/fork/fork-logic.js';
      const { drawExportCanvas, normalizeState } = await import(from);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      // where every piece of text comes to stand, in whatever fonts this machine has
      const written: Array<Record<'left' | 'right' | 'top' | 'bottom' | 'size', number> & { text: string }> = [];
      const write = ctx.fillText;
      ctx.fillText = (text, x, y) => {
        const { a, d, e, f } = ctx.getTransform();
        const ink = ctx.measureText(text);
        written.push({ text, size: a * Number.parseFloat(/[\d.]+px/.exec(ctx.font)![0]), left: e + a * (x - ink.actualBoundingBoxLeft), right: e + a * (x + ink.actualBoundingBoxRight), top: f + d * (y - ink.actualBoundingBoxAscent), bottom: f + d * (y + ink.actualBoundingBoxDescent) });
        write.call(ctx, text, x, y);
      };
      drawExportCanvas(canvas, state);
      const inked = (x: number, y: number, width: number, height: number) => ctx.getImageData(x, y, width, height).data.filter((value, i) => i % 4 === 0 && value < 200).length;
      const { decision, futures, by, first } = normalizeState(state);
      return { height: canvas.height, written, words: [decision, ...futures, ...(first ? [by, first.by] : [])] as string[], outside: inked(1000, 0, 80, canvas.height) + inked(0, 0, 80, canvas.height) + inked(0, canvas.height - 24, 1080, 24) };
    }, { ...long, first });
    expect(outside, 'nothing in the margins').toBe(0);
    expect(height).toBeGreaterThan(1350);
    const plain = (text: string) => text.replaceAll(' ', '');
    const all = plain(written.map(({ text }) => text).join(''));
    for (const each of words) expect(all).toContain(plain(each));
    // a slanted word leans over the comma after it by a pixel or two
    expect(written.flatMap((one, i) => written.slice(i + 1)
      .filter((other) => Math.min(one.right, other.right) - Math.max(one.left, other.left) > 5 && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1)
      .map((other) => `${one.text} runs into ${other.text}`))).toEqual([]);
    // a phone shows it a third as large, and every word of it can still be read there
    expect(Math.min(...written.map(({ size }) => size))).toBeGreaterThan(20);
    // and however much there is to say, the map keeps its height, and so does each of three
    const [hard, barely] = ['hard', 'barely'].map((end) => written.find(({ text }) => text === end)!);
    expect(barely!.top - hard!.bottom).toBeGreaterThan(first ? 180 : 250);
  }
});
