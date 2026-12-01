# SMgen — study-sheet generator CLI

Implements the SMgen spec (v0.1 draft): an LLM emits a **semantic JSON IR** (`.smgen.json` / `.smgen` pack); the tool validates, lints,
measures, fits and renders it to a deterministic PDF. The LLM never emits PDF/HTML/LaTeX/coordinates.

```
pip install -r requirements.txt        # reportlab + Pillow  (poppler's pdftoppm is used for `preview`)
python smgen.py new --preset cram-1page -o sheet.smgen.json
python smgen.py guide --tokens 4000      # paste into the authoring agent's prompt
python smgen.py render sheet.smgen.json -o out.pdf --pages 1 --report r.json
```
(`pip install -e .` gives a `smgen` entry point.)

## The agent loop
```
smgen validate doc --json      # schema (exit 2)         every diagnostic = JSON Pointer + candidate patch
smgen lint     doc --json      # semantic (exit 3/5)
smgen fit      doc --json      # measure only (exit 4)   -> applied[] log + ranked patch suggestions
smgen patch    doc --ops ops.json        # RFC6902 (+ "#blockid/path" addressing), atomic, fail-closed
smgen render   doc -o out.pdf --pages 1 --variant teacher --answers inline --report r.json
smgen preview  doc --contact-sheet       # PNGs for a vision-model critique pass
```
Exit codes: 0 ok · 1 usage · 2 schema · 3 lint · 4 fit · 5 asset/security · 6 backend · 7 resource/timeout.

## Commands
schema · guide · capabilities · new · validate (`--partial` JSONL) · lint (`--fix`, `--coverage`) · fix · fit · render (`--variant`,
`--answers`, `--density`, `--pages`, `--report`, `--all-variants`, `--draft`, `--watch`) · preview · patch · fmt · diff (`--visual`) ·
pack · unpack · assets add|list|prune · fonts · theme list|show|derive · explain · macro expand · export (ir|md|html|png|svg) ·
batch (`--jobs N`) · hash · coverage · migrate.  Global: `--json --quiet --profile --seed --jobs --timeout --sandbox --fail-on --font-dir`.

## What's implemented
* **All L0–L3 block types** in the spec's catalog (prose, lists, containers, 26 study presets, chart/graph/tree/mindmap, canvas+shapes,
  `repeat`/`use` macros), SMgen-markdown inline grammar, LaTeX-subset math (rendered as typeset text, not 2-D fractions).
* **Frames**: every block without its own border gets a thin frame (`page.boxes`, per-block `layout.box`, CLI `--no-boxes`); padding is reserved in layout so frames never touch content.
* **Fill** (`fit.fill: true` / `--fill`, cap `fit.maxScale`, default 1.8): after a successful fit, type and spacing are scaled up by binary search until the
  page(s) are full. Blocks that would break a word at the grown size are capped individually, then inter-block gaps stretch (≤2.5x). Skipped if the fit loop had to shrink/drop.
* **Fixed columns** (`--columns N|auto`, or `page.columns: "auto"` + `fit.columnOptions`): re-flow everything into N columns (spans are remapped proportionally,
  e.g. span 2 of 3 → span 1 of 2) and scale to fit; `auto` tries each option and keeps the best (fits → fewest pages → largest type → fullest page; see `columnsTried`).
* **Relative headings**: heading size = body size × theme ratio (`theme.type.headings: {h1,h2,h3,h4}`, default type-scale powers), boosted for wide spans
  (`headingSpanBoost`, default 0.10/column), overridable per heading with `size` (`"+1"`, `"-1"`, `"1.4em"`, `"14pt"`), and shrunk so no word ever breaks.
* **Internal links** (PDF `/Dest` jumps): `@ref(id)`, `@page(id)`, `@eq(id)` and `\\eqref{id}` are clickable. Formulas that are numbered *or referenced* get an equation number;
  `formula.uses: ["f1","f2"]` prints "using (1), (2)" with links, so substituted equations can be followed like in a paper. `[[terms]]` jump to the glossary; index page numbers jump to the block.
  Questions link to the answer key and each key label links back to its question. Links to blocks that get dropped by the fit loop are stripped automatically (`report.links.stripped`).
* **Contents page**: `page.contents: true | "auto" | {checklist, depth, minPages, title, ownPage, cols}` (or `--contents on|off|auto`). A title checklist with dot leaders and clickable page numbers
  on its own page; `auto` adds it only for longer material (≥ 3 pages and ≥ 3 headings). Every other page gets a "↑ contents" link in the footer, and the PDF outline panel is opened by default.
