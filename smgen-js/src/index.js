// index.js — public API of the SMgen JavaScript bundle.
import { SmgenError, EXIT, TOOL_VERSION, SMGEN_VERSION, LIMITS, applyPatch, sha256, dumps, Project } from "./core.js";
import { validateSchema, toJsonSchema, canonicalize, normalize, CAPS, LEVELS, INSTALLED, FIELDS, TYPE_CAP, D } from "./spec.js";
import { listPresets, PRESETS } from "./theme.js";
import { lint as lintDoc, autofix, coverageReport } from "./lint.js";
import { Prep, Opts, fitDocument, chooseColumns, renderBytes, fontsReport } from "./engine.js";
import { toMd, toHtml } from "./export.js";
import { loadProject as loadProj, buildPack, unpack as unpackPack, isZip } from "./pack.js";
import { guide as makeGuide, skeleton } from "./guide.js";
import { addFontFamily } from "./gfx.js";
import { scimaPalette, readScimaTheme, resolveThemeSync, normalizeOverrides, defaultSettings, normalizeSettings, toRenderOptions, loadSettings, saveSettings, SETTINGS_KEY, PERF_PRESETS } from "./appearance.js";
import { loadsLenient, isObj, isStr, deepEq } from "./util.js";

export const version = TOOL_VERSION;
const SEV = { info: 0, warn: 1, error: 2 };
const ASSET_CODES = new Set(["E_NETWORK", "E_PATH_TRAVERSAL", "E_ASSET_MISSING", "E_ZIP_BOMB", "E_HASH", "E_REPEAT_DATA"]);
const isFail = (d, thr) => (thr in SEV ? SEV[d.severity] >= SEV[thr] : d.code === thr);
function exitFor(diags, thr = "error") {
  const bad = diags.filter((d) => isFail(d, thr)); if (!bad.length) return EXIT.OK;
  return bad.some((d) => ASSET_CODES.has(d.code) || d.asset_code) ? EXIT.ASSET : EXIT.LINT;
}
const variantsOf = (o) => { let v = []; for (const x of [].concat(o.variants || o.variant || [])) v = v.concat(String(x).split(",").filter((y) => y)); if (o.inkSaver && !v.includes("ink-saver")) v.push("ink-saver"); return v; };
function makeOpts(o = {}) {
  const c = o.contents, ov = o.overrides && typeof o.overrides === "object" ? normalizeOverrides(o.overrides).clean : {};
  // explicit per-call options beat `overrides`, which beat the document (columns/density are Opts-level, not doc-level, in the engine)
  const density = o.density || ov.density || "auto", ovCols = ov.page && ov.page.columns !== undefined ? ov.page.columns : null;
  return new Opts({ theme_sync: o.themeSync || null, overrides: o.overrides || null, variants: variantsOf(o), answers: o.answers || null, density, pages: o.pages || null, draft: !!o.draft, boxes: o.boxes === undefined ? (ov.page && ov.page.boxes !== undefined ? ov.page.boxes : null) : o.boxes, fill: o.fill === undefined ? null : o.fill, polish: o.polish === undefined ? null : o.polish,
    columns: o.columns === undefined || o.columns === null ? ovCols : o.columns === "auto" ? "auto" : parseInt(o.columns, 10), key_page: o.keyPage === undefined ? null : o.keyPage,
    contents: c === undefined || c === null ? null : c === "on" || c === true ? true : c === "off" || c === false ? false : c, seed: o.seed || 0, profile: o.profile || "default" });
}
function schemaGate(project, o) {
  const sd = validateSchema(project.doc, !o.lenient);
  if (sd.some((d) => d.severity === "error")) throw new SmgenError("schema invalid", EXIT.SCHEMA, "E_SCHEMA", sd);
  return sd;
}
function prepareChecked(project, o, runLint = true) {
  let diags = schemaGate(project, o);
  if (runLint) { const lt = lintDoc(project, o.profile || "default"); diags = diags.concat(lt); const c = exitFor(lt, o.failOn || "error"); if (c) throw new SmgenError("lint failed", c, "E_LINT", diags); }
  const opts = makeOpts(o), page = project.doc.page || {}, wantAuto = opts.columns === "auto" || (opts.columns === null && page.columns === "auto"); let tried = null;
  if (wantAuto) { const cands = (project.doc.fit || {}).columnOptions || [1, 2, 3, 4]; [opts.columns, tried] = chooseColumns(project, opts, opts.pages || (project.doc.fit || {}).targetPages, cands); }
  const prep = new Prep(project, opts); prep.columns_tried = tried; return [prep, diags];
}
const P = (input, o = {}) => loadProj(input, o.assets);

