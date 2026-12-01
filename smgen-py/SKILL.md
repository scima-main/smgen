---
name: smgen
description: Author study sheets (cram sheets, flashcards, practice packs, summaries) as validated JSON IR and render to PDF with the `smgen` CLI. Use for any make/fix/fit/fill/ink-save/variant request on study or revision documents.
---
# SMgen
You write semantic JSON (`*.smgen.json`). The tool owns fonts, measurement, pagination,
drawing. Never emit PDF/HTML/LaTeX/coordinates/hex colours. Every failure it reports is
a patch to your JSON.

## Loop
1. `smgen new --preset cram-1page|exam-booklet|flashcards|notebook -o d.smgen.json` or
   write `d`. `smgen guide --tokens N` = longer manual; `smgen capabilities --json` =
   what is installed.
2. `smgen validate d --level all --json` → apply each diagnostic's `fix`.
3. `smgen fit d --json` →
   `{ok,actualPages,applied[],suggestions[{estSavingMm,patch}],columnsTried?}`.
   `applied` = what the tool already did to your design.
4. Repair: `smgen patch d --ops o.json` with `{"ops":[RFC6902]}` (paths may be
   `#blockid/layout/span`; atomic, fail-closed). Re-run 2–3 after every patch.
5. `smgen render d -o out.pdf --report r.json` + any of: `--pages N` `--fill` `--columns
   N|auto` `--variant teacher|student|mono|letter|dyslexia|ink-saver` (or `--ink-saver`)
   `--answers inline|key|hidden|margin|rotate180` `--key-page` `--contents on|off|auto`
   `--no-boxes` `--draft`. All variants: `--all-variants -o dir`.
6. Vision check if available: `smgen preview d --contact-sheet`.
Exit codes: 0 ok · 1 usage · 2 schema · 3 lint · 4 fit · 5 asset/security · 6 backend ·
7 resource.

## Document
```
{"smgen":"1.0","requires":["core","presets:study","graphics:auto","data"],
 "meta":{"title","subject","sources":[{"id":"S1","label","pages"}]},
 "theme":{"preset":"cram|clean|notebook|blueprint|mono-laser|ink-saver|
                    high-contrast|dyslexia|exam-booklet"},
 "page":{"size":"a4|letter","margins":"10mm","columns":3|"auto","gutter":"4mm",
         "contents":true|"auto","header":{left,center,right},"footer":{...}},
 "fit":{"targetPages":1,"onOverflow":"shrink|drop|continue|error","fill":true,
        "minFont":"6.5pt","columnOptions":[1,2,3]},
 "answers":{"policy":"key","keyPage":"own"},
 "defs":{"glossary":{term:def},"components":{},"datasets":{}},"blocks":[...]}
```
Header/footer templates: `{{meta.title}} {{page}} {{pages}}`. Block =
`{id?,type,…fields,layout?,style?,when?}`; fields are flat; unknown keys fail unless
`x-`.

## Design rules
- `layout`: `span` n|"full" · `region` banner|side · `keep` with-next · `break`
  before|after · `priority` 1 (keep) … 5 (shrink/drop first) · `fit` shrink|clip|error ·
  `box` bool · `mode` (algorithm, see notes).
- Set `fit.targetPages` (+ `fill:true`): over → tool shrinks (density, then low-priority
  blocks, then drops p5 if `onOverflow:drop`); under → `fill` grows type/gaps to the
  page. Do not tune sizes by hand. Give 2–4 low-value blocks priority 5, the core 1–2.
  `columns:"auto"` lets it choose.
- Prefer structure to prose:
  comparison/timeline/steps/cheatTable/spider/formulaCard/qa/cloze over paragraphs;
  bullets ≤ 12 words.
- Wide blocks (timeline, spider, comparison, graph, glossary) need `span` ≥ 2 or "full".
- Units `"12mm" "1.2em" "40%" "1fr"` (bare number = mm); text size `"+1" "-1" "9pt"
  "1.4em"`; colours = tokens only: `ink muted accent ok warn danger paper mark`,
  `.soft`/`.mid` suffix.
- Answers are data (`a`, `solution`, `back`), never in stems. Display =
  `answers.policy`/variant (`teacher` ⇒ inline). Gate content:
  `"when":{"==":[{"var":"variant.audience"},"teacher"]}` (JSON-Logic subset: == != > <
  and or ! in var if cat + - * /).

