// export.js — markdown / HTML exports of the flattened IR (semantic, not layout).
import * as T from "./text.js";
import { matchingOrder } from "./expand.js";
import { treeOf } from "./diagrams.js";
import { htmlEscape, isStr, has } from "./util.js";

const P = (x) => (x !== null && x !== undefined ? T.plain(x) : "");
const itemText = (it) => (isStr(it) ? it : it.text || "");

export function blockMd(b, prep) {
  const t = b.type, sp = prep.policy !== "hidden" ? (x) => "||" + x + "||" : () => "";
  if (t === "heading") return "#".repeat(parseInt(has(b, "level") ? b.level : 2, 10)) + " " + P(b.text);
  if (t === "paragraph") return P(b.text);
  if (t === "quote") return "> " + P(b.text) + (b.attribution ? "\n> — " + b.attribution : "");
  if (t === "code") return "```" + (b.lang || "") + "\n" + b.text + "\n```";
  if (t === "formula") return "$$ " + b.math + " $$";
  if (t === "callout") return "> **" + (b.title || (b.tone || "note").toUpperCase()) + ":** " + P(b.text);
  if (["bullets", "outline", "summaryBox", "objectives", "checklist"].includes(t)) {
    const out = []; if (t === "summaryBox" && b.text) out.push(P(b.text));
    const rec = (its, d) => { for (const it of its) { out.push("  ".repeat(d) + "- " + P(itemText(it))); if (!isStr(it) && it.children) rec(it.children, d + 1); } };
    rec(b.items || [], 0); return out.join("\n");
  }
  if (t === "numbered") return b.items.map((it, i) => i + 1 + ". " + P(itemText(it))).join("\n");
  if (t === "steps") return b.items.map((it, i) => i + 1 + ". " + P(isStr(it) ? it : (it.title || "") + " " + (it.text || ""))).join("\n");
  if (t === "terms") return b.items.map((i) => "- **" + P(i.term) + "** — " + P(i.def)).join("\n");
  if (t === "kv") return b.items.map((i) => "- **" + P(i.k) + "**: " + P(i.v)).join("\n");
  if (t === "qa") return b.items.map((q, i) => i + 1 + ". " + P(q.q) + "\n   - " + sp(P(has(q, "a") ? q.a : ""))).join("\n");
  if (t === "flashcards") return b.cards.map((c) => "- **" + P(c.front) + "** → " + sp(P(c.back))).join("\n");
  if (t === "matching") { const o = matchingOrder(b, prep.seed), ps = b.pairs; return ps.map((_, i) => i + 1 + ". " + P(ps[i].left) + "  ⇢  " + String.fromCharCode(97 + i) + ") " + P(ps[o[i]].right) + "  " + sp("→ " + String.fromCharCode(97 + o.indexOf(i)))).join("\n"); }
  if (t === "proscons") return "**Pros**\n" + (b.pros || []).map((x) => "- " + P(x)).join("\n") + "\n\n**Cons**\n" + (b.cons || []).map((x) => "- " + P(x)).join("\n");
  if (["tree", "mindmap", "spider"].includes(t)) { const out = []; const rec = (n, d) => { out.push("  ".repeat(d) + "- " + P(n.label) + (n.text ? " — " + P(n.text) : "")); (n.children || []).forEach((c) => rec(c, d + 1)); }; rec(treeOf(b), 0); return out.join("\n"); }
  if (t === "toc") return prep.headings.filter(([l]) => l <= (b.depth || 2)).map(([l, tx]) => "  ".repeat(l - 1) + "- [ ] " + P(tx)).join("\n");
  if (t === "cloze") return P(b.text);
  if (t === "comparison") {
    const g = (v) => ({ check: "✓", cross: "✗" }[v] || P(v));
    return ["| | " + b.cols.join(" | ") + " |", "|---|" + "---|".repeat(b.cols.length)].concat(b.rows.map((r) => "| " + P(r.feature) + " | " + r.values.map(g).join(" | ") + " |")).join("\n");
  }
  if (t === "cheatTable") {
    const cols = b.columns, rows = ["| " + cols.map((c) => P(has(c, "label") ? c.label : c.key)).join(" | ") + " |", "|" + "---|".repeat(cols.length)];
    for (const r of b.rows) { const v = r && !Array.isArray(r) ? cols.map((c) => (has(r, c.key) ? r[c.key] : "")) : r; rows.push("| " + v.map((x) => P(String(x))).join(" | ") + " |"); }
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
export function toMd(prep) {
  const t = (prep.doc.meta || {}).title || "", parts = t ? ["# " + P(t)] : [];
  for (const b of prep.flow) { const x = blockMd(b, prep); if (x) parts.push(x); }
  return parts.join("\n\n") + "\n";
}
export function toHtml(prep) {
  const md = toMd(prep), out = []; let buf = [];
  const flush = () => { if (buf.length) { out.push("<p>" + buf.join(" ") + "</p>"); buf = []; } };
  const inline = (s) => { s = htmlEscape(s); s = s.replace(/\|\|(.+?)\|\|/g, '<details class="spoiler"><summary>reveal</summary>$1</details>'); s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"); return s.replace(/(?<!\*)\*(.+?)\*(?!\*)/g, "<em>$1</em>"); };
  const lines = md.split("\n"); let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith("```")) { flush(); let j = i + 1; const code = []; while (j < lines.length && !lines[j].startsWith("```")) { code.push(lines[j]); j++; } out.push("<pre><code>" + htmlEscape(code.join("\n")) + "</code></pre>"); i = j + 1; continue; }
    let m = /^(#{1,6}) (.*)/.exec(l);
    if (m) { flush(); out.push("<h" + m[1].length + ">" + inline(m[2]) + "</h" + m[1].length + ">"); i++; continue; }
    if (l.startsWith("|")) {
      flush(); const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) { if (!/^\|[-| ]+\|$/.test(lines[i])) rows.push(lines[i].replace(/^\||\|$/g, "").split("|").map((c) => c.trim())); i++; }
      out.push("<table>" + rows.map((r, k) => "<tr>" + r.map((c) => "<" + (k === 0 ? "th" : "td") + ">" + inline(c) + "</" + (k === 0 ? "th" : "td") + ">").join("") + "</tr>").join("") + "</table>"); continue;
    }
    if (/^\s*(- |\d+\. )/.test(l)) {
      flush(); const tag = /^\s*\d+\./.test(l) ? "ol" : "ul", items = [];
      while (i < lines.length && /^\s*(- |\d+\. |   - )/.test(lines[i])) { items.push(lines[i].replace(/^\s*(- |\d+\. )/, "")); i++; }
      out.push("<" + tag + ">" + items.map((x) => "<li>" + inline(x) + "</li>").join("") + "</" + tag + ">"); continue;
    }
    if (l.startsWith(">")) { flush(); out.push("<blockquote>" + inline(l.replace(/^[> ]+/, "")) + "</blockquote>"); i++; continue; }
    if (!l.trim()) flush(); else if (l.trim() === "---") { flush(); out.push("<hr>"); } else buf.push(inline(l));
    i++;
  }
  flush();
  const css = "details.spoiler{display:inline-block;vertical-align:top;background:#eef3ff;border-radius:.3rem;padding:.05rem .4rem}details.spoiler summary{cursor:pointer;color:#1f6feb}body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:.3rem .6rem}blockquote{border-left:4px solid #1f6feb;margin:1rem 0;padding:.2rem 1rem;background:#f4f8ff}";
  return "<!doctype html><meta charset=utf-8><title>" + htmlEscape(prep.title) + "</title><style>" + css + "</style>" + out.join("\n") + "\n";
}
