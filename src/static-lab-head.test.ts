import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { canonicalUrl } from './lib/seo';
import { getIndexableStaticLabPaths } from './lib/sitemap';

describe('static lab html heads', () => {
  for (const path of getIndexableStaticLabPaths()) {
    it(`${path} includes canonical og and twitter metadata, and a card of its own`, async () => {
      const slug = path.split('/').filter(Boolean).at(-1);
      const html = readFileSync(
        join(process.cwd(), 'public', 'lab', slug!, 'index.html'),
        'utf8',
      );

      expect(html).toContain(`<link rel="canonical" href="${canonicalUrl(path)}" />`);
      expect(html).toContain('<meta property="og:title"');
      expect(html).toContain(`<meta property="og:url" content="${canonicalUrl(path)}" />`);
      expect(html).toContain('<meta property="og:type" content="website" />');
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
      expect(html).toContain('<meta name="twitter:title"');
      // made by scripts/lab/capture.mjs, in the shape the tags promise
      const card = html.match(/<meta property="og:image" content="https:\/\/adrianlumley\.co(\/images\/lab\/[\w-]+-card\.(?:png|jpg))" \/>/)?.[1];
      expect(card).toBeDefined();
      expect(html).toContain(`<meta name="twitter:image" content="https://adrianlumley.co${card}" />`);
      expect(html).toMatch(/<meta property="og:image:alt" content="[^"]{20,}" \/>/);
      expect(await sharp(join(process.cwd(), 'public', card!)).metadata()).toMatchObject({ width: 1200, height: 630 });
    });
  }
});
