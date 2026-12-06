import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { normalizeCanonicalPath as workerNormalizeCanonicalPath } from '../canonical-redirect.js';
import { absoluteUrl, canonicalUrl, normalizeCanonicalPath } from './seo';

const SOURCE_EXT = /\.(?:js|mjs|cjs|jsx|ts|tsx|astro)$/;
const SKIP_DIR = new Set(['node_modules', 'dist', '.git', '.astro', '.vercel', '.wrangler', 'coverage']);
const ARROW_OR_FUNCTION =
  String.raw`(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::\s*[^=>{]+)?\s*=>|[A-Za-z_$][\w$]*\s*=>)`;

function stripCommentsAndStrings(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const current = source[i];
    const next = source[i + 1];
    if (current === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (current === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      out += ' ';
      continue;
    }
    if (current === '"' || current === "'" || current === '`') {
      const quote = current;
      i += 1;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      out += '""';
      continue;
    }
    out += current;
    i += 1;
  }
  return out;
}

function definitionPatterns(): RegExp[] {
  const name = 'normalizeCanonicalPath';
  return [
    new RegExp(String.raw`(?:^|[^\w$])(?:async\s+)?function\s+` + name + String.raw`\s*\(`),
    new RegExp(
      String.raw`(?:^|[^\w$])(?:const|let|var)\s+` + name + String.raw`\s*=\s*` + ARROW_OR_FUNCTION,
    ),
    new RegExp(
      String.raw`(?:^|[^\w$])(?:module\.)?exports\.` + name + String.raw`\s*=\s*` + ARROW_OR_FUNCTION,
    ),
  ];
}

export function definesCanonicalPath(source: string): boolean {
  const code = stripCommentsAndStrings(source);
  return definitionPatterns().some((pattern) => pattern.test(code));
}

export function repoRelative(
  root: string,
  file: string,
  pathApi: { relative: (from: string, to: string) => string; sep: string } = path,
): string {
  return pathApi.relative(root, file).split(pathApi.sep).join('/');
}

export function canonicalPathDefinitions(root: string): string[] {
  const hits: string[] = [];

  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIR.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!SOURCE_EXT.test(entry.name)) continue;
      if (definesCanonicalPath(readFileSync(full, 'utf8'))) hits.push(repoRelative(root, full));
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

  it('re-exports the worker function', () => {
    expect(normalizeCanonicalPath).toBe(workerNormalizeCanonicalPath);
  });

  it('defines normalizeCanonicalPath in src/canonical-redirect.js only', () => {
    const root = path.resolve(import.meta.dirname, '../..');
    expect(canonicalPathDefinitions(root)).toEqual(['src/canonical-redirect.js']);
  });

  it('reports the definition path with forward slashes under Windows path rules', () => {
    const root = String.raw`C:\repo`;
    const file = path.win32.join(root, 'src', 'canonical-redirect.js');
    expect(repoRelative(root, file, path.win32)).toBe('src/canonical-redirect.js');
  });

  it('counts a function, an arrow assignment, and a commonjs export', () => {
    expect(definesCanonicalPath('export function normalizeCanonicalPath(pathname) { return pathname; }')).toBe(true);
    expect(definesCanonicalPath('export const normalizeCanonicalPath = (pathname) => pathname')).toBe(true);
    expect(
      definesCanonicalPath('export const normalizeCanonicalPath = (pathname: string): string => pathname'),
    ).toBe(true);
    expect(definesCanonicalPath('const normalizeCanonicalPath = function (pathname) { return pathname; }')).toBe(true);
    expect(definesCanonicalPath('exports.normalizeCanonicalPath = (pathname) => pathname')).toBe(true);
    expect(definesCanonicalPath('module.exports.normalizeCanonicalPath = function (pathname) { return pathname; }')).toBe(
      true,
    );
  });

  it('ignores imports, re-exports, destructuring, comments, and strings', () => {
    const valid = [
      "import { normalizeCanonicalPath } from '../canonical-redirect.js';",
      'export { normalizeCanonicalPath };',
      'const { normalizeCanonicalPath } = seo;',
      'const { normalizeCanonicalPath: path } = seo;',
      'function take({ normalizeCanonicalPath }) { return normalizeCanonicalPath; }',
      'const { normalizeCanonicalPath = (pathname) => pathname } = {};',
      '// function normalizeCanonicalPath(pathname) {}',
      '/* export const normalizeCanonicalPath = (pathname) => pathname */',
      'const sample = "function normalizeCanonicalPath(pathname) {}";',
      "const sample = 'export const normalizeCanonicalPath = (pathname) => pathname';",
    ];
    for (const source of valid) expect(definesCanonicalPath(source), source).toBe(false);
  });

  it('scans tsx, jsx, and cjs, and skips build-output directories', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'canon-def-'));
    mkdirSync(path.join(root, 'src'));
    mkdirSync(path.join(root, '.vercel', 'output'), { recursive: true });
    mkdirSync(path.join(root, '.astro'), { recursive: true });
    writeFileSync(
      path.join(root, 'src', 'copy.tsx'),
      'export function normalizeCanonicalPath(pathname) { return pathname; }\n',
    );
    writeFileSync(
      path.join(root, 'src', 'copy.jsx'),
      'const normalizeCanonicalPath = function (pathname) { return pathname; };\n',
    );
    writeFileSync(path.join(root, 'src', 'copy.cjs'), 'exports.normalizeCanonicalPath = (pathname) => pathname;\n');
    writeFileSync(
      path.join(root, 'src', 'use.ts'),
      [
        "import { normalizeCanonicalPath } from './copy';",
        'const { normalizeCanonicalPath: path } = {};',
        'function take({ normalizeCanonicalPath }) { return normalizeCanonicalPath; }',
        '// function normalizeCanonicalPath(pathname) {}',
        '',
      ].join('\n'),
    );
    writeFileSync(
      path.join(root, '.vercel', 'output', 'worker.js'),
      'export function normalizeCanonicalPath(pathname) { return pathname; }\n',
    );
    writeFileSync(
      path.join(root, '.astro', 'entry.js'),
      'export const normalizeCanonicalPath = (pathname) => pathname;\n',
    );
    try {
      expect(canonicalPathDefinitions(root)).toEqual(['src/copy.cjs', 'src/copy.jsx', 'src/copy.tsx']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('builds absolute canonical urls without query strings', () => {
    expect(canonicalUrl('http://www.adrianlumley.co/work?ref=test')).toBe('https://adrianlumley.co/work/');
    expect(canonicalUrl('https://adrianlumley.co/')).toBe('https://adrianlumley.co/');
    expect(absoluteUrl('/images/adrian-lumley.jpg')).toBe('https://adrianlumley.co/images/adrian-lumley.jpg');
  });
});
