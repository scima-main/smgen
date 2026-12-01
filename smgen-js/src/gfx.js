// gfx.js — fonts, Pen (top-left coordinate drawing), Item (measured box), paragraph engine, table helper.
import * as pdf from "./pdf.js";
import * as T from "./text.js";
import { parseLen } from "./core.js";
import { has, sum, maxOf, splitWs } from "./util.js";
import { hexToRgb } from "./theme.js";

const norm = (s) => s.toLowerCase().replace(/[\s_\-]/g, "");
const BODY_FALLBACK = ["DejaVu Sans"], MONO_FALLBACK = ["DejaVu Sans Mono"];
const USER_FAMILIES = new Map();      // normalized family -> {family, bytes:{r,b,i,bi}, registered?}

/** Make a TrueType font family available to themes (theme.type.body.family / theme.type.mono.family). */
export function addFontFamily(family, files) {
  USER_FAMILIES.set(norm(family), { family, files });
}

export class FontBook {
  constructor() { pdf.loadBuiltinFonts(); this.reg = new Map(); this.used = {}; }
  _user(cand) {
    const u = USER_FAMILIES.get(norm(cand)); if (!u) return null;
    const rn = "smgen-user-" + norm(cand);
    if (!pdf.hasFont(rn + "-r")) {
      const f = u.files, mk = (k, b) => { pdf.registerFont(rn + "-" + k, b); return rn + "-" + k; };
      const r = mk("r", f.regular), b = f.bold ? mk("b", f.bold) : r, i = f.italic ? mk("i", f.italic) : r, bi = f.boldItalic ? mk("bi", f.boldItalic) : (f.bold ? b : i);
      pdf.registerFontFamily(r, { normal: r, bold: b, italic: i, boldItalic: bi });
    }
    return rn + "-r";
  }
  family(name, mono = false) {
    const key = name + "|" + mono;
    if (this.reg.has(key)) return this.reg.get(key);
    const cands = [[name, false]].concat((mono ? MONO_FALLBACK : BODY_FALLBACK).map((f) => [f, true]));
    for (const [cand, fb] of cands) {
      let face = this._user(cand);
      if (!face) { const n = norm(cand); if (n === "dejavusans") face = "smgen-dejavusans-r"; else if (n === "dejavusansmono") face = "smgen-dejavusansmono-r"; }
      if (face) {
        this.used[face] = { family: cand };
        const res = [face, cand, fb && cand !== name]; this.reg.set(key, res); return res;
      }
    }
    const res = ["smgen-dejavusans-r", "DejaVu Sans", true]; this.reg.set(key, res); return res;
  }
}

// ------------------------------------------------------------------ Pen / Item
const lumi = (h) => 0.299 * parseInt(h.slice(1, 3), 16) / 255 + 0.587 * parseInt(h.slice(3, 5), 16) / 255 + 0.114 * parseInt(h.slice(5, 7), 16) / 255;

