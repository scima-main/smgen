// blocks.js — Ctx (measurement/style context) and builders for core + study blocks. Each builder: (ctx, blk, w) -> Item.
import * as pdf from "./pdf.js";
import * as T from "./text.js";
import { parseLen, MM, SmgenError } from "./core.js";
import { Item, Para, Pen, vstack, grid, table, resolveCols } from "./gfx.js";
import { DENSITY, lum, hexToRgb } from "./theme.js";
import { matchingOrder, lk } from "./expand.js";
import { loadImage } from "./image.js";
import { qrEncode } from "./qr.js";
import { has, sum, maxOf, pyRound, f1, pyStr, textwrap, PyRandom, isStr, isObj, splitWs } from "./util.js";

const sw = pdf.stringWidth;
export const wbKey = (bid, density, scale) => bid + "|" + density + "|" + pyRound(scale, 3);

export class Ctx extends T.TextEnv {
  constructor(prep, density = "comfortable", scale = 1.0) {
    super();
    this.prep = prep; this.th = prep.theme; this.project = prep.project; this.fonts = prep.fonts;
    this.dens = DENSITY[density]; this.scale = scale; this.density = density;
    this.f_body = this.fonts.family(this.th.type.body.family || "DejaVu Sans")[0];
    this.f_mono = this.fonts.family((this.th.type.mono || {}).family || "DejaVu Sans Mono", true)[0];
    this.f_bold = this.f_body.endsWith("-r") ? this.f_body.slice(0, -2) + "-b" : this.f_body;
    if (!pdf.hasFont(this.f_bold)) this.f_bold = pdf.faceFor(this.f_body, true, false);
    this.minfont = prep.min_font; this.labels = prep.labels; this.policy = prep.policy; this.sources = prep.source_ids;
    this.cloze_show = ["inline", "margin"].includes(prep.policy); this.numbered = false; this.cur_blank = null; this.bid = null; this.in_block = 0;
    this.build = buildBlock;
  }
  label(bid, i, d) { return this.labels.has(lk(bid, i)) ? this.labels.get(lk(bid, i)) : d; }
  link(dest, markup) {
    this.prep.links_wanted.add(dest);
    if (this.prep.dead_links.has(dest)) return markup;
    return '<a href="#' + dest + '" color="' + this.th.hex("accent") + '">' + markup + "</a>";
  }
  qlink(label, bid) { return bid ? this.link(T.dest(bid), "<b>" + T.esc(label) + "</b>") : "<b>" + T.esc(label) + "</b>"; }
  key_link(label) { const k = this.prep.key_id; if (k && ["key", "rotate180"].includes(this.policy)) return this.link(T.dest(k), "<b>" + T.esc(label) + "</b>"); return "<b>" + T.esc(label) + "</b>"; }
  ref_markup(rid) { const lab = "<i>" + T.esc(this.prep.short_label(rid)) + "</i>"; return has(this.prep.byid, rid) ? this.link(T.dest(rid), lab) : lab; }
  page_markup(rid) { const pg = String(this.prep.page_of.has(rid) ? this.prep.page_of.get(rid) : "?"); return has(this.prep.byid, rid) ? this.link(T.dest(rid), pg) : pg; }
  eq_markup(rid) { const n = this.prep.fnum.get(rid); return n ? this.link(T.dest(rid), "(" + n + ")") : "(?)"; }
  term_markup(t, th) { this.term(t); const base = '<font color="' + th.hex("accent") + '"><b>' + t + "</b></font>"; return this.prep.has_glossary ? this.link(T.tdest(t), base) : base; }
  ref(rid) { return this.prep.short_label(rid); }
  page(rid) { return this.prep.page_of.has(rid) ? this.prep.page_of.get(rid) : "?"; }
  term(t) { this.prep.terms_seen.add(t); }
  blank_width() { return this.cur_blank; }
  size(spec = null, base = null) {
    const b = base || this.th.body_pt; let v;
    if (spec === null || spec === undefined) v = b;
    else if (typeof spec === "number") v = b * Math.pow(this.th.scale, spec);
    else if (/^[+-]\d+(\.\d+)?$/.test(String(spec))) v = b * Math.pow(this.th.scale, parseFloat(spec));
    else v = parseLen(spec, { em: b, dflt: b });
    return Math.max(this.minfont, v * this.dens.font * this.scale);
  }
  get body() { return this.size(); }
  sp(n = 1.0) { return this.th.unit_pt * n * this.dens.space * (0.55 + 0.45 * this.scale); }
  asc(size, bold = false) { return pdf.getAscent(bold ? this.f_bold : this.f_body) * size / 1000.0; }
  m(text) { return T.toMarkup(text, this.th, this, this.f_mono); }
  para(text, w, { size = null, bold = false, italic = false, color = "ink", align = "left", raw = false, leading = null, left = 0, first = 0, font = null } = {}) {
    if (color === "paper" && this.th.ink_saver) color = "ink";
    let sz = typeof size === "number" && size > 0 ? size : this.size(size);
    let mk = raw ? text : this.m(text);
    try {
      const fn = bold ? this.f_bold : (font || this.f_body), avail = Math.max(w, 8);
      // A single word that only just overflows the line is better shrunk a little than split mid-word.
      const widest = Math.max(0, ...splitWs(mk.replace(/<[^>]+>|&\w+;/g, "")).map((wd) => sw(wd, fn, sz)));
      if (widest > avail + 0.5 && widest <= (avail + 0.5) * 1.3) {
        const fit = sz * ((avail - 0.5) / widest) * 0.99;
        if (fit >= Math.max(this.minfont, sz * 0.75)) sz = fit;
      }
      if (splitWs(mk.replace(/<[^>]+>|&\w+;/g, "")).some((wd) => sw(wd, fn, sz) > avail + 0.5)) this.prep.wb.add(wbKey(this.bid, this.density, this.scale));
    } catch (e) { /* ignore */ }
    if (bold) mk = "<b>" + mk + "</b>";
    if (italic && !this.th.no_italics) mk = "<i>" + mk + "</i>";
    let al = align === "justify" || align === "right" || align === "center" ? align : "left";
    if (al === "justify" && this.th.no_justify) al = "left";
    const st = { fontName: font || this.f_body, fontSize: sz, leading: sz * (leading || this.th.leading) * this.dens.lead, textColor: this.th.color(color), alignment: al, leftIndent: left, firstLineIndent: first, splitLongWords: 1 };
    return new Para(mk, Math.max(w, 8), st);
  }
  text(text, w, o = {}) { const p = this.para(text, w, o); return new Item(p.h, (pen) => p.draw(pen, 0, 0), w); }
  answer_space(spec, dflt = 0.0) {
    const lg = this.body * 1.9;
    if (spec === null || spec === undefined) return [dflt, lg];
    const m = /^\s*(\d+)\s*lines?\s*$/.exec(String(spec));
    if (m) return [parseInt(m[1], 10) * lg, lg];
    return [parseLen(spec, { em: this.body, dflt }), lg];
  }
  space_item(spec, w, dflt = 0.0) {
    const [h, lg] = this.answer_space(spec, dflt);
    if (h <= 0) return null;
    return new Item(h, (pen) => { let y = lg; while (y <= h + 0.1) { pen.line(0, y, w, y, "rule", this.th.hair); y += lg; } }, w);
  }
  get show_answers() { return ["inline", "margin"].includes(this.policy); }
}

const toneC = (ctx, tone) => ctx.th.tone(tone || "accent");

export function boxed(ctx, w, inner, { pad = null, fill = null, stroke = "rule", sw: swd = null, bar = null, bar_idx = 0, dash = null, r = null } = {}) {
  pad = pad === null ? ctx.sp(1.0) : pad;
  const bw = bar ? ctx.sp(0.45) : 0;
  const it = inner(w - 2 * pad - bw), h = it.h + 2 * pad;
  const draw = (pen) => {
    pen.rect(0, 0, w, h, { fill, stroke, sw: swd || ctx.th.box * 0.7, r: r === null ? ctx.th.radius : r, dash });
    if (bar) { if (ctx.th.patterns) pen.hatch(0, 0, bw, h, bar_idx, bar); else pen.rect(0, 0, bw, h, { fill: bar }); }
    it.draw(pen.sub(pad + bw, pad));
  };
  return new Item(h, draw, w);
}
export const labelItem = (ctx, w, s, color = "muted", size = -1.0) => ctx.text(s, w, { size: parseFloat(size), bold: true, color });
const tx = (ctx, t, w, o) => ctx.text(t, w, o);
const wrapDraw = (p) => new Item(p.h, (pen) => p.draw(pen, 0, 0), null);

