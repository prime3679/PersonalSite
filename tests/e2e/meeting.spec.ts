import { expect, test, type Page } from '@playwright/test';

const monday = new Date('2027-01-04T14:00:00Z');
const open = async (page: Page, hash = '') => {
  await page.clock.install({ time: monday });
  await page.goto(`/lab/meeting-cost/${hash}`);
};
const dollars = async (page: Page, id: string) => Number((await page.locator(id).textContent())!.replace(/[^\d.]/g, ''));

test('the price is on the first screen before anything is typed, and follows what is', async ({ page }) => {
  // what safari leaves of an iphone, with its bars showing
  await page.setViewportSize({ width: 390, height: 664 });
  await open(page);
  await expect(page.locator('#tag')).toContainText('$385');
  await expect(page.locator('#tag')).toContainText('8 people × 30 minutes × $96.15 an hour');
  await expect(page.locator('#tag')).toContainText('if weekly, $20,000 a year');
  await expect(page.getByRole('button', { name: 'start meeting' })).toBeInViewport({ ratio: 1 });
  // the essay's own meeting comes out at the essay's own price
  await page.getByLabel('people', { exact: true }).fill('20');
  await page.getByLabel('average salary').fill('150k');
  await page.getByLabel('minutes booked').fill('60');
  await expect(page.locator('#price')).toHaveText('$1,923');
  await expect(page.locator('#year')).toHaveText('if weekly, $100,000 a year');
  await page.getByLabel('how often').selectOption('monthly');
  await expect(page.locator('#year')).toHaveText('monthly, $23,077 a year');
  // "shorter" goes down to a minute, and never up
  await page.getByLabel('minutes booked').fill('3');
  await page.getByRole('button', { name: 'shorter' }).click();
  await expect(page.getByLabel('minutes booked')).toHaveValue('1');
});

test('people write amounts their own way, and one that cannot be read is never priced in silence', async ({ page }) => {
  await open(page);
  const [people, salary, minutes] = [page.getByLabel('people', { exact: true }), page.getByLabel('average salary'), page.getByLabel('minutes booked')];
  for (const [field, typed, means] of [[people, '1,000', '1000'], [minutes, '1h 30', '90'], [minutes, '1:15', '75'], [salary, '150.000', '$150,000'], [salary, '$75 an hour', '$156,000']] as const) {
    await field.fill(typed);
    await field.press('Tab');
    await expect(field, typed).toHaveValue(means);
  }
  const was = await page.locator('#price').textContent();
  // halfway through typing is not wrong yet
  await salary.fill('£65000');
  await expect(salary).toHaveAttribute('aria-invalid', 'false');
  // once it is left it stays as it was typed, and says so, in sight and out loud
  await salary.press('Tab');
  await expect(salary).toHaveValue('£65000');
  await expect(salary).toHaveAttribute('aria-invalid', 'true');
  await expect(salary).toHaveAccessibleDescription(/^can’t use that\. try 95000/);
  await expect(page.locator('#loaded')).toBeVisible();
  await expect(page.locator('#aloud')).toHaveText(/^average salary: can’t use that/);
  // nothing starts on it, and nothing is copied
  for (const button of ['start meeting', 'copy for invite']) {
    await minutes.focus();
    await page.getByRole('button', { name: button }).click();
    await expect(salary, button).toBeFocused();
    await expect(page.locator('#during')).toBeHidden();
    await expect(page.locator('#said-before')).toBeEmpty();
  }
  await expect(page.locator('#price')).toHaveText(was!);
  // 120 is thousands a year, or dollars an hour. it asks which
  for (const [typed, means] of [['120k', '$120,000'], ['$120 an hour', '$249,600']]) {
    await salary.fill('120');
    await salary.press('Tab');
    await expect(salary).toHaveAccessibleDescription('120k a year, or $120 an hour?');
    // nobody is paid that in a year, so it does not take that for an answer
    await salary.fill('120 a year');
    await salary.press('Enter');
    await expect(salary).toHaveAttribute('aria-invalid', 'true');
    await expect(salary).toHaveAccessibleDescription('120k a year, or $120 an hour?');
    await salary.fill(typed!);
    await salary.press('Tab');
    await expect(salary).toHaveValue(means!);
  }
  await salary.fill('£65000');
  // an amount puts it right at once
  await salary.fill('65000');
  await expect(salary).toHaveAttribute('aria-invalid', 'false');
  await expect(salary).toHaveAccessibleDescription(/with taxes and benefits/);
  // and so do the buttons beside a field
  await people.fill('ten');
  await people.press('Enter');
  await expect(people).toHaveAccessibleDescription(/^can’t use that/);
  await page.getByRole('button', { name: 'one person fewer' }).click();
  await expect(people).toHaveValue('999');
  await expect(people).toHaveAccessibleDescription('');
  // the part of it that could be read is not priced either, while it is typed or after
  const then = await page.locator('#price').textContent();
  await salary.focus();
  await page.keyboard.type('1e6');
  await expect(page.locator('#price')).toHaveText(then!);
  await salary.press('Tab');
  await expect(salary).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#price')).toHaveText(then!);
  await salary.focus();
  await page.keyboard.type('65000');
  // an empty field is not a price either, and one that is left empty is put back
  await people.focus();
  await page.keyboard.type('7');
  await page.keyboard.press('Backspace');
  await people.press('Enter');
  await expect(page.locator('#during')).toBeHidden();
  await people.press('Tab');
  await expect(people).toHaveValue('999');
  await page.getByRole('button', { name: 'price it by role instead' }).click();
  await page.getByLabel('how many, director', { exact: true }).fill('a few');
  await page.getByRole('button', { name: 'start meeting' }).click();
  await expect(page.getByLabel('how many, director', { exact: true })).toBeFocused();
  // what cannot be seen does not stand in the way
  await page.getByRole('button', { name: 'use one average instead' }).click();
  await page.getByRole('button', { name: 'start meeting' }).click();
  await expect(page.locator('#during')).toBeVisible();
});

