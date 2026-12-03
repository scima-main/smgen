// guide.js — budget-sized authoring manual for an LLM + `new` skeletons.
import { FIELDS, REQUIRED, PURPOSE, CAPS, LEVELS, CONTAINERS } from "./spec.js";
import { PRESETS } from "./theme.js";
import { isObj } from "./util.js";

function pj(v) {
  if (Array.isArray(v)) return "[" + v.map(pj).join(", ") + "]";
  if (isObj(v)) return "{" + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ": " + pj(x)).join(", ") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
function fdesc(d) {
  const k = d[0];
  if (k === "enum") return d[1].join("|"); if (k === "list") return "[" + fdesc(d[1]) + "]"; if (k === "obj") return "{" + Object.keys(d[1]).slice(0, 6).join(",") + "}";
  if (k === "oneof") return d[1][0][0] !== "str" ? fdesc(d[1][0]) : "str";
  if (k === "int" && d[1] !== null) return "int " + d[1] + "-" + d[2];
  return { str: "str", num: "num", bool: "bool", len: "len", any: "any", null: "null", int: "int", block: "block" }[k];
}
export function catalog(level) {
  const lines = [];
  for (const c of LEVELS[level]) {
    lines.push("### capability `" + c + "`");
    for (const t of CAPS[c]) {
      const f = FIELDS[t], req = new Set(REQUIRED[t] || []);
      let fs = Object.entries(f).map(([k, v]) => (req.has(k) ? k + "*" : k) + (v[0] === "enum" ? ":" + fdesc(v) : "")).join(", ");
      if (CONTAINERS.has(t)) fs += (fs ? ", " : "") + "children*:[block]";
      lines.push("- `" + t + "` — " + (PURPOSE[t] || "") + ". fields: " + (fs || "(none)"));
    }
  }
  return lines.join("\n");
}
const EX = {
  minimal: ["Minimal 1-page cram sheet", { smgen: "1.0", requires: ["core", "presets:study"], meta: { title: "Topic — Cram" }, theme: { preset: "cram" }, page: { size: "a4", margins: "10mm", columns: 3, gutter: "4mm" }, fit: { targetPages: 1, onOverflow: "shrink" }, answers: { policy: "key" },
    blocks: [{ id: "sum", type: "summaryBox", layout: { span: "full", priority: 1 }, items: ["Key fact **one**", "Key fact two"] }, { type: "terms", layout: { priority: 2 }, items: [{ term: "Term", def: "Meaning" }] }, { type: "callout", tone: "trap", text: "Common mistake." }] }],
  timeline: ["Timeline (ordinal) spanning 2 columns", { id: "tl", type: "timeline", orient: "h", scale: "ordinal", layout: { span: 2, priority: 1 }, events: [{ at: "1", label: "Step A", text: "detail" }, { at: "2", label: "Step B" }] }],
  "timeline-years": ["Dated timeline, linear scale, with era band", { type: "timeline", scale: "linear", layout: { span: "full" }, bands: [{ from: 1914, to: 1918, label: "WWI" }], events: [{ at: 1914, label: "Outbreak" }, { at: 1918, label: "Armistice" }] }],
  qa: ["Questions with answers (shown per --answers policy)", { type: "qa", items: [{ q: "What is X?", a: "Y", marks: 2 }], answerSpace: null }],
  cloze: ["Cloze + word bank", { type: "cloze", text: "The {{c1::mitochondrion}} makes {{c2::ATP}}.", wordBank: true }],
  compare: ["Comparison matrix (check/cross tokens)", { type: "comparison", cols: ["A", "B"], rows: [{ feature: "Needs O₂", values: ["check", "cross"] }], verdict: ["", "Use for …"] }],
  chart: ["Chart from inline data (printSafe = hatch patterns)", { type: "chart", kind: "bar", title: "Yield", data: { labels: ["A", "B"], series: [{ name: "ATP", values: [2, 30] }] }, printSafe: true }],
  graph: ["Flowchart (layered auto-layout)", { type: "graph", layout: "layered", rankdir: "TB", nodes: [{ id: "a", label: "Start" }, { id: "d", label: "Ok?", shape: "decision" }, { id: "b", label: "Done" }], edges: [{ from: "a", to: "d" }, { from: "d", to: "b", label: "yes" }] }],
  repeat: ["Data-driven vocab sheet (CSV in a .smgen pack)", { type: "repeat", over: "data/vocab.csv", into: "items", sort: "term", limit: 200, template: { type: "terms", layout: "two-col", items: [{ term: "{{row.term}}", def: "{{row.def}}" }] } }],
  use: ["Macro: defs.components + use", { defs: { components: { fact: { params: { t: "", d: "" }, template: { type: "callout", tone: "tip", title: "{{p.t}}", text: "{{p.d}}" } } } }, block: { type: "use", ref: "fact", params: { t: "Tip", d: "Do X" } } }],
  spider: ["Spider diagram straight from nested JSON (keys = nodes, lists = leaves); `mode`: sides|radial", { type: "spider", layout: { span: "full", mode: "sides" }, data: { Energy: { Kinetic: ["½mv²"], Potential: { Gravitational: ["mgh"], Elastic: ["½kx²"] } } } }],
  "eq-links": ["Equation links: formulas get numbers when referenced; @eq(id) / \\eqref{id} are clickable; `uses` lists sources", [{ id: "f1", type: "formula", math: "v = u + at" }, { id: "f2", type: "formula", math: "s = ut + \\tfrac{1}{2}at^{2}" }, { type: "formula", math: "v^{2} = u^{2} + 2as", uses: ["f1", "f2"] }, { type: "paragraph", text: "Eliminate $t$ between @eq(f1) and @eq(f2)." }]],
  contents: ["Contents page: auto for longer material (3+ pages); checklist boxes + clickable page numbers", { page: { contents: "auto" } }],
  proscons: ["Pros/cons and matching", [{ type: "proscons", pros: ["Fast"], cons: ["Rough"], verdict: "Use when short on time." }, { type: "matching", pairs: [{ left: "Joule", right: "energy" }, { left: "Watt", right: "power" }] }]],
  variants: ["Teacher-only block via `when`", { type: "callout", tone: "exam", text: "Marking note", when: { "==": [{ var: "variant.audience" }, "teacher"] } }],
};
const MISTAKES = "- Do NOT output PDF/HTML/LaTeX/coordinates. Output the JSON IR only. LaTeX only inside `formula.math`, `formulaCard.math`, `$…$`.\n- Unknown keys fail (`E_UNKNOWN_KEY`); extensions must be `x-` prefixed. Fields are FLAT on the block (no `props`).\n- Colours are tokens (`accent`, `accent.soft`, `ok`, `warn`, `danger`, `ink`, `muted`, `paper`, `mark`), never hex.\n- Lengths need units (`\"12mm\"`, `\"1.2em\"`, `\"40%\"`, `\"1fr\"`); bare numbers mean mm. Type size: `\"+1\"`, `\"-1\"`, `\"9pt\"`.\n- `layout.span` is a column count or `\"full\"`; never more than `page.columns`.\n- `priority` 1 = must keep … 5 = first to shrink/drop. Give 2–4 blocks priority 5 so the fit loop has room to work.\n- Comparison `values` length must equal `cols`; cloze ids `{{cN::…}}` must not repeat with different answers.\n- `@ref(id)` / `@page(id)` need an existing block id. Give ids to anything you cross-reference.\n- Answers are DATA (`a`, `solution`, `back`); never write 'Answer:' into stems. Presentation is `answers.policy`/`--variant`.";
const LOOP = "1. `SMgen.validate(doc)`  → fix schema errors via patch.\n2. `SMgen.lint(doc)`      → every diagnostic has a JSON Pointer `path` and often a candidate `fix` patch.\n3. `SMgen.fit(doc)`       → fit report: what the tool did (density/shrink/drop) and ranked `suggestions` (patches + estSavingMm).\n4. Reply with `{\"ops\":[...]}` (RFC 6902; `#blockid/layout/span` addressing allowed) → `SMgen.patch(doc, ops)` (atomic, fail-closed).\n5. `SMgen.render(doc, {pages: 1})` → `{pdf, report}`.";

