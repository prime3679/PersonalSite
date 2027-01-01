// Pictures of the lab tools, made by using them.
//
//   npx astro dev --port 4410
//   node scripts/lab/capture.mjs [origin] [fork|meeting|ink]      default http://localhost:4410, all three
//
// Each tool gives two: one for the lab page and the homepage, and a card for when
// its link is shared. Nothing is drawn by hand: fork is filled in and left on its
// map, the price tag runs past the end of a booked meeting, ink field paints.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import sharp from 'sharp';
const { chromium } = createRequire(import.meta.url)('playwright');

const [origin = 'http://localhost:4410', only] = process.argv.slice(2);
const to = 'public/images/lab';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });

// the tools use the fonts of whatever they are opened on. a machine with neither
// SF Mono nor Georgia takes its pictures in the site's own two instead
const font = (family, file, style = 'normal') => `@font-face { font-family: '${family}'; font-style: ${style}; font-weight: 200 900; src: local('${family}'), url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource-variable/${file}.woff2`, 'base64')}) }`;
const FONTS = [
  font('SF Mono', 'geist-mono/files/geist-mono-latin-wght-normal'),
  font('Georgia', 'literata/files/literata-latin-opsz-normal'),
  font('Georgia', 'literata/files/literata-latin-opsz-italic', 'italic'),
].join('\n');

const open = async (path, width, height) => {
  // the tools allow no fonts from elsewhere, so their policy is off for the picture
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'reduce', bypassCSP: true });
  page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date('2026-03-02T10:00:00') });
  await page.goto(`${origin}/lab/${path}`);
  await page.addStyleTag({ content: FONTS });
  await page.evaluate(() => Promise.all(['400 16px "SF Mono"', '700 16px "SF Mono"', '400 16px Georgia', 'italic 400 16px Georgia'].map((face) => document.fonts.load(face))));
  return page;
};
const hide = (page, what) => page.addStyleTag({ content: `${what} { visibility: hidden !important }` });

const picture = async (name, png) => {
  for (const w of [800, 1600]) {
    await sharp(png).resize(w).avif({ quality: 58, effort: 6 }).toFile(`${to}/${name}-${w}.avif`);
    await sharp(png).resize(w).webp({ quality: 84, effort: 6 }).toFile(`${to}/${name}-${w}.webp`);
  }
  console.log(name);
};
const card = async (file, png) => {
  const image = sharp(png).resize(1200, 630);
  await (file.endsWith('.jpg') ? image.jpeg({ quality: 84, mozjpeg: true }) : image.png({ palette: true, effort: 10 })).toFile(`${to}/${file}`);
  console.log(file);
};

async function fork() {
  const page = await open('fork/index.html', 900, 800);
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  await press('draw your own');
  // the example of the tool's own first page
  await page.getByRole('textbox', { name: 'what are you deciding?' }).fill('what to do with the house');
  await press('next');
  for (const [way, name] of [['first way', 'selling it'], ['second way', 'renting it'], ['third way', 'staying put']]) await page.getByRole('textbox', { name: way }).fill(name);
  await press('next');
  for (const [i, [pull, miss, how]] of [[92, 10, /^ink/], [36, 42, /^pencil/], [16, 94, /^pencil/]].entries()) {
    await page.getByRole('slider', { name: /how hard does it pull/ }).fill(String(pull));
    await page.getByRole('slider', { name: /how much do you miss/ }).fill(String(miss));
    await page.getByLabel(how).check();
    await press(i === 2 ? 'draw the map' : 'next');
  }
  await hide(page, '.ways, .legend, .legend ~ *');
  // the question and the map, with room around them: a map without its question says nothing
  const map = await page.locator('svg.fork-map').boundingBox();
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  const frame = (ratio, room) => {
    const height = map.y + map.height - title.y + room * 2;
    return { x: map.x + map.width / 2 - (height * ratio) / 2, y: title.y - room, width: height * ratio, height };
  };
  await card('fork-card.png', await page.screenshot({ clip: frame(1200 / 630, 26) }));
  await picture('fork', await page.screenshot({ clip: frame(1.6, 34) }));
}

async function meeting() {
  const room = 'meeting-cost/index.html#people=8&pay=150000&minutes=30&every=weekly';
  const clock = await open(room, 1200, 750);
  await clock.getByRole('button', { name: 'start meeting' }).click();
  await clock.clock.fastForward('31:40');
  await clock.clock.runFor(1000);
  await clock.addStyleTag({ content: '.during__foot { display: none !important }' });
  await picture('meeting-cost', await clock.screenshot());
  const tag = await open(room, 600, 800);
  await hide(tag, '.ways, .room');
  const at = await tag.locator('.tag').boundingBox();
  await card('meeting-cost-card.png', await tag.screenshot({ clip: { x: 0, y: at.y + at.height / 2 - 157.5 - 18, width: 600, height: 315 } }));
}

async function ink() {
  const paint = async (seed, width, height) => {
    const page = await open('ink-field/index.html', width, height);
    await hide(page, 'body :not(canvas, main)');
    await page.evaluate(async ([seed, width, height]) => {
      const { compose, inkLink, sheetFor } = await import('/lab/ink-field/ink.js');
      location.hash = inkLink(compose(seed, sheetFor(width, height)));
    }, [seed, width, height]);
    await page.waitForTimeout(2500); // it is dry at once, and painted as fast as it goes
    return page.screenshot();
  };
  await picture('ink-field', await paint(Number(process.env.SHEET) || 6249, 1000, 625));
  await card('ink-field-card.jpg', await paint(Number(process.env.SHEET) || 8146, 1000, 525));
}

const jobs = { fork, meeting, ink };
await Promise.all((only ? [only] : Object.keys(jobs)).map((name) => jobs[name]().catch((error) => { process.exitCode = 1; console.error(name, String(error).slice(0, 900)); })));
await browser.close();
