import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { navigationFailures, navigationFailuresIn } from '../.hermes/verifiers/canonical-links.mjs';

const slashless = '/writing/the-honest-record';
const canonical = '/writing/the-honest-record/';

describe('canonical navigations', () => {
  it('flags a slashless meta refresh on its own', () => {
    const html = `<meta http-equiv="refresh" content="0; url=${slashless}" />`;
    const failures = navigationFailures('src/pages/blog/[...slug].astro', html);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(slashless);
    expect(navigationFailures('src/pages/blog/[...slug].astro', html.replaceAll(slashless, canonical))).toEqual([]);
  });

  it('flags a slashless anchor on its own', () => {
    const html = `<a href="${slashless}">moved here</a>`;
    const failures = navigationFailures('src/pages/blog/[...slug].astro', html);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(slashless);
    expect(navigationFailures('src/pages/blog/[...slug].astro', `<a href="${canonical}">moved here</a>`)).toEqual([]);
  });

  it('flags an unquoted slashless href and accepts a canonical, external, or file href', () => {
    expect(navigationFailures('page.html', '<a href=/contact>Contact</a>').join('\n')).toContain('/contact');
    expect(navigationFailures('page.html', '<a href=/contact/>Contact</a>')).toEqual([]);
    expect(navigationFailures('page.html', '<a href=https://example.com/contact>external</a>')).toEqual([]);
    expect(navigationFailures('page.html', '<a href=/images/adrian-lumley.jpg>photo</a>')).toEqual([]);
  });

  it('leaves Astro expression hrefs for the built html', () => {
    const html = [
      '<a href={postHref(post.id)}>essay</a>',
      '<link rel="canonical" href={canonicalPageUrl} />',
      '<meta http-equiv="refresh" content={`0; url=${to}`} />',
      '<a href={to}>moved here</a>',
    ].join('');
    expect(navigationFailures('src/components/Redirect.astro', html)).toEqual([]);
  });

  it('flags a slashless sitemap loc and accepts the trailing-slash loc', () => {
    const post = 'https://adrianlumley.co/writing/the-honest-record';
    expect(navigationFailures('dist/sitemap.xml', `<url><loc>${post}</loc></url>`).join('\n')).toContain(post);
    expect(navigationFailures('dist/sitemap.xml', `<url><loc>${post}/</loc></url>`)).toEqual([]);
  });

  it('flags a slashless JSON-LD url and leaves other scripts and canonical strings alone', () => {
    const post = 'https://adrianlumley.co/writing/the-honest-record';
    const json = `<script type="application/ld+json">{"@type":"Article","url":"${post}"}</script>`;
    expect(navigationFailures('dist/writing/the-honest-record/index.html', json).join('\n')).toContain(post);
    const fixed = `<script type="application/ld+json">{"@type":"Article","url":"${post}/"}</script>`;
    expect(navigationFailures('dist/writing/the-honest-record/index.html', fixed)).toEqual([]);
    expect(navigationFailures('dist/app.js', `<script>const url = "${post}";</script>`)).toEqual([]);
    expect(navigationFailures('dist/app.js', 'const next = "/writing/the-honest-record/";')).toEqual([]);
    expect(navigationFailures('public/lab/meeting-cost/index.html', '<p>$0.00/min</p>')).toEqual([]);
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
