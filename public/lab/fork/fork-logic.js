// fork: one decision, three futures, and a map of what each would cost you.
// nothing is sent anywhere, and the page's own policy refuses every connection.
// a map lives in this tab, and in a link only if somebody copies one. the part
// of a link after the # never reaches a server.

const EPSILON = 8;
const STORAGE_KEY = 'fork.v1';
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

const LIMIT = { decision: 80, future: 18 };
const STEPS = ['cover', 'decision', 'futures', 'rate0', 'rate1', 'rate2', 'map'];

function clampInt(value, fallback = 50) {
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
}

function cleanText(value, limit) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function normalizeMark(mark) {
  return {
    pull: clampInt(mark?.pull),
    sting: clampInt(mark?.sting),
    reversibility: ['ink', 'pencil'].includes(mark?.reversibility) ? mark.reversibility : '',
    pullSet: Boolean(mark?.pullSet),
    stingSet: Boolean(mark?.stingSet),
  };
}

const normalizeMarks = (marks) => Array.from({ length: 3 }, (_, index) => normalizeMark(marks?.[index]));
const normalizeDay = (day) => (/^\d{4}-\d\d-\d\d$/.test(day) ? day : '');

// `first` is a set of marks that came in a link: somebody else's, or one's own
// from another day. `here` says the other set was made in this tab
export function normalizeState(input = {}) {
  return {
    v: 1,
    step: STEPS.includes(input.step) ? input.step : 'cover',
    decision: cleanText(input.decision, LIMIT.decision),
    futures: Array.from({ length: 3 }, (_, index) => cleanText(input.futures?.[index], LIMIT.future)),
    marks: normalizeMarks(input.marks),
    on: normalizeDay(input.on),
    here: input.here !== false,
    first: input.first ? { marks: normalizeMarks(input.first.marks), on: normalizeDay(input.first.on) } : null,
  };
}

const nameOf = (state, index) => state.futures[index] || `future ${index + 1}`;
// the page sets a future's name apart from the sentence around it: "both sets
// would miss *ask for remote* most". `as` is how; everywhere else it is as is
const tagged = (name) => `\u2068${name}\u2069`;

/* ── what the marks say ─────────────────────────────────────────────────── */

export function readMap(input, as = String) {
  const state = normalizeState(input);
  const entries = state.futures.map((_, index) => ({
    name: as(nameOf(state, index)),
    pull: state.marks[index].pull,
    sting: state.marks[index].sting,
    reversibility: state.marks[index].reversibility,
  }));

  const pulls = entries.map((entry) => entry.pull);
  const stings = entries.map((entry) => entry.sting);
  if (Math.max(...pulls) - Math.min(...pulls) <= EPSILON && Math.max(...stings) - Math.min(...stings) <= EPSILON) {
    return ['the map came out flat. either these futures are truly even, or the fork you are standing at is not the one you wrote down.'];
  }

  const pullWinner = clearWinner(entries, 'pull');
  const stingWinner = clearWinner(entries, 'sting');
  const observations = [];

  if (pullWinner && stingWinner && pullWinner.index !== stingWinner.index) {
    observations.push(`${pullWinner.entry.name} pulls hardest today. ${stingWinner.entry.name} would sting most to lose at ten years. those are two different futures.`);
  }

  if (pullWinner && stingWinner && pullWinner.index === stingWinner.index) {
    observations.push('want and mourning point at the same future. whatever keeps you standing at this fork, it is not on this map.');
  }

  if (stingWinner && stingWinner.entry.reversibility === 'pencil') {
    observations.push(`${stingWinner.entry.name} would sting most to lose, and it is written in pencil. it is a future you could test and still return from.`);
  }

  if (pullWinner && pullWinner.entry.reversibility === 'ink') {
    observations.push(`${pullWinner.entry.name} pulls hardest, and it is the one you cannot walk back.`);
  }

  const inkEntries = entries.map((entry, index) => ({ entry, index })).filter((item) => item.entry.reversibility === 'ink');
  if (inkEntries.length === 1) {
    const onlyInk = inkEntries[0];
    const minPull = Math.min(...pulls);
    const minSting = Math.min(...stings);
    if (onlyInk.entry.pull === minPull && onlyInk.entry.sting === minSting) {
      observations.push(`${onlyInk.entry.name} is the only branch in ink, and the one you would miss least.`);
    }
  }

  if (entries.every((entry) => entry.reversibility === 'ink')) {
    observations.push('all three are in ink. standing still is starting to look like a fourth branch.');
  }

  if (entries.every((entry) => entry.reversibility === 'pencil')) {
    observations.push('all three are in pencil. whatever this decision costs, it is not permanence.');
  }

  const byPull = entries.map((entry, index) => ({ entry, index })).sort((a, b) => b.entry.pull - a.entry.pull);
  if (Math.abs(byPull[0].entry.pull - byPull[1].entry.pull) <= EPSILON && Math.abs(byPull[0].entry.sting - byPull[1].entry.sting) > EPSILON) {
    observations.push(`today cannot tell ${byPull[0].entry.name} from ${byPull[1].entry.name}. ten years from now can.`);
  }

  return observations.length ? observations.slice(0, 2) : ['the marks do not point to one answer. that is the map, not a failure of it.'];
}

