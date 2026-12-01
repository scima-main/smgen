import { build } from "esbuild";
import fs from "fs";
const common = { entryPoints: ["src/index.js"], bundle: true, target: ["es2020"], legalComments: "none", charset: "utf8" };
const banner = "/*! SMgen JS " + JSON.parse(fs.readFileSync("package.json", "utf8")).version + " — study-sheet IR -> deterministic PDF. Embeds a subset of DejaVu fonts (Bitstream Vera licence) and fflate (MIT). */";
const foot = 'if(typeof module!=="undefined"&&module.exports){module.exports=SMgen;}if(typeof window!=="undefined"){window.SMgen=SMgen;}';
await build({ ...common, format: "iife", globalName: "SMgen", outfile: "dist/smgen.js", banner: { js: banner }, footer: { js: foot } });
await build({ ...common, format: "iife", globalName: "SMgen", outfile: "dist/smgen.min.js", minify: true, banner: { js: banner }, footer: { js: foot } });
await build({ ...common, format: "esm", outfile: "dist/smgen.esm.js", banner: { js: banner } });
for (const f of fs.readdirSync("dist")) console.log(f, fs.statSync("dist/" + f).size);