test('return says that a number is done, and starts nothing', async ({ page }) => {
  await open(page);
  const salary = page.getByLabel('average salary');
  await salary.fill('95000');
  await salary.press('Enter');
  await expect(salary).toHaveValue('$95,000');
  await expect(salary).toBeFocused();
  await salary.fill('lots');
  await salary.press('Enter');
  await expect(salary).toHaveAttribute('aria-invalid', 'true');
  await expect(salary).toBeFocused();
  // and typing goes on where it was
  await page.keyboard.type('80k');
  await page.keyboard.press('Enter');
  await expect(salary).toHaveValue('$80,000');
  await page.getByLabel('how often').press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.locator('#during')).toBeHidden();
  await page.getByRole('button', { name: 'start meeting' }).press('Enter');
  await expect(page.locator('#during')).toBeVisible();
});

test('a phone puts its keyboard away when a number is done', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: browser.browserType().name() !== 'firefox', viewport: { width: 390, height: 664 } });
  const page = await context.newPage();
  await open(page);
  test.skip(!await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'this browser cannot pretend to be a phone');
  const salary = page.getByLabel('average salary');
  await salary.fill('95000');
  await salary.press('Enter');
  await expect(salary).not.toBeFocused();
  await salary.fill('lots');
  await salary.press('Enter');
  await expect(salary).toBeFocused();
  await context.close();
});

