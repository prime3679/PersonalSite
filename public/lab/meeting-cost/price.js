// What a meeting costs. Only figures and words: nothing here touches the page,
// so src/meeting-price.test.ts can hold it to the essay (/writing/meeting-cost/).

// 52 weeks of 40 hours
export const HOURS_A_YEAR = 2080;
// taxes and benefits on top of a salary. the essay's own figure: $150,000
// loaded is $200,000. the us average is nearer 43% (bls, june 2026)
export const LOAD = 4 / 3;

export const EVERY = {
  once: { label: 'just once', times: 1 },
  weekdays: { label: 'every weekday', times: 260 },
  weekly: { label: 'weekly', times: 52 },
  fortnightly: { label: 'every two weeks', times: 26 },
  monthly: { label: 'monthly', times: 12 },
};

// rough figures, all in, and every one of them can be typed over
export const ROLES = {
  bigtech: {
    label: 'big tech',
    rows: [['IC, senior engineer', 280000], ['staff, eng manager', 420000], ['director', 600000], ['senior director, VP', 900000], ['SVP, C-suite', 2000000]],
  },
  startup: {
    label: 'startup',
    rows: [['IC, senior engineer', 160000], ['staff, eng manager', 220000], ['director', 280000], ['VP', 380000], ['founder, C-suite', 600000]],
  },
  enterprise: {
    label: 'enterprise',
    rows: [['senior IC', 120000], ['manager', 160000], ['director', 220000], ['senior director, VP', 320000], ['SVP, C-suite', 600000]],
  },
  agency: {
    label: 'agency',
    rows: [['senior, lead', 90000], ['manager, supervisor', 120000], ['director', 160000], ['group director, VP', 220000], ['partner, C-suite', 400000]],
  },
  nonprofit: {
    label: 'nonprofit',
    rows: [['senior staff', 70000], ['manager', 95000], ['director', 130000], ['deputy director, VP', 180000], ['executive director', 280000]],
  },
};

const MOST = { people: 999, pay: 99_999_999, minutes: 1440 };
const whole = (value, least, most, otherwise) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= least ? Math.min(n, most) : otherwise;
};

/** "$150,000", "150k", "1.2m" and "150000" are all pay. null when it is not a number. */
export function readPay(text) {
  const found = /^\$?\s*([\d,]*\.?\d+)\s*([km])?$/i.exec(String(text).trim());
  if (!found) return null;
  const times = { k: 1e3, m: 1e6 }[found[2]?.toLowerCase()] ?? 1;
  return whole(Number(found[1].replaceAll(',', '')) * times, 1, MOST.pay, null);
}

// just once: a yearly figure on a receipt is one that somebody asked for
export const STARTING_ROOM = Object.freeze({ by: 'average', people: 8, pay: 150000, minutes: 30, every: 'once' });

/** any object at all, made into a room that can be priced */
export function asRoom(from = {}) {
  const minutes = whole(from.minutes, 1, MOST.minutes, STARTING_ROOM.minutes);
  const every = Object.hasOwn(EVERY, from.every ?? '') ? from.every : STARTING_ROOM.every;
  if (from.by === 'roles') {
    const kind = Object.hasOwn(ROLES, from.kind ?? '') ? from.kind : 'bigtech';
    return {
      by: 'roles', kind, minutes, every,
      counts: ROLES[kind].rows.map((_, i) => whole(from.counts?.[i], 0, MOST.people, 0)),
      pays: ROLES[kind].rows.map(([, pay], i) => whole(from.pays?.[i], 1, MOST.pay, pay)),
    };
  }
  return { by: 'average', minutes, every, people: whole(from.people, 1, MOST.people, STARTING_ROOM.people), pay: whole(from.pay, 1, MOST.pay, STARTING_ROOM.pay) };
}

export const headcount = (room) => (room.by === 'roles' ? room.counts.reduce((a, b) => a + b, 0) : room.people);

/** dollars an hour for everybody in the room */
export const perHour = (room) =>
  (room.by === 'roles' ? room.counts.reduce((sum, n, i) => sum + n * room.pays[i], 0) : room.people * room.pay * LOAD) / HOURS_A_YEAR;

/** and for one of them, or for the average of them */
export const each = (room) => perHour(room) / headcount(room);

export const booked = (room) => (perHour(room) * room.minutes) / 60;
export const aYear = (room, once = booked(room)) => once * EVERY[room.every].times;

/** the same people priced the other way, at the same price: by role they all start
    in the first row at what was typed, and one average is the average of the roles */
export function otherWay(room) {
  const [{ minutes, every }, n] = [room, headcount(room)];
  return room.by === 'average'
    ? asRoom({ by: 'roles', minutes, every, counts: [n], pays: [room.pay * LOAD] })
    : asRoom({ by: 'average', minutes, every, ...(n && { people: n, pay: (each(room) * HOURS_A_YEAR) / LOAD }) });
}

/* ── a meeting: who was in it from when, by the clock on the wall ─────────
   { room, from, to, people: [[since, how many], …] }. times are ms. it runs on
   the clock and not on frames, so a phone that slept still owes the money     */

export const begin = (room, now) => ({ room, from: now, to: null, people: [[now, headcount(room)]] });

export function inTheRoom(meeting, people, now) {
  const n = whole(people, 1, MOST.people, 1);
  // two changes inside ten seconds are one: somebody is pressing + + +
  const kept = meeting.people.filter(([since], i) => i === 0 || now - since > 10_000);
  if (kept.length === 1 && now - meeting.from < 10_000) return { ...meeting, people: [[meeting.from, n]] };
  // and one that was taken straight back is none
  return { ...meeting, people: kept.at(-1)[1] === n ? kept : [...kept, [now, n]] };
}

