/**
 * Image Diff's pictures and the difference between them: read, paired from a sheet folder, measured, painted. Nothing
 * here leaves the browser. Plain promises (no async/await): Whimsyshire's Babel would need regeneratorRuntime.
 */

export const MODES = [
  { value: 'slide', label: 'Slide' },
  { value: 'fade', label: 'Fade' },
  { value: 'highlight', label: 'Highlight' },
  { value: 'difference', label: 'Difference' },
];
export const MEASURES = ['highlight', 'difference'];
export const STEPS = [1, 2, 4, 8, 16, 32, 64, 128, 255];
export const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;
const CHANGED = [255, 0, 200];

/** A picture at `url`, decoded: { url, img, w, h, name }. */
export function decode(url, name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ url, img, w: img.naturalWidth, h: img.naturalHeight, name: name || url.split('/').pop() });
    img.onerror = () => reject(new Error(`${name || 'that file'} is not a picture this browser can read`));
    img.src = url;
  });
}

/** Two files at once: one named with "before" is Before, one with "after" is After; else the first by name is Before. */
export function beforeFirst(files) {
  const rank = (f) => (/before/i.test(f.name) ? 0 : /after/i.test(f.name) ? 2 : 1);
  return [...files].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Pairs from a folder: before/x.png with after/x.png (any depth: the last "before" or "after" folder in the path). */
export function pairsFrom(files) {
  const side = (f) => {
    const parts = (f.webkitRelativePath || f.name).split('/');
    const low = parts.map((p) => p.toLowerCase());
    const i = low.lastIndexOf('before'); const j = low.lastIndexOf('after');
    if (i > j) return ['before', parts.slice(i + 1).join('/')];
    return j > -1 ? ['after', parts.slice(j + 1).join('/')] : [null, null];
  };
  const before = new Map(); const after = new Map();
  [...files].filter((f) => IMAGE.test(f.name)).forEach((f) => { const [s, key] = side(f); if (s === 'before') before.set(key, f); if (s === 'after') after.set(key, f); });
  return [...before.keys()].filter((k) => after.has(k)).sort().map((k) => ({
    key: k, title: k,
    before: URL.createObjectURL(before.get(k)), beforeName: before.get(k).name,
    after: URL.createObjectURL(after.get(k)), afterName: after.get(k).name,
  }));
}

// Where a file sits in the folder that was chosen: the file input's own path, or the one filesIn gives (idfPath).
const pathOf = (f) => f.idfPath || f.webkitRelativePath || f.name;

/**
 * The files of a folder chosen with the browser's folder picker (showDirectoryPicker: a FileSystemDirectoryHandle), as
 * the file input would list them, for readFolder: each with its path from the folder's name down (idfPath). Only
 * pictures and set.json are asked for as files (a File here is a name, a size and a date: nothing of it is read until it
 * is shown); anything else is only counted.
 */
export function filesIn(dir) {
  const out = [];
  const walk = (handle, path) => {
    const it = handle.values(); const waits = []; const folders = [];
    const next = () => it.next().then((r) => {
      if (r.done) return null;
      const h = r.value; const at = `${path}/${h.name}`;
      if (h.kind === 'directory') folders.push([h, at]);
      else if (IMAGE.test(h.name) || h.name === 'set.json') waits.push(h.getFile().then((file) => { file.idfPath = at; out.push(file); }, () => {}));
      else out.push({ name: h.name, idfPath: at });
      return next();
    });
    return next().then(() => Promise.all(waits)).then(() => folders.reduce((p, [h, at]) => p.then(() => walk(h, at)), Promise.resolve()));
  };
  return walk(dir, dir.name).then(() => out);
}
const pairOf = (key, title, b, a, more) => ({
  key, title,
  before: URL.createObjectURL(b), beforeName: b.name,
  after: URL.createObjectURL(a), afterName: a.name,
  ...more,
});

/**
 * Pairs by name, in one folder: two pictures whose names differ only by the word "before" / "after" (a word of its own:
 * list-before.png with list-after.png, 170-before-menu.png with 170-after-menu.png; not "afterwards.png"). The pair is
 * named by what the two share (Before.png and After.png: by their folder).
 */
export function pairsByName(files) {
  const WORD = /(^|[^a-z])(before|after)(?![a-z])/gi;
  const before = new Map(); const after = new Map();
  [...files].filter((f) => IMAGE.test(f.name)).forEach((f) => {
    const path = pathOf(f); const cut = path.lastIndexOf('/') + 1;
    const name = path.slice(cut); let last = null; let m;
    WORD.lastIndex = 0;
    while ((m = WORD.exec(name))) last = m; // the last such word in the name
    if (!last) return;
    const at = last.index + last[1].length;
    const key = `${path.slice(0, cut)}${name.slice(0, at)}*${name.slice(at + last[2].length)}`;
    (last[2].toLowerCase() === 'before' ? before : after).set(key, f);
  });
  const tidy = (key) => key.slice(key.lastIndexOf('/') + 1).replace(/\.[a-z0-9]+$/i, '').replace(/[-_. ]*\*[-_. ]*/, (s, i, all) => (i === 0 || i + s.length === all.length ? '' : '-'));
  return [...before.keys()].filter((k) => after.has(k)).sort().map((k) => pairOf(k, tidy(k) || k.split('/').slice(-2, -1)[0] || 'Before and After', before.get(k), after.get(k)));
}

/**
 * A folder you chose, read three ways, the first that gives pairs: a review set (a set.json and its pictures, as ?set=
 * opens), before/ and after/ folders (pairsFrom), names alike but for "before" / "after" (pairsByName). Resolves
 * { name, pairs, title, how, pictures }; with no pairs, `how` is '' and `pictures` says how many pictures were seen.
 */
export function readFolder(files) {
  const list = [...files];
  const name = list.length ? pathOf(list[0]).split('/')[0] : '';
  const pictures = list.filter((f) => IMAGE.test(f.name)).length;
  const rest = () => {
    const byFolder = pairsFrom(list);
    if (byFolder.length) return { name, pairs: byFolder, title: name, how: 'folders', pictures };
    const byName = pairsByName(list);
    return { name, pairs: byName, title: name, how: byName.length ? 'names' : '', pictures };
  };
  // Every set.json in the folder, by path: one set keeps its own title; several are one list under the folder's name.
  const sets = list.filter((f) => f.name === 'set.json').sort((a, b) => pathOf(a).localeCompare(pathOf(b)));
  if (!sets.length) return Promise.resolve(rest());
  const byPath = new Map(list.map((f) => [pathOf(f), f]));
  const text = (f) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(''); r.readAsText(f); });
  return Promise.all(sets.map((f) => text(f).then((json) => {
    const dir = pathOf(f).replace(/set\.json$/, '');
    let set; try { set = JSON.parse(json); } catch (err) { return { title: '', pairs: [] }; }
    const pairs = (set && Array.isArray(set.pairs) ? set.pairs : []).map((p) => {
      const b = byPath.get(dir + p.before); const a = byPath.get(dir + p.after); const small = p.thumb ? byPath.get(dir + p.thumb) : null;
      return b && a ? pairOf(dir + p.key, p.title || p.key, b, a, { note: p.note, thumb: small ? URL.createObjectURL(small) : undefined }) : null;
    }).filter(Boolean);
    return { title: set.title, pairs };
  }))).then((read) => {
    const got = read.filter((r) => r.pairs.length);
    const pairs = got.reduce((all, r) => all.concat(r.pairs), []);
    return pairs.length ? { name, pairs, title: (got.length === 1 && got[0].title) || name, how: 'set', pictures } : rest();
  });
}

