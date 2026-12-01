"""smgen.export — markdown / HTML exports of the flattened IR (semantic, not layout)."""
import html, re
from . import text as T


def _p(x): return T.plain(x) if x is not None else ""


def block_md(b, prep):
    t = b["type"]
    # answers become click-to-reveal spoilers ( ||text|| ) unless the answer policy hides them
    sp = (lambda x: "||%s||" % x) if prep.policy != "hidden" else (lambda x: "")
    if t == "heading": return "#" * (int(b.get("level", 2)) + 0) + " " + _p(b["text"])
    if t == "paragraph": return _p(b["text"])
    if t == "quote": return "> " + _p(b["text"]) + ("\n> — " + b["attribution"] if b.get("attribution") else "")
    if t == "code": return "```%s\n%s\n```" % (b.get("lang", ""), b["text"])
    if t == "formula": return "$$ %s $$" % b["math"]
    if t == "callout": return "> **%s:** %s" % (b.get("title") or b.get("tone", "note").upper(), _p(b.get("text")))
    if t in ("bullets", "outline", "summaryBox", "objectives", "checklist"):
        items = b.get("items", []); out = []
        if t == "summaryBox" and b.get("text"): out.append(_p(b["text"]))
        def rec(its, d):
            for it in its:
                tx = it if isinstance(it, str) else it.get("text", "")
                out.append("  " * d + "- " + _p(tx))
                if isinstance(it, dict) and it.get("children"): rec(it["children"], d + 1)
        rec(items, 0); return "\n".join(out)
    if t == "numbered": return "\n".join("%d. %s" % (i + 1, _p(it if isinstance(it, str) else it.get("text", ""))) for i, it in enumerate(b["items"]))
    if t == "steps": return "\n".join("%d. %s" % (i + 1, _p(it if isinstance(it, str) else ((it.get("title") or "") + " " + (it.get("text") or "")))) for i, it in enumerate(b["items"]))
    if t == "terms": return "\n".join("- **%s** — %s" % (_p(i["term"]), _p(i["def"])) for i in b["items"])
    if t == "kv": return "\n".join("- **%s**: %s" % (_p(i["k"]), _p(i["v"])) for i in b["items"])
    if t == "qa": return "\n".join("%d. %s\n   - %s" % (i + 1, _p(q["q"]), sp(_p(q.get("a", "")))) for i, q in enumerate(b["items"]))
    if t == "flashcards": return "\n".join("- **%s** → %s" % (_p(c["front"]), sp(_p(c["back"]))) for c in b["cards"])
    if t == "matching":
        from .expand import matching_order
        o = matching_order(b, prep.seed); ps = b["pairs"]
        return "\n".join("%d. %s  ⇢  %s) %s  %s" % (i + 1, _p(ps[i]["left"]), chr(97 + i), _p(ps[o[i]]["right"]), sp("→ " + chr(97 + o.index(i)))) for i in range(len(ps)))
    if t == "proscons": return "**Pros**\n" + "\n".join("- " + _p(x) for x in b.get("pros", [])) + "\n\n**Cons**\n" + "\n".join("- " + _p(x) for x in b.get("cons", []))
    if t in ("tree", "mindmap", "spider"):
        from .diagrams import tree_of
        out = []
        def rec(n, d): out.append("  " * d + "- " + _p(n["label"]) + (" — " + _p(n["text"]) if n.get("text") else "")); [rec(c, d + 1) for c in n.get("children", [])]
        rec(tree_of(b), 0); return "\n".join(out)
    if t == "toc": return "\n".join("  " * (l - 1) + "- [ ] " + _p(tx) for l, tx, _ in prep.headings if l <= b.get("depth", 2))
    if t == "cloze": return _p(b["text"])
    if t == "comparison":
        g = lambda v: {"check": "✓", "cross": "✗"}.get(v, _p(v))
        rows = ["| | " + " | ".join(b["cols"]) + " |", "|---|" + "---|" * len(b["cols"])]
        rows += ["| %s | %s |" % (_p(r["feature"]), " | ".join(g(v) for v in r["values"])) for r in b["rows"]]
        return "\n".join(rows)
    if t == "cheatTable":
        cols = b["columns"]; rows = ["| " + " | ".join(_p(c.get("label", c["key"])) for c in cols) + " |", "|" + "---|" * len(cols)]
        for r in b["rows"]:
            v = [r.get(c["key"], "") for c in cols] if isinstance(r, dict) else r
            rows.append("| " + " | ".join(_p(str(x)) for x in v) + " |")
        return "\n".join(rows)
    if t == "timeline": return "\n".join("- **%s** %s%s" % (e["at"], _p(e["label"]), " — " + _p(e["text"]) if e.get("text") else "") for e in b["events"])
    if t == "formulaCard": return "**Formula:** $$ %s $$\n%s" % (b["math"], "\n".join("- %s: %s" % (v["sym"], v.get("meaning", "")) for v in b.get("vars", [])))
    if t in ("glossary",): return "\n".join("- **%s** — %s" % (a, _p(d)) for a, d in prep.glossary_entries(False, "alpha"))
    if t == "answerKey": return "\n".join("- **%s** %s" % (e["label"], _p(e["text"])) for e in prep.answer_entries)
    if t == "workedExample": return "**Given:** %s\n**Find:** %s\n%s" % (_p(b.get("given")), _p(b.get("find")), "\n".join("%d. %s — *%s*" % (i + 1, _p(s["do"]), _p(s.get("why", ""))) for i, s in enumerate(b["steps"])))
    if t == "practice": return "\n".join("%d. %s%s" % (i + 1, _p(p["stem"]), " (%s marks)" % p["marks"] if p.get("marks") else "") for i, p in enumerate(b["problems"]))
    if t in ("divider", "spacer", "pageBreak", "_sources"): return "---" if t == "divider" else ""
    return "<!-- %s block omitted in markdown export -->" % t


