// Layout polish (shuffle + settle + lock) property test. Run after `npm run build`:  node test/polish.mjs
// For many random sheets of irregular blocks it checks that polish never costs a page, is deterministic,
// and that the engine's own overlap/bounds verification never had to restore a page.
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const SMgen = require("../dist/smgen.js");
let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const words = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon".split(" ");
const sentence = (n) => Array.from({ length: n }, () => pick(words)).join(" ") + ".";
function block(i) {
  const t = pick(["paragraph", "bullets", "callout", "kv", "paragraph", "bullets", "steps"]), lay = rnd() < 0.2 ? { span: 2 } : rnd() < 0.08 ? { span: "full" } : {};
  const id = "b" + i, n = 4 + Math.floor(rnd() * 40);
  if (t === "bullets") return { id, type: t, items: Array.from({ length: 2 + Math.floor(rnd() * 6) }, () => sentence(3 + Math.floor(rnd() * 8))), layout: lay };
  if (t === "steps") return { id, type: t, items: Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => sentence(3 + Math.floor(rnd() * 6))), layout: lay };
  if (t === "kv") return { id, type: t, items: Array.from({ length: 2 + Math.floor(rnd() * 5) }, () => pick(words) + " | " + sentence(2)), layout: lay };
  if (t === "callout") return { id, type: t, tone: pick(["definition", "warn", "tip"]), text: sentence(n), layout: lay };
  return { id, type: t, text: sentence(n), layout: lay };
}
let trials = 0, fewer = 0, same = 0, worse = 0, moved = 0, shaped = 0, snapped = 0, stretched = 0, reverted = 0, nondet = 0, unevenAuto = 0, unevenFixed = 0, spanViolations = 0;
for (let k = 0; k < 120; k++) {
  const cols = pick([2, 3, 3, 4]), nb = 8 + Math.floor(rnd() * 30);
  const doc = { smgen: "1.0", requires: ["core", "presets:study"], meta: { title: "t" }, theme: { preset: "cram" }, page: { size: "a4", margins: "10mm", columns: cols, gutter: "4mm" }, fit: { targetPages: pick([1, 2, 3]), fill: rnd() < 0.5, onOverflow: "continue" }, blocks: Array.from({ length: nb }, (_, i) => block(i)) };
  const run = (polish) => { try { return SMgen.render(JSON.parse(JSON.stringify(doc)), { polish, draft: true }); } catch (e) { if (!globalThis.__e) { globalThis.__e = 1; console.error(e.message, JSON.stringify((e.diagnostics || []).slice(0, 3))); } return null; } };
  const a = run(false), b = run(true), b2 = run(true);
  const fixedDoc = JSON.parse(JSON.stringify(doc)); fixedDoc.fit.autoSpan = false; let c = null; try { c = SMgen.render(fixedDoc, { draft: true }); } catch (e) {}
  if (!a || !b || !c) continue; trials++;
  unevenAuto += b.report.fit.polish.unevenMm; unevenFixed += c.report.fit.polish.unevenMm; if (c.report.fit.polish.shaped) spanViolations++;
  if (b.pages > a.pages) worse++; else if (b.pages < a.pages) fewer++; else same++;
  if (Buffer.compare(Buffer.from(b.pdf), Buffer.from(b2.pdf)) !== 0) nondet++;
  const p = b.report.fit.polish; if (p) { moved += p.moved; shaped += p.shaped; snapped += p.snapped; stretched += p.stretched; reverted += p.reverted; }
}
console.log({ trials, same, fewer, worse, moved, shaped, snapped, stretched, reverted, nondet, unevenMmWithAutoSpan: +unevenAuto.toFixed(1), unevenMmWithout: +unevenFixed.toFixed(1) });
// autoSpan:false must never reshape; letting polish choose block shapes must leave the sheets no more uneven overall
if (trials < 60 || worse || reverted || nondet || spanViolations || unevenAuto > unevenFixed) { console.error("FAIL"); process.exit(1); }
console.log("OK");
