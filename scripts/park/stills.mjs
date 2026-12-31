// Still images from the live scene: trees for the inner pages, and the picture
// shown when there is no webgl or no script.
//
//   npx astro dev --port 4410   (the dev build exposes window.park)
//   node scripts/park/stills.mjs [origin]
import { createRequire } from 'node:module';
import sharp from 'sharp';
const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://localhost:4410';
const only = process.argv[3]; // 'trees' or 'scene'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
// the lawn takes its season from the date. these are always taken from the same
// one, so six months in is the last week of October whenever they are exported
const OPENED = new Date(2026, 3, 23, 12);
const [SPRING, AUTUMN] = [113, 295]; // days of the year
const TREES = {
  maple: { name: 'maple-1', k: 1.08, turn: 0.35, week: 26, day: AUTUMN, x: 5.8, y: 6 },
  cherry: { name: 'cherry-1', k: 1.35, turn: 0.4, week: 0, day: SPRING, x: 5.4, y: 6.2 },
  locust: { name: 'locust-2', k: 0.88, turn: 0.1, week: 26, day: AUTUMN, x: 6.9, y: 6.2 },
};
const png = (url) => Buffer.from(url.split(',')[1], 'base64');
const save = async (name, buf, quality) => {
  const out = await sharp(buf).avif({ quality, effort: 6, chromaSubsampling: '4:2:0' }).toFile(`public/park/${name}.avif`);
  const old = await sharp(buf).webp({ quality: quality + 26, effort: 6 }).toFile(`public/park/${name}.webp`);
  console.log(name, out.width, out.height, Math.round(out.size / 1024) + ' KB avif', Math.round(old.size / 1024) + ' KB webp');
};

await Promise.all(['light', 'dark'].map(async (mode) => {
  const tag = mode === 'dark' ? '-night' : '';
  const open = async (width, height, dpr) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, colorScheme: mode, reducedMotion: 'reduce' });
    await page.clock.setFixedTime(OPENED);
    await page.goto(origin);
    await page.waitForSelector('[data-painted]');
    return page;
  };
  if (only !== 'trees') for (const [name, w, h, dpr] of [['still', 1440, 900, 1.25], ['still-narrow', 390, 844, 2]]) {
    const page = await open(w, h, dpr);
    const url = await page.evaluate((night) => {
      window.park.shot(26, 3, 660);
      const canvas = document.querySelector('.park canvas');
      if (!night) return canvas.toDataURL('image/png');
      // lamplight adds to the page, which transparency cannot say: bake the page in
      const flat = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
      const to = flat.getContext('2d');
      to.fillStyle = getComputedStyle(document.body).backgroundColor;
      to.fillRect(0, 0, flat.width, flat.height);
      to.drawImage(canvas, 0, 0);
      return flat.toDataURL('image/png');
    }, mode === 'dark');
    await save(name + tag, png(url), 42);
    await page.close();
  }
  if (only === 'scene') return;
  const page = await open(1200, 900, 1);
  for (const [name, t] of Object.entries(TREES)) {
    const url = await page.evaluate((t) => {
      const { scene, plan, look } = window.park;
      scene.litter = 0;
      const side = 18;
      scene.arrange({ ...plan, w: side, h: side, lawn: { x: -90, y: -90, w: 1, h: 1 }, lamps: [], trees: [] }, { x: 0, y: 0, w: side, h: side, pw: 1080, ph: 1080 });
      scene.plant([{ ...t, keep: 1 }]);
      scene.draw(t.week, 2, null, look(t.day));
      return document.querySelector('.park canvas').toDataURL('image/png');
    }, t);
    await save(name + tag, png(url), 50);
  }
}));
await browser.close();
