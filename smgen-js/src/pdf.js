// pdf.js — font registry and a small PDF writer exposing the reportlab-canvas subset the renderer needs.
import { zlibSync, unzlibSync } from "fflate";
import { TTF } from "./ttf.js";
import { b64decode, sha256, utf8 } from "./util.js";
import FONTDATA from "./fontdata.js";

// ---------------------------------------------------------------- font registry
export class Font {
  constructor(name, bytes) {
    this.name = name; this.bytes = bytes; this.ttf = new TTF(bytes);
    this.ascent = this.ttf.ascent * this.ttf.scale; this.descent = this.ttf.descent * this.ttf.scale;
    this.psName = (this.ttf.names[6] || name).replace(/[^A-Za-z0-9\-]/g, "") || "Font";
    this._wcache = new Map();
  }
  stringWidth(s, size) {
    let w = 0; const t = this.ttf;
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      let cw = this._wcache.get(cp);
      if (cw === undefined) { cw = t.charWidth(cp); this._wcache.set(cp, cw); }
      w += cw;
    }
    return (w * size) / 1000;
  }
}
const FONTS = new Map();          // name -> Font
const FAMILIES = new Map();       // regular name -> {normal,bold,italic,boldItalic}

export function registerFont(name, bytes) { const f = new Font(name, bytes); FONTS.set(name, f); return f; }
export function registerFontFamily(regular, { normal, bold, italic, boldItalic }) { FAMILIES.set(regular, { normal, bold, italic, boldItalic }); }
export function getFont(name) { const f = FONTS.get(name); if (!f) throw new Error("font '" + name + "' is not registered"); return f; }
export const hasFont = (n) => FONTS.has(n);
export const stringWidth = (s, fontName, size) => getFont(fontName).stringWidth(s, size);
export const getAscent = (fontName) => getFont(fontName).ascent;
export const getDescent = (fontName) => getFont(fontName).descent;
/** pick the face for a style variant of `fontName` (a registered face that belongs to a family) */
export function faceFor(fontName, bold, italic) {
  for (const fam of FAMILIES.values()) {
    if ([fam.normal, fam.bold, fam.italic, fam.boldItalic].includes(fontName)) {
      return bold && italic ? fam.boldItalic : bold ? fam.bold : italic ? fam.italic : fam.normal;
    }
  }
  return fontName;
}
export function faceStyle(fontName) {
  for (const fam of FAMILIES.values()) {
    if (fam.bold === fontName && fam.italic !== fontName) return { bold: true, italic: false };
    if (fam.boldItalic === fontName && fam.bold !== fontName) return { bold: true, italic: true };
    if (fam.italic === fontName && fam.normal !== fontName) return { bold: false, italic: true };
  }
  return { bold: false, italic: false };
}

let _builtinLoaded = false;
export function loadBuiltinFonts() {
  if (_builtinLoaded) return;
  _builtinLoaded = true;
  const load = (fam, k) => unzlibSync(b64decode(FONTDATA[fam][k]));
  const S = (k) => "smgen-dejavusans-" + k, M = "smgen-dejavusansmono-r";
  for (const k of ["r", "b", "i", "bi"]) registerFont(S(k), load("sans", k));
  registerFontFamily(S("r"), { normal: S("r"), bold: S("b"), italic: S("i"), boldItalic: S("bi") });
  registerFont(M, load("mono", "r"));
  registerFontFamily(M, { normal: M, bold: M, italic: M, boldItalic: M });
}

// ---------------------------------------------------------------- helpers
const fx = (x) => { if (!Number.isFinite(x)) return "0"; const s = (Math.round(x * 10000) / 10000).toString(); return s.indexOf("e") >= 0 ? x.toFixed(4) : s; };
const hex4 = (n) => n.toString(16).padStart(4, "0");
function pdfStr(s) {
  if (/^[\x20-\x7e]*$/.test(s)) return "(" + s.replace(/([\\()])/g, "\\$1") + ")";
  let h = "FEFF"; for (let i = 0; i < s.length; i++) h += hex4(s.charCodeAt(i));
  return "<" + h + ">";
}
const pdfName = (s) => "/" + String(s).replace(/[^A-Za-z0-9_.\-]/g, (c) => "#" + c.charCodeAt(0).toString(16).padStart(2, "0"));
const K = 0.5522847498307936;

