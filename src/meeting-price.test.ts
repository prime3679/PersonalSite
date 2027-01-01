import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as price from '../public/lab/meeting-cost/price.js';

const essay = readFileSync('src/content/blog/meeting-cost.md', 'utf8');
const MIN = 60_000;
const nine = new Date(2027, 0, 4, 9, 0).getTime();

describe('the essay and the tool agree', () => {
  // "a 1-hour sync with 20 people at $150K average salary, loaded, so call it $200K total comp"
  const room = price.asRoom({ people: 20, pay: 150_000, minutes: 60, every: 'weekly' });

  it('prices the essay’s own meeting at what the essay says', () => {
    expect(essay).toContain('A 1-hour sync with 20 people at $150K average salary, loaded, so call it $200K total comp, costs about $1,900.');
    expect(price.dollars(price.booked(room))).toBe('$1,923');
    expect(essay).toContain('ticking up $0.53 every second');
    expect(price.cents(price.perHour(room) / 3600)).toBe('$0.53');
    expect(essay).toContain('about $96/hour');
    expect(price.dollars(price.perHour(room) / 20)).toBe('$96');
  });

  it('counts per minute, per hour and in all, and the rate follows whoever is there', () => {
    expect(essay).toContain('it starts counting. Per minute. Per hour. Running total.');
    const meeting = price.begin(room, nine);
    expect(price.rate(meeting)).toBe('$32.05 a minute, $1,923 an hour');
    expect(price.rate(price.inTheRoom(meeting, 10, nine + 5 * MIN))).toBe('$16.03 a minute, $962 an hour');
  });

  it('comes to a junior engineer’s salary when it is weekly', () => {
    expect(essay).toContain('Run that meeting weekly for a year and you\'ve spent more than a junior engineer\'s entire salary on it.');
    expect(price.dollars(price.aYear(room))).toBe('$100,000');
  });
});

