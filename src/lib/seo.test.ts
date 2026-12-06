import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { absoluteUrl, canonicalUrl, normalizeCanonicalPath } from './seo';

function canonicalPathDefinitions(root: string): string[] {
  const skip = new Set(['node_modules', 'dist', '.git']);
  const hits: string[] = [];

  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!/\.(js|mjs|ts|astro)$/.test(entry.name)) continue;
      const text = readFileSync(path, 'utf8');
      const declaration = ['function', 'normalizeCanonicalPath'].join(' ');
      if (text.includes(declaration)) {
        hits.push(path.slice(root.length + 1));
      }
    }
  }

  walk(root);
  return hits.sort();
}

describe('seo helpers', () => {
  it('normalizes canonical paths to trailing slashes for html routes and preserves file urls', () => {
    expect(normalizeCanonicalPath('/')).toBe('/');
    expect(normalizeCanonicalPath('/writing')).toBe('/writing/');
    expect(normalizeCanonicalPath('/writing/meeting-cost/')).toBe('/writing/meeting-cost/');
    expect(normalizeCanonicalPath('/sitemap.xml')).toBe('/sitemap.xml');
    expect(normalizeCanonicalPath('/images/adrian-lumley.jpg')).toBe('/images/adrian-lumley.jpg');
  });

  it('defines normalizeCanonicalPath in src/canonical-redirect.js only', () => {
    expect(
      canonicalPathDefinitions(process.cwd()),
      'import normalizeCanonicalPath from src/canonical-redirect.js',
    ).toEqual(['src/canonical-redirect.js']);
  });

  it('builds absolute canonical urls without query strings', () => {
    expect(canonicalUrl('http://www.adrianlumley.co/work?ref=test')).toBe('https://adrianlumley.co/work/');
    expect(canonicalUrl('https://adrianlumley.co/')).toBe('https://adrianlumley.co/');
    expect(absoluteUrl('/images/adrian-lumley.jpg')).toBe('https://adrianlumley.co/images/adrian-lumley.jpg');
  });
});
