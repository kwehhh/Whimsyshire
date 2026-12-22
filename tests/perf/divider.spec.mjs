// The speed check (npm run test:perf; a real Chrome window, placed off screen): the divider dragged on a huge page at
// 50%, the frames counted. Before commit 2439ff1 each drag began with 4–5 freezes of 57–133 ms (the side panel's
// previews redrawn from the full pictures); after it, none over 25 ms. The calibration test takes the fix away again
// and expects the freezes back, so a pass means the check can see them on this machine, not that it is blind.
import { test, expect, openSet, zoomTo, PAIRS } from '../support/test.mjs';

const PAIR = PAIRS.findIndex((p) => p.key === 'page') + 1;
const FREEZE = 50; // ms: three frames missed at 60 Hz

/** Drags the Divider slider back and forth (72 moves, one per frame) and returns the gaps between frames, in ms. */
async function dragDivider(page) {
  const s = await page.getByRole('slider', { name: 'Divider' }).boundingBox();
  const y = s.y + s.height / 2;
  const x0 = s.x + s.width / 2;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  await page.evaluate(() => {
    window.gaps = [];
    let last = performance.now();
    const tick = (t) => { window.gaps.push(t - last); last = t; if (window.gaps.length < 400) window.frame = requestAnimationFrame(tick); };
    window.frame = requestAnimationFrame(tick);
  });
  for (let i = 0; i < 72; i += 1) {
    await page.mouse.move(x0 + Math.sin((i / 72) * Math.PI * 4) * s.width * 0.4, y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  return page.evaluate(() => { cancelAnimationFrame(window.frame); return window.gaps.slice(1); });
}

async function freezes(page, info, runs = 2) {
  const seen = [];
  for (let r = 0; r < runs; r += 1) {
    await page.waitForTimeout(1500); // at rest, as a person would start a drag
    seen.push(...(await dragDivider(page)).filter((g) => g > FREEZE).map(Math.round));
  }
  info.annotations.push({ type: 'freezes', description: `${seen.length} over ${FREEZE} ms in ${runs} drags: ${seen.join(', ') || 'none'}` });
  return seen;
}

test.beforeEach(async ({ page }) => {
  await openSet(page, PAIR);
  await zoomTo(page, 50);
});

test('the divider drags on a huge page at 50% without freezing', async ({ page }, info) => {
  expect(await freezes(page, info)).toEqual([]);
});

test('calibration: with the previews out of their layer, the check sees the freezes', async ({ page }, info) => {
  await page.addStyleTag({ content: 'img.idf-slot-pic { will-change: auto !important; }' });
  expect((await freezes(page, info)).length).toBeGreaterThanOrEqual(2);
});
