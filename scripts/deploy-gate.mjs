#!/usr/bin/env node
// Fail-closed gate in front of `wrangler deploy`.
//
// On 2026-12-16 a deploy went out one minute after mobile-homepage.mjs exited 1,
// because the deploy command only ran the build. Now every check runs first, in
// order, and the first nonzero exit stops the deploy. A check that cannot start,
// times out, or dies on a signal also stops it.
//
//   node scripts/deploy-gate.mjs            # run checks, then deploy
//   node scripts/deploy-gate.mjs --dry-run  # run checks, print the deploy command, do not deploy
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';

const dryRun = process.argv.includes('--dry-run');
const STEP_TIMEOUT_MS = 10 * 60 * 1000;

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

const steps = [
  ['type check', 'npm run check'],
  ['unit tests', 'npx vitest run src'],
  ['build', 'npm run build'],
  ['public surface scan', 'node .hermes/verifiers/public-surface-scan.mjs'],
  ['canonical links', 'node .hermes/verifiers/canonical-links.mjs'],
  ['site rules', 'node scripts/site-rules/check.mjs'],
  ['e2e tests', 'npx playwright test --project=chromium --project=mobile-chrome --reporter=line'],
  ['mobile homepage', 'node .hermes/verifiers/mobile-homepage.mjs', { mobilePort: true }],
];

const started = Date.now();
for (const [name, command, opts = {}] of steps) {
  const env = { ...process.env };
  if (opts.mobilePort && !env.MOBILE_VERIFIER_PORT) env.MOBILE_VERIFIER_PORT = String(await freePort());
  const t0 = Date.now();
  const result = spawnSync(command, { shell: true, stdio: 'inherit', env, timeout: STEP_TIMEOUT_MS });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const failed = result.error || result.signal || result.status !== 0;
  if (failed) {
    const why = result.error ? result.error.message : result.signal ? `signal ${result.signal}` : `exit ${result.status}`;
    console.error(`\ndeploy gate: BLOCKED. "${name}" (${command}) failed with ${why} after ${secs}s. Nothing was deployed.`);
    process.exit(1);
  }
  console.log(`deploy gate: ok ${name} (${secs}s)`);
}

console.log(`deploy gate: all checks passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
if (dryRun) {
  console.log('deploy gate: dry run, would run: npx wrangler deploy');
  process.exit(0);
}
const deploy = spawn('npx', ['wrangler', 'deploy'], { stdio: 'inherit' });
deploy.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
deploy.on('error', (error) => {
  console.error(`deploy gate: wrangler failed to start: ${error.message}`);
  process.exit(1);
});
