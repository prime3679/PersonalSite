import { describe, expect, it } from 'vitest';
import { longest, Trail } from './trail';

describe('the margin of an essay', () => {
  it('wears most where someone stayed, and not at all where they have not been', () => {
    const trail = new Trail(400, 0.4);
    for (let t = 0; t < 60; t++) trail.stay(1, 40, 160, 120);
    const at = (i: number) => trail.wear[i]!;
    expect(at(90)).toBeGreaterThan(at(60));
    expect(at(90)).toBeGreaterThan(at(140));
    expect(at(300)).toBe(0);
    expect(trail.spent.reduce((n, v) => n + v, 0)).toBeCloseTo(60, 1);
  });

  it('keeps count when the text only fills part of the screen', () => {
    const trail = new Trail(50, 0.4);
    trail.stay(10, -80, 40, 120);
    trail.stay(10, 30, 150, 120);
    expect(trail.spent.reduce((n, v) => n + v, 0)).toBeCloseTo(20, 1);
    expect(trail.wear.every((w) => w >= 0 && w <= 1)).toBe(true);
  });

  it('wears but keeps no count once the end is on screen, where nobody scrolls', () => {
    const trail = new Trail(400, 0.4);
    trail.stay(20, 280, 400, 120, false);
    expect(trail.wear[330]).toBeGreaterThan(0);
    expect(trail.spent.every((s) => s === 0)).toBe(true);
  });

  it('grows back slowly', () => {
    const trail = new Trail(400, 0.4);
    trail.stay(20, 0, 120, 120);
    const was = trail.wear[50]!;
    for (let t = 0; t < 120; t++) trail.stay(1, 250, 370, 120);
    expect(trail.wear[50]).toBeLessThan(was);
    expect(trail.wear[50]).toBeGreaterThan(was / 2);
  });
});

describe('where someone stayed longest', () => {
  const read = (seconds: number[], words = 60) => longest(seconds.map((s) => ({ words, seconds: s })));

  it('is the paragraph that took longer than its length explains', () => {
    expect(read([15, 15, 40, 15, 15])).toBe(2);
    expect(longest([{ words: 60, seconds: 15 }, { words: 60, seconds: 15 }, { words: 200, seconds: 50 }, { words: 60, seconds: 15 }])).toBeNull();
  });

  it('is never the first, where the page was waiting to be read', () => {
    expect(read([90, 15, 15, 15])).toBeNull();
  });

  it('is not a paragraph beside a picture, which gets some of the time spent on it', () => {
    const parts = [15, 15, 60, 30, 15, 15].map((seconds, i) => ({ words: 60, seconds, beside: i === 2 }));
    expect(longest(parts)).toBe(3);
  });

  it('says nothing about someone who scrolled past', () => {
    expect(read([1, 1, 5, 1, 1])).toBeNull();
    expect(read([0, 0, 0, 0])).toBeNull();
  });
});
