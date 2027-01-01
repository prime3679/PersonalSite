import { expect, test, type Page } from '@playwright/test';
import { promises as fs } from 'node:fs';

const paper = (page: Page) => page.getByRole('application', { name: 'the paper' });
const tool = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
// there is not always room for all of its name
const example = (page: Page) => page.getByRole('button', { name: /example$/ });
const AN_EXAMPLE = /^this one is an example\./;
const strokes = (page: Page) => page.evaluate(() => { dispatchEvent(new Event('pagehide')); return JSON.parse(sessionStorage.getItem('ink.v1')!).drawing.strokes.length as number; });

// the paper, brought down to squares: how dark each of them is, from 0 to 100
const tones = (page: Page, across = 48) => page.evaluate((across) => {
  const canvas = document.getElementById('paper') as HTMLCanvasElement;
  const down = Math.round((across * canvas.height) / canvas.width);
  const small = Object.assign(document.createElement('canvas'), { width: across, height: down }).getContext('2d', { willReadFrequently: true })!;
  small.imageSmoothingQuality = 'high';
  small.drawImage(canvas, 0, 0, across, down);
  const { data } = small.getImageData(0, 0, across, down);
  return Array.from({ length: across * down }, (_, i) => Math.round(100 - data[i * 4]! / 2.39));
}, across);
const painted = async (page: Page) => (await tones(page)).filter((tone) => tone > 12).length;
// while ink runs the page has always asked for the next frame. when it has not, the
// paper is dry. two looks that are the same are not enough: a slow machine may not
// have put anything on the paper yet
const counted = () => {
  const ask = window.requestAnimationFrame.bind(window);
  Object.assign(window, { asked: 0 });
  const count = window as unknown as { asked: number };
  window.requestAnimationFrame = (run) => { count.asked += 1; return ask((time) => { count.asked -= 1; run(time); }); };
};
async function dry(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { asked: number }).asked), { intervals: [100], timeout: 25_000 }).toBe(0);
  return tones(page);
}

async function drag(page: Page, way: [number, number][]) {
  await page.mouse.move(...way[0]!);
  await page.mouse.down();
  for (const place of way.slice(1)) { await page.mouse.move(...place); await page.waitForTimeout(16); }
  await page.mouse.up();
}
const line = (x0: number, y0: number, x1: number, y1: number, steps = 14): [number, number][] => Array.from({ length: steps + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps]);

// with reduced motion the ink dries at once, which is also the quickest way to look at it
async function still(page: Page, hash = '') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(counted);
  await page.goto(`/lab/ink-field/${hash}`);
  return dry(page);
}

test('the sheet is paper before there is ink on it, and never black', async ({ page }) => {
  // the page's own script has run by now, and the first frame has not been drawn
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const one = document.createElement('canvas').getContext('2d')!;
    one.drawImage(document.getElementById('paper') as HTMLCanvasElement, 0, 0, 1, 1);
    Object.assign(window, { first: [...one.getImageData(0, 0, 1, 1).data] });
  }));
  await page.goto('/lab/ink-field/');
  const first = await page.evaluate(() => (window as unknown as { first: number[] }).first);
  // the plain colour of paper, or the grain of it where a frame was quicker than we were
  for (const [i, tone] of [232, 222, 203].entries()) expect(Math.abs(first[i]! - tone)).toBeLessThan(12);
});

