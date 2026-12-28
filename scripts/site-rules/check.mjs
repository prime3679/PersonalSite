#!/usr/bin/env node
// Site rules that used to live only in people's heads, checked over the built
// output in dist/. Each rule fails closed: a missing dist/, a missing page, or
// an unreadable file is a failure, never a pass.
//
//   node scripts/site-rules/check.mjs            # all rules
//   node scripts/site-rules/check.mjs writing    # one rule
//
// Rules: writing, past-the-pilot, x-handle, hyperscience, apple, em-dash, links, field-contrast
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';

export const ESSAYS = ['meeting-cost', 'second-order-effects', 'the-honest-record'];

const TEXT_FILE = /\.(html|txt|xml|json|webmanifest|js|css|svg)$/;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

function loadDist(dist) {
  if (!existsSync(dist) || !statSync(dist).isDirectory()) {
    throw new Error(`${dist}/ is missing. Run npm run build first.`);
  }
  const files = new Map();
  for (const path of walk(dist)) {
    const rel = relative(dist, path).split(sep).join('/');
    files.set(rel, TEXT_FILE.test(rel) ? readFileSync(path, 'utf8') : null);
  }
  return files;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013' };
export function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

// visible text: drop scripts' code and styles, keep JSON-LD (agents read it)
export function visibleText(html) {
  const stripped = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_, attrs, body) =>
      /application\/ld\+json/i.test(attrs) ? ` ${body} ` : ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(stripped).replace(/\s+/g, ' ');
}

