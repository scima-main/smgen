"""smgen.spec — single source of truth for block types: validation, JSON Schema, normalization, canonical order."""
import copy, difflib, re
from .core import LEN_RE, is_len, ptr_join, LIMITS, SMGEN_VERSION

# ---- descriptor mini-DSL
STR = ("str",); NUM = ("num",); BOOL = ("bool",); LEN = ("len",); ANY = ("any",); NULL = ("null",)
INT = ("int", None, None); BLK = ("block",)
def INTR(lo, hi): return ("int", lo, hi)
def E(*v): return ("enum", list(v))
def L(i): return ("list", i)
def O(fields, req=(), open=False): return ("obj", fields, tuple(req), open)
def OO(*s): return ("oneof", list(s))

INODE = O({"t": E("text", "term", "math", "code", "br"), "s": STR, "marks": L(E("b", "i", "s", "mark", "sub", "sup", "u")),
           "token": STR}, req=("t",))
TXT = OO(STR, L(INODE))
TONES = ("tip", "warn", "trap", "remember", "exam", "definition")

def nested_items(depth):
    if depth == 0:
        return OO(TXT, O({"text": TXT}))
    return OO(TXT, O({"text": TXT, "children": L(nested_items(depth - 1))}))

STYLE = O({"fill": STR, "stroke": STR, "strokeWidth": LEN, "dash": STR, "radius": NUM, "opacity": NUM, "rotate": NUM,
           "pad": NUM, "tone": STR, "layer": E("behind", "front"), "size": STR, "align": E("left", "right", "center", "justify"),
           "color": STR, "weight": E("normal", "bold"), "kind": STR})
LAYOUT = O({"span": OO(INTR(1, 12), E("full")), "region": STR, "keep": E("together", "with-next"),
            "break": E("avoid", "before", "after"), "priority": INTR(1, 5), "fit": E("shrink", "continue", "clip", "error"),
            "minHeight": LEN, "align": E("stretch", "start", "center", "end"), "mode": STR, "box": BOOL})
COMMON = {"id": STR, "type": STR, "style": STYLE, "layout": LAYOUT, "when": ANY}

SHAPE = O({"type": E("rect", "roundRect", "ellipse", "line", "arrow", "polyline", "polygon", "path", "brace", "bracket",
                     "banner", "ribbon", "badge", "stamp", "watermark", "highlighter", "connector", "icon", "image", "svg", "text"),
           "id": STR, "x": LEN, "y": LEN, "w": LEN, "h": LEN, "x2": LEN, "y2": LEN, "cx": LEN, "cy": LEN, "r": LEN,
           "points": L(L(NUM)), "d": STR, "text": TXT, "from": STR, "to": STR, "route": E("straight", "orthogonal", "curve"),
           "heads": E("none", "end", "both"), "name": STR, "asset": STR, "style": STYLE, "size": STR},
          req=("type",))

def tnode(depth):
    f = {"label": TXT, "text": TXT}
    if depth > 0:
        f["children"] = L(tnode(depth - 1))
    return O(f, req=("label",))

