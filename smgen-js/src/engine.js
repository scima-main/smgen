// engine.js — prepare (variants, expansion), masonry layout, deterministic fit, PDF drawing.
import * as pdf from "./pdf.js";
import * as T from "./text.js";
import { SmgenError, EXIT, MM, TOOL_VERSION, parseLen, assignIds, applyPatch, walkBlocks, Project } from "./core.js";
import { normalize, exprEval, CONTAINERS } from "./spec.js";
import { Theme, DENSITY } from "./theme.js";
import { applyAppearance } from "./appearance.js";
import { FontBook, Pen, Item } from "./gfx.js";
import { expandBlocks, pruneWhen, flattenSections, collectAnswers, walkFlat } from "./expand.js";
import { Ctx, buildBlock, wbKey } from "./blocks.js";
import "./diagrams.js";
import { has, isObj, isStr, sum, pyRound, escapeRe, minBy, sortedBy, cmpKey, deepcopy } from "./util.js";

export const PAGES = { a4: [595.2756, 841.8898], a5: [419.5276, 595.2756], a3: [841.8898, 1190.5512], letter: [612.0, 792.0], legal: [612.0, 1008.0], b5: [498.9, 708.7] };
const BUILTIN_VARIANTS = { audience: ["student", "teacher"], color: ["color", "mono"], paper: ["a4", "letter"], theme: ["dyslexia", "ink-saver"] };
// Default spacing (multiples of the theme unit): between blocks, and inside a framed block. `page.gap` / `page.boxPadding` override them.
const GAP_UNITS = 1.5, BOX_PAD_UNITS = 0.75;
// Text-like blocks whose height falls as they get wider: polish may choose their width (1..N-1 columns) when the author gave no `layout.span`.
const AUTO_SPAN = new Set(["paragraph", "bullets", "numbered", "callout", "steps", "terms", "kv", "qa", "quote", "checklist", "proscons", "comparison", "cheatTable", "objectives", "outline"]);
const WIDE_DEFAULT = new Set(["answerKey", "glossary", "index", "toc"]);
const NOBOX = new Set(["heading", "divider", "spacer", "pageBreak", "caption", "footnote", "_sources", "callout", "summaryBox", "objectives", "card", "formulaCard", "workedExample", "glossary", "answerKey", "frame", "flashcards", "tileGrid", "mnemonic", "ladder", "comparison", "cheatTable", "kv", "tracker", "code", "canvas", "toc", "proscons", "matching"]);

export class Opts {
  constructor(kw = {}) {
    Object.assign(this, { variants: [], answers: null, density: "auto", pages: null, draft: false, seed: 0, boxes: null, fill: null, polish: null, columns: null, contents: null, key_page: null, profile: "default", backend: "native", theme_sync: null, overrides: null }, kw);
  }
}

export function parsePage(doc, variants, colsOverride = null) {
  const pg = doc.page || {}; let size = has(pg, "size") ? pg.size : "a4";
  if (variants.includes("paper:letter")) size = "letter"; if (variants.includes("paper:a4")) size = "a4";
  const m = /^\s*(\S+)\s*[x×]\s*(\S+?)\s*$/.exec(String(size)); let W, H;
  if (has(PAGES, String(size).toLowerCase())) [W, H] = PAGES[String(size).toLowerCase()];
  else if (m) { W = parseLen(m[1], { dflt: 595 }); H = parseLen(m[2], { dflt: 842 }); } else [W, H] = PAGES.a4;
  if (pg.orientation === "landscape" && W < H) [W, H] = [H, W];
  let mg = has(pg, "margins") ? pg.margins : "12mm"; mg = Array.isArray(mg) ? mg : isStr(mg) ? mg.trim().split(/\s+/) : [mg];
  const mv = mg.map((x) => parseLen(x, { dflt: 34 })); let t, r, b, l;
  if (mv.length === 1) [t, r, b, l] = [mv[0], mv[0], mv[0], mv[0]]; else if (mv.length === 2) [t, r, b, l] = [mv[0], mv[1], mv[0], mv[1]]; else if (mv.length === 3) [t, r, b, l] = [mv[0], mv[1], mv[2], mv[1]]; else [t, r, b, l] = mv.slice(0, 4);
  const cfg = has(pg, "columns") ? pg.columns : 1, base = cfg === "auto" ? 3 : parseInt(cfg, 10);
  return { W, H, top: t, right: r, bottom: b, left: l, cols: Number.isInteger(colsOverride) ? colsOverride : base, orig_cols: base, gutter: parseLen(has(pg, "gutter") ? pg.gutter : "5mm", { dflt: 14 }), gap: has(pg, "gap") ? parseLen(pg.gap, { dflt: null }) : null, pad: has(pg, "boxPadding") ? parseLen(pg.boxPadding, { dflt: null }) : null, header: pg.header || null, footer: pg.footer || null };
}

function* strGen(v) { if (isStr(v)) yield v; else if (Array.isArray(v)) for (const x of v) yield* strGen(x); else if (isObj(v)) for (const [k, x] of Object.entries(v)) if (!["children", "style", "layout", "when"].includes(k)) yield* strGen(x); }
function stringsOf(b) { const out = []; for (const [k, v] of Object.entries(b)) { if (["id", "type", "asset", "dataRef", "over", "ref", "url"].includes(k)) continue; for (const s of strGen(v)) out.push(s); } return out; }

