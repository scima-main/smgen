"""smgen.engine — prepare (variants, expansion), masonry layout, deterministic fit, PDF drawing, preview."""
import copy, io, math, os, re, subprocess, tempfile, time, shutil
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.pdfbase import pdfmetrics
from . import text as T
from .core import (SmgenError, EXIT, MM, TOOL_VERSION, parse_len, assign_ids, sha256, dumps, apply_patch, walk_blocks, ptr_join)
from .spec import normalize, expr_eval, TYPE_CAP, CONTAINERS as CONTAINERS_
from .theme import Theme, DENSITY
from .gfx import FontBook, Pen, Item
from .expand import expand_blocks, prune_when, flatten_sections, collect_answers, walk_flat
from .blocks import Ctx, BUILDERS, build_block
from . import diagrams  # noqa: registers builders

PAGES = {"a4": (595.2756, 841.8898), "a5": (419.5276, 595.2756), "a3": (841.8898, 1190.5512), "letter": (612.0, 792.0),
         "legal": (612.0, 1008.0), "b5": (498.9, 708.7)}
BUILTIN_VARIANTS = {"audience": ["student", "teacher"], "color": ["color", "mono"], "paper": ["a4", "letter"], "theme": ["dyslexia", "ink-saver"]}
KEY_TYPES = {"answerKey"}
WIDE_DEFAULT = {"answerKey", "glossary", "index", "toc"}
# blocks that already draw their own border/background (or are furniture) don't get an extra frame
NOBOX = {"heading", "divider", "spacer", "pageBreak", "caption", "footnote", "_sources", "callout", "summaryBox", "objectives", "card",
         "formulaCard", "workedExample", "glossary", "answerKey", "frame", "flashcards", "tileGrid", "mnemonic", "ladder",
         "comparison", "cheatTable", "kv", "tracker", "code", "canvas", "toc", "proscons", "matching"}


class Opts:
    def __init__(self, **kw):
        self.variants, self.answers, self.density, self.pages = [], None, "auto", None
        self.draft, self.seed, self.font_dirs, self.boxes, self.fill, self.columns = False, 0, [], None, None, None
        self.contents, self.key_page = None, None
        self.profile = "default"
        self.backend = "native"
        self.__dict__.update(kw)


def parse_page(doc, variants, cols_override=None):
    pg = doc.get("page") or {}
    size = pg.get("size", "a4")
    if "paper:letter" in variants: size = "letter"
    if "paper:a4" in variants: size = "a4"
    m = re.match(r"^\s*(\S+)\s*[x×]\s*(\S+?)\s*$", str(size))
    if str(size).lower() in PAGES: W, H = PAGES[str(size).lower()]
    elif m: W, H = parse_len(m.group(1), default=595) , parse_len(m.group(2), default=842)
    else: W, H = PAGES["a4"]
    if pg.get("orientation") == "landscape" and W < H: W, H = H, W
    mg = pg.get("margins", "12mm")
    mg = mg if isinstance(mg, list) else str(mg).split() if isinstance(mg, str) else [mg]
    mv = [parse_len(x, default=34) for x in mg]
    t, r, b, l = {1: lambda: (mv[0],) * 4, 2: lambda: (mv[0], mv[1], mv[0], mv[1]), 3: lambda: (mv[0], mv[1], mv[2], mv[1])}.get(len(mv), lambda: tuple(mv[:4]))()
    cfg = pg.get("columns", 1); base = 3 if cfg == "auto" else int(cfg)
    return dict(W=W, H=H, top=t, right=r, bottom=b, left=l, cols=cols_override if isinstance(cols_override, int) else base, orig_cols=base, gutter=parse_len(pg.get("gutter", "4mm"), default=11),
                header=pg.get("header"), footer=pg.get("footer"))