AX = O({"label": STR, "min": NUM, "max": NUM})
FIELDS = {
 # ---- core: prose
 "heading": {"text": TXT, "level": INTR(1, 4), "number": OO(STR, BOOL), "eyebrow": STR, "rule": BOOL, "size": STR},
 "paragraph": {"text": TXT, "size": STR, "leading": NUM, "align": E("left", "right", "center", "justify"), "indent": LEN},
 "quote": {"text": TXT, "attribution": STR, "tone": STR},
 "code": {"text": STR, "lang": STR, "lineNumbers": BOOL, "highlightLines": L(INT)},
 "formula": {"math": STR, "numbered": BOOL, "uses": L(STR), "note": TXT, "where": L(O({"sym": STR, "meaning": STR, "unit": STR}, req=("sym",))), "units": STR},
 "callout": {"tone": E(*TONES), "title": STR, "icon": STR, "text": TXT},
 "caption": {"text": TXT}, "footnote": {"text": TXT}, "divider": {}, "spacer": {"height": LEN},
 # ---- core: lists
 "bullets": {"items": L(nested_items(2)), "marker": E("dot", "dash", "check", "arrow", "icon", "none"), "dense": BOOL, "icon": STR},
 "numbered": {"items": L(nested_items(2)), "start": INT, "resume": BOOL, "dense": BOOL},
 "checklist": {"items": L(OO(TXT, O({"text": TXT, "checked": BOOL}))), "checked": BOOL, "answerSpace": OO(STR, NULL)},
 "steps": {"items": L(OO(TXT, O({"title": TXT, "text": TXT}))), "orient": E("v", "h"), "arrows": BOOL},
 "terms": {"items": L(O({"term": TXT, "def": TXT, "unit": STR, "example": TXT}, req=("term", "def"))),
           },
 "kv": {"items": L(O({"k": TXT, "v": TXT}, req=("k", "v"))), "data": ANY, "cols": INTR(1, 4)},
 "outline": {"items": L(nested_items(2))},
 # ---- study presets
 "timeline": {"events": L(O({"at": OO(STR, NUM), "label": TXT, "text": TXT, "lane": STR, "tone": STR}, req=("at", "label"))),
              "orient": E("h", "v"), "scale": E("linear", "log", "ordinal"),
              "bands": L(O({"from": OO(STR, NUM), "to": OO(STR, NUM), "label": STR, "tone": STR})), "lanes": L(STR), "tickFormat": STR},
 "flashcards": {"cards": L(O({"front": TXT, "back": TXT, "hint": TXT}, req=("front", "back"))), "cols": INTR(1, 8),
                "reveal": E("front", "both", "split")},
 "qa": {"items": L(O({"q": TXT, "a": TXT, "marks": INT, "difficulty": OO(INT, STR)}, req=("q",))), "answerSpace": OO(STR, NULL)},
 "cloze": {"text": TXT, "blankWidth": LEN, "numbered": BOOL, "wordBank": BOOL, "answerSpace": OO(STR, NULL)},
 "practice": {"problems": L(O({"stem": TXT, "parts": L(O({"label": STR, "text": TXT, "marks": INT, "solution": TXT}, req=("text",))),
                               "marks": INT, "solution": TXT, "rubric": TXT}, req=("stem",))), "showSolution": BOOL},
 "workedExample": {"title": STR, "given": TXT, "find": TXT,
                   "steps": L(O({"do": TXT, "why": TXT, "math": STR}, req=("do",))), "check": TXT},
 "comparison": {"cols": L(STR), "rows": L(O({"feature": TXT, "values": L(TXT)}, req=("feature", "values"))),
                "marks": E("check", "cross", "text"), "highlight": OO(INT, STR), "verdict": L(TXT)},
 "cheatTable": {"columns": L(O({"key": STR, "label": TXT, "role": E("key", "value", "unit", "note"), "align": E("left", "right", "center"),
                                "width": LEN}, req=("key",))), "rows": L(ANY), "zebra": BOOL, "units": ANY, "repeatHeader": BOOL},
 "formulaCard": {"title": STR, "math": STR, "vars": L(O({"sym": STR, "meaning": STR, "unit": STR}, req=("sym",))),
                 "useWhen": TXT, "pitfall": TXT, "example": TXT},
 "mnemonic": {"title": STR, "letters": L(O({"char": STR, "expands": STR}, req=("char",))), "phrase": TXT, "visual": STR},
 "tileGrid": {"tiles": L(O({"symbol": STR, "number": OO(INT, STR), "label": STR, "sub": STR, "tone": STR}, req=("symbol",))),
              "cols": INTR(1, 12), "aspect": NUM},
 "cycle": {"title": STR, "nodes": L(O({"label": TXT, "text": TXT}, req=("label",))), "startAngle": NUM, "arrows": E("loop", "oneway")},
 "ladder": {"rungs": L(O({"label": TXT, "text": TXT}, req=("label",))), "direction": E("up", "down")},
 "venn": {"sets": L(O({"label": STR, "items": L(STR)}, req=("label",))),
          "intersections": L(O({"of": L(OO(INT, STR)), "items": L(STR)}, req=("of",)))},
 "quadrant": {"axes": O({"x": L(STR), "y": L(STR)}), "items": L(O({"label": STR, "q": INTR(1, 4), "xy": L(NUM)}, req=("label",)))},
 "glossary": {"cols": INTR(1, 5), "sortBy": E("alpha", "order"), "includeUnused": BOOL},
 "index": {"cols": INTR(1, 5), "sortBy": E("alpha", "order")},
 "objectives": {"items": L(OO(STR, O({"text": TXT, "bloom": STR, "done": BOOL}, req=("text",))))},
 "summaryBox": {"title": STR, "items": L(TXT), "text": TXT, "maxItems": INT},
 "tracker": {"rows": L(STR), "passes": L(STR), "dateCells": BOOL},
 "selfCheck": {"items": L(STR), "scale": INTR(3, 5), "legend": BOOL},
 "answerKey": {"from": OO(E("auto"), L(STR)), "placement": E("last-page", "inline", "after-section"), "rotate180": BOOL, "cols": INTR(1, 5)},
 "annotatedFigure": {"asset": STR, "pins": L(O({"n": INT, "xy": L(NUM), "label": STR}, req=("n", "xy"))), "legend": BOOL, "height": LEN},
 "qr": {"url": STR, "label": STR, "size": LEN},
 "toc": {"depth": INTR(1, 4), "scope": STR, "checklist": BOOL, "title": STR, "cols": INTR(1, 4)}, "miniToc": {"depth": INTR(1, 4), "scope": STR},
 # ---- data & diagrams
 "chart": {"kind": E("bar", "line", "sparkline", "box", "pie", "stacked"), "title": STR, "data": ANY, "dataRef": STR,
           "axes": O({"x": AX, "y": AX}), "series": ANY, "annotate": L(O({"at": OO(STR, NUM), "text": STR})),
           "printSafe": BOOL, "height": LEN},
 "graph": {"nodes": L(O({"id": STR, "label": TXT, "shape": E("box", "round", "decision", "ellipse", "note"), "tone": STR}, req=("id",))),
           "edges": L(O({"from": STR, "to": STR, "label": STR, "kind": E("solid", "dashed", "dotted")}, req=("from", "to"))),
           "rankdir": E("TB", "LR"), "seed": INT, "height": LEN},
 "tree": {"root": tnode(5), "data": ANY, "title": STR, "maxDepth": INT, "edgeStyle": E("straight", "curve", "orthogonal")},
 "mindmap": {"root": tnode(5), "data": ANY, "title": STR, "maxDepth": INT, "edgeStyle": E("straight", "curve", "orthogonal")},
 "spider": {"root": tnode(5), "data": ANY, "title": STR, "maxDepth": INT, "edgeStyle": E("straight", "curve", "orthogonal")},
 "proscons": {"title": STR, "pros": L(TXT), "cons": L(TXT), "prosLabel": STR, "consLabel": STR, "verdict": TXT},
 "matching": {"title": STR, "pairs": L(O({"left": TXT, "right": TXT}, req=("left", "right"))), "shuffle": BOOL},
 "repeat": {"over": STR, "as": STR, "template": ANY, "filter": ANY, "sort": STR, "limit": INT, "into": STR},
 "use": {"ref": STR, "params": ANY},
 "canvas": {"width": LEN, "height": LEN, "units": E("mm", "norm"), "shapes": L(SHAPE)},
 # ---- containers
 "section": {"title": TXT, "eyebrow": STR, "level": INTR(1, 4)},
 "card": {"title": TXT, "tone": STR},
 "row": {"tracks": L(STR), "gap": LEN}, "grid": {"tracks": L(STR), "gap": LEN},
 "columns": {"n": INTR(1, 6), "gap": LEN},
 "stack": {"gap": LEN},
 "frame": {"aspect": NUM},
 "pageBreak": {},
}
ALGO = {"terms": ["stacked", "two-col", "inline"], "graph": ["layered", "radial", "grid", "force"],
        "tree": ["indented", "sides", "balloon", "radial"], "mindmap": ["sides", "indented", "balloon", "radial"],
        "spider": ["sides", "radial"]}
