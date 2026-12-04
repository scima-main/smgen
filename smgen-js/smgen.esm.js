/*! SMgen JS 0.1.0 — study-sheet IR -> deterministic PDF. Embeds a subset of DejaVu fonts (Bitstream Vera licence) and fflate (MIT). */

// src/util.js
var isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var isStr = (v) => typeof v === "string";
var isNum = (v) => typeof v === "number" && !Number.isNaN(v);
var isInt = (v) => typeof v === "number" && Number.isInteger(v);
var has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function deepcopy(v) {
  if (Array.isArray(v)) return v.map(deepcopy);
  if (isObj(v)) {
    const o = {};
    for (const k of Object.keys(v)) o[k] = deepcopy(v[k]);
    return o;
  }
  return v;
}
function deepEq(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEq(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => has(b, k) && deepEq(a[k], b[k]));
  }
  return false;
}
function pyRound(x, nd = 0) {
  if (!Number.isFinite(x)) return x;
  if (nd === 0) {
    const f2 = Math.floor(x), d2 = x - f2;
    if (d2 < 0.5) return f2;
    if (d2 > 0.5) return f2 + 1;
    return f2 % 2 === 0 ? f2 : f2 + 1;
  }
  const m = Math.pow(10, nd);
  const y = x * m, f = Math.floor(y), d = y - f;
  let r;
  if (Math.abs(d - 0.5) < 1e-9) r = f % 2 === 0 ? f : f + 1;
  else r = Math.round(y);
  return r / m;
}
var f1 = (x, n = 1) => (Math.abs(x) < 0.5 * Math.pow(10, -n) ? 0 : x).toFixed(n);
function fmtG(x, prec = 6) {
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
var pyStr = (v) => v === null || v === void 0 ? "None" : v === true ? "True" : v === false ? "False" : String(v);
var escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var splitWs = (s) => String(s).split(/\s+/).filter((x) => x.length);
var sum = (a) => a.reduce((x, y) => x + y, 0);
var maxOf = (a, d) => a.length ? Math.max(...a) : d;
var minOf = (a, d) => a.length ? Math.min(...a) : d;
function cmp(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
function cmpKey(a, b) {
  if (!Array.isArray(a)) return cmp(a, b);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = cmp(a[i], b[i]);
    if (c) return c;
  }
  return a.length - b.length;
}
var sortedBy = (arr, key, reverse = false) => {
  const dec = arr.map((v, i) => [key(v), i, v]);
  dec.sort((x, y) => {
    const c = cmpKey(x[0], y[0]);
    return c ? reverse ? -c : c : x[1] - y[1];
  });
  return dec.map((d) => d[2]);
};
var minBy = (arr, key) => {
  let best, bk;
  for (const v of arr) {
    const k = key(v);
    if (bk === void 0 || cmpKey(k, bk) < 0) {
      best = v;
      bk = k;
    }
  }
  return best;
};
function longestMatch(a, b, alo, ahi, blo, bhi, b2j) {
  let besti = alo, bestj = blo, bestsize = 0, j2len = {};
  for (let i = alo; i < ahi; i++) {
    const nj2 = {};
    for (const j of b2j[a[i]] || []) {
      if (j < blo) continue;
      if (j >= bhi) break;
      const k = nj2[j] = (j2len[j - 1] || 0) + 1;
      if (k > bestsize) {
        besti = i - k + 1;
        bestj = j - k + 1;
        bestsize = k;
      }
    }
    j2len = nj2;
  }
  while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) {
    besti--;
    bestj--;
    bestsize++;
  }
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
function ratio(a, b) {
  const t = a.length + b.length;
  return t ? 2 * matchingBlocks([...a], [...b]) / t : 1;
}
function getCloseMatches(word, possibilities, n = 1, cutoff = 0.6) {
  const res = [];
  for (const x of possibilities) {
    const r = ratio(x, word);
    if (r >= cutoff) res.push([r, x]);
  }
  res.sort((p, q) => q[0] - p[0] || (p[1] < q[1] ? 1 : p[1] > q[1] ? -1 : 0));
  return res.slice(0, n).map((p) => p[1]);
}
var K = new Uint32Array([1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298]);
function utf8(s) {
  return new TextEncoder().encode(s);
}
function sha256(input) {
  const data = typeof input === "string" ? utf8(input) : input;
  const l = data.length, nb = l + 9 + 63 >> 6 << 6, buf = new Uint8Array(nb);
  buf.set(data);
  buf[l] = 128;
  const dv = new DataView(buf.buffer);
  dv.setUint32(nb - 8, Math.floor(l * 8 / 4294967296));
  dv.setUint32(nb - 4, l * 8 >>> 0);
  const H = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]);
  const w = new Uint32Array(64), rotr = (x, n) => x >>> n | x << 32 - n;
  for (let o = 0; o < nb; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ w[i - 15] >>> 3, s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ w[i - 2] >>> 10;
      w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = e & f ^ ~e & g, t1 = h + S1 + ch + K[i] + w[i] >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = a & b ^ a & c ^ b & c, t2 = S0 + mj >>> 0;
      h = g;
      g = f;
      f = e;
      e = d + t1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = t1 + t2 >>> 0;
    }
    H[0] += a;
    H[1] += b;
    H[2] += c;
    H[3] += d;
    H[4] += e;
    H[5] += f;
    H[6] += g;
    H[7] += h;
  }
  return [...H].map((x) => x.toString(16).padStart(8, "0")).join("");
}
var PyRandom = class {
  constructor(seed = 0) {
    this.mt = new Uint32Array(624);
    this.idx = 625;
    let n = BigInt(Math.abs(Math.trunc(Number(seed)))), key = [];
    if (typeof seed === "bigint") n = seed < 0n ? -seed : seed;
    if (n === 0n) key = [0];
    else while (n > 0n) {
      key.push(Number(n & 0xffffffffn));
      n >>= 32n;
    }
    this._initByArray(key);
  }
  _initGenrand(s) {
    const mt = this.mt;
    mt[0] = s >>> 0;
    for (let i = 1; i < 624; i++) {
      const p = mt[i - 1] ^ mt[i - 1] >>> 30;
      mt[i] = Math.imul(1812433253, p) + i >>> 0;
    }
    this.idx = 624;
  }
  _initByArray(key) {
    this._initGenrand(19650218);
    const mt = this.mt;
    let i = 1, j = 0, k = Math.max(624, key.length);
    for (; k; k--) {
      const p = mt[i - 1] ^ mt[i - 1] >>> 30;
      mt[i] = (mt[i] ^ Math.imul(p, 1664525)) + key[j] + j >>> 0;
      i++;
      j++;
      if (i >= 624) {
        mt[0] = mt[623];
        i = 1;
      }
      if (j >= key.length) j = 0;
    }
    for (k = 623; k; k--) {
      const p = mt[i - 1] ^ mt[i - 1] >>> 30;
      mt[i] = (mt[i] ^ Math.imul(p, 1566083941)) - i >>> 0;
      i++;
      if (i >= 624) {
        mt[0] = mt[623];
        i = 1;
      }
    }
    mt[0] = 2147483648;
  }
  _u32() {
    const mt = this.mt;
    if (this.idx >= 624) {
      let kk = 0, y2;
      for (; kk < 624 - 397; kk++) {
        y2 = mt[kk] & 2147483648 | mt[kk + 1] & 2147483647;
        mt[kk] = mt[kk + 397] ^ y2 >>> 1 ^ (y2 & 1 ? 2567483615 : 0);
      }
      for (; kk < 623; kk++) {
        y2 = mt[kk] & 2147483648 | mt[kk + 1] & 2147483647;
        mt[kk] = mt[kk + (397 - 624)] ^ y2 >>> 1 ^ (y2 & 1 ? 2567483615 : 0);
      }
      y2 = mt[623] & 2147483648 | mt[0] & 2147483647;
      mt[623] = mt[396] ^ y2 >>> 1 ^ (y2 & 1 ? 2567483615 : 0);
      this.idx = 0;
    }
    let y = mt[this.idx++];
    y ^= y >>> 11;
    y ^= y << 7 & 2636928640;
    y ^= y << 15 & 4022730752;
    y ^= y >>> 18;
    return y >>> 0;
  }
  random() {
    const a = this._u32() >>> 5, b = this._u32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }
  _getrandbits(k) {
    return this._u32() >>> 32 - k;
  }
  _randbelow(n) {
    if (n <= 0) return 0;
    const k = n.toString(2).length;
    let r = this._getrandbits(k);
    while (r >= n) r = this._getrandbits(k);
    return r;
  }
  shuffle(x) {
    for (let i = x.length - 1; i >= 1; i--) {
      const j = this._randbelow(i + 1);
      const t = x[i];
      x[i] = x[j];
      x[j] = t;
    }
  }
};
var WS = "[ \\t\\n\\r\\f\\v]";
var WORDSEP = new RegExp(
  "(" + WS + `+|(?<=[\\w!"'&.,?])-{2,}(?=\\w)|[^ \\t\\n\\r\\f\\v]+?(?:-(?:(?<=[^\\d\\W]{2}-)|(?<=[^\\d\\W]-[^\\d\\W]-))(?=[^\\d\\W]-?[^\\d\\W])|(?=` + WS + `|$)|(?<=[\\w!"'&.,?])(?=-{2,}\\w)))`,
  "u"
);
function textwrap(text, width) {
  const chunks = text.split(WORDSEP).filter((c) => c);
  chunks.reverse();
  const lines = [];
  while (chunks.length) {
    const cur = [];
    let curLen = 0;
    while (chunks.length) {
      const l = [...chunks[chunks.length - 1]].length;
      if (curLen + l <= width) {
        cur.push(chunks.pop());
        curLen += l;
      } else break;
    }
    if (chunks.length && [...chunks[chunks.length - 1]].length > width) {
      const space = Math.max(width - curLen, 1);
      const chars = [...chunks[chunks.length - 1]];
      if (cur.length === 0 || true) {
        cur.push(chars.slice(0, space).join(""));
        chunks[chunks.length - 1] = chars.slice(space).join("");
      }
    }
    if (cur.length) lines.push(cur.join(""));
  }
  return lines;
}
var WORD = /[^\s{}\[\]:,"'/]+/y;
function loadsLenient(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
  }
  const toks = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (/\s/.test(ch)) i++;
    else if (text.startsWith("//", i)) {
      const j = text.indexOf("\n", i);
      i = j < 0 ? n : j;
    } else if (text.startsWith("/*", i)) {
      const j = text.indexOf("*/", i + 2);
      i = j < 0 ? n : j + 2;
    } else if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      const buf = [];
      while (j < n && text[j] !== q) {
        if (text[j] === "\\" && j + 1 < n) {
          buf.push(text.slice(j, j + 2));
          j += 2;
        } else {
          buf.push(text[j]);
          j++;
        }
      }
      let raw = buf.join("");
      if (q === "'") raw = raw.replace(/\\'/g, "'").replace(/"/g, '\\"');
      toks.push('"' + raw + '"');
      i = j + 1;
    } else if ("{}[]:,".indexOf(ch) >= 0) {
      toks.push(ch);
      i++;
    } else {
      WORD.lastIndex = i;
      const m = WORD.exec(text);
      if (!m) throw new Error("unexpected character " + JSON.stringify(ch) + " at " + i);
      toks.push(m[0]);
      i = WORD.lastIndex;
    }
  }
  const out = [];
  for (let k = 0; k < toks.length; k++) {
    let t = toks[k];
    const nxt = k + 1 < toks.length ? toks[k + 1] : "";
    if (nxt === ":" && t[0] !== '"' && "{}[]:,".indexOf(t) < 0) t = '"' + t + '"';
    if (t === "," && (nxt === "}" || nxt === "]")) continue;
    out.push(t);
  }
  return JSON.parse(out.join(""));
}
function xmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function htmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}
function b64decode(s) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

// src/core.js
var TOOL_VERSION = "0.1.0";
var SMGEN_VERSION = "1.0";
var MM = 72 / 25.4;
var EXIT = { OK: 0, USAGE: 1, SCHEMA: 2, LINT: 3, FIT: 4, ASSET: 5, BACKEND: 6, RESOURCE: 7 };
var LIMITS = { blocks: 400, nesting: 6, zip_members: 2e3, zip_total: 200 * 2 ** 20, zip_member: 50 * 2 ** 20, zip_ratio: 200, data_uri: 256 * 1024, pages: 50 };
var SmgenError = class extends Error {
  constructor(message, code = 1, errcode = "E_USAGE", diagnostics = null) {
    super(message);
    this.name = "SmgenError";
    this.code = code;
    this.errcode = errcode;
    this.diagnostics = diagnostics || [];
  }
};
function parseDocText(text, what = "document") {
  try {
    return loadsLenient(text);
  } catch (e) {
    throw new SmgenError("cannot parse " + what + ": " + e.message, EXIT.SCHEMA, "E_PARSE");
  }
}
function dumps(obj) {
  return JSON.stringify(obj, null, 2) + "\n";
}
var sha2562 = (b) => sha256(b);
var LEN = /^\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*(mm|cm|in|pt|em|%|fr|px)?\s*$/i;
var LEN_RE = "^\\s*-?(\\d+(\\.\\d+)?|\\.\\d+)\\s*(mm|cm|in|pt|em|%|fr|px)?\\s*$";
function isLen(v) {
  return isNum(v) || isStr(v) && LEN.test(v);
}
function parseLen(v, { pct = null, em = 9, dflt: dflt2 = null } = {}) {
  if (v === null || v === void 0) return dflt2;
  if (typeof v === "boolean") return dflt2;
  if (isNum(v)) return v * MM;
  const m = LEN.exec(String(v));
  if (!m) return dflt2;
  const x = parseFloat(m[1]), u = (m[2] || "mm").toLowerCase();
  if (u === "mm") return x * MM;
  if (u === "cm") return x * 10 * MM;
  if (u === "in") return x * 72;
  if (u === "pt" || u === "px") return x;
  if (u === "em") return x * em;
  if (u === "%") return (pct || 0) * x / 100;
  if (u === "fr") return x;
  return dflt2;
}
function ptrSplit(p) {
  if (p === "" || p === "/") return [];
  return p.replace(/^\/+/, "").split("/").map((x) => x.replace(/~1/g, "/").replace(/~0/g, "~"));
}
function ptrGet(doc, p) {
  let cur = doc;
  for (const k of ptrSplit(p)) cur = Array.isArray(cur) ? cur[parseInt(k, 10)] : cur[k];
  return cur;
}
function* walkBlocks(blocks, base = "/blocks", depth = 1) {
  if (!Array.isArray(blocks)) return;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!isObj(b)) continue;
    const p = base + "/" + i;
    yield [p, b, depth];
    if (Array.isArray(b.children)) yield* walkBlocks(b.children, p + "/children", depth + 1);
  }
}
function findBlockPtr(doc, bid) {
  for (const [p, b] of walkBlocks(doc.blocks || [])) if (b.id === bid) return p;
  return null;
}
function resolvePath(doc, path) {
  if (path.startsWith("#")) {
    const rest0 = path.slice(1), k = rest0.indexOf("/");
    const bid = k < 0 ? rest0 : rest0.slice(0, k), rest = k < 0 ? "" : rest0.slice(k + 1);
    const p = findBlockPtr(doc, bid);
    if (p === null) throw new SmgenError("patch path: no block with id '" + bid + "'", EXIT.SCHEMA, "E_PATCH");
    return p + (rest ? "/" + rest : "");
  }
  return path;
}
function applyPatch(doc, ops) {
  const d = deepcopy(doc);
  if (isObj(ops)) ops = ops.ops || [];
  ops.forEach((op, n) => {
    try {
      applyOne(d, op);
    } catch (e) {
      if (e instanceof SmgenError) throw e;
      throw new SmgenError("patch op " + n + " (" + op.op + " " + op.path + ") failed: " + e.message, EXIT.SCHEMA, "E_PATCH");
    }
  });
  return d;
}
function parentOf(doc, path) {
  const parts = ptrSplit(path);
  let cur = doc;
  for (const k of parts.slice(0, -1)) cur = Array.isArray(cur) ? cur[parseInt(k, 10)] : cur[k];
  if (cur === void 0 || cur === null) throw new Error("path not found");
  return [cur, parts.length ? parts[parts.length - 1] : null];
}
function applyOne(doc, op) {
  let kind = op.op, val, src;
  const path = has(op, "path") ? resolvePath(doc, op.path) : null;
  if (["add", "replace", "test"].includes(kind)) {
    if (!has(op, "value")) throw new Error("missing value");
    val = deepcopy(op.value);
  }
  if (kind === "move" || kind === "copy") src = resolvePath(doc, op.from);
  if (kind === "copy") {
    val = deepcopy(ptrGet(doc, src));
    kind = "add";
  }
  if (kind === "move") {
    val = ptrGet(doc, src);
    const [par2, k2] = parentOf(doc, src);
    if (Array.isArray(par2)) par2.splice(parseInt(k2, 10), 1);
    else delete par2[k2];
    kind = "add";
  }
  const [par, k] = parentOf(doc, path);
  if (kind === "add") {
    if (Array.isArray(par)) {
      if (k === "-") par.push(val);
      else {
        const i = parseInt(k, 10);
        if (!(i >= 0 && i <= par.length)) throw new Error("index out of range");
        par.splice(i, 0, val);
      }
    } else par[k] = val;
  } else if (kind === "replace") {
    if (Array.isArray(par)) {
      const i = parseInt(k, 10);
      if (!(i >= 0 && i < par.length)) throw new Error("index out of range");
      par[i] = val;
    } else {
      if (!has(par, k)) throw new Error("KeyError " + k);
      par[k] = val;
    }
  } else if (kind === "remove") {
    if (Array.isArray(par)) {
      const i = parseInt(k, 10);
      if (!(i >= 0 && i < par.length)) throw new Error("index out of range");
      par.splice(i, 1);
    } else {
      if (!has(par, k)) throw new Error("KeyError " + k);
      delete par[k];
    }
  } else if (kind === "test") {
    const cur = Array.isArray(par) ? par[parseInt(k, 10)] : par[k];
    if (!deepEq(cur, val)) throw new Error("test failed");
  } else throw new Error("unknown op " + kind);
}
function assignIds(doc) {
  const used = /* @__PURE__ */ new Set();
  for (const [, b] of walkBlocks(doc.blocks || [])) if (b.id) used.add(b.id);
  let n = 0, c = 0;
  for (const [, b] of walkBlocks(doc.blocks || [])) {
    if (!b.id) {
      let cand;
      for (; ; ) {
        n++;
        cand = "b" + String(n).padStart(2, "0");
        if (!used.has(cand)) break;
      }
      b.id = cand;
      used.add(cand);
      c++;
    }
  }
  return c;
}
function normpath(p) {
  const abs = p.startsWith("/"), out = [];
  for (const s of p.split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else if (!abs) out.push("..");
    } else out.push(s);
  }
  const r = (abs ? "/" : "") + out.join("/");
  return r || ".";
}
var basename = (p) => p.split("/").pop();
function parseCsv(text) {
  const rows = [];
  let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cur);
      cur = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => !(r.length === 1 && r[0] === ""));
  if (!nonEmpty.length) return [];
  const head = nonEmpty[0];
  return nonEmpty.slice(1).map((r) => {
    const o = {};
    head.forEach((h, i) => {
      o[h] = i < r.length ? r[i] : "";
    });
    return o;
  });
}
var decodeUtf8 = (u82) => new TextDecoder("utf-8").decode(u82).replace(/^\uFEFF/, "");
var Project = class _Project {
  constructor(doc, path = null, files = null, manifest = null, baseDir = null) {
    this.doc = doc;
    this.path = path;
    this.files = files;
    this.manifest = manifest;
    this.base_dir = baseDir;
    this.themes = {};
    this.partials = {};
    if (files) {
      for (const [name, data] of Object.entries(files)) {
        if (name.startsWith("theme/") && name.endsWith(".json")) this.themes[basename(name).slice(0, -5)] = parseDocText(decodeUtf8(data), name);
        if (name.startsWith("partials/") && name.endsWith(".json")) this.partials[basename(name).slice(0, -5)] = parseDocText(decodeUtf8(data), name);
      }
    }
  }
  /** Extra in-memory assets supplied by the host page (Uint8Array | string | data: URI), keyed by relative path. */
  withAssets(map) {
    const files = Object.assign({}, this.files || {});
    for (const [k, v] of Object.entries(map || {})) files[normpath(k)] = typeof v === "string" ? utf8(v) : v;
    const p = new _Project(this.doc, this.path, files, this.manifest, this.base_dir);
    p._inline = true;
    return p;
  }
  assetBytes(uri) {
    if (!isStr(uri)) throw new SmgenError("bad asset uri", EXIT.ASSET, "E_ASSET_MISSING");
    if (uri.startsWith("data:")) {
      const k = uri.indexOf(","), head = k < 0 ? uri : uri.slice(0, k), payload = k < 0 ? "" : uri.slice(k + 1);
      if (head.includes(";base64")) return b64decode(payload.replace(/\s+/g, ""));
      return utf8(decodeURIComponent(payload));
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(uri)) throw new SmgenError("network asset not allowed: " + uri, EXIT.ASSET, "E_NETWORK");
    const name = normpath(uri.replace(/\\/g, "/"));
    if (name.startsWith("/") || name.startsWith("..") || name.split("/")[0].includes(":")) throw new SmgenError("path escapes project: " + uri, EXIT.ASSET, "E_PATH_TRAVERSAL");
    if (this.files !== null) {
      if (has(this.files, name)) return this.files[name];
      throw new SmgenError("asset not in pack: " + uri, EXIT.ASSET, "E_ASSET_MISSING");
    }
    throw new SmgenError("asset not found: " + uri, EXIT.ASSET, "E_ASSET_MISSING");
  }
  hasAsset(uri) {
    try {
      this.assetBytes(uri);
      return true;
    } catch (e) {
      return false;
    }
  }
  dataset(ref) {
    const ds = (this.doc.defs || {}).datasets || {};
    const key = ref.startsWith("@") ? ref.slice(1) : ref;
    if (has(ds, key)) {
      const v = ds[key];
      return isObj(v) ? has(v, "rows") ? v.rows : v : v;
    }
    const raw = decodeUtf8(this.assetBytes(ref));
    if (ref.toLowerCase().endsWith(".csv")) return parseCsv(raw);
    return parseDocText(raw, ref);
  }
  memberHashes() {
    const h = {};
    for (const name of Object.keys(this.files || {}).sort()) if (name !== "manifest.json") h[name] = sha256(this.files[name]);
    return h;
  }
};
function safeMember(name) {
  const n = normpath(name.replace(/\\/g, "/"));
  if (n.startsWith("/") || n.startsWith("..") || n.includes("/../") || /^[A-Za-z]:/.test(n)) throw new SmgenError("unsafe zip member " + JSON.stringify(name), EXIT.ASSET, "E_PATH_TRAVERSAL");
  return n;
}

// src/spec.js
var STR = ["str"];
var NUM = ["num"];
var BOOL = ["bool"];
var LEN2 = ["len"];
var ANY = ["any"];
var NULL = ["null"];
var INT = ["int", null, null];
var BLK = ["block"];
var INTR = (lo, hi) => ["int", lo, hi];
var E = (...v) => ["enum", v];
var L = (i) => ["list", i];
var O = (fields, req = [], open = false) => ["obj", fields, req, open];
var OO = (...s) => ["oneof", s];
var INODE = O({ t: E("text", "term", "math", "code", "br"), s: STR, marks: L(E("b", "i", "s", "mark", "sub", "sup", "u")), token: STR }, ["t"]);
var TXT = OO(STR, L(INODE));
var TONES = ["tip", "warn", "trap", "remember", "exam", "definition"];
function nestedItems(depth) {
  return depth === 0 ? OO(TXT, O({ text: TXT })) : OO(TXT, O({ text: TXT, children: L(nestedItems(depth - 1)) }));
}
var STYLE = O({ fill: STR, stroke: STR, strokeWidth: LEN2, dash: STR, radius: NUM, opacity: NUM, rotate: NUM, pad: NUM, tone: STR, layer: E("behind", "front"), size: STR, align: E("left", "right", "center", "justify"), color: STR, weight: E("normal", "bold"), kind: STR });
var LAYOUT = O({ span: OO(INTR(1, 12), E("full")), region: STR, keep: E("together", "with-next"), break: E("avoid", "before", "after"), priority: INTR(1, 5), fit: E("shrink", "continue", "clip", "error"), minHeight: LEN2, align: E("stretch", "start", "center", "end"), mode: STR, box: BOOL });
var COMMON = { id: STR, type: STR, style: STYLE, layout: LAYOUT, when: ANY };
var SHAPE = O({
  type: E("rect", "roundRect", "ellipse", "line", "arrow", "polyline", "polygon", "path", "brace", "bracket", "banner", "ribbon", "badge", "stamp", "watermark", "highlighter", "connector", "icon", "image", "svg", "text"),
  id: STR,
  x: LEN2,
  y: LEN2,
  w: LEN2,
  h: LEN2,
  x2: LEN2,
  y2: LEN2,
  cx: LEN2,
  cy: LEN2,
  r: LEN2,
  points: L(L(NUM)),
  d: STR,
  text: TXT,
  from: STR,
  to: STR,
  route: E("straight", "orthogonal", "curve"),
  heads: E("none", "end", "both"),
  name: STR,
  asset: STR,
  style: STYLE,
  size: STR
}, ["type"]);
function tnode(depth) {
  const f = { label: TXT, text: TXT };
  if (depth > 0) f.children = L(tnode(depth - 1));
  return O(f, ["label"]);
}
var AX = O({ label: STR, min: NUM, max: NUM });
var FIELDS = {
  heading: { text: TXT, level: INTR(1, 4), number: OO(STR, BOOL), eyebrow: STR, rule: BOOL, size: STR },
  paragraph: { text: TXT, size: STR, leading: NUM, align: E("left", "right", "center", "justify"), indent: LEN2 },
  quote: { text: TXT, attribution: STR, tone: STR },
  code: { text: STR, lang: STR, lineNumbers: BOOL, highlightLines: L(INT) },
  formula: { math: STR, numbered: BOOL, uses: L(STR), note: TXT, where: L(O({ sym: STR, meaning: STR, unit: STR }, ["sym"])), units: STR },
  callout: { tone: E(...TONES), title: STR, icon: STR, text: TXT },
  caption: { text: TXT },
  footnote: { text: TXT },
  divider: {},
  spacer: { height: LEN2 },
  bullets: { items: L(nestedItems(2)), marker: E("dot", "dash", "check", "arrow", "icon", "none"), dense: BOOL, icon: STR },
  numbered: { items: L(nestedItems(2)), start: INT, resume: BOOL, dense: BOOL },
  checklist: { items: L(OO(TXT, O({ text: TXT, checked: BOOL }))), checked: BOOL, answerSpace: OO(STR, NULL) },
  steps: { items: L(OO(TXT, O({ title: TXT, text: TXT }))), orient: E("v", "h"), arrows: BOOL },
  terms: { items: L(O({ term: TXT, def: TXT, unit: STR, example: TXT }, ["term", "def"])) },
  kv: { items: L(O({ k: TXT, v: TXT }, ["k", "v"])), data: ANY, cols: INTR(1, 4) },
  outline: { items: L(nestedItems(2)) },
  timeline: { events: L(O({ at: OO(STR, NUM), label: TXT, text: TXT, lane: STR, tone: STR }, ["at", "label"])), orient: E("h", "v"), scale: E("linear", "log", "ordinal"), bands: L(O({ from: OO(STR, NUM), to: OO(STR, NUM), label: STR, tone: STR })), lanes: L(STR), tickFormat: STR },
  flashcards: { cards: L(O({ front: TXT, back: TXT, hint: TXT }, ["front", "back"])), cols: INTR(1, 8), reveal: E("front", "both", "split") },
  qa: { items: L(O({ q: TXT, a: TXT, marks: INT, difficulty: OO(INT, STR) }, ["q"])), answerSpace: OO(STR, NULL) },
  cloze: { text: TXT, blankWidth: LEN2, numbered: BOOL, wordBank: BOOL, answerSpace: OO(STR, NULL) },
  practice: { problems: L(O({ stem: TXT, parts: L(O({ label: STR, text: TXT, marks: INT, solution: TXT }, ["text"])), marks: INT, solution: TXT, rubric: TXT }, ["stem"])), showSolution: BOOL },
  workedExample: { title: STR, given: TXT, find: TXT, steps: L(O({ do: TXT, why: TXT, math: STR }, ["do"])), check: TXT },
  comparison: { cols: L(STR), rows: L(O({ feature: TXT, values: L(TXT) }, ["feature", "values"])), marks: E("check", "cross", "text"), highlight: OO(INT, STR), verdict: L(TXT) },
  cheatTable: { columns: L(O({ key: STR, label: TXT, role: E("key", "value", "unit", "note"), align: E("left", "right", "center"), width: LEN2 }, ["key"])), rows: L(ANY), zebra: BOOL, units: ANY, repeatHeader: BOOL },
  formulaCard: { title: STR, math: STR, vars: L(O({ sym: STR, meaning: STR, unit: STR }, ["sym"])), useWhen: TXT, pitfall: TXT, example: TXT },
  mnemonic: { title: STR, letters: L(O({ char: STR, expands: STR }, ["char"])), phrase: TXT, visual: STR },
  tileGrid: { tiles: L(O({ symbol: STR, number: OO(INT, STR), label: STR, sub: STR, tone: STR }, ["symbol"])), cols: INTR(1, 12), aspect: NUM },
  cycle: { title: STR, nodes: L(O({ label: TXT, text: TXT }, ["label"])), startAngle: NUM, arrows: E("loop", "oneway") },
  ladder: { rungs: L(O({ label: TXT, text: TXT }, ["label"])), direction: E("up", "down") },
  venn: { sets: L(O({ label: STR, items: L(STR) }, ["label"])), intersections: L(O({ of: L(OO(INT, STR)), items: L(STR) }, ["of"])) },
  quadrant: { axes: O({ x: L(STR), y: L(STR) }), items: L(O({ label: STR, q: INTR(1, 4), xy: L(NUM) }, ["label"])) },
  glossary: { cols: INTR(1, 5), sortBy: E("alpha", "order"), includeUnused: BOOL },
  index: { cols: INTR(1, 5), sortBy: E("alpha", "order") },
  objectives: { items: L(OO(STR, O({ text: TXT, bloom: STR, done: BOOL }, ["text"]))) },
  summaryBox: { title: STR, items: L(TXT), text: TXT, maxItems: INT },
  tracker: { rows: L(STR), passes: L(STR), dateCells: BOOL },
  selfCheck: { items: L(STR), scale: INTR(3, 5), legend: BOOL },
  answerKey: { from: OO(E("auto"), L(STR)), placement: E("last-page", "inline", "after-section"), rotate180: BOOL, cols: INTR(1, 5) },
  annotatedFigure: { asset: STR, pins: L(O({ n: INT, xy: L(NUM), label: STR }, ["n", "xy"])), legend: BOOL, height: LEN2 },
  qr: { url: STR, label: STR, size: LEN2 },
  toc: { depth: INTR(1, 4), scope: STR, checklist: BOOL, title: STR, cols: INTR(1, 4) },
  miniToc: { depth: INTR(1, 4), scope: STR },
  chart: { kind: E("bar", "line", "sparkline", "box", "pie", "stacked"), title: STR, data: ANY, dataRef: STR, axes: O({ x: AX, y: AX }), series: ANY, annotate: L(O({ at: OO(STR, NUM), text: STR })), printSafe: BOOL, height: LEN2 },
  graph: { nodes: L(O({ id: STR, label: TXT, shape: E("box", "round", "decision", "ellipse", "note"), tone: STR }, ["id"])), edges: L(O({ from: STR, to: STR, label: STR, kind: E("solid", "dashed", "dotted") }, ["from", "to"])), rankdir: E("TB", "LR"), seed: INT, height: LEN2 },
  tree: { root: tnode(5), data: ANY, title: STR, maxDepth: INT, edgeStyle: E("straight", "curve", "orthogonal") },
  mindmap: { root: tnode(5), data: ANY, title: STR, maxDepth: INT, edgeStyle: E("straight", "curve", "orthogonal") },
  spider: { root: tnode(5), data: ANY, title: STR, maxDepth: INT, edgeStyle: E("straight", "curve", "orthogonal") },
  proscons: { title: STR, pros: L(TXT), cons: L(TXT), prosLabel: STR, consLabel: STR, verdict: TXT },
  matching: { title: STR, pairs: L(O({ left: TXT, right: TXT }, ["left", "right"])), shuffle: BOOL },
  repeat: { over: STR, as: STR, template: ANY, filter: ANY, sort: STR, limit: INT, into: STR },
  use: { ref: STR, params: ANY },
  canvas: { width: LEN2, height: LEN2, units: E("mm", "norm"), shapes: L(SHAPE) },
  section: { title: TXT, eyebrow: STR, level: INTR(1, 4) },
  card: { title: TXT, tone: STR },
  row: { tracks: L(STR), gap: LEN2 },
  grid: { tracks: L(STR), gap: LEN2 },
  columns: { n: INTR(1, 6), gap: LEN2 },
  stack: { gap: LEN2 },
  frame: { aspect: NUM },
  pageBreak: {}
};
var ALGO = { terms: ["stacked", "two-col", "inline"], graph: ["layered", "radial", "grid", "force"], tree: ["indented", "sides", "balloon", "radial"], mindmap: ["sides", "indented", "balloon", "radial"], spider: ["sides", "radial"] };
var STYLEKIND = { numbered: ["decimal", "alpha", "roman", "circled"] };
var CONTAINERS = /* @__PURE__ */ new Set(["section", "card", "row", "grid", "columns", "stack", "frame"]);
var REQUIRED = { heading: ["text"], paragraph: ["text"], quote: ["text"], code: ["text"], formula: ["math"], bullets: ["items"], numbered: ["items"], checklist: ["items"], steps: ["items"], terms: ["items"], outline: ["items"], timeline: ["events"], flashcards: ["cards"], qa: ["items"], cloze: ["text"], practice: ["problems"], workedExample: ["steps"], comparison: ["cols", "rows"], cheatTable: ["columns", "rows"], formulaCard: ["math"], mnemonic: ["letters"], tileGrid: ["tiles"], cycle: ["nodes"], ladder: ["rungs"], venn: ["sets"], quadrant: ["items"], objectives: ["items"], tracker: ["rows", "passes"], selfCheck: ["items"], annotatedFigure: ["asset"], qr: ["url"], chart: ["kind"], graph: ["nodes", "edges"], matching: ["pairs"], repeat: ["over", "template"], use: ["ref"], callout: ["text"], kv: [], canvas: ["shapes"] };
var PRIMARY = { heading: "text", paragraph: "text", bullets: "items", numbered: "items", checklist: "items", steps: "items", callout: "text", quote: "text", code: "text", formula: "math", summaryBox: "items", objectives: "items", qa: "items", cloze: "text", flashcards: "cards", caption: "text", outline: "items", terms: "items" };
var PURPOSE = { heading: "section title (drives PDF bookmarks)", paragraph: "body prose", quote: "pull/source quote", code: "listing", formula: "display math (LaTeX subset)", callout: "boxed aside by tone", caption: "small caption", footnote: "small note", divider: "rule", spacer: "vertical gap", bullets: "bullet list (nest <=3)", numbered: "numbered list", checklist: "check boxes (+answer space)", steps: "numbered step chips", terms: "definition list", kv: "compact key/value grid", outline: "indented outline", timeline: "chronology (h|v, lanes, bands)", flashcards: "front/back card grid", qa: "question + answer", cloze: "fill-in-the-blank passage", practice: "problem set with marks/solutions", workedExample: "annotated solution", comparison: "option x feature matrix", cheatTable: "dense reference table", formulaCard: "formula + variables + pitfall", mnemonic: "acronym memory device", tileGrid: "periodic-table style tiles", cycle: "circular process", ladder: "ordered levels", venn: "2-3 set overlap", quadrant: "2x2 matrix", glossary: "auto from [[terms]]", index: "term -> page index", objectives: "learning goals", summaryBox: "must-know TL;DR", tracker: "revision grid", selfCheck: "confidence rating rows", answerKey: "collected answers", annotatedFigure: "image + numbered pins", qr: "offline link stub", toc: "table of contents", miniToc: "inline contents", chart: "bar|line|sparkline|box|pie|stacked", graph: "flowchart / concept map", tree: "hierarchy (root or nested data)", mindmap: "spider/mind map (root or nested data)", spider: "spider diagram from nested JSON (two-sided or radial)", proscons: "pros / cons columns", matching: "match-the-pairs exercise (auto-shuffled, answers to key)", repeat: "data-driven expansion", use: "instantiate defs.components", canvas: "local coordinate space for shapes", section: "heading + children flow", card: "boxed group", row: "tracks row", grid: "tracks grid", columns: "balanced columns", stack: "vertical stack", frame: "fixed aspect box", pageBreak: "force new page" };
var CAPS = {
  core: ["heading", "paragraph", "quote", "code", "formula", "callout", "caption", "footnote", "divider", "spacer", "bullets", "numbered", "checklist", "steps", "terms", "kv", "outline", "section", "card", "row", "grid", "columns", "stack", "frame", "pageBreak"],
  "presets:study": ["timeline", "flashcards", "qa", "cloze", "practice", "workedExample", "comparison", "cheatTable", "formulaCard", "mnemonic", "tileGrid", "cycle", "ladder", "venn", "quadrant", "glossary", "index", "objectives", "summaryBox", "tracker", "selfCheck", "answerKey", "annotatedFigure", "qr", "toc", "miniToc", "proscons", "matching"],
  "graphics:auto": ["chart", "graph", "tree", "mindmap", "spider"],
  "graphics:shapes": ["canvas"],
  data: ["repeat", "use"]
};
var LEVELS = { L0: ["core"], L1: ["core", "presets:study"], L2: ["core", "presets:study", "graphics:auto", "graphics:shapes"], L3: Object.keys(CAPS) };
var TYPE_CAP = {};
for (const [c, ts] of Object.entries(CAPS)) for (const t of ts) TYPE_CAP[t] = c;
var INSTALLED = Object.keys(CAPS);
var hf = OO(LEN2, L(LEN2));
var PAGE = O({
  size: STR,
  orientation: E("portrait", "landscape"),
  margins: hf,
  columns: OO(INTR(1, 6), E("auto")),
  gutter: LEN2,
  gap: LEN2,
  boxPadding: LEN2,
  header: O({ left: STR, center: STR, right: STR }),
  footer: O({ left: STR, center: STR, right: STR }),
  regions: ANY,
  baseline: LEN2,
  boxes: OO(BOOL, E("thin", "none")),
  contents: OO(BOOL, E("auto"), O({ mode: E("always", "auto"), checklist: BOOL, depth: INTR(1, 4), minPages: INT, title: STR, ownPage: BOOL, cols: INTR(1, 4) }))
});
var THEME_BODY = { palette: ANY, type: ANY, space: ANY, rules: ANY, density: E("comfortable", "compact", "dense"), print: ANY };
var THEME = O(Object.assign({}, THEME_BODY, { preset: STR, overrides: O(THEME_BODY) }));
var DOC = O({
  smgen: STR,
  $schema: STR,
  requires: L(STR),
  meta: O({ title: STR, subject: STR, level: STR, locale: STR, tags: L(STR), estimatedStudyMinutes: NUM, author: STR, description: STR, created: STR, sources: L(O({ id: STR, label: STR, pages: STR }, ["id"])) }),
  theme: THEME,
  page: PAGE,
  fit: O({ targetPages: OO(INTR(1, 50), NULL), onOverflow: E("shrink", "drop", "continue", "error"), densityLadder: L(E("comfortable", "compact", "dense")), minFont: LEN2, fill: BOOL, polish: BOOL, autoSpan: BOOL, shuffleWindow: INTR(0, 8), maxScale: NUM, columnOptions: L(INTR(1, 6)) }),
  answers: O({ policy: E("inline", "key", "hidden", "margin", "rotate180"), keyPage: E("flow", "own"), keyPlacement: E("last-page", "inline", "after-section") }),
  variants: O({ audience: L(STR), color: L(STR) }, [], true),
  defs: O({ components: ANY, styles: ANY, datasets: ANY, glossary: ANY }),
  blocks: L(BLK)
}, ["smgen", "blocks"]);
function normalize(doc) {
  const d = deepcopy(doc);
  if (isObj(d) && Array.isArray(d.blocks)) d.blocks = d.blocks.map(normBlock);
  return d;
}
var PIPE = { terms: ["items", ["term", "def"]], qa: ["items", ["q", "a"]], flashcards: ["cards", ["front", "back", "hint"]], kv: ["items", ["k", "v"]], timeline: ["events", ["at", "label", "text"]] };
function pipe(s, keys) {
  const parts = [];
  let rest = s;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = rest.indexOf(" | ");
    if (k < 0) break;
    parts.push(rest.slice(0, k).trim());
    rest = rest.slice(k + 3);
  }
  parts.push(rest.trim());
  if (parts.length < 2) return s;
  const o = {};
  parts.forEach((p, i) => {
    o[keys[i]] = p;
  });
  return o;
}
function normBlock(b) {
  if (isStr(b)) return { type: "paragraph", text: b };
  if (!isObj(b)) return b;
  if (!has(b, "type")) {
    const keys = Object.keys(b).filter((k) => has(PRIMARY, k) || ["divider", "spacer", "pageBreak"].includes(k));
    if (keys.length === 1) {
      const k = keys[0], nb = { type: k };
      if (has(PRIMARY, k)) nb[PRIMARY[k]] = b[k];
      for (const [kk, v] of Object.entries(b)) if (kk !== k) nb[kk] = v;
      b = nb;
    }
  }
  const t = b.type;
  if (has(PIPE, t) && Array.isArray(b[PIPE[t][0]])) {
    const [f, keys] = PIPE[t];
    b[f] = b[f].map((x) => isStr(x) ? pipe(x, keys) : x);
  }
  if (t === "comparison" && Array.isArray(b.rows)) b.rows = b.rows.map((r) => Array.isArray(r) && r.length ? { feature: r[0], values: r.slice(1) } : r);
  if (isStr(b.layout)) b.layout = { mode: b.layout };
  if (isStr(b.style)) b.style = { kind: b.style };
  if (b.type === "kv" && isObj(b.data) && !has(b, "items")) {
    b.items = Object.entries(b.data).map(([k, v]) => ({ k, v: pyStr(v) }));
    delete b.data;
  }
  if (Array.isArray(b.children)) b.children = b.children.map(normBlock);
  return b;
}
var DOC_ORDER = ["smgen", "$schema", "requires", "meta", "theme", "page", "fit", "answers", "variants", "defs", "blocks"];
function canonicalize(doc) {
  return canon(normalize(doc), true);
}
var looksBlock = (x) => isObj(x) && isStr(x.type) && has(FIELDS, x.type);
function canon(v, top = false) {
  if (Array.isArray(v)) return v.map((x) => canon(x));
  if (!isObj(v)) return v;
  let keys;
  if (top) keys = DOC_ORDER.filter((k) => has(v, k)).concat(Object.keys(v).filter((k) => !DOC_ORDER.includes(k)).sort());
  else if (looksBlock(v)) {
    const t = v.type, head = ["id", "type"].filter((k) => has(v, k)), mid = Object.keys(FIELDS[t]).filter((k) => has(v, k));
    const tail = ["title", "style", "layout", "when", "children"].filter((k) => has(v, k) && !mid.includes(k));
    const used = head.concat(mid, tail);
    keys = head.concat(mid, tail, Object.keys(v).filter((k) => !used.includes(k)).sort());
  } else keys = Object.keys(v).sort();
  const res = {};
  for (const k of keys) res[k] = canon(v[k]);
  const lay = res.layout;
  if (isObj(lay) && Object.keys(lay).length === 1 && Object.keys(lay)[0] === "mode" && !top) res.layout = lay.mode;
  const st = res.style;
  if (isObj(st) && Object.keys(st).length === 1 && Object.keys(st)[0] === "kind" && !top) res.style = st.kind;
  return res;
}
var Cx = class {
  constructor(strict = true) {
    this.strict = strict;
    this.count = 0;
  }
};
function D(code, path, msg, sev = "error", kw = {}) {
  return Object.assign({ code, severity: sev, path, message: msg }, kw);
}
var tname = (v) => v === null || v === void 0 ? "null" : isStr(v) ? "str" : typeof v === "boolean" ? "bool" : isInt(v) ? "int" : typeof v === "number" ? "float" : Array.isArray(v) ? "list" : "dict";
function pyRepr(v) {
  if (isStr(v)) return v.includes("'") && !v.includes('"') ? '"' + v + '"' : "'" + v.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
  if (v === null || v === void 0) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  if (isObj(v)) return "{" + Object.entries(v).map(([k, x]) => pyRepr(k) + ": " + pyRepr(x)).join(", ") + "}";
  return String(v);
}
function check(desc, val, path, out, cx, depth = 1) {
  const k = desc[0];
  if (k === "any") return;
  if (k === "str") {
    if (!isStr(val)) out.push(D("E_TYPE", path, "expected string, got " + tname(val)));
  } else if (k === "num") {
    if (typeof val === "boolean" || !isNum(val)) out.push(D("E_TYPE", path, "expected number, got " + tname(val)));
  } else if (k === "int") {
    if (typeof val === "boolean" || !isInt(val)) out.push(D("E_TYPE", path, "expected integer, got " + tname(val)));
    else {
      const lo = desc[1], hi = desc[2];
      if (lo !== null && val < lo || hi !== null && val > hi) out.push(D("E_RANGE", path, "value " + val + " outside " + pyStr(lo) + ".." + pyStr(hi), "error", { fix: { op: "replace", path, value: Math.min(Math.max(val, lo !== null ? lo : val), hi !== null ? hi : val) } }));
    }
  } else if (k === "bool") {
    if (typeof val !== "boolean") out.push(D("E_TYPE", path, "expected boolean, got " + tname(val)));
  } else if (k === "null") {
    if (val !== null) out.push(D("E_TYPE", path, "expected null"));
  } else if (k === "len") {
    if (!isLen(val)) out.push(D("E_UNIT", path, "bad length " + pyRepr(val) + ' (use e.g. "12mm", "1.2em", "40%", "1fr")'));
  } else if (k === "enum") {
    if (!desc[1].includes(val)) {
      const near = getCloseMatches(String(val), desc[1].map(String), 1);
      const d = D("E_ENUM", path, pyRepr(val) + " not in " + pyRepr(desc[1]));
      if (near.length) d.fix = { op: "replace", path, value: desc[1].find((x) => String(x) === near[0]) };
      out.push(d);
    }
  } else if (k === "list") {
    if (!Array.isArray(val)) {
      out.push(D("E_TYPE", path, "expected array, got " + tname(val)));
      return;
    }
    val.forEach((x, i) => check(desc[1], x, path + "/" + i, out, cx, depth));
  } else if (k === "oneof") {
    for (const s of desc[1]) {
      const sub = [];
      check(s, val, path, sub, cx, depth);
      if (!sub.some((d) => d.severity === "error")) return;
    }
    out.push(D("E_TYPE", path, "value does not match any allowed form (" + tname(val) + ")"));
  } else if (k === "obj") checkObj(desc[1], desc[2], desc[3], val, path, out, cx, depth);
  else if (k === "block") checkBlock(val, path, out, cx, depth);
}
function unknownKey(fields, key, val, path, ctxName, cx, out) {
  const near = getCloseMatches(key, Object.keys(fields), 1);
  const d = D(cx.strict ? "E_UNKNOWN_KEY" : "W_UNKNOWN_KEY", path + "/" + key, "unknown key '" + key + "'" + ctxName + (near.length ? " — did you mean '" + near[0] + "'?" : "") + (ctxName === "" ? " (extensions must be prefixed 'x-')" : ""), cx.strict ? "error" : "warn");
  d.fix = near.length && !has(val, near[0]) ? { op: "move", from: d.path, path: path + "/" + near[0] } : { op: "remove", path: d.path };
  out.push(d);
}
function checkObj(fields, req, open_, val, path, out, cx, depth) {
  if (!isObj(val)) {
    const hint = isStr(val) ? " (string shorthand needs ' | ' separators, e.g. 'term | definition'; otherwise write an object)" : "";
    out.push(D("E_TYPE", path, "expected object, got " + tname(val) + hint));
    return;
  }
  for (const r of req) if (!has(val, r)) out.push(D("E_REQUIRED", path, "missing required field '" + r + "'"));
  for (const [key, v] of Object.entries(val)) {
    if (has(fields, key)) check(fields[key], v, path + "/" + key.replace(/\//g, "~1"), out, cx, depth);
    else if (key.startsWith("x-") || open_) continue;
    else unknownKey(fields, key, val, path, "", cx, out);
  }
}
function checkBlock(b, path, out, cx, depth) {
  cx.count++;
  if (depth > LIMITS.nesting) {
    out.push(D("E_NESTING", path, "nesting deeper than " + LIMITS.nesting));
    return;
  }
  if (!isObj(b)) {
    out.push(D("E_TYPE", path, "block must be an object"));
    return;
  }
  const t = b.type;
  if (t === void 0) {
    out.push(D("E_REQUIRED", path, "block lacks 'type'"));
    return;
  }
  if (!has(FIELDS, t)) {
    const near = getCloseMatches(String(t), Object.keys(FIELDS), 1);
    const d = D("E_BLOCK_TYPE", path + "/type", "unknown block type " + pyRepr(t) + (near.length ? " — did you mean '" + near[0] + "'?" : ""));
    if (near.length) d.fix = { op: "replace", path: path + "/type", value: near[0] };
    out.push(d);
    return;
  }
  const fields = Object.assign({}, COMMON, FIELDS[t]);
  if (CONTAINERS.has(t)) fields.children = L(BLK);
  for (const r of REQUIRED[t] || []) if (!has(b, r)) out.push(D("E_REQUIRED", path, t + " block requires '" + r + "'"));
  if (["tree", "mindmap", "spider"].includes(t) && !has(b, "root") && !has(b, "data")) out.push(D("E_REQUIRED", path, t + " block requires 'root' or nested 'data'"));
  const mode = isObj(b.layout) ? b.layout.mode : null;
  if (mode !== null && mode !== void 0) {
    if (has(ALGO, t) && !ALGO[t].includes(mode)) out.push(D("E_ENUM", path + "/layout", "layout '" + mode + "' not in " + pyRepr(ALGO[t]) + " for " + t));
    else if (!has(ALGO, t)) out.push(D("E_UNKNOWN_KEY", path + "/layout/mode", "'" + t + "' blocks have no layout algorithm", "error", { fix: { op: "remove", path: path + "/layout/mode" } }));
  }
  const kind = isObj(b.style) ? b.style.kind : null;
  if (kind !== null && kind !== void 0 && has(STYLEKIND, t) && !STYLEKIND[t].includes(kind)) out.push(D("E_ENUM", path + "/style", "style '" + kind + "' not in " + pyRepr(STYLEKIND[t]) + " for " + t));
  for (const [key, v] of Object.entries(b)) {
    if (has(fields, key)) {
      if (key === "children") {
        if (!Array.isArray(v)) {
          out.push(D("E_TYPE", path + "/children", "expected array"));
          continue;
        }
        v.forEach((c, i) => checkBlock(c, path + "/children/" + i, out, cx, depth + 1));
      } else check(fields[key], v, path + "/" + key, out, cx, depth);
    } else if (key.startsWith("x-")) continue;
    else unknownKey(fields, key, b, path, " on " + t, cx, out);
  }
}
function validateSchema(doc, strict = true, partial = false) {
  const out = [], cx = new Cx(strict);
  if (!isObj(doc)) return [D("E_TYPE", "", "document must be an object")];
  const d = normalize(doc);
  if (partial && !has(d, "blocks")) d.blocks = [];
  check(DOC, d, "", out, cx);
  if (isStr(d.smgen) && !/^1(\.\d+)*$/.test(d.smgen)) out.push(D("E_VERSION", "/smgen", "unsupported SMgen version " + pyRepr(d.smgen) + " (this tool speaks " + SMGEN_VERSION + ")"));
  if (cx.count > LIMITS.blocks) out.push(D("E_LIMIT_BLOCKS", "/blocks", cx.count + " blocks exceeds limit " + LIMITS.blocks));
  return out;
}
function node(desc) {
  const k = desc[0];
  if (k === "str") return { type: "string" };
  if (k === "num") return { type: "number" };
  if (k === "bool") return { type: "boolean" };
  if (k === "null") return { type: "null" };
  if (k === "any") return {};
  if (k === "int") {
    const s = { type: "integer" };
    if (desc[1] !== null) s.minimum = desc[1];
    if (desc[2] !== null) s.maximum = desc[2];
    return s;
  }
  if (k === "len") return { anyOf: [{ type: "number" }, { type: "string", pattern: LEN_RE }] };
  if (k === "enum") return { enum: desc[1] };
  if (k === "list") return { type: "array", items: node(desc[1]) };
  if (k === "oneof") return { anyOf: desc[1].map(node) };
  if (k === "block") return { $ref: "#/$defs/block" };
  if (k === "obj") {
    const s = { type: "object", properties: {} };
    for (const [n, d] of Object.entries(desc[1])) s.properties[n] = node(d);
    if (desc[2].length) s.required = [...desc[2]];
    s.patternProperties = { "^x-": {} };
    s.additionalProperties = !!desc[3];
    return s;
  }
}
function toJsonSchema(subset = null, levels = null) {
  const defs = {}, refs = [], authoring = subset === "authoring";
  const caps = LEVELS[levels || (authoring ? "L2" : "L3")], allowed = caps.flatMap((c) => CAPS[c]);
  for (const t of allowed) {
    const props = { type: { const: t } };
    if (!authoring) for (const [k, v] of Object.entries(COMMON)) if (k !== "type") props[k] = node(v);
    else {
    }
    if (authoring) {
      props.id = { type: "string" };
      props.layout = node(O({ span: OO(INTR(1, 12), E("full")), priority: INTR(1, 5), keep: E("together", "with-next"), region: STR }));
    }
    for (const [k, v] of Object.entries(FIELDS[t])) props[k] = node(v);
    if (has(PIPE, t)) {
      const f = PIPE[t][0];
      props[f] = { type: "array", items: { anyOf: [props[f].items, { type: "string", pattern: " \\| " }] } };
    }
    if (t === "comparison") props.rows = { type: "array", items: { anyOf: [props.rows.items, { type: "array", minItems: 1 }] } };
    if (has(ALGO, t)) props.layout = { anyOf: [{ enum: ALGO[t] }, props.layout || node(LAYOUT)] };
    if (CONTAINERS.has(t)) props.children = { type: "array", items: { $ref: authoring ? "#/$defs/leaf" : "#/$defs/block" } };
    defs["block_" + t] = { type: "object", properties: props, required: ["type"].concat(REQUIRED[t] || []), patternProperties: { "^x-": {} }, additionalProperties: false };
    refs.push({ $ref: "#/$defs/block_" + t });
  }
  defs.block = { oneOf: refs };
  defs.leaf = { oneOf: refs.filter((r) => !CONTAINERS.has(r.$ref.slice("#/$defs/block_".length))) };
  const root = node(DOC);
  root.properties.blocks = { type: "array", items: { $ref: "#/$defs/block" }, maxItems: LIMITS.blocks };
  return Object.assign(root, { $schema: "https://json-schema.org/draft/2020-12/schema", $id: "https://smgen.dev/schema/1.0.json", title: "SMgen 1.0 document" + (authoring ? " (authoring subset)" : ""), $defs: defs });
}
var OPS = /* @__PURE__ */ new Set(["==", "!=", "===", "!==", "!", "!!", "and", "or", ">", ">=", "<", "<=", "in", "var", "if", "cat", "+", "-", "*", "/", "%", "min", "max"]);
function exprErrors(e, path = "/when") {
  let errs = [];
  if (isObj(e)) {
    const ks = Object.keys(e);
    if (ks.length !== 1) return [D("E_WHEN_EXPR", path, "expression objects need exactly one operator")];
    const op = ks[0], args = e[op];
    if (!OPS.has(op)) return [D("E_WHEN_EXPR", path, "unsupported operator '" + op + "' (allowed: " + [...OPS].sort().join(", ") + ")")];
    (Array.isArray(args) ? args : [args]).forEach((a, i) => {
      if (op !== "var") errs = errs.concat(exprErrors(a, path + "/" + op + "/" + i));
    });
  } else if (Array.isArray(e)) e.forEach((a, i) => {
    errs = errs.concat(exprErrors(a, path + "/" + i));
  });
  return errs;
}
var truthy = (x) => !(x === null || x === void 0 || x === false || x === 0 || x === "" || Array.isArray(x) && !x.length || isObj(x) && !Object.keys(x).length);
function exprEval(e, data) {
  if (Array.isArray(e)) return e.map((x) => exprEval(x, data));
  if (!isObj(e)) return e;
  const op = Object.keys(e)[0];
  let args = e[op];
  if (!Array.isArray(args)) args = [args];
  if (op === "var") {
    let cur = data;
    for (const part of String(args[0]).split(".")) {
      if (isObj(cur) && has(cur, part)) cur = cur[part];
      else if (Array.isArray(cur) && /^\d+$/.test(part) && parseInt(part, 10) < cur.length) cur = cur[parseInt(part, 10)];
      else return args.length > 1 ? args[1] : null;
    }
    return cur;
  }
  if (op === "if") {
    for (let i = 0; i < args.length - 1; i += 2) if (truthy(exprEval(args[i], data))) return exprEval(args[i + 1], data);
    return args.length % 2 ? exprEval(args[args.length - 1], data) : null;
  }
  if (op === "and") {
    let r = true;
    for (const x of args) {
      r = exprEval(x, data);
      if (!truthy(r)) return r;
    }
    return r;
  }
  if (op === "or") {
    let r = false;
    for (const x of args) {
      r = exprEval(x, data);
      if (truthy(r)) return r;
    }
    return r;
  }
  const v = args.map((x) => exprEval(x, data));
  try {
    switch (op) {
      case "==":
      case "===":
        return JSON.stringify(v[0]) === JSON.stringify(v[1]);
      case "!=":
      case "!==":
        return JSON.stringify(v[0]) !== JSON.stringify(v[1]);
      case "!":
        return !truthy(v[0]);
      case "!!":
        return truthy(v[0]);
      case ">":
        return v[0] > v[1];
      case ">=":
        return v[0] >= v[1];
      case "<":
        return v[0] < v[1];
      case "<=":
        return v[0] <= v[1];
      case "in":
        return (v[1] || []).includes(v[0]);
      case "cat":
        return v.map(pyStr).join("");
      case "+":
        return v.reduce((a, b) => a + b, 0);
      case "-":
        return v.length > 1 ? v[0] - v[1] : -v[0];
      case "*":
        return v.reduce((a, b) => a * b, 1);
      case "/":
        return v[0] / v[1];
      case "%":
        return v[0] % v[1];
      case "min":
        return Math.min(...v);
      case "max":
        return Math.max(...v);
    }
  } catch (err2) {
    return null;
  }
  return null;
}

// src/theme.js
var BASE_PAL = { paper: "#ffffff", ink: "#14181f", muted: "#4f5866", accent: "#1f6feb", ok: "#1a7f37", warn: "#8a5a00", danger: "#cf222e", mark: "#fff0a0", rule: "#c3c9d2" };
var DENSITY = { comfortable: { font: 1, space: 1, lead: 1 }, compact: { font: 0.93, space: 0.72, lead: 0.97 }, dense: { font: 0.86, space: 0.5, lead: 0.94 } };
var TONE_TOKEN = { tip: "ok", warn: "warn", trap: "danger", remember: "accent", exam: "accent", definition: "muted", ok: "ok", danger: "danger", accent: "accent", muted: "muted", ink: "ink", mark: "warn" };
var T = (fam, size, lead, scale) => ({ body: { family: fam, size, leading: lead }, display: { family: "Inter Tight", weight: 700 }, mono: { family: "JetBrains Mono" }, scale });
var PRESETS = {
  clean: { palette: {}, type: T("Source Sans 3", "9.5pt", 1.3, 1.2), space: { unit: "2.2mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 2 }, density: "comfortable", print: {} },
  cram: { palette: {}, type: T("Source Sans 3", "8.2pt", 1.22, 1.15), space: { unit: "1.7mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 1.5 }, density: "compact", print: {} },
  notebook: { palette: { paper: "#fffdf3", rule: "#b9c9e8", accent: "#2457c5" }, type: T("Source Sans 3", "9.5pt", 1.35, 1.18), space: { unit: "2mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 1 }, density: "comfortable", print: { ruled: true } },
  blueprint: { palette: { paper: "#0d3b78", ink: "#f3f7ff", muted: "#c4d4ee", accent: "#7fd1ff", ok: "#8ff0a4", warn: "#ffd479", danger: "#ff9a9a", mark: "#2d62a8", rule: "#4f7cc0" }, type: T("Source Sans 3", "8.8pt", 1.28, 1.15), space: { unit: "1.9mm" }, rules: { hairline: "0.35pt", box: "0.7pt", radius: 0 }, density: "compact", print: {} },
  "mono-laser": { palette: { accent: "#222222", ok: "#333333", warn: "#444444", danger: "#111111", muted: "#444444", mark: "#e6e6e6", rule: "#999999" }, type: T("Source Sans 3", "8.6pt", 1.25, 1.15), space: { unit: "1.8mm" }, rules: { hairline: "0.35pt", box: "0.6pt", radius: 1 }, density: "compact", print: { monoSafe: true, patterns: true, inkBudget: 0.1 } },
  "ink-saver": { palette: { ink: "#1a1a1a", muted: "#505050", accent: "#303030", ok: "#3a3a3a", warn: "#444444", danger: "#222222", mark: "#ffffff", rule: "#a8a8a8" }, type: T("Source Sans 3", "8.6pt", 1.26, 1.15), space: { unit: "1.8mm" }, rules: { hairline: "0.3pt", box: "0.5pt", radius: 1 }, density: "compact", print: { inkSaver: true, monoSafe: true, patterns: true, inkBudget: 0.03 } },
  "high-contrast": { palette: { ink: "#000000", muted: "#222222", accent: "#0000b3", ok: "#005a1f", warn: "#6b3d00", danger: "#a00000", rule: "#000000" }, type: T("Source Sans 3", "10pt", 1.35, 1.2), space: { unit: "2.2mm" }, rules: { hairline: "0.5pt", box: "1pt", radius: 0 }, density: "comfortable", print: { minContrast: 7 } },
  dyslexia: { palette: { paper: "#fff9e8" }, type: T("Atkinson Hyperlegible", "10.5pt", 1.55, 1.2), space: { unit: "2.6mm" }, rules: { hairline: "0.4pt", box: "0.8pt", radius: 2 }, density: "comfortable", print: { noItalics: true, noJustify: true } },
  "exam-booklet": { palette: {}, type: T("Source Sans 3", "10pt", 1.35, 1.15), space: { unit: "2.4mm" }, rules: { hairline: "0.3pt", box: "0.6pt", radius: 0 }, density: "comfortable", print: { monoSafe: true, examBooklet: true } }
};
function merge(a, b) {
  for (const [k, v] of Object.entries(b || {})) {
    if (isObj(v) && isObj(a[k])) merge(a[k], v);
    else a[k] = deepcopy(v);
  }
  return a;
}
function hexToRgb(h) {
  h = h.replace(/^#/, "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
function rgbToHex(rgb) {
  return "#" + rgb.map((c) => Math.max(0, Math.min(255, pyRound(c * 255))).toString(16).padStart(2, "0")).join("");
}
function lum(rgb) {
  const f = (c) => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const [r, g, b] = rgb.map(f);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(h1, h2) {
  const a = lum(hexToRgb(h1)), b = lum(hexToRgb(h2));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function mix(h1, h2, t) {
  const a = hexToRgb(h1), b = hexToRgb(h2);
  return rgbToHex(a.map((x, i) => x * (1 - t) + b[i] * t));
}
function darkenToContrast(fg, bg, need) {
  const target = lum(hexToRgb(bg)) > 0.4 ? "#000000" : "#ffffff";
  for (let i = 1; i <= 20; i++) {
    const c = mix(fg, target, i / 20);
    if (contrast(c, bg) >= need) return c;
  }
  return target;
}
var Theme = class _Theme {
  constructor(docTheme = null, { mono = false, dyslexia = false, project = null, ink_saver = false } = {}) {
    const dt = deepcopy(docTheme || {});
    const name = dt.preset || "cram";
    let base;
    if (has(PRESETS, name)) base = deepcopy(PRESETS[name]);
    else if (project && has(project.themes, name)) base = merge(deepcopy(PRESETS.clean), project.themes[name]);
    else base = deepcopy(PRESETS.cram);
    this.preset = name;
    this.known = has(PRESETS, name) || !!(project && has(project.themes, name));
    const body = {};
    for (const k of ["palette", "type", "space", "rules", "density", "print"]) if (k in dt) body[k] = dt[k];
    merge(base, body);
    merge(base, dt.overrides);
    if (dyslexia) {
      merge(base, PRESETS.dyslexia);
      base.palette = Object.assign({}, base.palette);
    }
    let pal = Object.assign({}, BASE_PAL, base.palette || {});
    this.ink_saver = !!(ink_saver || (base.print || {}).inkSaver);
    this.mono = mono || this.ink_saver || !!((base.print || {}).monoSafe && name === "mono-laser");
    if (mono || ink_saver) pal = _Theme._mono(pal);
    this.pal = pal;
    this.type = base.type;
    this.rules = base.rules || {};
    this.print = base.print || {};
    if (mono || ink_saver) this.print = Object.assign({}, this.print, { patterns: true, monoSafe: true, inkSaver: this.ink_saver });
    this.density = base.density || "comfortable";
    this.unit_pt = parseLen((base.space || {}).unit || "2mm", { dflt: 5 });
    const sp = base.space || {};
    this.list_gap = parseFloat(has(sp, "list") ? sp.list : 0.75);
    this.list_indent = parseFloat(has(sp, "indent") ? sp.indent : 2.2);
    this.scale = parseFloat(has(this.type, "scale") ? this.type.scale : 1.15);
    this.body_pt = parseLen(this.type.body.size || "9pt", { dflt: 9 });
    this.leading = parseFloat(has(this.type.body, "leading") ? this.type.body.leading : 1.25);
    this.hair = parseLen(this.rules.hairline || "0.3pt", { dflt: 0.3 });
    this.box = parseLen(this.rules.box || "0.6pt", { dflt: 0.6 });
    this.radius = (has(this.rules, "radius") ? parseFloat(this.rules.radius) : 2) * 72 / 25.4;
    this.patterns = !!this.print.patterns;
    this.no_italics = !!this.print.noItalics;
    this.no_justify = !!this.print.noJustify;
    this.min_contrast = parseFloat(has(this.print, "minContrast") ? this.print.minContrast : 4.5);
    this.ink_budget = has(this.print, "inkBudget") ? this.print.inkBudget : null;
    this.overrides = dt.overrides || {};
    this._cache = {};
  }
  static _mono(pal) {
    const out = {};
    for (const [k, v] of Object.entries(pal)) {
      const l = lum(hexToRgb(v));
      let g = pyRound(Math.pow(l, 1 / 2.2) * 255);
      if (["accent", "ok", "warn", "danger"].includes(k)) g = Math.min(g, 70);
      if (k === "muted") g = Math.min(g, 85);
      const x = g.toString(16).padStart(2, "0");
      out[k] = "#" + x + x + x;
    }
    out.paper = "#ffffff";
    out.ink = "#111111";
    return out;
  }
  hex(tok) {
    if (tok === null || tok === void 0) return null;
    if (has(this._cache, tok)) return this._cache[tok];
    const t = String(tok), k = t.indexOf("."), mod = k < 0 ? "" : t.slice(k + 1);
    let base = k < 0 ? t : t.slice(0, k), h;
    if (base.startsWith("#")) h = tok;
    else {
      if (!has(this.pal, base)) base = has(TONE_TOKEN, base) ? TONE_TOKEN[base] : "ink";
      h = this.pal[base];
      if (mod === "soft") h = this.ink_saver ? this.pal.paper : mix(h, this.pal.paper, 0.86);
      else if (mod === "mid") h = mix(h, this.pal.paper, this.ink_saver ? 0.62 : 0.55);
    }
    this._cache[tok] = h;
    return h;
  }
  color(tok) {
    if (tok === null || tok === void 0) return null;
    if (Array.isArray(tok)) return tok;
    return hexToRgb(this.hex(tok));
  }
  tone(name) {
    return has(TONE_TOKEN, name) ? TONE_TOKEN[name] : has(this.pal, name) ? name : "accent";
  }
  lint() {
    const out = [];
    for (const k of ["ink", "muted", "accent", "ok", "warn", "danger"]) {
      const r = contrast(this.pal[k], this.pal.paper);
      if (r < this.min_contrast) {
        const fx2 = darkenToContrast(this.pal[k], this.pal.paper, this.min_contrast);
        out.push({
          code: "W_CONTRAST",
          severity: "warn",
          path: "/theme/overrides/palette/" + k,
          ratio: pyRound(r, 2),
          required: this.min_contrast,
          message: k + " on paper has contrast " + f1(r, 2) + " (< " + f1(this.min_contrast, 1) + ")",
          fix: { op: "add", path: "/theme/overrides/palette/" + k, value: fx2 }
        });
      }
    }
    if (this.hair < 0.25) out.push({ code: "W_HAIRLINE", severity: "warn", path: "/theme/rules/hairline", message: "hairline " + f1(this.hair, 2) + "pt is below 0.25pt and may not print" });
    return out;
  }
};
var listPresets = () => Object.keys(PRESETS).sort();

// src/text.js
var state = { UNICODE_OK: true };
var PH0 = 57344;
var GREEK = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω" };
var SYM = { cdot: "·", times: "×", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", ne: "≠", approx: "≈", sim: "∼", equiv: "≡", rightarrow: "→", to: "→", leftarrow: "←", Rightarrow: "⇒", Leftarrow: "⇐", leftrightarrow: "↔", rightleftharpoons: "⇌", infty: "∞", sum: "Σ", prod: "Π", int: "∫", partial: "∂", nabla: "∇", degree: "°", circ: "°", ldots: "…", dots: "…", cdots: "⋯", propto: "∝", ll: "≪", gg: "≫", in: "∈", forall: "∀", exists: "∃", cup: "∪", cap: "∩", subset: "⊂", emptyset: "∅", angle: "∠", div: "÷", ast: "∗", prime: "′", uparrow: "↑", downarrow: "↓", hbar: "ħ", ell: "ℓ", sin: "sin", cos: "cos", tan: "tan", log: "log", ln: "ln", exp: "exp", lim: "lim", min: "min", max: "max" };
var BOLD = ["mathbf", "textbf", "boldsymbol"];
var TEXT = ["text", "mathrm", "mathit", "operatorname", "textrm", "mathsf"];
var KNOWN = ["frac", "sqrt", "left", "right", "quad", "qquad", "text", "mathrm", "mathbf", "mathit", "operatorname", "textbf", "textrm", "mathsf", "boldsymbol", "dfrac", "tfrac", "eqref", "overline", "hat", "bar", "vec", "dot"];
var FALLBACK = { "→": "->", "←": "<-", "⇒": "=>", "≠": "!=", "≤": "<=", "≥": ">=", "≈": "~", "✓": "v", "✗": "x", "★": "*", "⚠": "!", "✎": ">", "≡": "=", "•": "-", "–": "-", "—": "-", "“": '"', "”": '"', "’": "'", "‘": "'", "…": "..." };
var esc = (s) => xmlEscape(s);
function fallback(s) {
  if (state.UNICODE_OK) return s;
  return [...s].map((c) => FALLBACK[c] || c).join("").replace(/[^\x00-\xff]/g, "?");
}
function texErrors(s) {
  const errs = [];
  let depth = 0;
  for (const ch of s.replace(/\\[{}]/g, "")) {
    depth += (ch === "{") - (ch === "}");
    if (depth < 0) {
      errs.push("unbalanced '}'");
      depth = 0;
    }
  }
  if (depth) errs.push("unbalanced '{'");
  for (const m of s.matchAll(/\\([A-Za-z]+)/g)) {
    const c = m[1];
    if (!has(GREEK, c) && !has(SYM, c) && !KNOWN.includes(c)) errs.push("unknown command \\" + c);
  }
  return errs;
}
function eqrefsIn(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  const t = text || "";
  return [...t.matchAll(/@eq\(([\w.\-]+)\)/g)].map((m) => m[1]).concat([...t.matchAll(/\\eqref\{([\w.\-]+)\}/g)].map((m) => m[1]));
}
var dest = (bid) => "b_" + String(bid).replace(/[^\w.\-]/g, "_");
var tdest = (term) => "t_" + plain(term).toLowerCase().replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "");
function texToMarkup(s, errs = null, env = null) {
  const out = [];
  let i = 0;
  const n = s.length;
  const group = (i2) => {
    while (i2 < n && s[i2] === " ") i2++;
    if (i2 >= n) return ["", i2];
    if (s[i2] === "{") {
      let depth = 0, j = i2;
      while (j < n) {
        if (s[j] === "{") depth++;
        else if (s[j] === "}") {
          depth--;
          if (depth === 0) break;
        }
        j++;
      }
      return [s.slice(i2 + 1, j), j + 1];
    }
    if (s[i2] === "\\") {
      const m = /^\\([A-Za-z]+|[\s\S])/.exec(s.slice(i2));
      return [m[0], i2 + m[0].length];
    }
    return [s[i2], i2 + 1];
  };
  const wrap = (t, raw) => /^[\w.]+$/.test(raw.trim()) ? t : "(" + t + ")";
  while (i < n) {
    const ch = s[i];
    if (ch === "\\") {
      const m = /^\\([A-Za-z]+|[\s\S])/.exec(s.slice(i));
      const cmd = m[1];
      i += m[0].length;
      if (/[A-Za-z]/.test(cmd[0])) while (i < n && s[i] === " ") i++;
      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
        let a, b;
        [a, i] = group(i);
        [b, i] = group(i);
        const vf = { "1,2": "½", "1,3": "⅓", "2,3": "⅔", "1,4": "¼", "3,4": "¾" }[a.trim() + "," + b.trim()];
        if (vf) {
          out.push(vf);
          continue;
        }
        const pa = texToMarkup(a, errs, env), pb = texToMarkup(b, errs, env);
        out.push(wrap(pa, a) + "/" + wrap(pb, b));
      } else if (cmd === "eqref") {
        let a;
        [a, i] = group(i);
        out.push(env ? env.eq_markup(a.trim()) : "(" + esc(a) + ")");
      } else if (cmd === "sqrt") {
        let a;
        [a, i] = group(i);
        out.push("√(" + texToMarkup(a, errs, env) + ")");
      } else if (TEXT.includes(cmd)) {
        let a;
        [a, i] = group(i);
        out.push(esc(a));
      } else if (BOLD.includes(cmd)) {
        let a;
        [a, i] = group(i);
        out.push("<b>" + texToMarkup(a, errs, env) + "</b>");
      } else if (["overline", "bar", "hat", "vec", "dot"].includes(cmd)) {
        let a;
        [a, i] = group(i);
        out.push(texToMarkup(a, errs, env) + { overline: "̄", bar: "̄", hat: "̂", vec: "⃗", dot: "̇" }[cmd]);
      } else if (cmd === "left" || cmd === "right") {
        if (i < n && s[i] === ".") i++;
      } else if (has(GREEK, cmd)) out.push(GREEK[cmd]);
      else if (has(SYM, cmd)) out.push(SYM[cmd]);
      else if ([",", ";", ":", "!", " ", "quad", "qquad", "\\"].includes(cmd)) out.push(" ");
      else if ("{}%&#_$".includes(cmd)) out.push(esc(cmd));
      else {
        if (errs) errs.push("unknown command \\" + cmd);
        out.push(esc(cmd));
      }
    } else if (ch === "^" || ch === "_") {
      let a;
      [a, i] = group(i + 1);
      const tag = ch === "^" ? "super" : "sub";
      out.push("<" + tag + ">" + texToMarkup(a, errs, env) + "</" + tag + ">");
    } else if (ch === "{") {
      let a;
      [a, i] = group(i);
      out.push(texToMarkup(a, errs, env));
    } else if (ch === "}") i++;
    else if (ch === "~") {
      out.push(" ");
      i++;
    } else {
      out.push(esc(ch));
      i++;
    }
  }
  return out.join("");
}
function inlineToMd(nodes) {
  const parts = [];
  for (const nd of nodes) {
    if (!isObj(nd)) {
      parts.push(String(nd));
      continue;
    }
    const t = nd.t || "text";
    let s = nd.s || "";
    if (t === "br") {
      parts.push("\n");
      continue;
    }
    if (t === "math") {
      parts.push("$" + s + "$");
      continue;
    }
    if (t === "code") {
      parts.push("`" + s + "`");
      continue;
    }
    if (t === "term") s = "[[" + s + "]]";
    for (const m of nd.marks || []) s = { b: "**" + s + "**", i: "*" + s + "*", s: "~~" + s + "~~", mark: "==" + s + "==", sub: "~" + s + "~", sup: "^" + s + "^", u: s }[m];
    if (nd.token) s = "{." + nd.token + "}" + s + "{/.}";
    parts.push(s);
  }
  return parts.join("");
}
var TextEnv = class {
  constructor() {
    this.cloze_show = true;
    this.sources = [];
  }
  ref(rid) {
    return rid;
  }
  page(rid) {
    return "?";
  }
  term(t) {
  }
  ref_markup(rid) {
    return "<i>" + esc(String(this.ref(rid))) + "</i>";
  }
  page_markup(rid) {
    return String(this.page(rid));
  }
  eq_markup(rid) {
    return "(?)";
  }
  term_markup(t, th) {
    this.term(t);
    return '<font color="' + th.hex("accent") + '"><b>' + t + "</b></font>";
  }
  cloze(cid, ans) {
  }
  blank_width() {
    return null;
  }
};
function toMarkup(text, th, env = null, monoFont = "Mono") {
  env = env || new TextEnv();
  if (Array.isArray(text)) text = inlineToMd(text);
  let s = text === null || text === void 0 ? "" : String(text);
  const store = [];
  const hold = (x) => {
    store.push(x);
    return String.fromCharCode(PH0 + store.length - 1);
  };
  s = s.replace(/(?<!\\)`([^`\n]+)`/g, (m, a) => hold('<font name="' + monoFont + '" backColor="' + th.hex("muted.soft") + '">' + esc(a) + "</font>"));
  s = s.replace(/(?<![\\$])\$(?=\S)([^$\n]*?\S)\$(?!\d)/g, (m, a) => hold(texToMarkup(a, [], env)));
  s = s.replace(/\\eqref\{([\w.\-]+)\}/g, (m, a) => hold(env.eq_markup(a)));
  s = s.replace(/\\([\s\S])/g, (m, a) => hold(esc(a)));
  s = esc(s);
  s = s.replace(/\{\{c(\d+)::(.+?)\}\}/g, (m, a, b) => hold(cloze(a, b, th, env)));
  s = s.replace(/\[\[([^\]]+)\]\]/g, (m, a) => hold(env.term_markup(a, th)));
  s = s.replace(/@ref\(([\w.\-]+)\)/g, (m, a) => hold(env.ref_markup(a)));
  s = s.replace(/@page\(([\w.\-]+)\)/g, (m, a) => hold(env.page_markup(a)));
  s = s.replace(/@eq\(([\w.\-]+)\)/g, (m, a) => hold(env.eq_markup(a)));
  s = s.replace(/\[\^(\w+)\]/g, (m, a) => "<super>" + a + "</super>");
  const srcs = [...new Set(env.sources || [])];
  const srcRe = srcs.length ? new RegExp("\\[(S\\d+|" + srcs.map(escapeRe).join("|") + ")\\]", "g") : /\[(S\d+)\]/g;
  s = s.replace(srcRe, (m, a) => '<super><font color="' + th.hex("muted") + '">[' + a + "]</font></super>");
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, a, b) => '<a href="' + b + '" color="' + th.hex("accent") + '"><u>' + a + "</u></a>");
  s = s.replace(/\{\.(\w+)\}(.+?)\{\/\.\}/g, (m, a, b) => span(a, b, th));
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  s = s.replace(/~~(.+?)~~/g, "<strike>$1</strike>");
  s = s.replace(/==(.+?)==/g, (m, a) => th.ink_saver ? "<u>" + a + "</u>" : '<font backColor="' + th.hex("mark") + '">' + a + "</font>");
  const ital = th.no_italics ? "<b>$1</b>" : "<i>$1</i>";
  s = s.replace(/(?<![\*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, ital);
  s = s.replace(/\^([^\s^]+)\^/g, "<super>$1</super>");
  s = s.replace(/~([^\s~]+)~/g, "<sub>$1</sub>");
  s = s.replace(/\n/g, "<br/>");
  s = s.replace(/[\ue000-\uf8ff]/g, (m) => store[m.charCodeAt(0) - PH0]);
  return fallback(s);
}
function span(tok, body, th) {
  if (tok === "mark") return th.ink_saver ? "<u>" + body + "</u>" : '<font backColor="' + th.hex("mark") + '">' + body + "</font>";
  const inner = tok === "danger" || tok === "warn" ? "<b>" + body + "</b>" : body;
  return '<font color="' + th.hex(tok) + '">' + inner + "</font>";
}
function cloze(id, ans, th, env) {
  const cid = "c" + id;
  env.cloze(cid, ans.replace(/&amp;/g, "&").replace(/<[^>]+>/g, ""));
  if (env.cloze_show) return '<font color="' + th.hex("accent") + '"><b><u>' + ans + "</u></b></font>";
  const bw = env.blank_width();
  const n = bw === null || bw === void 0 ? Math.max(8, Math.trunc(ans.replace(/<[^>]+>/g, "").length * 1.4)) : Math.max(4, Math.trunc(bw));
  const tag = env.numbered ? '<super><font color="' + th.hex("muted") + '" size="6">' + cid.slice(1) + "</font></super>" : "";
  return "&nbsp;" + "_".repeat(n) + tag + "&nbsp;";
}
function plain(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  let s = text === null || text === void 0 ? "" : String(text);
  s = s.replace(/\{\{c\d+::(.+?)\}\}/g, "$1");
  s = s.replace(/\[\[([^\]]+)\]\]/g, "$1");
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  s = s.replace(/\{\.\w+\}(.+?)\{\/\.\}/g, "$1");
  s = s.replace(/@(?:eq|ref|page)\(([\w.\-]+)\)/g, "($1)");
  s = s.replace(/(\*\*|~~|==|`)/g, "");
  s = s.replace(/\$([^$]*)\$/g, (m, a) => texToMarkup(a).replace(/<[^>]+>/g, ""));
  return s.replace(/\\([\s\S])/g, "$1");
}
function termsIn(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  return typeof text === "string" ? [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]) : [];
}
function mathSpans(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  return typeof text === "string" ? [...text.matchAll(/(?<![\\$])\$(?=\S)([^$\n]*?\S)\$(?!\d)/g)].map((m) => m[1]) : [];
}

// src/lint.js
var REF_RE = /@(ref|page|eq)\(([\w.\-]+)\)/g;
var EQREF_RE = /\\eqref\{([\w.\-]+)\}/g;
var RAW_MARKUP = /<\s*(script|style|iframe|img|div|span|a)\b|\\begin\{|\\documentclass|javascript:/i;
var TOKENS = /* @__PURE__ */ new Set([...Object.keys(BASE_PAL), "accent", "ok", "warn", "danger", "ink", "muted", "paper", "mark"]);
var NET_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
function* strs(v, path) {
  if (isStr(v)) yield [path, v];
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* strs(v[i], path + "/" + i);
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) {
    if (["children", "style", "layout", "when", "id", "type", "asset", "dataRef", "over", "url", "ref"].includes(k)) continue;
    yield* strs(x, path + "/" + k);
  }
}
function tokenOk(t) {
  const s = String(t), i = s.indexOf("."), base = i < 0 ? s : s.slice(0, i), mod = i < 0 ? "" : s.slice(i + 1);
  return TOKENS.has(base) && ["", "soft", "mid"].includes(mod);
}
function nearestToken(hexv, pal = BASE_PAL) {
  let r;
  try {
    r = hexToRgb(hexv);
    if (r.some(Number.isNaN)) return "ink";
  } catch (e) {
    return "ink";
  }
  return minBy(Object.entries(pal).map(([k, v]) => [hexToRgb(v).reduce((s, b, i) => s + (r[i] - b) ** 2, 0), k]), (x) => x)[1];
}
function lint(project, profile = "default", coverage2 = null) {
  let out = [];
  const doc = normalize(project.doc), blocks = [...walkBlocks(doc.blocks || [])], ids = {}, requires = doc.requires || [];
  for (const r of requires) if (!INSTALLED.includes(r)) out.push(D("E_CAPABILITY", "/requires", "capability '" + r + "' is not installed (have: " + INSTALLED.join(", ") + ")"));
  const usedCaps = {};
  for (const [ptr, b] of blocks) {
    const t = b.type;
    if (b.id) {
      if (has(ids, b.id)) out.push(D("E_ID_DUPLICATE", ptr + "/id", "duplicate id '" + b.id + "' (also at " + ids[b.id] + ")", "error", { fix: { op: "remove", path: ptr + "/id" } }));
      ids[b.id] = ptr;
    }
    if (has(TYPE_CAP, t) && !has(usedCaps, TYPE_CAP[t])) usedCaps[TYPE_CAP[t]] = ptr;
  }
  if (requires.length) {
    for (const [cap, ptr] of Object.entries(usedCaps)) if (!requires.includes(cap) && cap !== "core") out.push(D("W_REQUIRES_MISSING", "/requires", "uses '" + cap + "' blocks but does not require capability '" + cap + "'", "warn", { fix: { op: "add", path: "/requires/-", value: cap } }));
  }
  const comps = (doc.defs || {}).components || {}, c0 = (doc.page || {}).columns, N = c0 === "auto" || c0 === void 0 ? c0 === void 0 ? 1 : 3 : parseInt(c0, 10);
  const order = blocks.map(([, b]) => b), typesById = {};
  for (const x of order) typesById[x.id] = x.type;
  blocks.forEach(([ptr, b, depth], k) => {
    const t = b.type;
    if (!has(FIELDS, t)) return;
    const lay = b.layout || {};
    if (Number.isInteger(lay.span) && lay.span > N) out.push(D("W_SPAN_EXCEEDS", ptr + "/layout/span", "span " + lay.span + " exceeds page columns (" + N + ")", "warn", { fix: { op: "replace", path: ptr + "/layout/span", value: "full" } }));
    if (has(b, "when")) out = out.concat(exprErrors(b.when, ptr + "/when"));
    for (const [p, s] of strs(b, ptr)) {
      if (t === "code" && p === ptr + "/text") continue;
      const rm = RAW_MARKUP.exec(s);
      if (rm) out.push(D("E_RAW_MARKUP", p, "raw HTML/CSS/LaTeX is not allowed in text (use SMgen-markdown; LaTeX only in formula.math)", "error", { pointer: rm[0] }));
      for (const m of s.matchAll(EQREF_RE)) if (!["formula", "formulaCard"].includes(typesById[m[1]])) out.push(D("E_REF_UNRESOLVED", p, "\\eqref{" + m[1] + "}: no formula/formulaCard with that id", "error", { pointer: "\\eqref{" + m[1] + "}" }));
      for (const m of s.matchAll(REF_RE)) {
        if (m[1] === "eq" && has(typesById, m[2]) && !["formula", "formulaCard"].includes(typesById[m[2]])) out.push(D("E_REF_UNRESOLVED", p, "@eq(" + m[2] + ") points at a " + typesById[m[2]] + ", not a formula", "error", { pointer: m[0] }));
        if (!has(ids, m[2]) && !order.some((x) => x.id === m[2])) {
          const near = getCloseMatches(m[2], Object.keys(ids), 1), d = D("E_REF_UNRESOLVED", p, "no block with id '" + m[2] + "'", "error", { pointer: m[0] });
          if (near.length) d.fix = { op: "replace", path: p, value: s.replace(m[0], "@" + m[1] + "(" + near[0] + ")") };
          out.push(d);
        }
      }
      for (const sp of mathSpans(s)) for (const e of texErrors(sp)) out.push(D("E_MATH_PARSE", p, "math: " + e, "error", { pointer: "$" + sp + "$" }));
    }
    if (t === "formula") (b.uses || []).forEach((u, i) => {
      if (!has(ids, u) || !["formula", "formulaCard"].includes((order.find((x) => x.id === u) || {}).type)) out.push(D("E_REF_UNRESOLVED", ptr + "/uses/" + i, "uses: no formula with id '" + u + "'"));
    });
    if (t === "toc" && !order.some((x) => x.type === "heading" || x.type === "section")) out.push(D("W_TOC_EMPTY", ptr, "toc block but the sheet has no headings or sections", "warn"));
    if (["tree", "mindmap", "spider"].includes(t) && b.data !== void 0 && b.data !== null && !isObj(b.data) && !Array.isArray(b.data)) out.push(D("E_TYPE", ptr + "/data", "nested data must be an object or array"));
    if (t === "formula" || t === "formulaCard") for (const e of texErrors(b.math || "")) out.push(D("E_MATH_PARSE", ptr + "/math", "math: " + e));
    if (t === "workedExample") (b.steps || []).forEach((s, i) => {
      for (const e of texErrors(s.math || "")) out.push(D("E_MATH_PARSE", ptr + "/steps/" + i + "/math", "math: " + e));
    });
    for (const key of ["fill", "stroke", "color", "tone"]) {
      const v = (b.style || {})[key];
      if (isStr(v) && key !== "tone" && !tokenOk(v)) {
        const tok = v.startsWith("#") ? nearestToken(v) : "ink";
        out.push(D("E_RAW_COLOR", ptr + "/style/" + key, "colours must be tokens (accent, accent.soft, ok, warn, danger, ink, muted, paper); got '" + v + "'", "error", { fix: { op: "replace", path: ptr + "/style/" + key, value: tok } }));
      }
    }
    if (isStr(b.asset)) out = out.concat(assetDiag(project, b.asset, ptr + "/asset"));
    if (t === "cloze") {
      const txt = Array.isArray(b.text) ? inlineToMd(b.text) : b.text || "", seen = {};
      for (const m of txt.matchAll(/\{\{c(\d+)::(.+?)\}\}/g)) {
        if (has(seen, m[1]) && seen[m[1]] !== m[2]) out.push(D("E_CLOZE_COLLISION", ptr + "/text", "cloze id c" + m[1] + " used for different answers ('" + seen[m[1]] + "' vs '" + m[2] + "')"));
        seen[m[1]] = m[2];
      }
      if (!Object.keys(seen).length) out.push(D("W_CLOZE_EMPTY", ptr + "/text", "cloze block has no {{cN::…}} gaps", "warn"));
    }
    if (t === "timeline" && (b.scale || "ordinal") !== "ordinal") {
      const vals = (b.events || []).map((e) => {
        const m = /-?\d+(\.\d+)?/.exec(String(e.at).replace(/,/g, ""));
        return m ? parseFloat(m[0]) : null;
      });
      if (vals.some((v) => v === null)) out.push(D("W_TIMELINE_SCALE", ptr + "/scale", "non-numeric 'at' values with " + b.scale + " scale; falls back to ordinal", "warn", { fix: { op: "replace", path: ptr + "/scale", value: "ordinal" } }));
      else if (vals.some((a, i) => i + 1 < vals.length && a > vals[i + 1])) out.push(D("W_TIMELINE_ORDER", ptr + "/events", "events are not in ascending order of 'at'", "warn"));
    }
    if (t === "comparison") {
      const nc = (b.cols || []).length;
      (b.rows || []).forEach((r, i) => {
        if ((r.values || []).length !== nc) out.push(D("E_TABLE_COLS", ptr + "/rows/" + i + "/values", "row has " + (r.values || []).length + " values for " + nc + " columns", "error", { fix: { op: "replace", path: ptr + "/rows/" + i + "/values", value: (r.values || []).concat(new Array(nc).fill("")).slice(0, nc) } }));
      });
    }
    if (t === "cheatTable") {
      const nc = (b.columns || []).length;
      (b.rows || []).forEach((r, i) => {
        if (Array.isArray(r) && r.length !== nc) out.push(D("E_TABLE_COLS", ptr + "/rows/" + i, "row has " + r.length + " cells for " + nc + " columns", "error", { fix: { op: "replace", path: ptr + "/rows/" + i, value: r.concat(new Array(nc).fill("")).slice(0, nc) } }));
      });
    }
    if (t === "qa") (b.items || []).forEach((it, i) => {
      if (!has(it, "a")) out.push(D("W_ANSWER_MISSING", ptr + "/items/" + i, "question has no 'a' (answer); key/teacher sheet will lack it", "warn"));
    });
    if (t === "answerKey" && !order.some((x) => ["qa", "practice", "cloze", "flashcards"].includes(x.type))) out.push(D("W_ANSWERKEY_EMPTY", ptr, "answerKey with no answer-bearing blocks", "warn", { fix: { op: "remove", path: ptr } }));
    if (t === "venn" && (b.sets || []).some((s) => (s.items || []).length > 7)) out.push(D("W_VENN_CROWDED", ptr, "a venn region has more than 7 items; extras are dropped", "warn"));
    if (t === "canvas") {
      const texts = (b.shapes || []).filter((s) => s.text && ["text", "rect", "roundRect"].includes(s.type));
      if (texts.length >= 3) out.push(D("W_CANVAS_ABUSE", ptr, "canvas contains " + texts.length + " text shapes a flow block could express (bullets/steps/terms)", "warn"));
    }
    if (t === "use" && !has(comps, b.ref) && !has(project.partials, b.ref)) out.push(D("E_USE_UNKNOWN", ptr + "/ref", "no defs.components['" + b.ref + "']"));
    if (t === "repeat") {
      try {
        project.dataset(b.over);
      } catch (e) {
        if (e instanceof SmgenError || e instanceof Error) out.push(D("E_REPEAT_DATA", ptr + "/over", "dataset '" + b.over + "' unavailable: " + e.message));
      }
    }
    if (t === "chart" && b.dataRef) {
      try {
        project.dataset(b.dataRef);
      } catch (e) {
        out.push(D("E_REPEAT_DATA", ptr + "/dataRef", "dataset unavailable: " + e.message));
      }
    }
    if (t === "heading") {
      const nxt = k + 1 < blocks.length ? blocks[k + 1][1] : null;
      if ((nxt === null || nxt.type === "heading" && (has(nxt, "level") ? nxt.level : 2) <= (has(b, "level") ? b.level : 2)) && depth === 1) out.push(D("W_ORPHAN_HEADING", ptr, "heading '" + [...plain(b.text || "")].slice(0, 30).join("") + "' has no content under it", "warn", { fix: { op: "remove", path: ptr } }));
    }
  });
  for (const [ptr, b] of blocks) {
    const a = b.asset;
    if (isStr(a) && a.startsWith("data:") && a.length > LIMITS.data_uri) out.push(D("W_DATA_URI_LARGE", ptr + "/asset", "data: URI is " + Math.trunc(a.length / 1024) + " KB; use a .smgen pack for large images", "warn"));
  }
  const thName = (doc.theme || {}).preset || "cram", th = new Theme(doc.theme, { project });
  if (!th.known) {
    const near = getCloseMatches(thName, Object.keys(PRESETS), 1);
    const d = D("E_THEME_UNKNOWN", "/theme/preset", "unknown theme preset '" + thName + "' (have: " + Object.keys(PRESETS).sort().join(", ") + ")");
    if (near.length) d.fix = { op: "replace", path: "/theme/preset", value: near[0] };
    out.push(d);
  }
  out = out.concat(th.lint());
  out = out.concat(rawHexOutsideTheme(doc));
  const fit2 = doc.fit || {}, mf = parseLen(fit2.minFont, { dflt: null });
  if (mf !== null && mf < 5.5) out.push(D("W_FONT_SMALL", "/fit/minFont", "minFont " + f1(mf, 1) + "pt is below the legible/print minimum (5.5pt)", "warn", { fix: { op: "replace", path: "/fit/minFont", value: "6.5pt" } }));
  if (th.body_pt < 6) out.push(D("W_FONT_SMALL", "/theme/type/body/size", "body size " + f1(th.body_pt, 1) + "pt is very small", "warn"));
  if (fit2.targetPages && blocks.length && blocks.every(([, b]) => (has(b.layout || {}, "priority") ? b.layout.priority : 3) === 1)) out.push(D("W_PRIORITY_ALL_MUST", "/blocks", "every block has priority 1; the fit loop cannot shrink or drop anything", "warn"));
  if (coverage2 !== null && coverage2 !== void 0) out = out.concat(coverageDiags(doc, coverage2));
  if (profile === "print" && !th.patterns && th.hex("accent") !== th.hex("ink")) out.push(D("W_PRINT_PATTERNS", "/theme/print/patterns", "print profile: enable patterns so tone is not hue-only", "warn", { fix: { op: "add", path: "/theme/overrides/print", value: { patterns: true } } }));
  return out.filter((d) => d);
}
function rawHexOutsideTheme(doc) {
  const out = [];
  const rec = (v, path) => {
    if (isObj(v)) {
      for (const [k, x] of Object.entries(v)) {
        if (path.startsWith("/theme")) continue;
        rec(x, path + "/" + k);
      }
    } else if (Array.isArray(v)) v.forEach((x, i) => rec(x, path + "/" + i));
    else if (isStr(v) && /^#[0-9a-fA-F]{3,8}$/.test(v) && !path.includes("/style/")) {
      if (!path.startsWith("/blocks") || path.includes("/text")) return;
      out.push(D("E_RAW_COLOR", path, "raw hex colour " + v + " — use a token", "error", { fix: { op: "replace", path, value: nearestToken(v) } }));
    }
  };
  rec({ blocks: doc.blocks }, "");
  return out;
}
function assetDiag(project, uri, path) {
  if (NET_RE.test(uri)) return [D("E_NETWORK", path, "network URI not allowed (assets must be local or data:)", "error", { asset_code: 5 })];
  if (!project.hasAsset(uri)) return [D("E_ASSET_MISSING", path, "asset '" + uri.slice(0, 60) + "' not found" + (project.files !== null ? " in pack" : ""))];
  return [];
}
function allText(doc) {
  const parts = [];
  const rec = (v) => {
    if (isStr(v)) parts.push(v);
    else if (Array.isArray(v)) v.forEach(rec);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) {
      if (["id", "type", "layout", "style", "when"].includes(k)) continue;
      rec(x);
    }
  };
  rec(doc.blocks || []);
  return plain(parts.join(" \n")).toLowerCase();
}
function coverageReport(doc, terms) {
  if (isObj(terms)) terms = terms.terms || [];
  const blob = allText(doc).replace(/\s+/g, " "), found = [], missing = [];
  for (const t of terms) {
    const name = isStr(t) ? t : t.term, alts = isStr(t) ? [] : t.aliases || [];
    if ([name].concat(alts).some((a) => blob.includes(a.toLowerCase().replace(/\s+/g, " ")))) found.push(name);
    else missing.push(name);
  }
  return { total: found.length + missing.length, covered: found.length, ratio: pyRound(found.length / Math.max(1, found.length + missing.length), 3), missing };
}
var coverageDiags = (doc, terms) => coverageReport(doc, terms).missing.map((m) => D("W_COVERAGE_MISSING", "/blocks", "required term '" + m + "' never appears in the sheet", "warn", { term: m }));
function autofix(project) {
  let doc = normalize(project.doc);
  const applied = [], n = assignIds(doc);
  if (n) applied.push({ fix: "assign_ids", count: n });
  const normLen = (v) => {
    const m = /^\s*(-?\d*\.?\d+)\s*(MM|mm|Mm|cm|CM|pt|PT|em|EM|in|IN|%|fr|FR)\s*$/.exec(v);
    return m && m[0] !== m[1] + m[2].toLowerCase() ? m[1] + m[2].toLowerCase() : v;
  };
  const rec = (v, path) => {
    if (isObj(v)) for (const k of Object.keys(v)) {
      if (isStr(v[k]) && ["margins", "gutter", "gap", "boxPadding", "minFont", "height", "width", "minHeight", "indent", "size", "strokeWidth", "answerSpace"].includes(k) && isLen(v[k])) {
        const nv = normLen(v[k]);
        if (nv !== v[k]) {
          v[k] = nv;
          applied.push({ fix: "unit", path: path + "/" + k, value: nv });
        }
      }
      rec(v[k], path + "/" + k);
    }
    else if (Array.isArray(v)) v.forEach((x, i) => rec(x, path + "/" + i));
  };
  rec(doc, "");
  for (const d of lint(new Project(doc, project.path, project.files, project.manifest, project.base_dir))) {
    if (["E_TABLE_COLS", "E_RAW_COLOR", "W_REQUIRES_MISSING", "W_SPAN_EXCEEDS"].includes(d.code) && d.fix) {
      try {
        doc = applyPatch(doc, [d.fix]);
        applied.push({ fix: d.code, path: d.path });
      } catch (e) {
        if (!(e instanceof SmgenError)) throw e;
      }
    }
  }
  return [doc, applied];
}

// node_modules/fflate/esm/browser.js
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i = 0; i < 31; ++i) {
    b[i] = start += 1 << eb[i - 1];
  }
  var r = new i32(b[30]);
  for (var i = 1; i < 30; ++i) {
    for (var j = b[i]; j < b[i + 1]; ++j) {
      r[j] = j - b[i] << 5 | i;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i = 0;
  var l = new u16(mb);
  for (; i < s; ++i) {
    if (cd[i])
      ++l[cd[i] - 1];
  }
  var le = new u16(mb);
  for (i = 1; i < mb; ++i) {
    le[i] = le[i - 1] + l[i - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        var sv = i << 4 | cd[i];
        var r_1 = mb - cd[i];
        var v = le[cd[i] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flm = /* @__PURE__ */ hMap(flt, 9, 0);
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = function(a) {
  var m = a[0];
  for (var i = 1; i < a.length; ++i) {
    if (a[i] > m)
      m = a[i];
  }
  return m;
};
var bits = function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var inflt = function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0;
  if (!sl || st.f && !st.l)
    return buf || new u8(0);
  var noBuf = !buf;
  var resize = noBuf || st.i != 2;
  var noSt = st.i;
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  };
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  var tbts = sl * 8;
  do {
    if (!lm) {
      final = bits(dat, pos, 1);
      var type = bits(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, t), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
        var tl = hLit + bits(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i = 0; i < hcLen; ++i) {
          clt[clim[i]] = bits(dat, pos + i * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i = 0; i < tl; ) {
          var r = clm[bits(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i++] = s;
          } else {
            var c = 0, n = 0;
            if (s == 16)
              n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i - 1];
            else if (s == 17)
              n = 3 + bits(dat, pos, 7), pos += 3;
            else if (s == 18)
              n = 11 + bits(dat, pos, 127), pos += 7;
            while (n--)
              ldt[i++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add = sym - 254;
        if (sym > 264) {
          var i = sym - 257, b = fleb[i];
          add = bits(dat, pos, (1 << b) - 1) + fl[i];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final);
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var wbits = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
};
var wbits16 = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
  d[o + 2] |= v >> 16;
};
var hTree = function(d, mb) {
  var t = [];
  for (var i = 0; i < d.length; ++i) {
    if (d[i])
      t.push({ s: i, f: d[i] });
  }
  var s = t.length;
  var t2 = t.slice();
  if (!s)
    return { t: et, l: 0 };
  if (s == 1) {
    var v = new u8(t[0].s + 1);
    v[t[0].s] = 1;
    return { t: v, l: 1 };
  }
  t.sort(function(a, b) {
    return a.f - b.f;
  });
  t.push({ s: -1, f: 25001 });
  var l = t[0], r = t[1], i0 = 0, i1 = 1, i2 = 2;
  t[0] = { s: -1, f: l.f + r.f, l, r };
  while (i1 != s - 1) {
    l = t[t[i0].f < t[i2].f ? i0++ : i2++];
    r = t[i0 != i1 && t[i0].f < t[i2].f ? i0++ : i2++];
    t[i1++] = { s: -1, f: l.f + r.f, l, r };
  }
  var maxSym = t2[0].s;
  for (var i = 1; i < s; ++i) {
    if (t2[i].s > maxSym)
      maxSym = t2[i].s;
  }
  var tr = new u16(maxSym + 1);
  var mbt = ln(t[i1 - 1], tr, 0);
  if (mbt > mb) {
    var i = 0, dt = 0;
    var lft = mbt - mb, cst = 1 << lft;
    t2.sort(function(a, b) {
      return tr[b.s] - tr[a.s] || a.f - b.f;
    });
    for (; i < s; ++i) {
      var i2_1 = t2[i].s;
      if (tr[i2_1] > mb) {
        dt += cst - (1 << mbt - tr[i2_1]);
        tr[i2_1] = mb;
      } else
        break;
    }
    dt >>= lft;
    while (dt > 0) {
      var i2_2 = t2[i].s;
      if (tr[i2_2] < mb)
        dt -= 1 << mb - tr[i2_2]++ - 1;
      else
        ++i;
    }
    for (; i >= 0 && dt; --i) {
      var i2_3 = t2[i].s;
      if (tr[i2_3] == mb) {
        --tr[i2_3];
        ++dt;
      }
    }
    mbt = mb;
  }
  return { t: new u8(tr), l: mbt };
};
var ln = function(n, l, d) {
  return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
};
var lc = function(c) {
  var s = c.length;
  while (s && !c[--s])
    ;
  var cl = new u16(++s);
  var cli = 0, cln = c[0], cls = 1;
  var w = function(v) {
    cl[cli++] = v;
  };
  for (var i = 1; i <= s; ++i) {
    if (c[i] == cln && i != s)
      ++cls;
    else {
      if (!cln && cls > 2) {
        for (; cls > 138; cls -= 138)
          w(32754);
        if (cls > 2) {
          w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
          cls = 0;
        }
      } else if (cls > 3) {
        w(cln), --cls;
        for (; cls > 6; cls -= 6)
          w(8304);
        if (cls > 2)
          w(cls - 3 << 5 | 8208), cls = 0;
      }
      while (cls--)
        w(cln);
      cls = 1;
      cln = c[i];
    }
  }
  return { c: cl.subarray(0, cli), n: s };
};
var clen = function(cf, cl) {
  var l = 0;
  for (var i = 0; i < cl.length; ++i)
    l += cf[i] * cl[i];
  return l;
};
var wfblk = function(out, pos, dat) {
  var s = dat.length;
  var o = shft(pos + 2);
  out[o] = s & 255;
  out[o + 1] = s >> 8;
  out[o + 2] = out[o] ^ 255;
  out[o + 3] = out[o + 1] ^ 255;
  for (var i = 0; i < s; ++i)
    out[o + i + 4] = dat[i];
  return (o + 4 + s) * 8;
};
var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
  wbits(out, p++, final);
  ++lf[256];
  var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
  var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
  var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
  var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
  var lcfreq = new u16(19);
  for (var i = 0; i < lclt.length; ++i)
    ++lcfreq[lclt[i] & 31];
  for (var i = 0; i < lcdt.length; ++i)
    ++lcfreq[lcdt[i] & 31];
  var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
  var nlcc = 19;
  for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
    ;
  var flen = bl + 5 << 3;
  var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
  var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
  if (bs >= 0 && flen <= ftlen && flen <= dtlen)
    return wfblk(out, p, dat.subarray(bs, bs + bl));
  var lm, ll, dm, dl;
  wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
  if (dtlen < ftlen) {
    lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
    var llm = hMap(lct, mlcb, 0);
    wbits(out, p, nlc - 257);
    wbits(out, p + 5, ndc - 1);
    wbits(out, p + 10, nlcc - 4);
    p += 14;
    for (var i = 0; i < nlcc; ++i)
      wbits(out, p + 3 * i, lct[clim[i]]);
    p += 3 * nlcc;
    var lcts = [lclt, lcdt];
    for (var it = 0; it < 2; ++it) {
      var clct = lcts[it];
      for (var i = 0; i < clct.length; ++i) {
        var len = clct[i] & 31;
        wbits(out, p, llm[len]), p += lct[len];
        if (len > 15)
          wbits(out, p, clct[i] >> 5 & 127), p += clct[i] >> 12;
      }
    }
  } else {
    lm = flm, ll = flt, dm = fdm, dl = fdt;
  }
  for (var i = 0; i < li; ++i) {
    var sym = syms[i];
    if (sym > 255) {
      var len = sym >> 18 & 31;
      wbits16(out, p, lm[len + 257]), p += ll[len + 257];
      if (len > 7)
        wbits(out, p, sym >> 23 & 31), p += fleb[len];
      var dst = sym & 31;
      wbits16(out, p, dm[dst]), p += dl[dst];
      if (dst > 3)
        wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
    } else {
      wbits16(out, p, lm[sym]), p += ll[sym];
    }
  }
  wbits16(out, p, lm[256]);
  return p + ll[256];
};
var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
var et = /* @__PURE__ */ new u8(0);
var dflt = function(dat, lvl, plvl, pre, post, st) {
  var s = st.z || dat.length;
  var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
  var w = o.subarray(pre, o.length - post);
  var lst = st.l;
  var pos = (st.r || 0) & 7;
  if (lvl) {
    if (pos)
      w[0] = st.r >> 3;
    var opt = deo[lvl - 1];
    var n = opt >> 13, c = opt & 8191;
    var msk_1 = (1 << plvl) - 1;
    var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
    var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
    var hsh = function(i2) {
      return (dat[i2] ^ dat[i2 + 1] << bs1_1 ^ dat[i2 + 2] << bs2_1) & msk_1;
    };
    var syms = new i32(25e3);
    var lf = new u16(288), df = new u16(32);
    var lc_1 = 0, eb = 0, i = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
    for (; i + 2 < s; ++i) {
      var hv = hsh(i);
      var imod = i & 32767, pimod = head[hv];
      prev[imod] = pimod;
      head[hv] = imod;
      if (wi <= i) {
        var rem = s - i;
        if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
          pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i - bs, pos);
          li = lc_1 = eb = 0, bs = i;
          for (var j = 0; j < 286; ++j)
            lf[j] = 0;
          for (var j = 0; j < 30; ++j)
            df[j] = 0;
        }
        var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
        if (rem > 2 && hv == hsh(i - dif)) {
          var maxn = Math.min(n, rem) - 1;
          var maxd = Math.min(32767, i);
          var ml = Math.min(258, rem);
          while (dif <= maxd && --ch_1 && imod != pimod) {
            if (dat[i + l] == dat[i + l - dif]) {
              var nl = 0;
              for (; nl < ml && dat[i + nl] == dat[i + nl - dif]; ++nl)
                ;
              if (nl > l) {
                l = nl, d = dif;
                if (nl > maxn)
                  break;
                var mmd = Math.min(dif, nl - 2);
                var md = 0;
                for (var j = 0; j < mmd; ++j) {
                  var ti = i - dif + j & 32767;
                  var pti = prev[ti];
                  var cd = ti - pti & 32767;
                  if (cd > md)
                    md = cd, pimod = ti;
                }
              }
            }
            imod = pimod, pimod = prev[imod];
            dif += imod - pimod & 32767;
          }
        }
        if (d) {
          syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
          var lin = revfl[l] & 31, din = revfd[d] & 31;
          eb += fleb[lin] + fdeb[din];
          ++lf[257 + lin];
          ++df[din];
          wi = i + l;
          ++lc_1;
        } else {
          syms[li++] = dat[i];
          ++lf[dat[i]];
        }
      }
    }
    for (i = Math.max(i, wi); i < s; ++i) {
      syms[li++] = dat[i];
      ++lf[dat[i]];
    }
    pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i - bs, pos);
    if (!lst) {
      st.r = pos & 7 | w[pos / 8 | 0] << 3;
      pos -= 7;
      st.h = head, st.p = prev, st.i = i, st.w = wi;
    }
  } else {
    for (var i = st.w || 0; i < s + lst; i += 65535) {
      var e = i + 65535;
      if (e >= s) {
        w[pos / 8 | 0] = lst;
        e = s;
      }
      pos = wfblk(w, pos + 1, dat.subarray(i, e));
    }
    st.i = s;
  }
  return slc(o, 0, pre + shft(pos) + post);
};
var crct = /* @__PURE__ */ (function() {
  var t = new Int32Array(256);
  for (var i = 0; i < 256; ++i) {
    var c = i, k = 9;
    while (--k)
      c = (c & 1 && -306674912) ^ c >>> 1;
    t[i] = c;
  }
  return t;
})();
var crc = function() {
  var c = -1;
  return {
    p: function(d) {
      var cr = c;
      for (var i = 0; i < d.length; ++i)
        cr = crct[cr & 255 ^ d[i]] ^ cr >>> 8;
      c = cr;
    },
    d: function() {
      return ~c;
    }
  };
};
var adler = function() {
  var a = 1, b = 0;
  return {
    p: function(d) {
      var n = a, m = b;
      var l = d.length | 0;
      for (var i = 0; i != l; ) {
        var e = Math.min(i + 2655, l);
        for (; i < e; ++i)
          m += n += d[i];
        n = (n & 65535) + 15 * (n >> 16), m = (m & 65535) + 15 * (m >> 16);
      }
      a = n, b = m;
    },
    d: function() {
      a %= 65521, b %= 65521;
      return (a & 255) << 24 | (a & 65280) << 8 | (b & 255) << 8 | b >> 8;
    }
  };
};
var dopt = function(dat, opt, pre, post, st) {
  if (!st) {
    st = { l: 1 };
    if (opt.dictionary) {
      var dict = opt.dictionary.subarray(-32768);
      var newDat = new u8(dict.length + dat.length);
      newDat.set(dict);
      newDat.set(dat, dict.length);
      dat = newDat;
      st.w = dict.length;
    }
  }
  return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
};
var mrg = function(a, b) {
  var o = {};
  for (var k in a)
    o[k] = a[k];
  for (var k in b)
    o[k] = b[k];
  return o;
};
var b2 = function(d, b) {
  return d[b] | d[b + 1] << 8;
};
var b4 = function(d, b) {
  return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
};
var b8 = function(d, b) {
  return b4(d, b) + b4(d, b + 4) * 4294967296;
};
var wbytes = function(d, b, v) {
  for (; v; ++b)
    d[b] = v, v >>>= 8;
};
var zlh = function(c, o) {
  var lv = o.level, fl2 = lv == 0 ? 0 : lv < 6 ? 1 : lv == 9 ? 3 : 2;
  c[0] = 120, c[1] = fl2 << 6 | (o.dictionary && 32);
  c[1] |= 31 - (c[0] << 8 | c[1]) % 31;
  if (o.dictionary) {
    var h = adler();
    h.p(o.dictionary);
    wbytes(c, 2, h.d());
  }
};
var zls = function(d, dict) {
  if ((d[0] & 15) != 8 || d[0] >> 4 > 7 || (d[0] << 8 | d[1]) % 31)
    err(6, "invalid zlib data");
  if ((d[1] >> 5 & 1) == +!dict)
    err(6, "invalid zlib data: " + (d[1] & 32 ? "need" : "unexpected") + " dictionary");
  return (d[1] >> 3 & 4) + 2;
};
function deflateSync(data, opts) {
  return dopt(data, opts || {}, 0, 0);
}
function inflateSync(data, opts) {
  return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
function zlibSync(data, opts) {
  if (!opts)
    opts = {};
  var a = adler();
  a.p(data);
  var d = dopt(data, opts, opts.dictionary ? 6 : 2, 4);
  return zlh(d, opts), wbytes(d, d.length - 4, a.d()), d;
}
function unzlibSync(data, opts) {
  return inflt(data.subarray(zls(data, opts && opts.dictionary), -4), { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
var fltn = function(d, p, t, o) {
  for (var k in d) {
    var val = d[k], n = p + k, op = o;
    if (Array.isArray(val))
      op = mrg(o, val[1]), val = val[0];
    if (ArrayBuffer.isView(val))
      t[n] = [val, op];
    else {
      t[n += "/"] = [new u8(0), op];
      fltn(val, n, t, o);
    }
  }
};
var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
var dutf8 = function(d) {
  for (var r = "", i = 0; ; ) {
    var c = d[i++];
    var eb = (c > 127) + (c > 223) + (c > 239);
    if (i + eb > d.length)
      return { s: r, r: slc(d, i - 1) };
    if (!eb)
      r += String.fromCharCode(c);
    else if (eb == 3) {
      c = ((c & 15) << 18 | (d[i++] & 63) << 12 | (d[i++] & 63) << 6 | d[i++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
    } else if (eb & 1)
      r += String.fromCharCode((c & 31) << 6 | d[i++] & 63);
    else
      r += String.fromCharCode((c & 15) << 12 | (d[i++] & 63) << 6 | d[i++] & 63);
  }
};
function strToU8(str, latin1) {
  if (latin1) {
    var ar_1 = new u8(str.length);
    for (var i = 0; i < str.length; ++i)
      ar_1[i] = str.charCodeAt(i);
    return ar_1;
  }
  if (te)
    return te.encode(str);
  var l = str.length;
  var ar = new u8(str.length + (str.length >> 1));
  var ai = 0;
  var w = function(v) {
    ar[ai++] = v;
  };
  for (var i = 0; i < l; ++i) {
    if (ai + 5 > ar.length) {
      var n = new u8(ai + 8 + (l - i << 1));
      n.set(ar);
      ar = n;
    }
    var c = str.charCodeAt(i);
    if (c < 128 || latin1)
      w(c);
    else if (c < 2048)
      w(192 | c >> 6), w(128 | c & 63);
    else if (c > 55295 && c < 57344)
      c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
    else
      w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
  }
  return slc(ar, 0, ai);
}
function strFromU8(dat, latin1) {
  if (latin1) {
    var r = "";
    for (var i = 0; i < dat.length; i += 16384)
      r += String.fromCharCode.apply(null, dat.subarray(i, i + 16384));
    return r;
  } else if (td) {
    return td.decode(dat);
  } else {
    var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;
    if (r.length)
      err(8);
    return s;
  }
}
var slzh = function(d, b) {
  return b + 30 + b2(d, b + 26) + b2(d, b + 28);
};
var zh = function(d, b, z) {
  var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = strFromU8(d.subarray(b + 46, b + 46 + fnl), !(b2(d, b + 8) & 2048)), es = b + 46 + fnl;
  var _a2 = z64hs(d, es, efl, z, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];
  return [b2(d, b + 10), sc, su, fn, es + efl + b2(d, b + 32), off];
};
var z64hs = function(d, b, l, z, sc, su, off) {
  var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
  var nf = nsc + nsu + noff;
  if (z && nf) {
    for (; b + 4 < e; b += 4 + b2(d, b + 2)) {
      if (b2(d, b) == 1) {
        return [
          nsc ? b8(d, b + 4 + 8 * nsu) : sc,
          nsu ? b8(d, b + 4) : su,
          noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
          1
        ];
      }
    }
    if (z < 2)
      err(13);
  }
  return [sc, su, off, 0];
};
var exfl = function(ex) {
  var le = 0;
  if (ex) {
    for (var k in ex) {
      var l = ex[k].length;
      if (l > 65535)
        err(9);
      le += l + 4;
    }
  }
  return le;
};
var wzh = function(d, b, f, fn, u, c, ce, co) {
  var fl2 = fn.length, ex = f.extra, col = co && co.length;
  var exl = exfl(ex);
  wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
  if (ce != null)
    d[b++] = 20, d[b++] = f.os;
  d[b] = 20, b += 2;
  d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
  d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
  var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
  if (y < 0 || y > 119)
    err(10);
  wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
  if (c != -1) {
    wbytes(d, b, f.crc);
    wbytes(d, b + 4, c < 0 ? -c - 2 : c);
    wbytes(d, b + 8, f.size);
  }
  wbytes(d, b + 12, fl2);
  wbytes(d, b + 14, exl), b += 16;
  if (ce != null) {
    wbytes(d, b, col);
    wbytes(d, b + 6, f.attrs);
    wbytes(d, b + 10, ce), b += 14;
  }
  d.set(fn, b);
  b += fl2;
  if (exl) {
    for (var k in ex) {
      var exf = ex[k], l = exf.length;
      wbytes(d, b, +k);
      wbytes(d, b + 2, l);
      d.set(exf, b + 4), b += 4 + l;
    }
  }
  if (col)
    d.set(co, b), b += col;
  return b;
};
var wzf = function(o, b, c, d, e) {
  wbytes(o, b, 101010256);
  wbytes(o, b + 8, c);
  wbytes(o, b + 10, c);
  wbytes(o, b + 12, d);
  wbytes(o, b + 16, e);
};
function zipSync(data, opts) {
  if (!opts)
    opts = {};
  var r = {};
  var files = [];
  fltn(data, "", r, opts);
  var o = 0;
  var tot = 0;
  for (var fn in r) {
    var _a2 = r[fn], file = _a2[0], p = _a2[1];
    var compression = p.level == 0 ? 0 : 8;
    var f = strToU8(fn), s = f.length;
    var com = p.comment, m = com && strToU8(com), ms = m && m.length;
    var exl = exfl(p.extra);
    if (s > 65535)
      err(11);
    var d = compression ? deflateSync(file, p) : file, l = d.length;
    var c = crc();
    c.p(file);
    files.push(mrg(p, {
      size: file.length,
      crc: c.d(),
      c: d,
      f,
      m,
      u: s != fn.length || m && com.length != ms,
      o,
      compression
    }));
    o += 30 + s + exl + l;
    tot += 76 + 2 * (s + exl) + (ms || 0) + l;
  }
  var out = new u8(tot + 22), oe = o, cdl = tot - o;
  for (var i = 0; i < files.length; ++i) {
    var f = files[i];
    wzh(out, f.o, f, f.f, f.u, f.c.length);
    var badd = 30 + f.f.length + exfl(f.extra);
    out.set(f.c, f.o + badd);
    wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
  }
  wzf(out, o, files.length, cdl, oe);
  return out;
}
function unzipSync(data, opts) {
  var files = {};
  var e = data.length - 22;
  for (; b4(data, e) != 101010256; --e) {
    if (!e || data.length - e > 65558)
      err(13);
  }
  ;
  var c = b2(data, e + 8);
  if (!c)
    return {};
  var o = b4(data, e + 16);
  var z = b4(data, e - 20) == 117853008;
  if (z) {
    var ze = b4(data, e - 12);
    z = b4(data, ze) == 101075792;
    if (z) {
      c = b4(data, ze + 32);
      o = b4(data, ze + 48);
    }
  }
  var fltr = opts && opts.filter;
  for (var i = 0; i < c; ++i) {
    var _a2 = zh(data, o, z), c_2 = _a2[0], sc = _a2[1], su = _a2[2], fn = _a2[3], no = _a2[4], off = _a2[5], b = slzh(data, off);
    o = no;
    if (!fltr || fltr({
      name: fn,
      size: sc,
      originalSize: su,
      compression: c_2
    })) {
      if (!c_2)
        files[fn] = slc(data, b, b + sc);
      else if (c_2 == 8)
        files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
      else
        err(14, "unknown compression type " + c_2);
    }
  }
  return files;
}

// src/ttf.js
var TTF = class {
  constructor(data) {
    this.data = data;
    this.dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const dv = this.dv;
    let off = 0;
    if (dv.getUint32(0) === 1953784678) off = dv.getUint32(12);
    const n = dv.getUint16(off + 4);
    this.tables = {};
    for (let i = 0; i < n; i++) {
      const p = off + 12 + i * 16;
      const tag = String.fromCharCode(data[p], data[p + 1], data[p + 2], data[p + 3]);
      this.tables[tag] = { off: dv.getUint32(p + 8), len: dv.getUint32(p + 12) };
    }
    for (const t of ["head", "hhea", "maxp", "hmtx", "cmap", "loca", "glyf"]) if (!this.tables[t]) throw new Error("unsupported font: missing '" + t + "' table (need a TrueType/glyf font)");
    const head = this.tables.head.off;
    this.upem = dv.getUint16(head + 18);
    this.locaFmt = dv.getInt16(head + 50);
    this.bbox = [dv.getInt16(head + 36), dv.getInt16(head + 38), dv.getInt16(head + 40), dv.getInt16(head + 42)];
    const hh = this.tables.hhea.off;
    this.ascent = dv.getInt16(hh + 4);
    this.descent = dv.getInt16(hh + 6);
    this.nHM = dv.getUint16(hh + 34);
    this.numGlyphs = dv.getUint16(this.tables.maxp.off + 4);
    this.scale = 1e3 / this.upem;
    this.names = this._names();
    this.cmap = this._cmap();
    this.defaultWidth = this.advance(0);
    const os2 = this.tables["OS/2"];
    this.capHeight = os2 && os2.len >= 90 ? dv.getInt16(os2.off + 88) : this.ascent;
    const post = this.tables.post;
    this.italicAngle = post ? dv.getInt32(post.off + 4) / 65536 : 0;
    this.flags = 4;
  }
  _names() {
    const t = this.tables.name, out = {};
    if (!t) return out;
    const dv = this.dv, cnt = dv.getUint16(t.off + 2), so = t.off + dv.getUint16(t.off + 4);
    for (let i = 0; i < cnt; i++) {
      const p = t.off + 6 + i * 12, pid = dv.getUint16(p), id = dv.getUint16(p + 6), len = dv.getUint16(p + 8), o = dv.getUint16(p + 10);
      if ((id === 4 || id === 6 || id === 1) && !(out[id] && pid !== 3)) {
        let s = "";
        if (pid === 3 || pid === 0) for (let k = 0; k < len; k += 2) s += String.fromCharCode(dv.getUint16(so + o + k));
        else for (let k = 0; k < len; k++) s += String.fromCharCode(this.data[so + o + k]);
        out[id] = s;
      }
    }
    return out;
  }
  _cmap() {
    const dv = this.dv, t = this.tables.cmap.off, n = dv.getUint16(t + 2), map = /* @__PURE__ */ new Map();
    let best = null;
    for (let i = 0; i < n; i++) {
      const p = t + 4 + i * 8, pid = dv.getUint16(p), eid = dv.getUint16(p + 2), o2 = t + dv.getUint32(p + 4), fmt = dv.getUint16(o2);
      const score = pid === 3 && eid === 10 && fmt === 12 ? 4 : pid === 3 && eid === 1 ? 3 : pid === 0 ? 2 : 0;
      if ((fmt === 4 || fmt === 12) && score && (!best || score > best.score)) best = { score, o: o2, fmt };
    }
    if (!best) throw new Error("font has no usable Unicode cmap");
    const o = best.o;
    if (best.fmt === 4) {
      const segX2 = dv.getUint16(o + 6), segs = segX2 / 2, endO = o + 14, startO = endO + segX2 + 2, deltaO = startO + segX2, rangeO = deltaO + segX2;
      for (let s = 0; s < segs; s++) {
        const end = dv.getUint16(endO + s * 2), start = dv.getUint16(startO + s * 2), delta = dv.getInt16(deltaO + s * 2), ro = dv.getUint16(rangeO + s * 2);
        for (let c = start; c <= end && c !== 65535; c++) {
          let g;
          if (ro === 0) g = c + delta & 65535;
          else {
            const gp = rangeO + s * 2 + ro + (c - start) * 2;
            g = dv.getUint16(gp);
            if (g) g = g + delta & 65535;
          }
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
  gid(cp) {
    return this.cmap.get(cp) || 0;
  }
  /** width in 1/1000 em */
  charWidth(cp) {
    const g = this.cmap.get(cp);
    return g === void 0 ? this.defaultWidth : this.advance(g);
  }
  /** Return a font file that keeps glyph ids but drops every outline not in `used` (composites resolved). */
  subset(used) {
    const dv = this.dv, loca = this.tables.loca.off, glyf = this.tables.glyf;
    const off = (g) => this.locaFmt ? dv.getUint32(loca + g * 4) : dv.getUint16(loca + g * 2) * 2;
    const keep = /* @__PURE__ */ new Set();
    const stack = [...used, 0];
    while (stack.length) {
      const g = stack.pop();
      if (keep.has(g) || g >= this.numGlyphs) continue;
      keep.add(g);
      const s = off(g), e = off(g + 1);
      if (e - s >= 10 && dv.getInt16(glyf.off + s) < 0) {
        let p = glyf.off + s + 10, flags;
        do {
          flags = dv.getUint16(p);
          stack.push(dv.getUint16(p + 2));
          p += 4 + (flags & 1 ? 4 : 2);
          if (flags & 8) p += 2;
          else if (flags & 64) p += 4;
          else if (flags & 128) p += 8;
        } while (flags & 32);
      }
    }
    const NG = this.numGlyphs, chunks = [], newLoca = new Uint32Array(NG + 1);
    let pos = 0;
    for (let g = 0; g < NG; g++) {
      newLoca[g] = pos;
      if (keep.has(g)) {
        const s = off(g), e = off(g + 1), len = e - s;
        if (len > 0) {
          chunks.push(this.data.subarray(glyf.off + s, glyf.off + e));
          pos += len;
          const pad = 4 - (len & 3) & 3;
          if (pad) {
            chunks.push(new Uint8Array(pad));
            pos += pad;
          }
        }
      }
    }
    newLoca[NG] = pos;
    const glyfOut = new Uint8Array(pos);
    let q = 0;
    for (const c of chunks) {
      glyfOut.set(c, q);
      q += c.length;
    }
    const locaOut = new Uint8Array((NG + 1) * 4), ldv = new DataView(locaOut.buffer);
    for (let i = 0; i <= NG; i++) ldv.setUint32(i * 4, newLoca[i]);
    const T2 = (tag) => this.data.slice(this.tables[tag].off, this.tables[tag].off + this.tables[tag].len);
    const head = T2("head");
    new DataView(head.buffer).setInt16(50, 1);
    new DataView(head.buffer).setUint32(8, 0);
    const parts = { "head": head, "hhea": T2("hhea"), "maxp": T2("maxp"), "hmtx": T2("hmtx"), "loca": locaOut, "glyf": glyfOut };
    const tags = Object.keys(parts).sort(), nt = tags.length;
    let total = 12 + 16 * nt;
    const offs = {};
    for (const t of tags) {
      offs[t] = total;
      total += parts[t].length + 3 & ~3;
    }
    const out = new Uint8Array(total), odv = new DataView(out.buffer);
    odv.setUint32(0, 65536);
    odv.setUint16(4, nt);
    let sr = 1, es = 0;
    while (sr * 2 <= nt) {
      sr *= 2;
      es++;
    }
    odv.setUint16(6, sr * 16);
    odv.setUint16(8, es);
    odv.setUint16(10, nt * 16 - sr * 16);
    tags.forEach((t, i) => {
      const p = 12 + i * 16;
      for (let k = 0; k < 4; k++) out[p + k] = t.charCodeAt(k);
      const u = parts[t];
      let cs = 0;
      const padded = new Uint8Array(u.length + 3 & ~3);
      padded.set(u);
      const pdv = new DataView(padded.buffer);
      for (let k = 0; k < padded.length; k += 4) cs = cs + pdv.getUint32(k) >>> 0;
      odv.setUint32(p + 4, cs);
      odv.setUint32(p + 8, offs[t]);
      odv.setUint32(p + 12, u.length);
      out.set(padded, offs[t]);
    });
    return out;
  }
};

// src/fontdata.js
var fontdata_default = { "sans": { "r": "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", "b": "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", "i": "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", "bi": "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" }, "mono": { "r": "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" } };

// src/pdf.js
var Font = class {
  constructor(name, bytes) {
    this.name = name;
    this.bytes = bytes;
    this.ttf = new TTF(bytes);
    this.ascent = this.ttf.ascent * this.ttf.scale;
    this.descent = this.ttf.descent * this.ttf.scale;
    this.psName = (this.ttf.names[6] || name).replace(/[^A-Za-z0-9\-]/g, "") || "Font";
    this._wcache = /* @__PURE__ */ new Map();
  }
  stringWidth(s, size) {
    let w = 0;
    const t = this.ttf;
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      let cw = this._wcache.get(cp);
      if (cw === void 0) {
        cw = t.charWidth(cp);
        this._wcache.set(cp, cw);
      }
      w += cw;
    }
    return w * size / 1e3;
  }
};
var FONTS = /* @__PURE__ */ new Map();
var FAMILIES = /* @__PURE__ */ new Map();
function registerFont(name, bytes) {
  const f = new Font(name, bytes);
  FONTS.set(name, f);
  return f;
}
function registerFontFamily(regular, { normal, bold, italic, boldItalic }) {
  FAMILIES.set(regular, { normal, bold, italic, boldItalic });
}
function getFont(name) {
  const f = FONTS.get(name);
  if (!f) throw new Error("font '" + name + "' is not registered");
  return f;
}
var hasFont = (n) => FONTS.has(n);
var stringWidth = (s, fontName, size) => getFont(fontName).stringWidth(s, size);
var getAscent = (fontName) => getFont(fontName).ascent;
function faceFor(fontName, bold, italic) {
  for (const fam of FAMILIES.values()) {
    if ([fam.normal, fam.bold, fam.italic, fam.boldItalic].includes(fontName)) {
      return bold && italic ? fam.boldItalic : bold ? fam.bold : italic ? fam.italic : fam.normal;
    }
  }
  return fontName;
}
function faceStyle(fontName) {
  for (const fam of FAMILIES.values()) {
    if (fam.bold === fontName && fam.italic !== fontName) return { bold: true, italic: false };
    if (fam.boldItalic === fontName && fam.bold !== fontName) return { bold: true, italic: true };
    if (fam.italic === fontName && fam.normal !== fontName) return { bold: false, italic: true };
  }
  return { bold: false, italic: false };
}
var _builtinLoaded = false;
function loadBuiltinFonts() {
  if (_builtinLoaded) return;
  _builtinLoaded = true;
  const load = (fam, k) => unzlibSync(b64decode(fontdata_default[fam][k]));
  const S = (k) => "smgen-dejavusans-" + k, M = "smgen-dejavusansmono-r";
  for (const k of ["r", "b", "i", "bi"]) registerFont(S(k), load("sans", k));
  registerFontFamily(S("r"), { normal: S("r"), bold: S("b"), italic: S("i"), boldItalic: S("bi") });
  registerFont(M, load("mono", "r"));
  registerFontFamily(M, { normal: M, bold: M, italic: M, boldItalic: M });
}
var fx = (x) => {
  if (!Number.isFinite(x)) return "0";
  const s = (Math.round(x * 1e4) / 1e4).toString();
  return s.indexOf("e") >= 0 ? x.toFixed(4) : s;
};
var hex4 = (n) => n.toString(16).padStart(4, "0");
function pdfStr(s) {
  if (/^[\x20-\x7e]*$/.test(s)) return "(" + s.replace(/([\\()])/g, "\\$1") + ")";
  let h = "FEFF";
  for (let i = 0; i < s.length; i++) h += hex4(s.charCodeAt(i));
  return "<" + h + ">";
}
var K2 = 0.5522847498307936;
var Path = class {
  constructor(c) {
    this.c = c;
    this.ops = [];
  }
  moveTo(x, y) {
    this.ops.push(fx(x) + " " + fx(y) + " m");
  }
  lineTo(x, y) {
    this.ops.push(fx(x) + " " + fx(y) + " l");
  }
  curveTo(a, b, c, d, e, f) {
    this.ops.push([a, b, c, d, e, f].map(fx).join(" ") + " c");
  }
  close() {
    this.ops.push("h");
  }
  rect(x, y, w, h) {
    this.ops.push([x, y, w, h].map(fx).join(" ") + " re");
  }
  circle(cx, cy, r) {
    this.ellipse(cx - r, cy - r, cx + r, cy + r);
  }
  ellipse(x1, y1, x2, y2) {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
    this.moveTo(cx + rx, cy);
    this.curveTo(cx + rx, cy + K2 * ry, cx + K2 * rx, cy + ry, cx, cy + ry);
    this.curveTo(cx - K2 * rx, cy + ry, cx - rx, cy + K2 * ry, cx - rx, cy);
    this.curveTo(cx - rx, cy - K2 * ry, cx - K2 * rx, cy - ry, cx, cy - ry);
    this.curveTo(cx + K2 * rx, cy - ry, cx + rx, cy - K2 * ry, cx + rx, cy);
    this.close();
  }
  roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    const k = r * (1 - K2);
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y);
    this.curveTo(x + w - k, y, x + w, y + k, x + w, y + r);
    this.lineTo(x + w, y + h - r);
    this.curveTo(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h);
    this.lineTo(x + r, y + h);
    this.curveTo(x + k, y + h, x, y + h - k, x, y + h - r);
    this.lineTo(x, y + r);
    this.curveTo(x, y + k, x + k, y, x + r, y);
    this.close();
  }
  arc(cx, cy, rx, ry, a0, extent, move) {
    const n = Math.max(1, Math.ceil(Math.abs(extent) / 90)), da = extent / n * Math.PI / 180;
    let a = a0 * Math.PI / 180;
    const t = 4 / 3 * Math.tan(da / 4);
    if (move) this.moveTo(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
    for (let i = 0; i < n; i++) {
      const b = a + da, x1 = cx + rx * (Math.cos(a) - t * Math.sin(a)), y1 = cy + ry * (Math.sin(a) + t * Math.cos(a));
      const x2 = cx + rx * (Math.cos(b) + t * Math.sin(b)), y2 = cy + ry * (Math.sin(b) - t * Math.cos(b));
      this.curveTo(x1, y1, x2, y2, cx + rx * Math.cos(b), cy + ry * Math.sin(b));
      a = b;
    }
  }
};
var Canvas = class {
  constructor({ width, height, title = "", author = "", subject = "", keywords = "", creator = "" } = {}) {
    this.W = width;
    this.H = height;
    this.info = { title, author, subject, keywords, creator };
    this.pages = [];
    this.cur = null;
    this._newPage();
    this.dests = /* @__PURE__ */ new Map();
    this.outline = [];
    this._outlineOpen = false;
    this.fontIds = /* @__PURE__ */ new Map();
    this.used = /* @__PURE__ */ new Map();
    this.gs = /* @__PURE__ */ new Map();
    this.images = /* @__PURE__ */ new Map();
    this.imgKey = /* @__PURE__ */ new Map();
    this._font = null;
    this._fontSize = 0;
    this._stack = [];
    this._alpha = [1, 1];
    this._pageMode = null;
  }
  _newPage() {
    this.cur = { ops: [], annots: [] };
    this.pages.push(this.cur);
  }
  _e(s) {
    this.cur.ops.push(s);
  }
  setTitle(s) {
    this.info.title = s;
  }
  setAuthor(s) {
    this.info.author = s;
  }
  setSubject(s) {
    this.info.subject = s;
  }
  setKeywords(s) {
    this.info.keywords = s;
  }
  setCreator(s) {
    this.info.creator = s;
  }
  showPage() {
    this._newPage();
    this._font = null;
    this._stack = [];
    this._alpha = [1, 1];
  }
  showOutline() {
    this._outlineOpen = true;
  }
  beginPath() {
    return new Path(this);
  }
  saveState() {
    this._e("q");
    this._stack.push([this._alpha.slice(), this._font, this._fontSize]);
  }
  restoreState() {
    this._e("Q");
    const s = this._stack.pop();
    if (s) {
      this._alpha = s[0];
      this._font = s[1];
      this._fontSize = s[2];
    }
  }
  _col(c) {
    return fx(c[0]) + " " + fx(c[1]) + " " + fx(c[2]);
  }
  setFillColor(c) {
    this._e(this._col(c) + " rg");
  }
  setStrokeColor(c) {
    this._e(this._col(c) + " RG");
  }
  setLineWidth(w) {
    this._e(fx(w) + " w");
  }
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
  setFillAlpha(a) {
    this._alpha[0] = a;
    this._gs(this._alpha[0], this._alpha[1]);
  }
  setStrokeAlpha(a) {
    this._alpha[1] = a;
    this._gs(this._alpha[0], this._alpha[1]);
  }
  translate(dx, dy) {
    this._e("1 0 0 1 " + fx(dx) + " " + fx(dy) + " cm");
  }
  rotate(deg) {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    this._e([c, s, -s, c, 0, 0].map(fx).join(" ") + " cm");
  }
  _paint(stroke, fill) {
    this._e(stroke && fill ? "B" : fill ? "f" : stroke ? "S" : "n");
  }
  rect(x, y, w, h, stroke = 1, fill = 0) {
    this._e([x, y, w, h].map(fx).join(" ") + " re");
    this._paint(stroke, fill);
  }
  roundRect(x, y, w, h, r, stroke = 1, fill = 0) {
    const p = new Path(this);
    p.roundRect(x, y, w, h, r);
    this._e(p.ops.join("\n"));
    this._paint(stroke, fill);
  }
  ellipse(x1, y1, x2, y2, stroke = 1, fill = 0) {
    const p = new Path(this);
    p.ellipse(x1, y1, x2, y2);
    this._e(p.ops.join("\n"));
    this._paint(stroke, fill);
  }
  circle(cx, cy, r, stroke = 1, fill = 0) {
    this.ellipse(cx - r, cy - r, cx + r, cy + r, stroke, fill);
  }
  wedge(x1, y1, x2, y2, start, extent, stroke = 1, fill = 0) {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, p = new Path(this);
    p.moveTo(cx, cy);
    const a = start * Math.PI / 180;
    p.lineTo(cx + (x2 - x1) / 2 * Math.cos(a), cy + (y2 - y1) / 2 * Math.sin(a));
    p.arc(cx, cy, (x2 - x1) / 2, (y2 - y1) / 2, start, extent, false);
    p.close();
    this._e(p.ops.join("\n"));
    this._paint(stroke, fill);
  }
  line(x1, y1, x2, y2) {
    this._e(fx(x1) + " " + fx(y1) + " m " + fx(x2) + " " + fx(y2) + " l S");
  }
  drawPath(p, stroke = 1, fill = 0) {
    this._e(p.ops.join("\n"));
    this._paint(stroke, fill);
  }
  clipPath(p, stroke = 0, fill = 0) {
    this._e(p.ops.join("\n") + "\nW " + (stroke && fill ? "B" : fill ? "f" : stroke ? "S" : "n"));
  }
  // ---- text
  setFont(name, size) {
    this._font = name;
    this._fontSize = size;
  }
  _enc(font, s) {
    let u = this.used.get(font.name);
    if (!u) {
      u = /* @__PURE__ */ new Map();
      this.used.set(font.name, u);
    }
    let h = "";
    const t = font.ttf;
    for (const ch of s) {
      const cp = ch.codePointAt(0), g = t.gid(cp);
      if (!u.has(g)) u.set(g, cp);
      h += hex4(g);
    }
    return "<" + h + ">";
  }
  _fid(name) {
    if (!this.fontIds.has(name)) this.fontIds.set(name, "F" + (this.fontIds.size + 1));
    return this.fontIds.get(name);
  }
  _text(x, y, s, name, size) {
    if (!s) return;
    const f = getFont(name);
    this._e("BT /" + this._fid(name) + " " + fx(size) + " Tf " + fx(x) + " " + fx(y) + " Td " + this._enc(f, s) + " Tj ET");
  }
  drawString(x, y, s) {
    this._text(x, y, s, this._font, this._fontSize);
  }
  drawCentredString(x, y, s) {
    this._text(x - stringWidth(s, this._font, this._fontSize) / 2, y, s, this._font, this._fontSize);
  }
  drawRightString(x, y, s) {
    this._text(x - stringWidth(s, this._font, this._fontSize), y, s, this._font, this._fontSize);
  }
  /** draw with explicit font/size (no state change) */
  drawStringWith(x, y, s, font, size) {
    this._text(x, y, s, font, size);
  }
  // ---- destinations, links, outlines
  bookmarkPage(name, left = 0, top = 0) {
    if (!this.dests.has(name)) this.dests.set(name, { page: this.pages.length - 1, left, top });
  }
  linkRect(dest2, rect) {
    this.cur.annots.push({ dest: dest2, rect });
  }
  linkURL(url, rect) {
    this.cur.annots.push({ uri: url, rect });
  }
  addOutlineEntry(title, key, level = 0, closed = false) {
    this.outline.push({ title, key, level, closed });
  }
  // ---- images
  drawImage(img, x, y, w, h) {
    let id = this.imgKey.get(img);
    if (!id) {
      id = "Im" + (this.imgKey.size + 1);
      this.imgKey.set(img, id);
      this.images.set(id, img);
    }
    this._e("q " + [w, 0, 0, h, x, y].map(fx).join(" ") + " cm /" + id + " Do Q");
  }
  // ---- serialisation
  save() {
    const objs = [];
    const add = (body) => {
      objs.push(body);
      return objs.length;
    };
    const reserve = () => {
      objs.push(null);
      return objs.length;
    };
    const set = (n, body) => {
      objs[n - 1] = body;
    };
    const stream = (dict, data, compress = true) => {
      let d = data, extra = "";
      if (compress) {
        d = zlibSync(data, { level: 6 });
        extra = " /Filter /FlateDecode";
      }
      return { dict: dict + extra + " /Length " + d.length, data: d };
    };
    const catalog2 = reserve(), pagesN = reserve();
    const fontRefs = [];
    for (const [name, fid] of this.fontIds) {
      const f = getFont(name), u = this.used.get(name) || /* @__PURE__ */ new Map(), gids = [...u.keys()].sort((a, b) => a - b);
      const sub = f.ttf.subset(new Set(gids)), tag = sha256(name).slice(0, 6).toUpperCase().replace(/[0-9]/g, (d) => "GHIJKLMNOP"[d]);
      const ff = add(stream("/Length1 " + sub.length, sub));
      const t = f.ttf, sc = t.scale;
      const fd2 = add("<< /Type /FontDescriptor /FontName /" + tag + "+" + f.psName + " /Flags " + t.flags + " /FontBBox [" + t.bbox.map((v) => fx(v * sc)).join(" ") + "] /ItalicAngle " + fx(t.italicAngle) + " /Ascent " + fx(f.ascent) + " /Descent " + fx(f.descent) + " /CapHeight " + fx(t.capHeight * sc) + " /StemV 80 /FontFile2 " + ff + " 0 R >>");
      let w = "";
      for (const g of gids) w += g + " [" + fx(t.advance(g)) + "] ";
      const cid = add("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /" + tag + "+" + f.psName + " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " + fd2 + " 0 R /DW " + fx(t.defaultWidth) + " /W [" + w + "] /CIDToGIDMap /Identity >>");
      let cm = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n";
      for (let i = 0; i < gids.length; i += 100) {
        const ch = gids.slice(i, i + 100);
        cm += ch.length + " beginbfchar\n";
        for (const g of ch) {
          const cp = u.get(g);
          let uh;
          if (cp > 65535) {
            const c = cp - 65536;
            uh = hex4(55296 + (c >> 10)) + hex4(56320 + (c & 1023));
          } else uh = hex4(cp);
          cm += "<" + hex4(g) + "> <" + uh + ">\n";
        }
        cm += "endbfchar\n";
      }
      cm += "endcmap CMapName currentdict /CMap defineresource pop end end";
      const tu = add(stream("", utf8(cm)));
      fontRefs.push("/" + fid + " " + add("<< /Type /Font /Subtype /Type0 /BaseFont /" + tag + "+" + f.psName + " /Encoding /Identity-H /DescendantFonts [" + cid + " 0 R] /ToUnicode " + tu + " 0 R >>") + " 0 R");
    }
    const imgRefs = [];
    for (const [id, img] of this.images) {
      let smask = "";
      if (img.alpha) {
        const sm = add(stream("/Type /XObject /Subtype /Image /Width " + img.width + " /Height " + img.height + " /ColorSpace /DeviceGray /BitsPerComponent 8", img.alpha));
        smask = " /SMask " + sm + " 0 R";
      }
      const body = img.jpeg ? stream("/Type /XObject /Subtype /Image /Width " + img.width + " /Height " + img.height + " /ColorSpace /" + (img.comps === 1 ? "DeviceGray" : img.comps === 4 ? "DeviceCMYK" : "DeviceRGB") + " /BitsPerComponent 8 /Filter /DCTDecode" + (img.comps === 4 ? " /Decode [1 0 1 0 1 0 1 0]" : ""), img.data, false) : stream("/Type /XObject /Subtype /Image /Width " + img.width + " /Height " + img.height + " /ColorSpace /" + (img.comps === 1 ? "DeviceGray" : "DeviceRGB") + " /BitsPerComponent 8" + smask, img.data);
      if (img.jpeg && smask) body.dict += smask;
      imgRefs.push("/" + id + " " + add(body) + " 0 R");
    }
    const gsRefs = [...this.gs.values()].map((g) => "/" + g.name + " << /Type /ExtGState /ca " + fx(g.ca) + " /CA " + fx(g.CA) + " >>");
    const resources = "<< /ProcSet [/PDF /Text /ImageB /ImageC] /Font << " + fontRefs.join(" ") + " >>" + (gsRefs.length ? " /ExtGState << " + gsRefs.join(" ") + " >>" : "") + (imgRefs.length ? " /XObject << " + imgRefs.join(" ") + " >>" : "") + " >>";
    const resN = add(resources);
    const pageNs = [];
    const pgs = this.pages.length && !this.pages[this.pages.length - 1].ops.length && !this.pages[this.pages.length - 1].annots.length && this.pages.length > 1 ? this.pages.slice(0, -1) : this.pages;
    const pageIdx = /* @__PURE__ */ new Map();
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
    const names = [...this.dests.keys()].filter((k) => this.dests.get(k).page < pageNs.length).sort();
    let destTree = "";
    if (names.length) {
      const arr = names.map((k) => {
        const d = this.dests.get(k);
        return pdfStr(k) + " [" + pageNs[d.page] + " 0 R /XYZ " + fx(d.left) + " " + fx(d.top) + " null]";
      }).join(" ");
      destTree = " /Names << /Dests << /Names [" + arr + "] >> >>";
    }
    let outlines = "";
    const items = this.outline.filter((o) => this.dests.has(o.key) && this.dests.get(o.key).page < pageNs.length);
    if (items.length) {
      const root = reserve(), nodes = items.map((it) => ({ it, n: reserve(), kids: [], parent: null }));
      const stack = [], tops = [];
      for (const nd of nodes) {
        while (stack.length && stack[stack.length - 1].it.level >= nd.it.level) stack.pop();
        nd.parent = stack.length ? stack[stack.length - 1] : null;
        (nd.parent ? nd.parent.kids : tops).push(nd);
        stack.push(nd);
      }
      const count = (nd) => nd.kids.reduce((s, k) => s + 1 + (k.it.closed ? 0 : count(k)), 0);
      for (const nd of nodes) {
        const sib = nd.parent ? nd.parent.kids : tops, i = sib.indexOf(nd), d = this.dests.get(nd.it.key);
        set(nd.n, "<< /Title " + pdfStr(nd.it.title) + " /Parent " + (nd.parent ? nd.parent.n : root) + " 0 R" + (i > 0 ? " /Prev " + sib[i - 1].n + " 0 R" : "") + (i < sib.length - 1 ? " /Next " + sib[i + 1].n + " 0 R" : "") + (nd.kids.length ? " /First " + nd.kids[0].n + " 0 R /Last " + nd.kids[nd.kids.length - 1].n + " 0 R /Count " + (nd.it.closed ? -nd.kids.length : count(nd)) : "") + " /Dest [" + pageNs[d.page] + " 0 R /XYZ " + fx(d.left) + " " + fx(d.top) + " null] >>");
      }
      set(root, "<< /Type /Outlines /First " + tops[0].n + " 0 R /Last " + tops[tops.length - 1].n + " 0 R /Count " + tops.reduce((s, k) => s + 1 + (k.it.closed ? 0 : count(k)), 0) + " >>");
      outlines = " /Outlines " + root + " 0 R" + (this._outlineOpen ? " /PageMode /UseOutlines" : "");
    }
    const I = this.info, infoN = add("<< /Title " + pdfStr(I.title) + " /Author " + pdfStr(I.author) + " /Subject " + pdfStr(I.subject) + " /Keywords " + pdfStr(I.keywords) + " /Creator " + pdfStr(I.creator) + " /Producer (SMgen JS) >>");
    set(catalog2, "<< /Type /Catalog /Pages " + pagesN + " 0 R" + outlines + destTree + " >>");
    const chunks = [];
    let pos = 0;
    const push = (u) => {
      chunks.push(u);
      pos += u.length;
    };
    push(utf8("%PDF-1.5\n%âãÏÓ\n"));
    const offs = [];
    objs.forEach((o, i) => {
      offs.push(pos);
      push(utf8(i + 1 + " 0 obj\n"));
      if (typeof o === "string") push(utf8(o));
      else {
        push(utf8("<< " + o.dict.replace(/^\s+/, "") + " >>\nstream\n"));
        push(o.data);
        push(utf8("\nendstream"));
      }
      push(utf8("\nendobj\n"));
    });
    const xref = pos;
    let x = "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n";
    for (const o of offs) x += String(o).padStart(10, "0") + " 00000 n \n";
    push(utf8(x + "trailer\n<< /Size " + (objs.length + 1) + " /Root " + catalog2 + " 0 R /Info " + infoN + " 0 R >>\nstartxref\n" + xref + "\n%%EOF\n"));
    const out = new Uint8Array(pos);
    let q = 0;
    for (const c of chunks) {
      out.set(c, q);
      q += c.length;
    }
    return out;
  }
};

// src/appearance.js
var MIN_CONTRAST = 4.5;
var DENSITIES = ["comfortable", "compact", "dense"];
function normHex(v) {
  if (!isStr(v)) return null;
  let s = v.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) s = [...s].map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(s) ? "#" + s.toLowerCase() : null;
}
var ok6 = (h) => {
  try {
    return hexToRgb(h).every((x) => x >= 0 && x <= 1);
  } catch (e) {
    return false;
  }
};
function scimaPalette(theme, opts = {}) {
  if (!isObj(theme)) return null;
  const t = {};
  for (const k of ["bg", "surface", "text", "muted", "blue", "pink", "borderColor"]) {
    const h = normHex(theme[k]);
    if (h && ok6(h)) t[k] = h;
  }
  if (!Object.keys(t).length) return null;
  const white = opts.paper === "white", adjusted = [], pal = {};
  const paper = white ? "#ffffff" : t.bg || BASE_PAL.paper;
  const fix2 = (key, want) => {
    if (contrast(want, paper) >= MIN_CONTRAST) return want;
    const c = darkenToContrast(want, paper, MIN_CONTRAST);
    if (c.toLowerCase() !== want.toLowerCase()) adjusted.push(key);
    return c;
  };
  pal.paper = paper;
  pal.ink = white ? BASE_PAL.ink : fix2("ink", t.text || BASE_PAL.ink);
  pal.muted = white ? BASE_PAL.muted : fix2("muted", t.muted || BASE_PAL.muted);
  pal.accent = fix2("accent", t.blue || BASE_PAL.accent);
  for (const k of ["ok", "warn", "danger"]) pal[k] = fix2(k, BASE_PAL[k]);
  let mark = BASE_PAL.mark;
  if (t.pink) {
    mark = t.pink;
    for (let a = 0.7; a <= 1.0001; a += 0.05) {
      mark = mix(t.pink, paper, Math.min(a, 1));
      if (contrast(pal.ink, mark) >= MIN_CONTRAST) break;
    }
  }
  pal.mark = mark;
  pal.rule = white ? BASE_PAL.rule : t.borderColor || mix(pal.ink, paper, 0.78);
  return { palette: pal, paper, dark: lum(hexToRgb(paper)) < 0.4, adjusted };
}
function readScimaTheme(opts = {}) {
  if (isObj(opts.theme)) return { theme: opts.theme, source: "explicit" };
  try {
    if (typeof document !== "undefined" && typeof getComputedStyle === "function") {
      const cs = getComputedStyle(document.documentElement), v = (n) => normHex(cs.getPropertyValue("--" + n));
      const th = { bg: v("bg"), text: v("text"), blue: v("blue"), pink: v("pink"), muted: v("muted"), surface: v("surface"), borderColor: v("border") };
      if (th.bg && th.text && th.blue) return { theme: th, source: "css-vars" };
    }
  } catch (e) {
  }
  try {
    const st = opts.storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const raw = st && st.getItem("mf_state");
    if (!raw) return null;
    const s = (JSON.parse(raw) || {}).settings;
    if (!isObj(s) || !isObj(s.theme)) return null;
    const g = typeof globalThis !== "undefined" ? globalThis : {};
    if (s.themeSchedule && s.themeSchedule.enabled) {
      if (typeof g.resolveScheduledTheme === "function") {
        const r = g.resolveScheduledTheme(s.themeSchedule, s.customPresets || []);
        if (r) return { theme: r, source: "schedule" };
      } else return { theme: s.theme, source: "storage", scheduleIgnored: true };
    }
    return { theme: s.theme, source: "storage" };
  } catch (e) {
    return null;
  }
}
function resolveThemeSync(spec) {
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
var LEN3 = /^\s*(\d+(?:\.\d+)?)\s*(mm|cm|pt|in)?\s*$/i;
var toMm = (s) => {
  const m = LEN3.exec(String(s));
  if (!m) return null;
  const x = parseFloat(m[1]), u = (m[2] || "mm").toLowerCase();
  return u === "mm" ? x : u === "cm" ? x * 10 : u === "in" ? x * 25.4 : x * 25.4 / 72;
};
var num = (v) => typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
var LEN_RANGE = { gutter: [0, 20], gap: [0, 15], boxPadding: [0, 10] };
function normalizeOverrides(raw) {
  const clean = {}, dropped = [], bad = (path, value, why) => dropped.push({ path, value, why });
  if (!isObj(raw)) return { clean, dropped };
  const put = (grp, k, v) => {
    (clean[grp] = clean[grp] || {})[k] = v;
  };
  const pg = isObj(raw.page) ? raw.page : {}, ft = isObj(raw.fit) ? raw.fit : {};
  if (has(pg, "margins") && pg.margins !== null && pg.margins !== void 0) {
    const parts = (Array.isArray(pg.margins) ? pg.margins : String(pg.margins).trim().split(/\s+/)).map((x) => String(x));
    const mm = parts.map(toMm);
    if (parts.length < 1 || parts.length > 4 || mm.some((x) => x === null || x < 0 || x > 40)) bad("page.margins", pg.margins, "1-4 lengths, each 0-40mm");
    else put("page", "margins", parts.map((x) => LEN3.test(x) && !/[a-z]/i.test(x) ? x + "mm" : x).join(" "));
  }
  for (const [k, [lo, hi]] of Object.entries(LEN_RANGE)) {
    if (!has(pg, k) || pg[k] === null || pg[k] === void 0) continue;
    const mm = toMm(pg[k]);
    if (mm === null || mm < lo || mm > hi) bad("page." + k, pg[k], "length " + lo + "-" + hi + "mm");
    else put("page", k, LEN3.test(String(pg[k])) && !/[a-z]/i.test(String(pg[k])) ? pg[k] + "mm" : String(pg[k]));
  }
  if (has(pg, "columns") && pg.columns !== null && pg.columns !== void 0) {
    const n = pg.columns === "auto" ? "auto" : num(pg.columns);
    if (n === "auto" || Number.isInteger(n) && n >= 1 && n <= 6) put("page", "columns", n);
    else bad("page.columns", pg.columns, '1-6 or "auto"');
  }
  if (has(pg, "boxes") && pg.boxes !== null && pg.boxes !== void 0) {
    if (typeof pg.boxes === "boolean") put("page", "boxes", pg.boxes);
    else bad("page.boxes", pg.boxes, "boolean");
  }
  for (const k of ["polish", "fill", "autoSpan"]) if (has(ft, k) && ft[k] !== null && ft[k] !== void 0) {
    if (typeof ft[k] === "boolean") put("fit", k, ft[k]);
    else bad("fit." + k, ft[k], "boolean");
  }
  if (has(ft, "shuffleWindow") && ft.shuffleWindow !== null && ft.shuffleWindow !== void 0) {
    const n = num(ft.shuffleWindow);
    if (Number.isInteger(n) && n >= 0 && n <= 8) put("fit", "shuffleWindow", n);
    else bad("fit.shuffleWindow", ft.shuffleWindow, "integer 0-8");
  }
  if (has(raw, "density") && raw.density !== null && raw.density !== void 0) {
    if (DENSITIES.includes(raw.density)) clean.density = raw.density;
    else bad("density", raw.density, "one of " + DENSITIES.join("/"));
  }
  return { clean, dropped };
}
var PROTECTED_VARIANTS = ["mono", "ink-saver", "dyslexia"];
var PROTECTED_PRESETS = ["mono-laser", "ink-saver", "high-contrast", "exam-booklet", "dyslexia"];
function syncBlockedBy(d, opts) {
  const v = (opts.variants || []).find((x) => PROTECTED_VARIANTS.includes(x));
  if (v) return "'" + v + "'";
  const p = d.theme && d.theme.preset;
  return PROTECTED_PRESETS.includes(p) && has(PRESETS, p) ? "'" + p + "'" : null;
}
function applyAppearance(d, opts) {
  const rep = {};
  let sync = resolveThemeSync(opts.theme_sync);
  const guard = syncBlockedBy(d, opts);
  if (sync && sync.applied && guard) sync = { applied: false, reason: guard + " output keeps its own colours" };
  if (sync) {
    rep.themeSync = Object.assign({}, sync);
    if (sync.applied) {
      d.theme = d.theme || {};
      d.theme.overrides = d.theme.overrides || {};
      d.theme.overrides.palette = Object.assign({}, d.theme.overrides.palette, sync.palette);
    }
  }
  if (opts.overrides) {
    const { clean, dropped } = normalizeOverrides(opts.overrides);
    for (const grp of ["page", "fit"]) if (clean[grp]) d[grp] = Object.assign({}, d[grp], clean[grp]);
    rep.overrides = { applied: clean, dropped };
  }
  return Object.keys(rep).length ? rep : null;
}
var SETTINGS_KEY = "smgen_settings";
var PERF_PRESETS = {
  default: {},
  // Measured on a 3-page, 3-column study sheet: fill ~70% of render time, polish ~25%; same page count, nicer tiling lost.
  fast: { fit: { fill: false, polish: false } },
  fastest: { fit: { fill: false, polish: false, autoSpan: false, shuffleWindow: 0 }, page: { columns: 3 } }
};
function defaultSettings() {
  return {
    v: 1,
    themeSync: { enabled: false, paper: "theme" },
    overrides: { enabled: false, page: { margins: null, gutter: null, gap: null, boxPadding: null, columns: null, boxes: null }, density: null },
    performance: { preset: "default", fill: null, polish: null, shuffleWindow: null, autoSpan: null }
  };
}
function normalizeSettings(raw) {
  const d = defaultSettings();
  if (!isObj(raw)) return d;
  if (isObj(raw.themeSync)) {
    d.themeSync.enabled = raw.themeSync.enabled === true;
    d.themeSync.paper = raw.themeSync.paper === "white" ? "white" : "theme";
  }
  if (isObj(raw.overrides)) {
    d.overrides.enabled = raw.overrides.enabled === true;
    const { clean } = normalizeOverrides({ page: raw.overrides.page, density: raw.overrides.density });
    for (const k of Object.keys(d.overrides.page)) if (clean.page && has(clean.page, k)) d.overrides.page[k] = clean.page[k];
    if (clean.density) d.overrides.density = clean.density;
  }
  if (isObj(raw.performance)) {
    const p = raw.performance;
    d.performance.preset = has(PERF_PRESETS, p.preset) ? p.preset : "default";
    const { clean } = normalizeOverrides({ fit: { fill: p.fill, polish: p.polish, shuffleWindow: p.shuffleWindow, autoSpan: p.autoSpan } });
    for (const k of Object.keys(clean.fit || {})) d.performance[k] = clean.fit[k];
  }
  return d;
}
function toRenderOptions(settings) {
  const s = normalizeSettings(settings), out = {};
  if (s.themeSync.enabled) out.themeSync = { paper: s.themeSync.paper };
  const base = PERF_PRESETS[s.performance.preset] || {}, ov = { page: Object.assign({}, base.page), fit: Object.assign({}, base.fit) };
  for (const k of ["fill", "polish", "shuffleWindow", "autoSpan"]) if (s.performance[k] !== null) ov.fit[k] = s.performance[k];
  if (s.overrides.enabled) {
    for (const [k, v] of Object.entries(s.overrides.page)) if (v !== null) ov.page[k] = v;
    if (s.overrides.density) ov.density = s.overrides.density;
  }
  const n = normalizeOverrides(ov).clean;
  if (Object.keys(n).length) out.overrides = n;
  return out;
}
function loadSettings(storage) {
  try {
    const st = storage || localStorage;
    return normalizeSettings(JSON.parse(st.getItem(SETTINGS_KEY) || "null"));
  } catch (e) {
    return defaultSettings();
  }
}
function saveSettings(settings, storage) {
  try {
    (storage || localStorage).setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(settings)));
    return true;
  } catch (e) {
    return false;
  }
}

// src/gfx.js
var norm = (s) => s.toLowerCase().replace(/[\s_\-]/g, "");
var BODY_FALLBACK = ["DejaVu Sans"];
var MONO_FALLBACK = ["DejaVu Sans Mono"];
var USER_FAMILIES = /* @__PURE__ */ new Map();
function addFontFamily(family, files) {
  USER_FAMILIES.set(norm(family), { family, files });
}
var FontBook = class {
  constructor() {
    loadBuiltinFonts();
    this.reg = /* @__PURE__ */ new Map();
    this.used = {};
  }
  _user(cand) {
    const u = USER_FAMILIES.get(norm(cand));
    if (!u) return null;
    const rn = "smgen-user-" + norm(cand);
    if (!hasFont(rn + "-r")) {
      const f = u.files, mk = (k, b3) => {
        registerFont(rn + "-" + k, b3);
        return rn + "-" + k;
      };
      const r = mk("r", f.regular), b = f.bold ? mk("b", f.bold) : r, i = f.italic ? mk("i", f.italic) : r, bi = f.boldItalic ? mk("bi", f.boldItalic) : f.bold ? b : i;
      registerFontFamily(r, { normal: r, bold: b, italic: i, boldItalic: bi });
    }
    return rn + "-r";
  }
  family(name, mono = false) {
    const key = name + "|" + mono;
    if (this.reg.has(key)) return this.reg.get(key);
    const cands = [[name, false]].concat((mono ? MONO_FALLBACK : BODY_FALLBACK).map((f) => [f, true]));
    for (const [cand, fb] of cands) {
      let face = this._user(cand);
      if (!face) {
        const n = norm(cand);
        if (n === "dejavusans") face = "smgen-dejavusans-r";
        else if (n === "dejavusansmono") face = "smgen-dejavusansmono-r";
      }
      if (face) {
        this.used[face] = { family: cand };
        const res2 = [face, cand, fb && cand !== name];
        this.reg.set(key, res2);
        return res2;
      }
    }
    const res = ["smgen-dejavusans-r", "DejaVu Sans", true];
    this.reg.set(key, res);
    return res;
  }
};
var lumi = (h) => 0.299 * parseInt(h.slice(1, 3), 16) / 255 + 0.587 * parseInt(h.slice(3, 5), 16) / 255 + 0.114 * parseInt(h.slice(5, 7), 16) / 255;
var Pen = class _Pen {
  constructor(c, x, y, th, stats = null) {
    this.c = c;
    this.x = x;
    this.y = y;
    this.th = th;
    this.stats = stats || { ink: 0 };
  }
  sub(dx, dy) {
    return new _Pen(this.c, this.x + dx, this.y - dy, this.th, this.stats);
  }
  col(v) {
    return typeof v === "string" ? this.th.color(v) : v;
  }
  _saver(fill, area, stroke, sw3) {
    if (fill && this.th.ink_saver && area > 60 && typeof fill === "string" && lumi(this.th.hex(fill)) < 0.72) return [null, stroke || fill, Math.max(sw3, 0.9)];
    return [fill, stroke, sw3];
  }
  _ink(fill, area) {
    if (typeof fill === "string" && fill !== "paper") this.stats.ink += area * (1 - lumi(this.th.hex(fill)));
  }
  rect(x, y, w, h, { fill = null, stroke = null, sw: sw3 = 0.5, r = 0, dash = null, alpha: alpha2 = null } = {}) {
    [fill, stroke, sw3] = this._saver(fill, w * h, stroke, sw3);
    const c = this.c;
    c.saveState();
    if (fill) {
      c.setFillColor(this.col(fill));
      this._ink(fill, w * h);
    }
    if (stroke) {
      c.setStrokeColor(this.col(stroke));
      c.setLineWidth(sw3);
    }
    if (dash) c.setDash(dash);
    if (alpha2 !== null) c.setFillAlpha(alpha2);
    const px = this.x + x, py = this.y - y - h;
    if (r > 0) c.roundRect(px, py, w, h, Math.min(r, w / 2, h / 2), stroke ? 1 : 0, fill ? 1 : 0);
    else c.rect(px, py, w, h, stroke ? 1 : 0, fill ? 1 : 0);
    c.restoreState();
  }
  line(x1, y1, x2, y2, stroke = "ink", sw3 = 0.5, dash = null) {
    const c = this.c;
    c.saveState();
    c.setStrokeColor(this.col(stroke));
    c.setLineWidth(sw3);
    if (dash) c.setDash(dash);
    c.line(this.x + x1, this.y - y1, this.x + x2, this.y - y2);
    c.restoreState();
  }
  ellipse(cx, cy, rx, ry, { fill = null, stroke = null, sw: sw3 = 0.5, alpha: alpha2 = null, dash = null } = {}) {
    [fill, stroke, sw3] = this._saver(fill, Math.PI * rx * ry, stroke, sw3);
    const c = this.c;
    c.saveState();
    if (fill) {
      c.setFillColor(this.col(fill));
      this._ink(fill, Math.PI * rx * ry);
    }
    if (stroke) {
      c.setStrokeColor(this.col(stroke));
      c.setLineWidth(sw3);
    }
    if (alpha2 !== null) c.setFillAlpha(alpha2);
    if (dash) c.setDash(dash);
    c.ellipse(this.x + cx - rx, this.y - cy - ry, this.x + cx + rx, this.y - cy + ry, stroke ? 1 : 0, fill ? 1 : 0);
    c.restoreState();
  }
  poly(pts, { fill = null, stroke = null, sw: sw3 = 0.5, close = true, dash = null } = {}) {
    const c = this.c;
    c.saveState();
    if (fill) c.setFillColor(this.col(fill));
    if (stroke) {
      c.setStrokeColor(this.col(stroke));
      c.setLineWidth(sw3);
    }
    if (dash) c.setDash(dash);
    const p = c.beginPath();
    p.moveTo(this.x + pts[0][0], this.y - pts[0][1]);
    for (const [x, y] of pts.slice(1)) p.lineTo(this.x + x, this.y - y);
    if (close) p.close();
    c.drawPath(p, stroke ? 1 : 0, fill ? 1 : 0);
    c.restoreState();
  }
  arrow(x1, y1, x2, y2, stroke = "ink", sw3 = 0.6, head = 4, dash = null, both = false) {
    this.line(x1, y1, x2, y2, stroke, sw3, dash);
    const ends = [[x1, y1, x2, y2]];
    if (both) ends.push([x2, y2, x1, y1]);
    for (const [ax, ay, bx, by] of ends) {
      const a = Math.atan2(by - ay, bx - ax);
      this.poly([[bx, by], [bx - head * Math.cos(a - 0.4), by - head * Math.sin(a - 0.4)], [bx - head * Math.cos(a + 0.4), by - head * Math.sin(a + 0.4)]], { fill: stroke });
    }
  }
  curve(x1, y1, x2, y2, stroke = "ink", sw3 = 0.8, dash = null) {
    const c = this.c;
    c.saveState();
    c.setStrokeColor(this.col(stroke));
    c.setLineWidth(sw3);
    if (dash) c.setDash(dash);
    const p = c.beginPath();
    p.moveTo(this.x + x1, this.y - y1);
    const mx = (x1 + x2) / 2;
    p.curveTo(this.x + mx, this.y - y1, this.x + mx, this.y - y2, this.x + x2, this.y - y2);
    c.drawPath(p, 1, 0);
    c.restoreState();
  }
  dest(name, x = 0, y = 0) {
    const d = this.stats.dests || (this.stats.dests = /* @__PURE__ */ new Set());
    if (d.has(name)) return;
    d.add(name);
    this.c.bookmarkPage(name, this.x + x, this.y - y + 2);
  }
  link(name, x, y, w, h, dead = null) {
    if (dead && dead.has(name)) return;
    this.c.linkRect(name, [this.x + x, this.y - y - h, this.x + x + w, this.y - y]);
  }
  text(x, y, s, font, size, color = "ink", anchor = "l") {
    if (color === "paper" && this.th.ink_saver) color = "ink";
    const c = this.c;
    c.saveState();
    c.setFillColor(this.col(color));
    c.setFont(font, size);
    const px = this.x + x, py = this.y - y;
    ({ l: c.drawString, c: c.drawCentredString, r: c.drawRightString })[anchor].call(c, px, py, s);
    c.restoreState();
  }
  para(p, x, y) {
    p.drawOn(this.c, this.x + x, this.y - y - p.height);
  }
  wedge(cx, cy, r, a0, a1, { fill = null, stroke = null, sw: sw3 = 0.5 } = {}) {
    [fill, stroke, sw3] = this._saver(fill, Math.PI * r * r * Math.abs(a1 - a0) / 360, stroke, sw3);
    const c = this.c;
    c.saveState();
    if (fill) c.setFillColor(this.col(fill));
    if (stroke) {
      c.setStrokeColor(this.col(stroke));
      c.setLineWidth(sw3);
    }
    const px = this.x + cx, py = this.y - cy;
    c.wedge(px - r, py - r, px + r, py + r, a0, a1 - a0, stroke ? 1 : 0, fill ? 1 : 0);
    c.restoreState();
  }
  hatch(x, y, w, h, idx, color = "ink", fill = "paper") {
    const c = this.c;
    c.saveState();
    c.setFillColor(this.col(fill));
    c.rect(this.x + x, this.y - y - h, w, h, 0, 1);
    const p = c.beginPath();
    p.rect(this.x + x, this.y - y - h, w, h);
    c.clipPath(p, 0, 0);
    c.setStrokeColor(this.col(color));
    c.setLineWidth(0.5);
    const k = (idx % 6 + 6) % 6, step = this.th.ink_saver ? 4.4 : 3, X = this.x + x, Y = this.y - y - h;
    if (k === 0 || k === 4) for (let t = -h; t < w; t += step) c.line(X + t, Y, X + t + h, Y + h);
    if (k === 1 || k === 4) for (let t = 0; t < w + h; t += step) c.line(X + t, Y, X + t - h, Y + h);
    if (k === 3) for (let t = 0; t < h; t += step) c.line(X, Y + t, X + w, Y + t);
    if (k === 5) for (let t = 0; t < w; t += step) c.line(X + t, Y, X + t, Y + h);
    if (k === 2) {
      c.setFillColor(this.col(color));
      for (let yy = 0; yy < h; yy += step) {
        for (let xx = step / 2 * (yy / step % 2); xx < w; xx += step) c.circle(X + xx, Y + yy, 0.45, 0, 1);
      }
    }
    c.restoreState();
  }
};
var Item = class {
  constructor(h, draw = null, w = null, bm = null) {
    this.h = h;
    this.draw = draw || (() => {
    });
    this.w = w;
    this.bm = bm;
  }
};
function vstack(items, gap = 0) {
  items = items.filter((i) => i !== null && i !== void 0 && i.h > 0);
  if (!items.length) return new Item(0);
  const h = sum(items.map((i) => i.h)) + gap * (items.length - 1);
  const bm = (items.find((i) => i.bm) || {}).bm || null;
  const draw = (pen) => {
    let y = 0;
    for (const i of items) {
      i.draw(pen.sub(0, y));
      y += i.h + gap;
    }
  };
  return new Item(h, draw, null, bm);
}
function grid(cells, widths, gap = 0, vgap = 0) {
  const n = widths.length, rows = [];
  for (let i = 0; i < cells.length; i += n) rows.push(cells.slice(i, i + n));
  const rh = rows.map((r) => maxOf(r.filter((c) => c).map((c) => c.h).concat([0])));
  const xs = widths.map((_, i) => sum(widths.slice(0, i)) + gap * i);
  const h = sum(rh) + vgap * Math.max(0, rows.length - 1);
  const draw = (pen) => {
    let y = 0;
    rows.forEach((r, ri) => {
      r.forEach((c, j) => {
        if (c) c.draw(pen.sub(xs[j], y));
      });
      y += rh[ri] + vgap;
    });
  };
  return new Item(h, draw);
}
function resolveCols(spec, w, weights = null, gap = 0, em = 9) {
  const n = spec.length, avail = w - gap * (n - 1), out = new Array(n).fill(null), fr = new Array(n).fill(0);
  spec.forEach((s, i) => {
    if (s === null || s === void 0 || s === "auto") fr[i] = weights ? weights[i] : 1;
    else if (typeof s === "string" && s.trim().endsWith("fr")) fr[i] = parseFloat(s.trim().slice(0, -2) || "1");
    else out[i] = parseLen(s, { pct: avail, em }) || 0;
  });
  const used = sum(out.filter((x) => x !== null)), rem = Math.max(0, avail - used), tot = sum(fr) || 1;
  return out.map((o, i) => o !== null ? o : rem * fr[i] / tot);
}
var ENT = { amp: "&", lt: "<", gt: ">", nbsp: " ", quot: '"', apos: "'" };
var decodeEnt = (s) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : has(ENT, e) ? ENT[e] : m);
var attrs = (s) => {
  const o = {};
  for (const m of s.matchAll(/(\w+)\s*=\s*"([^"]*)"|(\w+)\s*=\s*'([^']*)'/g)) o[(m[1] || m[3]).toLowerCase()] = decodeEnt(m[2] !== void 0 ? m[2] : m[4]);
  return o;
};
function parseMarkup(markup, style) {
  const frags = [];
  const stack = [];
  let st = { base: style.fontName, bold: false, italic: false, face: style.fontName, size: style.fontSize, color: style.textColor, back: null, u: false, strike: false, rise: 0, link: null, fontOverride: null };
  const sty = faceStyle(style.fontName);
  st.bold = sty.bold;
  st.italic = sty.italic;
  const face = (s) => faceFor(s.fontOverride || s.base, s.bold, s.italic);
  const re = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while (m = re.exec(markup)) {
    if (m[5] !== void 0) {
      frags.push({ text: decodeEnt(m[5]), face: face(st), size: st.size, color: st.color, back: st.back, u: st.u, strike: st.strike, rise: st.rise, link: st.link });
      continue;
    }
    const close = m[1] === "/", tag = m[2].toLowerCase(), a = m[3] ? attrs(m[3]) : {};
    if (tag === "br") {
      if (!close) frags.push({ br: true, size: st.size });
      continue;
    }
    if (close) {
      const p = stack.pop();
      if (p) st = p;
      continue;
    }
    if (m[4] === "/") continue;
    stack.push(st);
    st = Object.assign({}, st);
    if (tag === "b" || tag === "strong") st.bold = true;
    else if (tag === "i" || tag === "em") st.italic = true;
    else if (tag === "u") st.u = true;
    else if (tag === "strike" || tag === "s") st.strike = true;
    else if (tag === "super" || tag === "sup") {
      st.rise += st.size * 0.5;
      st.size = st.size - Math.min(2, 0.2 * st.size);
    } else if (tag === "sub") {
      st.rise -= st.size * 0.5;
      st.size = st.size - Math.min(2, 0.2 * st.size);
    } else if (tag === "font") {
      if (a.name) {
        st.fontOverride = a.name;
        const s2 = hasFont(a.name) ? faceStyle(a.name) : { bold: false, italic: false };
        if (!st.bold) st.bold = s2.bold;
        if (!st.italic) st.italic = s2.italic;
      }
      if (a.color) st.color = hexToRgb(a.color);
      if (a.backcolor) st.back = hexToRgb(a.backcolor);
      if (a.size) st.size = parseFloat(a.size);
    } else if (tag === "a") {
      st.link = a.href ? a.href[0] === "#" ? { dest: a.href.slice(1) } : { uri: a.href } : st.link;
      if (a.color) st.color = hexToRgb(a.color);
    }
  }
  return frags;
}
var WSRE = /[ \t\n\r\f\v]+/;
function splitWords(frags) {
  const words = [];
  let cur = null;
  const endWord = () => {
    if (cur) {
      words.push(cur);
      cur = null;
    }
  };
  for (const f of frags) {
    if (f.br) {
      endWord();
      words.push({ br: true, size: f.size });
      continue;
    }
    const parts = f.text.split(WSRE);
    parts.forEach((p, i) => {
      if (i > 0) endWord();
      if (p) {
        if (!cur) cur = { pieces: [] };
        cur.pieces.push({ f, text: p });
      }
    });
  }
  endWord();
  for (const w of words) if (!w.br) w.width = sum(w.pieces.map((p) => stringWidth(p.text, p.f.face, p.f.size)));
  return words;
}
function splitLongWord(w, first, maxW) {
  const chunks = [];
  let cur = { pieces: [], width: 0 }, limit = first;
  for (const p of w.pieces) {
    let buf = "", bufW = 0;
    for (const ch of p.text) {
      const cw = stringWidth(ch, p.f.face, p.f.size);
      if (cur.width + bufW + cw > limit + 1e-9 && (cur.pieces.length || buf)) {
        if (buf) {
          cur.pieces.push({ f: p.f, text: buf });
          cur.width += bufW;
          buf = "";
          bufW = 0;
        }
        chunks.push(cur);
        cur = { pieces: [], width: 0 };
        limit = maxW;
      }
      buf += ch;
      bufW += cw;
    }
    if (buf) {
      cur.pieces.push({ f: p.f, text: buf });
      cur.width += bufW;
    }
  }
  if (cur.pieces.length) chunks.push(cur);
  return chunks;
}
var Paragraph = class {
  constructor(markup, style) {
    this.style = style;
    this.frags = parseMarkup(markup, style);
    this.lines = [];
    this.width = 0;
    this.height = 0;
  }
  wrap(availWidth) {
    const st = this.style;
    this.width = availWidth;
    const widthFor = (ln2) => availWidth - st.leftIndent - (ln2 === 0 ? st.firstLineIndent : 0);
    const words = splitWords(this.frags), lines = [];
    const sw3 = (w) => {
      const lp = w.pieces[w.pieces.length - 1];
      return stringWidth(" ", lp.f.face, lp.f.size);
    };
    let cur = [], curW = 0, spaces = 0, sinceForced = false;
    const endLine = (forced = false) => {
      lines.push({ words: cur, extra: widthFor(lines.length) - curW, forced });
      cur = [];
      curW = 0;
      spaces = 0;
    };
    const queue = words.slice();
    while (queue.length) {
      const w = queue.shift();
      if (w.br) {
        endLine(true);
        continue;
      }
      const maxW = widthFor(lines.length), spc = cur.length ? sw3(cur[cur.length - 1]) : 0;
      const newW = curW + spc + w.width, lim = maxW + 0.05 * (spaces + spc);
      if (newW > lim && w.width > maxW + 1e-9 && st.splitLongWords && !w.split) {
        const chunks = splitLongWord(w, cur.length ? Math.max(0, maxW - curW - spc) : maxW, widthFor(lines.length + (cur.length ? 1 : 0)));
        chunks.forEach((c) => {
          c.split = true;
        });
        queue.unshift(...chunks);
        continue;
      }
      if (cur.length && newW > lim) {
        endLine();
        queue.unshift(w);
        continue;
      }
      cur.push(w);
      curW += spc + w.width;
      spaces += spc;
    }
    if (cur.length) endLine(true);
    while (lines.length && !lines[lines.length - 1].words.length && lines.length > 1) lines.pop();
    if (lines.length === 1 && !lines[0].words.length) lines.length = 0;
    this.lines = lines;
    this.height = lines.length * st.leading;
    return [availWidth, this.height];
  }
  drawOn(c, x, y) {
    const st = this.style, lines = this.lines;
    if (!lines.length) return;
    c.saveState();
    const lineFs = (ln2) => Math.max(st.fontSize, ...ln2.words.flatMap((w) => w.pieces.map((p) => p.f.size)));
    const fs0 = lines[0].words.length ? Math.max(...lines[0].words.flatMap((w) => w.pieces.map((p) => p.f.size))) : st.fontSize;
    let base = y + this.height - fs0;
    lines.forEach((ln2, li) => {
      const off = st.leftIndent + (li === 0 ? st.firstLineIndent : 0), nw = ln2.words.length;
      const last = li === lines.length - 1 || ln2.forced;
      let ws = 0, startX = x + off;
      const justify = st.alignment === "justify" && !last && nw > 1;
      if (justify) ws = ln2.extra / (nw - 1);
      else if (st.alignment === "center") startX += ln2.extra / 2;
      else if (st.alignment === "right") startX += ln2.extra;
      let cx = startX;
      const fsl = lineFs(ln2);
      const runs = [];
      let prevLastPiece = null;
      ln2.words.forEach((w, wi) => {
        if (wi > 0) {
          const spw = stringWidth(" ", prevLastPiece.f.face, prevLastPiece.f.size) + ws;
          const sp = { text: " ", f: prevLastPiece.f, w: spw, space: true };
          const nx = w.pieces[0].f;
          if (prevLastPiece.f.face === nx.face && prevLastPiece.f.size === nx.size && prevLastPiece.f.rise === nx.rise && prevLastPiece.f.back === nx.back && prevLastPiece.f.u === nx.u && prevLastPiece.f.strike === nx.strike && prevLastPiece.f.link === nx.link && prevLastPiece.f.color === nx.color) runs.push(sp);
          else runs.push({ ...sp, f: { ...prevLastPiece.f, back: null, u: false, strike: false, link: null } });
        }
        for (const p of w.pieces) runs.push({ text: p.text, f: p.f, w: stringWidth(p.text, p.f.face, p.f.size) });
        prevLastPiece = w.pieces[w.pieces.length - 1];
      });
      const merged = [];
      for (const r of runs) {
        const m = merged[merged.length - 1];
        if (m && !justify && m.f === r.f) {
          m.text += r.text;
          m.w += r.w;
        } else if (m && !justify && m.f.face === r.f.face && m.f.size === r.f.size && m.f.rise === r.f.rise && m.f.color === r.f.color && m.f.back === r.f.back && m.f.u === r.f.u && m.f.strike === r.f.strike && m.f.link === r.f.link) {
          m.text += r.text;
          m.w += r.w;
        } else merged.push({ ...r });
      }
      let px = startX;
      for (const r of merged) {
        r.x = px;
        px += r.w;
      }
      for (const r of merged) if (r.f.back) {
        c.saveState();
        c.setFillColor(r.f.back);
        c.rect(r.x, base + fs0 - st.leading, r.w, st.leading, 0, 1);
        c.restoreState();
      }
      for (const r of merged) {
        if (r.text.trim() === "" && !r.f.u && !r.f.strike) continue;
        c.saveState();
        c.setFillColor(r.f.color);
        c.drawStringWith(r.x, base + r.f.rise, r.text, r.f.face, r.f.size);
        const lw = Math.max(0.4, r.f.size * 0.05);
        if (r.f.u) {
          c.setStrokeColor(r.f.color);
          c.setLineWidth(lw);
          c.line(r.x, base + r.f.rise - 0.125 * r.f.size, r.x + r.w, base + r.f.rise - 0.125 * r.f.size);
        }
        if (r.f.strike) {
          c.setStrokeColor(r.f.color);
          c.setLineWidth(lw);
          c.line(r.x, base + r.f.rise + 0.25 * r.f.size, r.x + r.w, base + r.f.rise + 0.25 * r.f.size);
        }
        c.restoreState();
      }
      let g = null;
      const flush = () => {
        if (g) {
          const rect = [g.x1, base - 0.25 * g.fs, g.x2, base + 0.85 * g.fs];
          if (g.link.dest) c.linkRect(g.link.dest, rect);
          else c.linkURL(g.link.uri, rect);
          g = null;
        }
      };
      for (const r of merged) {
        if (r.f.link && g && g.link === r.f.link) {
          g.x2 = r.x + r.w;
          g.fs = Math.max(g.fs, r.f.size);
        } else {
          flush();
          if (r.f.link) g = { link: r.f.link, x1: r.x, x2: r.x + r.w, fs: r.f.size };
        }
      }
      flush();
      base -= st.leading;
    });
    c.restoreState();
  }
};
var Para = class {
  constructor(markup, w, style) {
    this.p = new Paragraph(markup, style);
    [this.w, this.h] = this.p.wrap(w);
    this.p.height = this.h;
    this.width = w;
  }
  draw(pen, x, y) {
    pen.para(this.p, x, y);
  }
};
function table(ctx, w, rows, { colspec = null, header = true, zebra = false, aligns = null, hl_col = null, size = null, pad = null, bold_first = false, header_fill = "accent.soft", rowfills = null, weights = null } = {}) {
  const n = rows.length ? Math.max(...rows.map((r) => r.length)) : 1;
  pad = pad === null ? ctx.sp(0.55) : pad;
  if (weights === null) {
    weights = [];
    for (let j = 0; j < n; j++) {
      const m = maxOf(rows.map((r) => {
        const c = j < r.length ? r[j] : "";
        return typeof c === "string" ? c.replace(/<[^>]+>/g, "").length : 12;
      }), 0);
      weights.push(Math.min(Math.max(m, 6), 40));
    }
  }
  const cw = resolveCols(colspec || new Array(n).fill(null), w, weights, 0, ctx.body);
  const cells = [], rh = [];
  rows.forEach((r, ri) => {
    const row = [];
    let hmax = 0;
    for (let j = 0; j < n; j++) {
      const c = j < r.length ? r[j] : "";
      let it;
      if (c instanceof Item) it = c;
      else {
        const al = (aligns || new Array(n).fill("left"))[j], bold = header && ri === 0 || bold_first && j === 0;
        it = ctx.text(c, cw[j] - 2 * pad, { size, bold, align: al, raw: true });
      }
      row.push(it);
      hmax = Math.max(hmax, it.h);
    }
    cells.push(row);
    rh.push(hmax + 2 * pad);
  });
  const H = sum(rh);
  const draw = (pen) => {
    let y = 0;
    cells.forEach((row, ri) => {
      let fill = null;
      if (header && ri === 0) fill = header_fill;
      else if (rowfills && rowfills[ri]) fill = rowfills[ri];
      else if (zebra && ri % 2 === 0) fill = "muted.soft";
      if (fill) pen.rect(0, y, w, rh[ri], { fill });
      let x = 0;
      row.forEach((it, j) => {
        if (hl_col !== null && j === hl_col && !(header && ri === 0)) pen.rect(x, y, cw[j], rh[ri], { fill: "accent.soft" });
        it.draw(pen.sub(x + pad, y + pad));
        x += cw[j];
      });
      y += rh[ri];
      if (ri < cells.length - 1) pen.line(0, y, w, y, "rule", ctx.th.hair);
    });
    pen.rect(0, 0, w, H, { stroke: "rule", sw: ctx.th.hair * 1.5 });
    if (header && cells.length > 1) pen.line(0, rh[0], w, rh[0], "muted", ctx.th.hair * 2);
  };
  return new Item(H, draw);
}

// src/expand.js
var MAX_DEPTH = 8;
var lk = (bid, i) => bid + "" + i;
function interp(v, scope) {
  if (isStr(v)) {
    const keys = Object.keys(scope).map(escapeRe).join("|");
    if (!keys) return v;
    const body = "\\{\\{\\s*(" + keys + ")((?:\\.[\\w\\-]+)*)\\s*\\}\\}";
    const look = (m) => {
      let cur = scope[m[1]];
      for (const part of m[2].split(".").filter((p) => p)) cur = isObj(cur) ? has(cur, part) ? cur[part] : "" : "";
      return cur;
    };
    const fm = new RegExp("^" + body + "$").exec(v.trim());
    if (fm) return look(fm);
    return v.replace(new RegExp(body, "g"), (...a) => pyStr(look(a)));
  }
  if (Array.isArray(v)) return v.map((x) => interp(x, scope));
  if (isObj(v)) {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = interp(x, scope);
    return o;
  }
  return v;
}
function num2(x) {
  if (x === null || x === void 0 || x === "") return x === "" ? x : x;
  const f = Number(x);
  return Number.isNaN(f) || typeof x === "object" ? x : typeof x === "string" && x.trim() === "" ? x : f;
}
function expandBlocks(blocks, project, depth = 0, prefix = "") {
  if (depth > MAX_DEPTH) throw new SmgenError("macro depth exceeds " + MAX_DEPTH, EXIT.LINT, "E_MACRO_DEPTH");
  const out = [];
  const comps = (project.doc.defs || {}).components || {};
  for (const b of blocks) {
    if (!isObj(b)) {
      out.push(b);
      continue;
    }
    const t = b.type;
    if (t === "use") {
      const comp = comps[b.ref] || project.partials[b.ref];
      if (!comp) throw new SmgenError("use: unknown component '" + b.ref + "'", EXIT.LINT, "E_USE_UNKNOWN");
      const params = Object.assign({}, isObj(comp.params) ? comp.params : {}, b.params || {});
      let tpl2 = has(comp, "template") ? comp.template : comp.blocks;
      tpl2 = Array.isArray(tpl2) ? tpl2 : [tpl2];
      const res = expandBlocks(interp(deepcopy(tpl2), { p: params }), project, depth + 1, (b.id || "use") + ".");
      res.forEach((r, i) => {
        if (b.layout && isObj(r)) r.layout = Object.assign({}, b.layout, r.layout || {});
        if (isObj(r) && !r.id) r.id = (b.id || "use") + "." + (i + 1);
      });
      out.push(...res);
    } else if (t === "repeat") {
      let rows = project.dataset(b.over);
      const v = b.as || "row";
      if (isObj(rows)) rows = has(rows, "rows") ? rows.rows : Object.values(rows);
      if (b.filter !== void 0 && b.filter !== null) rows = rows.filter((r) => exprEval(b.filter, { [v]: r, row: r }));
      if (b.sort) {
        let k = b.sort;
        const desc = k.startsWith("-");
        k = k.replace(/^-+/, "");
        const key = (r) => {
          const n = has(r, k) ? num2(r[k]) : null;
          return [n === null || n === void 0 ? "0none" : typeof n === "number" ? "1float" : "2str", n === null || n === void 0 ? 0 : n];
        };
        rows = sortedBy(rows, key, desc);
      }
      if (b.limit) rows = rows.slice(0, parseInt(b.limit, 10));
      const tpl2 = b.template, bid = b.id || "rep";
      if (b.into) {
        const blk = deepcopy(tpl2), itemT = blk[b.into][0];
        blk[b.into] = rows.map((r, i) => interp(deepcopy(itemT), { [v]: r, index: i + 1 }));
        if (!has(blk, "id")) blk.id = bid;
        if (b.layout) blk.layout = Object.assign({}, b.layout, blk.layout || {});
        out.push(...expandBlocks([blk], project, depth + 1));
      } else {
        rows.forEach((r, i) => {
          const blk = interp(deepcopy(tpl2), { [v]: r, index: i + 1 });
          blk.id = bid + "." + (i + 1);
          if (b.layout) blk.layout = Object.assign({}, b.layout, blk.layout || {});
          out.push(...expandBlocks([blk], project, depth + 1));
        });
      }
    } else {
      const nb = Object.assign({}, b);
      if (Array.isArray(b.children)) nb.children = expandBlocks(b.children, project, depth, prefix);
      out.push(nb);
    }
  }
  return out;
}
function pruneWhen(blocks, data) {
  const out = [];
  for (let b of blocks) {
    if (has(b, "when") && !exprEval(b.when, data)) continue;
    if (Array.isArray(b.children)) {
      b = Object.assign({}, b);
      b.children = pruneWhen(b.children, data);
    }
    out.push(b);
  }
  return out;
}
function flattenSections(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.type !== "section") {
      out.push(b);
      continue;
    }
    const lay = Object.assign({}, b.layout || {});
    const pick = {};
    for (const k of ["span", "region", "priority"]) if (has(lay, k)) pick[k] = lay[k];
    const h = { type: "heading", id: (b.id || "sec") + ".h", text: b.title || "", level: has(b, "level") ? b.level : 2, layout: Object.assign({}, pick, { keep: "with-next" }) };
    if (b.eyebrow) h.eyebrow = b.eyebrow;
    out.push(h);
    for (let k of flattenSections(b.children || [])) {
      k = Object.assign({}, k);
      k.layout = Object.assign({}, pick, k.layout || {});
      out.push(k);
    }
  }
  return out;
}
function walkFlat(blocks) {
  const out = [];
  const rec = (bs) => {
    for (const b of bs) {
      out.push(b);
      if (Array.isArray(b.children)) rec(b.children);
    }
  };
  rec(blocks);
  return out;
}
function matchingOrder(b, seed = 0) {
  const n = (b.pairs || []).length, order = [...Array(n).keys()];
  if ((has(b, "shuffle") ? b.shuffle : true) && n > 1) {
    const rnd = new PyRandom(parseInt(sha256(b.id + ":" + seed).slice(0, 12), 16));
    for (let k = 0; k < 5; k++) {
      rnd.shuffle(order);
      if (order.some((v, i) => v !== i)) break;
    }
  }
  return order;
}
function collectAnswers(blocks, seed = 0) {
  const labels = /* @__PURE__ */ new Map(), entries = [];
  let q = 0, p = 0, c = 0, f = 0, mcount = 0;
  for (const b of walkFlat(blocks)) {
    const t = b.type, bid = b.id;
    if (t === "qa") {
      (b.items || []).forEach((it, i) => {
        q++;
        labels.set(lk(bid, i), "Q" + q);
        if (it.a !== void 0 && it.a !== null) entries.push({ label: "Q" + q, text: it.a, block: bid });
      });
    } else if (t === "practice") {
      (b.problems || []).forEach((pr, i) => {
        p++;
        labels.set(lk(bid, i), "P" + p);
        if (pr.solution !== void 0 && pr.solution !== null) entries.push({ label: "P" + p, text: pr.solution, block: bid });
        (pr.parts || []).forEach((pt, j) => {
          const lab = "P" + p + "(" + (pt.label || String.fromCharCode(97 + j)) + ")";
          if (pt.solution !== void 0 && pt.solution !== null) entries.push({ label: lab, text: pt.solution, block: bid });
        });
      });
    } else if (t === "cloze") {
      c++;
      labels.set(lk(bid, "cloze"), "C" + c);
      const txt = Array.isArray(b.text) ? inlineToMd(b.text) : b.text || "";
      const ans = [...txt.matchAll(/\{\{c(\d+)::(.+?)\}\}/g)].map((m) => [m[1], m[2]]);
      if (ans.length) entries.push({ label: "C" + c, text: ans.map(([a, x]) => "**" + a + "** " + x).join("  ·  "), block: bid });
    } else if (t === "matching") {
      mcount++;
      const order = matchingOrder(b, seed);
      labels.set(lk(bid, "matching"), "M" + mcount);
      entries.push({ label: "M" + mcount, text: order.map((_, i) => i + 1 + "→" + String.fromCharCode(97 + order.indexOf(i))).join("  ·  "), block: bid });
    } else if (t === "flashcards") {
      (b.cards || []).forEach((cd, i) => {
        f++;
        labels.set(lk(bid, i), "F" + f);
        entries.push({ label: "F" + f, text: cd.back, block: bid });
      });
    }
  }
  return [labels, entries];
}

// src/image.js
function loadImage(u82) {
  if (u82[0] === 255 && u82[1] === 216) return loadJpeg(u82);
  if (u82[0] === 137 && u82[1] === 80 && u82[2] === 78 && u82[3] === 71) return loadPng(u82);
  throw new Error("not a PNG or JPEG image");
}
function loadJpeg(u) {
  let p = 2;
  while (p + 9 < u.length) {
    if (u[p] !== 255) {
      p++;
      continue;
    }
    const m = u[p + 1];
    if (m === 216 || m >= 208 && m <= 215 || m === 1 || m === 255) {
      p += m === 255 ? 1 : 2;
      continue;
    }
    const len = u[p + 2] << 8 | u[p + 3];
    if (m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204) {
      const height = u[p + 5] << 8 | u[p + 6], width = u[p + 7] << 8 | u[p + 8], comps = u[p + 9];
      return { jpeg: true, width, height, comps, data: u, getSize() {
        return [width, height];
      } };
    }
    p += 2 + len;
  }
  throw new Error("corrupt JPEG");
}
function loadPng(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let p = 8, w = 0, h = 0, depth = 8, ct = 0, il = 0, plte = null, trns = null;
  const idat = [];
  while (p + 8 <= u.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]), d = u.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      w = dv.getUint32(p + 8);
      h = dv.getUint32(p + 12);
      depth = u[p + 16];
      ct = u[p + 17];
      il = u[p + 20];
    } else if (type === "PLTE") plte = d;
    else if (type === "tRNS") trns = d;
    else if (type === "IDAT") idat.push(d);
    else if (type === "IEND") break;
    p += 12 + len;
  }
  if (!w || !h || !idat.length) throw new Error("corrupt PNG");
  let total = 0;
  for (const c of idat) total += c.length;
  const z = new Uint8Array(total);
  let q = 0;
  for (const c of idat) {
    z.set(c, q);
    q += c.length;
  }
  const raw = unzlibSync(z);
  const chan = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  if (!chan) throw new Error("bad PNG colour type");
  const bpp = Math.max(1, chan * depth >> 3);
  const px = new Uint8Array(w * h * chan);
  const pass = (data2, off, pw, ph, place) => {
    const stride = pw * chan * depth + 7 >> 3;
    let prev = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      const ft = data2[off++], row = data2.slice(off, off + stride);
      off += stride;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        let v = row[i];
        if (ft === 1) v += a;
        else if (ft === 2) v += b;
        else if (ft === 3) v += a + b >> 1;
        else if (ft === 4) {
          const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        row[i] = v & 255;
      }
      for (let x = 0; x < pw; x++) for (let k = 0; k < chan; k++) {
        let s;
        if (depth === 8) s = row[x * chan + k];
        else if (depth === 16) s = row[(x * chan + k) * 2];
        else {
          const bit = (x * chan + k) * depth, byte = row[bit >> 3], sh = 8 - depth - (bit & 7);
          s = byte >> sh & (1 << depth) - 1;
          if (ct !== 3) s = Math.round(s * 255 / ((1 << depth) - 1));
        }
        place(x, y, k, s);
      }
      prev = row;
    }
    return off;
  };
  if (!il) pass(raw, 0, w, h, (x, y, k, s) => {
    px[(y * w + x) * chan + k] = s;
  });
  else {
    let off = 0;
    for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) {
      const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
      if (pw <= 0 || ph <= 0) continue;
      off = pass(raw, off, pw, ph, (x, y, k, s) => {
        px[((y0 + y * dy) * w + (x0 + x * dx)) * chan + k] = s;
      });
    }
  }
  let comps, data, alpha2 = null;
  const n = w * h;
  if (ct === 0 || ct === 4) {
    comps = 1;
    data = new Uint8Array(n);
    for (let i = 0; i < n; i++) data[i] = px[i * chan];
    if (ct === 4) {
      alpha2 = new Uint8Array(n);
      for (let i = 0; i < n; i++) alpha2[i] = px[i * chan + 1];
    }
  } else if (ct === 2 || ct === 6) {
    comps = 3;
    data = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      data[i * 3] = px[i * chan];
      data[i * 3 + 1] = px[i * chan + 1];
      data[i * 3 + 2] = px[i * chan + 2];
    }
    if (ct === 6) {
      alpha2 = new Uint8Array(n);
      for (let i = 0; i < n; i++) alpha2[i] = px[i * 4 + 3];
    }
  } else {
    if (!plte) throw new Error("PNG palette missing");
    comps = 3;
    data = new Uint8Array(n * 3);
    if (trns) alpha2 = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const ix = px[i];
      data[i * 3] = plte[ix * 3];
      data[i * 3 + 1] = plte[ix * 3 + 1];
      data[i * 3 + 2] = plte[ix * 3 + 2];
      if (alpha2) alpha2[i] = ix < trns.length ? trns[ix] : 255;
    }
  }
  if (!alpha2 && trns && (ct === 0 || ct === 2) && depth <= 8) {
    alpha2 = new Uint8Array(n).fill(255);
    const key = ct === 0 ? [trns[1]] : [trns[1], trns[3], trns[5]];
    for (let i = 0; i < n; i++) {
      let hit = true;
      for (let k = 0; k < comps; k++) if (data[i * comps + k] !== key[k]) hit = false;
      if (hit) alpha2[i] = 0;
    }
  }
  return { width: w, height: h, comps, data, alpha: alpha2, getSize() {
    return [w, h];
  } };
}

// src/qr.js
var ECC_PER_BLOCK = [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
var NUM_BLOCKS = [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];
var rawModules = (v) => {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2;
    r -= (25 * a - 10) * a - 55;
    if (v >= 7) r -= 36;
  }
  return r;
};
var dataCodewords = (v) => Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[v] * NUM_BLOCKS[v];
function rsMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = z << 1 ^ (z >>> 7) * 285;
    z ^= (y >>> i & 1) * x;
  }
  return z;
}
function rsDiv(deg) {
  const r = new Array(deg).fill(0);
  r[deg - 1] = 1;
  let root = 1;
  for (let i = 0; i < deg; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = rsMul(r[j], root);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    root = rsMul(root, 2);
  }
  return r;
}
function rsRem(data, div) {
  const r = new Array(div.length).fill(0);
  for (const b of data) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => {
      r[i] ^= rsMul(c, f);
    });
  }
  return r;
}
function qrEncode(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let ver = 1;
  for (; ver <= 40; ver++) {
    const cap = dataCodewords(ver) * 8, ccb = ver < 10 ? 8 : 16;
    if (4 + ccb + bytes.length * 8 <= cap) break;
  }
  if (ver > 40) throw new Error("QR data too long");
  const bits2 = [];
  const put = (v, n) => {
    for (let i2 = n - 1; i2 >= 0; i2--) bits2.push(v >>> i2 & 1);
  };
  put(4, 4);
  put(bytes.length, ver < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  const capBits = dataCodewords(ver) * 8;
  put(0, Math.min(4, capBits - bits2.length));
  put(0, (8 - bits2.length % 8) % 8);
  for (let pad = 236; bits2.length < capBits; pad ^= 236 ^ 17) put(pad, 8);
  const data = [];
  for (let i2 = 0; i2 < bits2.length; i2 += 8) {
    let b = 0;
    for (let k2 = 0; k2 < 8; k2++) b = b << 1 | bits2[i2 + k2];
    data.push(b);
  }
  const nb = NUM_BLOCKS[ver], epb = ECC_PER_BLOCK[ver], raw = Math.floor(rawModules(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
  const blocks = [], div = rsDiv(epb);
  let k = 0;
  for (let i2 = 0; i2 < nb; i2++) {
    const dat = data.slice(k, k + shortLen - epb + (i2 < nShort ? 0 : 1));
    k += dat.length;
    const ecc = rsRem(dat, div);
    if (i2 < nShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const all = [];
  for (let i2 = 0; i2 < blocks[0].length; i2++) blocks.forEach((b, j) => {
    if (i2 !== shortLen - epb || j >= nShort) all.push(b[i2]);
  });
  const size = ver * 4 + 17, mod = Array.from({ length: size }, () => new Array(size).fill(false)), fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const setF = (x, y, d) => {
    mod[y][x] = d;
    fn[y][x] = true;
  };
  for (let i2 = 0; i2 < size; i2++) {
    setF(6, i2, i2 % 2 === 0);
    setF(i2, 6, i2 % 2 === 0);
  }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) setF(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  const ap = [];
  if (ver > 1) {
    const n = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 8 + n * 3 + 3) / (n * 2 - 2)) * 2;
    ap.push(6);
    for (let p = size - 7; ap.length < n; p -= step) ap.splice(1, 0, p);
  }
  ap.forEach((ax, i2) => ap.forEach((ay, j) => {
    if (i2 === 0 && j === 0 || i2 === 0 && j === ap.length - 1 || i2 === ap.length - 1 && j === 0) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const drawFormat = (mask) => {
    let d = 1 << 3 | mask, r = d;
    for (let i2 = 0; i2 < 10; i2++) r = r << 1 ^ (r >>> 9) * 1335;
    const bitsF = (d << 10 | r) ^ 21522;
    const g = (i2) => (bitsF >>> i2 & 1) !== 0;
    for (let i2 = 0; i2 <= 5; i2++) setF(8, i2, g(i2));
    setF(8, 7, g(6));
    setF(8, 8, g(7));
    setF(7, 8, g(8));
    for (let i2 = 9; i2 < 15; i2++) setF(14 - i2, 8, g(i2));
    for (let i2 = 0; i2 < 8; i2++) setF(size - 1 - i2, 8, g(i2));
    for (let i2 = 8; i2 < 15; i2++) setF(8, size - 15 + i2, g(i2));
    setF(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let r = ver;
    for (let i2 = 0; i2 < 12; i2++) r = r << 1 ^ (r >>> 11) * 7973;
    const bv = ver << 12 | r;
    for (let i2 = 0; i2 < 18; i2++) {
      const b = (bv >>> i2 & 1) !== 0, a = size - 11 + i2 % 3, c = Math.floor(i2 / 3);
      setF(a, c, b);
      setF(c, a, b);
    }
  }
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = (right + 1 & 2) === 0, y = upward ? size - 1 - vert : vert;
      if (!fn[y][x] && i < all.length * 8) {
        mod[y][x] = (all[i >>> 3] >>> 7 - (i & 7) & 1) !== 0;
        i++;
      }
    }
  }
  const applyMask = (m) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (fn[y][x]) continue;
      const inv = [(x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0, (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, x * y % 2 + x * y % 3 === 0, (x * y % 2 + x * y % 3) % 2 === 0, ((x + y) % 2 + x * y % 3) % 2 === 0][m];
      if (inv) mod[y][x] = !mod[y][x];
    }
  };
  const penalty = () => {
    let res = 0;
    const runs = (line) => {
      let p = 0, run = 1;
      for (let k2 = 1; k2 < line.length; k2++) {
        if (line[k2] === line[k2 - 1]) {
          run++;
          if (run === 5) p += 3;
          else if (run > 5) p++;
        } else run = 1;
      }
      return p;
    };
    for (let y = 0; y < size; y++) res += runs(mod[y]);
    for (let x = 0; x < size; x++) res += runs(mod.map((r) => r[x]));
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
      const c = mod[y][x];
      if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) res += 3;
    }
    const pat = (line) => {
      let p = 0;
      const s = line.map((b) => b ? "1" : "0").join("");
      for (const m of s.matchAll(/(?=(10111010000|00001011101))/g)) {
        void m;
        p += 40;
      }
      return p;
    };
    for (let y = 0; y < size; y++) res += pat(mod[y]);
    for (let x = 0; x < size; x++) res += pat(mod.map((r) => r[x]));
    let dark = 0;
    for (const r of mod) for (const b of r) if (b) dark++;
    res += (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1) * 10;
    return res;
  };
  let best = 0, bp = Infinity;
  for (let m = 0; m < 8; m++) {
    applyMask(m);
    drawFormat(m);
    const p = penalty();
    if (p < bp) {
      bp = p;
      best = m;
    }
    applyMask(m);
  }
  applyMask(best);
  drawFormat(best);
  return { size, get: (x, y) => mod[y][x] };
}

// src/blocks.js
var sw = stringWidth;
var wbKey = (bid, density, scale) => bid + "|" + density + "|" + pyRound(scale, 3);
var Ctx = class extends TextEnv {
  constructor(prep, density = "comfortable", scale = 1) {
    super();
    this.prep = prep;
    this.th = prep.theme;
    this.project = prep.project;
    this.fonts = prep.fonts;
    this.dens = DENSITY[density];
    this.scale = scale;
    this.density = density;
    this.f_body = this.fonts.family(this.th.type.body.family || "DejaVu Sans")[0];
    this.f_mono = this.fonts.family((this.th.type.mono || {}).family || "DejaVu Sans Mono", true)[0];
    this.f_bold = this.f_body.endsWith("-r") ? this.f_body.slice(0, -2) + "-b" : this.f_body;
    if (!hasFont(this.f_bold)) this.f_bold = faceFor(this.f_body, true, false);
    this.minfont = prep.min_font;
    this.labels = prep.labels;
    this.policy = prep.policy;
    this.sources = prep.source_ids;
    this.cloze_show = ["inline", "margin"].includes(prep.policy);
    this.numbered = false;
    this.cur_blank = null;
    this.bid = null;
    this.in_block = 0;
    this.build = buildBlock;
  }
  label(bid, i, d) {
    return this.labels.has(lk(bid, i)) ? this.labels.get(lk(bid, i)) : d;
  }
  link(dest2, markup) {
    this.prep.links_wanted.add(dest2);
    if (this.prep.dead_links.has(dest2)) return markup;
    return '<a href="#' + dest2 + '" color="' + this.th.hex("accent") + '">' + markup + "</a>";
  }
  qlink(label, bid) {
    return bid ? this.link(dest(bid), "<b>" + esc(label) + "</b>") : "<b>" + esc(label) + "</b>";
  }
  key_link(label) {
    const k = this.prep.key_id;
    if (k && ["key", "rotate180"].includes(this.policy)) return this.link(dest(k), "<b>" + esc(label) + "</b>");
    return "<b>" + esc(label) + "</b>";
  }
  ref_markup(rid) {
    const lab = "<i>" + esc(this.prep.short_label(rid)) + "</i>";
    return has(this.prep.byid, rid) ? this.link(dest(rid), lab) : lab;
  }
  page_markup(rid) {
    const pg = String(this.prep.page_of.has(rid) ? this.prep.page_of.get(rid) : "?");
    return has(this.prep.byid, rid) ? this.link(dest(rid), pg) : pg;
  }
  eq_markup(rid) {
    const n = this.prep.fnum.get(rid);
    return n ? this.link(dest(rid), "(" + n + ")") : "(?)";
  }
  term_markup(t, th) {
    this.term(t);
    const base = '<font color="' + th.hex("accent") + '"><b>' + t + "</b></font>";
    return this.prep.has_glossary ? this.link(tdest(t), base) : base;
  }
  ref(rid) {
    return this.prep.short_label(rid);
  }
  page(rid) {
    return this.prep.page_of.has(rid) ? this.prep.page_of.get(rid) : "?";
  }
  term(t) {
    this.prep.terms_seen.add(t);
  }
  blank_width() {
    return this.cur_blank;
  }
  size(spec = null, base = null) {
    const b = base || this.th.body_pt;
    let v;
    if (spec === null || spec === void 0) v = b;
    else if (typeof spec === "number") v = b * Math.pow(this.th.scale, spec);
    else if (/^[+-]\d+(\.\d+)?$/.test(String(spec))) v = b * Math.pow(this.th.scale, parseFloat(spec));
    else v = parseLen(spec, { em: b, dflt: b });
    return Math.max(this.minfont, v * this.dens.font * this.scale);
  }
  get body() {
    return this.size();
  }
  sp(n = 1) {
    return this.th.unit_pt * n * this.dens.space * (0.55 + 0.45 * this.scale);
  }
  asc(size, bold = false) {
    return getAscent(bold ? this.f_bold : this.f_body) * size / 1e3;
  }
  m(text) {
    return toMarkup(text, this.th, this, this.f_mono);
  }
  para(text, w, { size = null, bold = false, italic = false, color = "ink", align = "left", raw = false, leading = null, left = 0, first = 0, font = null } = {}) {
    if (color === "paper" && this.th.ink_saver) color = "ink";
    let sz = typeof size === "number" && size > 0 ? size : this.size(size);
    let mk = raw ? text : this.m(text);
    try {
      const fn = bold ? this.f_bold : font || this.f_body, avail = Math.max(w, 8);
      const widest = Math.max(0, ...splitWs(mk.replace(/<[^>]+>|&\w+;/g, "")).map((wd) => sw(wd, fn, sz)));
      if (widest > avail + 0.5 && widest <= (avail + 0.5) * 1.3) {
        const fit2 = sz * ((avail - 0.5) / widest) * 0.99;
        if (fit2 >= Math.max(this.minfont, sz * 0.75)) sz = fit2;
      }
      if (splitWs(mk.replace(/<[^>]+>|&\w+;/g, "")).some((wd) => sw(wd, fn, sz) > avail + 0.5)) this.prep.wb.add(wbKey(this.bid, this.density, this.scale));
    } catch (e) {
    }
    if (bold) mk = "<b>" + mk + "</b>";
    if (italic && !this.th.no_italics) mk = "<i>" + mk + "</i>";
    let al = align === "justify" || align === "right" || align === "center" ? align : "left";
    if (al === "justify" && this.th.no_justify) al = "left";
    const st = { fontName: font || this.f_body, fontSize: sz, leading: sz * (leading || this.th.leading) * this.dens.lead, textColor: this.th.color(color), alignment: al, leftIndent: left, firstLineIndent: first, splitLongWords: 1 };
    return new Para(mk, Math.max(w, 8), st);
  }
  text(text, w, o = {}) {
    const p = this.para(text, w, o);
    return new Item(p.h, (pen) => p.draw(pen, 0, 0), w);
  }
  answer_space(spec, dflt2 = 0) {
    const lg = this.body * 1.9;
    if (spec === null || spec === void 0) return [dflt2, lg];
    const m = /^\s*(\d+)\s*lines?\s*$/.exec(String(spec));
    if (m) return [parseInt(m[1], 10) * lg, lg];
    return [parseLen(spec, { em: this.body, dflt: dflt2 }), lg];
  }
  space_item(spec, w, dflt2 = 0) {
    const [h, lg] = this.answer_space(spec, dflt2);
    if (h <= 0) return null;
    return new Item(h, (pen) => {
      let y = lg;
      while (y <= h + 0.1) {
        pen.line(0, y, w, y, "rule", this.th.hair);
        y += lg;
      }
    }, w);
  }
  get show_answers() {
    return ["inline", "margin"].includes(this.policy);
  }
};
var toneC = (ctx, tone) => ctx.th.tone(tone || "accent");
function boxed(ctx, w, inner, { pad = null, fill = null, stroke = "rule", sw: swd = null, bar = null, bar_idx = 0, dash = null, r = null } = {}) {
  pad = pad === null ? ctx.sp(1) : pad;
  const bw = bar ? ctx.sp(0.45) : 0;
  const it = inner(w - 2 * pad - bw), h = it.h + 2 * pad;
  const draw = (pen) => {
    pen.rect(0, 0, w, h, { fill, stroke, sw: swd || ctx.th.box * 0.7, r: r === null ? ctx.th.radius : r, dash });
    if (bar) {
      if (ctx.th.patterns) pen.hatch(0, 0, bw, h, bar_idx, bar);
      else pen.rect(0, 0, bw, h, { fill: bar });
    }
    it.draw(pen.sub(pad + bw, pad));
  };
  return new Item(h, draw, w);
}
var labelItem = (ctx, w, s, color = "muted", size = -1) => ctx.text(s, w, { size: parseFloat(size), bold: true, color });
function headingSize(ctx, b, w, lvl) {
  const th = ctx.th, ratios = th.type.headings || {}, dflt2 = Math.pow(th.scale, { 1: 3, 2: 2, 3: 1, 4: 0 }[lvl]);
  let sz = b.size ? ctx.size(b.size) : ctx.size(null) * parseFloat(has(ratios, "h" + lvl) ? ratios["h" + lvl] : dflt2);
  const g = ctx.prep.geom, ncols = Math.max(1, pyRound((w + g.gutter) / (g.colw + g.gutter))), boost = parseFloat(has(th.type, "headingSpanBoost") ? th.type.headingSpanBoost : 0.1);
  if (ncols > 1 && !b.size) sz *= 1 + boost * (ncols - 1);
  const words = splitWs(plain(b.text));
  if (!words.length) words.push("");
  const lo = Math.max(ctx.minfont, sz * 0.62);
  while (sz > lo && maxOf(words.map((x) => sw(x, ctx.f_bold, sz))) > w - 1) sz *= 0.95;
  return Math.max(ctx.minfont, sz);
}
function b_heading(ctx, b, w) {
  const lvl = parseInt(has(b, "level") ? b.level : 2, 10), sz = headingSize(ctx, b, w, lvl), txt = b.text;
  let num4 = b.number ? ctx.prep.hnum.get(b.id) : null;
  if (isStr(b.number)) num4 = b.number;
  let mk = ctx.m(txt);
  if (num4) mk = num4 + "&nbsp;&nbsp;" + mk;
  const parts = [];
  if (b.eyebrow) parts.push(ctx.text(String(b.eyebrow).toUpperCase(), w, { size: ctx.body * 0.78, bold: true, color: "muted" }));
  const p = ctx.para(mk, w, { size: parseFloat(sz), bold: true, color: lvl <= 2 ? "accent" : "ink", raw: true, leading: 1.12, font: ctx.f_bold });
  parts.push(new Item(p.h, (pen) => p.draw(pen, 0, 0), w));
  const rule = has(b, "rule") ? b.rule : lvl <= 2, inner = vstack(parts, ctx.sp(0.15)), h = inner.h + (rule ? ctx.sp(0.4) : 0);
  const draw = (pen) => {
    inner.draw(pen);
    if (rule) pen.line(0, inner.h + ctx.sp(0.2), w, inner.h + ctx.sp(0.2), lvl === 1 ? "accent" : "rule", ctx.th.hair * (lvl === 1 ? 3 : 2));
  };
  return new Item(h, draw, w, [lvl, plain(txt)]);
}
function b_paragraph(ctx, b, w) {
  const st = b.style || {}, ind = parseLen(b.indent, { em: ctx.body, dflt: 0 });
  return ctx.text(b.text, w, { size: b.size || st.size || null, leading: b.leading || null, align: b.align || st.align || "left", first: ind });
}
function b_quote(ctx, b, w) {
  const inner = (iw) => {
    const parts = [ctx.text(b.text, iw, { italic: true, color: "ink" })];
    if (b.attribution) parts.push(ctx.text("— " + b.attribution, iw, { size: -1, color: "muted", align: "right" }));
    return vstack(parts, ctx.sp(0.3));
  };
  return boxed(ctx, w, inner, { pad: ctx.sp(0.6), stroke: null, bar: toneC(ctx, b.tone || "muted") });
}
function b_code(ctx, b, w) {
  const sz = ctx.size(-1) * 0.95, cw = sw("0", ctx.f_mono, sz), pad = ctx.sp(0.7), gut = b.lineNumbers ? cw * 3 : 0;
  const maxc = Math.max(8, Math.trunc((w - 2 * pad - gut) / cw)), lines = [];
  for (const ln2 of b.text.replace(/\n+$/, "").split("\n")) {
    const wr = textwrap(ln2.replace(/\t/g, "    "), maxc);
    lines.push(wr.length ? wr : [""]);
  }
  const lead = sz * 1.25, hl = new Set(b.highlightLines || []), nl = sum(lines.map((x) => x.length)), h = nl * lead + 2 * pad;
  const draw = (pen) => {
    pen.rect(0, 0, w, h, { fill: "muted.soft", stroke: "rule", sw: ctx.th.hair, r: ctx.th.radius });
    let y = pad;
    lines.forEach((wl, i) => wl.forEach((s, k) => {
      if (hl.has(i + 1)) pen.rect(pad / 2, y, w - pad, lead, { fill: "mark" });
      if (gut && k === 0) pen.text(pad + gut - cw, y + sz, String(i + 1), ctx.f_mono, sz, "muted", "r");
      pen.text(pad + gut, y + sz, s, ctx.f_mono, sz, "ink");
      y += lead;
    }));
  };
  return new Item(h, draw, w);
}
function b_formula(ctx, b, w) {
  const mk = texToMarkup(b.math, null, ctx), num4 = ctx.prep.fnum.get(b.id), iw = w - (num4 ? ctx.sp(2.5) : 0);
  const p = ctx.para(mk, iw, { size: ctx.size(1), align: "center", raw: true });
  const parts = [new Item(p.h, (pen) => p.draw(pen, 0, 0), iw)];
  if (b.where) parts.push(ctx.text(b.where.map((v) => "<b>" + esc(v.sym) + "</b> = " + ctx.m(v.meaning || "") + (v.unit ? " (" + esc(v.unit) + ")" : "")).join("; "), iw, { size: -1, color: "muted", raw: true, align: "center" }));
  if (b.uses) parts.push(ctx.text("using " + b.uses.map((i) => ctx.eq_markup(i)).join(", "), iw, { size: -1, color: "muted", raw: true, align: "center" }));
  if (b.note) parts.push(ctx.text(b.note, iw, { size: -1, italic: true, color: "muted", align: "center" }));
  const inner = vstack(parts, ctx.sp(0.3));
  const draw = (pen) => {
    inner.draw(pen);
    if (num4) pen.text(w, ctx.asc(ctx.body) + 2, "(" + num4 + ")", ctx.f_body, ctx.body, "accent", "r");
  };
  return new Item(inner.h, draw, w);
}
var CALL = { tip: ["TIP", "✓"], warn: ["WARNING", "⚠"], trap: ["TRAP", "✗"], remember: ["REMEMBER", "★"], exam: ["EXAM", "✎"], definition: ["DEFINITION", "≡"] };
var DASH = { tip: null, warn: [3, 1.5], trap: [1.2, 1.2], remember: null, exam: [5, 1.5], definition: [0.8, 1.6] };
function b_callout(ctx, b, w) {
  const tone = b.tone || "remember", [lab, glyph] = CALL[tone] || CALL.remember, tc = toneC(ctx, tone), title = b.title || lab, ic = b.icon;
  const icon = ic ? { star: "★", check: "✓", warn: "⚠", pencil: "✎", cross: "✗" }[ic] || ic : glyph;
  const inner = (iw) => {
    const parts = [ctx.text(icon + " " + esc(title), iw, { bold: true, color: tc, raw: true })];
    if (b.text) parts.push(ctx.text(b.text, iw));
    return vstack(parts, ctx.sp(0.25));
  };
  return boxed(ctx, w, inner, { fill: tc + ".soft", stroke: tc + ".mid", bar: tc, bar_idx: Object.keys(CALL).indexOf(tone) >= 0 ? Object.keys(CALL).indexOf(tone) : 0, dash: ctx.th.patterns ? DASH[tone] || null : null });
}
var b_caption = (ctx, b, w) => ctx.text(b.text, w, { size: -1, italic: true, color: "muted" });
var b_footnote = (ctx, b, w) => ctx.text(b.text, w, { size: -1.5, color: "muted" });
function b_divider(ctx, b, w) {
  const st = b.style || {}, d = st.dash ? splitWs(st.dash).map(parseFloat) : null;
  return new Item(ctx.sp(0.6), (pen) => pen.line(0, ctx.sp(0.3), w, ctx.sp(0.3), st.stroke || "rule", ctx.th.hair * 1.5, d), w);
}
var b_spacer = (ctx, b, w) => new Item(parseLen(has(b, "height") ? b.height : "4mm", { em: ctx.body, dflt: ctx.sp(1) }), null, w);
var alpha = (n) => n < 27 ? String.fromCharCode(96 + (n - 1) % 26 + 1) : String(n);
var roman = (n) => {
  let o = "";
  for (const [v, s] of [[10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]) while (n >= v) {
    o += s;
    n -= v;
  }
  return o;
};
var circ = (n) => n >= 1 && n <= 20 ? String.fromCharCode(9312 + n - 1) : String(n);
var NUMFMT = { decimal: (n) => n + ".", alpha: (n) => alpha(n) + ".", roman: (n) => roman(n) + ".", circled: circ };
function listRows(ctx, items, w, markerFn, isNum2 = false, depth = 0, indent2 = null, mw = null) {
  const ind = indent2 || ctx.sp(ctx.th.list_indent * 1.1);
  mw = mw || ctx.sp(!isNum2 ? ctx.th.list_indent : ctx.th.list_indent * 1.35);
  let rows = [];
  items.forEach((it, i) => {
    const txt = isObj(it) ? has(it, "text") ? it.text : "" : it, x = depth * ind;
    rows.push([x, markerFn(depth, i), ctx.text(txt, w - x - mw), mw]);
    if (isObj(it) && it.children && depth < 2) rows = rows.concat(listRows(ctx, it.children, w, markerFn, isNum2, depth + 1, ind, mw));
  });
  return rows;
}
function rowsItem(ctx, rows, w, gap, markerColor = "accent") {
  const ys = [];
  let y = 0;
  for (const r of rows) {
    ys.push(y);
    y += r[2].h + gap;
  }
  const h = Math.max(0, y - gap);
  const draw = (pen) => rows.forEach(([x, mk, it, mw], i) => {
    if (mk) pen.text(x, ys[i] + ctx.asc(ctx.body), mk, ctx.f_bold, ctx.body, markerColor);
    it.draw(pen.sub(x + mw, ys[i]));
  });
  return new Item(h, draw, w);
}
function b_bullets(ctx, b, w) {
  const mk = b.marker || "dot";
  const glyph = { dot: ["•", "–", "›"], dash: ["–", "–", "–"], check: ["✓", "✓", "✓"], arrow: ["→", "›", "›"], none: ["", "", ""], icon: new Array(3).fill(b.icon || "★") }[mk];
  return rowsItem(ctx, listRows(ctx, b.items, w, (d) => glyph[Math.min(d, 2)]), w, ctx.sp(ctx.th.list_gap * (b.dense ? 0.5 : 1)));
}
function b_numbered(ctx, b, w) {
  const fmt = NUMFMT[(b.style || {}).kind || "decimal"], start = has(b, "start") ? b.start : 1;
  return rowsItem(ctx, listRows(ctx, b.items, w, (d, i) => d === 0 ? fmt(start + i) : "–", true), w, ctx.sp(ctx.th.list_gap * (b.dense ? 0.5 : 1)));
}
function b_outline(ctx, b, w) {
  const g = ["▸", "–", "·"];
  return rowsItem(ctx, listRows(ctx, b.items, w, (d) => g[Math.min(d, 2)]), w, ctx.sp(ctx.th.list_gap * 0.8));
}
function b_checklist(ctx, b, w) {
  const sz = ctx.body * 0.8, parts = [];
  for (const it of b.items) {
    const [txt, chk] = isObj(it) ? [has(it, "text") ? it.text : "", !!it.checked] : [it, !!b.checked];
    const t = ctx.text(txt, w - sz * 1.9), sp = ctx.space_item(has(b, "answerSpace") ? b.answerSpace : null, w - sz * 1.9), inner = vstack([t, sp], ctx.sp(0.2));
    const draw = (pen) => {
      pen.rect(0, ctx.asc(ctx.body) - sz * 0.85, sz, sz, { stroke: "ink", sw: ctx.th.hair * 2, r: 0.6 });
      if (chk) {
        const y0 = ctx.asc(ctx.body) - sz * 0.85;
        pen.line(sz * 0.2, y0 + sz * 0.5, sz * 0.42, y0 + sz * 0.78, "ok", 1);
        pen.line(sz * 0.42, y0 + sz * 0.78, sz * 0.85, y0 + sz * 0.15, "ok", 1);
      }
      inner.draw(pen.sub(sz * 1.9, 0));
    };
    parts.push(new Item(inner.h, draw, w));
  }
  return vstack(parts, ctx.sp(ctx.th.list_gap * 0.9));
}
function b_steps(ctx, b, w) {
  const items = b.items, n = items.length, r = ctx.body * 0.75;
  const parts = (it) => isObj(it) ? [it.title, it.text] : [null, it];
  if ((b.orient || "v") === "h") {
    const cw = (w - ctx.sp(0.6) * (n - 1)) / n, cells = [];
    items.forEach((it) => {
      const [t, x] = parts(it);
      cells.push(vstack([t ? ctx.text(t, cw, { bold: true }) : null, x ? ctx.text(x, cw, { size: -0.5 }) : null], ctx.sp(0.2)));
    });
    const hh = maxOf(cells.map((c) => c.h)) + r * 2 + ctx.sp(0.5);
    const draw2 = (pen) => cells.forEach((c, i) => {
      const x0 = i * (cw + ctx.sp(0.6));
      pen.ellipse(x0 + r, r, r, r, { fill: "accent" });
      pen.text(x0 + r, r + ctx.body * 0.33, String(i + 1), ctx.f_bold, ctx.body * 0.9, "paper", "c");
      if ((has(b, "arrows") ? b.arrows : true) && i < n - 1) pen.arrow(x0 + 2 * r + 2, r, x0 + cw + ctx.sp(0.6) - 1, r, "muted", 0.7, 3);
      c.draw(pen.sub(x0, 2 * r + ctx.sp(0.5)));
    });
    return new Item(hh, draw2, w);
  }
  const rows = items.map((it) => {
    const [t, x] = parts(it);
    return vstack([t ? ctx.text(t, w - 2 * r - ctx.sp(0.6), { bold: true }) : null, x ? ctx.text(x, w - 2 * r - ctx.sp(0.6)) : null], ctx.sp(0.1));
  });
  const gap = ctx.sp(0.6), ys = [];
  let y = 0;
  for (const rr of rows) {
    ys.push(y);
    y += Math.max(rr.h, 2 * r) + gap;
  }
  const draw = (pen) => rows.forEach((rr, i) => {
    const yy = ys[i];
    pen.ellipse(r, yy + r, r, r, { fill: "accent" });
    pen.text(r, yy + r + ctx.body * 0.33, String(i + 1), ctx.f_bold, ctx.body * 0.9, "paper", "c");
    if ((has(b, "arrows") ? b.arrows : true) && i < rows.length - 1) pen.line(r, yy + 2 * r, r, ys[i + 1], "accent.mid", 1);
    rr.draw(pen.sub(2 * r + ctx.sp(0.6), yy));
  });
  return new Item(Math.max(0, y - gap), draw, w);
}
function b_terms(ctx, b, w) {
  const lay = (b.layout || {}).mode || "stacked";
  const extra = (it) => {
    let s = "";
    if (it.unit) s += ' <font color="' + ctx.th.hex("muted") + '">[' + esc(it.unit) + "]</font>";
    if (it.example) s += '<br/><font color="' + ctx.th.hex("muted") + '"><i>e.g. ' + ctx.m(it.example) + "</i></font>";
    return s;
  };
  if (lay === "two-col") return table(ctx, w, b.items.map((it) => [ctx.m(it.term), ctx.m(it.def) + extra(it)]), { colspec: ["32%", "68%"], header: false, bold_first: true });
  const parts = [];
  for (const it of b.items) {
    if (lay === "inline") parts.push(ctx.text("<b>" + ctx.m(it.term) + "</b> — " + ctx.m(it.def) + extra(it), w, { raw: true }));
    else {
      const inner = vstack([ctx.text(it.term, w, { bold: true, color: "accent" }), ctx.text(ctx.m(it.def) + extra(it), w - ctx.sp(1), { raw: true })], ctx.sp(0.05));
      parts.push(new Item(inner.h, (pen) => inner.draw(pen), w));
    }
  }
  return vstack(parts, ctx.sp(ctx.th.list_gap));
}
function b_kv(ctx, b, w) {
  const cols = b.cols || 1, items = b.items, rows = [];
  for (let i = 0; i < items.length; i += cols) {
    const r = [];
    for (const it of items.slice(i, i + cols)) r.push('<font color="' + ctx.th.hex("muted") + '"><b>' + ctx.m(it.k) + "</b></font>", ctx.m(it.v));
    rows.push(r);
  }
  return table(ctx, w, rows, { header: false, zebra: true });
}
function b_objectives(ctx, b, w) {
  return boxed(ctx, w, (iw) => {
    const parts = [labelItem(ctx, iw, "OBJECTIVES", "accent")];
    for (const it of b.items) {
      const txt = isStr(it) ? it : it.text, bloom = isObj(it) ? it.bloom : null;
      parts.push(ctx.text("☐&nbsp;&nbsp;" + ctx.m(txt) + (bloom ? ' <font color="' + ctx.th.hex("muted") + '"><b>[' + esc(bloom) + "]</b></font>" : ""), iw, { raw: true }));
    }
    return vstack(parts, ctx.sp(ctx.th.list_gap * 0.8));
  }, { fill: "accent.soft", stroke: "accent.mid" });
}
function b_summaryBox(ctx, b, w) {
  const inner = (iw) => {
    const parts = [labelItem(ctx, iw, (b.title || "MUST KNOW").toUpperCase(), "accent")];
    if (b.text) parts.push(ctx.text(b.text, iw));
    const items = (b.items || []).slice(0, b.maxItems || 99);
    if (items.length) parts.push(rowsItem(ctx, listRows(ctx, items, iw, () => "▸"), iw, ctx.sp(ctx.th.list_gap * 0.8)));
    return vstack(parts, ctx.sp(0.5));
  };
  return boxed(ctx, w, inner, { fill: "paper", stroke: "accent", sw: ctx.th.box * 1.4 });
}
function b_flashcards(ctx, b, w) {
  const cards = b.cards, reveal = b.reveal || (ctx.show_answers ? "both" : "front"), cols = b.cols || Math.max(1, Math.min(4, Math.trunc(w / (32 * MM)))), gap = ctx.sp(0.5), cw = (w - gap * (cols - 1)) / cols, its = [];
  cards.forEach((c, i) => {
    const lab = ctx.label(b.id, i, "F" + (i + 1));
    const inner = (iw) => {
      const parts = [ctx.text('<font color="' + ctx.th.hex("muted") + '">' + lab + "</font>  " + ctx.m(c.front), iw, { bold: true, raw: true })];
      if (c.hint) parts.push(ctx.text(c.hint, iw, { size: -1, italic: true, color: "muted" }));
      if (reveal === "both" || reveal === "split") parts.push(ctx.text(c.back, iw, { color: "accent" }));
      return vstack(parts, ctx.sp(0.35));
    };
    its.push(boxed(ctx, cw, inner, { dash: reveal === "split" ? [2, 2] : null }));
  });
  const rows = [];
  for (let i = 0; i < its.length; i += cols) rows.push(its.slice(i, i + cols));
  const rh = rows.map((r) => maxOf(r.map((x) => x.h))), h = sum(rh) + gap * (rows.length - 1);
  const draw = (pen) => {
    let y = 0;
    rows.forEach((r, ri) => {
      r.forEach((it, j) => it.draw(pen.sub(j * (cw + gap), y)));
      y += rh[ri] + gap;
    });
  };
  return new Item(h, draw, w);
}
var indent = (it, dx) => new Item(it.h, (pen) => it.draw(pen.sub(dx, 0)), it.w);
function b_qa(ctx, b, w) {
  const parts = [];
  b.items.forEach((it, i) => {
    const lab = ctx.label(b.id, i, "Q" + (i + 1));
    let mk = ctx.key_link(lab) + "  " + ctx.m(it.q);
    if (it.marks) mk += ' <font color="' + ctx.th.hex("muted") + '">[' + it.marks + "]</font>";
    const seg = [ctx.text(mk, w, { raw: true })];
    if (it.a !== void 0 && it.a !== null && ctx.show_answers) {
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
function b_cloze(ctx, b, w) {
  ctx.cur_blank = null;
  if (b.blankWidth) ctx.cur_blank = Math.max(4, parseLen(b.blankWidth, { em: ctx.body, dflt: 40 }) / (ctx.body * 0.5));
  ctx.numbered = !!b.numbered;
  const body = ctx.text(b.text, w);
  ctx.cur_blank = null;
  ctx.numbered = false;
  const parts = [body];
  if (b.wordBank && !ctx.show_answers) {
    const ans = [...(Array.isArray(b.text) ? inlineToMd(b.text) : b.text).matchAll(/\{\{c\d+::(.+?)\}\}/g)].map((m) => m[1]);
    new PyRandom(ctx.prep.seed).shuffle(ans);
    parts.push(boxed(ctx, w, (iw) => ctx.text("<b>Word bank:</b>  " + ans.map((a) => esc(plain(a))).join("  ·  "), iw, { size: -0.5, raw: true }), { fill: "muted.soft", stroke: null, pad: ctx.sp(0.5) }));
  }
  const sp = ctx.space_item(has(b, "answerSpace") ? b.answerSpace : null, w);
  if (sp) parts.push(sp);
  return vstack(parts, ctx.sp(0.4));
}
var marksTag = (ctx, m) => ' <font color="' + ctx.th.hex("muted") + '">[' + m + "]</font>";
function b_practice(ctx, b, w) {
  const parts = [];
  b.problems.forEach((pr, i) => {
    const lab = ctx.label(b.id, i, "P" + (i + 1)), mk = ctx.key_link(lab) + "  " + ctx.m(pr.stem) + (pr.marks ? marksTag(ctx, pr.marks) : "");
    const seg = [ctx.text(mk, w, { raw: true })];
    (pr.parts || []).forEach((pt, j) => {
      const l2 = pt.label || String.fromCharCode(97 + j), m2 = "(" + l2 + ") " + ctx.m(pt.text) + (pt.marks ? marksTag(ctx, pt.marks) : "");
      seg.push(indent(ctx.text(m2, w - ctx.sp(1.5), { raw: true }), ctx.sp(1.5)));
      if (pt.solution !== void 0 && pt.solution !== null && (ctx.show_answers || b.showSolution)) seg.push(indent(ctx.text("<b>Sol:</b> " + ctx.m(pt.solution), w - ctx.sp(3), { raw: true, color: "accent", size: -0.5 }), ctx.sp(3)));
    });
    if (pr.solution !== void 0 && pr.solution !== null && (ctx.show_answers || b.showSolution)) {
      seg.push(indent(ctx.text("<b>Solution:</b> " + ctx.m(pr.solution), w - ctx.sp(1.5), { raw: true, color: "accent" }), ctx.sp(1.5)));
      if (pr.rubric) seg.push(indent(ctx.text("Rubric: " + ctx.m(pr.rubric), w - ctx.sp(1.5), { raw: true, color: "muted", size: -1 }), ctx.sp(1.5)));
    } else if (ctx.policy === "hidden") {
      const sp = ctx.space_item(Math.max(1, pr.marks || 2) + " lines", w);
      if (sp) seg.push(sp);
    }
    parts.push(vstack(seg, ctx.sp(0.35)));
  });
  return vstack(parts, ctx.sp(ctx.th.list_gap * 1.4));
}
function b_workedExample(ctx, b, w) {
  const inner = (iw) => {
    const parts = [labelItem(ctx, iw, (b.title || "WORKED EXAMPLE").toUpperCase(), "accent")];
    if (b.given) parts.push(ctx.text("<b>Given:</b> " + ctx.m(b.given), iw, { raw: true }));
    if (b.find) parts.push(ctx.text("<b>Find:</b> " + ctx.m(b.find), iw, { raw: true }));
    const rows = [["#", "Do", "Why"]];
    b.steps.forEach((s, i) => rows.push([String(i + 1), ctx.m(s.do) + (s.math ? "<br/>" + texToMarkup(s.math, null, ctx) : ""), "<i>" + ctx.m(s.why || "") + "</i>"]));
    parts.push(table(ctx, iw, rows, { colspec: ["7mm", "50%", "auto"], size: -0.5, header_fill: "paper" }));
    if (b.check) parts.push(ctx.text("<b>Check:</b> " + ctx.m(b.check), iw, { raw: true, color: "ok" }));
    return vstack(parts, ctx.sp(0.35));
  };
  return boxed(ctx, w, inner, { fill: "paper", stroke: "accent.mid" });
}
function glyphCell(ctx, v, mode) {
  if (mode !== "text") {
    if (v === "check") return '<font color="' + ctx.th.hex("ok") + '"><b>✓</b></font>';
    if (v === "cross") return '<font color="' + ctx.th.hex("danger") + '"><b>✗</b></font>';
  }
  return ctx.m(v);
}
function b_comparison(ctx, b, w) {
  const cols = b.cols, mode = b.marks || "check";
  let hl = b.highlight;
  if (isStr(hl)) hl = cols.includes(hl) ? cols.indexOf(hl) + 1 : null;
  else if (typeof hl === "number") hl += 1;
  else hl = null;
  const rows = [[""].concat(cols.map((c) => ctx.m(c)))], fills = {};
  for (const r of b.rows) {
    const vals = r.values.concat(new Array(Math.max(0, cols.length - r.values.length)).fill(""));
    rows.push([ctx.m(r.feature)].concat(vals.slice(0, cols.length).map((v) => glyphCell(ctx, v, mode))));
  }
  if (b.verdict) {
    rows.push(["<b>Verdict</b>"].concat(b.verdict.map((v) => "<b>" + ctx.m(v) + "</b>")));
    fills[rows.length - 1] = "accent.soft";
  }
  return table(ctx, w, rows, { colspec: ["30%"].concat(cols.map(() => null)), aligns: ["left"].concat(cols.map(() => "center")), hl_col: hl, bold_first: true, rowfills: fills, weights: [10].concat(cols.map(() => 8)) });
}
function b_cheatTable(ctx, b, w) {
  const cols = b.columns, rows = [cols.map((c) => ctx.m(has(c, "label") ? c.label : c.key))];
  if (b.units) {
    const u = b.units;
    rows.push(cols.map((c, i) => '<font color="' + ctx.th.hex("muted") + '"><i>' + esc(pyStr(isObj(u) ? has(u, c.key) ? u[c.key] : "" : i < u.length ? u[i] : "")) + "</i></font>"));
  }
  for (const r of b.rows) {
    const vals = isObj(r) ? cols.map((c) => has(r, c.key) ? r[c.key] : "") : r.concat(new Array(Math.max(0, cols.length - r.length)).fill(""));
    rows.push(vals.slice(0, cols.length).map((v, i) => cols[i].role === "key" ? "<b>" + ctx.m(pyStr(v)) + "</b>" : ctx.m(pyStr(v))));
  }
  return table(ctx, w, rows, { colspec: cols.map((c) => has(c, "width") ? c.width : null), aligns: cols.map((c) => c.align || "left"), zebra: has(b, "zebra") ? b.zebra : true, size: -0.5 });
}
function b_formulaCard(ctx, b, w) {
  const inner = (iw) => {
    const parts = [];
    if (b.title) parts.push(labelItem(ctx, iw, b.title.toUpperCase(), "accent"));
    const num4 = ctx.prep.fnum.get(b.id), p = ctx.para(texToMarkup(b.math, null, ctx), iw - (num4 ? ctx.sp(2.5) : 0), { size: ctx.size(1), align: "center", raw: true });
    parts.push(new Item(p.h, (pen) => {
      p.draw(pen, 0, 0);
      if (num4) pen.text(iw, ctx.asc(ctx.body) + 2, "(" + num4 + ")", ctx.f_body, ctx.body, "accent", "r");
    }, iw));
    if (b.vars) parts.push(table(ctx, iw, b.vars.map((v) => ["<b>" + esc(v.sym) + "</b>", ctx.m(v.meaning || ""), esc(v.unit || "")]), { colspec: ["14%", "auto", "22%"], header: false, size: -0.5, zebra: true }));
    if (b.useWhen) parts.push(ctx.text("<b>Use when:</b> " + ctx.m(b.useWhen), iw, { raw: true, size: -0.5 }));
    if (b.pitfall) parts.push(ctx.text("<b>⚠ Pitfall:</b> " + ctx.m(b.pitfall), iw, { raw: true, size: -0.5, color: "danger" }));
    if (b.example) parts.push(ctx.text("<i>e.g. " + ctx.m(b.example) + "</i>", iw, { raw: true, size: -0.5, color: "muted" }));
    return vstack(parts, ctx.sp(0.35));
  };
  return boxed(ctx, w, inner, { fill: "paper", stroke: "accent.mid" });
}
function b_mnemonic(ctx, b, w) {
  const Ls = b.letters, n = Ls.length, cols = Math.max(1, Math.min(n, Math.trunc(w / (20 * MM)))), gap = ctx.sp(0.4), cw = (w - gap * (cols - 1)) / cols, cells = [];
  for (const l of Ls) {
    const big = ctx.size(2), ex = ctx.text(l.expands || "", cw - 2, { size: -0.5, align: "center" }), h = big * 1.15 + ex.h + ctx.sp(0.5);
    cells.push(new Item(h, (pen) => {
      pen.rect(0, 0, cw, h, { fill: "accent.soft", stroke: "accent.mid", sw: ctx.th.hair, r: ctx.th.radius });
      pen.text(cw / 2, big * 0.95 + ctx.sp(0.2), fallback(l.char), ctx.f_bold, big, "accent", "c");
      ex.draw(pen.sub(1, big * 1.15 + ctx.sp(0.3)));
    }, cw));
  }
  const parts = [];
  if (b.title) parts.push(labelItem(ctx, w, b.title.toUpperCase(), "accent"));
  parts.push(grid(cells, new Array(cols).fill(cw), gap, gap));
  if (b.phrase) parts.push(ctx.text(b.phrase, w, { italic: true, align: "center" }));
  return vstack(parts, ctx.sp(0.4));
}
function b_tileGrid(ctx, b, w) {
  const cols = b.cols || 6, asp = b.aspect || 1, gap = ctx.sp(0.25), cw = (w - gap * (cols - 1)) / cols, ch = cw / asp;
  const mk = (t) => {
    const tc = toneC(ctx, t.tone || "accent");
    return new Item(ch, (pen) => {
      pen.rect(0, 0, cw, ch, { fill: tc + ".soft", stroke: tc, sw: ctx.th.hair * 2, r: ctx.th.radius * 0.6 });
      if (t.number !== void 0 && t.number !== null) pen.text(2, ctx.body * 0.75 + 1, pyStr(t.number), ctx.f_body, ctx.body * 0.7, "muted");
      const sz = Math.min(ctx.size(1), cw * 0.42);
      pen.text(cw / 2, ch * 0.5 + sz * 0.25, fallback(t.symbol), ctx.f_bold, sz, "ink", "c");
      if (t.label) pen.text(cw / 2, ch - ctx.body * (t.sub ? 1.25 : 0.5), fallback(t.label), ctx.f_body, Math.min(ctx.body * 0.75, cw / Math.max(4, t.label.length) * 1.5), "ink", "c");
      if (t.sub) pen.text(cw / 2, ch - ctx.body * 0.3, fallback(t.sub), ctx.f_body, ctx.body * 0.6, "muted", "c");
    }, cw);
  };
  return grid(b.tiles.map(mk), new Array(cols).fill(cw), gap, gap);
}
function b_ladder(ctx, b, w) {
  const R = b.rungs.slice(), n = R.length, up = (b.direction || "up") === "up", order = up ? R.slice().reverse() : R;
  const nat = maxOf(R.map((r) => sw(plain(r.label), ctx.f_bold, ctx.body))) + ctx.sp(1.4), lw = Math.min(w * 0.5, Math.max(w * 0.28, nat)), gap = ctx.sp(0.25), its = [];
  order.forEach((r, k) => {
    const frac = k / Math.max(1, n - 1), txt = ctx.text(r.text || "", w - lw - ctx.sp(1.2), { size: -0.5 }), lab = ctx.text(r.label, lw - ctx.sp(1), { bold: true, color: frac > 0.4 ? "paper" : "ink" }), h = Math.max(txt.h, lab.h) + ctx.sp(0.9);
    its.push(new Item(h, (pen) => {
      const tok = frac > 0.66 ? "accent" : frac > 0.33 ? "accent.mid" : "accent.soft";
      if (ctx.th.patterns && frac <= 0.66) pen.hatch(0, 0, lw, h, k, "ink");
      else pen.rect(0, 0, lw, h, { fill: tok });
      pen.rect(lw, 0, w - lw, h, { stroke: "rule", sw: ctx.th.hair });
      lab.draw(pen.sub(ctx.sp(0.5), (h - lab.h) / 2));
      txt.draw(pen.sub(lw + ctx.sp(0.6), (h - txt.h) / 2));
    }, w));
  });
  return vstack(its, gap);
}
function b_proscons(ctx, b, w) {
  const gap = ctx.sp(0.9), cw = (w - gap) / 2, pad = ctx.sp(1), bw = ctx.sp(0.45);
  const col = (label, items, tone, glyph) => {
    const iw = cw - 2 * pad - bw, parts = [ctx.text(glyph + " " + esc(label), iw, { bold: true, color: tone, raw: true })];
    if (items.length) parts.push(rowsItem(ctx, listRows(ctx, items, iw, () => glyph), iw, ctx.sp(ctx.th.list_gap)));
    return vstack(parts, ctx.sp(0.5));
  };
  const Lc = col(b.prosLabel || "Pros", b.pros || [], "ok", "✓"), Rc = col(b.consLabel || "Cons", b.cons || [], "danger", "✗"), h = Math.max(Lc.h, Rc.h) + 2 * pad;
  const ver = b.verdict ? ctx.text("<b>Verdict:</b> " + ctx.m(b.verdict), w, { raw: true }) : null, title = b.title ? ctx.text(b.title, w, { bold: true, color: "accent" }) : null;
  const draw = (pen) => [[Lc, "ok"], [Rc, "danger"]].forEach(([it, tone], k) => {
    const x = k * (cw + gap);
    pen.rect(x, 0, cw, h, { fill: tone + ".soft", stroke: tone + ".mid", sw: ctx.th.box * 0.7, r: ctx.th.radius });
    if (ctx.th.patterns) pen.hatch(x, 0, bw, h, 1 + k * 2, tone);
    else pen.rect(x, 0, bw, h, { fill: tone });
    it.draw(pen.sub(x + pad + bw, pad));
  });
  return vstack([title, new Item(h, draw, w), ver], ctx.sp(0.5));
}
function b_matching(ctx, b, w) {
  const pairs = b.pairs, n = pairs.length, order = matchingOrder(b, ctx.prep.seed), lab = ctx.label(b.id, "matching", "M");
  const lw = w * 0.42, rw = w * 0.42, mw = w - lw - rw, pad = ctx.sp(0.5), rows = [];
  for (let i = 0; i < n; i++) {
    const j = order[i];
    const lt = ctx.text("<b>" + (i + 1) + ".</b>  " + ctx.m(pairs[i].left), lw - 2 * pad, { raw: true }), rt = ctx.text("<b>" + String.fromCharCode(97 + i) + ")</b>  " + ctx.m(pairs[j].right), rw - 2 * pad, { raw: true });
    rows.push([lt, rt, String.fromCharCode(97 + order.indexOf(i)), Math.max(lt.h, rt.h) + 2 * pad]);
  }
  const title = ctx.text(esc(lab) + "  " + esc(b.title || "Match each item on the left with its partner"), w, { bold: true, color: "accent", size: -0.5, raw: true });
  const gap = ctx.sp(ctx.th.list_gap * 0.8), show = ctx.show_answers, H = sum(rows.map((r) => r[3])) + gap * (n - 1);
  const draw = (pen) => {
    let y = 0;
    for (const [lt, rt, ans, h] of rows) {
      pen.rect(0, y, lw, h, { stroke: "rule", sw: ctx.th.hair * 1.5, r: ctx.th.radius * 0.6 });
      pen.rect(w - rw, y, rw, h, { stroke: "rule", sw: ctx.th.hair * 1.5, r: ctx.th.radius * 0.6 });
      lt.draw(pen.sub(pad, y + pad));
      rt.draw(pen.sub(w - rw + pad, y + pad));
      if (show) pen.text(lw + mw / 2, y + h / 2 + ctx.body * 0.35, ans, ctx.f_bold, ctx.body * 1.1, "accent", "c");
      else pen.line(lw + mw * 0.2, y + h / 2 + ctx.body * 0.4, lw + mw * 0.8, y + h / 2 + ctx.body * 0.4, "muted", ctx.th.hair * 2);
      y += h + gap;
    }
  };
  return vstack([title, new Item(H, draw, w)], ctx.sp(0.5));
}
function b_tracker(ctx, b, w) {
  const passes = b.passes, rows = [["Topic"].concat(passes.map((p) => esc(p)))];
  for (const r of b.rows) rows.push([ctx.m(r)].concat(passes.map(() => b.dateCells ? '<font color="' + ctx.th.hex("muted") + '" size="6">__/__</font>' : " ")));
  return table(ctx, w, rows, { colspec: ["auto"].concat(passes.map(() => "14%")), aligns: ["left"].concat(passes.map(() => "center")), pad: ctx.sp(0.8) });
}
function b_selfCheck(ctx, b, w) {
  const n = b.scale || 3, r = ctx.body * 0.4, parts = [], gw = n * (2 * r + 3) + 3;
  for (const it of b.items) {
    const t = ctx.text(it, w - gw), h = Math.max(t.h, 2 * r + 2);
    parts.push(new Item(h, (pen) => {
      t.draw(pen.sub(0, 0));
      for (let k = 0; k < n; k++) pen.ellipse(w - gw + 3 + r + k * (2 * r + 3), h / 2, r, r, { stroke: "muted", sw: ctx.th.hair * 2 });
    }, w));
  }
  if (has(b, "legend") ? b.legend : true) parts.push(ctx.text("1 = unsure … " + n + " = confident", w, { size: -1.5, color: "muted", align: "right" }));
  return vstack(parts, ctx.sp(0.35));
}
function b_answerKey(ctx, b, w) {
  let ents = ctx.prep.answer_entries;
  if (b.from !== void 0 && b.from !== null && b.from !== "auto") ents = ents.filter((e) => b.from.includes(e.block));
  if (!ents.length || ctx.policy === "hidden") return new Item(0);
  const pad = ctx.sp(1);
  const fns = ents.map((e) => (cw) => ctx.text(ctx.qlink(e.label, e.block) + "  " + ctx.m(e.text), cw, { size: -0.5, raw: true }));
  const inner = entriesColumns(ctx, w - 2 * pad, fns, b.cols || 3);
  const title = ctx.text('ANSWER KEY  <font size="' + f1(ctx.body * 0.7, 1) + '" color="' + ctx.th.hex("muted") + '">(click a label to jump back to its question)</font>', w - 2 * pad, { bold: true, color: "accent", size: -1, raw: true });
  const h = pad + title.h + ctx.sp(0.5) + inner.h + pad, rot = b.rotate180 || ctx.policy === "rotate180";
  const draw = (pen) => {
    const c = pen.c;
    let p2;
    if (rot) {
      c.saveState();
      c.translate(pen.x + w / 2, pen.y - h / 2);
      c.rotate(180);
      p2 = new Pen(c, -w / 2, h / 2, pen.th, pen.stats);
    } else p2 = pen;
    p2.rect(0, 0, w, h, { fill: "muted.soft", stroke: "rule", sw: ctx.th.hair, r: ctx.th.radius });
    title.draw(p2.sub(pad, pad));
    inner.draw(p2.sub(pad, pad + title.h + ctx.sp(0.5)));
    if (rot) c.restoreState();
  };
  return new Item(h, draw, w);
}
function partition(hs, k) {
  if (k <= 1 || hs.length <= 1) return [hs.map((_, i) => i)];
  let lo = Math.max(...hs), hi = sum(hs);
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    let g = 1, cur2 = 0;
    for (const h of hs) {
      if (cur2 + h > mid) {
        g++;
        cur2 = h;
      } else cur2 += h;
    }
    if (g <= k) hi = mid;
    else lo = mid;
  }
  const out = [[]];
  let cur = 0;
  hs.forEach((h, i) => {
    if (cur + h > hi + 1e-6 && out[out.length - 1].length) {
      out.push([]);
      cur = 0;
    }
    out[out.length - 1].push(i);
    cur += h;
  });
  return out;
}
function entriesColumns(ctx, w, fns, cols) {
  const gap = ctx.sp(1);
  cols = Math.max(1, Math.min(cols, fns.length, Math.trunc(w / (44 * MM)) || 1));
  const cw = (w - gap * (cols - 1)) / cols, its = fns.map((fn) => fn(cw)), eg = ctx.sp(ctx.th.list_gap * 0.8);
  const groups = partition(its.map((i) => i.h + eg), cols), cis = groups.map((g) => vstack(g.map((i) => its[i]), eg)), h = maxOf(cis.map((c) => c.h));
  return new Item(h, (pen) => cis.forEach((c, i) => c.draw(pen.sub(i * (cw + gap), 0))), w);
}
function b_glossary(ctx, b, w) {
  const gl = ctx.prep.glossary_entries(!!b.includeUnused, b.sortBy || "alpha");
  if (!gl.length) return new Item(0);
  const entry = (cw, t, d) => {
    const it = ctx.text("<b>" + ctx.m(t) + "</b>" + (d ? " — " + ctx.m(d) : ""), cw, { size: -0.5, raw: true });
    return new Item(it.h, (pen) => {
      pen.dest(tdest(t));
      it.draw(pen);
    }, cw);
  };
  const fns = gl.map(([t, d]) => (cw) => entry(cw, t, d)), inner = entriesColumns(ctx, w - 2 * ctx.sp(0.5), fns, b.cols || 2), title = labelItem(ctx, w, "GLOSSARY", "accent"), h = title.h + inner.h + ctx.sp(1.4);
  return new Item(h, (pen) => {
    pen.rect(0, 0, w, h, { stroke: "rule", sw: ctx.th.hair, r: ctx.th.radius });
    title.draw(pen.sub(ctx.sp(0.5), ctx.sp(0.5)));
    inner.draw(pen.sub(ctx.sp(0.5), title.h + ctx.sp(0.9)));
  }, w);
}
function b_index(ctx, b, w) {
  const ix = ctx.prep.index_entries();
  if (!ix.length) return new Item(0);
  const pages = (pl) => pl.map(([pg, bid]) => ctx.link(dest(bid), String(pg))).join(", ") || "?";
  const fns = ix.map(([t, pl]) => (cw) => ctx.text("<b>" + (ctx.prep.has_glossary ? ctx.link(tdest(t), ctx.m(t)) : ctx.m(t)) + "</b> ··· p. " + pages(pl), cw, { size: -0.5, raw: true }));
  return vstack([labelItem(ctx, w, "INDEX", "accent"), entriesColumns(ctx, w, fns, b.cols || 3)], ctx.sp(0.3));
}
function b_toc(ctx, b, w) {
  const depth = b.depth || 2, hs = ctx.prep.headings.filter((h) => h[0] <= depth && h[2] !== b.id);
  if (!hs.length) return new Item(0);
  const check2 = !!b.checklist, title = b.title || "Contents", box = ctx.body * 0.8;
  const entry = (cw, lvl, txt, bid) => {
    const ind = (lvl - 1) * ctx.sp(1.6), pgs = String(ctx.prep.page_of.has(bid) ? ctx.prep.page_of.get(bid) : "?");
    const pgw = sw("00", ctx.f_body, ctx.body) + ctx.sp(0.8), x0 = ind + (check2 ? box + ctx.sp(0.9) : 0), szs = lvl === 1 ? null : -0.5;
    const t = ctx.text(txt, cw - x0 - pgw - ctx.sp(0.6), { size: szs, bold: lvl === 1 }), h = Math.max(t.h, box);
    const nat = sw(plain(txt), lvl === 1 ? ctx.f_bold : ctx.f_body, ctx.size(szs)), dead = ctx.prep.dead_links;
    ctx.prep.links_wanted.add(dest(bid));
    return new Item(h, (pen) => {
      const base = ctx.asc(ctx.body);
      if (check2) pen.rect(ind, base - box * 0.85, box, box, { stroke: "muted", sw: ctx.th.hair * 2, r: 0.8 });
      t.draw(pen.sub(x0, 0));
      if (t.h < ctx.body * 2.2 && nat < cw - x0 - pgw - ctx.sp(2)) pen.line(x0 + nat + ctx.sp(0.6), base, cw - pgw, base, "muted", 0.6, [0.6, 2.4]);
      pen.text(cw, base, pgs, ctx.f_bold, ctx.body, "accent", "r");
      pen.link(dest(bid), 0, 0, cw, h, dead);
    }, cw);
  };
  const cols = b.cols || (hs.length > 16 && w > 120 * MM ? 2 : 1), fns = hs.map(([l, t, i]) => (cw) => entry(cw, l, t, i));
  const head = ctx.text(title, w, { size: parseFloat(ctx.size(2)), bold: true, color: "accent" });
  return vstack([head, new Item(ctx.sp(0.4), (pen) => pen.line(0, 1, w, 1, "accent", ctx.th.hair * 3), w), new Item(ctx.sp(0.4)), entriesColumns(ctx, w, fns, cols)], ctx.sp(0.3));
}
function b_miniToc(ctx, b, w) {
  const hs = ctx.prep.headings.filter((h) => h[0] <= (b.depth || 1));
  return ctx.text(hs.map(([, t, i]) => ctx.link(dest(i), "<b>" + ctx.m(t) + "</b> p." + (ctx.prep.page_of.has(i) ? ctx.prep.page_of.get(i) : "?"))).join("  ·  "), w, { size: -0.5, raw: true, color: "muted" });
}
function b_qr(ctx, b, w) {
  const size = parseLen(b.size || "18mm", { em: ctx.body, dflt: 18 * MM }), lab = ctx.text(b.label || b.url, w - size - ctx.sp(0.8), { size: -0.5, color: "muted" }), h = Math.max(size, lab.h);
  const q = qrEncode(b.url), total = q.size + 8, mod = size / total;
  const draw = (pen) => {
    const c = pen.c;
    c.saveState();
    if (lum(hexToRgb(ctx.prep.theme.hex("paper"))) < 0.4) {
      c.setFillColor([1, 1, 1]);
      c.rect(pen.x, pen.y - size, size, size, 0, 1);
    }
    c.setFillColor([0, 0, 0]);
    const p = c.beginPath();
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.get(x, y)) p.rect(pen.x + (4 + x) * mod, pen.y - (4 + y + 1) * mod, mod, mod);
    c.drawPath(p, 0, 1);
    c.restoreState();
    lab.draw(pen.sub(size + ctx.sp(0.8), 0));
  };
  return new Item(h, draw, w);
}
function b_annotatedFigure(ctx, b, w) {
  const data = ctx.project.assetBytes(b.asset);
  if (b.asset.toLowerCase().endsWith(".svg") || data[0] === 60 && new TextDecoder().decode(data.subarray(0, 300)).includes("<svg")) throw new SmgenError("annotatedFigure: svg rendering is not supported; use png/jpg", 6, "E_ASSET_UNSUPPORTED");
  let img;
  try {
    img = loadImage(data);
  } catch (e) {
    throw new SmgenError("annotatedFigure: '" + b.asset.slice(0, 40) + "' is not a readable png/jpg (" + e.message + ")", 5, "E_ASSET_CORRUPT");
  }
  const [iw, ih] = img.getSize(), h = b.height ? parseLen(b.height, { em: ctx.body }) : w * ih / iw, dw = Math.min(w, h * iw / ih), dh = dw * ih / iw, x0 = (w - dw) / 2;
  const leg = (has(b, "legend") ? b.legend : true) && b.pins && b.pins.length ? ctx.text(b.pins.map((p) => "<b>" + p.n + "</b> " + ctx.m(p.label || "")).join("  "), w, { size: -0.5, raw: true }) : null;
  const r = ctx.body * 0.55;
  const draw = (pen) => {
    pen.c.drawImage(img, pen.x + x0, pen.y - dh, dw, dh);
    pen.rect(x0, 0, dw, dh, { stroke: "rule", sw: ctx.th.hair });
    for (const p of b.pins || []) {
      const px = x0 + p.xy[0] * dw, py = p.xy[1] * dh;
      pen.ellipse(px, py, r, r, { fill: "accent", stroke: "paper", sw: 0.8 });
      pen.text(px, py + ctx.body * 0.3, String(p.n), ctx.f_bold, ctx.body * 0.85, "paper", "c");
    }
  };
  return vstack([new Item(dh, draw, w), leg], ctx.sp(0.3));
}
var children = (ctx, b, w) => (b.children || []).map((c) => ctx.build(ctx, c, w));
function b_card(ctx, b, w) {
  const tc = toneC(ctx, b.tone || "accent");
  const inner = (iw) => {
    const parts = [];
    if (b.title) parts.push(ctx.text(b.title, iw, { bold: true, color: tc }));
    return vstack(parts.concat(children(ctx, b, iw)), ctx.sp(0.5));
  };
  return boxed(ctx, w, inner, { stroke: tc + ".mid", fill: b.tone ? tc + ".soft" : null });
}
var b_stack = (ctx, b, w) => vstack(children(ctx, b, w), parseLen(b.gap, { em: ctx.body, dflt: ctx.sp(0.6) }));
function b_row(ctx, b, w) {
  const kids = b.children || [], n = kids.length, gap = parseLen(b.gap, { em: ctx.body, dflt: ctx.sp(0.8) });
  const tracks = b.tracks || new Array(b.type === "row" ? n : Math.min(n, 2)).fill("1fr"), cw = resolveCols(tracks, w, null, gap, ctx.body);
  return grid(kids.map((c, i) => ctx.build(ctx, c, cw[i % cw.length])), cw, gap, gap);
}
function b_columns(ctx, b, w) {
  const n = b.n || 2, gap = parseLen(b.gap, { em: ctx.body, dflt: ctx.sp(0.8) }), cw = (w - gap * (n - 1)) / n, its = children(ctx, b, cw);
  const total = sum(its.map((i) => i.h)) + ctx.sp(0.5) * its.length, groups = [[]];
  let cur = 0;
  for (const it of its) {
    if (cur + it.h / 2 > total / n && groups.length < n && groups[groups.length - 1].length) {
      groups.push([]);
      cur = 0;
    }
    groups[groups.length - 1].push(it);
    cur += it.h + ctx.sp(0.5);
  }
  const cis = groups.map((g) => vstack(g, ctx.sp(0.5)));
  return new Item(maxOf(cis.map((c) => c.h), 0), (pen) => cis.forEach((c, i) => c.draw(pen.sub(i * (cw + gap), 0))), w);
}
function b_frame(ctx, b, w) {
  const h = w / (b.aspect || 1.5), inner = vstack(children(ctx, b, w - 2 * ctx.sp(0.6)), ctx.sp(0.4));
  return new Item(h, (pen) => {
    pen.rect(0, 0, w, h, { stroke: "rule", sw: ctx.th.box, r: ctx.th.radius });
    pen.c.saveState();
    const p = pen.c.beginPath();
    p.rect(pen.x, pen.y - h, w, h);
    pen.c.clipPath(p, 0, 0);
    inner.draw(pen.sub(ctx.sp(0.6), ctx.sp(0.6)));
    pen.c.restoreState();
  }, w);
}
var b_pageBreak = () => new Item(0);
function b__sources(ctx, b, w) {
  const src = (ctx.prep.doc.meta || {}).sources || [];
  const mk = src.map((s) => "<b>[" + esc(s.id) + "]</b> " + esc(s.label || "") + (s.pages ? ", pp. " + esc(s.pages) : "")).join("  ");
  return ctx.text("Sources: " + mk, w, { size: -1.5, color: "muted", raw: true });
}
var BUILDERS = {
  heading: b_heading,
  paragraph: b_paragraph,
  quote: b_quote,
  code: b_code,
  formula: b_formula,
  callout: b_callout,
  caption: b_caption,
  footnote: b_footnote,
  divider: b_divider,
  spacer: b_spacer,
  bullets: b_bullets,
  numbered: b_numbered,
  outline: b_outline,
  checklist: b_checklist,
  steps: b_steps,
  terms: b_terms,
  kv: b_kv,
  objectives: b_objectives,
  summaryBox: b_summaryBox,
  flashcards: b_flashcards,
  qa: b_qa,
  cloze: b_cloze,
  practice: b_practice,
  workedExample: b_workedExample,
  comparison: b_comparison,
  cheatTable: b_cheatTable,
  formulaCard: b_formulaCard,
  mnemonic: b_mnemonic,
  tileGrid: b_tileGrid,
  ladder: b_ladder,
  proscons: b_proscons,
  matching: b_matching,
  tracker: b_tracker,
  selfCheck: b_selfCheck,
  answerKey: b_answerKey,
  glossary: b_glossary,
  index: b_index,
  toc: b_toc,
  miniToc: b_miniToc,
  qr: b_qr,
  annotatedFigure: b_annotatedFigure,
  card: b_card,
  stack: b_stack,
  row: b_row,
  grid: b_row,
  columns: b_columns,
  frame: b_frame,
  pageBreak: b_pageBreak,
  _sources: b__sources
};
function buildBlock(ctx, b, w) {
  const t = b.type, fn = BUILDERS[t];
  if (!fn) throw new SmgenError("no renderer for block type '" + t + "'", 6, "E_BACKEND_UNSUPPORTED");
  const prev = ctx.bid;
  if (!ctx.in_block) ctx.bid = b.id;
  ctx.in_block++;
  let it;
  try {
    it = fn(ctx, b, w);
  } finally {
    ctx.in_block--;
    if (!ctx.in_block) ctx.bid = prev;
  }
  const st = b.style || {}, lay = b.layout || {};
  if ((st.fill || st.stroke) && t !== "callout" && t !== "card" && it.h > 0) {
    const pad = ctx.sp(has(st, "pad") ? st.pad : 0.8);
    it = boxed(ctx, w, (iw) => fn(ctx, b, iw), { pad, fill: st.fill || null, stroke: st.stroke || null, sw: st.strokeWidth ? parseLen(st.strokeWidth, { dflt: ctx.th.box }) : null, r: has(st, "radius") ? st.radius * MM : null });
  }
  if (lay.minHeight) {
    const mh = parseLen(lay.minHeight, { em: ctx.body, dflt: 0 });
    if (mh > it.h) it = new Item(mh, it.draw, it.w, it.bm);
  }
  return it;
}

// src/diagrams.js
var sw2 = stringWidth;
var SERIES = ["accent", "warn", "ok", "danger", "muted"];
var toneC2 = (ctx, tone) => ctx.th.tone(tone || "accent");
function num3(v) {
  if (typeof v === "number") return v;
  const m = /-?\d+(\.\d+)?/.exec(String(v).replace(/,/g, ""));
  return m ? parseFloat(m[0]) : null;
}
function b_timeline(ctx, b, w) {
  const ev = b.events, lanes = b.lanes;
  if (lanes) {
    const parts = [], vals = ev.map((e) => num3(e.at));
    for (const ln2 of lanes) {
      const sub = Object.assign({}, b);
      sub.lanes = null;
      sub.events = ev.filter((e) => e.lane === ln2);
      if (!sub.events.length) continue;
      parts.push(ctx.text(ln2, w, { bold: true, color: "muted", size: -1 }), timelineOne(ctx, sub, w, vals));
    }
    return vstack(parts, ctx.sp(0.3));
  }
  return timelineOne(ctx, b, w, ev.map((e) => num3(e.at)));
}
function timelineOne(ctx, b, w) {
  const ev = b.events, n = ev.length, orient = b.orient || "h", scale = b.scale || "ordinal";
  if (orient === "v") {
    const dw = Math.max(ctx.sp(5), maxOf(ev.map((e) => sw2(fallback(pyStr(e.at)), ctx.f_bold, ctx.body))) + ctx.sp(0.6)), rows = [];
    for (const e of ev) rows.push([e, vstack([ctx.text(e.label, w - dw - ctx.sp(1.4), { bold: true }), e.text ? ctx.text(e.text, w - dw - ctx.sp(1.4), { size: -0.5 }) : null], 0)]);
    const gap = ctx.sp(0.6), ys = [];
    let y = 0;
    for (const [, bd] of rows) {
      ys.push(y);
      y += bd.h + gap;
    }
    const draw2 = (pen) => {
      const xl = dw + ctx.sp(0.5);
      pen.line(xl, 0, xl, y - gap, "accent", 1.2);
      rows.forEach(([e, bd], i) => {
        const yy = ys[i];
        pen.text(dw, yy + ctx.asc(ctx.body), fallback(pyStr(e.at)), ctx.f_bold, ctx.body, "muted", "r");
        pen.ellipse(xl, yy + ctx.body * 0.6, 2.6, 2.6, { fill: toneC2(ctx, e.tone || "accent"), stroke: "paper", sw: 1 });
        bd.draw(pen.sub(xl + ctx.sp(0.7), yy));
      });
    };
    return new Item(Math.max(0, y - gap), draw2, w);
  }
  let vals = scale !== "ordinal" ? ev.map((e) => num3(e.at)) : [null];
  const lin = scale !== "ordinal" && vals.every((v) => v !== null) && n > 1 && Math.max(...vals) > Math.min(...vals);
  if (lin && scale === "log") vals = vals.map((v) => Math.log10(Math.max(v, 1e-9)));
  const pad = ctx.sp(2);
  let xs, bw, lo, hi;
  if (lin) {
    lo = Math.min(...vals);
    hi = Math.max(...vals);
    xs = vals.map((v) => pad + (v - lo) / (hi - lo) * (w - 2 * pad));
    bw = Math.min(w / n * 1.9, 38 * MM);
  } else {
    const slot = w / n;
    xs = ev.map((_, i) => slot * (i + 0.5));
    bw = slot - ctx.sp(0.3);
  }
  const cells = ev.map((e) => [ctx.text(e.label, bw, { bold: true, align: "center", size: bw < 22 * MM ? -0.5 : null }), e.text ? ctx.text(e.text, bw, { size: -1, align: "center" }) : null]);
  const evens = cells.filter((c, k) => !lin || k % 2 === 0), odds = cells.filter((c, k) => lin && k % 2 === 1);
  const top = maxOf(evens.map((c) => c[0].h), 0), axisY = top + ctx.sp(0.9) + 4, bands = b.bands || [];
  const below = maxOf(evens.map((c) => c[1] ? c[1].h : 0).concat(odds.map((c) => c[0].h + (c[1] ? c[1].h : 0)), [0]));
  const h = axisY + 6 + below + (bands.length ? ctx.sp(0.6) + ctx.body * 1.1 : 0);
  const draw = (pen) => {
    for (const bd of bands) {
      const f = num3(bd.from), t = num3(bd.to);
      if (lin && f !== null && t !== null) {
        const f2 = scale === "log" ? Math.log10(Math.max(f, 1e-9)) : f, t2 = scale === "log" ? Math.log10(Math.max(t, 1e-9)) : t;
        const x0 = pad + (f2 - lo) / (hi - lo) * (w - 2 * pad), x1 = pad + (t2 - lo) / (hi - lo) * (w - 2 * pad), by = h - ctx.body * 1.1;
        pen.rect(x0, by, Math.max(2, x1 - x0), ctx.body * 1.1, { fill: toneC2(ctx, bd.tone || "accent") + ".soft", stroke: toneC2(ctx, bd.tone || "accent") + ".mid", sw: 0.5 });
        pen.text((x0 + x1) / 2, by + ctx.body * 0.85, fallback(bd.label || ""), ctx.f_body, ctx.body * 0.7, "ink", "c");
      }
    }
    pen.line(0, axisY, w, axisY, "accent", 1.4);
    ev.forEach((e, i) => {
      const [lab, tx] = cells[i], x = xs[i], above = !lin || i % 2 === 0;
      pen.ellipse(x, axisY, 3, 3, { fill: toneC2(ctx, e.tone || "accent"), stroke: "paper", sw: 1 });
      if (above) {
        lab.draw(pen.sub(x - bw / 2, axisY - 4 - lab.h));
        if (tx) tx.draw(pen.sub(x - bw / 2, axisY + 5));
      } else {
        lab.draw(pen.sub(x - bw / 2, axisY + 5));
        if (tx) tx.draw(pen.sub(x - bw / 2, axisY + 5 + lab.h));
      }
    });
  };
  return new Item(h, draw, w);
}
function clip(cx, cy, hw, hh, tx, ty) {
  const dx = tx - cx, dy = ty - cy;
  if (dx === 0 && dy === 0) return [cx, cy];
  const s = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9);
  return [cx + dx * s, cy + dy * s];
}
function b_cycle(ctx, b, w) {
  const nodes = b.nodes, n = nodes.length, bw = w * (n <= 4 ? 0.34 : n <= 6 ? 0.28 : 0.22), items = [];
  for (const nd of nodes) {
    const its = [ctx.text(nd.label, bw - 6, { bold: true, align: "center", size: n > 6 ? -0.5 : null })];
    if (nd.text) its.push(ctx.text(nd.text, bw - 6, { size: -1.5, align: "center" }));
    items.push(vstack(its, 1));
  }
  const bh = maxOf(items.map((i) => i.h)) + 8, H = Math.max(w * 0.75, bh * 2.4 + 20 * MM), cx = w / 2, cy = H / 2, rx = (w - bw) / 2, ry = (H - bh) / 2;
  const a0 = (has(b, "startAngle") ? b.startAngle : -90) * Math.PI / 180;
  const pos = nodes.map((_, i) => [cx + rx * Math.cos(a0 + 2 * Math.PI * i / n), cy + ry * Math.sin(a0 + 2 * Math.PI * i / n)]), loop = (b.arrows || "loop") === "loop";
  const draw = (pen) => {
    for (let i = 0; i < (loop ? n : n - 1); i++) {
      const j = (i + 1) % n, [x1, y1] = clip(pos[i][0], pos[i][1], bw / 2 + 2, bh / 2 + 2, pos[j][0], pos[j][1]), [x2, y2] = clip(pos[j][0], pos[j][1], bw / 2 + 3, bh / 2 + 3, pos[i][0], pos[i][1]);
      pen.arrow(x1, y1, x2, y2, "muted", 1, 5);
    }
    pos.forEach(([x, y], i) => {
      pen.rect(x - bw / 2, y - bh / 2, bw, bh, { fill: "accent.soft", stroke: "accent", sw: ctx.th.hair * 2, r: ctx.th.radius });
      const it = items[i];
      it.draw(pen.sub(x - bw / 2 + 3, y - it.h / 2));
    });
    if (b.title) pen.text(cx, cy + ctx.body * 0.3, fallback(b.title), ctx.f_bold, ctx.size(0.5), "muted", "c");
  };
  return new Item(H, draw, w);
}
function b_venn(ctx, b, w) {
  const sets = b.sets.slice(0, 3), k = sets.length, inter = b.intersections || [], r = Math.min(w / (k === 2 ? 3 : 2.7), 36 * MM), fs = ctx.size(-0.5);
  let H, cs;
  if (k === 2) {
    H = 2 * r + ctx.body * 1.8;
    cs = [[w / 2 - r * 0.55, r + ctx.body * 1.4], [w / 2 + r * 0.55, r + ctx.body * 1.4]];
  } else {
    H = 3 * r + ctx.body * 1.8;
    const cy0 = r + ctx.body * 1.4;
    cs = [[w / 2 - r * 0.55, cy0], [w / 2 + r * 0.55, cy0], [w / 2, cy0 + r * 0.95]];
  }
  const cols = ["accent", "warn", "ok"];
  const region = (idx) => {
    const pts = cs.filter((c, i) => idx.includes(i));
    return [sum(pts.map((p) => p[0])) / pts.length, sum(pts.map((p) => p[1])) / pts.length];
  };
  const lines = (items) => items.map((x) => fallback(plain(x)));
  const draw = (pen) => {
    cs.forEach(([x, y], i) => {
      if (ctx.th.patterns) {
        pen.c.saveState();
        const p = pen.c.beginPath();
        p.circle(pen.x + x, pen.y - y, r);
        pen.c.clipPath(p, 0, 0);
        pen.hatch(x - r, y - r, 2 * r, 2 * r, i, "muted");
        pen.c.restoreState();
      } else pen.ellipse(x, y, r, r, { fill: toneC2(ctx, cols[i]), alpha: 0.28 });
      pen.ellipse(x, y, r, r, { stroke: toneC2(ctx, cols[i]), sw: 1.2 });
    });
    sets.forEach((s, i) => {
      let ly = k === 2 || i < 2 ? cs[i][1] - r - 3 : cs[i][1] + r + ctx.body * 0.9;
      if (k === 3 && i === 2) ly = cs[i][1] + r + ctx.body;
      pen.text(cs[i][0], ly, fallback(s.label), ctx.f_bold, ctx.body, "ink", "c");
    });
    sets.forEach((s, i) => {
      const ox = k === 2 ? i === 0 ? -r * 0.45 : r * 0.45 : i === 0 ? -r * 0.55 : i === 1 ? r * 0.55 : 0, oy = k === 2 ? 0 : i < 2 ? -r * 0.2 : r * 0.35, it = (s.items || []).slice(0, 7);
      lines(s.items || []).slice(0, 7).forEach((ln2, n) => pen.text(cs[i][0] + ox, cs[i][1] + oy - 0.5 * fs * it.length + n * fs * 1.2 + fs * 0.8, ln2, ctx.f_body, fs, "ink", "c"));
    });
    for (const itx of inter) {
      const idx = itx.of.map((x) => typeof x === "number" ? x : Math.max(0, sets.findIndex((s) => s.label === x))), [mx, my] = region(idx), its = (itx.items || []).slice(0, 7);
      lines(itx.items || []).slice(0, 7).forEach((ln2, n) => pen.text(mx, my - 0.5 * fs * its.length + n * fs * 1.2 + fs * 0.8, ln2, ctx.f_bold, fs, "ink", "c"));
    }
  };
  return new Item(H, draw, w);
}
function b_quadrant(ctx, b, w) {
  const ax = b.axes || { x: ["low", "high"], y: ["low", "high"] }, H = Math.min(w * 0.85, 75 * MM), m = ctx.body * 1.6;
  const X0 = m, Y0 = ctx.body * 0.6, PW = w - m - 2, PH = H - m - ctx.body * 0.6, fs = ctx.size(-1), byq = { 1: [], 2: [], 3: [], 4: [] }, pts = [];
  for (const it of b.items || []) {
    if (it.xy) pts.push(it);
    else byq[it.q || 1].push(it);
  }
  const draw = (pen) => {
    for (const [q, [qx, qy]] of Object.entries({ 1: [1, 0], 2: [0, 0], 3: [0, 1], 4: [1, 1] })) {
      pen.rect(X0 + qx * PW / 2, Y0 + qy * PH / 2, PW / 2, PH / 2, { fill: (qx + qy) % 2 === 0 ? "accent.soft" : "paper", stroke: "rule", sw: ctx.th.hair * 2 });
      byq[q].forEach((it, n) => pen.text(X0 + qx * PW / 2 + PW / 4, Y0 + qy * PH / 2 + fs * 1.5 + n * fs * 1.4, fallback(it.label), ctx.f_body, fs, "ink", "c"));
    }
    for (const it of pts) {
      const x = X0 + it.xy[0] * PW, y = Y0 + (1 - it.xy[1]) * PH;
      pen.ellipse(x, y, 2.2, 2.2, { fill: "accent" });
      pen.text(x + 4, y + fs * 0.35, fallback(it.label), ctx.f_body, fs, "ink");
    }
    pen.arrow(X0 - 3, Y0 + PH + 3, X0 + PW, Y0 + PH + 3, "muted", 0.8, 4);
    pen.arrow(X0 - 3, Y0 + PH + 3, X0 - 3, Y0, "muted", 0.8, 4);
    pen.text(X0, Y0 + PH + m * 0.85, fallback(ax.x[0]), ctx.f_body, fs, "muted");
    pen.text(X0 + PW, Y0 + PH + m * 0.85, fallback(ax.x[ax.x.length - 1]), ctx.f_body, fs, "muted", "r");
    const c = pen.c;
    c.saveState();
    c.translate(pen.x + m * 0.55, pen.y - Y0 - PH);
    c.rotate(90);
    c.setFont(ctx.f_body, fs);
    c.setFillColor(pen.col("muted"));
    c.drawString(0, 0, fallback(ax.y[0]));
    c.drawRightString(PH, 0, fallback(ax.y[ax.y.length - 1]));
    c.restoreState();
  };
  return new Item(H, draw, w);
}
function seriesOf(ctx, b) {
  let d = b.data;
  if (b.dataRef) {
    const rows = ctx.project.dataset(b.dataRef), keys = rows.length ? Object.keys(rows[0]) : [];
    d = { labels: rows.map((r) => r[keys[0]]), series: keys.slice(1).map((k) => ({ name: k, values: rows.map((r) => num3(r[k])) })) };
  }
  if (Array.isArray(d)) {
    if (d.length && isObj(d[0])) d = { labels: d.map((x) => String(has(x, "label") ? x.label : has(x, "x") ? x.x : "")), series: [{ name: "", values: d.map((x) => has(x, "value") ? x.value : x.y) }] };
    else if (d.length && Array.isArray(d[0])) d = { labels: d.map((x) => String(x[0])), series: [{ name: "", values: d.map((x) => x[1]) }] };
    else d = { labels: d.map((_, i) => String(i + 1)), series: [{ name: "", values: d }] };
  }
  d = d || {};
  const labels = d.labels || [];
  let ser = b.series || d.series || [];
  if (ser.length && typeof ser[0] === "number") ser = [{ name: "", values: ser }];
  return [labels, ser, d];
}
function ticks(mn, mx) {
  const rng = mx - mn || 1, raw = rng / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= raw);
  let t = Math.ceil(mn / step) * step;
  const out = [];
  while (t <= mx + 1e-9) {
    out.push(pyRound(t, 10));
    t += step;
  }
  return out;
}
function niceMax(mn, mx) {
  const t = ticks(mn, mx);
  if (t.length && t[t.length - 1] >= mx - 1e-9) return t[t.length - 1];
  const step = t.length > 1 ? t[t.length - 1] - t[t.length - 2] : mx - mn || 1;
  return (t.length ? t[t.length - 1] : mn) + step;
}
function b_chart(ctx, b, w) {
  const kind = b.kind;
  let [labels, ser] = seriesOf(ctx, b);
  const H = b.height ? parseLen(b.height, { em: ctx.body }) : kind === "sparkline" ? 12 * MM * Math.max(1, ctx.scale) : Math.min(w * 0.6 * Math.max(1, ctx.scale), 62 * MM * Math.max(1, ctx.scale), w * 0.8);
  const patterns = ctx.th.patterns || b.printSafe;
  const title = b.title ? ctx.text(b.title, w, { bold: true, size: -0.5 }) : null;
  const legend = ser.length > 1 && kind !== "sparkline" ? ctx.text(ser.map((s, i) => '<font color="' + ctx.th.hex(ctx.th.patterns || b.printSafe ? "ink" : SERIES[i % 5]) + '">■</font> ' + esc(s.name || "")).join("  "), w, { size: -1.5, color: "muted", raw: true }) : null;
  const fs = ctx.size(-1.5), [ml, mb, mt] = kind !== "sparkline" && kind !== "pie" ? [ctx.body * 2.6, fs * 2.2, 4] : [2, 2, 2];
  const valsAll = ser.flatMap((s) => (s.values || []).filter((v) => v !== null && v !== void 0)), ay = (b.axes || {}).y || {};
  let mx;
  if (kind === "stacked") mx = maxOf(labels.map((_, i) => sum(ser.filter((s) => i < s.values.length).map((s) => s.values[i] || 0))), 1);
  else if (kind === "box") mx = maxOf(ser.map((s) => Math.max(...s.values)), 1);
  else mx = maxOf(valsAll, 1);
  let mn = has(ay, "min") ? ay.min : Math.min(0, kind === "line" || kind === "sparkline" ? minOf(valsAll, 0) : 0);
  mx = has(ay, "max") ? ay.max : (kind !== "sparkline" && kind !== "pie" ? niceMax(mn, mx) : mx * 1.08) || 1;
  if (kind === "box") mn = has(ay, "min") ? ay.min : minOf(ser.map((s) => Math.min(...s.values)), 0) * 0.95;
  const fill = (pen, x, y, ww, hh, i) => {
    if (patterns) pen.hatch(x, y, ww, hh, i, "ink");
    else pen.rect(x, y, ww, hh, { fill: SERIES[i % 5] });
    pen.rect(x, y, ww, hh, { stroke: patterns ? "ink" : SERIES[i % 5], sw: 0.5 });
  };
  const draw = (pen) => {
    const PW = w - ml - 2, PH = H - mb - mt, Y = (v) => mt + PH - (v - mn) / (mx - mn || 1) * PH;
    if (kind === "pie") {
      const tot = sum(valsAll) || 1, r = Math.min(PW, H) / 2 - 2, cx = r + 2, cy = H / 2, vs = ser.length ? ser[0].values : [];
      let ang = 90;
      vs.forEach((v, i) => {
        const sw_ = 360 * v / tot;
        if (patterns) pen.wedge(cx, cy, r, ang - sw_, ang, { fill: "paper", stroke: "ink", sw: 0.6 });
        else pen.wedge(cx, cy, r, ang - sw_, ang, { fill: SERIES[i % 5], stroke: "paper", sw: 0.8 });
        pen.text(2 * r + 8, 3 + i * fs * 1.5 + fs, fallback(i < labels.length ? String(labels[i]) : "") + "  " + pyRound(100 * v / tot) + "%", ctx.f_body, fs, "ink");
        if (patterns) {
          pen.rect(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * 0.8, 7, fs * 0.8, { stroke: "ink", sw: 0.4 });
          pen.hatch(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * 0.8, 7, fs * 0.8, i, "ink");
        } else pen.rect(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * 0.8, 7, fs * 0.8, { fill: SERIES[i % 5] });
        ang -= sw_;
      });
      return;
    }
    if (kind === "sparkline") {
      for (const s of ser.slice(0, 1)) {
        const v = s.values, n2 = v.length, pts = v.map((x, i) => [2 + i * (w - 4) / Math.max(1, n2 - 1), Y(x)]);
        pen.poly(pts, { stroke: "accent", sw: 1.2, close: false });
        pen.ellipse(pts[pts.length - 1][0], pts[pts.length - 1][1], 1.8, 1.8, { fill: "accent" });
      }
      return;
    }
    for (const val of ticks(mn, mx)) {
      const yy = Y(val);
      pen.line(ml, yy, ml + PW, yy, "rule", ctx.th.hair);
      pen.text(ml - 3, yy + fs * 0.35, fmtG(pyRound(val, 2)), ctx.f_body, fs, "muted", "r");
    }
    pen.line(ml, mt, ml, mt + PH, "muted", 0.8);
    pen.line(ml, mt + PH, ml + PW, mt + PH, "muted", 0.8);
    const n = kind === "box" ? ser.length : Math.max(labels.length, maxOf(ser.map((s) => (s.values || []).length), 0));
    if (kind === "box") labels = ser.map((s) => s.name || "");
    const slot = PW / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const lt = [...fallback(i < labels.length ? String(labels[i]) : String(i + 1))].slice(0, 14).join(""), tw = sw2(lt, ctx.f_body, fs), f2 = tw <= slot - 2 ? fs : Math.max(4.5, fs * (slot - 2) / tw);
      pen.text(ml + slot * (i + 0.5), mt + PH + fs * 1.4, lt, ctx.f_body, f2, "ink", "c");
    }
    if (((b.axes || {}).y || {}).label) pen.text(ml + 2, mt + fs, fallback(b.axes.y.label), ctx.f_body, fs, "muted");
    if (kind === "bar") {
      const k = Math.max(1, ser.length), bw = slot * 0.7 / k;
      ser.forEach((s, si) => s.values.forEach((v, i) => {
        if (v === null || v === void 0) return;
        const x = ml + slot * i + slot * 0.15 + si * bw;
        fill(pen, x, Y(Math.max(v, mn)), bw, Math.max(0.5, Y(mn) - Y(Math.max(v, mn))), si);
      }));
    } else if (kind === "stacked") {
      const bw = slot * 0.6;
      for (let i = 0; i < n; i++) {
        let acc = 0;
        ser.forEach((s, si) => {
          const v = i < s.values.length ? s.values[i] : 0;
          fill(pen, ml + slot * i + slot * 0.2, Y(acc + v), bw, Math.max(0.5, Y(acc) - Y(acc + v)), si);
          acc += v;
        });
      }
    } else if (kind === "line") {
      ser.forEach((s, si) => {
        const pts = [];
        s.values.forEach((v, i) => {
          if (v !== null && v !== void 0) pts.push([ml + slot * (i + 0.5), Y(v)]);
        });
        pen.poly(pts, { stroke: patterns ? "ink" : SERIES[si % 5], sw: 1.3, close: false, dash: patterns ? [[], [3, 2], [1, 2], [5, 2, 1, 2], [2, 2]][si % 5] : null });
        for (const [x, y] of pts) pen.ellipse(x, y, 1.8, 1.8, { fill: patterns ? "ink" : SERIES[si % 5] });
      });
    } else if (kind === "box") {
      const bw = slot * 0.45;
      ser.forEach((s, i) => {
        const v = s.values.length !== 5 ? s.values.slice().sort((p, q) => p - q) : s.values, x = ml + slot * (i + 0.5), [mn_, q1, md, q3] = v, mx_ = v[v.length - 1];
        pen.line(x, Y(mx_), x, Y(mn_), "ink", 0.8);
        pen.rect(x - bw / 2, Y(q3), bw, Y(q1) - Y(q3), { fill: "accent.soft", stroke: "ink", sw: 0.8 });
        pen.line(x - bw / 2, Y(md), x + bw / 2, Y(md), "ink", 1.4);
        for (const yy of [mn_, mx_]) pen.line(x - bw / 4, Y(yy), x + bw / 4, Y(yy), "ink", 0.8);
      });
    }
    for (const an of b.annotate || []) {
      const at = an.at;
      const idx = labels.includes(at) ? labels.indexOf(at) : Number.isInteger(at) && at < n ? at : null;
      if (idx !== null) {
        const x = ml + slot * (idx + 0.5);
        pen.line(x, mt, x, mt + PH, "danger", 0.8, [2, 2]);
        pen.text(x + 2, mt + fs, fallback(an.text || ""), ctx.f_bold, fs, "danger");
      }
    }
  };
  return vstack([title, legend, new Item(H, draw, w)], ctx.sp(0.25));
}
function clipNode(cx, cy, hw, hh, shape, tx, ty, margin = 0) {
  const dx = tx - cx, dy = ty - cy;
  if (dx === 0 && dy === 0) return [cx, cy];
  let t;
  if (shape === "decision") t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else if (shape === "ellipse") t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else t = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9);
  const d = Math.hypot(dx, dy);
  t = t + margin / d;
  return [cx + dx * t, cy + dy * t];
}
function nodeItem(ctx, nd, maxw) {
  const shape = nd.shape || "box", pw = ctx.sp(1.1), sz = ctx.size(-0.5), lab = has(nd, "label") ? nd.label : nd.id;
  let nat = maxOf(plain(lab).split("\n").map((x) => sw2(x, ctx.f_body, sz)).concat([0])) * 1.08;
  if (plain(lab).length > 18) nat = Math.min(nat, maxw * 0.62);
  const w_ = Math.min(maxw, Math.max(nat, 10 * MM) + 2 * pw), t2 = ctx.text(lab, w_ - 2 * pw, { align: "center", size: -0.5 }), h = t2.h + 2 * pw + (shape === "decision" ? ctx.sp(0.8) : 0);
  return [w_ + (shape === "decision" ? ctx.sp(2) : 0), h, t2, shape, nd];
}
function b_graph(ctx, b, w) {
  const nodes = b.nodes, edges = b.edges || [], idx = {};
  nodes.forEach((n2, i) => {
    idx[n2.id] = i;
  });
  const its = nodes.map((n2) => nodeItem(ctx, n2, w * 0.46)), lay = (b.layout || {}).mode || "layered", rd = b.rankdir || "TB", n = nodes.length;
  const es = edges.filter((e) => has(idx, e.from) && has(idx, e.to)).map((e) => [idx[e.from], idx[e.to], e]);
  let H, coords = {};
  const pos = {};
  const via = /* @__PURE__ */ new Map();
  if (lay === "layered") {
    const rank = new Array(n).fill(0);
    for (let k = 0; k < n; k++) for (const [a, c] of es) if (a !== c && rank[c] < rank[a] + 1 && rank[a] + 1 < n) rank[c] = rank[a] + 1;
    const nl = Math.max(...rank) + 1, TB = rd === "TB", gx = ctx.sp(2), gy = Math.max(ctx.sp(5), 18), vs = Math.max(ctx.sp(1), 6);
    let layers = Array.from({ length: nl }, () => []);
    const lrank = rank.slice(), chains = [];
    let nv = n;
    for (let i = 0; i < n; i++) layers[rank[i]].push(i);
    const links = [], up = [], dn = [];
    es.forEach(([a, c]) => {
      if (a === c || rank[c] <= rank[a]) {
        chains.push(null);
        return;
      }
      const path = [a];
      for (let r = rank[a] + 1; r < rank[c]; r++) {
        const d = nv++;
        lrank[d] = r;
        layers[r].push(d);
        path.push(d);
      }
      path.push(c);
      chains.push(path);
      for (let j = 0; j + 1 < path.length; j++) links.push([path[j], path[j + 1]]);
    });
    for (let i = 0; i < nv; i++) {
      up.push([]);
      dn.push([]);
    }
    for (const [u, v] of links) {
      dn[u].push(v);
      up[v].push(u);
    }
    const pos2 = new Array(nv), setPos = () => layers.forEach((L2) => L2.forEach((i, k) => {
      pos2[i] = k;
    }));
    const crossings = () => {
      let cnt = 0;
      for (let r = 0; r < nl - 1; r++) {
        const ls = links.filter(([u]) => lrank[u] === r);
        for (let x = 0; x < ls.length; x++) for (let y = x + 1; y < ls.length; y++) if ((pos2[ls[x][0]] - pos2[ls[y][0]]) * (pos2[ls[x][1]] - pos2[ls[y][1]]) < 0) cnt++;
      }
      return cnt;
    };
    const sweep = (r, nbr) => {
      const bar = (i) => nbr[i].length ? sum(nbr[i].map((j) => pos2[j])) / nbr[i].length : pos2[i];
      layers[r] = sortedBy(layers[r], (i) => [bar(i), pos2[i]]);
      layers[r].forEach((i, k) => {
        pos2[i] = k;
      });
    };
    setPos();
    let best = layers.map((l) => l.slice()), bc = crossings();
    for (let it = 0; it < 12 && bc > 0; it++) {
      for (let r = 1; r < nl; r++) sweep(r, up);
      let c1 = crossings();
      if (c1 < bc) {
        bc = c1;
        best = layers.map((l) => l.slice());
      }
      for (let r = nl - 2; r >= 0; r--) sweep(r, dn);
      c1 = crossings();
      if (c1 < bc) {
        bc = c1;
        best = layers.map((l) => l.slice());
      }
    }
    layers = best;
    setPos();
    const bsz = [], dsz = [];
    for (let i = 0; i < nv; i++) {
      if (i < n) {
        bsz.push(TB ? its[i][0] : its[i][1]);
        dsz.push(TB ? its[i][1] : its[i][0]);
      } else {
        bsz.push(vs);
        dsz.push(TB ? vs : 0);
      }
    }
    const gb = TB ? gx : gy, bc_ = new Array(nv).fill(0);
    for (const L2 of layers) {
      const tot = sum(L2.map((i) => bsz[i])) + gb * (L2.length - 1);
      let t = -tot / 2;
      for (const i of L2) {
        bc_[i] = t + bsz[i] / 2;
        t += bsz[i] + gb;
      }
    }
    const relax = (r, nbr) => {
      const L2 = layers[r], want = L2.map((i) => nbr[i].length ? sum(nbr[i].map((j) => bc_[j])) / nbr[i].length : bc_[i]), ys = [];
      L2.forEach((i, k) => {
        let t = want[k];
        if (k) t = Math.max(t, ys[k - 1] + bsz[L2[k - 1]] / 2 + gb + bsz[i] / 2);
        ys.push(t);
      });
      const shift = sum(L2.map((_, k) => want[k] - ys[k])) / L2.length;
      L2.forEach((i, k) => {
        bc_[i] = ys[k] + shift;
      });
    };
    for (let it = 0; it < 6; it++) {
      for (let r = 1; r < nl; r++) relax(r, up);
      for (let r = nl - 2; r >= 0; r--) relax(r, dn);
    }
    const lo = Math.min(...bc_.map((v, i) => v - bsz[i] / 2)), hi = Math.max(...bc_.map((v, i) => v + bsz[i] / 2));
    for (let i = 0; i < nv; i++) bc_[i] -= lo;
    const pt = new Array(nv), E2 = hi - lo;
    if (TB) {
      const rh = layers.map((L2) => maxOf(L2.map((i) => dsz[i]).concat([0]))), ys = [];
      let y = 0;
      for (let r = 0; r < nl; r++) {
        ys.push(y);
        y += rh[r] + gy;
      }
      H = y - gy;
      let iL = 0, iR = 0;
      for (let i = 1; i < nv; i++) {
        if (bc_[i] < bc_[iL]) iL = i;
        if (bc_[i] > bc_[iR]) iR = i;
      }
      const cL = bc_[iL], cR = bc_[iR], hl = bsz[iL] / 2, hr = bsz[iR] / 2, span2 = w - hl - hr;
      for (let i = 0; i < nv; i++) pt[i] = [cR - cL > 1e-6 && span2 > 0 ? hl + (bc_[i] - cL) * span2 / (cR - cL) : w / 2, ys[lrank[i]] + rh[lrank[i]] / 2];
    } else {
      H = E2;
      const cw = layers.map((L2) => maxOf(L2.map((i) => dsz[i]).concat([0]))), gmin = new Array(Math.max(0, nl - 1)).fill(gx);
      es.forEach(([a, c, e], k) => {
        if (e.label && chains[k] && chains[k].length === 2) gmin[rank[a]] = Math.max(gmin[rank[a]], sw2(fallback(e.label), ctx.f_body, ctx.size(-1.5)) + ctx.sp(2.5));
      });
      const tot = sum(cw) + sum(gmin), extra = nl > 1 && tot < w ? Math.min((w - tot) / (nl - 1), 8 * gx) : 0, used = tot + extra * (nl - 1), sc = Math.min(1, w / tot), xs = [];
      let x = tot < w ? (w - used) / 2 : 0;
      for (let r = 0; r < nl; r++) {
        xs.push(x);
        x += cw[r] * sc + ((gmin[r] || 0) + extra) * sc;
      }
      for (let i = 0; i < nv; i++) pt[i] = [xs[lrank[i]] + cw[lrank[i]] * sc / 2, bc_[i]];
    }
    for (let i = 0; i < n; i++) coords[i] = pt[i];
    chains.forEach((ch, k) => {
      if (ch && ch.length > 2) via.set(k, ch.slice(1, -1).map((d) => pt[d]));
    });
  } else {
    H = b.height ? parseLen(b.height, { em: ctx.body }) : Math.min(w * 0.8, 90 * MM);
    if (lay === "radial") for (let i = 0; i < n; i++) coords[i] = [w / 2 + (w / 2 - its[i][0] / 2) * Math.cos(2 * Math.PI * i / n - Math.PI / 2) * (n > 1 ? 1 : 0), H / 2 + (H / 2 - its[i][1] / 2) * Math.sin(2 * Math.PI * i / n - Math.PI / 2) * (n > 1 ? 1 : 0)];
    else if (lay === "grid") {
      const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      for (let i = 0; i < n; i++) coords[i] = [(i % cols + 0.5) * w / cols, (Math.floor(i / cols) + 0.5) * H / rows];
    } else {
      const rnd = new PyRandom(has(b, "seed") ? b.seed : 1), P3 = [];
      for (let i = 0; i < n; i++) {
        const x = rnd.random() * w, y = rnd.random() * H;
        P3.push([x, y]);
      }
      const k = Math.sqrt(w * H / Math.max(1, n)) * 0.7;
      for (let it = 0; it < 200; it++) {
        const disp = P3.map(() => [0, 0]);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const dx = P3[i][0] - P3[j][0], dy = P3[i][1] - P3[j][1], d = Math.hypot(dx, dy) || 0.01, f = k * k / d;
          disp[i][0] += dx / d * f;
          disp[i][1] += dy / d * f;
          disp[j][0] -= dx / d * f;
          disp[j][1] -= dy / d * f;
        }
        for (const [a, c] of es) {
          const dx = P3[a][0] - P3[c][0], dy = P3[a][1] - P3[c][1], d = Math.hypot(dx, dy) || 0.01, f = d * d / k;
          disp[a][0] -= dx / d * f;
          disp[a][1] -= dy / d * f;
          disp[c][0] += dx / d * f;
          disp[c][1] += dy / d * f;
        }
        const t = (1 - it / 200) * w / 10;
        for (let i = 0; i < n; i++) {
          const d = Math.hypot(disp[i][0], disp[i][1]) || 0.01;
          P3[i][0] = Math.min(w - its[i][0] / 2, Math.max(its[i][0] / 2, P3[i][0] + disp[i][0] / d * Math.min(d, t)));
          P3[i][1] = Math.min(H - its[i][1] / 2, Math.max(its[i][1] / 2, P3[i][1] + disp[i][1] / d * Math.min(d, t)));
        }
      }
      for (let i = 0; i < n; i++) coords[i] = [P3[i][0], P3[i][1]];
    }
  }
  const draw = (pen) => {
    es.forEach(([a, c, e], k) => {
      const [x1, y1] = coords[a], [x2, y2] = coords[c];
      if (a === c) return;
      const mid = via.get(k) || [], nx_ = mid.length ? mid[0] : [x2, y2], pv = mid.length ? mid[mid.length - 1] : [x1, y1];
      const p1 = clipNode(x1, y1, its[a][0] / 2, its[a][1] / 2, its[a][3], nx_[0], nx_[1], 0.8), p2 = clipNode(x2, y2, its[c][0] / 2, its[c][1] / 2, its[c][3], pv[0], pv[1], 1.2);
      const seq = [p1, ...mid, p2], dash = { dashed: [3, 2], dotted: [1, 2] }[e.kind] || null;
      for (let j = 0; j < seq.length - 2; j++) pen.line(seq[j][0], seq[j][1], seq[j + 1][0], seq[j + 1][1], "ink", 1.1, dash);
      pen.arrow(seq[seq.length - 2][0], seq[seq.length - 2][1], p2[0], p2[1], "ink", 1.1, 6.5, dash);
      if (e.label) {
        let sj = 0, sl = -1;
        for (let j = 0; j < seq.length - 1; j++) {
          const l = Math.hypot(seq[j + 1][0] - seq[j][0], seq[j + 1][1] - seq[j][1]);
          if (l > sl) {
            sl = l;
            sj = j;
          }
        }
        const q1 = seq[sj], q2 = seq[sj + 1], mx = (q1[0] + q2[0]) / 2, my = (q1[1] + q2[1]) / 2, fs = ctx.size(-1.5), ln2 = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]) || 1, nx = -(q2[1] - q1[1]) / ln2, ny = (q2[0] - q1[0]) / ln2, side = nx >= 0 ? 1 : -1, tw = sw2(fallback(e.label), ctx.f_body, fs);
        pen.text(mx + side * nx * (tw / 2 + 3), my + side * ny * (fs * 0.6 + 2) + fs * 0.3, fallback(e.label), ctx.f_bold, fs, "muted", "c");
      }
    });
    its.forEach(([nw, nh, t2, shape, nd], i) => {
      const [x, y] = coords[i], tc = toneC2(ctx, nd.tone || "accent");
      if (shape === "decision") pen.poly([[x, y - nh / 2], [x + nw / 2, y], [x, y + nh / 2], [x - nw / 2, y]], { fill: tc + ".soft", stroke: tc, sw: 1 });
      else if (shape === "ellipse") pen.ellipse(x, y, nw / 2, nh / 2, { fill: tc + ".soft", stroke: tc, sw: 1 });
      else if (shape === "note") pen.rect(x - nw / 2, y - nh / 2, nw, nh, { fill: "mark", stroke: "rule", sw: 0.6 });
      else pen.rect(x - nw / 2, y - nh / 2, nw, nh, { fill: tc + ".soft", stroke: tc, sw: 1, r: shape === "round" ? ctx.th.radius * 3 : ctx.th.radius });
      t2.draw(pen.sub(t2.w ? x - t2.w / 2 : x - nw / 2 + ctx.sp(1.1), y - t2.h / 2));
    });
  };
  return new Item(H, draw, w);
}
var SPIDER = ["accent", "warn", "ok", "danger", "muted"];
var BRANCH_DASH = [null, [5, 2], [1.2, 2], [6, 2, 1.2, 2], [2.5, 2.5]];
function fromData(d, title = "") {
  const kids = (v) => {
    if (isObj(v)) {
      if (has(v, "label") && (has(v, "children") || Object.keys(v).length <= 2)) return [v];
      return Object.entries(v).map(([k, x]) => ({ label: String(k), children: kids(x) }));
    }
    if (Array.isArray(v)) {
      let out = [];
      for (const x of v) {
        if (isObj(x) && has(x, "label")) out.push(x);
        else if (isObj(x) || Array.isArray(x)) out = out.concat(kids(x));
        else out.push({ label: pyStr(x) });
      }
      return out;
    }
    return v === null || v === void 0 || v === "" ? [] : [{ label: pyStr(v) }];
  };
  if (isObj(d) && has(d, "label")) return d;
  if (isObj(d) && Object.keys(d).length === 1) {
    const [[k, v]] = Object.entries(d);
    return { label: String(k), children: kids(v) };
  }
  return { label: title || "Topic", children: kids(d) };
}
function treeOf(b) {
  return b.root !== void 0 && b.root !== null ? b.root : fromData(b.data, plain(b.title || ""));
}
var depthOf = (n, d = 1) => maxOf((n.children || []).map((c) => depthOf(c, d + 1)), d);
var leaves = (n) => n.children && n.children.length ? sum(n.children.map(leaves)) : 1;
function trim(n, d, maxd) {
  const kids = d < maxd ? n.children || [] : [];
  return { label: has(n, "label") ? n.label : "", text: n.text, children: kids.map((c) => trim(c, d + 1, maxd)) };
}
function b_tree(ctx, b, w) {
  const root = treeOf(b);
  let mode = (b.layout || {}).mode || (b.type === "tree" ? "indented" : "sides");
  if (mode === "balloon") mode = "sides";
  if (mode === "indented") return treeIndented(ctx, b, root, w);
  return b_spider(ctx, b, w, root, mode);
}
function treeIndented(ctx, b, root, w) {
  const rows = [];
  const rec = (n, d) => {
    rows.push([d, n]);
    for (const c of n.children || []) rec(c, d + 1);
  };
  rec(root, 0);
  const ind = ctx.sp(2), its = [];
  for (const [d, n] of rows) {
    let mk = d === 0 ? "<b>" + ctx.m(n.label) + "</b>" : ctx.m(n.label);
    if (n.text) mk += ' — <font color="' + ctx.th.hex("muted") + '">' + ctx.m(n.text) + "</font>";
    its.push([d, ctx.text(mk, w - d * ind - ctx.sp(1.5), { raw: true, size: d < 2 ? null : -0.5 })]);
  }
  const gap = ctx.sp(ctx.th.list_gap * 0.7), ys = [];
  let y = 0;
  for (const [, it] of its) {
    ys.push(y);
    y += it.h + gap;
  }
  const parent = {};
  let stack = [];
  rows.forEach(([d], i) => {
    stack = stack.slice(0, d);
    parent[i] = stack.length ? stack[stack.length - 1] : null;
    stack.push(i);
  });
  const draw = (pen) => its.forEach(([d, it], i) => {
    const x = d * ind;
    if (parent[i] !== null) {
      const px = its[parent[i]][0] * ind + ctx.sp(0.5);
      pen.line(px, ys[parent[i]] + its[parent[i]][1].h, px, ys[i] + ctx.body * 0.6, "rule", 0.8);
      pen.line(px, ys[i] + ctx.body * 0.6, x + ctx.sp(0.9), ys[i] + ctx.body * 0.6, "rule", 0.8);
    }
    pen.ellipse(x + ctx.sp(1), ys[i] + ctx.body * 0.6, 1.6, 1.6, { fill: "accent" });
    it.draw(pen.sub(x + ctx.sp(1.5), ys[i]));
  });
  return new Item(Math.max(0, y - gap), draw, w);
}
function b_spider(ctx, b, w, root = null, mode = null) {
  root = root !== null && root !== void 0 ? root : treeOf(b);
  mode = mode || (b.layout || {}).mode || "sides";
  if (mode === "balloon") mode = "sides";
  root = trim(root, 1, parseInt(has(b, "maxDepth") ? b.maxDepth : 5, 10));
  const D2 = depthOf(root) - 1;
  if (D2 < 1) return ctx.text(root.label, w, { bold: true, align: "center" });
  if (mode === "radial") return spiderRadial(ctx, b, w, root, D2);
  const res = spiderSides(ctx, b, w, root, D2);
  return res !== null ? res : treeIndented(ctx, b, root, w);
}
function fitWord(ctx, label, font, sz, avail) {
  const words = splitWs(plain(label));
  if (!words.length) words.push("");
  const floor = Math.max(ctx.minfont, sz * 0.66);
  while (sz > floor && maxOf(words.map((x) => sw2(x, font, sz))) > avail) sz *= 0.95;
  return sz;
}
var lvlSize = (ctx, lvl) => parseFloat(ctx.size(lvl === 1 ? -0.3 : lvl === 2 ? -1 : -1.6));
function spiderSides(ctx, b, w, root, D2) {
  const gx = ctx.sp(1.7), padx = ctx.sp(0.7), pady = ctx.sp(0.45), vgap = ctx.sp(0.8), rsz = parseFloat(ctx.size(0.2));
  const rootw = Math.min(w * 0.27, Math.max(24 * MM, sw2(plain(root.label), ctx.f_bold, rsz) + 2 * padx)), sideW = (w - rootw) / 2 - gx, levelW = (sideW - gx * (D2 - 1)) / D2;
  if (levelW < 20 * MM) return null;
  const measure = (n, lvl, side) => {
    let sz = lvlSize(ctx, lvl);
    const nat = maxOf(plain(n.label).split("\n").map((x) => sw2(x, lvl === 1 ? ctx.f_bold : ctx.f_body, sz)).concat([0])) * 1.12 + 2 * padx, bw = Math.min(levelW, Math.max(nat, 12 * MM)), al = lvl === 1 ? "center" : side > 0 ? "left" : "right";
    sz = fitWord(ctx, n.label, lvl === 1 ? ctx.f_bold : ctx.f_body, sz, bw - 2 * padx - 1);
    const txt = ctx.text(n.label, bw - 2 * padx, { size: sz, bold: lvl === 1, align: al }), kids = (n.children || []).map((c) => measure(c, lvl + 1, side)), nh = txt.h + 2 * pady;
    return { n, lvl, bw, nh, txt, kids, sh: Math.max(nh + vgap, sum(kids.map((k) => k.sh))) };
  };
  const branches = root.children.map((c) => measure(c, 1, 1)), left = [], right = [];
  let lt = 0, rt = 0;
  branches.forEach((m, i) => {
    if (rt <= lt) {
      right.push(i);
      rt += m.sh;
    } else {
      left.push(i);
      lt += m.sh;
    }
  });
  const leftM = left.map((i) => measure(root.children[i], 1, -1)), rightM = right.map((i) => branches[i]);
  const rootTxt = ctx.text(root.label, rootw - 2 * padx, { size: rsz, bold: true, align: "center", color: "paper" });
  const H = Math.max(lt, rt, rootTxt.h + 4 * pady) + vgap, cx = w / 2, recs = [];
  const xin = (side, lvl) => cx + side * (rootw / 2 + gx + (lvl - 1) * (levelW + gx));
  const place = (m, ytop, side, color) => {
    let cy;
    if (m.kids.length) {
      let yy = ytop;
      const cs = [];
      for (const k of m.kids) {
        cs.push(place(k, yy, side, color));
        yy += k.sh;
      }
      cy = (cs[0] + cs[cs.length - 1]) / 2;
    } else cy = ytop + m.sh / 2;
    const xi = xin(side, m.lvl);
    m.bx = side > 0 ? xi : xi - m.bw;
    m.cy = cy;
    m.side = side;
    m.color = color;
    recs.push(m);
    return cy;
  };
  for (const [ms, side, tot] of [[rightM, 1, rt], [leftM, -1, lt]]) {
    let y = (H - tot) / 2;
    for (const m of ms) {
      const color = SPIDER[(side > 0 ? branches.indexOf(m) : left[leftM.indexOf(m)]) % SPIDER.length];
      place(m, y, side, color);
      y += m.sh;
    }
  }
  for (const m of recs) for (const k of m.kids) k.parent = m;
  const draw = (pen) => {
    const hy = H / 2;
    for (const m of recs) {
      const swd = Math.max(0.8, 2.4 - 0.6 * m.lvl);
      let x1, y1;
      if (m.lvl === 1) {
        x1 = cx + m.side * rootw / 2;
        y1 = hy;
      } else {
        const par = m.parent;
        x1 = m.side > 0 ? par.bx + par.bw : par.bx;
        y1 = par.cy;
      }
      const x2 = m.side > 0 ? m.bx : m.bx + m.bw;
      pen.curve(x1, y1, x2, m.cy, m.color + "", swd, ctx.th.patterns ? BRANCH_DASH[SPIDER.indexOf(m.color) % 5] : null);
    }
    pen.rect(cx - rootw / 2, hy - rootTxt.h / 2 - pady * 1.4, rootw, rootTxt.h + pady * 2.8, { fill: "accent", r: ctx.th.radius * 4 });
    rootTxt.draw(pen.sub(cx - rootw / 2 + padx, hy - rootTxt.h / 2));
    for (const m of recs) {
      if (m.lvl === 1) pen.rect(m.bx, m.cy - m.nh / 2, m.bw, m.nh, { fill: m.color + ".soft", stroke: m.color, sw: 1, r: ctx.th.radius * 2.5 });
      else pen.line(m.bx, m.cy + m.nh / 2, m.bx + m.bw, m.cy + m.nh / 2, m.color + ".mid", 0.9);
      m.txt.draw(pen.sub(m.bx + padx, m.cy - m.txt.h / 2));
    }
  };
  return new Item(H, draw, w);
}
function spiderRadial(ctx, b, w, root, D2) {
  const H = Math.min(w * 0.95, 160 * MM), cx = w / 2, cy = H / 2, padx = ctx.sp(0.6), pady = ctx.sp(0.4), bwmax = [w * 0.24, w * 0.22, w * 0.2, w * 0.18, w * 0.16], Rmax = Math.min(w, H) / 2 - ctx.body * 1.2, nodes = [];
  const lay = (n, lvl, a0, a1, color, parent) => {
    const mid = (a0 + a1) / 2;
    let sz = lvlSize(ctx, lvl);
    const nat = sw2(plain(n.label), lvl === 1 ? ctx.f_bold : ctx.f_body, sz) * 1.1 + 2 * padx, bw = Math.min(bwmax[Math.min(lvl - 1, 4)], Math.max(nat, 11 * MM));
    sz = fitWord(ctx, n.label, lvl === 1 ? ctx.f_bold : ctx.f_body, sz, bw - 2 * padx - 1);
    const txt = ctx.text(n.label, bw - 2 * padx, { size: sz, bold: lvl === 1, align: "center" }), r = D2 > 1 ? Rmax * (0.3 + 0.7 * (lvl - 1) / Math.max(1, D2 - 1)) : Rmax * 0.65;
    const rec = { n, lvl, x: cx + r * Math.cos(mid) * 1.08, y: cy + r * Math.sin(mid), bw, txt, color, parent };
    rec.x = Math.min(Math.max(rec.x, bw / 2 + 1), w - bw / 2 - 1);
    rec.y = Math.min(Math.max(rec.y, txt.h / 2 + pady + 1), H - txt.h / 2 - pady - 1);
    nodes.push(rec);
    const tot2 = sum((n.children || []).map(leaves)) || 1;
    let a2 = a0;
    for (const c of n.children || []) {
      const span2 = (a1 - a0) * leaves(c) / tot2;
      lay(c, lvl + 1, a2, a2 + span2, color, rec);
      a2 += span2;
    }
  };
  let tot = sum(root.children.map(leaves)) || 1, a = -Math.PI / 2;
  root.children.forEach((c, i) => {
    const span2 = 2 * Math.PI * leaves(c) / tot;
    lay(c, 1, a, a + span2, SPIDER[i % SPIDER.length], null);
    a += span2;
  });
  const rsz = parseFloat(ctx.size(0.2)), rw = Math.min(w * 0.26, Math.max(24 * MM, sw2(plain(root.label), ctx.f_bold, rsz) + 2 * padx)), rtxt = ctx.text(root.label, rw - 2 * padx, { size: rsz, bold: true, align: "center", color: "paper" });
  const draw = (pen) => {
    for (const m of nodes) {
      const [px, py] = m.parent ? [m.parent.x, m.parent.y] : [cx, cy];
      pen.line(px, py, m.x, m.y, m.lvl > 1 ? m.color + ".mid" : m.color, Math.max(0.8, 2.4 - 0.6 * m.lvl));
    }
    pen.rect(cx - rw / 2, cy - rtxt.h / 2 - pady * 1.4, rw, rtxt.h + pady * 2.8, { fill: "accent", r: ctx.th.radius * 4 });
    rtxt.draw(pen.sub(cx - rw / 2 + padx, cy - rtxt.h / 2));
    for (const m of nodes) {
      const bh = m.txt.h + 2 * pady;
      pen.rect(m.x - m.bw / 2, m.y - bh / 2, m.bw, bh, { fill: m.lvl === 1 ? m.color + ".soft" : "paper", stroke: m.lvl === 1 ? m.color : m.color + ".mid", sw: m.lvl === 1 ? 1 : 0.7, r: ctx.th.radius * 2.5 });
      m.txt.draw(pen.sub(m.x - m.bw / 2 + padx, m.y - m.txt.h / 2));
    }
  };
  return new Item(H, draw, w);
}
var ICONS = { star: "★", check: "✓", cross: "✗", warn: "⚠", pencil: "✎", arrow: "→", bulb: "☀", heart: "♥", info: "i", flag: "⚑" };
function b_canvas(ctx, b, w) {
  const norm2 = b.units === "norm";
  let cw = parseLen(b.width, { pct: w, em: ctx.body, dflt: w });
  cw = Math.min(cw, w);
  const ch = parseLen(b.height, { em: ctx.body, dflt: cw * 0.6 });
  const L2 = (v, axis) => {
    if (v === null || v === void 0) return null;
    if (norm2) return parseFloat(v) * (axis === "x" ? cw : ch);
    return parseLen(v, { pct: axis === "x" ? cw : ch, em: ctx.body, dflt: 0 });
  };
  const shapes = b.shapes, byid = {};
  for (const s of shapes) if (s.id) byid[s.id] = s;
  const boxOf = (s) => [L2(s.x, "x") || 0, L2(s.y, "y") || 0, L2(s.w, "x") || 0, L2(s.h, "y") || 0];
  const anchor = (ref) => {
    const r = ref.replace(/:/g, "."), k = r.indexOf("."), sid = k < 0 ? r : r.slice(0, k), side = k < 0 ? "" : r.slice(k + 1), s = byid[sid];
    if (!s) return [0, 0];
    const [x, y, ww, hh] = boxOf(s);
    return { top: [x + ww / 2, y], bottom: [x + ww / 2, y + hh], left: [x, y + hh / 2], right: [x + ww, y + hh / 2] }[side] || [x + ww / 2, y + hh / 2];
  };
  const draw = (pen) => {
    pen.rect(0, 0, cw, ch, { stroke: "rule", sw: ctx.th.hair });
    const order = sortedBy(shapes, (s) => (s.style || {}).layer === "behind" ? 0 : 1);
    for (const s of order) {
      const st = s.style || {}, t = s.type;
      const [x, y, ww, hh] = boxOf(s);
      let fill = st.fill || null, stroke = has(st, "stroke") ? st.stroke : !fill ? "ink" : null;
      const swd = parseLen(has(st, "strokeWidth") ? st.strokeWidth : "0.5pt", { dflt: 0.5 });
      if (st.tone) {
        fill = fill || toneC2(ctx, st.tone) + ".soft";
        stroke = stroke || toneC2(ctx, st.tone);
      }
      const dash = st.dash ? splitWs(st.dash).map(parseFloat) : null, c = pen.c;
      c.saveState();
      if (st.opacity !== void 0 && st.opacity !== null) {
        c.setFillAlpha(parseFloat(st.opacity));
        c.setStrokeAlpha(parseFloat(st.opacity));
      }
      let p2, x0, y0;
      if (st.rotate) {
        c.translate(pen.x + x + ww / 2, pen.y - y - hh / 2);
        c.rotate(-st.rotate);
        p2 = new Pen(c, -ww / 2, hh / 2, pen.th, pen.stats);
        x0 = y0 = 0;
      } else {
        p2 = pen;
        x0 = x;
        y0 = y;
      }
      const rad = parseFloat(has(st, "radius") ? st.radius : 2) * MM;
      if (["rect", "roundRect", "banner", "ribbon", "badge", "stamp", "highlighter", "bracket", "brace"].includes(t)) {
        if (t === "highlighter") {
          fill = fill || "mark";
          stroke = null;
        }
        p2.rect(x0, y0, ww, hh, { fill, stroke, sw: swd, r: ["roundRect", "badge", "banner", "ribbon"].includes(t) ? rad : 0, dash });
        if (t === "bracket" || t === "brace") p2.line(x0, y0, x0, y0 + hh, "ink", swd * 2);
      } else if (t === "ellipse") p2.ellipse(x0 + ww / 2, y0 + hh / 2, ww / 2, hh / 2, { fill, stroke, sw: swd, dash });
      else if (t === "line" || t === "arrow") {
        const x2 = L2(s.x2, "x") || 0, y2 = L2(s.y2, "y") || 0;
        if (t === "arrow") p2.arrow(x, y, x2, y2, stroke || "ink", swd, 4, dash, s.heads === "both");
        else p2.line(x, y, x2, y2, stroke || "ink", swd, dash);
      } else if (t === "polyline" || t === "polygon") {
        const pts = (s.points || []).map(([a, b_]) => norm2 ? [a * cw, b_ * ch] : [a * MM, b_ * MM]);
        if (pts.length > 1) p2.poly(pts, { fill: t === "polygon" ? fill : null, stroke: stroke || "ink", sw: swd, close: t === "polygon", dash });
      } else if (t === "connector") {
        const a = anchor(s.from), z = anchor(s.to), route = s.route || "straight";
        let mid;
        if (route === "orthogonal") {
          mid = (a[0] + z[0]) / 2;
          p2.poly([a, [mid, a[1]], [mid, z[1]], z], { stroke: stroke || "ink", sw: swd, close: false });
        } else p2.arrow(a[0], a[1], z[0], z[1], stroke || "ink", swd, 4, dash, s.heads === "both");
        if (s.route === "orthogonal" && s.heads !== "none") p2.arrow(mid, z[1], z[0], z[1], stroke || "ink", swd);
      } else if (t === "icon") p2.text(x0 + ww / 2, y0 + (hh || ctx.body * 1.5), fallback(ICONS[s.name] || "•"), ctx.f_bold, Math.max(hh, ctx.body * 1.5) * 0.9, stroke || "accent", "c");
      else if (t === "image" && s.asset) {
        try {
          c.drawImage(loadImage(ctx.project.assetBytes(s.asset)), pen.x + x, pen.y - y - hh, ww, hh);
        } catch (e) {
          throw new SmgenError("canvas image: " + e.message, 5, "E_ASSET_MISSING");
        }
      }
      if (s.text !== void 0 && s.text !== null || ["banner", "ribbon", "badge", "stamp", "watermark"].includes(t)) {
        const tt = plain(has(s, "text") ? s.text : "");
        let sz = s.size ? ctx.size(s.size) : ctx.size(null);
        if (t === "watermark") {
          c.setFillAlpha(0.12);
          sz = ctx.size(4);
        }
        const col = st.color || (fill && (fill === "accent" || fill === "ink") ? "paper" : "ink");
        p2.text(x0 + (ww ? ww / 2 : 0), y0 + (hh ? hh / 2 + sz * 0.33 : sz), fallback(tt), ["banner", "badge", "stamp"].includes(t) ? ctx.f_bold : ctx.f_body, sz, col, ww ? "c" : "l");
      }
      c.restoreState();
    }
  };
  return new Item(ch, draw, cw);
}
Object.assign(BUILDERS, { timeline: b_timeline, cycle: b_cycle, venn: b_venn, quadrant: b_quadrant, chart: b_chart, graph: b_graph, tree: b_tree, mindmap: b_tree, spider: b_spider, canvas: b_canvas });

// src/engine.js
var PAGES = { a4: [595.2756, 841.8898], a5: [419.5276, 595.2756], a3: [841.8898, 1190.5512], letter: [612, 792], legal: [612, 1008], b5: [498.9, 708.7] };
var BUILTIN_VARIANTS = { audience: ["student", "teacher"], color: ["color", "mono"], paper: ["a4", "letter"], theme: ["dyslexia", "ink-saver"] };
var GAP_UNITS = 1.5;
var BOX_PAD_UNITS = 0.75;
var AUTO_SPAN = /* @__PURE__ */ new Set(["paragraph", "bullets", "numbered", "callout", "steps", "terms", "kv", "qa", "quote", "checklist", "proscons", "comparison", "cheatTable", "objectives", "outline"]);
var WIDE_DEFAULT = /* @__PURE__ */ new Set(["answerKey", "glossary", "index", "toc"]);
var NOBOX = /* @__PURE__ */ new Set(["heading", "divider", "spacer", "pageBreak", "caption", "footnote", "_sources", "callout", "summaryBox", "objectives", "card", "formulaCard", "workedExample", "glossary", "answerKey", "frame", "flashcards", "tileGrid", "mnemonic", "ladder", "comparison", "cheatTable", "kv", "tracker", "code", "canvas", "toc", "proscons", "matching"]);
var Opts = class {
  constructor(kw = {}) {
    Object.assign(this, { variants: [], answers: null, density: "auto", pages: null, draft: false, seed: 0, boxes: null, fill: null, polish: null, columns: null, contents: null, key_page: null, profile: "default", backend: "native", theme_sync: null, overrides: null }, kw);
  }
};
function parsePage(doc, variants, colsOverride = null) {
  const pg = doc.page || {};
  let size = has(pg, "size") ? pg.size : "a4";
  if (variants.includes("paper:letter")) size = "letter";
  if (variants.includes("paper:a4")) size = "a4";
  const m = /^\s*(\S+)\s*[x×]\s*(\S+?)\s*$/.exec(String(size));
  let W, H;
  if (has(PAGES, String(size).toLowerCase())) [W, H] = PAGES[String(size).toLowerCase()];
  else if (m) {
    W = parseLen(m[1], { dflt: 595 });
    H = parseLen(m[2], { dflt: 842 });
  } else [W, H] = PAGES.a4;
  if (pg.orientation === "landscape" && W < H) [W, H] = [H, W];
  let mg = has(pg, "margins") ? pg.margins : "12mm";
  mg = Array.isArray(mg) ? mg : isStr(mg) ? mg.trim().split(/\s+/) : [mg];
  const mv = mg.map((x) => parseLen(x, { dflt: 34 }));
  let t, r, b, l;
  if (mv.length === 1) [t, r, b, l] = [mv[0], mv[0], mv[0], mv[0]];
  else if (mv.length === 2) [t, r, b, l] = [mv[0], mv[1], mv[0], mv[1]];
  else if (mv.length === 3) [t, r, b, l] = [mv[0], mv[1], mv[2], mv[1]];
  else [t, r, b, l] = mv.slice(0, 4);
  const cfg = has(pg, "columns") ? pg.columns : 1, base = cfg === "auto" ? 3 : parseInt(cfg, 10);
  return { W, H, top: t, right: r, bottom: b, left: l, cols: Number.isInteger(colsOverride) ? colsOverride : base, orig_cols: base, gutter: parseLen(has(pg, "gutter") ? pg.gutter : "5mm", { dflt: 14 }), gap: has(pg, "gap") ? parseLen(pg.gap, { dflt: null }) : null, pad: has(pg, "boxPadding") ? parseLen(pg.boxPadding, { dflt: null }) : null, header: pg.header || null, footer: pg.footer || null };
}
function* strGen(v) {
  if (isStr(v)) yield v;
  else if (Array.isArray(v)) for (const x of v) yield* strGen(x);
  else if (isObj(v)) {
    for (const [k, x] of Object.entries(v)) if (!["children", "style", "layout", "when"].includes(k)) yield* strGen(x);
  }
}
function stringsOf(b) {
  const out = [];
  for (const [k, v] of Object.entries(b)) {
    if (["id", "type", "asset", "dataRef", "over", "ref", "url"].includes(k)) continue;
    for (const s of strGen(v)) out.push(s);
  }
  return out;
}
var Prep = class {
  constructor(project, opts = null) {
    this.opts = opts || new Opts();
    this.project = project;
    this.seed = this.opts.seed;
    const d = normalize(project.doc);
    assignIds(d);
    this.doc = d;
    this.appearance = applyAppearance(d, this.opts);
    this.vars = this._variants(d);
    this.theme = new Theme(d.theme, { mono: this.vars_flat.includes("color:mono"), dyslexia: this.vars_flat.includes("theme:dyslexia"), project, ink_saver: this.vars_flat.includes("theme:ink-saver") });
    this.fonts = new FontBook();
    const fit2 = d.fit || {};
    this.min_font = parseLen(fit2.minFont, { dflt: null }) || parseLen((this.theme.print || {}).minFont, { dflt: null }) || 6.5;
    this.policy = this.opts.answers || (d.answers || {}).policy || "key";
    if (this.opts.answers === null && this.vars.audience === "teacher") this.policy = "inline";
    this.source_ids = ((d.meta || {}).sources || []).map((s) => s.id);
    this.columns_tried = null;
    this.geom = parsePage(d, this.vars_flat, Number.isInteger(this.opts.columns) ? this.opts.columns : null);
    const g = this.geom, N = g.cols;
    g.colw = (g.W - g.left - g.right - (N - 1) * g.gutter) / N;
    g.hh = g.header ? this.theme.body_pt * 2.2 : 0;
    g.fh = g.footer ? this.theme.body_pt * 2.2 : 0;
    g.bw = g.W - g.left - g.right;
    g.bh = g.H - g.top - g.bottom - g.hh - g.fh;
    let blocks = expandBlocks(d.blocks, project);
    blocks = normalize({ blocks }).blocks;
    assignIds({ blocks });
    blocks = pruneWhen(blocks, this.varsData());
    blocks = flattenSections(blocks);
    this.byid = {};
    this.terms_seen = /* @__PURE__ */ new Set();
    this.page_of = /* @__PURE__ */ new Map();
    this.page_version = 0;
    this.cache = /* @__PURE__ */ new Map();
    this.wb = /* @__PURE__ */ new Set();
    this.links_wanted = /* @__PURE__ */ new Set();
    this.dead_links = /* @__PURE__ */ new Set();
    this._prepass(blocks);
    this.flow = blocks;
    this.has_glossary = walkFlat(this.flow).some((b) => b.type === "glossary");
    this.key_own = this.opts.key_page !== null && this.opts.key_page !== void 0 ? this.opts.key_page : (d.answers || {}).keyPage === "own";
    this._contentsSetup();
    if (["key", "rotate180"].includes(this.policy) && this.answer_entries.length && !walkFlat(this.flow).some((b) => b.type === "answerKey")) this.flow.push({ type: "answerKey", id: "_key", layout: { span: "full", priority: 2 }, from: "auto" });
    if (this.usesSources()) this.flow.push({ type: "_sources", id: "_sources", layout: { span: "full", priority: 3 } });
    this.key_id = null;
    if (this.answer_entries.length && this.policy !== "hidden") {
      const k = walkFlat(this.flow).find((b) => b.type === "answerKey");
      this.key_id = k ? k.id : null;
    }
    for (const b of this.flow) if (!has(this.byid, b.id)) this.byid[b.id] = b;
    this.title = (d.meta || {}).title || "SMgen sheet";
    this.fill = this.opts.fill !== null && this.opts.fill !== void 0 ? this.opts.fill : !!(d.fit || {}).fill;
    this.polish = this.opts.polish !== null && this.opts.polish !== void 0 ? !!this.opts.polish : (d.fit || {}).polish !== false;
    this.shuffle_window = has(d.fit || {}, "shuffleWindow") ? d.fit.shuffleWindow : 3;
    this.auto_span = (d.fit || {}).autoSpan !== false;
    const pb = has(d.page || {}, "boxes") ? d.page.boxes : true;
    this.boxes = this.opts.boxes !== null && this.opts.boxes !== void 0 ? this.opts.boxes : !(pb === false || pb === "none");
  }
  _variants(d) {
    const dv = d.variants || {};
    const known = { audience: (dv.audience || BUILTIN_VARIANTS.audience).slice(), color: (dv.color || BUILTIN_VARIANTS.color).slice(), paper: BUILTIN_VARIANTS.paper, theme: BUILTIN_VARIANTS.theme };
    const res = { audience: known.audience[0], color: known.color[0], paper: (d.page || {}).size || "a4" };
    this.vars_flat = [];
    for (const v of this.opts.variants) {
      const hit = Object.keys(known).filter((k) => known[k].includes(v));
      if (!hit.length) throw new SmgenError("unknown variant '" + v + "' (known: " + [...new Set(Object.values(known).flat())].sort().join(", ") + ")", EXIT.USAGE, "E_USAGE");
      res[hit[0]] = v;
      this.vars_flat.push(hit[0] + ":" + v);
    }
    for (const k of ["audience", "color"]) {
      const s = k + ":" + res[k];
      if (!this.vars_flat.includes(s)) this.vars_flat.push(s);
    }
    return res;
  }
  varsData() {
    return { variant: this.vars, meta: this.doc.meta || {}, page: this.doc.page || {}, answers: { policy: this.policy } };
  }
  usesSources() {
    if (!((this.doc.meta || {}).sources || []).length) return false;
    const re = new RegExp("\\[(S\\d+|" + this.source_ids.map(escapeRe).join("|") + ")\\]");
    return walkFlat(this.flow).some((b) => stringsOf(b).some((s) => re.test(s)));
  }
  _prepass(blocks) {
    this.hnum = /* @__PURE__ */ new Map();
    this.fnum = /* @__PURE__ */ new Map();
    this.headings = [];
    const cnt = [0, 0, 0, 0];
    let fn = 0;
    this.terms_by_block = /* @__PURE__ */ new Map();
    this.term_defs = /* @__PURE__ */ new Map();
    const order = [];
    for (const b of walkFlat(blocks)) {
      this.byid[b.id] = b;
      const t = b.type;
      if (t === "heading") {
        const lv = parseInt(has(b, "level") ? b.level : 2, 10);
        cnt[lv - 1]++;
        for (let k = lv; k < 4; k++) cnt[k] = 0;
        this.hnum.set(b.id, cnt.slice(0, lv).filter((x) => x).join(".") || String(cnt[lv - 1]));
        this.headings.push([lv, b.text, b.id]);
      }
      if (t === "formula" && b.numbered) {
        fn++;
        this.fnum.set(b.id, fn);
      }
      if (t === "terms") for (const it of b.items || []) this.term_defs.set(plain(it.term).toLowerCase(), it.def);
      let ts = [];
      for (const s of stringsOf(b)) ts = ts.concat(termsIn(s));
      if (ts.length) {
        this.terms_by_block.set(b.id, ts);
        for (const x of ts) if (!order.includes(x)) order.push(x);
      }
    }
    this.term_order = order;
    for (const [k, v] of Object.entries((this.doc.defs || {}).glossary || {})) if (!this.term_defs.has(k.toLowerCase())) this.term_defs.set(k.toLowerCase(), v);
    [this.labels, this.answer_entries] = collectAnswers(blocks, this.seed);
    const refs = /* @__PURE__ */ new Set();
    for (const b of walkFlat(blocks)) {
      for (const s of stringsOf(b)) for (const r of eqrefsIn(s)) refs.add(r);
      for (const u of b.uses || []) refs.add(u);
    }
    let nEq = 0;
    for (const b of walkFlat(blocks)) if ((b.type === "formula" || b.type === "formulaCard") && (b.numbered || refs.has(b.id))) {
      nEq++;
      this.fnum.set(b.id, nEq);
    }
  }
  short_label(rid) {
    const b = this.byid[rid];
    if (!b) return rid;
    for (const k of ["text", "title", "caption"]) if ((isStr(b[k]) || Array.isArray(b[k])) && b[k] && b[k].length) return [...plain(b[k])].slice(0, 40).join("");
    return rid;
  }
  glossary_entries(includeUnused, sortBy) {
    let ents = this.term_order.map((t) => [t, this.term_defs.has(t.toLowerCase()) ? this.term_defs.get(t.toLowerCase()) : ""]);
    if (includeUnused) {
      const seen = new Set(this.term_order.map((t) => t.toLowerCase()));
      for (const [k, v] of this.term_defs) if (!seen.has(k)) ents.push([k, v]);
    }
    if (sortBy !== "order") ents = sortedBy(ents, (e) => e[0].toLowerCase());
    return ents;
  }
  index_entries() {
    return sortedBy(this.term_order, (t) => t.toLowerCase()).map((t) => {
      const seen = /* @__PURE__ */ new Set(), pl = [];
      for (const [bid, ts] of this.terms_by_block) {
        const pg = this.page_of.get(bid);
        if (ts.includes(t) && pg && !seen.has(pg)) {
          seen.add(pg);
          pl.push([pg, bid]);
        }
      }
      pl.sort((a, b) => cmpKey(a, b));
      return [t, pl];
    });
  }
  _contentsSetup() {
    let pc = has(this.doc.page || {}, "contents") ? this.doc.page.contents : false;
    if (this.opts.contents !== null && this.opts.contents !== void 0) pc = this.opts.contents;
    this.contents_cfg = null;
    this.toc_id = null;
    this.contents_own = false;
    const existing = walkFlat(this.flow).find((b) => b.type === "toc");
    if (existing) this.toc_id = existing.id;
    if (pc === false || pc === null || pc === void 0 || pc === "off") return;
    const cfg = { mode: "always", checklist: true, depth: 2, minPages: 3, title: "Contents", ownPage: true, cols: null };
    if (pc === "auto") cfg.mode = "auto";
    else if (isObj(pc)) Object.assign(cfg, pc);
    this.contents_cfg = cfg;
    if (!existing && cfg.mode === "always") this.insert_contents();
  }
  insert_contents() {
    const cfg = this.contents_cfg, blk = { type: "toc", id: "_toc", checklist: cfg.checklist, depth: cfg.depth, title: cfg.title, layout: { span: "full", priority: 1 } };
    if (cfg.cols) blk.cols = cfg.cols;
    this.flow.unshift(blk);
    this.byid._toc = blk;
    this.toc_id = "_toc";
    this.contents_own = !!(has(cfg, "ownPage") ? cfg.ownPage : true);
    this.page_version++;
  }
  needs_two_pass() {
    return walkFlat(this.flow).some((b) => ["toc", "miniToc", "index"].includes(b.type) || stringsOf(b).some((s) => s.includes("@page(")));
  }
  ctx_for(density, scale) {
    const k = "ctx|" + density + "|" + pyRound(scale, 3);
    if (!this.cache.has(k)) this.cache.set(k, new Ctx(this, density, scale));
    return this.cache.get(k);
  }
  item(b, w, density, scale) {
    const k = [b.id, pyRound(w, 1), density, pyRound(scale, 3), this.page_version].join("|");
    if (!this.cache.has(k)) {
      const ctx = this.ctx_for(density, scale), lb = (b.layout || {}).box, framed = lb !== void 0 && lb !== null ? lb : this.boxes && !NOBOX.has(b.type);
      if (framed) {
        const gp = this.geom.pad, bp = gp !== null && gp !== void 0 ? Math.max(0, gp) * ctx.dens.space * (0.55 + 0.45 * ctx.scale) : ctx.sp(BOX_PAD_UNITS), inner = buildBlock(ctx, b, w - 2 * bp);
        if (inner.h <= 0) this.cache.set(k, inner);
        else {
          const h = inner.h + 2 * bp;
          this.cache.set(k, new Item(h, (pen) => {
            pen.rect(0, 0, w, h, { stroke: "muted.mid", sw: this.theme.hair * 1.4, r: this.theme.radius * 0.5 });
            inner.draw(pen.sub(bp, bp));
          }, w, inner.bm));
        }
      } else this.cache.set(k, buildBlock(ctx, b, w));
    }
    return this.cache.get(k);
  }
};
var LState = class _LState {
  constructor(density = "comfortable") {
    this.density = density;
    this.shrink = {};
    this.dropped = /* @__PURE__ */ new Set();
    this.grow = 1;
    this.gapmul = 1;
    this.polish = false;
  }
  copy() {
    const s = new _LState(this.density);
    s.shrink = Object.assign({}, this.shrink);
    s.dropped = new Set(this.dropped);
    s.grow = this.grow;
    s.gapmul = this.gapmul;
    s.polish = this.polish;
    return s;
  }
};
var Layout = class {
  constructor() {
    this.pages = [];
    this.placed = /* @__PURE__ */ new Map();
    this.oversize = [];
    this.errors = [];
  }
  get npages() {
    return this.pages.length;
  }
  page_used(i) {
    return this.pages.length ? Math.max(...this.pages[i].y) : 0;
  }
  overflow_mm(target) {
    let s = 0;
    for (let i = target; i < this.npages; i++) s += this.page_used(i);
    return s / MM;
  }
};
function spanOf(lay, N, orig = null) {
  const s = has(lay, "span") ? lay.span : 1;
  if (s === "full" || lay.region === "banner") return N;
  let v = parseInt(s, 10);
  if (orig && orig !== N) v = pyRound(v * N / orig);
  return Math.max(1, Math.min(v, N));
}
function settleLayout(lay, N, gap, tol, cap) {
  const stats = { snapped: 0, stretched: 0, snapPt: 0, stretchPt: 0, residPt: 0, reverted: 0, stagger: 0 };
  for (const pg of lay.pages) {
    if (!pg.pl.length) continue;
    if (pg.pl.some((p) => p.oversize)) {
      for (const p of pg.pl) p.locked = true;
      continue;
    }
    const cm = /* @__PURE__ */ new Map();
    for (const p of pg.pl) {
      const k = p.grp || p;
      let c = cm.get(k);
      if (!c) {
        c = { c0: p.col, span: p.span, ps: [], y: p.y, b: p.y + p.h, off: 0, lock: false, seq: cm.size, iv: null, idx: 0 };
        cm.set(k, c);
      }
      c.ps.push(p);
      c.y = Math.min(c.y, p.y);
      c.b = Math.max(c.b, p.y + p.h);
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
        run.forEach((c, i) => {
          c.iv = iv;
          c.idx = i;
        });
        ivs.push(iv);
        run = [];
      };
      for (const c of s) {
        if (c.span > 1) close(c);
        else run.push(c);
      }
      close(null);
    }
    const top = (c) => c.y + c.off;
    const singles = cells.filter((c) => c.span === 1 && c.iv).sort((a, b) => b.y - a.y || b.seq - a.seq);
    for (const A of singles) {
      let best = null;
      for (const B2 of cells) {
        if (B2 === A || B2.c0 <= A.c0 && A.c0 < B2.c0 + B2.span) continue;
        const d2 = top(B2) - top(A);
        if (d2 >= -1e-6 && d2 <= tol && (best === null || d2 < best.d)) best = { B: B2, d: d2 };
      }
      if (!best) continue;
      const { B, d } = best, iv = A.iv;
      if (d <= 0.05) {
        A.lock = true;
        B.lock = true;
        continue;
      }
      const need = A.off + d;
      let ok = need <= iv.S + 1e-6;
      for (let j = A.idx + 1; j < iv.cells.length && ok; j++) if (iv.cells[j].off < need && iv.cells[j].lock) ok = false;
      if (!ok) continue;
      A.off = need;
      for (let j = A.idx + 1; j < iv.cells.length; j++) iv.cells[j].off = Math.max(iv.cells[j].off, need);
      A.lock = true;
      B.lock = true;
      stats.snapped++;
      stats.snapPt += d;
    }
    for (const iv of ivs) {
      const cs = iv.cells, m = cs.length, fx2 = [];
      for (let i = 0; i < m; i++) if (i === 0 || cs[i].lock) fx2.push(i);
      for (let s = 0; s + 1 < fx2.length; s++) {
        const a = fx2[s], b = fx2[s + 1];
        for (let i = a + 1; i < b; i++) cs[i].off = cs[a].off + (cs[b].off - cs[a].off) * (i - a) / (b - a);
      }
      const f = fx2[fx2.length - 1], n = m - 1 - f;
      if (n > 0) {
        const e = Math.max(0, Math.min((iv.S - cs[f].off) / n, (cap - 1) * gap));
        for (let i = f + 1; i < m; i++) cs[i].off = cs[f].off + e * (i - f);
      }
      if (cs[m - 1].off - cs[0].off > 0.05) stats.stretched++;
      stats.stretchPt += cs[m - 1].off - cs[0].off;
      stats.residPt += Math.max(0, iv.S - cs[m - 1].off);
    }
    let bad = false;
    for (const s of stacks) for (let i = 1; i < s.length && !bad; i++) if (s[i].y + s[i].off - (s[i - 1].b + s[i - 1].off) < Math.min(s[i].y - s[i - 1].b, gap) - 0.02) bad = true;
    if (!bad && cells.some((c) => c.b + c.off > extent + 0.02)) bad = true;
    if (bad) {
      stats.reverted++;
      for (const c of cells) c.off = 0;
    }
    for (const c of cells) if (c.y + c.off > 0.6 && !cells.some((d) => d !== c && (d.c0 >= c.c0 + c.span || c.c0 >= d.c0 + d.span) && Math.abs(d.y + d.off - (c.y + c.off)) < 0.6)) stats.stagger++;
    for (const c of cells) for (const p of c.ps) {
      p.y += c.off;
      p.dy = c.off;
      p.locked = true;
    }
  }
  return stats;
}
function runLayout(prep, st) {
  const g = prep.geom, N = g.cols, colw = g.colw, gut = g.gutter, H = g.bh, gap = Math.max(0, g.gap !== null ? g.gap : prep.theme.unit_pt * GAP_UNITS) * DENSITY[st.density].space * st.gapmul;
  const blocks = prep.flow.filter((b) => !st.dropped.has(b.id));
  let units = [], i = 0;
  while (i < blocks.length) {
    const grp = [blocks[i]];
    while ((grp[grp.length - 1].layout || {}).keep === "with-next" && i + grp.length < blocks.length) grp.push(blocks[i + grp.length]);
    i += grp.length;
    units.push(grp);
  }
  const tail = units.filter((u) => (u[0].type === "answerKey" || u[0].type === "_sources") && (u[0].placement || "last-page") === "last-page");
  units = units.filter((u) => !tail.includes(u)).concat(tail);
  const eff = (bb) => {
    const l = Object.assign({}, bb.layout || {});
    if (!has(l, "span") && WIDE_DEFAULT.has(bb.type)) l.span = "full";
    return l;
  };
  const memo = /* @__PURE__ */ new Map(), spanSel = /* @__PURE__ */ new Map();
  const baseSpan = (u) => Math.max(...u.map((bb) => spanOf(eff(bb), N, g.orig_cols)));
  const prepUnit = (u) => {
    const span2 = spanSel.has(u) ? spanSel.get(u) : baseSpan(u);
    let m = memo.get(u);
    if (!m) memo.set(u, m = /* @__PURE__ */ new Map());
    if (m.has(span2)) return m.get(span2);
    const first = u[0], w = span2 * colw + (span2 - 1) * gut;
    const items = u.map((b) => [b, prep.item(b, w, st.density, (has(st.shrink, b.id) ? st.shrink[b.id] : 1) * st.grow)]).filter(([, it]) => it.h > 0);
    const r = items.length ? { first, span: span2, w, items, h: sum(items.map(([, it]) => it.h)) + gap * (items.length - 1) } : null;
    m.set(span2, r);
    return r;
  };
  const place = (order) => {
    const lay2 = new Layout(), newPage = () => lay2.pages.push({ y: new Array(N).fill(0), pl: [] });
    newPage();
    let force = false;
    const putItems = (pg, pu, c, top, why, over) => {
      let y = top;
      for (const [b, it] of pu.items) {
        const p = { id: b.id, blk: b, item: it, grp: pu, page: lay2.pages.length - 1, col: c, span: pu.span, x: c * (colw + gut), y, w: pu.w, h: it.h, scale: has(st.shrink, b.id) ? st.shrink[b.id] : 1, grow: st.grow, why, oversize: over };
        pg.pl.push(p);
        lay2.placed.set(b.id, p);
        y += it.h + gap;
      }
    };
    const done = /* @__PURE__ */ new Set();
    const backfill = (pg, ui, c, span2, top) => {
      for (let guard = 0; guard < 64; guard++) {
        let found = null;
        for (let vj2 = ui + 1; vj2 < order.length && !found; vj2++) {
          if (done.has(vj2)) continue;
          const v = order[vj2], vf = v[0], vl = vf.layout || {};
          if (vf.type === "pageBreak" || vl.break === "before" || vl.break === "after" || vf.id === prep.toc_id) break;
          if (tail.includes(v) || vl.region === "side" || vf.type === "answerKey" && prep.key_own) continue;
          const pv2 = prepUnit(v);
          if (!pv2 || pv2.span > span2) continue;
          let bt = null, bc = -1;
          for (let cc2 = c; cc2 <= c + span2 - pv2.span; cc2++) {
            const t2 = Math.max(...pg.y.slice(cc2, cc2 + pv2.span));
            if (t2 + pv2.h + gap <= top + 0.5 && (bt === null || t2 < bt)) {
              bt = t2;
              bc = cc2;
            }
          }
          if (bt !== null) found = [vj2, pv2, bc, bt];
        }
        if (!found) return;
        const [vj, pv, cc, t] = found;
        done.add(vj);
        putItems(pg, pv, cc, t, "backfilled into gap beside a wider block", false);
        for (let k = cc; k < cc + pv.span; k++) pg.y[k] = Math.min(H, t + pv.h + gap);
      }
    };
    for (let ui = 0; ui < order.length; ui++) {
      if (done.has(ui)) continue;
      const u = order[ui], first = u[0], fl2 = Object.assign({}, first.layout || {});
      if (!has(fl2, "span") && WIDE_DEFAULT.has(first.type)) fl2.span = "full";
      if (first.type === "answerKey" && prep.key_own) fl2.break = "before";
      if (first.id === prep.toc_id && prep.contents_own) fl2.break = "after";
      if (first.type === "pageBreak") {
        force = true;
        continue;
      }
      const pu = prepUnit(u);
      if (!pu) continue;
      const { span: span2, h } = pu;
      let pg = lay2.pages[lay2.pages.length - 1];
      if ((force || fl2.break === "before") && pg.y.some((v) => v)) {
        newPage();
        pg = lay2.pages[lay2.pages.length - 1];
      }
      force = fl2.break === "after";
      let why = null, cands = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        cands = [];
        for (let c2 = 0; c2 <= N - span2; c2++) {
          if (fl2.region === "side" && c2 + span2 !== N) continue;
          const top2 = Math.max(...pg.y.slice(c2, c2 + span2));
          if (top2 + h <= H + 0.5) cands.push([top2, c2]);
        }
        if (cands.length) break;
        if (!pg.y.some((v) => v)) break;
        newPage();
        pg = lay2.pages[lay2.pages.length - 1];
        why = "new page: no column span fit remaining space";
      }
      let top, c, over;
      if (cands.length) {
        [top, c] = minBy(cands, (x) => x);
        why = why || "lowest feasible top among " + cands.length + " candidate column start(s)";
        over = false;
      } else {
        c = fl2.region === "side" ? N - span2 : 0;
        top = 0;
        over = true;
        why = "oversize: taller than page body (" + (h / MM).toFixed(1) + "mm > " + (H / MM).toFixed(1) + "mm)";
        lay2.oversize.push(first.id);
        if ((fl2.fit || "shrink") === "error") lay2.errors.push(first.id);
      }
      if (!over && span2 > 1 && !fl2.break) backfill(pg, ui, c, span2, top);
      putItems(pg, pu, c, top, why, over);
      const end = !over ? Math.min(H, top + h + gap) : H;
      for (let k = c; k < c + span2; k++) pg.y[k] = end;
    }
    if (lay2.pages.length && !lay2.pages[lay2.pages.length - 1].pl.length && lay2.pages.length > 1) lay2.pages.pop();
    return lay2;
  };
  let lay;
  if (!st.polish) lay = place(units);
  else {
    const win = prep.shuffle_window, tol = Math.min(gap, prep.theme.unit_pt * 1.2), cap = 2;
    const fixedU = (u) => {
      const f = u[0], l = f.layout || {}, pu = prepUnit(u);
      return f.type === "pageBreak" || l.break === "before" || l.break === "after" || f.id === prep.toc_id || tail.includes(u) || l.region === "side" || l.region === "banner" || f.type === "answerKey" || f.type === "_sources" || (pu ? pu.span : spanOf(eff(f), N, g.orig_cols)) >= N;
    };
    const slots = [];
    let seg = null, open = false;
    for (const u of units) {
      if (fixedU(u)) {
        slots.push({ fixed: u });
        seg = null;
        open = false;
        continue;
      }
      if (!seg) {
        seg = { chains: [], order: [] };
        slots.push({ seg });
        open = false;
      }
      if (open) seg.chains[seg.chains.length - 1].units.push(u);
      else seg.chains.push({ units: [u], i0: seg.chains.length });
      open = u[0].type === "heading";
    }
    const segs = slots.filter((s) => s.seg).map((s) => s.seg);
    segs.forEach((s) => {
      s.order = s.chains.slice();
    });
    const flat = () => slots.flatMap((s) => s.fixed ? [s.fixed] : s.seg.order.flatMap((c) => c.units));
    const disp = () => sum(segs.map((s) => sum(s.order.map((c, k) => Math.abs(k - c.i0)))));
    const autoU = [], cand = [];
    if (prep.auto_span && N >= 3) {
      for (let k = 1; k < N; k++) cand.push(k);
      for (const s of segs) for (const c of s.chains) for (const u of c.units) if (u.length === 1 && !has(u[0].layout || {}, "span") && AUTO_SPAN.has(u[0].type)) autoU.push(u);
    }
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
          const trial = s.order.slice(), [mv] = trial.splice(a, 1);
          trial.splice(b, 0, mv);
          if (trial.some((c, k) => Math.abs(k - c.i0) > win)) continue;
          budget--;
          const keep = s.order;
          s.order = trial;
          const ev = evalNow();
          s.order = keep;
          if (cmpKey(ev.key, bestEv.key) < 0) {
            bestEv = ev;
            move = { s, trial };
          }
        }
      }
      for (const u of autoU) {
        const was = spanSel.has(u) ? spanSel.get(u) : baseSpan(u);
        for (const k of cand) {
          if (k === was || budget <= 0) continue;
          budget--;
          spanSel.set(u, k);
          const ev = evalNow();
          if (cmpKey(ev.key, bestEv.key) < 0) {
            bestEv = ev;
            move = { u, k };
          }
        }
        spanSel.set(u, was);
      }
      if (!move) break;
      if (move.s) move.s.order = move.trial;
      else spanSel.set(move.u, move.k);
      cur = bestEv;
    }
    cur = evalNow();
    lay = cur.l;
    lay.polish = Object.assign({ moved: sum(segs.map((s) => s.order.filter((c, k) => k !== c.i0).length)), evaluated: 900 - budget, shaped: nShaped() }, cur.s);
  }
  lay.pages.forEach((pg, pi) => {
    for (const p of pg.pl) prep.page_of.set(p.id, pi + 1);
  });
  return lay;
}
function layoutStable(prep, st) {
  prep.page_version++;
  let lay = runLayout(prep, st);
  if (prep.needs_two_pass()) for (let k = 0; k < 2; k++) {
    const prev = new Map(prep.page_of);
    prep.page_version++;
    lay = runLayout(prep, st);
    if (prev.size === prep.page_of.size && [...prev].every(([a, b]) => prep.page_of.get(a) === b)) break;
  }
  return lay;
}
function fitDocument(prep, target = null, strict = false) {
  const d = prep.doc, fit2 = d.fit || {};
  target = target || fit2.targetPages || null;
  const mode = fit2.onOverflow || "shrink";
  let enforceTarget = target;
  if (mode === "continue" && !prep.opts.pages) enforceTarget = null;
  let ladder = fit2.densityLadder || ["comfortable", "compact", "dense"], start;
  if (prep.opts.density !== "auto") {
    start = prep.opts.density;
    ladder = [start];
  } else start = ladder.includes(prep.theme.density) ? prep.theme.density : ladder[0];
  const cc = prep.contents_cfg;
  if (cc && cc.mode === "auto" && prep.toc_id === null) {
    const trial = layoutStable(prep, new LState(start));
    if (trial.npages >= cc.minPages && prep.headings.filter((h) => h[0] <= cc.depth).length >= 3) prep.insert_contents();
  }
  const st = new LState(start);
  let lay = layoutStable(prep, st);
  const rep = { ok: true, targetPages: target, actualPages: lay.npages, overflow: [], applied: [], blocks: [], suggestions: [], mode, startDensity: start };
  const bad = (l) => !!(enforceTarget && (l.npages > enforceTarget || l.errors.length)) || !!(l.oversize.length && mode !== "continue") || !!l.errors.length;
  const ov = (l) => target ? l.overflow_mm(target) : l.oversize.length * 10;
  if (bad(lay) && (mode === "shrink" || mode === "drop") && (target || lay.oversize.length)) {
    for (const dn of start && ladder.includes(start) ? ladder.slice(ladder.indexOf(start) + 1) : ladder) {
      if (!bad(lay)) break;
      st.density = dn;
      const prev = lay;
      lay = layoutStable(prep, st);
      rep.applied.push({ strategy: "density", from: !rep.applied.length ? start : rep.applied[rep.applied.length - 1].to, to: dn, savedMm: pyRound(ov(prev) - ov(lay), 1) });
    }
    const floor = Math.max(0.5, prep.min_font / (prep.theme.body_pt * DENSITY[st.density].font));
    const noShrink = (b) => ["clip", "continue", "error"].includes((b.layout || {}).fit);
    for (const prio of [5, 4, 3, 2]) {
      if (!bad(lay)) break;
      let cand = prep.flow.filter((b) => (has(b.layout || {}, "priority") ? b.layout.priority : 3) === prio && !st.dropped.has(b.id) && b.type !== "pageBreak");
      if (prio === 3 && lay.oversize.length) cand = cand.concat(lay.oversize.map((i) => prep.byid[i]).filter((b) => !cand.includes(b)));
      if (!cand.length) continue;
      let sc = 1;
      const prev = lay;
      while (bad(lay) && sc > floor + 1e-6) {
        sc = Math.max(floor, sc * 0.94);
        for (const b of cand) {
          if (noShrink(b)) continue;
          st.shrink[b.id] = sc;
        }
        lay = layoutStable(prep, st);
      }
      const changed = cand.filter((b) => (has(st.shrink, b.id) ? st.shrink[b.id] : 1) < 1 && !noShrink(b)).map((b) => b.id);
      if (changed.length) rep.applied.push({ strategy: "shrink", priority: prio, blocks: changed, scale: pyRound(sc, 3), savedMm: pyRound(ov(prev) - ov(lay), 1) });
    }
    if (mode === "drop" && bad(lay)) {
      const cand = sortedBy(prep.flow.filter((b) => (has(b.layout || {}, "priority") ? b.layout.priority : 3) === 5), (b) => -(lay.placed.has(b.id) ? lay.placed.get(b.id).h : 0));
      for (const b of cand) {
        if (!bad(lay)) break;
        const prev = lay;
        st.dropped.add(b.id);
        lay = layoutStable(prep, st);
        rep.applied.push({ strategy: "drop", blocks: [b.id], savedMm: pyRound(ov(prev) - ov(lay), 1) });
      }
    }
  }
  if (prep.fill && !bad(lay) && !rep.applied.some((a) => a.strategy === "shrink" || a.strategy === "drop")) [lay] = fillPages(prep, st, lay, target || lay.npages, rep, has(fit2, "maxScale") ? fit2.maxScale : 1.8);
  if (prep.polish) {
    st.polish = true;
    lay = layoutStable(prep, st);
  }
  const finalBad = bad(lay);
  rep.ok = !finalBad;
  rep.actualPages = lay.npages;
  rep.columns = prep.geom.cols;
  rep.contents = !!prep.toc_id;
  if (prep.columns_tried) rep.columnsTried = prep.columns_tried;
  let u = 0;
  for (let i = 0; i < lay.npages; i++) u += lay.page_used(i);
  rep.used = pyRound(u / Math.max(1, lay.npages * prep.geom.bh), 3);
  rep.density = st.density;
  if (lay.polish) rep.polish = { moved: lay.polish.moved, shaped: lay.polish.shaped, snapped: lay.polish.snapped, stretched: lay.polish.stretched, stretchMm: pyRound(lay.polish.stretchPt / MM, 1), unevenMm: pyRound(lay.polish.residPt / MM, 1), reverted: lay.polish.reverted };
  if (target && lay.npages > target) {
    rep.overflow = [];
    for (let i = target; i < lay.npages; i++) rep.overflow.push({ page: i + 1, region: "main", excessMm: pyRound(lay.page_used(i) / MM, 1) });
  }
  for (const bid of lay.oversize) rep.overflow.push({ page: lay.placed.get(bid).page + 1, region: "main", block: bid, excessMm: pyRound((lay.placed.get(bid).h - prep.geom.bh) / MM, 1) });
  for (const [bid, p] of lay.placed) {
    const nat = p.scale < 1 || (p.grow || 1) !== 1 ? prep.item(prep.byid[bid], p.w, st.density, 1).h : p.h;
    const e = { id: bid, page: p.page + 1, h: (p.h / MM).toFixed(1) + "mm", naturalH: (nat / MM).toFixed(1) + "mm", shrunk: p.scale < 1 };
    if ((p.grow || 1) !== 1) e.grown = pyRound(p.grow, 3);
    rep.blocks.push(e);
  }
  for (const bid of st.dropped) rep.blocks.push({ id: bid, dropped: true });
  if (finalBad) rep.suggestions = suggest(prep, target, st);
  prep.state = st;
  return [lay, rep];
}
function chooseColumns(project, opts, target, cands) {
  const table2 = [];
  for (const n of cands) {
    const o = Object.assign(Object.create(Object.getPrototypeOf(opts)), opts);
    o.columns = n;
    try {
      const p = new Prep(project, o), [, rep] = fitDocument(p, target);
      table2.push({ columns: n, ok: rep.ok, pages: rep.actualPages, scale: (rep.fill || {}).scale || 1, used: rep.used });
    } catch (e) {
      if (e instanceof SmgenError) continue;
      throw e;
    }
  }
  if (!table2.length) throw new SmgenError("no column count produced a layout", EXIT.FIT, "E_FIT");
  const best = minBy(table2, (r) => [r.ok ? 0 : 1, r.pages, -r.scale, -r.used]);
  return [best.columns, table2];
}
function fillPages(prep, st, lay, tgt, rep, maxScale) {
  const H = prep.geom.bh, used = (l) => {
    let s = 0;
    for (let i = 0; i < l.npages; i++) s += l.page_used(i);
    return s / Math.max(1, l.npages * H);
  };
  const wbset = (l, s) => {
    const out = /* @__PURE__ */ new Set();
    for (const [pid, p] of l.placed) if (prep.wb.has(wbKey(pid, s.density, p.scale * s.grow))) out.add(pid);
    return out;
  };
  const baseWb = wbset(lay, st);
  const capped = (s) => {
    let l;
    for (let k = 0; k < 30; k++) {
      l = layoutStable(prep, s);
      const badIds = [...wbset(l, s)].filter((i) => !baseWb.has(i));
      let moved = false;
      for (const i of badIds) {
        const cur = has(s.shrink, i) ? s.shrink[i] : 1;
        if (cur * s.grow > 1 + 1e-6) {
          s.shrink[i] = Math.max(1 / s.grow, cur * 0.95);
          moved = true;
        }
      }
      if (!moved) return l;
    }
    return l;
  };
  const ok = (l) => l.npages <= tgt && !l.oversize.length && !l.errors.length, before = used(lay);
  let lo = 1, hi = parseFloat(maxScale);
  for (let k = 0; k < 12; k++) {
    const mid = (lo + hi) / 2, t = st.copy();
    t.grow = mid;
    if (ok(capped(t))) lo = mid;
    else hi = mid;
  }
  st.grow = lo;
  capped(st);
  let gLo = 1, gHi = 2.5;
  for (let k = 0; k < 12; k++) {
    const mid = (gLo + gHi) / 2, t = st.copy();
    t.gapmul = mid;
    if (ok(layoutStable(prep, t))) gLo = mid;
    else gHi = mid;
  }
  st.gapmul = gLo;
  const best = layoutStable(prep, st);
  const cappedIds = Object.keys(st.shrink).filter((i) => st.shrink[i] < 1).sort();
  if (lo > 1.001 || gLo > 1.01) rep.applied.push({ strategy: "grow", scale: pyRound(lo, 3), gapScale: pyRound(gLo, 2), cappedBlocks: cappedIds, fillBefore: pyRound(before, 3), fillAfter: pyRound(used(best), 3) });
  rep.fill = { scale: pyRound(lo, 3), gapScale: pyRound(gLo, 2), used: pyRound(used(best), 3) };
  return [best, st];
}
function suggest(prep, target, st0) {
  const baseDoc = prep.project.doc;
  const measure = (doc) => {
    const p2 = new Prep(new Project(doc, prep.project.path, prep.project.files, prep.project.manifest, prep.project.base_dir), prep.opts), s = new LState(st0.density), l = layoutStable(p2, s);
    return [target ? l.overflow_mm(target) : 0, l];
  };
  let base;
  try {
    [base] = measure(baseDoc);
  } catch (e) {
    if (e instanceof SmgenError) return [];
    throw e;
  }
  const N = prep.geom.cols, rem = [], cols = [], spans = [], nd = normalize(baseDoc);
  for (const [ptr, b] of walkBlocks(nd.blocks || [])) {
    const lay = b.layout || {}, t = b.type;
    if (t === "pageBreak") continue;
    if (spanOf(lay, N, prep.geom.orig_cols) < N && t !== "callout") spans.push([{ op: "add", path: "layout" in b ? ptr + "/layout/span" : ptr + "/layout", value: "layout" in b ? "full" : { span: "full" } }, null]);
    if (["glossary", "flashcards", "tileGrid"].includes(t)) {
      const cur = b.cols || { glossary: 2, flashcards: 2, tileGrid: 6 }[t];
      if (cur < 6) cols.push([{ op: "add", path: ptr + "/cols", value: cur + 1 }, null]);
    }
    const pr = has(lay, "priority") ? lay.priority : 3;
    if (pr >= 5) rem.push([{ op: "remove", path: ptr }, "priority 5"]);
    else if (pr === 4 && !CONTAINERS.has(t)) rem.push([{ op: "remove", path: ptr }, "priority 4"]);
  }
  const out = [];
  for (const [patch2, reason] of rem.concat(cols, spans).slice(0, 30)) {
    let o;
    try {
      [o] = measure(applyPatch(nd, [patch2]));
    } catch (e) {
      continue;
    }
    if (base - o > 0.5) {
      const e = { estSavingMm: pyRound(base - o, 1), patch: patch2 };
      if (reason) e.reason = reason;
      out.push(e);
    }
  }
  out.sort((a, b) => b.estSavingMm - a.estSavingMm);
  return out.slice(0, 6);
}
function tpl(s, prep, page, pages) {
  if (!s) return "";
  return s.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => {
    if (k === "page") return String(page);
    if (k === "pages") return String(pages);
    let cur = prep.doc;
    for (const part of k.split(".")) cur = isObj(cur) ? has(cur, part) ? cur[part] : "" : "";
    return plain(Array.isArray(cur) || isObj(cur) ? "" : cur);
  });
}
function finalize(prep, lay) {
  const defined = new Set([...lay.placed.keys()].map(dest));
  for (const p of lay.placed.values()) if (p.blk.type === "glossary") for (const [t] of prep.glossary_entries(!!p.blk.includeUnused, "alpha")) defined.add(tdest(t));
  const dead = [...prep.links_wanted].filter((x) => !defined.has(x));
  if (dead.some((x) => !prep.dead_links.has(x))) {
    for (const x of dead) prep.dead_links.add(x);
    prep.cache.clear();
    prep.page_version++;
    lay = layoutStable(prep, prep.state);
  }
  return lay;
}
function renderBytes(prep, lay, draft = false) {
  lay = finalize(prep, lay);
  const g = prep.geom, th = prep.theme, meta = prep.doc.meta || {};
  const c = new Canvas({ width: g.W, height: g.H, title: plain(meta.title || ""), author: meta.author || "", subject: meta.subject || "", keywords: (meta.tags || []).join(", "), creator: "SMgen " + TOOL_VERSION });
  const stats = { ink: 0 }, ctx = prep.ctx_for(prep.state.density, 1);
  if (prep.headings.length) c.showOutline();
  const bodyX = g.left, bodyTop = g.H - g.top - g.hh;
  let lastLvl = -1;
  const npages = Math.max(1, lay.npages);
  lay.pages.forEach((pg, pi) => {
    if (th.hex("paper").toLowerCase() !== "#ffffff") {
      c.setFillColor(th.color("paper"));
      c.rect(0, 0, g.W, g.H, 0, 1);
    }
    if (th.print.ruled) {
      let yy = bodyTop;
      while (yy > g.bottom) {
        c.setStrokeColor(th.color("rule"));
        c.setLineWidth(0.3);
        c.line(g.left, yy, g.W - g.right, yy);
        yy -= th.body_pt * 1.9;
      }
    }
    for (const [key, hdr] of [["header", true], ["footer", false]]) {
      const cfg = g[key];
      if (!cfg) continue;
      const y = hdr ? g.H - g.top - th.body_pt * 1.2 : g.bottom + th.body_pt * 0.4;
      c.setFont(ctx.f_body, th.body_pt * 0.82);
      c.setFillColor(th.color("muted"));
      for (const [pos, fn] of [["left", "drawString"], ["center", "drawCentredString"], ["right", "drawRightString"]]) if (cfg[pos]) {
        const x = { left: g.left, center: g.left + g.bw / 2, right: g.W - g.right }[pos];
        c[fn](x, y, fallback(tpl(cfg[pos], prep, pi + 1, npages)));
      }
      const ly = hdr ? y - th.body_pt * 0.5 : y + th.body_pt * 1.1;
      c.setStrokeColor(th.color("rule"));
      c.setLineWidth(th.hair);
      c.line(g.left, ly, g.W - g.right, ly);
    }
    for (const p of pg.pl.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
      const px = bodyX + p.x, py = bodyTop - p.y, pen = new Pen(c, px, py, th, stats);
      if (p.oversize) {
        c.saveState();
        const cp = c.beginPath();
        cp.rect(px, bodyTop - g.bh, p.w, g.bh);
        c.clipPath(cp, 0, 0);
      }
      pen.dest(dest(p.id));
      if (p.item.bm && p.scale !== null) {
        const [lvl, title] = p.item.bm, key = dest(p.id), lv = Math.min(Math.max(lvl - 1, 0), lastLvl + 1);
        lastLvl = lv;
        c.addOutlineEntry(fallback(title) || "section", key, lv, false);
      }
      p.item.draw(pen);
      if (p.oversize) c.restoreState();
    }
    const tocP = prep.toc_id ? lay.placed.get(prep.toc_id) : null;
    if (tocP && tocP.page !== pi && !prep.dead_links.has(dest(prep.toc_id))) {
      const cfgf = g.footer || {}, side = !cfgf.right ? "right" : !cfgf.left ? "left" : null;
      if (side) {
        const lab = fallback("↑ contents"), fs = th.body_pt * 0.82, tw = stringWidth(lab, ctx.f_body, fs), x0 = side === "right" ? g.W - g.right - tw : g.left, y0 = g.bottom + th.body_pt * 0.4;
        c.setFont(ctx.f_body, fs);
        c.setFillColor(th.color("accent"));
        c.drawString(x0, y0, lab);
        c.linkRect(dest(prep.toc_id), [x0, y0 - 2, x0 + tw, y0 + fs]);
      }
    }
    if (draft) {
      c.saveState();
      c.setFillColor(th.color("danger"));
      c.setFillAlpha(0.12);
      c.setFont(ctx.f_bold, 90);
      c.translate(g.W / 2, g.H / 2);
      c.rotate(45);
      c.drawCentredString(0, 0, "DRAFT");
      c.restoreState();
    }
    c.showPage();
  });
  const bytes = c.save();
  stats.ink_fraction = stats.ink / (g.W * g.H * Math.max(1, lay.npages));
  return [bytes, stats];
}
function fontsReport(prep) {
  const out = [];
  for (const [key, [rn, resolved, fb]] of prep.fonts.reg) {
    const i = key.lastIndexOf("|");
    out.push({ requested: key.slice(0, i), resolved, fallback: fb, mono: key.slice(i + 1) === "true" });
  }
  return out;
}

// src/export.js
var P = (x) => x !== null && x !== void 0 ? plain(x) : "";
var itemText = (it) => isStr(it) ? it : it.text || "";
function blockMd(b, prep) {
  const t = b.type, sp = prep.policy !== "hidden" ? (x) => "||" + x + "||" : () => "";
  if (t === "heading") return "#".repeat(parseInt(has(b, "level") ? b.level : 2, 10)) + " " + P(b.text);
  if (t === "paragraph") return P(b.text);
  if (t === "quote") return "> " + P(b.text) + (b.attribution ? "\n> — " + b.attribution : "");
  if (t === "code") return "```" + (b.lang || "") + "\n" + b.text + "\n```";
  if (t === "formula") return "$$ " + b.math + " $$";
  if (t === "callout") return "> **" + (b.title || (b.tone || "note").toUpperCase()) + ":** " + P(b.text);
  if (["bullets", "outline", "summaryBox", "objectives", "checklist"].includes(t)) {
    const out = [];
    if (t === "summaryBox" && b.text) out.push(P(b.text));
    const rec = (its, d) => {
      for (const it of its) {
        out.push("  ".repeat(d) + "- " + P(itemText(it)));
        if (!isStr(it) && it.children) rec(it.children, d + 1);
      }
    };
    rec(b.items || [], 0);
    return out.join("\n");
  }
  if (t === "numbered") return b.items.map((it, i) => i + 1 + ". " + P(itemText(it))).join("\n");
  if (t === "steps") return b.items.map((it, i) => i + 1 + ". " + P(isStr(it) ? it : (it.title || "") + " " + (it.text || ""))).join("\n");
  if (t === "terms") return b.items.map((i) => "- **" + P(i.term) + "** — " + P(i.def)).join("\n");
  if (t === "kv") return b.items.map((i) => "- **" + P(i.k) + "**: " + P(i.v)).join("\n");
  if (t === "qa") return b.items.map((q, i) => i + 1 + ". " + P(q.q) + "\n   - " + sp(P(has(q, "a") ? q.a : ""))).join("\n");
  if (t === "flashcards") return b.cards.map((c) => "- **" + P(c.front) + "** → " + sp(P(c.back))).join("\n");
  if (t === "matching") {
    const o = matchingOrder(b, prep.seed), ps = b.pairs;
    return ps.map((_, i) => i + 1 + ". " + P(ps[i].left) + "  ⇢  " + String.fromCharCode(97 + i) + ") " + P(ps[o[i]].right) + "  " + sp("→ " + String.fromCharCode(97 + o.indexOf(i)))).join("\n");
  }
  if (t === "proscons") return "**Pros**\n" + (b.pros || []).map((x) => "- " + P(x)).join("\n") + "\n\n**Cons**\n" + (b.cons || []).map((x) => "- " + P(x)).join("\n");
  if (["tree", "mindmap", "spider"].includes(t)) {
    const out = [];
    const rec = (n, d) => {
      out.push("  ".repeat(d) + "- " + P(n.label) + (n.text ? " — " + P(n.text) : ""));
      (n.children || []).forEach((c) => rec(c, d + 1));
    };
    rec(treeOf(b), 0);
    return out.join("\n");
  }
  if (t === "toc") return prep.headings.filter(([l]) => l <= (b.depth || 2)).map(([l, tx]) => "  ".repeat(l - 1) + "- [ ] " + P(tx)).join("\n");
  if (t === "cloze") return P(b.text);
  if (t === "comparison") {
    const g = (v) => ({ check: "✓", cross: "✗" })[v] || P(v);
    return ["| | " + b.cols.join(" | ") + " |", "|---|" + "---|".repeat(b.cols.length)].concat(b.rows.map((r) => "| " + P(r.feature) + " | " + r.values.map(g).join(" | ") + " |")).join("\n");
  }
  if (t === "cheatTable") {
    const cols = b.columns, rows = ["| " + cols.map((c) => P(has(c, "label") ? c.label : c.key)).join(" | ") + " |", "|" + "---|".repeat(cols.length)];
    for (const r of b.rows) {
      const v = r && !Array.isArray(r) ? cols.map((c) => has(r, c.key) ? r[c.key] : "") : r;
      rows.push("| " + v.map((x) => P(String(x))).join(" | ") + " |");
    }
    return rows.join("\n");
  }
  if (t === "timeline") return b.events.map((e) => "- **" + e.at + "** " + P(e.label) + (e.text ? " — " + P(e.text) : "")).join("\n");
  if (t === "formulaCard") return "**Formula:** $$ " + b.math + " $$\n" + (b.vars || []).map((v) => "- " + v.sym + ": " + (v.meaning || "")).join("\n");
  if (t === "glossary") return prep.glossary_entries(false, "alpha").map(([a, d]) => "- **" + a + "** — " + P(d)).join("\n");
  if (t === "answerKey") return prep.answer_entries.map((e) => "- **" + e.label + "** " + P(e.text)).join("\n");
  if (t === "workedExample") return "**Given:** " + P(b.given) + "\n**Find:** " + P(b.find) + "\n" + b.steps.map((s, i) => i + 1 + ". " + P(s.do) + " — *" + P(s.why || "") + "*").join("\n");
  if (t === "practice") return b.problems.map((p, i) => i + 1 + ". " + P(p.stem) + (p.marks ? " (" + p.marks + " marks)" : "")).join("\n");
  if (["divider", "spacer", "pageBreak", "_sources"].includes(t)) return t === "divider" ? "---" : "";
  return "<!-- " + t + " block omitted in markdown export -->";
}
function toMd(prep) {
  const t = (prep.doc.meta || {}).title || "", parts = t ? ["# " + P(t)] : [];
  for (const b of prep.flow) {
    const x = blockMd(b, prep);
    if (x) parts.push(x);
  }
  return parts.join("\n\n") + "\n";
}
function toHtml(prep) {
  const md = toMd(prep), out = [];
  let buf = [];
  const flush = () => {
    if (buf.length) {
      out.push("<p>" + buf.join(" ") + "</p>");
      buf = [];
    }
  };
  const inline = (s) => {
    s = htmlEscape(s);
    s = s.replace(/\|\|(.+?)\|\|/g, '<details class="spoiler"><summary>reveal</summary>$1</details>');
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    return s.replace(/(?<!\*)\*(.+?)\*(?!\*)/g, "<em>$1</em>");
  };
  const lines = md.split("\n");
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith("```")) {
      flush();
      let j = i + 1;
      const code = [];
      while (j < lines.length && !lines[j].startsWith("```")) {
        code.push(lines[j]);
        j++;
      }
      out.push("<pre><code>" + htmlEscape(code.join("\n")) + "</code></pre>");
      i = j + 1;
      continue;
    }
    let m = /^(#{1,6}) (.*)/.exec(l);
    if (m) {
      flush();
      out.push("<h" + m[1].length + ">" + inline(m[2]) + "</h" + m[1].length + ">");
      i++;
      continue;
    }
    if (l.startsWith("|")) {
      flush();
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        if (!/^\|[-| ]+\|$/.test(lines[i])) rows.push(lines[i].replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        i++;
      }
      out.push("<table>" + rows.map((r, k) => "<tr>" + r.map((c) => "<" + (k === 0 ? "th" : "td") + ">" + inline(c) + "</" + (k === 0 ? "th" : "td") + ">").join("") + "</tr>").join("") + "</table>");
      continue;
    }
    if (/^\s*(- |\d+\. )/.test(l)) {
      flush();
      const tag = /^\s*\d+\./.test(l) ? "ol" : "ul", items = [];
      while (i < lines.length && /^\s*(- |\d+\. |   - )/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*(- |\d+\. )/, ""));
        i++;
      }
      out.push("<" + tag + ">" + items.map((x) => "<li>" + inline(x) + "</li>").join("") + "</" + tag + ">");
      continue;
    }
    if (l.startsWith(">")) {
      flush();
      out.push("<blockquote>" + inline(l.replace(/^[> ]+/, "")) + "</blockquote>");
      i++;
      continue;
    }
    if (!l.trim()) flush();
    else if (l.trim() === "---") {
      flush();
      out.push("<hr>");
    } else buf.push(inline(l));
    i++;
  }
  flush();
  const css = "details.spoiler{display:inline-block;vertical-align:top;background:#eef3ff;border-radius:.3rem;padding:.05rem .4rem}details.spoiler summary{cursor:pointer;color:#1f6feb}body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:.3rem .6rem}blockquote{border-left:4px solid #1f6feb;margin:1rem 0;padding:.2rem 1rem;background:#f4f8ff}";
  return "<!doctype html><meta charset=utf-8><title>" + htmlEscape(prep.title) + "</title><style>" + css + "</style>" + out.join("\n") + "\n";
}

// src/pack.js
var EPOCH = /* @__PURE__ */ new Date(3155328e5);
function isZip(u82) {
  return u82 && u82.length > 3 && u82[0] === 80 && u82[1] === 75 && (u82[2] === 3 || u82[2] === 5);
}
function readPack(u82) {
  let total = 0, count = 0;
  const files = {};
  const raw = unzipSync(u82, { filter: (f) => {
    count++;
    if (count > LIMITS.zip_members) throw new SmgenError("too many members in pack", EXIT.ASSET, "E_ZIP_LIMIT");
    total += f.originalSize;
    if (f.originalSize > LIMITS.zip_member || total > LIMITS.zip_total) throw new SmgenError("pack too large", EXIT.ASSET, "E_ZIP_BOMB");
    if (f.size && f.originalSize / f.size > LIMITS.zip_ratio && f.originalSize > 2 ** 20) throw new SmgenError("suspicious compression ratio in " + f.name, EXIT.ASSET, "E_ZIP_BOMB");
    return !f.name.endsWith("/");
  } });
  for (const [name, data] of Object.entries(raw)) files[safeMember(name)] = data;
  return files;
}
function zipBytes(files) {
  const o = {};
  for (const n of Object.keys(files).sort()) o[n] = [files[n], { level: 6, mtime: EPOCH }];
  return zipSync(o);
}
function projectFromPack(u82) {
  const files = readPack(u82);
  if (!("manifest.json" in files)) throw new SmgenError("pack lacks manifest.json", EXIT.SCHEMA, "E_MANIFEST");
  const man = parseDocText(decodeUtf8(files["manifest.json"]), "manifest.json");
  for (const [name, h] of Object.entries(man.files || {})) if (!(name in files) || sha2562(files[name]) !== h) throw new SmgenError("hash mismatch for " + name, EXIT.ASSET, "E_HASH");
  const entry = man.entrypoint || "document.json";
  if (!(entry in files)) throw new SmgenError("entrypoint " + entry + " missing", EXIT.SCHEMA, "E_MANIFEST");
  return new Project(parseDocText(decodeUtf8(files[entry]), entry), "pack", files, man);
}
function loadProject(input, assets = null) {
  let p;
  if (input instanceof Project) p = input;
  else if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const u = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
    p = isZip(u) ? projectFromPack(u) : new Project(parseDocText(decodeUtf8(u)));
  } else if (isStr(input)) p = new Project(parseDocText(input.replace(/^\uFEFF/, "")));
  else if (isObj(input)) p = new Project(input);
  else throw new SmgenError("expected a document object, JSON text, or .smgen bytes", EXIT.USAGE, "E_USAGE");
  return assets ? p.withAssets(assets) : p;
}
var refsOf = (doc) => {
  const out = /* @__PURE__ */ new Set();
  const rec = (v, k) => {
    if (isObj(v)) for (const [kk, x] of Object.entries(v)) rec(x, kk);
    else if (Array.isArray(v)) v.forEach((x) => rec(x, k));
    else if (isStr(v) && ["asset", "dataRef", "over"].includes(k) && !v.startsWith("data:") && !v.startsWith("@") && !v.includes("://")) out.add(normpath(v.replace(/\\/g, "/")));
  };
  rec(doc);
  return out;
};
function buildPack(doc, assets = {}) {
  const d = canonicalize(doc), files = { "document.json": utf8(dumps(d)) };
  for (const [k, v] of Object.entries(assets)) files[safeMember(k)] = isStr(v) ? utf8(v) : v;
  const proj = new Project(d, null, files);
  for (const rel of refsOf(d)) if (!(rel in files)) proj.assetBytes(rel);
  const fonts = {};
  for (const n of Object.keys(files)) if (n.startsWith("fonts/")) fonts[n] = { license: "unrecorded" };
  const mfiles = {};
  for (const n of Object.keys(files).sort()) mfiles[n] = sha2562(files[n]);
  const manifest = { smgen: SMGEN_VERSION, entrypoint: "document.json", requires: d.requires || [], files: mfiles, fonts };
  const lock = { tool: "SMgen", toolVersion: TOOL_VERSION, runtime: "js", docSha256: sha2562(files["document.json"]), members: Object.assign({}, mfiles) };
  files["lock.json"] = utf8(dumps(lock));
  manifest.files["lock.json"] = sha2562(files["lock.json"]);
  files["manifest.json"] = utf8(dumps(manifest));
  const data = zipBytes(files);
  return { bytes: data, members: Object.keys(files).length, sha256: sha2562(data) };
}
function unpack(u82) {
  return readPack(u82);
}

// src/guide.js
function pj(v) {
  if (Array.isArray(v)) return "[" + v.map(pj).join(", ") + "]";
  if (isObj(v)) return "{" + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ": " + pj(x)).join(", ") + "}";
  return JSON.stringify(v === void 0 ? null : v);
}
function fdesc(d) {
  const k = d[0];
  if (k === "enum") return d[1].join("|");
  if (k === "list") return "[" + fdesc(d[1]) + "]";
  if (k === "obj") return "{" + Object.keys(d[1]).slice(0, 6).join(",") + "}";
  if (k === "oneof") return d[1][0][0] !== "str" ? fdesc(d[1][0]) : "str";
  if (k === "int" && d[1] !== null) return "int " + d[1] + "-" + d[2];
  return { str: "str", num: "num", bool: "bool", len: "len", any: "any", null: "null", int: "int", block: "block" }[k];
}
function catalog(level) {
  const lines = [];
  for (const c of LEVELS[level]) {
    lines.push("### capability `" + c + "`");
    for (const t of CAPS[c]) {
      const f = FIELDS[t], req = new Set(REQUIRED[t] || []);
      let fs = Object.entries(f).map(([k, v]) => (req.has(k) ? k + "*" : k) + (v[0] === "enum" ? ":" + fdesc(v) : "")).join(", ");
      if (CONTAINERS.has(t)) fs += (fs ? ", " : "") + "children*:[block]";
      lines.push("- `" + t + "` — " + (PURPOSE[t] || "") + ". fields: " + (fs || "(none)"));
    }
  }
  return lines.join("\n");
}
var EX = {
  minimal: ["Minimal 1-page cram sheet", {
    smgen: "1.0",
    requires: ["core", "presets:study"],
    meta: { title: "Topic — Cram" },
    theme: { preset: "cram" },
    page: { size: "a4", margins: "10mm", columns: 3, gutter: "4mm" },
    fit: { targetPages: 1, onOverflow: "shrink" },
    answers: { policy: "key" },
    blocks: [{ id: "sum", type: "summaryBox", layout: { span: "full", priority: 1 }, items: ["Key fact **one**", "Key fact two"] }, { type: "terms", layout: { priority: 2 }, items: [{ term: "Term", def: "Meaning" }] }, { type: "callout", tone: "trap", text: "Common mistake." }]
  }],
  timeline: ["Timeline (ordinal) spanning 2 columns", { id: "tl", type: "timeline", orient: "h", scale: "ordinal", layout: { span: 2, priority: 1 }, events: [{ at: "1", label: "Step A", text: "detail" }, { at: "2", label: "Step B" }] }],
  "timeline-years": ["Dated timeline, linear scale, with era band", { type: "timeline", scale: "linear", layout: { span: "full" }, bands: [{ from: 1914, to: 1918, label: "WWI" }], events: [{ at: 1914, label: "Outbreak" }, { at: 1918, label: "Armistice" }] }],
  qa: ["Questions with answers (shown per --answers policy)", { type: "qa", items: [{ q: "What is X?", a: "Y", marks: 2 }], answerSpace: null }],
  cloze: ["Cloze + word bank", { type: "cloze", text: "The {{c1::mitochondrion}} makes {{c2::ATP}}.", wordBank: true }],
  compare: ["Comparison matrix (check/cross tokens)", { type: "comparison", cols: ["A", "B"], rows: [{ feature: "Needs O₂", values: ["check", "cross"] }], verdict: ["", "Use for …"] }],
  chart: ["Chart from inline data (printSafe = hatch patterns)", { type: "chart", kind: "bar", title: "Yield", data: { labels: ["A", "B"], series: [{ name: "ATP", values: [2, 30] }] }, printSafe: true }],
  graph: ["Flowchart (layered auto-layout)", { type: "graph", layout: "layered", rankdir: "TB", nodes: [{ id: "a", label: "Start" }, { id: "d", label: "Ok?", shape: "decision" }, { id: "b", label: "Done" }], edges: [{ from: "a", to: "d" }, { from: "d", to: "b", label: "yes" }] }],
  repeat: ["Data-driven vocab sheet (CSV in a .smgen pack)", { type: "repeat", over: "data/vocab.csv", into: "items", sort: "term", limit: 200, template: { type: "terms", layout: "two-col", items: [{ term: "{{row.term}}", def: "{{row.def}}" }] } }],
  use: ["Macro: defs.components + use", { defs: { components: { fact: { params: { t: "", d: "" }, template: { type: "callout", tone: "tip", title: "{{p.t}}", text: "{{p.d}}" } } } }, block: { type: "use", ref: "fact", params: { t: "Tip", d: "Do X" } } }],
  spider: ["Spider diagram straight from nested JSON (keys = nodes, lists = leaves); `mode`: sides|radial", { type: "spider", layout: { span: "full", mode: "sides" }, data: { Energy: { Kinetic: ["½mv²"], Potential: { Gravitational: ["mgh"], Elastic: ["½kx²"] } } } }],
  "eq-links": ["Equation links: formulas get numbers when referenced; @eq(id) / \\eqref{id} are clickable; `uses` lists sources", [{ id: "f1", type: "formula", math: "v = u + at" }, { id: "f2", type: "formula", math: "s = ut + \\tfrac{1}{2}at^{2}" }, { type: "formula", math: "v^{2} = u^{2} + 2as", uses: ["f1", "f2"] }, { type: "paragraph", text: "Eliminate $t$ between @eq(f1) and @eq(f2)." }]],
  contents: ["Contents page: auto for longer material (3+ pages); checklist boxes + clickable page numbers", { page: { contents: "auto" } }],
  proscons: ["Pros/cons and matching", [{ type: "proscons", pros: ["Fast"], cons: ["Rough"], verdict: "Use when short on time." }, { type: "matching", pairs: [{ left: "Joule", right: "energy" }, { left: "Watt", right: "power" }] }]],
  variants: ["Teacher-only block via `when`", { type: "callout", tone: "exam", text: "Marking note", when: { "==": [{ var: "variant.audience" }, "teacher"] } }]
};
var MISTAKES = '- Do NOT output PDF/HTML/LaTeX/coordinates. Output the JSON IR only. LaTeX only inside `formula.math`, `formulaCard.math`, `$…$`.\n- Unknown keys fail (`E_UNKNOWN_KEY`); extensions must be `x-` prefixed. Fields are FLAT on the block (no `props`).\n- Colours are tokens (`accent`, `accent.soft`, `ok`, `warn`, `danger`, `ink`, `muted`, `paper`, `mark`), never hex.\n- Lengths need units (`"12mm"`, `"1.2em"`, `"40%"`, `"1fr"`); bare numbers mean mm. Type size: `"+1"`, `"-1"`, `"9pt"`.\n- `layout.span` is a column count or `"full"`; never more than `page.columns`.\n- `priority` 1 = must keep … 5 = first to shrink/drop. Give 2–4 blocks priority 5 so the fit loop has room to work.\n- Comparison `values` length must equal `cols`; cloze ids `{{cN::…}}` must not repeat with different answers.\n- `@ref(id)` / `@page(id)` need an existing block id. Give ids to anything you cross-reference.\n- Answers are DATA (`a`, `solution`, `back`); never write \'Answer:\' into stems. Presentation is `answers.policy`/`--variant`.';
var LOOP = '1. `SMgen.validate(doc)`  → fix schema errors via patch.\n2. `SMgen.lint(doc)`      → every diagnostic has a JSON Pointer `path` and often a candidate `fix` patch.\n3. `SMgen.fit(doc)`       → fit report: what the tool did (density/shrink/drop) and ranked `suggestions` (patches + estSavingMm).\n4. Reply with `{"ops":[...]}` (RFC 6902; `#blockid/layout/span` addressing allowed) → `SMgen.patch(doc, ops)` (atomic, fail-closed).\n5. `SMgen.render(doc, {pages: 1})` → `{pdf, report}`.';
function guide(tokens = 4e3, level = "all") {
  const lv = { core: "L0", study: "L1", all: "L3" }[level] || "L3", est = (s) => Math.trunc(s.length / 4), secs = [];
  secs.push(["contract", "# SMgen authoring guide\nYou emit a **semantic JSON document** (IR). The tool owns typography, measurement, pagination and drawing. You choose *what* (block types), *emphasis* (tone, priority) and *budget* (`fit.targetPages`, density). You never choose fonts metrics, page breaks or coordinates.\nTwo phases: (A) outline only — sections, presets, `fit`, theme; (B) fill blocks."]);
  secs.push(["skeleton", "## Document skeleton\n```json\n" + pj(EX.minimal[1]) + '\n```\nTop-level keys: smgen, requires, meta, theme, page, fit, answers, variants, defs, blocks. Every block: `{id?, type, …fields, style?, layout?, when?}`. Shorthands: a string block = paragraph; `{"bullets": ["a","b"]}` = bullets with items.']);
  secs.push(["units", '## Units, tokens, layout\n- Spacing: `page.gap` (between blocks, default 1.5× the theme unit; scaled down by the density ladder), `page.gutter` (between columns, default 5mm), `page.boxPadding` (inside framed blocks, default 0.75× the unit); `theme.space.unit` scales everything inside blocks.\n- Lengths: `"12mm"`, `"1.2em"`, `"40%"`, `"1fr"`; bare number = mm.\n- Theme presets: ' + Object.keys(PRESETS).sort().join(", ") + '.\n- `layout`: `span` (n | "full"), `region` (banner|main|side), `keep` (together|with-next), `break` (avoid|before|after), `priority` 1–5, `fit` (shrink|continue|clip|error), `minHeight`.\n- Links: `@ref(id)`, `@page(id)`, `@eq(id)`, `\\\\eqref{id}` and `[[terms]]` become clickable PDF jumps; questions link to the answer key and back (`answers.keyPage:"own"` puts the key on its own page). `page.contents: true|"auto"` adds a title checklist.\n- Fill/columns: `fit.fill:true` scales content up to fill the page; `columns:"auto"` chooses the column count. Headings are sized relative to body text (`heading.size`: "+1"|"1.4em"|"14pt").\n- Frames: every block without its own border gets a thin frame (`page.boxes`: true|false, per-block `layout.box`).\n- Placement is deterministic masonry: each block goes to the column span with the lowest top that fits.']);
  secs.push(["inline", "## Inline text (SMgen-markdown)\n`**b** *i* ~~s~~ ==highlight==`, `` `code` ``, `$E=mc^2$` (LaTeX subset), `~sub~ ^sup^`, `[[key term]]` (→ glossary/index), `{{c1::cloze}}`, `@ref(id)`, `@page(id)`, `[text](https://…)`, `[^1]`, `[S1]` (source citation), `{.warn}text{/.}`, `\\\\` escape."]);
  secs.push(["fit", '## Fit & answers\n- `fit`: `{targetPages, onOverflow: shrink|drop|continue|error, densityLadder, minFont, polish, shuffleWindow, autoSpan}`. Algorithm: measure → density ladder → shrink lowest-priority blocks → (drop priority-5 if `drop`) → fail with a report. Last, `polish` (default true) tidies the layout that fits: blocks may move up to `shuffleWindow` places (default 3, 0 = keep your order; never across full-width blocks or breaks) to even out column bottoms, text-like blocks with no `layout.span` may be made wider (`autoSpan`, default true; a `layout.span` you write is always kept) so groups of blocks tile a neat rectangle, near-miss tops are snapped level, spare space is spread between blocks, and the result is locked. It never changes the page count.\n- `answers.policy`: inline | key | hidden | margin | rotate180. Teacher copy: variant `teacher`. `when` uses a JSON-Logic subset: `{"==":[{"var":"variant.audience"},"teacher"]}`.']);
  secs.push(["loop", "## Repair loop\n" + LOOP]);
  secs.push(["mistakes", "## Common mistakes\n" + MISTAKES]);
  secs.push(["catalog", "## Block catalog (`*` = required)\n" + catalog(lv)]);
  for (const key of ["timeline", "qa", "cloze", "compare", "chart", "graph", "spider", "eq-links", "contents", "proscons", "repeat", "use", "variants", "timeline-years"]) {
    const [title, ex] = EX[key];
    secs.push(["ex-" + key, "### Example — " + title + "\n```json\n" + pj(ex) + "\n```"]);
  }
  const out = [], dropped = [];
  let used = 0;
  for (const [name, s] of secs) {
    const c = est(s);
    if (used + c <= tokens || name === "contract") {
      out.push(s);
      used += c;
    } else dropped.push(name);
  }
  let txt = out.join("\n\n");
  if (dropped.length) txt += "\n\n<!-- omitted for token budget: " + dropped.join(", ") + " (raise tokens) -->";
  return [txt, { tokens: used, budget: tokens, omitted: dropped }];
}
function skeleton(preset) {
  const base = {
    smgen: "1.0",
    requires: ["core", "presets:study"],
    meta: { title: "Untitled study sheet", subject: "", created: "2026-11-27T00:00:00Z" },
    theme: { preset: "cram" },
    page: { size: "a4", margins: "10mm", columns: 3, gutter: "4mm", header: { left: "{{meta.title}}", right: "{{meta.subject}}" }, footer: { center: "p. {{page}} / {{pages}}" } },
    fit: { targetPages: 1, onOverflow: "shrink", densityLadder: ["comfortable", "compact", "dense"], minFont: "6.5pt" },
    answers: { policy: "key" },
    variants: { audience: ["student", "teacher"], color: ["color", "mono"] },
    blocks: []
  };
  const B = base.blocks;
  if (preset === "cram-1page") B.push({ id: "obj", type: "objectives", layout: { span: "full", priority: 2 }, items: ["Replace with learning goal"] }, { id: "sum", type: "summaryBox", layout: { span: "full", priority: 1 }, items: ["Must-know fact"] }, { id: "terms", type: "terms", layout: { priority: 3 }, items: [{ term: "Term", def: "Definition" }] }, { id: "trap", type: "callout", tone: "trap", layout: { priority: 4 }, title: "Exam trap", text: "Common mistake." }, { id: "qa", type: "qa", layout: { priority: 4 }, items: [{ q: "Question?", a: "Answer" }] }, { id: "gl", type: "glossary", layout: { span: "full", priority: 5 }, cols: 3 });
  else if (preset === "exam-booklet") {
    base.theme = { preset: "exam-booklet" };
    base.page.columns = 1;
    base.fit = { targetPages: null, onOverflow: "continue" };
    base.answers = { policy: "hidden" };
    B.push({ type: "heading", level: 1, text: "Exam paper" }, { type: "practice", problems: [{ stem: "Problem?", marks: 3, solution: "Solution" }] });
  } else if (preset === "flashcards") {
    base.theme = { preset: "clean" };
    base.page.columns = 1;
    base.fit = { targetPages: null, onOverflow: "continue" };
    B.push({ type: "flashcards", cols: 3, reveal: "split", cards: [{ front: "Front", back: "Back" }] });
  } else if (preset === "notebook") {
    base.theme = { preset: "notebook" };
    base.page.columns = 2;
    B.push({ type: "heading", level: 1, text: "Notes" }, { type: "paragraph", text: "…" });
  } else throw new Error("unknown preset '" + preset + "' (cram-1page, exam-booklet, flashcards, notebook)");
  return base;
}

// src/index.js
var version = TOOL_VERSION;
var SEV = { info: 0, warn: 1, error: 2 };
var ASSET_CODES = /* @__PURE__ */ new Set(["E_NETWORK", "E_PATH_TRAVERSAL", "E_ASSET_MISSING", "E_ZIP_BOMB", "E_HASH", "E_REPEAT_DATA"]);
var isFail = (d, thr) => thr in SEV ? SEV[d.severity] >= SEV[thr] : d.code === thr;
function exitFor(diags, thr = "error") {
  const bad = diags.filter((d) => isFail(d, thr));
  if (!bad.length) return EXIT.OK;
  return bad.some((d) => ASSET_CODES.has(d.code) || d.asset_code) ? EXIT.ASSET : EXIT.LINT;
}
var variantsOf = (o) => {
  let v = [];
  for (const x of [].concat(o.variants || o.variant || [])) v = v.concat(String(x).split(",").filter((y) => y));
  if (o.inkSaver && !v.includes("ink-saver")) v.push("ink-saver");
  return v;
};
function makeOpts(o = {}) {
  const c = o.contents, ov = o.overrides && typeof o.overrides === "object" ? normalizeOverrides(o.overrides).clean : {};
  const density = o.density || ov.density || "auto", ovCols = ov.page && ov.page.columns !== void 0 ? ov.page.columns : null;
  return new Opts({
    theme_sync: o.themeSync || null,
    overrides: o.overrides || null,
    variants: variantsOf(o),
    answers: o.answers || null,
    density,
    pages: o.pages || null,
    draft: !!o.draft,
    boxes: o.boxes === void 0 ? ov.page && ov.page.boxes !== void 0 ? ov.page.boxes : null : o.boxes,
    fill: o.fill === void 0 ? null : o.fill,
    polish: o.polish === void 0 ? null : o.polish,
    columns: o.columns === void 0 || o.columns === null ? ovCols : o.columns === "auto" ? "auto" : parseInt(o.columns, 10),
    key_page: o.keyPage === void 0 ? null : o.keyPage,
    contents: c === void 0 || c === null ? null : c === "on" || c === true ? true : c === "off" || c === false ? false : c,
    seed: o.seed || 0,
    profile: o.profile || "default"
  });
}
function schemaGate(project, o) {
  const sd = validateSchema(project.doc, !o.lenient);
  if (sd.some((d) => d.severity === "error")) throw new SmgenError("schema invalid", EXIT.SCHEMA, "E_SCHEMA", sd);
  return sd;
}
function prepareChecked(project, o, runLint = true) {
  let diags = schemaGate(project, o);
  if (runLint) {
    const lt = lint(project, o.profile || "default");
    diags = diags.concat(lt);
    const c = exitFor(lt, o.failOn || "error");
    if (c) throw new SmgenError("lint failed", c, "E_LINT", diags);
  }
  const opts = makeOpts(o), page = project.doc.page || {}, wantAuto = opts.columns === "auto" || opts.columns === null && page.columns === "auto";
  let tried = null;
  if (wantAuto) {
    const cands = (project.doc.fit || {}).columnOptions || [1, 2, 3, 4];
    [opts.columns, tried] = chooseColumns(project, opts, opts.pages || (project.doc.fit || {}).targetPages, cands);
  }
  const prep = new Prep(project, opts);
  prep.columns_tried = tried;
  return [prep, diags];
}
var P2 = (input, o = {}) => loadProject(input, o.assets);
function validate(input, o = {}) {
  const p = P2(input, o), d = validateSchema(p.doc, !o.lenient, !!o.partial);
  return { ok: !d.some((x) => x.severity === "error"), diagnostics: d };
}
function lint2(input, o = {}) {
  const p = P2(input, o), sd = validateSchema(p.doc, !o.lenient);
  if (sd.some((d2) => d2.severity === "error")) return { ok: false, diagnostics: sd };
  const d = lint(p, o.profile || "default", o.coverage || null);
  return { ok: !d.some((x) => isFail(x, o.failOn || "error")), diagnostics: sd.concat(d) };
}
function fix(input, o = {}) {
  const [doc, applied] = autofix(P2(input, o));
  return { doc: canonicalize(doc), applied };
}
function fit(input, o = {}) {
  const p = P2(input, o);
  try {
    const [prep, diags] = prepareChecked(p, o, !o.noLint);
    const [, rep] = fitDocument(prep, o.pages || null);
    return rep;
  } catch (e) {
    if (e instanceof SmgenError && e.diagnostics.length) return { ok: false, error: e.message, code: e.code, diagnostics: e.diagnostics };
    throw e;
  }
}
function render(input, o = {}) {
  const p = P2(input, o), [prep, diags] = prepareChecked(p, o, !o.noLint), [lay, rep] = fitDocument(prep, o.pages || null);
  const warns = diags.filter((d) => d.severity !== "error");
  const report = { tool: "SMgen " + TOOL_VERSION + " (js)", backend: "native", variants: prep.vars_flat, answerPolicy: prep.policy, columns: prep.geom.cols, fit: rep, diagnostics: warns, fonts: [] };
  if (!rep.ok && !o.draft) {
    report.written = false;
    return { pdf: null, written: false, pages: lay.npages, report };
  }
  if (rep.ok === false) report.fit.draftOverride = true;
  const [bytes, stats] = renderBytes(prep, lay, !!o.draft);
  report.fonts = fontsReport(prep);
  const ib = prep.theme.ink_budget;
  report.inkFraction = Math.round(stats.ink_fraction * 1e4) / 1e4;
  if (ib !== null && ib !== void 0 && stats.ink_fraction > ib) report.diagnostics.push(D("W_INK_BUDGET", "/theme/print/inkBudget", "estimated ink coverage " + (100 * stats.ink_fraction).toFixed(1) + "% exceeds budget " + (100 * ib).toFixed(1) + "%", "warn"));
  if (prep.appearance) {
    report.appearance = prep.appearance;
    const ts = prep.appearance.themeSync;
    if (ts && ts.applied && ts.dark) report.diagnostics.push(D("I_DARK_PAPER", "/theme/overrides/palette/paper", 'themed page is dark: prints use a lot of ink (themeSync.paper = "white" keeps the page white)', "info"));
  }
  report.links = { internal: [...prep.links_wanted].filter((x) => !prep.dead_links.has(x)).length, stripped: prep.dead_links.size };
  Object.assign(report, { written: true, pages: lay.npages, pdfSha256: sha2562(bytes), docSha256: sha2562(dumps(canonicalize(p.doc))), density: prep.state.density });
  return { pdf: bytes, written: true, pages: lay.npages, report };
}
function renderAllVariants(input, o = {}) {
  const p = P2(input, o), dv = p.doc.variants || {}, out = [];
  for (const au of dv.audience || ["student", "teacher"]) for (const co of dv.color || ["color", "mono"]) {
    const r = render(p, Object.assign({}, o, { variants: variantsOf(o).concat([au, co]) }));
    out.push({ name: au + "." + co, pdf: r.pdf, report: r.report });
  }
  return out;
}
function patch(input, ops) {
  return applyPatch(P2(input).doc, ops);
}
function format(input) {
  return canonicalize(P2(input).doc);
}
function newDocument(preset = "cram-1page") {
  return canonicalize(skeleton(preset));
}
function schema(subset = null, level = null) {
  return toJsonSchema(subset, level);
}
function guide2(tokens = 4e3, level = "all") {
  const [text, info] = guide(tokens, level);
  return Object.assign({ guide: text }, info);
}
function capabilities() {
  return { smgen: SMGEN_VERSION, tool: TOOL_VERSION, runtime: "js", levels: LEVELS, capabilities: CAPS, installed: INSTALLED, presets: listPresets(), variants: { audience: ["student", "teacher"], color: ["color", "mono"], paper: ["a4", "letter"], theme: ["dyslexia", "ink-saver"] }, answerPolicies: ["inline", "key", "hidden", "margin", "rotate180"], limits: LIMITS, exitCodes: EXIT };
}
function coverage(input, terms) {
  return coverageReport(normalize(P2(input).doc), terms);
}
function hash(input) {
  const p = P2(input);
  return { docSha256: sha2562(dumps(canonicalize(p.doc))), members: p.memberHashes() };
}
function exportDoc(input, format2 = "md", o = {}) {
  const p = P2(input, o);
  if (format2 === "ir") return dumps(canonicalize(p.doc));
  const prep = new Prep(p, makeOpts(o));
  return format2 === "html" ? toHtml(prep) : toMd(prep);
}
function pack(doc, assets = {}) {
  return buildPack(isObj(doc) ? doc : P2(doc).doc, assets);
}
function unpack2(bytes) {
  return unpack(bytes);
}
function parse(text) {
  return loadsLenient(text);
}
function registerFont2(family, files) {
  addFontFamily(family, files);
}
function toBlob(pdf) {
  return new Blob([pdf], { type: "application/pdf" });
}
function toUrl(pdf) {
  return URL.createObjectURL(toBlob(pdf));
}
function download(pdf, filename = "study-sheet.pdf") {
  const a = document.createElement("a");
  a.href = toUrl(pdf);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1e3);
}
function mount(el, input, o = {}) {
  const host = isStr(el) ? document.querySelector(el) : el, r = render(input, o);
  if (!r.pdf) throw new SmgenError("fit failed: " + r.report.fit.actualPages + " page(s) vs target " + r.report.fit.targetPages + " (pass draft:true to force)", EXIT.FIT, "E_FIT");
  host.innerHTML = "";
  const f = document.createElement("iframe");
  f.src = toUrl(r.pdf);
  f.style.cssText = "width:100%;height:100%;min-height:70vh;border:0";
  f.title = input && input.meta && input.meta.title || "SMgen sheet";
  host.appendChild(f);
  r.element = f;
  return r;
}
var appearance = { scimaPalette, readScimaTheme, resolveThemeSync, normalizeOverrides, defaultSettings, normalizeSettings, toRenderOptions, loadSettings, saveSettings, SETTINGS_KEY, PERF_PRESETS };
export {
  EXIT,
  SmgenError,
  appearance,
  capabilities,
  coverage,
  download,
  exportDoc,
  fit,
  fix,
  format,
  guide2 as guide,
  hash,
  lint2 as lint,
  listPresets,
  mount,
  newDocument,
  pack,
  parse,
  patch,
  registerFont2 as registerFont,
  render,
  renderAllVariants,
  schema,
  toBlob,
  toUrl,
  unpack2 as unpack,
  validate,
  version
};