class Prep:
    def __init__(self, project, opts=None):
        self.opts = opts or Opts()
        self.project = project
        self.seed = self.opts.seed
        d = normalize(project.doc); assign_ids(d); self.doc = d
        self.vars = self._variants(d)
        v = set(self.opts.variants)
        self.theme = Theme(d.get("theme"), mono=("color:mono" in self.vars_flat), dyslexia=("theme:dyslexia" in self.vars_flat), project=project,
                           ink_saver=("theme:ink-saver" in self.vars_flat))
        extra = list(self.opts.font_dirs)
        if project.files:
            fd = os.path.join(tempfile.gettempdir(), "smgen-fonts-" + sha256(str(sorted(project.files)))[:8])
            os.makedirs(fd, exist_ok=True)
            for n, data in project.files.items():
                if n.startswith("fonts/") and n.lower().endswith(".ttf"):
                    with open(os.path.join(fd, os.path.basename(n)), "wb") as f: f.write(data)
            extra.append(fd)
        self.fonts = FontBook(extra)
        fit = d.get("fit") or {}
        self.min_font = parse_len(fit.get("minFont"), default=None) or parse_len((self.theme.print or {}).get("minFont"), default=None) or 6.5
        self.policy = self.opts.answers or ((d.get("answers") or {}).get("policy")) or "key"
        if self.opts.answers is None and self.vars["audience"] == "teacher": self.policy = "inline"
        self.source_ids = [s["id"] for s in (d.get("meta") or {}).get("sources", [])]
        self.columns_tried = None
        self.geom = parse_page(d, self.vars_flat, self.opts.columns if isinstance(self.opts.columns, int) else None)
        N = self.geom["cols"]
        self.geom["colw"] = (self.geom["W"] - self.geom["left"] - self.geom["right"] - (N - 1) * self.geom["gutter"]) / N
        hh = (self.theme.body_pt * 2.2 if self.geom["header"] else 0); fh = (self.theme.body_pt * 2.2 if self.geom["footer"] else 0)
        self.geom["hh"], self.geom["fh"] = hh, fh
        self.geom["bw"] = self.geom["W"] - self.geom["left"] - self.geom["right"]
        self.geom["bh"] = self.geom["H"] - self.geom["top"] - self.geom["bottom"] - hh - fh
        # content
        blocks = expand_blocks(d["blocks"], project)
        blocks = normalize({"blocks": blocks})["blocks"]
        assign_ids({"blocks": blocks})
        blocks = prune_when(blocks, self.vars_data())
        blocks = flatten_sections(blocks)
        self.byid, self.terms_seen, self.page_of, self.page_version = {}, set(), {}, 0
        self.cache = {}
        self.wb = set()
        self.links_wanted, self.dead_links = set(), set()
        self._prepass(blocks)
        self.flow = blocks
        self.has_glossary = any(b["type"] == "glossary" for b in walk_flat(self.flow))
        self.key_own = self.opts.key_page if self.opts.key_page is not None else ((d.get("answers") or {}).get("keyPage") == "own")
        self._contents_setup()
        if self.policy in ("key", "rotate180") and self.answer_entries and not any(b["type"] == "answerKey" for b in self.flow):
            self.flow.append({"type": "answerKey", "id": "_key", "layout": {"span": "full", "priority": 2}, "from": "auto"})
        if self.uses_sources():
            self.flow.append({"type": "_sources", "id": "_sources", "layout": {"span": "full", "priority": 3}})
        self.key_id = None
        if self.answer_entries and self.policy != "hidden":
            self.key_id = next((b["id"] for b in walk_flat(self.flow) if b["type"] == "answerKey"), None)
        for b in self.flow: self.byid.setdefault(b["id"], b)
        self.title = (d.get("meta") or {}).get("title", "SMgen sheet")
        self.fill = self.opts.fill if self.opts.fill is not None else bool((d.get("fit") or {}).get("fill", False))
        pb = (d.get("page") or {}).get("boxes", True)
        self.boxes = self.opts.boxes if self.opts.boxes is not None else (pb not in (False, "none"))

    # ---- variants
    def _variants(self, d):
        dv = d.get("variants") or {}
        known = {"audience": list(dv.get("audience") or BUILTIN_VARIANTS["audience"]), "color": list(dv.get("color") or BUILTIN_VARIANTS["color"]),
                 "paper": BUILTIN_VARIANTS["paper"], "theme": BUILTIN_VARIANTS["theme"]}
        res = {"audience": known["audience"][0], "color": known["color"][0], "paper": (d.get("page") or {}).get("size", "a4")}
        self.vars_flat = []
        for v in self.opts.variants:
            hit = [k for k, lst in known.items() if v in lst]
            if not hit:
                raise SmgenError("unknown variant '%s' (known: %s)" % (v, ", ".join(sorted({x for l in known.values() for x in l}))), EXIT["USAGE"], "E_USAGE")
            res[hit[0]] = v; self.vars_flat.append("%s:%s" % (hit[0], v))
        for k in ("audience", "color"): self.vars_flat.append("%s:%s" % (k, res[k])) if ("%s:%s" % (k, res[k])) not in self.vars_flat else None
        return res

    def vars_data(self):
        return {"variant": self.vars, "meta": self.doc.get("meta", {}), "page": self.doc.get("page", {}), "answers": {"policy": self.policy}}

    def uses_sources(self):
        if not (self.doc.get("meta") or {}).get("sources"): return False
        return any(re.search(r"\[(S\d+|%s)\]" % "|".join(map(re.escape, self.source_ids)), s) for b in walk_flat(self.flow) for s in _strings(b))

    # ---- prepass numbering, headings, terms, answers
    def _prepass(self, blocks):
        self.hnum, self.fnum, self.headings, cnt, fn = {}, {}, [], [0, 0, 0, 0], 0
        self.terms_by_block, self.term_defs, order = {}, {}, []
        for b in walk_flat(blocks):
            self.byid[b["id"]] = b
            t = b["type"]
            if t == "heading":
                lv = int(b.get("level", 2)); cnt[lv - 1] += 1
                for k in range(lv, 4): cnt[k] = 0
                self.hnum[b["id"]] = ".".join(str(x) for x in cnt[:lv] if x) or str(cnt[lv - 1])
                self.headings.append((lv, b["text"], b["id"]))
            if t == "formula" and b.get("numbered"): fn += 1; self.fnum[b["id"]] = fn
            if t == "terms":
                for it in b.get("items", []): self.term_defs[T.plain(it["term"]).lower()] = it["def"]
            ts = []
            for s in _strings(b): ts += T.terms_in(s)
            if ts:
                self.terms_by_block[b["id"]] = ts
                for x in ts:
                    if x not in order: order.append(x)
        self.term_order = order
        for k, v in ((self.doc.get("defs") or {}).get("glossary") or {}).items(): self.term_defs.setdefault(k.lower(), v)
        self.labels, self.answer_entries = collect_answers(blocks, self.seed)
        refs = set()
        for b in walk_flat(blocks):
            for st_ in _strings(b): refs.update(T.eqrefs_in(st_))
            refs.update(b.get("uses") or [])
        n_eq = 0
        for b in walk_flat(blocks):
            if b["type"] in ("formula", "formulaCard") and (b.get("numbered") or b["id"] in refs):
                n_eq += 1; self.fnum[b["id"]] = n_eq

    def short_label(self, rid):
        b = self.byid.get(rid)
        if not b: return rid
        for k in ("text", "title", "caption"):
            if isinstance(b.get(k), (str, list)) and b[k]: return T.plain(b[k])[:40]
        return rid

    def glossary_entries(self, include_unused, sort_by):
        ents = [(t, self.term_defs.get(t.lower(), "")) for t in self.term_order]
        if include_unused:
            seen = {t.lower() for t in self.term_order}
            ents += [(k, v) for k, v in self.term_defs.items() if k not in seen]
        if sort_by != "order": ents.sort(key=lambda e: e[0].lower())
        return ents

    def index_entries(self):
        out = []
        for t in sorted(self.term_order, key=str.lower):
            seen, pl = set(), []
            for bid, ts in self.terms_by_block.items():
                pg = self.page_of.get(bid)
                if t in ts and pg and pg not in seen: seen.add(pg); pl.append((pg, bid))
            out.append((t, sorted(pl)))
        return out

    # ---- contents page (explicit page.contents / --contents, or auto for longer material)
    def _contents_setup(self):
        pc = (self.doc.get("page") or {}).get("contents", False)
        if self.opts.contents is not None: pc = self.opts.contents
        self.contents_cfg, self.toc_id, self.contents_own = None, None, False
        existing = next((b for b in walk_flat(self.flow) if b["type"] == "toc"), None)
        if existing: self.toc_id = existing["id"]
        if pc in (False, None, "off"): return
        cfg = {"mode": "always", "checklist": True, "depth": 2, "minPages": 3, "title": "Contents", "ownPage": True, "cols": None}
        if pc == "auto": cfg["mode"] = "auto"
        elif isinstance(pc, dict): cfg.update(pc)
        self.contents_cfg = cfg
        if not existing and cfg["mode"] == "always": self.insert_contents()

    def insert_contents(self):
        cfg = self.contents_cfg
        blk = {"type": "toc", "id": "_toc", "checklist": cfg["checklist"], "depth": cfg["depth"], "title": cfg["title"],
               "layout": {"span": "full", "priority": 1}}
        if cfg.get("cols"): blk["cols"] = cfg["cols"]
        self.flow.insert(0, blk); self.byid["_toc"] = blk; self.toc_id = "_toc"
        self.contents_own = bool(cfg.get("ownPage", True)); self.page_version += 1

    def needs_two_pass(self):
        return any(b["type"] in ("toc", "miniToc", "index") or any("@page(" in s for s in _strings(b)) for b in walk_flat(self.flow))

    # ---- item cache
    def ctx_for(self, density, scale):
        k = ("ctx", density, round(scale, 3))
        if k not in self.cache: self.cache[k] = Ctx(self, density, scale)
        return self.cache[k]

    def item(self, b, w, density, scale):
        k = (b["id"], round(w, 1), density, round(scale, 3), self.page_version)
        if k not in self.cache:
            ctx = self.ctx_for(density, scale)
            lb = (b.get("layout") or {}).get("box")
            framed = lb if lb is not None else (self.boxes and b["type"] not in NOBOX)
            if framed:
                bp = ctx.sp(0.5)
                inner = build_block(ctx, b, w - 2 * bp)
                if inner.h <= 0:
                    self.cache[k] = inner
                else:
                    h = inner.h + 2 * bp
                    def draw(pen, inner=inner, h=h, bp=bp, w=w):
                        pen.rect(0, 0, w, h, stroke="muted.mid", sw=self.theme.hair * 1.4, r=self.theme.radius * 0.5)
                        inner.draw(pen.sub(bp, bp))
                    self.cache[k] = Item(h, draw, w, bm=inner.bm)
            else:
                self.cache[k] = build_block(ctx, b, w)
        return self.cache[k]


