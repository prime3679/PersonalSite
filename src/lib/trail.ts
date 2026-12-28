// The margin of an essay wears where you read it. Nothing is stored and nothing
// is sent: close the page and the grass has grown back.

/** how long someone has been at each part of a text, from what was on their screen and for how long */
export class Trail {
  /** seconds spent, per part */
  readonly spent: Float32Array;
  /** 0..1, how bare the ground is */
  readonly wear: Float32Array;

  /** `usual` is the seconds each part takes someone reading steadily */
  constructor(readonly parts: number, readonly usual = 1) {
    this.spent = new Float32Array(parts);
    this.wear = new Float32Array(parts);
  }

  /**
   * `seconds` with parts `from`..`to` on screen. people read a little above the
   * middle of it, so that is where most of the time goes. `sure` is false once the end is on
   * screen: people stop scrolling there, so where they are is anyone's guess
   */
  stay(seconds: number, from: number, to: number, screen: number, sure = true) {
    const a = Math.max(0, Math.floor(from));
    const b = Math.min(this.parts - 1, Math.ceil(to));
    const eye = from + screen * EYE;
    const spread = screen * 0.17;
    let sum = 0;
    const near = (i: number) => Math.exp(-(((i - Math.max(a, Math.min(b, eye))) / spread) ** 2) / 2);
    for (let i = a; i <= b; i++) sum += near(i);
    for (let i = 0; i < this.parts; i++) {
      const t = i >= a && i <= b && sum ? (seconds * near(i)) / sum : 0;
      if (sure) this.spent[i]! += t;
      const w = this.wear[i]!;
      // bare ground is slow to come back, a few steps are soon gone
      this.wear[i] = Math.max(0, w + (1 - w) * (1 - Math.exp((-t / this.usual) * WEARING)) - seconds * REGROWTH * w * (1 - 0.8 * w));
    }
  }
}
const EYE = 0.42;
const WEARING = 0.5;
const REGROWTH = 0.0015;

/** the paragraph someone stayed at longest for its length, if there is one that stands out. never the first: that is where a page waits to be read. nor one beside a picture, whose time runs over onto it */
export function longest(parts: { words: number; seconds: number; beside?: boolean }[]): number | null {
  const words = parts.reduce((n, p) => n + p.words, 0);
  const seconds = parts.reduce((n, p) => n + p.seconds, 0);
  // someone who scrolled through has not read it
  if (seconds < words / READING * 0.4) return null;
  // the odd short line is not a place to stop, only somewhere the eye rested
  const pace = parts.map((p, i) => (i && !p.beside && p.words >= 12 ? p.seconds / (p.words + 12) : 0));
  const most = Math.max(...pace);
  const usual = pace.filter(Boolean).sort((a, b) => a - b)[pace.filter(Boolean).length >> 1] ?? 0;
  return usual && most >= usual * 1.35 ? pace.indexOf(most) : null;
}
const READING = 250 / 60; // words a second

/** the same scatter for the same spot, 0..1 */
const grain = (x: number, y: number) => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
/** and a softer one, in clumps */
const clump = (x: number, y: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = (x - i) ** 2 * (3 - 2 * (x - i));
  const b = (y - j) ** 2 * (3 - 2 * (y - j));
  return (grain(i, j) * (1 - a) + grain(i + 1, j) * a) * (1 - b) + (grain(i, j + 1) * (1 - a) + grain(i + 1, j + 1) * a) * b;
};
const PART = 6; // css pixels
const IDLE = 25; // seconds without a hand on anything, and they have gone to make tea

