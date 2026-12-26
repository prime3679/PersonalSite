import { describe, expect, test, vi } from 'vitest';
import { Crowd } from './crowd';
import { plan as lay, planted, type Plan, type Tree } from './layout';
import { inTheWay, simulate, WEEKS, type History } from './sim';

// each of these walks half a year or more, and a shared machine takes its time
vi.setConfig({ testTimeout: 20_000 });

// the homepage claims one thing about this lawn: nobody is told to take the
// diagonal, and a trail turns up there anyway. these hold it to that.
const wide = lay(60, 26, 2.6, 2.6);
const tall = lay(25, 36, 1.3, 2.3);
const year = simulate(wide, wide.trees);

const wearAt = (h: History, week: number, x: number, y: number, r = 1.2) => {
  let worst = 0;
  for (let j = Math.floor((y - r) / 0.2); j <= (y + r) / 0.2; j++) {
    for (let i = Math.floor((x - r) / 0.2); i <= (x + r) / 0.2; i++) {
      if (i < 0 || j < 0 || i >= h.nx || j >= h.ny) continue;
      worst = Math.max(worst, h.data[(week * h.ny + j) * h.nx + i]!);
    }
  }
  return worst;
};
const total = (h: History, week: number) => {
  const cell = h.nx * h.ny;
  let sum = 0;
  for (let k = week * cell; k < (week + 1) * cell; k++) sum += h.data[k]!;
  return sum;
};
/** the most worn spot in a column of the lawn, as a height in metres */
const trailAt = (h: History, plan: Plan, x: number) => {
  let best = 0;
  let y = 0;
  const i = Math.floor(x / 0.2);
  for (let j = Math.ceil((plan.lawn.y + 1) / 0.2); j < (plan.lawn.y + plan.lawn.h - 1) / 0.2; j++) {
    const w = h.data[(WEEKS * h.ny + j) * h.nx + i]!;
    if (w > best) { best = w; y = j * 0.2; }
  }
  return { y, wear: best };
};

describe('the trail', () => {
  test('is not there at launch, and only the walking puts it there', () => {
    expect(total(year, 0)).toBe(0);
    expect(total(year, 4)).toBeGreaterThan(0);
    for (const week of [8, 16, WEEKS]) expect(total(year, week)).toBeGreaterThan(total(year, week / 2));
  });

  test.each([['wide', wide], ['tall', tall]] as const)('runs corner to corner on a %s lawn', (_, plan) => {
    const h = plan === wide ? year : simulate(plan, plan.trees);
    const { lawn } = plan;
    const spots = [0.2, 0.35, 0.5, 0.65, 0.8].map((t) => trailAt(h, plan, lawn.x + lawn.w * t));
    for (const spot of spots) expect(spot.wear).toBeGreaterThan(150);
    for (let i = 1; i < spots.length; i++) expect(spots[i]!.y).toBeGreaterThan(spots[i - 1]!.y);
    // a few people clip the other two corners. nobody makes a path of them
    const least = Math.min(...spots.map((spot) => spot.wear));
    expect(wearAt(h, WEEKS, lawn.x + lawn.w - 2, lawn.y + 2)).toBeLessThan(least / 2);
    expect(wearAt(h, WEEKS, lawn.x + 2, lawn.y + lawn.h - 2)).toBeLessThan(least / 2);
  });

  test.each([1, 2])('is not one lucky crowd (seed %i)', (seed) => {
    const h = simulate(wide, wide.trees, seed);
    const spots = [0.2, 0.5, 0.8].map((t) => trailAt(h, wide, wide.lawn.x + wide.lawn.w * t));
    for (const spot of spots) expect(spot.wear).toBeGreaterThan(150);
    expect(spots[1]!.y).toBeGreaterThan(spots[0]!.y);
    expect(spots[2]!.y).toBeGreaterThan(spots[1]!.y);
  });

  test('is the same every time', () => {
    // byte by byte: toEqual takes seconds over an array this long
    const bytes = ({ data }: typeof year) => Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const again = bytes(simulate(wide, wide.trees));
    expect(again.length).toBeGreaterThan(1000);
    expect(again.equals(bytes(year))).toBe(true);
  });

  test('goes around a tree planted on it', () => {
    const x = wide.lawn.x + wide.lawn.w * 0.5;
    const { y } = trailAt(year, wide, x);
    const tree = planted(x, y);
    const after = simulate(wide, [...wide.trees, tree]);
    expect(wearAt(year, WEEKS, x, y)).toBeGreaterThan(150);
    expect(wearAt(after, WEEKS, x, y)).toBeLessThan(20);
    const round = trailAt(after, wide, x);
    expect(round.wear).toBeGreaterThan(120);
    expect(Math.abs(round.y - y)).toBeGreaterThan(tree.keep - 0.6);
  });

  // what the button does: every tree goes where the last trail was
  test.each([['wide', wide], ['tall', tall]] as const)('comes back after each of three trees planted in its way on a %s lawn', (_, plan) => {
    let trees = [...plan.trees];
    let h = simulate(plan, trees);
    for (let n = 0; n < 3; n++) {
      const [x, y] = inTheWay(plan, h, trees);
      expect(wearAt(h, WEEKS, x, y)).toBeGreaterThan(150);
      const tree = planted(x, y, trees);
      const near = trees.filter((t) => Math.hypot(t.x - x, t.y - y) < 14);
      expect(near.some((t) => t.name === tree.name && !!t.flip === !!tree.flip)).toBe(false);
      trees = [...trees, tree];
      h = simulate(plan, trees);
      expect(wearAt(h, WEEKS, x, y)).toBeLessThan(20);
      // still a path most of the way across
      const spots = [0.2, 0.35, 0.5, 0.65, 0.8].map((t) => trailAt(h, plan, plan.lawn.x + plan.lawn.w * t).wear);
      expect(spots.filter((w) => w > 150).length).toBeGreaterThanOrEqual(3);
    }
  }, 30_000);
});

describe('the people', () => {
  const walk = (week: number, trees: Tree[], h: History) => {
    const crowd = new Crowd(wide, trees, h);
    crowd.settle(week);
    let on = 0;
    let seen = 0;
    let spun = 0;
    let trunk = Infinity;
    for (let t = 0; t < 60 * 60; t++) {
      crowd.step(1 / 60, week);
      for (const w of crowd.walkers) {
        spun = Math.max(spun, Math.abs(w.spin));
        if (t % 30) continue;
        for (const tree of trees) trunk = Math.min(trunk, Math.hypot(w.x - tree.x, w.y - tree.y));
        const { lawn } = wide;
        if (w.x < lawn.x || w.x > lawn.x + lawn.w) continue;
        seen++;
        if (w.y > lawn.y + 1 && w.y < lawn.y + lawn.h - 1) on++;
      }
    }
    return { share: on / seen, spun, trunk };
  };

  test('mostly keep to the planned way at launch and mostly cut across after six months', () => {
    const launch = walk(0, wide.trees, year);
    const later = walk(WEEKS, wide.trees, year);
    expect(launch.share).toBeLessThan(0.45);
    expect(later.share).toBeGreaterThan(0.45);
    expect(later.share).toBeGreaterThan(launch.share + 0.15);
  });

  test('never spin on the spot or walk through a trunk', () => {
    const { spun, trunk } = walk(WEEKS, wide.trees, year);
    expect(spun).toBeLessThanOrEqual(1.5);
    expect(trunk).toBeGreaterThan(0.45);
  });
});