def _strings(b, skip=("id", "type", "asset", "dataRef", "over", "ref", "url")):
    for k, v in b.items():
        if k in skip: continue
        yield from _walk_str(v)


def _walk_str(v):
    if isinstance(v, str): yield v
    elif isinstance(v, list):
        for x in v: yield from _walk_str(x)
    elif isinstance(v, dict):
        for k, x in v.items():
            if k not in ("children", "style", "layout", "when"): yield from _walk_str(x)


# ------------------------------------------------------------------ layout
class LState:
    def __init__(self, density="comfortable"):
        self.density, self.shrink, self.dropped, self.grow, self.gapmul = density, {}, set(), 1.0, 1.0
    def copy(self):
        s = LState(self.density); s.shrink = dict(self.shrink); s.dropped = set(self.dropped); s.grow = self.grow; s.gapmul = self.gapmul; return s


class Layout:
    def __init__(self):
        self.pages, self.placed, self.oversize, self.errors = [], {}, [], []
    @property
    def npages(self): return len(self.pages)

    def page_used(self, i): return max(self.pages[i]["y"]) if self.pages else 0

    def overflow_mm(self, target):
        return sum(self.page_used(i) for i in range(target, self.npages)) / MM + sum(1 for _ in self.oversize) * 0


def _span(lay, N, orig=None):
    """Column span, proportionally remapped when the column count is overridden (authored for `orig`, laid out in `N`)."""
    s = lay.get("span", 1)
    if s == "full" or lay.get("region") == "banner": return N
    s = int(s)
    if orig and orig != N: s = round(s * N / orig)
    return max(1, min(s, N))


