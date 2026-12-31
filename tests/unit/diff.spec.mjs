// apps/image-diff/diff.js, as it is in the repo, imported into a real page (it needs canvases and pictures): how pairs
// are made from files, how two pictures are compared, and how Highlight and Difference paint the result.
import { test, expect } from '../support/test.mjs';

test.beforeEach(async ({ page }) => {
  await page.goto('/ready');
  await page.evaluate(async () => {
    window.D = await import('/src/diff.js');
    // A picture drawn on a canvas: w × h of `bg`, with rectangles [x, y, w, h, 'colour'] over it.
    window.pic = (w, h, bg, rects = []) => new Promise((resolve) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
      rects.forEach(([x, y, rw, rh, col]) => { g.fillStyle = col; g.fillRect(x, y, rw, rh); });
      c.toBlob((b) => resolve(window.D.decode(URL.createObjectURL(b), `${w}x${h}.png`)));
    });
  });
});

test('the four ways to compare, and the brighten steps', async ({ page }) => {
  const r = await page.evaluate(() => ({ modes: D.MODES.map((m) => m.value), measures: D.MEASURES, steps: D.STEPS }));
  expect(r.modes).toEqual(['slide', 'fade', 'highlight', 'difference']);
  expect(r.measures).toEqual(['highlight', 'difference']);
  expect(r.steps).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 255]);
});

test('two files: the one named "before" is Before, "after" is After, the rest by name between', async ({ page }) => {
  const order = await page.evaluate(() => D.beforeFirst(['z-after.png', 'b.png', 'a.png', 'x-before.png'].map((n) => new File(['x'], n))).map((f) => f.name));
  expect(order).toEqual(['x-before.png', 'a.png', 'b.png', 'z-after.png']);
});

test('a sheet folder: before/x pairs with after/x at any depth; pictures only; a picture on one side only is left out', async ({ page }) => {
  const pairs = await page.evaluate(() => {
    const f = (p) => { const file = new File(['x'], p.split('/').pop()); Object.defineProperty(file, 'webkitRelativePath', { value: p }); return file; };
    const files = ['sheet/before/b.png', 'sheet/after/b.png', 'sheet/before/a.png', 'sheet/after/a.png', 'sheet/before/only.png',
      'sheet/after/notes.txt', 'sheet/before/notes.txt', 'deep/x/before/menu/c.jpg', 'deep/x/after/menu/c.jpg'].map(f);
    return D.pairsFrom(files).map((p) => ({ key: p.key, before: p.beforeName, after: p.afterName, urls: p.before.startsWith('blob:') && p.after.startsWith('blob:') }));
  });
  expect(pairs).toEqual([
    { key: 'a.png', before: 'a.png', after: 'a.png', urls: true },
    { key: 'b.png', before: 'b.png', after: 'b.png', urls: true },
    { key: 'menu/c.jpg', before: 'c.jpg', after: 'c.jpg', urls: true },
  ]);
});

// A folder with no before/ and after/ inside (John's Desktop folders, 31 Dec 2026: sheets at the top, shots in raw/).
test('pairs by name: two pictures in one folder named alike but for the word before / after', async ({ page }) => {
  const pairs = await page.evaluate(() => {
    const f = (p) => { const file = new File(['x'], p.split('/').pop()); Object.defineProperty(file, 'webkitRelativePath', { value: p }); return file; };
    const files = ['d/04-sheet.png', 'd/raw/raw-12-list-before.png', 'd/raw/raw-12-list-after.png', 'd/raw/170-after-menu.png', 'd/raw/170-before-menu.png',
      'd/raw/Before.PNG', 'd/raw/After.PNG', 'd/raw/afterwards.png', 'd/raw/beforehand.png', 'd/raw/only-before.png', 'd/raw/x-before.txt', 'd/raw/x-after.txt',
      'd/a/shot-before.png', 'd/b/shot-after.png'].map(f);
    return D.pairsByName(files).map((p) => [p.title, p.beforeName, p.afterName]);
  });
  expect(pairs).toEqual([
    ['raw', 'Before.PNG', 'After.PNG'],
    ['170-menu', '170-before-menu.png', '170-after-menu.png'],
    ['raw-12-list', 'raw-12-list-before.png', 'raw-12-list-after.png'],
  ]);
});