// ------------------------------------------------------------------ core prose
function headingSize(ctx, b, w, lvl) {
  const th = ctx.th, ratios = th.type.headings || {}, dflt = Math.pow(th.scale, { 1: 3, 2: 2, 3: 1, 4: 0 }[lvl]);
  let sz = b.size ? ctx.size(b.size) : ctx.size(null) * parseFloat(has(ratios, "h" + lvl) ? ratios["h" + lvl] : dflt);
  const g = ctx.prep.geom, ncols = Math.max(1, pyRound((w + g.gutter) / (g.colw + g.gutter))), boost = parseFloat(has(th.type, "headingSpanBoost") ? th.type.headingSpanBoost : 0.10);
  if (ncols > 1 && !b.size) sz *= 1 + boost * (ncols - 1);
  const words = splitWs(T.plain(b.text)); if (!words.length) words.push("");
  const lo = Math.max(ctx.minfont, sz * 0.62);
  while (sz > lo && maxOf(words.map((x) => sw(x, ctx.f_bold, sz))) > w - 1) sz *= 0.95;
  return Math.max(ctx.minfont, sz);
}
export function b_heading(ctx, b, w) {
  const lvl = parseInt(has(b, "level") ? b.level : 2, 10), sz = headingSize(ctx, b, w, lvl), txt = b.text;
  let num = b.number ? ctx.prep.hnum.get(b.id) : null; if (isStr(b.number)) num = b.number;
  let mk = ctx.m(txt); if (num) mk = num + "&nbsp;&nbsp;" + mk;
  const parts = [];
  if (b.eyebrow) parts.push(ctx.text(String(b.eyebrow).toUpperCase(), w, { size: ctx.body * 0.78, bold: true, color: "muted" }));
  const p = ctx.para(mk, w, { size: parseFloat(sz), bold: true, color: lvl <= 2 ? "accent" : "ink", raw: true, leading: 1.12, font: ctx.f_bold });
  parts.push(new Item(p.h, (pen) => p.draw(pen, 0, 0), w));
  const rule = has(b, "rule") ? b.rule : lvl <= 2, inner = vstack(parts, ctx.sp(0.15)), h = inner.h + (rule ? ctx.sp(0.4) : 0);
  const draw = (pen) => { inner.draw(pen); if (rule) pen.line(0, inner.h + ctx.sp(0.2), w, inner.h + ctx.sp(0.2), lvl === 1 ? "accent" : "rule", ctx.th.hair * (lvl === 1 ? 3 : 2)); };
  return new Item(h, draw, w, [lvl, T.plain(txt)]);
}
export function b_paragraph(ctx, b, w) {
  const st = b.style || {}, ind = parseLen(b.indent, { em: ctx.body, dflt: 0 });
  return ctx.text(b.text, w, { size: b.size || st.size || null, leading: b.leading || null, align: b.align || st.align || "left", first: ind });
}
export function b_quote(ctx, b, w) {
  const inner = (iw) => { const parts = [ctx.text(b.text, iw, { italic: true, color: "ink" })]; if (b.attribution) parts.push(ctx.text("— " + b.attribution, iw, { size: -1.0, color: "muted", align: "right" })); return vstack(parts, ctx.sp(0.3)); };
  return boxed(ctx, w, inner, { pad: ctx.sp(0.6), stroke: null, bar: toneC(ctx, b.tone || "muted") });
}
export function b_code(ctx, b, w) {
  const sz = ctx.size(-1.0) * 0.95, cw = sw("0", ctx.f_mono, sz), pad = ctx.sp(0.7), gut = b.lineNumbers ? cw * 3 : 0;
  const maxc = Math.max(8, Math.trunc((w - 2 * pad - gut) / cw)), lines = [];
  for (const ln of b.text.replace(/\n+$/, "").split("\n")) { const wr = textwrap(ln.replace(/\t/g, "    "), maxc); lines.push(wr.length ? wr : [""]); }
  const lead = sz * 1.25, hl = new Set(b.highlightLines || []), nl = sum(lines.map((x) => x.length)), h = nl * lead + 2 * pad;
  const draw = (pen) => {
    pen.rect(0, 0, w, h, { fill: "muted.soft", stroke: "rule", sw: ctx.th.hair, r: ctx.th.radius });
    let y = pad;
    lines.forEach((wl, i) => wl.forEach((s, k) => {
      if (hl.has(i + 1)) pen.rect(pad / 2, y, w - pad, lead, { fill: "mark" });
      if (gut && k === 0) pen.text(pad + gut - cw, y + sz, String(i + 1), ctx.f_mono, sz, "muted", "r");
      pen.text(pad + gut, y + sz, s, ctx.f_mono, sz, "ink"); y += lead;
    }));
  };
  return new Item(h, draw, w);
}
export function b_formula(ctx, b, w) {
  const mk = T.texToMarkup(b.math, null, ctx), num = ctx.prep.fnum.get(b.id), iw = w - (num ? ctx.sp(2.5) : 0);
  const p = ctx.para(mk, iw, { size: ctx.size(1.0), align: "center", raw: true });
  const parts = [new Item(p.h, (pen) => p.draw(pen, 0, 0), iw)];
  if (b.where) parts.push(ctx.text(b.where.map((v) => "<b>" + T.esc(v.sym) + "</b> = " + ctx.m(v.meaning || "") + (v.unit ? " (" + T.esc(v.unit) + ")" : "")).join("; "), iw, { size: -1.0, color: "muted", raw: true, align: "center" }));
  if (b.uses) parts.push(ctx.text("using " + b.uses.map((i) => ctx.eq_markup(i)).join(", "), iw, { size: -1.0, color: "muted", raw: true, align: "center" }));
  if (b.note) parts.push(ctx.text(b.note, iw, { size: -1.0, italic: true, color: "muted", align: "center" }));
  const inner = vstack(parts, ctx.sp(0.3));
  const draw = (pen) => { inner.draw(pen); if (num) pen.text(w, ctx.asc(ctx.body) + 2, "(" + num + ")", ctx.f_body, ctx.body, "accent", "r"); };
  return new Item(inner.h, draw, w);
}
const CALL = { tip: ["TIP", "✓"], warn: ["WARNING", "⚠"], trap: ["TRAP", "✗"], remember: ["REMEMBER", "★"], exam: ["EXAM", "✎"], definition: ["DEFINITION", "≡"] };
const DASH = { tip: null, warn: [3, 1.5], trap: [1.2, 1.2], remember: null, exam: [5, 1.5], definition: [0.8, 1.6] };
export function b_callout(ctx, b, w) {
  const tone = b.tone || "remember", [lab, glyph] = CALL[tone] || CALL.remember, tc = toneC(ctx, tone), title = b.title || lab, ic = b.icon;
  const icon = ic ? ({ star: "★", check: "✓", warn: "⚠", pencil: "✎", cross: "✗" }[ic] || ic) : glyph;
  const inner = (iw) => { const parts = [ctx.text(icon + " " + T.esc(title), iw, { bold: true, color: tc, raw: true })]; if (b.text) parts.push(ctx.text(b.text, iw)); return vstack(parts, ctx.sp(0.25)); };
  return boxed(ctx, w, inner, { fill: tc + ".soft", stroke: tc + ".mid", bar: tc, bar_idx: Object.keys(CALL).indexOf(tone) >= 0 ? Object.keys(CALL).indexOf(tone) : 0, dash: ctx.th.patterns ? DASH[tone] || null : null });
}
export const b_caption = (ctx, b, w) => ctx.text(b.text, w, { size: -1.0, italic: true, color: "muted" });
export const b_footnote = (ctx, b, w) => ctx.text(b.text, w, { size: -1.5, color: "muted" });
export function b_divider(ctx, b, w) {
  const st = b.style || {}, d = st.dash ? splitWs(st.dash).map(parseFloat) : null;
  return new Item(ctx.sp(0.6), (pen) => pen.line(0, ctx.sp(0.3), w, ctx.sp(0.3), st.stroke || "rule", ctx.th.hair * 1.5, d), w);
}
export const b_spacer = (ctx, b, w) => new Item(parseLen(has(b, "height") ? b.height : "4mm", { em: ctx.body, dflt: ctx.sp(1) }), null, w);

