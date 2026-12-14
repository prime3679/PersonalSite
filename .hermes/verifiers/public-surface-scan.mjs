import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const scaffoldMarkers = ['homepage / hero', 'lab / flagship card', 'signal room / episode log', 'OpenClaw'];
const retiredNames = ['operator stack', 'familyos', 'bishop-bench', 'mission control', 'signal room', 'rogue', 'hyperscience', 'trust layer', 'past the pilot'];
const retiredCheckoutHosts = ['buy.stripe.com'];
const retiredHosts = ['pastthepilot.adrianlumley.co'];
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
    for (const term of [...retiredNames, ...retiredCheckoutHosts, ...retiredHosts, ...retiredSlugFragments]) {
      if (lower.includes(term)) failures.push(`${rel}: retired primary-surface marker '${term}'`);
    }
  }
  return failures;
}

function files(path) {
  const stat = statSync(path);
  if (stat.isDirectory()) return readdirSync(path).flatMap((entry) => files(join(path, entry)));
  return /\.(html|xml|css|js|txt)$/.test(path) ? [path] : [];
}

function repoRelative(root, file) {
  return relative(root, file).split(sep).join('/');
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
  const root = process.cwd();
  const dist = join(root, 'dist');
  const entries = files(dist).map((file) => ({
    rel: repoRelative(root, file),
    text: readFileSync(file, 'utf8'),
  }));
  const failures = surfaceFailures(entries);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('public surface scan passed');
}
