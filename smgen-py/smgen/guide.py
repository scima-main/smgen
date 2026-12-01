"""smgen.guide — budget-sized authoring manual for the LLM + `new` skeletons."""
import json, re
from .spec import FIELDS, REQUIRED, PURPOSE, CAPS, LEVELS, CONTAINERS
from .theme import PRESETS


def _fdesc(d):
    k = d[0]
    if k == "enum": return "|".join(str(x) for x in d[1])
    if k == "list": return "[" + _fdesc(d[1]) + "]"
    if k == "obj": return "{" + ",".join(list(d[1])[:6]) + "}"
    if k == "oneof": return _fdesc(d[1][0]) if d[1][0][0] != "str" else "str"
    if k == "int" and d[1] is not None: return "int %s-%s" % (d[1], d[2])
    return {"str": "str", "num": "num", "bool": "bool", "len": "len", "any": "any", "null": "null", "int": "int", "block": "block"}[k]


def catalog(level):
    caps = LEVELS[level]
    lines = []
    for c in caps:
        lines.append("### capability `%s`" % c)
        for t in CAPS[c]:
            f = FIELDS[t]; req = set(REQUIRED.get(t, ()))
            fs = ", ".join(("%s*" if k in req else "%s") % k + (":" + _fdesc(v) if v[0] in ("enum",) else "") for k, v in f.items())
            if t in CONTAINERS: fs += (", " if fs else "") + "children*:[block]"
            lines.append("- `%s` — %s. fields: %s" % (t, PURPOSE.get(t, ""), fs or "(none)"))
    return "\n".join(lines)


EX = {
"minimal": ('Minimal 1-page cram sheet', {"smgen": "1.0", "requires": ["core", "presets:study"], "meta": {"title": "Topic — Cram"},
  "theme": {"preset": "cram"}, "page": {"size": "a4", "margins": "10mm", "columns": 3, "gutter": "4mm"},
  "fit": {"targetPages": 1, "onOverflow": "shrink"}, "answers": {"policy": "key"},
  "blocks": [{"id": "sum", "type": "summaryBox", "layout": {"span": "full", "priority": 1}, "items": ["Key fact **one**", "Key fact two"]},
             {"type": "terms", "layout": {"priority": 2}, "items": [{"term": "Term", "def": "Meaning"}]},
             {"type": "callout", "tone": "trap", "text": "Common mistake."}]}),
"timeline": ("Timeline (ordinal) spanning 2 columns", {"id": "tl", "type": "timeline", "orient": "h", "scale": "ordinal", "layout": {"span": 2, "priority": 1},
  "events": [{"at": "1", "label": "Step A", "text": "detail"}, {"at": "2", "label": "Step B"}]}),
"timeline-years": ("Dated timeline, linear scale, with era band", {"type": "timeline", "scale": "linear", "layout": {"span": "full"},
  "bands": [{"from": 1914, "to": 1918, "label": "WWI"}], "events": [{"at": 1914, "label": "Outbreak"}, {"at": 1918, "label": "Armistice"}]}),
"qa": ("Questions with answers (shown per --answers policy)", {"type": "qa", "items": [{"q": "What is X?", "a": "Y", "marks": 2}], "answerSpace": None}),
"cloze": ("Cloze + word bank", {"type": "cloze", "text": "The {{c1::mitochondrion}} makes {{c2::ATP}}.", "wordBank": True}),
"compare": ("Comparison matrix (check/cross tokens)", {"type": "comparison", "cols": ["A", "B"], "rows": [{"feature": "Needs O₂", "values": ["check", "cross"]}], "verdict": ["", "Use for …"]}),
"chart": ("Chart from inline data (printSafe = hatch patterns)", {"type": "chart", "kind": "bar", "title": "Yield", "data": {"labels": ["A", "B"], "series": [{"name": "ATP", "values": [2, 30]}]}, "printSafe": True}),
"graph": ("Flowchart (layered auto-layout)", {"type": "graph", "layout": "layered", "rankdir": "TB",
  "nodes": [{"id": "a", "label": "Start"}, {"id": "d", "label": "Ok?", "shape": "decision"}, {"id": "b", "label": "Done"}],
  "edges": [{"from": "a", "to": "d"}, {"from": "d", "to": "b", "label": "yes"}]}),
"repeat": ("Data-driven vocab sheet (CSV in a .smgen pack)", {"type": "repeat", "over": "data/vocab.csv", "into": "items", "sort": "term", "limit": 200,
  "template": {"type": "terms", "layout": "two-col", "items": [{"term": "{{row.term}}", "def": "{{row.def}}"}]}}),
"use": ("Macro: defs.components + use", {"defs": {"components": {"fact": {"params": {"t": "", "d": ""}, "template": {"type": "callout", "tone": "tip", "title": "{{p.t}}", "text": "{{p.d}}"}}}},
  "block": {"type": "use", "ref": "fact", "params": {"t": "Tip", "d": "Do X"}}}),
"spider": ("Spider diagram straight from nested JSON (keys = nodes, lists = leaves); `mode`: sides|radial", {"type": "spider", "layout": {"span": "full", "mode": "sides"},
  "data": {"Energy": {"Kinetic": ["½mv²"], "Potential": {"Gravitational": ["mgh"], "Elastic": ["½kx²"]}}}}),
"eq-links": ("Equation links: formulas get numbers when referenced; @eq(id) / \\eqref{id} are clickable; `uses` lists sources", [
  {"id": "f1", "type": "formula", "math": "v = u + at"}, {"id": "f2", "type": "formula", "math": "s = ut + \\tfrac{1}{2}at^{2}"},
  {"type": "formula", "math": "v^{2} = u^{2} + 2as", "uses": ["f1", "f2"]}, {"type": "paragraph", "text": "Eliminate $t$ between @eq(f1) and @eq(f2)."}]),
"contents": ("Contents page: auto for longer material (3+ pages); checklist boxes + clickable page numbers", {"page": {"contents": "auto"}}),
"proscons": ("Pros/cons and matching", [{"type": "proscons", "pros": ["Fast"], "cons": ["Rough"], "verdict": "Use when short on time."},
  {"type": "matching", "pairs": [{"left": "Joule", "right": "energy"}, {"left": "Watt", "right": "power"}]}]),
"variants": ("Teacher-only block via `when`", {"type": "callout", "tone": "exam", "text": "Marking note", "when": {"==": [{"var": "variant.audience"}, "teacher"]}}),
}

