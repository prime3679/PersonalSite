import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { navigationFailures, navigationFailuresIn } from '../.hermes/verifiers/canonical-links.mjs';

const slashless = '/writing/the-honest-record';
const canonical = '/writing/the-honest-record/';

describe('canonical navigations', () => {
  it('flags the slashless blog redirect that used postPath', () => {
    const html = `<meta http-equiv="refresh" content="0; url=${slashless}" /><a href="${slashless}">moved here</a>`;
    const failures = navigationFailures('src/pages/blog/[...slug].astro', html);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.every((failure) => failure.includes(slashless))).toBe(true);
    expect(navigationFailures('src/pages/blog/[...slug].astro', html.replaceAll(slashless, canonical))).toEqual([]);
  });

  it('flags the slashless Formspree return url and accepts the trailing-slash form', () => {
    const bad = '<input type="hidden" name="_next" value="https://adrianlumley.co/contact?sent=1" />';
    const good = '<input type="hidden" name="_next" value="https://adrianlumley.co/contact/?sent=1" />';
    expect(navigationFailures('src/pages/contact.astro', bad).join('\n')).toContain('/contact?sent=1');
    expect(navigationFailures('src/pages/contact.astro', good)).toEqual([]);
  });

  it('flags a slashless RSS item link and leaves the slashless guid alone', () => {
    const item = [
      `<link>https://adrianlumley.co${slashless}</link>`,
      `<guid isPermaLink="true">https://adrianlumley.co${slashless}</guid>`,
    ].join('');
    const failures = navigationFailures('src/pages/rss.xml.ts', item);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(`https://adrianlumley.co${slashless}`);
    const fixed = item.replace(
      `<link>https://adrianlumley.co${slashless}</link>`,
      `<link>https://adrianlumley.co${canonical}</link>`,
    );
    expect(navigationFailures('src/pages/rss.xml.ts', fixed)).toEqual([]);
  });

  it('finds no slashless page url in shipped source', () => {
    const root = process.cwd();
    expect(navigationFailuresIn(join(root, 'src'))).toEqual([]);
    expect(navigationFailuresIn(join(root, 'public'))).toEqual([]);
  });
});
