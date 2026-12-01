// expand.js — macros (use/repeat), `when` gating, section flattening, answer collection.
import { SmgenError, EXIT } from "./core.js";
import { exprEval } from "./spec.js";
import * as T from "./text.js";
import { isObj, isStr, has, deepcopy, escapeRe, pyStr, sortedBy, sha256, PyRandom } from "./util.js";

const MAX_DEPTH = 8;
export const lk = (bid, i) => bid + "\u0001" + i;

function interp(v, scope) {
  if (isStr(v)) {
    const keys = Object.keys(scope).map(escapeRe).join("|");
    if (!keys) return v;
    const body = "\\{\\{\\s*(" + keys + ")((?:\\.[\\w\\-]+)*)\\s*\\}\\}";
    const look = (m) => { let cur = scope[m[1]]; for (const part of m[2].split(".").filter((p) => p)) cur = isObj(cur) ? (has(cur, part) ? cur[part] : "") : ""; return cur; };
    const fm = new RegExp("^" + body + "$").exec(v.trim());
    if (fm) return look(fm);
    return v.replace(new RegExp(body, "g"), (...a) => pyStr(look(a)));
  }
  if (Array.isArray(v)) return v.map((x) => interp(x, scope));
  if (isObj(v)) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = interp(x, scope); return o; }
  return v;
}
function num(x) { if (x === null || x === undefined || x === "") return x === "" ? x : x; const f = Number(x); return Number.isNaN(f) || typeof x === "object" ? x : (typeof x === "string" && x.trim() === "" ? x : f); }

