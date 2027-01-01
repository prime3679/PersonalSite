// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { Hand, Ink, LIMIT, MOST, Paper, SETTINGS, compose, entire, inkLink, normalizeDrawing, places, readInkLink, sheetFor } from '../public/lab/ink-field/ink.js';

type Drawing = ReturnType<typeof normalizeDrawing>;

const phone = sheetFor(390, 740);
const desk = sheetFor(1280, 690);

const sheet = (drawing: Drawing, width = 320) => {
  const scale = width / drawing.wide;
  return new Paper(width, Math.round(drawing.tall * scale), scale);
};
const paint = (drawing: Drawing, paper = sheet(drawing), ticks = Infinity) => {
  const ink = new Ink(drawing, paper);
  while (ink.tick < ticks && ink.step());
  return ink;
};
// how dark each point of the paper is, from 0 to 1
const dark = (paper: Paper) => {
  const out = new Uint32Array(paper.width * paper.height);
  paper.develop(out, paper.width, 0, 0, paper.width, paper.height);
  return Float32Array.from(out, (c) => 1 - (c & 255) / 239);
};
const bare = (tones: Float32Array) => tones.reduce((sum, tone) => sum + (tone < 0.08 ? 1 : 0), 0) / tones.length;

// a hand that goes somewhere, and what it wrote down. `watch` sees every tick
const byHand = (drawing: Drawing, now: number, way: [number, number][], watch: () => void = () => {}) => {
  const hand = new Hand(drawing, now, ...way[0]);
  for (const [x, y] of way) {
    Object.assign(hand, { toX: x, toY: y });
    hand.tick();
    watch();
  }
  hand.lift();
};
const curve = (ticks: number, across = 700): [number, number][] => Array.from({ length: ticks }, (_, i) => [-across / 2 + (across * i) / ticks, Math.sin(i / 9) * 110]);

describe('the paint', () => {
  it('is the same every time for the same drawing, and other for another sheet', () => {
    const first = dark(paint(compose(4821, desk)).paper);
    expect(dark(paint(compose(4821, desk)).paper)).toEqual(first);
    expect(dark(paint(compose(4822, desk)).paper)).not.toEqual(first);
  });

  it('painted while the hand moves is what the drawing paints afterwards', () => {
    const live = normalizeDrawing({ seed: 77, ...desk });
    const ink = new Ink(live, sheet(live));
    let now = 0;
    const tick = () => { now += 1; ink.step(); };
    byHand(live, now, curve(70), tick);
    for (let i = 0; i < 40; i += 1) tick();
    // a second stroke, while the first is still wet
    byHand(live, now, [...curve(30, 300), ...Array.from({ length: 50 }, () => [150, 40] as [number, number])], tick);
    while (ink.step());

    const replay = paint(normalizeDrawing(JSON.parse(JSON.stringify(live))));
    expect(dark(replay.paper)).toEqual(dark(ink.paper));
  });

  it('dries, and leaves most of the paper alone for good', () => {
    for (const [seed, size] of [[1000, phone], [4821, desk], [9999, phone]] as const) {
      const ink = paint(compose(seed, size));
      // within a quarter of a minute
      expect(ink.tick).toBeLessThan(900);
      const then = dark(ink.paper);
      expect(bare(then)).toBeGreaterThan(0.6);
      for (let i = 0; i < 7200; i += 1) ink.step();
      expect(dark(ink.paper)).toEqual(then);
    }
  });

  it('is black where the brush pressed, and paper where nothing was done', () => {
    const drawing = normalizeDrawing({ seed: 5, ...desk, turbulence: 0, drift: 0, strokes: [[0, [-300, 0, 20]]] });
    const paper = sheet(drawing, 640);
    const tones = dark(paint(drawing, paper).paper);
    const at = (x: number, y: number) => tones[Math.round(y * paper.scale + paper.height / 2) * paper.width + Math.round(x * paper.scale + paper.width / 2)];
    expect(at(-300, 0)).toBeGreaterThan(0.85);
    expect(at(300, 0)).toBeLessThan(0.08);
  });

  it('is the same drawing at any size', () => {
    const drawing = compose(3003, desk);
    // both brought down to the same coarse squares
    const coarse = (width: number) => {
      const { paper } = paint(drawing, sheet(drawing, width));
      const tones = dark(paper);
      const side = width / 40;
      const rows = Math.floor(paper.height / side);
      const sums = new Float64Array(40 * rows);
      for (let y = 0; y < rows * side; y += 1) for (let x = 0; x < width; x += 1) sums[Math.floor(y / side) * 40 + Math.floor(x / side)] += tones[y * width + x] / side ** 2;
      return sums;
    };
    const [small, large] = [coarse(320), coarse(1600)];
    const mean = (list: Float64Array) => list.reduce((sum, n) => sum + n, 0) / list.length;
    const [a, b] = [mean(small), mean(large)];
    let [up, downA, downB] = [0, 0, 0];
    small.forEach((n, i) => { up += (n - a) * (large[i] - b); downA += (n - a) ** 2; downB += (large[i] - b) ** 2; });
    expect(up / Math.sqrt(downA * downB)).toBeGreaterThan(0.98);
    expect(Math.abs(a - b) / b).toBeLessThan(0.15);
  });

  it('goes another way in other water', () => {
    const drawing = compose(2121, desk);
    const usual = dark(paint(drawing).paper);
    for (const change of [{ turbulence: 90 }, { drift: 100 }, { ink: 90 }, { embers: 100 }]) expect(dark(paint({ ...drawing, ...change }).paper)).not.toEqual(usual);
  });
});

