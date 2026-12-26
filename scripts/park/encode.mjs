// node scripts/park/encode.mjs <rawdir>/pack public/park [quality]
import sharp from 'sharp';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
const [, , from, to, q = '46'] = process.argv;
mkdirSync(to, { recursive: true });
const quality = Number(q);
// avif for nearly everyone, in the profile every decoder reads. webp for the rest
const grey = (name, quality) => {
  const data = sharp(`${from}/${name}.png`).toColourspace('b-w');
  return Promise.all([
    data.clone().avif({ quality, effort: 6, chromaSubsampling: '4:2:0' }).toFile(`${to}/${name}.avif`),
    data.clone().webp({ quality: quality + 26, effort: 6 }).toFile(`${to}/${name}.webp`),
  ]);
};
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
