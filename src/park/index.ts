// Puts the park on the page: sizes it, runs time, and listens.
import { Crowd } from './crowd';
import { plan as lay, planted, type Path, type Plan, type Tree } from './layout';
import { across, fromLawn, meet, parts, place, read, steady, toLawn, tuck, write } from './path';
import { Scene, type ImageSource, type Sheets, type View } from './scene';
import { inTheWay, onPath, room, share, WEEKS, worn, type History } from './sim';
import SimWorker from './sim.worker?worker';

const SECONDS = 20; // launch to six months
const HURRY = 15; // the same for a path someone is waiting to hear about
const SHORTEST = 4; // metres of lawn a line has to cross to be a path
const LONGEST = 300; // and how much paving there is
const CHANGE = 10; // points. less than this is the luck of who came that week
const MOST_TREES = 5;
const SPARE = 6; // frames drawn after everything has stopped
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

const history_ = globalThis.history; // `history` in here is the lawn's

export async function mountPark(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const canvas = root.querySelector('canvas')!;
  const range = root.querySelector<HTMLInputElement>('input[type=range]')!;
  const said = root.querySelector<HTMLOutputElement>('output')!;
  const play = root.querySelector<HTMLButtonElement>('[data-play]')!;
  const playLabel = root.querySelector<HTMLElement>('[data-play-label]')!;
  const plant = root.querySelector<HTMLButtonElement>('[data-plant]')!;
  const clear = root.querySelector<HTMLButtonElement>('[data-clear]')!;
  const walked = root.querySelector<HTMLButtonElement>('[data-walked]')!;
  const draw = root.querySelector<HTMLButtonElement>('[data-draw]')!;
  const pen = root.querySelector<HTMLButtonElement>('[data-pen]')!;
  const send = root.querySelector<HTMLButtonElement>('[data-send]')!;
  const note = root.querySelector<HTMLElement>('[data-note]')!;
  const told = root.querySelector<HTMLElement>('[data-told]')!;
  const use = root.querySelector<SVGPathElement>('[data-use]')!;
  const opening = note.textContent!;
  const view_ = canvas.getAttribute('aria-label')!;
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
  let drawn: string | null = null; // as it is written in a link
  let theirs = false; // it was paved where people already walked
  let sent = false; // it came with the link that opened the page
  let mine = -1; // how many used the one before it, if that was drawn by hand
  let waiting = false; // for the first six months of a new path
  let crowd: Crowd | null = null;
  let history: History | null = null;
  let week = 0;
  let aim = 0;
  let running = !still.matches; // people and leaves move
  let season = running; // and the weeks go by
  let seen = 0; // the furthest week looked at since this path was laid
  let hold = 1.4;
  let clock = 0;
  let last = 0;
  let visible = false; // near enough the screen to draw
  let watched = false; // enough of it on screen to start the year
  let frame = 0;
  let over = 0; // frames since everything stopped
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
  // without it nothing here can be answered
  worker.addEventListener('error', () => root.setAttribute('data-park', 'still'));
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
    const tall = canvas.offsetHeight;
    plan = lay(width / scale, height / scale, parseFloat(hold.left) / scale, parseFloat(hold.top) / scale);
    if (drawn) plan.path = read(drawn, plan.lawn)!.path;
    const up = -canvas.offsetTop;
    let dpr = Math.min(devicePixelRatio || 1, DPR) * quality;
    dpr = Math.min(dpr, Math.sqrt(PIXELS / (width * tall)));
    view = {
      x: 0, y: -up / scale, w: width / scale, h: tall / scale,
      pw: Math.round(width * dpr), ph: Math.round(tall * dpr),
    };
  };

  const rebuild = async (fresh: boolean) => {
    // a line under the hand is lost when the lawn changes shape. an end already put down is not
    if (stroke && !ready) give();
    stroke = null;
    hand = -1;
    if (aside) scene.swap();
    aside = false;
    const held = plan && toLawn([anchor ?? spot, spot], plan.lawn);
    measure();
    scene.arrange(plan, view);
    for (const t of own) [[t.x, t.y]] = place([t.at!], plan.lawn) as [[number, number]];
    scene.plant(all());
    if (plan.path) scene.pave(plan.path);
    if (held) {
      const [end, now] = fromLawn(held, plan.lawn);
      spot = now!;
      if (anchor) {
        putBy();
        anchor = end!;
        scene.pave([anchor, anchor], true);
      }
      if (!pen.hidden) point();
    }
    // everyone is standing where the last lawn was
    crowd = null;
    wake();
    const h = await ask();
    if (!h) return;
    learn(h);
    if (fresh || !crowd) {
      fade = 0;
      settle();
    }
    root.setAttribute('data-park', 'live');
    wake();
  };

  /** nobody is moving, so put everyone where they would be */
  const settle = (at = week) => {
    crowd = new Crowd(plan, all(), history);
    crowd.settle(at);
  };

  const learn = (h: History) => {
    history = h;
    waiting = false;
    scene.remember(h);
    chart();
    label();
  };

  const replant = async () => {
    scene.plant(all());
    address();
    clear.toggleAttribute('data-idle', !own.length && !drawn);
    plant.disabled = own.length >= MOST_TREES;
    wake();
    const h = await ask();
    if (!h) return;
    learn(h);
    if (running) crowd?.retrain(plan, all(), h);
    else settle();
    fade = 1;
    wake();
  };

  // ---- time
  const label = () => {
    const w = Math.round(aim);
    const text = w === 0 ? 'launch' : w === WEEKS ? 'six months' : `week ${w}`;
    if (said.value !== text) said.value = text;
    range.setAttribute('aria-valuetext', text);
    seen = Math.max(seen, aim);
    range.parentElement!.style.setProperty('--at', String(aim / WEEKS));
    range.parentElement!.style.setProperty('--seen', String(seen / WEEKS));
    playLabel.textContent = running ? 'pause' : 'play';
    play.dataset.state = running ? 'moving' : 'still';
    speak(w);
  };

  // ---- what came of it
  const say = (text: string) => { if (note.textContent !== text) note.textContent = text; };
  const some = (n: number) => (n ? `${n}%` : 'nobody');
  const named = () => (theirs ? 'the path they chose' : sent ? 'this path' : 'your path');
  let telling = 0;
  let heard = '';
  /** for a screen reader. `after` lets it finish with whatever the focus has just landed on */
  const tell = (text: string, after = 0) => {
    clearTimeout(telling);
    if (after) telling = window.setTimeout(() => { told.textContent = text; }, after);
    else told.textContent = text;
  };
  const speak = (w: number) => {
    const of = (at: number, what: 'path' | 'grass') => Math.round(share(history!, at, what) * 100);
    // worth paving once enough people have shown where
    const shown = !waiting && !!history && w >= WEEKS / 2 && of(w, 'grass') >= 40;
    if (!shown && document.activeElement === walked) draw.focus();
    walked.toggleAttribute('data-idle', !shown);
    if (ready) return say(short ? 'too short. go right across.' : anchor ? 'now the other end.' : 'draw a line across the lawn.');
    if (!drawn) {
      if (w < 3 || !history) return say(opening);
      if (w < 9) return say('people cross, the grass wears, others follow.');
      if (own.length) return say(`${of(w, 'grass')}% cut across anyway. where would you put a path?`);
      if (w < 16) return say(`${of(w, 'grass')}% cut across the grass.`);
      // what they need to know to answer it, for anyone who came in at the end
      return say('most go corner to corner. where would you put a path?');
    }
    const it = named();
    if (!w || waiting || !history) return say(`${it} is open.`);
    const now = of(w, 'path');
    if (w < WEEKS) return say(now ? `${now}% take ${it}.` : `nobody takes ${it}.`);
    const then = of(1, 'path');
    if (theirs) say(`${some(now)} still ${now ? 'take' : 'takes'} ${it}.${mine < 0 ? '' : ` ${some(mine)} took yours.`}`);
    else if (!now) say(then ? `nobody takes ${it} now, down from ${then}% at launch.` : history.used.some((u) => u.path) ? `nobody takes ${it} now.` : `nobody ever took ${it}.`);
    else if (now - then >= CHANGE) say(`${now}% take ${it} now, up from ${then}% at launch.`);
    else say(`${now}% still take ${it}${then - now >= CHANGE ? `, down from ${then}% at launch` : ''}.`);
    if (heard !== note.textContent) tell((heard = note.textContent!), 700);
  };
  /** use of the path, week by week, along the slider */
  const chart = () => {
    root.toggleAttribute('data-laid', !!drawn);
    if (!drawn || !history) return;
    const line = Array.from({ length: WEEKS + 1 }, (_, w) => `${w} ${(100 - share(history!, w, 'path') * 100).toFixed(1)}`);
    use.setAttribute('d', `M${line.join('L')}`);
    use.nextElementSibling!.setAttribute('d', `M0 100L${line.join('L')}L${WEEKS} 100Z`);
  };

  // ---- drawing a path
  let ready = false; // the button has been pressed: a finger draws instead of scrolling
  let anchor: [number, number] | null = null; // one end, when the ends are given one at a time
  let stroke: Path | null = null;
  let hand = -1;
  let from: [number, number] = [0, 0];
  let tip: [number, number] = [0, 0];
  let drew = false;
  let long = 0;
  let short = false; // the last line did not get anywhere
  let aside = false; // a new line is being drawn, and the path before it is only put by
  const putBy = () => {
    if (aside) scene.swap();
    scene.unpave();
    aside = true;
    short = false;
  };
  let spot: [number, number] = [0, 0]; // where the keyboard's pen is
  const spotOf = (e: { clientX: number; clientY: number }): [number, number] => {
    const box = stage.getBoundingClientRect();
    return [(e.clientX - box.left) / scale, (e.clientY - box.top) / scale];
  };
  const sit = () => {
    ready = short = false;
    root.removeAttribute('data-ready');
    anchor = stroke = null;
    hand = -1;
    root.removeAttribute('data-drawing');
    tell('');
    draw.textContent = 'draw a path';
    if (document.activeElement === pen) draw.focus();
    pen.hidden = true;
  };
  /** changed their mind: the path that was there is still there */
  const give = () => {
    if (aside) scene.swap();
    aside = false;
    sit();
    label();
    wake();
  };
  /** `link` when it came with one */
  const open = async (line: Path, how: 'drawn' | 'walked' | 'sent' = 'drawn', link = '') => {
    if (across(line, plan.lawn) < SHORTEST) {
      if (!ready) return give();
      // still drawing: say so, and let them have another go
      if (aside) scene.swap();
      aside = false;
      anchor = null;
      short = true;
      label();
      return wake();
    }
    // what is laid is what a link would say, so it does the same for the next person
    drawn = link || write(tuck(steady(meet(line, plan.lawn)), plan.lawn), plan.lawn);
    const { path } = read(drawn, plan.lawn)!;
    sit();
    aside = false;
    theirs = how === 'walked';
    sent = how === 'sent';
    if (!theirs) mine = -1;
    canvas.setAttribute('aria-label', `A lawn seen from directly above, with a path paved across it ${theirs ? 'where people had worn the grass' : sent ? 'where someone drew it' : 'where you drew it'}.`);
    plan.path = path;
    if (!sent) own = own.filter((t) => !onPath(path, t.x, t.y));
    address();
    plant.disabled = own.length >= MOST_TREES;
    scene.plant(all());
    scene.pave(path);
    clear.removeAttribute('data-idle');
    send.removeAttribute('data-idle');
    waiting = true;
    aim = still.matches ? WEEKS : 0;
    seen = 0;
    running = season = !still.matches;
    range.value = String(aim);
    hold = 0.9;
    heard = '';
    tell(`${named()} is open.`, 700);
    label();
    wake();
    const h = await ask();
    if (!h) return;
    learn(h);
    fade = 0;
    if (still.matches) {
      week = aim;
      settle();
    } else crowd?.retrain(plan, all(), h);
    wake();
  };
  const begin = (at: [number, number]) => {
    anchor = null;
    putBy();
    stroke = [at];
    long = 0;
    tip = at;
    drew = true;
    root.setAttribute('data-drawing', '');
    scene.pave([at, at], true);
  };
  const carry = (at: [number, number]) => {
    // the line trails the hand a little, which is what makes it smooth
    tip = [tip[0] + (at[0] - tip[0]) * 0.45, tip[1] + (at[1] - tip[1]) * 0.45];
    const was = stroke!.at(-1)!;
    const step = Math.hypot(tip[0] - was[0], tip[1] - was[1]);
    if (step < 0.3 || long > LONGEST) return;
    long += step;
    stroke!.push(tip);
    scene.pave([was, tip], true);
    wake();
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
    // the year takes as long on a slow machine as on a fast one: fewer pictures of it, not a longer wait
    const dt = Math.min(0.5, gap);
    last = now;
    if (running) {
      clock += dt;
      // people take short steps, however many it needs
      for (let left = dt; left > 1e-3; left -= 0.05) crowd?.step(Math.min(0.05, left), week);
      if (season && watched && !ready && !stroke) {
        if (hold > 0) hold -= dt;
        else if (!waiting) aim = Math.min(WEEKS, aim + (dt * WEEKS) / (drawn ? HURRY : SECONDS));
        range.value = String(Math.round(aim));
        label();
        if (aim >= WEEKS) season = false;
      }
    }
    const was = week;
    // back to the start slowly enough to see the leaves return; under the hand, at once
    week += (aim - week) * (1 - Math.exp(-dt * (season && aim < week ? 3.5 : 9)));
    if (Math.abs(aim - week) < 0.004) week = aim;
    if (!running && Math.abs(aim - was) >= 0.5 && Math.abs(aim - week) < 0.5) settle(aim);
    if (own.some((t) => t.grown! < 1)) {
      // a sapling, then a tree: quick at first, slowing as it fills out
      for (const t of own) t.grown = t.grown! > 0.995 ? 1 : 1 - (1 - t.grown!) * Math.exp(-dt * 4.5);
      scene.plant(all());
    }
    if (scene.paved[1] > 0 && !aside) scene.paved[1] = Math.max(0, scene.paved[1] - dt * 1.5);
    if (fade > 0) fade = Math.max(0, fade - dt / 3);
    scene.mix = fade * fade * (3 - 2 * fade);
    scene.draw(week, clock, crowd);

    if (running && !settled && last && gap < 0.5) pace(gap);
    // a few more once it is still: safari can drop a frame drawn just as the canvas
    // appears, and with nothing moving that frame was the only one
    const busy = running || week !== aim || fade > 0 || scene.paved[1] > 0 || own.some((t) => t.grown! < 1);
    over = busy ? 0 : over + 1;
    if (crowd && over !== 1) root.setAttribute('data-painted', '');
    if (visible && over < SPARE) return wake();
    last = over = 0;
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
  // let go of the slider and the year goes on from there
  range.addEventListener('change', () => {
    if (!running || aim >= WEEKS) return;
    season = true;
    hold = 1.5;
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
    if (own.length >= MOST_TREES) return;
    stand(parts([[x, y]], plan.lawn)[0]!, still.matches ? 1 : 0.25);
    void replant();
  };
  const stand = (at: [number, number], grown = 1) => {
    const [[x, y]] = place([at], plan.lawn) as [[number, number]];
    own.push({ ...planted(x, y, all()), at, grown });
  };
  stage.addEventListener('pointerdown', (e) => {
    drew = false;
    if (e.button || !e.isPrimary || e.target === pen || (e.pointerType === 'touch' && !ready)) return;
    hand = e.pointerId;
    from = spotOf(e);
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== hand || !history) return;
    // let go where we could not see it
    if (!(e.buttons & 1)) { if (stroke) give(); hand = -1; return; }
    const at = spotOf(e);
    if (!stroke) {
      if (Math.hypot(at[0] - from[0], at[1] - from[1]) * scale < 7) return;
      stage.setPointerCapture(hand);
      begin(from);
    }
    const all = e.getCoalescedEvents?.() ?? [];
    for (const m of all.length ? all : [e]) carry(spotOf(m));
  });
  stage.addEventListener('pointerup', (e) => {
    if (e.pointerId !== hand) return;
    hand = -1;
    const line = stroke;
    stroke = null;
    if (line) void open(long > LONGEST ? line : [...line, spotOf(e)]);
  });
  // let go off the page, or taken over by the browser
  stage.addEventListener('lostpointercapture', () => { if (stroke) give(); hand = -1; });

  const end = (at: [number, number]) => {
    if (anchor) return void open([anchor, at]);
    putBy();
    anchor = at;
    scene.pave([at, at], true);
    label();
    wake();
  };
  const point = () => {
    pen.style.translate = `${spot[0] * scale}px ${spot[1] * scale}px`;
    const { lawn } = plan;
    const part = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
    const across = Math.round(((spot[0] - lawn.x) / lawn.w) * 100);
    pen.setAttribute('aria-valuenow', `${across}`);
    pen.setAttribute('aria-valuetext', `${across}% across, ${part((spot[1] - lawn.y) / lawn.h)} down`);
    if (anchor) scene.pave([anchor, spot]);
    wake();
  };
  draw.addEventListener('click', (e) => {
    if (ready) return give();
    ready = true;
    root.setAttribute('data-ready', '');
    root.setAttribute('data-drawing', '');
    draw.textContent = 'cancel';
    const box = stage.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) stage.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' });
    label();
    if (e.detail) return;
    // no pointer: the arrow keys move a pen, and enter puts down each end
    const { lawn } = plan;
    spot = [lawn.x, lawn.y + lawn.h / 2];
    pen.hidden = false;
    pen.focus({ preventScroll: true });
    point();
  });
  pen.addEventListener('keydown', (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way) return;
    e.preventDefault();
    const by = e.shiftKey ? 4 : 1;
    const { lawn } = plan;
    spot = [
      Math.max(lawn.x, Math.min(lawn.x + lawn.w, spot[0] + way[0]! * by)),
      Math.max(lawn.y, Math.min(lawn.y + lawn.h, spot[1] + way[1]! * by)),
    ];
    point();
  });
  pen.addEventListener('click', (e) => {
    e.stopPropagation();
    const first = !anchor;
    end(spot);
    if (!first) return;
    tell('now the other end.');
    spot = [plan.lawn.x + plan.lawn.w, spot[1]];
    point();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (ready || stroke)) give();
  });

  stage.addEventListener('click', (e) => {
    if (drew) return void (drew = false);
    const [x, y] = spotOf(e);
    if (ready) return end([x, y]);
    const hit = own.findIndex((t) => Math.hypot(t.x - x, t.y - y) < 2.8);
    if (hit >= 0) {
      own.splice(hit, 1);
      void replant();
    } else if (room(plan, x, y)) put(x, y);
  });
  plant.addEventListener('click', () => {
    if (history) put(...inTheWay(plan, history, all()));
  });
  walked.addEventListener('click', () => {
    const line = history && worn(plan, history, all(), Math.round(aim));
    if (!line) return;
    if (drawn && !theirs && !sent) mine = Math.round(share(history!, WEEKS, 'path') * 100);
    putBy();
    void open(line, 'walked');
  });
  clear.addEventListener('click', () => {
    if (ready || stroke) give();
    if (drawn) scene.unpave();
    drawn = null;
    theirs = sent = waiting = false;
    mine = -1;
    delete plan.path;
    send.setAttribute('data-idle', '');
    root.removeAttribute('data-laid');
    canvas.setAttribute('aria-label', view_);
    tell('');
    own = [];
    void replant();
    plant.focus();
  });

  // a path can be sent to someone: the link holds the line and the trees, and nothing is kept anywhere else
  const link = () => `#${drawn}${own.length ? `&trees=${own.map((t) => t.at).join(',')}` : ''}`;
  /** an address that holds a path keeps up with the lawn, so a refresh brings back what was there */
  const address = () => {
    if (!location.hash.startsWith('#path=') || location.hash === (drawn && link())) return;
    history_.replaceState(null, '', location.pathname + location.search + (drawn ? link() : ''));
  };
  let calm = 0;
  send.addEventListener('click', async () => {
    // in the address bar too, for a browser that will not let us copy
    history_.replaceState(null, '', location.pathname + location.search + link());
    const ok = await navigator.clipboard?.writeText(`${location.origin}${location.pathname}${link()}`).then(() => true, () => false);
    const text = ok ? 'copied' : 'it’s in the address bar';
    clearTimeout(calm);
    send.textContent = text;
    // a second identical message would not be read out
    tell(ok ? `link copied${told.textContent === 'link copied' ? '\u00a0' : ''}` : 'the link is in the address bar');
    calm = window.setTimeout(() => { send.textContent = 'copy link'; }, 2000);
  });
  const follow = () => {
    const got = read(location.hash, plan.lawn);
    if (!got || across(got.path, plan.lawn) < SHORTEST) return;
    if (ready || stroke) give();
    putBy();
    own = [];
    for (const at of got.trees) stand(at);
    stage.scrollIntoView({ block: 'center' });
    void open(got.path, 'sent', location.hash.slice(1).split('&')[0]);
  };
  addEventListener('hashchange', follow);

  // ---- the room it is in
  const mood = () => { scene.night = dark.matches ? 1 : 0; wake(); };
  dark.addEventListener('change', mood);
  still.addEventListener('change', () => {
    if (!still.matches) return;
    running = season = false;
    aim = WEEKS;
    range.value = String(WEEKS);
    label();
    wake();
  });
  canvas.addEventListener('webglcontextlost', () => root.setAttribute('data-park', 'still'));
  new IntersectionObserver((seen) => {
    visible = seen.at(-1)!.isIntersecting;
    if (visible) wake();
  }, { rootMargin: '80px' }).observe(stage);
  new IntersectionObserver((seen) => {
    watched ||= seen.at(-1)!.isIntersecting;
  }, { threshold: 0.35 }).observe(stage);
  let { clientWidth: width, clientHeight: height } = stage;
  let wait = 0;
  new ResizeObserver(() => {
    // once it is a still picture it stays one
    if (root.getAttribute('data-park') === 'still') return clearTimeout(wait);
    if (stage.clientWidth === width && stage.clientHeight === height) return;
    ({ clientWidth: width, clientHeight: height } = stage);
    clearTimeout(wait);
    wait = window.setTimeout(() => void rebuild(true), 160);
  }).observe(stage);

  if (still.matches) { week = aim = WEEKS; range.value = String(WEEKS); }
  label();
  scene.night = dark.matches ? 1 : 0;
  await rebuild(true);
  follow();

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
