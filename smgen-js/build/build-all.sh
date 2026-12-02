#!/usr/bin/env bash
# Build everything for smgen-js and refresh the committed bundles.
#   build/build-all.sh           esbuild bundles (iife / minified iife / esm) copied next to package.json
#   build/build-all.sh --fonts   also regenerate src/fontdata.js first (needs python3, fonttools, system DejaVu fonts)
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${1:-}" == "--fonts" ]]; then
  python3 build/make-fonts.py
fi

[[ -d node_modules ]] || npm install --no-audit --no-fund
npm run build

# Sanity check: the minified bundle must load and expose the API.
node -e 'const S=require("./dist/smgen.min.js"); if(typeof S.render!=="function") throw new Error("smgen.min.js: render() missing")'

cp dist/smgen.js dist/smgen.esm.js dist/smgen.min.js .
ls -l smgen.js smgen.esm.js smgen.min.js
