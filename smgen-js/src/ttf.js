// ttf.js — minimal TrueType reader (cmap 4/12, hmtx, head, hhea) + glyf subsetter that keeps glyph ids stable.

export class TTF {
  constructor(data) {
    this.data = data; this.dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const dv = this.dv;
    let off = 0;
    if (dv.getUint32(0) === 0x74746366) off = dv.getUint32(12);           // .ttc: first font
    const n = dv.getUint16(off + 4); this.tables = {};
    for (let i = 0; i < n; i++) {
      const p = off + 12 + i * 16;
      const tag = String.fromCharCode(data[p], data[p + 1], data[p + 2], data[p + 3]);
      this.tables[tag] = { off: dv.getUint32(p + 8), len: dv.getUint32(p + 12) };
    }
    for (const t of ["head", "hhea", "maxp", "hmtx", "cmap", "loca", "glyf"]) if (!this.tables[t]) throw new Error("unsupported font: missing '" + t + "' table (need a TrueType/glyf font)");
    const head = this.tables.head.off;
    this.upem = dv.getUint16(head + 18); this.locaFmt = dv.getInt16(head + 50);
    this.bbox = [dv.getInt16(head + 36), dv.getInt16(head + 38), dv.getInt16(head + 40), dv.getInt16(head + 42)];
    const hh = this.tables.hhea.off;
    this.ascent = dv.getInt16(hh + 4); this.descent = dv.getInt16(hh + 6); this.nHM = dv.getUint16(hh + 34);
    this.numGlyphs = dv.getUint16(this.tables.maxp.off + 4);
    this.scale = 1000 / this.upem;
    this.names = this._names();
    this.cmap = this._cmap();
    this.defaultWidth = this.advance(0);
    const os2 = this.tables["OS/2"];
    this.capHeight = os2 && os2.len >= 90 ? dv.getInt16(os2.off + 88) : this.ascent;
    const post = this.tables.post; this.italicAngle = post ? dv.getInt32(post.off + 4) / 65536 : 0;
    this.flags = 4;
  }
  _names() {
    const t = this.tables.name, out = {};
    if (!t) return out;
    const dv = this.dv, cnt = dv.getUint16(t.off + 2), so = t.off + dv.getUint16(t.off + 4);
    for (let i = 0; i < cnt; i++) {
      const p = t.off + 6 + i * 12, pid = dv.getUint16(p), id = dv.getUint16(p + 6), len = dv.getUint16(p + 8), o = dv.getUint16(p + 10);
      if ((id === 4 || id === 6 || id === 1) && !(out[id] && pid !== 3)) {
        let s = ""; if (pid === 3 || pid === 0) for (let k = 0; k < len; k += 2) s += String.fromCharCode(dv.getUint16(so + o + k)); else for (let k = 0; k < len; k++) s += String.fromCharCode(this.data[so + o + k]);
        out[id] = s;
      }
    }
    return out;
  }
  _cmap() {
    const dv = this.dv, t = this.tables.cmap.off, n = dv.getUint16(t + 2), map = new Map();
    let best = null;
    for (let i = 0; i < n; i++) {
      const p = t + 4 + i * 8, pid = dv.getUint16(p), eid = dv.getUint16(p + 2), o = t + dv.getUint32(p + 4), fmt = dv.getUint16(o);
      const score = (pid === 3 && eid === 10 && fmt === 12) ? 4 : (pid === 3 && eid === 1) ? 3 : (pid === 0) ? 2 : 0;
      if ((fmt === 4 || fmt === 12) && score && (!best || score > best.score)) best = { score, o, fmt };
    }
    if (!best) throw new Error("font has no usable Unicode cmap");
    const o = best.o;
    if (best.fmt === 4) {
      const segX2 = dv.getUint16(o + 6), segs = segX2 / 2, endO = o + 14, startO = endO + segX2 + 2, deltaO = startO + segX2, rangeO = deltaO + segX2;
      for (let s = 0; s < segs; s++) {
        const end = dv.getUint16(endO + s * 2), start = dv.getUint16(startO + s * 2), delta = dv.getInt16(deltaO + s * 2), ro = dv.getUint16(rangeO + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g;
          if (ro === 0) g = (c + delta) & 0xffff;
          else { const gp = rangeO + s * 2 + ro + (c - start) * 2; g = dv.getUint16(gp); if (g) g = (g + delta) & 0xffff; }
          if (g) map.set(c, g);
        }
      }
    } else {
      const ng = dv.getUint32(o + 12);
      for (let i = 0; i < ng; i++) {
        const p = o + 16 + i * 12, s = dv.getUint32(p), e = dv.getUint32(p + 4), g0 = dv.getUint32(p + 8);
        for (let c = s; c <= e; c++) map.set(c, g0 + c - s);
      }
    }
    return map;
  }
  advance(gid) {
    const h = this.tables.hmtx.off, i = Math.min(gid, this.nHM - 1);
    return this.dv.getUint16(h + i * 4) * this.scale;
  }
  gid(cp) { return this.cmap.get(cp) || 0; }
  /** width in 1/1000 em */
  charWidth(cp) { const g = this.cmap.get(cp); return g === undefined ? this.defaultWidth : this.advance(g); }