def run_layout(prep, st):
    g = prep.geom; N, colw, gut, H = g["cols"], g["colw"], g["gutter"], g["bh"]
    gap = prep.theme.unit_pt * 0.9 * DENSITY[st.density]["space"] * st.gapmul
    blocks = [b for b in prep.flow if b["id"] not in st.dropped]
    units, i = [], 0
    while i < len(blocks):
        grp = [blocks[i]]
        while (grp[-1].get("layout") or {}).get("keep") == "with-next" and i + len(grp) < len(blocks): grp.append(blocks[i + len(grp)])
        i += len(grp); units.append(grp)
    tail = [u for u in units if u[0]["type"] in ("answerKey", "_sources") and (u[0].get("placement") or "last-page") == "last-page"]
    units = [u for u in units if u not in tail] + tail
    lay = Layout()
    new_page = lambda: lay.pages.append({"y": [0.0] * N, "pl": []})
    new_page(); force = False
    for u in units:
        first = u[0]; fl = dict(first.get("layout") or {})
        if "span" not in fl and first["type"] in WIDE_DEFAULT: fl["span"] = "full"
        if first["type"] == "answerKey" and prep.key_own: fl["break"] = "before"
        if first["id"] == prep.toc_id and prep.contents_own: fl["break"] = "after"
        if first["type"] == "pageBreak": force = True; continue
        def _eff(bb):
            l_ = dict(bb.get("layout") or {})
            if "span" not in l_ and bb["type"] in WIDE_DEFAULT: l_["span"] = "full"
            return l_
        span = max(_span(_eff(bb), N, g["orig_cols"]) for bb in u); w = span * colw + (span - 1) * gut
        items = [prep.item(b, w, st.density, st.shrink.get(b["id"], 1.0) * st.grow) for b in u]
        items = [(b, it) for b, it in zip(u, items) if it.h > 0]
        if not items: continue
        h = sum(it.h for _, it in items) + gap * (len(items) - 1)
        pg = lay.pages[-1]
        if (force or fl.get("break") == "before") and any(pg["y"]): new_page(); pg = lay.pages[-1]
        force = fl.get("break") == "after"
        why = None
        for attempt in range(2):
            cands = []
            for c in range(N - span + 1):
                if fl.get("region") == "side" and c + span != N: continue
                top = max(pg["y"][c:c + span])
                if top + h <= H + 0.5: cands.append((top, c))
            if cands: break
            if not any(pg["y"]): break
            new_page(); pg = lay.pages[-1]; why = "new page: no column span fit remaining space"
        if cands:
            top, c = min(cands)
            why = why or ("lowest feasible top among %d candidate column start(s)" % len(cands))
            over = False
        else:
            c = N - span if fl.get("region") == "side" else 0; top = 0.0; over = True; why = "oversize: taller than page body (%.1fmm > %.1fmm)" % (h / MM, H / MM)
            lay.oversize.append(first["id"])
            if (fl.get("fit") or "shrink") == "error": lay.errors.append(first["id"])
        y = top
        for b, it in items:
            p = {"id": b["id"], "blk": b, "item": it, "page": len(lay.pages) - 1, "col": c, "span": span, "x": c * (colw + gut), "y": y,
                 "w": w, "h": it.h, "scale": st.shrink.get(b["id"], 1.0), "grow": st.grow, "why": why, "oversize": over}
            pg["pl"].append(p); lay.placed[b["id"]] = p; y += it.h + gap
        end = min(H, top + h + gap) if not over else H
        for k in range(c, c + span): pg["y"][k] = end
    if lay.pages and not lay.pages[-1]["pl"] and len(lay.pages) > 1: lay.pages.pop()
    for pi, pg in enumerate(lay.pages):
        for p in pg["pl"]: prep.page_of[p["id"]] = pi + 1
    return lay


