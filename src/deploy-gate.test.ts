import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runGate } from '../scripts/deploy-gate.mjs';

const script = join(import.meta.dirname, '../scripts/deploy-gate.mjs');

describe('deploy gate', () => {
  it('does not deploy when a check exits nonzero', async () => {
    let deployed = false;
    const code = await runGate({
      gateSteps: [['unit tests', 'node -e "process.exit(7)"']],
      deploy: async () => {
        deployed = true;
        return 0;
      },
    });
    expect(code).toBe(1);
    expect(deployed).toBe(false);
  });

  it('does not deploy on a dry run after every check passes', async () => {
    let deployed = false;
    const code = await runGate({
      dryRun: true,
      gateSteps: [['unit tests', 'node -e "process.exit(0)"']],
      deploy: async () => {
        deployed = true;
        return 0;
      },
    });
    expect(code).toBe(0);
    expect(deployed).toBe(false);
  });

  it('the deploy command stops at the first failed check and never starts wrangler', () => {
    const dir = mkdtempSync(join(tmpdir(), 'deploy-gate-'));
    const marker = join(dir, 'wrangler-started');
    writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexit 3\n');
    writeFileSync(join(dir, 'npx'), `#!/bin/sh\necho started > "${marker}"\nexit 0\n`);
    chmodSync(join(dir, 'npm'), 0o755);
    chmodSync(join(dir, 'npx'), 0o755);
    try {
      const result = spawnSync(process.execPath, [script, '--dry-run'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('deploy gate: BLOCKED. "type check" (npm run check) failed with exit 3');
      expect(result.stderr).toContain('Nothing was deployed.');
      expect(existsSync(marker)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