function clearWinner(entries, key) {
  const ranked = entries.map((entry, index) => ({ entry, index })).sort((a, b) => b.entry[key] - a.entry[key]);
  return ranked[0].entry[key] - ranked[1].entry[key] > EPSILON ? ranked[0] : null;
}

// two sets of marks on the same three futures
export function readBoth(input, as = String) {
  const state = normalizeState(input);
  const [first, second] = [state.first.marks, state.marks];
  const name = (index) => as(nameOf(state, index));
  const gaps = [0, 1, 2].flatMap((index) => ['pull', 'sting'].map((key) => ({ index, key, wide: Math.abs(first[index][key] - second[index][key]) })));
  const widest = gaps.reduce((a, b) => (b.wide > a.wide ? b : a));
  const split = [0, 1, 2].filter((index) => first[index].reversibility !== second[index].reversibility).map(name);
  if (!split.length && widest.wide <= EPSILON) {
    return ['the two sets of marks agree. whatever is missing here, it is not a second opinion.'];
  }

  const observations = [];
  // the one disagreement that somebody can go and settle
  if (split.length) {
    const who = split.length > 1 ? `${split.slice(0, -1).join(', ')} and ${split.at(-1)} are` : `${split[0]} is`;
    observations.push(`${who} in ink in one set and in pencil in the other. whether you could walk it back is a fact, not a feeling. find out first.`);
  }
  const [a, b] = [clearWinner(first, 'sting'), clearWinner(second, 'sting')];
  if (a && b) {
    observations.push(a.index === b.index
      ? `both sets would miss ${name(a.index)} most.`
      : `the first set would miss ${name(a.index)} most. the second would miss ${name(b.index)}. start the talk there.`);
  }
  if (widest.wide > EPSILON * 3) {
    const word = widest.key === 'pull' ? pullQuality : stingQuality;
    observations.push(`the widest gap is over ${name(widest.index)}. in the first set it ${word(first[widest.index][widest.key])}. in the second it ${word(second[widest.index][widest.key])}.`);
  }
  return observations.length ? observations : ['the two sets are close, and no one future splits them.'];
}

function pullQuality(value) {
  const score = clampInt(value);
  if (score <= 20) return 'barely pulls today';
  if (score <= 45) return 'pulls lightly today';
  if (score <= 65) return 'pulls steadily today';
  if (score <= 85) return 'pulls strongly today';
  return 'pulls hard today';
}

function stingQuality(value) {
  const score = clampInt(value);
  if (score <= 20) return 'barely stings at ten years';
  if (score <= 45) return 'stings lightly at ten years';
  if (score <= 65) return 'stings steadily at ten years';
  if (score <= 85) return 'stings sharply at ten years';
  return 'stings like a scar at ten years';
}

