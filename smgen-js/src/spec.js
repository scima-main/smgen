// spec.js — single source of truth for block types: validation, JSON Schema, normalization, canonical order.
import { LEN_RE, isLen, LIMITS, SMGEN_VERSION } from "./core.js";
import { isObj, isStr, isNum, isInt, has, deepcopy, getCloseMatches, pyStr } from "./util.js";

const STR = ["str"], NUM = ["num"], BOOL = ["bool"], LEN = ["len"], ANY = ["any"], NULL = ["null"], INT = ["int", null, null], BLK = ["block"];
const INTR = (lo, hi) => ["int", lo, hi], E = (...v) => ["enum", v], L = (i) => ["list", i], O = (fields, req = [], open = false) => ["obj", fields, req, open], OO = (...s) => ["oneof", s];

const INODE = O({ t: E("text", "term", "math", "code", "br"), s: STR, marks: L(E("b", "i", "s", "mark", "sub", "sup", "u")), token: STR }, ["t"]);
const TXT = OO(STR, L(INODE));
const TONES = ["tip", "warn", "trap", "remember", "exam", "definition"];
function nestedItems(depth) { return depth === 0 ? OO(TXT, O({ text: TXT })) : OO(TXT, O({ text: TXT, children: L(nestedItems(depth - 1)) })); }

const STYLE = O({ fill: STR, stroke: STR, strokeWidth: LEN, dash: STR, radius: NUM, opacity: NUM, rotate: NUM, pad: NUM, tone: STR, layer: E("behind", "front"), size: STR, align: E("left", "right", "center", "justify"), color: STR, weight: E("normal", "bold"), kind: STR });
const LAYOUT = O({ span: OO(INTR(1, 12), E("full")), region: STR, keep: E("together", "with-next"), break: E("avoid", "before", "after"), priority: INTR(1, 5), fit: E("shrink", "continue", "clip", "error"), minHeight: LEN, align: E("stretch", "start", "center", "end"), mode: STR, box: BOOL });
export const COMMON = { id: STR, type: STR, style: STYLE, layout: LAYOUT, when: ANY };
const SHAPE = O({ type: E("rect", "roundRect", "ellipse", "line", "arrow", "polyline", "polygon", "path", "brace", "bracket", "banner", "ribbon", "badge", "stamp", "watermark", "highlighter", "connector", "icon", "image", "svg", "text"),
  id: STR, x: LEN, y: LEN, w: LEN, h: LEN, x2: LEN, y2: LEN, cx: LEN, cy: LEN, r: LEN, points: L(L(NUM)), d: STR, text: TXT, from: STR, to: STR, route: E("straight", "orthogonal", "curve"), heads: E("none", "end", "both"), name: STR, asset: STR, style: STYLE, size: STR }, ["type"]);
function tnode(depth) { const f = { label: TXT, text: TXT }; if (depth > 0) f.children = L(tnode(depth - 1)); return O(f, ["label"]); }
const AX = O({ label: STR, min: NUM, max: NUM });

