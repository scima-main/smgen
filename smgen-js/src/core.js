// core.js — units, lenient JSON loading, JSON pointers/patch, hashing, project (pack) loading.
import { isObj, isStr, isNum, has, deepcopy, deepEq, loadsLenient, sha256 as sha256hex, utf8, b64decode, pyStr } from "./util.js";

export const TOOL_VERSION = "0.1.0";
export const SMGEN_VERSION = "1.0";
export const MM = 72.0 / 25.4;
export const EXIT = { OK: 0, USAGE: 1, SCHEMA: 2, LINT: 3, FIT: 4, ASSET: 5, BACKEND: 6, RESOURCE: 7 };
export const LIMITS = { blocks: 400, nesting: 6, zip_members: 2000, zip_total: 200 * 2 ** 20, zip_member: 50 * 2 ** 20, zip_ratio: 200, data_uri: 256 * 1024, pages: 50 };

export class SmgenError extends Error {
  constructor(message, code = 1, errcode = "E_USAGE", diagnostics = null) {
    super(message); this.name = "SmgenError";
    this.code = code; this.errcode = errcode; this.diagnostics = diagnostics || [];
  }
}

export function parseDocText(text, what = "document") {
  try { return loadsLenient(text); } catch (e) { throw new SmgenError("cannot parse " + what + ": " + e.message, EXIT.SCHEMA, "E_PARSE"); }
}
export function dumps(obj) { return JSON.stringify(obj, null, 2) + "\n"; }
export const sha256 = (b) => sha256hex(b);

// ------------------------------------------------------------------ units
const LEN = /^\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*(mm|cm|in|pt|em|%|fr|px)?\s*$/i;
export const LEN_RE = "^\\s*-?(\\d+(\\.\\d+)?|\\.\\d+)\\s*(mm|cm|in|pt|em|%|fr|px)?\\s*$";
export function isLen(v) { return isNum(v) || (isStr(v) && LEN.test(v)); }

export function parseLen(v, { pct = null, em = 9.0, dflt = null } = {}) {
  if (v === null || v === undefined) return dflt;
  if (typeof v === "boolean") return dflt;
  if (isNum(v)) return v * MM;
  const m = LEN.exec(String(v));
  if (!m) return dflt;
  const x = parseFloat(m[1]), u = (m[2] || "mm").toLowerCase();
  if (u === "mm") return x * MM;
  if (u === "cm") return x * 10 * MM;
  if (u === "in") return x * 72.0;
  if (u === "pt" || u === "px") return x;
  if (u === "em") return x * em;
  if (u === "%") return ((pct || 0) * x) / 100.0;
  if (u === "fr") return x;
  return dflt;
}
export const parsePt = (v, dflt = null) => parseLen(v, { dflt });

