// fork: one decision, three ways it could go, and a map of which one you would
// miss. nothing is sent anywhere, and the page's own policy refuses every
// connection. a map lives in this tab, and in a link only if somebody copies
// one. the part of a link after the # never reaches a server.

const EPSILON = 8; // closer than this is too close to call
const STORAGE_KEY = 'fork.v2';
const HERE = 'https://adrianlumley.co/lab/fork/';
const SVG_NS = 'http://www.w3.org/2000/svg';
const SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const COLORS = {
  paper: '#f7f3ea',
  ink: '#1c1814',
  graphite: '#574f44',
  faint: '#766c5e',
  strongHairline: '#d3cbb8',
  between: '#ece4d2',
  rust: '#a8472c',
};

const LIMIT = { decision: 80, future: 32, by: 12 };
const STEPS = ['cover', 'decision', 'futures', 'rate0', 'rate1', 'rate2', 'map'];

function clampInt(value, fallback = 50) {
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
}

// a name out of a link is a stranger's text. it may not turn the words around it,
// and a cut never leaves half a letter
function cleanText(value, limit) {
  return String(value || '').replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit).replace(/[\ud800-\udbff]$/, '');
}

function normalizeMark(mark) {
  return {
    pull: clampInt(mark?.pull),
    miss: clampInt(mark?.miss),
    reversibility: ['ink', 'pencil'].includes(mark?.reversibility) ? mark.reversibility : '',
    pullSet: Boolean(mark?.pullSet),
    missSet: Boolean(mark?.missSet),
  };
}

const normalizeMarks = (marks) => Array.from({ length: 3 }, (_, index) => normalizeMark(marks?.[index]));
const today = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
// a day that there was: not the 31st of february
function normalizeDay(day) {
  const [year, month, date] = String(day).split('-').map(Number);
  return today(new Date(year, month - 1, date)) === day ? day : '';
}
const complete = (mark) => Boolean(mark.pullSet && mark.missSet && mark.reversibility);

// a step is there once the answers before it are. a fork that was sent comes
// with its names, and they stay as they are
export function canShow(state, step) {
  const at = STEPS.indexOf(step);
  if (at < 1) return at === 0;
  if (at < 3) return !state.first && (at === 1 || Boolean(state.decision));
  return Boolean(state.decision) && state.futures.every(Boolean) && state.marks.slice(0, at - 3).every(complete);
}

// `first` is a set of marks that came in a link: somebody else's, or one's own
// from another day. `here` says the other set was made in this tab. `by` is a
// name, if they gave one. `id` tells the forks in one tab apart
export function normalizeState(input = {}) {
  const state = {
    id: cleanText(input.id, 16),
    step: 'cover',
    decision: cleanText(input.decision, LIMIT.decision),
    futures: Array.from({ length: 3 }, (_, index) => cleanText(input.futures?.[index], LIMIT.future)),
    marks: normalizeMarks(input.marks),
    on: normalizeDay(input.on),
    by: cleanText(input.by, LIMIT.by),
    here: input.here !== false,
    first: input.first ? { marks: normalizeMarks(input.first.marks), on: normalizeDay(input.first.on), by: cleanText(input.first.by, LIMIT.by) } : null,
  };
  state.step = STEPS.slice(0, STEPS.indexOf(input.step) + 1).findLast((step) => canShow(state, step)) ?? 'cover';
  return state;
}

const nameOf = (state, index) => state.futures[index] || `future ${index + 1}`;
// the page sets a future's name apart from the sentence around it: "both sets
// would miss *ask for remote* most". `as` is how; everywhere else it is as is
const tagged = (name) => `\u2068${name}\u2069`;

/* ── what the marks say: what they come to, and something to do next ────── */

const list = (words) => (words.length > 2 ? `${words.slice(0, -1).join(', ')}, and ${words.at(-1)}` : words.join(' and '));
const only = (indexes) => (indexes.length === 1 ? indexes[0] : -1);
// every mark within a hair of the highest one, or of the lowest
const highest = (marks, key) => [0, 1, 2].filter((i) => Math.max(...marks.map((mark) => mark[key])) - marks[i][key] <= EPSILON);
const lowest = (marks, key) => [0, 1, 2].filter((i) => marks[i][key] - Math.min(...marks.map((mark) => mark[key])) <= EPSILON);

export function readMap(input, as = String) {
  const state = normalizeState(input);
  const { marks } = state;
  const name = (index) => as(nameOf(state, index));
  const names = (indexes) => (indexes.length === 3 ? 'all three' : list(indexes.map(name)));
  const [pulled, missed] = [highest(marks, 'pull'), highest(marks, 'miss')];
  const [today, later] = [only(pulled), only(missed)];
  const same = today >= 0 && today === later;

  if (pulled.length === 3 && missed.length === 3) {
    return ['the three came out level. either you would be fine with any of them, or the real choice is one you have not written down.'];
  }

  const said = [];
  if (same) {
    said.push(`${name(today)} pulls hardest today, and it is also the one you would miss most.`);
  } else if (pulled.length === 2 && String(pulled) === String(missed)) {
    said.push(`${names(pulled)} pull about the same today, and you would miss them about the same in ten years.`);
  } else {
    said.push([
      today >= 0 ? `${name(today)} pulls hardest today.` : `today ${names(pulled)} pull about the same.`,
      later >= 0 ? `in ten years you would miss ${name(later)} most.` : `in ten years you would miss ${names(missed)} about the same.`,
      ...(today >= 0 && later >= 0 ? ['they change places at the cross.'] : []),
    ].join(' '));
  }

  const inInk = (index) => marks[index].reversibility === 'ink';
  const ask = 'ask somebody who has to live with the answer to mark the same three.';
  if (today < 0 && later < 0) {
    said.push(`nothing here settles it. mark it again in a week, or ${ask}`);
  } else if (same) {
    // no way back is on the map, and can be just what keeps somebody
    said.push(...(inInk(today) ? ['it is in ink, and there is no way back. what would you need to know first?'] : ['it is in pencil too. you could start, and still come back.', 'whatever keeps you standing at this fork, it is not on this map.']));
  } else if (later < 0) {
    said.push(inInk(today) ? `there is no way back from ${name(today)}, and only today puts it ahead. mark it again in a week and see if that holds.` : `${name(today)} is in pencil. you could try it, and still come back.`);
  } else if (today < 0) {
    said.push(inInk(later) ? `${name(later)} is in ink, so there is no trying it first. ${ask}` : `${name(later)} is in pencil. you could try it, and still come back.`);
  } else if (inInk(today)) {
    said.push(inInk(later) ? `both are in ink, so there is no trying either one first. ${ask}` : `${name(today)} is in ink and ${name(later)} is in pencil. start with ${name(later)}, and you can still change your mind.`);
  } else {
    said.push(inInk(later) ? `${name(today)} is in pencil. you could try it first, and still choose ${name(later)} later.` : `both are in pencil. you could try ${name(today)}, and still come back for ${name(later)}.`);
  }

  const last = only(lowest(marks, 'pull'));
  if (!same && last >= 0 && last === only(lowest(marks, 'miss'))) {
    said.push(`${name(last)} is last on both. without it, this is a choice between two.`);
  }
  return said;
}

