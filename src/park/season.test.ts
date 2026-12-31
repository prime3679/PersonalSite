import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayOf, look, WHITE } from './season';

const JAN_1 = 0;
const JUL_2 = 182;
const days = Array.from({ length: 365 }, (_, d) => d);

describe('the year on the lawn', () => {
  it('opens under snow with bare trees on new year’s day, and is in full leaf six months later', () => {
    const now = look(JAN_1);
    expect(now.snow).toBe(1);
    expect(now.leaves.every((v) => v === 0)).toBe(true);
    const then = look(JAN_1 + 26 * 7);
    expect(then).toMatchObject({ snow: 0, green: 1 });
    expect(then.leaves.every((v) => v === 1)).toBe(true);
    expect(look(JUL_2)).toEqual(then);
  });

  it('thaws before the grass grows, and flowers before it leafs', () => {
    for (const d of days) {
      const { snow, green } = look(d);
      expect(Math.min(snow, green), `day ${d}`).toBeLessThan(0.1);
    }
    const [plane, maple, locust, cherry, ginkgo] = look(104).leaves;
    expect(cherry).toBe(1);
    for (const other of [plane, maple, locust, ginkgo]) expect(other).toBeLessThan(0.2);
  });

  it('never jumps from one day to the next, new year included', () => {
    for (const d of days) {
      const [a, b] = [look(d), look(d + 1)];
      for (const k of ['snow', 'wet', 'green', 'fallen'] as const) {
        // what has been raked up or snowed under is nobody's to notice
        if (k === 'fallen' && a.snow === 1) continue;
        expect(Math.abs(a[k] - b[k]), `${k}, day ${d}`).toBeLessThan(0.12);
      }
      a.leaves.forEach((v, i) => expect(Math.abs(v - b.leaves[i]!), `leaves ${i}, day ${d}`).toBeLessThan(0.25));
    }
  });

  it('gives every number between nothing and all, on any day and any number of years on', () => {
    for (const d of [-400, -1, 0, 364, 365, 900]) {
      const { year, leaves, snow, wet, green, fallen } = look(d);
      for (const v of [year / 1.1, snow, wet, green, fallen, ...leaves]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect(look(365)).toEqual(look(0));
  });

  it('counts days where the visitor is', () => {
    expect(dayOf(new Date(2027, 0, 1, 0, 5))).toBe(0);
    expect(dayOf(new Date(2027, 0, 1, 23, 55))).toBe(0);
    expect(dayOf(new Date(2027, 6, 2, 12))).toBe(182);
    expect(dayOf(new Date(2027, 11, 31, 12))).toBe(364);
  });

  it('says which days are white, so the page can lay snow down before the script arrives', () => {
    const [first, last] = WHITE;
    for (const d of days) expect(look(d).snow > 0.5, `day ${d}`).toBe(d >= first || d <= last);
    expect(first).toBeGreaterThan(334);
    expect(last).toBeLessThan(80);
  });

  it('is told to nobody who decides where people walk', () => {
    for (const file of ['sim.ts', 'sim.worker.ts', 'crowd.ts', 'path.ts', 'layout.ts']) {
      expect(readFileSync(new URL(file, import.meta.url), 'utf8'), file).not.toMatch(/season'/);
    }
  });
});
