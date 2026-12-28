// How finely to draw: as many pixels as the screen has, for as long as the
// machine keeps up, and never fewer than one to a css pixel.

const STEPS = [3, 2, 1.5, 1]; // pixels to a css pixel
const PLENTY = 2; // more than this is only for a machine that misses no frames
const SPAN = 45; // frames timed at once
const SLOW = 0.026; // seconds a frame
const FULL = 0.0185;
const SURE = 4; // good stretches in a row before trying more pixels
const PROVEN = 10; // and before it counts as one that can
const TRIES = 2;

export class Pace {
  private level = 0;
  private skip = SPAN; // the page is still loading, or the lawn has just changed size
  private frames = 0;
  private spent = 0;
  private good = 0;
  private lost = 0; // the finest level that was too much for it
  private tries = 0; // and how often that has been asked again
  private before = 0; // what a frame took when the pixels were last cut
  private capped = 0; // what it takes at any size

  constructor(private screen: number) {}

  /** the pixels the screen has: another window, another zoom */
  on(screen: number) { this.screen = screen; }

  get density() { return Math.min(this.screen, STEPS[this.level]!); }

  /** one more frame. true when it should be drawn at another size from here on */
  frame(gap: number) {
    if (this.skip > 0) return this.skip-- < 0;
    this.spent += gap;
    if (++this.frames < SPAN) return false;
    const each = this.spent / SPAN;
    this.frames = this.spent = 0;
    const was = this.density;
    if (this.judge(each, was), this.density === was) return false;
    this.skip = 10;
    return true;
  }

  private judge(each: number, density: number) {
    if (this.capped && each > this.capped * 0.88) return;
    this.capped = 0;
    if (this.before && each > this.before * 0.88) {
      // fewer pixels bought no speed: a phone saving its battery draws thirty
      // frames a second at any size. so not fewer than plenty, until that ends
      this.capped = each;
      this.before = 0;
      if (density < PLENTY) this.level--;
      return;
    }
    this.before = 0;
    if (each > (density > PLENTY ? FULL : SLOW)) {
      this.good = 0;
      const down = STEPS.findIndex((step) => step < density);
      if (down < 0) return;
      this.before = each;
      this.lost = this.level;
      this.level = down;
      return;
    }
    this.good = each < FULL ? this.good + 1 : 0;
    if (this.level <= this.lost && this.good >= PROVEN) this.tries = 0;
    // one bad moment is not a slow machine, so ask again
    if (!this.level || this.good < SURE || this.tries >= TRIES) return;
    this.good = 0;
    this.tries++;
    this.level--;
  }
}
