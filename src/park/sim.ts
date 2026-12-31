// Six months of people crossing a lawn.
//
// After Helbing, Keltsch and Molnar's active walkers (Nature 388, 1997): people
// weigh the length of a route against how bad the ground is, walking wears the
// grass, and worn grass is easier to walk on. Nobody is told to take the
// diagonal. The trail is what is left when enough of them do.
import { PAVED, type Path, type Plan, type Rect, type Tree } from './layout';

export const WEEKS = 26;
/** how much people mind grass, from "not at all" to "keeps to the path" */
export const TEMPERS = [
  { mind: 0.03, share: 0.3 },
  { mind: 0.38, share: 0.42 },
  { mind: 1.3, share: 0.28 },
] as const;

const COARSE = 0.6; // route grid, metres
const FINE = 0.2; // wear grid, metres
const PER_WEEK = 150; // crossings simulated each week
const WEARING = 0.0012;
const REGROWTH = 0.03;
const FOLLOW = 1.25;

/** a week of wear on one spot: `fresh` is how much it was trodden, and it grows back a little */
export const wears = (w: number, fresh: number, wearing = WEARING) =>
  Math.max(0, w + (1 - w) * (1 - Math.exp(-wearing * fresh)) - REGROWTH * w * (1 - 0.7 * w));

/** one foot coming down, felt a little way round it */
export function press(tread: Float32Array, nx: number, ny: number, x: number, y: number) {
  const cx = x / FINE - 0.5;
  const cy = y / FINE - 0.5;
  const i0 = Math.round(cx);
  const j0 = Math.round(cy);
  for (let j = -2; j <= 2; j++) {
    for (let i = -2; i <= 2; i++) {
      const a = i0 + i;
      const b = j0 + j;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      tread[b * nx + a] = tread[b * nx + a]! + Math.exp(-((a - cx) ** 2 + (b - cy) ** 2) / 1.5);
    }
  }
}

export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** how far each point of a grid is from a path, up to `reach`: each segment only touches what is near it */
export function distance(path: Path, nx: number, ny: number, cell: number, reach: number, out: Float32Array = new Float32Array(nx * ny).fill(reach)) {
  for (let s = 1; s < path.length; s++) {
    const [ax, ay] = path[s - 1]!;
    const [bx, by] = path[s]!;
    const dx = bx - ax;
    const dy = by - ay;
    const l = dx * dx + dy * dy || 1e-9;
    const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + reach) / cell));
    const j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + reach) / cell));
    for (let j = Math.max(0, Math.floor((Math.min(ay, by) - reach) / cell)); j <= j1; j++) {
      for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - reach) / cell)); i <= i1; i++) {
        const x = (i + 0.5) * cell - ax;
        const y = (j + 0.5) * cell - ay;
        const t = Math.max(0, Math.min(1, (x * dx + y * dy) / l));
        const d = Math.hypot(x - t * dx, y - t * dy);
        const k = j * nx + i;
        if (d < out[k]!) out[k] = d;
      }
    }
  }
  return out;
}

export class Ground {
  readonly pad = 2.4; // people start and finish off the stage
  readonly nx: number;
  readonly ny: number;
  readonly fx: number;
  readonly fy: number;
  /** 1 on grass */
  readonly grass: Float32Array;
  readonly bumps: Float32Array;
  readonly block: Float32Array;
  /** 1 where the lawn has been paved, on the wear grid */
  readonly paved: Uint8Array | null = null;
  readonly goals: Rect[] = [];
  /** how uneven the lawn is underfoot: enough to keep a trail from being a ruled line */
  readonly roughness = 0.014;

