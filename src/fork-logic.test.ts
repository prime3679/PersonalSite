import { describe, expect, it } from 'vitest';
import { canShow, cutShort, dayWords, isSame, labelLines, mapGeometry, mapLink, normalizeState, readBoth, readLink, readMap } from '../public/lab/fork/fork-logic.js';

type Mark = [pull: number, miss: number, reversibility: string];
const marks = (...set: Mark[]) => set.map(([pull, miss, reversibility]) => ({ pull, miss, reversibility, pullSet: true, missSet: true }));

function state(overrides = {}) {
  return normalizeState({
    decision: 'choose a door',
    futures: ['staying', 'going', 'waiting'],
    marks: marks([20, 20, 'pencil'], [60, 45, 'ink'], [40, 90, 'pencil']),
    ...overrides,
  });
}
const read = (...set: Mark[]) => readMap(state({ marks: marks(...set) }));
const ask = 'ask somebody who has to live with the answer to mark the same three.';

describe('what one set of marks comes to', () => {
  it('says so when the three are level', () => {
    expect(read([48, 49, 'ink'], [52, 51, 'ink'], [50, 50, 'ink'])).toEqual([
      'the three came out level. either you would be fine with any of them, or the real choice is one you have not written down.',
    ]);
  });

  it('names who is ahead today and who would be missed, and which can go', () => {
    expect(readMap(state())).toEqual([
      'going pulls hardest today. in ten years you would miss waiting most. they change places at the cross.',
      'going is in ink and waiting is in pencil. start with waiting, and you can still change your mind.',
      'staying is last on both. without it, this is a choice between two.',
    ]);
  });

  it('says what ink and pencil mean for those two, whichever way round they are', () => {
    const pens = (going: string, waiting: string) => read([30, 30, 'pencil'], [60, 32, going], [32, 90, waiting])[1];
    expect(pens('ink', 'pencil')).toBe('going is in ink and waiting is in pencil. start with waiting, and you can still change your mind.');
    expect(pens('ink', 'ink')).toBe(`both are in ink, so there is no trying either one first. ${ask}`);
    expect(pens('pencil', 'ink')).toBe('going is in pencil. you could try it first, and still choose waiting later.');
    expect(pens('pencil', 'pencil')).toBe('both are in pencil. you could try going, and still come back for waiting.');
  });

  it('drops nothing when one is ahead on both', () => {
    expect(read([20, 20, 'ink'], [90, 95, 'pencil'], [50, 50, 'ink'])).toEqual([
      'going pulls hardest today, and it is also the one you would miss most.',
      'it is in pencil too. you could start, and still come back.',
      'whatever keeps you standing at this fork, it is not on this map.',
    ]);
    // no way back is on the map, and can be just what keeps somebody
    expect(read([20, 20, 'ink'], [90, 95, 'ink'], [50, 50, 'ink']).slice(1)).toEqual(['it is in ink, and there is no way back. what would you need to know first?']);
  });

  it('calls a tie a tie', () => {
    // today is clear, ten years is not
    expect(read([20, 60, 'pencil'], [80, 62, 'ink'], [30, 20, 'pencil'])).toEqual([
      'going pulls hardest today. in ten years you would miss staying and going about the same.',
      'there is no way back from going, and only today puts it ahead. mark it again in a week and see if that holds.',
    ]);
    expect(read([20, 60, 'pencil'], [80, 62, 'pencil'], [30, 58, 'pencil'])).toEqual([
      'going pulls hardest today. in ten years you would miss all three about the same.',
      'going is in pencil. you could try it, and still come back.',
    ]);
    // ten years is clear, today is not
    expect(read([80, 20, 'pencil'], [76, 70, 'ink'], [20, 30, 'pencil'])).toEqual([
      'today staying and going pull about the same. in ten years you would miss going most.',
      `going is in ink, so there is no trying it first. ${ask}`,
    ]);
    expect(read([50, 20, 'pencil'], [52, 70, 'pencil'], [48, 30, 'pencil'])).toEqual([
      'today all three pull about the same. in ten years you would miss going most.',
      'going is in pencil. you could try it, and still come back.',
    ]);
    // neither is
    expect(read([80, 70, 'ink'], [78, 72, 'ink'], [20, 20, 'ink'])).toEqual([
      'staying and going pull about the same today, and you would miss them about the same in ten years.',
      `nothing here settles it. mark it again in a week, or ${ask}`,
      'waiting is last on both. without it, this is a choice between two.',
    ]);
    expect(read([50, 20, 'ink'], [56, 62, 'ink'], [30, 56, 'ink'])[0]).toBe('today staying and going pull about the same. in ten years you would miss going and waiting about the same.');
  });

  it('draws the line at eight, and not before', () => {
    expect(read([58, 30, 'pencil'], [50, 60, 'ink'], [0, 28, 'pencil'])[0]).toMatch(/^today staying and going pull about the same\./);
    expect(read([59, 30, 'pencil'], [50, 60, 'ink'], [0, 28, 'pencil'])[0]).toMatch(/^staying pulls hardest today\./);
  });

  it('never leaves a gap in a sentence, whatever the marks', () => {
    const levels = [0, 50, 55, 100];
    for (const a of levels) for (const b of levels) for (const c of levels) for (const d of levels) for (const pen of ['ink', 'pencil']) {
      for (const text of read([a, b, pen], [c, d, 'ink'], [50, 50, 'pencil'])) {
        expect(text).not.toMatch(/undefined|null|NaN| {2}| \.|^\s|\s$/);
        expect(text).toMatch(/[.?]$/);
      }
    }
  });
});

