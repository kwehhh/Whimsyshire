# Image Diff tests

Image Diff's tests (22 Dec 2026). They build the app from this checkout, make their own review set, and open it in real
browsers. They have their own `package.json`, so the app's install and its Node 16 deploy are untouched.

## Run them

Node 18 or newer (the app itself builds on Node 16; the tests build it on whatever runs them, the same bytes):

```sh
nvm use 22
npm test            # from the repo root: installs the tests' one package, then unit + desktop + iPhone
npm run test:perf   # the speed check: a real Chrome window, placed off screen (needs Google Chrome)
```

Or from `tests/`: `npm ci` once, then `npm test`, `npm run test:perf`, `npx playwright test -g "Highlight"`.
`SKIP_BUILD=1` keeps the last build; `IDF_TEST_PORT` moves the tests' server (default 4297).
The browsers are Playwright's: `npx playwright install chromium webkit` if they are missing.

## What they cover

- **unit** (`unit/diff.spec.mjs`): `apps/image-diff/diff.js` in a real page. Pairs from files and sheet folders, the
  comparison (counts, strength, box, different sizes, see-through), Highlight and Difference painting, Auto brighten.
- **desktop** and **iphone** (`e2e/`, Chrome at 1440 × 820 and WebKit as an iPhone 15):
  - `open`: a set opens; the strip draws the set's small copies; only the pair shown and its neighbour load in full;
    `]` `[` and the strip move through pairs; a missing set says so.
  - `compare`: Slide (the divider by slider and by handle), Fade, Highlight (exact count and box), Difference
    (exact pixels), identical pairs, different sizes.
  - `huge`: an iPhone whole page, 1179 × 28,980. The side panel's previews sit in a layer of their own (the divider
    freeze, 22 Dec 2026); outside the viewer, no huge picture is shown 8× smaller without one; the viewer's lighter
    copy at Fit and its own picture zoomed in.
  - `viewer`: click zoom (real size, or double for a small picture), + and Fit, the minimap, Close.
- **perf** (`perf/divider.spec.mjs`): the divider dragged on the huge page at 50%: no frame over 50 ms. Its
  calibration test takes the fix away and expects the freezes back (13 of 58–74 ms when written), so a pass means
  the check can see them.

Every test fails on an error on the page. The lighter-copy and minimap tests run only with a viewer that has them
(@nurvus/ui 0.1.0-alpha.117 and later) and say so when skipped.

## The test review set

`support/fixtures.mjs` writes it to `tests/.cache/diff-sets/test-set/` (six pairs: a red square added, identical,
different sizes, the huge page, two small ones), with nothing from the real sets. `support/png.mjs` draws the PNGs.