STYLEKIND = {"numbered": ["decimal", "alpha", "roman", "circled"]}
CONTAINERS = {"section", "card", "row", "grid", "columns", "stack", "frame"}
REQUIRED = {"heading": ("text",), "paragraph": ("text",), "quote": ("text",), "code": ("text",), "formula": ("math",),
            "bullets": ("items",), "numbered": ("items",), "checklist": ("items",), "steps": ("items",), "terms": ("items",),
            "outline": ("items",), "timeline": ("events",), "flashcards": ("cards",), "qa": ("items",), "cloze": ("text",),
            "practice": ("problems",), "workedExample": ("steps",), "comparison": ("cols", "rows"), "cheatTable": ("columns", "rows"),
            "formulaCard": ("math",), "mnemonic": ("letters",), "tileGrid": ("tiles",), "cycle": ("nodes",), "ladder": ("rungs",),
            "venn": ("sets",), "quadrant": ("items",), "objectives": ("items",), "tracker": ("rows", "passes"),
            "selfCheck": ("items",), "annotatedFigure": ("asset",), "qr": ("url",), "chart": ("kind",), "graph": ("nodes", "edges"),
            "matching": ("pairs",), "repeat": ("over", "template"), "use": ("ref",), "callout": ("text",),
            "kv": (), "canvas": ("shapes",)}
PRIMARY = {"heading": "text", "paragraph": "text", "bullets": "items", "numbered": "items", "checklist": "items", "steps": "items",
           "callout": "text", "quote": "text", "code": "text", "formula": "math", "summaryBox": "items", "objectives": "items",
           "qa": "items", "cloze": "text", "flashcards": "cards", "caption": "text", "outline": "items", "terms": "items"}

