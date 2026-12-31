import { describe, expect, it } from 'vitest';
import { say, shares } from './stayed';

const parts = (lawn: number, work: number, writing: number, lab: number) =>
  [['the lawn', lawn], ['the work', work], ['the writing', writing], ['the lab', lab]].map(([name, seconds]) => ({ name: name as string, seconds: seconds as number }));

describe('what someone stayed with on the homepage', () => {
  it('starts with where they stayed longest', () => {
    expect(say(parts(12, 41, 9, 0))).toBe('about 40 seconds with the work, 12 with the lawn, and 9 with the writing.');
    expect(say(parts(31, 0, 0, 0))).toBe('about 30 seconds with the lawn.');
  });

  it('leaves out what they only passed', () => {
    expect(say(parts(20, 18, 2, 3.9))).toBe('about 20 seconds with the lawn and 18 with the work.');
  });

  it('says nothing to someone passing through', () => {
    expect(say(parts(3, 3, 3, 3))).toBe('');
    expect(say(parts(-6, 0, 0, 0))).toBe('');
    expect(say(parts(8, 5, 0, 0))).toBe('');
  });

  it('splits the time between parts that share the screen, by how much of what is read each one is', () => {
    const at = (...tops: number[]) => tops.map((top) => ({ top, bottom: top + 300 }));
    // reading happens between 150 and 700 on a screen this tall
    expect(shares(at(200, 900), 1000)).toEqual([1, 0]);
    expect(shares(at(100, 450), 1000)).toEqual([0.5, 0.5]);
    expect(shares(at(-400, 1200), 1000)).toEqual([0, 0]);
  });

  it('counts in minutes when it was minutes', () => {
    expect(say(parts(130, 95, 40, 12))).toBe('about 2 minutes with the lawn, 2 with the work, 40 seconds with the writing, and 12 with the lab.');
  });
});
