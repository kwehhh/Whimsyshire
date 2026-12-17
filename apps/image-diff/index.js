import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Image Diff (17 Dec 2026). John: "can you do a image diff page for testing? where I can use a slider to see a diff
 * between two images on top of each other? ... where I can test your before and after text color change... image
 * slicer kind of does this if you need a reference".
 *
 * Two pictures on top of each other, compared three ways:
 *  - Slide: drag the divider; Before on the left, After on the right.
 *  - Fade: After over Before at any opacity.
 *  - Difference: every pixel that changed, boosted so a one-shade change shows, with how many changed and where.
 * Drop two files, pick them one by one, or pick a sheet folder (with before/ and after/ inside) and choose a pair.
 * Nothing leaves the browser: the files are read here and never sent anywhere.
 */

const MODES = [['slide', 'Slide'], ['fade', 'Fade'], ['difference', 'Difference']];
const ZOOMS = [['fit', 'Fit'], [1, '100%'], [2, '200%'], [4, '400%']];
const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;

const C = {
  ink: '#f4f1ff', muted: '#cbbfe6', panel: 'rgb(20 8 34 / 72%)', line: 'rgb(255 255 255 / 18%)',
  accent: '#31fb40', button: '#00a7de', changed: [255, 0, 200],
};

function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ name: file.webkitRelativePath || file.name, url, img, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} is not a picture this browser can read`)); };
    img.src = url;
  });
}

// Pairs from a folder: before/x.png with after/x.png (any depth: the last "before" or "after" folder in the path).
function pairsFrom(files) {
  const side = (f) => { const parts = (f.webkitRelativePath || f.name).split('/'); const i = parts.map((p) => p.toLowerCase()).lastIndexOf('before'); const j = parts.map((p) => p.toLowerCase()).lastIndexOf('after'); return i > j ? ['before', parts.slice(i + 1).join('/')] : j > -1 ? ['after', parts.slice(j + 1).join('/')] : [null, null]; };
  const before = new Map(); const after = new Map();
  [...files].filter((f) => IMAGE.test(f.name)).forEach((f) => { const [s, key] = side(f); if (s === 'before') before.set(key, f); if (s === 'after') after.set(key, f); });
  return [...before.keys()].filter((k) => after.has(k)).sort().map((k) => ({ key: k, before: before.get(k), after: after.get(k) }));
}

// The difference, measured once per pair: the largest channel change per pixel ("changed" is any change at all).
function compare(a, b) {
  const w = Math.max(a.w, b.w); const h = Math.max(a.h, b.h);
  const draw = (x) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(x.img, 0, 0); return g.getImageData(0, 0, w, h).data; };
  const pa = draw(a); const pb = draw(b);
  const d = new Uint8Array(w * h); const grey = new Uint8Array(w * h);
  let changed = 0; let most = 0; let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let i = 0, p = 0; i < pa.length; i += 4, p += 1) {
    const v = Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2]), Math.abs(pa[i + 3] - pb[i + 3]));
    d[p] = v; grey[p] = 0.3 * pa[i] + 0.59 * pa[i + 1] + 0.11 * pa[i + 2];
    if (v > 0) {
      changed += 1; if (v > most) most = v;
      const x = p % w; const y = (p - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { d, grey, w, h, changed, total: w * h, most, box: x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

// Painted for the boost: a change of 1 at ×64 is as bright as a change of 64; unchanged pixels are Before, grey and faint.
function paint(base, gain) {
  const out = new ImageData(base.w, base.h); const o = out.data;
  for (let p = 0, i = 0; p < base.d.length; p += 1, i += 4) {
    const v = base.d[p];
    if (v > 0) {
      const k = Math.min(1, (v * gain) / 255);
      o[i] = C.changed[0]; o[i + 1] = Math.round(C.changed[1] + 255 * (1 - k) * 0.2); o[i + 2] = C.changed[2]; o[i + 3] = Math.round(90 + 165 * k);
    } else { o[i] = base.grey[p]; o[i + 1] = base.grey[p]; o[i + 2] = base.grey[p]; o[i + 3] = 60; }
  }
  return out;
}

function Button({ on, children, ...rest }) {
  return (
    <button
      type="button"
      { ...rest }
      style={ { background: on ? C.accent : 'rgb(255 255 255 / 12%)', color: on ? '#14031f' : C.ink, border: 'none', borderRadius: 6, padding: '6px 12px', font: 'inherit', fontWeight: on ? 600 : 400, cursor: 'pointer', ...rest.style } }
    >
      { children }
    </button>
  );
}

function Slot({ label, pic, onFile }) {
  const input = useRef(null);
  return (
    <div
      onDragOver={ (e) => e.preventDefault() }
      onDrop={ (e) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); } }
      style={ { flex: 1, minWidth: 220, border: `1px dashed ${C.line}`, borderRadius: 8, padding: 12, display: 'flex', gap: 12, alignItems: 'center' } }
    >
      <div style={ { width: 64, height: 48, flex: 'none', borderRadius: 4, background: pic ? `center / contain no-repeat url(${pic.url})` : 'rgb(255 255 255 / 8%)' } } />
      <div style={ { minWidth: 0, flex: 1 } }>
        <div style={ { fontWeight: 600 } }>{ label }</div>
        <div style={ { color: C.muted, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }>
          { pic ? `${pic.name} · ${pic.w} × ${pic.h}` : 'Drop a picture here' }
        </div>
      </div>
      <Button onClick={ () => input.current.click() }>Choose…</Button>
      <input ref={ input } type="file" accept="image/*" hidden onChange={ (e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ''; } } />
    </div>
  );
}

export default function ImageDiff() {
  const [before, setBefore] = useState(null);
  const [after, setAfter] = useState(null);
  const [mode, setMode] = useState('slide');
  const [split, setSplit] = useState(50);
  const [fade, setFade] = useState(50);
  const [gain, setGain] = useState(8);
  const [zoom, setZoom] = useState('fit');
  const [pairs, setPairs] = useState([]);
  const [pairKey, setPairKey] = useState('');
  const [error, setError] = useState('');
  const folder = useRef(null);
  const stage = useRef(null);
  const canvas = useRef(null);
  const dragging = useRef(false);

  // Plain promises, not async/await: Whimsyshire's Babel would need regeneratorRuntime for those.
  const load = useCallback((file, set) => {
    setError('');
    return readImage(file).then(set, (e) => setError(e.message));
  }, []);

  // Two files dropped anywhere at once: one named with "before" is Before and one with "after" is After; otherwise the first by name is Before.
  const dropBoth = (e) => {
    e.preventDefault();
    const rank = (f) => (/before/i.test(f.name) ? 0 : /after/i.test(f.name) ? 2 : 1);
    const files = [...e.dataTransfer.files].filter((f) => IMAGE.test(f.name)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    if (files.length) setPairKey('');
    if (files.length >= 2) { load(files[0], setBefore); load(files[1], setAfter); } else if (files.length === 1) load(files[0], before ? setAfter : setBefore);
  };

  const openPair = useCallback((list, key) => {
    const p = list.find((x) => x.key === key); if (!p) return;
    setPairKey(key); load(p.before, setBefore); load(p.after, setAfter);
  }, [load]);

  const both = before && after;
  const diff = useMemo(() => (both && mode === 'difference' ? compare(before, after) : null), [both, before, after, mode]);
  useEffect(() => {
    if (!diff || !canvas.current) return;
    const c = canvas.current; c.width = diff.w; c.height = diff.h; c.getContext('2d').putImageData(paint(diff, gain), 0, 0);
  }, [diff, gain]);

  // Keys: 1 2 3 the modes; ← → move the divider (Slide) or the fade (Fade); [ ] the pair before and after this one.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (['1', '2', '3'].includes(e.key)) setMode(MODES[Number(e.key) - 1][0]);
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const d = e.key === 'ArrowLeft' ? -step : step;
        if (mode === 'slide') setSplit((s) => Math.max(0, Math.min(100, s + d)));
        if (mode === 'fade') setFade((s) => Math.max(0, Math.min(100, s + d)));
      }
      if ((e.key === '[' || e.key === ']') && pairs.length) {
        const i = pairs.findIndex((p) => p.key === pairKey); const j = Math.max(0, Math.min(pairs.length - 1, i + (e.key === '[' ? -1 : 1)));
        if (j !== i) openPair(pairs, pairs[j].key);
      }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [mode, pairs, pairKey, openPair]);

  const w = both ? Math.max(before.w, after.w) : 0; const h = both ? Math.max(before.h, after.h) : 0;
  const scale = zoom === 'fit' ? undefined : zoom;
  const box = scale ? { width: w * scale / (window.devicePixelRatio || 1), height: h * scale / (window.devicePixelRatio || 1) } : { width: '100%', aspectRatio: `${w} / ${h}` };

  const moveSplit = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };
  const layer = (pic, style) => <img src={ pic.url } alt="" draggable={ false } style={ { position: 'absolute', left: 0, top: 0, width: `${(pic.w / w) * 100}%`, height: 'auto', imageRendering: zoom !== 'fit' && zoom >= 2 ? 'pixelated' : 'auto', ...style } } />;

  return (
    // Above Kombat JS, which covers the whole page in a grey layer of its own (position: absolute) and would take the clicks.
    <div onDragOver={ (e) => e.preventDefault() } onDrop={ dropBoth } style={ { position: 'relative', zIndex: 1, color: C.ink, background: '#1e1030', borderRadius: 12, padding: 24, maxWidth: 1400, margin: '16px auto', boxSizing: 'border-box', fontSize: 14 } }>
      <div style={ { display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' } }>
        <h1 style={ { margin: 0, fontSize: 22 } }>Image Diff</h1>
        <span style={ { color: C.muted } }>Two pictures on top of each other. Nothing leaves this browser.</span>
      </div>

      <div style={ { display: 'flex', gap: 12, marginTop: 16, flexWrap: 'wrap', background: C.panel, padding: 12, borderRadius: 10 } }>
        <Slot label="Before" pic={ before } onFile={ (f) => { setPairKey(''); load(f, setBefore); } } />
        <Slot label="After" pic={ after } onFile={ (f) => { setPairKey(''); load(f, setAfter); } } />
        <div style={ { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }>
          <Button onClick={ () => folder.current.click() }>Open a sheet folder…</Button>
          <input
            ref={ folder }
            type="file"
            hidden
            webkitdirectory=""
            multiple
            onChange={ (e) => {
              const found = pairsFrom(e.target.files); setPairs(found); e.target.value = '';
              if (found.length) openPair(found, found[0].key); else setError('No pairs found: the folder needs before/ and after/ folders with the same file names inside.');
            } }
          />
          { pairs.length ? (
            <select value={ pairKey } onChange={ (e) => openPair(pairs, e.target.value) } style={ { font: 'inherit', padding: 6, borderRadius: 6, maxWidth: 280 } } aria-label="Pair">
              { pairKey ? null : <option value="" disabled>Your own pictures</option> }
              { pairs.map((p) => <option key={ p.key } value={ p.key }>{ p.key }</option>) }
            </select>
          ) : null }
        </div>
      </div>
      { error ? <div role="alert" style={ { marginTop: 8, color: '#ffd166' } }>{ error }</div> : null }

      <div style={ { display: 'flex', gap: 16, marginTop: 16, alignItems: 'center', flexWrap: 'wrap' } }>
        <div role="group" aria-label="Mode" style={ { display: 'flex', gap: 4 } }>
          { MODES.map(([id, label], i) => <Button key={ id } on={ mode === id } aria-pressed={ mode === id } title={ `${label} (${i + 1})` } onClick={ () => setMode(id) }>{ label }</Button>) }
        </div>
        { mode === 'slide' ? <label style={ { display: 'flex', gap: 8, alignItems: 'center' } }>Divider <input type="range" min="0" max="100" step="0.1" value={ split } onChange={ (e) => setSplit(Number(e.target.value)) } /> { Math.round(split) }%</label> : null }
        { mode === 'fade' ? <label style={ { display: 'flex', gap: 8, alignItems: 'center' } }>After <input type="range" min="0" max="100" value={ fade } onChange={ (e) => setFade(Number(e.target.value)) } /> { fade }%</label> : null }
        { mode === 'difference' ? <label style={ { display: 'flex', gap: 8, alignItems: 'center' } }>Boost <input type="range" min="1" max="64" value={ gain } onChange={ (e) => setGain(Number(e.target.value)) } /> ×{ gain }</label> : null }
        <div role="group" aria-label="Zoom" style={ { display: 'flex', gap: 4, marginLeft: 'auto' } }>
          { ZOOMS.map(([id, label]) => <Button key={ label } on={ zoom === id } aria-pressed={ zoom === id } onClick={ () => setZoom(id) }>{ label }</Button>) }
        </div>
      </div>

      { both && (before.w !== after.w || before.h !== after.h) ? (
        <div style={ { marginTop: 8, color: '#ffd166' } }>Different sizes: Before { before.w } × { before.h }, After { after.w } × { after.h }. Both are drawn from the top left.</div>
      ) : null }
      { diff ? (
        <div style={ { marginTop: 8 } } aria-live="polite">
          { diff.changed === 0
            ? <b style={ { color: C.accent } }>Identical: not one pixel changed.</b>
            : <span><b>{ diff.changed.toLocaleString() }</b> of { diff.total.toLocaleString() } pixels changed ({ ((diff.changed / diff.total) * 100).toFixed(diff.changed / diff.total < 0.001 ? 4 : 2) }%), by up to { diff.most } of 255; all inside { diff.box.w } × { diff.box.h } at { diff.box.x }, { diff.box.y } (the dashed box).</span> }
        </div>
      ) : null }

      <div ref={ stage } style={ { marginTop: 12, background: C.panel, borderRadius: 10, padding: 12, overflow: 'auto', maxHeight: '75vh' } }>
        { !both ? (
          <div style={ { padding: 48, textAlign: 'center', color: C.muted, border: `1px dashed ${C.line}`, borderRadius: 8 } }>
            Drop two pictures anywhere on this page (one named “before” goes on the left), choose them above, or open a sheet folder.
          </div>
        ) : (
          <div
            style={ { position: 'relative', ...box, cursor: mode === 'slide' ? 'ew-resize' : 'default', userSelect: 'none', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 16px 16px' } }
            onPointerDown={ (e) => { if (mode !== 'slide') return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); moveSplit(e); } }
            onPointerMove={ (e) => { if (dragging.current) moveSplit(e); } }
            onPointerUp={ () => { dragging.current = false; } }
          >
            { mode === 'difference' ? (
              <>
                { layer(before, { opacity: 0.25 }) }
                <canvas ref={ canvas } style={ { position: 'absolute', inset: 0, width: '100%', height: '100%', imageRendering: zoom !== 'fit' && zoom >= 2 ? 'pixelated' : 'auto' } } />
                { diff && diff.box ? <div style={ { position: 'absolute', left: `${(diff.box.x / w) * 100}%`, top: `${(diff.box.y / h) * 100}%`, width: `${(diff.box.w / w) * 100}%`, height: `${(diff.box.h / h) * 100}%`, outline: '2px dashed #ff00c8', outlineOffset: 2, pointerEvents: 'none' } } /> : null }
              </>
            ) : (
              <>
                { layer(before) }
                { layer(after, mode === 'slide' ? { clipPath: `inset(0 0 0 ${split}%)` } : { opacity: fade / 100 }) }
                { mode === 'slide' ? (
                  <div style={ { position: 'absolute', top: 0, bottom: 0, left: `${split}%`, width: 2, marginLeft: -1, background: '#ff00c8', boxShadow: '0 0 0 1px white', pointerEvents: 'none' } }>
                    <span style={ { position: 'absolute', top: 8, right: 8, background: '#14031f', color: 'white', fontSize: 11, padding: '2px 6px', borderRadius: 4 } }>Before</span>
                    <span style={ { position: 'absolute', top: 8, left: 8, background: '#14031f', color: 'white', fontSize: 11, padding: '2px 6px', borderRadius: 4 } }>After</span>
                  </div>
                ) : null }
              </>
            ) }
          </div>
        ) }
      </div>
      <div style={ { marginTop: 8, color: C.muted, fontSize: 12 } }>Keys: 1 Slide · 2 Fade · 3 Difference · ← → move (Shift: by 10) · [ ] the pair before or after this one</div>
    </div>
  );
}