// ------------------------------------------------------------------ lists
const alpha = (n) => (n < 27 ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : String(n));
const roman = (n) => { let o = ""; for (const [v, s] of [[10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]) while (n >= v) { o += s; n -= v; } return o; };
const circ = (n) => (n >= 1 && n <= 20 ? String.fromCharCode(0x2460 + n - 1) : String(n));
const NUMFMT = { decimal: (n) => n + ".", alpha: (n) => alpha(n) + ".", roman: (n) => roman(n) + ".", circled: circ };

function listRows(ctx, items, w, markerFn, isNum = false, depth = 0, indent = null, mw = null) {
  const ind = indent || ctx.sp(ctx.th.list_indent * 1.1);
  mw = mw || ctx.sp(!isNum ? ctx.th.list_indent : ctx.th.list_indent * 1.35);
  let rows = [];
  items.forEach((it, i) => {
    const txt = isObj(it) ? (has(it, "text") ? it.text : "") : it, x = depth * ind;
    rows.push([x, markerFn(depth, i), ctx.text(txt, w - x - mw), mw]);
    if (isObj(it) && it.children && depth < 2) rows = rows.concat(listRows(ctx, it.children, w, markerFn, isNum, depth + 1, ind, mw));
  });
  return rows;
}
function rowsItem(ctx, rows, w, gap, markerColor = "accent") {
  const ys = []; let y = 0; for (const r of rows) { ys.push(y); y += r[2].h + gap; }
  const h = Math.max(0, y - gap);
  const draw = (pen) => rows.forEach(([x, mk, it, mw], i) => { if (mk) pen.text(x, ys[i] + ctx.asc(ctx.body), mk, ctx.f_bold, ctx.body, markerColor); it.draw(pen.sub(x + mw, ys[i])); });
  return new Item(h, draw, w);
}
export function b_bullets(ctx, b, w) {
  const mk = b.marker || "dot";
  const glyph = { dot: ["•", "–", "›"], dash: ["–", "–", "–"], check: ["✓", "✓", "✓"], arrow: ["→", "›", "›"], none: ["", "", ""], icon: new Array(3).fill(b.icon || "★") }[mk];
  return rowsItem(ctx, listRows(ctx, b.items, w, (d) => glyph[Math.min(d, 2)]), w, ctx.sp(ctx.th.list_gap * (b.dense ? 0.5 : 1.0)));
}
export function b_numbered(ctx, b, w) {
  const fmt = NUMFMT[(b.style || {}).kind || "decimal"], start = has(b, "start") ? b.start : 1;
  return rowsItem(ctx, listRows(ctx, b.items, w, (d, i) => (d === 0 ? fmt(start + i) : "–"), true), w, ctx.sp(ctx.th.list_gap * (b.dense ? 0.5 : 1.0)));
}
export function b_outline(ctx, b, w) { const g = ["▸", "–", "·"]; return rowsItem(ctx, listRows(ctx, b.items, w, (d) => g[Math.min(d, 2)]), w, ctx.sp(ctx.th.list_gap * 0.8)); }
export function b_checklist(ctx, b, w) {
  const sz = ctx.body * 0.8, parts = [];
  for (const it of b.items) {
    const [txt, chk] = isObj(it) ? [has(it, "text") ? it.text : "", !!it.checked] : [it, !!b.checked];
    const t = ctx.text(txt, w - sz * 1.9), sp = ctx.space_item(has(b, "answerSpace") ? b.answerSpace : null, w - sz * 1.9), inner = vstack([t, sp], ctx.sp(0.2));
    const draw = (pen) => {
      pen.rect(0, ctx.asc(ctx.body) - sz * 0.85, sz, sz, { stroke: "ink", sw: ctx.th.hair * 2, r: 0.6 });
      if (chk) { const y0 = ctx.asc(ctx.body) - sz * 0.85; pen.line(sz * 0.2, y0 + sz * 0.5, sz * 0.42, y0 + sz * 0.78, "ok", 1.0); pen.line(sz * 0.42, y0 + sz * 0.78, sz * 0.85, y0 + sz * 0.15, "ok", 1.0); }
      inner.draw(pen.sub(sz * 1.9, 0));
    };
    parts.push(new Item(inner.h, draw, w));
  }
  return vstack(parts, ctx.sp(ctx.th.list_gap * 0.9));
}
export function b_steps(ctx, b, w) {
  const items = b.items, n = items.length, r = ctx.body * 0.75;
  const parts = (it) => (isObj(it) ? [it.title, it.text] : [null, it]);
  if ((b.orient || "v") === "h") {
    const cw = (w - ctx.sp(0.6) * (n - 1)) / n, cells = [];
    items.forEach((it) => { const [t, x] = parts(it); cells.push(vstack([t ? ctx.text(t, cw, { bold: true }) : null, x ? ctx.text(x, cw, { size: -0.5 }) : null], ctx.sp(0.2))); });
    const hh = maxOf(cells.map((c) => c.h)) + r * 2 + ctx.sp(0.5);
    const draw = (pen) => cells.forEach((c, i) => {
      const x0 = i * (cw + ctx.sp(0.6));
      pen.ellipse(x0 + r, r, r, r, { fill: "accent" }); pen.text(x0 + r, r + ctx.body * 0.33, String(i + 1), ctx.f_bold, ctx.body * 0.9, "paper", "c");
      if ((has(b, "arrows") ? b.arrows : true) && i < n - 1) pen.arrow(x0 + 2 * r + 2, r, x0 + cw + ctx.sp(0.6) - 1, r, "muted", 0.7, 3);
      c.draw(pen.sub(x0, 2 * r + ctx.sp(0.5)));
    });
    return new Item(hh, draw, w);
  }
  const rows = items.map((it) => { const [t, x] = parts(it); return vstack([t ? ctx.text(t, w - 2 * r - ctx.sp(0.6), { bold: true }) : null, x ? ctx.text(x, w - 2 * r - ctx.sp(0.6)) : null], ctx.sp(0.1)); });
  const gap = ctx.sp(0.6), ys = []; let y = 0; for (const rr of rows) { ys.push(y); y += Math.max(rr.h, 2 * r) + gap; }
  const draw = (pen) => rows.forEach((rr, i) => {
    const yy = ys[i];
    pen.ellipse(r, yy + r, r, r, { fill: "accent" }); pen.text(r, yy + r + ctx.body * 0.33, String(i + 1), ctx.f_bold, ctx.body * 0.9, "paper", "c");
    if ((has(b, "arrows") ? b.arrows : true) && i < rows.length - 1) pen.line(r, yy + 2 * r, r, ys[i + 1], "accent.mid", 1.0);
    rr.draw(pen.sub(2 * r + ctx.sp(0.6), yy));
  });
  return new Item(Math.max(0, y - gap), draw, w);
}
export function b_terms(ctx, b, w) {
  const lay = (b.layout || {}).mode || "stacked";
  const extra = (it) => { let s = ""; if (it.unit) s += ' <font color="' + ctx.th.hex("muted") + '">[' + T.esc(it.unit) + "]</font>"; if (it.example) s += '<br/><font color="' + ctx.th.hex("muted") + '"><i>e.g. ' + ctx.m(it.example) + "</i></font>"; return s; };
  if (lay === "two-col") return table(ctx, w, b.items.map((it) => [ctx.m(it.term), ctx.m(it.def) + extra(it)]), { colspec: ["32%", "68%"], header: false, bold_first: true });
  const parts = [];
  for (const it of b.items) {
    if (lay === "inline") parts.push(ctx.text("<b>" + ctx.m(it.term) + "</b> — " + ctx.m(it.def) + extra(it), w, { raw: true }));
    else { const inner = vstack([ctx.text(it.term, w, { bold: true, color: "accent" }), ctx.text(ctx.m(it.def) + extra(it), w - ctx.sp(1), { raw: true })], ctx.sp(0.05)); parts.push(new Item(inner.h, (pen) => inner.draw(pen), w)); }
  }
  return vstack(parts, ctx.sp(ctx.th.list_gap));
}
export function b_kv(ctx, b, w) {
  const cols = b.cols || 1, items = b.items, rows = [];
  for (let i = 0; i < items.length; i += cols) { const r = []; for (const it of items.slice(i, i + cols)) r.push('<font color="' + ctx.th.hex("muted") + '"><b>' + ctx.m(it.k) + "</b></font>", ctx.m(it.v)); rows.push(r); }
  return table(ctx, w, rows, { header: false, zebra: true });
}

// ------------------------------------------------------------------ study presets
const mutedSpan = (ctx, s) => ' <font color="' + ctx.th.hex("muted") + '">' + s + "</font>";
export function b_objectives(ctx, b, w) {
  return boxed(ctx, w, (iw) => {
    const parts = [labelItem(ctx, iw, "OBJECTIVES", "accent")];
    for (const it of b.items) {
      const txt = isStr(it) ? it : it.text, bloom = isObj(it) ? it.bloom : null;
      parts.push(ctx.text("☐&nbsp;&nbsp;" + ctx.m(txt) + (bloom ? ' <font color="' + ctx.th.hex("muted") + '"><b>[' + T.esc(bloom) + "]</b></font>" : ""), iw, { raw: true }));
    }
    return vstack(parts, ctx.sp(ctx.th.list_gap * 0.8));
  }, { fill: "accent.soft", stroke: "accent.mid" });
}
export function b_summaryBox(ctx, b, w) {
  const inner = (iw) => {
    const parts = [labelItem(ctx, iw, (b.title || "MUST KNOW").toUpperCase(), "accent")];
    if (b.text) parts.push(ctx.text(b.text, iw));
    const items = (b.items || []).slice(0, b.maxItems || 99);
    if (items.length) parts.push(rowsItem(ctx, listRows(ctx, items, iw, () => "▸"), iw, ctx.sp(ctx.th.list_gap * 0.8)));
    return vstack(parts, ctx.sp(0.5));
  };
  return boxed(ctx, w, inner, { fill: "paper", stroke: "accent", sw: ctx.th.box * 1.4 });
}
export function b_flashcards(ctx, b, w) {
  const cards = b.cards, reveal = b.reveal || (ctx.show_answers ? "both" : "front"), cols = b.cols || Math.max(1, Math.min(4, Math.trunc(w / (32 * MM)))), gap = ctx.sp(0.5), cw = (w - gap * (cols - 1)) / cols, its = [];
  cards.forEach((c, i) => {
    const lab = ctx.label(b.id, i, "F" + (i + 1));
    const inner = (iw) => {
      const parts = [ctx.text('<font color="' + ctx.th.hex("muted") + '">' + lab + "</font>  " + ctx.m(c.front), iw, { bold: true, raw: true })];
      if (c.hint) parts.push(ctx.text(c.hint, iw, { size: -1.0, italic: true, color: "muted" }));
      if (reveal === "both" || reveal === "split") parts.push(ctx.text(c.back, iw, { color: "accent" }));
      return vstack(parts, ctx.sp(0.35));
    };
    its.push(boxed(ctx, cw, inner, { dash: reveal === "split" ? [2, 2] : null }));
  });
  const rows = []; for (let i = 0; i < its.length; i += cols) rows.push(its.slice(i, i + cols));
  const rh = rows.map((r) => maxOf(r.map((x) => x.h))), h = sum(rh) + gap * (rows.length - 1);
  const draw = (pen) => { let y = 0; rows.forEach((r, ri) => { r.forEach((it, j) => it.draw(pen.sub(j * (cw + gap), y))); y += rh[ri] + gap; }); };
  return new Item(h, draw, w);
}
const indent = (it, dx) => new Item(it.h, (pen) => it.draw(pen.sub(dx, 0)), it.w);
export function b_qa(ctx, b, w) {
  const parts = [];
  b.items.forEach((it, i) => {
    const lab = ctx.label(b.id, i, "Q" + (i + 1));
    let mk = ctx.key_link(lab) + "  " + ctx.m(it.q);
    if (it.marks) mk += ' <font color="' + ctx.th.hex("muted") + '">[' + it.marks + "]</font>";
    const seg = [ctx.text(mk, w, { raw: true })];
    if (it.a !== undefined && it.a !== null && ctx.show_answers) {
      const small = ctx.policy === "margin";
      seg.push(indent(ctx.text("<b>A:</b> " + ctx.m(it.a), w - ctx.sp(1), { raw: true, color: small ? "muted" : "accent", size: small ? -0.5 : null }), ctx.sp(1)));
    } else if (ctx.policy === "hidden" || b.answerSpace) {
      const sp = ctx.space_item(has(b, "answerSpace") ? b.answerSpace : null, w, ctx.policy === "hidden" ? ctx.answer_space("2 lines")[0] : 0);
      if (sp) seg.push(sp);
    }
    parts.push(vstack(seg, ctx.sp(0.3)));
  });
  return vstack(parts, ctx.sp(ctx.th.list_gap * 1.3));
}
export function b_cloze(ctx, b, w) {
  ctx.cur_blank = null;
  if (b.blankWidth) ctx.cur_blank = Math.max(4, parseLen(b.blankWidth, { em: ctx.body, dflt: 40 }) / (ctx.body * 0.5));
  ctx.numbered = !!b.numbered;
  const body = ctx.text(b.text, w); ctx.cur_blank = null; ctx.numbered = false;
  const parts = [body];
  if (b.wordBank && !ctx.show_answers) {
    const ans = [...(Array.isArray(b.text) ? T.inlineToMd(b.text) : b.text).matchAll(/\{\{c\d+::(.+?)\}\}/g)].map((m) => m[1]);
    new PyRandom(ctx.prep.seed).shuffle(ans);
    parts.push(boxed(ctx, w, (iw) => ctx.text("<b>Word bank:</b>  " + ans.map((a) => T.esc(T.plain(a))).join("  ·  "), iw, { size: -0.5, raw: true }), { fill: "muted.soft", stroke: null, pad: ctx.sp(0.5) }));
  }
  const sp = ctx.space_item(has(b, "answerSpace") ? b.answerSpace : null, w); if (sp) parts.push(sp);
  return vstack(parts, ctx.sp(0.4));
}
const marksTag = (ctx, m) => ' <font color="' + ctx.th.hex("muted") + '">[' + m + "]</font>";
export function b_practice(ctx, b, w) {
  const parts = [];
  b.problems.forEach((pr, i) => {
    const lab = ctx.label(b.id, i, "P" + (i + 1)), mk = ctx.key_link(lab) + "  " + ctx.m(pr.stem) + (pr.marks ? marksTag(ctx, pr.marks) : "");
    const seg = [ctx.text(mk, w, { raw: true })];
    (pr.parts || []).forEach((pt, j) => {
      const l2 = pt.label || String.fromCharCode(97 + j), m2 = "(" + l2 + ") " + ctx.m(pt.text) + (pt.marks ? marksTag(ctx, pt.marks) : "");
      seg.push(indent(ctx.text(m2, w - ctx.sp(1.5), { raw: true }), ctx.sp(1.5)));
      if (pt.solution !== undefined && pt.solution !== null && (ctx.show_answers || b.showSolution)) seg.push(indent(ctx.text("<b>Sol:</b> " + ctx.m(pt.solution), w - ctx.sp(3), { raw: true, color: "accent", size: -0.5 }), ctx.sp(3)));
    });
    if (pr.solution !== undefined && pr.solution !== null && (ctx.show_answers || b.showSolution)) {
      seg.push(indent(ctx.text("<b>Solution:</b> " + ctx.m(pr.solution), w - ctx.sp(1.5), { raw: true, color: "accent" }), ctx.sp(1.5)));
      if (pr.rubric) seg.push(indent(ctx.text("Rubric: " + ctx.m(pr.rubric), w - ctx.sp(1.5), { raw: true, color: "muted", size: -1.0 }), ctx.sp(1.5)));
    } else if (ctx.policy === "hidden") {
      const sp = ctx.space_item(Math.max(1, pr.marks || 2) + " lines", w); if (sp) seg.push(sp);
    }
    parts.push(vstack(seg, ctx.sp(0.35)));
  });
  return vstack(parts, ctx.sp(ctx.th.list_gap * 1.4));
}
export function b_workedExample(ctx, b, w) {
  const inner = (iw) => {
    const parts = [labelItem(ctx, iw, (b.title || "WORKED EXAMPLE").toUpperCase(), "accent")];
    if (b.given) parts.push(ctx.text("<b>Given:</b> " + ctx.m(b.given), iw, { raw: true }));
    if (b.find) parts.push(ctx.text("<b>Find:</b> " + ctx.m(b.find), iw, { raw: true }));
    const rows = [["#", "Do", "Why"]];
    b.steps.forEach((s, i) => rows.push([String(i + 1), ctx.m(s.do) + (s.math ? "<br/>" + T.texToMarkup(s.math, null, ctx) : ""), "<i>" + ctx.m(s.why || "") + "</i>"]));
    parts.push(table(ctx, iw, rows, { colspec: ["7mm", "50%", "auto"], size: -0.5, header_fill: "paper" }));
    if (b.check) parts.push(ctx.text("<b>Check:</b> " + ctx.m(b.check), iw, { raw: true, color: "ok" }));
    return vstack(parts, ctx.sp(0.35));
  };
  return boxed(ctx, w, inner, { fill: "paper", stroke: "accent.mid" });
}
function glyphCell(ctx, v, mode) {
  if (mode !== "text") { if (v === "check") return '<font color="' + ctx.th.hex("ok") + '"><b>✓</b></font>'; if (v === "cross") return '<font color="' + ctx.th.hex("danger") + '"><b>✗</b></font>'; }
  return ctx.m(v);
}
export function b_comparison(ctx, b, w) {
  const cols = b.cols, mode = b.marks || "check"; let hl = b.highlight;
  if (isStr(hl)) hl = cols.includes(hl) ? cols.indexOf(hl) + 1 : null; else if (typeof hl === "number") hl += 1; else hl = null;
  const rows = [[""].concat(cols.map((c) => ctx.m(c)))], fills = {};
  for (const r of b.rows) { const vals = r.values.concat(new Array(Math.max(0, cols.length - r.values.length)).fill("")); rows.push([ctx.m(r.feature)].concat(vals.slice(0, cols.length).map((v) => glyphCell(ctx, v, mode)))); }
  if (b.verdict) { rows.push(["<b>Verdict</b>"].concat(b.verdict.map((v) => "<b>" + ctx.m(v) + "</b>"))); fills[rows.length - 1] = "accent.soft"; }
  return table(ctx, w, rows, { colspec: ["30%"].concat(cols.map(() => null)), aligns: ["left"].concat(cols.map(() => "center")), hl_col: hl, bold_first: true, rowfills: fills, weights: [10].concat(cols.map(() => 8)) });
}
export function b_cheatTable(ctx, b, w) {
  const cols = b.columns, rows = [cols.map((c) => ctx.m(has(c, "label") ? c.label : c.key))];
  if (b.units) { const u = b.units; rows.push(cols.map((c, i) => '<font color="' + ctx.th.hex("muted") + '"><i>' + T.esc(pyStr(isObj(u) ? (has(u, c.key) ? u[c.key] : "") : (i < u.length ? u[i] : ""))) + "</i></font>")); }
  for (const r of b.rows) {
    const vals = isObj(r) ? cols.map((c) => (has(r, c.key) ? r[c.key] : "")) : r.concat(new Array(Math.max(0, cols.length - r.length)).fill(""));
    rows.push(vals.slice(0, cols.length).map((v, i) => (cols[i].role === "key" ? "<b>" + ctx.m(pyStr(v)) + "</b>" : ctx.m(pyStr(v)))));
  }
  return table(ctx, w, rows, { colspec: cols.map((c) => (has(c, "width") ? c.width : null)), aligns: cols.map((c) => c.align || "left"), zebra: has(b, "zebra") ? b.zebra : true, size: -0.5 });
}
export function b_formulaCard(ctx, b, w) {
  const inner = (iw) => {
    const parts = []; if (b.title) parts.push(labelItem(ctx, iw, b.title.toUpperCase(), "accent"));
    const num = ctx.prep.fnum.get(b.id), p = ctx.para(T.texToMarkup(b.math, null, ctx), iw - (num ? ctx.sp(2.5) : 0), { size: ctx.size(1.0), align: "center", raw: true });
    parts.push(new Item(p.h, (pen) => { p.draw(pen, 0, 0); if (num) pen.text(iw, ctx.asc(ctx.body) + 2, "(" + num + ")", ctx.f_body, ctx.body, "accent", "r"); }, iw));
    if (b.vars) parts.push(table(ctx, iw, b.vars.map((v) => ["<b>" + T.esc(v.sym) + "</b>", ctx.m(v.meaning || ""), T.esc(v.unit || "")]), { colspec: ["14%", "auto", "22%"], header: false, size: -0.5, zebra: true }));
    if (b.useWhen) parts.push(ctx.text("<b>Use when:</b> " + ctx.m(b.useWhen), iw, { raw: true, size: -0.5 }));
    if (b.pitfall) parts.push(ctx.text("<b>⚠ Pitfall:</b> " + ctx.m(b.pitfall), iw, { raw: true, size: -0.5, color: "danger" }));
    if (b.example) parts.push(ctx.text("<i>e.g. " + ctx.m(b.example) + "</i>", iw, { raw: true, size: -0.5, color: "muted" }));
    return vstack(parts, ctx.sp(0.35));
  };
  return boxed(ctx, w, inner, { fill: "paper", stroke: "accent.mid" });
}
export function b_mnemonic(ctx, b, w) {
  const Ls = b.letters, n = Ls.length, cols = Math.max(1, Math.min(n, Math.trunc(w / (20 * MM)))), gap = ctx.sp(0.4), cw = (w - gap * (cols - 1)) / cols, cells = [];
  for (const l of Ls) {
    const big = ctx.size(2.0), ex = ctx.text(l.expands || "", cw - 2, { size: -0.5, align: "center" }), h = big * 1.15 + ex.h + ctx.sp(0.5);
    cells.push(new Item(h, (pen) => {
      pen.rect(0, 0, cw, h, { fill: "accent.soft", stroke: "accent.mid", sw: ctx.th.hair, r: ctx.th.radius });
      pen.text(cw / 2, big * 0.95 + ctx.sp(0.2), T.fallback(l.char), ctx.f_bold, big, "accent", "c"); ex.draw(pen.sub(1, big * 1.15 + ctx.sp(0.3)));
    }, cw));
  }
  const parts = []; if (b.title) parts.push(labelItem(ctx, w, b.title.toUpperCase(), "accent"));
  parts.push(grid(cells, new Array(cols).fill(cw), gap, gap));
  if (b.phrase) parts.push(ctx.text(b.phrase, w, { italic: true, align: "center" }));
  return vstack(parts, ctx.sp(0.4));
}
export function b_tileGrid(ctx, b, w) {
  const cols = b.cols || 6, asp = b.aspect || 1.0, gap = ctx.sp(0.25), cw = (w - gap * (cols - 1)) / cols, ch = cw / asp;
  const mk = (t) => {
    const tc = toneC(ctx, t.tone || "accent");
    return new Item(ch, (pen) => {
      pen.rect(0, 0, cw, ch, { fill: tc + ".soft", stroke: tc, sw: ctx.th.hair * 2, r: ctx.th.radius * 0.6 });
      if (t.number !== undefined && t.number !== null) pen.text(2, ctx.body * 0.75 + 1, pyStr(t.number), ctx.f_body, ctx.body * 0.7, "muted");
      const sz = Math.min(ctx.size(1.0), cw * 0.42);
      pen.text(cw / 2, ch * 0.5 + sz * 0.25, T.fallback(t.symbol), ctx.f_bold, sz, "ink", "c");
      if (t.label) pen.text(cw / 2, ch - ctx.body * (t.sub ? 1.25 : 0.5), T.fallback(t.label), ctx.f_body, Math.min(ctx.body * 0.75, (cw / Math.max(4, t.label.length)) * 1.5), "ink", "c");
      if (t.sub) pen.text(cw / 2, ch - ctx.body * 0.3, T.fallback(t.sub), ctx.f_body, ctx.body * 0.6, "muted", "c");
    }, cw);
  };
  return grid(b.tiles.map(mk), new Array(cols).fill(cw), gap, gap);
}
export function b_ladder(ctx, b, w) {
  const R = b.rungs.slice(), n = R.length, up = (b.direction || "up") === "up", order = up ? R.slice().reverse() : R;
  const nat = maxOf(R.map((r) => sw(T.plain(r.label), ctx.f_bold, ctx.body))) + ctx.sp(1.4), lw = Math.min(w * 0.5, Math.max(w * 0.28, nat)), gap = ctx.sp(0.25), its = [];
  order.forEach((r, k) => {
    const frac = k / Math.max(1, n - 1), txt = ctx.text(r.text || "", w - lw - ctx.sp(1.2), { size: -0.5 }), lab = ctx.text(r.label, lw - ctx.sp(1), { bold: true, color: frac > 0.4 ? "paper" : "ink" }), h = Math.max(txt.h, lab.h) + ctx.sp(0.9);
    its.push(new Item(h, (pen) => {
      const tok = frac > 0.66 ? "accent" : frac > 0.33 ? "accent.mid" : "accent.soft";
      if (ctx.th.patterns && frac <= 0.66) pen.hatch(0, 0, lw, h, k, "ink"); else pen.rect(0, 0, lw, h, { fill: tok });
      pen.rect(lw, 0, w - lw, h, { stroke: "rule", sw: ctx.th.hair });
      lab.draw(pen.sub(ctx.sp(0.5), (h - lab.h) / 2)); txt.draw(pen.sub(lw + ctx.sp(0.6), (h - txt.h) / 2));
    }, w));
  });
  return vstack(its, gap);
}
export function b_proscons(ctx, b, w) {
  const gap = ctx.sp(0.9), cw = (w - gap) / 2, pad = ctx.sp(1.0), bw = ctx.sp(0.45);
  const col = (label, items, tone, glyph) => {
    const iw = cw - 2 * pad - bw, parts = [ctx.text(glyph + " " + T.esc(label), iw, { bold: true, color: tone, raw: true })];
    if (items.length) parts.push(rowsItem(ctx, listRows(ctx, items, iw, () => glyph), iw, ctx.sp(ctx.th.list_gap)));
    return vstack(parts, ctx.sp(0.5));
  };
  const Lc = col(b.prosLabel || "Pros", b.pros || [], "ok", "✓"), Rc = col(b.consLabel || "Cons", b.cons || [], "danger", "✗"), h = Math.max(Lc.h, Rc.h) + 2 * pad;
  const ver = b.verdict ? ctx.text("<b>Verdict:</b> " + ctx.m(b.verdict), w, { raw: true }) : null, title = b.title ? ctx.text(b.title, w, { bold: true, color: "accent" }) : null;
  const draw = (pen) => [[Lc, "ok"], [Rc, "danger"]].forEach(([it, tone], k) => {
    const x = k * (cw + gap);
    pen.rect(x, 0, cw, h, { fill: tone + ".soft", stroke: tone + ".mid", sw: ctx.th.box * 0.7, r: ctx.th.radius });
    if (ctx.th.patterns) pen.hatch(x, 0, bw, h, 1 + k * 2, tone); else pen.rect(x, 0, bw, h, { fill: tone });
    it.draw(pen.sub(x + pad + bw, pad));
  });
  return vstack([title, new Item(h, draw, w), ver], ctx.sp(0.5));
}
export function b_matching(ctx, b, w) {
  const pairs = b.pairs, n = pairs.length, order = matchingOrder(b, ctx.prep.seed), lab = ctx.label(b.id, "matching", "M");
  const lw = w * 0.42, rw = w * 0.42, mw = w - lw - rw, pad = ctx.sp(0.5), rows = [];
  for (let i = 0; i < n; i++) {
    const j = order[i];
    const lt = ctx.text("<b>" + (i + 1) + ".</b>  " + ctx.m(pairs[i].left), lw - 2 * pad, { raw: true }), rt = ctx.text("<b>" + String.fromCharCode(97 + i) + ")</b>  " + ctx.m(pairs[j].right), rw - 2 * pad, { raw: true });
    rows.push([lt, rt, String.fromCharCode(97 + order.indexOf(i)), Math.max(lt.h, rt.h) + 2 * pad]);
  }
  const title = ctx.text(T.esc(lab) + "  " + T.esc(b.title || "Match each item on the left with its partner"), w, { bold: true, color: "accent", size: -0.5, raw: true });
  const gap = ctx.sp(ctx.th.list_gap * 0.8), show = ctx.show_answers, H = sum(rows.map((r) => r[3])) + gap * (n - 1);
  const draw = (pen) => {
    let y = 0;
    for (const [lt, rt, ans, h] of rows) {
      pen.rect(0, y, lw, h, { stroke: "rule", sw: ctx.th.hair * 1.5, r: ctx.th.radius * 0.6 }); pen.rect(w - rw, y, rw, h, { stroke: "rule", sw: ctx.th.hair * 1.5, r: ctx.th.radius * 0.6 });
      lt.draw(pen.sub(pad, y + pad)); rt.draw(pen.sub(w - rw + pad, y + pad));
      if (show) pen.text(lw + mw / 2, y + h / 2 + ctx.body * 0.35, ans, ctx.f_bold, ctx.body * 1.1, "accent", "c");
      else pen.line(lw + mw * 0.2, y + h / 2 + ctx.body * 0.4, lw + mw * 0.8, y + h / 2 + ctx.body * 0.4, "muted", ctx.th.hair * 2);
      y += h + gap;
    }
  };
  return vstack([title, new Item(H, draw, w)], ctx.sp(0.5));
}
export function b_tracker(ctx, b, w) {
  const passes = b.passes, rows = [["Topic"].concat(passes.map((p) => T.esc(p)))];
  for (const r of b.rows) rows.push([ctx.m(r)].concat(passes.map(() => (b.dateCells ? '<font color="' + ctx.th.hex("muted") + '" size="6">__/__</font>' : " "))));
  return table(ctx, w, rows, { colspec: ["auto"].concat(passes.map(() => "14%")), aligns: ["left"].concat(passes.map(() => "center")), pad: ctx.sp(0.8) });
}
export function b_selfCheck(ctx, b, w) {
  const n = b.scale || 3, r = ctx.body * 0.4, parts = [], gw = n * (2 * r + 3) + 3;
  for (const it of b.items) {
    const t = ctx.text(it, w - gw), h = Math.max(t.h, 2 * r + 2);
    parts.push(new Item(h, (pen) => { t.draw(pen.sub(0, 0)); for (let k = 0; k < n; k++) pen.ellipse(w - gw + 3 + r + k * (2 * r + 3), h / 2, r, r, { stroke: "muted", sw: ctx.th.hair * 2 }); }, w));
  }
  if (has(b, "legend") ? b.legend : true) parts.push(ctx.text("1 = unsure … " + n + " = confident", w, { size: -1.5, color: "muted", align: "right" }));
  return vstack(parts, ctx.sp(0.35));
}
export function b_answerKey(ctx, b, w) {
  let ents = ctx.prep.answer_entries;
  if (b.from !== undefined && b.from !== null && b.from !== "auto") ents = ents.filter((e) => b.from.includes(e.block));
  if (!ents.length || ctx.policy === "hidden") return new Item(0);
  const pad = ctx.sp(1.0);
  const fns = ents.map((e) => (cw) => ctx.text(ctx.qlink(e.label, e.block) + "  " + ctx.m(e.text), cw, { size: -0.5, raw: true }));
  const inner = entriesColumns(ctx, w - 2 * pad, fns, b.cols || 3);
  const title = ctx.text('ANSWER KEY  <font size="' + f1(ctx.body * 0.7, 1) + '" color="' + ctx.th.hex("muted") + '">(click a label to jump back to its question)</font>', w - 2 * pad, { bold: true, color: "accent", size: -1.0, raw: true });
  const h = pad + title.h + ctx.sp(0.5) + inner.h + pad, rot = b.rotate180 || ctx.policy === "rotate180";
  const draw = (pen) => {
    const c = pen.c; let p2;
    if (rot) { c.saveState(); c.translate(pen.x + w / 2, pen.y - h / 2); c.rotate(180); p2 = new Pen(c, -w / 2, h / 2, pen.th, pen.stats); } else p2 = pen;
    p2.rect(0, 0, w, h, { fill: "muted.soft", stroke: "rule", sw: ctx.th.hair, r: ctx.th.radius });
    title.draw(p2.sub(pad, pad)); inner.draw(p2.sub(pad, pad + title.h + ctx.sp(0.5)));
    if (rot) c.restoreState();
  };
  return new Item(h, draw, w);
}
function partition(hs, k) {
  if (k <= 1 || hs.length <= 1) return [hs.map((_, i) => i)];
  let lo = Math.max(...hs), hi = sum(hs);
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2; let g = 1, cur = 0.0;
    for (const h of hs) { if (cur + h > mid) { g++; cur = h; } else cur += h; }
    if (g <= k) hi = mid; else lo = mid;
  }
  const out = [[]]; let cur = 0.0;
  hs.forEach((h, i) => { if (cur + h > hi + 1e-6 && out[out.length - 1].length) { out.push([]); cur = 0.0; } out[out.length - 1].push(i); cur += h; });
  return out;
}
function entriesColumns(ctx, w, fns, cols) {
  const gap = ctx.sp(1.0);
  cols = Math.max(1, Math.min(cols, fns.length, Math.trunc(w / (44 * MM)) || 1));
  const cw = (w - gap * (cols - 1)) / cols, its = fns.map((fn) => fn(cw)), eg = ctx.sp(ctx.th.list_gap * 0.8);
  const groups = partition(its.map((i) => i.h + eg), cols), cis = groups.map((g) => vstack(g.map((i) => its[i]), eg)), h = maxOf(cis.map((c) => c.h));
  return new Item(h, (pen) => cis.forEach((c, i) => c.draw(pen.sub(i * (cw + gap), 0))), w);
}
export function b_glossary(ctx, b, w) {
  const gl = ctx.prep.glossary_entries(!!b.includeUnused, b.sortBy || "alpha");
  if (!gl.length) return new Item(0);
  const entry = (cw, t, d) => { const it = ctx.text("<b>" + ctx.m(t) + "</b>" + (d ? " — " + ctx.m(d) : ""), cw, { size: -0.5, raw: true }); return new Item(it.h, (pen) => { pen.dest(T.tdest(t)); it.draw(pen); }, cw); };
  const fns = gl.map(([t, d]) => (cw) => entry(cw, t, d)), inner = entriesColumns(ctx, w - 2 * ctx.sp(0.5), fns, b.cols || 2), title = labelItem(ctx, w, "GLOSSARY", "accent"), h = title.h + inner.h + ctx.sp(1.4);
  return new Item(h, (pen) => { pen.rect(0, 0, w, h, { stroke: "rule", sw: ctx.th.hair, r: ctx.th.radius }); title.draw(pen.sub(ctx.sp(0.5), ctx.sp(0.5))); inner.draw(pen.sub(ctx.sp(0.5), title.h + ctx.sp(0.9))); }, w);
}
export function b_index(ctx, b, w) {
  const ix = ctx.prep.index_entries(); if (!ix.length) return new Item(0);
  const pages = (pl) => pl.map(([pg, bid]) => ctx.link(T.dest(bid), String(pg))).join(", ") || "?";
  const fns = ix.map(([t, pl]) => (cw) => ctx.text("<b>" + (ctx.prep.has_glossary ? ctx.link(T.tdest(t), ctx.m(t)) : ctx.m(t)) + "</b> ··· p. " + pages(pl), cw, { size: -0.5, raw: true }));
  return vstack([labelItem(ctx, w, "INDEX", "accent"), entriesColumns(ctx, w, fns, b.cols || 3)], ctx.sp(0.3));
}
export function b_toc(ctx, b, w) {
  const depth = b.depth || 2, hs = ctx.prep.headings.filter((h) => h[0] <= depth && h[2] !== b.id);
  if (!hs.length) return new Item(0);
  const check = !!b.checklist, title = b.title || "Contents", box = ctx.body * 0.8;
  const entry = (cw, lvl, txt, bid) => {
    const ind = (lvl - 1) * ctx.sp(1.6), pgs = String(ctx.prep.page_of.has(bid) ? ctx.prep.page_of.get(bid) : "?");
    const pgw = sw("00", ctx.f_body, ctx.body) + ctx.sp(0.8), x0 = ind + (check ? box + ctx.sp(0.9) : 0), szs = lvl === 1 ? null : -0.5;
    const t = ctx.text(txt, cw - x0 - pgw - ctx.sp(0.6), { size: szs, bold: lvl === 1 }), h = Math.max(t.h, box);
    const nat = sw(T.plain(txt), lvl === 1 ? ctx.f_bold : ctx.f_body, ctx.size(szs)), dead = ctx.prep.dead_links;
    ctx.prep.links_wanted.add(T.dest(bid));
    return new Item(h, (pen) => {
      const base = ctx.asc(ctx.body);
      if (check) pen.rect(ind, base - box * 0.85, box, box, { stroke: "muted", sw: ctx.th.hair * 2, r: 0.8 });
      t.draw(pen.sub(x0, 0));
      if (t.h < ctx.body * 2.2 && nat < cw - x0 - pgw - ctx.sp(2.0)) pen.line(x0 + nat + ctx.sp(0.6), base, cw - pgw, base, "muted", 0.6, [0.6, 2.4]);
      pen.text(cw, base, pgs, ctx.f_bold, ctx.body, "accent", "r");
      pen.link(T.dest(bid), 0, 0, cw, h, dead);
    }, cw);
  };
  const cols = b.cols || (hs.length > 16 && w > 120 * MM ? 2 : 1), fns = hs.map(([l, t, i]) => (cw) => entry(cw, l, t, i));
  const head = ctx.text(title, w, { size: parseFloat(ctx.size(2.0)), bold: true, color: "accent" });
  return vstack([head, new Item(ctx.sp(0.4), (pen) => pen.line(0, 1, w, 1, "accent", ctx.th.hair * 3), w), new Item(ctx.sp(0.4)), entriesColumns(ctx, w, fns, cols)], ctx.sp(0.3));
}
export function b_miniToc(ctx, b, w) {
  const hs = ctx.prep.headings.filter((h) => h[0] <= (b.depth || 1));
  return ctx.text(hs.map(([, t, i]) => ctx.link(T.dest(i), "<b>" + ctx.m(t) + "</b> p." + (ctx.prep.page_of.has(i) ? ctx.prep.page_of.get(i) : "?"))).join("  ·  "), w, { size: -0.5, raw: true, color: "muted" });
}
export function b_qr(ctx, b, w) {
  const size = parseLen(b.size || "18mm", { em: ctx.body, dflt: 18 * MM }), lab = ctx.text(b.label || b.url, w - size - ctx.sp(0.8), { size: -0.5, color: "muted" }), h = Math.max(size, lab.h);
  const q = qrEncode(b.url), total = q.size + 8, mod = size / total;
  const draw = (pen) => {
    const c = pen.c; c.saveState();
    // A QR code needs dark modules on a light quiet zone: on a dark page (themed paper) give it a light tile.
    if (lum(hexToRgb(ctx.prep.theme.hex("paper"))) < 0.4) { c.setFillColor([1, 1, 1]); c.rect(pen.x, pen.y - size, size, size, 0, 1); }
    c.setFillColor([0, 0, 0]); const p = c.beginPath();
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.get(x, y)) p.rect(pen.x + (4 + x) * mod, pen.y - (4 + y + 1) * mod, mod, mod);
    c.drawPath(p, 0, 1); c.restoreState();
    lab.draw(pen.sub(size + ctx.sp(0.8), 0));
  };
  return new Item(h, draw, w);
}
export function b_annotatedFigure(ctx, b, w) {
  const data = ctx.project.assetBytes(b.asset);
  if (b.asset.toLowerCase().endsWith(".svg") || (data[0] === 0x3c && new TextDecoder().decode(data.subarray(0, 300)).includes("<svg"))) throw new SmgenError("annotatedFigure: svg rendering is not supported; use png/jpg", 6, "E_ASSET_UNSUPPORTED");
  let img; try { img = loadImage(data); } catch (e) { throw new SmgenError("annotatedFigure: '" + b.asset.slice(0, 40) + "' is not a readable png/jpg (" + e.message + ")", 5, "E_ASSET_CORRUPT"); }
  const [iw, ih] = img.getSize(), h = b.height ? parseLen(b.height, { em: ctx.body }) : (w * ih) / iw, dw = Math.min(w, (h * iw) / ih), dh = (dw * ih) / iw, x0 = (w - dw) / 2;
  const leg = (has(b, "legend") ? b.legend : true) && b.pins && b.pins.length ? ctx.text(b.pins.map((p) => "<b>" + p.n + "</b> " + ctx.m(p.label || "")).join("  "), w, { size: -0.5, raw: true }) : null;
  const r = ctx.body * 0.55;
  const draw = (pen) => {
    pen.c.drawImage(img, pen.x + x0, pen.y - dh, dw, dh);
    pen.rect(x0, 0, dw, dh, { stroke: "rule", sw: ctx.th.hair });
    for (const p of b.pins || []) { const px = x0 + p.xy[0] * dw, py = p.xy[1] * dh; pen.ellipse(px, py, r, r, { fill: "accent", stroke: "paper", sw: 0.8 }); pen.text(px, py + ctx.body * 0.3, String(p.n), ctx.f_bold, ctx.body * 0.85, "paper", "c"); }
  };
  return vstack([new Item(dh, draw, w), leg], ctx.sp(0.3));
}

