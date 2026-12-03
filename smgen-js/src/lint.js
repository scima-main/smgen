// lint.js — semantic lint with JSON-pointer diagnostics + candidate patches; safe autofixes; coverage.
import { walkBlocks, assignIds, LIMITS, SmgenError, isLen, parseLen, applyPatch, Project } from "./core.js";
import { normalize, FIELDS, TYPE_CAP, INSTALLED, CONTAINERS, exprErrors, D } from "./spec.js";
import { Theme, PRESETS, hexToRgb, BASE_PAL } from "./theme.js";
import * as T from "./text.js";
import { has, isObj, isStr, deepcopy, getCloseMatches, pyRound, f1, minBy } from "./util.js";

const REF_RE = /@(ref|page|eq)\(([\w.\-]+)\)/g, EQREF_RE = /\\eqref\{([\w.\-]+)\}/g;
const RAW_MARKUP = /<\s*(script|style|iframe|img|div|span|a)\b|\\begin\{|\\documentclass|javascript:/i;
const TOKENS = new Set([...Object.keys(BASE_PAL), "accent", "ok", "warn", "danger", "ink", "muted", "paper", "mark"]);
const NET_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;

function* strs(v, path) {
  if (isStr(v)) yield [path, v];
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* strs(v[i], path + "/" + i);
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (["children", "style", "layout", "when", "id", "type", "asset", "dataRef", "over", "url", "ref"].includes(k)) continue; yield* strs(x, path + "/" + k); }
}
export function tokenOk(t) { const s = String(t), i = s.indexOf("."), base = i < 0 ? s : s.slice(0, i), mod = i < 0 ? "" : s.slice(i + 1); return TOKENS.has(base) && ["", "soft", "mid"].includes(mod); }
export function nearestToken(hexv, pal = BASE_PAL) {
  let r; try { r = hexToRgb(hexv); if (r.some(Number.isNaN)) return "ink"; } catch (e) { return "ink"; }
  return minBy(Object.entries(pal).map(([k, v]) => [hexToRgb(v).reduce((s, b, i) => s + (r[i] - b) ** 2, 0), k]), (x) => x)[1];
}
const diffMatch = (s, re, m) => s.replace(m[0], "@" + m[1] + "(" + re + ")");