  constructor(readonly plan: Plan, readonly trees: Tree[]) {
    this.nx = Math.ceil((plan.w + 2 * this.pad) / COARSE);
    this.ny = Math.ceil(plan.h / COARSE);
    this.fx = Math.ceil(plan.w / FINE);
    this.fy = Math.ceil(plan.h / FINE);
    const n = this.nx * this.ny;
    this.grass = new Float32Array(n);
    this.bumps = new Float32Array(n);
    this.block = new Float32Array(n);
    const { lawn } = plan;
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const [x, y] = this.at(i, j);
        const k = j * this.nx + i;
        this.grass[k] = x > lawn.x && x < lawn.x + lawn.w && y > lawn.y && y < lawn.y + lawn.h ? 1 : 0;
        const rough = Math.sin((x + 8) * 0.42 + 2.1 * Math.sin(y * 0.33 + 0.6)) + Math.sin(y * 0.61 + 1.9 * Math.sin(x * 0.27 + 2));
        this.bumps[k] = this.roughness * Math.max(0, rough + 0.7);
        for (const t of trees) {
          const d = Math.hypot(x - t.x, y - t.y);
          if (d < t.keep) this.block[k] = Math.max(this.block[k]!, 9);
          else if (d < t.keep + 1) this.block[k] = Math.max(this.block[k]!, 0.7 * (1 - (d - t.keep)));
        }
      }
    }
    if (plan.path) {
      const d = distance(plan.path, this.fx, this.fy, FINE, PAVED + FINE);
      this.paved = Uint8Array.from(d, (v) => (v < PAVED ? 1 : 0));
    }
    for (const f of plan.flows) if (!this.goals.includes(f.to)) this.goals.push(f.to);
  }

  at(i: number, j: number): [number, number] {
    return [(i + 0.5) * COARSE - this.pad, (j + 0.5) * COARSE];
  }

  /** what a step costs here, for someone who minds grass this much */
  cost(wear: Float32Array | Uint8Array, mind: number, scale = 1): Float32Array {
    const c = new Float32Array(this.nx * this.ny);
    const r = Math.round(COARSE / FINE);
    const off = Math.round(this.pad / FINE);
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const k = j * this.nx + i;
        let v = 1 + this.block[k]!;
        if (this.grass[k]) {
          let w = 0;
          let n = 0;
          let hard = 0;
          for (let b = 0; b < r; b++) {
            for (let a = 0; a < r; a++) {
              const x = i * r + a - off;
              const y = j * r + b;
              if (x < 0 || x >= this.fx || y >= this.fy) continue;
              if (this.paved?.[y * this.fx + x]) hard++;
              else { w += wear[y * this.fx + x]!; n++; }
            }
          }
          // a faint line is already an invitation: people follow it long
          // before it is bare
          w = n ? Math.min(1, FOLLOW * Math.sqrt((w * scale) / n)) : 0;
          v += (0.02 + (1 - w) * (mind + this.bumps[k]!)) * (n / (n + hard || 1));
        }
        c[k] = v;
      }
    }
    return c;
  }

  /** travel cost to a goal from everywhere: fast sweeping on the eikonal equation */
  field(cost: Float32Array, goal: Rect): Float32Array {
    const { nx, ny } = this;
    const T = new Float32Array(nx * ny).fill(1e6);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const [x, y] = this.at(i, j);
        const dx = Math.max(goal.x - x, 0, x - goal.x - goal.w);
        const dy = Math.max(goal.y - y, 0, y - goal.y - goal.h);
        if (dx < COARSE && dy < COARSE) T[j * nx + i] = Math.hypot(dx, dy);
      }
    }
    for (let s = 0; s < 8; s++) {
      const di = s & 1 ? -1 : 1;
      const dj = s & 2 ? -1 : 1;
      for (let j = dj > 0 ? 0 : ny - 1; j >= 0 && j < ny; j += dj) {
        for (let i = di > 0 ? 0 : nx - 1; i >= 0 && i < nx; i += di) {
          const k = j * nx + i;
          const a = Math.min(i ? T[k - 1]! : 1e6, i < nx - 1 ? T[k + 1]! : 1e6);
          const b = Math.min(j ? T[k - nx]! : 1e6, j < ny - 1 ? T[k + nx]! : 1e6);
          const f = cost[k]! * COARSE;
          const d = Math.abs(a - b);
          const t = d >= f ? Math.min(a, b) + f : (a + b + Math.sqrt(2 * f * f - d * d)) / 2;
          if (t < T[k]!) T[k] = t;
        }
      }
    }
    return T;
  }

  /** downhill on a field: which way to walk from here */
  heading(T: Float32Array, x: number, y: number, out: [number, number]): number {
    const { nx, ny } = this;
    const u = Math.max(1, Math.min(nx - 2.001, (x + this.pad) / COARSE - 0.5));
    const v = Math.max(1, Math.min(ny - 2.001, y / COARSE - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    let gx = 0;
    let gy = 0;
    let t = 0;
    for (let q = 0; q < 4; q++) {
      const ii = i + (q & 1);
      const jj = j + (q >> 1);
      const w = (q & 1 ? a : 1 - a) * (q >> 1 ? b : 1 - b);
      const k = jj * nx + ii;
      gx += w * (T[k + 1]! - T[k - 1]!);
      gy += w * (T[k + nx]! - T[k - nx]!);
      t += w * T[k]!;
    }
    const l = Math.hypot(gx, gy) || 1;
    out[0] = -gx / l;
    out[1] = -gy / l;
    return t;
  }
}

export interface History {
  /** metres per texel, and texels across, down and through the weeks */
  nx: number;
  ny: number;
  weeks: number;
  /** wear, 0..255, week by week from launch */
  data: Uint8Array;
  /** of everyone who came in each week, how many used the paving, and how many crossed on the grass instead */
  used: { path: number; grass: number }[];
  /** where two people have been sparring all this time, if there was room */
  bout?: [number, number] | null;
}

const pick = (rnd: () => number, parts: readonly { share: number }[]) => {
  let r = rnd() * parts.reduce((a, p) => a + p.share, 0);
  for (let i = 0; i < parts.length; i++) if ((r -= parts[i]!.share) <= 0) return i;
  return parts.length - 1;
};
export const choose = (rnd: () => number, plan: Plan) => ({
  flow: pick(rnd, plan.flows),
  temper: pick(rnd, TEMPERS),
});

export function simulate(plan: Plan, trees: Tree[], seed = 7): History {
  const g = new Ground(plan, trees);
  const { fx, fy } = g;
  const wear = new Float32Array(fx * fy);
  const tread = new Float32Array(fx * fy);
  const data = new Uint8Array(fx * fy * (WEEKS + 1));
  const rnd = random(seed);
  const { lawn } = plan;
  // a long lawn spreads the same crowd thinner
  const wearing = WEARING * Math.max(1, Math.min(1.6, lawn.w / 34));
  const step = 0.2;

  const used: History['used'] = [];
  const { paved } = g;
  // using a path is walking half of it, however far off it the rest of the way is
  let laid = 0;
  if (paved) for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) {
    const { x, y, w, h } = plan.lawn;
    if (paved[j * fx + i] && i * FINE > x && i * FINE < x + w && j * FINE > y && j * FINE < y + h) laid++;
  }
  const half = Math.max(3, (laid * FINE * FINE) / (2 * PAVED) / 2);

  for (let week = 1; week <= WEEKS; week++) {
    let onPath = 0;
    let onGrass = 0;
    const fields = TEMPERS.map((t) => {
      const c = g.cost(wear, t.mind);
      return g.goals.map((goal) => g.field(c, goal));
    });
    tread.fill(0);
    for (let p = 0; p < PER_WEEK; p++) {
      const { flow, temper } = choose(rnd, plan);
      const f = plan.flows[flow]!;
      const T = fields[temper]![g.goals.indexOf(f.to)]!;
      let x = f.from.x + rnd() * f.from.w;
      let y = f.from.y + rnd() * f.from.h;
      const dir: [number, number] = [0, 0];
      let hx = 0;
      let hy = 0;
      let lane = (rnd() - 0.5) * 0.5;
      let stone = 0;
      let turf = 0;
      for (let s = 0; s < 900; s++) {
        const t = g.heading(T, x, y, dir);
        if (t < 1) break;
        hx = hx * 0.7 + dir[0] * 0.3;
        hy = hy * 0.7 + dir[1] * 0.3;
        const l = Math.hypot(hx, hy) || 1;
        x += (hx / l) * step;
        y += (hy / l) * step;
        lane += (rnd() - 0.5) * 0.09 - lane * 0.012;
        const px = x - (hy / l) * lane;
        const py = y + (hx / l) * lane;
        if (px < lawn.x || py < lawn.y || px > lawn.x + lawn.w || py > lawn.y + lawn.h) continue;
        if (paved?.[Math.round(py / FINE - 0.5) * fx + Math.round(px / FINE - 0.5)]) { stone++; continue; }
        turf++;
        press(tread, fx, fy, px, py);
      }
      // two metres of a corner is not crossing the lawn
      if ((stone + turf) * step <= 2) continue;
      if (stone > turf || stone * step > half) onPath++;
      else onGrass++;
    }
    used.push({ path: onPath / PER_WEEK, grass: onGrass / PER_WEEK });
    for (let k = 0; k < wear.length; k++) {
      const w = wear[k]!;
      const fresh = tread[k]!;
      if (!w && !fresh) continue;
      wear[k] = wears(w, fresh, wearing);
    }
    const at = week * fx * fy;
    for (let k = 0; k < wear.length; k++) data[at + k] = Math.min(255, wear[k]! * 255 + 0.5);
  }
  return { nx: fx, ny: fy, weeks: WEEKS + 1, data, used };
}

