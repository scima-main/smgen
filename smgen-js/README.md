# SMgen JS

The SMgen study-sheet engine (JSON IR → deterministic PDF) ported to a dependency-free JavaScript bundle.
No server, no reportlab, no network: everything (layout, fit loop, fonts, PDF writer) runs in the browser or Node.

## Files
| file | use |
|---|---|
| `smgen.min.js` | **drop-in `<script>`** → defines `window.SMgen` (also `module.exports` in CommonJS) |
| `smgen.js` | same, unminified (readable) |
| `smgen.esm.js` | ES module: `import * as SMgen from "./smgen.esm.js"` |
| `demo.html` | editor + live preview, uses `smgen.min.js` |
| `src/`, `build/` | source and build (`npm i && npm run build`, needs esbuild + fflate) |

## Use
```html
<div id="sheet" style="height:90vh"></div>
<script src="smgen.min.js"></script>
<script>
  const doc = { smgen: "1.0", requires: ["core", "presets:study"],
    meta: { title: "Cram" }, fit: { targetPages: 1 },
    blocks: [{ type: "heading", text: "Hello" }, { type: "bullets", items: ["a", "b"] }] };

  SMgen.mount("#sheet", doc);                       // render + show in an <iframe>
  const { pdf, report } = SMgen.render(doc);        // pdf: Uint8Array
  SMgen.download(pdf, "sheet.pdf");
</script>
```
`input` may be a document object, JSON/JSONC text, or the bytes of a `.smgen` pack.

## API
`render(input, opts)` → `{pdf, written, pages, report}` (throws `SmgenError` with `.errcode` and `.diagnostics` on schema/lint/asset errors; if the page target can't be met `pdf` is `null` and `written:false` unless `draft:true`) ·
`fit(input, opts)` → fit report with ranked repair `suggestions` ·
`validate` / `lint(input, {profile, coverage})` → `{ok, diagnostics}` (each with JSON-pointer `path` and often a `fix` patch) ·
`fix` (safe autofixes) · `patch(input, ops)` (RFC 6902, `#blockid/...` paths) · `format` · `newDocument(preset)` · `schema()` · `guide(tokens)` · `capabilities()` · `exportDoc(input, "md"|"html"|"ir")` · `pack(doc, assets)` / `unpack(bytes)` · `renderAllVariants` · `coverage` · `hash` · `parse` (lenient JSON) · `registerFont` · browser helpers `mount`, `toBlob`, `toUrl`, `download`.

### Theme sync and render overrides
User-level preferences layered over a document **without touching it** (the authored doc, its `docSha256` and the default output are unchanged when nothing is set).
```js
SMgen.render(doc, { themeSync: true });                          // match the user's SCIMA Learning theme
SMgen.render(doc, { themeSync: { paper: "white" } });            // theme accents on a white page (print-friendly)
SMgen.render(doc, { overrides: { page: { boxPadding: "3mm", gap: "4mm", margins: "8mm" }, fit: { polish: false, fill: false } } });
SMgen.render(doc, SMgen.appearance.toRenderOptions(SMgen.appearance.loadSettings()));   // from persisted settings
```
**`themeSync`** (`true` | `{paper: "theme"|"white", theme, storage}`) maps SCIMA's `bg/text/muted/blue/pink/borderColor` onto the palette (`paper/ink/muted/accent/mark/rule`; `ok/warn/danger` keep SMgen's hues). Every token the linter checks is kept ≥ 4.5:1 against the page, so sync never introduces `W_CONTRAST`. The theme is found in this order: `themeSync.theme` → the live `--bg/--text/--blue` CSS variables on `<html>` (so an active SCIMA theme *schedule* is already resolved) → the host's `resolveScheduledTheme()` over `mf_state` → `mf_state.settings.theme`. Reading `mf_state` only works on the SCIMA origin; elsewhere pass `themeSync.theme`. Mono, ink-saver and dyslexia variants and the `mono-laser`/`ink-saver`/`high-contrast`/`exam-booklet`/`dyslexia` presets are never recoloured. A dark page adds an `I_DARK_PAPER` info diagnostic (ink cost); QR codes get a light tile on dark pages so they still scan.

