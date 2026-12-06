import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { surfaceFailures } from '../.hermes/verifiers/public-surface-scan.mjs';

const script = join(import.meta.dirname, '../.hermes/verifiers/public-surface-scan.mjs');

function runScan(cwd: string, entry = script) {
  return spawnSync(process.execPath, [entry], { cwd, encoding: 'utf8' });
}

function withDist(write: (dist: string) => void) {
  const cwd = mkdtempSync(join(tmpdir(), 'surface-'));
  const dist = join(cwd, 'dist');
  mkdirSync(join(dist, 'lab'), { recursive: true });
  write(dist);
  try {
    return runScan(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const retiredLab = [
  '<section id="rogue">',
  '<h2 id="rogue-h">rogue</h2>',
  '<p>running since May 2026, not as a demo but as the local system i keep using.</p>',
].join('');

describe('public surface scan', () => {
  it('flags the retired rogue section when it is published under lab', () => {
    const failures = surfaceFailures([{ rel: 'dist/lab/index.html', text: retiredLab }]);
    expect(failures.some((failure) => failure.includes("marker 'rogue'"))).toBe(true);
  });

  it('keeps the lab ledger and rejects the paid checkout host', () => {
    const ledger = '<h2>past the pilot</h2><a href="https://pastthepilot.adrianlumley.co">open the ledger</a>';
    expect(surfaceFailures([{ rel: 'dist/lab/index.html', text: ledger }])).toEqual([]);
    const checkout = '<a href="https://buy.stripe.com/test">pay</a>';
    expect(surfaceFailures([{ rel: 'dist/about/index.html', text: checkout }]).join('\n')).toContain('buy.stripe.com');
  });

  it('rejects a connector teardown slug', () => {
    const text = '<a href="/writing/claude-gmail-connector-data/">gmail</a>';
    expect(surfaceFailures([{ rel: 'dist/writing/index.html', text }]).join('\n')).toContain('-connector');
  });

  it('reports the same retired markers for a lab page and any other page', () => {
    const marker = (failure: string) => failure.slice(failure.indexOf(':') + 1);
    const lab = surfaceFailures([{ rel: 'dist/lab/index.html', text: retiredLab }]);
    const about = surfaceFailures([{ rel: 'dist/about/index.html', text: retiredLab }]);
    expect(lab.map(marker)).toEqual(about.map(marker));
    expect(lab).toHaveLength(1);
  });

  it('exits 1 when dist/lab/index.html contains the retired rogue section', () => {
    const result = withDist((dist) => {
      writeFileSync(join(dist, 'lab', 'index.html'), retiredLab);
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("dist/lab/index.html: retired primary-surface marker 'rogue'");
  });

  it('exits 0 when the lab page only names the ledger', () => {
    const ledger = '<h2>past the pilot</h2><a href="https://pastthepilot.adrianlumley.co">open the ledger</a>';
    const result = withDist((dist) => {
      writeFileSync(join(dist, 'lab', 'index.html'), ledger);
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('public surface scan passed');
  });

  it('scans lab pages when the verifier is started through a symlink', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'surface-link-'));
    const link = join(cwd, 'scan.mjs');
    mkdirSync(join(cwd, 'dist', 'lab'), { recursive: true });
    writeFileSync(join(cwd, 'dist', 'lab', 'index.html'), retiredLab);
    symlinkSync(script, link);
    try {
      const result = runScan(cwd, link);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("dist/lab/index.html: retired primary-surface marker 'rogue'");
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
