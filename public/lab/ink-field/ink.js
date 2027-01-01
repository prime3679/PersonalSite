// ink field: a drawing is a seed, four settings, and where somebody poured.
// Everything on the paper follows from those, tick by tick, so a drawing can be
// run again: on a phone that was turned, at the size of a print, or on somebody
// else's screen. A pour has so much ink in it. It runs, thins, and dries.

// every sheet has the same area in its own units, whatever the screen, so that
// a pour is as large on a phone as on a wall
const AREA = 1_000_000;
export const LIMIT = 1000; // places the brush can be, all strokes together
export const REACH = 18; // how far it goes from one place to the next
export const SETTINGS = { turbulence: 45, drift: 35, ink: 50, embers: 20 };

const PAPER = [239, 229, 209];
const INK = [27, 23, 18];
const CLAY = [189, 90, 52];
const TAU = Math.PI * 2;

/* ── chance, always the same for the same seed ──────────────────────────── */

function random(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mix = (...parts) => parts.reduce((h, n) => Math.imul(h ^ n, 0x9e3779b1) ^ (h >>> 15), 0x811c9dc5) >>> 0;

/* ── the current: eddies of three sizes that wander, and a way it all leans.
   it is the curl of smooth noise, so water neither piles up nor runs out ── */

const EDDIES = [{ size: 430, pace: 0.10 }, { size: 185, pace: 0.16 }, { size: 74, pace: 0.24 }];

export function current(seed, { turbulence, drift }) {
  const next = random(mix(seed, 1));
  const order = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i -= 1) { const j = Math.floor(next() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const gx = Float64Array.from({ length: 256 }, (_, i) => Math.cos((i / 256) * TAU));
  const gy = Float64Array.from({ length: 256 }, (_, i) => Math.sin((i / 256) * TAU));
  const rough = turbulence / 100;
  const eddies = EDDIES.map(({ size, pace }, i) => {
    const way = next() * TAU;
    const [x, y, turn] = [next() * 1000, next() * 1000, next() * TAU];
    return { size, x: x * 50, y: y * 50, dx: Math.cos(way) * pace, dy: Math.sin(way) * pace, c: Math.cos(turn), s: Math.sin(turn), strength: [0.55 + 1.1 * rough, 1.5 * rough, 1.35 * rough * rough][i] };
  });
  // it leans down the page, to one side or the other
  const lean = Math.PI / 2 + (next() - 0.5) * 2.1;
  const pull = (drift / 100) * 1.25;
  const [leanX, leanY] = [Math.cos(lean) * pull, Math.sin(lean) * pull];

  return (x, y, t, out) => {
    let [vx, vy] = [leanX, leanY];
    for (const e of eddies) {
      if (!e.strength) continue;
      const { c, s } = e;
      const px = (x * c - y * s + e.x + e.dx * t) / e.size;
      const py = (x * s + y * c + e.y + e.dy * t) / e.size;
      const ix = Math.floor(px), iy = Math.floor(py);
      const fx = px - ix, fy = py - iy;
      const at = (i, j) => order[(order[(ix + i) & 255] + iy + j) & 255];
      const a = at(0, 0), b = at(1, 0), d = at(0, 1), f = at(1, 1);
      const va = gx[a] * fx + gy[a] * fy, vb = gx[b] * (fx - 1) + gy[b] * fy;
      const vd = gx[d] * fx + gy[d] * (fy - 1), vf = gx[f] * (fx - 1) + gy[f] * (fy - 1);
      const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const du = 30 * fx * fx * (fx - 1) * (fx - 1), dv = 30 * fy * fy * (fy - 1) * (fy - 1);
      const k = va - vb - vd + vf;
      const nx = gx[a] + u * (gx[b] - gx[a]) + v * (gx[d] - gx[a]) + u * v * (gx[a] - gx[b] - gx[d] + gx[f]) + du * (vb - va + v * k);
      const ny = gy[a] + u * (gy[b] - gy[a]) + v * (gy[d] - gy[a]) + u * v * (gy[a] - gy[b] - gy[d] + gy[f]) + dv * (vd - va + u * k);
      // the curl, turned back to the sheet
      vx += e.strength * (ny * c - nx * s);
      vy += e.strength * (-ny * s - nx * c);
    }
    out[0] = vx;
    out[1] = vy;
  };
}

/* ── a drawing ──────────────────────────────────────────────────────────── */

const whole = (value, low, high, other) => {
  const n = Math.round(Number(value));
  return value !== '' && value !== null && Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : other;
};
export const newSeed = () => 1000 + Math.floor(Math.random() * 9000);

// a stroke is the tick it began, then the places the brush was: [x, y, ticks it
// stayed], with 0, 0 in the middle of the sheet. one place alone is a drop.
// `wide` and `tall` are the sheet, in the same units
export function normalizeDrawing(input = {}) {
  let left = LIMIT;
  const strokes = (Array.isArray(input.strokes) ? input.strokes : []).map((stroke) => {
    const [t, ...places] = Array.isArray(stroke) ? stroke : [];
    const kept = places.filter((place) => Array.isArray(place) && place.length === 3 && place.every(Number.isFinite)).slice(0, left)
      .map(([x, y, stay]) => [whole(x, -4000, 4000), whole(y, -4000, 4000), whole(stay, 0, LONGEST)]);
    left -= kept.length;
    return Number.isFinite(t) && kept.length ? [whole(t, 0, 500_000), ...kept] : null;
  }).filter(Boolean);
  return {
    seed: whole(input.seed, 0, 9999, 1000),
    wide: whole(input.wide, 300, 6000, 1000),
    tall: whole(input.tall, 300, 6000, 1000),
    ...Object.fromEntries(Object.entries(SETTINGS).map(([key, usual]) => [key, whole(input[key], 0, 100, usual)])),
    strokes,
  };
}
// there is often more paper on a screen than the sheet, and a turned phone has other
// paper. whoever paints past the edge brings that paper along, and what is around the
// brush, on that side and no other. how far it all goes from 0, 0: left, up, right, down.
// a print has paper around every stroke, also around one on the edge, and holds all of a pool.
// most of all at the foot, because the water runs down the page and takes the grey with it
const AROUND = 90;
export function extent({ wide, tall, drift = SETTINGS.drift, strokes }, print = false) {
  const sheet = [wide / 2, tall / 2, wide / 2, tall / 2];
  const far = [...sheet];
  for (const [, ...list] of strokes) {
    for (const [x, y, stay] of list) {
      const least = [0, 0, 0, drift].map((more) => (print ? Math.round(60 + 3.8 * spread(stay) + more) : 0));
      [-x, -y, x, y].forEach((out, i) => { far[i] = Math.max(far[i], out + Math.max(least[i], Math.min(AROUND, 2 * (out - sheet[i])))); });
    }
  }
  return far;
}
// how wide a drop is that was fed for so long
const spread = (held) => 10 + 3.2 * Math.sqrt(held);
// where that goes on a screen: between the words at the top and the tools, and as large
// as it can. on a screen of the shape that the sheet was made for, everything stays where
// it was painted, also what is under the tools, and a drawing that is opened again there
// has not moved. `scale` is pixels to a unit, and `middle` is where 0, 0 is
export function lay(drawing, { across, down, top, high }) {
  const { wide, tall, strokes } = drawing;
  const own = { scale: Math.min(across / wide, high / tall), middle: [across / 2, top + high / 2] };
  // the brush can go a little past the edge of the screen
  const seen = (place) => [across, down].every((far, i) => Math.abs((far / 2 - own.middle[i]) / own.scale - place[i]) < far / 2 / own.scale + 40);
  if (Math.abs((across * tall) / (high * wide) - 1) < 0.005 && strokes.every(([, ...list]) => list.every(seen))) return own;

  const [left, up, right, below] = extent(drawing);
  const scale = Math.min(across / (left + right), high / (up + below));
  return {
    scale,
    middle: [
      Math.min(across - right * scale, Math.max(left * scale, across / 2)),
      Math.min(top + high - below * scale, Math.max(top + up * scale, top + high / 2)),
    ],
  };
}
export const places = ({ strokes }) => strokes.reduce((sum, stroke) => sum + stroke.length - 1, 0);
export function sheetFor(width, height) {
  const wide = Math.sqrt((AREA * width) / height);
  return { wide: Math.round(wide), tall: Math.round(AREA / wide) };
}

// what is on a new sheet: one gesture of the brush, a circle not quite closed or
// a long turn across the paper, a drop or two beside it, and the rest left alone
export function compose(seed, { wide: width, tall: height }) {
  const next = random(mix(seed, 2));
  const ring = next() < 0.6;
  const way = next() < 0.5 ? -1 : 1;
  const side = Math.min(width, height);
  const size = side * (0.27 + next() * 0.06);
  const [midX, midY] = [(next() - 0.5) * (width - side) * 0.3, -height * (0.03 + next() * 0.04)];
  const [from, turn, lump] = [Math.PI * (0.6 + next() * 0.5), TAU * (0.84 + next() * 0.09), next() * TAU];
  const [rise, lean, bend] = [height * (0.1 + next() * 0.09), height * (next() - 0.5) * 0.34, 3.4 + next() * 3.2];
  const at = (u) => {
    if (ring) {
      const a = from + turn * u;
      const r = size * (1 + 0.07 * Math.sin(a + lump) + 0.035 * Math.sin(2 * a + lump * 2) + 0.014 * Math.sin(5 * a + lump) - 0.09 * u);
      return [midX + way * Math.cos(a) * r, midY + Math.sin(a) * r];
    }
    return [midX + way * (u - 0.5) * width * 0.66, midY + Math.sin(u * bend + lump) * rise + (u - 0.5) * lean];
  };
  const steps = ring ? 48 : 40;
  // it starts slow and wet, and leaves the paper fast and nearly dry
  const stroke = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    return [...at(u), i ? Math.max(0, 2.6 - 2.6 * u ** 0.6 + 0.8 * Math.sin(u * 9 + lump)) : 5];
  });
  const t = stroke.reduce((sum, [, , stay]) => sum + Math.round(stay) + 1, 0);
  const drops = Array.from({ length: 1 + Math.floor(next() * 2) }, (_, i) => {
    const a = from + turn * (0.97 + next() * 0.1) + (next() - 0.5) * 0.9;
    const r = size * (1.35 + next() * 0.5);
    const within = (n, far) => Math.min(far, Math.max(-far, n));
    return [t + 20 + i * 34, [within(midX + way * Math.cos(a) * r, width / 2 - 80), within(midY + Math.sin(a) * r, height / 2 - 80), 4 + next() * 6]];
  });
  return normalizeDrawing({ seed, wide: width, tall: height, strokes: [[0, ...stroke], ...drops] });
}

