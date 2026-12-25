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
}
export interface Rect { x: number; y: number; w: number; h: number }
export interface Flow { from: Rect; to: Rect; share: number }
export interface Plan {
  w: number;
  h: number;
  lawn: Rect;
  radius: number;
  trees: Tree[];
  lamps: { x: number; y: number }[];
  benches: { x: number; y: number; a: number }[];
  flows: Flow[];
  /** how many people are out at once */
  crowd: number;
}

export const speciesOf = (t: Tree) => t.name.split('-')[0] as Species;

/** A tree someone plants: low branches, so nobody walks under it. */
export const planted = (x: number, y: number): Tree => ({
  name: 'cherry-1', x, y, k: 1.06, keep: 3, turn: (x * 7.3 + y * 3.1) % 1, planted: true,
});

/**
 * w, h: the stage in metres. mx, my: pavement left on each side of the lawn.
 */
export function plan(w: number, h: number, mx: number, my: number): Plan {
  const lawn = { x: mx, y: my, w: w - 2 * mx, h: h - 2 * my };
  const right = lawn.x + lawn.w;
  const bottom = lawn.y + lawn.h;
  const wide = lawn.w > lawn.h * 1.45;
  const T = (name: Tree['name'], x: number, y: number, k: number, turn: number): Tree =>
    ({ name, x, y, k, keep: 0.9, turn });

  // off the corners on the diagonal, crowded on the two that are not on it
  const trees: Tree[] = wide
    ? [
        T('plane-1', right - 6, lawn.y + 6.2, 1, 0.35),
        T('locust-3', right - 18.4, lawn.y + 3.4, 1, 0.6),
        T('maple-1', right - 13.4, lawn.y + 10.4, 0.9, 0.85),
        T('locust-2', lawn.x + 4.2, bottom - 4.6, 1.02, 0.3),
        T('plane-4', lawn.x + 15.6, bottom - 3.4, 0.98, 0.5),
        T('ginkgo-1', lawn.x + 10.2, bottom - 11.4, 0.95, 0.1),
        T('cherry-1', lawn.x + 24.6, bottom - 5.2, 1, 0.4),
      ]
    : [
        T('plane-1', right - 3.2, lawn.y + 4.8, 0.84, 0.35),
        T('maple-3', right - 2, lawn.y + 13, 0.78, 0.8),
        T('locust-2', lawn.x + 2.6, bottom - 3.2, 0.86, 0.3),
        T('ginkgo-1', lawn.x + 2.4, bottom - 11.2, 0.86, 0.1),
      ];
  if (lawn.w > 66) {
    trees.push(T('ginkgo-1', lawn.x + lawn.w * 0.42, lawn.y + 2.2, 0.98, 0.45));
    trees.push(T('locust-3', lawn.x + lawn.w * 0.72, bottom - 1.6, 0.94, 0.75));
  }

  const lamps: Plan['lamps'] = [];
  const run = wide ? 11 : 8;
  const across = Math.max(2, Math.round(lawn.w / run));
  for (let i = 0; i <= across; i++) {
    lamps.push({ x: lawn.x + (lawn.w * i) / across, y: bottom + my * 0.36 });
  }
  const down = Math.max(1, Math.round(lawn.h / run));
  for (let i = 0; i < down; i++) lamps.push({ x: lawn.x - mx * 0.36, y: lawn.y + (lawn.h * (i + 0.15)) / down });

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
    w, h, lawn, radius: 0.6, trees, lamps, benches: [], flows,
    crowd: Math.round(Math.max(9, Math.min(22, (w * h) / 68))),
  };
}