export const FIELDS = {
  heading: { text: TXT, level: INTR(1, 4), number: OO(STR, BOOL), eyebrow: STR, rule: BOOL, size: STR },
  paragraph: { text: TXT, size: STR, leading: NUM, align: E("left", "right", "center", "justify"), indent: LEN },
  quote: { text: TXT, attribution: STR, tone: STR },
  code: { text: STR, lang: STR, lineNumbers: BOOL, highlightLines: L(INT) },
  formula: { math: STR, numbered: BOOL, uses: L(STR), note: TXT, where: L(O({ sym: STR, meaning: STR, unit: STR }, ["sym"])), units: STR },
  callout: { tone: E(...TONES), title: STR, icon: STR, text: TXT },
  caption: { text: TXT }, footnote: { text: TXT }, divider: {}, spacer: { height: LEN },
  bullets: { items: L(nestedItems(2)), marker: E("dot", "dash", "check", "arrow", "icon", "none"), dense: BOOL, icon: STR },
  numbered: { items: L(nestedItems(2)), start: INT, resume: BOOL, dense: BOOL },
  checklist: { items: L(OO(TXT, O({ text: TXT, checked: BOOL }))), checked: BOOL, answerSpace: OO(STR, NULL) },
  steps: { items: L(OO(TXT, O({ title: TXT, text: TXT }))), orient: E("v", "h"), arrows: BOOL },
  terms: { items: L(O({ term: TXT, def: TXT, unit: STR, example: TXT }, ["term", "def"])) },
  kv: { items: L(O({ k: TXT, v: TXT }, ["k", "v"])), data: ANY, cols: INTR(1, 4) },
  outline: { items: L(nestedItems(2)) },
  timeline: { events: L(O({ at: OO(STR, NUM), label: TXT, text: TXT, lane: STR, tone: STR }, ["at", "label"])), orient: E("h", "v"), scale: E("linear", "log", "ordinal"), bands: L(O({ from: OO(STR, NUM), to: OO(STR, NUM), label: STR, tone: STR })), lanes: L(STR), tickFormat: STR },
  flashcards: { cards: L(O({ front: TXT, back: TXT, hint: TXT }, ["front", "back"])), cols: INTR(1, 8), reveal: E("front", "both", "split") },
  qa: { items: L(O({ q: TXT, a: TXT, marks: INT, difficulty: OO(INT, STR) }, ["q"])), answerSpace: OO(STR, NULL) },
  cloze: { text: TXT, blankWidth: LEN, numbered: BOOL, wordBank: BOOL, answerSpace: OO(STR, NULL) },
  practice: { problems: L(O({ stem: TXT, parts: L(O({ label: STR, text: TXT, marks: INT, solution: TXT }, ["text"])), marks: INT, solution: TXT, rubric: TXT }, ["stem"])), showSolution: BOOL },
  workedExample: { title: STR, given: TXT, find: TXT, steps: L(O({ do: TXT, why: TXT, math: STR }, ["do"])), check: TXT },
  comparison: { cols: L(STR), rows: L(O({ feature: TXT, values: L(TXT) }, ["feature", "values"])), marks: E("check", "cross", "text"), highlight: OO(INT, STR), verdict: L(TXT) },
  cheatTable: { columns: L(O({ key: STR, label: TXT, role: E("key", "value", "unit", "note"), align: E("left", "right", "center"), width: LEN }, ["key"])), rows: L(ANY), zebra: BOOL, units: ANY, repeatHeader: BOOL },
  formulaCard: { title: STR, math: STR, vars: L(O({ sym: STR, meaning: STR, unit: STR }, ["sym"])), useWhen: TXT, pitfall: TXT, example: TXT },
  mnemonic: { title: STR, letters: L(O({ char: STR, expands: STR }, ["char"])), phrase: TXT, visual: STR },
  tileGrid: { tiles: L(O({ symbol: STR, number: OO(INT, STR), label: STR, sub: STR, tone: STR }, ["symbol"])), cols: INTR(1, 12), aspect: NUM },
  cycle: { title: STR, nodes: L(O({ label: TXT, text: TXT }, ["label"])), startAngle: NUM, arrows: E("loop", "oneway") },
  ladder: { rungs: L(O({ label: TXT, text: TXT }, ["label"])), direction: E("up", "down") },
  venn: { sets: L(O({ label: STR, items: L(STR) }, ["label"])), intersections: L(O({ of: L(OO(INT, STR)), items: L(STR) }, ["of"])) },
  quadrant: { axes: O({ x: L(STR), y: L(STR) }), items: L(O({ label: STR, q: INTR(1, 4), xy: L(NUM) }, ["label"])) },
  glossary: { cols: INTR(1, 5), sortBy: E("alpha", "order"), includeUnused: BOOL },
  index: { cols: INTR(1, 5), sortBy: E("alpha", "order") },
  objectives: { items: L(OO(STR, O({ text: TXT, bloom: STR, done: BOOL }, ["text"]))) },
  summaryBox: { title: STR, items: L(TXT), text: TXT, maxItems: INT },
  tracker: { rows: L(STR), passes: L(STR), dateCells: BOOL },
  selfCheck: { items: L(STR), scale: INTR(3, 5), legend: BOOL },
  answerKey: { from: OO(E("auto"), L(STR)), placement: E("last-page", "inline", "after-section"), rotate180: BOOL, cols: INTR(1, 5) },
  annotatedFigure: { asset: STR, pins: L(O({ n: INT, xy: L(NUM), label: STR }, ["n", "xy"])), legend: BOOL, height: LEN },
  qr: { url: STR, label: STR, size: LEN },
  toc: { depth: INTR(1, 4), scope: STR, checklist: BOOL, title: STR, cols: INTR(1, 4) }, miniToc: { depth: INTR(1, 4), scope: STR },
  chart: { kind: E("bar", "line", "sparkline", "box", "pie", "stacked"), title: STR, data: ANY, dataRef: STR, axes: O({ x: AX, y: AX }), series: ANY, annotate: L(O({ at: OO(STR, NUM), text: STR })), printSafe: BOOL, height: LEN },
  graph: { nodes: L(O({ id: STR, label: TXT, shape: E("box", "round", "decision", "ellipse", "note"), tone: STR }, ["id"])), edges: L(O({ from: STR, to: STR, label: STR, kind: E("solid", "dashed", "dotted") }, ["from", "to"])), rankdir: E("TB", "LR"), seed: INT, height: LEN },
  tree: { root: tnode(5), data: ANY, title: STR, maxDepth: INT, edgeStyle: E("straight", "curve", "orthogonal") },
  mindmap: { root: tnode(5), data: ANY, title: STR, maxDepth: INT, edgeStyle: E("straight", "curve", "orthogonal") },
  spider: { root: tnode(5), data: ANY, title: STR, maxDepth: INT, edgeStyle: E("straight", "curve", "orthogonal") },
  proscons: { title: STR, pros: L(TXT), cons: L(TXT), prosLabel: STR, consLabel: STR, verdict: TXT },
  matching: { title: STR, pairs: L(O({ left: TXT, right: TXT }, ["left", "right"])), shuffle: BOOL },
  repeat: { over: STR, as: STR, template: ANY, filter: ANY, sort: STR, limit: INT, into: STR },
  use: { ref: STR, params: ANY },
  canvas: { width: LEN, height: LEN, units: E("mm", "norm"), shapes: L(SHAPE) },
  section: { title: TXT, eyebrow: STR, level: INTR(1, 4) },
  card: { title: TXT, tone: STR },
  row: { tracks: L(STR), gap: LEN }, grid: { tracks: L(STR), gap: LEN },
  columns: { n: INTR(1, 6), gap: LEN },
  stack: { gap: LEN }, frame: { aspect: NUM }, pageBreak: {},
};
export const ALGO = { terms: ["stacked", "two-col", "inline"], graph: ["layered", "radial", "grid", "force"], tree: ["indented", "sides", "balloon", "radial"], mindmap: ["sides", "indented", "balloon", "radial"], spider: ["sides", "radial"] };
export const STYLEKIND = { numbered: ["decimal", "alpha", "roman", "circled"] };
export const CONTAINERS = new Set(["section", "card", "row", "grid", "columns", "stack", "frame"]);
export const REQUIRED = { heading: ["text"], paragraph: ["text"], quote: ["text"], code: ["text"], formula: ["math"], bullets: ["items"], numbered: ["items"], checklist: ["items"], steps: ["items"], terms: ["items"], outline: ["items"], timeline: ["events"], flashcards: ["cards"], qa: ["items"], cloze: ["text"], practice: ["problems"], workedExample: ["steps"], comparison: ["cols", "rows"], cheatTable: ["columns", "rows"], formulaCard: ["math"], mnemonic: ["letters"], tileGrid: ["tiles"], cycle: ["nodes"], ladder: ["rungs"], venn: ["sets"], quadrant: ["items"], objectives: ["items"], tracker: ["rows", "passes"], selfCheck: ["items"], annotatedFigure: ["asset"], qr: ["url"], chart: ["kind"], graph: ["nodes", "edges"], matching: ["pairs"], repeat: ["over", "template"], use: ["ref"], callout: ["text"], kv: [], canvas: ["shapes"] };
export const PRIMARY = { heading: "text", paragraph: "text", bullets: "items", numbered: "items", checklist: "items", steps: "items", callout: "text", quote: "text", code: "text", formula: "math", summaryBox: "items", objectives: "items", qa: "items", cloze: "text", flashcards: "cards", caption: "text", outline: "items", terms: "items" };
export const PURPOSE = { heading: "section title (drives PDF bookmarks)", paragraph: "body prose", quote: "pull/source quote", code: "listing", formula: "display math (LaTeX subset)", callout: "boxed aside by tone", caption: "small caption", footnote: "small note", divider: "rule", spacer: "vertical gap", bullets: "bullet list (nest <=3)", numbered: "numbered list", checklist: "check boxes (+answer space)", steps: "numbered step chips", terms: "definition list", kv: "compact key/value grid", outline: "indented outline", timeline: "chronology (h|v, lanes, bands)", flashcards: "front/back card grid", qa: "question + answer", cloze: "fill-in-the-blank passage", practice: "problem set with marks/solutions", workedExample: "annotated solution", comparison: "option x feature matrix", cheatTable: "dense reference table", formulaCard: "formula + variables + pitfall", mnemonic: "acronym memory device", tileGrid: "periodic-table style tiles", cycle: "circular process", ladder: "ordered levels", venn: "2-3 set overlap", quadrant: "2x2 matrix", glossary: "auto from [[terms]]", index: "term -> page index", objectives: "learning goals", summaryBox: "must-know TL;DR", tracker: "revision grid", selfCheck: "confidence rating rows", answerKey: "collected answers", annotatedFigure: "image + numbered pins", qr: "offline link stub", toc: "table of contents", miniToc: "inline contents", chart: "bar|line|sparkline|box|pie|stacked", graph: "flowchart / concept map", tree: "hierarchy (root or nested data)", mindmap: "spider/mind map (root or nested data)", spider: "spider diagram from nested JSON (two-sided or radial)", proscons: "pros / cons columns", matching: "match-the-pairs exercise (auto-shuffled, answers to key)", repeat: "data-driven expansion", use: "instantiate defs.components", canvas: "local coordinate space for shapes", section: "heading + children flow", card: "boxed group", row: "tracks row", grid: "tracks grid", columns: "balanced columns", stack: "vertical stack", frame: "fixed aspect box", pageBreak: "force new page" };
export const CAPS = {
  core: ["heading", "paragraph", "quote", "code", "formula", "callout", "caption", "footnote", "divider", "spacer", "bullets", "numbered", "checklist", "steps", "terms", "kv", "outline", "section", "card", "row", "grid", "columns", "stack", "frame", "pageBreak"],
  "presets:study": ["timeline", "flashcards", "qa", "cloze", "practice", "workedExample", "comparison", "cheatTable", "formulaCard", "mnemonic", "tileGrid", "cycle", "ladder", "venn", "quadrant", "glossary", "index", "objectives", "summaryBox", "tracker", "selfCheck", "answerKey", "annotatedFigure", "qr", "toc", "miniToc", "proscons", "matching"],
  "graphics:auto": ["chart", "graph", "tree", "mindmap", "spider"], "graphics:shapes": ["canvas"], data: ["repeat", "use"],
};
export const LEVELS = { L0: ["core"], L1: ["core", "presets:study"], L2: ["core", "presets:study", "graphics:auto", "graphics:shapes"], L3: Object.keys(CAPS) };
export const TYPE_CAP = {}; for (const [c, ts] of Object.entries(CAPS)) for (const t of ts) TYPE_CAP[t] = c;
export const INSTALLED = Object.keys(CAPS);

