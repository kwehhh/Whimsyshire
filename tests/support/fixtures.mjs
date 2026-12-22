// The review set the tests open: made here, so the tests need none of the real sets. It is written once into
// tests/.cache/diff-sets/test-set/ and served at /diff-sets/test-set/ (support/server.mjs).
//
// Six pairs, chosen for what they test:
//   1 card    a red 40 × 30 square added at (300, 200): Highlight's numbers and its box are known exactly
//   2 same    nothing changed: "Identical"
//   3 sizes   After 40 px taller: "Different sizes"
//   4 page    an iPhone whole page, 1179 × 28,980 (as tall as the page that froze, over a GPU texture's 16,384):
//             the side panel's previews, the viewer's lighter copy, and the speed check
//   5, 6      small pairs, so the strip has pairs far from the one shown (what is loaded, and when)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { picture } from './png.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CACHE = path.resolve(HERE, '..', '.cache');
export const SETS = path.join(CACHE, 'diff-sets');
export const SET = '/diff-sets/test-set/';

const WHITE = [255, 255, 255];
const BLUE = [40, 90, 220];
const RED = [255, 0, 0];
const GREY = [200, 200, 200];

export const PAGE = { w: 1179, h: 28980 };

export const PAIRS = [
  { key: 'card', title: '1 · Card', note: 'A red square added.' },
  { key: 'same', title: '2 · Identical' },
  { key: 'sizes', title: '3 · Different sizes' },
  { key: 'page', title: '4 · iPhone 393: Whole page' },
  { key: 'five', title: '5 · Small' },
  { key: 'six', title: '6 · Small' },
];

/** What Image Diff must find in each pair. */
export const EXPECT = {
  card: { w: 400, h: 300, changed: 40 * 30, most: 255, box: { x: 300, y: 200, w: 40, h: 30 } },
  same: { w: 400, h: 300, changed: 0 },
  sizes: { before: [400, 300], after: [400, 340], changed: 400 * 40 },
};

const pictures = () => {
  const card = [{ x: 50, y: 50, w: 200, h: 100, color: BLUE }];
  // The page: grey bands every 600 px, like sections; After has one more band, a red one, down at y 20,000.
  const bands = [];
  for (let y = 0; y < PAGE.h; y += 600) bands.push({ x: 40, y: y + 40, w: PAGE.w - 80, h: 400, color: GREY });
  return {
    card: [picture(400, 300, WHITE, card), picture(400, 300, WHITE, [...card, { x: 300, y: 200, w: 40, h: 30, color: RED }])],
    same: [picture(400, 300, WHITE, card), picture(400, 300, WHITE, card)],
    sizes: [picture(400, 300, WHITE, card), picture(400, 340, WHITE, [...card, { x: 0, y: 300, w: 400, h: 40, color: GREY }])],
    page: [picture(PAGE.w, PAGE.h, WHITE, bands), picture(PAGE.w, PAGE.h, WHITE, [...bands, { x: 40, y: 20000, w: PAGE.w - 80, h: 300, color: RED }])],
    five: [picture(320, 240, WHITE, [{ x: 20, y: 20, w: 100, h: 60, color: BLUE }]), picture(320, 240, WHITE, [{ x: 30, y: 20, w: 100, h: 60, color: BLUE }])],
    six: [picture(320, 240, WHITE, [{ x: 20, y: 20, w: 100, h: 60, color: GREY }]), picture(320, 240, WHITE, [{ x: 20, y: 40, w: 100, h: 60, color: GREY }])],
  };
};

/** Writes the set (again only when this file is newer than it). Returns its folder. */
export function makeSet() {
  const dir = path.join(SETS, 'test-set');
  const stamp = path.join(dir, 'set.json');
  if (fs.existsSync(stamp) && fs.statSync(stamp).mtimeMs > fs.statSync(fileURLToPath(import.meta.url)).mtimeMs) return dir;
  fs.rmSync(dir, { recursive: true, force: true });
  for (const sub of ['before', 'after', 'thumbs']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  const made = pictures();
  for (const p of PAIRS) {
    fs.writeFileSync(path.join(dir, 'before', `${p.key}.png`), made[p.key][0]);
    fs.writeFileSync(path.join(dir, 'after', `${p.key}.png`), made[p.key][1]);
    // The strip's small copy: a plain 186 × 138 picture is enough to tell it from the full one.
    fs.writeFileSync(path.join(dir, 'thumbs', `${p.key}.png`), picture(186, 138, GREY, [{ x: 0, y: 0, w: 93, h: 138, color: BLUE }]));
  }
  const set = {
    title: 'Test set · Image Diff',
    pairs: PAIRS.map((p) => ({ key: p.key, title: p.title, ...(p.note ? { note: p.note } : {}), before: `before/${p.key}.png`, after: `after/${p.key}.png`, thumb: `thumbs/${p.key}.png` })),
  };
  fs.writeFileSync(stamp, `${JSON.stringify(set, null, 2)}\n`);
  return dir;
}
