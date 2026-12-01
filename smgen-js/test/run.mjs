import fs from "fs";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const SMgen = require("../dist/smgen.js");
const ex = "/home/claude/smgentool/examples/";
const out = "/home/claude/out/"; fs.mkdirSync(out, { recursive: true });
for (const [name, file] of [["respiration", "respiration.smgen.json"], ["links-and-spider", "links-and-spider.smgen.json"]]) {
  try {
    const t0 = Date.now();
    const r = SMgen.render(fs.readFileSync(ex + file, "utf8"));
    fs.writeFileSync(out + name + ".pdf", r.pdf);
    const ref = JSON.parse(fs.readFileSync("/home/claude/ref/" + name + ".report.json"));
    console.log(name, "pages", r.pages, "ref", ref.pages, "density", r.report.density, ref.density, "used", r.report.fit.used, ref.fit.used, "applied", JSON.stringify(r.report.fit.applied), "ms", Date.now() - t0, "bytes", r.pdf.length);
  } catch (e) { console.log(name, "ERR", e.stack, JSON.stringify((e.diagnostics || []).slice(0, 5))); }
}