describe('what a meeting costs', () => {
  const room = price.asRoom({ people: 8, pay: 150_000, minutes: 30, every: 'weekly' });

  it('runs on the clock: a phone that slept still owes the money', () => {
    const m = price.begin(room, nine);
    expect(price.spent(m, nine + 30 * MIN).cost).toBeCloseTo(price.booked(room), 6);
    expect(price.spent(m, nine + 60 * MIN).cost).toBeCloseTo(2 * price.booked(room), 6);
    expect(price.spent(m, nine - 5 * MIN).cost).toBe(0);
  });

  it('never runs backwards when somebody sets the clock back', () => {
    const m = price.inTheRoom(price.inTheRoom(price.begin(room, nine), 10, nine + 20 * MIN), 4, nine - 40 * MIN);
    for (let i = 1; i < m.people.length; i++) expect(m.people[i]![0]).toBeGreaterThanOrEqual(m.people[i - 1]![0]);
    const slip = price.receipt({ ...price.begin(room, nine), to: nine - 60 * MIN });
    expect([slip.rows, slip.total, slip.over]).toEqual([[['8 people, 0:00', '$0.00']], '$0.00', 0]);
    expect(JSON.stringify(slip)).not.toContain('-');
  });

  it('charges people only while they are in the room', () => {
    let m = price.begin(room, nine);
    m = price.inTheRoom(m, 4, nine + 30 * MIN);
    expect(price.spent(m, nine + 60 * MIN).cost).toBeCloseTo(1.5 * price.booked(room), 6);
    expect(price.spent(m, nine + 60 * MIN).hours).toBeCloseTo(6, 6);
    // what was already spent does not change when somebody leaves
    expect(price.spent(m, nine + 30 * MIN).cost).toBeCloseTo(price.booked(room), 6);
  });

  it('takes a burst of presses as one change, and never empties the room', () => {
    let m = price.begin(room, nine);
    for (let i = 1; i <= 5; i++) m = price.inTheRoom(m, 8 - i, nine + 20 * MIN + i * 300);
    expect(m.people).toHaveLength(2);
    expect(m.people.at(-1)![1]).toBe(3);
    expect(price.inTheRoom(m, 0, nine + 25 * MIN).people.at(-1)![1]).toBe(1);
    // one too many, and straight back: nobody came or went
    const slip = price.inTheRoom(price.inTheRoom(price.begin(room, nine), 9, nine + 5 * MIN), 8, nine + 5 * MIN + 3000);
    expect(slip.people).toEqual([[nine, 8]]);
    // a correction right after starting is who was there from the start
    expect(price.inTheRoom(price.begin(room, nine), 9, nine + 4000).people).toEqual([[nine, 9]]);
  });

  it('prices a room by role at the figures shown, typed over or not', () => {
    const roles = price.asRoom({ by: 'roles', kind: 'bigtech', counts: [4, 1, 1], minutes: 60 });
    expect(price.headcount(roles)).toBe(6);
    expect(price.perHour(roles)).toBeCloseTo((4 * 280_000 + 420_000 + 600_000) / 2080, 6);
    const typed = price.asRoom({ ...roles, pays: [200_000] });
    expect(price.perHour(typed)).toBeCloseTo((4 * 200_000 + 420_000 + 600_000) / 2080, 6);
  });

  it('costs the same whichever way it is priced', () => {
    for (const pay of [60_000, 150_000, 163_250, 1_200_000, 99_999_999]) {
      const typed = price.asRoom({ ...room, pay });
      const roles = price.otherWay(typed);
      expect(roles).toMatchObject({ by: 'roles', counts: [8, 0, 0, 0, 0], minutes: 30, every: 'weekly' });
      expect(price.booked(roles)).toBeCloseTo(price.booked(typed), 2);
      expect(price.otherWay(roles)).toEqual(typed);
    }
    // and a round salary is as round as it was, also in a link
    const back = (pay: number) => price.otherWay(price.otherWay(price.asRoom({ pay }))).pay;
    for (const pay of [1, 10, 1000, 100_000, 1_000_000, 10_000_000]) expect(back(pay)).toBe(pay);
    for (let pay = 20_500; pay < 900_000; pay += 500) expect(back(pay)).toBe(pay);
    const mixed = price.asRoom({ by: 'roles', kind: 'startup', counts: [5, 2, 0, 1], minutes: 45 });
    expect(price.otherWay(mixed)).toMatchObject({ by: 'average', people: 8, minutes: 45 });
    expect(price.booked(price.otherWay(mixed))).toBeCloseTo(price.booked(mixed), 1);
    // an empty room has no average
    expect(price.otherWay(price.asRoom({ by: 'roles' }))).toEqual(price.asRoom());
    // and not a dollar more or less is shown, on the tag or over a year
    const wrong: string[] = [];
    for (const every of ['weekly', 'weekdays']) for (const minutes of [15, 45, 60]) for (let people = 1; people <= 40; people += 1) for (let pay = 40_000; pay <= 260_000; pay += 10_000) {
      const typed = price.asRoom({ people, pay, minutes, every });
      const [one, other] = [typed, price.otherWay(typed)].map((room) => `${price.dollars(price.booked(room))}, ${price.dollars(price.aYear(room))} a year`);
      if (one !== other) wrong.push(`${people} people, ${pay}, ${minutes} minutes, ${every}: ${one} or ${other}`);
    }
    expect(wrong).toEqual([]);
  });

  it('has figures for the other roles that follow from the average, until somebody says what kind of place it is', () => {
    expect(price.otherWay(price.STARTING_ROOM)).toMatchObject({ kind: 'any', pays: price.ROLES.any.rows.map(([, pay]) => pay) });
    expect(price.otherWay(price.asRoom({ pay: 65_000 })).pays!.map(price.dollars)).toEqual(['$86,667', '$120,000', '$160,000', '$230,000', '$380,000']);
    // each of them is as many times the first as it is in the middle one of the five kinds
    const times = ({ rows }: { rows: (string | number)[][] }) => rows.map(([, pay]) => Number(pay) / Number(rows[0]![1]));
    const { any, ...kinds } = price.ROLES;
    const all = Object.values(kinds).map(times);
    expect(all).toHaveLength(5);
    expect(times(any)).toEqual(any.rows.map((_, i) => Number(all.map((one) => one[i]!).sort((a, b) => a - b)[2]!.toFixed(1))));
    // also for somebody who is paid next to nothing
    expect(price.otherWay(price.asRoom({ pay: 1 })).pays!.every((pay: number) => pay >= 1)).toBe(true);
  });

  it('shows a sum that comes to the price', () => {
    const roles = price.asRoom({ by: 'roles', kind: 'enterprise', counts: [3, 1], minutes: 45 });
    expect(price.sum(room)).toBe('8 people × 30 minutes × $96.15 an hour');
    expect(price.sum(roles)).toBe('4 people × 45 minutes × $62.50 an hour on average');
    for (const r of [room, roles]) {
      const [people, minutes, hour] = price.sum(r).match(/[\d.]+/g)!.map(Number) as [number, number, number];
      expect(price.dollars((people * minutes * hour) / 60)).toBe(price.dollars(price.booked(r)));
    }
    expect(price.sum(price.asRoom({ by: 'roles' }))).toBe('nobody in the room yet');
  });
});