test('a folder is read as a set (set.json), else before/ and after/ folders, else by name; none: how many pictures it had', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const f = (p, body = 'x') => { const file = new File([body], p.split('/').pop()); Object.defineProperty(file, 'webkitRelativePath', { value: p }); return file; };
    const set = JSON.stringify({ title: 'My set', pairs: [{ key: 'one', title: 'One', note: 'n', before: 'one-b.png', after: 'one-a.png' }, { key: 'gone', before: 'no.png', after: 'no2.png' }] });
    const brief = (x) => ({ name: x.name, how: x.how, title: x.title, pictures: x.pictures, pairs: x.pairs.map((p) => [p.title, p.beforeName, p.afterName, p.note || '']) });
    return {
      set: brief(await D.readFolder([f('s/set.json', set), f('s/one-b.png'), f('s/one-a.png'), f('s/x-before.png'), f('s/x-after.png')])),
      sets: brief(await D.readFolder([f('top/b/set.json', set), f('top/b/one-b.png'), f('top/b/one-a.png'), f('top/a/set.json', set), f('top/a/one-b.png'), f('top/a/one-a.png')])),
      badSet: brief(await D.readFolder([f('s/set.json', 'not json'), f('s/x-before.png'), f('s/x-after.png')])),
      folders: brief(await D.readFolder([f('f/before/a.png'), f('f/after/a.png'), f('f/x-before.png'), f('f/x-after.png')])),
      names: brief(await D.readFolder([f('n/raw/x-before.png'), f('n/raw/x-after.png'), f('n/01-sheet.png')])),
      none: brief(await D.readFolder([f('z/01-sheet.png'), f('z/raw/shot.png'), f('z/notes.txt')])),
    };
  });
  expect(r.set).toEqual({ name: 's', how: 'set', title: 'My set', pictures: 4, pairs: [['One', 'one-b.png', 'one-a.png', 'n']] });
  expect(r.sets).toEqual({ name: 'top', how: 'set', title: 'top', pictures: 4, pairs: [['One', 'one-b.png', 'one-a.png', 'n'], ['One', 'one-b.png', 'one-a.png', 'n']] });
  expect(r.badSet).toEqual({ name: 's', how: 'names', title: 's', pictures: 2, pairs: [['x', 'x-before.png', 'x-after.png', '']] });
  expect(r.folders).toEqual({ name: 'f', how: 'folders', title: 'f', pictures: 4, pairs: [['a.png', 'a.png', 'a.png', '']] });
  expect(r.names).toEqual({ name: 'n', how: 'names', title: 'n', pictures: 3, pairs: [['x', 'x-before.png', 'x-after.png', '']] });
  expect(r.none).toEqual({ name: 'z', how: '', title: 'z', pictures: 2, pairs: [] });
});

test('a file that is not a picture is turned down by name', async ({ page }) => {
  const message = await page.evaluate(() => D.decode(URL.createObjectURL(new Blob(['not a picture'], { type: 'image/png' })), 'notes.png').then(() => 'decoded', (e) => e.message));
  expect(message).toBe('notes.png is not a picture this browser can read');
});

test('compare: a red square added is counted, its strength and box exact', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const a = await pic(400, 300, '#fff', [[50, 50, 200, 100, 'rgb(40,90,220)']]);
    const b = await pic(400, 300, '#fff', [[50, 50, 200, 100, 'rgb(40,90,220)'], [300, 200, 40, 30, '#f00']]);
    const d = D.compare(a, b);
    return { w: d.w, h: d.h, changed: d.changed, total: d.total, most: d.most, box: d.box, inside: d.d[210 * 400 + 310], outside: d.d[10 * 400 + 10], rgb: [...d.rgb.slice((210 * 400 + 310) * 3, (210 * 400 + 310) * 3 + 3)] };
  });
  expect(r).toEqual({ w: 400, h: 300, changed: 1200, total: 120000, most: 255, box: { x: 300, y: 200, w: 40, h: 30 }, inside: 255, outside: 0, rgb: [0, 255, 255] });
});