// the line under the buttons says it as well, but that can be below the edge of a phone
test('a button that copied says so itself, in the same place', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } }); });
  await page.setViewportSize({ width: 390, height: 664 });
  await open(page);
  const words = (id: string) => page.locator(id).evaluate((node) => getComputedStyle(node, '::after').content);
  for (const [id, name] of [['#invite', 'copy for invite'], ['#copy', 'copy receipt']] as const) {
    const button = page.getByRole('button', { name, exact: true });
    const place = () => button.evaluate((node) => { const { x, y, width, height } = node.getBoundingClientRect(); return [x, y + scrollY, width, height].map(Math.round); });
    const was = await place();
    await button.click();
    expect(await words(id)).toMatch(/^"copied"/);
    await expect(button, 'the name of it stays').toBeInViewport({ ratio: 1 });
    expect(await place()).toEqual(was);
    await page.clock.fastForward(3000);
    expect(await words(id)).toBe('none');
    if (id === '#copy') break;
    await page.getByRole('button', { name: 'start meeting' }).click();
    await page.getByRole('button', { name: 'end meeting' }).click();
  }
});

test('the line for the invite carries the price and a link that opens the same room', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only chromium lets a test read the clipboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.getByRole('button', { name: 'one more person' }).click();
  const price = (await page.locator('#price').textContent())!;
  await page.getByRole('button', { name: 'copy for invite' }).click();
  await expect(page.locator('#said-before')).toContainText('copied');
  const line = await page.evaluate(() => navigator.clipboard.readText());
  expect(line).toContain(`about ${price} (9 people × 30 minutes × $96.15 an hour).`);
  const other = await context.newPage();
  await other.goto(`/lab/meeting-cost/${new URL(line.match(/https:\S+/)![0]).hash}`);
  await expect(other.locator('#price')).toHaveText(price);
  await expect(other.getByLabel('people', { exact: true })).toHaveValue('9');
});

test('where an app will not let a page copy, the words are there to copy by hand', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }));
  await open(page);
  await page.getByRole('button', { name: 'copy for invite' }).click();
  await expect(page.getByLabel('the line for the invite')).toBeFocused();
  await expect(page.getByLabel('the line for the invite')).toHaveValue(/about \$385 \(8 people × 30 minutes × \$96\.15 an hour\)/);
  // and they are gone as soon as they are no longer true
  for (const other of [() => page.getByRole('button', { name: 'one more person' }).click(), () => page.getByLabel('how often').selectOption('weekly'), () => page.getByRole('button', { name: 'price it by role instead' }).click()]) {
    await other();
    await expect(page.getByLabel('the line for the invite')).toBeHidden();
    await page.getByRole('button', { name: 'copy for invite' }).click();
    await expect(page.getByLabel('the line for the invite')).toBeVisible();
  }
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.clock.fastForward('01:00:00');
  await page.getByRole('button', { name: 'end meeting' }).click();
  await page.getByRole('button', { name: 'copy receipt' }).click();
  await expect(page.getByLabel('the receipt in words')).toHaveValue(/total/);
  await page.getByRole('button', { name: /^forgot to stop it/ }).click();
  await expect(page.getByLabel('the receipt in words')).toBeHidden();
  await page.getByRole('button', { name: 'copy receipt' }).click();
  await page.getByRole('button', { name: /keep going/ }).click();
  await page.getByRole('button', { name: 'end meeting' }).click();
  await expect(page.getByLabel('the receipt in words')).toBeHidden();
});