const hf = OO(LEN, L(LEN));
const PAGE = O({ size: STR, orientation: E("portrait", "landscape"), margins: hf, columns: OO(INTR(1, 6), E("auto")), gutter: LEN, gap: LEN, boxPadding: LEN, header: O({ left: STR, center: STR, right: STR }), footer: O({ left: STR, center: STR, right: STR }), regions: ANY, baseline: LEN, boxes: OO(BOOL, E("thin", "none")),
  contents: OO(BOOL, E("auto"), O({ mode: E("always", "auto"), checklist: BOOL, depth: INTR(1, 4), minPages: INT, title: STR, ownPage: BOOL, cols: INTR(1, 4) })) });
const THEME_BODY = { palette: ANY, type: ANY, space: ANY, rules: ANY, density: E("comfortable", "compact", "dense"), print: ANY };
const THEME = O(Object.assign({}, THEME_BODY, { preset: STR, overrides: O(THEME_BODY) }));
const DOC = O({ smgen: STR, $schema: STR, requires: L(STR),
  meta: O({ title: STR, subject: STR, level: STR, locale: STR, tags: L(STR), estimatedStudyMinutes: NUM, author: STR, description: STR, created: STR, sources: L(O({ id: STR, label: STR, pages: STR }, ["id"])) }),
  theme: THEME, page: PAGE,
  fit: O({ targetPages: OO(INTR(1, 50), NULL), onOverflow: E("shrink", "drop", "continue", "error"), densityLadder: L(E("comfortable", "compact", "dense")), minFont: LEN, fill: BOOL, polish: BOOL, autoSpan: BOOL, shuffleWindow: INTR(0, 8), maxScale: NUM, columnOptions: L(INTR(1, 6)) }),
  answers: O({ policy: E("inline", "key", "hidden", "margin", "rotate180"), keyPage: E("flow", "own"), keyPlacement: E("last-page", "inline", "after-section") }),
  variants: O({ audience: L(STR), color: L(STR) }, [], true),
  defs: O({ components: ANY, styles: ANY, datasets: ANY, glossary: ANY }), blocks: L(BLK) }, ["smgen", "blocks"]);
