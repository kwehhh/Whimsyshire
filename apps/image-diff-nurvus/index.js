import {
  Button, Callout, DropZone, ImageViewer, SegmentedControl, Select, Slider, Text, Title, spawn, themes,
} from '@nurvus/ui/respawn';
import '@nurvus/ui/themes/all.css';
import './styles.css';

/**
 * Image Diff, in Respawn with NURVUS (John, 19 Dec 2026: "Can you build a Respawn version, using NURVUS theme"; of the
 * pair dropdown: "instead of this dropdown... can we do like a gallery slider thing like we did on FieldRun"). The same
 * four ways to compare as the React one (apps/image-diff), in NURVUS's ImageViewer: its zoom (10% to 800%, a wheel or a
 * pinch, drag to move), its strip of thumbnails for the pairs (FieldRun's photo strip is this strip), and its controls
 * row for the modes and sliders. The changes are layers on the photo, so they zoom with it.
 *
 *  - Slide: drag the Divider; Before on the left, After on the right.
 *  - Fade: After over Before at any opacity.
 *  - Highlight: every pixel that changed in pink, over a faint grey Before.
 *  - Difference: the Difference blend, as in imageslicer: a pixel that didn't change is black.
 * Highlight and Difference count the changed pixels and draw a dashed box round all of them; Brighten changes turns
 * them up (Auto: the biggest change at full strength). Nothing leaves the browser.
 *
 * Plain promises, no async/await: Whimsyshire's Babel would need regeneratorRuntime. No ?. or ?? either.
 */

const MODES = [{ value: 'slide', label: 'Slide' }, { value: 'fade', label: 'Fade' }, { value: 'highlight', label: 'Highlight' }, { value: 'difference', label: 'Difference' }];
const MEASURES = ['highlight', 'difference'];
const STEPS = [1, 2, 4, 8, 16, 32, 64, 128, 255];
const HOW = {
  highlight: 'Changed pixels in pink over a faint grey Before: the stronger the pink, the bigger the change.',
  difference: 'A pixel that didn’t change is black; a changed one shows how far each colour moved (×1: exactly that far).',
};
const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;
const CHANGED = [255, 0, 200];
const THEME_KEY = 'image-diff.theme';
const percent = (v) => `${Math.round(v)}%`;

// --- Pictures and the difference ---------------------------------------------------------------------------------------

function decode(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ url, img, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error('not a picture this browser can read'));
    img.src = url;
  });
}

// Pairs from a folder: before/x.png with after/x.png (any depth: the last "before" or "after" folder in the path).
function pairsFrom(files) {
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
    key: k, title: k, before: URL.createObjectURL(before.get(k)), after: URL.createObjectURL(after.get(k)),
  }));
}

