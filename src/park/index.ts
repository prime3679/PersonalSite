// Puts the park on the page: sizes it, runs time, and listens.
import { Crowd } from './crowd';
import { plan as lay, planted, type Plan, type Tree } from './layout';
import { Scene, type ImageSource, type Sheets, type View } from './scene';
import { inTheWay, room, WEEKS, type History } from './sim';
import SimWorker from './sim.worker?worker';

const SECONDS = 26; // launch to six months, a week a second
const MOST_TREES = 5;
const DPR = 2;
const PIXELS = 6.5e6;

async function sheet(name: string): Promise<ImageSource> {
  // avif, or webp where that will not decode
  for (const url of [`/park/${name}.avif`, `/park/${name}.webp`]) {
    const got = await fetch(url).catch(() => null);
    if (!got?.ok) continue;
    const blob = await got.blob();
    try {
      return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      const img = new Image();
      img.src = url;
      if (await img.decode().then(() => true, () => false)) return img;
    }
  }
  throw new Error(`${name} would not load`);
}

/** css pixels per metre: how close we stand. a shallow window stands further back, so the lawn keeps its depth */
const scaleFor = (width: number, lawn: number) => {
  const wide = 15.6 + Math.max(0, Math.min(1, (width - 390) / 1050)) * 8.4 + Math.max(0, Math.min(1, (width - 1920) / 640)) * 6;
  return Math.max(15.6, Math.min(wide, lawn / 17.5));
};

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

  const sheets = await Promise.all(['light', 'alpha', 'leaves', 'shade'].map(async (name) => [name, await sheet(name)] as const));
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
  // frames timed at this size, after a first stretch that does not count
  let timed = -45;
  let spent = 0;
  let before = 0;
  let settled = false;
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
    // the placeholder already sits where the lawn goes, so ask it
    const hold = getComputedStyle(stage, '::before');
    scale = scaleFor(width, height - 2 * parseFloat(hold.top));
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
    clear.toggleAttribute('data-idle', own.length === 0);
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

  // draw fewer pixels if this machine cannot keep up, never fewer than one to
  // a css pixel. if that buys no speed, take it back: a phone saving its
  // battery draws thirty frames a second at any size
  const pace = (gap: number) => {
    timed++;
    if (timed > 0) spent += gap;
    if (timed < 45) return;
    const each = spent / timed;
    timed = spent = 0;
    const size = (to: number) => {
      quality = to;
      measure();
      scene.arrange(plan, view);
    };
    if (before && each > before * 0.88) {
      settled = true;
      size(quality / 0.75);
    } else if (each > 0.026 && Math.min(devicePixelRatio || 1, DPR) * quality * 0.75 >= 1) {
      before = each;
      size(quality * 0.75);
    } else before = 0;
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
    if (own.some((t) => t.grown! < 1)) {
      // a sapling, then a tree: quick at first, slowing as it fills out
      for (const t of own) t.grown = t.grown! > 0.995 ? 1 : 1 - (1 - t.grown!) * Math.exp(-dt * 4.5);
      scene.plant(all());
    }
    if (fade > 0) fade = Math.max(0, fade - dt / 3);
    scene.mix = fade * fade * (3 - 2 * fade);
    scene.draw(week, clock, crowd);

    if (running && !settled && last && gap < 0.5) pace(gap);
    if (visible && (running || week !== aim || fade > 0 || own.some((t) => t.grown! < 1))) wake();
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

  const put = (x: number, y: number) => {
    if (own.length >= MOST_TREES) own.shift();
    own.push({ ...planted(x, y, all()), grown: still.matches ? 1 : 0.25 });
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
    } else if (room(plan, x, y)) put(x, y);
  });
  plant.addEventListener('click', () => {
    if (history) put(...inTheWay(plan, history, all()));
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