/* ── a link that holds a map ────────────────────────────────────────────── */

const SIGN = /^(\d{1,3})\.(\d{1,3})\.(ink|pencil)$/;

// readable on purpose: whoever has the link can read it, so it should look it
export function mapLink(input) {
  const state = normalizeState(input);
  const q = new URLSearchParams({ decide: state.decision });
  state.futures.forEach((future) => q.append('way', future));
  [state.first, { marks: state.marks, on: state.on }].filter(Boolean).forEach((set) => {
    q.append('marks', set.marks.map((mark) => `${mark.pull}.${mark.sting}.${mark.reversibility}`).join('-'));
    q.append('on', set.on);
  });
  return `#${q}`;
}

export function readLink(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, ''));
  const decision = cleanText(q.get('decide'), LIMIT.decision);
  const futures = q.getAll('way').map((way) => cleanText(way, LIMIT.future)).filter(Boolean);
  const sets = q.getAll('marks').slice(0, 2).map((text, index) => ({
    marks: text.split('-').map((mark) => SIGN.exec(mark)).filter(Boolean)
      .map(([, pull, sting, reversibility]) => ({ pull, sting, reversibility, pullSet: true, stingSet: true })),
    on: q.getAll('on')[index],
  }));
  if (!decision || futures.length !== 3 || !sets.length || sets.some((set) => set.marks.length !== 3)) return null;
  const [first, second] = sets;
  // one set: mark it yourself before you see it. two: here they are
  return normalizeState({ decision, futures, first, ...(second ? { ...second, step: 'map', here: false } : { step: 'cover' }) });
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

// from how hard it pulls today to how much it stings at ten years
function strand(mark, name, index, top, bottom) {
  const seed = seedForName(name, index);
  const [leftY, rightY] = [vertical(mark.pull, top, bottom), vertical(mark.sting, top, bottom)];
  return [leftY, leftY + waver(seed, 1), rightY + waver(seed, 2), rightY];
}
const bendsAt = (left, right) => [left, left + (right - left) * 0.42, right - (right - left) * 0.42, right];
const curve = (xs, ys) => `C ${r(xs[1])} ${r(ys[1])} ${r(xs[2])} ${r(ys[2])} ${r(xs[3])} ${r(ys[3])}`;

export function mapGeometry(input, width = 760, height = 360, side = width <= 420 ? 96 : 124) {
  const state = normalizeState(input);
  const compact = width <= 420;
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
  const [a, b] = [clearWinner(entries, 'pull'), clearWinner(entries, 'sting')];
  if (!a || !b || a.index === b.index) return null;
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i += 1) {
    const t = (low + high) / 2;
    if (along(t, a.entry.ys) < along(t, b.entry.ys)) low = t;
    else high = t;
  }
  return { x: along(low, xs), y: along(low, a.entry.ys), between: [a.index, b.index] };
}

