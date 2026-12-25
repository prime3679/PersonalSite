// node scripts/park/encode.mjs <rawdir>/pack public/park [quality]
import sharp from 'sharp';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
const [, , from, to, q = '46'] = process.argv;
mkdirSync(to, { recursive: true });
const quality = Number(q);
const grey = (name, quality) =>
  sharp(`${from}/${name}.png`).toColourspace('b-w').avif({ quality, effort: 6 }).toFile(`${to}/${name}.avif`);
await Promise.all([
  grey('light', quality),
  grey('alpha', quality),
  grey('leaves', Math.round(quality * 0.72)),
  grey('shade', 50),
]);
let all = 0;
for (const f of readdirSync(to)) {
  const { size } = statSync(`${to}/${f}`);
  all += size;
  console.log(f, (size / 1024).toFixed(0) + ' KB');
}
console.log('all', (all / 1024).toFixed(0) + ' KB');