export class Prep {
  constructor(project, opts = null) {
    this.opts = opts || new Opts(); this.project = project; this.seed = this.opts.seed;
    const d = normalize(project.doc); assignIds(d); this.doc = d;
    this.appearance = applyAppearance(d, this.opts); // user theme-sync / render overrides, applied to the private copy only
    this.vars = this._variants(d);
    this.theme = new Theme(d.theme, { mono: this.vars_flat.includes("color:mono"), dyslexia: this.vars_flat.includes("theme:dyslexia"), project, ink_saver: this.vars_flat.includes("theme:ink-saver") });
    this.fonts = new FontBook();
    const fit = d.fit || {};
    this.min_font = parseLen(fit.minFont, { dflt: null }) || parseLen((this.theme.print || {}).minFont, { dflt: null }) || 6.5;
    this.policy = this.opts.answers || (d.answers || {}).policy || "key";
    if (this.opts.answers === null && this.vars.audience === "teacher") this.policy = "inline";
    this.source_ids = ((d.meta || {}).sources || []).map((s) => s.id);
    this.columns_tried = null;
    this.geom = parsePage(d, this.vars_flat, Number.isInteger(this.opts.columns) ? this.opts.columns : null);
    const g = this.geom, N = g.cols; g.colw = (g.W - g.left - g.right - (N - 1) * g.gutter) / N;
    g.hh = g.header ? this.theme.body_pt * 2.2 : 0; g.fh = g.footer ? this.theme.body_pt * 2.2 : 0;
    g.bw = g.W - g.left - g.right; g.bh = g.H - g.top - g.bottom - g.hh - g.fh;
    let blocks = expandBlocks(d.blocks, project);
    blocks = normalize({ blocks }).blocks; assignIds({ blocks });
    blocks = pruneWhen(blocks, this.varsData()); blocks = flattenSections(blocks);
    this.byid = {}; this.terms_seen = new Set(); this.page_of = new Map(); this.page_version = 0; this.cache = new Map(); this.wb = new Set();
    this.links_wanted = new Set(); this.dead_links = new Set();
    this._prepass(blocks); this.flow = blocks;
    this.has_glossary = walkFlat(this.flow).some((b) => b.type === "glossary");
    this.key_own = this.opts.key_page !== null && this.opts.key_page !== undefined ? this.opts.key_page : (d.answers || {}).keyPage === "own";
    this._contentsSetup();
    if (["key", "rotate180"].includes(this.policy) && this.answer_entries.length && !walkFlat(this.flow).some((b) => b.type === "answerKey")) this.flow.push({ type: "answerKey", id: "_key", layout: { span: "full", priority: 2 }, from: "auto" });
    if (this.usesSources()) this.flow.push({ type: "_sources", id: "_sources", layout: { span: "full", priority: 3 } });
    this.key_id = null;
    if (this.answer_entries.length && this.policy !== "hidden") { const k = walkFlat(this.flow).find((b) => b.type === "answerKey"); this.key_id = k ? k.id : null; }
    for (const b of this.flow) if (!has(this.byid, b.id)) this.byid[b.id] = b;
    this.title = (d.meta || {}).title || "SMgen sheet";
    this.fill = this.opts.fill !== null && this.opts.fill !== undefined ? this.opts.fill : !!(d.fit || {}).fill;
    this.polish = this.opts.polish !== null && this.opts.polish !== undefined ? !!this.opts.polish : (d.fit || {}).polish !== false;
    this.shuffle_window = has(d.fit || {}, "shuffleWindow") ? d.fit.shuffleWindow : 3;
    this.auto_span = (d.fit || {}).autoSpan !== false;
    const pb = has(d.page || {}, "boxes") ? d.page.boxes : true;
    this.boxes = this.opts.boxes !== null && this.opts.boxes !== undefined ? this.opts.boxes : !(pb === false || pb === "none");
  }
  _variants(d) {
    const dv = d.variants || {};
    const known = { audience: (dv.audience || BUILTIN_VARIANTS.audience).slice(), color: (dv.color || BUILTIN_VARIANTS.color).slice(), paper: BUILTIN_VARIANTS.paper, theme: BUILTIN_VARIANTS.theme };
    const res = { audience: known.audience[0], color: known.color[0], paper: (d.page || {}).size || "a4" };
    this.vars_flat = [];
    for (const v of this.opts.variants) {
      const hit = Object.keys(known).filter((k) => known[k].includes(v));
      if (!hit.length) throw new SmgenError("unknown variant '" + v + "' (known: " + [...new Set(Object.values(known).flat())].sort().join(", ") + ")", EXIT.USAGE, "E_USAGE");
      res[hit[0]] = v; this.vars_flat.push(hit[0] + ":" + v);
    }
    for (const k of ["audience", "color"]) { const s = k + ":" + res[k]; if (!this.vars_flat.includes(s)) this.vars_flat.push(s); }
    return res;
  }
  varsData() { return { variant: this.vars, meta: this.doc.meta || {}, page: this.doc.page || {}, answers: { policy: this.policy } }; }
  usesSources() {
    if (!((this.doc.meta || {}).sources || []).length) return false;
    const re = new RegExp("\\[(S\\d+|" + this.source_ids.map(escapeRe).join("|") + ")\\]");
    return walkFlat(this.flow).some((b) => stringsOf(b).some((s) => re.test(s)));
  }
  _prepass(blocks) {
    this.hnum = new Map(); this.fnum = new Map(); this.headings = []; const cnt = [0, 0, 0, 0]; let fn = 0;
    this.terms_by_block = new Map(); this.term_defs = new Map(); const order = [];
    for (const b of walkFlat(blocks)) {
      this.byid[b.id] = b; const t = b.type;
      if (t === "heading") {
        const lv = parseInt(has(b, "level") ? b.level : 2, 10); cnt[lv - 1]++; for (let k = lv; k < 4; k++) cnt[k] = 0;
        this.hnum.set(b.id, cnt.slice(0, lv).filter((x) => x).join(".") || String(cnt[lv - 1])); this.headings.push([lv, b.text, b.id]);
      }
      if (t === "formula" && b.numbered) { fn++; this.fnum.set(b.id, fn); }
      if (t === "terms") for (const it of b.items || []) this.term_defs.set(T.plain(it.term).toLowerCase(), it.def);
      let ts = []; for (const s of stringsOf(b)) ts = ts.concat(T.termsIn(s));
      if (ts.length) { this.terms_by_block.set(b.id, ts); for (const x of ts) if (!order.includes(x)) order.push(x); }
    }
    this.term_order = order;
    for (const [k, v] of Object.entries(((this.doc.defs || {}).glossary) || {})) if (!this.term_defs.has(k.toLowerCase())) this.term_defs.set(k.toLowerCase(), v);
    [this.labels, this.answer_entries] = collectAnswers(blocks, this.seed);
    const refs = new Set();
    for (const b of walkFlat(blocks)) { for (const s of stringsOf(b)) for (const r of T.eqrefsIn(s)) refs.add(r); for (const u of b.uses || []) refs.add(u); }
    let nEq = 0;
    for (const b of walkFlat(blocks)) if ((b.type === "formula" || b.type === "formulaCard") && (b.numbered || refs.has(b.id))) { nEq++; this.fnum.set(b.id, nEq); }
  }
  short_label(rid) {
    const b = this.byid[rid]; if (!b) return rid;
    for (const k of ["text", "title", "caption"]) if ((isStr(b[k]) || Array.isArray(b[k])) && b[k] && b[k].length) return [...T.plain(b[k])].slice(0, 40).join("");
    return rid;
  }
  glossary_entries(includeUnused, sortBy) {
    let ents = this.term_order.map((t) => [t, this.term_defs.has(t.toLowerCase()) ? this.term_defs.get(t.toLowerCase()) : ""]);
    if (includeUnused) { const seen = new Set(this.term_order.map((t) => t.toLowerCase())); for (const [k, v] of this.term_defs) if (!seen.has(k)) ents.push([k, v]); }
    if (sortBy !== "order") ents = sortedBy(ents, (e) => e[0].toLowerCase());
    return ents;
  }
  index_entries() {
    return sortedBy(this.term_order, (t) => t.toLowerCase()).map((t) => {
      const seen = new Set(), pl = [];
      for (const [bid, ts] of this.terms_by_block) { const pg = this.page_of.get(bid); if (ts.includes(t) && pg && !seen.has(pg)) { seen.add(pg); pl.push([pg, bid]); } }
      pl.sort((a, b) => cmpKey(a, b)); return [t, pl];
    });
  }
  _contentsSetup() {
    let pc = has(this.doc.page || {}, "contents") ? this.doc.page.contents : false;
    if (this.opts.contents !== null && this.opts.contents !== undefined) pc = this.opts.contents;
    this.contents_cfg = null; this.toc_id = null; this.contents_own = false;
    const existing = walkFlat(this.flow).find((b) => b.type === "toc"); if (existing) this.toc_id = existing.id;
    if (pc === false || pc === null || pc === undefined || pc === "off") return;
    const cfg = { mode: "always", checklist: true, depth: 2, minPages: 3, title: "Contents", ownPage: true, cols: null };
    if (pc === "auto") cfg.mode = "auto"; else if (isObj(pc)) Object.assign(cfg, pc);
    this.contents_cfg = cfg; if (!existing && cfg.mode === "always") this.insert_contents();
  }
  insert_contents() {
    const cfg = this.contents_cfg, blk = { type: "toc", id: "_toc", checklist: cfg.checklist, depth: cfg.depth, title: cfg.title, layout: { span: "full", priority: 1 } };
    if (cfg.cols) blk.cols = cfg.cols;
    this.flow.unshift(blk); this.byid._toc = blk; this.toc_id = "_toc"; this.contents_own = !!(has(cfg, "ownPage") ? cfg.ownPage : true); this.page_version++;
  }
  needs_two_pass() { return walkFlat(this.flow).some((b) => ["toc", "miniToc", "index"].includes(b.type) || stringsOf(b).some((s) => s.includes("@page("))); }
  ctx_for(density, scale) { const k = "ctx|" + density + "|" + pyRound(scale, 3); if (!this.cache.has(k)) this.cache.set(k, new Ctx(this, density, scale)); return this.cache.get(k); }
  item(b, w, density, scale) {
    const k = [b.id, pyRound(w, 1), density, pyRound(scale, 3), this.page_version].join("|");
    if (!this.cache.has(k)) {
      const ctx = this.ctx_for(density, scale), lb = (b.layout || {}).box, framed = lb !== undefined && lb !== null ? lb : this.boxes && !NOBOX.has(b.type);
      if (framed) {
        const gp = this.geom.pad, bp = gp !== null && gp !== undefined ? Math.max(0, gp) * ctx.dens.space * (0.55 + 0.45 * ctx.scale) : ctx.sp(BOX_PAD_UNITS), inner = buildBlock(ctx, b, w - 2 * bp);
        if (inner.h <= 0) this.cache.set(k, inner);
        else { const h = inner.h + 2 * bp; this.cache.set(k, new Item(h, (pen) => { pen.rect(0, 0, w, h, { stroke: "muted.mid", sw: this.theme.hair * 1.4, r: this.theme.radius * 0.5 }); inner.draw(pen.sub(bp, bp)); }, w, inner.bm)); }
      } else this.cache.set(k, buildBlock(ctx, b, w));
    }
    return this.cache.get(k);
  }
}

