// the page around the ink. what is kept is the drawing: a seed, four settings, and
// where the brush was. the picture is always painted from that, so undoing a stroke,
// turning the phone, other water and a large print are all the same thing: paint it again.

import { Hand, Ink, LIMIT, Paper, SETTINGS, TILE, compose, entire, inkLink, newSeed, normalizeDrawing, places, readInkLink, sheetFor } from './ink.js';

const $ = (id) => document.getElementById(id);
const canvas = $('paper');
const context = canvas.getContext('2d', { alpha: false });
// a canvas with nothing see-through in it begins black. this one is paper from the
// start, in what blank paper comes to, so that nothing changes when the grain is painted
context.fillStyle = '#e8decb';
context.fillRect(0, 0, canvas.width, canvas.height);
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');

const KEPT = 'ink.v1';
const TICK = 1000 / 60;
const MOST = 5_000_000; // pixels on the screen's sheet
const EMPTY = 'the bottle is empty. undo a stroke, or take another sheet.';
const PRINT = 3600; // and along the long side of a print: a foot, at 300 to the inch

let drawing = null;
let now = 0; // how far the drawing is, in ticks. it stands still when everything is dry
let pace = 1; // faster than one only while a drawing somebody sent is painted again
let hurry = false; // straight to dry
let hand = null; // whoever holds the brush
let past = []; // what undo goes back to

/* ── painting ───────────────────────────────────────────────────────────── */

let view = null; // the size of the window, and how large a unit is on it
let ink = null; // the paint. it can be behind `now`, and then it catches up
let shown = true;
let patience = 0;
let began = 0;
let took = 0;

const square = new ImageData(TILE, TILE);
const pixels = new Uint32Array(square.data.buffer);
function develop(paper, onto, time) {
  for (const [x0, y0, x1, y1] of paper.squares(time)) {
    paper.develop(pixels, TILE, x0, y0, x1, y1);
    onto.putImageData(square, x0, y0, 0, 0, x1 - x0, y1 - y0);
  }
}

// the paper between the words at the top and the tools at the bottom
function room() {
  const top = document.querySelector('.back').getBoundingClientRect().bottom;
  return { across: canvas.clientWidth, top, high: Math.max(120, $('undo').getBoundingClientRect().top - 10 - top) };
}
// all of the sheet is always in it, with more paper around if need be
function look() {
  const [across, down] = [canvas.clientWidth, canvas.clientHeight];
  const sharp = Math.min(devicePixelRatio || 1, 3, Math.sqrt(MOST / (across * down)));
  const { top, high } = room();
  const { wide, tall } = entire(drawing);
  const scale = sharp * Math.min(across / wide, high / tall);
  return { across, down, width: Math.round(across * sharp), height: Math.round(down * sharp), scale, unit: sharp / scale, middle: [across / 2, top + high / 2], sharp };
}
const fits = (seen) => seen?.across === canvas.clientWidth && seen.down === canvas.clientHeight;
const blank = (less = 1) => new Paper(Math.round(view.width * less), Math.round(view.height * less), view.scale * less, view.middle.map((n) => n * view.sharp * less));

// from the beginning, as fast as it goes. the old picture stays up meanwhile, and on
// a machine that needs a while, a small rough one
function again() {
  if (!fits(view)) view = look();
  const rough = took > 300 && now > 0;
  if (rough) sketch();
  ink = new Ink(drawing, blank());
  shown = false;
  began = performance.now();
  patience = rough ? Infinity : began + (lessMotion.matches ? 1500 : 400);
  wake();
}

let running = false;
let last = 0;
let owed = 0;
function wake() {
  if (running) return;
  running = true;
  last = performance.now();
  owed = 1;
  requestAnimationFrame(frame);
}

