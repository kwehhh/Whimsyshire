// A huge picture: the test set's iPhone whole page, 1179 × 28,980, as tall as the page that froze (over the 16,384 px
// a GPU texture holds). The side panel's previews must sit in a layer of their own (commit 2439ff1: without it, each
// divider move redrew them from the full pictures, 4–5 freezes of 60–90 ms per drag), and no huge picture may be
// shown far smaller without one. With a viewer that has it, the lighter copy is drawn at Fit and while zooming.
import { test, expect, openSet, showSidePanel, zoomTo, viewer, PAIRS } from '../support/test.mjs';
import { PAGE } from '../support/fixtures.mjs';

const PAIR = PAIRS.findIndex((p) => p.key === 'page') + 1;

test.beforeEach(async ({ page }, info) => {
  await openSet(page, PAIR);
  await showSidePanel(page, info);
});

test('the side panel previews of a huge pair sit in a layer of their own', async ({ page }) => {
  const previews = page.locator('img.idf-slot-pic');
  await expect(previews).toHaveCount(2);
  for (const p of await previews.all()) {
    await expect(p).toBeVisible();
    expect(await p.evaluate((i) => [i.naturalWidth, i.naturalHeight])).toEqual([PAGE.w, PAGE.h]);
    expect(await p.evaluate((i) => getComputedStyle(i).willChange)).toBe('transform');
  }
});

// The rule that found the divider freeze (.ai-assist perf-rca): outside the viewer (which draws its own pictures through
// its lighter copy), a huge picture shown 8 times smaller or more must have a layer of its own.
test('outside the viewer, no huge picture is shown 8 times smaller or more without a layer of its own', async ({ page }) => {
  const suspects = await page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => !i.closest('.image-viewer-stage')).filter((i) => {
    const r = i.getBoundingClientRect();
    const cs = getComputedStyle(i);
    const huge = Math.max(i.naturalWidth, i.naturalHeight) > 16384 || i.naturalWidth * i.naturalHeight > 16e6;
    const shownSmall = r.width > 0 && cs.visibility !== 'hidden' && i.naturalWidth / r.width >= 8;
    return huge && shownSmall && !/transform|opacity/.test(cs.willChange);
  }).map((i) => `${i.className || i.localName} ${i.naturalWidth}×${i.naturalHeight} shown ${Math.round(i.getBoundingClientRect().width)} wide`));
  expect(suspects).toEqual([]);
});

test('the viewer draws a lighter copy at Fit, and the picture itself zoomed in and still', async ({ page }) => {
  test.skip(!viewer.lightCopy, `@nurvus/ui ${viewer.version} has no lighter copy`);
  const stage = page.locator('.image-viewer-stage');
  await expect(stage).toHaveAttribute('data-light-ready', /.*/, { timeout: 30_000 });
  await expect(stage).toHaveAttribute('data-light', /.*/);
  const copies = await page.locator('.image-viewer-copy img').evaluateAll((imgs) => imgs.map((i) => [i.src.slice(0, 5), i.naturalWidth * i.naturalHeight]));
  expect(copies.length).toBeGreaterThan(0);
  for (const [src, px] of copies) {
    expect(src).toBe('blob:');
    expect(px).toBeLessThanOrEqual(8_000_000);
  }
  await zoomTo(page, 100);
  await expect(stage).not.toHaveAttribute('data-light', /.*/);
});
