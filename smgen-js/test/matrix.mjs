import fs from "fs"; import { createRequire } from "module";
const SMgen = createRequire(import.meta.url)("../dist/smgen.js");
const py = JSON.parse(fs.readFileSync("/home/claude/out/py-matrix.json"));
const EX = "/home/claude/smgentool/examples/";
const map = { "--fill": (o) => (o.fill = true), "--ink-saver": (o) => (o.inkSaver = true), "--key-page": (o) => (o.keyPage = true) };
let bad = 0;
for (const c of py) {
  const o = { variants: [] }; const a = c.args;
  for (let i = 0; i < a.length; i++) { if (a[i] === "--columns") o.columns = a[++i]; else if (a[i] === "--variant") o.variants.push(a[++i]); else if (a[i] === "--pages") o.pages = +a[++i]; else if (a[i] === "--answers") o.answers = a[++i]; else if (a[i] === "--contents") o.contents = a[++i]; else map[a[i]](o); }
  let rep; try { rep = SMgen.fit(fs.readFileSync(EX + c.file, "utf8"), o); } catch (e) { rep = { err: e.stack.split("\n").slice(0, 3).join(" | ") }; }
  const p = c.rep, keys = ["ok", "actualPages", "density", "used", "columns", "contents"];
  const diff = keys.filter((k) => JSON.stringify(rep[k]) !== JSON.stringify(p[k]));
  const ap = JSON.stringify(rep.applied) === JSON.stringify(p.applied), fl = JSON.stringify(rep.fill) === JSON.stringify(p.fill);
  const ok = !diff.length && ap && fl && !rep.err; if (!ok) bad++;
  console.log(ok ? "OK  " : "DIFF", c.file, a.join(" "), ok ? "" : JSON.stringify({ diff: diff.map((k) => [k, rep[k], p[k]]), ap, fl, err: rep.err, js: rep.applied, py: p.applied }).slice(0, 600));
}
console.log("bad", bad);