/** Schema validation. Returns {ok, diagnostics}. */
export function validate(input, o = {}) { const p = P(input, o), d = validateSchema(p.doc, !o.lenient, !!o.partial); return { ok: !d.some((x) => x.severity === "error"), diagnostics: d }; }
/** Semantic lint (+ optional term coverage). */
export function lint(input, o = {}) { const p = P(input, o), sd = validateSchema(p.doc, !o.lenient); if (sd.some((d) => d.severity === "error")) return { ok: false, diagnostics: sd }; const d = lintDoc(p, o.profile || "default", o.coverage || null); return { ok: !d.some((x) => isFail(x, o.failOn || "error")), diagnostics: sd.concat(d) }; }
/** Safe autofixes; returns {doc, applied}. */
export function fix(input, o = {}) { const [doc, applied] = autofix(P(input, o)); return { doc: canonicalize(doc), applied }; }
/** Measure only: returns the fit report ({ok, actualPages, applied[], suggestions[], ...}). Never throws for overflow. */
export function fit(input, o = {}) {
  const p = P(input, o);
  try { const [prep, diags] = prepareChecked(p, o, !o.noLint); const [, rep] = fitDocument(prep, o.pages || null); return rep; }
  catch (e) { if (e instanceof SmgenError && e.diagnostics.length) return { ok: false, error: e.message, code: e.code, diagnostics: e.diagnostics }; throw e; }
}
/** Render to PDF. Returns {pdf: Uint8Array|null, written, pages, report}. Throws SmgenError (with .diagnostics) on schema/lint/asset errors. */
export function render(input, o = {}) {
  const p = P(input, o), [prep, diags] = prepareChecked(p, o, !o.noLint), [lay, rep] = fitDocument(prep, o.pages || null);
  const warns = diags.filter((d) => d.severity !== "error");
  const report = { tool: "SMgen " + TOOL_VERSION + " (js)", backend: "native", variants: prep.vars_flat, answerPolicy: prep.policy, columns: prep.geom.cols, fit: rep, diagnostics: warns, fonts: [] };
  if (!rep.ok && !o.draft) { report.written = false; return { pdf: null, written: false, pages: lay.npages, report }; }
  if (rep.ok === false) report.fit.draftOverride = true;
  const [bytes, stats] = renderBytes(prep, lay, !!o.draft); report.fonts = fontsReport(prep);
  const ib = prep.theme.ink_budget; report.inkFraction = Math.round(stats.ink_fraction * 1e4) / 1e4;
  if (ib !== null && ib !== undefined && stats.ink_fraction > ib) report.diagnostics.push(D("W_INK_BUDGET", "/theme/print/inkBudget", "estimated ink coverage " + (100 * stats.ink_fraction).toFixed(1) + "% exceeds budget " + (100 * ib).toFixed(1) + "%", "warn"));
  if (prep.appearance) {
    report.appearance = prep.appearance;
    const ts = prep.appearance.themeSync; if (ts && ts.applied && ts.dark) report.diagnostics.push(D("I_DARK_PAPER", "/theme/overrides/palette/paper", "themed page is dark: prints use a lot of ink (themeSync.paper = \"white\" keeps the page white)", "info"));
  }
  report.links = { internal: [...prep.links_wanted].filter((x) => !prep.dead_links.has(x)).length, stripped: prep.dead_links.size };
  Object.assign(report, { written: true, pages: lay.npages, pdfSha256: sha256(bytes), docSha256: sha256(dumps(canonicalize(p.doc))), density: prep.state.density });
  return { pdf: bytes, written: true, pages: lay.npages, report };
}
/** Render every audience x colour variant: returns [{name, pdf, report}] */
export function renderAllVariants(input, o = {}) {
  const p = P(input, o), dv = p.doc.variants || {}, out = [];
  for (const au of dv.audience || ["student", "teacher"]) for (const co of dv.color || ["color", "mono"]) { const r = render(p, Object.assign({}, o, { variants: variantsOf(o).concat([au, co]) })); out.push({ name: au + "." + co, pdf: r.pdf, report: r.report }); }
  return out;
}
/** Apply an RFC 6902 patch ({ops:[...]} or [...]); atomic, fail-closed; "#blockid/path" addressing. Returns the new document. */
export function patch(input, ops) { return applyPatch(P(input).doc, ops); }
/** Canonical key order + shorthand restoration. */
export function format(input) { return canonicalize(P(input).doc); }
export function newDocument(preset = "cram-1page") { return canonicalize(skeleton(preset)); }
export function schema(subset = null, level = null) { return toJsonSchema(subset, level); }
export function guide(tokens = 4000, level = "all") { const [text, info] = makeGuide(tokens, level); return Object.assign({ guide: text }, info); }
export function capabilities() { return { smgen: SMGEN_VERSION, tool: TOOL_VERSION, runtime: "js", levels: LEVELS, capabilities: CAPS, installed: INSTALLED, presets: listPresets(), variants: { audience: ["student", "teacher"], color: ["color", "mono"], paper: ["a4", "letter"], theme: ["dyslexia", "ink-saver"] }, answerPolicies: ["inline", "key", "hidden", "margin", "rotate180"], limits: LIMITS, exitCodes: EXIT }; }
export function coverage(input, terms) { return coverageReport(normalize(P(input).doc), terms); }
export function hash(input) { const p = P(input); return { docSha256: sha256(dumps(canonicalize(p.doc))), members: p.memberHashes() }; }
/** Export the flattened IR: "md" | "html" | "ir" (canonical JSON). */
export function exportDoc(input, format = "md", o = {}) {
  const p = P(input, o);
  if (format === "ir") return dumps(canonicalize(p.doc));
  const prep = new Prep(p, makeOpts(o)); return format === "html" ? toHtml(prep) : toMd(prep);
}
/** Build a deterministic .smgen pack: returns {bytes, members, sha256}. */
export function pack(doc, assets = {}) { return buildPack(isObj(doc) ? doc : P(doc).doc, assets); }
export function unpack(bytes) { return unpackPack(bytes); }
/** Parse JSON/JSONC/JSON5-ish text leniently. */
export function parse(text) { return loadsLenient(text); }
/** Make a TrueType font family available to themes (theme.type.body.family / type.mono.family). files: {regular, bold?, italic?, boldItalic?} as Uint8Array. */
export function registerFont(family, files) { addFontFamily(family, files); }