/* ── whoever holds the brush ─────────────────────────────────────────────── */

const LONGEST = 900; // ticks in one place, and then the brush comes up by itself

// writes a stroke down while it is made. how long the brush stays in a place is as
// much a part of the drawing as the place, so this runs on the drawing's own clock:
// the ink can follow along, or be painted again from what was written, and is the same
export class Hand {
  fresh = true;

  constructor(drawing, now, x, y) {
    this.drawing = drawing;
    this.x = this.toX = x;
    this.y = this.toY = y;
    this.stroke = [now, [Math.round(x), Math.round(y), 0]];
    drawing.strokes.push(this.stroke);
  }

  // one tick. the brush follows a little behind the hand. false when it has to come up
  tick() {
    if (this.fresh) { this.fresh = false; return true; }
    this.x += (this.toX - this.x) * 0.45;
    this.y += (this.toY - this.y) * 0.45;
    const place = this.stroke.at(-1);
    if (Math.hypot(this.x - place[0], this.y - place[1]) >= REACH) {
      if (places(this.drawing) >= LIMIT) return false;
      this.stroke.push([Math.round(this.x), Math.round(this.y), 0]);
    } else place[2] += 1;
    return place[2] < LONGEST;
  }

  // off the paper, where the hand is and not where the brush had got to
  lift() {
    const { drawing, stroke, toX, toY } = this;
    const [x, y] = stroke.at(-1);
    const far = Math.hypot(toX - x, toY - y);
    if (places(drawing) < LIMIT && (far >= REACH || (stroke.length > 2 && far > 4))) stroke.push([Math.round(toX), Math.round(toY), 0]);
  }
}

