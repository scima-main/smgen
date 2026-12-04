// appearance.js — user-level render preferences layered over a document without mutating it:
//   1. SCIMA theme sync  — map the user's SCIMA Learning colour theme onto the SMgen palette.
//   2. Render overrides  — padding / margins / columns / density and performance switches.
//   3. Settings helpers  — a small persisted settings object + its translation to render options.
// Pure functions only (DOM / storage are touched solely by readScimaTheme, and only when available).
import { hexToRgb, lum, contrast, mix, darkenToContrast, BASE_PAL, PRESETS } from "./theme.js";
import { isObj, isStr, has } from "./util.js";

const MIN_CONTRAST = 4.5; // the default lint threshold for ink/muted/accent/ok/warn/danger on paper
const DENSITIES = ["comfortable", "compact", "dense"];

// ------------------------------------------------------------------ colour helpers
/** '#abc' | '#aabbcc' (any case, optional '#') -> '#aabbcc', else null. rgba()/names are rejected on purpose. */
export function normHex(v) {
  if (!isStr(v)) return null;
  let s = v.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) s = [...s].map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(s) ? "#" + s.toLowerCase() : null;
}
const ok6 = (h) => { try { return hexToRgb(h).every((x) => x >= 0 && x <= 1); } catch (e) { return false; } };

// ------------------------------------------------------------------ 1. SCIMA theme -> SMgen palette
/**
 * Map a SCIMA theme ({bg, surface, text, muted, blue, pink, borderColor}) to SMgen palette tokens.
 *   paper  <- bg      ink <- text      muted <- muted      accent <- blue
 *   mark   <- pink, softened toward paper (it is a highlighter: ink must stay readable on it)
 *   rule   <- borderColor, else a 22% ink tint (SCIMA's 7%-alpha border is too faint to print)
 *   ok/warn/danger have no SCIMA equivalent: SMgen's own hues, re-contrasted for the new paper.
 * opts.paper: "theme" (default) uses bg as the page colour; "white" keeps a white page (print-friendly)
 * and uses the theme only for accent/highlight, with the other tokens reset to SMgen's own dark-on-white.
 * Every token that the lint checks is guaranteed >= 4.5:1 against the chosen paper. Returns
 * {palette, paper, dark, adjusted:[tokens that had to be moved for contrast]}; null if the theme has no usable colour.
 */
export function scimaPalette(theme, opts = {}) {
  if (!isObj(theme)) return null;
  const t = {}; for (const k of ["bg", "surface", "text", "muted", "blue", "pink", "borderColor"]) { const h = normHex(theme[k]); if (h && ok6(h)) t[k] = h; }
  if (!Object.keys(t).length) return null;
  const white = opts.paper === "white", adjusted = [], pal = {};
  const paper = white ? "#ffffff" : t.bg || BASE_PAL.paper;
  const fix = (key, want) => { if (contrast(want, paper) >= MIN_CONTRAST) return want; const c = darkenToContrast(want, paper, MIN_CONTRAST); if (c.toLowerCase() !== want.toLowerCase()) adjusted.push(key); return c; };
  pal.paper = paper;
  pal.ink = white ? BASE_PAL.ink : fix("ink", t.text || BASE_PAL.ink);
  pal.muted = white ? BASE_PAL.muted : fix("muted", t.muted || BASE_PAL.muted);
  pal.accent = fix("accent", t.blue || BASE_PAL.accent);
  for (const k of ["ok", "warn", "danger"]) pal[k] = fix(k, BASE_PAL[k]);
  let mark = BASE_PAL.mark;
  if (t.pink) { mark = t.pink; for (let a = 0.7; a <= 1.0001; a += 0.05) { mark = mix(t.pink, paper, Math.min(a, 1)); if (contrast(pal.ink, mark) >= MIN_CONTRAST) break; } }
  pal.mark = mark;
  pal.rule = white ? BASE_PAL.rule : t.borderColor || mix(pal.ink, paper, 0.78);
  return { palette: pal, paper, dark: lum(hexToRgb(paper)) < 0.4, adjusted };
}