export function lint(project, profile = "default", coverage = null) {
  let out = [];
  const doc = normalize(project.doc), blocks = [...walkBlocks(doc.blocks || [])], ids = {}, requires = doc.requires || [];
  for (const r of requires) if (!INSTALLED.includes(r)) out.push(D("E_CAPABILITY", "/requires", "capability '" + r + "' is not installed (have: " + INSTALLED.join(", ") + ")"));
  const usedCaps = {};
  for (const [ptr, b] of blocks) {
    const t = b.type;
    if (b.id) { if (has(ids, b.id)) out.push(D("E_ID_DUPLICATE", ptr + "/id", "duplicate id '" + b.id + "' (also at " + ids[b.id] + ")", "error", { fix: { op: "remove", path: ptr + "/id" } })); ids[b.id] = ptr; }
    if (has(TYPE_CAP, t) && !has(usedCaps, TYPE_CAP[t])) usedCaps[TYPE_CAP[t]] = ptr;
  }
  if (requires.length) for (const [cap, ptr] of Object.entries(usedCaps)) if (!requires.includes(cap) && cap !== "core") out.push(D("W_REQUIRES_MISSING", "/requires", "uses '" + cap + "' blocks but does not require capability '" + cap + "'", "warn", { fix: { op: "add", path: "/requires/-", value: cap } }));
  const comps = (doc.defs || {}).components || {}, c0 = (doc.page || {}).columns, N = c0 === "auto" || c0 === undefined ? (c0 === undefined ? 1 : 3) : parseInt(c0, 10);
  const order = blocks.map(([, b]) => b), typesById = {}; for (const x of order) typesById[x.id] = x.type;
  blocks.forEach(([ptr, b, depth], k) => {
    const t = b.type; if (!has(FIELDS, t)) return;
    const lay = b.layout || {};
    if (Number.isInteger(lay.span) && lay.span > N) out.push(D("W_SPAN_EXCEEDS", ptr + "/layout/span", "span " + lay.span + " exceeds page columns (" + N + ")", "warn", { fix: { op: "replace", path: ptr + "/layout/span", value: "full" } }));
    if (has(b, "when")) out = out.concat(exprErrors(b.when, ptr + "/when"));
    for (const [p, s] of strs(b, ptr)) {
      if (t === "code" && p === ptr + "/text") continue;
      const rm = RAW_MARKUP.exec(s);
      if (rm) out.push(D("E_RAW_MARKUP", p, "raw HTML/CSS/LaTeX is not allowed in text (use SMgen-markdown; LaTeX only in formula.math)", "error", { pointer: rm[0] }));
      for (const m of s.matchAll(EQREF_RE)) if (!["formula", "formulaCard"].includes(typesById[m[1]])) out.push(D("E_REF_UNRESOLVED", p, "\\eqref{" + m[1] + "}: no formula/formulaCard with that id", "error", { pointer: "\\eqref{" + m[1] + "}" }));
      for (const m of s.matchAll(REF_RE)) {
        if (m[1] === "eq" && has(typesById, m[2]) && !["formula", "formulaCard"].includes(typesById[m[2]])) out.push(D("E_REF_UNRESOLVED", p, "@eq(" + m[2] + ") points at a " + typesById[m[2]] + ", not a formula", "error", { pointer: m[0] }));
        if (!has(ids, m[2]) && !order.some((x) => x.id === m[2])) {
          const near = getCloseMatches(m[2], Object.keys(ids), 1), d = D("E_REF_UNRESOLVED", p, "no block with id '" + m[2] + "'", "error", { pointer: m[0] });
          if (near.length) d.fix = { op: "replace", path: p, value: s.replace(m[0], "@" + m[1] + "(" + near[0] + ")") }; out.push(d);
        }
      }
      for (const sp of T.mathSpans(s)) for (const e of T.texErrors(sp)) out.push(D("E_MATH_PARSE", p, "math: " + e, "error", { pointer: "$" + sp + "$" }));
    }
    if (t === "formula") (b.uses || []).forEach((u, i) => { if (!has(ids, u) || !["formula", "formulaCard"].includes((order.find((x) => x.id === u) || {}).type)) out.push(D("E_REF_UNRESOLVED", ptr + "/uses/" + i, "uses: no formula with id '" + u + "'")); });
    if (t === "toc" && !order.some((x) => x.type === "heading" || x.type === "section")) out.push(D("W_TOC_EMPTY", ptr, "toc block but the sheet has no headings or sections", "warn"));
    if (["tree", "mindmap", "spider"].includes(t) && b.data !== undefined && b.data !== null && !isObj(b.data) && !Array.isArray(b.data)) out.push(D("E_TYPE", ptr + "/data", "nested data must be an object or array"));
    if (t === "formula" || t === "formulaCard") for (const e of T.texErrors(b.math || "")) out.push(D("E_MATH_PARSE", ptr + "/math", "math: " + e));
    if (t === "workedExample") (b.steps || []).forEach((s, i) => { for (const e of T.texErrors(s.math || "")) out.push(D("E_MATH_PARSE", ptr + "/steps/" + i + "/math", "math: " + e)); });
    for (const key of ["fill", "stroke", "color", "tone"]) {
      const v = (b.style || {})[key];
      if (isStr(v) && key !== "tone" && !tokenOk(v)) { const tok = v.startsWith("#") ? nearestToken(v) : "ink"; out.push(D("E_RAW_COLOR", ptr + "/style/" + key, "colours must be tokens (accent, accent.soft, ok, warn, danger, ink, muted, paper); got '" + v + "'", "error", { fix: { op: "replace", path: ptr + "/style/" + key, value: tok } })); }
    }
    if (isStr(b.asset)) out = out.concat(assetDiag(project, b.asset, ptr + "/asset"));
    if (t === "cloze") {
      const txt = Array.isArray(b.text) ? T.inlineToMd(b.text) : b.text || "", seen = {};
      for (const m of txt.matchAll(/\{\{c(\d+)::(.+?)\}\}/g)) { if (has(seen, m[1]) && seen[m[1]] !== m[2]) out.push(D("E_CLOZE_COLLISION", ptr + "/text", "cloze id c" + m[1] + " used for different answers ('" + seen[m[1]] + "' vs '" + m[2] + "')")); seen[m[1]] = m[2]; }
      if (!Object.keys(seen).length) out.push(D("W_CLOZE_EMPTY", ptr + "/text", "cloze block has no {{cN::…}} gaps", "warn"));
    }
    if (t === "timeline" && (b.scale || "ordinal") !== "ordinal") {
      const vals = (b.events || []).map((e) => { const m = /-?\d+(\.\d+)?/.exec(String(e.at).replace(/,/g, "")); return m ? parseFloat(m[0]) : null; });
      if (vals.some((v) => v === null)) out.push(D("W_TIMELINE_SCALE", ptr + "/scale", "non-numeric 'at' values with " + b.scale + " scale; falls back to ordinal", "warn", { fix: { op: "replace", path: ptr + "/scale", value: "ordinal" } }));
      else if (vals.some((a, i) => i + 1 < vals.length && a > vals[i + 1])) out.push(D("W_TIMELINE_ORDER", ptr + "/events", "events are not in ascending order of 'at'", "warn"));
    }
    if (t === "comparison") { const nc = (b.cols || []).length; (b.rows || []).forEach((r, i) => { if ((r.values || []).length !== nc) out.push(D("E_TABLE_COLS", ptr + "/rows/" + i + "/values", "row has " + (r.values || []).length + " values for " + nc + " columns", "error", { fix: { op: "replace", path: ptr + "/rows/" + i + "/values", value: (r.values || []).concat(new Array(nc).fill("")).slice(0, nc) } })); }); }
    if (t === "cheatTable") { const nc = (b.columns || []).length; (b.rows || []).forEach((r, i) => { if (Array.isArray(r) && r.length !== nc) out.push(D("E_TABLE_COLS", ptr + "/rows/" + i, "row has " + r.length + " cells for " + nc + " columns", "error", { fix: { op: "replace", path: ptr + "/rows/" + i, value: r.concat(new Array(nc).fill("")).slice(0, nc) } })); }); }
    if (t === "qa") (b.items || []).forEach((it, i) => { if (!has(it, "a")) out.push(D("W_ANSWER_MISSING", ptr + "/items/" + i, "question has no 'a' (answer); key/teacher sheet will lack it", "warn")); });
    if (t === "answerKey" && !order.some((x) => ["qa", "practice", "cloze", "flashcards"].includes(x.type))) out.push(D("W_ANSWERKEY_EMPTY", ptr, "answerKey with no answer-bearing blocks", "warn", { fix: { op: "remove", path: ptr } }));
    if (t === "venn" && (b.sets || []).some((s) => (s.items || []).length > 7)) out.push(D("W_VENN_CROWDED", ptr, "a venn region has more than 7 items; extras are dropped", "warn"));
    if (t === "canvas") { const texts = (b.shapes || []).filter((s) => s.text && ["text", "rect", "roundRect"].includes(s.type)); if (texts.length >= 3) out.push(D("W_CANVAS_ABUSE", ptr, "canvas contains " + texts.length + " text shapes a flow block could express (bullets/steps/terms)", "warn")); }
    if (t === "use" && !has(comps, b.ref) && !has(project.partials, b.ref)) out.push(D("E_USE_UNKNOWN", ptr + "/ref", "no defs.components['" + b.ref + "']"));
    if (t === "repeat") { try { project.dataset(b.over); } catch (e) { if (e instanceof SmgenError || e instanceof Error) out.push(D("E_REPEAT_DATA", ptr + "/over", "dataset '" + b.over + "' unavailable: " + e.message)); } }
    if (t === "chart" && b.dataRef) { try { project.dataset(b.dataRef); } catch (e) { out.push(D("E_REPEAT_DATA", ptr + "/dataRef", "dataset unavailable: " + e.message)); } }
    if (t === "heading") {
      const nxt = k + 1 < blocks.length ? blocks[k + 1][1] : null;
      if ((nxt === null || (nxt.type === "heading" && (has(nxt, "level") ? nxt.level : 2) <= (has(b, "level") ? b.level : 2))) && depth === 1) out.push(D("W_ORPHAN_HEADING", ptr, "heading '" + [...T.plain(b.text || "")].slice(0, 30).join("") + "' has no content under it", "warn", { fix: { op: "remove", path: ptr } }));
    }
  });
  for (const [ptr, b] of blocks) { const a = b.asset; if (isStr(a) && a.startsWith("data:") && a.length > LIMITS.data_uri) out.push(D("W_DATA_URI_LARGE", ptr + "/asset", "data: URI is " + Math.trunc(a.length / 1024) + " KB; use a .smgen pack for large images", "warn")); }
  const thName = (doc.theme || {}).preset || "cram", th = new Theme(doc.theme, { project });
  if (!th.known) {
    const near = getCloseMatches(thName, Object.keys(PRESETS), 1);
    const d = D("E_THEME_UNKNOWN", "/theme/preset", "unknown theme preset '" + thName + "' (have: " + Object.keys(PRESETS).sort().join(", ") + ")"); if (near.length) d.fix = { op: "replace", path: "/theme/preset", value: near[0] }; out.push(d);
  }
  out = out.concat(th.lint());
  out = out.concat(rawHexOutsideTheme(doc));
  const fit = doc.fit || {}, mf = parseLen(fit.minFont, { dflt: null });
  if (mf !== null && mf < 5.5) out.push(D("W_FONT_SMALL", "/fit/minFont", "minFont " + f1(mf, 1) + "pt is below the legible/print minimum (5.5pt)", "warn", { fix: { op: "replace", path: "/fit/minFont", value: "6.5pt" } }));
  if (th.body_pt < 6.0) out.push(D("W_FONT_SMALL", "/theme/type/body/size", "body size " + f1(th.body_pt, 1) + "pt is very small", "warn"));
  if (fit.targetPages && blocks.length && blocks.every(([, b]) => (has(b.layout || {}, "priority") ? b.layout.priority : 3) === 1)) out.push(D("W_PRIORITY_ALL_MUST", "/blocks", "every block has priority 1; the fit loop cannot shrink or drop anything", "warn"));
  if (coverage !== null && coverage !== undefined) out = out.concat(coverageDiags(doc, coverage));
  if (profile === "print" && !th.patterns && th.hex("accent") !== th.hex("ink")) out.push(D("W_PRINT_PATTERNS", "/theme/print/patterns", "print profile: enable patterns so tone is not hue-only", "warn", { fix: { op: "add", path: "/theme/overrides/print", value: { patterns: true } } }));
  return out.filter((d) => d);
}
function rawHexOutsideTheme(doc) {
  const out = [];
  const rec = (v, path) => {
    if (isObj(v)) { for (const [k, x] of Object.entries(v)) { if (path.startsWith("/theme")) continue; rec(x, path + "/" + k); } }
    else if (Array.isArray(v)) v.forEach((x, i) => rec(x, path + "/" + i));
    else if (isStr(v) && /^#[0-9a-fA-F]{3,8}$/.test(v) && !path.includes("/style/")) {
      if (!path.startsWith("/blocks") || path.includes("/text")) return;
      out.push(D("E_RAW_COLOR", path, "raw hex colour " + v + " — use a token", "error", { fix: { op: "replace", path, value: nearestToken(v) } }));
    }
  };
  rec({ blocks: doc.blocks }, ""); return out;
}
function assetDiag(project, uri, path) {
  if (NET_RE.test(uri)) return [D("E_NETWORK", path, "network URI not allowed (assets must be local or data:)", "error", { asset_code: 5 })];
  if (!project.hasAsset(uri)) return [D("E_ASSET_MISSING", path, "asset '" + uri.slice(0, 60) + "' not found" + (project.files !== null ? " in pack" : ""))];
  return [];
}
export function allText(doc) {
  const parts = [];
  const rec = (v) => { if (isStr(v)) parts.push(v); else if (Array.isArray(v)) v.forEach(rec); else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (["id", "type", "layout", "style", "when"].includes(k)) continue; rec(x); } };
  rec(doc.blocks || []); return T.plain(parts.join(" \n")).toLowerCase();
}
export function coverageReport(doc, terms) {
  if (isObj(terms)) terms = terms.terms || [];
  const blob = allText(doc).replace(/\s+/g, " "), found = [], missing = [];
  for (const t of terms) { const name = isStr(t) ? t : t.term, alts = isStr(t) ? [] : t.aliases || []; if ([name].concat(alts).some((a) => blob.includes(a.toLowerCase().replace(/\s+/g, " ")))) found.push(name); else missing.push(name); }
  return { total: found.length + missing.length, covered: found.length, ratio: pyRound(found.length / Math.max(1, found.length + missing.length), 3), missing };
}
export const coverageDiags = (doc, terms) => coverageReport(doc, terms).missing.map((m) => D("W_COVERAGE_MISSING", "/blocks", "required term '" + m + "' never appears in the sheet", "warn", { term: m }));