// ------------------------------------------------------------------ layout
class LState {
  constructor(density = "comfortable") { this.density = density; this.shrink = {}; this.dropped = new Set(); this.grow = 1.0; this.gapmul = 1.0; this.polish = false; }
  copy() { const s = new LState(this.density); s.shrink = Object.assign({}, this.shrink); s.dropped = new Set(this.dropped); s.grow = this.grow; s.gapmul = this.gapmul; s.polish = this.polish; return s; }
}
class Layout {
  constructor() { this.pages = []; this.placed = new Map(); this.oversize = []; this.errors = []; }
  get npages() { return this.pages.length; }
  page_used(i) { return this.pages.length ? Math.max(...this.pages[i].y) : 0; }
  overflow_mm(target) { let s = 0; for (let i = target; i < this.npages; i++) s += this.page_used(i); return s / MM; }
}
function spanOf(lay, N, orig = null) {
  const s = has(lay, "span") ? lay.span : 1;
  if (s === "full" || lay.region === "banner") return N;
  let v = parseInt(s, 10); if (orig && orig !== N) v = pyRound((v * N) / orig);
  return Math.max(1, Math.min(v, N));
}
// Second pass: "settle" a placed page, then lock it.
// The greedy pass leaves ragged column bottoms and tops that miss each other by a few points. Here every rigid group of
// placements (a keep-with-next unit moves as one) is treated as a cell in a per-column stack; multi-column cells are
// anchors that never move. Within the slack each stack has before the next anchor (or the page's content bottom):
//   1. snap: a cell whose top is a little above a neighbouring column's top is pushed down onto that line; both cells are locked
//   2. justify: leftover slack is spread evenly over the gaps between locks (capped), so column bottoms end flush
// Blocks only ever move down, never past the slack they already had, so page count and fit never change.
// A page that fails the overlap/bounds check is restored. Every placement is marked locked afterwards.
function settleLayout(lay, N, gap, tol, cap) {
  const stats = { snapped: 0, stretched: 0, snapPt: 0, stretchPt: 0, residPt: 0, reverted: 0, stagger: 0 };
  for (const pg of lay.pages) {
    if (!pg.pl.length) continue;
    if (pg.pl.some((p) => p.oversize)) { for (const p of pg.pl) p.locked = true; continue; }
    const cm = new Map();
    for (const p of pg.pl) {
      const k = p.grp || p; let c = cm.get(k);
      if (!c) { c = { c0: p.col, span: p.span, ps: [], y: p.y, b: p.y + p.h, off: 0, lock: false, seq: cm.size, iv: null, idx: 0 }; cm.set(k, c); }
      c.ps.push(p); c.y = Math.min(c.y, p.y); c.b = Math.max(c.b, p.y + p.h);
    }
    const cells = [...cm.values()], extent = Math.max(...cells.map((c) => c.b));
    const stacks = Array.from({ length: N }, () => []);
    for (const c of cells) for (let k = c.c0; k < c.c0 + c.span && k < N; k++) stacks[k].push(c);
    const ivs = [];
    for (const s of stacks) {
      s.sort((a, b) => a.y - b.y || a.seq - b.seq);
      let run = [];
      const close = (next) => {
        if (!run.length) return;
        const U = next ? next.y - gap : extent, last = run[run.length - 1], iv = { cells: run, S: Math.max(0, U - last.b) };
        if (iv.S < 0.05) iv.S = 0;
        run.forEach((c, i) => { c.iv = iv; c.idx = i; }); ivs.push(iv); run = [];
      };
      for (const c of s) { if (c.span > 1) close(c); else run.push(c); }
      close(null);
    }
    // 1. snap near-miss tops, lowest cell first so the line it snaps to is already final
    const top = (c) => c.y + c.off;
    const singles = cells.filter((c) => c.span === 1 && c.iv).sort((a, b) => b.y - a.y || b.seq - a.seq);
    for (const A of singles) {
      let best = null;
      for (const B of cells) {
        if (B === A || (B.c0 <= A.c0 && A.c0 < B.c0 + B.span)) continue;
        const d = top(B) - top(A);
        if (d >= -1e-6 && d <= tol && (best === null || d < best.d)) best = { B, d };
      }
      if (!best) continue;
      const { B, d } = best, iv = A.iv;
      if (d <= 0.05) { A.lock = true; B.lock = true; continue; }
      const need = A.off + d; let ok = need <= iv.S + 1e-6;
      for (let j = A.idx + 1; j < iv.cells.length && ok; j++) if (iv.cells[j].off < need && iv.cells[j].lock) ok = false;
      if (!ok) continue;
      A.off = need; for (let j = A.idx + 1; j < iv.cells.length; j++) iv.cells[j].off = Math.max(iv.cells[j].off, need);
      A.lock = true; B.lock = true; stats.snapped++; stats.snapPt += d;
    }
    // 2. spread what is left evenly between the locks, ending flush with the next anchor / the page's content bottom
    for (const iv of ivs) {
      const cs = iv.cells, m = cs.length, fx = [];
      for (let i = 0; i < m; i++) if (i === 0 || cs[i].lock) fx.push(i);
      for (let s = 0; s + 1 < fx.length; s++) { const a = fx[s], b = fx[s + 1]; for (let i = a + 1; i < b; i++) cs[i].off = cs[a].off + ((cs[b].off - cs[a].off) * (i - a)) / (b - a); }
      const f = fx[fx.length - 1], n = m - 1 - f;
      if (n > 0) {
        const e = Math.max(0, Math.min((iv.S - cs[f].off) / n, (cap - 1) * gap));
        for (let i = f + 1; i < m; i++) cs[i].off = cs[f].off + e * (i - f);
      }
      if (cs[m - 1].off - cs[0].off > 0.05) stats.stretched++;
      stats.stretchPt += cs[m - 1].off - cs[0].off; stats.residPt += Math.max(0, iv.S - cs[m - 1].off);
    }
    // verify: no gap ends up smaller than it was placed (or than the nominal gap), nothing beyond the content bottom; otherwise put the page back exactly as placed
    let bad = false;
    for (const s of stacks) for (let i = 1; i < s.length && !bad; i++) if (s[i].y + s[i].off - (s[i - 1].b + s[i - 1].off) < Math.min(s[i].y - s[i - 1].b, gap) - 0.02) bad = true;
    if (!bad && cells.some((c) => c.b + c.off > extent + 0.02)) bad = true;
    if (bad) { stats.reverted++; for (const c of cells) c.off = 0; }
    // clutter: blocks whose top lines up with nothing in another column (a brick-like stagger rather than a grid of rows)
    for (const c of cells) if (c.y + c.off > 0.6 && !cells.some((d) => d !== c && (d.c0 >= c.c0 + c.span || c.c0 >= d.c0 + d.span) && Math.abs(d.y + d.off - (c.y + c.off)) < 0.6)) stats.stagger++;
    for (const c of cells) for (const p of c.ps) { p.y += c.off; p.dy = c.off; p.locked = true; }
  }
  return stats;
}