/* ── a link that holds a drawing ────────────────────────────────────────── */

// a brush mostly goes on the way it was going, so what is written is how each step
// differs from the one before. five bits to a letter, and a sixth that says the number
// goes on. the last letter is always a plain one: some apps leave a dash off a link
const LETTERS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
const write = (numbers) => numbers.map((n) => {
  let [text, left] = ['', n < 0 ? -2 * n - 1 : 2 * n];
  for (; left > 31; left = Math.floor(left / 32)) text += LETTERS[32 + (left % 32)];
  return text + LETTERS[left];
}).join('');
function* read(text) {
  let [n, times] = [0, 1];
  for (const letter of text) {
    const digit = LETTERS.indexOf(letter);
    if (digit < 0 || times > 2 ** 30) return;
    n += (digit % 32) * times;
    times *= 32;
    if (digit > 31) continue;
    yield n % 2 ? -(n + 1) / 2 : n / 2;
    [n, times] = [0, 1];
  }
}

export function inkLink(input) {
  const { strokes, ...rest } = normalizeDrawing(input);
  let was = 0;
  const numbers = strokes.flatMap(([t, ...list]) => {
    let [x, y, dx, dy] = [0, 0, 0, 0];
    const since = t - was;
    was = t;
    return [since, list.length, ...list.flatMap(([toX, toY, stay], i) => {
      const step = [toX - x - dx, toY - y - dy, stay];
      // the first place is not a step
      [dx, dy, x, y] = i ? [toX - x, toY - y, toX, toY] : [0, 0, toX, toY];
      return step;
    })];
  });
  return `#${new URLSearchParams({ ...rest, strokes: write([strokes.length, ...numbers]) })}`;
}
// `cut` when the link says there was more in it than arrived
export function readInkLink(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, ''));
  if (!/^\d{1,4}$/.test(q.get('seed') ?? '') || !q.has('strokes')) return null;
  const numbers = read(q.get('strokes'));
  const next = () => numbers.next().value;
  const strokes = [];
  const many = next();
  let t = 0;
  let cut = !(many >= 0);
  for (let s = 0; s < Math.min(many, LIMIT) && !cut; s += 1) {
    t += next();
    const long = next();
    const stroke = [t];
    let [x, y, dx, dy] = [0, 0, 0, 0];
    for (let i = 0; i < Math.min(long, LIMIT) && !cut; i += 1) {
      const [toX, toY, stay] = [x + dx + next(), y + dy + next(), next()];
      if (stay === undefined) { cut = true; break; }
      stroke.push([toX, toY, stay]);
      [dx, dy, x, y] = i ? [toX - x, toY - y, toX, toY] : [0, 0, toX, toY];
    }
    cut ||= !(long > 0);
    strokes.push(stroke);
  }
  return { ...normalizeDrawing({ ...Object.fromEntries(q), strokes }), cut };
}

