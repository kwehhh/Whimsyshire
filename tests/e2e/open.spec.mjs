// Opening a review set (?set=<folder>), moving through its pairs, and what is loaded when (commit ecc08de: the strip
// draws the set's small copies; only the pair shown and its neighbours are fetched in full).
import { test, expect, PAIRS, openSet, pairReady, picturesAsked } from '../support/test.mjs';

const full = (asked) => [...new Set(asked.filter((a) => !a.startsWith('thumbs/')).map((a) => a.split('/')[1].replace('.png', '')))].sort();

test('a set opens on its first pair, with its title and every pair in the strip', async ({ page }) => {
  await openSet(page);
  await expect(page.getByText('1 · Card', { exact: true }).first()).toBeVisible();
  const strip = await page.locator('.image-viewer-thumb').evaluateAll((ts) => ts.map((t) => (t.getAttribute('src') || t.querySelector('img')?.getAttribute('src') || '').replace(/^.*test-set\//, '')));
  expect(strip).toEqual(PAIRS.map((p) => `thumbs/${p.key}.png`));
});

test('opening fetches the small copies for the strip, and in full only the pair shown and its neighbour', async ({ page }) => {
  const asked = picturesAsked(page);
  await openSet(page);
  await page.waitForTimeout(1000);
  expect(full(asked)).toEqual(['card', 'same']);
  expect(asked.filter((a) => a.startsWith('thumbs/')).sort()).toEqual(PAIRS.map((p) => `thumbs/${p.key}.png`).sort());
  expect(asked, 'the whole page is not fetched before it is near').not.toContain('after/page.png');
});

test('] and [ move through the pairs, and the next neighbour is fetched as you go', async ({ page }) => {
  const asked = picturesAsked(page);
  await openSet(page);
  await page.keyboard.press(']');
  await pairReady(page, 2);
  await page.waitForTimeout(800);
  expect(full(asked)).toEqual(['card', 'same', 'sizes']);
  await page.keyboard.press('[');
  await pairReady(page, 1);
  await page.keyboard.press('['); // already the first: stays
  await pairReady(page, 1);
});

test('a pair in the strip opens when pressed', async ({ page }) => {
  await openSet(page);
  await page.locator('.image-viewer-thumb').nth(4).click();
  await pairReady(page, 5);
});

test('a set that is not there says so', async ({ page, errors }) => {
  errors.allow(/404|Failed to load resource/);
  await page.goto('/?set=/diff-sets/no-such-set/');
  await expect(page.getByText(/Couldn’t open the set/)).toBeVisible();
});
