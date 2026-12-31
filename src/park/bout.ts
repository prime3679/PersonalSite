// Two people sparring on ground nobody walks on. Muay Thai, so hands and shins.
//
// They take the most open spot there is, worked out from the trees and from where
// the grass has worn, and move only if someone paves or plants over it. Their feet
// wear the grass by the same rule as everyone else's. They are not crossing the
// lawn, so nothing about them reaches the figures under it.
import atlas from './atlas.json';
import { dim, linear, Pen, type RGB } from './figure';
import type { Plan, Tree } from './layout';
import { press, random, wears, WEEKS, type History } from './sim';

type V = [number, number, number];
type Move = 'jab' | 'cross' | 'kick' | 'teep';
interface Foot { x: number; y: number; z: number; from: [number, number]; to: [number, number]; t: number }
interface Fighter {
  x: number; y: number; a: number;
  /** lead, then rear */
  feet: [Foot, Foot];
  move: { kind: Move; t: number; landed: boolean } | null;
  /** knocked back, and the head with it */
  back: number; snap: number;
  skin: RGB; hair: RGB; top: RGB; shorts: RGB; gloves: RGB;
}

const { sin, cos, min, max, hypot, atan2, exp, sqrt, PI } = Math;
const CELL = 0.2; // the grid wear is kept on, metres
const TIGHTS = linear('#23262b');
const SHOE = linear('#d8d4ca');
/** room they need, in metres from the middle */
const NEEDS = 1.7;
/** seconds of sparring a week. one round */
const ROUND = 180;
const LASTS: Record<Move, number> = { jab: 0.36, cross: 0.44, kick: 0.66, teep: 0.62 };
const COMBOS: Move[][] = [['jab'], ['jab', 'cross'], ['jab', 'cross', 'kick'], ['jab', 'kick'], ['kick'], ['teep'], ['cross', 'kick']];
const STANCE = [[0.21, -0.13], [-0.2, 0.17]] as const;
const GUARD: [V, V] = [[0.3, -0.12, 1.47], [0.21, 0.13, 1.48]];
const ease = (t: number) => { const c = max(0, min(1, t)); return c * c * (3 - 2 * c); };
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** as far toward somewhere as a limb is long */
const reach = (from: V, to: V, long: number): V => {
  const d = hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  return d > long ? mix(from, to, long / d) : to;
};
/** the elbow or the knee: `way` is the side it sticks out on */
const joint = (a: V, b: V, upper: number, lower: number, way: V): V => {
  const to: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const d = min(hypot(...to), (upper + lower) * 0.999) || 0.01;
  const u = to.map((v) => v / (hypot(...to) || 1)) as V;
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  const off = sqrt(max(0, upper * upper - along * along));
  const lean = way[0] * u[0] + way[1] * u[1] + way[2] * u[2];
  const out = way.map((v, i) => v - u[i]! * lean) as V;
  const l = hypot(...out) || 1;
  return a.map((v, i) => v + u[i]! * along + (out[i]! / l) * off) as V;
};

/** the most open ground on the lawn: away from crowns, the edges, and anywhere people walk. `was` will do while it is free */
export function clearing(plan: Plan, trees: Tree[], { nx, ny, data }: History, was?: [number, number] | null): [number, number] | null {
  const { lawn, path = [] } = plan;
  const last = WEEKS * nx * ny;
  const taken: [number, number][] = [...path];
  for (let j = 0; j < ny; j += 2) for (let i = 0; i < nx; i += 2) if (data[last + j * nx + i]! > 60) taken.push([(i + 0.5) * CELL, (j + 0.5) * CELL]);
  /** how much room there is round here, or `enough` once there is less than that */
  const about = (x: number, y: number, enough: number) => {
    let clear = min(x - lawn.x, y - lawn.y, lawn.x + lawn.w - x, lawn.y + lawn.h - y) + 1;
    for (const t of trees) clear = min(clear, hypot(t.x - x, t.y - y) - atlas.trees[t.name].R * t.k);
    for (const [a, b] of taken) if ((clear = min(clear, hypot(a - x, b - y) - 1)) <= enough) return enough;
    return max(clear, enough);
  };
  if (was && about(...was, NEEDS) > NEEDS) return was;
  let best: [number, number] | null = null;
  let most = NEEDS;
  for (let y = lawn.y + NEEDS; y < lawn.y + lawn.h - NEEDS; y++) {
    for (let x = lawn.x + NEEDS; x < lawn.x + lawn.w - NEEDS; x++) {
      const clear = about(x, y, most);
      if (clear > most) { most = clear; best = [x, y]; }
    }
  }
  return best;
}