PURPOSE = {
 "heading": "section title (drives PDF bookmarks)", "paragraph": "body prose", "quote": "pull/source quote",
 "code": "listing", "formula": "display math (LaTeX subset)", "callout": "boxed aside by tone",
 "caption": "small caption", "footnote": "small note", "divider": "rule", "spacer": "vertical gap",
 "bullets": "bullet list (nest <=3)", "numbered": "numbered list", "checklist": "check boxes (+answer space)",
 "steps": "numbered step chips", "terms": "definition list", "kv": "compact key/value grid", "outline": "indented outline",
 "timeline": "chronology (h|v, lanes, bands)", "flashcards": "front/back card grid", "qa": "question + answer",
 "cloze": "fill-in-the-blank passage", "practice": "problem set with marks/solutions", "workedExample": "annotated solution",
 "comparison": "option x feature matrix", "cheatTable": "dense reference table", "formulaCard": "formula + variables + pitfall",
 "mnemonic": "acronym memory device", "tileGrid": "periodic-table style tiles", "cycle": "circular process",
 "ladder": "ordered levels", "venn": "2-3 set overlap", "quadrant": "2x2 matrix", "glossary": "auto from [[terms]]",
 "index": "term -> page index", "objectives": "learning goals", "summaryBox": "must-know TL;DR", "tracker": "revision grid",
 "selfCheck": "confidence rating rows", "answerKey": "collected answers", "annotatedFigure": "image + numbered pins",
 "qr": "offline link stub", "toc": "table of contents", "miniToc": "inline contents", "chart": "bar|line|sparkline|box|pie|stacked",
 "graph": "flowchart / concept map", "tree": "hierarchy (root or nested data)", "mindmap": "spider/mind map (root or nested data)",
 "spider": "spider diagram from nested JSON (two-sided or radial)", "proscons": "pros / cons columns", "matching": "match-the-pairs exercise (auto-shuffled, answers to key)", "repeat": "data-driven expansion",
 "use": "instantiate defs.components", "canvas": "local coordinate space for shapes", "section": "heading + children flow",
 "card": "boxed group", "row": "tracks row", "grid": "tracks grid", "columns": "balanced columns", "stack": "vertical stack",
 "frame": "fixed aspect box", "pageBreak": "force new page"}

CAPS = {"core": ["heading", "paragraph", "quote", "code", "formula", "callout", "caption", "footnote", "divider", "spacer",
                 "bullets", "numbered", "checklist", "steps", "terms", "kv", "outline", "section", "card", "row", "grid",
                 "columns", "stack", "frame", "pageBreak"],
        "presets:study": ["timeline", "flashcards", "qa", "cloze", "practice", "workedExample", "comparison", "cheatTable",
                          "formulaCard", "mnemonic", "tileGrid", "cycle", "ladder", "venn", "quadrant", "glossary", "index",
                          "objectives", "summaryBox", "tracker", "selfCheck", "answerKey", "annotatedFigure", "qr", "toc", "miniToc",
                          "proscons", "matching"],
        "graphics:auto": ["chart", "graph", "tree", "mindmap", "spider"],
        "graphics:shapes": ["canvas"],
        "data": ["repeat", "use"]}
LEVELS = {"L0": ["core"], "L1": ["core", "presets:study"], "L2": ["core", "presets:study", "graphics:auto", "graphics:shapes"],
          "L3": list(CAPS)}
TYPE_CAP = {t: c for c, ts in CAPS.items() for t in ts}
INSTALLED = list(CAPS)

PAGE = O({"size": STR, "orientation": E("portrait", "landscape"), "margins": OO(LEN, L(LEN)), "columns": OO(INTR(1, 6), E("auto")), "gutter": LEN,
          "header": O({"left": STR, "center": STR, "right": STR}), "footer": O({"left": STR, "center": STR, "right": STR}),
          "regions": ANY, "baseline": LEN, "boxes": OO(BOOL, E("thin", "none")),
          "contents": OO(BOOL, E("auto"), O({"mode": E("always", "auto"), "checklist": BOOL, "depth": INTR(1, 4), "minPages": INT,
                                           "title": STR, "ownPage": BOOL, "cols": INTR(1, 4)}))})
THEME_BODY = {"palette": ANY, "type": ANY, "space": ANY, "rules": ANY, "density": E("comfortable", "compact", "dense"), "print": ANY}
THEME = O(dict(THEME_BODY, preset=STR, overrides=O(THEME_BODY)))
DOC = O({"smgen": STR, "$schema": STR, "requires": L(STR),
         "meta": O({"title": STR, "subject": STR, "level": STR, "locale": STR, "tags": L(STR), "estimatedStudyMinutes": NUM,
                    "author": STR, "description": STR, "created": STR,
                    "sources": L(O({"id": STR, "label": STR, "pages": STR}, req=("id",)))}),
         "theme": THEME, "page": PAGE,
         "fit": O({"targetPages": OO(INTR(1, 50), NULL), "onOverflow": E("shrink", "drop", "continue", "error"),
                   "densityLadder": L(E("comfortable", "compact", "dense")), "minFont": LEN,
                   "fill": BOOL, "maxScale": NUM, "columnOptions": L(INTR(1, 6))}),
         "answers": O({"policy": E("inline", "key", "hidden", "margin", "rotate180"), "keyPage": E("flow", "own"),
                       "keyPlacement": E("last-page", "inline", "after-section")}),
         "variants": O({"audience": L(STR), "color": L(STR)}, open=True),
         "defs": O({"components": ANY, "styles": ANY, "datasets": ANY, "glossary": ANY}),
         "blocks": L(BLK)}, req=("smgen", "blocks"))


