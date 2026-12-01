// util.js — small Python-compatibility layer so the port stays line-for-line comparable with the original.

export const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const isStr = (v) => typeof v === "string";
export const isNum = (v) => typeof v === "number" && !Number.isNaN(v);
export const isInt = (v) => typeof v === "number" && Number.isInteger(v);
export const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function deepcopy(v) {
  if (Array.isArray(v)) return v.map(deepcopy);
  if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = deepcopy(v[k]); return o; }
  return v;
}

export function deepEq(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEq(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => has(b, k) && deepEq(a[k], b[k]));
  }
  return false;
}

// Python 3 round(): banker's rounding for ndigits=0, correct decimal rounding otherwise
export function pyRound(x, nd = 0) {
  if (!Number.isFinite(x)) return x;
  if (nd === 0) {
    const f = Math.floor(x), d = x - f;
    if (d < 0.5) return f;
    if (d > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
  }
  const m = Math.pow(10, nd);
  const y = x * m, f = Math.floor(y), d = y - f;
  let r;
  if (Math.abs(d - 0.5) < 1e-9) r = f % 2 === 0 ? f : f + 1; else r = Math.round(y);
  return r / m;
}

// "%.Nf"
export const f1 = (x, n = 1) => (Math.abs(x) < 0.5 * Math.pow(10, -n) ? 0 : x).toFixed(n);
// "%g"
export function fmtG(x, prec = 6) {
  if (x === 0) return "0";
  if (!Number.isFinite(x)) return String(x);
  let s = x.toPrecision(prec);
  if (s.indexOf("e") >= 0) {
    let [m, e] = s.split("e");
    if (m.indexOf(".") >= 0) m = m.replace(/0+$/, "").replace(/\.$/, "");
    const en = parseInt(e, 10);
    return m + "e" + (en < 0 ? "-" : "+") + String(Math.abs(en)).padStart(2, "0");
  }
  if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}
// str(number) for values that came from JSON (ints print as ints)
export const pyStr = (v) => (v === null || v === undefined ? "None" : v === true ? "True" : v === false ? "False" : String(v));

export function fullmatch(re, s) { const m = new RegExp("^(?:" + re.source + ")$", re.flags.replace("g", "")).exec(s); return m; }
export const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const splitWs = (s) => String(s).split(/\s+/).filter((x) => x.length);
export const chr = (n) => String.fromCodePoint(n);
export const ord = (c) => c.codePointAt(0);
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const range = (a, b, s = 1) => { if (b === undefined) { b = a; a = 0; } const o = []; for (let i = a; s > 0 ? i < b : i > b; i += s) o.push(i); return o; };
export const maxOf = (a, d) => (a.length ? Math.max(...a) : d);
export const minOf = (a, d) => (a.length ? Math.min(...a) : d);
export function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
// tuple compare for sort keys
export function cmpKey(a, b) {
  if (!Array.isArray(a)) return cmp(a, b);
  for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; }
  return a.length - b.length;
}
export const sortedBy = (arr, key, reverse = false) => {
  const dec = arr.map((v, i) => [key(v), i, v]);
  dec.sort((x, y) => { const c = cmpKey(x[0], y[0]); return c ? (reverse ? -c : c) : x[1] - y[1]; });
  return dec.map((d) => d[2]);
};
export const minBy = (arr, key) => { let best, bk; for (const v of arr) { const k = key(v); if (bk === undefined || cmpKey(k, bk) < 0) { best = v; bk = k; } } return best; };
export const maxBy = (arr, key) => { let best, bk; for (const v of arr) { const k = key(v); if (bk === undefined || cmpKey(k, bk) > 0) { best = v; bk = k; } } return best; };