/**
 * Find the user's SCIMA theme. Sources, first hit wins:
 *   explicit   opts.theme (a theme object)
 *   css-vars   the live --bg/--text/--blue custom properties on <html> (SCIMA's applyThemeVars output, so
 *              an active theme *schedule* is already resolved)
 *   schedule   mf_state.settings.themeSchedule via the host's resolveScheduledTheme() when it is loaded
 *   storage    mf_state.settings.theme from localStorage (opts.storage overrides; same origin as SCIMA only)
 * Returns {theme, source, scheduleIgnored?} or null.
 */
export function readScimaTheme(opts = {}) {
  if (isObj(opts.theme)) return { theme: opts.theme, source: "explicit" };
  try {
    if (typeof document !== "undefined" && typeof getComputedStyle === "function") {
      const cs = getComputedStyle(document.documentElement), v = (n) => normHex(cs.getPropertyValue("--" + n));
      const th = { bg: v("bg"), text: v("text"), blue: v("blue"), pink: v("pink"), muted: v("muted"), surface: v("surface"), borderColor: v("border") };
      if (th.bg && th.text && th.blue) return { theme: th, source: "css-vars" };
    }
  } catch (e) { /* fall through to storage */ }
  try {
    const st = opts.storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const raw = st && st.getItem("mf_state"); if (!raw) return null;
    const s = (JSON.parse(raw) || {}).settings; if (!isObj(s) || !isObj(s.theme)) return null;
    const g = typeof globalThis !== "undefined" ? globalThis : {};
    if (s.themeSchedule && s.themeSchedule.enabled) {
      if (typeof g.resolveScheduledTheme === "function") { const r = g.resolveScheduledTheme(s.themeSchedule, s.customPresets || []); if (r) return { theme: r, source: "schedule" }; }
      else return { theme: s.theme, source: "storage", scheduleIgnored: true };
    }
    return { theme: s.theme, source: "storage" };
  } catch (e) { return null; }
}

/** Resolve a `themeSync` render option (true | "scima" | {paper, theme, storage}) -> overlay palette + diagnostics. */
export function resolveThemeSync(spec) {
  if (!spec) return null;
  const o = isObj(spec) ? spec : {}, paper = o.paper === "white" ? "white" : "theme";
  const found = readScimaTheme(o);
  if (!found) return { applied: false, reason: "no SCIMA theme found (needs the SCIMA origin, its live theme, or opts.themeSync.theme)" };
  const m = scimaPalette(found.theme, { paper });
  if (!m) return { applied: false, reason: "SCIMA theme has no usable colours", source: found.source };
  const r = { applied: true, source: found.source, paperMode: paper, palette: m.palette, dark: m.dark, adjusted: m.adjusted };
  if (found.scheduleIgnored) r.scheduleIgnored = true;
  return r;
}

// ------------------------------------------------------------------ 2. render overrides
const LEN = /^\s*(\d+(?:\.\d+)?)\s*(mm|cm|pt|in)?\s*$/i;
const toMm = (s) => { const m = LEN.exec(String(s)); if (!m) return null; const x = parseFloat(m[1]), u = (m[2] || "mm").toLowerCase(); return u === "mm" ? x : u === "cm" ? x * 10 : u === "in" ? x * 25.4 : x * 25.4 / 72; };
const num = (v) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);
// field -> [min mm, max mm]. Ranges keep a page usable; out-of-range is rejected (never silently clamped), see `dropped`.
const LEN_RANGE = { gutter: [0, 20], gap: [0, 15], boxPadding: [0, 10] };

/**
 * Validate + canonicalise a render-override object. Shape (every field optional; null/undefined = keep the document's):
 *   { page: {margins, gutter, gap, boxPadding, columns, boxes}, fit: {polish, fill, autoSpan, shuffleWindow}, density }
 * Lengths are numbers (mm) or strings with mm|cm|pt|in; margins may be 1-4 space-separated values (0-40mm each).
 * Returns { clean, dropped: [{path, value, why}] } — clean contains only valid fields.
 */