function runLayout(prep, st) {
  const g = prep.geom, N = g.cols, colw = g.colw, gut = g.gutter, H = g.bh, gap = Math.max(0, g.gap !== null ? g.gap : prep.theme.unit_pt * GAP_UNITS) * DENSITY[st.density].space * st.gapmul;
  const blocks = prep.flow.filter((b) => !st.dropped.has(b.id)); let units = [], i = 0;
  while (i < blocks.length) { const grp = [blocks[i]]; while ((grp[grp.length - 1].layout || {}).keep === "with-next" && i + grp.length < blocks.length) grp.push(blocks[i + grp.length]); i += grp.length; units.push(grp); }
  const tail = units.filter((u) => (u[0].type === "answerKey" || u[0].type === "_sources") && (u[0].placement || "last-page") === "last-page");
  units = units.filter((u) => !tail.includes(u)).concat(tail);
  const eff = (bb) => { const l = Object.assign({}, bb.layout || {}); if (!has(l, "span") && WIDE_DEFAULT.has(bb.type)) l.span = "full"; return l; };
  const memo = new Map(), spanSel = new Map();
  const baseSpan = (u) => Math.max(...u.map((bb) => spanOf(eff(bb), N, g.orig_cols)));
  const prepUnit = (u) => {
    const span = spanSel.has(u) ? spanSel.get(u) : baseSpan(u); let m = memo.get(u); if (!m) memo.set(u, (m = new Map()));
    if (m.has(span)) return m.get(span);
    const first = u[0], w = span * colw + (span - 1) * gut;
    const items = u.map((b) => [b, prep.item(b, w, st.density, (has(st.shrink, b.id) ? st.shrink[b.id] : 1.0) * st.grow)]).filter(([, it]) => it.h > 0);
    const r = items.length ? { first, span, w, items, h: sum(items.map(([, it]) => it.h)) + gap * (items.length - 1) } : null;
    m.set(span, r); return r;
  };
  // First pass: greedy masonry placement of the units in the given order.
  const place = (order) => {
    const lay = new Layout(), newPage = () => lay.pages.push({ y: new Array(N).fill(0.0), pl: [] });
    newPage(); let force = false;
    const putItems = (pg, pu, c, top, why, over) => {
      let y = top;
      for (const [b, it] of pu.items) {
        const p = { id: b.id, blk: b, item: it, grp: pu, page: lay.pages.length - 1, col: c, span: pu.span, x: c * (colw + gut), y, w: pu.w, h: it.h, scale: has(st.shrink, b.id) ? st.shrink[b.id] : 1.0, grow: st.grow, why, oversize: over };
        pg.pl.push(p); lay.placed.set(b.id, p); y += it.h + gap;
      }
    };
    const done = new Set();
    // Before a block spanning several columns closes off the area above it, pull later narrower blocks forward
    // into any gaps left beside/under shorter columns (without moving the wide block down).
    const backfill = (pg, ui, c, span, top) => {
      for (let guard = 0; guard < 64; guard++) {
        let found = null;
        for (let vj = ui + 1; vj < order.length && !found; vj++) {
          if (done.has(vj)) continue;
          const v = order[vj], vf = v[0], vl = vf.layout || {};
          if (vf.type === "pageBreak" || vl.break === "before" || vl.break === "after" || vf.id === prep.toc_id) break;
          if (tail.includes(v) || vl.region === "side" || (vf.type === "answerKey" && prep.key_own)) continue;
          const pv = prepUnit(v); if (!pv || pv.span > span) continue;
          let bt = null, bc = -1;
          for (let cc = c; cc <= c + span - pv.span; cc++) { const t = Math.max(...pg.y.slice(cc, cc + pv.span)); if (t + pv.h + gap <= top + 0.5 && (bt === null || t < bt)) { bt = t; bc = cc; } }
          if (bt !== null) found = [vj, pv, bc, bt];
        }
        if (!found) return;
        const [vj, pv, cc, t] = found; done.add(vj);
        putItems(pg, pv, cc, t, "backfilled into gap beside a wider block", false);
        for (let k = cc; k < cc + pv.span; k++) pg.y[k] = Math.min(H, t + pv.h + gap);
      }
    };
    for (let ui = 0; ui < order.length; ui++) {
      if (done.has(ui)) continue;
      const u = order[ui], first = u[0], fl = Object.assign({}, first.layout || {});
      if (!has(fl, "span") && WIDE_DEFAULT.has(first.type)) fl.span = "full";
      if (first.type === "answerKey" && prep.key_own) fl.break = "before";
      if (first.id === prep.toc_id && prep.contents_own) fl.break = "after";
      if (first.type === "pageBreak") { force = true; continue; }
      const pu = prepUnit(u); if (!pu) continue;
      const { span, h } = pu;
      let pg = lay.pages[lay.pages.length - 1];
      if ((force || fl.break === "before") && pg.y.some((v) => v)) { newPage(); pg = lay.pages[lay.pages.length - 1]; }
      force = fl.break === "after";
      let why = null, cands = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        cands = [];
        for (let c = 0; c <= N - span; c++) { if (fl.region === "side" && c + span !== N) continue; const top = Math.max(...pg.y.slice(c, c + span)); if (top + h <= H + 0.5) cands.push([top, c]); }
        if (cands.length) break;
        if (!pg.y.some((v) => v)) break;
        newPage(); pg = lay.pages[lay.pages.length - 1]; why = "new page: no column span fit remaining space";
      }
      let top, c, over;
      if (cands.length) { [top, c] = minBy(cands, (x) => x); why = why || "lowest feasible top among " + cands.length + " candidate column start(s)"; over = false; }
      else {
        c = fl.region === "side" ? N - span : 0; top = 0.0; over = true; why = "oversize: taller than page body (" + (h / MM).toFixed(1) + "mm > " + (H / MM).toFixed(1) + "mm)";
        lay.oversize.push(first.id); if ((fl.fit || "shrink") === "error") lay.errors.push(first.id);
      }
      if (!over && span > 1 && !fl.break) backfill(pg, ui, c, span, top);
      putItems(pg, pu, c, top, why, over);
      const end = !over ? Math.min(H, top + h + gap) : H;
      for (let k = c; k < c + span; k++) pg.y[k] = end;
    }
    if (lay.pages.length && !lay.pages[lay.pages.length - 1].pl.length && lay.pages.length > 1) lay.pages.pop();
    return lay;
  };
  let lay;
  if (!st.polish) lay = place(units);
  else {
    // Polish: (a) shuffle blocks slightly, then (b) settle and lock the result.
    // Blocks may move at most `win` places from where the author put them, never across full-width blocks, page/column breaks,
    // the contents, side regions or the answer key, and a heading travels with the block after it. Each candidate order is placed
    // and settled, and scored on [oversize, pages, unevenness]; the search starts from the author's order and only accepts
    // strictly better layouts, so it can never cost a page.
    const win = prep.shuffle_window, tol = Math.min(gap, prep.theme.unit_pt * 1.2), cap = 2.0;
    const fixedU = (u) => { const f = u[0], l = f.layout || {}, pu = prepUnit(u); return f.type === "pageBreak" || l.break === "before" || l.break === "after" || f.id === prep.toc_id || tail.includes(u) || l.region === "side" || l.region === "banner" || f.type === "answerKey" || f.type === "_sources" || (pu ? pu.span : spanOf(eff(f), N, g.orig_cols)) >= N; };
    const slots = []; let seg = null, open = false;
    for (const u of units) {
      if (fixedU(u)) { slots.push({ fixed: u }); seg = null; open = false; continue; }
      if (!seg) { seg = { chains: [], order: [] }; slots.push({ seg }); open = false; }
      if (open) seg.chains[seg.chains.length - 1].units.push(u); else seg.chains.push({ units: [u], i0: seg.chains.length });
      open = u[0].type === "heading";
    }
    const segs = slots.filter((s) => s.seg).map((s) => s.seg); segs.forEach((s) => { s.order = s.chains.slice(); });
    const flat = () => slots.flatMap((s) => (s.fixed ? [s.fixed] : s.seg.order.flatMap((c) => c.units)));
    const disp = () => sum(segs.map((s) => sum(s.order.map((c, k) => Math.abs(k - c.i0)))));
    // Shape: text-like blocks without an authored span may be tall (1 column) or wide (2..N-1), so groups of blocks can tile a neat rectangle.
    const autoU = [], cand = [];
    if (prep.auto_span && N >= 3) { for (let k = 1; k < N; k++) cand.push(k); for (const s of segs) for (const c of s.chains) for (const u of c.units) if (u.length === 1 && !has(u[0].layout || {}, "span") && AUTO_SPAN.has(u[0].type)) autoU.push(u); }
    const nShaped = () => autoU.filter((u) => spanSel.has(u) && spanSel.get(u) !== baseSpan(u)).length;
    const evalNow = () => {
      const l = place(flat()), s = settleLayout(l, N, gap, tol, cap);
      return { l, s, key: [l.oversize.length + l.errors.length, l.npages, pyRound(s.residPt + 0.3 * s.stretchPt + 0.5 * s.snapPt + 0.4 * gap * s.stagger + 0.75 * gap * (disp() + nShaped()), 1)] };
    };
    let cur = evalNow(), budget = 900;
    for (let sweep = 0; sweep < 10 && budget > 0; sweep++) {
      let move = null, bestEv = cur;
      for (const s of segs) {
        const n = s.order.length;
        for (let a = 0; a < n && budget > 0 && win > 0; a++) for (let b = Math.max(0, a - win); b <= Math.min(n - 1, a + win) && budget > 0; b++) {
          if (a === b) continue;
          const trial = s.order.slice(), [mv] = trial.splice(a, 1); trial.splice(b, 0, mv);
          if (trial.some((c, k) => Math.abs(k - c.i0) > win)) continue;
          budget--; const keep = s.order; s.order = trial; const ev = evalNow(); s.order = keep;
          if (cmpKey(ev.key, bestEv.key) < 0) { bestEv = ev; move = { s, trial }; }
        }
      }
      for (const u of autoU) {
        const was = spanSel.has(u) ? spanSel.get(u) : baseSpan(u);
        for (const k of cand) {
          if (k === was || budget <= 0) continue;
          budget--; spanSel.set(u, k); const ev = evalNow();
          if (cmpKey(ev.key, bestEv.key) < 0) { bestEv = ev; move = { u, k }; }
        }
        spanSel.set(u, was);
      }
      if (!move) break;
      if (move.s) move.s.order = move.trial; else spanSel.set(move.u, move.k);
      cur = bestEv;
    }
    // the winning layout was placed with the winning spans, but later candidates may have overwritten spanSel entries: replay it
    cur = evalNow();
    lay = cur.l; lay.polish = Object.assign({ moved: sum(segs.map((s) => s.order.filter((c, k) => k !== c.i0).length)), evaluated: 900 - budget, shaped: nShaped() }, cur.s);
  }
  lay.pages.forEach((pg, pi) => { for (const p of pg.pl) prep.page_of.set(p.id, pi + 1); });
  return lay;
}
function layoutStable(prep, st) {
  prep.page_version++; let lay = runLayout(prep, st);
  if (prep.needs_two_pass()) for (let k = 0; k < 2; k++) {
    const prev = new Map(prep.page_of); prep.page_version++; lay = runLayout(prep, st);
    if (prev.size === prep.page_of.size && [...prev].every(([a, b]) => prep.page_of.get(a) === b)) break;
  }
  return lay;
}