/* ── the paper: how much ink lies where, and what colour that makes ─────── */

const THIN = 0.85; // pixels. a finer line than this is this wide, and paler
const CELL = 5; // a wash is soft, so it is kept coarse: one cell is five units
export const TILE = 64;
const MARKS = 24; // strokes that can be taken off at once
const DEPTH = 8192;
const DEEPEST = 5;
// light goes through ink on its way to the paper and back: one layer makes the
// colour above, and more make it deeper, down to a warm black and never to grey
const BLACK = INK.map((c) => c * 0.62);
const INK_TAKES = PAPER.map((c, i) => Math.log((c - BLACK[i]) / (INK[i] - BLACK[i])));
const CLAY_TAKES = PAPER.map((c, i) => Math.log(c / CLAY[i]));
const pack = (r, g, b) => (0xff000000 | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
const INKS = Uint32Array.from({ length: DEPTH + 1 }, (_, i) => pack(...PAPER.map((c, k) => BLACK[k] + (c - BLACK[k]) * Math.exp(-INK_TAKES[k] * (i / DEPTH) * DEEPEST))));

export class Paper {
  // `scale` is pixels to a unit. the middle of the sheet is in the middle, or at
  // `middle`, in pixels
  constructor(width, height, scale, middle = [width / 2, height / 2]) {
    this.width = width;
    this.height = height;
    this.scale = scale;
    [this.midX, this.midY] = middle;
    this.ink = new Float32Array(width * height);
    this.clay = new Float32Array(width * height);
    this.cols = Math.ceil(width / scale / CELL) + 5;
    this.rows = Math.ceil(height / scale / CELL) + 5;
    this.wash = new Float32Array(this.cols * this.rows);
    this.across = Math.ceil(width / TILE);
    this.down = Math.ceil(height / TILE);
    // 1 is wet, and can be coloured when there is time. 2 is under the brush
    this.wet = new Uint8Array(this.across * this.down).fill(1);
    this.inked = new Uint8Array(this.wet.length);
    this.urgent = 1;
    this.next = 0;
    this.grain = grain(scale);
    this.marks = [];
    this.under = null; // what each square was at the last mark, if it changed since
  }

  touch(x0, y0, x1, y1, inked = 0) {
    const { wet, across, down, urgent, under } = this;
    const a = Math.max(0, x0 / TILE | 0), c = Math.min(across - 1, x1 / TILE | 0), d = Math.min(down - 1, y1 / TILE | 0);
    for (let y = Math.max(0, y0 / TILE | 0); y <= d; y += 1) {
      for (let x = a; x <= c; x += 1) {
        const i = y * across + x;
        if (wet[i] < urgent) wet[i] = urgent;
        if (under && under[i] === undefined) under[i] = this.copy(i);
        this.inked[i] |= inked;
      }
    }
  }

  // the corners of a square, and the paint on it: nothing where there never was any
  square(i) {
    const x = (i % this.across) * TILE, y = Math.floor(i / this.across) * TILE;
    return [x, y, Math.min(this.width, x + TILE), Math.min(this.height, y + TILE)];
  }
  copy(i) {
    const [x0, y0, x1, y1] = this.square(i);
    const wide = x1 - x0;
    return [this.ink, this.clay].map((layer, k) => {
      if (!(this.inked[i] & (1 << k))) return null;
      const kept = new Float32Array(wide * (y1 - y0));
      for (let y = y0, at = 0; y < y1; y += 1, at += wide) kept.set(layer.subarray(y * this.width + x0, y * this.width + x1), at);
      return kept;
    });
  }

  // from here on, a square is copied before it is painted over, so that a stroke can
  // be taken off again without painting all the others. `state` is whatever goes with it
  mark(state) {
    const { marks, wet } = this;
    const weight = () => marks.reduce((sum, { squares }) => sum + squares.reduce((n, kept) => n + kept.filter(Boolean).length, 0), 0);
    // as many as weigh twice what the paper does
    while (marks.length >= MARKS || weight() > wet.length * 4) marks.shift();
    this.under = new Array(wet.length);
    marks.push({ state, wash: this.wash.slice(), squares: this.under });
  }
  forget() { [this.marks, this.under] = [[], null]; }
  // the paper as it was at the last mark, and what went with that
  back() {
    const { state, wash, squares } = this.marks.pop();
    this.under = this.marks.at(-1)?.squares ?? null;
    this.wash.set(wash);
    squares.forEach((copies, i) => {
      const [x0, y0, x1, y1] = this.square(i);
      const wide = x1 - x0;
      [this.ink, this.clay].forEach((layer, k) => {
        const kept = copies[k];
        if (!kept && !(this.inked[i] & (1 << k))) return;
        for (let y = y0, at = 0; y < y1; y += 1, at += wide) {
          const from = y * this.width + x0;
          if (kept) layer.set(kept.subarray(at, at + wide), from);
          else layer.fill(0, from, from + wide);
        }
      });
      this.inked[i] = (copies[0] ? 1 : 0) | (copies[1] ? 2 : 0);
      this.wet[i] ||= 1;
    });
    return state;
  }

  // the wet squares, for as long as `time` lasts, but always those under the brush
  *squares(time = Infinity) {
    const { wet } = this;
    const until = performance.now() + time;
    const square = (i) => { wet[i] = 0; return this.square(i); };
    for (let i = 0; i < wet.length; i += 1) if (wet[i] === 2) yield square(i);
    for (let n = 0; n < wet.length; n += 1) {
      const i = (this.next + n) % wet.length;
      if (!wet[i]) continue;
      if (performance.now() > until) { this.next = i; return; }
      yield square(i);
    }
  }

  // how far apart dots are in a line, so that it is as dark at any size
  gap(r) { return Math.max(r, THIN / this.scale) * 0.58; }

  // a soft dot, `r` units across its radius
  dot(x, y, r, much, clay) {
    const { width, height, scale } = this;
    const px = x * scale + this.midX, py = y * scale + this.midY;
    const wide = Math.max(r * scale, THIN);
    const amount = much * (r * scale / wide);
    const x0 = Math.max(0, Math.ceil(px - wide)), x1 = Math.min(width - 1, Math.floor(px + wide));
    const y0 = Math.max(0, Math.ceil(py - wide)), y1 = Math.min(height - 1, Math.floor(py + wide));
    if (x0 > x1 || y0 > y1) return;
    this.touch(x0, y0, x1, y1, clay ? 2 : 1);
    const into = clay ? this.clay : this.ink;
    const soft = 1 / (wide * wide);
    for (let j = y0; j <= y1; j += 1) {
      const dy = (j - py) * (j - py);
      for (let i = x0, at = j * width + x0; i <= x1; i += 1, at += 1) {
        const k = 1 - ((i - px) * (i - px) + dy) * soft;
        if (k > 0) into[at] += amount * k * k;
      }
    }
  }

  // thinned ink, in the coarse layer
  pool(x, y, r, much) {
    const { scale, cols, rows, wash } = this;
    const cx = (x + this.midX / scale) / CELL + 1, cy = (y + this.midY / scale) / CELL + 1, wide = r / CELL;
    const x0 = Math.max(0, Math.ceil(cx - wide)), x1 = Math.min(cols - 1, Math.floor(cx + wide));
    const y0 = Math.max(0, Math.ceil(cy - wide)), y1 = Math.min(rows - 1, Math.floor(cy + wide));
    if (x0 > x1 || y0 > y1) return;
    for (let j = y0; j <= y1; j += 1) {
      for (let i = x0; i <= x1; i += 1) {
        const k = 1 - ((i - cx) ** 2 + (j - cy) ** 2) / (wide * wide);
        if (k > 0) wash[j * cols + i] += much * k * k;
      }
    }
    const unit = CELL * scale;
    this.touch((x0 - 3) * unit, (y0 - 3) * unit, (x1 + 2) * unit, (y1 + 2) * unit);
  }

  // colours one rectangle, as 32-bit rgba in `out`, `stride` pixels to a row
  develop(out, stride, x0, y0, x1, y1) {
    const { width, scale, cols, wash, ink, clay, grain: { side, tooth, bendX, bendY } } = this;
    const unit = 1 / (CELL * scale);
    let washed = 0;
    for (let j = Math.max(0, (y0 * unit | 0) - 1); j <= (y1 * unit | 0) + 3 && j < this.rows; j += 1) for (let i = Math.max(0, (x0 * unit | 0) - 1); i <= (x1 * unit | 0) + 3 && i < cols; i += 1) washed += wash[j * cols + i];
    for (let y = y0; y < y1; y += 1) {
      const row = (y % side) * side;
      for (let x = x0, at = y * width + x0, to = (y - y0) * stride; x < x1; x += 1, at += 1, to += 1) {
        const g = row + (x % side);
        const rough = tooth[g];
        let deep = ink[at] * (0.55 + 0.9 * rough) + rough * 0.02;
        if (washed) {
          // a wash creeps along the fibres of the paper
          const wx = x * unit + 1 + bendX[g], wy = y * unit + 1 + bendY[g];
          const ix = wx | 0, iy = wy | 0;
          const c = iy * cols + ix;
          const fx = wx - ix, fy = wy - iy;
          const top = wash[c] + (wash[c + 1] - wash[c]) * fx;
          const thin = top + (wash[c + cols] + (wash[c + cols + 1] - wash[c + cols]) * fx - top) * fy;
          deep += (thin < 0.25 ? RIM[(thin * 4096) | 0] : thin) * (0.72 + 0.56 * rough);
        }
        const i = deep < DEEPEST ? (deep * (DEPTH / DEEPEST)) | 0 : DEPTH;
        const red = clay[at];
        if (red < 0.002) { out[to] = INKS[i]; continue; }
        const under = INKS[i], much = -red * (0.6 + 0.8 * rough);
        out[to] = pack((under & 255) * Math.exp(much * CLAY_TAKES[0]), ((under >>> 8) & 255) * Math.exp(much * CLAY_TAKES[1]), ((under >>> 16) & 255) * Math.exp(much * CLAY_TAKES[2]));
      }
    }
  }
}

// where a wash stops it leaves a darker line, the way a puddle does
const RIM = Float32Array.from({ length: 1024 }, (_, i) => i / 4096 + 0.055 * Math.exp(-(((i / 4096 - 0.05) / 0.022) ** 2)));

// the tooth of the paper, and which way its fibres pull a wash. a tile, repeated
const grains = new Map();
function grain(scale) {
  const side = Math.round(300 * scale);
  if (grains.has(side)) return grains.get(side);
  const next = random(77);
  const lattice = (n) => { const v = Float32Array.from({ length: n * n }, next); return { n, v }; };
  const sample = ({ n, v }, x, y) => {
    const px = (x / side) * n, py = (y / side) * n;
    const ix = Math.floor(px), iy = Math.floor(py);
    let fx = px - ix, fy = py - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const [x0, x1, y0, y1] = [ix % n, (ix + 1) % n, (iy % n) * n, ((iy + 1) % n) * n];
    const a = v[y0 + x0], b = v[y0 + x1], c = v[y1 + x0], d = v[y1 + x1];
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  };
  const [fine, mid, wideX, wideY] = [lattice(188), lattice(74), lattice(34), lattice(34)];
  const made = { side, tooth: new Float32Array(side * side), bendX: new Float32Array(side * side), bendY: new Float32Array(side * side) };
  for (let y = 0, at = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1, at += 1) {
      const f = sample(fine, x, y), m = sample(mid, x, y);
      made.tooth[at] = Math.min(1, Math.max(0, (f * 0.6 + m * 0.4 - 0.5) * 1.5 + 0.5));
      made.bendX[at] = (sample(wideX, x, y) - 0.5) * 1.5 + (m - 0.5) * 0.9;
      made.bendY[at] = (sample(wideY, x, y) - 0.5) * 1.5 + (f - 0.5) * 0.7;
    }
  }
  if (grains.size > 2) grains.clear();
  grains.set(side, made);
  return made;
}