describe('a new sheet', () => {
  it('keeps every stroke on the paper, on a phone and on a desk', () => {
    for (const size of [phone, desk]) {
      for (let seed = 1000; seed < 1400; seed += 1) {
        const { strokes, wide, tall } = compose(seed, size);
        expect(strokes.length).toBeGreaterThan(1);
        for (const [, ...list] of strokes) for (const [x, y] of list as number[][]) expect(Math.abs(x) < wide / 2 - 50 && Math.abs(y) < tall / 2 - 50, `sheet ${seed}: ${x}, ${y}`).toBe(true);
      }
    }
  });

  it('has the same room on every screen', () => {
    for (const size of [phone, desk, sheetFor(844, 280)]) expect(size.wide * size.tall).toBeCloseTo(1_000_000, -4);
  });
});

describe('the hand', () => {
  it('writes down how long it stayed', () => {
    const drawing = normalizeDrawing({ seed: 1, ...desk });
    byHand(drawing, 12, Array.from({ length: 41 }, () => [30.4, -20.6] as [number, number]));
    expect(drawing.strokes).toEqual([[12, [30, -21, 40]]]);
  });

  it('comes up by itself after fifteen seconds in one place', () => {
    const hand = new Hand(normalizeDrawing({ seed: 1, ...desk }), 0, 0, 0);
    let ticks = 0;
    while (hand.tick()) ticks += 1;
    expect(ticks).toBe(900);
  });

  it('stops when the bottle is empty', () => {
    const drawing = normalizeDrawing({ seed: 1, ...desk });
    const hand = new Hand(drawing, 0, 0, 0);
    let side = 1;
    while (hand.tick()) { side = -side; Object.assign(hand, { toX: 400 * side, toY: 0 }); }
    hand.lift();
    // not one place more, or a link would leave it out
    expect(places(drawing)).toBe(LIMIT);
  });
});

describe('a link', () => {
  const drawing = compose(4821, phone);
  Object.assign(drawing, { turbulence: 80, drift: 0, ink: 100, embers: 5 });
  byHand(drawing, 400, curve(60));

  it('brings back the whole drawing', () => {
    expect(readInkLink(inkLink(drawing))).toEqual(normalizeDrawing(drawing));
  });

  it('holds only what an address may hold', () => {
    expect(inkLink(drawing)).toMatch(/^#[a-z0-9=&._-]+$/);
  });

  it('stays short enough to send, even with an empty bottle', () => {
    const full = normalizeDrawing({ seed: 1, ...desk });
    for (let i = 0; places(full) < LIMIT; i += 1) byHand(full, i * 200, curve(90, 1100));
    expect(inkLink(normalizeDrawing(full)).length).toBeLessThan(9000);
  });

  it('is nothing when it is broken, and never more than a sheet can hold', () => {
    for (const hash of ['', '#', '#seed=12', '#strokes=0_0.0.0', '#seed=abcd&strokes=0_0.0.0', '#seed=12345&strokes=0']) expect(readInkLink(hash), hash).toBeNull();
    const odd = readInkLink(`#seed=12&wide=999999&tall=-4&ink=900&strokes=zzzzz_zzzzz.zzzzz.zzzzz-x-_-.._0_1.1-${Array.from({ length: 4000 }, () => '0_2.2.2').join('-')}`)!;
    expect(odd).toMatchObject({ seed: 12, wide: 6000, tall: 300, ink: 100, turbulence: SETTINGS.turbulence });
    expect(places(odd)).toBeLessThanOrEqual(LIMIT);
    for (const [t, ...list] of odd.strokes) {
      expect(t).toBeLessThanOrEqual(500_000);
      for (const [x, y, stay] of list as number[][]) expect(Math.max(Math.abs(x), Math.abs(y)) <= 4000 && stay <= 900).toBe(true);
    }
  });

  it('cannot ask for more than a hand could do', () => {
    const everywhere = (stroke: (i: number) => number[][], n: number) => normalizeDrawing({ seed: 3, ...desk, ink: 100, turbulence: 100, strokes: Array.from({ length: n }, (_, i) => [0, ...stroke(i)]) });
    const attacks = [everywhere((i) => [[i - 500, 0, 900]], 1000), everywhere((i) => [[-600, i - 250, 0], [600, i - 250, 0]], 500)];
    for (const attack of attacks) {
      const ink = paint(attack, sheet(attack, 60), 40);
      expect(ink.brushes.length).toBeGreaterThan(0);
      expect(ink.brushes.filter((it, s) => it.p < attack.strokes[s]!.length).length).toBeLessThanOrEqual(MOST.brushes);
      expect(ink.threads.length).toBeLessThanOrEqual(MOST.threads);
      expect(ink.pools.length).toBeLessThanOrEqual(MOST.pools);
    }
    // and somebody scribbling from edge to edge as fast as they can is never cut short
    const wild = normalizeDrawing({ seed: 3, ...desk, ink: 100, turbulence: 100 });
    byHand(wild, 0, Array.from({ length: 240 }, (_, i) => [Math.cos(i / 2) * 560, i - 120] as [number, number]));
    const ink = new Ink(wild, sheet(wild, 60));
    let [threads, pools] = [0, 0];
    while (ink.tick < 240 && ink.step()) [threads, pools] = [Math.max(threads, ink.threads.length), Math.max(pools, ink.pools.length)];
    expect(threads).toBeGreaterThan(5000);
    expect(threads).toBeLessThan(MOST.threads);
    expect(pools).toBeLessThan(MOST.pools);
  });

  it('takes in what was painted past the edge', () => {
    const past = normalizeDrawing({ seed: 1, wide: 1000, tall: 1000, strokes: [[0, [700, -40, 3]]] });
    expect(entire(past)).toMatchObject({ wide: 1440, tall: 1000 });
  });
});
