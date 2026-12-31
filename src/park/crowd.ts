// The people on the lawn right now. They read the same ground the simulation
// does, at the week on screen, so scrubbing the year changes where they go.
import type { Plan, Tree } from './layout';
import { Bout } from './bout';
import { PART, pose, STRIDE, TROT } from './figure';
import { choose, Ground, random, TEMPERS, WEEKS, type History } from './sim';

export interface Walker {
  x: number;
  y: number;
  /** heading, radians, y down, and how fast it is turning */
  a: number;
  spin: number;
  walked: number;
  pace: number;
  goal: number;
  temper: number;
  drift: number;
  /** companion walks beside this one */
  beside: Walker | null;
  side: number;
  look: number;
  /** 0 jacket, 1 long coat, 2 backpack, 3 dog */
  kind: number;
  size: number;
  gone: boolean;
}

/** how many footfalls are kept. about as many as the lawn takes in two minutes */
export const PRINTS = 3000;

const TAU = Math.PI * 2;
const turnTo = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

export class Crowd {
  walkers: Walker[] = [];
  /** where feet came down on the lawn: x, y, heading, length. a ring, so the oldest are written over */
  readonly prints = new Float32Array(PRINTS * 4);
  printed = 0;
  /** two people who are not going anywhere */
  private bout: Bout | null = null;
  private ground: Ground;
  private fields: (Float32Array | null)[][] = [];
  private stamp: number[][] = [];
  private next = 0;
  private rnd = random(41);
  private dir: [number, number] = [0, 0];

  constructor(private plan: Plan, trees: Tree[], private history: History | null) {
    this.ground = new Ground(plan, trees);
    this.reset();
    this.meet();
  }

  private meet() {
    const at = this.history?.bout;
    if (!at) this.bout = null;
    else if (this.bout) this.bout.move(...at);
    else this.bout = new Bout(...at, (...foot) => this.print(...foot));
  }

  /** every part of everyone, lowest first. `cold` puts shoes on people who would rather not wear them */
  pose(out: number[], cold: boolean) {
    pose(this.walkers, out);
    this.bout?.pose(out, cold);
    return out.length / PART;
  }

  /** new trees, a new path or a new past: everyone looks again */
  retrain(plan: Plan, trees: Tree[], history: History | null) {
    this.plan = plan;
    this.ground = new Ground(plan, trees);
    this.history = history;
    this.stamp = this.stamp.map((r) => r.map(() => -1));
    this.meet();
  }

  private reset() {
    this.fields = TEMPERS.map(() => this.ground.goals.map(() => null));
    this.stamp = TEMPERS.map(() => this.ground.goals.map(() => -1));
  }

  private wear(week: number): Uint8Array {
    const h = this.history;
    const cell = this.ground.fx * this.ground.fy;
    if (!h) return new Uint8Array(cell);
    return h.data.subarray(week * cell, (week + 1) * cell);
  }

  private learn(temper: number, goal: number, week: number) {
    const cost = this.ground.cost(this.wear(week), TEMPERS[temper]!.mind, 1 / 255);
    this.fields[temper]![goal] = this.ground.field(cost, this.ground.goals[goal]!);
    this.stamp[temper]![goal] = week;
  }

  /** one stale route map per call, so no frame pays for all of them */
  refresh(week: number, all = false) {
    const w = Math.round(Math.max(0, Math.min(WEEKS, week)));
    const n = TEMPERS.length * this.ground.goals.length;
    for (let i = 0; i < n; i++) {
      const k = (this.next + i) % n;
      const t = k % TEMPERS.length;
      const g = Math.floor(k / TEMPERS.length);
      if (this.stamp[t]![g] === w) continue;
      this.learn(t, g, w);
      this.next = k + 1;
      if (!all) return;
    }
  }

