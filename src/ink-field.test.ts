// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { Hand, Ink, LIMIT, MOST, Paper, SETTINGS, compose, extent, inkLink, lay, normalizeDrawing, places, readInkLink, sheetFor } from '../public/lab/ink-field/ink.js';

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
// in how many places two sheets are not the same. toEqual finds that too, but takes
// seconds over half a million numbers
const apart = (one: Float32Array | Uint32Array, other: Float32Array | Uint32Array) => {
  expect(one.length).toBe(other.length);
  let places = 0;
  for (let i = 0; i < one.length; i += 1) if (!Object.is(one[i], other[i])) places += 1;
  return places;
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
    expect(apart(dark(paint(compose(4821, desk)).paper), first)).toBe(0);
    expect(apart(dark(paint(compose(4822, desk)).paper), first)).toBeGreaterThan(1000);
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
    expect(apart(dark(replay.paper), dark(ink.paper))).toBe(0);
  });

  it('dries, and leaves most of the paper alone for good', () => {
    for (const [seed, size] of [[1000, phone], [4821, desk], [9999, phone]] as const) {
      const ink = paint(compose(seed, size));
      // within a quarter of a minute
      expect(ink.tick).toBeLessThan(900);
      const then = dark(ink.paper);
      expect(bare(then)).toBeGreaterThan(0.6);
      for (let i = 0; i < 7200; i += 1) ink.step();
      expect(apart(dark(ink.paper), then)).toBe(0);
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

  it('takes the last stroke off as if it had never been painted', () => {
    // three strokes, each begun while the one before is still wet
    const live = normalizeDrawing({ seed: 41, ...desk });
    const ink = new Ink(live, sheet(live, 640), { marks: true });
    let now = 0;
    const tick = () => { now += 1; ink.step(); };
    for (const way of [curve(60), curve(40, 300).map(([x, y]) => [y, x] as [number, number]), curve(50, 500)]) {
      byHand(live, now, way, tick);
      for (let i = 0; i < 25; i += 1) tick();
    }
    while (ink.step());
    // the page only colours the squares that the paper says are wet
    const colour = (paper: Paper, screen = new Uint32Array(paper.width * paper.height)) => {
      for (const [x0, y0, x1, y1] of paper.squares()) paper.develop(screen.subarray(y0 * paper.width + x0), paper.width, x0, y0, x1, y1);
      return screen;
    };
    const screen = colour(ink.paper);
    for (const left of [2, 1, 0]) {
      expect(ink.back(left)).toBe(true);
      while (ink.step());
      expect(live.strokes).toHaveLength(left);
      const fresh = paint(normalizeDrawing(JSON.parse(JSON.stringify(live))), sheet(live, 640));
      for (const layer of ['ink', 'clay', 'wash'] as const) expect(apart(ink.paper[layer], fresh.paper[layer]), `${left} left: ${layer}`).toBe(0);
      expect(apart(colour(ink.paper, screen), colour(fresh.paper)), `${left} left: the screen`).toBe(0);
    }
  });

  it('can go on after that, and says so when it has to be painted again', () => {
    const live = normalizeDrawing({ seed: 42, ...desk });
    const ink = new Ink(live, sheet(live), { marks: true });
    const tick = () => { ink.step(); };
    const stroke = (way: [number, number][]) => { byHand(live, ink.tick, way, tick); while (ink.step()); };
    stroke(curve(40));
    stroke(curve(30, 300));
    expect(ink.back(1)).toBe(true);
    stroke(curve(50, 600).map(([x, y]) => [x, -y] as [number, number]));
    expect(apart(dark(ink.paper), dark(paint(normalizeDrawing(JSON.parse(JSON.stringify(live)))).paper))).toBe(0);
    // not two at a time, and not without marks
    expect(ink.back(0)).toBe(false);
    expect(live.strokes).toHaveLength(2);
    const plain = paint(normalizeDrawing(live));
    expect(plain.back(1)).toBe(false);
    // a stroke that the paint has not reached yet only has to be struck out
    live.strokes.push([ink.tick + 50, [0, 0, 5]]);
    expect(ink.back(2)).toBe(true);
    expect(live.strokes).toHaveLength(2);
  });

  it('keeps no more to go back to than it has room for', () => {
    const many = normalizeDrawing({ seed: 5, ...desk, strokes: Array.from({ length: 90 }, (_, i) => [i * 40, [-500 + i * 11, -200, 3], [-480 + i * 11, 200, 0]]) });
    expect(paint(many, sheet(many), 300).paper.marks).toHaveLength(0);
    const marked = new Ink(many, sheet(many), { marks: true });
    while (marked.step());
    expect(marked.paper.marks.length).toBeGreaterThan(2);
    expect(marked.paper.marks.length).toBeLessThanOrEqual(24);
    const kept = marked.paper.marks.reduce((sum: number, { squares }: { squares: (Float32Array | null)[][] }) => sum + squares.reduce((n, copies) => n + copies.filter(Boolean).length, 0), 0);
    expect(kept).toBeLessThanOrEqual(marked.paper.wet.length * 6);
  });

  it('has a rough draft that looks like it', () => {
    const drawing = compose(3003, desk);
    const [fine, rough] = [1, 4].map((every) => {
      const paper = sheet(drawing);
      const ink = new Ink(drawing, paper, { every });
      let lines = 0;
      while (ink.step()) lines += ink.threads.length;
      const tones = dark(paper);
      const sums = new Float64Array(32 * 18);
      for (let y = 0; y < 180 && y < paper.height; y += 1) for (let x = 0; x < 320; x += 1) sums[Math.floor(y / 10) * 32 + Math.floor(x / 10)] += tones[y * 320 + x] / 100;
      return { lines, sums };
    });
    expect(rough!.lines).toBeLessThan(fine!.lines * 0.3);
    const off = fine!.sums.map((tone, i) => Math.abs(tone - rough!.sums[i]!));
    expect(off.reduce((sum, n) => sum + n, 0) / off.length).toBeLessThan(0.03);
  });

  it('goes another way in other water', () => {
    const drawing = compose(2121, desk);
    const usual = dark(paint(drawing).paper);
    for (const change of [{ turbulence: 90 }, { drift: 100 }, { ink: 90 }, { embers: 100 }]) expect(apart(dark(paint({ ...drawing, ...change }).paper), usual)).toBeGreaterThan(1000);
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
    expect(readInkLink(inkLink(drawing))).toEqual({ ...normalizeDrawing(drawing), cut: false });
    // in any order, and with places far apart
    const odd = normalizeDrawing({ seed: 0, wide: 6000, tall: 300, strokes: [[500_000, [4000, -4000, 900], [-4000, 4000, 0]], [0, [0, 0, 0]], [77, [-1, 1, 1], [0, 0, 0], [3, -3, 2]]] });
    expect(readInkLink(inkLink(odd))).toEqual({ ...odd, cut: false });
  });

  it('says so when part of it was lost on the way', () => {
    const link = inkLink(drawing);
    for (const lost of [1, 2, 7, 40, 150]) {
      const arrived = readInkLink(link.slice(0, -lost))!;
      expect(arrived.cut, `${lost} letters short`).toBe(true);
      // what did arrive is as it was
      const flat = ({ strokes }: { strokes: unknown[] }) => JSON.stringify(strokes).replace(/\]+$/, '');
      expect(flat(normalizeDrawing(drawing)).startsWith(flat(arrived))).toBe(true);
    }
  });

  it('holds only what an address may hold', () => {
    expect(inkLink(drawing)).toMatch(/^#[A-Za-z0-9=&_-]+$/);
    // and no dash or stroke at the end, which some apps take for the end of a sentence
    for (const seed of [1000, 1001, 1002, 1003, 1004, 1005]) expect(inkLink(compose(seed, desk))).toMatch(/[a-z0-9]$/);
  });

  it('stays short enough to send, even with an empty bottle', () => {
    const full = normalizeDrawing({ seed: 1, ...desk });
    for (let i = 0; places(full) < LIMIT; i += 1) byHand(full, i * 200, curve(90, 1100));
    expect(inkLink(normalizeDrawing(full)).length).toBeLessThan(4500);
  });

  it('is nothing when it is broken, and never more than a sheet can hold', () => {
    for (const hash of ['', '#', '#seed=12', '#strokes=2', '#seed=abcd&strokes=2', '#seed=12345&strokes=2']) expect(readInkLink(hash), hash).toBeNull();
    for (const strokes of ['', '!', '1', '-', '_____', '2', '20', 'ZZZZZZZZZZZZv', '2012.3.4', 'v'.repeat(9000), 'ZZZZZv'.repeat(5000), `Zv${'0222'.repeat(4000)}`, `ZZZv${'020000'.repeat(4000)}`]) {
      const odd = readInkLink(`#seed=12&wide=999999&tall=-4&ink=900&strokes=${strokes}`)!;
      expect(odd, strokes.slice(0, 20)).toMatchObject({ seed: 12, wide: 6000, tall: 300, ink: 100, turbulence: SETTINGS.turbulence });
      expect(places(odd)).toBeLessThanOrEqual(LIMIT);
      for (const [t, ...list] of odd.strokes) {
        expect(t).toBeLessThanOrEqual(500_000);
        for (const [x, y, stay] of list as number[][]) expect(Math.max(Math.abs(x), Math.abs(y)) <= 4000 && stay <= 900, strokes.slice(0, 20)).toBe(true);
      }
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

  it('takes in what was painted past the edge, on that side and no other', () => {
    const far = (...strokes: number[][][]) => extent(normalizeDrawing({ seed: 1, wide: 1000, tall: 800, strokes: strokes.map((list) => [0, ...list]) }));
    expect(far()).toEqual([500, 400, 500, 400]);
    // as far as the edge it is the sheet
    expect(far([[500, -400, 3], [-500, 400, 0]])).toEqual([500, 400, 500, 400]);
    expect(far([[700, -40, 3]])).toEqual([500, 400, 790, 400]);
    expect(far([[0, 0, 3], [-620, -700, 0]], [[10, 500, 2]])).toEqual([710, 790, 500, 590]);
    // and a little over it brings a little
    expect(far([[510, 0, 3]])).toEqual([500, 400, 530, 400]);
  });

  it('has paper around every stroke in a print, also around one on the edge', () => {
    const far = (...list: number[][]) => extent(normalizeDrawing({ seed: 1, wide: 1000, tall: 800, strokes: [[0, ...list]] }), true);
    expect(far([0, 0, 3], [-380, 240, 2]), 'there is enough already').toEqual([500, 400, 500, 400]);
    // the water runs down the page, so there is the most at the foot
    expect(far([-300, 400, 0], [300, 400, 0])).toEqual([500, 400, 500, 533]);
    expect(far([480, -410, 0])).toEqual([500, 508, 578, 400]);
    expect(far([700, 0, 0])).toEqual([500, 400, 798, 400]);
  });

  it('has all of a pool in a print, also of one that was fed for long at the very edge', () => {
    for (const [seed, held] of [[42, 60], [1234, 300], [7, 600]] as const) {
      const drawing = normalizeDrawing({ seed, wide: 680, tall: 1470, strokes: [[0, [-337, 0, held]]] });
      const [left, up, right, below] = extent(drawing, true) as [number, number, number, number];
      const scale = 0.25;
      const paper = new Paper(Math.round((left + right) * scale), Math.round((up + below) * scale), scale, [left * scale, up * scale]);
      paint(drawing, paper);
      const tones = dark(paper);
      // fine lines may run off the paper, and what they came out of may not
      let [piece, longest] = [0, 0];
      for (let y = 0; y < paper.height; y += 1) {
        piece = Math.max(tones[y * paper.width]!, tones[y * paper.width + 1]!) > 0.5 ? piece + 1 : 0;
        longest = Math.max(longest, piece);
      }
      expect(longest / scale, `held for ${held / 60} seconds`).toBeLessThan(30);
    }
  });

  it('hardly ever cuts the grey around a pool in a print', () => {
    let [cut, pools] = [0, 0];
    for (const held of [30, 60, 180]) for (let seed = 1000; seed < 1016; seed += 1) {
      const drawing = normalizeDrawing({ seed, wide: 680, tall: 680, strokes: [[0, [-340, 340, held]]] });
      const [left, up, right, below] = extent(drawing, true) as [number, number, number, number];
      const scale = 0.1;
      const paper = new Paper(Math.round((left + right) * scale), Math.round((up + below) * scale), scale, [left * scale, up * scale]);
      paint(drawing, paper);
      const { wash, cols, rows } = paper;
      const rim = (i: number, j: number) => wash[j * cols + i]! > 0.03;
      pools += 2;
      cut += Number(Array.from({ length: rows }, (_, j) => rim(1, j)).some(Boolean));
      cut += Number(Array.from({ length: cols }, (_, i) => rim(i, Math.floor((up + below) / 5))).some(Boolean));
    }
    expect(cut / pools, `${cut} of ${pools}`).toBeLessThan(0.06);
  });

  it('lies on a screen as large as it can, and stays where it is when that screen is painted on', () => {
    const turned = { across: 664, down: 390, top: 40, high: 250 };
    const clean = normalizeDrawing({ seed: 1, ...phone });
    const was = lay(clean, turned);
    expect(was).toEqual({ scale: 250 / phone.tall, middle: [332, 165] });
    // beside the sheet
    const at = ({ scale, middle: [x, y] } = was, ...places: [number, number][]) => places.map(([i, j]) => [Math.round((i - x!) / scale), Math.round((j - y!) / scale), 3]);
    const painted = normalizeDrawing({ ...clean, strokes: [[0, ...at(was, [600, 200], [40, 250])]] });
    expect(lay(painted, turned)).toEqual(was);

    // on the screen it was begun on, whatever was painted there has not moved, also under the tools
    const own = { across: 390, down: 664, top: 44, high: 564 };
    const sheet = normalizeDrawing({ seed: 1, ...sheetFor(own.across, own.high) });
    const first = lay(sheet, own);
    const all = normalizeDrawing({ ...sheet, strokes: [[0, ...at(first, [2, 10], [200, 640], [389, 663])]] });
    expect(lay(all, own)).toEqual(first);

    // on any other screen all of it is there, clear of the words and the tools
    for (const drawing of [painted, all]) {
      for (const screen of [{ across: 390, down: 664, top: 44, high: 480 }, { across: 1440, down: 900, top: 50, high: 740 }, { across: 320, down: 200, top: 30, high: 120 }, { ...turned, across: 560 }]) {
        const { scale, middle: [x, y] } = lay(drawing, screen) as { scale: number; middle: [number, number] };
        const [left, up, right, below] = extent(drawing) as [number, number, number, number];
        const over = [left * scale - x, x + right * scale - screen.across, screen.top - (y - up * scale), y + below * scale - screen.top - screen.high];
        expect(Math.max(...over), JSON.stringify(screen)).toBeLessThan(1e-9);
        // and it could not be any larger
        const larger = scale * 1.001;
        expect(Math.min(screen.across - (left + right) * larger, screen.high - (up + below) * larger), JSON.stringify(screen)).toBeLessThan(0);
      }
    }
    // what was painted beside the sheet on a turned phone comes along when it is turned back
    const upright = lay(sheet, own);
    const both = normalizeDrawing({ ...sheet, strokes: [[0, [500, 0, 3], [700, 20, 3]]] });
    expect(lay(both, own).scale).toBeLessThan(upright.scale);
  });
});