  /** Return a font file that keeps glyph ids but drops every outline not in `used` (composites resolved). */
  subset(used) {
    const dv = this.dv, loca = this.tables.loca.off, glyf = this.tables.glyf;
    const off = (g) => (this.locaFmt ? dv.getUint32(loca + g * 4) : dv.getUint16(loca + g * 2) * 2);
    const keep = new Set(); const stack = [...used, 0];
    while (stack.length) {
      const g = stack.pop();
      if (keep.has(g) || g >= this.numGlyphs) continue;
      keep.add(g);
      const s = off(g), e = off(g + 1);
      if (e - s >= 10 && dv.getInt16(glyf.off + s) < 0) {            // composite glyph: keep its components
        let p = glyf.off + s + 10, flags;
        do {
          flags = dv.getUint16(p); stack.push(dv.getUint16(p + 2));
          p += 4 + (flags & 1 ? 4 : 2);
          if (flags & 8) p += 2; else if (flags & 0x40) p += 4; else if (flags & 0x80) p += 8;
        } while (flags & 0x20);
      }
    }
    const NG = this.numGlyphs, chunks = [], newLoca = new Uint32Array(NG + 1); let pos = 0;
    for (let g = 0; g < NG; g++) {
      newLoca[g] = pos;
      if (keep.has(g)) {
        const s = off(g), e = off(g + 1), len = e - s;
        if (len > 0) { chunks.push(this.data.subarray(glyf.off + s, glyf.off + e)); pos += len; const pad = (4 - (len & 3)) & 3; if (pad) { chunks.push(new Uint8Array(pad)); pos += pad; } }
      }
    }
    newLoca[NG] = pos;
    const glyfOut = new Uint8Array(pos); let q = 0; for (const c of chunks) { glyfOut.set(c, q); q += c.length; }
    const locaOut = new Uint8Array((NG + 1) * 4), ldv = new DataView(locaOut.buffer);
    for (let i = 0; i <= NG; i++) ldv.setUint32(i * 4, newLoca[i]);
    const T = (tag) => this.data.slice(this.tables[tag].off, this.tables[tag].off + this.tables[tag].len);
    const head = T("head"); new DataView(head.buffer).setInt16(50, 1); new DataView(head.buffer).setUint32(8, 0);
    const parts = { "head": head, "hhea": T("hhea"), "maxp": T("maxp"), "hmtx": T("hmtx"), "loca": locaOut, "glyf": glyfOut };
    const tags = Object.keys(parts).sort(), nt = tags.length;
    let total = 12 + 16 * nt; const offs = {};
    for (const t of tags) { offs[t] = total; total += (parts[t].length + 3) & ~3; }
    const out = new Uint8Array(total), odv = new DataView(out.buffer);
    odv.setUint32(0, 0x00010000); odv.setUint16(4, nt);
    let sr = 1, es = 0; while (sr * 2 <= nt) { sr *= 2; es++; }
    odv.setUint16(6, sr * 16); odv.setUint16(8, es); odv.setUint16(10, nt * 16 - sr * 16);
    tags.forEach((t, i) => {
      const p = 12 + i * 16; for (let k = 0; k < 4; k++) out[p + k] = t.charCodeAt(k);
      const u = parts[t]; let cs = 0; const padded = new Uint8Array((u.length + 3) & ~3); padded.set(u);
      const pdv = new DataView(padded.buffer); for (let k = 0; k < padded.length; k += 4) cs = (cs + pdv.getUint32(k)) >>> 0;
      odv.setUint32(p + 4, cs); odv.setUint32(p + 8, offs[t]); odv.setUint32(p + 12, u.length); out.set(padded, offs[t]);
    });
    return out;
  }
}
