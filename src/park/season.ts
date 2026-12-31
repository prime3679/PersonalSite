// What the park looks like on a day of the year, in new york.
//
// The lawn opens on the day someone opens the page, so launch is today and the
// far end of the slider is six months from now. This is only how the same ground
// looks. Nothing here reaches sim.ts or crowd.ts, so the season never decides
// where anyone walks or what the figures under the lawn say.

/** in the order the shaders count them (SPECIES in scene.ts) */
export const KINDS = ['plane', 'maple', 'locust', 'cherry', 'ginkgo'] as const;

/** the first leaf, all of them, the first to fall, the last. days, january 1 is 0 */
const LEAVES: Record<(typeof KINDS)[number], readonly [number, number, number, number]> = {
  plane: [106, 141, 312, 346],
  maple: [99, 130, 302, 330],
  locust: [111, 142, 298, 322],
  // it flowers on bare boughs
  cherry: [88, 104, 298, 320],
  // and this one lets go of everything in a week
  ginkgo: [101, 132, 311, 318],
};
/** where the colours of the leaves start and finish: spring green, or blossom, to all turned */
const SPRING = 113;
const TURNED = 295;

export interface Look {
  /** 0 spring, 1 every leaf turned */
  year: number;
  /** how many of its leaves each kind has, 0..1, in the order of KINDS */
  leaves: number[];
  /** lying snow, 0..1 */
  snow: number;
  /** how wet the thaw has left the ground, 0..1 */
  wet: number;
  /** how much of the grass is growing, 0..1 */
  green: number;
  /** what has come down and not been raked up, 0..1 */
  fallen: number;
}

const between = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** days since january 1, where the visitor is */
export const dayOf = (date: Date) =>
  Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) / 864e5);

export function look(day: number): Look {
  const d = ((day % 365) + 365) % 365;
  return {
    year: Math.max(0, Math.min(1.1, (d - SPRING) / (TURNED - SPRING))),
    leaves: KINDS.map((k) => {
      const [first, all, falling, last] = LEAVES[k];
      return between(first, all, d) * (1 - between(falling, last, d));
    }),
    // down by late december, patches by march, gone before the grass wakes up
    snow: Math.max(between(344, 360, d), 1 - between(46, 84, d)),
    wet: between(46, 62, d) * (1 - between(92, 126, d)),
    green: between(74, SPRING, d) * (1 - between(TURNED + 8, 350, d)),
    fallen: 1 - between(326, 350, d),
  };
}

/** the days the lawn is more snow than grass: the first in december, and the last in march */
export const WHITE = (() => {
  const snowed = Array.from({ length: 365 }, (_, d) => look(d).snow > 0.5);
  return [snowed.lastIndexOf(false) + 1, snowed.indexOf(false) - 1] as const;
})();
