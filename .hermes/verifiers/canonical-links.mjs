import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeCanonicalPath } from '../../src/canonical-redirect.js';

const PAGE_FILE = /\.(html|xml|astro|md|mdx|js|mjs|ts|css)$/;
const SKIP_DIR = new Set(['node_modules', 'dist', '.git']);
const KNOWN_PAGE = new Set([
  'about',
  'contact',
  'privacy',
  'lab',
  'writing',
  'work',
  'blog',
  'services',
  'now',
  'past-the-pilot',
  'signal-room',
]);

function attributes(tag) {
  const attrs = {};
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const match of tag.matchAll(re)) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

function pagePath(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.includes('${') || value.includes('{') || value.includes('}') || value.startsWith('#') || /^(mailto|tel|javascript):/i.test(value)) return null;
  let url;
  try {
    url = new URL(value, 'https://adrianlumley.co');
  } catch {
    return null;
  }
  if (url.hostname !== 'adrianlumley.co') return null;
  const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
  if (last.includes('.')) return null;
  return { raw: value, pathname: url.pathname };
}

function candidates(text) {
  const found = [];
  for (const match of text.matchAll(/<(a|area|link|input|meta)\b[^>]*>/gi)) {
    const tag = match[0];
    const name = match[1].toLowerCase();
    const attrs = attributes(tag);
    if (name === 'a' || name === 'area' || name === 'link') found.push(attrs.href);
    else if (name === 'input' && attrs.name === '_next') found.push(attrs.value);
    else if (name === 'meta' && (attrs['http-equiv'] || '').toLowerCase() === 'refresh') {
      const url = (attrs.content || '').match(/url\s*=\s*(\S+)/i);
      if (url) found.push(url[1]);
    }
  }
  for (const match of text.matchAll(/<link>([^<]+)<\/link>/gi)) found.push(match[1]);
  for (const match of text.matchAll(/<loc>([^<]*)<\/loc>/gi)) found.push(match[1]);
  for (const match of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = attributes(`<script${match[1]}>`);
    if ((attrs.type || '').toLowerCase() !== 'application/ld+json') continue;
    for (const url of match[2].matchAll(/"url"\s*:\s*"([^"]*)"/g)) found.push(url[1]);
  }
  for (const match of text.matchAll(/\]\((\/[^)\s]+)\)/g)) found.push(match[1]);
  for (const match of text.matchAll(/(['"])(\/[^'"\\\s]*)\1/g)) {
    const value = match[2];
    const parts = value.split(/[?#]/)[0].split('/').filter(Boolean);
    if (parts.length >= 2 || parts.length === 0 || KNOWN_PAGE.has(parts[0])) found.push(value);
  }
  return found;
}

export function navigationFailures(file, text) {
  const failures = [];
  const seen = new Set();
  for (const raw of candidates(text)) {
    const page = pagePath(raw);
    if (!page || seen.has(page.pathname + page.raw)) continue;
    seen.add(page.pathname + page.raw);
    const canonical = normalizeCanonicalPath(page.pathname);
    if (page.pathname === canonical) continue;
    failures.push(
      `${file}: ${page.raw} pays a 308. Use the trailing-slash path from postHref or navItems.`,
    );
  }
  return failures;
}

function walk(dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(path, files);
      continue;
    }
    if (entry.name.endsWith('.test.ts') || entry.name.endsWith('.test.js')) continue;
    if (!PAGE_FILE.test(entry.name)) continue;
    files.push(path);
  }
  return files;
}

export function navigationFailuresIn(root) {
  return walk(resolve(root), []).flatMap((path) =>
    navigationFailures(relative(process.cwd(), path), readFileSync(path, 'utf8')),
  );
}

function executedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (executedDirectly()) {
  const dist = join(process.cwd(), 'dist');
  if (!statSync(dist, { throwIfNoEntry: false })?.isDirectory()) {
    console.error('dist/ is missing. Run npm run build first.');
    process.exit(1);
  }
  const failures = navigationFailuresIn(dist);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('canonical links passed');
}