/** the share of people doing something around this week. the weeks either side count too, so a few walkers do not swing it */
export function share({ used }: History, week: number, what: 'path' | 'grass') {
  const from = Math.max(0, Math.min(WEEKS - 3, Math.round(week) - 1));
  const near = used.slice(from, from + 3);
  return near.reduce((sum, u) => sum + u[what], 0) / near.length;
}

/** is this spot on the paving, or close beside it */
export const onPath = (path: Path | undefined, x: number, y: number) => !!path?.some(([a, b]) => Math.hypot(a - x, b - y) < PAVED + 0.6);

/** is this spot well inside the lawn, and still lawn */
export function room({ lawn, path }: Plan, x: number, y: number) {
  const inset = 1.6;
  if (onPath(path, x, y)) return false;
  return x > lawn.x + inset && x < lawn.x + lawn.w - inset && y > lawn.y + inset && y < lawn.y + lawn.h - inset;
}

/** where a tree would bother people most: the worn ground nearest the middle with space for one */
export function inTheWay(plan: Plan, { nx, ny, data, bout }: History, trees: Tree[]): [number, number] {
  const last = WEEKS * nx * ny;
  let best = -1;
  let at: [number, number] = [plan.w / 2, plan.h / 2];
  for (let j = 0; j < ny; j += 2) {
    for (let i = 0; i < nx; i += 2) {
      const x = i * FINE;
      const y = j * FINE;
      if (!room(plan, x, y) || trees.some((t) => Math.hypot(t.x - x, t.y - y) < 4.2)) continue;
      if (bout && Math.hypot(bout[0] - x, bout[1] - y) < 4) continue;
      const off = Math.hypot((x - plan.w / 2) / plan.w, (y - plan.h / 2) / plan.h);
      const v = data[last + j * nx + i]! * (1.1 - off);
      if (v > best) { best = v; at = [x, y]; }
    }
  }
  return at;
}