/** adds what six months of them does to the grass */
export function spar(plan: Plan, trees: Tree[], history: History, was?: [number, number] | null): History {
  const { nx, ny, data } = history;
  const at = history.bout = clearing(plan, trees, history, was);
  if (!at) return history;
  const tread = new Float32Array(nx * ny);
  const pair = new Bout(...at, (x, y) => press(tread, nx, ny, x, y));
  for (let s = 0; s < ROUND; s += 0.05) pair.step(0.05);
  tread.forEach((fresh, k) => {
    if (!fresh) return;
    for (let week = 1, w = 0; week <= WEEKS; week++) {
      w = wears(w, fresh);
      const i = week * nx * ny + k;
      data[i] = max(data[i]!, w * 255 + 0.5);
    }
  });
  return history;
}

const fighter = (look: Pick<Fighter, 'skin' | 'hair' | 'top' | 'shorts' | 'gloves'>): Fighter => ({
  x: 0, y: 0, a: 0, move: null, back: 0, snap: 0, ...look,
  feet: [0, 1].map(() => ({ x: 0, y: 0, z: 0, from: [0, 0], to: [0, 0], t: 1 })) as unknown as [Foot, Foot],
});

export class Bout {
  private rnd = random(29);
  private clock = 0;
  private axis = 0.7;
  private spin = 0;
  private way = 1;
  private gap = 1.4;
  private rest = 0.8;
  private to: [number, number];
  private next: { who: number; kind: Move }[] = [];
  readonly pair = [
    // Adrian. he is the one getting hit
    fighter({ skin: linear('#a9714c'), hair: linear('#15120f'), top: linear('#c9c8c0'), shorts: linear('#1d1f22'), gloves: linear('#b52a20') }),
    fighter({ skin: linear('#d6a37f'), hair: linear('#3b2618'), top: linear('#2b3340'), shorts: linear('#cfc7b4'), gloves: linear('#24508f') }),
  ] as const;

  /** `tread` hears about every foot that comes down: x, y, heading, length */
  constructor(public x: number, public y: number, private tread: (x: number, y: number, a: number, long: number) => void) {
    this.to = [x, y];
    this.pair.forEach((f, i) => {
      [f.x, f.y] = this.place(i);
      f.a = this.axis + (i ? 0 : PI);
      f.feet.forEach((foot, n) => { [foot.x, foot.y] = this.stand(f, n); });
    });
  }

  /** somewhere else to be. they go at a jog, still at it */
  move(x: number, y: number) {
    this.to = [x, y];
  }

  /** where each of them wants to be, either side of the middle */
  private place(i: number): [number, number] {
    const side = (i ? -1 : 1) * (this.gap / 2 + this.pair[i]!.back);
    return [
      this.x + 0.4 * sin(this.clock * 0.23) + cos(this.axis) * side,
      this.y + 0.35 * sin(this.clock * 0.31 + 1) + sin(this.axis) * side,
    ];
  }

  private stand(f: Fighter, n: number): [number, number] {
    const [x, y] = STANCE[n]!;
    return [f.x + x * cos(f.a) - y * sin(f.a), f.y + x * sin(f.a) + y * cos(f.a)];
  }