export function autofix(project) {
  let doc = normalize(project.doc); const applied = [], n = assignIds(doc);
  if (n) applied.push({ fix: "assign_ids", count: n });
  const normLen = (v) => { const m = /^\s*(-?\d*\.?\d+)\s*(MM|mm|Mm|cm|CM|pt|PT|em|EM|in|IN|%|fr|FR)\s*$/.exec(v); return m && m[0] !== m[1] + m[2].toLowerCase() ? m[1] + m[2].toLowerCase() : v; };
  const rec = (v, path) => {
    if (isObj(v)) for (const k of Object.keys(v)) {
      if (isStr(v[k]) && ["margins", "gutter", "gap", "boxPadding", "minFont", "height", "width", "minHeight", "indent", "size", "strokeWidth", "answerSpace"].includes(k) && isLen(v[k])) { const nv = normLen(v[k]); if (nv !== v[k]) { v[k] = nv; applied.push({ fix: "unit", path: path + "/" + k, value: nv }); } }
      rec(v[k], path + "/" + k);
    } else if (Array.isArray(v)) v.forEach((x, i) => rec(x, path + "/" + i));
  };
  rec(doc, "");
  for (const d of lint(new Project(doc, project.path, project.files, project.manifest, project.base_dir))) {
    if (["E_TABLE_COLS", "E_RAW_COLOR", "W_REQUIRES_MISSING", "W_SPAN_EXCEEDS"].includes(d.code) && d.fix) { try { doc = applyPatch(doc, [d.fix]); applied.push({ fix: d.code, path: d.path }); } catch (e) { if (!(e instanceof SmgenError)) throw e; } }
  }
  return [doc, applied];
}