describe('the receipt', () => {
  const room = price.asRoom({ people: 8, pay: 150_000, minutes: 30, every: 'weekly' });
  const money = (s: string) => Number(s.replace(/[^\d.]/g, ''));
  const adds = (slip: ReturnType<typeof price.receipt>) => slip.rows.reduce((all, [, much]) => all + money(much), 0);
  const ending = (ms: number, m = price.begin(room, nine)) => price.receipt({ ...m, to: nine + ms });

  it('sets apart what ran over', () => {
    const slip = ending(31 * MIN + 40_000);
    expect(slip.rows).toEqual([['8 people, 30:00', '$384.62'], ['8 people, 1:40 over', '$21.36']]);
    expect(slip.total).toBe('$405.98');
    expect(slip.when).toBe('Jan 4, 2027, 9:00 to 9:31 am');
    expect(slip.notes).toEqual(['4 h 13 min of work, between you', 'weekly, that’s $21,111 a year']);
  });

  it('says am or pm once where once is enough, whatever the browser puts before it', () => {
    const late = Date.parse('2027-01-04T11:45:00');
    expect(price.receipt({ ...price.begin(room, late), to: late + 35 * MIN }).when).toBe('Jan 4, 2027, 11:45 am to 12:20 pm');
    const narrow = vi.spyOn(Date.prototype, 'toLocaleTimeString').mockReturnValueOnce('9:00\u202fAM').mockReturnValueOnce('9:31\u202fAM');
    expect(ending(31 * MIN).when).toBe('Jan 4, 2027, 9:00 to 9:31 am');
    narrow.mockRestore();
  });

  it('names the second day when it ran past midnight', () => {
    const late = Date.parse('2027-01-04T23:40:00');
    const slip = price.receipt({ ...price.begin(room, late), to: late + 45 * MIN });
    expect(slip.when).toBe('Jan 4, 2027, 11:40 pm to Jan 5, 12:25 am');
    expect(price.receipt({ ...price.begin(room, nine), to: nine + 24 * 60 * MIN }).when).toBe('Jan 4, 2027, 9:00 am to Jan 5, 9:00 am');
    expect(ending(31 * MIN).hours).toBe('9:00 to 9:31 am');
  });

  it('says what was given back when it ended early', () => {
    const slip = ending(25 * MIN);
    expect(slip.rows).toEqual([['8 people, 25:00', '$320.51']]);
    expect(slip.notes).toContain('5:00 early, $64.11 given back');
    expect(slip.over).toBe(0);
  });

  it('gives a yearly figure only to somebody who said how often', () => {
    expect(price.asRoom().every).toBe('once');
    expect(price.receipt({ ...price.begin(price.asRoom(), nine), to: nine + 30 * MIN }).notes).toEqual(['4 h of work, between you']);
  });

  it('says when an hour is the average of several pays', () => {
    const roles = price.asRoom({ by: 'roles', kind: 'enterprise', counts: [3, 1], minutes: 30 });
    expect(price.receipt({ ...price.begin(roles, nine), to: nine + 30 * MIN }).each).toBe('$62.50 an hour each, on average');
    expect(ending(30 * MIN).each).toBe('$96.15 an hour each');
  });

  it('says neither when it ended on time', () => {
    const slip = ending(30 * MIN + 400);
    expect(slip.rows.map(([what]: string[]) => what)).toEqual(['8 people, 30:00']);
    expect(slip.notes.join()).not.toMatch(/early|over/);
  });

  it('gives a row to everybody who came and went', () => {
    let m = price.inTheRoom(price.begin(room, nine), 10, nine + 12 * MIN);
    m = price.inTheRoom(m, 4, nine + 20 * MIN);
    const slip = ending(33 * MIN, m);
    expect(slip.rows.map(([what]: string[]) => what)).toEqual(['8 people, 12:00', '10 people, 8:00', '4 people, 10:00', '4 people, 3:00 over']);
    expect(adds(slip)).toBeCloseTo(money(slip.total), 2);
  });

  it('adds up to the cent whatever the room and however long it ran', () => {
    for (let people = 1; people <= 40; people += 3) for (let s = 0; s < 5400; s += 211.37) {
      const m = price.inTheRoom(price.begin(price.asRoom({ people, pay: 61_250 + people * 977, minutes: 45 }), nine), people + 2, nine + 13 * MIN);
      const slip = ending(s * 1000, m);
      expect(adds(slip), `${people} people, ${s} s`).toBeCloseTo(money(slip.total), 2);
    }
  });

  it('charges what the clock showed when it was stopped', () => {
    const m = price.begin(room, nine);
    for (const ms of [999, 61_250, 31 * MIN + 870]) expect(ending(ms).total).toBe(price.cents(price.spent(m, nine + ms).cost));
  });

  it('copies exactly what it shows', () => {
    const slip = ending(31 * MIN + 40_000);
    const text = price.receiptText(slip, 'adrianlumley.co/lab/meeting-cost/');
    for (const part of [slip.when, slip.each, slip.total, ...slip.notes, ...slip.rows.flat()]) expect(text).toContain(part);
  });
});

