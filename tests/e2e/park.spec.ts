import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';

// the lawn on the homepage. it is drawn with webgl2, which a test machine may
// not have, so the live tests skip there; the still is tested everywhere.

test.use({ viewport: { width: 1280, height: 800 } });

const park = (page: Page) => page.locator('[data-park]');

async function live(page: Page) {
  await page.goto('/');
  await expect(park(page)).not.toHaveAttribute('data-park', 'wait', { timeout: 20_000 });
  test.skip((await park(page).getAttribute('data-park')) !== 'live', 'no webgl2 on this machine');
}

test.describe('the lawn, live', () => {
  // one pass of the year takes a while on a software renderer
  test.slow();
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('holds still at six months when motion is reduced, and the slider still moves the year', async ({ page }) => {
    await live(page);
    const slider = page.getByRole('slider', { name: 'time since launch' });
    await expect(slider).toHaveAttribute('aria-valuetext', 'six months');
    await expect(page.getByRole('button', { name: 'play', exact: true })).toBeVisible();

    await slider.focus();
    await page.keyboard.press('Home');
    await expect(slider).toHaveAttribute('aria-valuetext', 'launch');
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuetext', 'week 1');
    await expect(page.locator('.park__week')).toHaveText('week 1');
  });

  test('trees can be planted up to a limit and cleared, and focus is never lost', async ({ page }) => {
    await live(page);
    const plant = page.getByRole('button', { name: 'plant a tree' });
    const clear = page.getByRole('button', { name: 'clear', exact: true });
    await expect(clear).toBeHidden();
    for (let i = 0; i < 5; i += 1) await plant.click();
    await expect(plant).toBeDisabled();
    await clear.press('Enter');
    await expect(clear).toBeHidden();
    await expect(plant).toBeEnabled();
    await expect(plant).toBeFocused();
  });

  // what someone sent, and what they get back after a refresh, is what was on their screen
  const settled = async (page: Page) => {
    await expect(answer(page)).toHaveText(/still take your path|(take|takes|took) your path/, { timeout: 20_000 });
    return (await answer(page).textContent())!.replace('your path', 'this path');
  };

  test('a path and its trees come back the same from a link', async ({ page, context }) => {
    await live(page);
    await drag(page, [[0, 0.05], [0.35, 0.3], [0.6, 0.55], [1, 0.95]]);
    await settled(page);
    // one tree may not change the figure, but it always changes the weeks behind it
    const weeks = () => page.locator('[data-use]').getAttribute('d');
    for (let i = 0; i < 2; i += 1) {
      const before = await weeks();
      await page.getByRole('button', { name: 'plant a tree' }).click();
      await expect.poll(weeks, { timeout: 20_000 }).not.toBe(before);
    }
    const mine = await settled(page);
    await page.getByRole('button', { name: 'copy link' }).click();
    await expect(page).toHaveURL(/#path=[-\d,]+&trees=\d+,\d+,\d+,\d+&park=[\d,]+$/);
    const theirs = await context.newPage();
    await theirs.setViewportSize({ width: 390, height: 844 });
    await theirs.goto(page.url());
    await expect(answer(theirs)).toHaveText(mine, { timeout: 20_000 });
    await expect(theirs.locator('[data-use]')).toHaveAttribute('d', (await weeks())!);
    await theirs.setViewportSize({ width: 960, height: 820 });
    await theirs.waitForTimeout(800);
    await expect(answer(theirs)).toHaveText(mine);
    await expect(theirs.locator('[data-use]')).toHaveAttribute('d', (await weeks())!);
  });

  test('a portrait path stays intact on desktop until cleared', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await live(page);
    await drag(page, [[0, 0.05], [0.48, 0.55], [1, 0.95]]);
    const mine = await settled(page);
    await page.getByRole('button', { name: 'copy link' }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await expect(answer(page)).toHaveText(mine, { timeout: 20_000 });
    const stage = page.locator('[data-stage]');
    const shape = (await stage.boundingBox())!;
    expect(shape.width / shape.height).toBeCloseTo(390 / 557, 2);
    expect((await page.locator('.park__canvas').boundingBox())!.width).toBeGreaterThan(shape.width);
    expect((await page.locator('.park__bar').boundingBox())!.x).toBeGreaterThan(shape.x + shape.width);
    await page.locator('[data-clear]').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(stage).toHaveCSS('width', '1440px');
    await expect(answer(page)).toHaveText(/^most go corner to corner/);
  });

  test('a lawn sent from a folded phone fades out at its sides, never cut off', async ({ page }) => {
    // an unfolded phone, and a desk
    for (const [width, height] of [[951, 669], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('about:blank');
      await page.goto('/#path=-38,785,845,785&park=28751,27579,1234,2221');
      await expect(park(page)).not.toHaveAttribute('data-park', 'wait', { timeout: 20_000 });
      test.skip((await park(page).getAttribute('data-park')) !== 'live', 'no webgl2 on this machine');
      await expect(answer(page)).toHaveText(/this path/, { timeout: 20_000 });
      await page.locator('[data-stage]').scrollIntoViewIfNeeded();
      const stage = (await page.locator('[data-stage]').boundingBox())!;
      const canvas = (await page.locator('.park__canvas').boundingBox())!;
      const top = Math.max(0, Math.ceil(stage.y));
      const tall = Math.floor(Math.min(stage.height, height - top));
      // the last strip of the picture on each side is the bare page
      for (const x of [Math.ceil(canvas.x) + 1, Math.floor(canvas.x + canvas.width) - 5]) {
        const strip = await page.screenshot({ clip: { x, y: top, width: 4, height: tall } });
        const { channels } = await sharp(strip).stats();
        expect(Math.max(...channels.slice(0, 3).map((c) => c.max - c.min)), `the strip at ${x} of ${width}`).toBeLessThan(10);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });

  test('an address that holds a path keeps up with the lawn, so a refresh brings back the last one', async ({ page }) => {
    await page.goto('/#path=0,50,1000,950');
    await expect(park(page)).not.toHaveAttribute('data-park', 'wait', { timeout: 20_000 });
    test.skip((await park(page).getAttribute('data-park')) !== 'live', 'no webgl2 on this machine');
    await expect(answer(page)).toHaveText(/this path/, { timeout: 20_000 });
    await drag(page, [[0, 0.95], [0.5, 0.6], [1, 0.05]]);
    const mine = await settled(page);
    await expect(page).not.toHaveURL(/#path=0,50,1000,950$/);
    await page.reload();
    await expect(answer(page)).toHaveText(mine, { timeout: 20_000 });
    await page.getByRole('button', { name: 'clear', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('turning the phone keeps the end already put down', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await live(page);
    await page.getByRole('button', { name: 'draw a path' }).click();
    const at = async (x: number, y: number) => {
      const l = await lawn(page);
      await page.mouse.click(l.x + l.w * x, l.y + l.h * y);
    };
    await at(0.03, 0.06);
    await expect(answer(page)).toHaveText('now the other end.');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(1500);
    await expect(answer(page)).toHaveText('now the other end.');
    await expect(page.getByRole('button', { name: 'cancel' })).toBeVisible();
    await at(0.97, 0.94);
    await expect(answer(page)).toHaveText(/still take your path/, { timeout: 20_000 });
    await page.getByRole('button', { name: 'copy link' }).click();
    const [x, y] = new URL(page.url()).hash.match(/-?\d+/g)!.map(Number);
    // in thousandths, and carried on to the edge it nearly touched
    expect(x!).toBeLessThan(60);
    expect(y!).toBeLessThan(90);
  });

  for (const [width, height] of [[390, 844], [568, 320], [844, 390], [900, 900], [1024, 768]] as const) {
    test(`no tree and no shade falls on the words, at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await live(page);
      await page.waitForTimeout(600);
      const words = await page.locator('.park__bar').evaluate((bar) => [...bar.querySelectorAll(':scope > :not(.sr-only)')].map((n) => {
        const { x, y, width: w, height: h } = n.getBoundingClientRect();
        return { x, y: y + scrollY, width: w, height: h };
      }));
      await page.addStyleTag({ content: '.park__bar > * { visibility: hidden !important; }' });
      for (const clip of words) {
        const { data, info } = await sharp(await page.screenshot({ fullPage: true, clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        const paper = [230, 232, 225];
        let covered = 0;
        for (let i = 0; i < data.length; i += info.channels) if (paper.reduce((n, v, c) => n + Math.abs(v - data[i + c]!), 0) > 24) covered += 1;
        // the odd person walking round the end of the lawn is not a tree
        expect(covered / (data.length / info.channels)).toBeLessThan(0.02);
      }
    });
  }

  // an empty canvas says it is live too, so look at what is on the screen
  for (const [width, height] of [[1280, 800], [390, 844]] as const) {
    test(`there is grass on the screen when nothing moves, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await live(page);
      await page.locator('.park__stage').scrollIntoViewIfNeeded();
      await page.waitForTimeout(1500);
      const { channels } = await sharp(await page.locator('.park__stage').screenshot()).stats();
      expect(channels[1]!.mean - channels[2]!.mean, 'green over blue').toBeGreaterThan(25);
    });
  }

  const answer = (page: Page) => page.locator('.park__answer');
  const drag = async (page: Page, points: [number, number][]) => {
    const { x, y, w, h } = await lawn(page);
    const [first, ...rest] = points.map(([a, b]) => [x + w * (0.02 + a * 0.96), y + h * (0.02 + b * 0.96)] as const);
    await page.mouse.move(...first!);
    await page.mouse.down();
    for (const to of rest) await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
  };
  const lawn = async (page: Page) => {
    await page.locator('.park__stage').scrollIntoViewIfNeeded();
    // the placeholder sits exactly where the lawn is
    return page.locator('.park__stage').evaluate((stage) => {
      const box = stage.getBoundingClientRect();
      const hold = getComputedStyle(stage, '::before');
      const [x, y] = [parseFloat(hold.left), parseFloat(hold.top)];
      return { x: box.x + x, y: box.y + y, w: box.width - 2 * x, h: box.height - 2 * y };
    });
  };

  test('a path drawn with a mouse is used or not, and people can show where it should have gone', async ({ page }) => {
    await live(page);
    await expect(answer(page)).toHaveText('most go corner to corner. where would you put a path?');
    const { x, y, w, h } = await lawn(page);
    // down the left side and along the bottom: nobody's way
    await page.mouse.move(x + w * 0.06, y + 4);
    await page.mouse.down();
    await page.mouse.move(x + w * 0.06, y + h * 0.92, { steps: 12 });
    await page.mouse.move(x + w - 4, y + h * 0.92, { steps: 16 });
    await page.mouse.up();
    await expect(answer(page)).toHaveText(/your path/, { timeout: 20_000 });
    await expect(answer(page)).toHaveText(/^(\d% still|nobody)/);
    await expect(page.locator('[data-told]')).toHaveText(/your path/);

    const pave = page.getByRole('button', { name: 'pave where they walked' });
    await expect(pave).toHaveAttribute('data-suggested', '');
    await pave.press('Enter');
    await expect(answer(page)).toHaveText(/^[6-9]\d% still take the path they chose\. (\d%|nobody) took yours\.$/, { timeout: 20_000 });
    await expect(pave).toBeHidden();
    await expect(page.getByRole('button', { name: 'draw a path' })).toBeFocused();

    await page.getByRole('button', { name: 'clear', exact: true }).click();
    await expect(answer(page)).toHaveText(/^most go corner to corner/, { timeout: 20_000 });
  });

  test('a window made taller or shorter gets a lawn that fits it, not a stretched one', async ({ page }) => {
    await live(page);
    const shape = () => page.locator('.park__canvas').evaluate((c: HTMLCanvasElement) => (c.width / c.height) / (c.offsetWidth / c.offsetHeight));
    expect(await shape()).toBeCloseTo(1, 1);
    const was = (await page.locator('[data-stage]').boundingBox())!.height;
    await page.setViewportSize({ width: 1280, height: 1080 });
    expect((await page.locator('[data-stage]').boundingBox())!.height).toBeGreaterThan(was * 1.3);
    await expect.poll(shape, { timeout: 20_000 }).toBeCloseTo(1, 1);
  });

  test('a path can be sent as a link, and opens already laid', async ({ page, context }) => {
    // corner to corner, where most people are going
    await page.goto('/#path=0,0,1000,1000');
    await expect(park(page)).not.toHaveAttribute('data-park', 'wait', { timeout: 20_000 });
    test.skip((await park(page).getAttribute('data-park')) !== 'live', 'no webgl2 on this machine');
    await expect(answer(page)).toHaveText(/^[78]\d% (still )?take this path/, { timeout: 20_000 });

    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    const send = page.locator('[data-send]');
    await expect(send).toHaveText('copy link');
    await send.click();
    await expect(send).toHaveText(/^(copied|it’s in the address bar)$/);
    await expect(page.locator('[data-told]')).toHaveText(/link/);
    await expect(page).toHaveURL(/#path=-?\d+,-?\d+,\d+,\d+&park=[\d,]+$/);
    await expect(send).toHaveText('copy link');

    await page.getByRole('button', { name: 'clear', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(send).toBeHidden();
  });

  test('a link that is not a path leaves the lawn as it was', async ({ page }) => {
    await page.goto('/#path=0,0,banana');
    await expect(park(page)).not.toHaveAttribute('data-park', 'wait', { timeout: 20_000 });
    test.skip((await park(page).getAttribute('data-park')) !== 'live', 'no webgl2 on this machine');
    await expect(answer(page)).toHaveText('most go corner to corner. where would you put a path?');
  });

  test('a path can be laid from the keyboard, or with two clicks and no dragging', async ({ page }) => {
    await live(page);
    const draw = page.locator('[data-draw]');
    await draw.press('Enter');
    const pen = page.getByRole('slider', { name: /one end of the path/ });
    await expect(pen).toBeFocused();
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('Shift+ArrowUp');
    // a slider, or a screen reader keeps the arrow keys for itself. it says where the pen is at every step
    await expect(pen).toHaveAttribute('aria-valuetext', '0% across, 0% down');
    await page.keyboard.press('Enter');
    await expect(answer(page)).toHaveText('now the other end.');
    await expect(page.locator('[data-told]')).toHaveText('now the other end.');
    for (let i = 0; i < 8; i += 1) await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Enter');
    await expect(answer(page)).toHaveText(/^[6-9]\d% still take your path/, { timeout: 20_000 });
    await expect(draw).toBeFocused();
    await expect(pen).toBeHidden();
    await expect(page.locator('[data-told]')).toHaveText(/still take your path/);

    // escape lets go of it
    await draw.press('Enter');
    await page.keyboard.press('Escape');
    await expect(pen).toBeHidden();
    await expect(draw).toBeFocused();
    await expect(draw).toHaveText('draw a path');
    await expect(answer(page)).toHaveText(/still take your path/);

    await draw.click();
    const { x, y, w, h } = await lawn(page);
    await page.mouse.click(x + w * 0.1, y + 6);
    await expect(answer(page)).toHaveText('now the other end.');
    await page.mouse.click(x + w * 0.9, y + h - 6);
    await expect(answer(page)).toHaveText(/\d+% still take your path/, { timeout: 20_000 });
  });

  test('a slip, a change of mind or a new window does not lose the path that is there', async ({ page }) => {
    await live(page);
    const { x, y, w, h } = await lawn(page);
    await page.mouse.move(x + w * 0.04, y + h * 0.06);
    await page.mouse.down();
    await page.mouse.move(x + w * 0.96, y + h * 0.95, { steps: 20 });
    await page.mouse.up();
    await expect(answer(page)).toHaveText(/^[6-9]\d% still take your path/, { timeout: 20_000 });
    const before = (await answer(page).textContent())!;

    // too short to be a path
    await page.mouse.move(x + w * 0.5, y + h * 0.3);
    await page.mouse.down();
    await page.mouse.move(x + w * 0.5 + 12, y + h * 0.3, { steps: 3 });
    await page.mouse.up();
    await expect(answer(page)).toHaveText(before);

    // the same with the button pressed: it says so, and still has the pen out
    await page.locator('[data-draw]').click();
    await page.mouse.move(x + w * 0.5, y + h * 0.3);
    await page.mouse.down();
    await page.mouse.move(x + w * 0.5 + 40, y + h * 0.3, { steps: 6 });
    await page.mouse.up();
    await expect(answer(page)).toHaveText('too short. go right across.');

    // one end down, then never mind
    await page.mouse.click(x + w * 0.3, y + h * 0.8);
    await page.keyboard.press('Escape');
    await expect(answer(page)).toHaveText(before);

    await page.setViewportSize({ width: 900, height: 800 });
    await expect(answer(page)).toHaveText(/^[6-9]\d% still take your path/, { timeout: 20_000 });
  });

  test('nothing on the canvas gets between a visitor and a link', async ({ page }) => {
    await live(page);
    for (const name of ['Adrian Lumley', 'The honest record', 'Your meetings are a budget line', 'contact']) {
      const link = page.getByRole('main').getByRole('link', { name, exact: true });
      await link.scrollIntoViewIfNeeded();
      expect(await link.evaluate((node) => {
        const box = node.getClientRects()[0]!;
        return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      }), name).toBe(true);
    }
  });
});

test.describe('the lawn, moving', () => {
  test.slow();

  test('goes on from where the slider was let go, and waits while a path is drawn', async ({ page }) => {
    await live(page);
    const slider = page.getByRole('slider', { name: 'time since launch' });
    const week = async () => Number(await slider.inputValue());
    await page.locator('.park__stage').scrollIntoViewIfNeeded();
    await slider.fill('12');
    await expect.poll(week, { timeout: 20_000 }).toBeGreaterThan(13);

    // a finger scrolls the page until there is something to draw
    const touch = () => page.locator('.park__stage').evaluate((node) => getComputedStyle(node).touchAction);
    expect(await touch()).toBe('auto');
    await page.locator('[data-draw]').click();
    expect(await touch()).toBe('none');
    await page.waitForTimeout(300);
    const held = await week();
    await page.waitForTimeout(2500);
    expect(await week()).toBe(held);
  });
});

test.describe('the lawn, on a slow machine', () => {
  test.slow();
  // a small lawn with pixels to spare
  test.use({ viewport: { width: 320, height: 420 }, deviceScaleFactor: 2 });

  test('draws fewer pixels when it is slow, without a single empty frame', async ({ page }) => {
    // a clock that says every frame took 40 thousandths of a second, and a look at each one drawn
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      const seen: [number, number][] = [];
      let now = 0;
      Object.assign(window, { seen });
      window.requestAnimationFrame = (draw) => raf(() => {
        draw((now += 40));
        const canvas = document.querySelector<HTMLCanvasElement>('[data-park=live] canvas');
        const gl = canvas?.getContext('webgl2');
        if (!canvas || !gl) return;
        const pixel = new Uint8Array(4);
        gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        seen.push([canvas.width, pixel[3]!]);
      });
    });
    await live(page);
    await page.locator('.park__stage').scrollIntoViewIfNeeded();
    const seen = () => page.evaluate(() => (window as unknown as { seen: [number, number][] }).seen);
    const widths = async () => [...new Set((await seen()).map(([width]) => width))];
    const first = (await widths())[0]!;
    expect(first).toBeGreaterThan(320);
    await expect.poll(async () => Math.min(...await widths()), { timeout: 60_000 }).toBeLessThan(first);
    expect((await seen()).filter(([, alpha]) => alpha === 0)).toEqual([]);
  });
});

test.describe('the lawn, still', () => {
  const expectStill = async (page: Page) => {
    const still = page.getByRole('img', { name: /^A lawn seen from directly above, with a path worn/ });
    await still.scrollIntoViewIfNeeded();
    await expect(still).toBeVisible();
    await expect.poll(() => still.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
    // no picture of a slider that does nothing
    await expect(page.locator('.park__bar')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  };

  test('stands in when there is no webgl', async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind === 'webgl2' ? null : (real as (...args: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
    await page.goto('/');
    await expect(park(page)).toHaveAttribute('data-park', 'still');
    await expectStill(page);
  });

  test('stands in when a file it needs does not arrive', async ({ page }) => {
    await page.route('**/park/leaves.*', (route) => route.abort());
    await page.goto('/');
    await expect(park(page)).toHaveAttribute('data-park', 'still', { timeout: 20_000 });
    await expectStill(page);
  });
});

test('the year takes as long on a slow machine as on a fast one', async ({ page }) => {
  // four pictures a second, which is what a machine without a graphics card manages
  await page.addInitScript(() => {
    window.requestAnimationFrame = (then) => window.setTimeout(() => then(performance.now()), 250);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  });
  await live(page);
  const slider = page.locator('.park input');
  await page.locator('.park__stage').scrollIntoViewIfNeeded();
  const week = () => slider.inputValue().then(Number);
  await expect.poll(week, { timeout: 15_000 }).toBeGreaterThan(1);
  const [from, start] = [await week(), Date.now()];
  await page.waitForTimeout(6000);
  // twenty seconds for twenty six weeks
  const due = ((Date.now() - start) / 1000) * (26 / 20);
  expect((await week()) - from).toBeGreaterThan(due * 0.6);
});

test('the lawn runs where avif will not decode', async ({ page }) => {
  await page.route('**/park/*.avif', (route) => route.fulfill({ contentType: 'image/avif', body: 'not a picture' }));
  await page.goto('/');
  await expect(page.locator('.park')).toHaveAttribute('data-park', 'live', { timeout: 20_000 });
});

test('the lawn is a picture without javascript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL, viewport: { width: 390, height: 844 } });
  await page.goto('/');
  await expect(page.getByRole('img', { name: /^A lawn seen from directly above, with a path worn/ })).toBeVisible();
  await expect(page.locator('.park__bar')).toBeHidden();
  await page.close();
});

test('the lawn says whose work it is based on', async ({ page }) => {
  await live(page);
  const credit = page.locator('.park__credit');
  await expect(credit).toHaveText(/^a simulation after Helbing, Keltsch and Molnár, 1997$/);
  await expect(credit.getByRole('link')).toHaveAttribute('href', 'https://arxiv.org/abs/cond-mat/9805158');
});

test('the lawn is a still picture when its script never arrives', async ({ page }) => {
  await page.route(/_astro\/Park\./, (route) => route.abort());
  await page.goto('/');
  await expect(park(page)).toHaveAttribute('data-park', 'still');
  await expect(page.locator('.park__still img')).toBeVisible();
  await expect(page.locator('.park__bar')).toBeHidden();
});

test('the lawn is a still picture when the simulation cannot load', async ({ page }) => {
  let refused = 0;
  await page.route(/sim\.worker/, (route) => { refused += 1; return route.abort(); });
  await page.goto('/');
  await expect(park(page)).toHaveAttribute('data-park', 'still', { timeout: 20_000 });
  await expect(page.locator('.park__still img')).toBeVisible();
  // a new window size must not bring the dead lawn back
  await page.setViewportSize({ width: 1100, height: 1000 });
  await page.waitForTimeout(600);
  await expect(park(page)).toHaveAttribute('data-park', 'still');
  test.skip(!refused, 'no webgl2 on this machine, so it was never asked for');
});