# ------------------------------------------------------------------ normalize shorthands
def normalize(doc):
    """Deep copy with shorthand expanded (string blocks, {"bullets": [...]} keys, kv maps)."""
    d = copy.deepcopy(doc)
    if isinstance(d, dict) and isinstance(d.get("blocks"), list):
        d["blocks"] = [_norm_block(b) for b in d["blocks"]]
    return d


# "a | b | c" string shorthand for blocks whose items are objects
PIPE = {"terms": ("items", ("term", "def")), "qa": ("items", ("q", "a")), "flashcards": ("cards", ("front", "back", "hint")),
        "kv": ("items", ("k", "v")), "timeline": ("events", ("at", "label", "text"))}


def _pipe(s, keys):
    parts = [p.strip() for p in s.split(" | ", len(keys) - 1)]
    return dict(zip(keys, parts)) if len(parts) > 1 else s


def _norm_block(b):
    if isinstance(b, str):
        return {"type": "paragraph", "text": b}
    if not isinstance(b, dict):
        return b
    if "type" not in b:
        keys = [k for k in b if k in PRIMARY or k in ("divider", "spacer", "pageBreak")]
        if len(keys) == 1:
            k = keys[0]
            nb = {"type": k}
            if k in PRIMARY:
                nb[PRIMARY[k]] = b[k]
            nb.update({kk: v for kk, v in b.items() if kk != k})
            b = nb
    t_ = b.get("type")
    if t_ in PIPE and isinstance(b.get(PIPE[t_][0]), list):
        f_, keys_ = PIPE[t_]; b[f_] = [_pipe(x, keys_) if isinstance(x, str) else x for x in b[f_]]
    if t_ == "comparison" and isinstance(b.get("rows"), list):          # row as [feature, v1, v2, ...]
        b["rows"] = [{"feature": r[0], "values": r[1:]} if isinstance(r, list) and r else r for r in b["rows"]]
    if isinstance(b.get("layout"), str): b["layout"] = {"mode": b["layout"]}
    if isinstance(b.get("style"), str): b["style"] = {"kind": b["style"]}
    if b.get("type") == "kv" and isinstance(b.get("data"), dict) and "items" not in b:
        b["items"] = [{"k": k, "v": str(v)} for k, v in b.pop("data").items()]
    if isinstance(b.get("children"), list):
        b["children"] = [_norm_block(c) for c in b["children"]]
    return b


# ------------------------------------------------------------------ canonical order
DOC_ORDER = ["smgen", "$schema", "requires", "meta", "theme", "page", "fit", "answers", "variants", "defs", "blocks"]


def canonicalize(doc):
    return _canon(normalize(doc), top=True)


def _canon(v, top=False, is_block=False):
    if isinstance(v, list):
        return [_canon(x, is_block=(is_block and False) or _looks_block(x)) for x in v]
    if not isinstance(v, dict):
        return v
    if top:
        keys = [k for k in DOC_ORDER if k in v] + sorted(k for k in v if k not in DOC_ORDER)
    elif _looks_block(v):
        t = v["type"]
        head = [k for k in ("id", "type") if k in v]
        mid = [k for k in FIELDS.get(t, {}) if k in v]
        tail = [k for k in ("title", "style", "layout", "when", "children") if k in v and k not in mid]
        keys = head + mid + tail + sorted(k for k in v if k not in head + mid + tail)
    else:
        keys = sorted(v)
    res = {k: _canon(v[k]) for k in keys}
    lay = res.get("layout")
    if isinstance(lay, dict) and list(lay) == ["mode"] and not top: res["layout"] = lay["mode"]
    st = res.get("style")
    if isinstance(st, dict) and list(st) == ["kind"] and not top: res["style"] = st["kind"]
    return res


def _looks_block(x):
    return isinstance(x, dict) and isinstance(x.get("type"), str) and x["type"] in FIELDS


# ------------------------------------------------------------------ validation
class Ctx:
    def __init__(self, strict=True):
        self.strict, self.count = strict, 0


def D(code, path, msg, sev="error", **kw):
    d = {"code": code, "severity": sev, "path": path, "message": msg}
    d.update(kw)
    return d


def _tname(v):
    return "null" if v is None else type(v).__name__