def layout_stable(prep, st):
    prep.page_version += 1
    lay = run_layout(prep, st)
    if prep.needs_two_pass():
        for _ in range(2):
            prev = dict(prep.page_of); prep.page_version += 1
            lay = run_layout(prep, st)
            if prev == prep.page_of: break
    return lay


# ------------------------------------------------------------------ fit
def fit_document(prep, target=None, strict=False):
    """Deterministic overflow resolution. Returns (Layout, report dict)."""
    d = prep.doc; fit = d.get("fit") or {}
    target = target or fit.get("targetPages")
    mode = fit.get("onOverflow", "shrink")
    enforce_target = target
    if mode == "continue" and not prep.opts.pages: enforce_target = None
    ladder = fit.get("densityLadder") or ["comfortable", "compact", "dense"]
    if prep.opts.density != "auto":
        start = prep.opts.density; ladder = [start]
    else:
        start = prep.theme.density if prep.theme.density in ladder else ladder[0]
    cc = prep.contents_cfg
    if cc and cc["mode"] == "auto" and prep.toc_id is None:
        trial = layout_stable(prep, LState(start))
        if trial.npages >= cc["minPages"] and len([h for h in prep.headings if h[0] <= cc["depth"]]) >= 3: prep.insert_contents()
    st = LState(start)
    lay = layout_stable(prep, st)
    rep = {"ok": True, "targetPages": target, "actualPages": lay.npages, "overflow": [], "applied": [], "blocks": [], "suggestions": [],
           "mode": mode, "startDensity": start}
    def bad(l): return bool(enforce_target and (l.npages > enforce_target or l.errors)) or bool(l.oversize and mode != "continue") or bool(l.errors)
    def ov(l): return l.overflow_mm(target) if target else sum(1 for _ in l.oversize) * 10.0
    if bad(lay) and mode in ("shrink", "drop") and (target or lay.oversize):
        tgt = target or 10 ** 6
        before = ov(lay)
        # 1. density ladder
        for dn in ladder[ladder.index(start) + 1:] if start in ladder else ladder:
            if not bad(lay): break
            st.density = dn; prev = lay; lay = layout_stable(prep, st)
            rep["applied"].append({"strategy": "density", "from": start if not rep["applied"] else rep["applied"][-1]["to"], "to": dn,
                                   "savedMm": round((ov(prev) - ov(lay)), 1)})
        # 2. shrink low-priority blocks
        floor = max(0.5, prep.min_font / (prep.theme.body_pt * DENSITY[st.density]["font"]))
        for prio in (5, 4, 3, 2):
            if not bad(lay): break
            cand = [b for b in prep.flow if (b.get("layout") or {}).get("priority", 3) == prio and b["id"] not in st.dropped and b["type"] != "pageBreak"]
            if prio == 3 and lay.oversize: cand += [prep.byid[i] for i in lay.oversize if prep.byid[i] not in cand]
            if not cand: continue
            sc = 1.0; prev = lay; touched = []
            while bad(lay) and sc > floor + 1e-6:
                sc = max(floor, sc * 0.94)
                for b in cand:
                    if (b.get("layout") or {}).get("fit") in ("clip", "continue", "error"): continue
                    st.shrink[b["id"]] = sc
                lay = layout_stable(prep, st)
            changed = [b["id"] for b in cand if st.shrink.get(b["id"], 1.0) < 1.0 and (b.get("layout") or {}).get("fit") not in ("clip", "continue", "error")]
            if changed:
                rep["applied"].append({"strategy": "shrink", "priority": prio, "blocks": changed, "scale": round(sc, 3), "savedMm": round(ov(prev) - ov(lay), 1)})
        # 3. drop priority-5 blocks (only when allowed)
        if mode == "drop" and bad(lay):
            cand = sorted([b for b in prep.flow if (b.get("layout") or {}).get("priority", 3) == 5], key=lambda b: -(lay.placed[b["id"]]["h"] if b["id"] in lay.placed else 0))
            for b in cand:
                if not bad(lay): break
                prev = lay; st.dropped.add(b["id"]); lay = layout_stable(prep, st)
                rep["applied"].append({"strategy": "drop", "blocks": [b["id"]], "savedMm": round(ov(prev) - ov(lay), 1)})
    if prep.fill and not bad(lay) and not any(a["strategy"] in ("shrink", "drop") for a in rep["applied"]):
        lay, st = _fill(prep, st, lay, target or lay.npages, rep, fit.get("maxScale", 1.8))
    final_bad = bad(lay)
    rep["ok"] = not final_bad
    rep["actualPages"] = lay.npages
    rep["columns"] = prep.geom["cols"]
    rep["contents"] = bool(prep.toc_id)
    if prep.columns_tried: rep["columnsTried"] = prep.columns_tried
    rep["used"] = round(sum(lay.page_used(i) for i in range(lay.npages)) / max(1, lay.npages * prep.geom["bh"]), 3)
    rep["density"] = st.density
    if target and lay.npages > target:
        rep["overflow"] = [{"page": i + 1, "region": "main", "excessMm": round(lay.page_used(i) / MM, 1)} for i in range(target, lay.npages)]
        if lay.pages: rep["overflow"][-1:] = rep["overflow"][-1:]
    for bid in lay.oversize:
        rep["overflow"].append({"page": lay.placed[bid]["page"] + 1, "region": "main", "block": bid,
                                "excessMm": round((lay.placed[bid]["h"] - prep.geom["bh"]) / MM, 1)})
    for bid, p in lay.placed.items():
        nat = prep.item(prep.byid[bid], p["w"], st.density, 1.0).h if (p["scale"] < 1.0 or p.get("grow", 1.0) != 1.0) else p["h"]
        if p["scale"] < 1.0 or bid in lay.oversize or True:
            rep["blocks"].append({"id": bid, "page": p["page"] + 1, "h": "%.1fmm" % (p["h"] / MM), "naturalH": "%.1fmm" % (nat / MM),
                                  "shrunk": p["scale"] < 1.0, **({"grown": round(p["grow"], 3)} if p.get("grow", 1.0) != 1.0 else {})})
    for bid in st.dropped: rep["blocks"].append({"id": bid, "dropped": True})
    if final_bad: rep["suggestions"] = suggest(prep, target, st)
    prep.state = st
    return lay, rep


