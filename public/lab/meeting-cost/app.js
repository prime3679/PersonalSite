// The page around price.js. Three screens: the price before it starts, the
// clock while it runs, and the receipt. Nothing here is sent anywhere: a
// meeting lives in this tab, and a link holds a room only if somebody copies it.
import * as price from './price.js';

const $ = (id) => document.getElementById(id);
const KEEP = 'meeting.v1';
const HERE = 'https://adrianlumley.co/lab/meeting-cost/';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ── what this tab was doing, or the room somebody sent ──────────────────────
const sent = price.readLink(location.hash);
// read once. after this the room is whatever is typed here, reload or not
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
addEventListener('hashchange', () => { if (price.readLink(location.hash)) location.reload(); });

function kept() {
  try {
    const was = JSON.parse(sessionStorage.getItem(KEEP)) ?? {};
    const m = was.meeting;
    const sound = m && Number.isFinite(m.from) && (m.to === null || Number.isFinite(m.to)) && m.people?.length && m.people.flat().every(Number.isFinite);
    return { room: was.room && price.asRoom(was.room), meeting: sound ? { ...m, room: price.asRoom(m.room) } : null };
  } catch {
    return {};
  }
}
const was = kept();
// a meeting that is still running is never thrown away for a link
let meeting = sent && was.meeting?.to !== null ? null : (was.meeting ?? null);
let room = sent ?? was.room ?? price.asRoom();
function keep() {
  try { sessionStorage.setItem(KEEP, JSON.stringify({ room, meeting })); } catch { /* a private window may say no */ }
}

const link = () => HERE + price.roomLink(room);

// ── screens ─────────────────────────────────────────────────────────────────
function show(id, focus) {
  for (const screen of ['before', 'during', 'after']) $(screen).hidden = screen !== id;
  scrollTo(0, 0);
  if (focus) $(focus).focus({ preventScroll: true });
}

const saying = {};
let lastSaid = '';
function say(where, text) {
  clearTimeout(saying[where]);
  $(where).textContent = '';
  // voiceover passes over a message that is word for word the last one
  lastSaid = text === lastSaid ? `${text}\u00a0` : text;
  requestAnimationFrame(() => { $(where).textContent = lastSaid; });
  saying[where] = setTimeout(() => { $(where).textContent = ''; }, 4000);
}

async function copy(text, where, done) {
  const field = $(where).nextElementSibling;
  try {
    await navigator.clipboard.writeText(text);
    field.hidden = true;
    say(where, done);
  } catch {
    // some apps will not let a page copy. then here it is, to copy by hand
    field.hidden = false;
    field.value = text;
    field.focus();
    field.select();
  }
}

// ── before: the price ───────────────────────────────────────────────────────
for (const [value, { label }] of Object.entries(price.EVERY)) $('every').add(new Option(label, value));
for (const [value, { label }] of Object.entries(price.ROLES)) $('kind').add(new Option(label, value));

function roleRow([name], i) {
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = `
    <div><span class="name"></span><input class="pay" type="text" inputmode="decimal" autocomplete="off" maxlength="14" data-pay="${i}"></div>
    <div class="step">
      <button type="button" data-role="${i}" data-by="-1">&minus;</button>
      <input type="text" inputmode="numeric" autocomplete="off" maxlength="3" data-count="${i}">
      <button type="button" data-role="${i}" data-by="1">+</button>
    </div>`;
  row.querySelector('.name').textContent = name;
  row.querySelector('[data-pay]').setAttribute('aria-label', `yearly cost, ${name}`);
  row.querySelector('[data-count]').setAttribute('aria-label', `how many, ${name}`);
  for (const b of row.querySelectorAll('button')) b.setAttribute('aria-label', `${b.dataset.by > 0 ? 'one more' : 'one fewer'}, ${name}`);
  return row;
}

