// Puts the park on the page: sizes it, runs time, and listens.
import { Crowd } from './crowd';
import { plan as lay, planted, type Plan, type Tree } from './layout';
import { Scene, type ImageSource, type Sheets, type View } from './scene';
import { WEEKS, type History } from './sim';
import SimWorker from './sim.worker?worker';

const SECONDS = 26; // launch to six months, a week a second
const MOST_TREES = 5;
const DPR = 2;
const PIXELS = 6.5e6;

async function sheet(name: string): Promise<ImageSource> {
  const url = `/park/${name}`;
  try {
    const blob = await (await fetch(url)).blob();
    return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  }
}

/** metres on the ground per css pixel, inverted: how close we stand */
const scaleFor = (width: number) => 15.6 + Math.max(0, Math.min(1, (width - 390) / 1050)) * 8.4;

export async function mountPark(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const canvas = root.querySelector('canvas')!;
  const range = root.querySelector<HTMLInputElement>('input[type=range]')!;
  const said = root.querySelector<HTMLOutputElement>('output')!;
  const play = root.querySelector<HTMLButtonElement>('[data-play]')!;
  const playLabel = root.querySelector<HTMLElement>('[data-play-label]')!;
  const plant = root.querySelector<HTMLButtonElement>('[data-plant]')!;
  const clear = root.querySelector<HTMLButtonElement>('[data-clear]')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');

  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) return root.setAttribute('data-park', 'still');
  probe.getExtension('WEBGL_lose_context')?.loseContext();

  const files = { light: 'light.avif', alpha: 'alpha.avif', leaves: 'leaves.avif', shade: 'shade.avif' };
  const sheets = await Promise.all(Object.entries(files).map(async ([k, f]) => [k, await sheet(f)] as const));
  const scene = new Scene(canvas, Object.fromEntries(sheets) as unknown as Sheets);

  // ---- state
  let plan!: Plan;
  let view!: View;
  let scale = 24;
  let own: Tree[] = [];
  let crowd: Crowd | null = null;
  let history: History | null = null;
  let week = 0;
  let aim = 0;
  let running = !still.matches; // people and leaves move
  let season = running; // and the weeks go by
  let hold = 1.4;
  let clock = 0;
  let last = 0;
  let visible = false; // near enough the screen to draw
  let watched = false; // enough of it on screen to start the year
  let frame = 0;
  let quality = 1;
  let slow = 0;
  let fade = 0;
  const all = () => [...plan.trees, ...own];

  // ---- the simulation, off the main thread
  const worker = new SimWorker();
  let asked = 0;
  /** null when a newer question overtook this one */
  const ask = () => new Promise<History | null>((done) => {
    const id = ++asked;
    const hear = (e: MessageEvent<{ id: number; history: History }>) => {
      if (e.data.id !== id) return;
      worker.removeEventListener('message', hear);
      done(id === asked ? e.data.history : null);
    };
    worker.addEventListener('message', hear);
    worker.postMessage({ id, plan, trees: all() });
  });

  const measure = () => {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    scale = scaleFor(width);
    // the placeholder already sits where the lawn goes, so ask it
    const hold = getComputedStyle(stage, '::before');
    const over = canvas.offsetHeight;
    plan = lay(width / scale, height / scale, parseFloat(hold.left) / scale, parseFloat(hold.top) / scale);
    const up = -canvas.offsetTop;
    let dpr = Math.min(devicePixelRatio || 1, DPR) * quality;
    dpr = Math.min(dpr, Math.sqrt(PIXELS / (width * over)));
    view = {
      x: 0, y: -up / scale, w: width / scale, h: over / scale,
      pw: Math.round(width * dpr), ph: Math.round(over * dpr),
    };
  };

  const rebuild = async (fresh: boolean) => {
    measure();
    scene.arrange(plan, view);
    if (fresh) own = own.filter((t) => t.x < plan.w && t.y < plan.h);
    scene.plant(all());
    const h = await ask();
    if (!h) return;
    history = h;
    scene.remember(h);
    if (fresh || !crowd) {
      fade = 0;
      crowd = new Crowd(plan, all(), h);
      crowd.settle(week);
    }
    root.setAttribute('data-park', 'live');
    wake();
  };

  const replant = async () => {
    scene.plant(all());
    clear.hidden = own.length === 0;
    plant.disabled = own.length >= MOST_TREES;
    wake();
    const h = await ask();
    if (!h) return;
    history = h;
    scene.remember(h);
    crowd?.retrain(all(), h);
    fade = 1;
    wake();
  };

  // ---- time
  const label = () => {
    const w = Math.round(aim);
    const text = w === 0 ? 'launch' : w === WEEKS ? 'six months' : `week ${w}`;
    if (said.value !== text) said.value = text;
    range.setAttribute('aria-valuetext', text);
    range.style.setProperty('--at', String(aim / WEEKS));
    playLabel.textContent = running ? 'pause' : 'play';
    play.dataset.state = running ? 'moving' : 'still';
  };

  const tick = (now: number) => {
    frame = 0;
    const gap = last ? (now - last) / 1000 : 0.016;
    const dt = Math.min(0.05, gap);
    last = now;
    if (running) {
      clock += dt;
      crowd?.step(dt, week);
      if (season && watched) {
        if (hold > 0) hold -= dt;
        else aim = Math.min(WEEKS, aim + (dt * WEEKS) / SECONDS);
        range.value = String(Math.round(aim));
        label();
        if (aim >= WEEKS) season = false;
      }
    }
    const was = week;
    week += (aim - week) * (1 - Math.exp(-dt * 9));
    if (Math.abs(aim - week) < 0.004) week = aim;
    if (!running && was !== week) crowd?.refresh(week, week === aim);
    if (fade > 0) fade = Math.max(0, fade - dt / 3);
    scene.mix = fade * fade * (3 - 2 * fade);
    scene.draw(week, clock, crowd);

    // step down once or twice if this machine cannot keep up
    if (running && gap < 0.5) {
      slow = gap > 0.026 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 50 && quality > 0.5) {
        quality *= 0.75;
        slow = 0;
        measure();
        scene.arrange(plan, view);
      }
    }
    if (visible && (running || week !== aim || fade > 0)) wake();
    else last = 0;
  };
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  // ---- hands
  range.addEventListener('input', () => {
    aim = Number(range.value);
    season = false;
    label();
    wake();
  });
  play.addEventListener('click', () => {
    running = !running;
    if (running && aim >= WEEKS) {
      aim = 0;
      range.value = '0';
      hold = 1;
    }
    season = running;
    label();
    wake();
  });

  const room = (x: number, y: number) => {
    const { lawn } = plan;
    const inset = 1.6;
    return x > lawn.x + inset && x < lawn.x + lawn.w - inset && y > lawn.y + inset && y < lawn.y + lawn.h - inset;
  };
  const put = (x: number, y: number) => {
    if (own.length >= MOST_TREES) own.shift();
    own.push(planted(x, y));
    void replant();
  };
  stage.addEventListener('click', (e) => {
    const box = stage.getBoundingClientRect();
    const x = (e.clientX - box.left) / scale;
    const y = (e.clientY - box.top) / scale;
    const hit = own.findIndex((t) => Math.hypot(t.x - x, t.y - y) < 2.8);
    if (hit >= 0) {
      own.splice(hit, 1);
      void replant();
    } else if (room(x, y)) put(x, y);
  });
  plant.addEventListener('click', () => {
    // in the way: the most worn open ground nearest the middle
    if (!history) return;
    const { nx, ny, data } = history;
    const cell = nx * ny;
    let best = -1;
    let at: [number, number] = [plan.lawn.x + plan.lawn.w / 2, plan.lawn.y + plan.lawn.h / 2];
    for (let j = 0; j < ny; j += 2) {
      for (let i = 0; i < nx; i += 2) {
        const x = i * 0.2;
        const y = j * 0.2;
        if (!room(x, y)) continue;
        if (all().some((t) => Math.hypot(t.x - x, t.y - y) < 4.2)) continue;
        const mid = Math.hypot((x - plan.w / 2) / plan.w, (y - plan.h / 2) / plan.h);
        const v = data[WEEKS * cell + j * nx + i]! * (1.1 - mid);
        if (v > best) { best = v; at = [x, y]; }
      }
    }
    put(...at);
  });
  clear.addEventListener('click', () => {
    own = [];
    void replant();
    plant.focus();
  });

  // ---- the room it is in
  const mood = () => { scene.night = dark.matches ? 1 : 0; wake(); };
  dark.addEventListener('change', mood);
  still.addEventListener('change', () => {
    if (still.matches) { running = false; season = false; label(); }
  });
  canvas.addEventListener('webglcontextlost', () => root.setAttribute('data-park', 'still'));
  new IntersectionObserver((seen) => {
    visible = seen.at(-1)!.isIntersecting;
    if (visible) wake();
  }, { rootMargin: '80px' }).observe(stage);
  new IntersectionObserver((seen) => {
    watched ||= seen.at(-1)!.isIntersecting;
  }, { threshold: 0.35 }).observe(stage);
  let width = stage.clientWidth;
  let wait = 0;
  new ResizeObserver(() => {
    if (stage.clientWidth === width) return;
    width = stage.clientWidth;
    clearTimeout(wait);
    wait = window.setTimeout(() => void rebuild(true), 160);
  }).observe(stage);

  if (still.matches) { week = aim = WEEKS; range.value = String(WEEKS); }
  label();
  scene.night = dark.matches ? 1 : 0;
  await rebuild(true);

  if (import.meta.env.DEV) {
    Object.assign(window, {
      park: {
        scene,
        get crowd() { return crowd; },
        get plan() { return plan; },
        get history() { return history; },
        /** draw one exact moment: for looking closely */
        shot(w: number, t: number, steps = 0) {
          visible = false; running = false; season = false;
          cancelAnimationFrame(frame); frame = 0;
          aim = week = w; clock = t; range.value = String(w); label();
          crowd?.refresh(w, true);
          for (let i = 0; i < steps; i++) crowd?.step(1 / 30, w);
          scene.draw(w, t, crowd);
          return crowd?.walkers.length;
        },
      },
    });
  }
}