export class Pen {
  constructor(c, x, y, th, stats = null) { this.c = c; this.x = x; this.y = y; this.th = th; this.stats = stats || { ink: 0.0 }; }
  sub(dx, dy) { return new Pen(this.c, this.x + dx, this.y - dy, this.th, this.stats); }
  col(v) { return typeof v === "string" ? this.th.color(v) : v; }
  _saver(fill, area, stroke, sw) {
    if (fill && this.th.ink_saver && area > 60 && typeof fill === "string" && lumi(this.th.hex(fill)) < 0.72) return [null, stroke || fill, Math.max(sw, 0.9)];
    return [fill, stroke, sw];
  }
  _ink(fill, area) { if (typeof fill === "string" && fill !== "paper") this.stats.ink += area * (1 - lumi(this.th.hex(fill))); }
  rect(x, y, w, h, { fill = null, stroke = null, sw = 0.5, r = 0, dash = null, alpha = null } = {}) {
    [fill, stroke, sw] = this._saver(fill, w * h, stroke, sw);
    const c = this.c; c.saveState();
    if (fill) { c.setFillColor(this.col(fill)); this._ink(fill, w * h); }
    if (stroke) { c.setStrokeColor(this.col(stroke)); c.setLineWidth(sw); }
    if (dash) c.setDash(dash);
    if (alpha !== null) c.setFillAlpha(alpha);
    const px = this.x + x, py = this.y - y - h;
    if (r > 0) c.roundRect(px, py, w, h, Math.min(r, w / 2, h / 2), stroke ? 1 : 0, fill ? 1 : 0); else c.rect(px, py, w, h, stroke ? 1 : 0, fill ? 1 : 0);
    c.restoreState();
  }
  line(x1, y1, x2, y2, stroke = "ink", sw = 0.5, dash = null) {
    const c = this.c; c.saveState(); c.setStrokeColor(this.col(stroke)); c.setLineWidth(sw);
    if (dash) c.setDash(dash);
    c.line(this.x + x1, this.y - y1, this.x + x2, this.y - y2); c.restoreState();
  }
  ellipse(cx, cy, rx, ry, { fill = null, stroke = null, sw = 0.5, alpha = null, dash = null } = {}) {
    [fill, stroke, sw] = this._saver(fill, Math.PI * rx * ry, stroke, sw);
    const c = this.c; c.saveState();
    if (fill) { c.setFillColor(this.col(fill)); this._ink(fill, Math.PI * rx * ry); }
    if (stroke) { c.setStrokeColor(this.col(stroke)); c.setLineWidth(sw); }
    if (alpha !== null) c.setFillAlpha(alpha);
    if (dash) c.setDash(dash);
    c.ellipse(this.x + cx - rx, this.y - cy - ry, this.x + cx + rx, this.y - cy + ry, stroke ? 1 : 0, fill ? 1 : 0); c.restoreState();
  }
  poly(pts, { fill = null, stroke = null, sw = 0.5, close = true, dash = null } = {}) {
    const c = this.c; c.saveState();
    if (fill) c.setFillColor(this.col(fill));
    if (stroke) { c.setStrokeColor(this.col(stroke)); c.setLineWidth(sw); }
    if (dash) c.setDash(dash);
    const p = c.beginPath(); p.moveTo(this.x + pts[0][0], this.y - pts[0][1]);
    for (const [x, y] of pts.slice(1)) p.lineTo(this.x + x, this.y - y);
    if (close) p.close();
    c.drawPath(p, stroke ? 1 : 0, fill ? 1 : 0); c.restoreState();
  }
  arrow(x1, y1, x2, y2, stroke = "ink", sw = 0.6, head = 4.0, dash = null, both = false) {
    this.line(x1, y1, x2, y2, stroke, sw, dash);
    const ends = [[x1, y1, x2, y2]]; if (both) ends.push([x2, y2, x1, y1]);
    for (const [ax, ay, bx, by] of ends) {
      const a = Math.atan2(by - ay, bx - ax);
      this.poly([[bx, by], [bx - head * Math.cos(a - 0.4), by - head * Math.sin(a - 0.4)], [bx - head * Math.cos(a + 0.4), by - head * Math.sin(a + 0.4)]], { fill: stroke });
    }
  }
  curve(x1, y1, x2, y2, stroke = "ink", sw = 0.8, dash = null) {
    const c = this.c; c.saveState(); c.setStrokeColor(this.col(stroke)); c.setLineWidth(sw);
    if (dash) c.setDash(dash);
    const p = c.beginPath(); p.moveTo(this.x + x1, this.y - y1); const mx = (x1 + x2) / 2;
    p.curveTo(this.x + mx, this.y - y1, this.x + mx, this.y - y2, this.x + x2, this.y - y2);
    c.drawPath(p, 1, 0); c.restoreState();
  }
  dest(name, x = 0, y = 0) {
    const d = this.stats.dests || (this.stats.dests = new Set());
    if (d.has(name)) return; d.add(name); this.c.bookmarkPage(name, this.x + x, this.y - y + 2);
  }
  link(name, x, y, w, h, dead = null) {
    if (dead && dead.has(name)) return;
    this.c.linkRect(name, [this.x + x, this.y - y - h, this.x + x + w, this.y - y]);
  }
  text(x, y, s, font, size, color = "ink", anchor = "l") {
    if (color === "paper" && this.th.ink_saver) color = "ink";
    const c = this.c; c.saveState(); c.setFillColor(this.col(color)); c.setFont(font, size);
    const px = this.x + x, py = this.y - y;
    ({ l: c.drawString, c: c.drawCentredString, r: c.drawRightString })[anchor].call(c, px, py, s); c.restoreState();
  }
  para(p, x, y) { p.drawOn(this.c, this.x + x, this.y - y - p.height); }
  wedge(cx, cy, r, a0, a1, { fill = null, stroke = null, sw = 0.5 } = {}) {
    [fill, stroke, sw] = this._saver(fill, Math.PI * r * r * Math.abs(a1 - a0) / 360.0, stroke, sw);
    const c = this.c; c.saveState();
    if (fill) c.setFillColor(this.col(fill));
    if (stroke) { c.setStrokeColor(this.col(stroke)); c.setLineWidth(sw); }
    const px = this.x + cx, py = this.y - cy;
    c.wedge(px - r, py - r, px + r, py + r, a0, a1 - a0, stroke ? 1 : 0, fill ? 1 : 0); c.restoreState();
  }
  hatch(x, y, w, h, idx, color = "ink", fill = "paper") {
    const c = this.c; c.saveState();
    c.setFillColor(this.col(fill)); c.rect(this.x + x, this.y - y - h, w, h, 0, 1);
    const p = c.beginPath(); p.rect(this.x + x, this.y - y - h, w, h); c.clipPath(p, 0, 0);
    c.setStrokeColor(this.col(color)); c.setLineWidth(0.5);
    const k = ((idx % 6) + 6) % 6, step = this.th.ink_saver ? 4.4 : 3.0, X = this.x + x, Y = this.y - y - h;
    if (k === 0 || k === 4) for (let t = -h; t < w; t += step) c.line(X + t, Y, X + t + h, Y + h);
    if (k === 1 || k === 4) for (let t = 0; t < w + h; t += step) c.line(X + t, Y, X + t - h, Y + h);
    if (k === 3) for (let t = 0; t < h; t += step) c.line(X, Y + t, X + w, Y + t);
    if (k === 5) for (let t = 0; t < w; t += step) c.line(X + t, Y, X + t, Y + h);
    if (k === 2) {
      c.setFillColor(this.col(color));
      for (let yy = 0; yy < h; yy += step) { for (let xx = (step / 2) * ((yy / step) % 2); xx < w; xx += step) c.circle(X + xx, Y + yy, 0.45, 0, 1); }
    }
    c.restoreState();
  }
}