export function normalizeOverrides(raw) {
  const clean = {}, dropped = [], bad = (path, value, why) => dropped.push({ path, value, why });
  if (!isObj(raw)) return { clean, dropped };
  const put = (grp, k, v) => { (clean[grp] = clean[grp] || {})[k] = v; };
  const pg = isObj(raw.page) ? raw.page : {}, ft = isObj(raw.fit) ? raw.fit : {};
  if (has(pg, "margins") && pg.margins !== null && pg.margins !== undefined) {
    const parts = (Array.isArray(pg.margins) ? pg.margins : String(pg.margins).trim().split(/\s+/)).map((x) => String(x));
    const mm = parts.map(toMm);
    if (parts.length < 1 || parts.length > 4 || mm.some((x) => x === null || x < 0 || x > 40)) bad("page.margins", pg.margins, "1-4 lengths, each 0-40mm");
    else put("page", "margins", parts.map((x) => (LEN.test(x) && !/[a-z]/i.test(x) ? x + "mm" : x)).join(" "));
  }
  for (const [k, [lo, hi]] of Object.entries(LEN_RANGE)) {
    if (!has(pg, k) || pg[k] === null || pg[k] === undefined) continue;
    const mm = toMm(pg[k]);
    if (mm === null || mm < lo || mm > hi) bad("page." + k, pg[k], "length " + lo + "-" + hi + "mm"); else put("page", k, LEN.test(String(pg[k])) && !/[a-z]/i.test(String(pg[k])) ? pg[k] + "mm" : String(pg[k]));
  }
  if (has(pg, "columns") && pg.columns !== null && pg.columns !== undefined) {
    const n = pg.columns === "auto" ? "auto" : num(pg.columns);
    if (n === "auto" || (Number.isInteger(n) && n >= 1 && n <= 6)) put("page", "columns", n); else bad("page.columns", pg.columns, "1-6 or \"auto\"");
  }
  if (has(pg, "boxes") && pg.boxes !== null && pg.boxes !== undefined) { if (typeof pg.boxes === "boolean") put("page", "boxes", pg.boxes); else bad("page.boxes", pg.boxes, "boolean"); }
  for (const k of ["polish", "fill", "autoSpan"]) if (has(ft, k) && ft[k] !== null && ft[k] !== undefined) { if (typeof ft[k] === "boolean") put("fit", k, ft[k]); else bad("fit." + k, ft[k], "boolean"); }
  if (has(ft, "shuffleWindow") && ft.shuffleWindow !== null && ft.shuffleWindow !== undefined) { const n = num(ft.shuffleWindow); if (Number.isInteger(n) && n >= 0 && n <= 8) put("fit", "shuffleWindow", n); else bad("fit.shuffleWindow", ft.shuffleWindow, "integer 0-8"); }
  if (has(raw, "density") && raw.density !== null && raw.density !== undefined) { if (DENSITIES.includes(raw.density)) clean.density = raw.density; else bad("density", raw.density, "one of " + DENSITIES.join("/")); }
  return { clean, dropped };
}

const PROTECTED_VARIANTS = ["mono", "ink-saver", "dyslexia"], PROTECTED_PRESETS = ["mono-laser", "ink-saver", "high-contrast", "exam-booklet", "dyslexia"];
/** Why theme sync must stand down for this render (null = free to apply). */
function syncBlockedBy(d, opts) {
  const v = (opts.variants || []).find((x) => PROTECTED_VARIANTS.includes(x)); if (v) return "'" + v + "'";
  const p = d.theme && d.theme.preset; return PROTECTED_PRESETS.includes(p) && has(PRESETS, p) ? "'" + p + "'" : null;
}

/**
 * Apply theme sync + overrides to an already-normalised (copied) document, in place. Called by Prep.
 * Precedence: explicit render options > overrides > themeSync > the document. Returns the appearance report
 * ({themeSync?, overrides?}) or null when nothing was requested.
 */