export class Path {
  constructor(c) { this.c = c; this.ops = []; }
  moveTo(x, y) { this.ops.push(fx(x) + " " + fx(y) + " m"); }
  lineTo(x, y) { this.ops.push(fx(x) + " " + fx(y) + " l"); }
  curveTo(a, b, c, d, e, f) { this.ops.push([a, b, c, d, e, f].map(fx).join(" ") + " c"); }
  close() { this.ops.push("h"); }
  rect(x, y, w, h) { this.ops.push([x, y, w, h].map(fx).join(" ") + " re"); }
  circle(cx, cy, r) { this.ellipse(cx - r, cy - r, cx + r, cy + r); }
  ellipse(x1, y1, x2, y2) {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
    this.moveTo(cx + rx, cy);
    this.curveTo(cx + rx, cy + K * ry, cx + K * rx, cy + ry, cx, cy + ry);
    this.curveTo(cx - K * rx, cy + ry, cx - rx, cy + K * ry, cx - rx, cy);
    this.curveTo(cx - rx, cy - K * ry, cx - K * rx, cy - ry, cx, cy - ry);
    this.curveTo(cx + K * rx, cy - ry, cx + rx, cy - K * ry, cx + rx, cy);
    this.close();
  }
  roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2); const k = r * (1 - K);
    this.moveTo(x + r, y); this.lineTo(x + w - r, y); this.curveTo(x + w - k, y, x + w, y + k, x + w, y + r);
    this.lineTo(x + w, y + h - r); this.curveTo(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h);
    this.lineTo(x + r, y + h); this.curveTo(x + k, y + h, x, y + h - k, x, y + h - r);
    this.lineTo(x, y + r); this.curveTo(x, y + k, x + k, y, x + r, y); this.close();
  }
  arc(cx, cy, rx, ry, a0, extent, move) {            // degrees, counter-clockwise
    const n = Math.max(1, Math.ceil(Math.abs(extent) / 90)), da = (extent / n) * Math.PI / 180;
    let a = (a0 * Math.PI) / 180;
    const t = (4 / 3) * Math.tan(da / 4);
    if (move) this.moveTo(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
    for (let i = 0; i < n; i++) {
      const b = a + da, x1 = cx + rx * (Math.cos(a) - t * Math.sin(a)), y1 = cy + ry * (Math.sin(a) + t * Math.cos(a));
      const x2 = cx + rx * (Math.cos(b) + t * Math.sin(b)), y2 = cy + ry * (Math.sin(b) - t * Math.cos(b));
      this.curveTo(x1, y1, x2, y2, cx + rx * Math.cos(b), cy + ry * Math.sin(b)); a = b;
    }
  }
}

// ---------------------------------------------------------------- canvas
export class Canvas {
  constructor({ width, height, title = "", author = "", subject = "", keywords = "", creator = "" } = {}) {
    this.W = width; this.H = height; this.info = { title, author, subject, keywords, creator };
    this.pages = []; this.cur = null; this._newPage();
    this.dests = new Map(); this.outline = []; this._outlineOpen = false;
    this.fontIds = new Map(); this.used = new Map(); this.gs = new Map(); this.images = new Map(); this.imgKey = new Map();
    this._font = null; this._fontSize = 0; this._stack = []; this._alpha = [1, 1]; this._pageMode = null;
  }
  _newPage() { this.cur = { ops: [], annots: [] }; this.pages.push(this.cur); }
  _e(s) { this.cur.ops.push(s); }
  setTitle(s) { this.info.title = s; } setAuthor(s) { this.info.author = s; } setSubject(s) { this.info.subject = s; }
  setKeywords(s) { this.info.keywords = s; } setCreator(s) { this.info.creator = s; }
  showPage() { this._newPage(); this._font = null; this._stack = []; this._alpha = [1, 1]; }
  showOutline() { this._outlineOpen = true; }
  beginPath() { return new Path(this); }