// ------------------------------------------------------------------ containers
const children = (ctx, b, w) => (b.children || []).map((c) => ctx.build(ctx, c, w));
export function b_card(ctx, b, w) {
  const tc = toneC(ctx, b.tone || "accent");
  const inner = (iw) => { const parts = []; if (b.title) parts.push(ctx.text(b.title, iw, { bold: true, color: tc })); return vstack(parts.concat(children(ctx, b, iw)), ctx.sp(0.5)); };
  return boxed(ctx, w, inner, { stroke: tc + ".mid", fill: b.tone ? tc + ".soft" : null });
}
export const b_stack = (ctx, b, w) => vstack(children(ctx, b, w), parseLen(b.gap, { em: ctx.body, dflt: ctx.sp(0.6) }));
export function b_row(ctx, b, w) {
  const kids = b.children || [], n = kids.length, gap = parseLen(b.gap, { em: ctx.body, dflt: ctx.sp(0.8) });
  const tracks = b.tracks || new Array(b.type === "row" ? n : Math.min(n, 2)).fill("1fr"), cw = resolveCols(tracks, w, null, gap, ctx.body);
  return grid(kids.map((c, i) => ctx.build(ctx, c, cw[i % cw.length])), cw, gap, gap);
}
export function b_columns(ctx, b, w) {
  const n = b.n || 2, gap = parseLen(b.gap, { em: ctx.body, dflt: ctx.sp(0.8) }), cw = (w - gap * (n - 1)) / n, its = children(ctx, b, cw);
  const total = sum(its.map((i) => i.h)) + ctx.sp(0.5) * its.length, groups = [[]]; let cur = 0.0;
  for (const it of its) { if (cur + it.h / 2 > total / n && groups.length < n && groups[groups.length - 1].length) { groups.push([]); cur = 0.0; } groups[groups.length - 1].push(it); cur += it.h + ctx.sp(0.5); }
  const cis = groups.map((g) => vstack(g, ctx.sp(0.5)));
  return new Item(maxOf(cis.map((c) => c.h), 0), (pen) => cis.forEach((c, i) => c.draw(pen.sub(i * (cw + gap), 0))), w);
}
export function b_frame(ctx, b, w) {
  const h = w / (b.aspect || 1.5), inner = vstack(children(ctx, b, w - 2 * ctx.sp(0.6)), ctx.sp(0.4));
  return new Item(h, (pen) => {
    pen.rect(0, 0, w, h, { stroke: "rule", sw: ctx.th.box, r: ctx.th.radius });
    pen.c.saveState(); const p = pen.c.beginPath(); p.rect(pen.x, pen.y - h, w, h); pen.c.clipPath(p, 0, 0);
    inner.draw(pen.sub(ctx.sp(0.6), ctx.sp(0.6))); pen.c.restoreState();
  }, w);
}
export const b_pageBreak = () => new Item(0);
export function b__sources(ctx, b, w) {
  const src = (ctx.prep.doc.meta || {}).sources || [];
  const mk = src.map((s) => "<b>[" + T.esc(s.id) + "]</b> " + T.esc(s.label || "") + (s.pages ? ", pp. " + T.esc(s.pages) : "")).join("  ");
  return ctx.text("Sources: " + mk, w, { size: -1.5, color: "muted", raw: true });
}