// ------------------------------------------------------------------ fit
export function fitDocument(prep, target = null, strict = false) {
  const d = prep.doc, fit = d.fit || {}; target = target || fit.targetPages || null;
  const mode = fit.onOverflow || "shrink"; let enforceTarget = target;
  if (mode === "continue" && !prep.opts.pages) enforceTarget = null;
  let ladder = fit.densityLadder || ["comfortable", "compact", "dense"], start;
  if (prep.opts.density !== "auto") { start = prep.opts.density; ladder = [start]; } else start = ladder.includes(prep.theme.density) ? prep.theme.density : ladder[0];
  const cc = prep.contents_cfg;
  if (cc && cc.mode === "auto" && prep.toc_id === null) { const trial = layoutStable(prep, new LState(start)); if (trial.npages >= cc.minPages && prep.headings.filter((h) => h[0] <= cc.depth).length >= 3) prep.insert_contents(); }
  const st = new LState(start); let lay = layoutStable(prep, st);
  const rep = { ok: true, targetPages: target, actualPages: lay.npages, overflow: [], applied: [], blocks: [], suggestions: [], mode, startDensity: start };
  const bad = (l) => !!(enforceTarget && (l.npages > enforceTarget || l.errors.length)) || !!(l.oversize.length && mode !== "continue") || !!l.errors.length;
  const ov = (l) => (target ? l.overflow_mm(target) : l.oversize.length * 10.0);
  if (bad(lay) && (mode === "shrink" || mode === "drop") && (target || lay.oversize.length)) {
    for (const dn of start && ladder.includes(start) ? ladder.slice(ladder.indexOf(start) + 1) : ladder) {
      if (!bad(lay)) break;
      st.density = dn; const prev = lay; lay = layoutStable(prep, st);
      rep.applied.push({ strategy: "density", from: !rep.applied.length ? start : rep.applied[rep.applied.length - 1].to, to: dn, savedMm: pyRound(ov(prev) - ov(lay), 1) });
    }
    const floor = Math.max(0.5, prep.min_font / (prep.theme.body_pt * DENSITY[st.density].font));
    const noShrink = (b) => ["clip", "continue", "error"].includes((b.layout || {}).fit);
    for (const prio of [5, 4, 3, 2]) {
      if (!bad(lay)) break;
      let cand = prep.flow.filter((b) => (has(b.layout || {}, "priority") ? b.layout.priority : 3) === prio && !st.dropped.has(b.id) && b.type !== "pageBreak");
      if (prio === 3 && lay.oversize.length) cand = cand.concat(lay.oversize.map((i) => prep.byid[i]).filter((b) => !cand.includes(b)));
      if (!cand.length) continue;
      let sc = 1.0; const prev = lay;
      while (bad(lay) && sc > floor + 1e-6) { sc = Math.max(floor, sc * 0.94); for (const b of cand) { if (noShrink(b)) continue; st.shrink[b.id] = sc; } lay = layoutStable(prep, st); }
      const changed = cand.filter((b) => (has(st.shrink, b.id) ? st.shrink[b.id] : 1.0) < 1.0 && !noShrink(b)).map((b) => b.id);
      if (changed.length) rep.applied.push({ strategy: "shrink", priority: prio, blocks: changed, scale: pyRound(sc, 3), savedMm: pyRound(ov(prev) - ov(lay), 1) });
    }
    if (mode === "drop" && bad(lay)) {
      const cand = sortedBy(prep.flow.filter((b) => (has(b.layout || {}, "priority") ? b.layout.priority : 3) === 5), (b) => -(lay.placed.has(b.id) ? lay.placed.get(b.id).h : 0));
      for (const b of cand) { if (!bad(lay)) break; const prev = lay; st.dropped.add(b.id); lay = layoutStable(prep, st); rep.applied.push({ strategy: "drop", blocks: [b.id], savedMm: pyRound(ov(prev) - ov(lay), 1) }); }
    }
  }
  if (prep.fill && !bad(lay) && !rep.applied.some((a) => a.strategy === "shrink" || a.strategy === "drop")) [lay] = fillPages(prep, st, lay, target || lay.npages, rep, has(fit, "maxScale") ? fit.maxScale : 1.8);
  // Polish once, on the layout the fit loop settled on (never costs a page: the search starts from this very layout).
  if (prep.polish) { st.polish = true; lay = layoutStable(prep, st); }
  const finalBad = bad(lay);
  rep.ok = !finalBad; rep.actualPages = lay.npages; rep.columns = prep.geom.cols; rep.contents = !!prep.toc_id;
  if (prep.columns_tried) rep.columnsTried = prep.columns_tried;
  let u = 0; for (let i = 0; i < lay.npages; i++) u += lay.page_used(i);
  rep.used = pyRound(u / Math.max(1, lay.npages * prep.geom.bh), 3); rep.density = st.density;
  if (lay.polish) rep.polish = { moved: lay.polish.moved, shaped: lay.polish.shaped, snapped: lay.polish.snapped, stretched: lay.polish.stretched, stretchMm: pyRound(lay.polish.stretchPt / MM, 1), unevenMm: pyRound(lay.polish.residPt / MM, 1), reverted: lay.polish.reverted };
  if (target && lay.npages > target) { rep.overflow = []; for (let i = target; i < lay.npages; i++) rep.overflow.push({ page: i + 1, region: "main", excessMm: pyRound(lay.page_used(i) / MM, 1) }); }
  for (const bid of lay.oversize) rep.overflow.push({ page: lay.placed.get(bid).page + 1, region: "main", block: bid, excessMm: pyRound((lay.placed.get(bid).h - prep.geom.bh) / MM, 1) });
  for (const [bid, p] of lay.placed) {
    const nat = p.scale < 1.0 || (p.grow || 1.0) !== 1.0 ? prep.item(prep.byid[bid], p.w, st.density, 1.0).h : p.h;
    const e = { id: bid, page: p.page + 1, h: (p.h / MM).toFixed(1) + "mm", naturalH: (nat / MM).toFixed(1) + "mm", shrunk: p.scale < 1.0 }; if ((p.grow || 1.0) !== 1.0) e.grown = pyRound(p.grow, 3); rep.blocks.push(e);
  }
  for (const bid of st.dropped) rep.blocks.push({ id: bid, dropped: true });
  if (finalBad) rep.suggestions = suggest(prep, target, st);
  prep.state = st; return [lay, rep];
}

