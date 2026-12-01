"""smgen.expand — macros (use/repeat), `when` gating, section flattening, answer collection."""
import copy, re
from .core import SmgenError, EXIT
from .spec import expr_eval, CONTAINERS
from . import text as T

MAX_DEPTH = 8


def _interp(v, scope):
    """Replace {{row.x}} / {{p.x}} / {{index}} in strings (whole-value keeps type)."""
    if isinstance(v, str):
        pat = re.compile(r"\{\{\s*(%s)((?:\.[\w\-]+)*)\s*\}\}" % "|".join(map(re.escape, scope)))
        def look(m):
            cur = scope[m.group(1)]
            for part in [p for p in m.group(2).split(".") if p]:
                cur = cur.get(part, "") if isinstance(cur, dict) else ""
            return cur
        m = pat.fullmatch(v.strip())
        if m: return look(m)
        return pat.sub(lambda m: str(look(m)), v)
    if isinstance(v, list): return [_interp(x, scope) for x in v]
    if isinstance(v, dict): return {k: _interp(x, scope) for k, x in v.items()}
    return v


def _num(x):
    try: return float(x)
    except (TypeError, ValueError): return x


def expand_blocks(blocks, project, depth=0, prefix=""):
    if depth > MAX_DEPTH:
        raise SmgenError("macro depth exceeds %d" % MAX_DEPTH, EXIT["LINT"], "E_MACRO_DEPTH")
    out = []
    comps = ((project.doc.get("defs") or {}).get("components") or {})
    for b in blocks:
        if not isinstance(b, dict): out.append(b); continue
        t = b.get("type")
        if t == "use":
            comp = comps.get(b["ref"]) or project.partials.get(b["ref"])
            if comp is None:
                raise SmgenError("use: unknown component '%s'" % b["ref"], EXIT["LINT"], "E_USE_UNKNOWN")
            params = dict((comp.get("params") or {}) if isinstance(comp.get("params"), dict) else {})
            params.update(b.get("params") or {})
            tpl = comp.get("template", comp.get("blocks"))
            tpl = tpl if isinstance(tpl, list) else [tpl]
            res = expand_blocks(_interp(copy.deepcopy(tpl), {"p": params}), project, depth + 1, (b.get("id") or "use") + ".")
            for i, r in enumerate(res):
                if b.get("layout") and isinstance(r, dict): r["layout"] = {**b["layout"], **r.get("layout", {})}
                if isinstance(r, dict) and not r.get("id"): r["id"] = "%s.%d" % (b.get("id", "use"), i + 1)
            out.extend(res)
        elif t == "repeat":
            rows = project.dataset(b["over"])
            var = b.get("as", "row")
            if isinstance(rows, dict): rows = rows.get("rows", list(rows.values()))
            if b.get("filter") is not None:
                rows = [r for r in rows if expr_eval(b["filter"], {var: r, "row": r})]
            if b.get("sort"):
                k = b["sort"]; desc = k.startswith("-"); k = k.lstrip("-")
                rows = sorted(rows, key=lambda r: (str(type(_num(r.get(k)))), _num(r.get(k))), reverse=desc)
            if b.get("limit"): rows = rows[: int(b["limit"])]
            tpl, bid = b["template"], b.get("id", "rep")
            if b.get("into"):
                blk = copy.deepcopy(tpl); item_t = blk[b["into"]][0]
                blk[b["into"]] = [_interp(copy.deepcopy(item_t), {var: r, "index": i + 1}) for i, r in enumerate(rows)]
                blk.setdefault("id", bid)
                if b.get("layout"): blk["layout"] = {**b["layout"], **blk.get("layout", {})}
                out.extend(expand_blocks([blk], project, depth + 1))
            else:
                for i, r in enumerate(rows):
                    blk = _interp(copy.deepcopy(tpl), {var: r, "index": i + 1})
                    blk["id"] = "%s.%d" % (bid, i + 1)
                    if b.get("layout"): blk["layout"] = {**b["layout"], **blk.get("layout", {})}
                    out.extend(expand_blocks([blk], project, depth + 1))
        else:
            nb = dict(b)
            if isinstance(b.get("children"), list):
                nb["children"] = expand_blocks(b["children"], project, depth, prefix)
            out.append(nb)
    return out