**`overrides`** — `page.{margins, gutter, gap, boxPadding, columns, boxes}`, `fit.{polish, fill, autoSpan, shuffleWindow}`, `density`. Invalid values are dropped and listed in `report.appearance.overrides.dropped` (never silently clamped). Precedence: explicit per-call options > `overrides` > `themeSync` > the document. Larger padding can push a sheet past its page target, so check `report.fit.ok` / use `draft`. Measured on the 3-page 3-column reference sheet: `fill` ≈ 70% of render time, `polish` ≈ 25%, `columns:"auto"` ≈ 4× — `PERF_PRESETS.fast` (no fill, no polish) renders ≈ 10× faster with the same page count.

`SMgen.appearance` also exposes `scimaPalette`, `readScimaTheme`, `normalizeOverrides`, `defaultSettings/normalizeSettings/loadSettings/saveSettings` (localStorage key `smgen_settings`), and `toRenderOptions`. `demo.html` has a ⚙ Settings panel for all of it. `report.appearance` records what was applied. `npm run test:appearance` runs the checks.

### Layout polish
After the fit loop has chosen density, shrink and fill, a second pass tidies the layout (`fit.polish`, default `true`; `render(doc, { polish: false })` turns it off per call):
0. **Shape** (`fit.autoSpan`, default `true`): text-like blocks (paragraph, bullets, callout, steps, kv, tables, …) with no `layout.span` of your own may be made wider (2…columns-1) when that lets neighbouring blocks tile into a flush rectangle. Any `layout.span` you write is kept.
1. **Shuffle**: blocks may move at most `fit.shuffleWindow` places (default 3; `0` keeps the authored order) within the run between full-width blocks. Page/column breaks, the contents, side regions and the answer key stay put, and a heading travels with the block after it. Candidate orders are placed and scored on *(oversize, pages, unevenness)*, starting from the authored order and accepting only strictly better layouts, so polish can never cost a page.
2. **Snap**: where a block's top sits a little above (at most one gap) a neighbouring column's top, it is pushed down onto that line.
3. **Justify**: remaining slack in each column is spread evenly between blocks (gaps grow at most 2x) so columns end flush with the next wide block or the page's content bottom.
4. **Lock**: blocks only move down, within the slack they already had; every page is verified (no gap shrinks, nothing leaves the page) and restored if not; placements are marked `locked`. A `keep: with-next` group moves as one.

`report.fit.polish` summarises it: `{moved, shaped, snapped, stretched, stretchMm, unevenMm, reverted}`. `node test/polish.mjs` (after `npm run build`) checks the guarantees on 120 random sheets.

Options (same meaning as the Python CLI): `variants: ["teacher","mono","dyslexia","ink-saver","paper:letter"]`, `answers`, `density`, `pages`, `columns` (n | `"auto"`), `fill`, `boxes`, `contents` (`true|"auto"|false`), `keyPage`, `draft`, `polish`, `seed`, `profile`, `failOn`, `lenient`, `noLint`.
Assets for `annotatedFigure`, `canvas` images and `repeat` datasets are passed in memory: `render(doc, { assets: { "img/a.png": uint8array, "data/v.csv": "t,d\n…" } })`, or bundle them in a `.smgen` pack (`SMgen.pack(doc, assets)`).

## Fonts
A subset of DejaVu Sans (4 styles) and DejaVu Sans Mono is embedded (Latin, Greek, Cyrillic, punctuation, super/subscripts, arrows, math operators, common symbols). That is most of the bundle's size. To use another TrueType family:
```js
SMgen.registerFont("Source Sans 3", { regular: u8, bold: u8, italic: u8, boldItalic: u8 });
// then set theme.type.body.family = "Source Sans 3"
```
Only TrueType (`glyf`) fonts are supported; PDFs embed just the glyphs used.

## Fidelity to the Python tool
Checked against the Python implementation on the three bundled examples under 15 option combinations (fill, auto columns, variants, answer policies, contents, key page, page targets): identical page counts, density, fill, applied fit steps. A test sheet with every block type produced the same height and page for every block, and identical validate/lint diagnostics. Rendering is visually near-identical.
Known differences: QR modules are drawn by a different encoder (scans correctly, not byte-identical); where a single unbreakable word must be split, the split point can differ slightly; PDF byte streams differ (different writer). JSON object keys that look like integers are reordered by JavaScript.
Not ported: the CLI, skill installer/`doctor`, filesystem access, SVG figures (as in the Python tool: use PNG/JPEG).
