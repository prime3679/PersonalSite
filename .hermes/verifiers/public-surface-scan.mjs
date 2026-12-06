import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scaffoldMarkers = ['homepage / hero', 'lab / flagship card', 'signal room / episode log', 'OpenClaw'];
const retiredNames = ['operator stack', 'familyos', 'bishop-bench', 'mission control', 'signal room', 'rogue', 'hyperscience', 'trust layer'];
const retiredCheckoutHosts = ['buy.stripe.com'];
const retiredSlugFragments = ['-connector'];
const emDash = '—';

export function surfaceFailures(entries) {
  const failures = [];
  for (const { rel, text } of entries) {
    const lower = text.toLowerCase();
    for (const term of scaffoldMarkers) {
      const haystack = term === 'OpenClaw' ? text : lower;
      const needle = term === 'OpenClaw' ? term : term.toLowerCase();
      if (haystack.includes(needle)) failures.push(`${rel}: forbidden marker '${term}'`);
    }
    if (text.includes(emDash)) failures.push(`${rel}: forbidden marker '${emDash}'`);
    for (const term of [...retiredNames, ...retiredCheckoutHosts, ...retiredSlugFragments]) {
      if (lower.includes(term)) failures.push(`${rel}: retired primary-surface marker '${term}'`);
    }
  }
  return failures;
}

function files(path) {
  const stat = statSync(path);
  if (stat.isDirectory()) return readdirSync(path).flatMap((entry) => files(join(path, entry)));
  return /\.(html|xml|css|js)$/.test(path) ? [path] : [];
}

const executedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (executedDirectly) {
  const root = process.cwd();
  const dist = join(root, 'dist');
  const entries = files(dist).map((path) => ({
    rel: path.replace(root + '/', ''),
    text: readFileSync(path, 'utf8'),
  }));
  const failures = surfaceFailures(entries);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('public surface scan passed');
}