def to_md(prep):
    t = prep.doc.get("meta", {}).get("title", "")
    parts = ["# " + _p(t)] if t else []
    parts += [x for x in (block_md(b, prep) for b in prep.flow) if x]
    return "\n\n".join(parts) + "\n"


def to_html(prep):
    md = to_md(prep); out, buf, lst = [], [], None
    def flush():
        nonlocal buf
        if buf: out.append("<p>%s</p>" % " ".join(buf)); buf = []
    def inline(s):
        s = html.escape(s)
        s = re.sub(r"\|\|(.+?)\|\|", r'<details class="spoiler"><summary>reveal</summary>\1</details>', s)
        s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s); s = re.sub(r"(?<!\*)\*(.+?)\*(?!\*)", r"<em>\1</em>", s)
        return s
    lines = md.split("\n"); i = 0
    while i < len(lines):
        l = lines[i]
        if l.startswith("```"):
            flush(); j = i + 1; code = []
            while j < len(lines) and not lines[j].startswith("```"): code.append(lines[j]); j += 1
            out.append("<pre><code>%s</code></pre>" % html.escape("\n".join(code))); i = j + 1; continue
        m = re.match(r"^(#{1,6}) (.*)", l)
        if m: flush(); out.append("<h%d>%s</h%d>" % (len(m.group(1)), inline(m.group(2)), len(m.group(1)))); i += 1; continue
        if l.startswith("|"):
            flush(); rows = []
            while i < len(lines) and lines[i].startswith("|"):
                if not re.match(r"^\|[-| ]+\|$", lines[i]): rows.append([c.strip() for c in lines[i].strip("|").split("|")])
                i += 1
            out.append("<table>" + "".join("<tr>%s</tr>" % "".join("<%s>%s</%s>" % ("th" if k == 0 else "td", inline(c), "th" if k == 0 else "td") for c in r) for k, r in enumerate(rows)) + "</table>"); continue
        if re.match(r"^\s*(- |\d+\. )", l):
            flush(); tag = "ol" if re.match(r"^\s*\d+\.", l) else "ul"; items = []
            while i < len(lines) and re.match(r"^\s*(- |\d+\. |   - )", lines[i]):
                items.append(re.sub(r"^\s*(- |\d+\. )", "", lines[i])); i += 1
            out.append("<%s>%s</%s>" % (tag, "".join("<li>%s</li>" % inline(x) for x in items), tag)); continue
        if l.startswith(">"):
            flush(); out.append("<blockquote>%s</blockquote>" % inline(l.lstrip("> "))); i += 1; continue
        if not l.strip(): flush()
        elif l.strip() == "---": flush(); out.append("<hr>")
        else: buf.append(inline(l))
        i += 1
    flush()
    css = "details.spoiler{display:inline-block;vertical-align:top;background:#eef3ff;border-radius:.3rem;padding:.05rem .4rem}details.spoiler summary{cursor:pointer;color:#1f6feb}body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:.3rem .6rem}blockquote{border-left:4px solid #1f6feb;margin:1rem 0;padding:.2rem 1rem;background:#f4f8ff}"
    return "<!doctype html><meta charset=utf-8><title>%s</title><style>%s</style>%s\n" % (html.escape(prep.title), css, "\n".join(out))
