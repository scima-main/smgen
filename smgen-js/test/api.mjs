import fs from "fs"; import { createRequire } from "module";
const SMgen = createRequire(import.meta.url)("../dist/smgen.js");
const doc = SMgen.parse(fs.readFileSync("/home/claude/smgentool/examples/respiration.smgen.json", "utf8"));
// patch
const d2 = SMgen.patch(doc, { ops: [{ op: "add", path: "/blocks/-", value: { type: "paragraph", text: "added" } }] });
console.log("patch ok", d2.blocks.length === doc.blocks.length + 1);
try { SMgen.patch(doc, [{ op: "remove", path: "/nope/1" }]); } catch (e) { console.log("patch err", e.errcode); }
// export
console.log("md", SMgen.exportDoc(doc, "md").split("\n").slice(0, 4).join(" | "));
console.log("html", SMgen.exportDoc(doc, "html").length);
// format / new / schema / guide / capabilities
console.log("new", SMgen.newDocument("cram-1page").blocks.length, "schema defs", Object.keys(SMgen.schema().$defs).length, "guide", SMgen.guide(2000).tokens, "caps", SMgen.capabilities().installed.length);
// pack with image + csv dataset
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFklEQVR4nGP8z8Dwn4GBgYGJAQoAHhgCAh6X4CYAAAAASUVORK5CYII=", "base64"));
const pd = { smgen: "1.0", requires: ["core", "presets:study", "data"], blocks: [{ type: "annotatedFigure", asset: "img/a.png", pins: [{ n: 1, xy: [0.5, 0.5], label: "mid" }] }, { type: "repeat", over: "data/v.csv", into: "items", template: { type: "terms", items: [{ term: "{{row.t}}", def: "{{row.d}}" }] } }] };
const pk = SMgen.pack(pd, { "img/a.png": png, "data/v.csv": "t,d\nalpha,first\nbeta,second\n" });
console.log("pack", pk.members, pk.bytes.length, pk.sha256.slice(0, 12), "deterministic", SMgen.pack(pd, { "img/a.png": png, "data/v.csv": "t,d\nalpha,first\nbeta,second\n" }).sha256 === pk.sha256);
const r = SMgen.render(pk.bytes); fs.writeFileSync("/home/claude/out/pack.pdf", r.pdf); console.log("pack render", r.pages, r.report.fit.ok);
// asset via inline assets
const r2 = SMgen.render(pd, { assets: { "img/a.png": png, "data/v.csv": "t,d\nx,y\n" } }); console.log("inline assets", r2.pages);
// errors
try { SMgen.render({ smgen: "1.0", blocks: [{ type: "paragraph" }] }); } catch (e) { console.log("schema err", e.errcode, e.diagnostics[0].code); }
try { SMgen.render({ smgen: "1.0", blocks: [{ type: "annotatedFigure", asset: "../../etc/passwd", pins: [] }] }); } catch (e) { console.log("traversal", e.errcode, e.diagnostics.map((d) => d.code).join()); }
// fit failure
const big = { smgen: "1.0", fit: { targetPages: 1, onOverflow: "error" }, blocks: Array.from({ length: 60 }, (_, i) => ({ type: "paragraph", text: "Lorem ipsum ".repeat(60) + i })) };
const f = SMgen.render(big); console.log("overflow written", f.written, f.report.fit.actualPages, f.report.fit.ok);
const f2 = SMgen.render(big, { draft: true }); console.log("draft written", f2.written, !!f2.pdf);
console.log("variants", SMgen.renderAllVariants(doc).map((v) => v.name + ":" + v.report.pages).join());
