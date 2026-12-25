// People (and their dogs) as seen from straight above.
//
// A body is a couple of dozen rounded cones: two ends, two radii, a colour.
// The shader works out each one's outline, height and slope exactly, and the
// shadow is the same cones laid along the ground, so nothing is a picture and
// a step has as many in-betweens as the screen has frames.
import type { Walker } from './crowd';

/** floats per part: end, radius, end, radius, colour, spare, head, chest */
export const PART = 20;

type RGB = readonly [number, number, number];
const linear = (hex: string): RGB => {
  const c = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  return [c[0]!, c[1]!, c[2]!];
};
const set = (...hex: string[]) => hex.map(linear);
const TOPS = set('#c4c6bd', '#dcd9cf', '#2f3a44', '#3d4a3f', '#8d9aa1', '#2a2c30', '#a04a32', '#c9993c', '#54698a', '#7a6a58', '#b3ab9a', '#40464c', '#6b4a4e', '#4f6f78');
const LEGS = set('#2b3340', '#3c4654', '#1f2226', '#857a64', '#5a5f63', '#4a5566');
const HAIR = set('#1c1613', '#2a1c14', '#3b2618', '#6a4a2a', '#15120f', '#8b8780', '#a07a44', '#1a1512');
const SKIN = set('#e0b497', '#c98f6c', '#a56a46', '#7a4a30', '#573322', '#d6a37f');
const BAGS = set('#2b2f33', '#8f4a33', '#3f5a52', '#b0823c', '#4a5a78', '#6d6659');
const FUR = set('#1f1b19', '#b98f58', '#ddd2bf', '#6f4a2d', '#9c7d5c', '#48433d');
const SHOE = set('#26241f', '#d6d3c9', '#3b2f27');
const LEAD = linear('#3a3029');
const pick = (list: RGB[], r: number) => list[Math.floor((((r % 1) + 1) % 1) * list.length)]!;
const dim = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

const { sin, cos, max, min, PI } = Math;
/** metres in a full cycle of both legs */
export const STRIDE = 1.34;
export const TROT = 0.68;

class Pen {
  private c = 1;
  private s = 0;
  private x = 0;
  private y = 0;
  private k = 1;
  private occluders: number[] = [];
  constructor(readonly out: number[]) {}
  stand(w: Walker) {
    this.c = cos(w.a);
    this.s = sin(w.a);
    this.x = w.x;
    this.y = w.y;
    this.k = w.size;
  }
  at(x: number, y: number, z: number): [number, number, number] {
    const { k } = this;
    return [this.x + (x * this.c - y * this.s) * k, this.y + (x * this.s + y * this.c) * k, z * k];
  }
  /** what keeps the sun off the rest of the body */
  under(head: [number, number, number], r: number, chest: [number, number, number], q: number) {
    this.occluders = [...this.at(...head), r * this.k, ...this.at(...chest), q * this.k];
  }
  cone(ax: number, ay: number, az: number, r0: number, bx: number, by: number, bz: number, r1: number, c: RGB) {
    this.out.push(...this.at(ax, ay, az), r0 * this.k, ...this.at(bx, by, bz), r1 * this.k, ...c, 0, ...this.occluders);
  }
  line(a: [number, number, number], b: [number, number, number], r: number, c: RGB) {
    this.out.push(...a, r, ...b, r, ...c, 0, 0, 0, -9, 0.01, 0, 0, -9, 0.01);
  }
}