function textFiles(files) {
  return [...files].filter(([, text]) => text !== null);
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)) {
    out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

function anchors(html) {
  return [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => attrs(m[0]));
}

function snippet(text, index, width = 60) {
  return text.slice(Math.max(0, index - width), index + width).replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- writing
function essaySlugs(files, prefix) {
  const slugs = new Set();
  for (const rel of files.keys()) {
    const m = rel.match(new RegExp(`^${prefix}/([^/]+)/index\\.html$`));
    if (m) slugs.add(m[1]);
  }
  return [...slugs].sort();
}

function linkedEssays(html, base) {
  const slugs = new Set();
  for (const a of anchors(html)) {
    if (!a.href) continue;
    let url;
    try { url = new URL(a.href, `https://adrianlumley.co${base}`); } catch { continue; }
    if (url.hostname !== 'adrianlumley.co') continue;
    const m = url.pathname.match(/^\/writing\/([^/]+)\/?$/);
    if (m) slugs.add(m[1]);
  }
  return [...slugs].sort();
}

function sameSet(a, b) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function writingFailures(files) {
  const failures = [];
  const want = [...ESSAYS].sort();
  const built = essaySlugs(files, 'writing');
  if (!sameSet(built, want)) {
    failures.push(`writing: dist/writing/ has essay pages [${built.join(', ')}], expected exactly the three essays [${want.join(', ')}]`);
  }
  const oldBlog = essaySlugs(files, 'blog');
  const extraBlog = oldBlog.filter((s) => !want.includes(s));
  if (extraBlog.length) failures.push(`writing: dist/blog/ publishes extra essays [${extraBlog.join(', ')}]`);

  for (const [page, base] of [['writing/index.html', '/writing/'], ['index.html', '/']]) {
    const html = files.get(page);
    if (html == null) { failures.push(`writing: dist/${page} is missing`); continue; }
    const linked = linkedEssays(html, base);
    if (!sameSet(linked, want)) {
      failures.push(`writing: dist/${page} links essays [${linked.join(', ')}], expected exactly [${want.join(', ')}]`);
    }
  }

  const rss = files.get('rss.xml');
  if (rss == null) failures.push('writing: dist/rss.xml is missing');
  else {
    const items = [...rss.matchAll(/<item\b[\s\S]*?<link>([^<]*)<\/link>/gi)]
      .map((m) => (m[1].trim().match(/\/writing\/([^/#?]+)\/?$/) || [null, m[1].trim()])[1]).sort();
    if (!sameSet(items, want)) failures.push(`writing: dist/rss.xml lists [${items.join(', ')}], expected exactly [${want.join(', ')}]`);
  }

  const llms = files.get('llms.txt');
  if (llms == null) failures.push('writing: dist/llms.txt is missing');
  else {
    const section = llms.split(/^##\s+/m).find((s) => /^writing\b/i.test(s));
    if (!section) failures.push('writing: dist/llms.txt has no Writing section');
    else {
      const listed = [...section.matchAll(/\]\(([^)]+)\)/g)]
        .map((m) => (m[1].match(/\/writing\/([^/#?]+)\/?/) || [null, m[1]])[1]).sort();
      if (!sameSet(listed, want)) failures.push(`writing: dist/llms.txt Writing section lists [${listed.join(', ')}], expected exactly [${want.join(', ')}]`);
    }
  }

  const sitemap = files.get('sitemap.xml');
  if (sitemap == null) failures.push('writing: dist/sitemap.xml is missing');
  else {
    const listed = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/gi)]
      .map((m) => m[1].trim().match(/\/writing\/([^/#?]+)\/?$/)).filter(Boolean).map((m) => m[1]).sort();
    if (!sameSet(listed, want)) failures.push(`writing: dist/sitemap.xml lists essays [${listed.join(', ')}], expected exactly [${want.join(', ')}]`);
  }
  return failures;
}

// ------------------------------------------------------- retired / private
function scanAll(files, rule, test) {
  const failures = [];
  for (const [rel, text] of textFiles(files)) {
    for (const hit of test(rel, text)) failures.push(`${rule}: dist/${rel}: ${hit}`);
  }
  return failures;
}

export function pastThePilotFailures(files) {
  return scanAll(files, 'past-the-pilot', (rel, text) => {
    const hits = [];
    if (/past[-_ ]?the[-_ ]?pilot/i.test(rel) || /pastthepilot/i.test(rel)) hits.push(`path names Past the Pilot`);
    const decoded = decodeEntities(text);
    for (const m of decoded.matchAll(/past(?:\s|<[^>]+>|\s|&nbsp;|[-_])*(?:the)?(?:\s|<[^>]+>|\s|[-_])*pilot|pastthepilot/gi)) {
      hits.push(`mentions Past the Pilot near "${snippet(decoded, m.index)}"`);
    }
    return hits;
  });
}

export function xHandleFailures(files) {
  return scanAll(files, 'x-handle', (rel, text) => {
    const hits = [];
    const decoded = decodeEntities(text);
    for (const m of decoded.matchAll(/0h(?:_|%5f|&#95;|\\u005f)adrian/gi)) {
      hits.push(`references @0h_adrian near "${snippet(decoded, m.index)}"`);
    }
    return hits;
  });
}

// ------------------------------------------------------------ hyperscience
const AGENCIES = [
  /\b(?:U\.?S\.?\s+)?Department of [A-Z][a-z]+/,
  /\b(?:USDA|HHS|SSA|GSA|DHS|FEMA|CMS|CFPB|USAID|DoD|IRS)\b/,
  /\bInternal Revenue Service\b/i,
  /\bSocial Security Administration\b/i,
  /\b(?:Veterans Affairs|Food and Drug Administration|Small Business Administration)\b/i,
  /\b(?:Treasury|Agriculture|Homeland Security|Health and Human Services) Department\b/i,
  /\b(?:federal|government|state) agency\b/i,
];

export function hyperscienceFailures(files) {
  const failures = [];
  for (const [rel, raw] of textFiles(files)) {
    if (!/\.(html|txt|xml)$/.test(rel)) continue;
    const text = rel.endsWith('.html') ? visibleText(raw) : decodeEntities(raw);
    if (!/hyperscience/i.test(text)) continue;
    for (const re of AGENCIES) {
      const m = text.match(re);
      if (m) failures.push(`hyperscience: dist/${rel}: names a government agency ("${m[0]}") on a page that mentions Hyperscience`);
    }
    // each Hyperscience entry runs from the name to the next sentence end after
    // it, so "Hyperscience led ... it cut ... a U.S. government ..." is one entry
    let ends;
    for (const m of text.matchAll(/hyperscience/gi)) {
      if (/^[\w./#:-]*\)/.test(text.slice(m.index + m[0].length, m.index + m[0].length + 40)) && /\(https?:\/\/[^\s)]*$/.test(text.slice(0, m.index))) continue;
      const after = text.slice(m.index);
      // the entry is the sentence naming Hyperscience plus the sentence after it
      ends = [...after.matchAll(/(?<!\bU\.S)(?<!\bU)[.!?](\s|$)/g)].map((e) => e.index + 1);
      const end = ends.length > 1 ? ends[1] : ends.length ? ends[0] : 400;
      const entry = after.slice(0, Math.min(end, 600));
      const describes = /\b(led|built|shipped|delivered|cut|project|program|contract|client|customer)\b/i.test(entry);
      if (describes && !/U\.S\. government/i.test(entry)) {
        failures.push(`hyperscience: dist/${rel}: describes Hyperscience work without "U.S. government": "${entry.trim().slice(0, 200)}"`);
      }
    }
  }
  return failures;
}

// ------------------------------------------------------------------- apple
const APPLE_CODE = /-apple-system|apple-touch-icon|-apple-pay[\w-]*|apple-mobile-web-app[\w-]*|apple\/touch-icon/gi;

export function appleFailures(files) {
  const failures = [];
  for (const [rel, raw] of textFiles(files)) {
    if (/apple/i.test(rel)) failures.push(`apple: dist/${rel}: path names Apple`);
    if (!/\.(html|txt|xml)$/.test(rel)) continue;
    const text = (rel.endsWith('.html') ? visibleText(raw) : decodeEntities(raw)).replace(APPLE_CODE, ' ');
    // attribute values such as og tags are visible to agents too
    const attrText = rel.endsWith('.html')
      ? [...raw.matchAll(/<(?:meta|a|img)\b[^>]*>/gi)].map((m) => Object.values(attrs(m[0])).join(' ')).join(' ').replace(APPLE_CODE, ' ')
      : '';
    for (const source of [text, attrText]) {
      for (const m of source.matchAll(/\bapple\b/gi)) {
        const context = source.slice(Math.max(0, m.index - 120), m.index + 120);
        if (!(/siriusxm/i.test(context) && /partnerships?\s+with/i.test(context))) {
          failures.push(`apple: dist/${rel}: Apple appears outside the SiriusXM partnerships line: "${snippet(source, m.index, 70)}"`);
        }
      }
    }
  }
  return failures;
}

// ----------------------------------------------------------------- em dash
export function emDashFailures(files) {
  return scanAll(files, 'em-dash', (rel, text) => {
    if (rel.endsWith('.svg')) return [];
    const hits = [];
    const decoded = decodeEntities(text.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' '));
    const m = decoded.search(/\u2014|&mdash;|&#8212;|&#x2014;/i);
    if (m !== -1) hits.push(`em dash in rendered output near "${snippet(decoded, m.index)}"`);
    return hits;
  });
}

// ------------------------------------------------------------------- links
function pageUrlPath(rel) {
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  return '/' + rel;
}

function resolveTarget(files, pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { p = pathname; }
  const clean = p.replace(/^\//, '');
  const candidates = p.endsWith('/') || p === ''
    ? [`${clean}index.html`]
    : [clean, `${clean}/index.html`, `${clean}.html`];
  return candidates.find((c) => files.has(c)) ?? null;
}

export function linkFailures(files) {
  const failures = [];
  const refs = [];
  for (const [rel, text] of textFiles(files)) {
    if (rel.endsWith('.html')) {
      const base = pageUrlPath(rel);
      for (const m of text.matchAll(/<(a|area|link|script|img|source|iframe|video|audio|use)\b[^>]*>/gi)) {
        const a = attrs(m[0]);
        const tag = m[1].toLowerCase();
        if (a.href && ['a', 'area', 'link'].includes(tag)) refs.push({ rel, base, raw: a.href, anchor: tag === 'a' || tag === 'area' });
        if (a.src && tag !== 'a') refs.push({ rel, base, raw: a.src });
        if (a.srcset) for (const part of a.srcset.split(',')) refs.push({ rel, base, raw: part.trim().split(/\s+/)[0] });
      }
      for (const m of text.matchAll(/url\(\s*['"]?(\/[^'")\s]+)['"]?\s*\)/gi)) refs.push({ rel, base, raw: m[1] });
      for (const m of text.matchAll(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh[^>]*>/gi)) {
        const url = (attrs(m[0]).content || '').match(/url\s*=\s*['"]?([^'"\s]+)/i);
        if (url) refs.push({ rel, base, raw: url[1], anchor: true });
      }
    } else if (rel === 'llms.txt') {
      for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) refs.push({ rel, base: '/llms.txt', raw: m[1], anchor: true });
    } else if (rel === 'sitemap.xml' || rel === 'rss.xml') {
      for (const m of text.matchAll(/<loc>([^<]*)<\/loc>|<link>([^<]*)<\/link>/gi)) refs.push({ rel, base: '/', raw: (m[1] ?? m[2]).trim(), anchor: true });
    }
  }

  for (const { rel, base, raw, anchor } of refs) {
    if (!raw || /^(mailto:|tel:|data:|javascript:|blob:)/i.test(raw)) continue;
    let url;
    try { url = new URL(raw, `https://adrianlumley.co${base}`); } catch { failures.push(`links: dist/${rel}: unparseable reference ${raw}`); continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    if (url.hostname !== 'adrianlumley.co' && url.hostname !== 'www.adrianlumley.co') continue;
    const target = resolveTarget(files, url.pathname);
    if (!target) {
      failures.push(`links: dist/${rel}: ${raw} points at ${url.pathname}, which is not in dist/`);
      continue;
    }
    // a visitor's click should land on the canonical trailing-slash path, not pay a 308
    if (anchor && !/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith('/')) {
      failures.push(`links: dist/${rel}: ${raw} lacks the trailing slash and pays a 308 redirect`);
    }
    if (url.hash.length > 1 && target.endsWith('.html')) {
      const id = decodeURIComponent(url.hash.slice(1));
      const html = files.get(target) ?? '';
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp(`\\s(?:id|name)\s*=\s*["']?${escaped}["'\s>]`).test(html)) {
        failures.push(`links: dist/${rel}: ${raw} points at #${id}, which dist/${target} does not define`);
      }
    }
  }
  return failures;
}

function luminance(hex) {
  const channels = [0, 2, 4].map((index) => {
    const channel = Number.parseInt(hex.slice(index + 1, index + 3), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground, background) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function customProperties(css) {
  const values = new Map();
  for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) {
    values.set(match[1], match[2].toLowerCase());
  }
  return values;
}

function colorSchemes(css) {
  const [lightCss, darkCss = ''] = css.split(/@media\s*\(prefers-color-scheme:\s*dark\)/);
  const light = customProperties(lightCss);
  const dark = new Map(light);
  for (const [name, value] of customProperties(darkCss)) dark.set(name, value);
  return { light, dark };
}

function fieldBorderToken(css) {
  const rule = css.match(/\.field-input\s*\{([^}]*)\}/);
  if (!rule) return null;
  const border = rule[1].match(/(?:^|[;{])\s*border\s*:\s*([^;]+)/);
  const token = border?.[1].match(/var\(\s*(--[a-z0-9-]+)\s*\)/);
  return token ? token[1] : null;
}

export function fieldContrastFailures(files) {
  const failures = [];
  let sawField = false;
  for (const [rel, text] of textFiles(files)) {
    if (!rel.endsWith('.html') || !text.includes('.field-input')) continue;
    sawField = true;
    const token = fieldBorderToken(text);
    if (!token) {
      failures.push(`field-contrast: dist/${rel}: .field-input border must use var(--field-line), at least 3:1 against --paper (WCAG 1.4.11)`);
      continue;
    }
    const schemes = colorSchemes(text);
    for (const mode of ['light', 'dark']) {
      const paper = schemes[mode].get('--paper');
      const line = schemes[mode].get(token);
      if (!paper || !line) {
        failures.push(`field-contrast: dist/${rel}: contact field border var(${token}) has no ${mode} hex against --paper. Set --field-line to at least 3:1 (WCAG 1.4.11)`);
        continue;
      }
      const ratio = contrastRatio(line, paper);
      if (ratio < 3) {
        failures.push(`field-contrast: dist/${rel}: contact field border var(${token}) is ${ratio.toFixed(2)}:1 against --paper in ${mode} mode. Use --field-line at least 3:1 (WCAG 1.4.11)`);
      }
    }
  }
  if (!sawField) {
    failures.push('field-contrast: dist/ has no .field-input rule. Contact fields need a border at least 3:1 against --paper (WCAG 1.4.11)');
  }
  return failures;
}

export const RULES = {
  writing: writingFailures,
  'past-the-pilot': pastThePilotFailures,
  'x-handle': xHandleFailures,
  hyperscience: hyperscienceFailures,
  apple: appleFailures,
  'em-dash': emDashFailures,
  links: linkFailures,
  'field-contrast': fieldContrastFailures,
};

export function runRules(dist, names = Object.keys(RULES)) {
  const files = loadDist(dist);
  return names.flatMap((name) => RULES[name](files));
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (invokedDirectly) {
  const names = process.argv.slice(2);
  const unknown = names.filter((n) => !RULES[n]);
  if (unknown.length) {
    console.error(`unknown rule(s): ${unknown.join(', ')}. Known: ${Object.keys(RULES).join(', ')}`);
    process.exit(2);
  }
  const selected = names.length ? names : Object.keys(RULES);
  let failures;
  try {
    failures = runRules(resolve(process.cwd(), 'dist'), selected);
  } catch (error) {
    console.error(`site rules failed: ${error.message}`);
    process.exit(1);
  }
  if (failures.length) {
    console.error(failures.join('\n'));
    console.error(`site rules failed: ${failures.length} problem(s) in ${selected.join(', ')}`);
    process.exit(1);
  }
  console.log(`site rules passed: ${selected.join(', ')}`);
}