/* ── ink, running ───────────────────────────────────────────────────────── */

const HAIRS = 46;
// more than any hand can do, scribbling as fast as it goes until the bottle is
// empty. a link can ask for anything, and this is where it stops
export const MOST = { brushes: 8, threads: 16_000, pools: 2400 };

export class Ink {
  tick = 0;
  done = 0;
  threads = [];
  pools = [];
  brushes = [];
  v = [0, 0];

  // with `marks`, strokes can be taken off it again. a rough one has only `every` fourth
  // line of ink, say: the strokes are where they will be, in a fraction of the time
  constructor(drawing, paper, { marks = false, every = 1 } = {}) {
    this.drawing = drawing;
    this.paper = paper;
    this.marks = marks;
    this.every = every;
    this.spun = 0;
    this.flow = current(drawing.seed, drawing);
  }

  // as if there had been `n` strokes and no more. false when it has no mark for that,
  // and has to be painted again
  back(n) {
    if (this.brushes.length > n) {
      if (this.paper.marks.at(-1)?.state.done !== n) return false;
      Object.assign(this, this.paper.back());
      this.brushes.length = n;
    }
    this.drawing.strokes.length = n;
    return true;
  }

  // one sixtieth of a second. false when everything is dry and nothing is to come
  step() {
    const { strokes, seed, ink } = this.drawing;
    const much = 0.4 + (ink / 100) * 1.2;
    const begun = this.brushes.length;
    if (this.marks && this.done === begun && strokes[begun]?.[0] <= this.tick) {
      const copy = (list) => list.map((a) => ({ ...a }));
      this.paper.mark({ tick: this.tick, done: begun, spun: this.spun, threads: copy(this.threads), pools: copy(this.pools) });
    }
    let coming = false;
    let busy = 0;
    for (let s = this.done; s < strokes.length; s += 1) {
      const stroke = strokes[s];
      if (this.tick < stroke[0] || busy === MOST.brushes) { coming = true; continue; }
      const it = this.brushes[s] ??= brush(random(mix(seed, 3, s)), this.tick);
      if (it.p === stroke.length) continue;
      coming = true;
      busy += 1;
      this.paper.urgent = 2;
      const held = this.tick - it.since;
      if (held > stroke[it.p][2]) {
        // on to the next place, or off the paper
        it.p += 1;
        it.since = this.tick;
        if (it.p < stroke.length) this.sweep(it, stroke[it.p - 1], stroke[it.p], held, much);
        else if (it.p > 2) this.lift(it, stroke[it.p - 1], much);
      } else if (it.p === 1) this.press(it, stroke[1], held, much);
      else if (held > 12) this.press(it, stroke[it.p], held, much * 0.7);
      this.paper.urgent = 1;
    }
    while (this.done < strokes.length && this.brushes[this.done]?.p === strokes[this.done].length) this.done += 1;
    this.run();
    this.tick += 1;
    return coming || this.threads.length > 0 || this.pools.length > 0;
  }