export function chooseColumns(project, opts, target, cands) {
  const table = [];
  for (const n of cands) {
    const o = Object.assign(Object.create(Object.getPrototypeOf(opts)), opts); o.columns = n;
    try { const p = new Prep(project, o), [, rep] = fitDocument(p, target); table.push({ columns: n, ok: rep.ok, pages: rep.actualPages, scale: (rep.fill || {}).scale || 1.0, used: rep.used }); } catch (e) { if (e instanceof SmgenError) continue; throw e; }
  }
  if (!table.length) throw new SmgenError("no column count produced a layout", EXIT.FIT, "E_FIT");
  const best = minBy(table, (r) => [r.ok ? 0 : 1, r.pages, -r.scale, -r.used]);
  return [best.columns, table];
}

function fillPages(prep, st, lay, tgt, rep, maxScale) {
  const H = prep.geom.bh, used = (l) => { let s = 0; for (let i = 0; i < l.npages; i++) s += l.page_used(i); return s / Math.max(1, l.npages * H); };
  const wbset = (l, s) => { const out = new Set(); for (const [pid, p] of l.placed) if (prep.wb.has(wbKey(pid, s.density, p.scale * s.grow))) out.add(pid); return out; };
  const baseWb = wbset(lay, st);
  const capped = (s) => {
    let l;
    for (let k = 0; k < 30; k++) {
      l = layoutStable(prep, s); const badIds = [...wbset(l, s)].filter((i) => !baseWb.has(i)); let moved = false;
      for (const i of badIds) { const cur = has(s.shrink, i) ? s.shrink[i] : 1.0; if (cur * s.grow > 1.0 + 1e-6) { s.shrink[i] = Math.max(1.0 / s.grow, cur * 0.95); moved = true; } }
      if (!moved) return l;
    }
    return l;
  };
  const ok = (l) => l.npages <= tgt && !l.oversize.length && !l.errors.length, before = used(lay);
  let lo = 1.0, hi = parseFloat(maxScale);
  for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2, t = st.copy(); t.grow = mid; if (ok(capped(t))) lo = mid; else hi = mid; }
  st.grow = lo; capped(st);
  let gLo = 1.0, gHi = 2.5;
  for (let k = 0; k < 12; k++) { const mid = (gLo + gHi) / 2, t = st.copy(); t.gapmul = mid; if (ok(layoutStable(prep, t))) gLo = mid; else gHi = mid; }
  st.gapmul = gLo; const best = layoutStable(prep, st);
  const cappedIds = Object.keys(st.shrink).filter((i) => st.shrink[i] < 1.0).sort();
  if (lo > 1.001 || gLo > 1.01) rep.applied.push({ strategy: "grow", scale: pyRound(lo, 3), gapScale: pyRound(gLo, 2), cappedBlocks: cappedIds, fillBefore: pyRound(before, 3), fillAfter: pyRound(used(best), 3) });
  rep.fill = { scale: pyRound(lo, 3), gapScale: pyRound(gLo, 2), used: pyRound(used(best), 3) };
  return [best, st];
}

