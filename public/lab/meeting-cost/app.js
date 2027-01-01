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
let cut = price.cutShort(location.hash);
// read once. after this the room is whatever is typed here, reload or not
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
addEventListener('hashchange', () => { if (price.readLink(location.hash)) location.reload(); });

function kept() {
  const sound = (m) => m && Number.isFinite(m.from) && (m.to === null || Number.isFinite(m.to)) && m.people?.length && m.people.flat().every(Number.isFinite);
  const whole = (m) => (sound(m) ? { ...m, room: price.asRoom(m.room) } : null);
  try {
    const was = JSON.parse(sessionStorage.getItem(KEEP)) ?? {};
    return { room: price.asRoom(was.room), meeting: whole(was.meeting), past: (was.past ?? []).map(whole).filter((m) => m?.to) };
  } catch {
    return { room: price.asRoom(), meeting: null, past: [] };
  }
}
// the room that is priced, the meeting that runs or has just ended, and the receipts before it
let { room, meeting, past } = kept();
function keep() {
  try { sessionStorage.setItem(KEEP, JSON.stringify({ room, meeting, past })); } catch { /* a private window may say no */ }
}
// nothing throws a receipt away: the last three can be taken out again
function putAway() {
  past = [meeting, ...past].slice(0, 3);
  meeting = null;
}
if (sent) {
  room = sent;
  // and a meeting that is still running is not left for a link
  if (meeting && meeting.to !== null) putAway();
}
// a page the browser kept as it was does not know what the tab has done since
addEventListener('pageshow', ({ persisted }) => { if (persisted) location.reload(); });

const link = () => HERE + price.roomLink(room);

// ── screens ─────────────────────────────────────────────────────────────────
function show(id, focus) {
  for (const screen of ['before', 'during', 'after']) $(screen).hidden = screen !== id;
  scrollTo(0, 0);
  if (!focus) return; // the page has just opened, and nobody has pressed anything
  $(focus).focus({ preventScroll: true });
  moved();
}
function moved() {
  for (const field of document.querySelectorAll('.by-hand')) field.hidden = true;
  // the second half of a double tap was meant for what was here before
  document.body.animate({ pointerEvents: ['none', 'none'] }, 450);
}
// and a key that is still held down has answered one question, not the next one
addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.repeat && !event.target.closest('.step')) event.preventDefault();
}, true);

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