def choose_columns(project, opts, target, cands):
    """Try each column count (layout + fit [+fill]); pick fits-first, fewest pages, largest type, fullest page."""
    import copy as _c
    table = []
    for n in cands:
        o = _c.copy(opts); o.columns = n
        try:
            p = Prep(project, o); lay, rep = fit_document(p, target)
        except SmgenError:
            continue
        table.append({"columns": n, "ok": rep["ok"], "pages": rep["actualPages"], "scale": (rep.get("fill") or {}).get("scale", 1.0), "used": rep["used"]})
    if not table: raise SmgenError("no column count produced a layout", EXIT["FIT"], "E_FIT")
    best = max(table, key=lambda r: (r["ok"], -r["pages"], r["scale"], r["used"]))
    return best["columns"], table


def _fill(prep, st, lay, tgt, rep, max_scale):
    """Stage 1: grow type+spacing globally (binary search) until content just fits `tgt` page(s). Blocks that would break a
    word at the grown size are individually capped (never below their natural size). Stage 2: stretch inter-block gaps."""
    H = prep.geom["bh"]
    def used(l): return sum(l.page_used(i) for i in range(l.npages)) / max(1, l.npages * H)
    def wbset(l, s): return {pid for pid, p in l.placed.items() if (pid, s.density, round(p["scale"] * s.grow, 3)) in prep.wb}
    base_wb = wbset(lay, st)
    def capped(s):
        """lay out with per-block caps so no *new* word breaks appear"""
        for _ in range(30):
            l = layout_stable(prep, s)
            bad_ids = wbset(l, s) - base_wb
            moved = False
            for i in bad_ids:
                cur = s.shrink.get(i, 1.0)
                if cur * s.grow > 1.0 + 1e-6:
                    s.shrink[i] = max(1.0 / s.grow, cur * 0.95); moved = True
            if not moved: return l
        return l
    def ok(l): return l.npages <= tgt and not l.oversize and not l.errors
    before = used(lay)
    lo, hi = 1.0, float(max_scale)
    for _ in range(12):
        mid = (lo + hi) / 2; t = st.copy(); t.grow = mid
        if ok(capped(t)): lo = mid
        else: hi = mid
    st.grow = lo
    best = capped(st)
    g_lo, g_hi = 1.0, 2.5
    for _ in range(12):
        mid = (g_lo + g_hi) / 2; t = st.copy(); t.gapmul = mid
        if ok(layout_stable(prep, t)): g_lo = mid
        else: g_hi = mid
    st.gapmul = g_lo
    best = layout_stable(prep, st)
    capped_ids = sorted(i for i, v in st.shrink.items() if v < 1.0)
    if lo > 1.001 or g_lo > 1.01:
        rep["applied"].append({"strategy": "grow", "scale": round(lo, 3), "gapScale": round(g_lo, 2), "cappedBlocks": capped_ids,
                               "fillBefore": round(before, 3), "fillAfter": round(used(best), 3)})
    rep["fill"] = {"scale": round(lo, 3), "gapScale": round(g_lo, 2), "used": round(used(best), 3)}
    return best, st