def check(desc, val, path, out, cx, depth=1):
    k = desc[0]
    if k == "any":
        return
    if k == "str":
        if not isinstance(val, str): out.append(D("E_TYPE", path, "expected string, got %s" % _tname(val)))
    elif k == "num":
        if isinstance(val, bool) or not isinstance(val, (int, float)): out.append(D("E_TYPE", path, "expected number, got %s" % _tname(val)))
    elif k == "int":
        if isinstance(val, bool) or not isinstance(val, int):
            out.append(D("E_TYPE", path, "expected integer, got %s" % _tname(val)))
        else:
            lo, hi = desc[1], desc[2]
            if (lo is not None and val < lo) or (hi is not None and val > hi):
                out.append(D("E_RANGE", path, "value %s outside %s..%s" % (val, lo, hi),
                             fix={"op": "replace", "path": path, "value": min(max(val, lo if lo is not None else val), hi if hi is not None else val)}))
    elif k == "bool":
        if not isinstance(val, bool): out.append(D("E_TYPE", path, "expected boolean, got %s" % _tname(val)))
    elif k == "null":
        if val is not None: out.append(D("E_TYPE", path, "expected null"))
    elif k == "len":
        if not is_len(val): out.append(D("E_UNIT", path, "bad length %r (use e.g. \"12mm\", \"1.2em\", \"40%\", \"1fr\")" % (val,)))
    elif k == "enum":
        if val not in desc[1]:
            near = difflib.get_close_matches(str(val), [str(x) for x in desc[1]], 1)
            fx = {"op": "replace", "path": path, "value": next((x for x in desc[1] if str(x) == near[0]), None)} if near else None
            d = D("E_ENUM", path, "%r not in %s" % (val, desc[1]))
            if fx: d["fix"] = fx
            out.append(d)
    elif k == "list":
        if not isinstance(val, list):
            out.append(D("E_TYPE", path, "expected array, got %s" % _tname(val))); return
        for i, x in enumerate(val):
            check(desc[1], x, "%s/%d" % (path, i), out, cx, depth)
    elif k == "oneof":
        best = None
        for s in desc[1]:
            sub = []
            check(s, val, path, sub, cx, depth)
            if not [d for d in sub if d["severity"] == "error"]:
                return
            best = best or sub
        out.append(D("E_TYPE", path, "value does not match any allowed form (%s)" % _tname(val)))
    elif k == "obj":
        _check_obj(desc[1], desc[2], desc[3], val, path, out, cx, depth)
    elif k == "block":
        check_block(val, path, out, cx, depth)


def _check_obj(fields, req, open_, val, path, out, cx, depth):
    if not isinstance(val, dict):
        hint = " (string shorthand needs ' | ' separators, e.g. 'term | definition'; otherwise write an object)" if isinstance(val, str) else ""
        out.append(D("E_TYPE", path, "expected object, got %s%s" % (_tname(val), hint))); return
    for r in req:
        if r not in val:
            out.append(D("E_REQUIRED", path, "missing required field '%s'" % r))
    for key, v in val.items():
        if key in fields:
            check(fields[key], v, "%s/%s" % (path, key.replace("/", "~1")), out, cx, depth)
        elif key.startswith("x-") or open_:
            continue
        else:
            near = difflib.get_close_matches(key, list(fields), 1)
            d = D("E_UNKNOWN_KEY" if cx.strict else "W_UNKNOWN_KEY", "%s/%s" % (path, key),
                  "unknown key '%s'%s (extensions must be prefixed 'x-')" % (key, " — did you mean '%s'?" % near[0] if near else ""),
                  "error" if cx.strict else "warn")
            d["fix"] = ({"op": "move", "from": d["path"], "path": "%s/%s" % (path, near[0])} if near and near[0] not in val
                        else {"op": "remove", "path": d["path"]})
            out.append(d)