// what to call whoever made each of two sets. the one made in this tab is you
function whose(state) {
  const given = [state.first.by, state.here ? 'you' : state.by];
  const known = given[0].toLowerCase() === given[1].toLowerCase() ? ['', ''] : given;
  const unknown = [state.here ? 'whoever sent this' : 'the first person', 'the second person'];
  return {
    short: known.map((name, n) => name || ['first', 'second'][n]),
    who: known.map((name, n) => name || unknown[n]),
    marks: known.map((name, n) => (name === 'you' ? 'your marks' : name ? `${name}\u2019s marks` : ['first marks', 'second marks'][n])),
  };
}

// two sets of marks on the same three futures
export function readBoth(input, as = String) {
  const state = normalizeState(input);
  const sets = [state.first.marks, state.marks];
  const { who } = whose(state);
  const name = (index) => as(nameOf(state, index));
  const gaps = [0, 1, 2].flatMap((index) => ['pull', 'miss'].map((key) => ({ index, key, wide: Math.abs(sets[0][index][key] - sets[1][index][key]) })));
  const widest = gaps.reduce((a, b) => (b.wide > a.wide ? b : a));
  const split = [0, 1, 2].filter((index) => sets[0][index].reversibility !== sets[1][index].reversibility);
  if (!split.length && widest.wide <= EPSILON) {
    return ['the two sets of marks match. if it is still hard to decide, the reason is not on this map.'];
  }

  const said = [];
  // the one disagreement that somebody can go and settle
  if (split.length) {
    said.push(`the two sets disagree on whether ${list(split.map(name))} can be walked back. that can be found out, so start there.`);
  }
  const [a, b] = sets.map((marks) => only(highest(marks, 'miss')));
  if (a >= 0 && a === b) {
    said.push(`${name(a)} is the one ${state.here ? 'you would both' : 'both would'} miss most.`);
  } else if (a >= 0 && b >= 0) {
    said.push(`${who[0]} would miss ${name(a)} most, and ${who[1]} would miss ${name(b)}.${split.length ? '' : ' start the talk there.'}`);
  }
  if (widest.wide > EPSILON * 3) {
    const [one, two] = sets.map((marks) => marks[widest.index][widest.key]);
    said.push(`the widest gap is over ${name(widest.index)}. ${widest.key === 'pull'
      ? `today it ${pulls(one, who[0])} and ${pulls(two, who[1])}.`
      : `${who[0]} ${misses(one)}, and ${who[1]} ${misses(two)}.`}`);
  }
  return said.length ? said : ['the two sets are close, and no one option splits them.'];
}

const inFifths = (value, words) => words[[20, 45, 65, 85, 100].findIndex((top) => value <= top)];
const pulls = (value, who) => inFifths(value, [`barely pulls ${who}`, `pulls ${who} lightly`, `pulls ${who} steadily`, `pulls ${who} strongly`, `pulls ${who} hard`]);
const misses = (value) => inFifths(value, ['would hardly miss it', 'would miss it a little', 'would miss it', 'would miss it a lot', 'would miss it badly']);
const inWords = ({ pull, miss, reversibility }) => [
  inFifths(pull, ['barely pulls today', 'pulls lightly today', 'pulls steadily today', 'pulls strongly today', 'pulls hard today']),
  inFifths(miss, ['hardly missed in ten years', 'missed a little in ten years', 'missed in ten years', 'missed a lot in ten years', 'missed badly in ten years']),
  reversibility,
].join(', ');

/* ── a link that holds a map ────────────────────────────────────────────── */

const SIGN = /^(\d{1,3})\.(\d{1,3})\.(ink|pencil)$/;

// readable on purpose: whoever has the link can read it, so it should look it
export function mapLink(input) {
  const state = normalizeState(input);
  const q = new URLSearchParams({ decide: state.decision });
  state.futures.forEach((future) => q.append('way', future));
  [state.first, { marks: state.marks, on: state.on, by: state.by }].filter(Boolean).forEach((set) => {
    q.append('marks', set.marks.map((mark) => `${mark.pull}.${mark.miss}.${mark.reversibility}`).join('-'));
    q.append('on', set.on);
    q.append('by', set.by);
  });
  return `#${q}`;
}

export function readLink(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, ''));
  const decision = cleanText(q.get('decide'), LIMIT.decision);
  const futures = q.getAll('way').map((way) => cleanText(way, LIMIT.future)).filter(Boolean);
  const [days, names] = [q.getAll('on'), q.getAll('by')];
  const sets = q.getAll('marks').slice(0, 2).map((text, index) => ({
    marks: text.split('-').map((mark) => SIGN.exec(mark)).filter(Boolean)
      .map(([, pull, miss, reversibility]) => ({ pull, miss, reversibility, pullSet: true, missSet: true })),
    on: days[index],
    by: names[index],
  }));
  if (!decision || futures.length !== 3 || !sets.length || sets.some((set) => set.marks.length !== 3)) return null;
  const [first, second] = sets;
  // one set: mark it yourself before you see it. two: here they are
  return normalizeState({ decision, futures, first, ...(second ? { ...second, step: 'map', here: false } : { step: 'cover' }) });
}

// one that set out as a fork, and lost a piece on the way
export const cutShort = (hash) => /^#decide=/.test(hash) && !readLink(hash);

// whether a fork here is the one in a link, whatever has been marked on it since
export function isSame(one, sent) {
  return Boolean(one.first) && mapLink(sent.step === 'map' ? one : { ...one, marks: [], on: '', by: '' }) === mapLink(sent);
}

/* ── drawing. a figure is a list of parts, painted as svg on the page and on
   a canvas for the picture, so that the two cannot drift apart ──────────── */

const r = (n) => Number(n.toFixed(1));