def suggest(prep, target, st0):
    """Trial single-patch candidates against the authored doc; rank by estimated mm saved."""
    base_doc = prep.project.doc
    def measure(doc):
        p2 = Prep(type(prep.project)(doc, prep.project.path, prep.project.files, prep.project.manifest, prep.project.base_dir), prep.opts)
        s = LState(st0.density)
        l = layout_stable(p2, s)
        return l.overflow_mm(target) if target else 0, l
    try: base, _ = measure(base_doc)
    except SmgenError: return []
    N = prep.geom["cols"]
    rem, cols_, spans = [], [], []
    nd = normalize(base_doc)
    for ptr, b, _ in walk_blocks(nd.get("blocks", [])):
        lay = b.get("layout") or {}
        t = b.get("type")
        if t in ("pageBreak",): continue
        if _span(lay, N, prep.geom["orig_cols"]) < N and t not in ("callout",):
            spans.append(({"op": "add", "path": ptr + "/layout/span" if "layout" in b else ptr + "/layout",
                           "value": "full" if "layout" in b else {"span": "full"}}, None))
        for key, step in (("cols", 1),):
            if t in ("glossary", "flashcards", "tileGrid") and True:
                cur = b.get(key) or {"glossary": 2, "flashcards": 2, "tileGrid": 6}[t]
                if cur < 6: cols_.append(({"op": "add", "path": ptr + "/" + key, "value": cur + 1}, None))
        if lay.get("priority", 3) >= 5: rem.append(({"op": "remove", "path": ptr}, "priority 5"))
        elif lay.get("priority", 3) == 4 and t not in CONTAINERS_: rem.append(({"op": "remove", "path": ptr}, "priority 4"))
    cands = rem + cols_ + spans
    out = []
    for patch, reason in cands[:30]:
        try:
            doc2 = apply_patch(nd, [patch]); o, _ = measure(doc2)
        except Exception: continue
        if base - o > 0.5:
            e = {"estSavingMm": round(base - o, 1), "patch": patch}
            if reason: e["reason"] = reason
            out.append(e)
    out.sort(key=lambda e: -e["estSavingMm"])
    return out[:6]


# ------------------------------------------------------------------ drawing
def _tpl(s, prep, page, pages):
    if not s: return ""
    def rep(m):
        k = m.group(1).strip()
        if k == "page": return str(page)
        if k == "pages": return str(pages)
        cur = prep.doc
        for part in k.split("."):
            cur = cur.get(part, "") if isinstance(cur, dict) else ""
        return T.plain(cur if not isinstance(cur, (list, dict)) else "")
    return re.sub(r"\{\{\s*([\w.]+)\s*\}\}", rep, s)


def finalize(prep, lay):
    """Strip internal links whose target block was not placed (dropped/pruned), then re-lay out (link markup doesn't change metrics)."""
    defined = {T.dest(i) for i in lay.placed}
    for p in lay.placed.values():
        if p["blk"]["type"] == "glossary":
            defined |= {T.tdest(t) for t, _ in prep.glossary_entries(p["blk"].get("includeUnused", False), "alpha")}
    dead = prep.links_wanted - defined
    if dead - prep.dead_links:
        prep.dead_links |= dead; prep.cache.clear(); prep.page_version += 1
        lay = layout_stable(prep, prep.state)
    return lay


