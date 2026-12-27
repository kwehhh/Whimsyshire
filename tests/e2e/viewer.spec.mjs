// Image Diff in the NURVUS viewer: zoom (a click on the picture goes to real size and back), the minimap while zoomed
// in, and leaving (Close forgets the ?set= it came in on).
import { test, expect, openSet, zoomShown, zoomTo, viewer, isPhone, PAIRS } from '../support/test.mjs';

// clickZoom="actual": a click goes to the picture's real size (100%) and the next back to Fit; a picture smaller than
// the window (Fit over 100%) has no real size to zoom in to, so there a click doubles (NURVUS ImageViewer.md).
// Clicked away from the divider's handle, in the middle of the picture area.
const clickPicture = async (page) => {
  const s = await page.locator('.image-viewer-stage').boundingBox();
  await page.mouse.click(s.x + s.width * 0.75, s.y + s.height * 0.25);
};

test('a click on a big picture goes to its real size, and another back to Fit', async ({ page }) => {
  await openSet(page, PAIRS.findIndex((p) => p.key === 'page') + 1);
  const fit = await zoomShown(page);
  expect(fit).toBeLessThan(100);
  await clickPicture(page);
  await expect.poll(() => zoomShown(page)).toBe(100);
  await clickPicture(page);
  await expect.poll(() => zoomShown(page)).toBe(fit);
});

test('a click on a picture smaller than the window doubles it, and another back to Fit', async ({ page }) => {
  await openSet(page);
  const fit = await zoomShown(page);
  test.skip(fit < 100, 'this screen is too small for the card to fit over 100%');
  await clickPicture(page);
  // Both numbers are shown rounded (232.6 reads 233, its double 465), so the double may be 1 off.
  await expect.poll(async () => Math.abs((await zoomShown(page)) - fit * 2)).toBeLessThanOrEqual(1);
  await clickPicture(page);
  await expect.poll(() => zoomShown(page)).toBe(fit);
});

test('+ zooms in by steps; Fit comes back', async ({ page }) => {
  await openSet(page, PAIRS.findIndex((p) => p.key === 'page') + 1);
  const fit = await zoomShown(page);
  await zoomTo(page, 50);
  await page.getByRole('button', { name: 'Fit', exact: true }).first().click();
  await expect.poll(() => zoomShown(page)).toBe(fit);
});

// John, 21 Dec 2026: the minimap top right on a big window; on a phone "can you make it bottom right".
test('the minimap shows while zoomed in, and not at Fit: top right on a big window, bottom right on a phone', async ({ page }, info) => {
  test.skip(!viewer.minimap, `@nurvus/ui ${viewer.version} has no minimap`);
  await openSet(page, PAIRS.findIndex((p) => p.key === 'page') + 1);
  const map = page.locator('.image-viewer-minimap');
  await expect(map).toHaveCount(0);
  await zoomTo(page, 50);
  await expect(map).toBeVisible();
  const [m, s] = [await map.boundingBox(), await page.locator('.image-viewer-stage').boundingBox()];
  const right = s.x + s.width - (m.x + m.width);
  const top = m.y - s.y;
  const bottom = s.y + s.height - (m.y + m.height);
  expect(right, 'near the right edge').toBeLessThan(s.width / 4);
  if (isPhone(info)) expect(bottom, 'bottom right on a phone').toBeLessThan(top);
  else expect(top, 'top right on a big window').toBeLessThan(bottom);
});

test('Close leaves Image Diff and forgets the set it came in on', async ({ page }) => {
  await openSet(page);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('1 of 6', { exact: true })).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('set')).toBeNull();
});