function vertical(value, top, bottom) {
  return top + ((100 - clampInt(value)) / 100) * (bottom - top);
}

function seedForName(name, index) {
  let seed = 2166136261 + index * 101;
  for (let i = 0; i < name.length; i += 1) {
    seed ^= name.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return seed >>> 0;
}

function waver(seed, point) {
  const n = Math.sin((seed + point * 97) * 12.9898) * 43758.5453;
  return (n - Math.floor(n) - 0.5) * 4;
}

const along = (t, [a, b, c, d]) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;

// from how hard it pulls today to how much it would be missed in ten years
function strand(mark, name, index, top, bottom) {
  const seed = seedForName(name, index);
  const [leftY, rightY] = [vertical(mark.pull, top, bottom), vertical(mark.miss, top, bottom)];
  return [leftY, leftY + waver(seed, 1), rightY + waver(seed, 2), rightY];
}
const bendsAt = (left, right) => [left, left + (right - left) * 0.42, right - (right - left) * 0.42, right];
const curve = (xs, ys) => `C ${r(xs[1])} ${r(ys[1])} ${r(xs[2])} ${r(ys[2])} ${r(xs[3])} ${r(ys[3])}`;

const isCompact = (width) => width <= 560;

export function mapGeometry(input, width = 760, height = 360, side = isCompact(width) ? 96 : 170) {
  const state = normalizeState(input);
  const compact = isCompact(width);
  const [top, bottom] = [66, height - 34];
  const [startX, splitX, leftX, rightX] = [compact ? 4 : 16, compact ? 26 : 70, compact ? 84 : 176, width - side];
  const xs = bendsAt(leftX, rightX);
  const marked = state.marks.map((mark, index) => ({ ...mark, index, name: nameOf(state, index), ys: strand(mark, nameOf(state, index), index, top, bottom) }));
  const middle = marked.reduce((sum, { ys }) => sum + ys[0], 0) / 3;
  const reach = leftX - splitX;
  const entries = marked.map((entry) => ({
    ...entry,
    leftY: entry.ys[0],
    rightY: entry.ys[3],
    // one line that leaves the trunk, passes today and ends at ten years
    path: `M ${splitX} ${r(middle)} C ${r(splitX + reach * 0.6)} ${r(middle)} ${r(leftX - reach * 0.55)} ${r(entry.ys[0])} ${leftX} ${r(entry.ys[0])} ${curve(xs, entry.ys)}`,
  }));
  return {
    top, bottom, leftX, rightX, entries,
    trunk: `M ${startX} ${r(middle + 1.5)} C ${r(startX + (splitX - startX) * 0.4)} ${r(middle - 2)} ${r(startX + (splitX - startX) * 0.7)} ${r(middle)} ${splitX} ${r(middle)}`,
    crossing: crossingOf(entries, xs),
  };
}

// where the one that pulls hardest today passes the one you would miss most.
// no cross when they are the same future, or when either is too close to call
function crossingOf(entries, xs) {
  const [from, to] = [only(highest(entries, 'pull')), only(highest(entries, 'miss'))];
  if (from < 0 || to < 0 || from === to) return null;
  const [a, b] = [entries[from].ys, entries[to].ys];
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i += 1) {
    const t = (low + high) / 2;
    if (along(t, a) < along(t, b)) low = t;
    else high = t;
  }
  return { x: along(low, xs), y: along(low, a), between: [from, to] };
}

// how many columns of a typewriter a text takes. han, kana, hangul and most
// pictures take two
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u;
const letters = (text) => Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);
const cells = (text) => letters(text).reduce((sum, letter) => sum + (WIDE.test(letter) ? 2 : 1), 0);

// the whole name, on as many lines as it needs: three branches that begin the
// same way have to stay three branches. a typewriter is counted, another face measured
export function labelLines(name, limit, wide = cells) {
  const lines = [''];
  cleanText(name, LIMIT.decision).split(' ').forEach((word) => {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (wide(longer) <= limit) { lines[lines.length - 1] = longer; return; }
    if (lines.at(-1)) lines.push('');
    letters(word).forEach((letter) => {
      if (wide(lines.at(-1) + letter) > limit) lines.push('');
      lines[lines.length - 1] += letter;
    });
  });
  return lines;
}

// names beside the ends of their lines. two that touch each give way by half,
// and none goes past the words at the ends of the axis, until all have room
function apart(labels, top, bottom) {
  const order = [...labels].sort((a, b) => a.y - b.y || a.index - b.index);
  const [first, last] = [order[0], order.at(-1)];
  for (let pass = 0; pass < 80; pass += 1) {
    first.y = Math.max(first.y, top + first.tall / 2);
    last.y = Math.min(last.y, bottom - last.tall / 2);
    for (let i = 1; i < order.length; i += 1) {
      const short = (order[i - 1].tall + order[i].tall) / 2 + 4 - (order[i].y - order[i - 1].y);
      if (short > 0) { order[i - 1].y -= short / 2; order[i].y += short / 2; }
    }
  }
  return order;
}

// what each axis asks, and the words at its two ends
const AXES = { pull: ['pulls today', 'hard', 'barely'], miss: ['missed in ten years', 'badly', 'hardly'] };
const pen = (reversibility) => (reversibility === 'ink' ? 2.5 : 1.5);

function mapFigure(input, { width = 760, height = 360, side, limit = 20, size = 12 } = {}) {
  const map = mapGeometry(input, width, height, side);
  const step = size + 3;
  const x = map.rightX + (isCompact(width) ? 10 : 18);
  const labels = apart(map.entries.map((entry) => {
    const lines = labelLines(entry.name, limit);
    return { index: entry.index, lines, kind: entry.reversibility, y: entry.rightY, tall: (lines.length + 1) * step };
  }), map.top - 11, map.bottom + 11);
  return {
    width,
    height,
    parts: [
      ...[[map.leftX, ...AXES.pull], [map.rightX, ...AXES.miss]].flatMap(([at, what, most, least]) => [
        { d: `M ${at} ${map.top - 12} V ${map.bottom + 12}`, stroke: COLORS.strongHairline, pen: 1 },
        { lines: [what], x: at, y: 14, anchor: 'middle', size: size + 1, class: 'map-label' },
        { lines: [most], x: at, y: map.top - 20, anchor: 'middle', size: size - 1, color: COLORS.faint },
        { lines: [least], x: at, y: map.bottom + 27, anchor: 'middle', size: size - 1, color: COLORS.faint },
      ]),
      { d: map.trunk, stroke: COLORS.ink, pen: 2.5, class: 'map-trunk' },
      ...map.entries.map((entry) => ({ d: entry.path, stroke: entry.reversibility === 'ink' ? COLORS.ink : COLORS.graphite, pen: pen(entry.reversibility), class: 'map-branch', branch: entry.index })),
      ...labels.flatMap(({ index, lines, kind, y, tall }) => [
        { lines, x, y: y - tall / 2 + step * 0.8, step, size, color: COLORS.ink, class: 'branch-label', branch: index },
        { lines: [kind || ' '], x, y: y + tall / 2 - step * 0.2, size: size - 1, color: COLORS.faint, class: 'branch-kind' },
      ]),
      ...(map.crossing ? [{ d: cross(map.crossing, 7), stroke: COLORS.rust, pen: 2, class: 'crossing-mark' }] : []),
    ],
  };
}
const cross = ({ x, y }, arm) => `M ${r(x - arm)} ${r(y - arm)} L ${r(x + arm)} ${r(y + arm)} M ${r(x + arm)} ${r(y - arm)} L ${r(x - arm)} ${r(y + arm)}`;