## Field notes (the non-obvious bits)
- String shorthand. Plain strings are items for bullets numbered outline checklist steps
  objectives summaryBox selfCheck and tracker.rows. Object-item blocks take `"a | b"`
  strings: terms `term | def` · qa `q | a` · flashcards `front | back | hint` · kv `k |
  v` · timeline `at | label | text`; comparison row = `[feature,v1,v2]`. Any other
  string where an object is required fails E_TYPE.
- cheatTable.rows: objects keyed by `columns[].key`, or arrays in column order
  (mixable). comparison `values`: one per `cols`, each `"check"|"cross"|text`.
- answerKey.from: `"auto"` (default: all answer-bearing blocks) or `[block ids]`. One is
  auto-appended when policy is key/rotate180 and none exists.
- Two unrelated `fit`s: document `fit` = page budget; `layout.fit` = what one oversize
  block may do.
- `layout` on graph/tree/mindmap/spider/terms is EITHER a string (algorithm) OR the
  hints object. Need both → `{"span":"full","mode":"radial"}`. `"layout":"radial"` ≡
  `{"mode":"radial"}` and carries no span. Modes: graph layered|radial|grid|force · tree
  indented|sides|radial · mindmap,spider sides|radial · terms stacked|two-col|inline.
- `style`: `fill`/`stroke` (tokens) box a block that has no border of its own; `tone`
  token; `pad` in spacing units; `size`,`align` apply to paragraph; `color`,`weight`
  text. Rarely needed; prefer fields + `layout`.
- `section`, `repeat`, `use` are BLOCKS that expand before layout. section = heading +
  `children` (inherit its span/priority/region).
- repeat: `over` = `"@name"` (= `defs.datasets.name`, array of objects) or
  `"data/x.csv|json"` (pack/dir). Row vars `{{row.col}}` `{{index}}` (`as` renames row).
  `into:"items"` → ONE copy of `template` whose `items[0]` is repeated per row; no
  `into` → one template copy per row. Also `filter` (JSON-Logic on row), `sort`
  (`"-col"` = desc), `limit`.
- use: `{"type":"use","ref":"NAME","params":{…}}` instantiates `defs.components.NAME =
  {"params":{defaults},"template":block|[blocks]}`; params as `{{p.x}}`; nesting ≤ 8.
- Nested JSON → diagram: spider/mindmap/tree take `data` (keys = nodes, lists = leaves)
  or `root{label,children}`.
- Text (SMgen-markdown): `**b** *i* ~~s~~ ==hl== `code` $tex$ ~sub~ ^sup^ [[term]]
  {{c1::cloze}} [text](url) [S1] {.warn}x{/.} \esc`. Clickable: `@ref(id) @page(id)
  @eq(id) \eqref{id}`, `[[term]]`→glossary, question↔key. Referenced/numbered formulas
  get (n); `formula.uses:[ids]`. Give ids to anything referenced.

## Worked example (valid)
```
{"smgen":"1.0","requires":["core","presets:study","graphics:auto","data"],
 "page":{"columns":3},"fit":{"targetPages":1,"fill":true},
 "defs":{
  "datasets":{"vocab":[{"term":"ATP","def":"energy currency"},
                       {"term":"NADH","def":"electron carrier"}]},
  "components":{"tip":{"params":{"t":"","d":""},"template":
    {"type":"callout","tone":"tip","title":"{{p.t}}","text":"{{p.d}}"}}}},
 "blocks":[
  {"type":"section","title":"Respiration","layout":{"span":"full"},"children":[
   {"type":"cheatTable","columns":[{"key":"stage","label":"Stage","role":"key"},
     {"key":"where","label":"Where"},{"key":"atp","label":"ATP","align":"right"}],
    "rows":[{"stage":"Glycolysis","where":"cytosol","atp":"2"},
            ["Krebs","matrix","2"],["ETC","cristae","~28"]]},
   {"type":"repeat","over":"@vocab","into":"items","sort":"term",
    "template":{"type":"terms","layout":"two-col",
                "items":[{"term":"{{row.term}}","def":"{{row.def}}"}]}},
   {"type":"use","ref":"tip","params":{"t":"Trap","d":"Substrate-level != oxidative"}}]},
  {"type":"qa","layout":{"priority":4},"items":["Where is glycolysis? | Cytosol"]},
  {"type":"spider","layout":{"span":"full"},
   "data":{"ATP":{"Substrate-level":["glycolysis","Krebs"],"Oxidative":["ETC"]}}},
  {"type":"glossary","layout":{"priority":5}}]}
```

