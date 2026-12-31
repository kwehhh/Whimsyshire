// Opening a review set (?set=<folder>), moving through its pairs, and what is loaded when (commit ecc08de: the strip
// draws the set's small copies; only the pair shown and its neighbours are fetched in full).
import { test, expect, PAIRS, LAYERS, openSet, pairReady, picturesAsked } from '../support/test.mjs';

const SET_NAME = '/diff-sets/test-set';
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

// The strip's current pair (John, 31 Dec 2026: "really hard to see what thumbnail is highlighted"): one mark, an accent
// ring with a gap, the others dimmed; the mark is a shadow, so no picture in the strip moves when it changes.
test('the strip marks the pair shown: one accent ring, the others dimmed, and nothing moves', async ({ page }) => {
  await openSet(page);
  const read = () => page.locator('.image-viewer-thumb').evaluateAll((ts) => ts.map((t) => {
    const r = t.getBoundingClientRect();
    return { current: t.getAttribute('aria-current') === 'true', ring: getComputedStyle(t).boxShadow, dim: getComputedStyle(t.querySelector('img')).opacity, at: [Math.round(r.x + t.parentElement.scrollLeft), r.y, r.width, r.height].join(' ') };
  }));
  const accent = await page.locator('.idf').evaluate((el) => { const p = document.createElement('i'); p.style.color = 'var(--nv-accent)'; el.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
  const check = (list, at) => {
    expect(list.map((t) => t.current)).toEqual(list.map((_, i) => i === at));
    list.forEach((t, i) => {
      if (i === at) { expect(t.ring).toContain(`${accent} 0px 0px 0px 4px`); expect(t.dim).toBe('1'); }
      else { expect(t.ring).toBe('none'); expect(t.dim).toBe('0.6'); }
    });
  };
  const first = await read();
  check(first, 0);
  await page.locator('.image-viewer-thumb').nth(4).click();
  await pairReady(page, 5);
  await page.mouse.move(8, 200); // off the strip: a picture under the pointer is not dimmed
  await expect.poll(async () => (await read())[0].dim).toBe('0.6');
  const then = await read();
  check(then, 4);
  expect(then.map((t) => t.at)).toEqual(first.map((t) => t.at));
});

test('a set that is not there says so', async ({ page, errors }) => {
  errors.allow(/404|Failed to load resource/);
  await page.goto('/?set=/diff-sets/no-such-set/');
  const said = page.locator(`${LAYERS} .idf-empty .callout`); // in the middle of the page
  await expect(said).toContainText('Couldn’t open the set “/diff-sets/no-such-set/”');
  await expect(said).toContainText('No set with that name was found');
  await expect(page.getByRole('button', { name: 'Choose Two Pictures' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open a Sheet Folder' })).toBeVisible();
});

// A link pasted with something after it (John, 31 Dec 2026: "?set=…r86 (" landed on the empty page).
test('a set name with a stray character at its end is named as asked for, in quotes; spaces round a name are left off', async ({ page, errors }) => {
  errors.allow(/404|Failed to load resource/);
  await page.goto(`/?set=${encodeURIComponent(`${SET_NAME} (`)}`);
  await expect(page.locator(`${LAYERS} .idf-empty .callout`)).toContainText(`Couldn’t open the set “${SET_NAME} (”`);
  await page.goto(`/?set=${encodeURIComponent(`  ${SET_NAME}  `)}`);
  await pairReady(page, 1);
});

// Nothing loaded (John, 31 Dec 2026: "we shouldn't need to display the island.. and 'No pictures yet' message either").
test('with nothing loaded there is no island, no bar of controls and no caption; they come with the pictures', async ({ page, errors }) => {
  errors.allow(/404|Failed to load resource/);
  await page.goto('/?set=/diff-sets/no-such-set/');
  await expect(page.getByRole('button', { name: 'Choose Two Pictures' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open a Sheet Folder' })).toBeVisible();
  await expect(page.locator('.image-viewer-controls')).toHaveCount(0);
  await expect(page.locator('.image-viewer-caption')).toHaveCount(0);
  await expect(page.getByText('No pictures yet')).toHaveCount(0);
  await openSet(page);
  await expect(page.locator('.image-viewer-controls')).toBeVisible();
  await expect(page.locator('.image-viewer-caption')).toBeVisible();
});