export const BUILDERS = {
  heading: b_heading, paragraph: b_paragraph, quote: b_quote, code: b_code, formula: b_formula, callout: b_callout, caption: b_caption, footnote: b_footnote, divider: b_divider, spacer: b_spacer,
  bullets: b_bullets, numbered: b_numbered, outline: b_outline, checklist: b_checklist, steps: b_steps, terms: b_terms, kv: b_kv, objectives: b_objectives, summaryBox: b_summaryBox,
  flashcards: b_flashcards, qa: b_qa, cloze: b_cloze, practice: b_practice, workedExample: b_workedExample, comparison: b_comparison, cheatTable: b_cheatTable, formulaCard: b_formulaCard,
  mnemonic: b_mnemonic, tileGrid: b_tileGrid, ladder: b_ladder, proscons: b_proscons, matching: b_matching, tracker: b_tracker, selfCheck: b_selfCheck, answerKey: b_answerKey,
  glossary: b_glossary, index: b_index, toc: b_toc, miniToc: b_miniToc, qr: b_qr, annotatedFigure: b_annotatedFigure, card: b_card, stack: b_stack, row: b_row, grid: b_row,
  columns: b_columns, frame: b_frame, pageBreak: b_pageBreak, _sources: b__sources,
};

export function buildBlock(ctx, b, w) {
  const t = b.type, fn = BUILDERS[t];
  if (!fn) throw new SmgenError("no renderer for block type '" + t + "'", 6, "E_BACKEND_UNSUPPORTED");
  const prev = ctx.bid;
  if (!ctx.in_block) ctx.bid = b.id;
  ctx.in_block++;
  let it;
  try { it = fn(ctx, b, w); } finally { ctx.in_block--; if (!ctx.in_block) ctx.bid = prev; }
  const st = b.style || {}, lay = b.layout || {};
  if ((st.fill || st.stroke) && t !== "callout" && t !== "card" && it.h > 0) {
    const pad = ctx.sp(has(st, "pad") ? st.pad : 0.8);
    it = boxed(ctx, w, (iw) => fn(ctx, b, iw), { pad, fill: st.fill || null, stroke: st.stroke || null, sw: st.strokeWidth ? parseLen(st.strokeWidth, { dflt: ctx.th.box }) : null, r: has(st, "radius") ? st.radius * MM : null });
  }
  if (lay.minHeight) { const mh = parseLen(lay.minHeight, { em: ctx.body, dflt: 0 }); if (mh > it.h) it = new Item(mh, it.draw, it.w, it.bm); }
  return it;
}