test('a running meeting survives a reload and a sleeping laptop, and ends in a receipt that adds up', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.getByRole('button', { name: 'start meeting' }).click();
  await expect(page.getByRole('heading', { name: 'the meeting is running' })).toBeFocused();
  // asleep: no timer fires, and the clock on the wall goes on
  await page.clock.fastForward('12:00');
  await expect(page.locator('#time')).toHaveText(/^(18:00|17:5\d) left$/);
  await expect(page.locator('#rate')).toHaveText('$12.82 a minute, $769 an hour');
  await page.getByRole('button', { name: 'somebody joined' }).click();
  await expect(page.locator('#rate')).toHaveText('$14.42 a minute, $865 an hour');
  await page.reload();
  await expect(page.locator('#in-room')).toHaveText('9 people');
  await expect(page.locator('#rate')).toHaveText('$14.42 a minute, $865 an hour');
  const before = await dollars(page, '#amount');
  expect(before).toBeGreaterThan(150);
  await page.clock.fastForward('20:00');
  await expect(page.locator('#time')).toHaveText(/^2:\d\d over, \$\d/);
  const last = await dollars(page, '#amount');
  await expect(page.locator('#aloud')).toHaveText(/^time is up\. \$\d/);
  await page.getByRole('button', { name: 'end meeting' }).click();
  await expect(page.getByRole('heading', { name: 'meeting adjourned' })).toBeFocused();
  // said once, and not left lying about for somebody who reads the receipt by ear
  await page.clock.fastForward('00:05');
  await expect(page.locator('#aloud')).toBeEmpty();
  const rows = await page.locator('#lines tr').allTextContents();
  expect(rows.map((r) => r.replace(/\$.*/, ''))).toEqual([expect.stringMatching(/^8 people, 12:\d\d$/), expect.stringMatching(/^9 people, 1\d:\d\d$/), expect.stringMatching(/^9 people, 2:\d\d over$/)]);
  const total = await dollars(page, '#total');
  expect(rows.reduce((sum, r) => sum + Number(r.split('$')[1]), 0)).toBeCloseTo(total, 2);
  expect(Math.abs(total - last)).toBeLessThan(0.5);
  if (browserName !== 'chromium') return;
  await page.getByRole('button', { name: 'copy receipt' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const part of [...rows.flatMap((r) => r.split(/(?=\$)/)), ...(await page.locator('#slip p').allTextContents())]) expect(copied).toContain(part);
  // it is forwarded: no yearly figure that nobody entered, and a link to the tool and not to another price
  expect(copied).not.toContain('a year');
  expect(copied).toMatch(/\nhttps:\/\/adrianlumley\.co\/lab\/meeting-cost\/$/);
});

test('a meeting that somebody forgot can be charged as booked, and one that is not over can go on', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.clock.fastForward('03:00:00');
  await page.getByRole('button', { name: 'end meeting' }).click();
  await expect(page.locator('#total')).toHaveText(/^\$2,3\d\d\.\d\d$/);
  const ran = (await page.locator('#total').textContent())!;
  await page.getByRole('button', { name: /^forgot to stop it/ }).click();
  await expect(page.locator('#total')).toHaveText('$384.62');
  await expect(page.locator('#said-after')).toHaveText('the total is $384.62 now.');
  // when it really ended is kept, and a reload does not change that
  await page.reload();
  await expect(page.locator('#total')).toHaveText('$384.62');
  await page.getByRole('button', { name: /^it did run over\? charge all 3:00:/ }).click();
  await expect(page.locator('#total')).toHaveText(ran);
  await page.getByRole('button', { name: /^forgot to stop it/ }).click();
  await page.getByRole('button', { name: /keep going/ }).click();
  await expect(page.locator('#amount')).toHaveText(/^\$2,3/);
  await page.getByRole('button', { name: 'end meeting' }).click();
  await expect(page.getByRole('button', { name: /^forgot to stop it/ })).toBeVisible();
  await page.getByRole('button', { name: 'price another meeting' }).click();
  await expect(page.getByRole('heading', { name: 'meeting price tag' })).toBeFocused();
});

