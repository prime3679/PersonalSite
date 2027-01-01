import { describe, expect, it } from 'vitest';
// @ts-ignore public browser module has no TypeScript declarations.
import { dayWords, labelLines, mapGeometry, mapLink, normalizeState, readBoth, readLink, readMap } from '../public/lab/fork/fork-logic.js';

function state(overrides = {}) {
  return normalizeState({
    decision: 'choose a door',
    futures: ['stay put', 'take the offer', 'start over'],
    marks: [
      { pull: 20, sting: 20, reversibility: 'pencil', pullSet: true, stingSet: true },
      { pull: 60, sting: 45, reversibility: 'ink', pullSet: true, stingSet: true },
      { pull: 40, sting: 90, reversibility: 'pencil', pullSet: true, stingSet: true },
    ],
    ...overrides,
  });
}

describe('fork reading engine', () => {
  it('R0 returns the flat reading exclusively when all marks are within epsilon', () => {
    const observations = readMap(state({
      marks: [
        { pull: 48, sting: 49, reversibility: 'ink' },
        { pull: 52, sting: 51, reversibility: 'ink' },
        { pull: 50, sting: 50, reversibility: 'ink' },
      ],
    }));

    expect(observations).toEqual([
      'the map came out flat. either these futures are truly even, or the fork you are standing at is not the one you wrote down.',
    ]);
  });

  it('R1 names different clear pull and sting winners without choosing for the visitor', () => {
    expect(readMap(state())[0]).toBe(
      'take the offer pulls hardest today. start over would sting most to lose at ten years. those are two different futures.',
    );
  });

  it('R2 names one future when clear want and mourning match', () => {
    const observations = readMap(state({
      marks: [
        { pull: 94, sting: 95, reversibility: 'ink' },
        { pull: 40, sting: 55, reversibility: 'pencil' },
        { pull: 30, sting: 45, reversibility: 'pencil' },
      ],
    }));

    expect(observations[0]).toBe(
      'want and mourning point at the same future. whatever keeps you standing at this fork, it is not on this map.',
    );
  });

  it('R3 names a clear pull winner written in ink', () => {
    expect(readMap(state({
      marks: [
        { pull: 90, sting: 50, reversibility: 'ink' },
        { pull: 70, sting: 54, reversibility: 'pencil' },
        { pull: 68, sting: 57, reversibility: 'pencil' },
      ],
    }))).toEqual([
      'stay put pulls hardest, and it is the one you cannot walk back.',
    ]);
  });

  it('R4 names a clear sting winner written in pencil', () => {
    expect(readMap(state({
      marks: [
        { pull: 50, sting: 50, reversibility: 'ink' },
        { pull: 56, sting: 90, reversibility: 'pencil' },
        { pull: 58, sting: 52, reversibility: 'ink' },
      ],
    }))[0]).toBe(
      'take the offer would sting most to lose, and it is written in pencil. it is a future you could test and still return from.',
    );
  });

  it('R5 names the only ink branch when it is both minimum pull and minimum sting', () => {
    expect(readMap(state({
      marks: [
        { pull: 30, sting: 30, reversibility: 'ink' },
        { pull: 36, sting: 37, reversibility: 'pencil' },
        { pull: 39, sting: 35, reversibility: 'pencil' },
      ],
    }))).toEqual([
      'stay put is the only branch in ink, and the one you would miss least.',
    ]);
  });

  it('R6 names all-pencil permanence', () => {
    expect(readMap(state({
      marks: [
        { pull: 30, sting: 30, reversibility: 'pencil' },
        { pull: 36, sting: 35, reversibility: 'pencil' },
        { pull: 39, sting: 37, reversibility: 'pencil' },
      ],
    }))).toEqual([
      'all three are in pencil. whatever this decision costs, it is not permanence.',
    ]);
  });

  it('R7 names all-ink permanence', () => {
    expect(readMap(state({
      marks: [
        { pull: 30, sting: 30, reversibility: 'ink' },
        { pull: 36, sting: 35, reversibility: 'ink' },
        { pull: 39, sting: 37, reversibility: 'ink' },
      ],
    }))).toEqual([
      'all three are in ink. standing still is starting to look like a fourth branch.',
    ]);
  });

  it('R8 names top pull ambiguity when ten-year sting separates it', () => {
    expect(readMap(state({
      marks: [
        { pull: 80, sting: 20, reversibility: 'pencil' },
        { pull: 76, sting: 70, reversibility: 'ink' },
        { pull: 20, sting: 30, reversibility: 'pencil' },
      ],
    }))).toEqual([
      'today cannot tell stay put from take the offer. ten years from now can.',
    ]);
  });

  it('priority and cap keep only the first two matching readings', () => {
    const observations = readMap(state({
      marks: [
        { pull: 12, sting: 20, reversibility: 'pencil' },
        { pull: 92, sting: 50, reversibility: 'ink' },
        { pull: 40, sting: 94, reversibility: 'pencil' },
      ],
    }));

    expect(observations).toEqual([
      'take the offer pulls hardest today. start over would sting most to lose at ten years. those are two different futures.',
      'start over would sting most to lose, and it is written in pencil. it is a future you could test and still return from.',
    ]);
  });

  it('exact epsilon boundaries do not create clear winners', () => {
    const observations = readMap(state({
      marks: [
        { pull: 58, sting: 30, reversibility: 'pencil' },
        { pull: 50, sting: 36, reversibility: 'ink' },
        { pull: 0, sting: 28, reversibility: 'pencil' },
      ],
    }));

    expect(observations).toEqual([
      'the marks do not point to one answer. that is the map, not a failure of it.',
    ]);
  });

  it('uses the truthful fallback when no reading rule fires', () => {
    const observations = readMap(state({
      marks: [
        { pull: 50, sting: 50, reversibility: 'pencil' },
        { pull: 55, sting: 62, reversibility: 'ink' },
        { pull: 62, sting: 55, reversibility: 'pencil' },
      ],
    }));

    expect(observations).toEqual([
      'the marks do not point to one answer. that is the map, not a failure of it.',
    ]);
  });

  it('produces deterministic readings and geometry', () => {
    const input = state({
      marks: [
        { pull: 90, sting: 10, reversibility: 'ink' },
        { pull: 10, sting: 90, reversibility: 'pencil' },
        { pull: 40, sting: 40, reversibility: 'pencil' },
      ],
    });
    const firstGeometry = mapGeometry(input);
    const secondGeometry = mapGeometry(input);

    expect(readMap(input)).toEqual(readMap(input));
    expect(firstGeometry.entries.map((entry) => entry.path)).toEqual(secondGeometry.entries.map((entry) => entry.path));
    expect(firstGeometry.crossing).not.toBeNull();
  });
});