async function copy(text, button, where, done) {
  const field = $(where).nextElementSibling;
  try {
    await navigator.clipboard.writeText(text);
    field.hidden = true;
    say(where, done);
    // and on the button, where people are looking. on a phone the line under it can be off the screen
    button.classList.add('copied');
    clearTimeout(saying[button.id]);
    saying[button.id] = setTimeout(() => button.classList.remove('copied'), 2500);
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
// the first one is there until somebody answers, and is not an answer
for (const [value, { label }] of Object.entries(price.ROLES)) $('kind').add(Object.assign(new Option(label, value), value === 'any' && { hidden: true, disabled: true }));

function roleRow([name], i) {
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = `
    <div><span class="name"></span><input class="pay" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" maxlength="24" data-is="pays" data-row="${i}" aria-describedby="role-${i}"><small id="role-${i}"></small></div>
    <div class="step">
      <button type="button" data-role="${i}" data-by="-1">&minus;</button>
      <input type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" maxlength="24" data-is="counts" data-row="${i}" aria-describedby="role-${i}">
      <button type="button" data-role="${i}" data-by="1">+</button>
    </div>`;
  row.querySelector('.name').textContent = name;
  row.querySelector('[data-is="pays"]').setAttribute('aria-label', `yearly cost, ${name}`);
  row.querySelector('[data-is="counts"]').setAttribute('aria-label', `how many, ${name}`);
  for (const b of row.querySelectorAll('button')) b.setAttribute('aria-label', `${b.dataset.by > 0 ? 'one more' : 'one fewer'}, ${name}`);
  return row;
}

// how each field is read and shown, and what to type instead of something that
// cannot be read. text like that is never priced: it stays and says so, and
// nothing starts on it
const FIELDS = {
  people: { read: (text) => price.readCount(text) || null, shown: String, like: '8' },
  pay: { read: price.readPay, shown: price.dollars, like: '95000, or $45 an hour', ask: price.whichPay },
  minutes: { read: price.readMinutes, shown: String, like: '90, or 1h 30' },
  counts: { read: price.readCount, shown: String, like: '2' },
  pays: { read: price.readPay, shown: price.dollars, like: '200000, or $95 an hour', ask: price.whichPay },
};
const field = (input) => FIELDS[input.dataset.is];
// the figure that is being used for a field, and another one put in its place
const held = ({ dataset: { is, row } }) => (row ? room[is][row] : room[is]);
const put = ({ dataset: { is, row } }, n) => change({ [is]: row ? room[is].with(Number(row), n) : n });
// what is in a field. a figure that it showed by itself is not questioned, however small
const inside = (input) => (input.value === field(input).shown(held(input)) ? held(input) : field(input).read(input.value));
const fields = () => [...$('room').querySelectorAll('[data-is]')].filter((input) => !input.closest('.rows[hidden]'));
const unread = new Set();
let had = null; // what a field held when somebody went into it
const complaint = (input) => field(input).ask?.(input.value) ?? `can’t use that. try ${field(input).like}`;

// put every field to what the room says, except one somebody is typing in, or has to look at again
function fill() {
  $('by-average').hidden = room.by !== 'average';
  $('by-roles').hidden = room.by !== 'roles';
  $('by').textContent = room.by === 'roles' ? 'use one average instead' : 'price it by role instead';
  if (room.by === 'roles') {
    const { rows } = price.ROLES[room.kind];
    if ($('roles').dataset.kind !== room.kind) {
      $('roles').replaceChildren(...rows.map(roleRow));
      $('roles').dataset.kind = room.kind;
    }
    $('kind').value = room.kind;
    $('rough').textContent = `rough yearly cost, all in${room.kind === 'any' ? ', going by the average' : ''}. type over any of it`;
  }
  $('every').value = room.every;
  for (const input of fields()) {
    const wrong = unread.has(input);
    if (!wrong && input !== document.activeElement) input.value = field(input).shown(held(input));
    input.setAttribute('aria-invalid', wrong);
  }
  const loaded = room.by === 'average' ? `${price.dollars(room.pay * price.LOAD)} with taxes and benefits, ${price.cents(price.each(room))} an hour` : '';
  for (const hint of $('room').querySelectorAll('small:not(#rough)')) {
    const wrong = [...unread].find((input) => input.getAttribute('aria-describedby') === hint.id);
    hint.textContent = wrong ? complaint(wrong) : hint.id === 'loaded' ? loaded : '';
    hint.classList.toggle('wrong', Boolean(wrong));
  }

  const tag = price.dollars(price.booked(room));
  $('price').textContent = tag;
  $('tag').style.setProperty('--chars', tag.length);
  // a sum goes on to the next line at a times sign, and nowhere else
  $('what').replaceChildren(...price.sum(room).split(/ (?=×|on )/).flatMap((part, i) => [i ? ' ' : '', Object.assign(document.createElement('span'), { textContent: part })]));
  const { label, times } = price.EVERY[room.every];
  const year = (every) => `${price.dollars(price.aYear({ ...room, every }))} a year`;
  $('year').textContent = times > 1 ? `${label}, ${year(room.every)}` : `if weekly, ${year('weekly')}`;
  keep();
}
function change(part) {
  room = price.asRoom({ ...room, ...part });
  $('by-hand').hidden = true;
  fill();
}
const steps = {
  people: (by) => ({ people: Math.max(1, room.people + by) }),
  // in quarter hours, and in fives below that
  minutes: (by) => {
    const unit = room.minutes + by * 0.5 < 15 ? 5 : 15;
    return { minutes: Math.max(1, by > 0 ? Math.floor(room.minutes / unit) * unit + unit : Math.ceil(room.minutes / unit) * unit - unit) };
  },
};

$('room').addEventListener('click', (event) => {
  const b = event.target.closest('button');
  unread.delete(b?.closest('.step')?.querySelector('input'));
  if (b?.dataset.step) change(steps[b.dataset.step](Number(b.dataset.by)));
  if (b?.dataset.role) change({ counts: room.counts.with(Number(b.dataset.role), Math.max(0, room.counts[b.dataset.role] + Number(b.dataset.by))) });
});
$('room').addEventListener('input', ({ target }) => {
  if (target.id === 'every') change({ every: target.value });
  if (target.id === 'kind') { unread.clear(); change({ kind: target.value, pays: [] }); }
  if (!target.dataset.is) return;
  // somebody halfway through a number is not wrong yet. but what cannot be read is
  // not priced by the part of it that could be, "1" of "1e6"
  const n = inside(target);
  if (n !== null) unread.delete(target);
  put(target, n ?? had);
});
// a field that is left shows the figure that is being used, or says that it cannot be read
$('room').addEventListener('focusout', ({ target }) => {
  unread.delete(target);
  if (target.dataset.is && target.value.trim() && inside(target) === null) {
    unread.add(target);
    say('aloud', `${target.getAttribute('aria-label') ?? target.labels[0].textContent}: ${complaint(target)}`);
  }
  requestAnimationFrame(fill);
});
$('room').addEventListener('focusin', ({ target }) => {
  if (!target.dataset.is) return;
  target.select();
  had = held(target);
});
// the price is there already, so return says "that is the number" and not "start". it
// reads the field as leaving it does, and puts the keyboard of a phone away
$('room').addEventListener('keydown', ({ key, target, isComposing, keyCode }) => {
  if (key !== 'Enter' || !target.dataset.is || isComposing || keyCode === 229) return;
  target.blur();
  fill();
  if (unread.has(target) || !matchMedia('(pointer: coarse)').matches) target.focus();
});

// straight back again is exactly what was there, role by role
let turned = null;
const same = (a, b) => ['by', 'people', 'pay', 'kind', 'counts', 'pays'].every((key) => String(a[key]) === String(b[key]));
$('by').addEventListener('click', () => {
  const { minutes, every } = room;
  const next = turned && same(turned.to, room) ? price.asRoom({ ...turned.from, minutes, every }) : price.otherWay(room);
  turned = { from: room, to: next };
  unread.clear();
  change(next);
});
// nothing starts, and nothing is copied, at a price that nobody typed
const ready = () => {
  const wrong = fields().find((input) => inside(input) === null);
  if (wrong) {
    unread.add(wrong);
    fill();
    if (wrong === document.activeElement) say('aloud', complaint(wrong));
    wrong.focus();
    wrong.select();
    return false;
  }
  if (price.headcount(room)) return true;
  say('said-before', 'put at least one person in the room first.');
  $('roles').querySelector('[data-by="1"]')?.focus();
  return false;
};
$('invite').addEventListener('click', () => { if (ready()) copy(price.inviteLine(room, link()), $('invite'), 'said-before', 'copied. paste it into the invite.'); });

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
    say('aloud', mark === Infinity ? `time is up. ${amount} so far.` : `${price.minutes(mark * 5)}: ${amount}.`);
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
$('start').addEventListener('click', () => {
  if (!ready()) return;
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
function print() {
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
  $('forgot').hidden = slip.over < 600_000 && !meeting.ran;
  $('forgot').textContent = meeting.ran
    ? `it did run over? charge all ${price.clock(meeting.ran - meeting.from)}`
    : `forgot to stop it? charge the booked ${price.minutes(meeting.room.minutes)}`;
}
function receipt(focus, fresh) {
  print();
  $('slip').classList.toggle('fresh', Boolean(fresh));
  show('after', focus && 'adjourned');
}
$('copy').addEventListener('click', () => copy(price.receiptText(price.receipt(meeting), HERE), $('copy'), 'said-after', 'copied.'));
$('resume').addEventListener('click', () => { meeting = { ...meeting, to: null, ran: undefined }; keep(); run(true); });
// and back again: when it really ended is not forgotten
$('forgot').addEventListener('click', () => {
  const { from, to, ran, room: { minutes } } = meeting;
  meeting = ran ? { ...meeting, to: ran, ran: undefined } : { ...meeting, to: from + minutes * 60_000, ran: to };
  keep();
  print();
  moved();
  say('said-after', `the total is ${$('total').textContent} now.`);
});
$('again').addEventListener('click', () => { putAway(); before(true); });
function before(focus) {
  $('past').replaceChildren(...past.map((m, i) => {
    const { hours, total } = price.receipt(m);
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'plain', textContent: `receipt, ${hours}, ${total}` });
    b.addEventListener('click', () => { [meeting] = past.splice(i, 1); keep(); receipt(true); });
    return b;
  }));
  $('asks').textContent = cut ? 'the link was cut short on its way here. check the numbers, or ask for it once more.' : 'what will this one cost?';
  $('asks').classList.toggle('wrong', cut);
  cut = false; // said once is enough
  fill();
  show('before', focus && 'name');
}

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
before(false);
if (meeting?.to === null) run(false);
else if (meeting) receipt(false, false);
