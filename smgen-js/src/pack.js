// pack.js — .smgen ZIP packs (in memory): read / build, deterministic archives, lock files.
import { zipSync, unzipSync } from "fflate";
import { SmgenError, EXIT, Project, TOOL_VERSION, SMGEN_VERSION, LIMITS, sha256, dumps, safeMember, parseDocText, decodeUtf8, normpath } from "./core.js";
import { canonicalize } from "./spec.js";
import { utf8, isStr, isObj } from "./util.js";

const EPOCH = new Date(315532800000);
export function isZip(u8) { return u8 && u8.length > 3 && u8[0] === 0x50 && u8[1] === 0x4b && (u8[2] === 3 || u8[2] === 5); }

export function readPack(u8) {
  let total = 0, count = 0; const files = {};
  const raw = unzipSync(u8, { filter: (f) => {
    count++; if (count > LIMITS.zip_members) throw new SmgenError("too many members in pack", EXIT.ASSET, "E_ZIP_LIMIT");
    total += f.originalSize;
    if (f.originalSize > LIMITS.zip_member || total > LIMITS.zip_total) throw new SmgenError("pack too large", EXIT.ASSET, "E_ZIP_BOMB");
    if (f.size && f.originalSize / f.size > LIMITS.zip_ratio && f.originalSize > 2 ** 20) throw new SmgenError("suspicious compression ratio in " + f.name, EXIT.ASSET, "E_ZIP_BOMB");
    return !f.name.endsWith("/");
  } });
  for (const [name, data] of Object.entries(raw)) files[safeMember(name)] = data;
  return files;
}
function zipBytes(files) { const o = {}; for (const n of Object.keys(files).sort()) o[n] = [files[n], { level: 6, mtime: EPOCH }]; return zipSync(o); }

export function projectFromPack(u8) {
  const files = readPack(u8);
  if (!("manifest.json" in files)) throw new SmgenError("pack lacks manifest.json", EXIT.SCHEMA, "E_MANIFEST");
  const man = parseDocText(decodeUtf8(files["manifest.json"]), "manifest.json");
  for (const [name, h] of Object.entries(man.files || {})) if (!(name in files) || sha256(files[name]) !== h) throw new SmgenError("hash mismatch for " + name, EXIT.ASSET, "E_HASH");
  const entry = man.entrypoint || "document.json";
  if (!(entry in files)) throw new SmgenError("entrypoint " + entry + " missing", EXIT.SCHEMA, "E_MANIFEST");
  return new Project(parseDocText(decodeUtf8(files[entry]), entry), "pack", files, man);
}
/** Accept an IR object, JSON text, or the bytes of a .smgen pack. */
export function loadProject(input, assets = null) {
  let p;
  if (input instanceof Project) p = input;
  else if (input instanceof Uint8Array || input instanceof ArrayBuffer) { const u = input instanceof ArrayBuffer ? new Uint8Array(input) : input; p = isZip(u) ? projectFromPack(u) : new Project(parseDocText(decodeUtf8(u))); }
  else if (isStr(input)) p = new Project(parseDocText(input.replace(/^\uFEFF/, "")));
  else if (isObj(input)) p = new Project(input);
  else throw new SmgenError("expected a document object, JSON text, or .smgen bytes", EXIT.USAGE, "E_USAGE");
  return assets ? p.withAssets(assets) : p;
}

const refsOf = (doc) => {
  const out = new Set();
  const rec = (v, k) => { if (isObj(v)) for (const [kk, x] of Object.entries(v)) rec(x, kk); else if (Array.isArray(v)) v.forEach((x) => rec(x, k)); else if (isStr(v) && ["asset", "dataRef", "over"].includes(k) && !v.startsWith("data:") && !v.startsWith("@") && !v.includes("://")) out.add(normpath(v.replace(/\\/g, "/"))); };
  rec(doc); return out;
};
/** Build a .smgen pack from a document plus a {path: bytes|string} map of assets. Deterministic. */
export function buildPack(doc, assets = {}) {
  const d = canonicalize(doc), files = { "document.json": utf8(dumps(d)) };
  for (const [k, v] of Object.entries(assets)) files[safeMember(k)] = isStr(v) ? utf8(v) : v;
  const proj = new Project(d, null, files);
  for (const rel of refsOf(d)) if (!(rel in files)) proj.assetBytes(rel);
  const fonts = {}; for (const n of Object.keys(files)) if (n.startsWith("fonts/")) fonts[n] = { license: "unrecorded" };
  const mfiles = {}; for (const n of Object.keys(files).sort()) mfiles[n] = sha256(files[n]);
  const manifest = { smgen: SMGEN_VERSION, entrypoint: "document.json", requires: d.requires || [], files: mfiles, fonts };
  const lock = { tool: "SMgen", toolVersion: TOOL_VERSION, runtime: "js", docSha256: sha256(files["document.json"]), members: Object.assign({}, mfiles) };
  files["lock.json"] = utf8(dumps(lock)); manifest.files["lock.json"] = sha256(files["lock.json"]);
  files["manifest.json"] = utf8(dumps(manifest));
  const data = zipBytes(files); return { bytes: data, members: Object.keys(files).length, sha256: sha256(data) };
}
export function unpack(u8) { return readPack(u8); }
