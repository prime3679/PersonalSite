#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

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

export const steps = [
  ['type check', 'npm run check'],
  ['unit tests', 'npx vitest run src'],
  ['build', 'npm run build'],
  ['public surface scan', 'node .hermes/verifiers/public-surface-scan.mjs'],
  ['canonical links', 'node .hermes/verifiers/canonical-links.mjs'],
  ['site rules', 'node scripts/site-rules/check.mjs'],
  ['e2e tests', 'npx playwright test --project=chromium --project=mobile-chrome --reporter=line'],
  ['mobile homepage', 'node .hermes/verifiers/mobile-homepage.mjs', { mobilePort: true }],
];

function deployWithWrangler() {
  return new Promise((resolveDeploy) => {
    const deploy = spawn('npx', ['wrangler', 'deploy'], { stdio: 'inherit' });
    deploy.on('exit', (code, signal) => resolveDeploy(signal ? 1 : (code ?? 1)));
    deploy.on('error', (error) => {
      console.error(`deploy gate: wrangler failed to start: ${error.message}`);
      resolveDeploy(1);
    });
  });
}

export async function runGate({
  dryRun = false,
  deploy = deployWithWrangler,
  gateSteps = steps,
  env = process.env,
} = {}) {
  const started = Date.now();
  for (const [name, command, opts = {}] of gateSteps) {
    const stepEnv = { ...env };
    if (opts.mobilePort && !stepEnv.MOBILE_VERIFIER_PORT) stepEnv.MOBILE_VERIFIER_PORT = String(await freePort());
    const t0 = Date.now();
    const result = spawnSync(command, { shell: true, stdio: 'inherit', env: stepEnv, timeout: STEP_TIMEOUT_MS });
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const failed = result.error || result.signal || result.status !== 0;
    if (failed) {
      const why = result.error ? result.error.message : result.signal ? `signal ${result.signal}` : `exit ${result.status}`;
      console.error(`\ndeploy gate: BLOCKED. "${name}" (${command}) failed with ${why} after ${secs}s. Nothing was deployed.`);
      return 1;
    }
    console.log(`deploy gate: ok ${name} (${secs}s)`);
  }

  console.log(`deploy gate: all checks passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (dryRun) {
    console.log('deploy gate: dry run, would run: npx wrangler deploy');
    return 0;
  }
  return await deploy();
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
  const code = await runGate({ dryRun: process.argv.includes('--dry-run') });
  process.exit(code);
}