  private arrive() {
    const { rnd, plan } = this;
    const { flow, temper } = choose(rnd, plan);
    const f = plan.flows[flow]!;
    const x = f.from.x + rnd() * f.from.w;
    const y = f.from.y + rnd() * f.from.h;
    // people come in ones and twos, not all through the gate together
    if (this.walkers.some((o) => Math.hypot(o.x - x, o.y - y) < 4)) return;
    const w: Walker = {
      x,
      y,
      a: f.from.x < 0 ? 0 : Math.PI,
      spin: 0,
      walked: rnd() * STRIDE,
      pace: 1.12 + rnd() * 0.42,
      goal: this.ground.goals.indexOf(f.to),
      temper,
      drift: 0,
      beside: null,
      side: 0,
      look: rnd(),
      kind: this.someone(),
      size: 0.95 + rnd() * 0.11,
      gone: false,
    };
    const T = this.fields[temper]![w.goal];
    if (T) {
      this.ground.heading(T, x, y, this.dir);
      w.a = Math.atan2(this.dir[1], this.dir[0]);
    }
    this.walkers.push(w);
    const alone = rnd();
    if (alone > 0.36) return;
    const side = rnd() < 0.5 ? 1 : -1;
    // in step, but never quite: marching looks wrong
    const with_ = { ...w, walked: w.walked + STRIDE * (0.15 + rnd() * 0.2), beside: w, look: rnd() };
    if (alone < 0.1) {
      this.walkers.push({ ...with_, y: w.y + side * 0.8, side, kind: 3, size: 0.85 + rnd() * 0.3 });
    } else {
      w.pace = 1.08 + rnd() * 0.12;
      const child = alone < 0.17;
      this.walkers.push({
        ...with_, y: w.y + side * 0.7, side, kind: child ? 0 : this.someone(),
        size: child ? 0.68 + rnd() * 0.08 : 0.95 + rnd() * 0.11,
      });
    }
  }

  /** a foot comes down twice in a stride, and a dog trots on two at a time (the legs are in figure.ts) */
  private tread(w: Walker, was: number) {
    const dog = w.kind === 3;
    const half = ((dog ? TROT : STRIDE) * w.size) / 2;
    const n = Math.floor(w.walked / half + 0.5);
    if (n === Math.floor(was / half + 0.5)) return;
    const side = n % 2 ? 1 : -1;
    const { lawn } = this.plan;
    const cos = Math.cos(w.a);
    const sin = Math.sin(w.a);
    for (const [ahead, across, long] of dog ? [[0.3, 0.09, 0.09], [-0.14, -0.09, 0.09]] : [[0.35, 0.085, 0.31]]) {
      const x = w.x + (ahead! * cos - across! * side * sin) * w.size;
      const y = w.y + (ahead! * sin + across! * side * cos) * w.size;
      if (x < lawn.x || y < lawn.y || x > lawn.x + lawn.w || y > lawn.y + lawn.h) continue;
      this.print(x, y, w.a, long! * w.size);
    }
  }

  private print(x: number, y: number, a: number, long: number) {
    this.prints.set([x, y, a, long], (this.printed++ % PRINTS) * 4);
  }

  private someone() {
    const r = this.rnd();
    return r < 0.44 ? 0 : r < 0.76 ? 1 : 2;
  }

  /** let the place fill up before anyone sees it */
  settle(week: number) {
    this.refresh(week, true);
    for (let t = 0; t < 420; t++) this.step(0.2, week, true);
  }