  // held in one place: a drop that spreads for as long as it is fed, and never
  // as a perfect circle
  press(it, [x, y], held, much) {
    const { next, lumps } = it;
    const wide = spread(held);
    const around = (reach) => {
      const way = next() * TAU;
      const far = reach * (1 + 0.2 * Math.sin(2 * way + lumps[0]) + 0.16 * Math.sin(3 * way + lumps[1]) + 0.1 * Math.sin(7 * way + lumps[2]));
      return [x + Math.cos(way) * far, y + Math.sin(way) * far, way];
    };
    for (let i = held ? 2 : 16; i > 0; i -= 1) {
      const [px, py] = around(wide * next() ** 0.55);
      this.paper.dot(px, py, wide * (0.16 + next() * 0.4), 0.4 * much * (held ? 0.55 : 1), false);
    }
    for (let i = Math.round((held ? (held < 9 ? 7 : 1.4) : 12) * much + next() - 0.5); i > 0; i -= 1) {
      const [px, py, way] = around(wide * (0.5 + 2.6 * next() ** 0.8));
      const push = next() * 0.9;
      this.thread(next, px, py, Math.cos(way) * push, Math.sin(way) * push, 0.8);
    }
    for (let i = held ? (held < 9 ? 1 : next() < 0.3 ? 1 : 0) : 5; i > 0; i -= 1) {
      const [px, py] = around(wide * 1.7 * next());
      this.puddle(next, px, py, wide * (0.9 + next() * 1.1), much);
    }
  }

