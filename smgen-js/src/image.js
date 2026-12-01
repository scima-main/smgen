// image.js — PNG / JPEG decoding into PDF-ready image objects (no DOM needed).
import { unzlibSync } from "fflate";

export function loadImage(u8) {
  if (u8[0] === 0xff && u8[1] === 0xd8) return loadJpeg(u8);
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return loadPng(u8);
  throw new Error("not a PNG or JPEG image");
}

function loadJpeg(u) {
  let p = 2;
  while (p + 9 < u.length) {
    if (u[p] !== 0xff) { p++; continue; }
    const m = u[p + 1];
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01 || m === 0xff) { p += m === 0xff ? 1 : 2; continue; }
    const len = (u[p + 2] << 8) | u[p + 3];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const height = (u[p + 5] << 8) | u[p + 6], width = (u[p + 7] << 8) | u[p + 8], comps = u[p + 9];
      return { jpeg: true, width, height, comps, data: u, getSize() { return [width, height]; } };
    }
    p += 2 + len;
  }
  throw new Error("corrupt JPEG");
}

function loadPng(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let p = 8, w = 0, h = 0, depth = 8, ct = 0, il = 0, plte = null, trns = null; const idat = [];
  while (p + 8 <= u.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]), d = u.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); depth = u[p + 16]; ct = u[p + 17]; il = u[p + 20]; }
    else if (type === "PLTE") plte = d; else if (type === "tRNS") trns = d; else if (type === "IDAT") idat.push(d); else if (type === "IEND") break;
    p += 12 + len;
  }
  if (!w || !h || !idat.length) throw new Error("corrupt PNG");
  let total = 0; for (const c of idat) total += c.length;
  const z = new Uint8Array(total); let q = 0; for (const c of idat) { z.set(c, q); q += c.length; }
  const raw = unzlibSync(z);
  const chan = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct]; if (!chan) throw new Error("bad PNG colour type");
  const bpp = Math.max(1, (chan * depth) >> 3);
  const px = new Uint8Array(w * h * chan);     // samples scaled to 8 bit (palette: index)
  const pass = (data, off, pw, ph, place) => {
    const stride = (pw * chan * depth + 7) >> 3; let prev = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      const ft = data[off++], row = data.slice(off, off + stride); off += stride;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        let v = row[i];
        if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1;
        else if (ft === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        row[i] = v & 255;
      }
      for (let x = 0; x < pw; x++) for (let k = 0; k < chan; k++) {
        let s;
        if (depth === 8) s = row[x * chan + k];
        else if (depth === 16) s = row[(x * chan + k) * 2];
        else { const bit = (x * chan + k) * depth, byte = row[bit >> 3], sh = 8 - depth - (bit & 7); s = (byte >> sh) & ((1 << depth) - 1); if (ct !== 3) s = Math.round((s * 255) / ((1 << depth) - 1)); }
        place(x, y, k, s);
      }
      prev = row;
    }
    return off;
  };
  if (!il) pass(raw, 0, w, h, (x, y, k, s) => { px[(y * w + x) * chan + k] = s; });
  else {
    let off = 0;
    for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) {
      const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy); if (pw <= 0 || ph <= 0) continue;
      off = pass(raw, off, pw, ph, (x, y, k, s) => { px[((y0 + y * dy) * w + (x0 + x * dx)) * chan + k] = s; });
    }
  }
  let comps, data, alpha = null; const n = w * h;
  if (ct === 0 || ct === 4) { comps = 1; data = new Uint8Array(n); for (let i = 0; i < n; i++) data[i] = px[i * chan]; if (ct === 4) { alpha = new Uint8Array(n); for (let i = 0; i < n; i++) alpha[i] = px[i * chan + 1]; } }
  else if (ct === 2 || ct === 6) { comps = 3; data = new Uint8Array(n * 3); for (let i = 0; i < n; i++) { data[i * 3] = px[i * chan]; data[i * 3 + 1] = px[i * chan + 1]; data[i * 3 + 2] = px[i * chan + 2]; } if (ct === 6) { alpha = new Uint8Array(n); for (let i = 0; i < n; i++) alpha[i] = px[i * 4 + 3]; } }
  else {
    if (!plte) throw new Error("PNG palette missing"); comps = 3; data = new Uint8Array(n * 3);
    if (trns) alpha = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const ix = px[i]; data[i * 3] = plte[ix * 3]; data[i * 3 + 1] = plte[ix * 3 + 1]; data[i * 3 + 2] = plte[ix * 3 + 2]; if (alpha) alpha[i] = ix < trns.length ? trns[ix] : 255; }
  }
  if (!alpha && trns && (ct === 0 || ct === 2) && depth <= 8) {         // colour-key transparency
    alpha = new Uint8Array(n).fill(255);
    const key = ct === 0 ? [trns[1]] : [trns[1], trns[3], trns[5]];
    for (let i = 0; i < n; i++) { let hit = true; for (let k = 0; k < comps; k++) if (data[i * comps + k] !== key[k]) hit = false; if (hit) alpha[i] = 0; }
  }
  return { width: w, height: h, comps, data, alpha, getSize() { return [w, h]; } };
}
