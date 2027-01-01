// the page around the ink. what is kept is the drawing: a seed, four settings, and
// where the brush was. the picture is always painted from that, so turning the phone,
// other water and a large print are all the same thing: paint it again.

import { Hand, Ink, LIMIT, Paper, SETTINGS, TILE, compose, extent, inkLink, lay, newSeed, normalizeDrawing, places, readInkLink, sheetFor } from './ink.js';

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
let example = false; // nobody painted this one: it only shows what the ink does
let laid = 0; // how many strokes came with the sheet. undo takes them away with it
let past = []; // the sheets before this one

/* ── painting ───────────────────────────────────────────────────────────── */

let view = null; // the size of the window, and how the first so many strokes lie in it
let ink = null; // the paint. it can be behind `now`, and then it catches up
let draft = null; // a small rough one, for as long as the real one is not there
let stale = false; // and it is out of date already: the slider has moved on
let shown = true;
let patience = 0;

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
// all of the sheet is always in it, with more paper around if need be. a drawing that was
// in this window before lies where it did, whatever has been painted around it since
function look(before) {
  const [across, down] = [canvas.clientWidth, canvas.clientHeight];
  const sharp = Math.min(devicePixelRatio || 1, 3, Math.sqrt(MOST / (across * down)));
  const { scale, middle, strokes } = fits(before) ? before : { ...lay(drawing, { ...room(), down }), strokes: drawing.strokes.length };
  return { across, down, width: Math.round(across * sharp), height: Math.round(down * sharp), sharp, scale, unit: 1 / scale, middle, strokes };
}
const fits = (seen) => seen?.across === canvas.clientWidth && seen.down === canvas.clientHeight;
const blank = (less = 1) => new Paper(Math.round(view.width * less), Math.round(view.height * less), view.scale * view.sharp * less, view.middle.map((n) => n * view.sharp * less));

// what is up stays up until the paint is ready. if that is longer than `wait`, a draft
function show(wait = Infinity) {
  showTip(!$('tip').hidden);
  shown = false;
  patience = performance.now() + wait;
  wake();
}
// from the beginning, as fast as it goes
function again(wait = lessMotion.matches ? 1500 : 200) {
  if (!fits(view)) view = look();
  ink = new Ink(drawing, blank(), { marks: true });
  show(draft ? Infinity : wait);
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
  // a slow machine shows fewer pictures of it, and not slower ink
  if (ink) owed += (Math.min(100, Math.max(0, time - last)) / TICK) * pace;
  last = time;
  for (; ink && owed >= 1; owed -= 1) {
    if (hurry) continue;
    if (hand && !hand.tick()) { lift(); if (places(drawing) >= LIMIT) say(EMPTY); }
    now += 1;
  }
  if (pace > 1 && now >= end()) pace = 1;

  if (hand && !shown) line();

  // with less motion there is nothing to keep smooth, and it only has to be there soon
  const calm = lessMotion.matches && !hand;
  const until = performance.now() + (calm ? 40 : shown ? 7 : 12);
  if (draft) {
    let more = true;
    while (more && draft.tick < draft.to && performance.now() < until) more = draft.step();
    if (!more || draft.tick >= draft.to) {
      hang(draft.paper);
      draft = stale ? sketch() : null;
      stale = false;
    }
    requestAnimationFrame(frame);
    return;
  }
  if (!ink) { running = false; return; }

  let wet = true;
  while (wet && (hurry || ink.tick < now) && performance.now() < until) wet = ink.step();
  if (!wet) { now = ink.tick; hurry = false; }
  if (hurry) now = Math.max(now, ink.tick);

  const behind = wet && (hurry || ink.tick < now);
  if (shown) develop(ink.paper, context, calm ? 24 : 6);
  else if (!behind) {
    resize();
    develop(ink.paper, context, Infinity);
    shown = true;
  } else if (performance.now() > patience) {
    draft = sketch();
    patience = Infinity;
  }
  if (wet || hand || !shown || ink.paper.wet.includes(1)) requestAnimationFrame(frame);
  else { running = false; keep(); }
}

// small, with a quarter of the lines, and close enough to see where it is going
const small = document.createElement('canvas').getContext('2d', { alpha: false });
function sketch() {
  const less = Math.min(1, Math.sqrt(240_000 / (view.width * view.height)));
  return Object.assign(new Ink({ ...drawing }, blank(less), { every: 4 }), { to: hurry ? Infinity : now });
}
function hang(paper) {
  Object.assign(small.canvas, { width: paper.width, height: paper.height });
  develop(paper, small);
  resize();
  context.drawImage(small.canvas, 0, 0, canvas.width, canvas.height);
}
// giving a canvas a size empties it
function resize() {
  if (canvas.width !== view.width || canvas.height !== view.height) Object.assign(canvas, { width: view.width, height: view.height });
}
// the paint is not there yet to follow the brush. a plain line shows where it goes
function line() {
  if (canvas.width !== view.width || canvas.height !== view.height) return;
  Object.assign(context, { lineCap: 'round', lineJoin: 'round', lineWidth: 34 * view.scale * view.sharp, strokeStyle: '#2b251d' });
  context.beginPath();
  for (const place of [...hand.stroke.slice(1), [hand.x, hand.y]]) context.lineTo(...view.middle.map((n, i) => (n + place[i] / view.unit) * view.sharp));
  context.stroke();
}