test('compare: two identical pictures have no changes and no box', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const a = await pic(120, 80, '#123456'); const b = await pic(120, 80, '#123456');
    const d = D.compare(a, b);
    return { changed: d.changed, most: d.most, box: d.box };
  });
  expect(r).toEqual({ changed: 0, most: 0, box: null });
});

test('compare: different sizes are measured on the bigger one, from the top left; the extra part counts as changed', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const a = await pic(400, 300, '#fff'); const b = await pic(400, 340, '#fff');
    const d = D.compare(a, b);
    return { w: d.w, h: d.h, changed: d.changed, box: d.box };
  });
  expect(r).toEqual({ w: 400, h: 340, changed: 400 * 40, box: { x: 0, y: 300, w: 400, h: 40 } });
});

test('compare: a change in see-through alone counts on every colour', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const a = await pic(10, 10, null, [[0, 0, 10, 10, 'rgba(0,0,0,1)']]);
    const b = await pic(10, 10, null, [[0, 0, 10, 10, 'rgba(0,0,0,0.5)']]);
    const d = D.compare(a, b);
    return { changed: d.changed, rgb: [...d.rgb.slice(0, 3)] };
  });
  expect(r.changed).toBe(100);
  expect(r.rgb[0]).toBeGreaterThan(100);
  expect(r.rgb[0]).toBe(r.rgb[1]);
  expect(r.rgb[1]).toBe(r.rgb[2]);
});

test('Highlight paints a change pink and the rest a faint grey of Before; Difference paints |After − Before| × boost', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const a = await pic(4, 1, '#fff', [[1, 0, 1, 1, '#000'], [2, 0, 1, 1, 'rgb(10,10,10)']]);
    const b = await pic(4, 1, '#fff', [[0, 0, 1, 1, '#f00'], [1, 0, 1, 1, '#000'], [2, 0, 1, 1, 'rgb(30,10,10)']]);
    const d = D.compare(a, b);
    const px = (img, x) => [...img.data.slice(x * 4, x * 4 + 4)];
    const h1 = D.paintHighlight(d, 1); const d1 = D.paintDifference(d, 1); const d8 = D.paintDifference(d, 8);
    return { high: [0, 1, 2, 3].map((x) => px(h1, x)), diff1: px(d1, 2), diff8: px(d8, 2), diffRed: px(d8, 0) };
  });
  expect(r.high[0]).toEqual([255, 0, 200, 255]); // white → red, the biggest change: full pink
  expect(r.high[1]).toEqual([191, 191, 191, 255]); // black, unchanged: a quarter of the way from white
  expect(r.high[3]).toEqual([255, 255, 255, 255]); // white, unchanged
  expect(r.high[2][0]).toBeGreaterThan(r.high[2][1]); // a small change still shows pink
  expect(r.diff1).toEqual([20, 0, 0, 255]);
  expect(r.diff8).toEqual([160, 0, 0, 255]);
  expect(r.diffRed).toEqual([0, 255, 255, 255]); // capped at 255
});

test('Auto brightens the biggest change to full; the slider snaps to the nearest step', async ({ page }) => {
  const r = await page.evaluate(() => ({
    auto: [D.autoGain({ most: 20 }), D.autoGain({ most: 1 }), D.autoGain({ most: 255 }), D.autoGain({ most: 0 }), D.autoGain(null)],
    near: [1, 12, 100, 255, 300].map((g) => D.STEPS[D.nearestStep(g)]),
  }));
  expect(r.auto).toEqual([12, 255, 1, 1, 1]);
  expect(r.near).toEqual([1, 8, 128, 255, 255]);
});