def check_block(b, path, out, cx, depth):
    cx.count += 1
    if depth > LIMITS["nesting"]:
        out.append(D("E_NESTING", path, "nesting deeper than %d" % LIMITS["nesting"])); return
    if not isinstance(b, dict):
        out.append(D("E_TYPE", path, "block must be an object")); return
    t = b.get("type")
    if t is None:
        out.append(D("E_REQUIRED", path, "block lacks 'type'")); return
    if t not in FIELDS:
        near = difflib.get_close_matches(str(t), list(FIELDS), 1)
        d = D("E_BLOCK_TYPE", path + "/type", "unknown block type %r%s" % (t, " — did you mean '%s'?" % near[0] if near else ""))
        if near: d["fix"] = {"op": "replace", "path": path + "/type", "value": near[0]}
        out.append(d); return
    fields = dict(COMMON); fields.update(FIELDS[t])
    if t in CONTAINERS:
        fields["children"] = L(BLK)
    for r in REQUIRED.get(t, ()):
        if r not in b:
            out.append(D("E_REQUIRED", path, "%s block requires '%s'" % (t, r)))
    if t in ("tree", "mindmap", "spider") and "root" not in b and "data" not in b:
        out.append(D("E_REQUIRED", path, "%s block requires 'root' or nested 'data'" % t))
    mode = (b.get("layout") or {}).get("mode") if isinstance(b.get("layout"), dict) else None
    if mode is not None:
        if t in ALGO and mode not in ALGO[t]:
            out.append(D("E_ENUM", path + "/layout", "layout '%s' not in %s for %s" % (mode, ALGO[t], t)))
        elif t not in ALGO:
            out.append(D("E_UNKNOWN_KEY", path + "/layout/mode", "'%s' blocks have no layout algorithm" % t, fix={"op": "remove", "path": path + "/layout/mode"}))
    kind = (b.get("style") or {}).get("kind") if isinstance(b.get("style"), dict) else None
    if kind is not None and t in STYLEKIND and kind not in STYLEKIND[t]:
        out.append(D("E_ENUM", path + "/style", "style '%s' not in %s for %s" % (kind, STYLEKIND[t], t)))
    for key, v in b.items():
        if key in fields:
            if key == "children":
                if not isinstance(v, list): out.append(D("E_TYPE", path + "/children", "expected array")); continue
                for i, c in enumerate(v):
                    check_block(c, "%s/children/%d" % (path, i), out, cx, depth + 1)
            else:
                check(fields[key], v, "%s/%s" % (path, key), out, cx, depth)
        elif key.startswith("x-"):
            continue
        else:
            near = difflib.get_close_matches(key, list(fields), 1)
            d = D("E_UNKNOWN_KEY" if cx.strict else "W_UNKNOWN_KEY", "%s/%s" % (path, key),
                  "unknown key '%s' on %s%s" % (key, t, " — did you mean '%s'?" % near[0] if near else ""),
                  "error" if cx.strict else "warn")
            d["fix"] = ({"op": "move", "from": d["path"], "path": "%s/%s" % (path, near[0])} if near and near[0] not in b
                        else {"op": "remove", "path": d["path"]})
            out.append(d)


def validate_schema(doc, strict=True, partial=False):
    """Schema-level diagnostics for a document (shorthands are normalized first)."""
    out, cx = [], Ctx(strict)
    if not isinstance(doc, dict):
        return [D("E_TYPE", "", "document must be an object")]
    d = normalize(doc)
    if partial and "blocks" not in d:
        d["blocks"] = []
    check(DOC, d, "", out, cx)
    if isinstance(d.get("smgen"), str) and not re.match(r"^1(\.\d+)*$", d["smgen"]):
        out.append(D("E_VERSION", "/smgen", "unsupported SMgen version %r (this tool speaks %s)" % (d["smgen"], SMGEN_VERSION)))
    if cx.count > LIMITS["blocks"]:
        out.append(D("E_LIMIT_BLOCKS", "/blocks", "%d blocks exceeds limit %d" % (cx.count, LIMITS["blocks"])))
    return out


# ------------------------------------------------------------------ JSON Schema export
def to_schema_node(desc):
    k = desc[0]
    if k == "str": return {"type": "string"}
    if k == "num": return {"type": "number"}
    if k == "bool": return {"type": "boolean"}
    if k == "null": return {"type": "null"}
    if k == "any": return {}
    if k == "int":
        s = {"type": "integer"}
        if desc[1] is not None: s["minimum"] = desc[1]
        if desc[2] is not None: s["maximum"] = desc[2]
        return s
    if k == "len": return {"anyOf": [{"type": "number"}, {"type": "string", "pattern": LEN_RE}]}
    if k == "enum": return {"enum": desc[1]}
    if k == "list": return {"type": "array", "items": to_schema_node(desc[1])}
    if k == "oneof": return {"anyOf": [to_schema_node(s) for s in desc[1]]}
    if k == "block": return {"$ref": "#/$defs/block"}
    if k == "obj":
        s = {"type": "object", "properties": {n: to_schema_node(d) for n, d in desc[1].items()}}
        if desc[2]: s["required"] = list(desc[2])
        s["patternProperties"] = {"^x-": {}}
        s["additionalProperties"] = True if desc[3] else False
        return s