function frame(time) {
  if (!ink) { running = false; return; }
  // a slow machine shows fewer pictures of it, and not slower ink
  owed += (Math.min(100, Math.max(0, time - last)) / TICK) * pace;
  last = time;
  for (; owed >= 1; owed -= 1) {
    if (hurry) continue;
    if (hand && !hand.tick()) { lift(); if (places(drawing) >= LIMIT) say(EMPTY); }
    now += 1;
  }
  if (pace > 1 && now >= end()) pace = 1;

  const until = performance.now() + (shown ? 7 : 12);
  let wet = true;
  while (wet && (hurry || ink.tick < now) && performance.now() < until) wet = ink.step();
  if (!wet) { now = ink.tick; hurry = false; }
  if (hurry) now = Math.max(now, ink.tick);

  const behind = wet && (hurry || ink.tick < now);
  if (shown || !behind || performance.now() > patience) {
    if (!shown && (canvas.width !== view.width || canvas.height !== view.height)) Object.assign(canvas, { width: view.width, height: view.height });
    if (shown) develop(ink.paper, context, 6);
    else if (!(hurry && lessMotion.matches)) {
      develop(ink.paper, context, Infinity);
      shown = true;
      took = performance.now() - began;
    }
  }
  if (wet || hand || !shown || ink.paper.wet.includes(1)) requestAnimationFrame(frame);
  else { running = false; keep(); }
}

// when the brush is lifted for the last time
const end = () => Math.max(0, ...drawing.strokes.map(([t, ...list]) => list.reduce((sum, place) => sum + place[2] + 1, t)));

/* ── the hand ───────────────────────────────────────────────────────────── */

function press(x, y, by) {
  if (hand || !ink) return;
  if (places(drawing) >= LIMIT) { say(EMPTY); return; }
  if (pace > 1) { now = Math.max(now, end()); pace = 1; }
  hurry = false;
  remember();
  hand = Object.assign(new Hand(drawing, now, x, y), { by });
  $('how').classList.add('gone');
  say('');
  wake();
}

function lift() {
  if (!hand) return;
  hand.lift();
  hand = null;
  hurry = lessMotion.matches;
  keep();
  wake();
}

const at = ({ clientX, clientY }) => [(clientX - view.middle[0]) * view.unit, (clientY - view.middle[1]) * view.unit];
canvas.addEventListener('pointerdown', (event) => {
  if (event.button || !event.isPrimary) return;
  canvas.setPointerCapture(event.pointerId);
  press(...at(event), event.pointerId);
});
canvas.addEventListener('pointermove', (event) => { if (hand?.by === event.pointerId) [hand.toX, hand.toY] = at(event); });
canvas.addEventListener('pointerup', (event) => { if (hand?.by === event.pointerId) { [hand.toX, hand.toY] = at(event); lift(); } });
canvas.addEventListener('pointercancel', (event) => {
  if (hand?.by !== event.pointerId) return;
  // two fingers zoom the page. what the first of them spilled is taken back
  const spilled = now - hand.stroke[0] < 20;
  lift();
  if (spilled) undo();
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

// the same brush from a keyboard: arrows move it, enter pours for as long as it
// is held, and with shift it paints on the way
const tip = { x: 0, y: 0 };
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function showTip(visible = true) {
  const ring = $('tip');
  ring.hidden = !visible;
  ring.style.translate = `${view.middle[0] + tip.x / view.unit}px ${view.middle[1] + tip.y / view.unit}px`;
}
canvas.addEventListener('keydown', (event) => {
  const way = ARROWS[event.key];
  if (way) {
    event.preventDefault();
    if (event.shiftKey) press(tip.x, tip.y, 'keys');
    const within = (n, far) => Math.min(far, Math.max(-far, n));
    tip.x = within(tip.x + way[0] * 32, drawing.wide / 2);
    tip.y = within(tip.y + way[1] * 32, drawing.tall / 2);
    if (hand?.by === 'keys') [hand.toX, hand.toY] = [tip.x, tip.y];
    showTip();
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (!event.repeat) press(tip.x, tip.y, 'keys');
    showTip();
  }
});
const keysUp = () => {
  if (hand?.by !== 'keys') return;
  lift();
  say(`${drawing.strokes.length} ${drawing.strokes.length === 1 ? 'stroke' : 'strokes'} on the paper.`);
};
canvas.addEventListener('keyup', ({ key }) => { if (key === 'Shift' || key === 'Enter' || key === ' ') keysUp(); });
canvas.addEventListener('blur', () => { keysUp(); showTip(false); });

/* ── sheets ─────────────────────────────────────────────────────────────── */

const settings = () => Object.fromEntries(Object.keys(SETTINGS).map((key) => [key, drawing?.[key] ?? SETTINGS[key]]));
const fresh = () => { const { across, high } = room(); return sheetFor(across, high); };

function set(key, value) {
  const slider = $(key);
  slider.value = value;
  slider.style.setProperty('--at', `${value}%`);
  document.querySelector(`output[for=${key}]`).value = value;
}

// strokes keep the clock running when they are taken back. a whole sheet has its own
function remember(sheet = false) {
  past.push({ seed: drawing.seed, wide: drawing.wide, tall: drawing.tall, strokes: [...drawing.strokes], now: sheet ? now : null, seen: view });
  past = past.slice(-200);
}
function lay(next, from = 0, seen = null) {
  lift();
  drawing = normalizeDrawing(next);
  now = from;
  pace = 1;
  hurry = lessMotion.matches;
  $('number').textContent = drawing.seed;
  for (const key of Object.keys(SETTINGS)) set(key, drawing[key]);
  view = fits(seen) ? seen : look();
  again();
  keep();
}

function undo() {
  lift();
  const { now: then, seen, ...before } = past.pop() ?? { now: null, seen: view, strokes: drawing.strokes.slice(0, -1) };
  lay({ ...drawing, ...before }, then ?? now, seen);
}
$('undo').addEventListener('click', () => {
  say(past.length || drawing.strokes.length ? '' : 'there is nothing to undo.');
  undo();
});
addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey) return;
  event.preventDefault();
  undo();
});
$('clear').addEventListener('click', () => {
  lift();
  remember(true);
  lay({ ...settings(), ...fresh(), seed: drawing.seed, strokes: [] });
  say('');
});
const another = () => {
  const seed = newSeed();
  lay({ ...compose(seed, fresh()), ...settings() });
};
$('another').addEventListener('click', () => { lift(); remember(true); another(); say(''); });