  // from one place to the next. the brush goes through the middle of every
  // stretch, and turns at the places, so a bend is round
  sweep(it, from, to, ticks, much) {
    it.at ??= from;
    it.speed = Math.min(1, Math.hypot(to[0] - from[0], to[1] - from[1]) / ticks / 15);
    this.along(it, from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], much);
  }

  along(it, [bx, by], [cx, cy], much) {
    const [ax, ay] = it.at;
    const steps = Math.max(1, Math.ceil((Math.hypot(bx - ax, by - ay) + Math.hypot(cx - bx, cy - by)) / 6));
    for (let i = 1; i <= steps; i += 1) {
      const u = i / steps, w = 1 - u;
      this.draw(it, w * w * ax + 2 * w * u * bx + u * u * cx, w * w * ay + 2 * w * u * by + u * u * cy, much);
    }
  }

  // the hairs of a brush side by side. slow is wide and wet. fast is narrow, and
  // lets the paper through between them
  draw(it, x1, y1, much) {
    const { next, hairs, speed, at: [x0, y0] } = it;
    const far = Math.hypot(x1 - x0, y1 - y0);
    if (!far) return;
    const [dx, dy] = [(x1 - x0) / far, (y1 - y0) / far];
    const first = it.gone === 0;
    if (first) Object.assign(it, { nx: -dy, ny: dx, wide: 50 - 24 * speed });
    const was = { wet: it.wet, gone: it.gone, wide: it.wide };
    // the hand changes its mind slowly, and the brush turns a little behind it
    const soon = (distance) => 1 - Math.exp(-far / distance);
    it.wide += (58 - 30 * speed - it.wide) * soon(55);
    it.wet += (Math.max(0.1, 1.15 - 0.6 * speed - it.gone / (1700 + 900 * much)) - it.wet) * soon(45);
    it.gone += far;
    const turn = soon(9);
    const [nx, ny] = [it.nx + (-dy - it.nx) * turn, it.ny + (dx - it.ny) * turn];
    const long = Math.hypot(nx, ny) || 1;
    Object.assign(it, { nx: nx / long, ny: ny / long, dx, dy, at: [x1, y1] });
    for (const hair of hairs) {
      if (first) {
        // a round brush meets the paper in a round head
        const back = Math.sqrt(1 - hair.off * hair.off) * was.wide * 0.42 + next() * 4;
        [hair.x, hair.y] = [x0 + it.nx * hair.off * was.wide * 0.5 - dx * back, y0 + it.ny * hair.off * was.wide * 0.5 - dy * back];
      }
      const [x, y] = [x1 + it.nx * hair.off * it.wide * 0.5, y1 + it.ny * hair.off * it.wide * 0.5];
      const [fromX, fromY] = [hair.x, hair.y];
      [hair.x, hair.y] = [x, y];
      const length = Math.hypot(x - fromX, y - fromY);
      const gap = this.paper.gap(hair.r);
      for (; hair.left < length; hair.left += gap) {
        const u = hair.left / length;
        this.touch(hair, fromX + (x - fromX) * u, fromY + (y - fromY) * u, 1, wetness(hair, was.wet + (it.wet - was.wet) * u, was.gone + far * u), much);
      }
      hair.left -= length;
    }
    for (let i = Math.round(far * 0.46 * much * (0.5 + 0.6 * it.wet) + next() - 0.5); i > 0; i -= 1) {
      const u = next(), off = (next() - 0.5) * it.wide * 1.1;
      this.thread(next, x0 + (x1 - x0) * u + it.nx * off, y0 + (y1 - y0) * u + it.ny * off, dx * next() * 1.6, dy * next() * 1.6, 0.9);
    }
    if (next() < far / 11) {
      const off = (next() - 0.5) * it.wide * 0.9;
      this.puddle(next, x1 + it.nx * off, y1 + it.ny * off, 9 + next() * 13, much * (0.2 + 0.45 * it.wet));
    }
  }

  // off the paper: a slow hand leaves a round end, and a quick one leaves a tail,
  // a hair at a time
  lift(it, last, much) {
    this.along(it, it.at, last, much);
    const { next, dx, dy, nx, ny, speed, wide } = it;
    for (const hair of it.hairs) {
      const length = Math.sqrt(1 - hair.off * hair.off) * wide * 0.4 * (1 - speed) + (4 + 84 * next() ** 1.6) * speed;
      const inward = -hair.off * wide * 0.1 * speed;
      for (let d = hair.left; d < length; d += this.paper.gap(hair.r)) {
        const u = d / length;
        this.touch(hair, hair.x + dx * d + nx * inward * u, hair.y + dy * d + ny * inward * u, 1 - 0.3 * u, wetness(hair, it.wet, it.gone + d), much * (1 - speed * u * u));
      }
    }
  }

  touch(hair, x, y, thin, has, much) {
    if (has > 0) this.paper.dot(x, y, hair.r * thin, Math.min(1, has * 3) * hair.much * Math.min(1.15, much), false);
  }

  // one line of ink, pushed one way until the current has it
  thread(next, x, y, vx, vy, much) {
    if (this.threads.length >= MOST.threads) return;
    const ember = next() < (this.drawing.embers / 100) * 0.07;
    const broad = !ember && next() < 0.14;
    const thread = {
      x, y, vx, vy,
      age: 0, life: 50 + 560 * next() ** 3, left: 0, ember,
      quick: 0.5 + next() * 0.9,
      r: ember ? 1.1 + next() * 1.1 : broad ? 2.4 + next() * 5 : 0.6 + next() * 0.7,
      much: this.every ** (ember ? 0.5 : 1) * much * (ember ? 0.5 + next() * 0.4 : broad ? 0.02 + next() * 0.035 : 0.09 + next() * 0.2),
    };
    this.spun += 1;
    if (this.spun % this.every === 0) this.threads.push(thread);
  }

  puddle(next, x, y, r, much) {
    if (this.pools.length >= MOST.pools) return;
    this.pools.push({ x, y, r, grows: r * (0.4 + next() * 1.2), age: 0, life: 50 + 170 * next() ** 1.6, quick: 0.35 + next() * 0.75, much: much * (0.0016 + next() * 0.0026) });
  }

  run() {
    const { paper, flow, tick, v, every } = this;
    this.threads = this.threads.filter((a) => {
      const spent = a.age / a.life;
      flow(a.x, a.y, tick, v);
      // it takes a moment to go with the current, and slows as it runs out
      const pace = a.quick * (1 - 0.55 * spent);
      a.vx += (v[0] * pace - a.vx) * 0.085;
      a.vy += (v[1] * pace - a.vy) * 0.085;
      const far = Math.sqrt(a.vx * a.vx + a.vy * a.vy) || 1e-9;
      const gap = paper.gap(a.r);
      const r = a.r * (1 - 0.45 * spent);
      const much = a.much * (1 - spent) ** 1.25 * 0.58;
      for (; a.left <= far; a.left += gap) paper.dot(a.x + (a.vx / far) * a.left, a.y + (a.vy / far) * a.left, r, much, a.ember);
      a.left -= far;
      a.x += a.vx;
      a.y += a.vy;
      a.age += 1;
      if (a.age < a.life) return true;
      // the last of it, where it stops
      if (a.ember) paper.dot(a.x, a.y, 2.2 + a.r, 0.8, true);
      return false;
    });
    this.pools = this.pools.filter((a) => {
      flow(a.x, a.y, tick, v);
      const spent = a.age / a.life;
      a.x += v[0] * a.quick * (1 - spent);
      a.y += v[1] * a.quick * (1 - spent);
      if (a.age % every === 0) paper.pool(a.x, a.y, a.r + a.grows * Math.sqrt(spent), a.much * (1 - spent) * every);
      a.age += 1;
      return a.age < a.life;
    });
  }
}

// each hair runs dry by itself, and now and then finds ink again
const wetness = (hair, wet, gone) => wet - hair.dry + 0.2 * Math.sin(gone / hair.wave + hair.at) + 0.14 * Math.sin(gone / (hair.wave * 0.37) + hair.at * 3);

const brush = (next, since) => ({
  next, since,
  p: 1, gone: 0, wet: 1.1, speed: 0,
  lumps: [next() * TAU, next() * TAU, next() * TAU],
  hairs: Array.from({ length: HAIRS }, (_, i) => ({
    off: ((i + next()) / HAIRS) * 2 - 1,
    // the outside of a brush runs dry first
    dry: next() * 0.62 + 0.24 * Math.abs((i / HAIRS) * 2 - 1),
    wave: 28 + next() * 90, at: next() * TAU,
    r: 0.9 + next() * 1, much: 0.3 + next() * 0.5, left: 0,
  })),
});
