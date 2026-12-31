import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** where pdf.mjs writes down what the pdf was printed from */
export const record = 'scripts/resume/made-from.txt';

/** the words and the page they are set on */
export const madeFrom = () => ['src/data/resume.ts', 'src/pages/resume.astro']
  .reduce((hash, file) => hash.update(readFileSync(file)), createHash('sha256'))
  .digest('hex');