// the whole name, on two lines if it needs them: three branches that begin the
// same way have to stay three branches
export function labelLines(name, limit) {
  const lines = [''];
  cleanText(name, 80).split(' ').forEach((word) => {
    const line = lines[lines.length - 1];
    if (line && line.length + 1 + word.length > limit) lines.push(word);
    else lines[lines.length - 1] = line ? `${line} ${word}` : word;
    while (lines[lines.length - 1].length > limit) {
      const long = lines.pop();
      lines.push(long.slice(0, limit), long.slice(limit));
    }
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

const pen = (reversibility) => (reversibility === 'ink' ? 2.5 : 1.5);

function mapFigure(input, { width = 760, height = 360, side, limit = 14, size = 12 } = {}) {
  const map = mapGeometry(input, width, height, side);
  const step = size + 3;
  const x = map.rightX + (width <= 420 ? 10 : 18);
  const labels = apart(map.entries.map((entry) => {
    const lines = labelLines(entry.name, limit);
    return { index: entry.index, lines, kind: entry.reversibility, y: entry.rightY, tall: (lines.length + 1) * step };
  }), map.top - 11, map.bottom + 11);
  return {
    width,
    height,
    parts: [
      ...[[map.leftX, 'pulls today', 'hard', 'barely'], [map.rightX, 'stings at ten years', 'a scar', 'a shrug']].flatMap(([at, what, most, least]) => [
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
function bothFigure(input, { width = 760, columns = 3, tall = 222 } = {}) {
  const state = normalizeState(input);
  const gutter = 30;
  const across = (width - gutter * (columns - 1)) / columns;
  const parts = state.futures.flatMap((_, index) => {
    const name = nameOf(state, index);
    const left = columns === 1 ? 1 : index * (across + gutter) + 1;
    const from = columns === 1 ? index * tall : 0;
    const right = left + across - 54;
    const [top, bottom] = [from + 50, from + tall - 18];
    const xs = bendsAt(left, right);
    const sets = [state.first.marks[index], state.marks[index]].map((mark, n) => ({ mark, n, ys: strand(mark, name + n, index, top, bottom), ...[{ stroke: COLORS.ink, word: 'first' }, { stroke: COLORS.rust, word: 'second' }][n] }));
    const [a, b] = sets;
    const back = (values) => [...values].reverse();
    const [one, two] = [a.mark.reversibility, b.mark.reversibility];
    return [
      { lines: [name], x: left, y: from + 15, size: 17, face: SERIF, color: COLORS.ink, class: 'both-name' },
      { lines: [one === two ? `${one} in both` : `first in ${one}, second in ${two}`], x: left, y: from + 32, size: 11, color: one === two ? COLORS.faint : COLORS.rust },
      { d: `M ${r(xs[0])} ${r(a.ys[0])} ${curve(xs, a.ys)} L ${r(xs[3])} ${r(b.ys[3])} ${curve(back(xs), back(b.ys))} Z`, fill: COLORS.between, class: 'both-gap' },
      ...[left, right].map((at) => ({ d: `M ${r(at)} ${top - 6} V ${bottom + 6}`, stroke: COLORS.strongHairline, pen: 1 })),
      ...sets.map((set) => ({ d: `M ${r(xs[0])} ${r(set.ys[0])} ${curve(xs, set.ys)}`, stroke: set.stroke, pen: pen(set.mark.reversibility), class: 'map-branch', branch: index })),
      ...apart(sets.map((set) => ({ ...set, index: set.n, y: set.ys[3], tall: 9 })), top - 6, bottom + 12).map((set) => ({ lines: [set.word], x: right + 8, y: set.y + 4, size: 11, color: set.stroke })),
      ...(columns === 3 || index === 2 ? [
        { lines: ['pull', 'today'], x: left, y: bottom + 22, step: 14, size: 11, color: COLORS.faint },
        { lines: ['sting at', 'ten years'], x: right, y: bottom + 22, step: 14, anchor: 'end', size: 11, color: COLORS.faint },
      ] : []),
    ];
  });
  return { width, height: (columns === 1 ? tall * 3 : tall) + 24, parts };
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
      const span = makeSvgElement('tspan', { x: r(part.x), y: r(part.y + i * (part.step ?? 0)) });
      // read out as one name
      span.textContent = i < part.lines.length - 1 ? `${line} ` : line;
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
  ? 'one question neither set can hold: who lives with the answer on an ordinary tuesday?'
  : 'one question the map cannot hold: which of these doors is closing on its own, whether or not you choose?');

export function dayWords(day, now = new Date()) {
  if (!day) return 'another day';
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(year === now.getFullYear() ? {} : { year: 'numeric' }) }).toLowerCase().replaceAll(' ', '\u00a0');
}
const today = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const setsLine = (state) => `first marks, ${dayWords(state.first.on)}. second marks, ${dayWords(state.on)}.`;

/* ── the picture ────────────────────────────────────────────────────────── */

function wrap(ctx, text, maxWidth) {
  const lines = [''];
  String(text).split(/\s+/).filter(Boolean).forEach((word) => {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (ctx.measureText(longer).width > maxWidth && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = longer;
  });
  return lines;
}

export function drawExportCanvas(canvas, input, now = new Date()) {
  const state = normalizeState(input);
  const ctx = canvas.getContext('2d');
  const [left, wide, rule] = [88, 904, 1168];
  canvas.width = 1080;
  canvas.height = 1350;
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const write = (text, y, font, step, color = COLORS.ink) => {
    ctx.font = font;
    ctx.fillStyle = color;
    wrap(ctx, text, wide).forEach((line, i) => ctx.fillText(line, left, y + i * step));
  };
  const tall = (text, font, step) => { ctx.font = font; return wrap(ctx, text, wide).length * step; };
  const [title, body, small] = [`44px ${SERIF}`, `29px ${SERIF}`, `22px ${MONO}`];

  write('fork', 112, `48px ${SERIF}`, 0);
  write('adrianlumley.co/lab/fork', 154, small, 0, COLORS.graphite);
  write(state.decision, 244, title, 54);
  let y = 244 + tall(state.decision, title, 54);
  if (state.first) { write(setsLine(state), y - 8, small, 0, COLORS.graphite); y += 30; }

  // the figure takes what the words leave
  const said = readings(state);
  const words = said.reduce((sum, text) => sum + tall(text, body, 38) + 14, 0);
  // there is room beside the map here, so each name fits on one line
  const figure = state.first ? bothFigure(state, { width: 460, columns: 1, tall: 130 }) : mapFigure(state, { height: 460, side: 184, limit: LIMIT.future, size: 14 });
  const room = rule - 30 - words - y;
  const scale = Math.min(wide / figure.width, room / figure.height);
  paintCanvas(ctx, figure, left + (wide - figure.width * scale) / 2, y, scale);
  y += figure.height * scale + 52;
  said.forEach((text) => { write(text, y, body, 38); y += tall(text, body, 38) + 14; });

  ctx.fillStyle = COLORS.strongHairline;
  ctx.fillRect(left, rule, wide, 1);
  write(questionFor(state), rule + 48, `italic 27px ${SERIF}`, 36);
  write(now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }).toLowerCase(), 1308, small, 0, COLORS.graphite);
}

export function saveMapPng(input) {
  const canvas = document.createElement('canvas');
  drawExportCanvas(canvas, input);
  canvas.toBlob(async (blob) => {
    const file = new File([blob], 'fork-map.png', { type: 'image/png' });
    // on a phone the share sheet is how a picture gets into the photos
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (error) { if (error.name === 'AbortError') return; }
    }
    const link = Object.assign(document.createElement('a'), { download: file.name, href: URL.createObjectURL(blob) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }, 'image/png');
}

/* ── the page ───────────────────────────────────────────────────────────── */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key in node && typeof value !== 'string') node[key] = value;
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

const sliderValueText = (value, low, high) => `about ${Math.round(clampInt(value) / 10)} of 10, from ${low} to ${high}`;
const complete = (mark) => Boolean(mark.pullSet && mark.stingSet && mark.reversibility);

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
  let confirmStart = false;

  const sent = readLink(location.hash);
  let state = sent ?? restore();
  // a link is read once. after that the tab holds it, and the words are out of
  // the address bar
  if (sent) persist();
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  addEventListener('hashchange', () => { if (readLink(location.hash)) location.reload(); });

  function restore() {
    try {
      return normalizeState(JSON.parse(sessionStorage.getItem(STORAGE_KEY)) ?? {});
    } catch {
      return normalizeState();
    }
  }
  function persist() {
    try {
      if (state.step === 'cover' && !state.first) sessionStorage.removeItem(STORAGE_KEY);
      else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch { /* a private window may say no. the map still draws */ }
  }
  // while somebody types or marks: keep it, and leave the screen alone
  function note(patch) {
    state = normalizeState({ ...state, ...patch });
    persist();
  }
  function go(step, patch = {}) {
    note({ ...patch, step });
    render();
  }

  const screens = { cover: () => (state.first ? renderInvitation() : renderCover()), decision: renderDecision, futures: renderFutures, map: renderMap };
  const spoken = { cover: 'fork cover', decision: 'decision', futures: 'three futures', map: 'map' };

  function render() {
    const rate = state.step.startsWith('rate') ? Number(state.step.slice(4)) : -1;
    confirmStart = false;
    root.dataset.step = state.step;
    els.body.replaceChildren();
    els.startOver.hidden = state.step === 'cover';
    els.startOver.textContent = 'start over';
    els.title.removeAttribute('tabindex');
    els.live.textContent = rate < 0 ? spoken[state.step] : `future ${rate + 1} of 3`;
    if (rate < 0) screens[state.step]();
    else renderRate(rate);
    scrollTo(0, 0);
  }

  // one line that becomes three: what this is, before a word of it is read
  function emblem() {
    const svg = makeSvgElement('svg', { class: 'emblem', 'aria-hidden': 'true' });
    const map = mapGeometry({ futures: ['stay put', 'take the offer', 'start over'], marks: [{ pull: 52, sting: 8 }, { pull: 96, sting: 40 }, { pull: 14, sting: 98 }] }, 420, 250, 20);
    paintSvg(svg, { width: 420, height: 250, parts: [
      { d: map.trunk, stroke: COLORS.ink, pen: 3, class: 'map-trunk' },
      ...map.entries.map(({ path, index }) => ({ d: path, stroke: index === 1 ? COLORS.ink : COLORS.graphite, pen: index === 1 ? 3 : 1.7, class: 'map-branch' })),
      { d: cross(map.crossing, 8), stroke: COLORS.rust, pen: 2.4, class: 'crossing-mark' },
    ] });
    return svg;
  }

  function renderCover() {
    els.title.textContent = 'fork';
    els.body.append(
      paragraph('one decision, three futures, and a map of what each would cost you.'),
      paragraph('no account, no ai, nothing leaves this page. the map is gone when you close the tab, unless you save it.'),
      paragraph('takes about three minutes.', 'copy small'),
      button('draw the fork', () => go('decision')),
      emblem(),
    );
  }

  // somebody sent this fork, or the same person did a month ago
  function renderInvitation() {
    els.title.textContent = state.decision;
    els.body.append(
      paragraph(`someone is standing at this fork. it could go three ways: ${tagged(state.futures[0])}, ${tagged(state.futures[1])}, or ${tagged(state.futures[2])}.`),
      paragraph(`they marked each one on ${dayWords(state.first.on)}. maybe that was you. mark them yourself before you look, and then both maps are drawn together.`),
      paragraph('takes about two minutes. nothing leaves this page.', 'copy small'),
      button('mark the three', () => go('rate0')),
    );
    els.title.setAttribute('tabindex', '-1');
  }

  function form(onSubmit, ...children) {
    const node = el('form', { class: 'stack', 'aria-labelledby': 'screen-title', noValidate: true }, ...children);
    node.addEventListener('submit', (event) => { event.preventDefault(); onSubmit(); });
    return node;
  }
  function steps(nextText, back) {
    return el('div', { class: 'actions' }, button(nextText), button('back', () => go(back), 'plain'));
  }
  function line(props, hint, onInput) {
    const input = el('input', { type: 'text', autocomplete: 'off', required: true, enterkeyhint: 'next', 'aria-describedby': hint.id, ...props });
    input.addEventListener('input', () => onInput(input.value));
    return input;
  }

  function renderDecision() {
    els.title.textContent = 'what are you deciding?';
    const hint = el('p', { class: 'hint', id: 'decision-hint', hidden: Boolean(state.decision) }, 'give it a name, even a rough one.');
    const input = line({ name: 'decision', maxLength: LIMIT.decision, value: state.decision, 'aria-labelledby': 'screen-title' }, hint, (decision) => {
      note({ decision });
      hint.hidden = Boolean(state.decision);
    });
    els.body.append(
      paragraph('leave the job, stay in the city, say it out loud.', 'copy small'),
      form(() => {
        if (state.decision) { go('futures'); return; }
        hint.hidden = false;
        input.focus();
      }, input, hint, steps('next', 'cover')),
    );
    // the question names the field here, so it need not name the form as well
    input.form.removeAttribute('aria-labelledby');
    input.focus({ preventScroll: true });
  }

  function renderFutures() {
    els.title.textContent = 'name three ways it could go.';
    const hint = el('p', { class: 'hint', id: 'futures-hint', hidden: true }, 'give each branch a name.');
    const inputs = ['stay put', 'take the offer', 'start over'].map((placeholder, index) => line({
      name: `future-${index}`, maxLength: LIMIT.future, placeholder, value: state.futures[index], 'aria-label': `${['first', 'second', 'third'][index]} way`,
    }, hint, (value) => note({ futures: state.futures.with(index, value) })));
    els.body.append(
      paragraph('a few words each. short enough to fit on a branch.', 'copy small'),
      form(() => {
        const empty = state.futures.indexOf('');
        if (empty < 0) { go('rate0'); return; }
        hint.hidden = false;
        inputs[empty].focus();
      }, ...inputs, hint, steps('next', 'decision')),
    );
    inputs[0].focus({ preventScroll: true });
  }

  function renderRate(index) {
    els.title.textContent = nameOf(state, index);
    const hint = el('p', { class: 'hint', id: `rate-hint-${index}`, hidden: complete(state.marks[index]) }, 'mark both lines and choose pencil or ink.');
    const mark = (patch) => {
      note({ marks: state.marks.with(index, { ...state.marks[index], ...patch }) });
      hint.hidden = complete(state.marks[index]);
    };
    const now = state.marks[index];
    const node = form(() => {
      if (!complete(state.marks[index])) {
        hint.hidden = false;
        node.querySelector('[data-set="false"], [type="radio"]').focus();
        return;
      }
      if (index < 2) go(`rate${index + 1}`);
      else go('map', { on: today(), here: true });
    },
    slider('how hard does it pull, today?', 'barely', 'hard', now.pull, now.pullSet, hint, (pull) => mark({ pull, pullSet: true })),
    slider('ten years from now, you chose something else. how much does losing this one sting?', 'a shrug', 'a scar', now.sting, now.stingSet, hint, (sting) => mark({ sting, stingSet: true })),
    el('fieldset', { class: 'choice-group', 'aria-describedby': hint.id },
      el('legend', {}, 'if you take it and it goes wrong, can you walk it back?'),
      ...[['pencil', 'pencil. i could walk it back.'], ['ink', 'ink. it writes over the rest.']].map(([value, words]) => {
        const input = el('input', { type: 'radio', name: `reversibility-${index}`, value, checked: now.reversibility === value });
        input.addEventListener('change', () => mark({ reversibility: value }));
        return el('label', { class: 'choice' }, input, el('span', {}, words));
      })),
    hint,
    steps(index === 2 ? 'draw the map' : 'next', index ? `rate${index - 1}` : state.first ? 'cover' : 'futures'));
    els.body.append(paragraph(['first of three.', 'second of three.', 'last of three.'][index], 'copy small'), node);
    node.querySelector('input').focus({ preventScroll: true });
  }

  let sliders = 0;
  function slider(question, low, high, value, isSet, hint, onMark) {
    sliders += 1;
    const input = el('input', { type: 'range', id: `slider-${sliders}`, min: '0', max: '100', step: '1', 'aria-describedby': hint.id, 'aria-valuetext': sliderValueText(value, low, high), 'data-set': String(isSet) });
    input.value = String(value);
    const mark = () => {
      input.dataset.set = 'true';
      input.setAttribute('aria-valuetext', sliderValueText(input.value, low, high));
      onMark(clampInt(input.value));
    };
    input.addEventListener('input', mark);
    // leaving it in the middle on purpose is a mark too
    input.addEventListener('pointerup', mark);
    input.addEventListener('keyup', (event) => { if (event.key === ' ') mark(); });
    return el('div', { class: 'slider-group' },
      el('label', { for: input.id }, question),
      el('div', { class: 'range-row' }, el('span', {}, low), input, el('span', {}, high)));
  }

  function renderMap() {
    const both = Boolean(state.first);
    els.title.textContent = state.decision || 'fork';
    const svg = makeSvgElement('svg', { class: 'fork-map', role: 'img', 'aria-label': `fork map for ${state.decision || 'one decision'}${both ? ', two sets of marks' : ''}` });
    const paint = () => {
      const small = narrow.matches;
      paintSvg(svg, both ? bothFigure(state, small ? { width: 320, columns: 1, tall: 132 } : {}) : mapFigure(state, small ? { width: 320, height: 420, limit: 12 } : {}));
      svg.classList.toggle('is-narrow', small);
    };
    paint();
    // drawn once. turned, resized or sent to a printer, it is simply there
    narrow.onchange = () => { svg.classList.add('is-still'); paint(); };

    const inWords = (mark) => `${pullQuality(mark.pull)}, ${stingQuality(mark.sting)}, ${mark.reversibility}`;
    const list = el('ul', { class: 'sr-only' }, ...state.futures.map((_, i) => el('li', {}, both
      ? `${nameOf(state, i)}. first marks: ${inWords(state.first.marks[i])}. second marks: ${inWords(state.marks[i])}.`
      : `${nameOf(state, i)}, ${inWords(state.marks[i])}.`)));
    const key = both ? setsLine(state) : mapGeometry(state).crossing
      ? 'ink does not erase. pencil can. the cross is where today and ten years part ways.'
      : 'ink does not erase. pencil can.';

    els.body.append(...(both ? [paragraph(key, 'legend'), svg, list] : [svg, list, paragraph(key, 'legend')]),
      el('div', { class: 'observations' }, ...readings(state, tagged).map((text) => paragraph(text, 'observation'))),
      paragraph(questionFor(state), 'margin-question'),
      el('div', { class: 'actions' },
        button('save the map', () => saveMapPng(state)),
        state.here ? button('change my marks', () => go('rate0'), 'secondary') : button('draw a fork of your own', startOver, 'secondary')),
      sendSection(both));
    els.title.setAttribute('tabindex', '-1');
    els.title.focus({ preventScroll: true });
  }

  // the link is the only way out of this page, so it says what it carries
  function sendSection(both) {
    const said = el('p', { class: 'hint', role: 'status' });
    const field = el('input', { class: 'link-field', type: 'text', readOnly: true, hidden: true, 'aria-label': 'the link' });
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
    return el('section', { class: 'send', 'aria-labelledby': 'send-title' },
      el('h2', { id: 'send-title' }, both ? 'send both back' : 'get a second set of marks'),
      paragraph(both
        ? 'the link opens this page, with both sets on it.'
        : 'send this fork to somebody who has to live with the answer too, or to yourself in a month. they mark the same three futures before they see yours.'),
      el('div', { class: 'actions' }, button('copy the link', copy, 'secondary'), said),
      field,
      paragraph('the link holds your words and the marks. whoever has it can read them. this site never sees them.', 'copy small'));
  }

  function startOver() {
    state = normalizeState();
    persist();
    render();
  }
  els.startOver.addEventListener('click', () => {
    if (confirmStart) { startOver(); return; }
    confirmStart = true;
    els.startOver.textContent = 'this erases everything. start over.';
    els.startOver.focus();
  });

  render();
}

if (typeof window !== 'undefined') initForkApp();