test('a receipt is never thrown away: not for the next meeting, not for a link, not by a reload', async ({ page }) => {
  await open(page);
  const kept = page.locator('#past button');
  await expect(kept).toHaveCount(0);
  const totals: string[] = [];
  const meet = async (long: string) => {
    await page.getByRole('button', { name: 'start meeting' }).click();
    await page.clock.fastForward(long);
    await page.getByRole('button', { name: 'end meeting' }).click();
    totals.unshift((await page.locator('#total').textContent())!);
  };
  await meet('10:00');
  await page.getByRole('button', { name: 'price another meeting' }).click();
  await expect(kept).toHaveText([/^receipt, \d+:00 to \d+:10 [ap]m, \$128\.\d\d$/]);
  await meet('20:00');
  // the same tab, and somebody else's room
  await page.goto('/lab/meeting-cost/#people=3&pay=90000&minutes=15&every=weekly');
  await expect(page.locator('#what')).toContainText('3 people × 15 minutes');
  const total = (text: string) => text.match(/\$[\d.,]+$/)![0];
  expect((await kept.allTextContents()).map(total)).toEqual(totals);
  await kept.nth(1).click();
  await expect(page.getByRole('heading', { name: 'meeting adjourned' })).toBeFocused();
  await expect(page.locator('#total')).toHaveText(totals[1]!);
  await page.getByRole('button', { name: 'price another meeting' }).click();
  // the last one that was looked at comes first, and the room is still the one that was sent
  expect((await kept.allTextContents()).map(total)).toEqual([totals[1], totals[0]]);
  await expect(page.locator('#what')).toContainText('3 people × 15 minutes');
  // a meeting that is running is not left for a link, and the receipts wait for it
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.goto('/lab/meeting-cost/#people=5&pay=90000&minutes=15&every=weekly');
  await expect(page.locator('#in-room')).toHaveText('3 people');
  await page.getByRole('button', { name: 'end meeting' }).click();
  await page.getByRole('button', { name: 'price another meeting' }).click();
  await expect(kept).toHaveCount(3);
  await expect(page.locator('#what')).toContainText('5 people');
});