// two sets of marks, one small map for each future, with the gap filled in
function bothFigure(input, { width = 760, columns = 3, tall = 272 } = {}) {
  const state = normalizeState(input);
  const { short } = whose(state);
  const stacked = columns === 1;
  const gutter = stacked ? 0 : 34;
  const across = (width - gutter * (columns - 1)) / columns;
  const ruler = document.createElement('canvas').getContext('2d');
  ruler.font = `17px ${SERIF}`;
  const names = state.futures.map((_, index) => labelLines(nameOf(state, index), across - 2, (text) => ruler.measureText(text).width));
  const pens = state.futures.map((_, index) => {
    const [one, two] = [state.first, state].map(({ marks }) => marks[index].reversibility);
    if (one === two) return { lines: [`${one} in both`], color: COLORS.faint };
    const lines = [`${short[0]}: ${one},`, `${short[1]}: ${two}`];
    return { lines: cells(lines.join(' ')) * 6.7 <= across ? [lines.join(' ')] : lines, color: COLORS.rust };
  });
  // these words follow their own name, however many lines that takes. side by side the small
  // maps then all begin at one height, and under each other each of them where its words end
  const under = names.map(({ length }) => (length - 1) * 19);
  const words = pens.map(({ lines }, i) => under[i] + (lines.length - 1) * 14);
  const taller = words.map((n) => (stacked ? n : Math.max(...words)));
  // whoever signs in wide letters gets two lines beside the maps, or there is no room for a map
  const signed = short.map((name) => labelLines(name, LIMIT.by));
  const beside = Math.max(...signed.flat().map(cells)) * 6.7 + 12;
  const head = stacked ? 26 : 0;
  const starts = taller.map((_, i) => head + (stacked ? taller.slice(0, i).reduce((sum, n) => sum + tall + n, 0) : 0));
  // a column of small maps has one pair of axes. side by side, each has its own
  const axes = (left, right, y) => [[left, AXES.pull[0], undefined], [right, AXES.miss[0], 'end']].map(([x, what, anchor]) => (
    { lines: stacked ? [what] : labelLines(what, 10), x, y, step: 14, anchor, size: 12, class: 'map-label' }));
  const parts = state.futures.flatMap((_, index) => {
    const left = (stacked ? 0 : index * (across + gutter)) + 1;
    const from = starts[index];
    const right = left + across - beside;
    const [top, bottom] = [from + taller[index] + 66, from + taller[index] + tall - (stacked ? 34 : 62)];
    const xs = bendsAt(left, right);
    const sets = [state.first.marks[index], state.marks[index]].map((mark, n) => ({ mark, n, ys: strand(mark, nameOf(state, index) + n, index, top, bottom), stroke: [COLORS.ink, COLORS.rust][n] }));
    const [a, b] = sets;
    const back = (values) => [...values].reverse();
    return [
      { lines: names[index], x: left, y: from + 15, step: 19, size: 17, face: SERIF, color: COLORS.ink, class: 'both-name' },
      { ...pens[index], x: left, y: from + under[index] + 32, step: 14, size: 11 },
      { d: `M ${r(xs[0])} ${r(a.ys[0])} ${curve(xs, a.ys)} L ${r(xs[3])} ${r(b.ys[3])} ${curve(back(xs), back(b.ys))} Z`, fill: COLORS.between, class: 'both-gap' },
      ...[[left, AXES.pull, undefined], [right, AXES.miss, 'end']].flatMap(([at, [, most, least], anchor]) => [
        { d: `M ${r(at)} ${top - 6} V ${bottom + 6}`, stroke: COLORS.strongHairline, pen: 1 },
        { lines: [most], x: at, y: top - 12, anchor, size: 10, color: COLORS.faint },
        { lines: [least], x: at, y: bottom + 18, anchor, size: 10, color: COLORS.faint },
      ]),
      ...sets.map((set) => ({ d: `M ${r(xs[0])} ${r(set.ys[0])} ${curve(xs, set.ys)}`, stroke: set.stroke, pen: pen(set.mark.reversibility), class: 'map-branch', branch: index })),
      ...apart(sets.map((set) => ({ ...set, index: set.n, y: set.ys[3], tall: signed[set.n].length * 13 - 2 })), top - 6, bottom + 12)
        .map((set) => ({ lines: signed[set.n], x: right + 8, y: set.y + 4 - (signed[set.n].length - 1) * 6.5, step: 13, size: 11, color: set.stroke, class: 'both-who' })),
      ...(stacked ? [] : axes(left, right, bottom + 38)),
    ];
  });
  return { width, height: starts.at(-1) + tall + taller.at(-1), parts: [...(stacked ? axes(1, 1 + across - beside, 12) : []), ...parts] };
}

function makeSvgElement(tag, attrs = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => { if (value !== undefined) element.setAttribute(key, String(value)); });
  return element;
}