## Blocks (* required · [] list · [{}] list of objects · {} object · a|b enum)
Every block also takes id, layout, style, when.
[core]
heading{text*,level,number,eyebrow,rule,size}
paragraph{text*,size,leading,align:left|right|center|justify,indent}
quote{text*,attribution,tone}
code{text*,lang,lineNumbers,highlightLines[]}
formula{math*,numbered,uses[],note,where[{sym*,meaning,unit}],units}
callout{tone,title,icon,text*}
caption{text}
footnote{text}
divider{}
spacer{height}
bullets{items*[],marker,dense,icon}
numbered{items*[],start,resume,dense}
checklist{items*[],checked,answerSpace}
steps{items*[],orient:v|h,arrows}
terms{items*[{term*,def*,unit,example}]}
kv{items[{k*,v*}],data,cols}
outline{items*[]}
section{title,eyebrow,level,children*}
card{title,tone,children*}
row{tracks[],gap,children*}
grid = row
columns{n,gap,children*}
stack{gap,children*}
frame{aspect,children*}
pageBreak{}
[presets:study]
timeline{events*[{at*,label*,text,lane,tone}],orient:h|v,scale:linear|log|ordinal,
  bands[{from,to,label,tone}],lanes[],tickFormat}
flashcards{cards*[{front*,back*,hint}],cols,reveal:front|both|split}
qa{items*[{q*,a,marks,difficulty}],answerSpace}
cloze{text*,blankWidth,numbered,wordBank,answerSpace}
practice{problems*[{stem*,parts,marks,solution,rubric}],showSolution}
workedExample{title,given,find,steps*[{do*,why,math}],check}
comparison{cols*[],rows*[{feature*,values*}],marks:check|cross|text,highlight,verdict[]}
cheatTable{columns*[{key*,label,role,align,width}],rows*[],zebra,units,repeatHeader}
formulaCard{title,math*,vars[{sym*,meaning,unit}],useWhen,pitfall,example}
mnemonic{title,letters*[{char*,expands}],phrase,visual}
tileGrid{tiles*[{symbol*,number,label,sub,tone}],cols,aspect}
cycle{title,nodes*[{label*,text}],startAngle,arrows:loop|oneway}
ladder{rungs*[{label*,text}],direction:up|down}
venn{sets*[{label*,items}],intersections[{of*,items}]}
quadrant{axes{x,y},items*[{label*,q,xy}]}
glossary{cols,sortBy:alpha|order,includeUnused}
index{cols,sortBy:alpha|order}
objectives{items*[]}
summaryBox{title,items[],text,maxItems}
tracker{rows*[],passes*[],dateCells}
selfCheck{items*[],scale,legend}
answerKey{from,placement:last-page|inline|after-section,rotate180,cols}
annotatedFigure{asset*,pins[{n*,xy*,label}],legend,height}
qr{url*,label,size}
toc{depth,scope,checklist,title,cols}
miniToc{depth,scope}
proscons{title,pros[],cons[],prosLabel,consLabel,verdict}
matching{title,pairs*[{left*,right*}],shuffle}
[graphics:auto]
chart{kind*,title,data,dataRef,axes{x,y},series,annotate[{at,text}],printSafe,height}
graph{nodes*[{id*,label,shape,tone}],edges*[{from*,to*,label,kind}],rankdir:TB|LR,seed,
  height}
tree{root{label,text,children},data,title,maxDepth,edgeStyle:straight|curve|orthogonal}
mindmap = tree
spider = tree
[graphics:shapes]
canvas{width,height,units:mm|norm,shapes*[{type*,id,x,y,w,h,x2,y2,cx,cy,r,points,d,text,
  from,to,route,heads,name,asset,style,size}]}
[data]
repeat{over*,as,template*,filter,sort,limit,into}
use{ref*,params}

## Fix table
E_UNKNOWN_KEY typo/nesting (apply `fix`) · E_REQUIRED · E_ENUM · E_TYPE (string where
object needed: use `"a | b"` or an object) · E_REF_UNRESOLVED bad id · E_TABLE_COLS
comparison `values` ≠ `cols` · E_RAW_COLOR use tokens · E_RAW_MARKUP no html/latex
outside math · E_CLOZE_COLLISION · E_CAPABILITY add to `requires` · exit 4: apply
`suggestions` (widen span, remove p5 block, +cols, denser) else cut content · W_CONTRAST
darken token · spider/graph cramped → `span:"full"` or `--columns 2`.
