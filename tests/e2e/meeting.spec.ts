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
  // a slip of the finger is put back, and never becomes a price
  await page.getByLabel('average salary').fill('lots');
  await page.getByLabel('minutes booked').focus();
  await expect(page.getByLabel('average salary')).toHaveValue('$150,000');
  await expect(page.locator('#price')).toHaveText('$1,923');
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
  await page.getByRole('button', { name: 'start meeting' }).click();
  await page.getByRole('button', { name: 'end meeting' }).click();
  await page.getByRole('button', { name: 'copy receipt' }).click();
  await expect(page.getByLabel('the receipt in words')).toHaveValue(/total/);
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
  await page.getByRole('button', { name: 'end meeting' }).click();
  await expect(page.getByRole('heading', { name: 'meeting adjourned' })).toBeFocused();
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
  await page.getByRole('button', { name: /^forgot to stop it/ }).click();
  await expect(page.locator('#total')).toHaveText('$384.62');
  await expect(page.locator('#forgot')).toBeHidden();
  await page.getByRole('button', { name: /keep going/ }).click();
  await expect(page.locator('#amount')).toHaveText(/^\$2,3/);
  await page.getByRole('button', { name: 'end meeting' }).click();
  await page.getByRole('button', { name: 'price another meeting' }).click();
  await expect(page.getByRole('heading', { name: 'meeting price tag' })).toBeFocused();
});

test('pricing by role keeps the people, and every figure can be typed over', async ({ page }) => {
  await open(page);
  await page.getByLabel('average salary').fill('120k');
  const typed = (await page.locator('#price').textContent())!;
  await page.getByRole('button', { name: 'price it by role instead' }).click();
  await expect(page.locator('#what')).toContainText('8 people');
  // the price stays where it was until somebody changes it
  await expect(page.locator('#price')).toHaveText(typed);
  await expect(page.getByLabel('yearly cost, IC, senior engineer')).toHaveValue('$160,000');
  await page.getByLabel('what kind of place').selectOption('nonprofit');
  await expect(page.locator('#what')).toContainText('8 people');
  const was = await page.locator('#price').textContent();
  await page.getByRole('button', { name: 'one more, director', exact: true }).click();
  await page.getByLabel('yearly cost, director', { exact: true }).fill('200000');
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
  // nobody in the room is not a meeting
  await page.goto('/lab/meeting-cost/#roles=startup&count=0');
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
