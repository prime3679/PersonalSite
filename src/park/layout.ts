// Where everything stands. One unit is one metre; y points down the page.
//
// The page is the pavement. The lawn sits on it, and the planned way across is
// to walk around the lawn on the paper. Nothing here says where the trail goes.
import atlas from './atlas.json';

export type Species = 'plane' | 'maple' | 'locust' | 'cherry' | 'ginkgo';
export interface Tree {
  name: keyof typeof atlas.trees;
  x: number;
  y: number;
  /** size relative to the render */
  k: number;
  /** how far from the trunk people keep, in metres */
  keep: number;
  /** 0..1, shifts when this tree turns */
  turn: number;
  planted?: boolean;
  /** mirrored across the line to the sun, so one render makes two trees */
  flip?: boolean;
  /** 0..1 while it comes up */
  grown?: number;
  /** where a planted one stands, in thousandths of the lawn: the lawn can change size under it */
  at?: [number, number];
}
export interface Rect { x: number; y: number; w: number; h: number }
export interface Flow { from: Rect; to: Rect; share: number }
/** paving someone laid across the lawn: a line down its middle, evenly spaced */
export type Path = [number, number][];
/** half the width of that paving, in metres */
export const PAVED = 0.85;

export interface Plan {
  w: number;
  h: number;
  lawn: Rect;
  radius: number;
  trees: Tree[];
  /** a: which way the arm reaches */
  lamps: { x: number; y: number; a: number }[];
  flows: Flow[];
  path?: Path;
  /** how many people are out at once */
  crowd: number;
}

export const speciesOf = (t: Tree) => t.name.split('-')[0] as Species;

const YOUNG = [
  ['cherry-1', 1.06], ['cherry-2', 1.06], ['ginkgo-2', 0.98], ['maple-3', 0.72], ['ginkgo-1', 0.98], ['maple-1', 0.7],
] as const;

/** A tree someone plants: low branches, so nobody walks under it, and no twin of its neighbours. */
export function planted(x: number, y: number, others: Tree[] = []): Tree {
  let best: Tree | null = null;
  let far = -1;
  YOUNG.forEach(([name, k], i) => {
    for (const flip of [false, true]) {
      const same = others.filter((t) => t.name === name && !!t.flip === flip);
      const kin = others.filter((t) => t.name.split('-')[0] === name.split('-')[0]);
      const near = (list: Tree[]) => Math.min(60, ...list.map((t) => Math.hypot(t.x - x, t.y - y)));
      const score = near(same) + near(kin) * 0.6 - i * 0.5;
      if (score > far) {
        far = score;
        best = { name, x, y, k, flip, keep: 2, turn: (x * 7.3 + y * 3.1) % 1, planted: true };
      }
    }
  });
  return best!;
}

/**
 * w, h: the stage in metres. mx, my: pavement left on each side of the lawn.
 */
