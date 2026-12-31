// Mutation tests for scripts/site-rules/check.mjs.
//
// Each rule runs against a copy of the real built dist/ with one deliberate
// break, and must exit 1 and name the break. A rule that has never failed is
// not known to check anything. The unmutated copy must exit 0, so a rule that
// fails on everything cannot pass these tests either.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const script = join(root, 'scripts/site-rules/check.mjs');
const realDist = join(root, 'dist');

type Mutation = (dist: string) => void;

function run(rule: string, mutate?: Mutation, opts: { missingDist?: boolean } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'site-rules-'));
  try {
    if (!opts.missingDist) {
      cpSync(realDist, join(cwd, 'dist'), { recursive: true });
      mutate?.(join(cwd, 'dist'));
    }
    const result = spawnSync(process.execPath, [script, rule], { cwd, encoding: 'utf8' });
    return { status: result.status, out: result.stdout + result.stderr };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const edit = (file: string, change: (text: string) => string): Mutation => (dist) => {
  const path = join(dist, file);
  const before = readFileSync(path, 'utf8');
  const after = change(before);
  if (after === before) throw new Error(`mutation did not change ${file}`);
  writeFileSync(path, after);
};

const rules = ['writing', 'past-the-pilot', 'x-handle', 'hyperscience', 'apple', 'em-dash', 'links', 'field-contrast'];

beforeAll(() => {
  // Always rebuild: CI runs unit tests before the Build step, so an existing
  // dist/ could be stale or absent. The rules must judge the current source.
  {
    const build = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8' });
    if (build.status !== 0) throw new Error(`build failed: ${build.stderr}`);
  }
  // a full build shares the machine with the lawn simulation's tests
}, 60_000);

describe('site rules on the real build', () => {
  for (const rule of rules) {
    it(`${rule} passes on the unmutated dist/`, () => {
      const r = run(rule);
      expect(r.out).toContain('site rules passed');
      expect(r.status).toBe(0);
    });

    it(`${rule} fails closed when dist/ is missing`, () => {
      const r = run(rule, undefined, { missingDist: true });
      expect(r.status).toBe(1);
      expect(r.out).toContain('dist/ is missing');
    });
  }
});

type Case = [name: string, mutate: Mutation, expectMessage: RegExp];

const cases: Record<string, Case[]> = {
  writing: [
    ['a fourth essay page is published', (dist) => {
      mkdirSync(join(dist, 'writing', 'fourth-essay'), { recursive: true });
      writeFileSync(join(dist, 'writing', 'fourth-essay', 'index.html'), '<html><body><h1>fourth</h1></body></html>');
    }, /essay pages \[.*fourth-essay.*\]/],
    ['an essay is linked from the writing index as a fourth entry', edit('writing/index.html', (t) =>
      t.replace('</main>', '<a href="/writing/fourth-essay/">fourth</a></main>')), /writing\/index\.html links essays/],
    ['an essay disappears from the homepage writing list', edit('index.html', (t) =>
      t.replace('href="/writing/meeting-cost/"', 'href="/writing/"')), /dist\/index\.html links essays/],
    ['an essay disappears from rss', edit('rss.xml', (t) =>
      t.replace(/<item>[\s\S]*?<\/item>/, '')), /rss\.xml lists/],
    ['llms.txt drops an essay', edit('llms.txt', (t) =>
      t.replace(/^- \[Second-order.*$/m, '')), /llms\.txt Writing section lists/],
    ['the sitemap lists a fourth essay', edit('sitemap.xml', (t) =>
      t.replace('</urlset>', '<url><loc>https://adrianlumley.co/writing/fourth-essay/</loc></url></urlset>')), /sitemap\.xml lists essays/],
  ],
  'past-the-pilot': [
    ['llms.txt names Past the Pilot', edit('llms.txt', (t) => t + '\n- Past the Pilot\n'), /llms\.txt: mentions Past the Pilot/],
    ['a page links the pastthepilot host', edit('about/index.html', (t) =>
      t.replace('</main>', '<a href="https://pastthepilot.adrianlumley.co/">guide</a></main>')), /about\/index\.html: mentions Past the Pilot/],
    ['the phrase is split across tags', edit('index.html', (t) =>
      t.replace('</main>', '<p>past <em>the</em> pilot</p></main>')), /index\.html: mentions Past the Pilot/],
    ['a retired route comes back', (dist) => {
      mkdirSync(join(dist, 'past-the-pilot'), { recursive: true });
      writeFileSync(join(dist, 'past-the-pilot', 'index.html'), '<html><body>guide</body></html>');
    }, /past-the-pilot\/index\.html: path names Past the Pilot/],
  ],
  'x-handle': [
    ['the footer links x.com/0h_adrian', edit('index.html', (t) =>
      t.replace('</main>', '<a href="https://x.com/0h_adrian">x</a></main>')), /index\.html: references @0h_adrian/],
    ['about names the handle as text', edit('about/index.html', (t) =>
      t.replace('</main>', '<p>find me at @0h_adrian</p></main>')), /about\/index\.html: references @0h_adrian/],
    ['the handle is written with an encoded underscore', edit('llms.txt', (t) => t + '\nhttps://x.com/0h%5fadrian\n'), /llms\.txt: references @0h_adrian/],
  ],
  hyperscience: [
    ['the U.S. government framing is removed', edit('about/index.html', (t) =>
      t.replace('a U.S. government fund distribution', 'a fund distribution')), /about\/index\.html: describes Hyperscience work without "U\.S\. government"/],
    ['an agency is named on about', edit('about/index.html', (t) =>
      t.replace('a U.S. government fund', 'a USDA fund')), /about\/index\.html: names a government agency/],
    ['llms.txt names the department', edit('llms.txt', (t) =>
      t.replace('a U.S. government fund', 'a Department of Agriculture fund')), /llms\.txt: names a government agency/],
  ],
  apple: [
    ['Apple is listed as an employer', edit('index.html', (t) =>
      t.replace('EA Sports,</span>', 'EA Sports, Apple,</span>')), /index\.html: Apple appears outside the SiriusXM partnerships line/],
    ['Apple is named in llms.txt outside the partnerships line', edit('llms.txt', (t) =>
      t + '\n- Previously at Apple.\n'), /llms\.txt: Apple appears outside/],
    ['Apple appears in a meta description', edit('about/index.html', (t) =>
      t.replace('content="Director of product management', 'content="Former Apple designer. Director of product management')), /about\/index\.html: Apple appears outside/],
  ],
  'em-dash': [
    ['a literal em dash in copy', edit('about/index.html', (t) =>
      t.replace('still getting hit.', 'still getting hit \u2014 still.')), /about\/index\.html: em dash/],
    ['an em dash entity', edit('writing/index.html', (t) =>
      t.replace('not on a schedule.', 'not on a schedule&mdash;ever.')), /writing\/index\.html: em dash/],
    ['a numeric em dash entity in llms.txt', edit('llms.txt', (t) => t + '\nnote &#8212; here\n'), /llms\.txt: em dash/],
    ['an em dash in a stylesheet', (dist) => {
      writeFileSync(join(dist, 'emdash.css'), 'a{content:"\u2014"}\n');
    }, /emdash\.css: em dash/],
    ['an em dash in a script', (dist) => {
      writeFileSync(join(dist, 'emdash.js'), 'console.log("\u2014")\n');
    }, /emdash\.js: em dash/],
  ],
  links: [
    ['a link to a page that does not exist', edit('index.html', (t) =>
      t.replace('href="/lab/fork/"', 'href="/lab/spork/"')), /\/lab\/spork\/.*not in dist/],
    ['a fragment that no element defines', edit('sidequests/index.html', (t) =>
      t.replace('/about/#off-clock-h', '/about/#off-the-clock')), /#off-the-clock, which dist\/about\/index\.html does not define/],
    ['a missing image', edit('about/index.html', (t) =>
      t.replace('</main>', '<img src="/images/missing.jpg" alt=""></main>')), /missing\.jpg.*not in dist/],
    ['a link without the trailing slash', edit('index.html', (t) =>
      t.replace('href="/contact/"', 'href="/contact"')), /\/contact lacks the trailing slash/],
    ['a retired redirect points nowhere', edit('work/index.html', (t) =>
      t.replaceAll('/about/#work', '/about-me/#work')), /\/about-me\/.*not in dist/],
    ['llms.txt links a missing page', edit('llms.txt', (t) =>
      t.replace('https://adrianlumley.co/contact/', 'https://adrianlumley.co/contacts/')), /llms\.txt.*\/contacts\/.*not in dist/],
  ],
  'field-contrast': [
    ['the contact field border goes back to --line-strong', edit('contact/index.html', (t) =>
      t.replace('border:1px solid var(--field-line)', 'border:1px solid var(--line-strong)')), /contact\/index\.html: contact field border var\(--line-strong\) is 1\.53:1 against --paper in light mode/],
  ],
};

describe('site rules catch deliberate breaks', () => {
  for (const [rule, list] of Object.entries(cases)) {
    for (const [name, mutate, message] of list) {
      it(`${rule}: ${name}`, () => {
        const r = run(rule, mutate);
        expect(r.out).toMatch(message);
        expect(r.status).toBe(1);
      });
    }
  }
});