function paintSvg(svg, { width, height, parts }) {
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.replaceChildren(...parts.map((part) => {
    const shared = { class: part.class, 'data-branch': part.branch };
    if (part.d) return makeSvgElement('path', { ...shared, d: part.d, fill: part.fill ?? 'none', stroke: part.stroke, 'stroke-width': part.pen, 'stroke-linecap': 'round', pathLength: part.stroke ? 100 : undefined });
    const text = makeSvgElement('text', { ...shared, 'font-size': part.size, 'font-family': part.face ?? MONO, fill: part.color ?? COLORS.graphite, 'text-anchor': part.anchor });
    part.lines.forEach((line, i) => {
      // isolated, or safari runs two lines of arabic into each other
      const span = makeSvgElement('tspan', { x: r(part.x), y: r(part.y + i * (part.step ?? 0)), 'unicode-bidi': 'isolate' });
      // one name, also when it is copied. at the end of a line that is set to the right, the space would show
      span.textContent = i < part.lines.length - 1 && part.anchor !== 'end' ? `${line} ` : line;
      text.append(span);
    });
    return text;
  }));
}

function paintCanvas(ctx, { parts }, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  parts.forEach((part) => {
    if (part.d) {
      const path = new Path2D(part.d);
      if (part.fill) { ctx.fillStyle = part.fill; ctx.fill(path); return; }
      ctx.strokeStyle = part.stroke;
      ctx.lineWidth = part.pen;
      ctx.stroke(path);
      return;
    }
    ctx.font = `${part.size}px ${part.face ?? MONO}`;
    ctx.fillStyle = part.color ?? COLORS.graphite;
    ctx.textAlign = { middle: 'center', end: 'right' }[part.anchor] ?? 'left';
    part.lines.forEach((line, i) => ctx.fillText(line, part.x, part.y + i * (part.step ?? 0)));
  });
  ctx.restore();
}

const readings = (state, as) => (state.first ? readBoth(state, as) : readMap(state, as));
const questionFor = (state) => (state.first
  ? 'one thing the marks do not show: who lives with the answer every day?'
  : 'one thing the map cannot show: which of these goes away if you wait?');

export function dayWords(day, now = new Date()) {
  if (!day) return 'another day';
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(year === now.getFullYear() ? {} : { year: 'numeric' }) }).toLowerCase().replaceAll(' ', '\u00a0');
}
const setsLine = (state) => whose(state).marks.map((marks, n) => `${marks}, ${dayWords([state.first, state][n].on)}.`).join(' ');

/* ── the picture ────────────────────────────────────────────────────────── */

// words set in lines, with the names in italics. a full stop stays with the name before it
function setLines(ctx, text, wide, font) {
  const units = [];
  text.split(/\u2068(.*?)\u2069/).forEach((part, i) => part.split(/(?= )/).filter(Boolean).forEach((word) => {
    const piece = { word, font: i % 2 ? `italic ${font}` : font };
    if (word.startsWith(' ') || !units.length) units.push([piece]);
    else units.at(-1).push(piece);
  }));
  const width = (pieces) => pieces.reduce((sum, piece) => { ctx.font = piece.font; return sum + ctx.measureText(piece.word).width; }, 0);
  const lines = [[]];
  const add = (unit) => {
    if (lines.at(-1).length && width([...lines.at(-1), ...unit]) > wide) lines.push([]);
    const line = lines.at(-1);
    line.push(...(line.length ? unit : unit.map((piece, i) => (i ? piece : { ...piece, word: piece.word.trimStart() }))));
  };
  // one that is wider than the paper, or has no spaces in it, breaks between letters
  units.forEach((unit) => (width(unit) > wide ? unit.forEach(({ word, font }) => letters(word).forEach((letter) => add([{ word: letter, font }]))) : add(unit)));
  // drawn in as few pieces as there are faces, so that hebrew and arabic keep their order
  return lines.map((line) => line.reduce((runs, piece) => {
    if (runs.at(-1)?.font === piece.font) runs.at(-1).word += piece.word;
    else runs.push({ ...piece });
    return runs;
  }, []));
}

export function drawExportCanvas(canvas, input, now = new Date()) {
  // a picture is passed on, and then "you" is somebody else
  const state = normalizeState({ ...input, here: false });
  const ctx = canvas.getContext('2d');
  const [left, wide] = [88, 904];
  const [title, body, small] = [`44px ${SERIF}`, `29px ${SERIF}`, `22px ${MONO}`];
  const tall = (text, font, step) => setLines(ctx, text, wide, font).length * step;

  // it is mostly looked at on a phone, where it is a third as large. so the figure is the
  // one that phones get, with words that can still be read there
  const phone = { width: 440, columns: 1, tall: 180, side: 144, limit: 18 };
  const scale = wide / phone.width;
  const names = state.futures.map((_, index) => labelLines(nameOf(state, index), phone.limit));
  const least = names.reduce((sum, lines) => sum + (lines.length + 1) * 15 + 4, 110);

  // it takes what the words leave. when that is too little, the picture is taller
  const said = readings(state, tagged);
  const under = 244 + tall(state.decision, title, 54);
  let y = under + (state.first ? tall(setsLine(state), small, 30) : 0);
  const spare = 1138 - y - said.reduce((sum, text) => sum + tall(text, body, 38) + 14, 0);
  const figure = state.first ? bothFigure(state, phone) : mapFigure(state, { ...phone, height: Math.max(spare / scale, least) });
  const room = figure.height * scale;
  const rule = 1168 + room - spare;
  canvas.width = 1080;
  canvas.height = Math.round(rule + 182);
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const write = (text, y, font, step, color = COLORS.ink) => {
    ctx.fillStyle = color;
    setLines(ctx, text, wide, font).forEach((line, i) => line.reduce((x, piece) => {
      ctx.font = piece.font;
      ctx.fillText(piece.word, x, y + i * step);
      return x + ctx.measureText(piece.word).width;
    }, left));
  };

  write('fork', 112, `48px ${SERIF}`, 0);
  write('adrianlumley.co/lab/fork', 154, small, 0, COLORS.graphite);
  write(state.decision, 244, title, 54);
  if (state.first) write(setsLine(state), under - 8, small, 30, COLORS.graphite);

  paintCanvas(ctx, figure, left, y, scale);
  y += room + 52;
  said.forEach((text) => { write(text, y, body, 38); y += tall(text, body, 38) + 14; });

  ctx.fillStyle = COLORS.strongHairline;
  ctx.fillRect(left, rule, wide, 1);
  write(questionFor(state), rule + 48, `italic 27px ${SERIF}`, 36);
  write(now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }).toLowerCase(), rule + 140, small, 0, COLORS.graphite);
}