/** How far each colour moved per pixel, the most any moved, how many changed, and the box round all of them. */
export function compare(a, b) {
  const w = Math.max(a.w, b.w); const h = Math.max(a.h, b.h);
  const draw = (x) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(x.img, 0, 0); return g.getImageData(0, 0, w, h).data; };
  const pa = draw(a); const pb = draw(b);
  const d = new Uint8Array(w * h); const grey = new Uint8Array(w * h); const rgb = new Uint8Array(w * h * 3);
  let changed = 0; let most = 0; let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let i = 0, p = 0; i < pa.length; i += 4, p += 1) {
    // A change in transparency alone counts on every colour, so it isn't black in Difference.
    const da = Math.abs(pa[i + 3] - pb[i + 3]);
    const dr = Math.max(da, Math.abs(pa[i] - pb[i])); const dg = Math.max(da, Math.abs(pa[i + 1] - pb[i + 1])); const db = Math.max(da, Math.abs(pa[i + 2] - pb[i + 2]));
    const v = Math.max(dr, dg, db);
    d[p] = v; rgb[p * 3] = dr; rgb[p * 3 + 1] = dg; rgb[p * 3 + 2] = db; grey[p] = 0.3 * pa[i] + 0.59 * pa[i + 1] + 0.11 * pa[i + 2];
    if (v > 0) {
      changed += 1; if (v > most) most = v;
      const x = p % w; const y = (p - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { d, rgb, grey, w, h, changed, total: w * h, most, box: x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

/**
 * Highlight: a changed pixel pink (stronger the bigger the change, times the boost); an unchanged one Before in grey,
 * faint (a quarter of the way from white). Opaque, so it reads the same over the page and over the viewer's photo.
 */
export function paintHighlight(base, gain) {
  const out = new ImageData(base.w, base.h); const o = out.data;
  for (let p = 0, i = 0; p < base.d.length; p += 1, i += 4) {
    const v = base.d[p]; const faint = 255 - (255 - base.grey[p]) * 0.25;
    if (v > 0) {
      const k = 0.35 + 0.65 * Math.min(1, (v * gain) / 255);
      o[i] = faint + (CHANGED[0] - faint) * k; o[i + 1] = faint + (CHANGED[1] - faint) * k; o[i + 2] = faint + (CHANGED[2] - faint) * k;
    } else { o[i] = faint; o[i + 1] = faint; o[i + 2] = faint; }
    o[i + 3] = 255;
  }
  return out;
}

/** Difference, as in imageslicer: |After − Before| on each colour, times the boost (×1 is the plain blend), on black. */
export function paintDifference(base, gain) {
  const out = new ImageData(base.w, base.h); const o = out.data; const c = base.rgb;
  for (let p = 0, i = 0, j = 0; p < base.d.length; p += 1, i += 4, j += 3) {
    o[i] = Math.min(255, c[j] * gain); o[i + 1] = Math.min(255, c[j + 1] * gain); o[i + 2] = Math.min(255, c[j + 2] * gain); o[i + 3] = 255;
  }
  return out;
}

/** Auto: the biggest change at full strength (a change of 1 becomes ×255, a change of 20 becomes ×12). */
export const autoGain = (diff) => (diff && diff.most ? Math.max(1, Math.floor(255 / diff.most)) : 1);
export const nearestStep = (gain) => STEPS.reduce((best, s, i) => (Math.abs(s - gain) < Math.abs(STEPS[best] - gain) ? i : best), 0);
