// node test/appearance.mjs   (after `npm run build`)  — SCIMA theme sync, render overrides, persisted settings.
import assert from "assert";
import fs from "fs";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const S = require("../dist/smgen.js"), A = S.appearance;
const REF = process.env.SMGEN_REF || new URL("./all.smgen.json", import.meta.url).pathname;
const doc = S.parse(fs.readFileSync(REF, "utf8"));
let n = 0; const t = (name, fn) => { try { fn(); n++; console.log("ok  ", name); } catch (e) { console.error("FAIL", name, "\n", e.stack); process.exitCode = 1; } };

// SCIMA's own presets (theme.js), copied for the contrast sweep
const PRESETS = {
  default: { bg: "#0B0F14", surface: "#121A24", text: "#FFFFFF", muted: "#B8C7D9", blue: "#5BCEFA", pink: "#F5A9B8" },
  midnight: { bg: "#0A0A12", surface: "#15151F", text: "#FFFFFF", muted: "#A9A9C0", blue: "#8B7CF6", pink: "#F472B6" },
  mint: { bg: "#0A1612", surface: "#102420", text: "#FFFFFF", muted: "#9FC9BC", blue: "#34D399", pink: "#A7F3D0" },
  sunset: { bg: "#1A0F0A", surface: "#241712", text: "#FFFFFF", muted: "#D9B8A9", blue: "#FB923C", pink: "#F87171" },
  light: { bg: "#F0F4FA", surface: "#FFFFFF", text: "#111827", muted: "#6B7280", blue: "#2563EB", pink: "#DB2777" },
  paper: { bg: "#F4F1EA", surface: "#FFFFFF", text: "#1F2937", muted: "#6B7280", blue: "#3B82F6", pink: "#EC4899" },
  highcontrast: { bg: "#000000", surface: "#111111", text: "#FFFFFF", muted: "#CCCCCC", blue: "#00FFFF", pink: "#FF69B4" },
};
const contrastOf = (a, b) => { const L = (h) => { const m = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; }; const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

t("palette: every SCIMA preset x paper mode keeps lint tokens >= 4.5:1 and ink readable on mark", () => {
  for (const [name, th] of Object.entries(PRESETS)) for (const paper of ["theme", "white"]) {
    const r = A.scimaPalette(th, { paper }), p = r.palette;
    for (const k of ["ink", "muted", "accent", "ok", "warn", "danger"]) assert(contrastOf(p[k], p.paper) >= 4.5 - 1e-9, `${name}/${paper}/${k} ${contrastOf(p[k], p.paper).toFixed(2)}`);
    assert(contrastOf(p.ink, p.mark) >= 4.5 - 1e-9, `${name}/${paper} ink on mark`);
    assert.strictEqual(r.dark, paper === "theme" && ["default", "midnight", "mint", "sunset", "highcontrast"].includes(name));
  }
});
t("palette: theme mode maps bg/text/blue and borderColor; white mode forces a white page", () => {
  const p = A.scimaPalette({ ...PRESETS.light, borderColor: "#abcdef" }).palette;
  assert.strictEqual(p.paper, "#f0f4fa"); assert.strictEqual(p.ink, "#111827"); assert.strictEqual(p.accent, "#2563eb"); assert.strictEqual(p.rule, "#abcdef");
  assert.strictEqual(A.scimaPalette(PRESETS.default, { paper: "white" }).palette.paper, "#ffffff");
});
t("palette: garbage in -> null / ignored, never throws", () => {
  assert.strictEqual(A.scimaPalette(null), null); assert.strictEqual(A.scimaPalette({ bg: "rgba(0,0,0,.5)", text: "red" }), null);
  assert.strictEqual(A.scimaPalette({ bg: "#000", text: "#zzzzzz", blue: "#fff" }).palette.paper, "#000000");
});
t("readScimaTheme: explicit > storage; schedule ignored (flagged) without host resolver", () => {
  assert.strictEqual(A.readScimaTheme({ theme: PRESETS.mint }).source, "explicit");
  const mem = { getItem: (k) => (k === "mf_state" ? JSON.stringify({ settings: { theme: PRESETS.sunset, themeSchedule: { enabled: true } } }) : null) };
  const r = A.readScimaTheme({ storage: mem }); assert.strictEqual(r.source, "storage"); assert.strictEqual(r.scheduleIgnored, true);
  globalThis.resolveScheduledTheme = () => PRESETS.light;
  assert.strictEqual(A.readScimaTheme({ storage: mem }).source, "schedule"); delete globalThis.resolveScheduledTheme;
  assert.strictEqual(A.readScimaTheme({ storage: { getItem: () => "{not json" } }), null);
});
t("render: themeSync recolours the PDF, changes bytes, is deterministic, reports, and leaves the authored doc + docSha untouched", () => {
  const before = JSON.stringify(doc), base = S.render(doc);
  const a = S.render(doc, { themeSync: { theme: PRESETS.default } }), b = S.render(doc, { themeSync: { theme: PRESETS.default } });
  assert.strictEqual(JSON.stringify(doc), before, "input mutated");
  assert.notStrictEqual(a.report.pdfSha256, base.report.pdfSha256); assert.strictEqual(a.report.pdfSha256, b.report.pdfSha256);
  assert.strictEqual(a.report.docSha256, base.report.docSha256); assert.strictEqual(a.pages, base.pages);
  assert.strictEqual(a.report.appearance.themeSync.applied, true); assert.strictEqual(a.report.appearance.themeSync.source, "explicit");
  assert(a.report.diagnostics.some((d) => d.code === "I_DARK_PAPER"));
  assert(!a.report.diagnostics.some((d) => d.code === "W_CONTRAST"), "sync introduced contrast warnings");
  const w = S.render(doc, { themeSync: { theme: PRESETS.default, paper: "white" } });
  assert(!w.report.diagnostics.some((d) => d.code === "I_DARK_PAPER"));
});
t("render: themeSync with no theme available is a harmless no-op with a reason", () => {
  const base = S.render(doc), r = S.render(doc, { themeSync: true });
  assert.strictEqual(r.report.pdfSha256, base.report.pdfSha256); assert.strictEqual(r.report.appearance.themeSync.applied, false); assert(r.report.appearance.themeSync.reason);
});
t("render: mono / ink-saver / dyslexia variants and print-safe presets win over themeSync", () => {
  for (const v of ["mono", "ink-saver", "dyslexia"]) {
    const r = S.render(doc, { themeSync: { theme: PRESETS.default }, variants: [v], draft: true }), m = S.render(doc, { variants: [v], draft: true });
    assert.strictEqual(r.report.pdfSha256, m.report.pdfSha256, v); assert.strictEqual(r.report.appearance.themeSync.applied, false); assert(/keeps its own colours/.test(r.report.appearance.themeSync.reason));
  }
  const hc = { ...doc, theme: { preset: "high-contrast" } };
  assert.strictEqual(S.render(hc, { themeSync: { theme: PRESETS.default }, draft: true }).report.pdfSha256, S.render(hc, { draft: true }).report.pdfSha256);
});
t("overrides: validation drops bad values with a reason, keeps good ones", () => {
  const { clean, dropped } = A.normalizeOverrides({ page: { margins: "6mm", gutter: 99, gap: "3", boxPadding: "x", columns: 9, boxes: "yes" }, fit: { polish: false, shuffleWindow: 2.5 }, density: "tiny" });
  assert.deepStrictEqual(clean, { page: { margins: "6mm", gap: "3mm" }, fit: { polish: false } });
  assert.deepStrictEqual(dropped.map((d) => d.path).sort(), ["density", "fit.shuffleWindow", "page.boxPadding", "page.boxes", "page.columns", "page.gutter"]);
  assert.deepStrictEqual(A.normalizeOverrides({ page: { margins: "4 6 8 10" } }).clean.page.margins, "4mm 6mm 8mm 10mm");
  assert.strictEqual(A.normalizeOverrides({ page: { margins: "1 2 3 4 5" } }).dropped.length, 1);
});
t("overrides: padding/margins/gutter change layout; document untouched; deterministic", () => {
  const before = JSON.stringify(doc), base = S.render(doc);
  const ov = { page: { boxPadding: "3mm", gap: "4mm", margins: "8mm", gutter: "6mm" } };
  const a = S.render(doc, { overrides: ov, draft: true }), b = S.render(doc, { overrides: ov, draft: true });
  assert.strictEqual(JSON.stringify(doc), before); assert.notStrictEqual(a.report.pdfSha256, base.report.pdfSha256); assert.strictEqual(a.report.pdfSha256, b.report.pdfSha256);
  assert.deepStrictEqual(a.report.appearance.overrides.applied, { page: { boxPadding: "3mm", gap: "4mm", margins: "8mm", gutter: "6mm" } });
  // narrower margins must give wider content: fit report sees a different used-fraction
  assert.notStrictEqual(a.report.fit.used, base.report.fit.used);
});
t("overrides: explicit per-call options beat overrides; columns/density honoured at engine level", () => {
  assert.strictEqual(S.render(doc, { overrides: { page: { columns: 2 } }, draft: true }).report.columns, 2);
  assert.strictEqual(S.render(doc, { overrides: { page: { columns: 2 } }, columns: 4, draft: true }).report.columns, 4);
  assert.strictEqual(S.render(doc, { overrides: { density: "dense" }, draft: true }).report.density, "dense");
  assert.strictEqual(S.render(doc, { overrides: { density: "dense" }, density: "compact", draft: true }).report.density, "compact");
});
t("overrides: performance flags match the equivalent per-call options byte-for-byte", () => {
  const viaOv = S.render(doc, { overrides: { fit: { polish: false, fill: false } }, draft: true }), viaOpt = S.render(doc, { polish: false, fill: false, draft: true });
  assert.strictEqual(viaOv.report.pdfSha256, viaOpt.report.pdfSha256);
});
t("fit(): reflects the same overrides as render()", () => {
  const r = S.render(doc, { overrides: { page: { margins: "8mm" } }, draft: true }), f = S.fit(doc, { overrides: { page: { margins: "8mm" } } });
  assert.strictEqual(f.used, r.report.fit.used);
});
t("settings: defaults are inert (no options, identical bytes)", () => {
  assert.deepStrictEqual(A.toRenderOptions(A.defaultSettings()), {});
  assert.strictEqual(S.render(doc, A.toRenderOptions(A.defaultSettings())).report.pdfSha256, S.render(doc).report.pdfSha256);
});
t("settings: disabled sections are ignored even when filled in; fast preset; custom beats preset", () => {
  const s = A.defaultSettings(); s.overrides.page.margins = "5mm"; s.themeSync.paper = "white";
  assert.deepStrictEqual(A.toRenderOptions(s), {});
  s.performance.preset = "fast"; assert.deepStrictEqual(A.toRenderOptions(s).overrides, { fit: { fill: false, polish: false } });
  s.performance.polish = true; assert.strictEqual(A.toRenderOptions(s).overrides.fit.polish, true);
  s.overrides.enabled = true; s.themeSync.enabled = true;
  const o = A.toRenderOptions(s); assert.strictEqual(o.overrides.page.margins, "5mm"); assert.deepStrictEqual(o.themeSync, { paper: "white" });
});
t("settings: hostile / stale stored JSON is coerced; load/save round-trips; storage failures never throw", () => {
  const junk = A.normalizeSettings({ themeSync: { enabled: "yes", paper: 7 }, overrides: { enabled: true, page: { margins: "-5mm", gap: "2mm", evil: 1 }, density: "x" }, performance: { preset: "nope", fill: "no", polish: false }, extra: 1 });
  assert.strictEqual(junk.themeSync.enabled, false); assert.strictEqual(junk.overrides.page.margins, null); assert.strictEqual(junk.overrides.page.gap, "2mm");
  assert.strictEqual(junk.performance.preset, "default"); assert.strictEqual(junk.performance.fill, null); assert.strictEqual(junk.performance.polish, false); assert(!("extra" in junk));
  const mem = {}, st = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const s = A.defaultSettings(); s.themeSync.enabled = true; assert(A.saveSettings(s, st)); assert.deepStrictEqual(A.loadSettings(st), s);
  assert.strictEqual(A.saveSettings(s, { setItem() { throw new Error("quota"); } }), false); assert.deepStrictEqual(A.loadSettings({ getItem() { throw new Error("x"); } }), A.defaultSettings());
});
t("QR on a dark themed page gets a light tile (still renders)", () => {
  const q = { smgen: "1.0", requires: ["core"], meta: { title: "q" }, blocks: [{ type: "qr", url: "https://example.com", label: "link" }] };
  const light = S.render(q), dark = S.render(q, { themeSync: { theme: PRESETS.default } });
  assert(light.pdf && dark.pdf); assert.notStrictEqual(light.report.pdfSha256, dark.report.pdfSha256);
});
console.log(`\n${n} passed`);