// ---------------------------------------------------------------- difflib.get_close_matches
function longestMatch(a, b, alo, ahi, blo, bhi, b2j) {
  let besti = alo, bestj = blo, bestsize = 0, j2len = {};
  for (let i = alo; i < ahi; i++) {
    const nj2 = {};
    for (const j of b2j[a[i]] || []) {
      if (j < blo) continue;
      if (j >= bhi) break;
      const k = (nj2[j] = (j2len[j - 1] || 0) + 1);
      if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
    }
    j2len = nj2;
  }
  while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++; }
  while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
  return [besti, bestj, bestsize];
}
function matchingBlocks(a, b) {
  const b2j = {};
  for (let j = 0; j < b.length; j++) (b2j[b[j]] = b2j[b[j]] || []).push(j);
  const queue = [[0, a.length, 0, b.length]], out = [];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop();
    const [i, j, k] = longestMatch(a, b, alo, ahi, blo, bhi, b2j);
    if (k) {
      out.push([i, j, k]);
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
  }
  return out.reduce((s, m) => s + m[2], 0);
}
export function ratio(a, b) { const t = a.length + b.length; return t ? (2 * matchingBlocks([...a], [...b])) / t : 1; }
export function getCloseMatches(word, possibilities, n = 1, cutoff = 0.6) {
  const res = [];
  for (const x of possibilities) { const r = ratio(x, word); if (r >= cutoff) res.push([r, x]); }
  res.sort((p, q) => (q[0] - p[0]) || (p[1] < q[1] ? 1 : p[1] > q[1] ? -1 : 0));
  return res.slice(0, n).map((p) => p[1]);
}

// ---------------------------------------------------------------- sha256 (sync, tiny)
const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function utf8(s) { return new TextEncoder().encode(s); }
export function sha256(input) {
  const data = typeof input === "string" ? utf8(input) : input;
  const l = data.length, nb = ((l + 9 + 63) >> 6) << 6, buf = new Uint8Array(nb);
  buf.set(data); buf[l] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(nb - 8, Math.floor((l * 8) / 4294967296)); dv.setUint32(nb - 4, (l * 8) >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64), rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < nb; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + mj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map((x) => x.toString(16).padStart(8, "0")).join("");
}

// ---------------------------------------------------------------- Python-compatible random.Random (MT19937)
export class PyRandom {
  constructor(seed = 0) {
    this.mt = new Uint32Array(624); this.idx = 625;
    let n = BigInt(Math.abs(Math.trunc(Number(seed)))) , key = [];
    if (typeof seed === "bigint") n = seed < 0n ? -seed : seed;
    if (n === 0n) key = [0]; else while (n > 0n) { key.push(Number(n & 0xffffffffn)); n >>= 32n; }
    this._initByArray(key);
  }
  _initGenrand(s) {
    const mt = this.mt; mt[0] = s >>> 0;
    for (let i = 1; i < 624; i++) { const p = mt[i - 1] ^ (mt[i - 1] >>> 30); mt[i] = (Math.imul(1812433253, p) + i) >>> 0; }
    this.idx = 624;
  }
  _initByArray(key) {
    this._initGenrand(19650218);
    const mt = this.mt; let i = 1, j = 0, k = Math.max(624, key.length);
    for (; k; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1664525)) + key[j] + j) >>> 0;
      i++; j++; if (i >= 624) { mt[0] = mt[623]; i = 1; } if (j >= key.length) j = 0;
    }
    for (k = 623; k; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1566083941)) - i) >>> 0;
      i++; if (i >= 624) { mt[0] = mt[623]; i = 1; }
    }
    mt[0] = 0x80000000;
  }
  _u32() {
    const mt = this.mt;
    if (this.idx >= 624) {
      let kk = 0, y;
      for (; kk < 624 - 397; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + 397] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); }
      for (; kk < 623; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + (397 - 624)] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); }
      y = (mt[623] & 0x80000000) | (mt[0] & 0x7fffffff); mt[623] = mt[396] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      this.idx = 0;
    }
    let y = mt[this.idx++];
    y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18;
    return y >>> 0;
  }
  random() { const a = this._u32() >>> 5, b = this._u32() >>> 6; return (a * 67108864 + b) / 9007199254740992; }
  _getrandbits(k) { return this._u32() >>> (32 - k); }
  _randbelow(n) { if (n <= 0) return 0; const k = n.toString(2).length; let r = this._getrandbits(k); while (r >= n) r = this._getrandbits(k); return r; }
  shuffle(x) { for (let i = x.length - 1; i >= 1; i--) { const j = this._randbelow(i + 1); const t = x[i]; x[i] = x[j]; x[j] = t; } }
}