// when the brush is lifted for the last time
const end = () => Math.max(0, ...drawing.strokes.map(([t, ...list]) => list.reduce((sum, place) => sum + place[2] + 1, t)));

/* ── the hand ───────────────────────────────────────────────────────────── */

function press(x, y, by) {
  if (hand || !ink) return;
  if (example) {
    // somebody's first stroke is on clean paper. it took the example with it, and
    // undo brings that back
    fade();
    turn({ drawing: { ...drawing, strokes: [] }, now: 0, laid: 1, example: false }, '');
  }
  if (places(drawing) >= LIMIT) { say(EMPTY); return; }
  // what was still to come of somebody else's comes first
  now = Math.max(now, end());
  pace = 1;
  hurry = false;
  if (now - ink.tick > 60) show(200);
  hand = Object.assign(new Hand(drawing, now, x, y), { by });
  tell('');
  say('');
  wake();
}
// the example goes while the stroke comes
function fade() {
  if (lessMotion.matches) return;
  const veil = $('veil');
  Object.assign(veil, { width: canvas.width, height: canvas.height, hidden: false });
  veil.getContext('2d').drawImage(canvas, 0, 0);
  veil.animate({ opacity: [1, 0] }, { duration: 400, easing: 'ease-out' }).onfinish = () => Object.assign(veil, { width: 0, hidden: true });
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
let pen = -Infinity; // when there last was one over the paper. the hand resting beside it does not paint
canvas.addEventListener('pointerdown', (event) => {
  if (event.button || !event.isPrimary) return;
  if (event.pointerType === 'pen') {
    pen = event.timeStamp;
    // and if it came down first, what it spilled is taken back
    if (hand) { lift(); undo(); }
  } else if (event.pointerType === 'touch' && event.timeStamp - pen < 1000) return;
  canvas.setPointerCapture(event.pointerId);
  press(...at(event), event.pointerId);
});
for (const type of ['pointermove', 'pointerup']) canvas.addEventListener(type, (event) => { if (event.pointerType === 'pen') pen = event.timeStamp; });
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
  // another sheet can end before the place where the brush was
  const within = (n, far) => Math.min(far, Math.max(-far, n));
  Object.assign(tip, { x: within(tip.x, drawing.wide / 2), y: within(tip.y, drawing.tall / 2) });
  ring.hidden = !visible;
  ring.style.translate = `${view.middle[0] + tip.x / view.unit}px ${view.middle[1] + tip.y / view.unit}px`;
}
canvas.addEventListener('keydown', (event) => {
  const way = ARROWS[event.key];
  if (way) {
    event.preventDefault();
    if (event.shiftKey) press(tip.x, tip.y, 'keys');
    tip.x += way[0] * 32;
    tip.y += way[1] * 32;
    showTip();
    if (hand?.by === 'keys') [hand.toX, hand.toY] = [tip.x, tip.y];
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

// a sheet is a drawing, how far it is, and whether it is an example. the last one put
// away keeps its paint, and comes back as it was
function put(sheet, words = hint(sheet)) {
  lift();
  ({ drawing, now, laid, example } = sheet);
  // what is still to come of it is painted in six seconds, however long it took
  pace = Math.max(1, (end() - now) / 360);
  hurry = lessMotion.matches;
  [draft, stale] = [null, false];
  for (const key of Object.keys(SETTINGS)) set(key, drawing[key]);
  if (sheet.ink && fits(sheet.view)) {
    ({ ink, view } = sheet);
    ink.paper.wet.fill(1);
    show();
  } else {
    view = look(sheet.view);
    again();
  }
  tell(words);
  keep();
}
function turn(sheet, words) {
  lift();
  for (const was of past) was.ink = null;
  ink?.paper.forget();
  past = [...past.slice(-50), { drawing, now, laid, example, ink, view }];
  put(sheet, words);
}
const hint = ({ drawing, example }) => {
  if (example) return 'this one is an example. press and drag to paint your own. hold still, and the ink pools.';
  return drawing.strokes.length ? '' : 'press and drag to paint. hold still, and the ink pools.';
};
const tell = (words) => {
  if (words) $('how').textContent = words;
  $('how').classList.toggle('gone', !words);
};

// the last stroke, and when there is none of somebody's own, the sheet before
function undo() {
  lift();
  const n = drawing.strokes.length;
  if (n > laid || (n && !example && !past.length)) {
    laid = Math.min(laid, n - 1);
    hurry = lessMotion.matches;
    drawing.strokes.length = n - 1;
    // the paper that stroke brought along goes with it, and the rest is as large as it was
    const was = view;
    if (n <= was.strokes) view = look();
    if (view.scale === was.scale && `${view.middle}` === `${was.middle}` && ink?.back(n - 1)) show();
    else again();
    keep();
    return true;
  }
  const was = past.pop();
  if (was) put(was);
  return Boolean(was);
}
const undoAndSay = () => say(undo() ? '' : 'there is nothing to undo.');
$('undo').addEventListener('click', undoAndSay);
addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey) return;
  event.preventDefault();
  undoAndSay();
});
$('clear').addEventListener('click', () => {
  turn({ drawing: normalizeDrawing({ ...settings(), ...fresh(), seed: drawing.seed }), now: 0, laid: 0, example: false });
  say('');
});
const sample = () => {
  const drawing = { ...compose(newSeed(), fresh()), ...settings() };
  return { drawing, now: 0, laid: drawing.strokes.length, example: true };
};
$('another').addEventListener('click', () => { turn(sample()); say(''); });

