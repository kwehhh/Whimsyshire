// What every Image Diff test shares: `test` fails a test whose page logged an error (allow one with
// errors.allow(/pattern/)), and helpers to open the test set, move between pairs and read what is shown.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';
import { SET, PAIRS } from './fixtures.mjs';

export { expect, PAIRS };

// Noted in the report, not failed on: WebKit's "ResizeObserver loop completed with undelivered notifications", a
// browser notice, not an error in the page's code (the published viewer, alpha.108, gives it in Highlight and
// Difference on a phone; the viewer from NURVUS feat/johnyagiz-parts doesn't).
const NOTICES = [/^ResizeObserver loop completed with undelivered notifications/];

export const test = base.extend({
  errors: [async ({ page }, use, info) => {
    const seen = [];
    const allowed = [/favicon/];
    page.on('pageerror', (e) => seen.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') seen.push(m.text()); });
    const errors = { allow: (re) => allowed.push(re), seen };
    await use(errors);
    const notices = seen.filter((e) => NOTICES.some((re) => re.test(e)));
    if (notices.length) info.annotations.push({ type: 'browser notice', description: [...new Set(notices)].join(' · ') });
    expect(seen.filter((e) => !allowed.some((re) => re.test(e)) && !notices.includes(e)), 'errors on the page').toEqual([]);
  }, { auto: true }],
});

export const isPhone = (info) => info.project.name === 'iphone';

/** The picture's own layers (the viewer also keeps a copy of them, .image-viewer-copy, to draw while moving). */
export const LAYERS = '.image-viewer-picture:not(.image-viewer-copy) > .image-viewer-layers';

// What the installed @nurvus/ui viewer can do. Image Diff's package.json names a published version; the lighter copy
// and the minimap came after it (NURVUS feat/johnyagiz-parts, 22 Dec 2026), so their tests run only with a viewer
// that has them, and say so when skipped.
const VIEWER = (() => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'node_modules', '@nurvus', 'ui');
  try {
    const code = fs.readdirSync(path.join(dir, 'dist')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, 'dist', f), 'utf8')).join('\n');
    return { version: JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version, code };
  } catch { return { version: 'none', code: '' }; }
})();
export const viewer = {
  version: VIEWER.version,
  lightCopy: VIEWER.code.includes('data-light-ready'),
  minimap: VIEWER.code.includes('image-viewer-minimap'),
};

/** Every request the page makes for the test set's pictures, as "before/card.png" and so on. */
export function picturesAsked(page) {
  const asked = [];
  page.on('request', (r) => { const m = r.url().match(/test-set\/((?:before|after|thumbs)\/[^?]+)/); if (m) asked.push(m[1]); });
  return asked;
}

/** The pair shown has both pictures drawn. */
export async function pairReady(page, n) {
  await expect(page.getByText(`${n} of ${PAIRS.length}`, { exact: true })).toBeVisible();
  await expect(page.getByText(PAIRS[n - 1].title, { exact: true }).first()).toBeVisible();
  await page.waitForFunction(() => {
    const a = document.querySelector('.image-viewer-picture:not(.image-viewer-copy) > .image-viewer-layers img.idf-after');
    const b = document.querySelector('.image-viewer-stage img.image-viewer-image');
    return a && b && a.complete && b.complete && a.naturalWidth > 0 && b.naturalWidth > 0;
  });
}

/** Opens the test set (or `set`) and waits for its first pair. */
export async function openSet(page, n = 1) {
  await page.goto(`/?set=${SET}`);
  await expect(page.getByText('Opening the pair')).toHaveCount(0, { timeout: 60_000 });
  await pairReady(page, 1);
  for (let i = 1; i < n; i += 1) { await page.keyboard.press(']'); await pairReady(page, i + 1); }
}

/** Picks a way to compare: Slide, Fade, Highlight or Difference. */
export async function compareBy(page, mode) {
  await page.locator('button:visible', { hasText: new RegExp(`^${mode}$`) }).first().click();
}

/** The zoom the viewer says, as a number (232.67 for "232.67%"). */
export async function zoomShown(page) {
  return page.evaluate(() => {
    const t = [...document.querySelectorAll('.image-viewer *')].map((e) => (e.childElementCount === 0 ? e.textContent.trim() : (e.value || ''))).find((s) => /^\d+(\.\d+)?%$/.test(s));
    return t ? parseFloat(t) : NaN;
  });
}

/** Zoom in one step at a time (the + button) until the viewer shows `percent`. */
export async function zoomTo(page, percent) {
  const fit = page.getByRole('button', { name: 'Fit', exact: true }).first();
  if (await fit.isEnabled()) await fit.click(); // at Fit already, it is greyed out
  for (let i = 0; i < 12 && (await zoomShown(page)) < percent; i += 1) {
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(350);
  }
  expect(await zoomShown(page)).toBe(percent);
}

/** On a phone the side panel (the previews, Open a Sheet Folder…, what changed) is behind "Pictures…". */
export async function showSidePanel(page, info) {
  if (isPhone(info)) await page.getByRole('button', { name: 'Pictures…' }).click();
}