/** what had been spent by a moment: dollars, and hours of work */
export function spent(meeting, now) {
  const until = Math.max(meeting.from, Math.min(now, meeting.to ?? Infinity));
  let hours = 0;
  meeting.people.forEach(([since, n], i) => {
    const next = meeting.people[i + 1]?.[0] ?? Infinity;
    hours += (n * Math.max(0, Math.min(until, next) - since)) / 3_600_000;
  });
  return { hours, cost: hours * each(meeting.room), ms: until - meeting.from };
}

/** what it is costing, with whoever is in the room now */
export function rate(meeting) {
  const hour = each(meeting.room) * meeting.people.at(-1)[1];
  return `${cents(hour / 60)} a minute, ${dollars(hour)} an hour`;
}

/* ── words ──────────────────────────────────────────────────────────────── */

export const dollars = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const cents = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const people = (n) => (n === 1 ? '1 person' : `${n.toLocaleString('en-US')} people`);
export const minutes = (n) => (n === 1 ? '1 minute' : `${n.toLocaleString('en-US')} minutes`);
export function clock(ms) {
  const s = Math.floor(ms / 1000);
  const [h, m, r] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, String(s % 60).padStart(2, '0')];
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
function work(hours) {
  const all = Math.round(hours * 60);
  const [h, m] = [Math.floor(all / 60), all % 60];
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
}

const average = (room) => (room.by === 'roles' ? ' on average' : '');

/** the whole sum, in words */
export const sum = (room) => (headcount(room)
  ? `${people(headcount(room))} × ${minutes(room.minutes)} × ${cents(each(room))} an hour${average(room)}`
  : 'nobody in the room yet');

/** the line nobody puts on the calendar invite. the sum is in it, so nobody has to open a link to check it */
export function inviteLine(room, url) {
  const year = EVERY[room.every].times > 1 ? ` ${EVERY[room.every].label}, that’s ${dollars(aYear(room))} a year.` : '';
  return `price of this meeting: about ${dollars(booked(room))} (${sum(room)}).${year}\nchange the numbers: ${url}`;
}

/** the receipt. every row is money that was spent, and the rows add up to the
    total in whole cents. the page, the copy and the picture all read from here */
export function receipt(meeting) {
  const { room, from, to } = meeting;
  const end = from + room.minutes * 60_000;
  const cent = (n) => Math.round(n * 100) / 100;
  const upTo = (t) => cent(spent(meeting, t).cost);
  // the clock showed whole seconds, so that is how long things lasted
  const at = (t) => Math.floor((t - from) / 1000) * 1000;
  // a new row when people came or went, and when the booked time ran out
  const edges = [from, ...[...meeting.people.map(([since]) => since), end].sort((x, y) => x - y).filter((t) => at(t) > 0 && at(t) < at(to)), to];
  const rows = edges.slice(0, -1).map((since, i) => {
    const until = edges[i + 1];
    const n = meeting.people.findLast(([t]) => t <= since)[1];
    return [`${people(n)}, ${clock(at(until) - at(since))}${since >= end ? ' over' : ''}`, cents(upTo(until) - upTo(since))];
  }).filter(([, much], i) => i === 0 || much !== cents(0));
  const total = upTo(to);
  const saved = cent(booked(room)) - total;
  const { times, label } = EVERY[room.every];
  const day = new Date(from).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  // 9:00 to 9:31 am, and 11:45 am to 12:20 pm. some browsers put a narrow space before the am
  const [[start, half], [stop, ending]] = [from, to].map((t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase().split(/\s/));
  return {
    when: `${day}, ${start}${half === ending ? '' : ` ${half}`} to ${stop} ${ending}`,
    each: `${cents(each(room))} an hour each${average(room) && `,${average(room)}`}`,
    rows,
    total: cents(total),
    notes: [
      `${work(spent(meeting, to).hours)} of work, between you`,
      at(to) < at(end) && saved > 0 && `${clock(at(end) - at(to))} early, ${cents(saved)} given back`,
      times > 1 && `${label}, that’s ${dollars(aYear(room, total))} a year`,
    ].filter(Boolean),
    over: Math.max(0, to - end),
  };
}

export function receiptText(slip, url) {
  const wide = Math.max(...slip.rows.map(([a, b]) => a.length + b.length)) + 4;
  const line = ([a, b]) => `${a} ${'.'.repeat(Math.max(2, wide - a.length - b.length - 2))} ${b}`;
  return ['meeting price tag', slip.when, slip.each, '', ...slip.rows.map(line), line(['total', slip.total]), '', ...slip.notes, '', url].join('\n');
}

/* ── a link that opens the same room ────────────────────────────────────── */

export function roomLink(room) {
  const q = new URLSearchParams(
    room.by === 'roles'
      ? { roles: room.kind, count: room.counts.join('.'), pay: room.pays.join('.') }
      : { people: room.people, pay: room.pay },
  );
  q.set('minutes', room.minutes);
  q.set('every', room.every);
  return `#${q}`;
}

export function readLink(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, ''));
  if (!q.has('people') && !q.has('roles')) return null;
  const rest = { minutes: q.get('minutes') ?? undefined, every: q.get('every') ?? undefined };
  const list = (key) => (q.get(key) ?? '').split('.');
  return q.has('roles')
    ? asRoom({ by: 'roles', kind: q.get('roles'), counts: list('count'), pays: list('pay').map((n) => n || undefined), ...rest })
    : asRoom({ by: 'average', people: q.get('people'), pay: q.get('pay') ?? undefined, ...rest });
}