// says what there is to say once it is done: the share sheet speaks for itself
export async function saveMapPng(input) {
  const canvas = document.createElement('canvas');
  drawExportCanvas(canvas, input);
  const blob = await new Promise((done) => { canvas.toBlob(done, 'image/png'); });
  const file = new File([blob], 'fork-map.png', { type: 'image/png' });
  // on a phone the share sheet is how a picture gets into the photos
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return ''; } catch (error) { if (['AbortError', 'InvalidStateError'].includes(error.name)) return ''; }
  }
  const link = Object.assign(document.createElement('a'), { download: file.name, href: URL.createObjectURL(blob) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return `downloading ${file.name}.`;
}

/* ── the page ───────────────────────────────────────────────────────────── */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === 'value' || (key in node && typeof value !== 'string')) node[key] = value;
    else node.setAttribute(key, value);
  });
  node.append(...children);
  return node;
}
const paragraph = (text, className = 'copy') => el('p', { class: className }, ...text.split(/\u2068(.*?)\u2069/).map((part, i) => (i % 2 ? el('em', {}, part) : part)));
function button(text, handler, kind = 'primary') {
  const node = el('button', { type: handler ? 'button' : 'submit', class: `control-button ${kind}` }, text);
  if (handler) node.addEventListener('click', handler);
  return node;
}

// one that anybody can see the point of: a house that is sold stays sold
const EXAMPLE = {
  decision: 'what to do with the house',
  futures: ['selling it', 'renting it', 'staying put'],
  marks: [{ pull: 92, miss: 10, reversibility: 'ink' }, { pull: 36, miss: 42, reversibility: 'pencil' }, { pull: 16, miss: 94, reversibility: 'pencil' }],
};