MISTAKES = """- Do NOT output PDF/HTML/LaTeX/coordinates. Output the JSON IR only. LaTeX only inside `formula.math`, `formulaCard.math`, `$…$`.
- Unknown keys fail (`E_UNKNOWN_KEY`); extensions must be `x-` prefixed. Fields are FLAT on the block (no `props`).
- Colours are tokens (`accent`, `accent.soft`, `ok`, `warn`, `danger`, `ink`, `muted`, `paper`, `mark`), never hex.
- Lengths need units (`"12mm"`, `"1.2em"`, `"40%"`, `"1fr"`); bare numbers mean mm. Type size: `"+1"`, `"-1"`, `"9pt"`.
- `layout.span` is a column count or `"full"`; never more than `page.columns`.
- `priority` 1 = must keep … 5 = first to shrink/drop. Give 2–4 blocks priority 5 so the fit loop has room to work.
- Comparison `values` length must equal `cols`; cloze ids `{{cN::…}}` must not repeat with different answers.
- `@ref(id)` / `@page(id)` need an existing block id. Give ids to anything you cross-reference.
- Answers are DATA (`a`, `solution`, `back`); never write 'Answer:' into stems. Presentation is `answers.policy`/`--variant`."""

LOOP = """1. `smgen validate doc.smgen.json --json`  → fix schema errors via patch.
2. `smgen lint doc.smgen.json --json`      → every diagnostic has a JSON Pointer `path` and often a candidate `fix` patch.
3. `smgen fit doc.smgen.json --json`       → fit report: what the tool did (density/shrink/drop) and ranked `suggestions` (patches + estSavingMm).
4. Reply with `{"ops":[...]}` (RFC 6902; `#blockid/layout/span` addressing allowed) → `smgen patch doc.smgen.json --ops ops.json -o doc.smgen.json` (atomic, fail-closed).
5. `smgen render doc.smgen.json -o out.pdf --pages 1 --report r.json`; optionally `smgen preview doc.smgen.json --png` for a vision pass."""