def to_json_schema(subset=None, levels=None):
    defs, refs = {}, []
    authoring = subset == "authoring"
    caps = LEVELS.get(levels or ("L2" if authoring else "L3"))
    allowed = [t for c in caps for t in CAPS[c]]
    for t in allowed:
        props = {"type": {"const": t}}
        if not authoring:
            props.update({k: to_schema_node(v) for k, v in COMMON.items() if k != "type"})
        else:
            props["id"] = {"type": "string"}
            props["layout"] = to_schema_node(O({"span": OO(INTR(1, 12), E("full")), "priority": INTR(1, 5),
                                                "keep": E("together", "with-next"), "region": STR}))
        props.update({k: to_schema_node(v) for k, v in FIELDS[t].items()})
        if t in PIPE:                                   # accept the "a | b" string shorthand (normalized before validation)
            f_ = PIPE[t][0]; props[f_] = {"type": "array", "items": {"anyOf": [props[f_]["items"], {"type": "string", "pattern": " \\| "}]}}
        if t == "comparison":
            props["rows"] = {"type": "array", "items": {"anyOf": [props["rows"]["items"], {"type": "array", "minItems": 1}]}}
        if t in ALGO:
            props["layout"] = {"anyOf": [{"enum": ALGO[t]}, props.get("layout", to_schema_node(LAYOUT))]}
        if t in CONTAINERS:
            props["children"] = {"type": "array", "items": {"$ref": "#/$defs/leaf" if authoring else "#/$defs/block"}}
        sch = {"type": "object", "properties": props, "required": ["type"] + list(REQUIRED.get(t, ())),
               "patternProperties": {"^x-": {}}, "additionalProperties": False}
        defs["block_" + t] = sch
        refs.append({"$ref": "#/$defs/block_" + t})
    defs["block"] = {"oneOf": refs}
    defs["leaf"] = {"oneOf": [r for r in refs if r["$ref"][len("#/$defs/block_"):] not in CONTAINERS]}
    root = to_schema_node(DOC)
    root["properties"]["blocks"] = {"type": "array", "items": {"$ref": "#/$defs/block"}, "maxItems": LIMITS["blocks"]}
    root.update({"$schema": "https://json-schema.org/draft/2020-12/schema", "$id": "https://smgen.dev/schema/1.0.json",
                 "title": "SMgen 1.0 document" + (" (authoring subset)" if authoring else ""), "$defs": defs})
    return root


# ------------------------------------------------------------------ JSON-Logic subset (total, no eval)
_OPS = {"==", "!=", "===", "!==", "!", "!!", "and", "or", ">", ">=", "<", "<=", "in", "var", "if", "cat", "+", "-", "*", "/", "%", "min", "max"}


def expr_errors(e, path="/when"):
    errs = []
    if isinstance(e, dict):
        if len(e) != 1:
            return [D("E_WHEN_EXPR", path, "expression objects need exactly one operator")]
        (op, args), = e.items()
        if op not in _OPS:
            return [D("E_WHEN_EXPR", path, "unsupported operator '%s' (allowed: %s)" % (op, ", ".join(sorted(_OPS))))]
        for i, a in enumerate(args if isinstance(args, list) else [args]):
            if op != "var": errs += expr_errors(a, "%s/%s/%d" % (path, op, i))
    elif isinstance(e, list):
        for i, a in enumerate(e): errs += expr_errors(a, "%s/%d" % (path, i))
    return errs


def expr_eval(e, data):
    if isinstance(e, list):
        return [expr_eval(x, data) for x in e]
    if not isinstance(e, dict):
        return e
    (op, args), = e.items()
    if not isinstance(args, list): args = [args]
    if op == "var":
        cur = data
        for part in str(args[0]).split("."):
            if isinstance(cur, dict) and part in cur: cur = cur[part]
            elif isinstance(cur, list) and part.isdigit() and int(part) < len(cur): cur = cur[int(part)]
            else: return args[1] if len(args) > 1 else None
        return cur
    if op == "if":
        a = args
        for i in range(0, len(a) - 1, 2):
            if expr_eval(a[i], data): return expr_eval(a[i + 1], data)
        return expr_eval(a[-1], data) if len(a) % 2 else None
    if op == "and":
        r = True
        for x in args:
            r = expr_eval(x, data)
            if not r: return r
        return r
    if op == "or":
        r = False
        for x in args:
            r = expr_eval(x, data)
            if r: return r
        return r
    v = [expr_eval(x, data) for x in args]
    try:
        if op in ("==", "==="): return v[0] == v[1]
        if op in ("!=", "!=="): return v[0] != v[1]
        if op == "!": return not v[0]
        if op == "!!": return bool(v[0])
        if op == ">": return v[0] > v[1]
        if op == ">=": return v[0] >= v[1]
        if op == "<": return v[0] < v[1]
        if op == "<=": return v[0] <= v[1]
        if op == "in": return v[0] in (v[1] or [])
        if op == "cat": return "".join(str(x) for x in v)
        if op == "+": return sum(v)
        if op == "-": return v[0] - v[1] if len(v) > 1 else -v[0]
        if op == "*":
            r = 1
            for x in v: r *= x
            return r
        if op == "/": return v[0] / v[1]
        if op == "%": return v[0] % v[1]
        if op == "min": return min(v)
        if op == "max": return max(v)
    except Exception:
        return None
