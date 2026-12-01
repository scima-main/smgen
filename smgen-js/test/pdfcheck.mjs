import fs from "fs"; import { createRequire } from "module";
const SMgen = createRequire(import.meta.url)("../dist/smgen.js");
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const f = process.argv[2], o = JSON.parse(process.argv[3] || "{}");
const r = SMgen.render(fs.readFileSync(f, "utf8"), o);
fs.writeFileSync(process.argv[4], r.pdf);
const doc = await pdfjs.getDocument({ data: new Uint8Array(r.pdf), verbosity: 0 }).promise;
let links = 0, uri = 0, textLen = 0;
for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); const an = await p.getAnnotations(); links += an.filter((a) => a.dest).length; uri += an.filter((a) => a.url).length; const t = await p.getTextContent(); textLen += t.items.length; }
const ol = await doc.getOutline(); const dests = await doc.getDestinations();
console.log("pages", doc.numPages, "internalLinks", links, "uriLinks", uri, "textItems", textLen, "outline", ol ? ol.length : 0, "namedDests", Object.keys(dests || {}).length, "bytes", r.pdf.length);