test('a new sheet paints itself, and can be painted on, undone and cleared', async ({ page }) => {
  const opening = await still(page);
  expect(opening.filter((tone) => tone > 12).length).toBeGreaterThan(10);
  // most of it is paper
  expect(opening.filter((tone) => tone > 12).length / opening.length).toBeLessThan(0.45);

  await tool(page, 'clear').click();
  await expect.poll(() => painted(page)).toBe(0);

  const { width, height } = page.viewportSize()!;
  await drag(page, line(width * 0.3, height * 0.4, width * 0.6, height * 0.5));
  const mine = await dry(page);
  const [across, down] = [48, Math.round((48 * height) / width)];
  // the darkest of the nine squares around a place: a line can run between two of them
  const at = (x: number, y: number) => {
    const [column, row] = [Math.floor((x / width) * across), Math.floor((y / height) * down)];
    return Math.max(...[-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => mine[(row + i) * across + column + j]!)));
  };
  expect(at(width * 0.45, height * 0.45), 'ink under the brush').toBeGreaterThan(40);
  expect(at(width * 0.9, height * 0.1), 'and none where nobody painted').toBeLessThan(6);

  await tool(page, 'undo').click();
  await expect.poll(() => painted(page)).toBe(0);
  // what was cleared comes back whole
  await tool(page, 'undo').click();
  expect(await dry(page)).toEqual(opening);

  await example(page).click();
  await expect.poll(() => tones(page)).not.toEqual(opening);
});

test('the first stroke is on clean paper, and takes one undo', async ({ page }) => {
  const opening = await still(page);
  const how = page.locator('#how');
  await expect(how).toHaveText(AN_EXAMPLE);
  const { width, height } = page.viewportSize()!;
  await drag(page, line(width * 0.3, height * 0.6, width * 0.5, height * 0.6));
  const mine = await dry(page);
  expect(await strokes(page)).toBe(1);
  await expect(how).toBeHidden();
  await drag(page, line(width * 0.6, height * 0.3, width * 0.6, height * 0.5));
  await dry(page);
  expect(await strokes(page), 'the next one is beside it').toBe(2);
  await tool(page, 'undo').click();
  expect(await dry(page)).toEqual(mine);
  await tool(page, 'undo').click();
  expect(await dry(page)).toEqual(opening);
  await expect(how).toHaveText(AN_EXAMPLE);
  await expect(how).toBeVisible();
  await tool(page, 'undo').click();
  await expect(page.getByRole('status')).toHaveText('there is nothing to undo.');
  expect(await dry(page)).toEqual(opening);
  // and it is all still so after a reload
  await drag(page, line(width * 0.3, height * 0.6, width * 0.5, height * 0.6));
  await dry(page);
  await page.reload();
  await dry(page);
  expect(await strokes(page)).toBe(1);
  await tool(page, 'undo').click();
  expect(await dry(page)).toEqual(opening);
});

// one that runs for several seconds, and one that is undone while another is wet
test('a stroke undone while the rest is wet leaves the rest as it was', async ({ page }) => {
  await page.addInitScript(counted);
  await page.goto('/lab/ink-field/');
  await tool(page, 'clear').click();
  const { width, height } = page.viewportSize()!;
  await drag(page, line(width * 0.2, height * 0.4, width * 0.45, height * 0.35));
  await drag(page, line(width * 0.5, height * 0.3, width * 0.7, height * 0.6));
  await tool(page, 'undo').click();
  const left = await dry(page);
  expect(await strokes(page)).toBe(1);
  // the same drawing, painted from the beginning
  await page.reload();
  expect(await dry(page)).toEqual(left);
});

test('a drawing outlives a turned phone and a reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await still(page);
  await drag(page, line(80, 600, 300, 640));
  const upright = await dry(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => page.evaluate(() => { const { width, height } = document.getElementById('paper') as HTMLCanvasElement; return width > height; })).toBe(true);
  await dry(page);
  // a stroke of a third of its length, in squares that are small enough for it
  expect((await tones(page, 120)).filter((tone) => tone > 12).length, 'still there on its side').toBeGreaterThan(8);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => { const { width, height } = document.getElementById('paper') as HTMLCanvasElement; return width < height; })).toBe(true);
  expect(await dry(page)).toEqual(upright);
  await page.reload();
  expect(await dry(page)).toEqual(upright);

  // also one that goes down under the tools, and when the page is opened again in between
  await drag(page, line(120, 560, 260, 836));
  const low = await dry(page);
  const there = await lies(page);
  for (const reloads of [false, true]) {
    await turn(page, 844, 390);
    if (reloads) { await page.reload(); await dry(page); }
    expect(await turn(page, 390, 844)).toEqual(low);
    expect(await lies(page)).toEqual(there);
  }
  // and when it was painted on there, all of that is here as well
  await turn(page, 844, 390);
  await drag(page, line(700, 100, 760, 200));
  await turn(page, 390, 844);
  const { x, scale } = await lies(page);
  const beside = (await drawing(page)).strokes.at(-1)!.slice(1) as [number, number, number][];
  for (const [place] of beside) expect(x + place * scale).toBeLessThan(390);
});

