// Opening a review set (?set=<folder>), moving through its pairs, and what is loaded when (commit ecc08de: the strip
// draws the set's small copies; only the pair shown and its neighbours are fetched in full).
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, PAIRS, LAYERS, openSet, pairReady, picturesAsked } from '../support/test.mjs';
import { SETS, CACHE } from '../support/fixtures.mjs';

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

// Open a Sheet Folder (John, 31 Dec 2026: "doesn't work for me"): the folder goes in through the button's own input.
const openEmpty = async (page, errors) => { errors.allow(/404|Failed to load resource/); await page.goto('/?set=/diff-sets/no-such-set/'); await expect(page.getByRole('button', { name: 'Open a Sheet Folder' })).toBeVisible(); };

test('Open a Sheet Folder: a folder with a set.json opens as that set', async ({ page, errors }) => {
  await openEmpty(page, errors);
  await page.locator('input[webkitdirectory]').setInputFiles(path.join(SETS, 'test-set'));
  await pairReady(page, 1);
  await expect(page.locator('.image-viewer-thumb')).toHaveCount(PAIRS.length);
  await expect(page.locator(`${LAYERS} .callout`)).toHaveCount(0);
});

test('Open a Sheet Folder: pictures named …-before and …-after pair up; a folder with no pairs says what it had and what a pair is', async ({ page, errors }) => {
  const from = path.join(SETS, 'test-set');
  const named = path.join(CACHE, 'folders', 'named'); const none = path.join(CACHE, 'folders', 'none');
  for (const d of [named, none]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(path.join(d, 'raw'), { recursive: true }); }
  fs.copyFileSync(path.join(from, 'before', 'card.png'), path.join(named, 'raw', 'raw-card-before.png'));
  fs.copyFileSync(path.join(from, 'after', 'card.png'), path.join(named, 'raw', 'raw-card-after.png'));
  fs.copyFileSync(path.join(from, 'before', 'same.png'), path.join(named, 'raw', 'raw-same-before.png'));
  fs.copyFileSync(path.join(from, 'after', 'same.png'), path.join(named, 'raw', 'raw-same-after.png'));
  fs.copyFileSync(path.join(from, 'after', 'card.png'), path.join(named, '01-sheet.png'));
  fs.copyFileSync(path.join(from, 'after', 'card.png'), path.join(none, '01-sheet.png'));
  fs.copyFileSync(path.join(from, 'after', 'same.png'), path.join(none, 'raw', 'shot.png'));
  await openEmpty(page, errors);
  await page.locator('input[webkitdirectory]').setInputFiles(none);
  const said = page.locator(`${LAYERS} .idf-empty .callout`);
  await expect(said).toContainText('No pairs found in “none”');
  await expect(said).toContainText('It has 2 pictures');
  await expect(said).toContainText('list-before.png, list-after.png');
  await page.locator('input[webkitdirectory]').setInputFiles(named);
  await expect(page.getByText('1 of 2', { exact: true })).toBeVisible();
  await expect(page.locator('.image-viewer-caption')).toHaveText('raw-card');
  await expect(page.locator('.image-viewer-thumb')).toHaveCount(2);
});

// Where the browser has its own folder picker (showDirectoryPicker: Chrome, Edge) the button uses it; the picker's
// window is the system's and cannot be driven, so here it is stood in for by a folder made in the page.
const standIn = (page, how) => page.addInitScript((how) => {
  window.idfAsked = [];
  const dir = (name, kids) => ({ kind: 'directory', name, values: async function* values() { yield* kids; } });
  const file = (name, url) => ({ kind: 'file', name, getFile: async () => { window.idfAsked.push(name); return new File([url ? await (await fetch(url)).blob() : 'x'], name); } });
  window.showDirectoryPicker = async (options) => {
    window.idfOptions = options;
    if (how !== 'folder') throw new DOMException('no', how);
    return dir('my-sheets', [
      file('01-sheet.png', '/diff-sets/test-set/after/card.png'), file('notes.txt'),
      dir('raw', [file('raw-card-before.png', '/diff-sets/test-set/before/card.png'), file('raw-card-after.png', '/diff-sets/test-set/after/card.png'),
        dir('deep', [file('same-after.png', '/diff-sets/test-set/after/same.png'), file('same-before.png', '/diff-sets/test-set/before/same.png'), file('.DS_Store')])]),
    ]);
  };
}, how);

test('Open a Sheet Folder with the browser’s folder picker: read only, the folder walked, pictures alone asked for', async ({ page, errors }) => {
  await standIn(page, 'folder');
  await openEmpty(page, errors);
  await page.getByRole('button', { name: 'Open a Sheet Folder' }).click();
  await expect(page.getByText('1 of 2', { exact: true })).toBeVisible();
  await expect(page.locator('.image-viewer-caption')).toHaveText('same'); // my-sheets/raw/deep/… sorts before my-sheets/raw/raw-…
  await expect(page.locator('.image-viewer-thumb')).toHaveCount(2);
  expect(await page.evaluate(() => window.idfOptions)).toEqual({ mode: 'read' });
  expect((await page.evaluate(() => window.idfAsked)).sort()).toEqual(['01-sheet.png', 'raw-card-after.png', 'raw-card-before.png', 'same-after.png', 'same-before.png']);
});

test('the folder picker closed without a folder does nothing; a refusal says so in the middle of the page', async ({ page, errors }) => {
  await standIn(page, 'AbortError');
  await openEmpty(page, errors);
  await page.getByRole('button', { name: 'Open a Sheet Folder' }).click();
  await page.waitForTimeout(300);
  await expect(page.locator(`${LAYERS} .callout`)).toHaveCount(1); // the set that is not there, from openEmpty: nothing new
  await expect(page.locator(`${LAYERS} .callout`)).toContainText('Couldn’t open the set');
  await page.evaluate(() => { const was = window.showDirectoryPicker; window.showDirectoryPicker = async () => { throw new DOMException('no', 'NotAllowedError'); }; window.idfWas = was; });
  await page.getByRole('button', { name: 'Open a Sheet Folder' }).click();
  await expect(page.locator(`${LAYERS} .idf-empty .callout`)).toContainText('The browser didn’t let this page read that folder');
  await expect(page.getByRole('button', { name: 'Open a Sheet Folder' })).toBeVisible();
});

test('a browser with no folder picker: the button opens the file input’s folder chooser', async ({ page, errors }) => {
  await page.addInitScript(() => { delete window.showDirectoryPicker; try { delete Window.prototype.showDirectoryPicker; } catch (e) { /* not there */ } });
  await openEmpty(page, errors);
  expect(await page.evaluate(() => typeof window.showDirectoryPicker)).toBe('undefined');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open a Sheet Folder' }).click()]);
  expect(await chooser.element().evaluate((el) => el.webkitdirectory)).toBe(true);
  await chooser.setFiles(path.join(SETS, 'test-set'));
  await pairReady(page, 1);
});
