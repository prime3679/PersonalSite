// A path someone draws: from a wobbly hand to a line you could pave.
import { PAVED, type Path, type Rect } from './layout';

type Point = [number, number];
const { hypot, max, min } = Math;

export const lengthOf = (p: Path) => p.reduce((sum, [x, y], i) => sum + (i ? hypot(x - p[i - 1]![0], y - p[i - 1]![1]) : 0), 0);

/** the same line in even steps */
export function even(path: Path, step: number): Path {
  const total = lengthOf(path);
  if (total < 1e-6) return path.slice(0, 1);
  const n = max(1, Math.round(total / step));
  const out: Path = [path[0]!];
  let i = 1;
  let done = 0;
  for (let k = 1; k < n; k++) {
    const want = (total * k) / n;
    for (;;) {
      const [ax, ay] = path[i - 1]!;
      const [bx, by] = path[i]!;
      const l = hypot(bx - ax, by - ay);
      if (done + l >= want || i === path.length - 1) {
        const t = l ? min(1, (want - done) / l) : 0;
        out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
        break;
      }
      done += l;
      i++;
    }
  }
  out.push(path.at(-1)!);
  return out;
}

/** a line that runs beside the edge is laid at the edge: nobody mows a ribbon of grass */
export function tuck(path: Path, lawn: Rect, ribbon = 1.05): Path {
  const p = path.map((q): Point => [...q]);
  for (const [axis, edge, inward] of [[0, lawn.x, 1], [0, lawn.x + lawn.w, -1], [1, lawn.y, 1], [1, lawn.y + lawn.h, -1]] as const) {
    let from = -1;
    let last = -1;
    const lay = () => {
      // coming in or going out through the edge is not running beside it
      const drift = from < 0 ? 0 : Math.abs(p[last]![axis] - p[from]![axis]) / (last - from || 1);
      if (from >= 0 && last - from >= 10 && drift < 0.09) for (let i = from; i <= last; i++) p[i]![axis] = edge + inward * PAVED * 0.7;
      from = -1;
    };
    p.forEach((q, i) => {
      const gap = (q[axis] - edge) * inward;
      if (gap > -PAVED && gap < PAVED + ribbon) { if (from < 0) from = i; last = i; }
      else if (from >= 0 && i - last > 8) lay();
    });
    lay();
  }
  return steady(p, 0.5, 4);
}

/** takes the shake out of a hand and leaves the corners it meant */
export function steady(path: Path, step = 0.5, passes = 3): Path {
  let p = even(path, step);
  for (let k = 0; k < passes; k++) {
    p = p.map(([x, y], i): Point => {
      if (!i || i === p.length - 1) return [x, y];
      const a = p[i - 1]!;
      const b = p[i + 1]!;
      return [(a[0] + 2 * x + b[0]) / 4, (a[1] + 2 * y + b[1]) / 4];
    });
  }
  return p;
}

/** a line that stops just short of the edge was meant to reach it: straight on if it was heading there, or else the nearest way */
export function meet(path: Path, lawn: Rect, near = 2.6, past = 1): Path {
  const end = (line: Path): Point | null => {
    const [x, y] = line.at(-1)!;
    const [px, py] = line.at(-min(line.length, 6))!;
    const gaps = [x - lawn.x, lawn.x + lawn.w - x, y - lawn.y, lawn.y + lawn.h - y];
    const gap = min(...gaps);
    if (gap < 0 || gap > near) return null;
    const l = hypot(x - px, y - py) || 1;
    const go: Point = [(x - px) / l, (y - py) / l];
    const ahead = min(...[-go[0], go[0], -go[1], go[1]].map((v, i) => (v > 0.01 ? gaps[i]! / v : Infinity)));
    if (ahead < near * 1.6) return [x + go[0] * (ahead + past), y + go[1] * (ahead + past)];
    const side = gaps.indexOf(gap);
    return [
      side === 0 ? lawn.x - past : side === 1 ? lawn.x + lawn.w + past : x,
      side === 2 ? lawn.y - past : side === 3 ? lawn.y + lawn.h + past : y,
    ];
  };
  const a = end([...path].reverse());
  const b = end(path);
  return [...(a ? [a] : []), ...path, ...(b ? [b] : [])];
}

/** how much of a line is on the lawn */
export const across = (path: Path, { x, y, w, h }: Rect) =>
  lengthOf(path) && even(path, 0.25).filter(([a, b]) => a > x && a < x + w && b > y && b < y + h).length * 0.25;

/** metres to parts of the lawn and back, so a path survives a change of window */
export const toLawn = (path: Path, { x, y, w, h }: Rect): Path => path.map(([a, b]) => [(a - x) / w, (b - y) / h]);
export const fromLawn = (path: Path, { x, y, w, h }: Rect): Path => path.map(([a, b]) => [x + a * w, y + b * h]);