// How far each colour moved per pixel, measured once per pair.
function compare(a, b) {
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

// Highlight: a changed pixel pink (stronger the bigger the change, times the boost); an unchanged one Before in grey, faint
// (a quarter of the way from white). Opaque, so the photo under it doesn't show through.
function paintHighlight(base, gain) {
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

// Difference: |After − Before| on each colour, times the boost (×1 is the plain blend), on solid black.
function paintDifference(base, gain) {
  const out = new ImageData(base.w, base.h); const o = out.data; const c = base.rgb;
  for (let p = 0, i = 0, j = 0; p < base.d.length; p += 1, i += 4, j += 3) {
    o[i] = Math.min(255, c[j] * gain); o[i + 1] = Math.min(255, c[j + 1] * gain); o[i + 2] = Math.min(255, c[j + 2] * gain); o[i + 3] = 255;
  }
  return out;
}

const autoGain = (diff) => (diff && diff.most ? Math.max(1, Math.floor(255 / diff.most)) : 1);
const nearestStep = (gain) => STEPS.reduce((best, s, i) => (Math.abs(s - gain) < Math.abs(STEPS[best] - gain) ? i : best), 0);

// --- The app -----------------------------------------------------------------------------------------------------------

export default class ImageDiffNurvus {
  constructor({ mountEl }) {
    this.pairs = [];          // { key, title, note, before: url, after: url }, and once measured: pics, diff
    this.setTitle = '';
    this.own = { before: null, after: null };
    this.at = 0;
    this.mode = 'slide';
    this.split = 50;
    this.fade = 50;
    this.boost = 'auto';
    this.root = spawn({ className: 'idn' });
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { saved = null; }
    this.theme = themes.some((t) => t.id === saved) ? saved : 'tokyo-neon';
    this.root.setAttribute('data-theme', this.theme);
    mountEl.append(this.root);
    this.makeLayers();
    this.viewer = ImageViewer({ images: [], index: null, label: 'Image Diff', onClose: () => this.close(), onIndexChange: (i) => this.go(i), children: this.layerEls });
    this.drawPage();
    this.root.append(this.viewer);
    this.onKey = (e) => this.key(e);
    document.addEventListener('keydown', this.onKey);
    const where = new URLSearchParams(window.location.search).get('set');
    if (where) this.openSet(where);
  }

  // The changes, drawn over the photo: they zoom and move with it.
  makeLayers() {
    const scaled = (px) => `calc(${px}px / var(--nurvus-image-viewer-scale, 1))`;
    this.afterEl = spawn({ tag: 'img', alt: '', draggable: false, className: 'idn-after' });
    this.tagBefore = spawn({ tag: 'span', className: 'idn-tag idn-tag-before', children: 'Before' });
    this.tagAfter = spawn({ tag: 'span', className: 'idn-tag idn-tag-after', children: 'After' });
    this.lineEl = spawn({ className: 'idn-line', 'aria-hidden': 'true', children: [this.tagBefore, this.tagAfter] });
    this.canvasEl = spawn({ tag: 'canvas', className: 'idn-canvas' });
    this.boxEl = spawn({ className: 'idn-box', 'aria-hidden': 'true' });
    [this.tagBefore, this.tagAfter].forEach((t) => { t.style.fontSize = scaled(12); t.style.padding = `${scaled(2)} ${scaled(6)}`; t.style.top = scaled(8); });
    this.tagBefore.style.right = scaled(8); this.tagAfter.style.left = scaled(8);
    this.boxEl.style.outlineWidth = scaled(2); this.boxEl.style.outlineOffset = scaled(2);
    this.layerEls = [this.afterEl, this.lineEl, this.canvasEl, this.boxEl];
  }

  // --- The page: pictures in, and the pairs as a gallery ---------------------------------------------------------------

  drawPage() {
    const old = this.page;
    const both = this.own.before && this.own.after;
    // A slot: DropZone outlines it while a picture is over it; the box is what shows the rest of the time.
    const slot = (side, label) => {
      const pic = this.own[side];
      const input = spawn({ tag: 'input', type: 'file', accept: 'image/*', hidden: true });
      input.addEventListener('change', () => { this.pick(side, input.files[0]); input.value = ''; });
      return DropZone({
        label: `Drop to use as ${label}`,
        accept: 'image/*',
        onDrop: (files) => this.dropOn(side, files),
        children: spawn({
          className: 'idn-slot',
          children: [
            pic ? spawn({ tag: 'img', className: 'idn-slot-pic', src: pic.url, alt: '' }) : spawn({ className: 'idn-slot-pic idn-slot-empty', 'aria-hidden': 'true' }),
            spawn({
              className: 'idn-slot-words',
              children: [
                Text({ as: 'p', weight: 'semibold', children: label }),
                Text({ as: 'p', variant: 'caption', tone: 'muted', className: 'idn-slot-name', children: pic ? `${pic.name} · ${pic.w} × ${pic.h}` : 'Drop a picture here' }),
              ],
            }),
            Button({ type: 'secondary', size: 'small', onClick: () => input.click(), children: 'Choose…' }),
            input,
          ],
        }),
      });
    };
    const folder = spawn({ tag: 'input', type: 'file', hidden: true, multiple: true });
    folder.setAttribute('webkitdirectory', '');
    folder.addEventListener('change', () => {
      const found = pairsFrom(folder.files); folder.value = '';
      if (!found.length) { this.fail('No pairs found: the folder needs before/ and after/ folders with the same file names inside.'); return; }
      this.pairs = found; this.setTitle = 'Your folder'; this.drawPage(); this.open(0);
    });
    const gallery = this.pairs.length ? spawn({
      className: 'idn-gallery-wrap',
      children: [
        Title({ level: 2, children: this.setTitle || 'Pairs' }),
        spawn({
          className: 'idn-gallery',
          children: this.pairs.map((p, i) => spawn({
            tag: 'button', type: 'button', className: 'idn-card', 'aria-label': `${p.title}, pair ${i + 1} of ${this.pairs.length}`,
            events: { click: () => this.open(i) },
            children: [
              spawn({ className: 'idn-card-pics', children: [spawn({ tag: 'img', src: p.before, alt: '' }), spawn({ tag: 'img', src: p.after, alt: '' })] }),
              spawn({ tag: 'span', className: 'idn-card-title', children: p.title }),
              p.note ? spawn({ tag: 'span', className: 'idn-card-note', children: p.note }) : null,
            ],
          })),
        }),
      ],
    }) : null;
    this.page = spawn({
      className: 'idn-page',
      children: [
        spawn({
          className: 'idn-head',
          children: [
            spawn({ children: [Title({ level: 1, children: 'Image Diff' }), Text({ as: 'p', tone: 'muted', children: 'Two pictures on top of each other, four ways to compare. Nothing leaves this browser.' })] }),
            Select({ label: 'Theme', size: 'small', value: this.theme, options: themes.map((t) => ({ value: t.id, label: t.name })), onChange: (v) => this.setTheme(v) }),
          ],
        }),
        this.error ? Callout({ tone: 'warning', children: this.error, onDismiss: () => { this.error = ''; this.drawPage(); } }) : null,
        spawn({ className: 'idn-slots', children: [slot('before', 'Before'), slot('after', 'After')] }),
        spawn({
          className: 'idn-actions',
          children: [
            Button({ type: 'primary', icon: 'image', disabled: !both, onClick: () => this.openOwn(), children: 'Compare' }),
            Button({ type: 'secondary', onClick: () => folder.click(), children: 'Open a Sheet Folder' }),
            folder,
            Text({ as: 'span', variant: 'caption', tone: 'muted', children: 'A sheet folder holds before/ and after/, the same names in each.' }),
          ],
        }),
        gallery,
        Text({ as: 'p', variant: 'caption', tone: 'muted', className: 'idn-keys', children: 'In the viewer: 1 Slide · 2 Fade · 3 Highlight · 4 Difference · ← → the pair before or after · + − zoom · 0 Fit · Esc close' }),
      ],
    });
    if (old) old.replaceWith(this.page); else this.root.prepend(this.page);
  }

  setTheme(id) {
    this.theme = id; this.root.setAttribute('data-theme', id);
    try { localStorage.setItem(THEME_KEY, id); } catch (e) { /* private mode: this visit only */ }
  }

  fail(message) { this.error = message; this.drawPage(); }

  // Two dropped at once: one named with "before" is Before, one with "after" is After; else the first by name is Before.
  dropOn(side, files) {
    if (files.length < 2) { this.pick(side, files[0]); return; }
    const rank = (x) => (/before/i.test(x.name) ? 0 : /after/i.test(x.name) ? 2 : 1);
    const two = [...files].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    this.pick('before', two[0]); this.pick('after', two[1]);
  }

  pick(side, file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    decode(url).then((pic) => { this.own[side] = { ...pic, name: file.name }; this.error = ''; this.drawPage(); }, (e) => this.fail(`${file.name}: ${e.message}`));
  }

  openOwn() {
    this.pairs = [{ key: 'own', title: `${this.own.before.name} → ${this.own.after.name}`, before: this.own.before.url, after: this.own.after.url }];
    this.setTitle = 'Your pictures';
    this.drawPage(); this.open(0);
  }

  // ?set=<folder>: <folder>/set.json, { title, pairs: [{ key, title, note, before, after }] }, its pictures beside it.
  openSet(where) {
    const base = where.replace(/\/?$/, '/');
    fetch(`${base}set.json`).then((r) => { if (!r.ok) throw new Error(`set.json: ${r.status}`); return r.json(); }).then((set) => {
      this.setTitle = set.title || where;
      this.pairs = set.pairs.map((p) => ({ key: p.key, title: p.title || p.key, note: p.note, before: base + p.before, after: base + p.after }));
      this.drawPage(); if (this.pairs.length) this.open(0);
    }).catch((e) => this.fail(`Couldn’t open the set ${where}: ${e.message}`));
  }

  // --- The viewer ------------------------------------------------------------------------------------------------------

  controls() {
    const size = { flex: '1 1 11rem', maxWidth: 280 };
    this.modesEl = SegmentedControl({ size: 'small', label: 'Compare by', value: this.mode, options: MODES, onChange: (v) => this.setMode(v) });
    this.dividerEl = Slider({ label: 'Divider', value: this.split, step: 0.5, showValue: true, format: percent, style: size, onChange: (v) => { this.split = v; this.draw(); } });
    this.fadeEl = Slider({ label: 'After', value: this.fade, showValue: true, format: percent, style: size, onChange: (v) => { this.fade = v; this.draw(); } });
    this.autoEl = Button({ type: 'secondary', size: 'small', 'aria-pressed': 'true', onClick: () => this.toggleAuto(), children: 'Auto' });
    this.boostEl = Slider({ label: 'Brighten changes', min: 0, max: STEPS.length - 1, value: 0, showValue: true, format: (i) => `×${STEPS[i]}`, style: size, onChange: (i) => { this.boost = STEPS[i]; this.draw(); } });
    this.brightenEl = spawn({ className: 'idn-brighten', children: [this.boostEl, this.autoEl] });
    this.statsEl = Text({ as: 'p', variant: 'caption', className: 'idn-stats', 'aria-live': 'polite' });
    return [this.modesEl, this.dividerEl, this.fadeEl, this.brightenEl, this.statsEl];
  }

  open(i) {
    const images = this.pairs.map((p, n) => ({
      src: p.before, thumb: p.after, alt: `${p.title}: Before`,
      caption: p.note ? `${p.title}: ${p.note}` : `${p.title} (${n + 1} of ${this.pairs.length})`,
    }));
    this.viewer = this.viewer.update({ images, index: i, controls: this.controls(), children: this.layerEls });
    this.show(i);
  }

  // The viewer asks for another pair (← →, its strip, its arrows); it draws that one at Fit.
  go(i) { this.viewer = this.viewer.update({ index: i }); this.show(i); }

  close() { this.viewer = this.viewer.update({ index: null }); }

  // Closed, the viewer is an empty hidden element; open, it is the dialog itself.
  isOpen() { return !this.viewer.hidden && this.viewer.childElementCount > 0; }

  // A pair on screen: After on its layer, at its own size against Before's; measured if a measuring mode is on.
  show(i) {
    this.at = i;
    const p = this.pairs[i]; if (!p) return;
    this.afterEl.src = p.after;
    this.draw();
    if (!p.pics) {
      p.pics = Promise.all([decode(p.before), decode(p.after)]).then(([b, a]) => {
        p.size = { b, a };
        if (this.at === i) this.draw();
        return { b, a };
      });
    }
    if (MEASURES.includes(this.mode)) this.measure(p, i);
  }

  measure(p, i) {
    if (p.diff) { this.draw(); return; }
    this.statsEl.textContent = 'Measuring…';
    p.pics.then(({ b, a }) => {
      // After the browser draws "Measuring…": a large pair takes a moment.
      setTimeout(() => { p.diff = compare(b, a); if (this.at === i) this.draw(); }, 30);
    }, (e) => { this.statsEl.textContent = `Couldn’t read the pictures: ${e.message}`; });
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (this.modesEl.querySelector) this.modesEl = this.modesEl.update({ value: mode });
    const p = this.pairs[this.at];
    if (p && MEASURES.includes(mode)) this.measure(p, this.at); else this.draw();
  }

  toggleAuto() {
    const p = this.pairs[this.at];
    this.boost = this.boost === 'auto' ? autoGain(p && p.diff) : 'auto';
    this.draw();
  }

  draw() {
    const p = this.pairs[this.at]; if (!p || !this.statsEl) return;
    const slide = this.mode === 'slide'; const fade = this.mode === 'fade'; const measuring = MEASURES.includes(this.mode);
    const size = p.size;
    // After drawn from the top left at its own size against Before's (the same size: the whole photo).
    this.afterEl.style.width = size ? `${(size.a.w / size.b.w) * 100}%` : '100%';
    this.afterEl.hidden = measuring;
    this.afterEl.style.clipPath = slide ? `inset(0 0 0 ${(this.split / 100) * (size ? size.b.w / size.a.w : 1) * 100}%)` : '';
    this.afterEl.style.opacity = fade ? String(this.fade / 100) : '';
    this.lineEl.hidden = !slide; this.lineEl.style.left = `${this.split}%`;
    this.dividerEl.hidden = !slide; this.fadeEl.hidden = !fade; this.brightenEl.hidden = !measuring;
    this.canvasEl.hidden = !measuring || !p.diff; this.boxEl.hidden = !measuring || !p.diff || !p.diff.box;
    const different = size && (size.a.w !== size.b.w || size.a.h !== size.b.h)
      ? ` Different sizes: Before ${size.b.w} × ${size.b.h}, After ${size.a.w} × ${size.a.h}, both from the top left.` : '';
    if (!measuring) { this.statsEl.textContent = (slide ? 'Before on the left, After on the right.' : 'After over Before.') + different; return; }
    const d = p.diff; if (!d) return;
    const gain = this.boost === 'auto' ? autoGain(d) : this.boost;
    this.autoEl.setAttribute('aria-pressed', String(this.boost === 'auto'));
    this.autoEl.classList.toggle('idn-on', this.boost === 'auto');
    const step = nearestStep(gain);
    if (Number(this.boostEl.querySelector('input').value) !== step) this.boostEl = this.boostEl.update({ value: step });
    const c = this.canvasEl; c.width = d.w; c.height = d.h;
    c.style.width = `${(d.w / size.b.w) * 100}%`; c.style.height = `${(d.h / size.b.h) * 100}%`;
    c.getContext('2d').putImageData(this.mode === 'difference' ? paintDifference(d, gain) : paintHighlight(d, gain), 0, 0);
    if (d.box) Object.assign(this.boxEl.style, { left: `${(d.box.x / size.b.w) * 100}%`, top: `${(d.box.y / size.b.h) * 100}%`, width: `${(d.box.w / size.b.w) * 100}%`, height: `${(d.box.h / size.b.h) * 100}%` });
    const share = d.changed / d.total;
    this.statsEl.textContent = d.changed === 0
      ? `Identical: not one pixel changed.${different}`
      : `${d.changed.toLocaleString()} of ${d.total.toLocaleString()} pixels changed (${(share * 100).toFixed(share < 0.001 ? 4 : 2)}%), by up to ${d.most} of 255; the dashed box holds every change (${d.box.w} × ${d.box.h} at ${d.box.x}, ${d.box.y}). ${HOW[this.mode]}${different}`;
  }

  // 1–4: the modes, while the viewer is open and the keys aren't someone else's (a text field, the controls' own).
  key(e) {
    if (!this.isOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const n = ['1', '2', '3', '4'].indexOf(e.key);
    if (n > -1) { e.preventDefault(); this.setMode(MODES[n].value); }
  }
}