def guide(tokens=4000, level="all"):
    lv = {"core": "L0", "study": "L1", "all": "L3"}.get(level, "L3")
    est = lambda s: len(s) // 4
    secs = []
    secs.append(("contract", "# SMgen authoring guide\nYou emit a **semantic JSON document** (IR). The tool owns typography, measurement, pagination and drawing. You choose *what* (block types), *emphasis* (tone, priority) and *budget* (`fit.targetPages`, density). You never choose fonts metrics, page breaks or coordinates.\nTwo phases: (A) outline only — sections, presets, `fit`, theme; (B) fill blocks (stream as JSONL; `smgen validate --partial`)."))
    secs.append(("skeleton", "## Document skeleton\n```json\n" + json.dumps(EX["minimal"][1], ensure_ascii=False) + "\n```\nTop-level keys: smgen, requires, meta, theme, page, fit, answers, variants, defs, blocks. Every block: `{id?, type, …fields, style?, layout?, when?}`. Shorthands: a string block = paragraph; `{\"bullets\": [\"a\",\"b\"]}` = bullets with items."))
    secs.append(("units", "## Units, tokens, layout\n- Lengths: `\"12mm\"`, `\"1.2em\"`, `\"40%\"`, `\"1fr\"`; bare number = mm.\n- Theme presets: " + ", ".join(sorted(PRESETS)) + ".\n- `layout`: `span` (n | \"full\"), `region` (banner|main|side), `keep` (together|with-next), `break` (avoid|before|after), `priority` 1–5, `fit` (shrink|continue|clip|error), `minHeight`.\n- Links: `@ref(id)`, `@page(id)`, `@eq(id)`, `\\\\eqref{id}` and `[[terms]]` become clickable PDF jumps; questions link to the answer key and back (`answers.keyPage:\"own\"` puts the key on its own page). `page.contents: true|\"auto\"` adds a title checklist.\n- Fill/columns: `fit.fill:true` scales content up to fill the page; `--columns N|auto` (or `page.columns:\"auto\"`) fixes/chooses the column count and rescales everything. Headings are sized relative to body text (`heading.size`: \"+1\"|\"1.4em\"|\"14pt\").\n- Frames: every block without its own border gets a thin frame (`page.boxes`: true|false, per-block `layout.box`; CLI `--no-boxes`).\n- Placement is deterministic masonry: each block goes to the column span with the lowest top that fits."))
    secs.append(("inline", "## Inline text (SMgen-markdown)\n`**b** *i* ~~s~~ ==highlight==`, `` `code` ``, `$E=mc^2$` (LaTeX subset), `~sub~ ^sup^`, `[[key term]]` (→ glossary/index), `{{c1::cloze}}`, `@ref(id)`, `@page(id)`, `[text](https://…)`, `[^1]`, `[S1]` (source citation), `{.warn}text{/.}`, `\\` escape."))
    secs.append(("fit", "## Fit & answers\n- `fit`: `{targetPages, onOverflow: shrink|drop|continue|error, densityLadder, minFont}`. Algorithm: measure → density ladder → shrink lowest-priority blocks → (drop priority-5 if `drop`) → fail with a report.\n- `answers.policy`: inline | key | hidden | margin | rotate180. Teacher copy: `--variant teacher` (+ `--answers inline`). `when` uses a JSON-Logic subset: `{\"==\":[{\"var\":\"variant.audience\"},\"teacher\"]}`."))
    secs.append(("loop", "## Repair loop\n" + LOOP))
    secs.append(("mistakes", "## Common mistakes\n" + MISTAKES))
    secs.append(("catalog", "## Block catalog (`*` = required)\n" + catalog(lv)))
    for key in ["timeline", "qa", "cloze", "compare", "chart", "graph", "spider", "eq-links", "contents", "proscons", "repeat", "use", "variants", "timeline-years"]:
        title, ex = EX[key]
        secs.append(("ex-" + key, "### Example — %s\n```json\n%s\n```" % (title, json.dumps(ex, ensure_ascii=False))))
    out, used, dropped = [], 0, []
    for name, s in secs:
        c = est(s)
        if used + c <= tokens or name in ("contract",): out.append(s); used += c
        else: dropped.append(name)
    txt = "\n\n".join(out)
    if dropped: txt += "\n\n<!-- omitted for token budget: %s (raise --tokens) -->" % ", ".join(dropped)
    return txt, {"tokens": used, "budget": tokens, "omitted": dropped}