export class Item {
  constructor(h, draw = null, w = null, bm = null) { this.h = h; this.draw = draw || (() => {}); this.w = w; this.bm = bm; }
}
export function vstack(items, gap = 0.0) {
  items = items.filter((i) => i !== null && i !== undefined && i.h > 0);
  if (!items.length) return new Item(0);
  const h = sum(items.map((i) => i.h)) + gap * (items.length - 1);
  const bm = (items.find((i) => i.bm) || {}).bm || null;
  const draw = (pen) => { let y = 0; for (const i of items) { i.draw(pen.sub(0, y)); y += i.h + gap; } };
  return new Item(h, draw, null, bm);
}
export function grid(cells, widths, gap = 0.0, vgap = 0.0) {
  const n = widths.length, rows = []; for (let i = 0; i < cells.length; i += n) rows.push(cells.slice(i, i + n));
  const rh = rows.map((r) => maxOf(r.filter((c) => c).map((c) => c.h).concat([0])));
  const xs = widths.map((_, i) => sum(widths.slice(0, i)) + gap * i);
  const h = sum(rh) + vgap * Math.max(0, rows.length - 1);
  const draw = (pen) => { let y = 0; rows.forEach((r, ri) => { r.forEach((c, j) => { if (c) c.draw(pen.sub(xs[j], y)); }); y += rh[ri] + vgap; }); };
  return new Item(h, draw);
}
export function resolveCols(spec, w, weights = null, gap = 0.0, em = 9.0) {
  const n = spec.length, avail = w - gap * (n - 1), out = new Array(n).fill(null), fr = new Array(n).fill(0);
  spec.forEach((s, i) => {
    if (s === null || s === undefined || s === "auto") fr[i] = weights ? weights[i] : 1.0;
    else if (typeof s === "string" && s.trim().endsWith("fr")) fr[i] = parseFloat(s.trim().slice(0, -2) || "1");
    else out[i] = parseLen(s, { pct: avail, em }) || 0;
  });
  const used = sum(out.filter((x) => x !== null)), rem = Math.max(0.0, avail - used), tot = sum(fr) || 1;
  return out.map((o, i) => (o !== null ? o : (rem * fr[i]) / tot));
}

