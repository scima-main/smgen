"""smgen.lint — semantic lint with JSON-pointer diagnostics + candidate patches; safe autofixes; coverage."""
import copy, re, json, difflib
from .core import walk_blocks, assign_ids, LIMITS, SmgenError, is_len, find_block_ptr, parse_len, apply_patch, ptr_get
from .spec import (normalize, FIELDS, TYPE_CAP, INSTALLED, CONTAINERS, expr_errors, D, validate_schema, CAPS)
from .theme import Theme, PRESETS, hex_to_rgb, rgb_to_hex, BASE_PAL
from . import text as T

REF_RE = re.compile(r"@(ref|page|eq)\(([\w.\-]+)\)")
EQREF_RE = re.compile(r"\\eqref\{([\w.\-]+)\}")
RAW_MARKUP = re.compile(r"<\s*(script|style|iframe|img|div|span|a)\b|\\begin\{|\\documentclass|javascript:", re.I)
TOKENS = set(BASE_PAL) | {"accent", "ok", "warn", "danger", "ink", "muted", "paper", "mark"}
NET_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]*://")


def _strs(v, path):
    if isinstance(v, str): yield path, v
    elif isinstance(v, list):
        for i, x in enumerate(v): yield from _strs(x, "%s/%d" % (path, i))
    elif isinstance(v, dict):
        for k, x in v.items():
            if k in ("children", "style", "layout", "when", "id", "type", "asset", "dataRef", "over", "url", "ref"): continue
            yield from _strs(x, "%s/%s" % (path, k))


def token_ok(t):
    base, _, mod = str(t).partition(".")
    return base in TOKENS and mod in ("", "soft", "mid")


def nearest_token(hexv, pal=BASE_PAL):
    try: r = hex_to_rgb(hexv)
    except Exception: return "ink"
    best = min(((sum((a - b) ** 2 for a, b in zip(r, hex_to_rgb(v))), k) for k, v in pal.items()))
    return best[1]


