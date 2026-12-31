#!/usr/bin/env node
// Prints /resume/ to public/adrian-lumley-resume.pdf and notes what it was
// made from, so src/data/resume.test.ts can tell when the two disagree.
//
//   npx astro dev --port 4410     (in one terminal)
//   node scripts/resume/pdf.mjs
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { madeFrom, record } from './made-from.mjs';

const origin = process.env.ORIGIN ?? 'http://localhost:4410';
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`${origin}/resume/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // the file travels without the site, so its links have to be whole
  await page.evaluate(() => {
    for (const a of document.querySelectorAll('a[href^="/"]')) a.setAttribute('href', `https://adrianlumley.co${a.getAttribute('href')}`);
    document.title = 'Adrian Lumley, résumé';
    document.querySelector('.letterhead')?.removeAttribute('aria-hidden');
  });
  await page.pdf({ path: 'public/adrian-lumley-resume.pdf', preferCSSPageSize: true, tagged: true });
} finally {
  await browser.close();
}
writeFileSync(record, `${madeFrom()}\n`);
console.log('wrote public/adrian-lumley-resume.pdf');