  step(dt: number) {
    const { rnd, pair } = this;
    this.clock += dt;
    const off = hypot(this.to[0] - this.x, this.to[1] - this.y);
    if (off) {
      const by = min(1, (dt * 2.4) / off);
      this.x += (this.to[0] - this.x) * by;
      this.y += (this.to[1] - this.y) * by;
    }
    if (rnd() < dt * 0.22) this.way = -this.way;
    this.spin += (this.way * 0.34 - this.spin) * min(1, dt * 2);
    this.axis += this.spin * dt;
    const busy = !!this.next.length || pair.some((f) => f.move);
    const want = busy ? 0.98 : 1.38 + 0.12 * sin(this.clock * 1.1);
    this.gap += (want - this.gap) * (1 - exp(-dt * (busy ? 7 : 3.5)));
    if (!busy && (this.rest -= dt) < 0) {
      const who = rnd() < 0.64 ? 1 : 0;
      this.next = COMBOS[Math.floor(rnd() * COMBOS.length)]!.map((kind) => ({ who, kind }));
      this.rest = 0.8 + rnd() * 2;
    }
    const now = this.next[0];
    if (now && this.gap < 1.12 && !pair[now.who]!.move) {
      pair[now.who]!.move = { kind: now.kind, t: 0, landed: false };
      this.next.shift();
    }

    pair.forEach((f, i) => {
      const other = pair[1 - i]!;
      const [x, y] = this.place(i);
      const k = 1 - exp(-dt * 9);
      f.x += (x - f.x) * k;
      f.y += (y - f.y) * k;
      f.a = atan2(other.y - f.y, other.x - f.x);
      f.back *= exp(-dt * 2.6);
      f.snap *= exp(-dt * 6);
      const m = f.move;
      if (m) {
        m.t += dt / LASTS[m.kind];
        if (!m.landed && m.t >= 0.4) {
          m.landed = true;
          // he takes most of them. his partner blocks better
          const clean = rnd() < (i ? 0.8 : 0.4);
          other.back = max(other.back, (m.kind === 'jab' ? 0.05 : m.kind === 'cross' ? 0.1 : 0.17) * (clean ? 1 : 0.5));
          if (clean) other.snap = m.kind === 'jab' ? 0.06 : 0.1;
        }
        if (m.t >= 1) f.move = null;
      }
      const up = f.move?.kind === 'kick' ? 1 : f.move?.kind === 'teep' ? 0 : -1;
      f.feet.forEach((foot, n) => {
        const to = this.stand(f, n);
        if (n === up) { [foot.x, foot.y] = to; foot.from = foot.to = to; foot.t = 0.6; return; }
        if (foot.t < 1) {
          foot.t = min(1, foot.t + dt / 0.17);
          foot.x = foot.from[0] + (foot.to[0] - foot.from[0]) * ease(foot.t);
          foot.y = foot.from[1] + (foot.to[1] - foot.from[1]) * ease(foot.t);
          foot.z = 0.09 * sin(PI * foot.t);
          if (foot.t === 1) this.tread(foot.x, foot.y, f.a + (n ? 0.6 : 0), 0.28);
        } else if (f.feet[1 - n]!.t === 1 && up < 0 && hypot(to[0] - foot.x, to[1] - foot.y) > 0.15) {
          foot.from = [foot.x, foot.y];
          foot.to = [to[0] + (to[0] - foot.x) * 0.25, to[1] + (to[1] - foot.y) * 0.25];
          foot.t = 0;
        }
      });
    });
  }

  /** every part of both, lowest first. whoever is hitting goes on top */
  pose(out: number[], cold: boolean) {
    const pen = new Pen(out);
    const [a, b] = this.pair;
    for (const f of a.move ? [b, a] : [a, b]) this.draw(pen, f, cold);
  }

