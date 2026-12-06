import { describe, expect, it } from 'vitest';
import { surfaceFailures } from '../.hermes/verifiers/public-surface-scan.mjs';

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

  it('reports the same retired markers for a lab page and any other page', () => {
    const marker = (failure: string) => failure.slice(failure.indexOf(':') + 1);
    const lab = surfaceFailures([{ rel: 'dist/lab/index.html', text: retiredLab }]);
    const about = surfaceFailures([{ rel: 'dist/about/index.html', text: retiredLab }]);
    expect(lab.map(marker)).toEqual(about.map(marker));
    expect(lab).toHaveLength(1);
  });
});