/* ── the water, and what is in it ───────────────────────────────────────── */

$('settings').addEventListener('click', ({ currentTarget }) => {
  const open = currentTarget.getAttribute('aria-expanded') !== 'true';
  currentTarget.setAttribute('aria-expanded', open);
  $('water').hidden = !open;
  $('how').classList.add('gone');
});

// under a moving slider there are drafts, one after the other. it is painted properly
// once the slider is let go
for (const key of Object.keys(SETTINGS)) {
  $(key).addEventListener('input', ({ target }) => {
    lift();
    say('');
    drawing[key] = Number(target.value);
    set(key, target.value);
    ink = null;
    hurry = lessMotion.matches;
    if (draft) stale = true;
    else draft = sketch();
    wake();
  });
  $(key).addEventListener('change', () => { again(Infinity); keep(); });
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
  const [left, up, right, below] = extent(source, true);
  const scale = PRINT / Math.max(left + right, up + below);
  const paper = new Paper(Math.round((left + right) * scale), Math.round((up + below) * scale), scale, [left * scale, up * scale]);
  const sheet = Object.assign(document.createElement('canvas'), { width: paper.width, height: paper.height });
  // put down square by square and read once, so it stays in memory. on its way to the graphics
  // card and back a print took safari's engine three times as long, and far longer on a busy machine
  const onto = sheet.getContext('2d', { alpha: false, willReadFrequently: true });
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
    const file = await print(normalizeDrawing(drawing));
    say('');
    // on a phone the share sheet is how a picture gets into the photos
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (error) { if (error.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    say(`downloading ${file.name}.`);
  } catch {
    say('this device could not make the print.');
  } finally {
    printing = false;
  }
});

$('link').addEventListener('click', async () => {
  lift();
  const link = location.origin + location.pathname + inkLink(drawing);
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

// this sheet, and the one under it
const bare = ({ drawing, now, laid, example, view }) => ({ drawing, now, laid, example, view });
function keep() {
  try { sessionStorage.setItem(KEPT, JSON.stringify({ ...bare({ drawing, now, laid, example, view }), before: past.length ? bare(past.at(-1)) : null })); } catch { /* a private window: it is only not kept */ }
}
function kept() {
  try {
    const { before, ...was } = JSON.parse(sessionStorage.getItem(KEPT));
    const [sheet, under] = [was, before].map((one) => (one && Number.isFinite(one.now) ? { ...one, laid: one.laid ?? 0, drawing: normalizeDrawing(one.drawing) } : null));
    return sheet && { sheet, under };
  } catch { return null; }
}

function arrive() {
  const sent = readInkLink(location.hash);
  const own = drawing ? null : kept();
  if (!sent) {
    if (own?.under) past = [own.under];
    if (!drawing) put(own?.sheet ?? sample());
    return;
  }
  history.replaceState(null, '', location.pathname + location.search);
  const { cut, ...theirs } = sent;
  // what was on the paper is under it, in whatever way the link was opened, and however often.
  // a link to what is on the paper already, as when somebody tries their own, takes nothing
  // away: every stroke of theirs can still be undone
  const same = (one) => inkLink(one.drawing) === inkLink(theirs);
  const here = drawing ? { drawing, laid, view } : own?.sheet;
  const again = here && same(here);
  const sheet = { ...(again ? here : { laid: theirs.strokes.length }), drawing: theirs, now: 0, example: false };
  if (drawing && !again) turn(sheet);
  else {
    if (own) past = [own.under, own.sheet].filter((one) => one?.drawing.strokes.length && !one.example && !same(one));
    put(sheet);
  }
  const mine = past.at(-1)?.drawing.strokes.length && !past.at(-1).example;
  tell(laid < theirs.strokes.length
    ? 'this one is yours. whoever opens the link sees it painted like this.'
    : `somebody painted this and sent it to you. ${cut ? 'the link was cut short, and part of it is missing. ' : ''}add to it, or ${mine ? 'undo to go back to your own' : 'clear it and paint your own'}.`);
  keep();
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
  }, 120);
});

arrive();