// put every field to what the room says, except one somebody is typing in
function fill() {
  const put = (el, value) => { if (el !== document.activeElement) el.value = value; };
  $('by-average').hidden = room.by !== 'average';
  $('by-roles').hidden = room.by !== 'roles';
  $('by').textContent = room.by === 'roles' ? 'use one average instead' : 'price it by role instead';
  if (room.by === 'roles') {
    const { rows } = price.ROLES[room.kind];
    if ($('roles').dataset.kind !== room.kind) {
      $('roles').replaceChildren(...rows.map(roleRow));
      $('roles').dataset.kind = room.kind;
    }
    put($('kind'), room.kind);
    rows.forEach((_, i) => {
      put($('roles').querySelector(`[data-pay="${i}"]`), price.dollars(room.pays[i]));
      put($('roles').querySelector(`[data-count="${i}"]`), room.counts[i]);
    });
  } else {
    put($('people'), room.people);
    put($('pay'), price.dollars(room.pay));
    $('loaded').textContent = `${price.dollars(room.pay * price.LOAD)} with taxes and benefits, ${price.cents(price.each(room))} an hour`;
  }
  put($('minutes'), room.minutes);
  put($('every'), room.every);

  const tag = price.dollars(price.booked(room));
  $('price').textContent = tag;
  $('tag').style.setProperty('--chars', tag.length);
  // a sum goes on to the next line at a times sign, and nowhere else
  $('what').textContent = price.sum(room).replace(/ (?!×|on )/g, '\u00a0');
  const { label, times } = price.EVERY[room.every];
  const year = (every) => `${price.dollars(price.aYear({ ...room, every }))} a year`;
  $('year').textContent = times > 1 ? `${label}, ${year(room.every)}` : `if weekly, ${year('weekly')}`;
  keep();
}
function change(part) {
  room = price.asRoom({ ...room, ...part });
  fill();
}
const number = (text) => (/^\s*\d+\s*$/.test(text) ? Number(text) : null);
const steps = {
  people: (by) => ({ people: Math.max(1, room.people + by) }),
  // in quarter hours, and in fives below that
  minutes: (by) => {
    const unit = room.minutes + by * 0.5 < 15 ? 5 : 15;
    return { minutes: Math.max(5, by > 0 ? Math.floor(room.minutes / unit) * unit + unit : Math.ceil(room.minutes / unit) * unit - unit) };
  },
};

$('room').addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (b?.dataset.step) change(steps[b.dataset.step](Number(b.dataset.by)));
  if (b?.dataset.role) change({ counts: room.counts.with(Number(b.dataset.role), Math.max(0, room.counts[b.dataset.role] + Number(b.dataset.by))) });
});
$('room').addEventListener('input', ({ target }) => {
  const { dataset, id, value } = target;
  if (id === 'people' || id === 'minutes') { const n = number(value); if (n) change({ [id]: n }); }
  if (id === 'every') change({ every: value });
  if (id === 'kind') change({ kind: value, pays: [] });
  if (id === 'pay') { const pay = price.readPay(value); if (pay) change({ pay }); }
  if (dataset.pay) { const pay = price.readPay(value); if (pay) change({ pays: room.pays.with(Number(dataset.pay), pay) }); }
  if (dataset.count) { const n = number(value); if (n !== null) change({ counts: room.counts.with(Number(dataset.count), n) }); }
});
// leaving a field puts it back to the figure that is being used
$('room').addEventListener('focusout', () => requestAnimationFrame(fill));
$('room').addEventListener('focusin', ({ target }) => { if (target.matches('input')) target.select(); });

// straight back again is exactly what was there, role by role
let turned = null;
const same = (a, b) => ['by', 'people', 'pay', 'kind', 'counts', 'pays'].every((key) => String(a[key]) === String(b[key]));
$('by').addEventListener('click', () => {
  const { minutes, every } = room;
  const next = turned && same(turned.to, room) ? price.asRoom({ ...turned.from, minutes, every }) : price.otherWay(room);
  turned = { from: room, to: next };
  room = next;
  fill();
});
const somebody = () => {
  if (price.headcount(room)) return true;
  say('said-before', 'put at least one person in the room first.');
  $('roles').querySelector('[data-by="1"]')?.focus();
  return false;
};
$('invite').addEventListener('click', () => { if (somebody()) copy(price.inviteLine(room, link()), 'said-before', 'copied. paste it into the invite.'); });