def skeleton(preset):
    base = {"smgen": "1.0", "requires": ["core", "presets:study"], "meta": {"title": "Untitled study sheet", "subject": "", "created": "2026-11-27T00:00:00Z"},
            "theme": {"preset": "cram"}, "page": {"size": "a4", "margins": "10mm", "columns": 3, "gutter": "4mm",
            "header": {"left": "{{meta.title}}", "right": "{{meta.subject}}"}, "footer": {"center": "p. {{page}} / {{pages}}"}},
            "fit": {"targetPages": 1, "onOverflow": "shrink", "densityLadder": ["comfortable", "compact", "dense"], "minFont": "6.5pt"},
            "answers": {"policy": "key"}, "variants": {"audience": ["student", "teacher"], "color": ["color", "mono"]}, "blocks": []}
    B = base["blocks"]
    if preset == "cram-1page":
        B += [{"id": "obj", "type": "objectives", "layout": {"span": "full", "priority": 2}, "items": ["Replace with learning goal"]},
              {"id": "sum", "type": "summaryBox", "layout": {"span": "full", "priority": 1}, "items": ["Must-know fact"]},
              {"id": "terms", "type": "terms", "layout": {"priority": 3}, "items": [{"term": "Term", "def": "Definition"}]},
              {"id": "trap", "type": "callout", "tone": "trap", "layout": {"priority": 4}, "title": "Exam trap", "text": "Common mistake."},
              {"id": "qa", "type": "qa", "layout": {"priority": 4}, "items": [{"q": "Question?", "a": "Answer"}]},
              {"id": "gl", "type": "glossary", "layout": {"span": "full", "priority": 5}, "cols": 3}]
    elif preset == "exam-booklet":
        base["theme"] = {"preset": "exam-booklet"}; base["page"]["columns"] = 1; base["fit"] = {"targetPages": None, "onOverflow": "continue"}
        base["answers"] = {"policy": "hidden"}
        B += [{"type": "heading", "level": 1, "text": "Exam paper"}, {"type": "practice", "problems": [{"stem": "Problem?", "marks": 3, "solution": "Solution"}]}]
    elif preset == "flashcards":
        base["theme"] = {"preset": "clean"}; base["page"]["columns"] = 1; base["fit"] = {"targetPages": None, "onOverflow": "continue"}
        B += [{"type": "flashcards", "cols": 3, "reveal": "split", "cards": [{"front": "Front", "back": "Back"}]}]
    elif preset == "notebook":
        base["theme"] = {"preset": "notebook"}; base["page"]["columns"] = 2
        B += [{"type": "heading", "level": 1, "text": "Notes"}, {"type": "paragraph", "text": "…"}]
    else:
        raise ValueError("unknown preset '%s' (cram-1page, exam-booklet, flashcards, notebook)" % preset)
    return base


# ------------------------------------------------------------------ SKILL.md (dense, LLM-facing; catalog generated from the schema so it cannot drift)
import textwrap

WRAP = 88      # every line <= WRAP: readers that hard-wrap long lines would otherwise split tokens mid-word


def _short(d):
    k = d[0]
    if k == "enum": return (":" + "|".join(str(x) for x in d[1])) if len(d[1]) <= 5 else ""
    if k == "list":
        i = d[1]
        if i[0] == "obj": return "[{" + ",".join(f + ("*" if f in i[2] else "") for f in i[1]) + "}]"
        return "[]"
    if k == "obj": return "{" + ",".join(list(d[1])[:8]) + "}"
    if k == "oneof": return _short(d[1][-1]) if d[1][-1][0] == "obj" and d[1][0][0] == "str" else ""
    return ""


def _wrap_commas(line, width=WRAP, indent="  "):
    cur, out = "", []
    for c in re.split(r"(?<=,)", line):
        if cur and len(cur) + len(c) > width: out.append(cur); cur = indent + c
        else: cur += c
    return "\n".join(out + [cur])