// ---- browser helpers -------------------------------------------------------------------------
export function toBlob(pdf) { return new Blob([pdf], { type: "application/pdf" }); }
export function toUrl(pdf) { return URL.createObjectURL(toBlob(pdf)); }
export function download(pdf, filename = "study-sheet.pdf") { const a = document.createElement("a"); a.href = toUrl(pdf); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
/** Render and show the PDF inside `el` (an element or selector) using an <iframe>. Returns the render result. */
export function mount(el, input, o = {}) {
  const host = isStr(el) ? document.querySelector(el) : el, r = render(input, o);
  if (!r.pdf) throw new SmgenError("fit failed: " + r.report.fit.actualPages + " page(s) vs target " + r.report.fit.targetPages + " (pass draft:true to force)", EXIT.FIT, "E_FIT");
  host.innerHTML = ""; const f = document.createElement("iframe"); f.src = toUrl(r.pdf); f.style.cssText = "width:100%;height:100%;min-height:70vh;border:0"; f.title = (input && input.meta && input.meta.title) || "SMgen sheet"; host.appendChild(f); r.element = f; return r;
}
/** User-level render preferences: SCIMA theme sync, layout/performance overrides and their persisted settings. */
export const appearance = { scimaPalette, readScimaTheme, resolveThemeSync, normalizeOverrides, defaultSettings, normalizeSettings, toRenderOptions, loadSettings, saveSettings, SETTINGS_KEY, PERF_PRESETS };
export { SmgenError, EXIT, listPresets };
