// Pictures for the lab page, made by using the tools.
//
//   node scripts/lab/capture.mjs [origin]      default http://localhost:4400
//
// Nothing is drawn by hand: fork is filled in and left on its map, the price
// tag runs for a real stretch of meeting (on a fast clock), ink field pours.
import { createRequire } from 'node:module';
import sharp from 'sharp';
const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://localhost:4400';
const to = 'public/images/lab';
const size = { width: 1200, height: 750 };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const open = async (path, viewport = size) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2, colorScheme: 'light' });
  // the same pour every time
  await page.addInitScript(() => { let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); });
  await page.clock.install({ time: new Date('2026-03-02T10:00:00') });
  await page.goto(origin + path);
  return page;
};
const save = async (name, png) => {
  for (const w of [800, 1600]) {
    await sharp(png).resize(w).avif({ quality: 58, effort: 6 }).toFile(`${to}/${name}-${w}.avif`);
    await sharp(png).resize(w).webp({ quality: 84, effort: 6 }).toFile(`${to}/${name}-${w}.webp`);
  }
  console.log(name);
};

async function fork() {
  const page = await open('/lab/fork/index.html', { width: 900, height: 1000 });
  const next = (name) => page.getByRole('button', { name, exact: true }).click();
  await next('draw the fork');
  await page.locator('input[name=decision]').fill('where should the path go?');
  await next('next');
  for (const [i, f] of ['around', 'across', 'wait'].entries()) await page.locator(`input[name=future-${i}]`).fill(f);
  await next('next');
  for (const [i, [pull, sting, how]] of [[18, 8, 'ink'], [94, 46, 'pencil'], [44, 90, 'pencil']].entries()) {
    const sliders = page.locator('input[type=range]');
    await sliders.nth(0).fill(String(pull));
    await sliders.nth(1).fill(String(sting));
    await page.locator(`input[value=${how}]`).check();
    await next(i === 2 ? 'draw the map' : 'next');
  }
  await page.clock.runFor(3000);
  await new Promise((r) => setTimeout(r, 4000)); // the lines draw themselves on the real clock
  const box = await page.locator('svg.fork-map').boundingBox();
  await page.addStyleTag({ content: 'h1,.legend,.observations,.margin-question,.actions,.topbar,a{visibility:hidden}' });
  const h = box.width * 0.625;
  const y = box.y - box.width * 0.1; // the drawing fills the top two thirds of its svg
  await save('fork', await page.screenshot({ clip: { x: box.x, y: Math.max(0, y), width: box.width, height: h } }));
}

async function meeting() {
  const page = await open('/lab/meeting-cost/index.html', { width: 720, height: 900 });
  const add = page.getByRole('button', { name: /add|\+/i });
  for (const [i, n] of [[0, 4], [1, 1], [2, 1], [3, 1]]) for (let k = 0; k < n; k++) await add.nth(i).click();
  await page.getByRole('button', { name: /start meeting/i }).click();
  await page.clock.fastForward('31:40');
  await page.clock.runFor(200);
  await new Promise((r) => setTimeout(r, 1800)); // its fade runs on the real clock
  await page.addStyleTag({ content: 'button,a{visibility:hidden}' });
  const at = await page.getByText('$', { exact: true }).first().boundingBox();
  await save('meeting-cost', await page.screenshot({ clip: { x: 0, y: at.y - 160, width: 720, height: 450 } }));
}

async function ink() {
  const page = await open('/lab/ink-field/index.html');
  await page.clock.runFor(2600);
  await page.mouse.click(720, 330);
  await page.clock.runFor(1200);
  await page.getByRole('button', { name: /hide console/i }).click();
  await page.addStyleTag({ content: 'body > *:not(canvas):not(:has(canvas)){visibility:hidden!important}' });
  await save('ink-field', await page.screenshot());
}
const jobs = { fork, meeting, ink };
const only = process.argv[3];
await Promise.all((only ? [jobs[only]()] : [fork(), meeting(), ink()]).map((p) => p.catch((e) => console.error(String(e).slice(0, 600)))));
await browser.close();