def catalog_compact():
    lines = []
    for cap, types in CAPS.items():
        lines.append("[%s]" % cap)
        for t in types:
            req = set(REQUIRED.get(t, ()))
            same = next((o for o in ("tree", "row") if o != t and FIELDS[o] == FIELDS[t]), None)
            if same and t in ("mindmap", "spider", "grid"): lines.append("%s = %s" % (t, same)); continue
            fs = [f + ("*" if f in req else "") + _short(d) for f, d in FIELDS[t].items()]
            if t in CONTAINERS: fs.append("children*")
            lines.append(_wrap_commas("%s{%s}" % (t, ",".join(fs))))
    return "\n".join(lines)


def _wrap_md(text, width=WRAP):
    out, fence, front = [], False, 0
    for i, l in enumerate(text.split("\n")):
        if l.strip() == "---" and (i == 0 or front == 1): front += 1; out.append(l); continue
        if front == 1 or l.startswith("```"):
            if l.startswith("```"): fence = not fence
            out.append(l); continue
        if fence or len(l) <= width: out.append(l); continue
        m = re.match(r"^(\s*)(- |\d+\. )?", l); ind = " " * len(m.group(0))
        out.append(textwrap.fill(l, width, subsequent_indent=ind, break_long_words=False, break_on_hyphens=False))
    return "\n".join(out)


