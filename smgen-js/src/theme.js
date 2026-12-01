// theme.js — presets, design tokens, derived variants (mono, dyslexia), contrast math.
import { deepcopy, isObj, has, pyRound, f1 } from "./util.js";
import { parseLen } from "./core.js";

export const BASE_PAL = { paper: "#ffffff", ink: "#14181f", muted: "#4f5866", accent: "#1f6feb", ok: "#1a7f37", warn: "#8a5a00", danger: "#cf222e", mark: "#fff0a0", rule: "#c3c9d2" };
export const DENSITY = { comfortable: { font: 1.0, space: 1.0, lead: 1.0 }, compact: { font: 0.93, space: 0.72, lead: 0.97 }, dense: { font: 0.86, space: 0.5, lead: 0.94 } };
export const TONE_TOKEN = { tip: "ok", warn: "warn", trap: "danger", remember: "accent", exam: "accent", definition: "muted", ok: "ok", danger: "danger", accent: "accent", muted: "muted", ink: "ink", mark: "warn" };

const T = (fam, size, lead, scale) => ({ body: { family: fam, size, leading: lead }, display: { family: "Inter Tight", weight: 700 }, mono: { family: "JetBrains Mono" }, scale });
export const PRESETS = {
  clean: { palette: {}, type: T("Source Sans 3", "9.5pt", 1.3, 1.2), space: { unit: "2.2mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 2 }, density: "comfortable", print: {} },
  cram: { palette: {}, type: T("Source Sans 3", "8.2pt", 1.22, 1.15), space: { unit: "1.7mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 1.5 }, density: "compact", print: {} },
  notebook: { palette: { paper: "#fffdf3", rule: "#b9c9e8", accent: "#2457c5" }, type: T("Source Sans 3", "9.5pt", 1.35, 1.18), space: { unit: "2mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 1 }, density: "comfortable", print: { ruled: true } },
  blueprint: { palette: { paper: "#0d3b78", ink: "#f3f7ff", muted: "#c4d4ee", accent: "#7fd1ff", ok: "#8ff0a4", warn: "#ffd479", danger: "#ff9a9a", mark: "#2d62a8", rule: "#4f7cc0" }, type: T("Source Sans 3", "8.8pt", 1.28, 1.15), space: { unit: "1.9mm" }, rules: { hairline: "0.35pt", box: "0.7pt", radius: 0 }, density: "compact", print: {} },
  "mono-laser": { palette: { accent: "#222222", ok: "#333333", warn: "#444444", danger: "#111111", muted: "#444444", mark: "#e6e6e6", rule: "#999999" }, type: T("Source Sans 3", "8.6pt", 1.25, 1.15), space: { unit: "1.8mm" }, rules: { hairline: "0.35pt", box: "0.6pt", radius: 1 }, density: "compact", print: { monoSafe: true, patterns: true, inkBudget: 0.1 } },
  "ink-saver": { palette: { ink: "#1a1a1a", muted: "#505050", accent: "#303030", ok: "#3a3a3a", warn: "#444444", danger: "#222222", mark: "#ffffff", rule: "#a8a8a8" }, type: T("Source Sans 3", "8.6pt", 1.26, 1.15), space: { unit: "1.8mm" }, rules: { hairline: "0.3pt", box: "0.5pt", radius: 1 }, density: "compact", print: { inkSaver: true, monoSafe: true, patterns: true, inkBudget: 0.03 } },
  "high-contrast": { palette: { ink: "#000000", muted: "#222222", accent: "#0000b3", ok: "#005a1f", warn: "#6b3d00", danger: "#a00000", rule: "#000000" }, type: T("Source Sans 3", "10pt", 1.35, 1.2), space: { unit: "2.2mm" }, rules: { hairline: "0.5pt", box: "1pt", radius: 0 }, density: "comfortable", print: { minContrast: 7 } },
  dyslexia: { palette: { paper: "#fff9e8" }, type: T("Atkinson Hyperlegible", "10.5pt", 1.55, 1.2), space: { unit: "2.6mm" }, rules: { hairline: "0.4pt", box: "0.8pt", radius: 2 }, density: "comfortable", print: { noItalics: true, noJustify: true } },
  "exam-booklet": { palette: {}, type: T("Source Sans 3", "10pt", 1.35, 1.15), space: { unit: "2.4mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 0 }, density: "comfortable", print: { monoSafe: true, examBooklet: true } },
};

function merge(a, b) {
  for (const [k, v] of Object.entries(b || {})) { if (isObj(v) && isObj(a[k])) merge(a[k], v); else a[k] = deepcopy(v); }
  return a;
}
export function hexToRgb(h) {
  h = h.replace(/^#/, ""); if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255.0);
}
export function rgbToHex(rgb) { return "#" + rgb.map((c) => Math.max(0, Math.min(255, pyRound(c * 255))).toString(16).padStart(2, "0")).join(""); }
export function lum(rgb) { const f = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); const [r, g, b] = rgb.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export function contrast(h1, h2) { const a = lum(hexToRgb(h1)), b = lum(hexToRgb(h2)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
export function mix(h1, h2, t) { const a = hexToRgb(h1), b = hexToRgb(h2); return rgbToHex(a.map((x, i) => x * (1 - t) + b[i] * t)); }
export function darkenToContrast(fg, bg, need) {
  const target = lum(hexToRgb(bg)) > 0.4 ? "#000000" : "#ffffff";
  for (let i = 1; i <= 20; i++) { const c = mix(fg, target, i / 20.0); if (contrast(c, bg) >= need) return c; }
  return target;
}

export class Theme {
  constructor(docTheme = null, { mono = false, dyslexia = false, project = null, ink_saver = false } = {}) {
    const dt = deepcopy(docTheme || {});
    const name = dt.preset || "cram"; let base;
    if (has(PRESETS, name)) base = deepcopy(PRESETS[name]);
    else if (project && has(project.themes, name)) base = merge(deepcopy(PRESETS.clean), project.themes[name]);
    else base = deepcopy(PRESETS.cram);
    this.preset = name; this.known = has(PRESETS, name) || !!(project && has(project.themes, name));
    const body = {}; for (const k of ["palette", "type", "space", "rules", "density", "print"]) if (k in dt) body[k] = dt[k];
    merge(base, body); merge(base, dt.overrides);
    if (dyslexia) { merge(base, PRESETS.dyslexia); base.palette = Object.assign({}, base.palette); }
    let pal = Object.assign({}, BASE_PAL, base.palette || {});
    this.ink_saver = !!(ink_saver || (base.print || {}).inkSaver);
    this.mono = mono || this.ink_saver || !!((base.print || {}).monoSafe && name === "mono-laser");
    if (mono || ink_saver) pal = Theme._mono(pal);
    this.pal = pal; this.type = base.type; this.rules = base.rules || {}; this.print = base.print || {};
    if (mono || ink_saver) this.print = Object.assign({}, this.print, { patterns: true, monoSafe: true, inkSaver: this.ink_saver });
    this.density = base.density || "comfortable";
    this.unit_pt = parseLen((base.space || {}).unit || "2mm", { dflt: 5.0 });
    const sp = base.space || {};
    this.list_gap = parseFloat(has(sp, "list") ? sp.list : 0.75); this.list_indent = parseFloat(has(sp, "indent") ? sp.indent : 2.2);
    this.scale = parseFloat(has(this.type, "scale") ? this.type.scale : 1.15);
    this.body_pt = parseLen(this.type.body.size || "9pt", { dflt: 9.0 });
    this.leading = parseFloat(has(this.type.body, "leading") ? this.type.body.leading : 1.25);
    this.hair = parseLen(this.rules.hairline || "0.3pt", { dflt: 0.3 });
    this.box = parseLen(this.rules.box || "0.6pt", { dflt: 0.6 });
    this.radius = (has(this.rules, "radius") ? parseFloat(this.rules.radius) : 2) * 72 / 25.4;
    this.patterns = !!this.print.patterns; this.no_italics = !!this.print.noItalics; this.no_justify = !!this.print.noJustify;
    this.min_contrast = parseFloat(has(this.print, "minContrast") ? this.print.minContrast : 4.5);
    this.ink_budget = has(this.print, "inkBudget") ? this.print.inkBudget : null;
    this.overrides = dt.overrides || {}; this._cache = {};
  }
  static _mono(pal) {
    const out = {};
    for (const [k, v] of Object.entries(pal)) {
      const l = lum(hexToRgb(v)); let g = pyRound(Math.pow(l, 1 / 2.2) * 255);
      if (["accent", "ok", "warn", "danger"].includes(k)) g = Math.min(g, 70);
      if (k === "muted") g = Math.min(g, 85);
      const x = g.toString(16).padStart(2, "0"); out[k] = "#" + x + x + x;
    }
    out.paper = "#ffffff"; out.ink = "#111111"; return out;
  }
  hex(tok) {
    if (tok === null || tok === undefined) return null;
    if (has(this._cache, tok)) return this._cache[tok];
    const t = String(tok), k = t.indexOf("."), mod = k < 0 ? "" : t.slice(k + 1); let base = k < 0 ? t : t.slice(0, k), h;
    if (base.startsWith("#")) h = tok;
    else {
      if (!has(this.pal, base)) base = has(TONE_TOKEN, base) ? TONE_TOKEN[base] : "ink";
      h = this.pal[base];
      if (mod === "soft") h = this.ink_saver ? this.pal.paper : mix(h, this.pal.paper, 0.86);
      else if (mod === "mid") h = mix(h, this.pal.paper, this.ink_saver ? 0.62 : 0.55);
    }
    this._cache[tok] = h; return h;
  }
  color(tok) { if (tok === null || tok === undefined) return null; if (Array.isArray(tok)) return tok; return hexToRgb(this.hex(tok)); }
  tone(name) { return has(TONE_TOKEN, name) ? TONE_TOKEN[name] : has(this.pal, name) ? name : "accent"; }
  lint() {
    const out = [];
    for (const k of ["ink", "muted", "accent", "ok", "warn", "danger"]) {
      const r = contrast(this.pal[k], this.pal.paper);
      if (r < this.min_contrast) {
        const fx = darkenToContrast(this.pal[k], this.pal.paper, this.min_contrast);
        out.push({ code: "W_CONTRAST", severity: "warn", path: "/theme/overrides/palette/" + k, ratio: pyRound(r, 2), required: this.min_contrast,
          message: k + " on paper has contrast " + f1(r, 2) + " (< " + f1(this.min_contrast, 1) + ")", fix: { op: "add", path: "/theme/overrides/palette/" + k, value: fx } });
      }
    }
    if (this.hair < 0.25) out.push({ code: "W_HAIRLINE", severity: "warn", path: "/theme/rules/hairline", message: "hairline " + f1(this.hair, 2) + "pt is below 0.25pt and may not print" });
    return out;
  }
}
export const listPresets = () => Object.keys(PRESETS).sort();
