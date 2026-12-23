// The four ways to compare on the screen: Slide (the divider, by its slider and by its handle), Fade, Highlight (what
// changed, counted and boxed) and Difference; and the notes for identical pairs and pairs of different sizes.
import { test, expect, openSet, compareBy, showSidePanel, isPhone, LAYERS } from '../support/test.mjs';
import { EXPECT } from '../support/fixtures.mjs';

const afterStyle = (page) => page.locator(`${LAYERS} > img.idf-after`).evaluate((a) => ({ clip: a.style.clipPath, opacity: a.style.opacity }));
const dividerAt = (page) => page.locator(`${LAYERS} > .idf-divider`).evaluate((d) => d.style.left);

test('Slide: the divider starts in the middle; its slider moves it and cuts After there', async ({ page }) => {
  await openSet(page);
  expect(await dividerAt(page)).toBe('50%');
  expect((await afterStyle(page)).clip).toBe('inset(0px 0px 0px 50%)');
  const slider = page.getByRole('slider', { name: 'Divider' });
  await slider.focus();
  await page.keyboard.press('End');
  await expect.poll(() => dividerAt(page)).toBe('100%');
  expect((await afterStyle(page)).clip).toBe('inset(0px 0px 0px 100%)');
  await page.keyboard.press('Home');
  await expect.poll(() => dividerAt(page)).toBe('0%');
  for (let i = 0; i < 50; i += 1) await page.keyboard.press('ArrowRight'); // steps of 0.5
  await expect.poll(() => dividerAt(page)).toBe('25%');
  expect((await afterStyle(page)).clip).toBe('inset(0px 0px 0px 25%)');
});

test('Slide: dragging the handle on the picture moves the divider with the pointer', async ({ page }, info) => {
  test.skip(isPhone(info), 'a pointer drag; the phone moves it with a finger, which the slider test covers');
  await openSet(page);
  const handle = page.locator(`${LAYERS} .idf-grab`);
  const box = await handle.boundingBox();
  const area = await page.locator(LAYERS).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * 0.25, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  const left = parseFloat(await dividerAt(page));
  expect(left).toBeGreaterThan(23);
  expect(left).toBeLessThan(27);
});

test('Fade: After shows through by its slider', async ({ page }) => {
  await openSet(page);
  await compareBy(page, 'Fade');
  expect((await afterStyle(page)).opacity).toBe('0.5');
  await page.getByRole('slider', { name: 'After' }).focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await afterStyle(page)).opacity).toBe('1');
  await page.keyboard.press('Home');
  await expect.poll(async () => (await afterStyle(page)).opacity).toBe('0');
});

test('Highlight: what changed is counted exactly and boxed where it is', async ({ page }, info) => {
  await openSet(page);
  await compareBy(page, 'Highlight');
  const e = EXPECT.card;
  await showSidePanel(page, info);
  await expect(page.getByText(`${e.changed.toLocaleString('en-US')} of ${(e.w * e.h).toLocaleString('en-US')} pixels changed (1.00%), by up to 255 of 255`)).toBeVisible();
  const box = await page.locator(`${LAYERS} > .idf-box-at`).evaluate((b) => [b.style.left, b.style.top, b.style.width, b.style.height].map(parseFloat));
  const want = [e.box.x / e.w, e.box.y / e.h, e.box.w / e.w, e.box.h / e.h].map((v) => v * 100);
  box.forEach((v, i) => expect(v).toBeCloseTo(want[i], 3));
});

test('Difference: changed pixels light up as |After − Before|, the rest black', async ({ page }) => {
  await openSet(page);
  await compareBy(page, 'Difference');
  const canvas = page.locator(`${LAYERS} > canvas.idf-canvas`);
  await expect(canvas).toBeVisible();
  const px = await canvas.evaluate((c) => {
    const g = c.getContext('2d');
    const at = (x, y) => [...g.getImageData(x, y, 1, 1).data];
    return { size: [c.width, c.height], changed: at(310, 210), same: at(10, 10) };
  });
  expect(px.size).toEqual([EXPECT.card.w, EXPECT.card.h]);
  expect(px.changed).toEqual([0, 255, 255, 255]); // white → red: no change in red, 255 in green and blue
  expect(px.same).toEqual([0, 0, 0, 255]);
});

test('Highlight on an identical pair says so', async ({ page }, info) => {
  await openSet(page, 2);
  await compareBy(page, 'Highlight');
  await showSidePanel(page, info);
  await expect(page.getByText(/^Identical: not one pixel changed\./)).toBeVisible();
});

test('a pair of different sizes is named as such, both from the top left', async ({ page }, info) => {
  await openSet(page, 3);
  await showSidePanel(page, info);
  const [bw, bh] = EXPECT.sizes.before; const [aw, ah] = EXPECT.sizes.after;
  await expect(page.getByText(`Different sizes: Before ${bw} × ${bh}, After ${aw} × ${ah}, both from the top left.`).first()).toBeVisible();
});

// John, 22 Dec 2026: "we don't want ResizeObserver loops". Each switch changes the viewer's layers, and on a phone
// Highlight and Difference add a row under the photo: the viewer once warned on 1 switch in 2 there (alpha.108). Any
// warning fails this test, as every test here.
test('switching between the four ways 10 times: no warnings on the page', async ({ page }) => {
  await openSet(page);
  for (let i = 0; i < 10; i += 1) {
    await compareBy(page, ['Highlight', 'Difference', 'Fade', 'Slide'][i % 4]);
    await page.waitForTimeout(120);
  }
});
