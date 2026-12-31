import { describe, expect, test, vi } from 'vitest';
import atlas from './atlas.json';
import { Bout, clearing, spar } from './bout';
import { plan as lay, type Plan } from './layout';
import { share, simulate, WEEKS, worn, type History } from './sim';

vi.setConfig({ testTimeout: 20_000 });

// two people spar on the lawn. they are company for the picture, not part of
// the evidence: these hold them to that.
const wide = lay(60, 26, 2.6, 2.6);
const tall = lay(25, 36, 1.3, 2.3);
const lawns = [['wide', wide, simulate(wide, wide.trees)], ['tall', tall, simulate(tall, tall.trees)]] as const;
const copy = (h: History): History => ({ ...h, data: h.data.slice() });
const cell = (h: History, x: number, y: number, week: number) => h.data[(week * h.ny + Math.floor(y / 0.2)) * h.nx + Math.floor(x / 0.2)]!;

describe.each(lawns)('two people sparring on a %s lawn', (_, plan: Plan, before: History) => {
  const after = spar(plan, plan.trees, copy(before));
  const [x, y] = after.bout!;

  test('keep clear of the trees, the edges and anywhere people walk', () => {
    const { lawn } = plan;
    expect(Math.min(x - lawn.x, y - lawn.y, lawn.x + lawn.w - x, lawn.y + lawn.h - y)).toBeGreaterThan(1);
    for (const t of plan.trees) expect(Math.hypot(t.x - x, t.y - y)).toBeGreaterThan(atlas.trees[t.name].R * t.k + 1.7);
    for (let dy = -1.6; dy <= 1.6; dy += 0.2) for (let dx = -1.6; dx <= 1.6; dx += 0.2) expect(cell(before, x + dx, y + dy, WEEKS)).toBeLessThan(80);
  });

  test('wear the ground under them a week at a time, and nobody else’s', () => {
    const under = (week: number) => {
      let most = 0;
      for (let dy = -1.4; dy <= 1.4; dy += 0.2) for (let dx = -1.4; dx <= 1.4; dx += 0.2) most = Math.max(most, cell(after, x + dx, y + dy, week));
      return most;
    };
    expect(under(0)).toBe(0);
    expect(under(26)).toBeGreaterThan(under(8));
    expect(under(26)).toBeGreaterThan(120);
    for (let k = 0; k < after.data.length; k++) {
      if (after.data[k] === before.data[k]) continue;
      expect(after.data[k]!).toBeGreaterThan(before.data[k]!);
      const at = k % (after.nx * after.ny);
      expect(Math.hypot(((at % after.nx) + 0.5) * 0.2 - x, (Math.floor(at / after.nx) + 0.5) * 0.2 - y)).toBeLessThan(3);
    }
  });

  test('are left out of every figure, and out of where people would pave', () => {
    for (let week = 0; week <= WEEKS; week++) for (const what of ['grass', 'path'] as const) expect(share(after, week, what)).toBe(share(before, week, what));
    expect(worn(plan, after, plan.trees, WEEKS)).toEqual(worn(plan, before, plan.trees, WEEKS));
  });

  test('stay where they are while they can, and make way for a path', () => {
    expect(clearing(plan, plan.trees, before, [x, y])).toEqual([x, y]);
    const { lawn } = plan;
    const path = Array.from({ length: 40 }, (_, i): [number, number] => [lawn.x + (lawn.w * i) / 39, y]);
    const next = clearing({ ...plan, path }, plan.trees, before, [x, y]);
    if (next) expect(Math.abs(next[1] - y)).toBeGreaterThan(2.5);
  });
});

describe('a round', () => {
  const steps: [number, number][] = [];
  const bout = new Bout(10, 10, (x, y) => steps.push([x, y]));
  const parts: number[] = [];

  test('goes on near one spot, face to face, and both of them get hit', () => {
    const hit = [0, 0];
    for (let t = 0; t < 120; t += 1 / 30) {
      bout.step(1 / 30);
      const [a, b] = bout.pair;
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      expect(apart).toBeGreaterThan(0.6);
      expect(apart).toBeLessThan(2);
      for (const [i, f] of bout.pair.entries()) {
        expect(Math.hypot(f.x - 10, f.y - 10)).toBeLessThan(2);
        if (f.snap > 0.05) hit[i]! += 1;
      }
    }
    expect(hit[1]).toBeGreaterThan(0);
    // still getting hit
    expect(hit[0]).toBeGreaterThan(hit[1]!);
    expect(steps.length).toBeGreaterThan(100);
  });

  test.each([false, true])('is drawn whole, cold or not (%s)', (cold) => {
    parts.length = 0;
    bout.pose(parts, cold);
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.every(Number.isFinite)).toBe(true);
  });

  test('moves over at a jog when it has to', () => {
    bout.move(16, 10);
    bout.step(1);
    expect(bout.x).toBeCloseTo(12.4, 1);
    for (let t = 0; t < 3; t += 0.05) bout.step(0.05);
    expect(bout.x).toBeCloseTo(16, 1);
  });
});