export function plan(w: number, h: number, mx: number, my: number): Plan {
  const lawn = { x: mx, y: my, w: w - 2 * mx, h: h - 2 * my };
  const right = lawn.x + lawn.w;
  const bottom = lawn.y + lawn.h;
  const wide = lawn.w > lawn.h * 1.45;
  // a shallow lawn gets smaller trees, set closer to its edges
  const snug = wide ? Math.max(0.84, Math.min(1, lawn.h / 20.5)) : 1;
  const T = (name: Tree['name'], x: number, y: number, k: number, turn: number, flip = false): Tree =>
    ({ name, x, y, k: k * snug, keep: 0.9, turn, flip });

  // off the corners on the diagonal, crowded on the two that are not on it.
  // nothing hangs over the lower right: that is where the words go
  const trees: Tree[] = wide
    ? [
        T('plane-1', right - 6 * snug, lawn.y + 6.2 * snug, 1, 0.35),
        T('locust-3', right - 18.4 * snug, lawn.y + 3.4 * snug, 1, 0.6),
        T('maple-1', right - 13.2 * snug, lawn.y + 10.2 * snug, 0.88, 0.85),
        T('locust-2', lawn.x + 4.2 * snug, bottom - 4.6 * snug, 1.02, 0.3, true),
        // on a narrow lawn this one would stand, and throw its shade, over the words
        ...(lawn.w > 47 ? [T('plane-4', lawn.x + 15.6 * snug, bottom - 3.6 * snug, 0.96, 0.5)] : []),
        T('ginkgo-1', lawn.x + 10.4 * snug, Math.max(lawn.y + 5.4 * snug, bottom - 11.6 * snug), 0.95, 0.1),
      ]
    : [
        T('plane-1', right - 3.4, lawn.y + 5, 0.84, 0.35),
        T('maple-3', right - 2.2, lawn.y + 13.2, 0.78, 0.8),
        // far enough up that their shade ends on the grass, not on the words under it
        T('locust-2', lawn.x + 2.8, bottom - 10.6, 0.86, 0.3, true),
        T('ginkgo-1', lawn.x + 2.4, bottom - 18, 0.86, 0.1),
      ];
  if (wide && lawn.w > 53) trees.push(T('cherry-1', lawn.x + 24.8 * snug, bottom - 5 * snug, 1, 0.4));
  if (!wide && lawn.w > 30) {
    trees.push(T('locust-3', right - 12.6, lawn.y + 3, 0.9, 0.6), T('cherry-1', lawn.x + 11.4, bottom - 9.4, 1, 0.4));
  }
  if (lawn.w > 66) {
    trees.push(T('ginkgo-2', lawn.x + lawn.w * 0.42, lawn.y + 2.4, 0.98, 0.45), T('cherry-2', right - 27.4, lawn.y + 4.8, 1, 0.7));
  }

  // lamps along the planned way round, clear of the words underneath
  const lamps: Plan['lamps'] = [];
  const row = (n: number, from: [number, number], to: [number, number], a: number) => {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const off = 0.5 * Math.sin(i * 2.4 + a); // set out by eye, not by ruler
      const x = from[0] + (to[0] - from[0]) * t + (from[0] === to[0] ? 0 : off);
      const y = from[1] + (to[1] - from[1]) * t + (from[0] === to[0] ? off : 0);
      // nobody puts a lamp up inside a tree
      if (trees.some((tree) => Math.hypot(tree.x - x, tree.y - y) < atlas.trees[tree.name].R * tree.k * 1.2)) continue;
      lamps.push({ x, y, a });
    }
  };
  const run = wide ? 12 : 9;
  const overhead = lawn.y - my * 0.2;
  const beside = lawn.x - mx * 0.3;
  row(Math.max(2, Math.round((lawn.w * 0.92) / run)), [lawn.x + lawn.w * 0.05, overhead], [right - lawn.w * 0.03, overhead], -Math.PI / 2);
  row(Math.max(1, Math.round((lawn.h * 0.7) / run)), [beside, lawn.y + lawn.h * 0.42], [beside, bottom - (wide ? lawn.h * 0.04 : 5)], Math.PI);

  const top = { y: my * 0.18, h: my * 0.5 };
  const base = { y: h - my * 0.7, h: my * 0.5 };
  const L = { x: -1.6, w: 0.4 };
  const R = { x: w + 1.2, w: 0.4 };
  const LT = { ...L, ...top };
  const LB = { ...L, ...base };
  const RT = { ...R, ...top };
  const RB = { ...R, ...base };
  const flows: Flow[] = [
    { from: LT, to: RB, share: 0.42 },
    { from: RB, to: LT, share: 0.40 },
    { from: LB, to: RT, share: 0.04 },
    { from: RT, to: LB, share: 0.04 },
    { from: LT, to: RT, share: 0.03 },
    { from: RT, to: LT, share: 0.02 },
    { from: LB, to: RB, share: 0.025 },
    { from: RB, to: LB, share: 0.025 },
  ];
  return {
    w, h, lawn, radius: 0.6, trees, lamps, flows,
    crowd: Math.round(Math.max(9, Math.min(22, (w * h) / 68))),
  };
}