def lint(project, profile="default", coverage=None):
    out = []
    doc = normalize(project.doc)
    assign_ids_local = copy.deepcopy(doc)
    blocks = list(walk_blocks(doc.get("blocks", [])))
    ids = {}
    requires = doc.get("requires", [])
    for r in requires:
        if r not in INSTALLED:
            out.append(D("E_CAPABILITY", "/requires", "capability '%s' is not installed (have: %s)" % (r, ", ".join(INSTALLED))))
    used_caps = {}
    for ptr, b, depth in blocks:
        t = b.get("type")
        if b.get("id"):
            if b["id"] in ids:
                out.append(D("E_ID_DUPLICATE", ptr + "/id", "duplicate id '%s' (also at %s)" % (b["id"], ids[b["id"]]),
                             fix={"op": "remove", "path": ptr + "/id"}))
            ids[b["id"]] = ptr
        if t in TYPE_CAP: used_caps.setdefault(TYPE_CAP[t], ptr)
    if requires:
        for cap, ptr in used_caps.items():
            if cap not in requires and cap != "core":
                out.append(D("W_REQUIRES_MISSING", "/requires", "uses '%s' blocks but does not require capability '%s'" % (cap, cap), "warn",
                             fix={"op": "add", "path": "/requires/-", "value": cap}))
    comps = (doc.get("defs") or {}).get("components") or {}
    _c = (doc.get("page") or {}).get("columns", 1); N = 3 if _c == "auto" else int(_c)
    policy = (doc.get("answers") or {}).get("policy", "key")
    order = [b for _, b, _ in blocks]
    for k, (ptr, b, depth) in enumerate(blocks):
        t = b.get("type")
        if t not in FIELDS: continue
        lay = b.get("layout") or {}
        # span
        if isinstance(lay.get("span"), int) and lay["span"] > N:
            out.append(D("W_SPAN_EXCEEDS", ptr + "/layout/span", "span %d exceeds page columns (%d)" % (lay["span"], N), "warn",
                         fix={"op": "replace", "path": ptr + "/layout/span", "value": "full"}))
        # when
        if "when" in b: out += expr_errors(b["when"], ptr + "/when")
        # raw markup / refs / math / raw colour in text
        for p, s in _strs({k: v for k, v in b.items()}, ptr):
            if t in ("code",) and p == ptr + "/text": continue
            if RAW_MARKUP.search(s):
                out.append(D("E_RAW_MARKUP", p, "raw HTML/CSS/LaTeX is not allowed in text (use SMgen-markdown; LaTeX only in formula.math)", pointer=RAW_MARKUP.search(s).group(0)))
            types_by_id = {x.get("id"): x.get("type") for x in order}
            for eid in EQREF_RE.findall(s):
                if types_by_id.get(eid) not in ("formula", "formulaCard"):
                    out.append(D("E_REF_UNRESOLVED", p, "\\eqref{%s}: no formula/formulaCard with that id" % eid, pointer="\\eqref{%s}" % eid))
            for m in REF_RE.finditer(s):
                if m.group(1) == "eq" and m.group(2) in types_by_id and types_by_id[m.group(2)] not in ("formula", "formulaCard"):
                    out.append(D("E_REF_UNRESOLVED", p, "@eq(%s) points at a %s, not a formula" % (m.group(2), types_by_id[m.group(2)]), pointer=m.group(0)))
                if m.group(2) not in ids and not any(x.get("id") == m.group(2) for x in order):
                    near = difflib.get_close_matches(m.group(2), list(ids), 1)
                    d = D("E_REF_UNRESOLVED", p, "no block with id '%s'" % m.group(2), pointer=m.group(0))
                    if near: d["fix"] = {"op": "replace", "path": p, "value": s.replace(m.group(0), "@%s(%s)" % (m.group(1), near[0]))}
                    out.append(d)
            for sp in T.math_spans(s):
                for e in T.tex_errors(sp): out.append(D("E_MATH_PARSE", p, "math: " + e, pointer="$%s$" % sp))
        if t == "formula":
            for i_, u in enumerate(b.get("uses") or []):
                if u not in ids or next((x.get("type") for x in order if x.get("id") == u), None) not in ("formula", "formulaCard"):
                    out.append(D("E_REF_UNRESOLVED", "%s/uses/%d" % (ptr, i_), "uses: no formula with id '%s'" % u))
        if t == "toc" and not any(x.get("type") == "heading" or x.get("type") == "section" for x in order):
            out.append(D("W_TOC_EMPTY", ptr, "toc block but the sheet has no headings or sections", "warn"))
        if t in ("tree", "mindmap", "spider") and b.get("data") is not None and not isinstance(b["data"], (dict, list)):
            out.append(D("E_TYPE", ptr + "/data", "nested data must be an object or array"))
        if t in ("formula", "formulaCard"):
            for e in T.tex_errors(b.get("math", "")): out.append(D("E_MATH_PARSE", ptr + "/math", "math: " + e))
        if t == "workedExample":
            for i, s in enumerate(b.get("steps", [])):
                for e in T.tex_errors(s.get("math", "") or ""): out.append(D("E_MATH_PARSE", "%s/steps/%d/math" % (ptr, i), "math: " + e))
        # style tokens
        for key in ("fill", "stroke", "color", "tone"):
            v = (b.get("style") or {}).get(key)
            if isinstance(v, str) and key != "tone" and not token_ok(v):
                tok = nearest_token(v) if v.startswith("#") else "ink"
                out.append(D("E_RAW_COLOR", ptr + "/style/" + key, "colours must be tokens (accent, accent.soft, ok, warn, danger, ink, muted, paper); got %r" % v,
                             fix={"op": "replace", "path": ptr + "/style/" + key, "value": tok}))
        # assets
        for key in ("asset",):
            if isinstance(b.get(key), str): out += _asset(project, b[key], ptr + "/" + key)
        # cloze
        if t == "cloze":
            txt = T.inline_to_md(b["text"]) if isinstance(b.get("text"), list) else b.get("text", "")
            seen = {}
            for cid, ans in re.findall(r"\{\{c(\d+)::(.+?)\}\}", txt):
                if cid in seen and seen[cid] != ans:
                    out.append(D("E_CLOZE_COLLISION", ptr + "/text", "cloze id c%s used for different answers ('%s' vs '%s')" % (cid, seen[cid], ans)))
                seen[cid] = ans
            if not seen: out.append(D("W_CLOZE_EMPTY", ptr + "/text", "cloze block has no {{cN::…}} gaps", "warn"))
        # timeline monotonic
        if t == "timeline" and b.get("scale", "ordinal") != "ordinal":
            vals = []
            for e in b.get("events", []):
                m = re.search(r"-?\d+(\.\d+)?", str(e["at"]).replace(",", ""))
                vals.append(float(m.group()) if m else None)
            if any(v is None for v in vals):
                out.append(D("W_TIMELINE_SCALE", ptr + "/scale", "non-numeric 'at' values with %s scale; falls back to ordinal" % b.get("scale"), "warn",
                             fix={"op": "replace", "path": ptr + "/scale", "value": "ordinal"}))
            elif any(a > c for a, c in zip(vals, vals[1:])):
                out.append(D("W_TIMELINE_ORDER", ptr + "/events", "events are not in ascending order of 'at'", "warn"))
        # tables
        if t == "comparison":
            nc = len(b.get("cols", []))
            for i, r in enumerate(b.get("rows", [])):
                if len(r.get("values", [])) != nc:
                    out.append(D("E_TABLE_COLS", "%s/rows/%d/values" % (ptr, i), "row has %d values for %d columns" % (len(r.get("values", [])), nc),
                                 fix={"op": "replace", "path": "%s/rows/%d/values" % (ptr, i), "value": (list(r.get("values", [])) + [""] * nc)[:nc]}))
        if t == "cheatTable":
            nc = len(b.get("columns", []))
            for i, r in enumerate(b.get("rows", [])):
                if isinstance(r, list) and len(r) != nc:
                    out.append(D("E_TABLE_COLS", "%s/rows/%d" % (ptr, i), "row has %d cells for %d columns" % (len(r), nc),
                                 fix={"op": "replace", "path": "%s/rows/%d" % (ptr, i), "value": (r + [""] * nc)[:nc]}))
        # answers
        if t == "qa":
            for i, it in enumerate(b.get("items", [])):
                if "a" not in it: out.append(D("W_ANSWER_MISSING", "%s/items/%d" % (ptr, i), "question has no 'a' (answer); key/teacher sheet will lack it", "warn"))
        if t == "answerKey" and not any(x.get("type") in ("qa", "practice", "cloze", "flashcards") for x in order):
            out.append(D("W_ANSWERKEY_EMPTY", ptr, "answerKey with no answer-bearing blocks", "warn", fix={"op": "remove", "path": ptr}))
        # venn
        if t == "venn":
            if any(len(s.get("items", [])) > 7 for s in b.get("sets", [])): out.append(D("W_VENN_CROWDED", ptr, "a venn region has more than 7 items; extras are dropped", "warn"))
        # canvas abuse
        if t == "canvas":
            texts = [s for s in b.get("shapes", []) if s.get("text") and s.get("type") in ("text", "rect", "roundRect")]
            if len(texts) >= 3:
                out.append(D("W_CANVAS_ABUSE", ptr, "canvas contains %d text shapes a flow block could express (bullets/steps/terms)" % len(texts), "warn"))
        if t == "use" and b.get("ref") not in comps and b.get("ref") not in project.partials:
            out.append(D("E_USE_UNKNOWN", ptr + "/ref", "no defs.components['%s']" % b.get("ref")))
        if t == "repeat":
            try: project.dataset(b["over"])
            except SmgenError as e: out.append(D("E_REPEAT_DATA", ptr + "/over", "dataset '%s' unavailable: %s" % (b.get("over"), e)))
        if t == "chart" and b.get("dataRef"):
            try: project.dataset(b["dataRef"])
            except SmgenError as e: out.append(D("E_REPEAT_DATA", ptr + "/dataRef", "dataset unavailable: %s" % e))
        if t == "heading":
            nxt = blocks[k + 1][1] if k + 1 < len(blocks) else None
            if (nxt is None or (nxt.get("type") == "heading" and nxt.get("level", 2) <= b.get("level", 2))) and depth == 1:
                out.append(D("W_ORPHAN_HEADING", ptr, "heading '%s' has no content under it" % T.plain(b.get("text", ""))[:30], "warn",
                             fix={"op": "remove", "path": ptr}))
        if t == "data-uri" : pass
    # data URIs large
    for ptr, b, _ in blocks:
        a = b.get("asset")
        if isinstance(a, str) and a.startswith("data:") and len(a) > LIMITS["data_uri"]:
            out.append(D("W_DATA_URI_LARGE", ptr + "/asset", "data: URI is %d KB; use a .smgen pack for large images" % (len(a) // 1024), "warn"))
    # theme
    th_name = (doc.get("theme") or {}).get("preset", "cram")
    th = Theme(doc.get("theme"), project=project)
    if not th.known:
        near = difflib.get_close_matches(th_name, list(PRESETS), 1)
        out.append(D("E_THEME_UNKNOWN", "/theme/preset", "unknown theme preset '%s' (have: %s)" % (th_name, ", ".join(sorted(PRESETS))),
                     fix={"op": "replace", "path": "/theme/preset", "value": near[0]} if near else None))
        if out[-1].get("fix") is None: out[-1].pop("fix")
    out += th.lint()
    for k, v in (th.overrides.get("palette") or {}).items(): pass
    for hit in _raw_hex_outside_theme(doc):
        out.append(hit)
    fit = doc.get("fit") or {}
    mf = parse_len(fit.get("minFont"), default=None)
    if mf is not None and mf < 5.5 * 1.0:
        out.append(D("W_FONT_SMALL", "/fit/minFont", "minFont %.1fpt is below the legible/print minimum (5.5pt)" % mf, "warn",
                     fix={"op": "replace", "path": "/fit/minFont", "value": "6.5pt"}))
    if th.body_pt < 6.0: out.append(D("W_FONT_SMALL", "/theme/type/body/size", "body size %.1fpt is very small" % th.body_pt, "warn"))
    if fit.get("targetPages") and blocks and all((b.get("layout") or {}).get("priority", 3) == 1 for _, b, _ in blocks):
        out.append(D("W_PRIORITY_ALL_MUST", "/blocks", "every block has priority 1; the fit loop cannot shrink or drop anything", "warn"))
    if coverage is not None: out += coverage_diags(doc, coverage)
    if profile == "print" and not th.patterns and th.hex("accent") != th.hex("ink"):
        out.append(D("W_PRINT_PATTERNS", "/theme/print/patterns", "print profile: enable patterns so tone is not hue-only", "warn",
                     fix={"op": "add", "path": "/theme/overrides/print", "value": {"patterns": True}}))
    return [d for d in out if d]


def _raw_hex_outside_theme(doc):
    out = []
    def rec(v, path):
        if isinstance(v, dict):
            for k, x in v.items():
                if path.startswith("/theme"): continue
                rec(x, "%s/%s" % (path, k))
        elif isinstance(v, list):
            for i, x in enumerate(v): rec(x, "%s/%d" % (path, i))
        elif isinstance(v, str) and re.fullmatch(r"#[0-9a-fA-F]{3,8}", v) and ("/style/" not in path):
            if not path.startswith("/blocks") or "/text" in path: return
            out.append(D("E_RAW_COLOR", path, "raw hex colour %s — use a token" % v, fix={"op": "replace", "path": path, "value": nearest_token(v)}))
    rec({"blocks": doc.get("blocks")}, "")
    return out


def _asset(project, uri, path):
    out = []
    if NET_RE.match(uri):
        out.append(D("E_NETWORK", path, "network URI not allowed (assets must be local or data:)", asset_code=5))
    elif not project.has_asset(uri):
        out.append(D("E_ASSET_MISSING", path, "asset '%s' not found%s" % (uri[:60], " in pack" if project.files is not None else "")))
    return out


def all_text(doc):
    parts = []
    def rec(v):
        if isinstance(v, str): parts.append(v)
        elif isinstance(v, list): [rec(x) for x in v]
        elif isinstance(v, dict):
            for k, x in v.items():
                if k in ("id", "type", "layout", "style", "when"): continue
                rec(x)
    rec(doc.get("blocks", []))
    return T.plain(" \n".join(parts)).lower()


def coverage_report(doc, terms):
    """terms: list of str | {term, aliases[]} | {'terms': [...]}"""
    if isinstance(terms, dict): terms = terms.get("terms", [])
    blob = re.sub(r"\s+", " ", all_text(doc))
    found, missing = [], []
    for t in terms:
        name, alts = (t, []) if isinstance(t, str) else (t["term"], t.get("aliases", []))
        if any(re.sub(r"\s+", " ", a.lower()) in blob for a in [name] + alts): found.append(name)
        else: missing.append(name)
    return {"total": len(found) + len(missing), "covered": len(found), "ratio": round(len(found) / max(1, len(found) + len(missing)), 3),
            "missing": missing}


def coverage_diags(doc, terms):
    rep = coverage_report(doc, terms)
    return [D("W_COVERAGE_MISSING", "/blocks", "required term '%s' never appears in the sheet" % m, "warn", term=m) for m in rep["missing"]]


# ------------------------------------------------------------------ safe autofix
def autofix(project):
    """Non-semantic fixes only: ids, shorthand normalisation, unit normalisation, column-count repair, token substitution, requires."""
    doc = normalize(project.doc); applied = []
    n = assign_ids(doc)
    if n: applied.append({"fix": "assign_ids", "count": n})
    def norm_len(v):
        m = re.match(r"^\s*(-?\d*\.?\d+)\s*(MM|mm|Mm|cm|CM|pt|PT|em|EM|in|IN|%|fr|FR)\s*$", v)
        return (m.group(1) + m.group(2).lower()) if m and (m.group(0) != m.group(1) + m.group(2).lower()) else v
    def rec(v, path):
        if isinstance(v, dict):
            for k in list(v):
                if isinstance(v[k], str) and k in ("margins", "gutter", "minFont", "height", "width", "minHeight", "indent", "size", "strokeWidth", "answerSpace") and is_len(v[k]):
                    nv = norm_len(v[k])
                    if nv != v[k]: v[k] = nv; applied.append({"fix": "unit", "path": "%s/%s" % (path, k), "value": nv})
                rec(v[k], "%s/%s" % (path, k))
        elif isinstance(v, list):
            for i, x in enumerate(v): rec(x, "%s/%d" % (path, i))
    rec(doc, "")
    for d in lint(type(project)(doc, project.path, project.files, project.manifest, project.base_dir)):
        if d["code"] in ("E_TABLE_COLS", "E_RAW_COLOR", "W_REQUIRES_MISSING", "W_SPAN_EXCEEDS") and d.get("fix"):
            try: doc = apply_patch(doc, [d["fix"]]); applied.append({"fix": d["code"], "path": d["path"]})
            except SmgenError: pass
    return doc, applied