// ── during: the clock ───────────────────────────────────────────────────────
let ticking = 0;
let awake = null;
let small = null; // the little window that stays above the slides
let spoken = 0;
async function stayAwake() {
  if (!meeting || meeting.to !== null || document.hidden || (awake && !awake.released)) return;
  try { awake = await navigator.wakeLock.request('screen'); } catch { awake = null; }
}
function tick() {
  const now = Date.now();
  const { cost, ms } = price.spent(meeting, now);
  const length = meeting.room.minutes * 60_000;
  const over = ms - length;
  const amount = price.cents(cost);
  // whole seconds left, rounded so that "left" and the time passed always make the booking
  const time = over < 0
    ? `${price.clock(length - Math.floor(ms / 1000) * 1000)} left`
    : `${price.clock(over)} over, ${price.cents(cost - price.spent(meeting, meeting.from + length).cost)}`;
  $('amount').textContent = amount;
  $('during').style.setProperty('--chars', amount.length);
  $('during').style.setProperty('--done', Math.min(1, ms / length));
  $('during').classList.toggle('is-over', over >= 0);
  $('time').textContent = time;
  document.title = `${amount} | meeting price tag`;
  if (small) { small.amount.textContent = amount; small.time.textContent = time; small.amount.style.color = over >= 0 ? '#ff7a45' : ''; }
  // out loud every five minutes, and when the time is up
  const mark = over >= 0 && spoken < Infinity ? Infinity : Math.floor(ms / 300_000);
  if (mark > spoken) {
    spoken = mark;
    $('aloud').textContent = mark === Infinity ? `time is up. ${amount} so far.` : `${price.minutes(mark * 5)}: ${amount}.`;
  }
}
function whoIsIn() {
  $('in-room').textContent = price.people(meeting.people.at(-1)[1]);
  $('rate').textContent = price.rate(meeting);
}
function run(focus) {
  clearInterval(ticking);
  spoken = Math.floor(price.spent(meeting, Date.now()).ms / 300_000);
  whoIsIn();
  tick();
  show('during', focus && 'running');
  ticking = setInterval(tick, calm.matches ? 1000 : 100);
  stayAwake();
}
function stop() {
  clearInterval(ticking);
  awake?.release().catch(() => {});
  awake = null;
  small?.window.close();
  document.title = 'meeting price tag | what this meeting costs, live';
}
$('room').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!somebody()) return;
  meeting = price.begin(room, Date.now());
  keep();
  run(true);
});
$('during').addEventListener('click', ({ target }) => {
  const by = Number(target.closest('button')?.dataset.room ?? 0);
  if (!by) return;
  meeting = price.inTheRoom(meeting, meeting.people.at(-1)[1] + by, Date.now());
  whoIsIn();
  keep();
  tick();
});
$('end').addEventListener('click', () => {
  meeting = { ...meeting, to: Date.now() };
  keep();
  stop();
  receipt(true, true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !meeting || meeting.to !== null) return;
  tick();
  stayAwake();
});

// a small window that stays above everything else, for a screen that is
// showing slides. only chrome and edge on a computer can do it
if ('documentPictureInPicture' in window) {
  $('on-top').hidden = false;
  $('on-top').addEventListener('click', async () => {
    try {
      const w = await documentPictureInPicture.requestWindow({ width: 320, height: 110 });
      w.document.title = 'meeting price tag';
      const style = w.document.createElement('style');
      style.textContent = 'body{margin:0;min-height:100vh;display:grid;align-content:center;justify-items:center;background:#000;color:#fff;font:14px ui-monospace,Menlo,Consolas,monospace}b{font-size:min(17vw,60vh);line-height:1;letter-spacing:-.04em;font-variant-numeric:tabular-nums}';
      const [amount, time] = ['b', 'span'].map((tag) => w.document.createElement(tag));
      w.document.head.append(style);
      w.document.body.append(amount, time);
      small = { window: w, amount, time };
      $('on-top').hidden = true;
      w.addEventListener('pagehide', () => { small = null; $('on-top').hidden = false; });
      tick();
    } catch { /* it was refused or closed: the page still has the number */ }
  });
}