export { DOC, PAGE, THEME, LAYOUT, STYLE };

// ------------------------------------------------------------------ normalize shorthands
export function normalize(doc) {
  const d = deepcopy(doc);
  if (isObj(d) && Array.isArray(d.blocks)) d.blocks = d.blocks.map(normBlock);
  return d;
}
export const PIPE = { terms: ["items", ["term", "def"]], qa: ["items", ["q", "a"]], flashcards: ["cards", ["front", "back", "hint"]], kv: ["items", ["k", "v"]], timeline: ["events", ["at", "label", "text"]] };
function pipe(s, keys) {
  const parts = []; let rest = s;
  for (let i = 0; i < keys.length - 1; i++) { const k = rest.indexOf(" | "); if (k < 0) break; parts.push(rest.slice(0, k).trim()); rest = rest.slice(k + 3); }
  parts.push(rest.trim());
  if (parts.length < 2) return s;
  const o = {}; parts.forEach((p, i) => { o[keys[i]] = p; }); return o;
}
function normBlock(b) {
  if (isStr(b)) return { type: "paragraph", text: b };
  if (!isObj(b)) return b;
  if (!has(b, "type")) {
    const keys = Object.keys(b).filter((k) => has(PRIMARY, k) || ["divider", "spacer", "pageBreak"].includes(k));
    if (keys.length === 1) {
      const k = keys[0], nb = { type: k };
      if (has(PRIMARY, k)) nb[PRIMARY[k]] = b[k];
      for (const [kk, v] of Object.entries(b)) if (kk !== k) nb[kk] = v;
      b = nb;
    }
  }
  const t = b.type;
  if (has(PIPE, t) && Array.isArray(b[PIPE[t][0]])) { const [f, keys] = PIPE[t]; b[f] = b[f].map((x) => (isStr(x) ? pipe(x, keys) : x)); }
  if (t === "comparison" && Array.isArray(b.rows)) b.rows = b.rows.map((r) => (Array.isArray(r) && r.length ? { feature: r[0], values: r.slice(1) } : r));
  if (isStr(b.layout)) b.layout = { mode: b.layout };
  if (isStr(b.style)) b.style = { kind: b.style };
  if (b.type === "kv" && isObj(b.data) && !has(b, "items")) { b.items = Object.entries(b.data).map(([k, v]) => ({ k, v: pyStr(v) })); delete b.data; }
  if (Array.isArray(b.children)) b.children = b.children.map(normBlock);
  return b;
}