function initForkApp() {
  const root = document.querySelector('[data-fork-app]');
  if (!root) return;

  const els = {
    title: document.getElementById('screen-title'),
    body: document.getElementById('screen-body'),
    startOver: document.getElementById('start-over-button'),
    live: document.getElementById('step-live'),
  };
  const narrow = matchMedia('(max-width: 720px)');

  // a tab holds the fork that is open, and the last few that were put away: by
  // starting over, or by a link. nothing that was written goes before the tab does.
  // each question is an entry in the browser's history, and an entry knows which
  // fork it was about, so back goes back a question, or to the fork before
  const blank = (id = Math.random().toString(36).slice(2)) => normalizeState({ id });
  let state;
  let away = [];

  function restore() {
    try {
      return [JSON.parse(sessionStorage.getItem(STORAGE_KEY)) ?? []].flat().map((one) => normalizeState(one));
    } catch {
      return [];
    }
  }
  function persist() {
    try {
      if (state.decision || away.length) sessionStorage.setItem(STORAGE_KEY, JSON.stringify([state, ...away]));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch { /* a private window may say no. the map still draws */ }
  }
  function open(next, others = [state, ...away]) {
    away = others.filter((one) => one.id !== next.id && one.decision).slice(0, 5);
    state = next;
    persist();
  }

  const all = restore();
  const sent = readLink(location.hash);
  const cut = cutShort(location.hash);
  if (sent) {
    // the same link once more goes on with what was marked
    open(all.find((one) => isSame(one, sent)) ?? normalizeState({ ...sent, id: blank().id }), all);
  } else if (cut) {
    open(blank(), all);
  } else {
    const { id, step } = history.state ?? {};
    const last = all.find((one) => one.id === id) ?? all[0] ?? blank(id);
    open(normalizeState({ ...last, step: last.id === id ? step : last.step }), all);
  }
  const lost = cut ? state.id : null;
  // a link is read once. after that the tab holds it, and the words are out of
  // the address bar
  history.replaceState({ ...(sent || cut ? {} : history.state), step: state.step, id: state.id }, '', location.pathname + location.search);
  history.scrollRestoration = 'manual';

  // while somebody types or marks: keep it, and leave the screen alone
  function note(patch) {
    state = normalizeState({ ...state, ...patch });
    persist();
  }
  function go(step, patch = {}) {
    const from = state.step;
    note({ ...patch, step });
    history.pushState({ step, from, id: state.id }, '');
    render();
  }
  function change(next) {
    open(next);
    history.pushState({ step: next.step, id: next.id }, '');
    render();
  }
  function back(step) {
    if (history.state?.from === step) history.back();
    else go(step);
  }
  addEventListener('popstate', ({ state: entry }) => {
    // another fork's link, put in the address of this one
    if (location.hash.startsWith('#decide=')) { location.reload(); return; }
    if (!entry?.step) { history.replaceState({ step: state.step, id: state.id }, '', location.pathname + location.search); return; }
    const one = entry.id === state.id ? state : away.find(({ id }) => id === entry.id) ?? blank(entry.id);
    // more than five forks ago. there is nothing to go back to, so go on to the one before
    if (!canShow(one, entry.step)) { history.back(); return; }
    if (one !== state) open(one);
    note({ step: entry.step });
    render();
  });
  // a page the browser kept as it was does not know what the tab has held since
  addEventListener('pageshow', ({ persisted }) => { if (persisted) location.reload(); });

  const screens = { cover: () => (state.first ? renderInvitation() : renderCover()), decision: renderDecision, futures: renderFutures, map: renderMap };
  const spoken = { cover: 'fork cover', decision: 'decision', futures: 'three futures', map: 'map' };

  function render(moved = true) {
    const rate = state.step.startsWith('rate') ? Number(state.step.slice(4)) : -1;
    narrow.onchange = null;
    root.dataset.step = state.step;
    root.toggleAttribute('data-sent', Boolean(state.first));
    els.body.replaceChildren();
    els.startOver.hidden = state.step === 'cover';
    els.title.removeAttribute('tabindex');
    els.live.textContent = rate < 0 ? spoken[state.step] : `future ${rate + 1} of 3`;
    if (rate < 0) screens[state.step]();
    else renderRate(rate);
    // a question puts the cursor in its first field. anywhere else the title is next
    if (moved && !els.body.contains(document.activeElement)) {
      els.title.setAttribute('tabindex', '-1');
      els.title.focus({ preventScroll: true });
    }
    scrollTo(0, 0);
    // the second half of a double click was meant for what was here before
    if (moved) els.body.animate({ pointerEvents: ['none', 'none'] }, 450);
  }

  // somebody's own words, large. on-prem stays in one piece, and a monster does not
  function setTitle(text) {
    els.title.replaceChildren(...text.split(/(\S+-\S+)/).map((part) => (part.includes('-') && part.length <= 16 ? el('span', {}, part) : part)));
  }

  // drawn once. turned or resized, it is simply there. on paper it stays as it is:
  // pages are counted before a printer is told that its paper is narrow
  function drawing(label, figure) {
    const svg = makeSvgElement('svg', { class: 'fork-map', role: 'img', 'aria-label': label });
    let small;
    const paint = () => {
      small = narrow.matches;
      paintSvg(svg, figure(small));
      svg.classList.toggle('is-narrow', small);
    };
    paint();
    narrow.onchange = () => {
      if (small === narrow.matches || matchMedia('print').matches) return;
      svg.classList.add('is-still');
      paint();
    };
    return svg;
  }

  const bringBack = () => away.slice(0, 3).map((one) => button(`bring back \u201c${one.decision}\u201d`, () => change(one), 'secondary put-away'));

  function renderCover() {
    els.title.textContent = 'fork';
    els.body.append(
      ...(state.id === lost ? [paragraph('the link was cut short on its way here, and the fork in it is gone. ask for it once more.', 'copy notice')] : []),
      paragraph('one hard decision, three ways it could go, and a map of which one you would miss.'),
      el('figure', {},
        drawing(`an example map. ${readMap(EXAMPLE)[0]}`, (small) => mapFigure(EXAMPLE, small ? { width: 320, height: 264, limit: 12 } : { width: 540, height: 286, side: 150, limit: 18 })),
        el('figcaption', { class: 'legend' }, `an example: ${EXAMPLE.decision}. in ink, there is no way back.`)),
      el('div', { class: 'actions' }, button('draw your own', () => go('decision')), ...bringBack()),
      paragraph('when it is drawn, you can send it to somebody who has to live with the answer too. they mark the same three before they see yours.'),
      paragraph('about three minutes. no account, no ai, and nothing leaves this page unless you send it. close the tab and it is gone.', 'copy small'),
    );
  }

  // somebody sent this fork, or the same person did a month ago
  function renderInvitation() {
    setTitle(state.decision);
    els.body.append(
      paragraph(`${state.first.by || 'somebody'} is deciding this, and wants your marks too. it could go three ways: ${tagged(state.futures[0])}, ${tagged(state.futures[1])}, or ${tagged(state.futures[2])}.`),
      paragraph(`they marked all three on ${dayWords(state.first.on)}. mark them yourself before you see how. then both are drawn on one map.`),
      el('div', { class: 'actions' }, button('mark the three', () => go('rate0')), ...bringBack()),
      paragraph('about two minutes. no account, no ai, and nothing leaves this page unless you send it.', 'copy small'),
    );
  }

  function form(onSubmit, ...children) {
    const node = el('form', { class: 'stack', 'aria-labelledby': 'screen-title', noValidate: true }, ...children);
    node.addEventListener('submit', (event) => { event.preventDefault(); onSubmit(event.submitter); });
    return node;
  }
  const steps = (nextText, before) => el('div', { class: 'actions' }, button(nextText), button('back', () => back(before), 'plain'));

  // a field that grows with what is in it, so that its beginning stays in sight.
  // a browser may send what it checks the spelling of to a server, so it is off
  function line(props, hint, onInput) {
    const input = el('textarea', { rows: '1', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true, 'aria-invalid': 'false', 'aria-describedby': hint.id, ...props });
    input.addEventListener('input', () => {
      onInput(input.value);
      input.setAttribute('aria-invalid', 'false');
      hint.textContent = input.value.length >= input.maxLength ? `${input.maxLength} letters is as long as this can be.` : '';
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      // enter may be picking a word in japanese or chinese. safari only says so with its old number
      if (!event.isComposing && event.keyCode !== 229) input.form.requestSubmit();
    });
    return input;
  }
  const ask = (hint, input, words) => {
    hint.textContent = words;
    if (words) input.setAttribute('aria-invalid', 'true');
    input.focus();
  };

  function renderDecision() {
    els.title.textContent = 'what are you deciding?';
    const hint = el('p', { class: 'hint', id: 'decision-hint', role: 'status' });
    const input = line({ name: 'decision', rows: '2', maxLength: LIMIT.decision, enterkeyhint: 'go', value: state.decision, 'aria-labelledby': 'screen-title' }, hint, (decision) => note({ decision }));
    els.body.append(
      paragraph('for example: leaving the job, moving to lisbon, or retiring the old product. it stays on this page unless you send it.', 'copy small'),
      form(() => (state.decision ? go('futures') : ask(hint, input, 'give it a name, even a rough one.')), input, hint, steps('next', 'cover')),
    );
    // the question names the field here, so it need not name the form as well
    input.form.removeAttribute('aria-labelledby');
    input.focus({ preventScroll: true });
  }

  function renderFutures() {
    els.title.textContent = 'name three ways it could go.';
    const hint = el('p', { class: 'hint', id: 'futures-hint', role: 'status' });
    const inputs = ['staying put', 'taking the offer', 'asking for more time'].map((placeholder, index) => line({
      name: `future-${index}`, maxLength: LIMIT.future, placeholder, enterkeyhint: index < 2 ? 'next' : 'go', value: state.futures[index], 'aria-label': `${['first', 'second', 'third'][index]} way`,
    }, hint, (value) => note({ futures: state.futures.with(index, value) })));
    els.body.append(
      paragraph('a few words each. short enough to fit on a branch.', 'copy small'),
      form((pressed) => {
        const empty = state.futures.indexOf('');
        // enter goes to the next empty one. only the button says that one is missing
        if (empty < 0) go('rate0');
        else ask(hint, inputs[empty], pressed ? 'give each of the three a name.' : '');
      }, ...inputs, hint, steps('next', 'decision')),
    );
    inputs[0].focus({ preventScroll: true });
  }

  function renderRate(index) {
    setTitle(nameOf(state, index));
    const now = state.marks[index];
    const hint = el('p', { class: 'hint', id: `rate-hint-${index}`, role: 'status' });
    let pressed = false;
    // once somebody has pressed next too early: what is missing, and only that
    const check = () => {
      const { pullSet, missSet, reversibility } = state.marks[index];
      const missing = [!pullSet && 'how hard it pulls', !missSet && 'how much you would miss it', !reversibility && 'pencil or ink'].filter(Boolean);
      hint.textContent = pressed && missing.length ? `not marked yet: ${list(missing)}.` : '';
      return !missing.length;
    };
    const mark = (patch) => { note({ marks: state.marks.with(index, { ...state.marks[index], ...patch }) }); check(); };
    const node = form(() => {
      pressed = true;
      if (!check()) node.querySelector(state.marks[index].pullSet && state.marks[index].missSet ? '[type="radio"]' : '[data-set="false"]').focus();
      else if (index < 2) go(`rate${index + 1}`);
      else go('map', { on: today(), here: true });
    },
    slider('how hard does it pull, today?', AXES.pull, now.pull, now.pullSet, hint, (pull) => mark({ pull, pullSet: true })),
    slider('ten years from now, you went another way. how much do you miss this one?', AXES.miss, now.miss, now.missSet, hint, (miss) => mark({ miss, missSet: true })),
    el('fieldset', { class: 'choice-group', 'aria-describedby': hint.id },
      el('legend', {}, 'if you choose it and it goes wrong, can you walk it back?'),
      ...[['pencil', 'pencil. i could walk it back.'], ['ink', 'ink. there is no way back.']].map(([value, words]) => {
        const input = el('input', { type: 'radio', name: `reversibility-${index}`, value, checked: now.reversibility === value });
        input.addEventListener('change', () => mark({ reversibility: value }));
        return el('label', { class: 'choice' }, input, el('span', {}, words));
      })),
    steps(index === 2 ? 'draw the map' : 'next', index ? `rate${index - 1}` : state.first ? 'cover' : 'futures'),
    hint);
    els.body.append(paragraph(['first of three.', 'second of three.', 'last of three.'][index], 'copy small'), node);
    node.querySelector('input').focus({ preventScroll: true });
  }

  let sliders = 0;
  function slider(question, [, most, least], value, isSet, hint, onMark) {
    sliders += 1;
    const input = el('input', { type: 'range', id: `slider-${sliders}`, min: '0', max: '100', step: '1', 'aria-describedby': hint.id });
    input.value = String(value);
    // the handle has to start somewhere, and where it starts is not an answer
    const said = el('span', { class: 'said', 'aria-hidden': 'true' });
    const show = (marked) => {
      const tenths = `${Math.round(clampInt(input.value) / 10)} of 10`;
      input.dataset.set = String(marked);
      input.setAttribute('aria-valuetext', marked ? `about ${tenths}, from ${least} to ${most}` : 'not marked yet');
      said.textContent = marked ? tenths : 'not marked yet';
    };
    const mark = () => { show(true); onMark(clampInt(input.value)); };
    show(isSet);
    input.addEventListener('input', mark);
    // leaving it in the middle on purpose is a mark too
    input.addEventListener('pointerup', mark);
    input.addEventListener('keyup', (event) => { if (event.key === ' ') mark(); });
    return el('div', { class: 'slider-group' },
      el('label', { for: input.id }, question),
      el('div', { class: 'range-row' }, el('span', {}, least), input, el('span', {}, most), said));
  }

  function renderMap() {
    const both = Boolean(state.first);
    setTitle(state.decision);
    const svg = drawing(`fork map for ${state.decision}${both ? ', two sets of marks' : ''}`, (small) => (both
      ? bothFigure(state, small ? { width: 320, columns: 1, tall: 184 } : { width: 680 })
      : mapFigure(state, small ? { width: 320, height: 420, limit: 12 } : { height: 400, side: 184, limit: 18, size: 14 })));
    const items = el('ul', { class: 'sr-only' }, ...state.futures.map((name, i) => el('li', {}, both
      ? `${name}. ${whose(state).marks.map((marks, n) => `${marks}: ${inWords([state.first, state][n].marks[i])}.`).join(' ')}`
      : `${name}: ${inWords(state.marks[i])}.`)));

    const saved = el('p', { class: 'hint', role: 'status' });
    els.body.append(...(both
      ? [paragraph(`${state.here ? '' : 'this came in a link. '}${setsLine(state)}`, 'legend'), svg, items]
      : [svg, items, paragraph('a thick line is in ink: no way back. a thin one is in pencil.', 'legend')]),
    el('div', { class: 'observations' }, ...readings(state, tagged).map((text) => paragraph(text, 'observation'))),
    paragraph(questionFor(state), 'margin-question'),
    el('div', { class: 'actions' },
      button('save the map', async () => { saved.textContent = ''; saved.textContent = await saveMapPng(state); }),
      ...(state.here ? [button('change my marks', () => go('rate0'), 'secondary')] : [button('draw a fork of your own', () => change(blank()), 'secondary'), ...bringBack()]),
      saved),
    sendSection(both));
  }

  // the link is the only way out of this page, so it says what it carries
  function sendSection(both) {
    const said = el('p', { class: 'hint', role: 'status' });
    const field = el('input', { class: 'box', type: 'text', readOnly: true, hidden: true, 'aria-label': 'the link' });
    const name = el('input', { class: 'box', id: 'by', type: 'text', maxLength: LIMIT.by, autocomplete: 'given-name', spellcheck: 'false', enterkeyhint: 'go', value: state.by });
    name.addEventListener('input', () => { note({ by: name.value }); field.hidden = true; });
    let [times, clearing] = [0, 0];
    const copy = async () => {
      const url = HERE + mapLink(state);
      try {
        await navigator.clipboard.writeText(url);
        said.textContent = '';
        clearTimeout(clearing);
        // voiceover passes over a message that is word for word the last one
        times += 1;
        requestAnimationFrame(() => { said.textContent = times % 2 ? 'copied.' : 'copied.\u00a0'; });
        clearing = setTimeout(() => { said.textContent = ''; }, 4000);
      } catch {
        // some apps will not let a page copy. then here it is, to copy by hand
        field.hidden = false;
        field.value = url;
        field.focus();
        field.select();
      }
    };
    const sending = el('form', { noValidate: true, 'aria-labelledby': 'send-title' },
      // only marks that were made here can be signed here
      ...(state.here ? [el('label', { for: 'by' }, 'your name (optional)'), name] : []),
      el('div', { class: 'actions' }, button('copy the link', null, 'secondary'), said));
    sending.addEventListener('submit', (event) => { event.preventDefault(); copy(); });
    return el('section', { class: 'send', 'aria-labelledby': 'send-title' },
      el('h2', { id: 'send-title' }, both ? 'send both back' : 'get a second set of marks'),
      paragraph(both
        ? 'the link opens this page with both sets of marks on it.'
        : 'send this to somebody who has to live with the answer too, or to yourself in a month. they mark the same three before they see yours.'),
      sending,
      field,
      paragraph('the link holds what you wrote and marked. whoever has it can read it. this site never sees it.', 'copy small'));
  }

  els.startOver.addEventListener('click', () => change(blank()));
  // a key that is still held down has answered one question, and not the next one
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.repeat) { event.preventDefault(); event.stopPropagation(); }
  }, true);

  render(false);
}

if (typeof window !== 'undefined') initForkApp();