def draw_pdf(prep, lay, dest, draft=False):
    lay = finalize(prep, lay)
    g, th = prep.geom, prep.theme
    c = rl_canvas.Canvas(dest, pagesize=(g["W"], g["H"]), invariant=1, pageCompression=1)
    meta = prep.doc.get("meta") or {}
    c.setTitle(T.plain(meta.get("title", ""))); c.setAuthor(meta.get("author", "")); c.setSubject(meta.get("subject", ""))
    c.setKeywords(", ".join(meta.get("tags", []))); c.setCreator("SMgen %s" % TOOL_VERSION)
    stats = {"ink": 0.0}
    ctx = prep.ctx_for(prep.state.density, 1.0)
    if prep.headings: c.showOutline()
    body_x = g["left"]; body_top = g["H"] - g["top"] - g["hh"]
    last_lvl = -1; npages = max(1, lay.npages)
    for pi, pg in enumerate(lay.pages):
        pen0 = Pen(c, 0, g["H"], th, stats)
        if th.hex("paper").lower() != "#ffffff": c.setFillColor(th.color("paper")); c.rect(0, 0, g["W"], g["H"], stroke=0, fill=1)
        if th.print.get("ruled"):
            yy = body_top
            while yy > g["bottom"]:
                c.setStrokeColor(th.color("rule")); c.setLineWidth(0.3); c.line(g["left"], yy, g["W"] - g["right"], yy); yy -= th.body_pt * 1.9
        for key, hdr in (("header", True), ("footer", False)):
            cfg = g[key]
            if not cfg: continue
            y = (g["H"] - g["top"] - th.body_pt * 1.2) if hdr else (g["bottom"] + th.body_pt * 0.4)
            c.setFont(ctx.f_body, th.body_pt * 0.82); c.setFillColor(th.color("muted"))
            for pos, fn in (("left", c.drawString), ("center", c.drawCentredString), ("right", c.drawRightString)):
                if cfg.get(pos):
                    x = {"left": g["left"], "center": g["left"] + g["bw"] / 2, "right": g["W"] - g["right"]}[pos]
                    fn(x, y, T.fallback(_tpl(cfg[pos], prep, pi + 1, npages)))
            ly = y - th.body_pt * 0.5 if hdr else y + th.body_pt * 1.1
            c.setStrokeColor(th.color("rule")); c.setLineWidth(th.hair); c.line(g["left"], ly, g["W"] - g["right"], ly)
        for p in sorted(pg["pl"], key=lambda p: (p["y"], p["x"])):
            px, py = body_x + p["x"], body_top - p["y"]
            pen = Pen(c, px, py, th, stats)
            if p["oversize"]:
                c.saveState(); cp = c.beginPath(); cp.rect(px, body_top - g["bh"], p["w"], g["bh"]); c.clipPath(cp, stroke=0, fill=0)
            pen.dest(T.dest(p["id"]))
            if p["item"].bm and p["scale"] is not None:
                lvl, title = p["item"].bm
                key = T.dest(p["id"])
                lv = min(max(lvl - 1, 0), last_lvl + 1); last_lvl = lv
                c.addOutlineEntry(T.fallback(title) or "section", key, level=lv, closed=False)
            p["item"].draw(pen)
            if p["oversize"]: c.restoreState()
        toc_p = lay.placed.get(prep.toc_id) if prep.toc_id else None
        if toc_p is not None and toc_p["page"] != pi and T.dest(prep.toc_id) not in prep.dead_links:
            cfgf = g.get("footer") or {}
            side = "right" if not cfgf.get("right") else ("left" if not cfgf.get("left") else None)
            if side:
                lab = T.fallback("↑ contents"); fs_ = th.body_pt * 0.82; tw = pdfmetrics.stringWidth(lab, ctx.f_body, fs_)
                x0 = g["W"] - g["right"] - tw if side == "right" else g["left"]; y0 = g["bottom"] + th.body_pt * 0.4
                c.setFont(ctx.f_body, fs_); c.setFillColor(th.color("accent")); c.drawString(x0, y0, lab)
                c.linkRect("", T.dest(prep.toc_id), (x0, y0 - 2, x0 + tw, y0 + fs_), relative=0, thickness=0)
        if draft:
            c.saveState(); c.setFillColor(th.color("danger")); c.setFillAlpha(0.12); c.setFont(ctx.f_bold, 90)
            c.translate(g["W"] / 2, g["H"] / 2); c.rotate(45); c.drawCentredString(0, 0, "DRAFT"); c.restoreState()
        c.showPage()
    c.save()
    area = g["W"] * g["H"] * max(1, lay.npages)
    stats["ink_fraction"] = stats["ink"] / area
    return stats


def render_bytes(prep, lay, draft=False):
    buf = io.BytesIO()
    stats = draw_pdf(prep, lay, buf, draft)
    return buf.getvalue(), stats


def fonts_report(prep):
    out = []
    for (name, mono), (rn, resolved, fb) in prep.fonts.reg.items():
        out.append({"requested": name, "resolved": resolved, "fallback": fb, "mono": mono})
    return out


# ------------------------------------------------------------------ preview (raster for vision critique)
def pdf_to_png(pdf_path, out_prefix, dpi=120):
    exe = shutil.which("pdftoppm")
    if exe:
        subprocess.run([exe, "-png", "-r", str(dpi), pdf_path, out_prefix], check=True, capture_output=True)
        import glob
        return sorted(glob.glob(out_prefix + "-*.png"))
    try:
        import fitz
        doc = fitz.open(pdf_path); files = []
        for i, pg in enumerate(doc):
            f = "%s-%d.png" % (out_prefix, i + 1); pg.get_pixmap(dpi=dpi).save(f); files.append(f)
        return files
    except ImportError:
        raise SmgenError("preview needs `pdftoppm` (poppler) or PyMuPDF installed", EXIT["BACKEND"], "E_BACKEND")


def contact_sheet(files, out, cols=None):
    from PIL import Image
    ims = [Image.open(f).convert("RGB") for f in files]
    cols = cols or min(len(ims), 4); rows = math.ceil(len(ims) / cols)
    w, h = ims[0].size; pad = 12
    sheet = Image.new("RGB", (cols * (w + pad) + pad, rows * (h + pad) + pad), (225, 225, 225))
    for i, im in enumerate(ims): sheet.paste(im, (pad + (i % cols) * (w + pad), pad + (i // cols) * (h + pad)))
    sheet.save(out); return out