for (const [width, height] of [[360, 640], [360, 740], [390, 664], [412, 839], [430, 740]] as const) {
  test(`two quick taps do one thing at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const twice = async (name: string | RegExp) => {
      const button = page.getByRole('button', { name });
      await button.scrollIntoViewIfNeeded();
      // a finger does not wait for the page to settle, so neither does this
      const { x, y, width: wide, height: tall } = (await button.boundingBox())!;
      await page.mouse.dblclick(x + wide / 2, y + tall / 2);
    };
    // somebody who can tap twice has been on this screen for a moment
    const settled = () => expect.poll(() => page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe('auto');
    await settled();
    await twice('start meeting');
    await expect(page.locator('#in-room')).toHaveText('8 people');
    await page.clock.fastForward('01:30:00');
    await settled();
    await twice('end meeting');
    await expect(page.locator('#after')).toBeVisible();
    await expect(page.locator('#total')).toHaveText(/^\$1,15\d/);
    await settled();
    await twice(/^forgot to stop it/);
    await expect(page.locator('#after')).toBeVisible();
    await expect(page.locator('#total')).toHaveText('$384.62');
    await settled();
    await twice('price another meeting');
    await expect(page.locator('#before')).toBeVisible();
    await expect(page.locator('#price')).toHaveText('$385');
    await expect(page.locator('#past button')).toHaveCount(1);
    // a page that has just opened takes the first tap it gets
    await page.reload();
    expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe('auto');
  });
}

test('a link that lost its end says so', async ({ page }) => {
  await open(page, '#people=20&pay=1500');
  await expect(page.locator('#asks')).toHaveText(/^the link was cut short/);
  // not at $1,500 a year
  await expect(page.locator('#what')).toHaveText('20 people × 30 minutes × $96.15 an hour');
  await page.goto('/lab/meeting-cost/#people=20&pay=150000&minutes=60&every=weekly');
  await expect(page.locator('#price')).toHaveText('$1,923');
  await expect(page.locator('#asks')).toHaveText('what will this one cost?');
});

test('pricing by role keeps the people, and every figure can be typed over', async ({ page }) => {
  await open(page);
  await page.getByLabel('average salary').fill('120k');
  const typed = (await page.locator('#price').textContent())!;
  await page.getByRole('button', { name: 'price it by role instead' }).click();
  await expect(page.locator('#what')).toContainText('8 people');
  // the price stays where it was until somebody changes it
  await expect(page.locator('#price')).toHaveText(typed);
  await expect(page.getByLabel('yearly cost, team member')).toHaveValue('$160,000');
  // the other figures follow from it, and it does not say what kind of place this is before somebody has
  await expect(page.getByLabel('yearly cost, manager', { exact: true })).toHaveValue('$220,000');
  const kind = page.getByLabel('what kind of place');
  const label = () => kind.evaluate((node: HTMLSelectElement) => node.selectedOptions[0]!.label);
  expect(await label()).toBe('choose one');
  await expect(kind).toHaveAccessibleDescription('rough yearly cost, all in, going by the average. type over any of it');
  // that is not an answer, and no key picks it
  await expect(kind.locator('option').first()).toBeDisabled();
  await kind.selectOption('bigtech');
  await expect(kind).toHaveAccessibleDescription('rough yearly cost, all in. type over any of it');
  await expect(page.getByLabel('yearly cost, IC, senior engineer')).toHaveValue('$280,000');
  expect(await label()).toBe('big tech');
  await kind.selectOption('nonprofit');
  expect(await label()).toBe('nonprofit');
  await expect(page.locator('#what')).toContainText('8 people');
  const was = await page.locator('#price').textContent();
  await page.getByRole('button', { name: 'one more, director', exact: true }).click();
  await page.getByLabel('yearly cost, director', { exact: true }).fill('200000');
  // it is still the place that somebody said it was
  expect(await label()).toBe('nonprofit');
  await expect(page.locator('#what')).toContainText('9 people');
  // 8 senior staff at $70,000 and a director at $200,000, for half an hour
  await expect(page.locator('#price')).toHaveText(`$${Math.round((8 * 70_000 + 200_000) / 2080 / 2)}`);
  expect(was).not.toBe(await page.locator('#price').textContent());
  const mixed = (await page.locator('#price').textContent())!;
  await page.getByRole('button', { name: 'use one average instead' }).click();
  await expect(page.locator('#what')).toContainText('9 people');
  await expect(page.locator('#price')).toHaveText(mixed);
  // straight back is the roles as they were
  await page.getByRole('button', { name: 'price it by role instead' }).click();
  await expect(page.getByLabel('how many, director', { exact: true })).toHaveValue('1');
  await expect(page.getByLabel('yearly cost, director', { exact: true })).toHaveValue('$200,000');
  // and not a dollar goes missing on the way, also over a year
  await page.goto('/lab/meeting-cost/#people=30&pay=100000&minutes=60&every=weekdays');
  await expect(page.locator('#year')).toHaveText('every weekday, $500,000 a year');
  await page.getByRole('button', { name: 'price it by role instead' }).click();
  await expect(page.getByLabel('yearly cost, team member')).toHaveValue('$133,333');
  await expect(page.locator('#year')).toHaveText('every weekday, $500,000 a year');
  // nobody in the room is not a meeting
  await page.goto('/lab/meeting-cost/#roles=startup&count=0&pay=&minutes=30&every=once');
  await page.getByRole('button', { name: 'start meeting' }).click();
  await expect(page.locator('#said-before')).toContainText('at least one person');
  await expect(page.locator('#during')).toBeHidden();
});

for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [1280, 640]] as const) {
  test(`meeting price tag fits ${width}x${height}: big to press, nothing off the side`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, '#people=999&pay=9999999&minutes=90&every=weekdays');
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await sideways()).toBeLessThanOrEqual(0);
    for (const button of await page.locator('#before button:visible').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // the string on the tag never runs through a word
    const string = (await page.locator('.tag svg').boundingBox())!;
    for (const words of ['.ways', '.before header']) expect((await page.locator(words).boundingBox())!.y + (await page.locator(words).boundingBox())!.height).toBeLessThanOrEqual(string.y + 1);
    await page.getByRole('button', { name: 'start meeting' }).click();
    await page.clock.fastForward('01:20:00');
    expect(await sideways()).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: 'end meeting' })).toBeInViewport({ ratio: 1 });
    const amount = (await page.locator('#amount').boundingBox())!;
    expect(amount.x).toBeGreaterThanOrEqual(0);
    expect(amount.x + amount.width).toBeLessThanOrEqual(width);
  });
}

test('a phone that is zoomed to twice the size scrolls one way only', async ({ page }) => {
  await page.setViewportSize({ width: 195, height: 422 });
  await open(page, '#people=128&pay=185000&minutes=90&every=weekly');
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await sideways()).toBeLessThanOrEqual(0);
  // the price is still the largest thing on the tag
  expect(await page.locator('#price').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(24);
  await page.getByRole('button', { name: 'price it by role instead' }).click();
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.clock.fastForward('01:45:00');
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'end meeting' }).click();
  expect(await sideways()).toBeLessThanOrEqual(0);
});

test('the receipt is a picture to keep, and nothing is sent anywhere', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().startsWith('http')) asked.push(new URL(r.url()).pathname); });
  await open(page);
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.clock.fastForward('31:00');
  await page.getByRole('button', { name: 'end meeting' }).click();
  const [picture] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'save picture' }).click()]);
  expect(picture.suggestedFilename()).toBe('meeting-receipt.png');
  await expect(page.locator('#said-after')).toHaveText('downloading meeting-receipt.png.');
  expect([...new Set(asked)].sort()).toEqual(['/lab/meeting-cost/', '/lab/meeting-cost/app.js', '/lab/meeting-cost/price.js']);
});

test('a receipt on paper is a receipt, and nothing to press', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.clock.fastForward('52:00');
  await page.getByRole('button', { name: 'end meeting' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#total')).toBeVisible();
  for (const control of await page.locator('button, a').all()) await expect(control).toBeHidden();
  // black on white: what is light on the screen would be faint on paper
  expect(await page.locator('#slip').evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).borderTopStyle, getComputedStyle(document.body).backgroundColor])).toEqual(['rgb(0, 0, 0)', 'solid', 'rgb(255, 255, 255)']);
});

test('with the system’s own colours the tag and the receipt are drawn with lines', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only chromium can be asked for them');
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
  await open(page);
  const edges = (where: string) => page.locator(where).evaluate((el) => [getComputedStyle(el).borderTopWidth, getComputedStyle(el).clipPath]);
  expect(await edges('.tag__card')).toEqual(['1px', 'none']);
  await expect(page.locator('.tag svg')).toBeHidden();
  await page.getByRole('button', { name: 'start meeting' }).click();
  // how much of the time has gone can still be seen
  expect(await page.locator('.during__bar').evaluate((el) => getComputedStyle(el, '::before').backgroundColor)).not.toBe(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor));
  await page.getByRole('button', { name: 'end meeting' }).click();
  expect((await edges('#slip'))[0]).toBe('1px');
});

for (const deviceScaleFactor of [1, 1.25, 2, 2.625]) {
  test(`the torn edge of the receipt has nothing under it, at ${deviceScaleFactor} pixels to a pixel`, async ({ browser, browserName }) => {
    test.skip(browserName === 'firefox' && deviceScaleFactor % 1 > 0, 'firefox rounds these');
    const context = await browser.newContext({ deviceScaleFactor, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await open(page);
    await page.getByRole('button', { name: 'start meeting' }).click();
    await page.clock.fastForward('12:00');
    await page.getByRole('button', { name: 'end meeting' }).click();
    const slip = (await page.locator('#slip').boundingBox())!;
    const png = await page.screenshot({ clip: { x: slip.x, y: slip.y + slip.height - 1, width: slip.width, height: 4 } });
    // in the last row of the paper only the points of the teeth are left, and under it nothing
    const white = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const { data: rgba } = ctx.getImageData(0, 0, image.width, image.height);
      return Math.max(...Array.from({ length: image.height }, (_, y) => Array.from({ length: image.width }, (_, x) => rgba[(y * image.width + x) * 4]! > 90).filter(Boolean).length / image.width));
    }, png.toString('base64'));
    expect(white).toBeLessThan(0.3);
    await context.close();
  });
}