  step(dt: number, week: number, rushed = false) {
    const { rnd, ground, plan, walkers } = this;
    if (!rushed) this.refresh(week);
    for (let left = dt; this.bout && left > 1e-3; left -= 0.05) this.bout.step(Math.min(0.05, left));
    if (walkers.length < plan.crowd && rnd() < dt * plan.crowd * 0.045) this.arrive();

    for (const w of walkers) {
      let want: number;
      if (w.beside && !w.beside.gone) {
        // keep level with the person you came with
        const b = w.beside;
        // a dog has its own ideas, within the length of a lead
        const lead = w.kind === 3 ? 0.75 + 0.45 * Math.sin(w.walked * 0.31 + w.look * 9) : 0.12;
        const out = w.kind === 3 ? 0.78 + 0.22 * Math.sin(w.walked * 0.47 + w.look * 5) : 0.72;
        const tx = b.x + Math.cos(b.a) * lead - Math.sin(b.a) * w.side * out;
        const ty = b.y + Math.sin(b.a) * lead + Math.cos(b.a) * w.side * out;
        const ahead = (tx - w.x) * Math.cos(b.a) + (ty - w.y) * Math.sin(b.a);
        const across = -(tx - w.x) * Math.sin(b.a) + (ty - w.y) * Math.cos(b.a);
        want = b.a + Math.max(-0.5, Math.min(0.5, across * 0.9));
        w.pace = b.pace * Math.max(0.75, Math.min(1.25, 1 + ahead * 0.7));
      } else {
        const T = this.fields[w.temper]![w.goal];
        if (!T) continue;
        const left = ground.heading(T, w.x, w.y, this.dir);
        if (left < 1.2) w.gone = true;
        want = Math.atan2(this.dir[1], this.dir[0]);
        w.drift += (rnd() - 0.5) * dt * 1.1 - w.drift * dt * 0.8;
        want += w.drift;
      }
      // step aside for whoever is coming, and for lamp posts, well before the last moment
      let push = 0;
      const cos = Math.cos(w.a);
      const sin = Math.sin(w.a);
      const pass = (x: number, y: number, see: number, clear: number, facing: number, will: number) => {
        const dx = x - w.x;
        const dy = y - w.y;
        const ahead = dx * cos + dy * sin;
        if (ahead < 0 || ahead > see) return;
        const side = dy * cos - dx * sin;
        const miss = 1 - Math.abs(side) / clear;
        if (miss <= 0) return;
        // meeting head on, both go right
        const way = Math.abs(side) < 0.3 && facing < 0 ? 1 : side > 0 ? -1 : 1;
        push += way * miss * (1 - ahead / see) * will;
      };
      for (const o of walkers) {
        if (o === w || o.beside === w || w.beside === o) continue;
        pass(o.x, o.y, 3.8, 1.15, Math.cos(o.a - w.a), 1);
      }
      for (const l of plan.lamps) pass(l.x, l.y, 3, 0.95, 1, 1.5);
      if (this.bout) pass(this.bout.x, this.bout.y, 5, 1.9, 1, 1.5);
      want += Math.max(-0.8, Math.min(0.8, push));
      // a body has some momentum: it eases into a turn and out of one
      const spin = Math.max(-1.5, Math.min(1.5, turnTo(w.a, want) * 2.6));
      w.spin += (spin - w.spin) * Math.min(1, dt * 7);
      w.a += w.spin * dt;
      w.x += Math.cos(w.a) * w.pace * dt;
      w.y += Math.sin(w.a) * w.pace * dt;
      w.y = Math.max(0.3, Math.min(plan.h - 0.3, w.y));
      w.walked += w.pace * dt;
      this.tread(w, w.walked - w.pace * dt);
      if (w.x < -2.3 || w.x > plan.w + 2.3) w.gone = true;
    }
    // nobody walks through anybody
    for (let i = 0; i < walkers.length; i++) {
      for (let j = i + 1; j < walkers.length; j++) {
        const a = walkers[i]!;
        const b = walkers[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const apart = (a.size + b.size) * 0.4;
        if (d >= apart) continue;
        const nudge = ((apart - d) / d) * 0.5 * Math.min(1, dt * 5);
        a.x -= dx * nudge;
        a.y -= dy * nudge;
        b.x += dx * nudge;
        b.y += dy * nudge;
      }
      for (const l of plan.lamps) {
        const w = walkers[i]!;
        const dx = w.x - l.x;
        const dy = w.y - l.y;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d > 0.45) continue;
        const nudge = ((0.45 - d) / d) * Math.min(1, dt * 6);
        w.x += dx * nudge;
        w.y += dy * nudge;
      }
    }
    if (walkers.some((w) => w.gone)) {
      this.walkers = walkers.filter((w) => !w.gone && !(w.beside?.gone && (w.x < -0.6 || w.x > plan.w + 0.6)));
      for (const w of this.walkers) if (w.beside?.gone) w.beside = null;
    }
  }
}
