import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { madeFrom, record } from '../../scripts/resume/made-from.mjs';
import { roles } from './career';
import { education, jobs, pdf } from './resume';
import { siteMetadata } from './siteMetadata';

const text = JSON.stringify({ jobs, education });
const year = (dates: string) => dates.match(/\d{4}/g)!.map(Number);

describe('the résumé', () => {
  it('lists the same jobs in the same order, and the same years, as the rest of the site', () => {
    expect(jobs.map((job) => job.id)).toEqual(roles.map((role) => role.id));
    for (const [i, job] of jobs.entries()) expect(year(job.dates), job.employer).toEqual(year(roles[i]!.years));
  });

  it('runs newest first with no gap between jobs', () => {
    const [start, end] = [(d: string) => year(d)[0]!, (d: string) => year(d)[1] ?? Infinity];
    for (let i = 1; i < jobs.length; i++) expect(end(jobs[i]!.dates)).toBe(start(jobs[i - 1]!.dates));
  });

  it('gives away no phone number, email address or home address', () => {
    const page = readFileSync('src/pages/resume.astro', 'utf8');
    for (const words of [text, page]) {
      expect(words).not.toMatch(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/);
      expect(words).not.toMatch(/[\w.]+@[\w-]+\.\w/);
      expect(words).not.toMatch(/\b1\d{4}\b/);
    }
  });

  it('names the same schools as the site’s own description of him', () => {
    for (const school of siteMetadata.alumniOf) expect(text).toContain(school.replace("'", '’'));
  });

  it('comes as a pdf printed from the page as it is now', () => {
    expect(existsSync(`public${pdf}`)).toBe(true);
    expect(readFileSync(record, 'utf8').trim(), 'run node scripts/resume/pdf.mjs').toBe(madeFrom());
  });
});