def prune_when(blocks, data):
    out = []
    for b in blocks:
        if "when" in b and not expr_eval(b["when"], data): continue
        if isinstance(b.get("children"), list):
            b = dict(b); b["children"] = prune_when(b["children"], data)
        out.append(b)
    return out


def flatten_sections(blocks):
    """section -> heading(keep with-next) + children inheriting the section's layout."""
    out = []
    for b in blocks:
        if b.get("type") != "section":
            out.append(b); continue
        lay = dict(b.get("layout") or {})
        h = {"type": "heading", "id": b.get("id", "sec") + ".h", "text": b.get("title", ""), "level": b.get("level", 2),
             "layout": {**{k: v for k, v in lay.items() if k in ("span", "region", "priority")}, "keep": "with-next"}}
        if b.get("eyebrow"): h["eyebrow"] = b["eyebrow"]
        out.append(h)
        kids = flatten_sections(b.get("children") or [])
        for k in kids:
            k = dict(k); k["layout"] = {**{kk: v for kk, v in lay.items() if kk in ("span", "priority", "region")}, **(k.get("layout") or {})}
            out.append(k)
    return out


def walk_flat(blocks):
    for b in blocks:
        yield b
        if isinstance(b.get("children"), list):
            yield from walk_flat(b["children"])


def matching_order(b, seed=0):
    """Displayed order of the right-hand column (indices into pairs). Deterministic per block id + seed."""
    import random, hashlib
    n = len(b.get("pairs", [])); order = list(range(n))
    if b.get("shuffle", True) and n > 1:
        rnd = random.Random(int(hashlib.sha256(("%s:%s" % (b.get("id"), seed)).encode()).hexdigest()[:12], 16))
        for _ in range(5):
            rnd.shuffle(order)
            if order != list(range(n)): break
    return order


def collect_answers(blocks, seed=0):
    """Pre-pass: label every answer-bearing item. Returns (labels{(bid,idx[,sub])->label}, entries[{label,text,block}])."""
    labels, entries, q, p, c, f, mcount = {}, [], 0, 0, 0, 0, 0
    for b in walk_flat(blocks):
        t, bid = b.get("type"), b.get("id")
        if t == "qa":
            for i, it in enumerate(b.get("items", [])):
                q += 1; labels[(bid, i)] = "Q%d" % q
                if it.get("a") is not None: entries.append({"label": "Q%d" % q, "text": it["a"], "block": bid})
        elif t == "practice":
            for i, pr in enumerate(b.get("problems", [])):
                p += 1; labels[(bid, i)] = "P%d" % p
                if pr.get("solution") is not None: entries.append({"label": "P%d" % p, "text": pr["solution"], "block": bid})
                for j, pt in enumerate(pr.get("parts", [])):
                    lab = "P%d(%s)" % (p, pt.get("label") or chr(97 + j))
                    if pt.get("solution") is not None: entries.append({"label": lab, "text": pt["solution"], "block": bid})
        elif t == "cloze":
            c += 1; labels[(bid, "cloze")] = "C%d" % c
            ans = re.findall(r"\{\{c(\d+)::(.+?)\}\}", T.inline_to_md(b["text"]) if isinstance(b.get("text"), list) else b.get("text", ""))
            if ans: entries.append({"label": "C%d" % c, "text": "  ·  ".join("**%s** %s" % (a, x) for a, x in ans), "block": bid})
        elif t == "matching":
            mcount += 1
            order = matching_order(b, seed); labels[(bid, "matching")] = "M%d" % mcount
            entries.append({"label": "M%d" % mcount, "text": "  ·  ".join("%d→%s" % (i + 1, chr(97 + order.index(i))) for i in range(len(order))), "block": bid})
        elif t == "flashcards":
            for i, cd in enumerate(b.get("cards", [])):
                f += 1; labels[(bid, i)] = "F%d" % f
                entries.append({"label": "F%d" % f, "text": cd["back"], "block": bid})
    return labels, entries