SKILL_HEAD = r"""---
name: smgen
description: Author study sheets (cram sheets, flashcards, practice packs, summaries) as validated JSON IR and render to PDF with the `smgen` CLI. Use for any make/fix/fit/fill/ink-save/variant request on study or revision documents.
---
# SMgen
You write semantic JSON (`*.smgen.json`). The tool owns fonts, measurement, pagination, drawing. Never emit PDF/HTML/LaTeX/coordinates/hex colours. Every failure it reports is a patch to your JSON.

## Loop
1. `smgen new --preset cram-1page|exam-booklet|flashcards|notebook -o d.smgen.json` or write `d`. `smgen guide --tokens N` = longer manual; `smgen capabilities --json` = what is installed.
2. `smgen validate d --level all --json` → apply each diagnostic's `fix`.
3. `smgen fit d --json` → `{ok,actualPages,applied[],suggestions[{estSavingMm,patch}],columnsTried?}`. `applied` = what the tool already did to your design.
4. Repair: `smgen patch d --ops o.json` with `{"ops":[RFC6902]}` (paths may be `#blockid/layout/span`; atomic, fail-closed). Re-run 2–3 after every patch.
5. `smgen render d -o out.pdf --report r.json` + any of: `--pages N` `--fill` `--columns N|auto` `--variant teacher|student|mono|letter|dyslexia|ink-saver` (or `--ink-saver`) `--answers inline|key|hidden|margin|rotate180` `--key-page` `--contents on|off|auto` `--no-boxes` `--draft`. All variants: `--all-variants -o dir`.
6. Vision check if available: `smgen preview d --contact-sheet`.
Exit codes: 0 ok · 1 usage · 2 schema · 3 lint · 4 fit · 5 asset/security · 6 backend · 7 resource.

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
Header/footer templates: `{{meta.title}} {{page}} {{pages}}`. Block = `{id?,type,…fields,layout?,style?,when?}`; fields are flat; unknown keys fail unless `x-`.

## Design rules
- `layout`: `span` n|"full" · `region` banner|side · `keep` with-next · `break` before|after · `priority` 1 (keep) … 5 (shrink/drop first) · `fit` shrink|clip|error · `box` bool · `mode` (algorithm, see notes).
- Set `fit.targetPages` (+ `fill:true`): over → tool shrinks (density, then low-priority blocks, then drops p5 if `onOverflow:drop`); under → `fill` grows type/gaps to the page. Do not tune sizes by hand. Give 2–4 low-value blocks priority 5, the core 1–2. `columns:"auto"` lets it choose.
- Prefer structure to prose: comparison/timeline/steps/cheatTable/spider/formulaCard/qa/cloze over paragraphs; bullets ≤ 12 words.
- Wide blocks (timeline, spider, comparison, graph, glossary) need `span` ≥ 2 or "full".
- Units `"12mm" "1.2em" "40%" "1fr"` (bare number = mm); text size `"+1" "-1" "9pt" "1.4em"`; colours = tokens only: `ink muted accent ok warn danger paper mark`, `.soft`/`.mid` suffix.
- Answers are data (`a`, `solution`, `back`), never in stems. Display = `answers.policy`/variant (`teacher` ⇒ inline). Gate content: `"when":{"==":[{"var":"variant.audience"},"teacher"]}` (JSON-Logic subset: == != > < and or ! in var if cat + - * /).

## Field notes (the non-obvious bits)
- String shorthand. Plain strings are items for bullets numbered outline checklist steps objectives summaryBox selfCheck and tracker.rows. Object-item blocks take `"a | b"` strings: terms `term | def` · qa `q | a` · flashcards `front | back | hint` · kv `k | v` · timeline `at | label | text`; comparison row = `[feature,v1,v2]`. Any other string where an object is required fails E_TYPE.
- cheatTable.rows: objects keyed by `columns[].key`, or arrays in column order (mixable). comparison `values`: one per `cols`, each `"check"|"cross"|text`.
- answerKey.from: `"auto"` (default: all answer-bearing blocks) or `[block ids]`. One is auto-appended when policy is key/rotate180 and none exists.
- Two unrelated `fit`s: document `fit` = page budget; `layout.fit` = what one oversize block may do.
- `layout` on graph/tree/mindmap/spider/terms is EITHER a string (algorithm) OR the hints object. Need both → `{"span":"full","mode":"radial"}`. `"layout":"radial"` ≡ `{"mode":"radial"}` and carries no span. Modes: graph layered|radial|grid|force · tree indented|sides|radial · mindmap,spider sides|radial · terms stacked|two-col|inline.
- `style`: `fill`/`stroke` (tokens) box a block that has no border of its own; `tone` token; `pad` in spacing units; `size`,`align` apply to paragraph; `color`,`weight` text. Rarely needed; prefer fields + `layout`.
- `section`, `repeat`, `use` are BLOCKS that expand before layout. section = heading + `children` (inherit its span/priority/region).
- repeat: `over` = `"@name"` (= `defs.datasets.name`, array of objects) or `"data/x.csv|json"` (pack/dir). Row vars `{{row.col}}` `{{index}}` (`as` renames row). `into:"items"` → ONE copy of `template` whose `items[0]` is repeated per row; no `into` → one template copy per row. Also `filter` (JSON-Logic on row), `sort` (`"-col"` = desc), `limit`.
- use: `{"type":"use","ref":"NAME","params":{…}}` instantiates `defs.components.NAME = {"params":{defaults},"template":block|[blocks]}`; params as `{{p.x}}`; nesting ≤ 8.
- Nested JSON → diagram: spider/mindmap/tree take `data` (keys = nodes, lists = leaves) or `root{label,children}`.
- Text (SMgen-markdown): `**b** *i* ~~s~~ ==hl== `code` $tex$ ~sub~ ^sup^ [[term]] {{c1::cloze}} [text](url) [S1] {.warn}x{/.} \esc`. Clickable: `@ref(id) @page(id) @eq(id) \eqref{id}`, `[[term]]`→glossary, question↔key. Referenced/numbered formulas get (n); `formula.uses:[ids]`. Give ids to anything referenced.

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
"""

SKILL_TAIL = r"""
## Fix table
E_UNKNOWN_KEY typo/nesting (apply `fix`) · E_REQUIRED · E_ENUM · E_TYPE (string where object needed: use `"a | b"` or an object) · E_REF_UNRESOLVED bad id · E_TABLE_COLS comparison `values` ≠ `cols` · E_RAW_COLOR use tokens · E_RAW_MARKUP no html/latex outside math · E_CLOZE_COLLISION · E_CAPABILITY add to `requires` · exit 4: apply `suggestions` (widen span, remove p5 block, +cols, denser) else cut content · W_CONTRAST darken token · spider/graph cramped → `span:"full"` or `--columns 2`.
"""


def skill_md():
    return _wrap_md(SKILL_HEAD + catalog_compact() + "\n" + SKILL_TAIL)