type Mark = [pull: number, sting: number, reversibility: string];
const marks = (...set: Mark[]) => set.map(([pull, sting, reversibility]) => ({ pull, sting, reversibility, pullSet: true, stingSet: true }));
const both = (first: Mark[], second: Mark[]) => readBoth(state({ first: { marks: marks(...first), on: '2027-01-01' }, marks: marks(...second) }));

describe('two sets of marks', () => {
  it('says so when they agree', () => {
    expect(both([[20, 20, 'ink'], [60, 45, 'ink'], [40, 90, 'pencil']], [[25, 24, 'ink'], [55, 50, 'ink'], [44, 84, 'pencil']])).toEqual([
      'the two sets of marks agree. whatever is missing here, it is not a second opinion.',
    ]);
  });

  it('puts the one thing that can be found out first', () => {
    expect(both([[20, 20, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']], [[20, 20, 'pencil'], [60, 45, 'ink'], [40, 40, 'ink']])).toEqual([
      'stay put and start over are in ink in one set and in pencil in the other. whether you could walk it back is a fact, not a feeling. find out first.',
    ]);
  });

  it('names what each would miss, and the widest gap', () => {
    expect(both([[20, 90, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']], [[20, 10, 'ink'], [60, 75, 'ink'], [40, 40, 'pencil']])).toEqual([
      'the first set would miss stay put most. the second would miss take the offer. start the talk there.',
      'the widest gap is over stay put. in the first set it stings like a scar at ten years. in the second it barely stings at ten years.',
    ]);
    expect(both([[20, 90, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']], [[20, 80, 'ink'], [60, 45, 'ink'], [50, 40, 'pencil']])).toEqual([
      'both sets would miss stay put most.',
    ]);
  });

  it('does not make a small difference into a large one', () => {
    expect(both([[20, 50, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']], [[34, 50, 'ink'], [60, 45, 'ink'], [40, 44, 'pencil']])).toEqual([
      'the two sets are close, and no one future splits them.',
    ]);
  });
});

describe('a link that holds a fork', () => {
  const made = state({ decision: 'rent & stay, or buy? 50/50 #2', futures: ['rent, stay', 'buy + move', 'wait = drift'], on: '2027-01-01' });

  it('comes back as it was sent, to be marked again before it is seen', () => {
    const read = readLink(mapLink(made));
    expect(read).toMatchObject({ step: 'cover', decision: made.decision, futures: made.futures, first: { on: '2027-01-01', marks: made.marks } });
    expect(read.marks.some((mark: { pullSet: boolean; stingSet: boolean; reversibility: string }) => mark.pullSet || mark.stingSet || mark.reversibility)).toBe(false);
  });

  it('with two sets opens on both', () => {
    const two = { ...made, first: { marks: marks([1, 2, 'ink'], [3, 4, 'pencil'], [5, 6, 'ink']), on: '2026-12-01' } };
    expect(readLink(mapLink(two))).toMatchObject({ step: 'map', here: false, on: '2027-01-01', marks: made.marks, first: two.first });
  });

  it('is refused when anything is missing, and bounded when anything is too much', () => {
    const link = mapLink(made);
    for (const broken of ['', '#', '#map', link.replace('decide=', 'd='), link.replace('way=', 'w='), link.replace('ink', 'chalk'), link.replace('-', ''), link.replace(/marks=[^&]+/, 'marks=')]) expect(readLink(broken), broken).toBeNull();
    const long = readLink(`#decide=${'a'.repeat(500)}&way=${'b'.repeat(90)}&way=c&way=d&marks=999.0.ink-5.5.ink-5.5.ink&on=tomorrow`);
    expect(long.decision).toHaveLength(80);
    expect(long.futures[0]).toHaveLength(18);
    expect(long.first.marks[0].pull).toBe(100);
    expect(dayWords(long.first.on)).toBe('another day');
  });

  it('says the day, and the year only when it is another one', () => {
    const now = new Date(2027, 0, 5);
    expect(dayWords('2027-01-01', now).replaceAll('\u00a0', ' ')).toBe('january 1');
    expect(dayWords('2026-12-31', now).replaceAll('\u00a0', ' ')).toBe('december 31, 2026');
  });
});

describe('the drawing', () => {
  it('is one line that becomes three', () => {
    for (const width of [320, 760]) {
      const { trunk, entries } = mapGeometry(state(), width, 400);
      const end = trunk.split(' ').slice(-2).join(' ');
      for (const { path } of entries as { path: string }[]) expect(path.startsWith(`M ${end} C`)).toBe(true);
    }
  });

  it('puts the cross only where the strongest pull passes the one that would be missed most', () => {
    const crossing = (...set: Mark[]) => mapGeometry(state({ marks: marks(...set) })).crossing;
    expect(crossing([90, 10, 'ink'], [10, 90, 'pencil'], [50, 50, 'pencil']).between).toEqual([0, 1]);
    expect(crossing([90, 95, 'ink'], [10, 20, 'pencil'], [50, 50, 'pencil'])).toBeNull();
    // too close to call is not a winner
    expect(crossing([90, 10, 'ink'], [84, 90, 'pencil'], [50, 50, 'pencil'])).toBeNull();
    // the lines do cross there
    const { leftX, rightX, entries, crossing: at } = mapGeometry(state({ marks: marks([70, 30, 'ink'], [20, 95, 'pencil'], [50, 50, 'pencil']) }));
    expect(at.x).toBeGreaterThan(leftX);
    expect(at.x).toBeLessThan(rightX);
    expect(at.y).toBeGreaterThan(Math.min(entries[0].leftY, entries[1].rightY));
    expect(at.y).toBeLessThan(Math.max(entries[1].leftY, entries[0].rightY));
  });

  it('breaks a long name between words, and a long word where it must', () => {
    expect(labelLines('Move to Barcelona', 12)).toEqual(['Move to', 'Barcelona']);
    expect(labelLines('stay put', 12)).toEqual(['stay put']);
    expect(labelLines('Counterproductive', 12)).toEqual(['Counterprodu', 'ctive']);
  });
});
