import { describe, expect, it } from 'vitest';
import { plan as lay, planted, type Path } from './layout';
import { across, even, fromLawn, lengthOf, meet, steady, toLawn } from './path';
import { inTheWay, onPath, share, simulate, WEEKS, worn } from './sim';

const lawns = { wide: lay(60, 23, 2.1, 2.8), phone: lay(25, 35.7, 1.3, 2.3) };
const draw = (p: (typeof lawns)['wide'], points: Path): Path => steady(meet(even(fromLawn(points, p.lawn), 0.5), p.lawn));

describe('a drawn line', () => {
  const { lawn } = lawns.wide;

  it('is evened out without losing its ends', () => {
    const line = even([[0, 0], [3, 0], [3, 4]], 0.5);
    expect(line[0]).toEqual([0, 0]);
    expect(line.at(-1)).toEqual([3, 4]);
    expect(lengthOf(line)).toBeCloseTo(7, 0);
    const shaky: Path = Array.from({ length: 60 }, (_, i) => [i * 0.3, i % 2 ? 0.2 : -0.2]);
    const calm = steady(shaky);
    expect(Math.max(...calm.slice(3, -3).map(([, y]) => Math.abs(y)))).toBeLessThan(0.1);
  });

  it('reaches the edge it nearly touched, and stays put in the middle', () => {
    const line = meet([[lawn.x + 1, lawn.y + 8], [lawn.x + 20, lawn.y + 8]], lawn);
    expect(line[0]![0]).toBeLessThan(lawn.x);
    expect(line.at(-1)![0]).toBeCloseTo(lawn.x + 20);
  });

  it('carries straight on through an edge near a corner', () => {
    const { x, y, w } = lawn;
    const line = meet([[x + w - 21, y + 7.5], [x + w - 1, y + 1.5]], lawn);
    const [ax, ay] = line.at(-2)!;
    const [bx, by] = line.at(-1)!;
    expect(bx).toBeGreaterThan(x + w);
    expect((by - ay) / (bx - ax)).toBeCloseTo(-6 / 20);
  });

  it('counts only what is on the lawn, and survives a change of window', () => {
    expect(across([[lawn.x - 10, lawn.y + 5], [lawn.x + 10, lawn.y + 5]], lawn)).toBeCloseTo(10, 0);
    const line: Path = [[lawn.x + 3, lawn.y + 2], [lawn.x + 9, lawn.y + 7]];
    fromLawn(toLawn(line, lawn), lawn).flat().forEach((v, i) => expect(v).toBeCloseTo(line.flat()[i]!));
  });
});

// the number under the lawn has to be earned: a good plan is used, a bad one is
// not, and nothing in the code knows which is which
describe.each(Object.entries(lawns))('what people still use, %s lawn', (_, p) => {
  const six = (path?: Path) => {
    const plan = { ...p, path };
    const history = simulate(plan, p.trees);
    return { plan, history, path: share(history, WEEKS, 'path'), grass: share(history, WEEKS, 'grass') };
  };
  const corners = six(draw(p, [[0.03, 0.03], [0.97, 0.97]]));
  const square = six(draw(p, [[0.06, 0.02], [0.06, 0.92], [0.98, 0.92]]));

  it('is a path that goes where they are going', () => {
    expect(corners.path).toBeGreaterThan(0.7);
    expect(corners.grass).toBeLessThan(0.2);
  });

  it('is not a path that goes round', () => {
    expect(square.path).toBeLessThan(0.15);
    expect(square.grass).toBeGreaterThan(0.7);
    expect(share(square.history, 1, 'path')).toBeGreaterThan(square.path);
  });

  it('is the line they wore themselves, once it is paved', () => {
    expect(worn(square.plan, square.history, p.trees, 0)).toBeNull();
    const line = worn(square.plan, square.history, p.trees, WEEKS)!;
    expect(six(steady(meet(line, p.lawn))).path).toBeGreaterThan(square.path + 0.5);
  });

  it('is not won back by standing trees in the way', () => {
    let trees = p.trees;
    let { history } = square;
    for (let n = 0; n < 2; n++) {
      const [x, y] = inTheWay(square.plan, history, trees);
      expect(onPath(square.plan.path, x, y)).toBe(false);
      trees = [...trees, planted(x, y, trees)];
      history = simulate(square.plan, trees);
    }
    expect(share(history, WEEKS, 'path')).toBeLessThan(0.15);
  });

  it('leaves no wear on the paving', () => {
    const { nx, ny, data } = corners.history;
    const [x, y] = corners.plan.path![Math.floor(corners.plan.path!.length / 2)]!;
    expect(data[WEEKS * nx * ny + Math.floor(y / 0.2) * nx + Math.floor(x / 0.2)]).toBe(0);
  });
});