// ── after: the receipt ──────────────────────────────────────────────────────
// twenty teeth, from the right edge to the left one
$('slip').style.setProperty('--torn', `polygon(0 0, 100% 0, ${Array.from({ length: 41 }, (_, i) => `${100 - i * 2.5}% calc(100% - ${i % 2 ? 0 : 9}px)`).join()})`);
function receipt(focus, fresh) {
  const slip = price.receipt(meeting);
  const p = (text) => Object.assign(document.createElement('p'), { textContent: text });
  $('when').textContent = slip.when;
  $('each').textContent = slip.each;
  $('lines').replaceChildren(...slip.rows.map(([what, much]) => {
    const row = document.createElement('tr');
    row.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: what }), Object.assign(document.createElement('td'), { textContent: much }));
    return row;
  }));
  $('total').textContent = slip.total;
  $('notes').replaceChildren(...slip.notes.map(p));
  // ten minutes past the booking is usually somebody who forgot this was running
  $('forgot').hidden = slip.over < 600_000;
  $('forgot').textContent = `forgot to stop it? charge the booked ${price.minutes(meeting.room.minutes)}`;
  $('slip').classList.toggle('fresh', Boolean(fresh));
  show('after', focus && 'adjourned');
}
$('copy').addEventListener('click', () => copy(price.receiptText(price.receipt(meeting), HERE), 'said-after', 'copied.'));
$('resume').addEventListener('click', () => { meeting = { ...meeting, to: null }; keep(); run(true); });
$('forgot').addEventListener('click', () => { meeting = { ...meeting, to: meeting.from + meeting.room.minutes * 60_000 }; keep(); receipt(true); });
$('again').addEventListener('click', () => { meeting = null; fill(); show('before', 'name'); });

// the same receipt, drawn. one that is torn off, on the black it was printed on
function draw(slip) {
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  const [W, M, P] = [1080, 90, 64];
  const face = getComputedStyle(document.body).fontFamily;
  const lines = [
    ['meeting price tag', '', 40, '700', 66], [slip.when, '', 27, '400', 42], [slip.each, '', 27, '400', 84],
    ...slip.rows.map(([a, b]) => [a, b, 31, '400', 50]),
    null,
    ['total', slip.total, 60, '700', 104],
    ...slip.notes.map((t) => [t, '', 27, '400', 42]),
  ];
  const tall = lines.reduce((all, l) => all + (l ? l[4] : 64), 0);
  canvas.width = W;
  canvas.height = M * 2 + P * 2 + tall + 60;
  c.fillRect(0, 0, W, canvas.height);
  const bottom = canvas.height - M - 40;
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(M, M); c.lineTo(W - M, M); c.lineTo(W - M, bottom);
  const teeth = 30;
  for (let i = 1; i <= teeth * 2; i++) c.lineTo(W - M - ((W - 2 * M) * i) / (teeth * 2), bottom + (i % 2 ? 16 : 0));
  c.fill();
  c.fillStyle = '#000';
  let y = M + P;
  for (const l of lines) {
    if (!l) { c.fillRect(M + P, y + 20, W - 2 * (M + P), 2); y += 64; continue; }
    const [a, b, size, weight, step] = l;
    c.font = `${weight} ${size}px ${face}`;
    // long words in a narrow face still have to fit the paper
    const room = W - 2 * (M + P);
    const wide = c.measureText(a + b).width + (b ? 24 : 0);
    if (wide > room) c.font = `${weight} ${Math.floor((size * room) / wide)}px ${face}`;
    c.textAlign = 'left'; c.fillText(a, M + P, y + size * 0.85);
    c.textAlign = 'right'; c.fillText(b, W - M - P, y + size * 0.85);
    y += step;
  }
  c.textAlign = 'center'; c.fillStyle = '#999'; c.font = `400 24px ${face}`;
  c.fillText('adrianlumley.co/lab/meeting-cost', W / 2, canvas.height - 42);
  return canvas;
}
$('picture').addEventListener('click', () => {
  draw(price.receipt(meeting)).toBlob(async (blob) => {
    if (!blob) return say('said-after', 'the picture could not be made.');
    const file = new File([blob], 'meeting-receipt.png', { type: 'image/png' });
    // on a phone the share sheet is how a picture gets into the photos
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (error) { if (error.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    say('said-after', `downloading ${file.name}.`);
  }, 'image/png');
});

// ── open ────────────────────────────────────────────────────────────────────
fill();
if (meeting?.to === null) run(false);
else if (meeting) receipt(false, false);