function person(p: Pen, w: Walker, walker: { hand?: [number, number, number] }) {
  const r = w.look;
  const top = pick(TOPS, r);
  const legs = pick(LEGS, r * 7.31);
  const hair = pick(HAIR, r * 13.7);
  const skin = pick(SKIN, r * 5.17);
  const bag = pick(BAGS, r * 3.77);
  const shoe = pick(SHOE, r * 11.3);
  const sleeve = dim(top, 0.94);
  const coat = w.kind === 1;
  const phase = (w.walked / (STRIDE * w.size)) * 2 * PI;
  const s = sin(phase);
  const reach = (coat ? 0.33 : 0.37) * min(1.12, w.pace / 1.28);
  const twist = 0.14 * s;
  const sway = 0.018 * cos(phase); // weight goes over the standing foot
  const tc = cos(twist);
  const ts = sin(twist);
  const turn = (x: number, y: number): [number, number] => [x * tc - y * ts, x * ts + y * tc + sway];
  const wide = 0.9 + ((r * 23.1) % 1) * 0.2;
  const [hx, hy] = [0.05, sway * 0.6];
  p.under([hx, hy, 1.63], 0.1, [0, sway, 1.2], 0.17);

  for (const side of [1, -1]) {
    const k = s * side;
    const y = 0.085 * side;
    const thigh = reach * k + 0.03;
    const kx = 0.44 * sin(thigh);
    const kz = 0.92 - 0.44 * cos(thigh);
    const lift = max(0, cos(phase) * side) ** 1.5 * 0.85; // the leg coming through bends
    const shin = thigh - (0.06 + lift);
    const fx = kx + 0.43 * sin(shin);
    const fz = max(0.06, kz - 0.43 * cos(shin));
    p.cone(fx - 0.07, y * 0.9, max(0.045, fz - 0.02), 0.046, fx + 0.15, y * 1.1, max(0.04, fz - 0.02 - 0.1 * lift), 0.04, shoe);
    p.cone(fx, y * 0.9, fz, 0.047, kx, y, kz, 0.062, legs);
    p.cone(kx, y, kz, 0.064, 0, y + sway, 0.92, 0.088, legs);
  }
  p.cone(0, -0.05 + sway, 0.96, 0.12, 0, 0.05 + sway, 0.96, 0.12, legs);

  const arms: (() => void)[] = [];
  for (const side of [1, -1]) {
    const swing = -0.44 * sin(phase - 0.15) * side + 0.05;
    const held = walker.hand && side === w.side ? 0.35 : swing;
    const [sx, sy] = turn(0, 0.185 * wide * side);
    const ex = sx + 0.27 * sin(held);
    const ez = 1.36 - 0.27 * cos(held);
    const ey = sy + 0.035 * side;
    const fore = held + 0.36;
    const wx = ex + 0.24 * sin(fore);
    const wz = ez - 0.24 * cos(fore);
    const wy = ey - 0.02 * side;
    if (walker.hand && side === w.side) walker.hand = p.at(wx, wy, wz);
    p.cone(wx + 0.01, wy, wz - 0.03, 0.04, wx + 0.035, wy, wz - 0.07, 0.034, skin);
    p.cone(wx, wy, wz, 0.04, ex, ey, ez, 0.05, sleeve);
    arms.push(() => p.cone(ex, ey, ez, 0.051, sx, sy, 1.37, coat ? 0.066 : 0.06, sleeve));
  }
  if (coat) {
    // the skirt of the coat opens and shuts with the stride
    const open = 0.05 * Math.abs(s);
    p.cone(-0.05 - open, sway, 0.62, 0.17, 0.05 + open, sway, 0.62, 0.17, dim(top, 0.92));
    p.cone(-0.02, -0.03 + sway, 0.8, 0.17, 0.02, 0.03 + sway, 1.05, 0.15, top);
  }
  const [bl, bt] = turn(-0.01, -0.06 * wide);
  const [cl, ct] = turn(-0.01, 0.06 * wide);
  p.cone(bl, bt, 1.16, 0.135, cl, ct, 1.16, 0.135, top);
  for (const a of arms) a();
  if (w.kind === 2) {
    const [ax, ay] = turn(-0.17, -0.062);
    const [cx, cy] = turn(-0.17, 0.062);
    p.cone(ax, ay, 1.18, 0.088, cx, cy, 1.18, 0.088, dim(bag, 0.8));
    p.cone(ax - 0.005, ay, 1.32, 0.078, cx - 0.005, cy, 1.32, 0.078, bag);
  }
  const [yx, yy] = turn(0, -0.125 * wide);
  const [zx, zy] = turn(0, 0.125 * wide);
  p.cone(yx, yy, 1.36, 0.092, zx, zy, 1.36, 0.092, top);
  if (w.kind === 2) {
    for (const side of [1, -1]) {
      const [ax, ay] = turn(-0.075, 0.105 * side);
      const [cx, cy] = turn(0.07, 0.112 * side);
      p.cone(ax, ay, 1.445, 0.017, cx, cy, 1.42, 0.017, bag);
    }
  }
  p.cone(0, hy, 1.46, 0.052, 0.03, hy, 1.54, 0.05, skin);
  if (coat) p.cone(-0.07, hy - 0.025, 1.5, 0.066, -0.06, hy + 0.025, 1.52, 0.066, dim(hair, 0.9));
  p.cone(hx + 0.012, hy, 1.6, 0.081, hx + 0.034, hy, 1.6, 0.074, skin);
  p.cone(hx - 0.045, hy, 1.655, 0.089, hx + 0.004, hy, 1.67, 0.084, hair);
}