export function expandBlocks(blocks, project, depth = 0, prefix = "") {
  if (depth > MAX_DEPTH) throw new SmgenError("macro depth exceeds " + MAX_DEPTH, EXIT.LINT, "E_MACRO_DEPTH");
  const out = [];
  const comps = (project.doc.defs || {}).components || {};
  for (const b of blocks) {
    if (!isObj(b)) { out.push(b); continue; }
    const t = b.type;
    if (t === "use") {
      const comp = comps[b.ref] || project.partials[b.ref];
      if (!comp) throw new SmgenError("use: unknown component '" + b.ref + "'", EXIT.LINT, "E_USE_UNKNOWN");
      const params = Object.assign({}, isObj(comp.params) ? comp.params : {}, b.params || {});
      let tpl = has(comp, "template") ? comp.template : comp.blocks; tpl = Array.isArray(tpl) ? tpl : [tpl];
      const res = expandBlocks(interp(deepcopy(tpl), { p: params }), project, depth + 1, (b.id || "use") + ".");
      res.forEach((r, i) => {
        if (b.layout && isObj(r)) r.layout = Object.assign({}, b.layout, r.layout || {});
        if (isObj(r) && !r.id) r.id = (b.id || "use") + "." + (i + 1);
      });
      out.push(...res);
    } else if (t === "repeat") {
      let rows = project.dataset(b.over); const v = b.as || "row";
      if (isObj(rows)) rows = has(rows, "rows") ? rows.rows : Object.values(rows);
      if (b.filter !== undefined && b.filter !== null) rows = rows.filter((r) => exprEval(b.filter, { [v]: r, row: r }));
      if (b.sort) {
        let k = b.sort; const desc = k.startsWith("-"); k = k.replace(/^-+/, "");
        const key = (r) => { const n = has(r, k) ? num(r[k]) : null; return [n === null || n === undefined ? "0none" : typeof n === "number" ? "1float" : "2str", n === null || n === undefined ? 0 : n]; };
        rows = sortedBy(rows, key, desc);
      }
      if (b.limit) rows = rows.slice(0, parseInt(b.limit, 10));
      const tpl = b.template, bid = b.id || "rep";
      if (b.into) {
        const blk = deepcopy(tpl), itemT = blk[b.into][0];
        blk[b.into] = rows.map((r, i) => interp(deepcopy(itemT), { [v]: r, index: i + 1 }));
        if (!has(blk, "id")) blk.id = bid;
        if (b.layout) blk.layout = Object.assign({}, b.layout, blk.layout || {});
        out.push(...expandBlocks([blk], project, depth + 1));
      } else {
        rows.forEach((r, i) => {
          const blk = interp(deepcopy(tpl), { [v]: r, index: i + 1 });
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

export function pruneWhen(blocks, data) {
  const out = [];
  for (let b of blocks) {
    if (has(b, "when") && !exprEval(b.when, data)) continue;
    if (Array.isArray(b.children)) { b = Object.assign({}, b); b.children = pruneWhen(b.children, data); }
    out.push(b);
  }
  return out;
}

export function flattenSections(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.type !== "section") { out.push(b); continue; }
    const lay = Object.assign({}, b.layout || {});
    const pick = {}; for (const k of ["span", "region", "priority"]) if (has(lay, k)) pick[k] = lay[k];
    const h = { type: "heading", id: (b.id || "sec") + ".h", text: b.title || "", level: has(b, "level") ? b.level : 2, layout: Object.assign({}, pick, { keep: "with-next" }) };
    if (b.eyebrow) h.eyebrow = b.eyebrow;
    out.push(h);
    for (let k of flattenSections(b.children || [])) { k = Object.assign({}, k); k.layout = Object.assign({}, pick, k.layout || {}); out.push(k); }
  }
  return out;
}

export function walkFlat(blocks) {
  const out = [];
  const rec = (bs) => { for (const b of bs) { out.push(b); if (Array.isArray(b.children)) rec(b.children); } };
  rec(blocks); return out;
}

export function matchingOrder(b, seed = 0) {
  const n = (b.pairs || []).length, order = [...Array(n).keys()];
  if ((has(b, "shuffle") ? b.shuffle : true) && n > 1) {
    const rnd = new PyRandom(parseInt(sha256(b.id + ":" + seed).slice(0, 12), 16));
    for (let k = 0; k < 5; k++) { rnd.shuffle(order); if (order.some((v, i) => v !== i)) break; }
  }
  return order;
}

export function collectAnswers(blocks, seed = 0) {
  const labels = new Map(), entries = []; let q = 0, p = 0, c = 0, f = 0, mcount = 0;
  for (const b of walkFlat(blocks)) {
    const t = b.type, bid = b.id;
    if (t === "qa") {
      (b.items || []).forEach((it, i) => { q++; labels.set(lk(bid, i), "Q" + q); if (it.a !== undefined && it.a !== null) entries.push({ label: "Q" + q, text: it.a, block: bid }); });
    } else if (t === "practice") {
      (b.problems || []).forEach((pr, i) => {
        p++; labels.set(lk(bid, i), "P" + p);
        if (pr.solution !== undefined && pr.solution !== null) entries.push({ label: "P" + p, text: pr.solution, block: bid });
        (pr.parts || []).forEach((pt, j) => { const lab = "P" + p + "(" + (pt.label || String.fromCharCode(97 + j)) + ")"; if (pt.solution !== undefined && pt.solution !== null) entries.push({ label: lab, text: pt.solution, block: bid }); });
      });
    } else if (t === "cloze") {
      c++; labels.set(lk(bid, "cloze"), "C" + c);
      const txt = Array.isArray(b.text) ? T.inlineToMd(b.text) : (b.text || "");
      const ans = [...txt.matchAll(/\{\{c(\d+)::(.+?)\}\}/g)].map((m) => [m[1], m[2]]);
      if (ans.length) entries.push({ label: "C" + c, text: ans.map(([a, x]) => "**" + a + "** " + x).join("  ·  "), block: bid });
    } else if (t === "matching") {
      mcount++; const order = matchingOrder(b, seed); labels.set(lk(bid, "matching"), "M" + mcount);
      entries.push({ label: "M" + mcount, text: order.map((_, i) => (i + 1) + "→" + String.fromCharCode(97 + order.indexOf(i))).join("  ·  "), block: bid });
    } else if (t === "flashcards") {
      (b.cards || []).forEach((cd, i) => { f++; labels.set(lk(bid, i), "F" + f); entries.push({ label: "F" + f, text: cd.back, block: bid }); });
    }
  }
  return [labels, entries];
}