// ---------------------------------------------------------------- textwrap.wrap (drop_whitespace=False, break_long_words=True)
const WS = "[ \\t\\n\\r\\f\\v]";
const WORDSEP = new RegExp(
  "(" + WS + "+" +
  "|(?<=[\\w!\"'&.,?])-{2,}(?=\\w)" +
  "|[^ \\t\\n\\r\\f\\v]+?(?:" +
  "-(?:(?<=[^\\d\\W]{2}-)|(?<=[^\\d\\W]-[^\\d\\W]-))(?=[^\\d\\W]-?[^\\d\\W])" +
  "|(?=" + WS + "|$)" +
  "|(?<=[\\w!\"'&.,?])(?=-{2,}\\w)" +
  "))", "u");
export function textwrap(text, width) {
  const chunks = text.split(WORDSEP).filter((c) => c);
  chunks.reverse();
  const lines = [];
  while (chunks.length) {
    const cur = []; let curLen = 0;
    while (chunks.length) {
      const l = [...chunks[chunks.length - 1]].length;
      if (curLen + l <= width) { cur.push(chunks.pop()); curLen += l; } else break;
    }
    if (chunks.length && [...chunks[chunks.length - 1]].length > width) {
      const space = Math.max(width - curLen, 1);
      const chars = [...chunks[chunks.length - 1]];
      if (cur.length === 0 || true) { cur.push(chars.slice(0, space).join("")); chunks[chunks.length - 1] = chars.slice(space).join(""); }
    }
    if (cur.length) lines.push(cur.join(""));
  }
  return lines;
}

// ---------------------------------------------------------------- lenient JSON (comments, trailing commas, single quotes, bare keys)
const WORD = /[^\s{}\[\]:,"'/]+/y;
export function loadsLenient(text) {
  try { return JSON.parse(text); } catch (e) { /* fall through */ }
  const toks = []; let i = 0; const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (/\s/.test(ch)) i++;
    else if (text.startsWith("//", i)) { const j = text.indexOf("\n", i); i = j < 0 ? n : j; }
    else if (text.startsWith("/*", i)) { const j = text.indexOf("*/", i + 2); i = j < 0 ? n : j + 2; }
    else if (ch === '"' || ch === "'") {
      const q = ch; let j = i + 1; const buf = [];
      while (j < n && text[j] !== q) { if (text[j] === "\\" && j + 1 < n) { buf.push(text.slice(j, j + 2)); j += 2; } else { buf.push(text[j]); j++; } }
      let raw = buf.join("");
      if (q === "'") raw = raw.replace(/\\'/g, "'").replace(/"/g, '\\"');
      toks.push('"' + raw + '"'); i = j + 1;
    } else if ("{}[]:,".indexOf(ch) >= 0) { toks.push(ch); i++; }
    else {
      WORD.lastIndex = i; const m = WORD.exec(text);
      if (!m) throw new Error("unexpected character " + JSON.stringify(ch) + " at " + i);
      toks.push(m[0]); i = WORD.lastIndex;
    }
  }
  const out = [];
  for (let k = 0; k < toks.length; k++) {
    let t = toks[k]; const nxt = k + 1 < toks.length ? toks[k + 1] : "";
    if (nxt === ":" && t[0] !== '"' && "{}[]:,".indexOf(t) < 0) t = '"' + t + '"';
    if (t === "," && (nxt === "}" || nxt === "]")) continue;
    out.push(t);
  }
  return JSON.parse(out.join(""));
}

export function xmlEscape(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
export function htmlEscape(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;"); }
export function b64decode(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
export function b64encode(u8) { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
