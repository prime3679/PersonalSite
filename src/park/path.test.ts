import { describe, expect, it, vi } from 'vitest';
import { Crowd } from './crowd';
import { plan as lay, planted, type Path } from './layout';
import { across, even, fromLawn, lengthOf, measuredPark, meet, parkLink, read, readPark, steady, toLawn, tuck, write } from './path';
import { inTheWay, onPath, share, simulate, WEEKS, worn } from './sim';

// each of these walks half a year or more, and a shared machine takes its time
vi.setConfig({ testTimeout: 20_000 });

const lawns = { wide: lay(60, 23, 2.1, 2.8), phone: lay(25, 35.7, 1.3, 2.3), turned: lay(43.8, 21.6, 1.5, 2) };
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

  it('leaves a line that only starts beside an edge where it was drawn', () => {
    const { x, y, w, h } = lawn;
    const drawn = even([[x, y + h * 0.03], [x + w, y + h * 0.45]], 0.5);
    tuck(drawn, lawn).forEach(([a, b]) => expect(Math.abs(b - (y + h * (0.03 + (0.42 * (a - x)) / w)))).toBeLessThan(0.1));
  });

  it('leaves no ribbon of turf along an edge, and lets a line cross one', () => {
    const { x, y, w, h } = lawn;
    const along = tuck(even([[x + 5, y - 1], [x + 5, y + h - 1.7], [x + w + 1, y + h - 1.7]], 0.5), lawn);
    const gaps = along.filter(([a]) => a > x + 12 && a < x + w - 6).map(([, b]) => y + h - b);
    expect(Math.max(...gaps)).toBeLessThan(0.85);
    const through = tuck(even([[x - 1, y - 1], [x + w + 1, y + h + 1]], 0.5), lawn);
    through.forEach(([a, b]) => expect(Math.abs((b - y) / h - (a - x) / w)).toBeLessThan(0.05));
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

  it('is a path that covers half the way, wherever exactly it lies', () => {
    for (const by of [0, 0.02]) {
      const part = six(draw(p, [[0.03 + by, 0.03], [0.45 + by, 0.45]]));
      expect(part.path).toBeGreaterThan(0.7);
    }
  });

  it('is what the people on screen are walking on', () => {
    const crowd = new Crowd(p, p.trees, null);
    crowd.settle(0);
    const { plan, history } = corners;
    crowd.retrain(plan, p.trees, history);
    crowd.settle(WEEKS);
    let on = 0;
    let all = 0;
    for (let k = 0; k < 900; k++) {
      crowd.step(0.2, WEEKS);
      for (const w of crowd.walkers) {
        const { lawn } = p;
        if (w.x < lawn.x || w.x > lawn.x + lawn.w || w.y < lawn.y || w.y > lawn.y + lawn.h) continue;
        all++;
        // or beside whoever they came with
        if (plan.path!.some(([x, y]) => Math.hypot(x - w.x, y - w.y) < 1.6)) on++;
      }
    }
    expect(on / all).toBeGreaterThan(0.7);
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
    // on a phone held sideways the lawn is small and two trees fill more of it
    expect(share(history, WEEKS, 'path')).toBeLessThan(p === lawns.turned ? 0.35 : 0.15);
  });

  it('leaves no wear on the paving', () => {
    const { nx, ny, data } = corners.history;
    const [x, y] = corners.plan.path![Math.floor(corners.plan.path!.length / 2)]!;
    expect(data[WEEKS * nx * ny + Math.floor(y / 0.2) * nx + Math.floor(x / 0.2)]).toBe(0);
  });
});

describe('a path in a link', () => {
  const { lawn } = lawns.wide;
  const bent = draw(lawns.wide, [[0, 0.1], [0.4, 0.2], [0.7, 0.8], [1, 0.9]]);

  it('comes back as the line that was sent, and short enough to send', () => {
    const link = write(bent, lawn);
    expect(link.length).toBeLessThan(300);
    const back = read(`#${link}`, lawn)!.path;
    for (const [x, y] of bent) expect(Math.min(...back.map(([a, b]) => Math.hypot(a - x, b - y)))).toBeLessThan(0.5);
    expect(back[0]![0]).toBeCloseTo(bent[0]![0], 1);
    expect(back.at(-1)![1]).toBeCloseTo(bent.at(-1)![1], 1);
  });

  it('does for the next person what it did for the one who drew it', () => {
    const plan = { ...lawns.wide, path: bent };
    const again = { ...lawns.wide, path: read(write(bent, lawn), lawn)!.path };
    const six = (p: typeof plan) => share(simulate(p, p.trees), WEEKS, 'path');
    expect(Math.abs(six(plan) - six(again))).toBeLessThan(0.08);
  });

  it('carries the trees, and opens without them if it is an older one', () => {
    const line = write(bent, lawn);
    expect(read(line, lawn)!.trees).toEqual([]);
    expect(read(`#${line}&trees=120,340,560,78`, lawn)).toEqual({ path: read(line, lawn)!.path, trees: [[120, 340], [560, 78]] });
    for (const bad of ['&trees=', '&trees=1', '&trees=1,2,3', '&trees=-4,20', '&trees=20,1400', `&trees=${'1,'.repeat(11)}1`]) expect(read(line + bad, lawn), bad).toBeNull();
  });

  it('keeps the exact park, path and trees across screens without trusting sizes from the URL', () => {
    const field = measuredPark(53.1234, 22.38901, 1.9876, 2.3461);
    const line = write(bent, field.lawn);
    const trees: Path = [[504, 614], [585, 500]];
    const link = parkLink(line, trees, field);
    expect(readPark(link)).toEqual({ field, line, trees, path: read(line, field.lawn)!.path });
    expect(readPark(parkLink(line, [], field))?.trees).toEqual([]);
    expect(readPark('#' + line)?.field).toEqual(lay(48, 21, 1.65, 2.3));
    for (const invalid of ['', '1,2,3,4', '1,2', '999999,999999,500,500', '50000,25000,1000,2000&park=1,2,3,4']) {
      expect(readPark('#' + line + '&park=' + invalid)).toBeNull();
    }
  });

  it('can be written however long or far off the lawn it goes', () => {
    const scribble: Path = Array.from({ length: 900 }, (_, i) => [lawn.x + 20 + 14 * Math.sin(i * 1.7), lawn.y - 40 + (i % 60)]);
    expect(read(write(scribble, lawn), lawn)).not.toBeNull();
  });

  it('keeps a line that turns back on itself', () => {
    const hook: Path = even([[4, 6], [30, 6], [30, 9], [8, 9]], 0.5);
    const back = read(write(hook, lawn), lawn)!.path;
    expect(lengthOf(back)).toBeCloseTo(lengthOf(hook), 0);
  });

  it('is nothing at all if it is not one of ours', () => {
    for (const junk of ['', '#', '#about', '#path=', '#path=1,2', '#path=1,2,3', '#path=0,0,9999,9999', '#path=a,b,c,d', '#path=0,0,1000,1000,', `#path=${'1,'.repeat(5000)}1`]) {
      expect(read(junk, lawn), junk.slice(0, 40)).toBeNull();
    }
  });
});