export function mount(prose: HTMLElement, canvas: HTMLCanvasElement, said: HTMLElement) {
  const blocks = [...prose.children].filter((n): n is HTMLElement => n instanceof HTMLParagraphElement);
  const to = canvas.getContext('2d');
  if (!to || blocks.length < 4) return;
  let trail = new Trail(1);
  let height = 0;
  let touched = performance.now();
  let last = 0;
  let ending = false;

  const words = prose.textContent!.trim().split(/\s+/).length;
  let k = 1;
  let lasting = new Float32Array(0); // how much wear each pixel takes before it is bare

  const size = () => {
    k = Math.min(devicePixelRatio || 1, 2);
    height = prose.offsetHeight;
    const parts = Math.ceil(height / PART);
    const next = new Trail(parts, words / READING / parts);
    // the same text on a different width: what was worn stays worn
    for (let i = 0; i < parts; i++) {
      const was = Math.min(trail.parts - 1, Math.floor((i / parts) * trail.parts));
      next.wear[i] = trail.wear[was]!;
      next.spent[i] = trail.spent[was]! * (trail.parts / parts);
    }
    trail = next;
    canvas.style.height = `${height}px`;
    const w = (canvas.width = Math.round(canvas.clientWidth * k));
    const h = (canvas.height = Math.round(height * k));
    lasting = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      const y = j / k;
      const middle = 0.5 + 0.09 * (Math.sin(y * 0.0127) + 0.6 * Math.sin(y * 0.031 + 2));
      for (let i = 0; i < w; i++) {
        const x = i / k;
        const off = Math.abs((i + 0.5) / w - middle) / 0.36;
        lasting[j * w + i] = 0.04 + off * off * 0.8 + (off > 1 ? 1 : 0) + 0.42 * clump(x / 5, y / 7) + 0.4 * grain(i, j);
      }
    }
    draw(0, height);
  };

  const draw = (from = 0, to_ = height) => {
    const w = canvas.width;
    const a = Math.max(0, Math.floor(from * k));
    const b = Math.min(canvas.height, Math.ceil(to_ * k));
    if (b <= a || !w) return;
    const [red, green, blue] = getComputedStyle(canvas).color.match(/[\d.]+/g)!.map(Number);
    const image = to.createImageData(w, b - a);
    const { data } = image;
    for (let j = a; j < b; j++) {
      const at = Math.max(0, (j + 0.5) / k / PART - 0.5);
      const i = Math.floor(at);
      const near = trail.wear[i]!;
      const wear = near + ((trail.wear[i + 1] ?? near) - near) * (at - i);
      if (wear < 0.02) continue;
      for (let x = 0; x < w; x++) {
        const bare = (wear * 1.3 - lasting[j * w + x]!) * 3;
        if (bare <= 0) continue;
        const q = ((j - a) * w + x) * 4;
        data[q] = red!;
        data[q + 1] = green!;
        data[q + 2] = blue!;
        data[q + 3] = Math.min(1, bare) * 200;
      }
    }
    to.putImageData(image, 0, a);
  };

  const tell = () => {
    const box = prose.getBoundingClientRect();
    // only what has been read by now: the rest would look like something hurried past
    const read = blocks.filter((p) => p.getBoundingClientRect().bottom < innerHeight * EYE);
    const parts = read.map((p) => {
      const at = p.getBoundingClientRect();
      const a = Math.floor((at.top - box.top) / PART);
      const b = Math.ceil((at.bottom - box.top) / PART);
      const beside = [p.previousElementSibling, p.nextElementSibling].some((n) => n?.localName === 'figure');
      return { beside, words: p.textContent!.trim().split(/\s+/).length, seconds: trail.spent.slice(a, b).reduce((n, v) => n + v, 0) };
    });
    const i = longest(parts);
    if (i === null) return said.replaceChildren();
    const p = read[i]!;
    const words = p.textContent!.trim().split(/\s+/);
    p.id ||= `p${i + 1}`;
    const link = Object.assign(document.createElement('a'), { href: `#${p.id}`, textContent: `“${words.slice(0, 6).join(' ').replace(/[.,;:?!]+$/, '')}${words.length > 6 ? '…' : ''}”` });
    // where on the screen their eyes were is a guess, good to a paragraph either way
    said.replaceChildren('up to here you stayed longest around ', link, '. nothing is saved or sent.');
  };

  const tick = () => {
    const now = performance.now();
    const gap = Math.min(1, (now - last) / 1000);
    last = now;
    if (document.hidden || now - touched > IDLE * 1000) return;
    const box = prose.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    const end = box.bottom < innerHeight * 1.1;
    trail.stay(gap, -box.top / PART, (innerHeight - box.top) / PART, innerHeight / PART, !end);
    draw(-box.top, innerHeight - box.top);
    // said just before it comes into view, so nothing moves under the reader
    if (end && !ending) tell();
    ending = end;
  };

  for (const e of ['scroll', 'pointermove', 'pointerdown', 'keydown', 'touchmove']) addEventListener(e, () => { touched = performance.now(); }, { passive: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => draw());
  new ResizeObserver(() => { if (prose.offsetHeight !== height) size(); }).observe(prose);
  last = performance.now();
  setInterval(tick, 250);
}