function dog(p: Pen, w: Walker) {
  const fur = pick(FUR, w.look);
  const dark = dim(fur, 0.5);
  const phase = (w.walked / (TROT * w.size)) * 2 * PI;
  const s = sin(phase);
  const sway = 0.012 * cos(phase);
  p.under([0.41, 0, 0.62], 0.075, [0, 0, 0.44], 0.11);
  for (const [x, side, k] of [[0.16, 1, s], [-0.2, -1, s], [0.16, -1, -s], [-0.2, 1, -s]] as const) {
    const a = 0.44 * k;
    const kx = x + 0.19 * sin(a);
    const kz = 0.38 - 0.19 * cos(a);
    const fx = kx + 0.17 * sin(a - 0.25);
    const fz = max(0.03, kz - 0.17 * cos(a - 0.25));
    p.cone(fx, 0.07 * side, fz, 0.027, kx, 0.075 * side, kz, 0.033, dark);
    p.cone(kx, 0.075 * side, kz, 0.034, x, 0.07 * side, 0.4, 0.048, fur);
  }
  const wag = sin(phase * 1.7) * 0.1;
  p.cone(-0.42, wag, 0.6, 0.014, -0.27, 0, 0.49, 0.03, fur);
  p.cone(-0.2, -sway, 0.44, 0.102, 0.02, 0, 0.44, 0.098, fur);
  p.cone(0.02, 0, 0.45, 0.1, 0.17, sway, 0.46, 0.116, fur);
  p.cone(0.2, sway, 0.5, 0.082, 0.33, 0, 0.6, 0.066, fur);
  p.cone(0.262, -0.03, 0.58, 0.056, 0.262, 0.03, 0.58, 0.056, pick(BAGS, w.look * 3.1));
  p.cone(0.44, 0, 0.6, 0.044, 0.54, 0, 0.585, 0.032, fur);
  p.cone(0.37, 0, 0.63, 0.075, 0.42, 0, 0.63, 0.068, fur);
  p.cone(0.556, 0, 0.59, 0.018, 0.562, 0, 0.59, 0.018, linear('#191614'));
  for (const side of [1, -1]) p.cone(0.365, 0.05 * side, 0.68, 0.022, 0.32, 0.082 * side, 0.64, 0.026, dark);
}

/** every part of everyone, lowest first within each body */
export function pose(walkers: Walker[], out: number[]) {
  const pen = new Pen(out);
  const leads = new Map<Walker, Walker>();
  for (const w of walkers) if (w.kind === 3 && w.beside && !w.beside.gone) leads.set(w.beside, w);
  for (const w of walkers) {
    pen.stand(w);
    if (w.kind === 3) {
      dog(pen, w);
      continue;
    }
    const d = leads.get(w);
    const held: { hand?: [number, number, number] } = d ? { hand: [0, 0, 0] } : {};
    person(pen, d ? { ...w, side: d.side } : w, held);
    if (d && held.hand) {
      const neck: [number, number, number] = [d.x + cos(d.a) * 0.26 * d.size, d.y + sin(d.a) * 0.26 * d.size, 0.63 * d.size];
      const mid: [number, number, number] = [(held.hand[0] + neck[0]) / 2, (held.hand[1] + neck[1]) / 2, min(held.hand[2], neck[2]) - 0.12];
      pen.line(held.hand, mid, 0.009, LEAD);
      pen.line(mid, neck, 0.009, LEAD);
    }
  }
  return out.length / PART;
}