/** the line people have worn: of the ways through, the one most of them take. null while the grass is whole */
export function worn(plan: Plan, { nx, ny, data }: History, trees: Tree[], week: number): Path | null {
  const g = new Ground(plan, trees);
  const wear = data.subarray(week * nx * ny, (week + 1) * nx * ny);
  const cost = g.cost(wear, TEMPERS[1]!.mind, 1 / 255);
  const dir: [number, number] = [0, 0];
  let best: Path | null = null;
  let most = 0;
  for (const f of plan.flows) {
    const T = g.field(cost, f.to);
    let x = f.from.x + f.from.w / 2;
    let y = f.from.y + f.from.h / 2;
    const line: Path = [];
    let sum = 0;
    let bare = 0;
    for (let s = 0; s < 600 && g.heading(T, x, y, dir) > 0.6; s++) {
      const k = Math.round(y / FINE) * nx + Math.round(x / FINE);
      // where they keep to paving there is no wear to see, but it is still the way they go
      const v = g.paved?.[k] ? 255 : wear[k] ?? 0;
      if (v > 40) line.push([x, y]);
      if (!g.paved?.[k] && v > 40) bare++;
      sum += v * f.share;
      x += dir[0] * 0.3;
      y += dir[1] * 0.3;
    }
    if (bare > 8 && line.length > 20 && sum > most) { most = sum; best = line; }
  }
  return best;
}