function suggest(prep, target, st0) {
  const baseDoc = prep.project.doc;
  const measure = (doc) => { const p2 = new Prep(new Project(doc, prep.project.path, prep.project.files, prep.project.manifest, prep.project.base_dir), prep.opts), s = new LState(st0.density), l = layoutStable(p2, s); return [target ? l.overflow_mm(target) : 0, l]; };
  let base; try { [base] = measure(baseDoc); } catch (e) { if (e instanceof SmgenError) return []; throw e; }
  const N = prep.geom.cols, rem = [], cols = [], spans = [], nd = normalize(baseDoc);
  for (const [ptr, b] of walkBlocks(nd.blocks || [])) {
    const lay = b.layout || {}, t = b.type; if (t === "pageBreak") continue;
    if (spanOf(lay, N, prep.geom.orig_cols) < N && t !== "callout") spans.push([{ op: "add", path: "layout" in b ? ptr + "/layout/span" : ptr + "/layout", value: "layout" in b ? "full" : { span: "full" } }, null]);
    if (["glossary", "flashcards", "tileGrid"].includes(t)) { const cur = b.cols || { glossary: 2, flashcards: 2, tileGrid: 6 }[t]; if (cur < 6) cols.push([{ op: "add", path: ptr + "/cols", value: cur + 1 }, null]); }
    const pr = has(lay, "priority") ? lay.priority : 3;
    if (pr >= 5) rem.push([{ op: "remove", path: ptr }, "priority 5"]); else if (pr === 4 && !CONTAINERS.has(t)) rem.push([{ op: "remove", path: ptr }, "priority 4"]);
  }
  const out = [];
  for (const [patch, reason] of rem.concat(cols, spans).slice(0, 30)) {
    let o; try { [o] = measure(applyPatch(nd, [patch])); } catch (e) { continue; }
    if (base - o > 0.5) { const e = { estSavingMm: pyRound(base - o, 1), patch }; if (reason) e.reason = reason; out.push(e); }
  }
  out.sort((a, b) => b.estSavingMm - a.estSavingMm); return out.slice(0, 6);
}

