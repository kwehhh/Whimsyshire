import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Callout, DropZone, Icon, ImageViewer, SegmentedControl, Slider, Text, Title } from '@nurvus/ui';
import '@nurvus/ui/themes/tokyo-neon.css';
import './styles.css';
import {
  IMAGE, MEASURES, MODES, STEPS, autoGain, beforeFirst, compare, decode, filesIn, nearestStep, paintDifference, paintHighlight, readFolder,
} from './diff';

/**
 * Image Diff: two pictures on top of each other, compared four ways, in one full-screen view (John, 19 Dec 2026: "combine
 * them both in react tech, and make it full screen… give me a close button so I can close the image view app thing").
 * React with NURVUS's parts, in Tokyo Neon.
 *
 * NURVUS's ImageViewer is the whole app: the photo, its zoom (10% to 800%), the pairs in its strip, × to leave. The
 * changes are layers on the photo, so they zoom with it. Beside the photo (60rem and up) a panel holds the rest: the
 * Before and After slots (drop a picture on one, or Choose), Open a Sheet Folder, the set's title and the pair's note,
 * the modes (1 Slide, 2 Fade, 3 Highlight, 4 Difference), the Divider / After / Brighten + Auto, the count of changed
 * pixels, the keys. Narrower, the controls sit in the viewer's bar and "Pictures" opens the slots. With no pictures yet
 * the photo's place says what to do and takes them. Pictures dropped anywhere fill the slots (two at once: both).
 * Nothing leaves the browser.
 *
 * Plain promises and no ?. or ??: Whimsyshire builds on Node 16 with Babel's preset-env.
 */

const HOW = {
  highlight: 'Changed pixels in pink over a faint grey Before: the stronger the pink, the bigger the change.',
  difference: 'As in imageslicer: a pixel that didn’t change is black; a changed one shows how far each colour moved (×1: exactly that far).',
};
const WIDE = '(min-width: 60rem)';
const percent = (v) => `${Math.round(v)}%`;
const BAR = { flex: '1 1 11rem', maxWidth: 280 };
// The photo's place with no pictures yet: a blank picture the shape of the room it has, for the empty state's layer.
const blank = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`)}`;
const BLANK_WIDE = blank(1600, 1000);
const BLANK_TALL = blank(1000, 1500);
// The pairs kept open: the one shown and NEAR either side. The rest are let go (their pictures and measures), so memory
// stays flat however many pairs are looked at; going back to one opens it again, from the browser's cache.
const NEAR = 1;
const noop = () => {};
const isField = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
const hasFiles = (e) => !!e.dataTransfer && [...e.dataTransfer.types].indexOf('Files') > -1;
const stop = (e) => e.stopPropagation();
// Image Diff's own keys, for the viewer's Keys panel (?), after its own (← → the pair before or after, zoom, Esc).
const NO_GUIDES = { x: [], y: [] };
const readStore = (key, or) => { try { const v = JSON.parse(window.localStorage.getItem(key)); return v === null || typeof v !== typeof or ? or : v; } catch (e) { return or; } };
const writeStore = (key, value) => { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private window, full: kept for this visit only */ } };

const KEYS = [
  { keys: ['1'], does: 'Slide: Before on the left, After on the right' },
  { keys: ['2'], does: 'Fade: After over Before' },
  { keys: ['3'], does: 'Highlight: what changed, in pink' },
  { keys: ['4'], does: 'Difference: unchanged is black' },
  { keys: ['[', ']'], does: 'The pair before / after' },
];
// A set's title can carry a sign-in for what its pictures show ("… · sign in: …"): its own line in the set's card.
const splitTitle = (title) => {
  const m = /^(.*?)\s*·\s*(sign in:.*)$/i.exec(title || '');
  return m ? [m[1], m[2].charAt(0).toUpperCase() + m[2].slice(1)] : [title, ''];
};

/** True on a wide window (60rem and up): there the controls are an island over the foot of the photo. */
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE);
    const on = () => setWide(m.matches);
    m.addListener(on);
    return () => m.removeListener(on);
  }, []);
  return wide;
}