describe('two sets of marks', () => {
  const both = (first: Mark[], second: Mark[], more = {}) => readBoth(state({ first: { marks: marks(...first), on: '2027-01-01', by: 'Sam' }, marks: marks(...second), ...more }));

  it('says so when they match', () => {
    expect(both([[20, 20, 'ink'], [60, 45, 'ink'], [40, 90, 'pencil']], [[25, 24, 'ink'], [55, 50, 'ink'], [44, 84, 'pencil']])).toEqual([
      'the two sets of marks match. if it is still hard to decide, the reason is not on this map.',
    ]);
  });

  it('puts the one thing that can be found out first', () => {
    expect(both([[20, 20, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']], [[20, 20, 'pencil'], [60, 45, 'ink'], [40, 40, 'ink']])).toEqual([
      'the two sets disagree on whether staying and waiting can be walked back. that can be found out, so start there.',
    ]);
  });

  it('names who would miss what, and the widest gap', () => {
    const first: Mark[] = [[20, 90, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']];
    const second: Mark[] = [[20, 10, 'ink'], [60, 75, 'ink'], [40, 40, 'pencil']];
    expect(both(first, second)).toEqual([
      'Sam would miss staying most, and you would miss going. start the talk there.',
      'the widest gap is over staying. Sam would miss it badly, and you would hardly miss it.',
    ]);
    expect(both(first, [[90, 80, 'ink'], [60, 45, 'ink'], [50, 40, 'pencil']])).toEqual([
      'staying is the one you would both miss most.',
      'the widest gap is over staying. today it barely pulls Sam and pulls you hard.',
    ]);
  });

  it('says you only to whoever made the marks, and a name only when there is one', () => {
    const first: Mark[] = [[20, 90, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']];
    const second: Mark[] = [[20, 10, 'ink'], [60, 75, 'ink'], [40, 40, 'pencil']];
    const opening = (more: object) => both(first, second, more)[0];
    const from = (by: string) => ({ first: { marks: marks(...first), on: '', by } });
    expect(opening({ here: false, by: 'kim' })).toBe('Sam would miss staying most, and kim would miss going. start the talk there.');
    expect(opening({ here: false })).toBe('Sam would miss staying most, and the second person would miss going. start the talk there.');
    expect(opening({ here: false, ...from('') })).toBe('the first person would miss staying most, and the second person would miss going. start the talk there.');
    expect(opening({ ...from('') })).toBe('whoever sent this would miss staying most, and you would miss going. start the talk there.');
    // the same name twice says nothing, and neither does somebody called you
    expect(opening({ here: false, by: 'sam' })).toMatch(/^the first person would miss/);
    expect(opening(from('You'))).toMatch(/^whoever sent this would miss staying most, and the second person/);
  });

  it('does not make a small difference into a large one', () => {
    expect(both([[20, 50, 'ink'], [60, 45, 'ink'], [40, 40, 'pencil']], [[34, 50, 'ink'], [60, 45, 'ink'], [40, 44, 'pencil']])).toEqual([
      'the two sets are close, and no one option splits them.',
    ]);
  });
});

describe('the steps', () => {
  const half = { ...marks([1, 1, 'ink'])[0], missSet: false };

  it('are there once the answers before them are', () => {
    const shown = (input: object) => ['cover', 'decision', 'futures', 'rate0', 'rate1', 'rate2', 'map'].filter((step) => canShow(normalizeState(input), step));
    expect(shown({})).toEqual(['cover', 'decision']);
    expect(shown({ decision: 'a' })).toEqual(['cover', 'decision', 'futures']);
    expect(shown({ decision: 'a', futures: ['b', '', 'd'] })).toEqual(['cover', 'decision', 'futures']);
    expect(shown({ decision: 'a', futures: ['b', 'c', 'd'] })).toEqual(['cover', 'decision', 'futures', 'rate0']);
    expect(shown({ decision: 'a', futures: ['b', 'c', 'd'], marks: [marks([1, 1, 'ink'])[0], half] })).toEqual(['cover', 'decision', 'futures', 'rate0', 'rate1']);
    expect(shown(state())).toHaveLength(7);
  });

  it('never stop on a map of nothing', () => {
    expect(normalizeState({ step: 'map' }).step).toBe('decision');
    expect(normalizeState({ step: 'rate2', decision: 'a', futures: ['b', 'c', 'd'], marks: [half] }).step).toBe('rate0');
    expect(normalizeState({ step: 'nowhere' }).step).toBe('cover');
    expect(state({ step: 'map' }).step).toBe('map');
  });

  it('leave the names of a fork that was sent alone', () => {
    const sent = state({ first: { marks: marks([1, 1, 'ink'], [1, 1, 'ink'], [1, 1, 'ink']) }, marks: [] });
    expect(['decision', 'futures'].some((step) => canShow(sent, step))).toBe(false);
    expect(normalizeState({ ...sent, step: 'futures' }).step).toBe('cover');
  });
});

describe('a link that holds a fork', () => {
  const made = state({ decision: 'rent & stay, or buy? 50/50 #2', futures: ['rent, stay', 'buy + move', 'wait = drift'], on: '2027-01-01', by: 'Zoë & co' });

  it('comes back as it was sent, to be marked again before it is seen', () => {
    const back = readLink(mapLink(made))!;
    expect(back).toMatchObject({ step: 'cover', decision: made.decision, futures: made.futures, by: '', first: { on: '2027-01-01', by: 'Zoë & co', marks: made.marks } });
    expect(back.marks.some((mark: { pullSet: boolean; missSet: boolean; reversibility: string }) => mark.pullSet || mark.missSet || mark.reversibility)).toBe(false);
  });

  it('with two sets opens on both, with the names where they belong', () => {
    const two = { ...made, first: { marks: marks([1, 2, 'ink'], [3, 4, 'pencil'], [5, 6, 'ink']), on: '2026-12-01', by: '' } };
    expect(readLink(mapLink(two))).toMatchObject({ step: 'map', here: false, on: '2027-01-01', by: 'Zoë & co', marks: made.marks, first: two.first });
  });

  it('is refused when anything is missing, and bounded when anything is too much', () => {
    const link = mapLink(made);
    for (const broken of ['', '#', '#map', link.replace('decide=', 'd='), link.replace('way=', 'w='), link.replace('ink', 'chalk'), link.replace('-', ''), link.replace(/marks=[^&]+/, 'marks=')]) expect(readLink(broken), broken).toBeNull();
    const long = readLink(`#decide=${'a'.repeat(500)}&way=${'b'.repeat(90)}&way=c&way=d&marks=999.0.ink-5.5.ink-5.5.ink&on=tomorrow&by=${'e'.repeat(90)}`)!;
    expect(long.decision).toHaveLength(80);
    expect(long.futures[0]).toHaveLength(32);
    expect(long.first!.by).toHaveLength(12);
    expect(long.first!.marks[0].pull).toBe(100);
    expect(dayWords(long.first!.on)).toBe('another day');
  });

  it('knows one that was cut short from one that never was a fork', () => {
    const link = mapLink(made);
    for (let length = '#decide='.length; length < link.indexOf('&on='); length += 1) expect(cutShort(link.slice(0, length)), link.slice(0, length)).toBe(true);
    for (const whole of [link, '', '#', '#map', '#people=8&pay=150000']) expect(cutShort(whole), whole).toBe(false);
  });

  it('knows the fork it opened, whatever has been marked on it since', () => {
    const sent = readLink(mapLink(made))!;
    const marked = { ...sent, marks: made.marks, on: '2027-01-02', by: 'kim', step: 'map' };
    for (const one of [sent, marked]) expect(isSame(one, sent)).toBe(true);
    // the one it was made from is the sender's own, and a second set is another fork
    expect(isSame(made, sent)).toBe(false);
    const both = readLink(mapLink(marked))!;
    expect(isSame(marked, both)).toBe(true);
    expect(isSame(sent, both)).toBe(false);
    expect(isSame({ ...sent, decision: 'another' }, sent)).toBe(false);
  });

  it('has no day that there never was', () => {
    for (const day of ['2027-02-31', '2027-13-01', '2027-00-10', '0027-01-01', '2026-02-29', 'soon', '']) expect(normalizeState({ on: day }).on, day).toBe('');
    for (const day of ['2028-02-29', '2027-12-31', '1999-01-01']) expect(normalizeState({ on: day }).on).toBe(day);
  });

  it('cannot turn the words around a name, or leave half a letter', () => {
    const turned = readLink(`#decide=a&way=${encodeURIComponent('\u202eevil\u2069 x')}&way=${encodeURIComponent(`${'b'.repeat(31)}\u{1f600}`)}&way=d&marks=1.1.ink-1.1.ink-1.1.ink`)!;
    expect(turned.futures).toEqual(['evil x', 'b'.repeat(31), 'd']);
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

  it('is the same every time', () => {
    expect(mapGeometry(state())).toEqual(mapGeometry(state()));
  });

  it('puts the one you would miss most at the top of ten years', () => {
    const { entries } = mapGeometry(state());
    const [staying, going, waiting] = (entries as { rightY: number }[]).map(({ rightY }) => rightY);
    expect(waiting).toBeLessThan(going!);
    expect(going).toBeLessThan(staying!);
  });

  it('puts the cross only where the strongest pull passes the one that would be missed most', () => {
    const crossing = (...set: Mark[]) => mapGeometry(state({ marks: marks(...set) })).crossing;
    expect(crossing([90, 10, 'ink'], [10, 90, 'pencil'], [50, 50, 'pencil'])!.between).toEqual([0, 1]);
    expect(crossing([90, 95, 'ink'], [10, 20, 'pencil'], [50, 50, 'pencil'])).toBeNull();
    // too close to call is not a winner
    expect(crossing([90, 10, 'ink'], [84, 90, 'pencil'], [50, 50, 'pencil'])).toBeNull();
    // the lines do cross there
    const { leftX, rightX, entries, crossing: at } = mapGeometry(state({ marks: marks([70, 30, 'ink'], [20, 95, 'pencil'], [50, 50, 'pencil']) }));
    expect(at!.x).toBeGreaterThan(leftX);
    expect(at!.x).toBeLessThan(rightX);
    expect(at!.y).toBeGreaterThan(Math.min(entries[0].leftY, entries[1].rightY));
    expect(at!.y).toBeLessThan(Math.max(entries[1].leftY, entries[0].rightY));
  });

  it('has a cross exactly when the words speak of one', () => {
    const levels = [0, 50, 55, 100];
    for (const a of levels) for (const b of levels) for (const c of levels) for (const d of levels) {
      const set: Mark[] = [[a, b, 'ink'], [c, d, 'ink'], [50, 50, 'pencil']];
      expect(Boolean(mapGeometry(state({ marks: marks(...set) })).crossing), String(set)).toBe(read(...set)[0]!.includes('the cross'));
    }
  });

  it('breaks a long name between words, and a long word where it must', () => {
    expect(labelLines('Move to Barcelona', 12)).toEqual(['Move to', 'Barcelona']);
    expect(labelLines('staying put', 12)).toEqual(['staying put']);
    expect(labelLines('Counterproductive', 12)).toEqual(['Counterprodu', 'ctive']);
    expect(labelLines('in a Counterproductive way', 12)).toEqual(['in a', 'Counterprodu', 'ctive way']);
    // letters twice as wide take twice the room, and one made of several stays whole
    expect(labelLines('\u8d77\u696d\u3059\u308b\u6c7a\u5fc3', 8)).toEqual(['\u8d77\u696d\u3059\u308b', '\u6c7a\u5fc3']);
    expect(labelLines('ab\u{1f469}\u200d\u{1f680}', 3)).toEqual(['ab', '\u{1f469}\u200d\u{1f680}']);
  });
});