/* ── the water, and what is in it ───────────────────────────────────────── */

$('settings').addEventListener('click', ({ currentTarget }) => {
  const open = currentTarget.getAttribute('aria-expanded') !== 'true';
  currentTarget.setAttribute('aria-expanded', open);
  $('water').hidden = !open;
  $('how').classList.add('gone');
});

// under a moving slider the same drawing is painted small and quick. once the
// slider is let go it is painted properly
const small = document.createElement('canvas').getContext('2d', { alpha: false });
let waiting = 0;
function sketch() {
  waiting = 0;
  const started = performance.now();
  const less = Math.min(1, Math.sqrt(240_000 / (view.width * view.height)));
  const paper = blank(less);
  const quick = new Ink(drawing, paper);
  while (quick.tick < now && quick.step());
  Object.assign(small.canvas, { width: paper.width, height: paper.height });
  develop(paper, small);
  if (canvas.width !== view.width || canvas.height !== view.height) Object.assign(canvas, { width: view.width, height: view.height });
  context.drawImage(small.canvas, 0, 0, canvas.width, canvas.height);
  sketch.cost = performance.now() - started;
}
for (const key of Object.keys(SETTINGS)) {
  $(key).addEventListener('input', ({ target }) => {
    lift();
    drawing[key] = Number(target.value);
    set(key, target.value);
    ink = null;
    if (!waiting) waiting = setTimeout(sketch, Math.min(400, sketch.cost ?? 0));
  });
  $(key).addEventListener('change', () => {
    clearTimeout(waiting);
    waiting = 0;
    hurry = lessMotion.matches;
    again();
    keep();
  });
}
$('water').addEventListener('submit', (event) => event.preventDefault());

/* ── taking it along ────────────────────────────────────────────────────── */

let lastSaid = '';
function say(words) {
  // voiceover passes over a message that is word for word the last one
  if (words) lastSaid = words === lastSaid ? `${words}\u00a0` : words;
  $('said').textContent = words && lastSaid;
  $('by-hand').hidden = true;
}
const rest = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise((done) => { setTimeout(done); }));