// ------------------------------------------------------------------ drawing
function tpl(s, prep, page, pages) {
  if (!s) return "";
  return s.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => {
    if (k === "page") return String(page); if (k === "pages") return String(pages);
    let cur = prep.doc; for (const part of k.split(".")) cur = isObj(cur) ? (has(cur, part) ? cur[part] : "") : "";
    return T.plain(Array.isArray(cur) || isObj(cur) ? "" : cur);
  });
}
function finalize(prep, lay) {
  const defined = new Set([...lay.placed.keys()].map(T.dest));
  for (const p of lay.placed.values()) if (p.blk.type === "glossary") for (const [t] of prep.glossary_entries(!!p.blk.includeUnused, "alpha")) defined.add(T.tdest(t));
  const dead = [...prep.links_wanted].filter((x) => !defined.has(x));
  if (dead.some((x) => !prep.dead_links.has(x))) { for (const x of dead) prep.dead_links.add(x); prep.cache.clear(); prep.page_version++; lay = layoutStable(prep, prep.state); }
  return lay;
}
export function renderBytes(prep, lay, draft = false) {
  lay = finalize(prep, lay);
  const g = prep.geom, th = prep.theme, meta = prep.doc.meta || {};
  const c = new pdf.Canvas({ width: g.W, height: g.H, title: T.plain(meta.title || ""), author: meta.author || "", subject: meta.subject || "", keywords: (meta.tags || []).join(", "), creator: "SMgen " + TOOL_VERSION });
  const stats = { ink: 0.0 }, ctx = prep.ctx_for(prep.state.density, 1.0);
  if (prep.headings.length) c.showOutline();
  const bodyX = g.left, bodyTop = g.H - g.top - g.hh; let lastLvl = -1; const npages = Math.max(1, lay.npages);
  lay.pages.forEach((pg, pi) => {
    if (th.hex("paper").toLowerCase() !== "#ffffff") { c.setFillColor(th.color("paper")); c.rect(0, 0, g.W, g.H, 0, 1); }
    if (th.print.ruled) { let yy = bodyTop; while (yy > g.bottom) { c.setStrokeColor(th.color("rule")); c.setLineWidth(0.3); c.line(g.left, yy, g.W - g.right, yy); yy -= th.body_pt * 1.9; } }
    for (const [key, hdr] of [["header", true], ["footer", false]]) {
      const cfg = g[key]; if (!cfg) continue;
      const y = hdr ? g.H - g.top - th.body_pt * 1.2 : g.bottom + th.body_pt * 0.4;
      c.setFont(ctx.f_body, th.body_pt * 0.82); c.setFillColor(th.color("muted"));
      for (const [pos, fn] of [["left", "drawString"], ["center", "drawCentredString"], ["right", "drawRightString"]]) if (cfg[pos]) { const x = { left: g.left, center: g.left + g.bw / 2, right: g.W - g.right }[pos]; c[fn](x, y, T.fallback(tpl(cfg[pos], prep, pi + 1, npages))); }
      const ly = hdr ? y - th.body_pt * 0.5 : y + th.body_pt * 1.1;
      c.setStrokeColor(th.color("rule")); c.setLineWidth(th.hair); c.line(g.left, ly, g.W - g.right, ly);
    }
    for (const p of pg.pl.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
      const px = bodyX + p.x, py = bodyTop - p.y, pen = new Pen(c, px, py, th, stats);
      if (p.oversize) { c.saveState(); const cp = c.beginPath(); cp.rect(px, bodyTop - g.bh, p.w, g.bh); c.clipPath(cp, 0, 0); }
      pen.dest(T.dest(p.id));
      if (p.item.bm && p.scale !== null) { const [lvl, title] = p.item.bm, key = T.dest(p.id), lv = Math.min(Math.max(lvl - 1, 0), lastLvl + 1); lastLvl = lv; c.addOutlineEntry(T.fallback(title) || "section", key, lv, false); }
      p.item.draw(pen);
      if (p.oversize) c.restoreState();
    }
    const tocP = prep.toc_id ? lay.placed.get(prep.toc_id) : null;
    if (tocP && tocP.page !== pi && !prep.dead_links.has(T.dest(prep.toc_id))) {
      const cfgf = g.footer || {}, side = !cfgf.right ? "right" : !cfgf.left ? "left" : null;
      if (side) {
        const lab = T.fallback("↑ contents"), fs = th.body_pt * 0.82, tw = pdf.stringWidth(lab, ctx.f_body, fs), x0 = side === "right" ? g.W - g.right - tw : g.left, y0 = g.bottom + th.body_pt * 0.4;
        c.setFont(ctx.f_body, fs); c.setFillColor(th.color("accent")); c.drawString(x0, y0, lab); c.linkRect(T.dest(prep.toc_id), [x0, y0 - 2, x0 + tw, y0 + fs]);
      }
    }
    if (draft) { c.saveState(); c.setFillColor(th.color("danger")); c.setFillAlpha(0.12); c.setFont(ctx.f_bold, 90); c.translate(g.W / 2, g.H / 2); c.rotate(45); c.drawCentredString(0, 0, "DRAFT"); c.restoreState(); }
    c.showPage();
  });
  const bytes = c.save(); stats.ink_fraction = stats.ink / (g.W * g.H * Math.max(1, lay.npages));
  return [bytes, stats];
}
export function fontsReport(prep) { const out = []; for (const [key, [rn, resolved, fb]] of prep.fonts.reg) { const i = key.lastIndexOf("|"); out.push({ requested: key.slice(0, i), resolved, fallback: fb, mono: key.slice(i + 1) === "true" }); } return out; }