  saveState() { this._e("q"); this._stack.push([this._alpha.slice(), this._font, this._fontSize]); }
  restoreState() { this._e("Q"); const s = this._stack.pop(); if (s) { this._alpha = s[0]; this._font = s[1]; this._fontSize = s[2]; } }
  _col(c) { return fx(c[0]) + " " + fx(c[1]) + " " + fx(c[2]); }
  setFillColor(c) { this._e(this._col(c) + " rg"); }
  setStrokeColor(c) { this._e(this._col(c) + " RG"); }
  setLineWidth(w) { this._e(fx(w) + " w"); }
  setDash(a, b = 0) {
    if (typeof a === "number") this._e("[" + fx(a) + " " + fx(b) + "] 0 d");
    else if (!a || !a.length) this._e("[] 0 d");
    else this._e("[" + a.map(fx).join(" ") + "] " + fx(b) + " d");
  }
  _gs(ca, CA) {
    const key = fx(ca) + "/" + fx(CA);
    if (!this.gs.has(key)) this.gs.set(key, { name: "GS" + (this.gs.size + 1), ca, CA });
    this._e("/" + this.gs.get(key).name + " gs");
  }
  setFillAlpha(a) { this._alpha[0] = a; this._gs(this._alpha[0], this._alpha[1]); }
  setStrokeAlpha(a) { this._alpha[1] = a; this._gs(this._alpha[0], this._alpha[1]); }
  translate(dx, dy) { this._e("1 0 0 1 " + fx(dx) + " " + fx(dy) + " cm"); }
  rotate(deg) { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); this._e([c, s, -s, c, 0, 0].map(fx).join(" ") + " cm"); }

  _paint(stroke, fill) { this._e(stroke && fill ? "B" : fill ? "f" : stroke ? "S" : "n"); }
  rect(x, y, w, h, stroke = 1, fill = 0) { this._e([x, y, w, h].map(fx).join(" ") + " re"); this._paint(stroke, fill); }
  roundRect(x, y, w, h, r, stroke = 1, fill = 0) { const p = new Path(this); p.roundRect(x, y, w, h, r); this._e(p.ops.join("\n")); this._paint(stroke, fill); }
  ellipse(x1, y1, x2, y2, stroke = 1, fill = 0) { const p = new Path(this); p.ellipse(x1, y1, x2, y2); this._e(p.ops.join("\n")); this._paint(stroke, fill); }
  circle(cx, cy, r, stroke = 1, fill = 0) { this.ellipse(cx - r, cy - r, cx + r, cy + r, stroke, fill); }
  wedge(x1, y1, x2, y2, start, extent, stroke = 1, fill = 0) {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, p = new Path(this);
    p.moveTo(cx, cy); const a = (start * Math.PI) / 180; p.lineTo(cx + ((x2 - x1) / 2) * Math.cos(a), cy + ((y2 - y1) / 2) * Math.sin(a));
    p.arc(cx, cy, (x2 - x1) / 2, (y2 - y1) / 2, start, extent, false); p.close(); this._e(p.ops.join("\n")); this._paint(stroke, fill);
  }
  line(x1, y1, x2, y2) { this._e(fx(x1) + " " + fx(y1) + " m " + fx(x2) + " " + fx(y2) + " l S"); }
  drawPath(p, stroke = 1, fill = 0) { this._e(p.ops.join("\n")); this._paint(stroke, fill); }
  clipPath(p, stroke = 0, fill = 0) { this._e(p.ops.join("\n") + "\nW " + (stroke && fill ? "B" : fill ? "f" : stroke ? "S" : "n")); }

  // ---- text
  setFont(name, size) { this._font = name; this._fontSize = size; }
  _enc(font, s) {
    let u = this.used.get(font.name); if (!u) { u = new Map(); this.used.set(font.name, u); }
    let h = ""; const t = font.ttf;
    for (const ch of s) { const cp = ch.codePointAt(0), g = t.gid(cp); if (!u.has(g)) u.set(g, cp); h += hex4(g); }
    return "<" + h + ">";
  }
  _fid(name) { if (!this.fontIds.has(name)) this.fontIds.set(name, "F" + (this.fontIds.size + 1)); return this.fontIds.get(name); }
  _text(x, y, s, name, size) {
    if (!s) return;
    const f = getFont(name);
    this._e("BT /" + this._fid(name) + " " + fx(size) + " Tf " + fx(x) + " " + fx(y) + " Td " + this._enc(f, s) + " Tj ET");
  }
  drawString(x, y, s) { this._text(x, y, s, this._font, this._fontSize); }
  drawCentredString(x, y, s) { this._text(x - stringWidth(s, this._font, this._fontSize) / 2, y, s, this._font, this._fontSize); }
  drawRightString(x, y, s) { this._text(x - stringWidth(s, this._font, this._fontSize), y, s, this._font, this._fontSize); }
  /** draw with explicit font/size (no state change) */
  drawStringWith(x, y, s, font, size) { this._text(x, y, s, font, size); }

  // ---- destinations, links, outlines
  bookmarkPage(name, left = 0, top = 0) { if (!this.dests.has(name)) this.dests.set(name, { page: this.pages.length - 1, left, top }); }
  linkRect(dest, rect) { this.cur.annots.push({ dest, rect }); }
  linkURL(url, rect) { this.cur.annots.push({ uri: url, rect }); }
  addOutlineEntry(title, key, level = 0, closed = false) { this.outline.push({ title, key, level, closed }); }

  // ---- images
  drawImage(img, x, y, w, h) {
    let id = this.imgKey.get(img);
    if (!id) { id = "Im" + (this.imgKey.size + 1); this.imgKey.set(img, id); this.images.set(id, img); }
    this._e("q " + [w, 0, 0, h, x, y].map(fx).join(" ") + " cm /" + id + " Do Q");
  }

  // ---- serialisation
  save() {
    const objs = []; const add = (body) => { objs.push(body); return objs.length; };    // object number = index + 1
    const reserve = () => { objs.push(null); return objs.length; };
    const set = (n, body) => { objs[n - 1] = body; };
    const stream = (dict, data, compress = true) => {
      let d = data, extra = "";
      if (compress) { d = zlibSync(data, { level: 6 }); extra = " /Filter /FlateDecode"; }
      return { dict: dict + extra + " /Length " + d.length, data: d };
    };
    const catalog = reserve(), pagesN = reserve();
    // fonts (stable order: by first-use)
    const fontRefs = [];
    for (const [name, fid] of this.fontIds) {
      const f = getFont(name), u = this.used.get(name) || new Map(), gids = [...u.keys()].sort((a, b) => a - b);
      const sub = f.ttf.subset(new Set(gids)), tag = sha256(name).slice(0, 6).toUpperCase().replace(/[0-9]/g, (d) => "GHIJKLMNOP"[d]);
      const ff = add(stream("/Length1 " + sub.length, sub));
      const t = f.ttf, sc = t.scale;
      const fd = add("<< /Type /FontDescriptor /FontName /" + tag + "+" + f.psName + " /Flags " + t.flags + " /FontBBox [" + t.bbox.map((v) => fx(v * sc)).join(" ") +
        "] /ItalicAngle " + fx(t.italicAngle) + " /Ascent " + fx(f.ascent) + " /Descent " + fx(f.descent) + " /CapHeight " + fx(t.capHeight * sc) + " /StemV 80 /FontFile2 " + ff + " 0 R >>");
      let w = ""; for (const g of gids) w += g + " [" + fx(t.advance(g)) + "] ";
      const cid = add("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /" + tag + "+" + f.psName + " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " + fd + " 0 R /DW " + fx(t.defaultWidth) + " /W [" + w + "] /CIDToGIDMap /Identity >>");
      let cm = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n";
      for (let i = 0; i < gids.length; i += 100) {
        const ch = gids.slice(i, i + 100); cm += ch.length + " beginbfchar\n";
        for (const g of ch) { const cp = u.get(g); let uh; if (cp > 0xffff) { const c = cp - 0x10000; uh = hex4(0xd800 + (c >> 10)) + hex4(0xdc00 + (c & 0x3ff)); } else uh = hex4(cp); cm += "<" + hex4(g) + "> <" + uh + ">\n"; }
        cm += "endbfchar\n";
      }
      cm += "endcmap CMapName currentdict /CMap defineresource pop end end";
      const tu = add(stream("", utf8(cm)));
      fontRefs.push("/" + fid + " " + add("<< /Type /Font /Subtype /Type0 /BaseFont /" + tag + "+" + f.psName + " /Encoding /Identity-H /DescendantFonts [" + cid + " 0 R] /ToUnicode " + tu + " 0 R >>") + " 0 R");
    }
    // images
    const imgRefs = [];
    for (const [id, img] of this.images) {
      let smask = "";
      if (img.alpha) { const sm = add(stream("/Type /XObject /Subtype /Image /Width " + img.width + " /Height " + img.height + " /ColorSpace /DeviceGray /BitsPerComponent 8", img.alpha)); smask = " /SMask " + sm + " 0 R"; }
      const body = img.jpeg
        ? stream("/Type /XObject /Subtype /Image /Width " + img.width + " /Height " + img.height + " /ColorSpace /" + (img.comps === 1 ? "DeviceGray" : img.comps === 4 ? "DeviceCMYK" : "DeviceRGB") + " /BitsPerComponent 8 /Filter /DCTDecode" + (img.comps === 4 ? " /Decode [1 0 1 0 1 0 1 0]" : ""), img.data, false)
        : stream("/Type /XObject /Subtype /Image /Width " + img.width + " /Height " + img.height + " /ColorSpace /" + (img.comps === 1 ? "DeviceGray" : "DeviceRGB") + " /BitsPerComponent 8" + smask, img.data);
      if (img.jpeg && smask) body.dict += smask;
      imgRefs.push("/" + id + " " + add(body) + " 0 R");
    }
    const gsRefs = [...this.gs.values()].map((g) => "/" + g.name + " << /Type /ExtGState /ca " + fx(g.ca) + " /CA " + fx(g.CA) + " >>");
    const resources = "<< /ProcSet [/PDF /Text /ImageB /ImageC] /Font << " + fontRefs.join(" ") + " >>" + (gsRefs.length ? " /ExtGState << " + gsRefs.join(" ") + " >>" : "") + (imgRefs.length ? " /XObject << " + imgRefs.join(" ") + " >>" : "") + " >>";
    const resN = add(resources);
    // pages
    const pageNs = []; const pgs = this.pages.length && !this.pages[this.pages.length - 1].ops.length && !this.pages[this.pages.length - 1].annots.length && this.pages.length > 1 ? this.pages.slice(0, -1) : this.pages;
    const pageIdx = new Map();
    const reservedPages = pgs.map(() => reserve());
    pgs.forEach((pg, i) => {
      const content = add(stream("", utf8(pg.ops.join("\n"))));
      const annots = [];
      for (const a of pg.annots) {
        const r = a.rect.map(fx).join(" ");
        if (a.uri) annots.push(add("<< /Type /Annot /Subtype /Link /Rect [" + r + "] /Border [0 0 0] /A << /S /URI /URI " + pdfStr(a.uri) + " >> >>"));
        else if (this.dests.has(a.dest)) annots.push(add("<< /Type /Annot /Subtype /Link /Rect [" + r + "] /Border [0 0 0] /Dest " + pdfStr(a.dest) + " >>"));
      }
      set(reservedPages[i], "<< /Type /Page /Parent " + pagesN + " 0 R /MediaBox [0 0 " + fx(this.W) + " " + fx(this.H) + "] /Resources " + resN + " 0 R /Contents " + content + " 0 R" + (annots.length ? " /Annots [" + annots.map((n) => n + " 0 R").join(" ") + "]" : "") + " >>");
      pageNs.push(reservedPages[i]);
    });
    set(pagesN, "<< /Type /Pages /Count " + pageNs.length + " /Kids [" + pageNs.map((n) => n + " 0 R").join(" ") + "] >>");
    // named destinations
    const names = [...this.dests.keys()].filter((k) => this.dests.get(k).page < pageNs.length).sort();
    let destTree = "";
    if (names.length) {
      const arr = names.map((k) => { const d = this.dests.get(k); return pdfStr(k) + " [" + pageNs[d.page] + " 0 R /XYZ " + fx(d.left) + " " + fx(d.top) + " null]"; }).join(" ");
      destTree = " /Names << /Dests << /Names [" + arr + "] >> >>";
    }
    // outlines
    let outlines = "";
    const items = this.outline.filter((o) => this.dests.has(o.key) && this.dests.get(o.key).page < pageNs.length);
    if (items.length) {
      const root = reserve(), nodes = items.map((it) => ({ it, n: reserve(), kids: [], parent: null }));
      const stack = [], tops = [];
      for (const nd of nodes) {
        while (stack.length && stack[stack.length - 1].it.level >= nd.it.level) stack.pop();
        nd.parent = stack.length ? stack[stack.length - 1] : null; (nd.parent ? nd.parent.kids : tops).push(nd); stack.push(nd);
      }
      const count = (nd) => nd.kids.reduce((s, k) => s + 1 + (k.it.closed ? 0 : count(k)), 0);
      for (const nd of nodes) {
        const sib = nd.parent ? nd.parent.kids : tops, i = sib.indexOf(nd), d = this.dests.get(nd.it.key);
        set(nd.n, "<< /Title " + pdfStr(nd.it.title) + " /Parent " + (nd.parent ? nd.parent.n : root) + " 0 R" + (i > 0 ? " /Prev " + sib[i - 1].n + " 0 R" : "") + (i < sib.length - 1 ? " /Next " + sib[i + 1].n + " 0 R" : "") +
          (nd.kids.length ? " /First " + nd.kids[0].n + " 0 R /Last " + nd.kids[nd.kids.length - 1].n + " 0 R /Count " + (nd.it.closed ? -nd.kids.length : count(nd)) : "") +
          " /Dest [" + pageNs[d.page] + " 0 R /XYZ " + fx(d.left) + " " + fx(d.top) + " null] >>");
      }
      set(root, "<< /Type /Outlines /First " + tops[0].n + " 0 R /Last " + tops[tops.length - 1].n + " 0 R /Count " + tops.reduce((s, k) => s + 1 + (k.it.closed ? 0 : count(k)), 0) + " >>");
      outlines = " /Outlines " + root + " 0 R" + (this._outlineOpen ? " /PageMode /UseOutlines" : "");
    }
    const I = this.info, infoN = add("<< /Title " + pdfStr(I.title) + " /Author " + pdfStr(I.author) + " /Subject " + pdfStr(I.subject) + " /Keywords " + pdfStr(I.keywords) + " /Creator " + pdfStr(I.creator) + " /Producer (SMgen JS) >>");
    set(catalog, "<< /Type /Catalog /Pages " + pagesN + " 0 R" + outlines + destTree + " >>");
    // write
    const chunks = []; let pos = 0; const push = (u) => { chunks.push(u); pos += u.length; };
    push(utf8("%PDF-1.5\n%\xE2\xE3\xCF\xD3\n"));
    const offs = [];
    objs.forEach((o, i) => {
      offs.push(pos); push(utf8((i + 1) + " 0 obj\n"));
      if (typeof o === "string") push(utf8(o)); else { push(utf8("<< " + o.dict.replace(/^\s+/, "") + " >>\nstream\n")); push(o.data); push(utf8("\nendstream")); }
      push(utf8("\nendobj\n"));
    });
    const xref = pos; let x = "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n";
    for (const o of offs) x += String(o).padStart(10, "0") + " 00000 n \n";
    push(utf8(x + "trailer\n<< /Size " + (objs.length + 1) + " /Root " + catalog + " 0 R /Info " + infoN + " 0 R >>\nstartxref\n" + xref + "\n%%EOF\n"));
    const out = new Uint8Array(pos); let q = 0; for (const c of chunks) { out.set(c, q); q += c.length; }
    return out;
  }
}