* **Spider diagrams from nested JSON**: `{"type":"spider","data":{"Energy":{"Kinetic":["½mv²"],"Potential":{"Gravitational":["mgh"]}}}}` (or an explicit `root` tree). `layout.mode`: `sides`
  (two-sided, overlap-free, colour-coded branches; falls back to an indented outline if the block is too narrow, so give it `span: "full"`) or `radial`. `mindmap` and `tree` accept `data` too.
* **More study formats**: `proscons` and `matching` (auto-shuffled with a deterministic seed; answers go to the key).
* **Answers & "spoilers"**: PDFs have no portable click-to-hide (that needs JavaScript or layers, which only some viewers honour), so SMgen uses what works everywhere: the answer key with
  two-way links, `answers.keyPage: "own"` / `--key-page` (key on its own final page), `rotate180`, and `hidden`. For genuine click-to-reveal use `export --format html` (answers become
  `<details>` spoilers) or `--format md` (`||spoiler||` syntax).
* **Spacing**: list gaps and marker indents are theme knobs: `theme.space.list` (default 0.75 units between items) and `theme.space.indent` (default 2.2 units marker column).
* **Ink saver** (`--ink-saver`, `--variant ink-saver`, or `"theme":{"preset":"ink-saver"}`): grayscale, tinted fills become paper, large solid fills (chips, bars, nodes, wedges) become outlines,
  highlight becomes underline, tones/series/branches are told apart by hatch patterns and dash styles instead of colour. About 25–30 % less toner on text-heavy pages (rasterised darkness).
* **LLM skill file**: `SKILL.md` is a ~2k-token dense manual for authoring agents (loop, design rules, text grammar, block catalog, fix table). `smgen skill -o SKILL.md` regenerates it;
  the catalog is generated from the schema and a test fails if the file goes stale.
* **String shorthand** (token-cheap authoring): `terms` `"term | def"`, `qa` `"q | a"`, `flashcards` `"front | back | hint"`, `kv` `"k | v"`, `timeline` `"at | label | text"`,
  `comparison` rows `["feature","v1","v2"]`. Expanded before validation (and by `fmt`); the exported JSON Schema allows it too.
* **Layout**: columns + `span`/`region`/`keep`/`break`/`priority`/`fit`; deterministic masonry placement (each block takes the column span with the lowest feasible top).
* **Fit algorithm**: measure → density ladder → shrink lowest-priority blocks (floored by `minFont`) → drop priority-5 (if `onOverflow:"drop"`) → fail with report. Every step is logged in `applied[]`.
* **Variants / answers**: student/teacher, color/mono, a4/letter, dyslexia; policies inline|key|hidden|margin|rotate180; JSON-Logic-subset `when`.
* **Determinism**: same doc + tool + fonts ⇒ byte-identical PDF (verified in tests); packs are zipped with fixed timestamps and sorted members.
* **Security**: no network at render, zip-slip/bomb caps, path-traversal rejection, SVG not rendered, expressions are total.

## Deviations / honest limitations
* **One backend** (`native`, reportlab). `--backend typst|chromium` exit 6; no Typst export. The measure/paginate contract lives in `engine.py` if you add one.
* **Name collisions in the spec** are resolved: `layout` (graph/tree/terms algorithm vs block hints) and `style` (numbered style vs style object).
  A string value is shorthand: `"layout":"radial"` ≡ `"layout":{"mode":"radial"}`; `"style":"roman"` ≡ `"style":{"kind":"roman"}`. `fmt` restores the short form.
* Suggestion patches use flat fields (`/blocks/3/cols`), not `/props/cols`. `repeat` gained `into` (expand one block's `items` per row).
* Blocks are atomic (no splitting across pages); a block taller than a page is shrunk/clipped per `layout.fit`. Fixed fonts: whatever `Source Sans 3`-style
  family is installed, else DejaVu/Liberation (see `smgen fonts`). `--tagged/--pdfa` accepted but ignored (warning). Annotated figures take PNG/JPG only.
* Ink budget is an estimate from filled area; `W_CONTRAST`/`W_FONT_SMALL`/etc. cover the lint list but not every item of §8 (e.g. no baseline-grid checks).
* Timestamps in PDFs are fixed (reportlab `invariant`), so `--source-date-epoch` is accepted but has no effect.

Tests: `python -m unittest discover -s tests`.