export function applyAppearance(d, opts) {
  const rep = {};
  let sync = resolveThemeSync(opts.theme_sync);
  const guard = syncBlockedBy(d, opts); // print / accessibility variants win over decoration
  if (sync && sync.applied && guard) sync = { applied: false, reason: guard + " output keeps its own colours" };
  if (sync) {
    rep.themeSync = Object.assign({}, sync);
    if (sync.applied) { d.theme = d.theme || {}; d.theme.overrides = d.theme.overrides || {}; d.theme.overrides.palette = Object.assign({}, d.theme.overrides.palette, sync.palette); }
  }
  if (opts.overrides) {
    const { clean, dropped } = normalizeOverrides(opts.overrides);
    for (const grp of ["page", "fit"]) if (clean[grp]) d[grp] = Object.assign({}, d[grp], clean[grp]);
    rep.overrides = { applied: clean, dropped };
  }
  return Object.keys(rep).length ? rep : null;
}

// ------------------------------------------------------------------ 3. persisted settings
export const SETTINGS_KEY = "smgen_settings";
export const PERF_PRESETS = {
  default: {},
  // Measured on a 3-page, 3-column study sheet: fill ~70% of render time, polish ~25%; same page count, nicer tiling lost.
  fast: { fit: { fill: false, polish: false } },
  fastest: { fit: { fill: false, polish: false, autoSpan: false, shuffleWindow: 0 }, page: { columns: 3 } },
};

export function defaultSettings() {
  return {
    v: 1,
    themeSync: { enabled: false, paper: "theme" },
    overrides: { enabled: false, page: { margins: null, gutter: null, gap: null, boxPadding: null, columns: null, boxes: null }, density: null },
    performance: { preset: "default", fill: null, polish: null, shuffleWindow: null, autoSpan: null },
  };
}

/** Coerce arbitrary stored JSON into a valid settings object (unknown keys dropped, bad values reset to defaults). */
export function normalizeSettings(raw) {
  const d = defaultSettings(); if (!isObj(raw)) return d;
  if (isObj(raw.themeSync)) { d.themeSync.enabled = raw.themeSync.enabled === true; d.themeSync.paper = raw.themeSync.paper === "white" ? "white" : "theme"; }
  if (isObj(raw.overrides)) {
    d.overrides.enabled = raw.overrides.enabled === true;
    const { clean } = normalizeOverrides({ page: raw.overrides.page, density: raw.overrides.density });
    for (const k of Object.keys(d.overrides.page)) if (clean.page && has(clean.page, k)) d.overrides.page[k] = clean.page[k];
    if (clean.density) d.overrides.density = clean.density;
  }
  if (isObj(raw.performance)) {
    const p = raw.performance; d.performance.preset = has(PERF_PRESETS, p.preset) ? p.preset : "default";
    const { clean } = normalizeOverrides({ fit: { fill: p.fill, polish: p.polish, shuffleWindow: p.shuffleWindow, autoSpan: p.autoSpan } });
    for (const k of Object.keys(clean.fit || {})) d.performance[k] = clean.fit[k];
  }
  return d;
}

/** Settings -> render options ({themeSync, overrides}); spread under per-call options: render(doc, {...toRenderOptions(s), ...mine}). */
export function toRenderOptions(settings) {
  const s = normalizeSettings(settings), out = {};
  if (s.themeSync.enabled) out.themeSync = { paper: s.themeSync.paper };
  const base = PERF_PRESETS[s.performance.preset] || {}, ov = { page: Object.assign({}, base.page), fit: Object.assign({}, base.fit) };
  for (const k of ["fill", "polish", "shuffleWindow", "autoSpan"]) if (s.performance[k] !== null) ov.fit[k] = s.performance[k]; // custom beats the preset
  if (s.overrides.enabled) { for (const [k, v] of Object.entries(s.overrides.page)) if (v !== null) ov.page[k] = v; if (s.overrides.density) ov.density = s.overrides.density; }
  const n = normalizeOverrides(ov).clean;
  if (Object.keys(n).length) out.overrides = n;
  return out;
}

/** Load/save settings through any Storage-like object (defaults to localStorage; never throws). */
export function loadSettings(storage) {
  try { const st = storage || localStorage; return normalizeSettings(JSON.parse(st.getItem(SETTINGS_KEY) || "null")); } catch (e) { return defaultSettings(); }
}
export function saveSettings(settings, storage) {
  try { (storage || localStorage).setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(settings))); return true; } catch (e) { return false; }
}