  private draw(p: Pen, f: Fighter, cold: boolean) {
    p.stand({ x: f.x, y: f.y, a: f.a, size: 1 });
    const { skin, hair, top, shorts, gloves } = f;
    const u = f.move?.t ?? 0;
    const e = f.move ? (u < 0.4 ? ease(u / 0.4) : 1 - ease((u - 0.4) / 0.6)) : 0;
    const on = (kind: Move) => (f.move?.kind === kind ? e : 0);
    const [jab, cross, kick, teep] = [on('jab'), on('cross'), on('kick'), on('teep')];
    // shoulders turn into a punch, and lean away from a kick
    const twist = 0.34 + 0.3 * jab - 1.0 * cross - 0.8 * kick - 0.25 * teep;
    const lean: V = [0.05 + 0.07 * jab + 0.12 * cross - 0.16 * kick - 0.2 * teep - f.snap, -0.1 * kick, 1.37 + 0.012 * sin(this.clock * 6.4 + f.x)];
    const turn = (x: number, y: number, z: number): V => [lean[0] + x * cos(twist) - y * sin(twist), lean[1] + x * sin(twist) + y * cos(twist), z];
    const head: V = [lean[0] + 0.03 - f.snap, lean[1], 1.6];
    p.under(head, 0.1, [lean[0], lean[1], 1.2], 0.17);

    f.feet.forEach((foot, n) => {
      const side = n ? 1 : -1;
      const hip: V = [-0.01, 0.095 * side, 0.92];
      const dx = foot.x - f.x;
      const dy = foot.y - f.y;
      const c = cos(f.a);
      const s = sin(f.a);
      let ankle: V = [dx * c + dy * s, dy * c - dx * s, foot.z + 0.07];
      let toe: V = n ? [0.13, 0.1, -0.02] : [0.16, 0, -0.02];
      if (n && kick) {
        // the shin comes round from behind, level with the ribs
        const round = 2.1 - 2.2 * kick;
        const long = 0.5 + 0.37 * kick;
        ankle = mix(ankle, [hip[0] + long * cos(round), hip[1] + long * sin(round), 0.35 + 0.72 * kick], min(1, kick * 2.5));
        toe = [0.15 * cos(round), 0.15 * sin(round), 0];
      } else if (!n && teep) {
        ankle = mix(ankle, [0.86, -0.02, 1.0], teep);
        toe = [0.03, 0, 0.12];
      }
      ankle = reach(hip, ankle, 0.875);
      const knee = joint(hip, ankle, 0.45, 0.43, [1, side * 0.4, 0.3]);
      p.cone(...ankle, 0.045, ankle[0] + toe[0], ankle[1] + toe[1], max(0.035, ankle[2] + toe[2]), cold ? 0.042 : 0.036, cold ? SHOE : skin);
      p.cone(...ankle, 0.05, ...knee, 0.062, cold ? TIGHTS : skin);
      p.cone(...knee, 0.085, ...hip, 0.11, shorts);
    });
    p.cone(0, -0.06, 0.96, 0.125, 0, 0.06, 0.96, 0.125, shorts);

    const arms = [0, 1].map((n) => {
      const side = n ? 1 : -1;
      const shoulder = turn(0, 0.19 * side, 1.37);
      const rest = GUARD[n]!;
      const guard: V = [rest[0] + lean[0] * 0.8, rest[1] + lean[1], rest[2]];
      const hit = n ? cross : jab;
      const hand = reach(shoulder, mix(guard, [0.95, 0.02 * side, 1.5], hit), 0.57);
      return { shoulder, hand, elbow: joint(shoulder, hand, 0.29, 0.29, [0.1, side * 0.8, -0.9]) };
    });
    for (const { elbow, hand } of arms) p.cone(...elbow, 0.046, ...hand, 0.042, skin);
    p.cone(...turn(-0.01, -0.06, 1.16), 0.14, ...turn(-0.01, 0.06, 1.16), 0.14, top);
    for (const { shoulder, elbow } of arms) {
      p.cone(...elbow, 0.048, ...mix(shoulder, elbow, 0.45), 0.055, skin);
      p.cone(...mix(shoulder, elbow, 0.5), 0.064, ...shoulder, 0.068, dim(top, 0.94));
    }
    p.cone(...turn(0, -0.125, 1.36), 0.094, ...turn(0, 0.125, 1.36), 0.094, top);
    for (const { hand } of arms) p.cone(hand[0] - 0.03, hand[1], hand[2], 0.066, hand[0] + 0.035, hand[1], hand[2], 0.078, gloves);
    p.cone(...lean, 0.054, head[0] - 0.02, head[1], 1.54, 0.052, skin);
    p.cone(...head, 0.082, head[0] + 0.024, head[1], 1.6, 0.075, skin);
    p.cone(head[0] - 0.045, head[1], 1.655, 0.087, head[0] + 0.004, head[1], 1.67, 0.082, hair, 1);
  }
}