// ------------------------------------------------------------------ JSON pointer / patch
export const ptrEsc = (s) => String(s).replace(/~/g, "~0").replace(/\//g, "~1");
export function ptrSplit(p) {
  if (p === "" || p === "/") return [];
  return p.replace(/^\/+/, "").split("/").map((x) => x.replace(/~1/g, "/").replace(/~0/g, "~"));
}
export const ptrJoin = (...parts) => parts.map((x) => "/" + ptrEsc(x)).join("");
export function ptrGet(doc, p) {
  let cur = doc;
  for (const k of ptrSplit(p)) cur = Array.isArray(cur) ? cur[parseInt(k, 10)] : cur[k];
  return cur;
}

export function* walkBlocks(blocks, base = "/blocks", depth = 1) {
  if (!Array.isArray(blocks)) return;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!isObj(b)) continue;
    const p = base + "/" + i;
    yield [p, b, depth];
    if (Array.isArray(b.children)) yield* walkBlocks(b.children, p + "/children", depth + 1);
  }
}
export function findBlockPtr(doc, bid) {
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
export function applyPatch(doc, ops) {
  const d = deepcopy(doc);
  if (isObj(ops)) ops = ops.ops || [];
  ops.forEach((op, n) => {
    try { applyOne(d, op); } catch (e) {
      if (e instanceof SmgenError) throw e;
      throw new SmgenError("patch op " + n + " (" + op.op + " " + op.path + ") failed: " + e.message, EXIT.SCHEMA, "E_PATCH");
    }
  });
  return d;
}
function parentOf(doc, path) {
  const parts = ptrSplit(path); let cur = doc;
  for (const k of parts.slice(0, -1)) cur = Array.isArray(cur) ? cur[parseInt(k, 10)] : cur[k];
  if (cur === undefined || cur === null) throw new Error("path not found");
  return [cur, parts.length ? parts[parts.length - 1] : null];
}
function applyOne(doc, op) {
  let kind = op.op, val, src;
  const path = has(op, "path") ? resolvePath(doc, op.path) : null;
  if (["add", "replace", "test"].includes(kind)) { if (!has(op, "value")) throw new Error("missing value"); val = deepcopy(op.value); }
  if (kind === "move" || kind === "copy") src = resolvePath(doc, op.from);
  if (kind === "copy") { val = deepcopy(ptrGet(doc, src)); kind = "add"; }
  if (kind === "move") {
    val = ptrGet(doc, src);
    const [par, k] = parentOf(doc, src);
    if (Array.isArray(par)) par.splice(parseInt(k, 10), 1); else delete par[k];
    kind = "add";
  }
  const [par, k] = parentOf(doc, path);
  if (kind === "add") {
    if (Array.isArray(par)) { if (k === "-") par.push(val); else { const i = parseInt(k, 10); if (!(i >= 0 && i <= par.length)) throw new Error("index out of range"); par.splice(i, 0, val); } }
    else par[k] = val;
  } else if (kind === "replace") {
    if (Array.isArray(par)) { const i = parseInt(k, 10); if (!(i >= 0 && i < par.length)) throw new Error("index out of range"); par[i] = val; }
    else { if (!has(par, k)) throw new Error("KeyError " + k); par[k] = val; }
  } else if (kind === "remove") {
    if (Array.isArray(par)) { const i = parseInt(k, 10); if (!(i >= 0 && i < par.length)) throw new Error("index out of range"); par.splice(i, 1); }
    else { if (!has(par, k)) throw new Error("KeyError " + k); delete par[k]; }
  } else if (kind === "test") {
    const cur = Array.isArray(par) ? par[parseInt(k, 10)] : par[k];
    if (!deepEq(cur, val)) throw new Error("test failed");
  } else throw new Error("unknown op " + kind);
}

// ------------------------------------------------------------------ ids
export function assignIds(doc) {
  const used = new Set();
  for (const [, b] of walkBlocks(doc.blocks || [])) if (b.id) used.add(b.id);
  let n = 0, c = 0;
  for (const [, b] of walkBlocks(doc.blocks || [])) {
    if (!b.id) {
      let cand;
      for (;;) { n++; cand = "b" + String(n).padStart(2, "0"); if (!used.has(cand)) break; }
      b.id = cand; used.add(cand); c++;
    }
  }
  return c;
}

// ------------------------------------------------------------------ path helpers (posix)
export function normpath(p) {
  const abs = p.startsWith("/"), out = [];
  for (const s of p.split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") { if (out.length && out[out.length - 1] !== "..") out.pop(); else if (!abs) out.push(".."); }
    else out.push(s);
  }
  const r = (abs ? "/" : "") + out.join("/");
  return r || ".";
}
export const basename = (p) => p.split("/").pop();

// ------------------------------------------------------------------ CSV
export function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; rows.push(row); row = []; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  const nonEmpty = rows.filter((r) => !(r.length === 1 && r[0] === ""));
  if (!nonEmpty.length) return [];
  const head = nonEmpty[0];
  return nonEmpty.slice(1).map((r) => { const o = {}; head.forEach((h, i) => { o[h] = i < r.length ? r[i] : ""; }); return o; });
}

// ------------------------------------------------------------------ Project (doc + pack members)
const decodeUtf8 = (u8) => new TextDecoder("utf-8").decode(u8).replace(/^\uFEFF/, "");

export class Project {
  constructor(doc, path = null, files = null, manifest = null, baseDir = null) {
    this.doc = doc; this.path = path; this.files = files; this.manifest = manifest; this.base_dir = baseDir;
    this.themes = {}; this.partials = {};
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
    const p = new Project(this.doc, this.path, files, this.manifest, this.base_dir);
    p._inline = true; return p;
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
  hasAsset(uri) { try { this.assetBytes(uri); return true; } catch (e) { return false; } }
  dataset(ref) {
    const ds = (this.doc.defs || {}).datasets || {};
    const key = ref.startsWith("@") ? ref.slice(1) : ref;
    if (has(ds, key)) { const v = ds[key]; return isObj(v) ? (has(v, "rows") ? v.rows : v) : v; }
    const raw = decodeUtf8(this.assetBytes(ref));
    if (ref.toLowerCase().endsWith(".csv")) return parseCsv(raw);
    return parseDocText(raw, ref);
  }
  memberHashes() {
    const h = {};
    for (const name of Object.keys(this.files || {}).sort()) if (name !== "manifest.json") h[name] = sha256hex(this.files[name]);
    return h;
  }
}

export function safeMember(name) {
  const n = normpath(name.replace(/\\/g, "/"));
  if (n.startsWith("/") || n.startsWith("..") || n.includes("/../") || /^[A-Za-z]:/.test(n)) throw new SmgenError("unsafe zip member " + JSON.stringify(name), EXIT.ASSET, "E_PATH_TRAVERSAL");
  return n;
}
export { decodeUtf8, pyStr };