// ------------------------------------------------------------------ paragraph engine (reportlab-compatible wrapping)
const ENT = { amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", quot: '"', apos: "'" };
const decodeEnt = (s) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : has(ENT, e) ? ENT[e] : m));
const attrs = (s) => { const o = {}; for (const m of s.matchAll(/(\w+)\s*=\s*"([^"]*)"|(\w+)\s*=\s*'([^']*)'/g)) o[(m[1] || m[3]).toLowerCase()] = decodeEnt(m[2] !== undefined ? m[2] : m[4]); return o; };

/** markup -> [{text, face, size, color, back, u, strike, rise, link}] and {br:true} markers */
export function parseMarkup(markup, style) {
  const frags = []; const stack = [];
  let st = { base: style.fontName, bold: false, italic: false, face: style.fontName, size: style.fontSize, color: style.textColor, back: null, u: false, strike: false, rise: 0, link: null, fontOverride: null };
  const sty = pdf.faceStyle(style.fontName); st.bold = sty.bold; st.italic = sty.italic;
  const face = (s) => pdf.faceFor(s.fontOverride || s.base, s.bold, s.italic);
  const re = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g; let m;
  while ((m = re.exec(markup))) {
    if (m[5] !== undefined) { frags.push({ text: decodeEnt(m[5]), face: face(st), size: st.size, color: st.color, back: st.back, u: st.u, strike: st.strike, rise: st.rise, link: st.link }); continue; }
    const close = m[1] === "/", tag = m[2].toLowerCase(), a = m[3] ? attrs(m[3]) : {};
    if (tag === "br") { if (!close) frags.push({ br: true, size: st.size }); continue; }
    if (close) { const p = stack.pop(); if (p) st = p; continue; }
    if (m[4] === "/") continue;
    stack.push(st); st = Object.assign({}, st);
    if (tag === "b" || tag === "strong") st.bold = true;
    else if (tag === "i" || tag === "em") st.italic = true;
    else if (tag === "u") st.u = true;
    else if (tag === "strike" || tag === "s") st.strike = true;
    else if (tag === "super" || tag === "sup") { st.rise += st.size * 0.5; st.size = st.size - Math.min(2, 0.2 * st.size); }
    else if (tag === "sub") { st.rise -= st.size * 0.5; st.size = st.size - Math.min(2, 0.2 * st.size); }
    else if (tag === "font") {
      if (a.name) { st.fontOverride = a.name; const s2 = pdf.hasFont(a.name) ? pdf.faceStyle(a.name) : { bold: false, italic: false }; if (!st.bold) st.bold = s2.bold; if (!st.italic) st.italic = s2.italic; }
      if (a.color) st.color = hexToRgb(a.color);
      if (a.backcolor) st.back = hexToRgb(a.backcolor);
      if (a.size) st.size = parseFloat(a.size);
    } else if (tag === "a") {
      st.link = a.href ? (a.href[0] === "#" ? { dest: a.href.slice(1) } : { uri: a.href }) : st.link;
      if (a.color) st.color = hexToRgb(a.color);
    }
  }
  return frags;
}

const WSRE = /[ \t\n\r\f\v]+/;
function splitWords(frags) {
  // -> items: {pieces:[{frag,text}], width} | {br:true}
  const words = []; let cur = null;
  const endWord = () => { if (cur) { words.push(cur); cur = null; } };
  for (const f of frags) {
    if (f.br) { endWord(); words.push({ br: true, size: f.size }); continue; }
    const parts = f.text.split(WSRE);
    parts.forEach((p, i) => {
      if (i > 0) endWord();
      if (p) { if (!cur) cur = { pieces: [] }; cur.pieces.push({ f, text: p }); }
    });
  }
  endWord();
  for (const w of words) if (!w.br) w.width = sum(w.pieces.map((p) => pdf.stringWidth(p.text, p.f.face, p.f.size)));
  return words;
}
function splitLongWord(w, first, maxW) {
  // break into chunks (by character) so the first fits `first`, the rest fit `maxW`
  const chunks = []; let cur = { pieces: [], width: 0 }, limit = first;
  for (const p of w.pieces) {
    let buf = "", bufW = 0;
    for (const ch of p.text) {
      const cw = pdf.stringWidth(ch, p.f.face, p.f.size);
      if (cur.width + bufW + cw > limit + 1e-9 && (cur.pieces.length || buf)) {
        if (buf) { cur.pieces.push({ f: p.f, text: buf }); cur.width += bufW; buf = ""; bufW = 0; }
        chunks.push(cur); cur = { pieces: [], width: 0 }; limit = maxW;
      }
      buf += ch; bufW += cw;
    }
    if (buf) { cur.pieces.push({ f: p.f, text: buf }); cur.width += bufW; }
  }
  if (cur.pieces.length) chunks.push(cur);
  return chunks;
}

export class Paragraph {
  constructor(markup, style) { this.style = style; this.frags = parseMarkup(markup, style); this.lines = []; this.width = 0; this.height = 0; }
  wrap(availWidth) {
    const st = this.style; this.width = availWidth;
    const widthFor = (ln) => availWidth - st.leftIndent - (ln === 0 ? st.firstLineIndent : 0);
    const words = splitWords(this.frags), lines = [];
    const sw = (w) => { const lp = w.pieces[w.pieces.length - 1]; return pdf.stringWidth(" ", lp.f.face, lp.f.size); };
    let cur = [], curW = 0, spaces = 0, sinceForced = false;
    const endLine = (forced = false) => { lines.push({ words: cur, extra: widthFor(lines.length) - curW, forced }); cur = []; curW = 0; spaces = 0; };
    const queue = words.slice();
    while (queue.length) {
      const w = queue.shift();
      if (w.br) { endLine(true); continue; }
      const maxW = widthFor(lines.length), spc = cur.length ? sw(cur[cur.length - 1]) : 0;
      const newW = curW + spc + w.width, lim = maxW + 0.05 * (spaces + spc);
      if (newW > lim && w.width > maxW + 1e-9 && st.splitLongWords && !w.split) {
        const chunks = splitLongWord(w, cur.length ? Math.max(0, maxW - curW - spc) : maxW, widthFor(lines.length + (cur.length ? 1 : 0)));
        chunks.forEach((c) => { c.split = true; });
        queue.unshift(...chunks); continue;
      }
      if (cur.length && newW > lim) { endLine(); queue.unshift(w); continue; }
      cur.push(w); curW += spc + w.width; spaces += spc;
    }
    if (cur.length) endLine(true);
    // drop trailing empty forced lines created by a final <br/>
    while (lines.length && !lines[lines.length - 1].words.length && lines.length > 1) lines.pop();
    if (lines.length === 1 && !lines[0].words.length) lines.length = 0;
    this.lines = lines; this.height = lines.length * st.leading;
    return [availWidth, this.height];
  }
  drawOn(c, x, y) {
    const st = this.style, lines = this.lines; if (!lines.length) return;
    c.saveState();
    const lineFs = (ln) => Math.max(st.fontSize, ...ln.words.flatMap((w) => w.pieces.map((p) => p.f.size)));
    const fs0 = lines[0].words.length ? Math.max(...lines[0].words.flatMap((w) => w.pieces.map((p) => p.f.size))) : st.fontSize;
    let base = y + this.height - fs0;
    lines.forEach((ln, li) => {
      const off = st.leftIndent + (li === 0 ? st.firstLineIndent : 0), nw = ln.words.length;
      const last = li === lines.length - 1 || ln.forced;
      let ws = 0, startX = x + off;
      const justify = st.alignment === "justify" && !last && nw > 1;
      if (justify) ws = ln.extra / (nw - 1);
      else if (st.alignment === "center") startX += ln.extra / 2;
      else if (st.alignment === "right") startX += ln.extra;
      let cx = startX; const fsl = lineFs(ln);
      // runs
      const runs = []; let prevLastPiece = null;
      ln.words.forEach((w, wi) => {
        if (wi > 0) {
          const spw = pdf.stringWidth(" ", prevLastPiece.f.face, prevLastPiece.f.size) + ws;
          const sp = { text: " ", f: prevLastPiece.f, w: spw, space: true };
          const nx = w.pieces[0].f;
          if (prevLastPiece.f.face === nx.face && prevLastPiece.f.size === nx.size && prevLastPiece.f.rise === nx.rise && prevLastPiece.f.back === nx.back && prevLastPiece.f.u === nx.u && prevLastPiece.f.strike === nx.strike && prevLastPiece.f.link === nx.link && prevLastPiece.f.color === nx.color) runs.push(sp);
          else runs.push({ ...sp, f: { ...prevLastPiece.f, back: null, u: false, strike: false, link: null } });
        }
        for (const p of w.pieces) runs.push({ text: p.text, f: p.f, w: pdf.stringWidth(p.text, p.f.face, p.f.size) });
        prevLastPiece = w.pieces[w.pieces.length - 1];
      });
      // merge same-style neighbours when no justification (better text extraction, fewer ops)
      const merged = [];
      for (const r of runs) {
        const m = merged[merged.length - 1];
        if (m && !justify && m.f === r.f) { m.text += r.text; m.w += r.w; }
        else if (m && !justify && m.f.face === r.f.face && m.f.size === r.f.size && m.f.rise === r.f.rise && m.f.color === r.f.color && m.f.back === r.f.back && m.f.u === r.f.u && m.f.strike === r.f.strike && m.f.link === r.f.link) { m.text += r.text; m.w += r.w; }
        else merged.push({ ...r });
      }
      // positions
      let px = startX; for (const r of merged) { r.x = px; px += r.w; }
      // backgrounds first
      for (const r of merged) if (r.f.back) { c.saveState(); c.setFillColor(r.f.back); c.rect(r.x, base + fs0 - st.leading, r.w, st.leading, 0, 1); c.restoreState(); }
      for (const r of merged) {
        if (r.text.trim() === "" && !r.f.u && !r.f.strike) continue;
        c.saveState(); c.setFillColor(r.f.color); c.drawStringWith(r.x, base + r.f.rise, r.text, r.f.face, r.f.size);
        const lw = Math.max(0.4, r.f.size * 0.05);
        if (r.f.u) { c.setStrokeColor(r.f.color); c.setLineWidth(lw); c.line(r.x, base + r.f.rise - 0.125 * r.f.size, r.x + r.w, base + r.f.rise - 0.125 * r.f.size); }
        if (r.f.strike) { c.setStrokeColor(r.f.color); c.setLineWidth(lw); c.line(r.x, base + r.f.rise + 0.25 * r.f.size, r.x + r.w, base + r.f.rise + 0.25 * r.f.size); }
        c.restoreState();
      }
      // links (group consecutive runs with the same link)
      let g = null;
      const flush = () => { if (g) { const rect = [g.x1, base - 0.25 * g.fs, g.x2, base + 0.85 * g.fs]; if (g.link.dest) c.linkRect(g.link.dest, rect); else c.linkURL(g.link.uri, rect); g = null; } };
      for (const r of merged) {
        if (r.f.link && g && g.link === r.f.link) { g.x2 = r.x + r.w; g.fs = Math.max(g.fs, r.f.size); }
        else { flush(); if (r.f.link) g = { link: r.f.link, x1: r.x, x2: r.x + r.w, fs: r.f.size }; }
      }
      flush();
      base -= st.leading;
    });
    c.restoreState();
  }
}

export class Para {
  constructor(markup, w, style) { this.p = new Paragraph(markup, style); [this.w, this.h] = this.p.wrap(w); this.p.height = this.h; this.width = w; }
  draw(pen, x, y) { pen.para(this.p, x, y); }
}

export function table(ctx, w, rows, { colspec = null, header = true, zebra = false, aligns = null, hl_col = null, size = null, pad = null, bold_first = false, header_fill = "accent.soft", rowfills = null, weights = null } = {}) {
  const n = rows.length ? Math.max(...rows.map((r) => r.length)) : 1;
  pad = pad === null ? ctx.sp(0.55) : pad;
  if (weights === null) {
    weights = [];
    for (let j = 0; j < n; j++) {
      const m = maxOf(rows.map((r) => { const c = j < r.length ? r[j] : ""; return typeof c === "string" ? c.replace(/<[^>]+>/g, "").length : 12; }), 0);
      weights.push(Math.min(Math.max(m, 6), 40));
    }
  }
  const cw = resolveCols(colspec || new Array(n).fill(null), w, weights, 0, ctx.body);
  const cells = [], rh = [];
  rows.forEach((r, ri) => {
    const row = []; let hmax = 0;
    for (let j = 0; j < n; j++) {
      const c = j < r.length ? r[j] : ""; let it;
      if (c instanceof Item) it = c;
      else {
        const al = (aligns || new Array(n).fill("left"))[j], bold = (header && ri === 0) || (bold_first && j === 0);
        it = ctx.text(c, cw[j] - 2 * pad, { size, bold, align: al, raw: true });
      }
      row.push(it); hmax = Math.max(hmax, it.h);
    }
    cells.push(row); rh.push(hmax + 2 * pad);
  });
  const H = sum(rh);
  const draw = (pen) => {
    let y = 0;
    cells.forEach((row, ri) => {
      let fill = null;
      if (header && ri === 0) fill = header_fill; else if (rowfills && rowfills[ri]) fill = rowfills[ri]; else if (zebra && ri % 2 === 0) fill = "muted.soft";
      if (fill) pen.rect(0, y, w, rh[ri], { fill });
      let x = 0;
      row.forEach((it, j) => {
        if (hl_col !== null && j === hl_col && !(header && ri === 0)) pen.rect(x, y, cw[j], rh[ri], { fill: "accent.soft" });
        it.draw(pen.sub(x + pad, y + pad)); x += cw[j];
      });
      y += rh[ri];
      if (ri < cells.length - 1) pen.line(0, y, w, y, "rule", ctx.th.hair);
    });
    pen.rect(0, 0, w, H, { stroke: "rule", sw: ctx.th.hair * 1.5 });
    if (header && cells.length > 1) pen.line(0, rh[0], w, rh[0], "muted", ctx.th.hair * 2);
  };
  return new Item(H, draw);
}