describe('reading what people type and send', () => {
  it('reads pay the ways people write it', () => {
    for (const [typed, pay] of [
      ['150000', 150_000], ['$150,000', 150_000], ['150k', 150_000], ['1.2M', 1_200_000], [' $ 95k ', 95_000], ['90.5k', 90_500], ['90,5k', 90_500],
      // as it is written elsewhere, and on other keyboards
      ['150.000', 150_000], ['150 000', 150_000], ['150’000', 150_000], ['150.000,00', 150_000], ['150,000.00', 150_000], ['１５００００', 150_000], ['US$90k', 90_000],
      ['USD 150,000', 150_000], ['150,000 usd', 150_000], ['150,000 dollars', 150_000], ['150000$', 150_000], ['150k per annum', 150_000], ['150k p.a.', 150_000],
      // by the hour, the day, the week and the month
      ['75/hr', 156_000], ['$75 an hour', 156_000], ['75 per hour', 156_000], ['75h', 156_000], ['$600 a day', 156_000], ['3k weekly', 156_000], ['6,000/mo', 72_000], ['6,000 per mo.', 72_000], ['45 dollars an hour', 93_600], ['150k a year', 150_000], ['100k annually', 100_000],
    ] as const) expect(price.readPay(typed), typed).toBe(pay);
    // other money is not dollars, a range is not a number, and nobody is paid that much. none of it is guessed
    for (const typed of ['', ' ', '$', 'lots', '0', '-5', '0.5', '0.99', '.5', '0.4 an hour', '$0.50/hr', '1e9', '1.2.3', ',,,', '£65000', '€150,000', '150k-200k', '150k?', '75/minute', '5000 m', '200,000,000']) expect(price.readPay(typed), typed).toBeNull();
  });

  it('asks what a small number is, and never takes it for dollars a year', () => {
    for (const [typed, asks] of [['120', '120k a year, or $120 an hour?'], ['$45', '45k a year, or $45 an hour?'], [' 92.5 ', '92.5k a year, or $92.5 an hour?']] as const) {
      // nobody is paid that in a year either, so then it asks again
      for (const way of [typed, `${typed} a year`, `${typed}/yr`, `${typed} annually`]) {
        expect(price.whichPay(way), way).toBe(asks);
        expect(price.readPay(way), way).toBeNull();
      }
      // and both of its answers can be typed as they stand
      const [thousands, hourly] = asks.slice(0, -1).split(', or ');
      expect(price.readPay(thousands!)).toBe(Number(typed.replace('$', '')) * 1000);
      expect(price.readPay(hourly!)).toBe(Number(typed.replace('$', '')) * 2080);
    }
    // nor is anybody paid 6 a month
    for (const [typed, asks] of [['6 a month', '6k a month, or $6 an hour?'], ['$15/mo', '15k a month, or $15 an hour?'], ['3 weekly', '3k a week, or $3 an hour?'], ['2 a day', '2k a day, or $2 an hour?'], ['0.5k', '500k a year, or $500 an hour?']] as const) {
      expect(price.whichPay(typed), typed).toBe(asks);
      expect(price.readPay(typed), typed).toBeNull();
    }
    for (const typed of ['1500', '$1,500', '1.500', '1 500', '1.5k', '$1.5K']) {
      expect(price.whichPay(typed), typed).toBe('$1,500 a day, a month, or a year?');
      expect(price.readPay(typed), typed).toBeNull();
    }
    for (const [typed, pay] of [['$1,500 a day', 390_000], ['1500 a month', 18_000], ['1500 a year', 1500], ['5k a month', 60_000], ['10000', 10_000], ['10k', 10_000]] as const) expect(price.readPay(typed), typed).toBe(pay);
    for (const typed of ['0', '0.5', '0.4 an hour', '0.5m', '120k', '5000 m', '45/hr', '120 a month', '120 a week', '9,000 a year', '10,000', 'lots', '']) expect(price.whichPay(typed), typed).toBeNull();
  });

  it('reads minutes and people the ways people write them', () => {
    for (const [typed, minutes] of [['45', 45], ['90 min', 90], ['90m', 90], ['1h', 60], ['1 h', 60], ['2 hours', 120], ['1.5h', 90], ['1,5 h', 90], ['1h30', 90], ['1h 30', 90], ['1 hr 30 min', 90], ['1 hour and 15 minutes', 75], ['1:30', 90], ['0:45', 45], ['1,440', 1440]] as const) expect(price.readMinutes(typed), typed).toBe(minutes);
    // 1.5 may be hours or minutes, so it is neither
    for (const typed of ['', '0', '-15', '1.5', 'h', '1:75', '30 30', 'half an hour']) expect(price.readMinutes(typed), typed).toBeNull();
    for (const [typed, people] of [['8', 8], [' 12 ', 12], ['007', 7], ['1,000', 1000], ['1.000', 1000], ['0', 0]] as const) expect(price.readCount(typed), typed).toBe(people);
    for (const typed of ['', '-3', '12.5', 'ten', '1e3']) expect(price.readCount(typed), typed).toBeNull();
  });

  it('reads back every figure it shows', () => {
    for (let pay = 10_000; pay < 99_999_999; pay = Math.round(pay * 1.37)) expect(price.readPay(price.dollars(pay))).toBe(pay);
    for (let n = 1; n < 99_999; n = Math.ceil(n * 1.3)) expect([price.readCount(String(n)), price.readMinutes(String(Math.min(n, 9999)))]).toEqual([n, Math.min(n, 9999)]);
  });

  it('opens the same room from its link', () => {
    for (const room of [
      price.asRoom({ people: 20, pay: 135_000, minutes: 50, every: 'monthly' }),
      price.asRoom({ by: 'roles', kind: 'agency', counts: [2, 0, 1, 0, 1], pays: [99_000], minutes: 45, every: 'once' }),
      price.otherWay(price.asRoom({ pay: 91_000 })),
      price.otherWay(price.asRoom({ pay: 99_999_999 })),
    ]) expect(price.readLink(price.roomLink(room))).toEqual(room);
  });

  it('makes a room out of any link, and no room out of none', () => {
    expect(price.readLink('')).toBeNull();
    expect(price.readLink('#what')).toBeNull();
    expect(price.readLink('#people=-4&pay=x&minutes=99999&every=once')).toEqual({ ...price.STARTING_ROOM, minutes: 9999 });
    expect(price.readLink('#roles=__proto__&count=999999-a&pay=&minutes=30&every=once')).toMatchObject({ kind: 'any', counts: [99_999, 0, 0, 0, 0] });
  });

  it('knows a link that lost its end on the way, and takes no half number from it', () => {
    for (const room of [price.asRoom({ people: 20, pay: 135_000, minutes: 50, every: 'monthly' }), price.asRoom({ by: 'roles', kind: 'agency', counts: [2, 0, 1], minutes: 45, every: 'weekdays' })]) {
      const link = price.roomLink(room);
      expect(price.cutShort(link)).toBe(false);
      for (let end = link.indexOf('=') + 1; end < link.length; end++) {
        const short = link.slice(0, end);
        expect(price.cutShort(short), short).toBe(true);
        // what it does say is right, and the rest is what a room starts with
        const read = price.readLink(short)!;
        const start = price.asRoom({ by: read.by, kind: read.kind });
        for (const key of Object.keys(read)) expect([String(room[key as keyof typeof room]), String(start[key as keyof typeof start])], `${short}: ${key}`).toContain(String(read[key as keyof typeof read]));
      }
    }
    for (const other of ['', '#', '#what', '#before']) expect(price.cutShort(other)).toBe(false);
  });

  it('writes a line for the invite, with the sum in it', () => {
    const room = price.asRoom({ people: 8, pay: 150_000, minutes: 30, every: 'weekly' });
    expect(price.inviteLine(room, 'https://example.test/#x')).toBe(
      'price of this meeting: about $385 (8 people × 30 minutes × $96.15 an hour). weekly, that’s $20,000 a year.\nchange the numbers: https://example.test/#x',
    );
    expect(price.inviteLine({ ...room, every: 'once' }, 'x')).not.toContain('a year');
  });
});