// ------------------------------------------------------------------ canonical order
const DOC_ORDER = ["smgen", "$schema", "requires", "meta", "theme", "page", "fit", "answers", "variants", "defs", "blocks"];
export function canonicalize(doc) { return canon(normalize(doc), true); }
const looksBlock = (x) => isObj(x) && isStr(x.type) && has(FIELDS, x.type);
function canon(v, top = false) {
  if (Array.isArray(v)) return v.map((x) => canon(x));
  if (!isObj(v)) return v;
  let keys;
  if (top) keys = DOC_ORDER.filter((k) => has(v, k)).concat(Object.keys(v).filter((k) => !DOC_ORDER.includes(k)).sort());
  else if (looksBlock(v)) {
    const t = v.type, head = ["id", "type"].filter((k) => has(v, k)), mid = Object.keys(FIELDS[t]).filter((k) => has(v, k));
    const tail = ["title", "style", "layout", "when", "children"].filter((k) => has(v, k) && !mid.includes(k));
    const used = head.concat(mid, tail);
    keys = head.concat(mid, tail, Object.keys(v).filter((k) => !used.includes(k)).sort());
  } else keys = Object.keys(v).sort();
  const res = {}; for (const k of keys) res[k] = canon(v[k]);
  const lay = res.layout; if (isObj(lay) && Object.keys(lay).length === 1 && Object.keys(lay)[0] === "mode" && !top) res.layout = lay.mode;
  const st = res.style; if (isObj(st) && Object.keys(st).length === 1 && Object.keys(st)[0] === "kind" && !top) res.style = st.kind;
  return res;
}

// ------------------------------------------------------------------ validation
class Cx { constructor(strict = true) { this.strict = strict; this.count = 0; } }
export function D(code, path, msg, sev = "error", kw = {}) { return Object.assign({ code, severity: sev, path, message: msg }, kw); }
const tname = (v) => (v === null || v === undefined ? "null" : isStr(v) ? "str" : typeof v === "boolean" ? "bool" : isInt(v) ? "int" : typeof v === "number" ? "float" : Array.isArray(v) ? "list" : "dict");
export function pyRepr(v) {
  if (isStr(v)) return v.includes("'") && !v.includes('"') ? '"' + v + '"' : "'" + v.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
  if (v === null || v === undefined) return "None"; if (v === true) return "True"; if (v === false) return "False";
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  if (isObj(v)) return "{" + Object.entries(v).map(([k, x]) => pyRepr(k) + ": " + pyRepr(x)).join(", ") + "}";
  return String(v);
}