/** One side's slot: its picture (or an empty frame), its name and size, and Choose; a picture dropped on it is used. */
function Slot({ label, pic, onFiles }) {
  const input = useRef(null);
  return (
    <DropZone className="idf-slot-zone" label={ `Drop to use as ${label}` } accept="image/*" onDrop={ onFiles }>
      <div className="idf-slot">
        { pic ? <img className="idf-slot-pic" src={ pic.url } alt="" /> : <div className="idf-slot-pic idf-slot-empty" aria-hidden="true" /> }
        <div className="idf-slot-words">
          <Text as="p" weight="semibold">{ label }</Text>
          <Text as="p" variant="caption" tone="muted" className="idf-slot-name">{ pic ? `${pic.name} · ${pic.w} × ${pic.h}` : 'Drop or choose' }</Text>
        </div>
        <Button type="secondary" size="small" htmlType="button" onClick={ () => input.current.click() }>Choose</Button>
        <input ref={ input } type="file" accept="image/*" hidden onChange={ (e) => { if (e.target.files[0]) onFiles([e.target.files[0]]); e.target.value = ''; } } />
      </div>
    </DropZone>
  );
}

/** What the numbers say: how many pixels changed and where, or which side is which. */
function statsText({ mode, diff, sides, ready }) {
  const b = sides.before; const a = sides.after;
  if (!ready) return 'Opening the pair';
  if (!b || !a) return b ? 'Before is in: now the After.' : 'After is in: now the Before.';
  const different = b.w !== a.w || b.h !== a.h ? ` Different sizes: Before ${b.w} × ${b.h}, After ${a.w} × ${a.h}, both from the top left.` : '';
  if (mode === 'slide') return `Before on the left, After on the right.${different}`;
  if (mode === 'fade') return `After over Before.${different}`;
  if (!diff) return 'Measuring';
  if (diff.changed === 0) return `Identical: not one pixel changed.${different}`;
  const share = diff.changed / diff.total;
  return `${diff.changed.toLocaleString()} of ${diff.total.toLocaleString()} pixels changed (${(share * 100).toFixed(share < 0.001 ? 4 : 2)}%), by up to ${diff.most} of 255; the dashed box holds every change (${diff.box.w} × ${diff.box.h} at ${diff.box.x}, ${diff.box.y}).${different}`;
}

/** The same, in a few words: what the island's button says; the whole sentence is in the card it opens. */
function statsShort({ mode, diff, stats }) {
  if ((mode === 'highlight' || mode === 'difference') && diff) {
    if (diff.changed === 0) return 'Identical';
    const share = diff.changed / diff.total;
    return `${(share * 100).toFixed(share < 0.001 ? 4 : 2)}% changed`;
  }
  if (stats === 'Measuring' || stats === 'Opening the pair') return stats;
  return 'Details';
}