export function guide(tokens = 4000, level = "all") {
  const lv = { core: "L0", study: "L1", all: "L3" }[level] || "L3", est = (s) => Math.trunc(s.length / 4), secs = [];
  secs.push(["contract", "# SMgen authoring guide\nYou emit a **semantic JSON document** (IR). The tool owns typography, measurement, pagination and drawing. You choose *what* (block types), *emphasis* (tone, priority) and *budget* (`fit.targetPages`, density). You never choose fonts metrics, page breaks or coordinates.\nTwo phases: (A) outline only — sections, presets, `fit`, theme; (B) fill blocks."]);
  secs.push(["skeleton", "## Document skeleton\n```json\n" + pj(EX.minimal[1]) + "\n```\nTop-level keys: smgen, requires, meta, theme, page, fit, answers, variants, defs, blocks. Every block: `{id?, type, …fields, style?, layout?, when?}`. Shorthands: a string block = paragraph; `{\"bullets\": [\"a\",\"b\"]}` = bullets with items."]);
  secs.push(["units", "## Units, tokens, layout\n- Spacing: `page.gap` (between blocks, default 1.5× the theme unit; scaled down by the density ladder), `page.gutter` (between columns, default 5mm), `page.boxPadding` (inside framed blocks, default 0.75× the unit); `theme.space.unit` scales everything inside blocks.\n- Lengths: `\"12mm\"`, `\"1.2em\"`, `\"40%\"`, `\"1fr\"`; bare number = mm.\n- Theme presets: " + Object.keys(PRESETS).sort().join(", ") + ".\n- `layout`: `span` (n | \"full\"), `region` (banner|main|side), `keep` (together|with-next), `break` (avoid|before|after), `priority` 1–5, `fit` (shrink|continue|clip|error), `minHeight`.\n- Links: `@ref(id)`, `@page(id)`, `@eq(id)`, `\\\\eqref{id}` and `[[terms]]` become clickable PDF jumps; questions link to the answer key and back (`answers.keyPage:\"own\"` puts the key on its own page). `page.contents: true|\"auto\"` adds a title checklist.\n- Fill/columns: `fit.fill:true` scales content up to fill the page; `columns:\"auto\"` chooses the column count. Headings are sized relative to body text (`heading.size`: \"+1\"|\"1.4em\"|\"14pt\").\n- Frames: every block without its own border gets a thin frame (`page.boxes`: true|false, per-block `layout.box`).\n- Placement is deterministic masonry: each block goes to the column span with the lowest top that fits."]);
  secs.push(["inline", "## Inline text (SMgen-markdown)\n`**b** *i* ~~s~~ ==highlight==`, `` `code` ``, `$E=mc^2$` (LaTeX subset), `~sub~ ^sup^`, `[[key term]]` (→ glossary/index), `{{c1::cloze}}`, `@ref(id)`, `@page(id)`, `[text](https://…)`, `[^1]`, `[S1]` (source citation), `{.warn}text{/.}`, `\\\\` escape."]);
  secs.push(["fit", "## Fit & answers\n- `fit`: `{targetPages, onOverflow: shrink|drop|continue|error, densityLadder, minFont, polish, shuffleWindow, autoSpan}`. Algorithm: measure → density ladder → shrink lowest-priority blocks → (drop priority-5 if `drop`) → fail with a report. Last, `polish` (default true) tidies the layout that fits: blocks may move up to `shuffleWindow` places (default 3, 0 = keep your order; never across full-width blocks or breaks) to even out column bottoms, text-like blocks with no `layout.span` may be made wider (`autoSpan`, default true; a `layout.span` you write is always kept) so groups of blocks tile a neat rectangle, near-miss tops are snapped level, spare space is spread between blocks, and the result is locked. It never changes the page count.\n- `answers.policy`: inline | key | hidden | margin | rotate180. Teacher copy: variant `teacher`. `when` uses a JSON-Logic subset: `{\"==\":[{\"var\":\"variant.audience\"},\"teacher\"]}`."]);
  secs.push(["loop", "## Repair loop\n" + LOOP]); secs.push(["mistakes", "## Common mistakes\n" + MISTAKES]); secs.push(["catalog", "## Block catalog (`*` = required)\n" + catalog(lv)]);
  for (const key of ["timeline", "qa", "cloze", "compare", "chart", "graph", "spider", "eq-links", "contents", "proscons", "repeat", "use", "variants", "timeline-years"]) { const [title, ex] = EX[key]; secs.push(["ex-" + key, "### Example — " + title + "\n```json\n" + pj(ex) + "\n```"]); }
  const out = [], dropped = []; let used = 0;
  for (const [name, s] of secs) { const c = est(s); if (used + c <= tokens || name === "contract") { out.push(s); used += c; } else dropped.push(name); }
  let txt = out.join("\n\n"); if (dropped.length) txt += "\n\n<!-- omitted for token budget: " + dropped.join(", ") + " (raise tokens) -->";
  return [txt, { tokens: used, budget: tokens, omitted: dropped }];
}
export function skeleton(preset) {
  const base = { smgen: "1.0", requires: ["core", "presets:study"], meta: { title: "Untitled study sheet", subject: "", created: "2026-11-27T00:00:00Z" }, theme: { preset: "cram" },
    page: { size: "a4", margins: "10mm", columns: 3, gutter: "4mm", header: { left: "{{meta.title}}", right: "{{meta.subject}}" }, footer: { center: "p. {{page}} / {{pages}}" } },
    fit: { targetPages: 1, onOverflow: "shrink", densityLadder: ["comfortable", "compact", "dense"], minFont: "6.5pt" }, answers: { policy: "key" }, variants: { audience: ["student", "teacher"], color: ["color", "mono"] }, blocks: [] };
  const B = base.blocks;
  if (preset === "cram-1page") B.push({ id: "obj", type: "objectives", layout: { span: "full", priority: 2 }, items: ["Replace with learning goal"] }, { id: "sum", type: "summaryBox", layout: { span: "full", priority: 1 }, items: ["Must-know fact"] }, { id: "terms", type: "terms", layout: { priority: 3 }, items: [{ term: "Term", def: "Definition" }] }, { id: "trap", type: "callout", tone: "trap", layout: { priority: 4 }, title: "Exam trap", text: "Common mistake." }, { id: "qa", type: "qa", layout: { priority: 4 }, items: [{ q: "Question?", a: "Answer" }] }, { id: "gl", type: "glossary", layout: { span: "full", priority: 5 }, cols: 3 });
  else if (preset === "exam-booklet") { base.theme = { preset: "exam-booklet" }; base.page.columns = 1; base.fit = { targetPages: null, onOverflow: "continue" }; base.answers = { policy: "hidden" }; B.push({ type: "heading", level: 1, text: "Exam paper" }, { type: "practice", problems: [{ stem: "Problem?", marks: 3, solution: "Solution" }] }); }
  else if (preset === "flashcards") { base.theme = { preset: "clean" }; base.page.columns = 1; base.fit = { targetPages: null, onOverflow: "continue" }; B.push({ type: "flashcards", cols: 3, reveal: "split", cards: [{ front: "Front", back: "Back" }] }); }
  else if (preset === "notebook") { base.theme = { preset: "notebook" }; base.page.columns = 2; B.push({ type: "heading", level: 1, text: "Notes" }, { type: "paragraph", text: "…" }); }
  else throw new Error("unknown preset '" + preset + "' (cram-1page, exam-booklet, flashcards, notebook)");
  return base;
}