function check(desc, val, path, out, cx, depth = 1) {
  const k = desc[0];
  if (k === "any") return;
  if (k === "str") { if (!isStr(val)) out.push(D("E_TYPE", path, "expected string, got " + tname(val))); }
  else if (k === "num") { if (typeof val === "boolean" || !isNum(val)) out.push(D("E_TYPE", path, "expected number, got " + tname(val))); }
  else if (k === "int") {
    if (typeof val === "boolean" || !isInt(val)) out.push(D("E_TYPE", path, "expected integer, got " + tname(val)));
    else {
      const lo = desc[1], hi = desc[2];
      if ((lo !== null && val < lo) || (hi !== null && val > hi)) out.push(D("E_RANGE", path, "value " + val + " outside " + pyStr(lo) + ".." + pyStr(hi), "error", { fix: { op: "replace", path, value: Math.min(Math.max(val, lo !== null ? lo : val), hi !== null ? hi : val) } }));
    }
  } else if (k === "bool") { if (typeof val !== "boolean") out.push(D("E_TYPE", path, "expected boolean, got " + tname(val))); }
  else if (k === "null") { if (val !== null) out.push(D("E_TYPE", path, "expected null")); }
  else if (k === "len") { if (!isLen(val)) out.push(D("E_UNIT", path, "bad length " + pyRepr(val) + ' (use e.g. "12mm", "1.2em", "40%", "1fr")')); }
  else if (k === "enum") {
    if (!desc[1].includes(val)) {
      const near = getCloseMatches(String(val), desc[1].map(String), 1);
      const d = D("E_ENUM", path, pyRepr(val) + " not in " + pyRepr(desc[1]));
      if (near.length) d.fix = { op: "replace", path, value: desc[1].find((x) => String(x) === near[0]) };
      out.push(d);
    }
  } else if (k === "list") {
    if (!Array.isArray(val)) { out.push(D("E_TYPE", path, "expected array, got " + tname(val))); return; }
    val.forEach((x, i) => check(desc[1], x, path + "/" + i, out, cx, depth));
  } else if (k === "oneof") {
    for (const s of desc[1]) { const sub = []; check(s, val, path, sub, cx, depth); if (!sub.some((d) => d.severity === "error")) return; }
    out.push(D("E_TYPE", path, "value does not match any allowed form (" + tname(val) + ")"));
  } else if (k === "obj") checkObj(desc[1], desc[2], desc[3], val, path, out, cx, depth);
  else if (k === "block") checkBlock(val, path, out, cx, depth);
}
function unknownKey(fields, key, val, path, ctxName, cx, out) {
  const near = getCloseMatches(key, Object.keys(fields), 1);
  const d = D(cx.strict ? "E_UNKNOWN_KEY" : "W_UNKNOWN_KEY", path + "/" + key, "unknown key '" + key + "'" + ctxName + (near.length ? " — did you mean '" + near[0] + "'?" : "") + (ctxName === "" ? " (extensions must be prefixed 'x-')" : ""), cx.strict ? "error" : "warn");
  d.fix = near.length && !has(val, near[0]) ? { op: "move", from: d.path, path: path + "/" + near[0] } : { op: "remove", path: d.path };
  out.push(d);
}
function checkObj(fields, req, open_, val, path, out, cx, depth) {
  if (!isObj(val)) {
    const hint = isStr(val) ? " (string shorthand needs ' | ' separators, e.g. 'term | definition'; otherwise write an object)" : "";
    out.push(D("E_TYPE", path, "expected object, got " + tname(val) + hint)); return;
  }
  for (const r of req) if (!has(val, r)) out.push(D("E_REQUIRED", path, "missing required field '" + r + "'"));
  for (const [key, v] of Object.entries(val)) {
    if (has(fields, key)) check(fields[key], v, path + "/" + key.replace(/\//g, "~1"), out, cx, depth);
    else if (key.startsWith("x-") || open_) continue;
    else unknownKey(fields, key, val, path, "", cx, out);
  }
}
export function checkBlock(b, path, out, cx, depth) {
  cx.count++;
  if (depth > LIMITS.nesting) { out.push(D("E_NESTING", path, "nesting deeper than " + LIMITS.nesting)); return; }
  if (!isObj(b)) { out.push(D("E_TYPE", path, "block must be an object")); return; }
  const t = b.type;
  if (t === undefined) { out.push(D("E_REQUIRED", path, "block lacks 'type'")); return; }
  if (!has(FIELDS, t)) {
    const near = getCloseMatches(String(t), Object.keys(FIELDS), 1);
    const d = D("E_BLOCK_TYPE", path + "/type", "unknown block type " + pyRepr(t) + (near.length ? " — did you mean '" + near[0] + "'?" : ""));
    if (near.length) d.fix = { op: "replace", path: path + "/type", value: near[0] };
    out.push(d); return;
  }
  const fields = Object.assign({}, COMMON, FIELDS[t]);
  if (CONTAINERS.has(t)) fields.children = L(BLK);
  for (const r of REQUIRED[t] || []) if (!has(b, r)) out.push(D("E_REQUIRED", path, t + " block requires '" + r + "'"));
  if (["tree", "mindmap", "spider"].includes(t) && !has(b, "root") && !has(b, "data")) out.push(D("E_REQUIRED", path, t + " block requires 'root' or nested 'data'"));
  const mode = isObj(b.layout) ? b.layout.mode : null;
  if (mode !== null && mode !== undefined) {
    if (has(ALGO, t) && !ALGO[t].includes(mode)) out.push(D("E_ENUM", path + "/layout", "layout '" + mode + "' not in " + pyRepr(ALGO[t]) + " for " + t));
    else if (!has(ALGO, t)) out.push(D("E_UNKNOWN_KEY", path + "/layout/mode", "'" + t + "' blocks have no layout algorithm", "error", { fix: { op: "remove", path: path + "/layout/mode" } }));
  }
  const kind = isObj(b.style) ? b.style.kind : null;
  if (kind !== null && kind !== undefined && has(STYLEKIND, t) && !STYLEKIND[t].includes(kind)) out.push(D("E_ENUM", path + "/style", "style '" + kind + "' not in " + pyRepr(STYLEKIND[t]) + " for " + t));
  for (const [key, v] of Object.entries(b)) {
    if (has(fields, key)) {
      if (key === "children") {
        if (!Array.isArray(v)) { out.push(D("E_TYPE", path + "/children", "expected array")); continue; }
        v.forEach((c, i) => checkBlock(c, path + "/children/" + i, out, cx, depth + 1));
      } else check(fields[key], v, path + "/" + key, out, cx, depth);
    } else if (key.startsWith("x-")) continue;
    else unknownKey(fields, key, b, path, " on " + t, cx, out);
  }
}
export function validateSchema(doc, strict = true, partial = false) {
  const out = [], cx = new Cx(strict);
  if (!isObj(doc)) return [D("E_TYPE", "", "document must be an object")];
  const d = normalize(doc);
  if (partial && !has(d, "blocks")) d.blocks = [];
  check(DOC, d, "", out, cx);
  if (isStr(d.smgen) && !/^1(\.\d+)*$/.test(d.smgen)) out.push(D("E_VERSION", "/smgen", "unsupported SMgen version " + pyRepr(d.smgen) + " (this tool speaks " + SMGEN_VERSION + ")"));
  if (cx.count > LIMITS.blocks) out.push(D("E_LIMIT_BLOCKS", "/blocks", cx.count + " blocks exceeds limit " + LIMITS.blocks));
  return out;
}

// ------------------------------------------------------------------ JSON Schema export
function node(desc) {
  const k = desc[0];
  if (k === "str") return { type: "string" }; if (k === "num") return { type: "number" }; if (k === "bool") return { type: "boolean" }; if (k === "null") return { type: "null" }; if (k === "any") return {};
  if (k === "int") { const s = { type: "integer" }; if (desc[1] !== null) s.minimum = desc[1]; if (desc[2] !== null) s.maximum = desc[2]; return s; }
  if (k === "len") return { anyOf: [{ type: "number" }, { type: "string", pattern: LEN_RE }] };
  if (k === "enum") return { enum: desc[1] };
  if (k === "list") return { type: "array", items: node(desc[1]) };
  if (k === "oneof") return { anyOf: desc[1].map(node) };
  if (k === "block") return { $ref: "#/$defs/block" };
  if (k === "obj") { const s = { type: "object", properties: {} }; for (const [n, d] of Object.entries(desc[1])) s.properties[n] = node(d); if (desc[2].length) s.required = [...desc[2]]; s.patternProperties = { "^x-": {} }; s.additionalProperties = !!desc[3]; return s; }
}
export function toJsonSchema(subset = null, levels = null) {
  const defs = {}, refs = [], authoring = subset === "authoring";
  const caps = LEVELS[levels || (authoring ? "L2" : "L3")], allowed = caps.flatMap((c) => CAPS[c]);
  for (const t of allowed) {
    const props = { type: { const: t } };
    if (!authoring) for (const [k, v] of Object.entries(COMMON)) if (k !== "type") props[k] = node(v);
    else { /* unreachable */ }
    if (authoring) { props.id = { type: "string" }; props.layout = node(O({ span: OO(INTR(1, 12), E("full")), priority: INTR(1, 5), keep: E("together", "with-next"), region: STR })); }
    for (const [k, v] of Object.entries(FIELDS[t])) props[k] = node(v);
    if (has(PIPE, t)) { const f = PIPE[t][0]; props[f] = { type: "array", items: { anyOf: [props[f].items, { type: "string", pattern: " \\| " }] } }; }
    if (t === "comparison") props.rows = { type: "array", items: { anyOf: [props.rows.items, { type: "array", minItems: 1 }] } };
    if (has(ALGO, t)) props.layout = { anyOf: [{ enum: ALGO[t] }, props.layout || node(LAYOUT)] };
    if (CONTAINERS.has(t)) props.children = { type: "array", items: { $ref: authoring ? "#/$defs/leaf" : "#/$defs/block" } };
    defs["block_" + t] = { type: "object", properties: props, required: ["type"].concat(REQUIRED[t] || []), patternProperties: { "^x-": {} }, additionalProperties: false };
    refs.push({ $ref: "#/$defs/block_" + t });
  }
  defs.block = { oneOf: refs };
  defs.leaf = { oneOf: refs.filter((r) => !CONTAINERS.has(r.$ref.slice("#/$defs/block_".length))) };
  const root = node(DOC); root.properties.blocks = { type: "array", items: { $ref: "#/$defs/block" }, maxItems: LIMITS.blocks };
  return Object.assign(root, { $schema: "https://json-schema.org/draft/2020-12/schema", $id: "https://smgen.dev/schema/1.0.json", title: "SMgen 1.0 document" + (authoring ? " (authoring subset)" : ""), $defs: defs });
}

// ------------------------------------------------------------------ JSON-Logic subset (total, no eval)
const OPS = new Set(["==", "!=", "===", "!==", "!", "!!", "and", "or", ">", ">=", "<", "<=", "in", "var", "if", "cat", "+", "-", "*", "/", "%", "min", "max"]);
export function exprErrors(e, path = "/when") {
  let errs = [];
  if (isObj(e)) {
    const ks = Object.keys(e);
    if (ks.length !== 1) return [D("E_WHEN_EXPR", path, "expression objects need exactly one operator")];
    const op = ks[0], args = e[op];
    if (!OPS.has(op)) return [D("E_WHEN_EXPR", path, "unsupported operator '" + op + "' (allowed: " + [...OPS].sort().join(", ") + ")")];
    (Array.isArray(args) ? args : [args]).forEach((a, i) => { if (op !== "var") errs = errs.concat(exprErrors(a, path + "/" + op + "/" + i)); });
  } else if (Array.isArray(e)) e.forEach((a, i) => { errs = errs.concat(exprErrors(a, path + "/" + i)); });
  return errs;
}
const truthy = (x) => !(x === null || x === undefined || x === false || x === 0 || x === "" || (Array.isArray(x) && !x.length) || (isObj(x) && !Object.keys(x).length));
export function exprEval(e, data) {
  if (Array.isArray(e)) return e.map((x) => exprEval(x, data));
  if (!isObj(e)) return e;
  const op = Object.keys(e)[0]; let args = e[op]; if (!Array.isArray(args)) args = [args];
  if (op === "var") {
    let cur = data;
    for (const part of String(args[0]).split(".")) {
      if (isObj(cur) && has(cur, part)) cur = cur[part];
      else if (Array.isArray(cur) && /^\d+$/.test(part) && parseInt(part, 10) < cur.length) cur = cur[parseInt(part, 10)];
      else return args.length > 1 ? args[1] : null;
    }
    return cur;
  }
  if (op === "if") { for (let i = 0; i < args.length - 1; i += 2) if (truthy(exprEval(args[i], data))) return exprEval(args[i + 1], data); return args.length % 2 ? exprEval(args[args.length - 1], data) : null; }
  if (op === "and") { let r = true; for (const x of args) { r = exprEval(x, data); if (!truthy(r)) return r; } return r; }
  if (op === "or") { let r = false; for (const x of args) { r = exprEval(x, data); if (truthy(r)) return r; } return r; }
  const v = args.map((x) => exprEval(x, data));
  try {
    switch (op) {
      case "==": case "===": return JSON.stringify(v[0]) === JSON.stringify(v[1]);
      case "!=": case "!==": return JSON.stringify(v[0]) !== JSON.stringify(v[1]);
      case "!": return !truthy(v[0]); case "!!": return truthy(v[0]);
      case ">": return v[0] > v[1]; case ">=": return v[0] >= v[1]; case "<": return v[0] < v[1]; case "<=": return v[0] <= v[1];
      case "in": return (v[1] || []).includes(v[0]);
      case "cat": return v.map(pyStr).join("");
      case "+": return v.reduce((a, b) => a + b, 0);
      case "-": return v.length > 1 ? v[0] - v[1] : -v[0];
      case "*": return v.reduce((a, b) => a * b, 1);
      case "/": return v[0] / v[1]; case "%": return v[0] % v[1];
      case "min": return Math.min(...v); case "max": return Math.max(...v);
    }
  } catch (err) { return null; }
  return null;
}
