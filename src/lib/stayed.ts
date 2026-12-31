// The homepage asks what people use, so the foot of it answers for whoever is
// reading: roughly how long they stayed with each part. Nothing is stored and
// nothing is sent.

export interface Part {
  readonly name: string;
  seconds: number;
}

const FEW = 4; // seconds. less than this is only passing through
const ENOUGH = 15; // and this much altogether is worth saying something about
const LEDE = 6; // the lawn shares its screen with three lines people read first
const IDLE = 25; // without a hand on anything, and they have gone to make tea
const [TOP, FOOT] = [0.15, 0.7]; // the part of a screen people read. what is above it has been read, what is below it is waiting

/** nobody was holding a stopwatch, so no false precision */
const about = (seconds: number) => {
  if (seconds >= 90) return { n: Math.round(seconds / 60), unit: 'minutes' };
  return { n: seconds < 20 ? Math.round(seconds) : Math.round(seconds / 5) * 5, unit: 'seconds' };
};

/** “about 40 seconds with the lawn, 12 with the work, and 9 with the writing.” or nothing, for someone passing through */
export function say(parts: readonly Part[]): string {
  const stayed = parts.filter((p) => p.seconds >= FEW).sort((a, b) => b.seconds - a.seconds);
  if (stayed.reduce((sum, p) => sum + p.seconds, 0) < ENOUGH) return '';
  let last = '';
  const said = stayed.map(({ name, seconds }) => {
    const { n, unit } = about(seconds);
    const words = unit === last ? `${n} with ${name}` : `${n} ${unit} with ${name}`;
    last = unit;
    return words;
  });
  return `about ${new Intl.ListFormat('en').format(said)}.`;
}

/** where someone is, as a share of each part: how much of what they are reading is that part. nothing, if it is none of them */
export function shares(boxes: readonly { top: number; bottom: number }[], screen: number): number[] {
  const seen = boxes.map(({ top, bottom }) => Math.max(0, Math.min(bottom, screen * FOOT) - Math.max(top, screen * TOP)));
  const all = seen.reduce((sum, v) => sum + v, 0);
  return seen.map((v) => (all ? v / all : 0));
}

/** `sections` in the order they are on the page. the line is written just before `said` comes into view */
export function mount(sections: readonly { name: string; element: HTMLElement }[], said: HTMLElement) {
  const parts = sections.map(({ name }, i) => ({ name, seconds: i ? 0 : -LEDE }));
  let touched = performance.now();
  let last = touched;
  let told = false;

  setInterval(() => {
    const now = performance.now();
    const gap = Math.min(1, (now - last) / 1000);
    last = now;
    if (document.hidden || now - touched > IDLE * 1000) return;
    shares(sections.map(({ element }) => element.getBoundingClientRect()), innerHeight).forEach((share, i) => { parts[i]!.seconds += gap * share; });
    const near = said.getBoundingClientRect().top < innerHeight * 1.25;
    if (near && !told) said.lastElementChild!.textContent = say(parts);
    said.toggleAttribute('data-empty', !said.lastElementChild!.textContent);
    told = near;
  }, 250);
  for (const e of ['scroll', 'pointermove', 'pointerdown', 'keydown', 'touchmove']) addEventListener(e, () => { touched = performance.now(); }, { passive: true });
}