// the ring that shows where the keyboard has the brush begins at 0, 0. it says where that
// is on the screen, and how large a unit
const ring = (page: Page) => page.locator('#tip').evaluate((node) => (node as HTMLElement).style.translate.split(' ').map(parseFloat) as [number, number]);
async function lies(page: Page) {
  await paper(page).focus();
  await page.keyboard.press('ArrowRight');
  const [right] = await ring(page);
  await page.keyboard.press('ArrowLeft');
  const [x, y] = await ring(page);
  await paper(page).evaluate((node) => (node as HTMLElement).blur());
  return { x, y, scale: (right - x) / 32 };
}
async function turn(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await expect.poll(() => page.evaluate(() => { const { width, height } = document.getElementById('paper') as HTMLCanvasElement; return width / height; })).toBeCloseTo(width / height, 1);
  return dry(page);
}

// how dark it is along each side of the print: top, right, bottom and left
async function sides(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^save/ }).click()]);
  const file = (await fs.readFile((await download.path())!)).toString('base64');
  const plain = await page.context().newPage();
  const found = await plain.evaluate(async (file) => {
    const image = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${file}`)).blob());
    const [across, down] = [100, Math.round((100 * image.height) / image.width)];
    const small = Object.assign(document.createElement('canvas'), { width: across, height: down }).getContext('2d')!;
    small.imageSmoothingQuality = 'high';
    small.drawImage(image, 0, 0, across, down);
    return [[0, 0, across, 1], [across - 1, 0, 1, down], [0, down - 1, across, 1], [0, 0, 1, down]].map(([x, y, w, h]) => {
      const { data } = small.getImageData(x!, y!, w!, h!);
      return Array.from({ length: data.length / 4 }, (_, i) => Math.round(100 - data[i * 4]! / 2.39));
    });
  }, file);
  await plain.close();
  return found;
}
type Drawing = { wide: number; tall: number; strokes: [number, ...[number, number, number][]][] };
const drawing = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('ink.v1')!).drawing as Drawing);

test('paper that was painted on beside the sheet comes along, and goes again with an undo', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0.5; });
  await page.setViewportSize({ width: 390, height: 664 });
  await still(page);
  await tool(page, 'clear').click();
  await drag(page, line(120, 300, 260, 330));
  const upright = await dry(page);
  const before = await lies(page);

  // on its side there is paper left and right of the sheet
  await turn(page, 664, 390);
  const there = await lies(page);
  await drag(page, line(450, 110, 560, 160));
  const both = await dry(page);
  // and on that screen nothing moves when it is opened again
  await page.reload();
  expect(await dry(page)).toEqual(both);
  expect(await lies(page)).toEqual(there);

  await turn(page, 390, 664);
  const after = await lies(page);
  const { wide, strokes: [, beside] } = await drawing(page);
  const last = after.x + (beside!.at(-1) as number[])[0]! * after.scale;
  expect(after.x - (wide / 2) * after.scale, 'no paper on the side where nobody painted').toBeCloseTo(0, 0);
  expect(last, 'the end of the stroke, and the paper around it').toBeLessThan(390 - 30 * after.scale);
  expect(last).toBeGreaterThan(390 - 120 * after.scale);

  // the print is cut where the sheet is, and not through the stroke
  const [, right] = await sides(page);
  expect(Math.max(...right!), 'the right edge of the print is paper').toBeLessThan(30);

  // and the ring of the keyboard is where the brush is, also when the sheet has changed under it
  await paper(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await dry(page)).toEqual(upright);
  expect((await ring(page))[0]).toBeCloseTo(before.x + 32 * before.scale, 1);
  await page.keyboard.press('ArrowLeft');
  expect(await lies(page), 'as large as it was').toEqual(before);
});

test('what is painted along the edge of the sheet is not cut in the print', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0.5; });
  await page.setViewportSize({ width: 390, height: 664 });
  await still(page);
  await tool(page, 'clear').click();
  const { x, y, scale } = await lies(page);
  const { wide, tall } = await drawing(page);
  const [side, foot] = [(wide / 2) * scale, (tall / 2) * scale];
  // from the right, where the link at the top is not in the way
  for (const edge of [y + foot - 1, y - foot + 1]) await drag(page, line(x + side * 0.6, edge, x - side * 0.6, edge));
  await dry(page);
  expect(await strokes(page)).toBe(2);
  // a fine line may run off the paper, and the stroke itself may not
  const [top, , bottom] = await sides(page);
  for (const side of [top!, bottom!]) expect(side.filter((tone) => tone > 30).length / side.length, 'how much of that side is ink').toBeLessThan(0.3);
});

test('a drawing that goes down to the foot of a phone has not moved after a reload, and is clear of the tools on another screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await still(page);
  await tool(page, 'clear').click();
  // a finger does not stop where the sheet ends. it goes on under the tools
  await drag(page, line(60, 480, 330, 655));
  const there = await dry(page);
  const before = await lies(page);
  await page.reload();
  expect(await dry(page)).toEqual(there);
  expect(await lies(page)).toEqual(before);

  await turn(page, 1280, 800);
  const { y, scale } = await lies(page);
  const [[, ...stroke]] = (await drawing(page)).strokes as [[number, ...[number, number, number][]]];
  const lowest = Math.max(...stroke.map(([, down]) => down));
  expect(lowest * before.scale + before.y, 'it did go under them').toBeGreaterThan(640);
  const tools = (await tool(page, 'undo').boundingBox())!;
  expect(y + (lowest + 17) * scale, 'all of it can be seen').toBeLessThan(tools.y);

  expect(await turn(page, 390, 664)).toEqual(there);
});

// a window often has another shape than the sheet: a phone that was turned, a link from
// somebody else. in the same window a drawing lies where it was, whatever was painted there
test('a drawing has not moved after a reload, in a window of any shape', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0.5; });
  await page.setViewportSize({ width: 390, height: 664 });
  await still(page);
  await tool(page, 'clear').click();
  await drag(page, line(120, 300, 260, 330));
  await dry(page);
  await turn(page, 664, 390);
  const clear = await lies(page);
  // down under the tools, twice, and by a mouse that leaves the window
  for (const way of [line(300, 200, 360, 385), line(200, 200, 250, 388), line(560, 120, 860, 100)]) {
    await drag(page, way);
    const there = await dry(page);
    expect(await lies(page), 'nothing moves while it is painted on').toEqual(clear);
    await page.reload();
    expect(await dry(page)).toEqual(there);
    expect(await lies(page)).toEqual(clear);
  }
  // nor has one that was put away
  const there = await dry(page);
  await tool(page, 'clear').click();
  await dry(page);
  await page.reload();
  await dry(page);
  await tool(page, 'undo').click();
  expect(await dry(page)).toEqual(there);
  expect(await lies(page)).toEqual(clear);
  // and the strokes come off one by one, as they would have before
  await tool(page, 'undo').click();
  await dry(page);
  expect(await strokes(page)).toBe(3);
  expect(await lies(page)).toEqual(clear);
});

// every browser lets a page copy; only chromium lets a test read what it copied
test('a copied link paints the same drawing again', async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { Object.assign(window, { copied: text }); } } });
  });
  await still(page);
  const { width, height } = page.viewportSize()!;
  await drag(page, line(width * 0.2, height * 0.6, width * 0.5, height * 0.3));
  const mine = await dry(page);
  await tool(page, 'copy link').click();
  await expect(page.getByRole('status')).toHaveText('copied. the link paints this drawing again, wherever it is opened.');
  const link = new URL(await page.evaluate(() => (window as unknown as { copied: string }).copied));
  expect(link.pathname).toBe('/lab/ink-field/');

  const other = await browser.newPage({ viewport: { width, height }, baseURL: new URL(page.url()).origin, ignoreHTTPSErrors: true });
  const theirs = await still(other, link.hash);
  expect(theirs).toEqual(mine);
  await expect(other.getByText('somebody painted this and sent it to you. add to it, or clear it and paint your own.')).toBeVisible();
  expect(new URL(other.url()).hash).toBe('');

  // opened where somebody has a drawing of their own, that one is an undo away. in the
  // same page, and from another one
  await tool(other, 'clear').click();
  await drag(other, line(width * 0.6, height * 0.5, width * 0.8, height * 0.5));
  const theirOwn = await dry(other);
  for (const open of [() => other.evaluate((hash) => { location.hash = hash; }, link.hash), async () => { await other.goto('/lab/'); await other.goto(`/lab/ink-field/${link.hash}`); }]) {
    await open();
    await expect(other.getByText('undo to go back to your own.')).toBeVisible();
    expect(await dry(other)).toEqual(mine);
    await tool(other, 'undo').click();
    expect(await dry(other)).toEqual(theirOwn);
  }
  // also when the link is opened twice, and after a reload
  for (let i = 0; i < 2; i += 1) { await other.goto('/lab/'); await other.goto(`/lab/ink-field/${link.hash}`); }
  await expect(other.getByText('undo to go back to your own.')).toBeVisible();
  await other.reload();
  expect(await dry(other)).toEqual(mine);
  await tool(other, 'undo').click();
  expect(await dry(other)).toEqual(theirOwn);

  // and one that lost its end says so
  await other.goto(`/lab/ink-field/${link.hash.slice(0, -12)}`);
  await expect(other.getByText('the link was cut short, and part of it is missing.')).toBeVisible();
  await other.close();
});

// how somebody tries a link: in the tab where they copied it
test('a link to your own drawing leaves it yours to undo', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { Object.assign(window, { copied: text }); } } });
  });
  const { width, height } = page.viewportSize()!;
  await still(page);
  await tool(page, 'clear').click();
  await drag(page, line(width * 0.2, height * 0.25, width * 0.4, height * 0.3));
  const older = await dry(page);
  await tool(page, 'clear').click();
  await drag(page, line(width * 0.3, height * 0.5, width * 0.6, height * 0.45));
  const one = await dry(page);
  const ways = [
    (hash: string) => page.evaluate((hash) => { location.hash = hash; }, hash),
    async (hash: string) => { await page.goto('/lab/'); await page.goto(`/lab/ink-field/${hash}`); },
  ];
  for (const open of ways) {
    await drag(page, line(width * 0.6, height * 0.3, width * 0.7, height * 0.5));
    const both = await dry(page);
    await tool(page, 'copy link').click();
    const { hash } = new URL(await page.evaluate(() => (window as unknown as { copied: string }).copied));
    // and once more: it is still nobody else's
    for (let i = 0; i < 2; i += 1) {
      await open(hash);
      await expect(page.locator('#how')).toHaveText('this one is yours. whoever opens the link sees it painted like this.');
      expect(await dry(page)).toEqual(both);
    }
    await tool(page, 'undo').click();
    expect(await dry(page), 'the last stroke, and no more').toEqual(one);
  }
  await tool(page, 'undo').click();
  await expect.poll(() => painted(page)).toBe(0);
  await tool(page, 'undo').click();
  expect(await dry(page), 'the sheet before it').toEqual(older);

  // with a slider somewhere else it is another drawing, and that one is not lost either
  await tool(page, 'copy link').click();
  const { hash } = new URL(await page.evaluate(() => (window as unknown as { copied: string }).copied));
  await tool(page, 'settings').click();
  await page.getByRole('slider', { name: 'turbulence' }).fill('95');
  const wild = await dry(page);
  expect(wild).not.toEqual(older);
  await page.evaluate((hash) => { location.hash = hash; }, hash);
  await expect(page.getByText('undo to go back to your own.')).toBeVisible();
  expect(await dry(page)).toEqual(older);
  await tool(page, 'undo').click();
  expect(await dry(page)).toEqual(wild);
});

test('where a page may not copy, the link can be taken by hand, and a broken one is a new sheet', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) } });
  });
  const opening = await still(page, '#seed=nonsense&strokes=1');
  expect(opening.filter((tone) => tone > 12).length).toBeGreaterThan(10);
  await tool(page, 'copy link').click();
  const field = page.getByRole('textbox', { name: 'the link to this drawing' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(/\/lab\/ink-field\/#seed=\d{4}&/);
  // and it goes when it is no longer the link to what is on the paper
  await tool(page, 'settings').click();
  await page.getByRole('slider', { name: 'drift' }).fill('80');
  await expect(field).toBeHidden();
});

test('the sliders paint the same strokes again in other water', async ({ page }) => {
  const usual = await still(page);
  const painted = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('ink.v1')!).drawing.strokes);
  const before = await painted();
  await tool(page, 'settings').click();
  await expect(tool(page, 'settings')).toHaveAttribute('aria-expanded', 'true');
  const turbulence = page.getByRole('slider', { name: 'turbulence' });
  await turbulence.fill('95');
  await expect.poll(() => tones(page)).not.toEqual(usual);
  await dry(page);
  expect(await painted()).toEqual(before);
  await turbulence.fill('45');
  expect(await dry(page)).toEqual(usual);
});

test('the print is a foot long at 300 to the inch, whatever the screen', async ({ page }) => {
  await still(page);
  const [download] = await Promise.all([page.waitForEvent('download'), tool(page, 'save print').click()]);
  expect(download.suggestedFilename()).toMatch(/^ink-field-\d{4}\.jpg$/);
  const bytes = await fs.readFile((await download.path())!);
  // the size is in the first start-of-frame marker of a jpeg
  let at = 2;
  while (bytes[at] === 0xff && !(bytes[at + 1]! >= 0xc0 && bytes[at + 1]! <= 0xc3)) at += 2 + bytes.readUInt16BE(at + 2);
  expect(Math.max(bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 7))).toBe(3600);
  await expect(page.getByRole('status')).toHaveText(/^downloading ink-field-\d{4}\.jpg\.$/);
});

// two fingers zoom the page. the first of them lands a moment before the browser knows
test('the first finger of a pinch leaves nothing behind, and a stroke cut short later stays', async ({ page }) => {
  const opening = await still(page);
  const finger = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, bubbles: true };
  await paper(page).evaluate((canvas, finger) => {
    canvas.setPointerCapture = () => {};
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...finger, clientX: 200, clientY: 200 }));
    canvas.dispatchEvent(new PointerEvent('pointermove', { ...finger, clientX: 206, clientY: 204 }));
    canvas.dispatchEvent(new PointerEvent('pointercancel', finger));
  }, finger);
  expect(await dry(page)).toEqual(opening);

  await paper(page).evaluate(async (canvas, finger) => {
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...finger, clientX: 200, clientY: 200 }));
    for (let i = 1; i < 40; i += 1) {
      await new Promise((done) => setTimeout(done, 16));
      canvas.dispatchEvent(new PointerEvent('pointermove', { ...finger, clientX: 200 + i * 5, clientY: 200 }));
    }
    canvas.dispatchEvent(new PointerEvent('pointercancel', finger));
  }, finger);
  await dry(page);
  expect(await strokes(page)).toBe(1);
  await expect(page.locator('#how')).toBeHidden();
});

// the hand rests on the glass before the pen does
test('a pen takes the brush from the hand beside it', async ({ page }) => {
  await still(page);
  const places = await paper(page).evaluate(async (canvas) => {
    canvas.setPointerCapture = () => {};
    const send = (type: string, pointerType: string, clientX: number, clientY: number) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: pointerType === 'pen' ? 2 : 1, pointerType, isPrimary: true, button: 0, buttons: 1, bubbles: true, clientX, clientY }));
    const rest = () => new Promise((done) => setTimeout(done, 16));
    send('pointerdown', 'touch', 320, 420);
    for (let i = 0; i < 5; i += 1) await rest();
    send('pointerdown', 'pen', 100, 200);
    for (let i = 0; i < 15; i += 1) { send('pointermove', 'pen', 100 + i * 8, 200); send('pointermove', 'touch', 320, 421); await rest(); }
    send('pointerup', 'pen', 220, 200);
    send('pointerup', 'touch', 320, 421);
    // and a finger that lands a moment later is that hand again
    send('pointerdown', 'touch', 330, 430);
    for (let i = 0; i < 5; i += 1) await rest();
    send('pointerup', 'touch', 330, 430);
    return (JSON.parse(sessionStorage.getItem('ink.v1')!).drawing.strokes as number[][][]).map((stroke) => stroke.length - 1);
  });
  expect(places).toHaveLength(1);
  expect(places[0], 'a line, and not the heel of a hand').toBeGreaterThan(3);
});

test('a keyboard can pour and paint', async ({ page }) => {
  await still(page);
  await tool(page, 'clear').click();
  await expect.poll(() => painted(page)).toBe(0);
  await paper(page).focus();
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter', { delay: 120 });
  await expect(page.getByRole('status')).toHaveText('1 stroke on the paper.');
  expect((await dry(page)).filter((tone) => tone > 12).length).toBeGreaterThan(0);
  await page.keyboard.down('Shift');
  for (let i = 0; i < 8; i += 1) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(30); }
  await page.keyboard.up('Shift');
  await expect(page.getByRole('status')).toHaveText('2 strokes on the paper.');
  const places = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ink.v1')!).drawing.strokes[1].length);
  expect(places, 'a stroke, and not a drop').toBeGreaterThan(4);
  // and the focus is not caught in the paper
  await page.keyboard.press('Tab');
  await expect(tool(page, 'undo')).toBeFocused();
});

// where the brush was on one sheet can be far off the next one
test('the ring of the keyboard is on the paper, whatever sheet that is', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await still(page);
  const pour = async () => {
    await tool(page, 'clear').click();
    await expect.poll(() => painted(page)).toBe(0);
    await paper(page).focus();
    await page.keyboard.press('Enter', { delay: 120 });
    await expect(page.getByRole('status')).toHaveText('1 stroke on the paper.');
    const [x, y] = await ring(page);
    const { width, height } = page.viewportSize()!;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(width);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(height);
    expect((await dry(page)).filter((tone) => tone > 12).length, 'and so is the ink').toBeGreaterThan(0);
  };
  await tool(page, 'clear').click();
  await paper(page).focus();
  for (let i = 0; i < 18; i += 1) await page.keyboard.press('ArrowRight');
  await turn(page, 390, 844);
  await pour();
  // and from the foot of a tall sheet to a low one
  for (let i = 0; i < 24; i += 1) await page.keyboard.press('ArrowDown');
  await turn(page, 1280, 800);
  await pour();
});

test.describe('with the screen turned by hand', () => {
  // the test decides how often the screen is drawn, and how much time that is
  const turn = (page: Page, seconds: number, rate: number) => page.evaluate(([seconds, rate]) => (window as unknown as { turn: (s: number, r: number) => number }).turn(seconds!, rate!), [seconds, rate]);
  const byHand = async (page: Page) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await page.addInitScript(() => {
      let time = 0;
      let due: FrameRequestCallback[] = [];
      window.requestAnimationFrame = (run) => due.push(run);
      performance.now = () => time;
      Math.random = () => 0.5;
      Object.assign(window, { turn: (seconds: number, rate: number) => {
        let drawn = 0;
        for (let i = 0; i < seconds * rate; i += 1) {
          time += 1000 / rate;
          const now = due;
          due = [];
          drawn += now.length;
          for (const run of now) run(time);
        }
        return drawn;
      } });
    });
    return page;
  };

  test('ink runs as fast on a quick screen as on a slow one', async ({ page, browser }) => {
    await byHand(page);
    await page.goto('/lab/ink-field/');
    await turn(page, 3, 60);
    const slow = await tones(page);
    expect(slow.filter((tone) => tone > 12).length).toBeGreaterThan(10);
    // in a window of its own, or it would go on with the drawing above
    const other = await byHand(await browser.newPage({ ignoreHTTPSErrors: true }));
    await other.goto(page.url());
    await turn(other, 1.5, 120);
    expect(await tones(other), 'halfway there').not.toEqual(slow);
    await turn(other, 1.5, 120);
    const quick = await tones(other);
    expect(Math.max(...quick.map((tone, i) => Math.abs(tone - slow[i]!))), 'a tick more or less').toBeLessThanOrEqual(3);
    await other.close();
  });

  test('a drawing that somebody sent is there in six seconds, also after a reload in the middle', async ({ page }) => {
    await byHand(page);
    // twenty drops, a second and a half apart
    await page.goto('/lab/ink-field/');
    const hash = await page.evaluate(async () => {
      const path = '/lab/ink-field/ink.js';
      const { inkLink } = await import(path) as { inkLink: (drawing: object) => string };
      return inkLink({ seed: 9, strokes: Array.from({ length: 20 }, (_, i) => [i * 90, [(i % 5) * 120 - 240, Math.floor(i / 5) * 120 - 180, 4]]) });
    });
    const far = () => page.evaluate(() => { dispatchEvent(new Event('pagehide')); return (JSON.parse(sessionStorage.getItem('ink.v1')!) as { now: number }).now; });
    await page.goto(`/lab/ink-field/${hash}`);
    await page.reload();
    await turn(page, 3, 60);
    expect(await far()).toBeGreaterThan(700);
    expect(await far()).toBeLessThan(1200);
    await page.reload();
    await turn(page, 6.1, 60);
    expect(await far()).toBeGreaterThan(19 * 90);
  });

  test('it dries, and two minutes later the paper is still paper', async ({ page }) => {
    await byHand(page);
    await page.goto('/lab/ink-field/');
    await turn(page, 20, 30);
    const then = await tones(page);
    expect(then.filter((tone) => tone < 8).length / then.length).toBeGreaterThan(0.6);
    expect(await turn(page, 120, 30), 'nothing is drawn when nothing moves').toBe(0);
    expect(await tones(page)).toEqual(then);
  });
});

for (const [width, height] of [[320, 200], [320, 568], [390, 844], [568, 320], [844, 390], [1280, 800]] as const) {
  test(`every tool can be reached at ${width}x${height}, and none lies over another`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await still(page);
    const back = (await page.getByRole('link', { name: 'back to lab' }).boundingBox())!;
    await tool(page, 'settings').click();
    const boxes = [];
    for (const name of ['undo', 'clear', /example$/, 'settings', /^save/, 'copy link']) {
      const button = page.getByRole('button', { name, exact: typeof name === 'string' });
      // a real press: it fails if anything else is on top
      await button.click({ trial: true });
      boxes.push((await button.boundingBox())!);
    }
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const other of boxes) if (other !== box) expect(box.x + box.width <= other.x || other.x + other.width <= box.x || box.y + box.height <= other.y || other.y + other.height <= box.y).toBe(true);
    }
    for (const name of ['turbulence', 'drift', 'ink', 'red']) await page.getByRole('slider', { name, exact: true }).click({ trial: true });
    const panel = (await page.getByRole('form', { name: 'settings' }).boundingBox())!;
    expect(panel.y, 'clear of the link').toBeGreaterThanOrEqual(back.y + back.height);
    expect(panel.y + panel.height).toBeLessThanOrEqual(Math.min(...boxes.map((box) => box.y)));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('with the system’s own colours the sliders can be seen', async ({ browser }) => {
  const context = await browser.newContext({ forcedColors: 'active', colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/lab/ink-field/');
  test.skip(!(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)), 'not in this browser');
  await tool(page, 'settings').click();
  for (const name of ['turbulence', 'drift', 'ink', 'red']) expect(await page.getByRole('slider', { name, exact: true }).evaluate((slider) => getComputedStyle(slider).appearance)).toBe('auto');
  await context.close();
});