export default function ImageDiff({ onClose }) {
  const [mode, setMode] = useState('slide');
  const [split, setSplit] = useState(50);
  const [fade, setFade] = useState(50);
  const [boost, setBoost] = useState('auto');
  const [pairs, setPairs] = useState([]);
  const [setTitle, setSetTitle] = useState('');
  const [at, setAt] = useState(-1); // the pair shown; -1: your own pictures
  const [sides, setSides] = useState({ at: -1, before: null, after: null }); // decoded, and for which pair
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(() => !!new URLSearchParams(window.location.search).get('set'));
  const [showPictures, setShowPictures] = useState(false);
  // Rulers and guides (30 Dec 2026): NURVUS's, on the viewer. Before and After lie on top of each other, so one set of
  // guides measures both; each pair keeps its own, here and in this browser (nothing is sent anywhere).
  const [rulersShown, setRulersShown] = useState(() => readStore('idf-rulers', false) === true);
  const [guideSets, setGuideSets] = useState(() => readStore('idf-guides', {}));
  const [, setMeasured] = useState(0);
  const pics = useRef(new Map()); // url → Promise of the decoded picture: only the pairs within NEAR of the one shown
  const diffs = useRef(new Map()); // "before url|after url" → its measure: the same pairs, and your own pictures' pair
  const near = useRef(new Set()); // the ids ("before url|after url") of the pairs within NEAR of the one shown
  const want = useRef(-1);
  const folder = useRef(null);
  const two = useRef(null);
  const escFrom = useRef(null);
  const wide = useWide();
  const [more, setMore] = useState(''); // a wide window's island: '' | 'note' | 'pictures', what it has open

  const getPic = useCallback((url, name) => {
    if (!pics.current.has(url)) pics.current.set(url, decode(url, name));
    return pics.current.get(url);
  }, []);

  // Lets go of every picture and measure but those of the pairs within NEAR of i.
  const keepNear = useCallback((list, i) => {
    const urls = new Set(); const ids = new Set();
    list.slice(Math.max(0, i - NEAR), i + NEAR + 1).forEach((q) => { urls.add(q.before); urls.add(q.after); ids.add(`${q.before}|${q.after}`); });
    near.current = ids;
    pics.current.forEach((_, url) => { if (!urls.has(url)) pics.current.delete(url); });
    diffs.current.forEach((_, id) => { if (!ids.has(id)) diffs.current.delete(id); });
  }, []);

  // A pair from the list: both of its pictures decoded before either is drawn, so the two never come from different pairs.
  // Once it is in, the pairs either side are opened in the background (the next first), so [ and ] are quick.
  const go = useCallback((list, i) => {
    const p = list[i]; if (!p) return;
    want.current = i; setAt(i); setError('');
    keepNear(list, i);
    Promise.all([getPic(p.before, p.beforeName), getPic(p.after, p.afterName)]).then(([b, a]) => {
      if (want.current !== i) return;
      setSides({ at: i, before: b, after: a });
      [i + 1, i - 1].forEach((j) => { const q = list[j]; if (q) { getPic(q.before, q.beforeName).catch(noop); getPic(q.after, q.afterName).catch(noop); } });
    }, (e) => setError(`${p.title}: ${e.message}`));
  }, [getPic, keepNear]);

  // Your own: a picture on one side (the other stays), or two at once (see beforeFirst). 'auto': Before first, then After.
  const takeFiles = (side, files) => {
    const list = [...files].filter((f) => IMAGE.test(f.name) || /^image\//.test(f.type));
    if (!list.length) { setError('Those aren’t pictures: PNG, JPEG, GIF, WebP, AVIF or BMP.'); return; }
    const take = (s, f) => decode(URL.createObjectURL(f), f.name).then((pic) => {
      want.current = -1; setAt(-1); setError('');
      setSides((cur) => ({ ...cur, at: -1, [s]: pic }));
    }, (e) => setError(`${f.name}: ${e.message}`));
    if (list.length >= 2) { const pair = beforeFirst(list); take('before', pair[0]); take('after', pair[1]); return; }
    take(side === 'auto' ? (sides.before ? 'after' : 'before') : side, list[0]);
  };

  // A folder of yours (John, 31 Dec 2026: "Open a Sheet Folder doesn't work for me": his folders have no before/ and
  // after/ inside; their pictures are named …-before and …-after, or sit beside a set.json). See readFolder.
  const openFolder = (files) => {
    if (!files.length) { setError({ title: 'That folder came in empty', text: 'The browser passed on no files from it. Choose a folder with pictures inside.' }); return; }
    readFolder(files).then((found) => {
      if (!found.pairs.length) {
        setError({
          title: `No pairs found in “${found.name}”`,
          text: `It has ${found.pictures === 1 ? '1 picture' : `${found.pictures.toLocaleString()} pictures`} (${files.length.toLocaleString()} files), and none of them pair up. A pair is one of: two pictures named alike but for “before” and “after” (list-before.png, list-after.png); the same file name in a before/ and an after/ folder; or the pictures a set.json lists.`,
        });
        return;
      }
      setSetTitle(found.title); setPairs(found.pairs); go(found.pairs, 0);
    });
  };

  // "Open a Sheet Folder". Where the browser has its folder picker (Chrome, Edge) that is used: it asks to let the page
  // view the folder, where the file input's own question speaks of an upload, and nothing is uploaded (John, 31 Dec
  // 2026). Elsewhere (Safari, Firefox) the file input. Both end in openFolder. Closing the picker does nothing.
  const pickFolder = () => {
    if (typeof window.showDirectoryPicker !== 'function') { folder.current.click(); return; }
    let asked;
    try { asked = window.showDirectoryPicker({ mode: 'read' }); } catch (e) { folder.current.click(); return; }
    asked.then((dir) => filesIn(dir).then(openFolder)).catch((e) => {
      if (e && e.name === 'AbortError') return;
      const refused = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      setError({
        title: refused ? 'The browser didn’t let this page read that folder' : 'That folder couldn’t be read',
        text: refused ? 'Its question was answered with no, or this page may not ask here. Press “Open a Sheet Folder” again and allow it; the pictures are only read, and stay in this browser.' : `${(e && e.message) || e}. Press “Open a Sheet Folder” again, or choose two pictures.`,
      });
    });
  };

  // ?set=<folder>: <folder>/set.json, { title, pairs: [{ key, title, note, before, after, thumb }] }, its pictures beside
  // it. thumb (optional): a small copy of After for the strip, so opening a set doesn't load every full-size picture.
  useEffect(() => {
    // The name as asked for, less the spaces round it (a link pasted with a space after it); nothing else is guessed. A
    // set that cannot be opened is named as it was asked for, in quotes, so a stray character at its end can be seen.
    const where = (new URLSearchParams(window.location.search).get('set') || '').trim();
    if (!where) { setOpening(false); return; }
    const base = where.replace(/\/?$/, '/');
    const fail = (why) => { setOpening(false); setError({ title: `Couldn’t open the set “${where}”`, text: `${why} Check the name after ?set= in the address bar, or choose pictures here.` }); };
    fetch(`${base}set.json`).then((r) => {
      if (!r.ok) { const e = new Error(r.status === 404 ? 'No set with that name was found (404: it has no set.json).' : `Its set.json answered ${r.status}.`); e.said = true; throw e; }
      return r.json().catch(() => { const e = new Error('No set with that name was found (what answered is not a set.json).'); e.said = true; throw e; });
    }).then((set) => {
      if (!set || !Array.isArray(set.pairs) || !set.pairs.length) { const e = new Error('Its set.json lists no pairs.'); e.said = true; throw e; }
      const list = set.pairs.map((p) => ({ key: p.key, title: p.title || p.key, note: p.note, before: base + p.before, after: base + p.after, thumb: p.thumb ? base + p.thumb : undefined, beforeName: p.before, afterName: p.after }));
      setSetTitle(set.title || where); setPairs(list); setOpening(false); if (list.length) go(list, 0);
    }).catch((e) => fail(e.said ? e.message : `It could not be reached (${e.message}).`));
  }, [go]);

  const both = !!(sides.before && sides.after);
  const one = sides.before || sides.after;
  const hasPhoto = at > -1 || !!one; // a set's pair (loading or not) or a picture of your own
  const ready = both && sides.at === at;
  const measuring = MEASURES.indexOf(mode) > -1;
  const pairId = both ? `${sides.before.url}|${sides.after.url}` : '';

  // Measured once per pair, a tick after "Measuring" is on screen (a large pair takes a moment); never a pair being left.
  // Measures are kept for the pairs near the one shown (keepNear); one of your own pictures replaces the one before it.
  useEffect(() => {
    if (!pairId || !measuring || !ready || diffs.current.has(pairId)) return undefined;
    const b = sides.before; const a = sides.after;
    const t = setTimeout(() => {
      diffs.current.forEach((_, id) => { if (!near.current.has(id)) diffs.current.delete(id); });
      diffs.current.set(pairId, compare(b, a)); setMeasured((n) => n + 1);
    }, 30);
    return () => clearTimeout(t);
  }, [pairId, measuring, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const diff = pairId ? diffs.current.get(pairId) || null : null;
  const gain = boost === 'auto' ? autoGain(diff) : boost;
  const painted = useMemo(() => {
    if (!diff || !measuring) return null;
    return mode === 'difference' ? paintDifference(diff, gain) : paintHighlight(diff, gain);
  }, [diff, gain, mode, measuring]);
  const paintKey = painted ? `${pairId}|${mode}|${gain}` : '';
  const canvasRef = (c) => {
    if (!c || !painted || c.idfKey === paintKey) return;
    c.width = painted.width; c.height = painted.height;
    c.getContext('2d').putImageData(painted, 0, 0);
    c.idfKey = paintKey;
  };

  // Keys: 1–4 the modes; [ ] the pair before or after (← → too: the viewer's). A field's keys are its own (a Slider's ← →).
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isField(e.target)) return;
      const n = ['1', '2', '3', '4'].indexOf(e.key);
      if (n > -1) { e.preventDefault(); setMode(MODES[n].value); return; }
      if ((e.key === '[' || e.key === ']') && pairs.length && at > -1) {
        const j = Math.max(0, Math.min(pairs.length - 1, at + (e.key === '[' ? -1 : 1)));
        if (j !== at) go(pairs, j);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Pictures dropped anywhere on the view fill the slots; a slot or the empty state takes its own (their DropZones).
  useEffect(() => {
    const over = (e) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.target && e.target.closest && e.target.closest('.drop-zone')) return;
      if (e.dataTransfer.files.length) takeFiles('auto', e.dataTransfer.files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  });

  // × closes Image Diff; so does Esc, unless a field has focus: there Esc only leaves the field (a second Esc closes).
  useEffect(() => {
    const note = (e) => { if (e.key === 'Escape') escFrom.current = { target: e.target, at: Date.now() }; };
    window.addEventListener('keydown', note, true);
    return () => window.removeEventListener('keydown', note, true);
  }, []);
  const close = () => {
    const esc = escFrom.current; escFrom.current = null;
    if (esc && Date.now() - esc.at < 500 && isField(esc.target)) {
      // Focus back on the viewer (not the page under it), so its keys, and the next Esc, are heard.
      const viewer = esc.target.closest('.image-viewer');
      esc.target.blur();
      if (viewer) viewer.focus();
      return;
    }
    if (onClose) onClose();
  };

  // The divider's grab area: a press there is the divider's, not the photo's (no move, no zoom), and follows the pointer
  // (mouse, pen or a finger) across the photo's box until it lets go. While it is held the grab area says so
  // (data-dragging): the pressed look, for a finger too, which has no :active to rely on.
  const grabbing = useRef(null);
  const grab = (e) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    grabbing.current = e.currentTarget.closest('.image-viewer-layers'); // the photo's own box, as drawn now
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.setAttribute('data-dragging', '');
  };
  const drag = (e) => {
    e.stopPropagation();
    if (!grabbing.current) return;
    const r = grabbing.current.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };
  const letGo = (e) => { e.stopPropagation(); grabbing.current = null; e.currentTarget.removeAttribute('data-dragging'); };

  // At 200% and up a photo's pixels are drawn as squares, not smoothed, so a one-pixel change can be seen (as the first
  // Image Diff did). The viewer's zoom is its own: read from the scale it gives the layers.
  const root = useRef(null);
  useEffect(() => {
    const el = root.current; if (!el) return undefined;
    let last = null;
    const check = () => {
      const pic = el.querySelector('.image-viewer-picture');
      const crisp = !!pic && parseFloat(pic.style.getPropertyValue('--nurvus-image-viewer-scale')) >= 2;
      if (crisp !== last) { last = crisp; if (crisp) el.setAttribute('data-crisp', ''); else el.removeAttribute('data-crisp'); }
    };
    const watch = new MutationObserver(check);
    watch.observe(el, { attributes: true, attributeFilter: ['style'], subtree: true, childList: true });
    check();
    return () => watch.disconnect();
  }, []);

  // The empty state's layer takes no wheel: the blank under it has nothing to zoom.
  const wheelOff = useCallback((el) => {
    if (!el || el.idfWheel) return;
    el.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
    el.idfWheel = true;
  }, []);

  // --- The controls ----------------------------------------------------------------------------------------------------

  const sliderFor = (where) => {
    const style = where === 'bar' ? BAR : undefined;
    // On the island the label, the track and the value share one line, so the island is 50 tall.
    const beside = where === 'bar' && wide ? 'beside' : undefined;
    if (mode === 'slide') return <Slider key="divider" label="Divider" value={ split } step={ 0.5 } showValue format={ percent } style={ style } labelPlacement={ beside } onChange={ (v) => setSplit(v) } />;
    if (mode === 'fade') return <Slider key="fade" label="After" value={ fade } showValue format={ percent } style={ style } labelPlacement={ beside } onChange={ (v) => setFade(v) } />;
    return (
      <div key="brighten" className="idf-brighten" style={ style ? (wide ? { flex: '0 1 12rem' } : { flex: '1 1 16rem', maxWidth: 380 }) : undefined }>
        <Slider label={ wide ? 'Brighten' : 'Brighten changes' } min={ 0 } max={ STEPS.length - 1 } value={ nearestStep(gain) } showValue format={ (i) => `×${STEPS[i]}` } labelPlacement={ beside } onChange={ (i) => setBoost(STEPS[i]) } />
        <Button type="secondary" size="small" htmlType="button" className={ boost === 'auto' ? 'idf-on' : undefined } aria-pressed={ boost === 'auto' } title="The biggest change at full strength" onClick={ () => setBoost(boost === 'auto' ? gain : 'auto') }>Auto</Button>
      </div>
    );
  };
  const modes = <SegmentedControl key="modes" size="small" label="Compare by" value={ mode } options={ MODES } onChange={ (v) => setMode(v) } />;
  const stats = statsText({ mode, diff, sides, ready: sides.at === at && !!(sides.before || sides.after) });
  const shown = at > -1 ? pairs[at] : null;
  // A message: a line, or { title, text } (a set that could not be opened).
  const errorEl = error ? <Callout key="error" tone="warning" title={ error.title } onDismiss={ () => setError('') }>{ error.text || error }</Callout> : null;
  const slots = (
    <div key="slots" className="idf-slots">
      <Slot label="Before" pic={ sides.before } onFiles={ (files) => takeFiles('before', files) } />
      <Slot label="After" pic={ sides.after } onFiles={ (files) => takeFiles('after', files) } />
      <Button type="secondary" size="small" icon="folder" htmlType="button" onClick={ pickFolder }>Open a Sheet Folder</Button>
    </div>
  );
  const [setName, signIn] = splitTitle(setTitle);
  const about = pairs.length ? (
    <div key="about" className="idf-about">
      { shown ? <Text as="p" weight="semibold" className="idf-about-title">{ shown.title }</Text> : <Text as="p">Your own pictures are showing.</Text> }
      { shown && shown.note ? <Text as="p">{ shown.note }</Text> : null }
      <Text as="p" variant="caption" tone="muted">Set: { setName }</Text>
      { signIn ? <Text as="p" variant="caption" tone="muted">{ signIn }</Text> : null }
      { at === -1 ? <Button type="ghost" size="small" htmlType="button" onClick={ () => go(pairs, 0) }>Back to the Set</Button> : null }
    </div>
  ) : null;

  // After a press on one of the island's buttons the keys go back to the viewer (← → page from there).
  const refocus = () => setTimeout(() => { const v = root.current && root.current.querySelector('.image-viewer'); if (v) v.focus(); }, 0);
  const toggle = (what) => () => { setMore((m) => (m === what ? '' : what)); refocus(); };
  /*
   * A wide window (John, 25 Dec 2026: "C island is best"): no panel beside the photo, so the photo has the window's
   * whole width; the controls are an island over its foot, the set's note and the pictures behind a button each.
   * The line under them shows only when it has something to say: what was measured, different sizes, a side still
   * missing; how a measuring mode draws its changes is that line's tooltip. Which side is which is on the divider's
   * own tags ("remove this row from island").
   */
  const plain = stats === 'Before on the left, After on the right.' || stats === 'After over Before.';
  // What was measured is behind a button with the number on it; the whole sentence, and how the mode draws it, in its card.
  const showStats = hasPhoto && !plain;
  const statsCard = (
    <div className="idf-about">
      <Text as="p" weight="semibold" className="idf-about-title">What changed</Text>
      <Text as="p">{ stats }</Text>
      { measuring ? <Text as="p" variant="caption" tone="muted">{ HOW[mode] }</Text> : null }
    </div>
  );
  const island = [
    more && (more !== 'stats' || showStats) ? <div key="more" className="idf-bar-box idf-island-box" role="group" aria-label={ more === 'note' ? 'Note' : more === 'stats' ? 'What changed' : 'Pictures' }>{ more === 'note' ? about : more === 'stats' ? statsCard : slots }</div> : null,
    hasPhoto ? modes : null,
    hasPhoto ? sliderFor('bar') : null,
    <span key="buttons" className="idf-island-buttons">
      { showStats ? <Button type="ghost" size="small" icon="info" htmlType="button" aria-expanded={ more === 'stats' } onClick={ toggle('stats') }>{ statsShort({ mode, diff, stats }) }</Button> : null }
      { about ? <Button type="ghost" size="small" htmlType="button" icon="note" aria-expanded={ more === 'note' } onClick={ toggle('note') }>Note</Button> : null }
      <Button type="ghost" size="small" icon="image" htmlType="button" aria-expanded={ more === 'pictures' } onClick={ toggle('pictures') }>Pictures</Button>
    </span>,
    showStats ? <span key="stats" className="idf-sr" aria-live="polite">{ stats }</span> : null,
    errorEl,
  ];
  const bar = wide ? island : [
    both ? modes : null,
    both ? sliderFor('bar') : null,
    hasPhoto ? <Text key="stats" as="p" variant="caption" tone="muted" className="idf-stats" aria-live="polite">{ stats }</Text> : null,
    <Button key="pictures" type="ghost" size="small" icon="image" htmlType="button" aria-expanded={ showPictures } onClick={ () => setShowPictures((s) => !s) }>{ showPictures ? 'Hide Pictures' : 'Pictures' }</Button>,
    showPictures ? <div key="pictures-box" className="idf-bar-box">{ about }{ slots }</div> : null,
    errorEl,
  ];

  // --- The photo and its layers ----------------------------------------------------------------------------------------

  // Whose guides: a pair of a set by the set and its key, your own pictures by their two names.
  const guidesId = at > -1 && pairs[at] ? `${setTitle}/${pairs[at].key}` : sides.before && sides.after ? `own/${sides.before.name}|${sides.after.name}` : '';
  const guides = (guidesId && guideSets[guidesId]) || NO_GUIDES;
  const setGuides = useCallback((next) => {
    if (!guidesId) return;
    setGuideSets((all) => {
      const now = { ...all };
      if (next.x.length || next.y.length) now[guidesId] = next; else delete now[guidesId];
      writeStore('idf-guides', now);
      return now;
    });
  }, [guidesId]);
  const images = useMemo(() => {
    if (at > -1) return pairs.map((p) => ({ src: p.before, thumb: p.thumb || p.after, alt: `${p.title}: Before`, caption: p.title }));
    if (one) {
      const caption = sides.before && sides.after ? `${sides.before.name} → ${sides.after.name}` : one.name;
      return [{ src: one.url, thumb: (sides.after || one).url, alt: `${one.name}: ${sides.before ? 'Before' : 'After'}`, caption }];
    }
    // Nothing loaded: no caption in the bar (the middle of the page says what to do; John, 31 Dec 2026).
    return [{ src: wide ? BLANK_WIDE : BLANK_TALL, alt: 'No pictures yet' }];
  }, [at, pairs, sides, one, wide]);
  const bw = sides.before ? sides.before.w : 1; const bh = sides.before ? sides.before.h : 1;
  const layers = !hasPhoto ? (
    <div key="empty" className="idf-empty-layer" ref={ wheelOff } onPointerDown={ stop } onPointerMove={ stop } onPointerUp={ stop } onClick={ stop }>
      <DropZone className="idf-empty-zone" label="Drop two pictures: Before and After" accept="image/*" onDrop={ (files) => takeFiles('auto', files) }>
        <div className="idf-empty">
          <div aria-live="polite"><Title level={ 2 } className="idf-empty-title">{ opening ? 'Opening the set' : 'Two pictures, on top of each other' }</Title></div>
          { opening ? null : (
            <>
              <Text as="p" tone="muted">Drop two here (one named “before” is Before), choose them, or open a folder of pairs: pictures named alike but for “before” and “after”, before/ and after/ folders, or a set.json. Nothing leaves this browser.</Text>
              { errorEl }
              <div className="idf-empty-actions">
                <Button type="primary" icon="image" htmlType="button" onClick={ () => two.current.click() }>Choose Two Pictures</Button>
                <Button type="secondary" icon="folder" htmlType="button" onClick={ pickFolder }>Open a Sheet Folder</Button>
              </div>
            </>
          ) }
        </div>
      </DropZone>
    </div>
  ) : ready ? [
    measuring ? null : (
      <img
        key="after"
        className="idf-after"
        src={ sides.after.url }
        alt=""
        draggable={ false }
        style={ {
          width: `${(sides.after.w / bw) * 100}%`,
          height: 'auto',
          clipPath: mode === 'slide' ? `inset(0 0 0 ${(split * bw) / sides.after.w}%)` : undefined,
          opacity: mode === 'fade' ? fade / 100 : undefined,
        } }
      />
    ),
    // The divider, drawn at real size whatever the zoom (see .idf-real): its line, Before / After, and the grab area.
    mode === 'slide' ? (
      <div key="divider" className="idf-divider" style={ { left: `${split}%` } }>
        <div className="idf-real">
          <span className="idf-line" aria-hidden="true" />
          <span className="idf-tag idf-tag-before" aria-hidden="true">Before</span>
          <span className="idf-tag idf-tag-after" aria-hidden="true">After</span>
          <div
            className="idf-grab"
            title="Drag to move the divider"
            onPointerDown={ grab }
            onPointerMove={ drag }
            onPointerUp={ letGo }
            onPointerCancel={ letGo }
            onClick={ stop }
          >
            <span className="idf-grip" aria-hidden="true"><Icon name="chevron-left" /><Icon name="chevron-right" /></span>
          </div>
        </div>
      </div>
    ) : null,
    measuring && painted ? <canvas key="canvas" ref={ canvasRef } className="idf-canvas" style={ { width: `${(diff.w / bw) * 100}%`, height: `${(diff.h / bh) * 100}%` } } /> : null,
    measuring && diff && diff.box ? (
      <div key="box" className="idf-box-at" style={ { left: `${(diff.box.x / bw) * 100}%`, top: `${(diff.box.y / bh) * 100}%`, width: `${(diff.box.w / bw) * 100}%`, height: `${(diff.box.h / bh) * 100}%` } }>
        <div className="idf-real idf-box" />
      </div>
    ) : null,
  ] : null;

  return (
    <div className="idf" data-theme="tokyo-neon" ref={ root }>
      <input ref={ two } type="file" accept="image/*" multiple hidden onChange={ (e) => { if (e.target.files.length) takeFiles('auto', e.target.files); e.target.value = ''; } } />
      <input ref={ folder } type="file" hidden webkitdirectory="" multiple onChange={ (e) => { openFolder([...e.target.files]); e.target.value = ''; } } />
      <ImageViewer
        className={ !hasPhoto ? 'idf-viewer-empty' : showPictures && !wide ? 'idf-pictures-open' : undefined }
        keepZoom
        rulers={ hasPhoto }
        rulersShown={ rulersShown }
        onRulersShownChange={ (on) => { setRulersShown(on); writeStore('idf-rulers', on); } }
        guides={ guides }
        onGuidesChange={ setGuides }
        images={ images }
        index={ at > -1 ? at : 0 }
        label="Image Diff"
        title="Image Diff"
        subtitle="Two pictures on top of each other. Nothing leaves this browser."
        keys={ KEYS }
        clickZoom="actual"
        onIndexChange={ (i) => { if (at > -1) go(pairs, i); } }
        onClose={ close }
        controls={ hasPhoto ? bar : null } // nothing loaded: no island and no bar of controls, there is nothing to control
        minimapPlacement={ wide ? 'top-right' : 'bottom-right' } // John, 21 Dec 2026: top right on a big window; on a phone "can you make it bottom right"
      >
        { layers }
      </ImageViewer>
    </div>
  );
}
