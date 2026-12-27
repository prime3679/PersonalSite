import { describe, expect, it } from 'vitest';
import { Pace } from './pace';

/** runs a machine that takes `cost` seconds for a frame at a given density, and says where it ends up */
const run = (pace: Pace, seconds: number, cost: (density: number, at: number) => number) => {
  const seen = [pace.density];
  for (let at = 0; at < seconds;) {
    const gap = cost(pace.density, at);
    at += gap;
    if (pace.frame(gap)) seen.push(pace.density);
  }
  return seen;
};
const smooth = 1 / 60;

describe('how finely the lawn is drawn', () => {
  it('draws every pixel of the screen on a machine that keeps up', () => {
    expect(run(new Pace(3), 60, () => smooth)).toEqual([3]);
    expect(run(new Pace(2), 60, () => smooth)).toEqual([2]);
    expect(run(new Pace(2.625), 60, () => smooth)).toEqual([2.625]);
  });

  it('gets its pixels back after one bad moment', () => {
    // a phone that stutters for two seconds while something else opens
    const seen = run(new Pace(3), 40, (_, at) => (at > 3 && at < 5 ? 0.04 : smooth));
    expect(Math.min(...seen)).toBeLessThan(3);
    expect(seen.at(-1)).toBe(3);
  });

  it('does so again later in the visit', () => {
    const seen = run(new Pace(3), 200, (_, at) => (at % 50 > 3 && at % 50 < 5 ? 0.04 : smooth));
    expect(seen.at(-1)).toBe(3);
  });

  it('stops asking a machine that cannot', () => {
    // sixty frames at two pixels, thirty five at three
    const seen = run(new Pace(3), 200, (density) => (density > 2 ? 0.028 : smooth));
    expect(seen.at(-1)).toBe(2);
    expect(seen.length).toBeLessThan(8);
  });

  it('goes down until it is quick enough, and never below one', () => {
    expect(run(new Pace(3), 60, (density) => 0.013 * density * density).at(-1)).toBe(1);
    expect(run(new Pace(2), 60, (density) => 0.2 * density).at(-1)).toBe(1);
    expect(run(new Pace(1), 60, () => 0.2)).toEqual([1]);
    expect(run(new Pace(0.8), 60, () => 0.2)).toEqual([0.8]);
  });

  it('leaves a phone that is saving its battery at two pixels', () => {
    expect(run(new Pace(3), 60, () => 1 / 30)).toEqual([3, 2]);
    expect(run(new Pace(2), 60, () => 1 / 30)).toEqual([2, 1.5, 2]);
  });
});