// a print is the whole sheet, dry, at its own size: not a picture of the screen
async function print(source) {
  const scale = PRINT / Math.max(source.wide, source.tall);
  const paper = new Paper(Math.round(source.wide * scale), Math.round(source.tall * scale), scale);
  const sheet = Object.assign(document.createElement('canvas'), { width: paper.width, height: paper.height });
  const onto = sheet.getContext('2d', { alpha: false });
  const wet = new Ink(source, paper);
  let until = performance.now() + 40;
  const breathe = async () => { await rest(); until = performance.now() + 40; };
  while (wet.step()) if (performance.now() > until) await breathe();
  while (paper.wet.includes(1)) { develop(paper, onto, 40); await breathe(); }
  seal(onto, String(source.seed).padStart(4, '0'));
  const blob = await new Promise((done) => { sheet.toBlob(done, 'image/jpeg', 0.93); });
  return new File([blob], `ink-field-${source.seed}.jpg`, { type: 'image/jpeg' });
}
// the number of the sheet, where a painter would stamp a name
function seal(onto, number) {
  const side = PRINT * 0.026;
  const [x, y] = [onto.canvas.width - side * 2.1, onto.canvas.height - side * 2.1];
  onto.fillStyle = '#bd5a34';
  onto.fillRect(x, y, side, side);
  onto.fillStyle = '#efe5d1';
  onto.font = `${side * 0.46}px Georgia, serif`;
  onto.textAlign = 'center';
  onto.textBaseline = 'middle';
  onto.fillText(number.slice(0, 2), x + side / 2, y + side * 0.3);
  onto.fillText(number.slice(2), x + side / 2, y + side * 0.72);
}

let printing = false;
$('save').addEventListener('click', async () => {
  if (printing) return;
  printing = true;
  lift();
  say('printing…');
  try {
    const file = await print(entire(drawing));
    say('');
    // on a phone the share sheet is how a picture gets into the photos
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (error) { if (error.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    say(`saved as ${file.name}.`);
  } catch {
    say('this device could not make the print.');
  } finally {
    printing = false;
  }
});

$('link').addEventListener('click', async () => {
  lift();
  const link = location.origin + location.pathname + inkLink(entire(drawing));
  try {
    await navigator.clipboard.writeText(link);
    say('copied. the link paints this drawing again, wherever it is opened.');
  } catch {
    say('this browser would not copy it. here is the link:');
    Object.assign($('by-hand'), { value: link, hidden: false });
    $('by-hand').focus();
    $('by-hand').select();
  }
});

/* ── coming and going ───────────────────────────────────────────────────── */

function keep() {
  try { sessionStorage.setItem(KEPT, JSON.stringify({ drawing, now })); } catch { /* a private window: it is only not kept */ }
}
function kept() {
  try {
    const { drawing: was, now: then } = JSON.parse(sessionStorage.getItem(KEPT));
    return was && Number.isFinite(then) ? { was, then } : null;
  } catch { return null; }
}

function arrive() {
  const sent = readInkLink(location.hash);
  if (sent) {
    history.replaceState(null, '', location.pathname + location.search);
    if (drawing) { lift(); remember(true); }
    lay(sent);
    // all of it in six seconds, however long it took
    pace = Math.max(1, end() / 360);
    $('how').textContent = 'somebody painted this and sent it to you. add to it, or take a clear sheet.';
    $('how').classList.remove('gone');
  } else if (!drawing) {
    const before = kept();
    if (before) lay(before.was, before.then);
    else another();
  }
}
addEventListener('hashchange', arrive);
addEventListener('pagehide', () => { lift(); keep(); });

let turned = 0;
addEventListener('resize', () => {
  clearTimeout(turned);
  turned = setTimeout(() => {
    if (canvas.clientWidth === view.across && canvas.clientHeight === view.down) return;
    lift();
    again();
    if (!$('tip').hidden) showTip();
  }, 120);
});

arrive();
