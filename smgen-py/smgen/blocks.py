"""smgen.blocks — Ctx (measurement/style context) and builders for core + study blocks. Each builder: (ctx, blk, w) -> Item."""
import math, re, random, textwrap
from reportlab.pdfbase import pdfmetrics
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER, TA_JUSTIFY
from .core import parse_len, MM, SmgenError
from .gfx import Item, Para, Pen, vstack, grid, table, resolve_cols
from .theme import DENSITY
from . import text as T

ALIGN = {"left": TA_LEFT, "right": TA_RIGHT, "center": TA_CENTER, "justify": TA_JUSTIFY}


class Ctx(T.TextEnv):
    def __init__(self, prep, density="comfortable", scale=1.0):
        self.prep, self.th, self.project = prep, prep.theme, prep.project
        self.fonts = prep.fonts
        self.dens, self.scale = DENSITY[density], scale
        self.density = density
        self.f_body = self.fonts.family(self.th.type["body"].get("family", "DejaVu Sans"))[0]
        self.f_mono = self.fonts.family((self.th.type.get("mono") or {}).get("family", "DejaVu Sans Mono"), mono=True)[0]
        self.f_bold = self.f_body[:-2] + "-b" if self.f_body.endswith("-r") else self.f_body
        self.minfont = prep.min_font
        self.labels, self.policy = prep.labels, prep.policy
        self.sources = prep.source_ids
        self.cloze_show = prep.policy in ("inline", "margin")
        self.numbered = False
        self.cur_blank = None
        self.bid = None
        self.in_block = 0

    # -- internal links (PDF /Dest); links to blocks that end up not placed are stripped by the engine
    def link(self, dest, markup):
        self.prep.links_wanted.add(dest)
        if dest in self.prep.dead_links: return markup
        return '<a href="#%s" color="%s">%s</a>' % (dest, self.th.hex("accent"), markup)

    def qlink(self, label, bid):
        return self.link(T.dest(bid), "<b>%s</b>" % T.esc(label)) if bid else "<b>%s</b>" % T.esc(label)

    def key_link(self, label):
        """question label -> answer key (only when a key block will be rendered)"""
        k = self.prep.key_id
        if k and self.policy in ("key", "rotate180"): return self.link(T.dest(k), "<b>%s</b>" % T.esc(label))
        return "<b>%s</b>" % T.esc(label)

    def ref_markup(self, rid):
        lab = "<i>%s</i>" % T.esc(self.prep.short_label(rid))
        return self.link(T.dest(rid), lab) if rid in self.prep.byid else lab

    def page_markup(self, rid):
        pg = str(self.prep.page_of.get(rid, "?"))
        return self.link(T.dest(rid), pg) if rid in self.prep.byid else pg

    def eq_markup(self, rid):
        n = self.prep.fnum.get(rid)
        return self.link(T.dest(rid), "(%s)" % n) if n else "(?)"

    def term_markup(self, t, th):
        self.term(t)
        base = '<font color="%s"><b>%s</b></font>' % (th.hex("accent"), t)
        return self.link(T.tdest(t), base) if self.prep.has_glossary else base

    # -- env hooks
    def ref(self, rid): return self.prep.short_label(rid)
    def page(self, rid): return self.prep.page_of.get(rid, "?")
    def term(self, t): self.prep.terms_seen.add(t)
    def blank_width(self): return self.cur_blank

    # -- metrics
    def size(self, spec=None, base=None):
        b = base or self.th.body_pt
        if spec is None: v = b
        elif isinstance(spec, (int, float)): v = b * self.th.scale ** spec
        elif re.fullmatch(r"[+-]\d+(\.\d+)?", str(spec)): v = b * self.th.scale ** float(spec)
        else: v = parse_len(spec, em=b, default=b)
        return max(self.minfont, v * self.dens["font"] * self.scale)

    @property
    def body(self): return self.size()
    def sp(self, n=1.0): return self.th.unit_pt * n * self.dens["space"] * (0.55 + 0.45 * self.scale)
    def asc(self, size, bold=False): return pdfmetrics.getAscent(self.f_bold if bold else self.f_body) * size / 1000.0

    def m(self, text): return T.to_markup(text, self.th, self, mono_font=self.f_mono)

    def para(self, text, w, size=None, bold=False, italic=False, color="ink", align="left", raw=False, leading=None,
             left=0, first=0, font=None):
        if color == "paper" and self.th.ink_saver: color = "ink"
        sz = size if (isinstance(size, float) and size > 0) else self.size(size)
        mk = text if raw else self.m(text)
        try:
            fn = self.f_bold if bold else (font or self.f_body)
            avail = max(w, 8)
            if any(pdfmetrics.stringWidth(wd, fn, sz) > avail + 0.5 for wd in re.sub(r"<[^>]+>|&\w+;", "", mk).split()):
                self.prep.wb.add((self.bid, self.density, round(self.scale, 3)))
        except Exception: pass
        if bold: mk = "<b>%s</b>" % mk
        if italic and not self.th.no_italics: mk = "<i>%s</i>" % mk
        al = ALIGN.get(align, TA_LEFT)
        if al == TA_JUSTIFY and self.th.no_justify: al = TA_LEFT
        st = ParagraphStyle("p", fontName=font or self.f_body, fontSize=sz, leading=sz * (leading or self.th.leading) * self.dens["lead"],
                            textColor=self.th.color(color), alignment=al, leftIndent=left, firstLineIndent=first, splitLongWords=1)
        return Para(mk, max(w, 8), st)

    def text(self, text, w, **kw):
        p = self.para(text, w, **kw)
        return Item(p.h, lambda pen: p.draw(pen, 0, 0), w)

    def answer_space(self, spec, default=0.0):
        """-> (height, line_gap) for '3 lines' | '20mm'"""
        lg = self.body * 1.9
        if spec is None: return default, lg
        m = re.match(r"^\s*(\d+)\s*lines?\s*$", str(spec))
        if m: return int(m.group(1)) * lg, lg
        return parse_len(spec, em=self.body, default=default), lg

    def space_item(self, spec, w, default=0.0):
        h, lg = self.answer_space(spec, default)
        if h <= 0: return None
        def draw(pen):
            y = lg
            while y <= h + 0.1:
                pen.line(0, y, w, y, "rule", self.th.hair); y += lg
        return Item(h, draw, w)

    @property
    def show_answers(self): return self.policy in ("inline", "margin")


def tone_c(ctx, tone): return ctx.th.tone(tone or "accent")


def boxed(ctx, w, inner, pad=None, fill=None, stroke="rule", sw=None, bar=None, bar_idx=0, dash=None, r=None):
    pad = ctx.sp(1.0) if pad is None else pad
    bw = ctx.sp(0.45) if bar else 0
    it = inner(w - 2 * pad - bw)
    h = it.h + 2 * pad
    def draw(pen):
        pen.rect(0, 0, w, h, fill=fill, stroke=stroke, sw=sw or ctx.th.box * 0.7, r=ctx.th.radius if r is None else r, dash=dash)
        if bar:
            if ctx.th.patterns: pen.hatch(0, 0, bw, h, bar_idx, color=bar)
            else: pen.rect(0, 0, bw, h, fill=bar)
        it.draw(pen.sub(pad + bw, pad))
    return Item(h, draw, w)


def label_item(ctx, w, s, color="muted", size=-1.0):
    return ctx.text(s, w, size=float(size), bold=True, color=color)


# ------------------------------------------------------------------ core prose
def heading_size(ctx, b, w, lvl):
    """Relative, dynamic heading size: theme ratios (em of body) x span boost, shrunk so no word breaks."""
    th = ctx.th
    ratios = (th.type.get("headings") or {})
    default = th.scale ** {1: 3, 2: 2, 3: 1, 4: 0}[lvl]
    if b.get("size"):
        sz = ctx.size(b["size"])
    else:
        sz = ctx.size(None) * float(ratios.get("h%d" % lvl, default))
    g = ctx.prep.geom
    ncols = max(1, round((w + g["gutter"]) / (g["colw"] + g["gutter"])))
    boost = float(th.type.get("headingSpanBoost", 0.10))
    if ncols > 1 and not b.get("size"): sz *= 1 + boost * (ncols - 1)
    txt = T.plain(b["text"]); words = txt.split() or [""]
    lo = max(ctx.minfont, sz * 0.62)
    while sz > lo and max(pdfmetrics.stringWidth(x, ctx.f_bold, sz) for x in words) > w - 1: sz *= 0.95
    return max(ctx.minfont, sz)


def b_heading(ctx, b, w):
    lvl = int(b.get("level", 2))
    sz = heading_size(ctx, b, w, lvl)
    txt = b["text"]
    num = ctx.prep.hnum.get(b["id"]) if b.get("number") else None
    if isinstance(b.get("number"), str): num = b["number"]
    mk = ctx.m(txt)
    if num: mk = "%s&nbsp;&nbsp;%s" % (num, mk)
    parts = []
    if b.get("eyebrow"): parts.append(ctx.text(str(b["eyebrow"]).upper(), w, size=ctx.body * 0.78, bold=True, color="muted"))
    p = ctx.para(mk, w, size=float(sz), bold=True, color="accent" if lvl <= 2 else "ink", raw=True, leading=1.12, font=ctx.f_bold)
    parts.append(Item(p.h, lambda pen: p.draw(pen, 0, 0), w))
    rule = b.get("rule", lvl <= 2)
    inner = vstack(parts, ctx.sp(0.15))
    h = inner.h + (ctx.sp(0.4) if rule else 0)
    def draw(pen):
        inner.draw(pen)
        if rule: pen.line(0, inner.h + ctx.sp(0.2), w, inner.h + ctx.sp(0.2), "accent" if lvl == 1 else "rule", ctx.th.hair * (3 if lvl == 1 else 2))
    return Item(h, draw, w, bm=(lvl, T.plain(txt)))


def b_paragraph(ctx, b, w):
    st = b.get("style") or {}
    ind = parse_len(b.get("indent"), em=ctx.body, default=0)
    return ctx.text(b["text"], w, size=b.get("size") or st.get("size"), leading=b.get("leading"),
                    align=b.get("align") or st.get("align") or "left", first=ind)


def b_quote(ctx, b, w):
    def inner(iw):
        parts = [ctx.text(b["text"], iw, italic=True, color="ink")]
        if b.get("attribution"): parts.append(ctx.text("— " + b["attribution"], iw, size=-1.0, color="muted", align="right"))
        return vstack(parts, ctx.sp(0.3))
    return boxed(ctx, w, inner, pad=ctx.sp(0.6), stroke=None, bar=tone_c(ctx, b.get("tone") or "muted"))


def b_code(ctx, b, w):
    sz = ctx.size(-1.0) * 0.95
    cw = pdfmetrics.stringWidth("0", ctx.f_mono, sz)
    pad = ctx.sp(0.7)
    gut = cw * 3 if b.get("lineNumbers") else 0
    maxc = max(8, int((w - 2 * pad - gut) / cw))
    lines = []
    for ln in b["text"].rstrip("\n").split("\n"):
        wrapped = textwrap.wrap(ln.replace("\t", "    "), maxc, drop_whitespace=False, replace_whitespace=False,
                                break_long_words=True) or [""]
        lines.append(wrapped)
    lead = sz * 1.25
    hl = set(b.get("highlightLines") or [])
    nlines = sum(len(x) for x in lines)
    h = nlines * lead + 2 * pad
    def draw(pen):
        pen.rect(0, 0, w, h, fill="muted.soft", stroke="rule", sw=ctx.th.hair, r=ctx.th.radius)
        y = pad
        for i, wl in enumerate(lines):
            for k, s in enumerate(wl):
                if (i + 1) in hl: pen.rect(pad / 2, y, w - pad, lead, fill="mark")
                if gut and k == 0: pen.text(pad + gut - cw, y + sz, str(i + 1), ctx.f_mono, sz, "muted", "r")
                pen.text(pad + gut, y + sz, s, ctx.f_mono, sz, "ink"); y += lead
    return Item(h, draw, w)


def b_formula(ctx, b, w):
    mk = T.tex_to_markup(b["math"], None, ctx)
    num = ctx.prep.fnum.get(b["id"])
    inner_w = w - (ctx.sp(2.5) if num else 0)
    p = ctx.para(mk, inner_w, size=ctx.size(1.0), align="center", raw=True)
    parts = [Item(p.h, lambda pen: p.draw(pen, 0, 0), inner_w)]
    if b.get("where"):
        parts.append(ctx.text("; ".join("<b>%s</b> = %s%s" % (T.esc(v["sym"]), ctx.m(v.get("meaning", "")),
                                                              " (%s)" % T.esc(v["unit"]) if v.get("unit") else "") for v in b["where"]),
                              inner_w, size=-1.0, color="muted", raw=True, align="center"))
    if b.get("uses"):
        parts.append(ctx.text("using " + ", ".join(ctx.eq_markup(i) for i in b["uses"]), inner_w, size=-1.0, color="muted", raw=True, align="center"))
    if b.get("note"): parts.append(ctx.text(b["note"], inner_w, size=-1.0, italic=True, color="muted", align="center"))
    inner = vstack(parts, ctx.sp(0.3))
    def draw(pen):
        inner.draw(pen)
        if num: pen.text(w, ctx.asc(ctx.body) + 2, "(%s)" % num, ctx.f_body, ctx.body, "accent", "r")
    return Item(inner.h, draw, w)


CALL = {"tip": ("TIP", "✓"), "warn": ("WARNING", "⚠"), "trap": ("TRAP", "✗"), "remember": ("REMEMBER", "★"),
        "exam": ("EXAM", "✎"), "definition": ("DEFINITION", "≡")}
DASH = {"tip": None, "warn": (3, 1.5), "trap": (1.2, 1.2), "remember": None, "exam": (5, 1.5), "definition": (0.8, 1.6)}


def b_callout(ctx, b, w):
    tone = b.get("tone", "remember")
    lab, glyph = CALL.get(tone, CALL["remember"])
    tc = tone_c(ctx, tone)
    title = b.get("title") or lab
    ic = b.get("icon")
    icon = {"star": "★", "check": "✓", "warn": "⚠", "pencil": "✎", "cross": "✗"}.get(ic, ic) if ic else glyph
    def inner(iw):
        parts = [ctx.text("%s %s" % (icon, T.esc(title)), iw, bold=True, color=tc, size=-0.5 if False else None, raw=True)]
        if b.get("text"): parts.append(ctx.text(b["text"], iw))
        return vstack(parts, ctx.sp(0.25))
    return boxed(ctx, w, inner, fill=tc + ".soft", stroke=tc + ".mid", bar=tc, bar_idx=list(CALL).index(tone) if tone in CALL else 0,
                 dash=DASH.get(tone) if ctx.th.patterns else None)


def b_caption(ctx, b, w): return ctx.text(b["text"], w, size=-1.0, italic=True, color="muted")
def b_footnote(ctx, b, w): return ctx.text(b["text"], w, size=-1.5, color="muted")


def b_divider(ctx, b, w):
    st = b.get("style") or {}
    d = [float(x) for x in st["dash"].split()] if st.get("dash") else None
    return Item(ctx.sp(0.6), lambda pen: pen.line(0, ctx.sp(0.3), w, ctx.sp(0.3), st.get("stroke", "rule"), ctx.th.hair * 1.5, d), w)


def b_spacer(ctx, b, w): return Item(parse_len(b.get("height", "4mm"), em=ctx.body, default=ctx.sp(1)), None, w)


# ------------------------------------------------------------------ lists
def _alpha(n): return chr(96 + (n - 1) % 26 + 1) if n < 27 else str(n)
def _roman(n):
    out = ""
    for v, s in [(10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i")]:
        while n >= v: out += s; n -= v
    return out
def _circ(n): return chr(0x2460 + n - 1) if 1 <= n <= 20 else str(n)
NUMFMT = {"decimal": lambda n: "%d." % n, "alpha": lambda n: _alpha(n) + ".", "roman": lambda n: _roman(n) + ".", "circled": _circ}


def list_rows(ctx, items, w, marker_fn, dense=False, depth=0, indent=None, mw=None):
    """-> list of (x, marker, Item). marker_fn(depth, index)->str"""
    ind = indent or ctx.sp(ctx.th.list_indent * 1.1)
    mw = mw or ctx.sp(ctx.th.list_indent if marker_fn.__name__ != "num" else ctx.th.list_indent * 1.35)
    rows = []
    for i, it in enumerate(items):
        txt = it.get("text", "") if isinstance(it, dict) else it
        x = depth * ind
        rows.append((x, marker_fn(depth, i), ctx.text(txt, w - x - mw), mw))
        if isinstance(it, dict) and it.get("children") and depth < 2:
            rows += list_rows(ctx, it["children"], w, marker_fn, dense, depth + 1, ind, mw)
    return rows


def rows_item(ctx, rows, w, gap, marker_color="accent"):
    ys, y = [], 0
    for x, mk, it, mw in rows:
        ys.append(y); y += it.h + gap
    h = max(0, y - gap)
    def draw(pen):
        for (x, mk, it, mw), yy in zip(rows, ys):
            if mk: pen.text(x, yy + ctx.asc(ctx.body), mk, ctx.f_bold, ctx.body, marker_color)
            it.draw(pen.sub(x + mw, yy))
    return Item(h, draw, w)


def b_bullets(ctx, b, w):
    mk = b.get("marker", "dot")
    glyph = {"dot": ["•", "–", "›"], "dash": ["–", "–", "–"], "check": ["✓"] * 3, "arrow": ["→", "›", "›"], "none": ["", "", ""],
             "icon": [b.get("icon", "★")] * 3}[mk]
    def bul(d, i): return glyph[min(d, 2)]
    rows = list_rows(ctx, b["items"], w, bul)
    return rows_item(ctx, rows, w, ctx.sp(ctx.th.list_gap * (0.5 if b.get("dense") else 1.0)))


def b_numbered(ctx, b, w):
    fmt = NUMFMT[(b.get("style") or {}).get("kind", "decimal")]
    start = b.get("start", 1)
    def num(d, i): return fmt(start + i) if d == 0 else "–"
    rows = list_rows(ctx, b["items"], w, num)
    return rows_item(ctx, rows, w, ctx.sp(ctx.th.list_gap * (0.5 if b.get("dense") else 1.0)))


def b_outline(ctx, b, w):
    g = ["▸", "–", "·"]
    def o(d, i): return g[min(d, 2)]
    return rows_item(ctx, list_rows(ctx, b["items"], w, o), w, ctx.sp(ctx.th.list_gap * 0.8))


def b_checklist(ctx, b, w):
    sz = ctx.body * 0.8
    rows = []
    for it in b["items"]:
        txt, chk = (it.get("text", ""), it.get("checked", False)) if isinstance(it, dict) else (it, b.get("checked", False))
        rows.append((txt, chk))
    parts = []
    for txt, chk in rows:
        t = ctx.text(txt, w - sz * 1.9)
        sp = ctx.space_item(b.get("answerSpace"), w - sz * 1.9)
        inner = vstack([t, sp], ctx.sp(0.2))
        def draw(pen, t=t, chk=chk, inner=inner):
            pen.rect(0, ctx.asc(ctx.body) - sz * 0.85, sz, sz, stroke="ink", sw=ctx.th.hair * 2, r=0.6)
            if chk:
                y0 = ctx.asc(ctx.body) - sz * 0.85
                pen.line(sz * .2, y0 + sz * .5, sz * .42, y0 + sz * .78, "ok", 1.0); pen.line(sz * .42, y0 + sz * .78, sz * .85, y0 + sz * .15, "ok", 1.0)
            inner.draw(pen.sub(sz * 1.9, 0))
        parts.append(Item(inner.h, draw, w))
    return vstack(parts, ctx.sp(ctx.th.list_gap * 0.9))


def b_steps(ctx, b, w):
    items = b["items"]; n = len(items); r = ctx.body * 0.75
    def parts(it):
        if isinstance(it, dict): return it.get("title"), it.get("text")
        return None, it
    if b.get("orient", "v") == "h":
        cw = (w - ctx.sp(0.6) * (n - 1)) / n
        cells = []
        for i, it in enumerate(items):
            t, x = parts(it)
            body = vstack([ctx.text(t, cw, bold=True) if t else None, ctx.text(x, cw, size=-0.5) if x else None], ctx.sp(0.2))
            cells.append(body)
        hh = max(c.h for c in cells) + r * 2 + ctx.sp(0.5)
        def draw(pen):
            for i, c in enumerate(cells):
                x0 = i * (cw + ctx.sp(0.6))
                pen.ellipse(x0 + r, r, r, r, fill="accent")
                pen.text(x0 + r, r + ctx.body * .33, str(i + 1), ctx.f_bold, ctx.body * .9, "paper", "c")
                if b.get("arrows", True) and i < n - 1: pen.arrow(x0 + 2 * r + 2, r, x0 + cw + ctx.sp(0.6) - 1, r, "muted", 0.7, 3)
                c.draw(pen.sub(x0, 2 * r + ctx.sp(0.5)))
        return Item(hh, draw, w)
    rows = []
    for i, it in enumerate(items):
        t, x = parts(it)
        body = vstack([ctx.text(t, w - 2 * r - ctx.sp(0.6), bold=True) if t else None, ctx.text(x, w - 2 * r - ctx.sp(0.6)) if x else None], ctx.sp(0.1))
        rows.append(body)
    gap = ctx.sp(0.6); ys, y = [], 0
    for rr in rows: ys.append(y); y += max(rr.h, 2 * r) + gap
    def draw(pen):
        for i, (rr, yy) in enumerate(zip(rows, ys)):
            pen.ellipse(r, yy + r, r, r, fill="accent")
            pen.text(r, yy + r + ctx.body * .33, str(i + 1), ctx.f_bold, ctx.body * .9, "paper", "c")
            if b.get("arrows", True) and i < len(rows) - 1:
                pen.line(r, yy + 2 * r, r, ys[i + 1], "accent.mid", 1.0)
            rr.draw(pen.sub(2 * r + ctx.sp(0.6), yy))
    return Item(max(0, y - gap), draw, w)


def b_terms(ctx, b, w):
    lay = (b.get("layout") or {}).get("mode", "stacked")
    def extra(it):
        s = ""
        if it.get("unit"): s += " <font color=\"%s\">[%s]</font>" % (ctx.th.hex("muted"), T.esc(it["unit"]))
        if it.get("example"): s += "<br/><font color=\"%s\"><i>e.g. %s</i></font>" % (ctx.th.hex("muted"), ctx.m(it["example"]))
        return s
    if lay == "two-col":
        rows = [[ctx.m(it["term"]), ctx.m(it["def"]) + extra(it)] for it in b["items"]]
        return table(ctx, w, rows, ["32%", "68%"], header=False, bold_first=True, size=None)
    parts = []
    for it in b["items"]:
        if lay == "inline":
            mk = "<b>%s</b> — %s%s" % (ctx.m(it["term"]), ctx.m(it["def"]), extra(it))
            parts.append(ctx.text(mk, w, raw=True))
        else:
            parts.append(vstack([ctx.text(it["term"], w, bold=True, color="accent"),
                                 ctx.text(ctx.m(it["def"]) + extra(it), w - ctx.sp(1), raw=True)] , ctx.sp(0.05)))
            p0 = parts[-1]; inner = p0
            parts[-1] = Item(inner.h, (lambda pen, inner=inner: inner.draw(pen)), w)
    return vstack(parts, ctx.sp(ctx.th.list_gap))


def b_kv(ctx, b, w):
    cols = b.get("cols", 1); items = b["items"]
    rows = []
    for i in range(0, len(items), cols):
        r = []
        for it in items[i:i + cols]: r += ["<font color=\"%s\"><b>%s</b></font>" % (ctx.th.hex("muted"), ctx.m(it["k"])), ctx.m(it["v"])]
        rows.append(r)
    return table(ctx, w, rows, None, header=False, zebra=True)


# ------------------------------------------------------------------ study presets
def b_objectives_inner(ctx, b, w):
    parts = [label_item(ctx, w, "OBJECTIVES", "accent")]
    for it in b["items"]:
        txt = it if isinstance(it, str) else it["text"]
        bloom = it.get("bloom") if isinstance(it, dict) else None
        mk = ctx.m(txt) + (" <font color=\"%s\"><b>[%s]</b></font>" % (ctx.th.hex("muted"), T.esc(bloom)) if bloom else "")
        parts.append(ctx.text("☐&nbsp;&nbsp;" + mk, w, raw=True))
    return vstack(parts, ctx.sp(ctx.th.list_gap * 0.8))


b_objectives = lambda ctx, b, w: boxed(ctx, w, lambda iw: b_objectives_inner(ctx, b, iw), fill="accent.soft", stroke="accent.mid")


def b_summaryBox(ctx, b, w):
    def inner(iw):
        parts = [label_item(ctx, iw, (b.get("title") or "MUST KNOW").upper(), "accent")]
        if b.get("text"): parts.append(ctx.text(b["text"], iw))
        items = (b.get("items") or [])[: b.get("maxItems") or 99]
        if items: parts.append(rows_item(ctx, list_rows(ctx, items, iw, lambda d, i: "▸"), iw, ctx.sp(ctx.th.list_gap * 0.8)))
        return vstack(parts, ctx.sp(0.5))
    return boxed(ctx, w, inner, fill="paper", stroke="accent", sw=ctx.th.box * 1.4)


def b_flashcards(ctx, b, w):
    cards = b["cards"]
    reveal = b.get("reveal") or ("both" if ctx.show_answers else "front")
    cols = b.get("cols") or max(1, min(4, int(w / (32 * MM))))
    gap = ctx.sp(0.5); cw = (w - gap * (cols - 1)) / cols
    its = []
    for i, c in enumerate(cards):
        lab = ctx.labels.get((b["id"], i), "F%d" % (i + 1))
        def inner(iw, c=c, lab=lab):
            parts = [ctx.text("<font color=\"%s\">%s</font>  %s" % (ctx.th.hex("muted"), lab, ctx.m(c["front"])), iw, bold=True, raw=True)]
            if c.get("hint"): parts.append(ctx.text(c["hint"], iw, size=-1.0, italic=True, color="muted"))
            if reveal in ("both", "split"): parts.append(ctx.text(c["back"], iw, color="accent"))
            return vstack(parts, ctx.sp(0.35))
        it = boxed(ctx, cw, inner, dash=(2, 2) if reveal == "split" else None)
        its.append(it)
    # equalise heights per row
    rows = [its[i:i + cols] for i in range(0, len(its), cols)]
    rh = [max(x.h for x in r) for r in rows]
    h = sum(rh) + gap * (len(rows) - 1)
    def draw(pen):
        y = 0
        for r, hh in zip(rows, rh):
            for j, it in enumerate(r):
                it.draw(pen.sub(j * (cw + gap), y))
            y += hh + gap
    return Item(h, draw, w)


def b_qa(ctx, b, w):
    parts = []
    for i, it in enumerate(b["items"]):
        lab = ctx.labels.get((b["id"], i), "Q%d" % (i + 1))
        mk = "%s  %s" % (ctx.key_link(lab), ctx.m(it["q"]))
        if it.get("marks"): mk += " <font color=\"%s\">[%d]</font>" % (ctx.th.hex("muted"), it["marks"])
        seg = [ctx.text(mk, w, raw=True)]
        if it.get("a") is not None and ctx.show_answers:
            small = ctx.policy == "margin"
            seg.append(ctx.text("<b>A:</b> " + ctx.m(it["a"]), w - ctx.sp(1), raw=True, color="accent" if not small else "muted",
                                size=-0.5 if small else None))
            seg[-1] = _indent(seg[-1], ctx.sp(1))
        elif ctx.policy == "hidden" or b.get("answerSpace"):
            sp = ctx.space_item(b.get("answerSpace"), w, ctx.answer_space("2 lines")[0] if ctx.policy == "hidden" else 0)
            if sp: seg.append(sp)
        parts.append(vstack(seg, ctx.sp(0.3)))
    return vstack(parts, ctx.sp(ctx.th.list_gap * 1.3))


def _indent(it, dx): return Item(it.h, lambda pen: it.draw(pen.sub(dx, 0)), it.w)


def b_cloze(ctx, b, w):
    ctx.cur_blank = None
    if b.get("blankWidth"): ctx.cur_blank = max(4, parse_len(b["blankWidth"], em=ctx.body, default=40) / (ctx.body * 0.5))
    ctx.numbered = bool(b.get("numbered"))
    body = ctx.text(b["text"], w)
    ctx.cur_blank = None; ctx.numbered = False
    parts = [body]
    if b.get("wordBank") and not ctx.show_answers:
        ans = re.findall(r"\{\{c\d+::(.+?)\}\}", T.inline_to_md(b["text"]) if isinstance(b["text"], list) else b["text"])
        random.Random(ctx.prep.seed).shuffle(ans)
        parts.append(boxed(ctx, w, lambda iw: ctx.text("<b>Word bank:</b>  " + "  ·  ".join(T.esc(T.plain(a)) for a in ans), iw, size=-0.5, raw=True),
                           fill="muted.soft", stroke=None, pad=ctx.sp(0.5)))
    sp = ctx.space_item(b.get("answerSpace"), w)
    if sp: parts.append(sp)
    return vstack(parts, ctx.sp(0.4))


def b_practice(ctx, b, w):
    parts = []
    for i, pr in enumerate(b["problems"]):
        lab = ctx.labels.get((b["id"], i), "P%d" % (i + 1))
        mk = "%s  %s" % (ctx.key_link(lab), ctx.m(pr["stem"])) + (" <font color=\"%s\">[%d]</font>" % (ctx.th.hex("muted"), pr["marks"]) if pr.get("marks") else "")
        seg = [ctx.text(mk, w, raw=True)]
        for j, pt in enumerate(pr.get("parts", [])):
            l2 = pt.get("label") or chr(97 + j)
            m2 = "(%s) %s" % (l2, ctx.m(pt["text"])) + (" <font color=\"%s\">[%d]</font>" % (ctx.th.hex("muted"), pt["marks"]) if pt.get("marks") else "")
            seg.append(_indent(ctx.text(m2, w - ctx.sp(1.5), raw=True), ctx.sp(1.5)))
            if pt.get("solution") is not None and (ctx.show_answers or b.get("showSolution")):
                seg.append(_indent(ctx.text("<b>Sol:</b> " + ctx.m(pt["solution"]), w - ctx.sp(3), raw=True, color="accent", size=-0.5), ctx.sp(3)))
        if pr.get("solution") is not None and (ctx.show_answers or b.get("showSolution")):
            seg.append(_indent(ctx.text("<b>Solution:</b> " + ctx.m(pr["solution"]), w - ctx.sp(1.5), raw=True, color="accent"), ctx.sp(1.5)))
            if pr.get("rubric"): seg.append(_indent(ctx.text("Rubric: " + ctx.m(pr["rubric"]), w - ctx.sp(1.5), raw=True, color="muted", size=-1.0), ctx.sp(1.5)))
        elif ctx.policy == "hidden":
            n = max(1, pr.get("marks") or 2)
            sp = ctx.space_item("%d lines" % n, w)
            if sp: seg.append(sp)
        parts.append(vstack(seg, ctx.sp(0.35)))
    return vstack(parts, ctx.sp(ctx.th.list_gap * 1.4))


def b_workedExample(ctx, b, w):
    def inner(iw):
        parts = [label_item(ctx, iw, (b.get("title") or "WORKED EXAMPLE").upper(), "accent")]
        if b.get("given"): parts.append(ctx.text("<b>Given:</b> " + ctx.m(b["given"]), iw, raw=True))
        if b.get("find"): parts.append(ctx.text("<b>Find:</b> " + ctx.m(b["find"]), iw, raw=True))
        rows = [["#", "Do", "Why"]]
        for i, s in enumerate(b["steps"]):
            do = ctx.m(s["do"]) + ("<br/>" + T.tex_to_markup(s["math"], None, ctx) if s.get("math") else "")
            rows.append([str(i + 1), do, "<i>%s</i>" % ctx.m(s.get("why", ""))])
        parts.append(table(ctx, iw, rows, ["7mm", "50%", "auto"], size=-0.5, header_fill="paper"))
        if b.get("check"): parts.append(ctx.text("<b>Check:</b> " + ctx.m(b["check"]), iw, raw=True, color="ok"))
        return vstack(parts, ctx.sp(0.35))
    return boxed(ctx, w, inner, fill="paper", stroke="accent.mid")


def _glyph_cell(ctx, v, mode):
    if mode != "text":
        if v == "check": return '<font color="%s"><b>✓</b></font>' % ctx.th.hex("ok")
        if v == "cross": return '<font color="%s"><b>✗</b></font>' % ctx.th.hex("danger")
    return ctx.m(v)


def b_comparison(ctx, b, w):
    cols, mode = b["cols"], b.get("marks", "check")
    hl = b.get("highlight")
    if isinstance(hl, str): hl = cols.index(hl) + 1 if hl in cols else None
    elif isinstance(hl, int): hl += 1
    rows = [[""] + [ctx.m(c) for c in cols]]
    fills = {}
    for r in b["rows"]:
        vals = list(r["values"]) + [""] * (len(cols) - len(r["values"]))
        rows.append([ctx.m(r["feature"])] + [_glyph_cell(ctx, v, mode) for v in vals[:len(cols)]])
    if b.get("verdict"):
        rows.append(["<b>Verdict</b>"] + ["<b>%s</b>" % ctx.m(v) for v in b["verdict"]]); fills[len(rows) - 1] = "accent.soft"
    return table(ctx, w, rows, ["30%"] + [None] * len(cols), aligns=["left"] + ["center"] * len(cols), hl_col=hl, bold_first=True,
                 rowfills=fills, weights=[10] + [8] * len(cols))


def b_cheatTable(ctx, b, w):
    cols = b["columns"]
    rows = [[ctx.m(c.get("label", c["key"])) for c in cols]]
    if b.get("units"):
        u = b["units"]
        rows.append(["<font color=\"%s\"><i>%s</i></font>" % (ctx.th.hex("muted"), T.esc(str(u.get(c["key"], "") if isinstance(u, dict) else (u[i] if i < len(u) else "")))) for i, c in enumerate(cols)])
    for r in b["rows"]:
        vals = [r.get(c["key"], "") for c in cols] if isinstance(r, dict) else list(r) + [""] * (len(cols) - len(r))
        rows.append([ctx.m(str(v)) if not (cols[i].get("role") == "key") else "<b>%s</b>" % ctx.m(str(v)) for i, v in enumerate(vals[:len(cols)])])
    return table(ctx, w, rows, [c.get("width") for c in cols], aligns=[c.get("align", "left") for c in cols], zebra=b.get("zebra", True), size=-0.5)


def b_formulaCard(ctx, b, w):
    def inner(iw):
        parts = []
        if b.get("title"): parts.append(label_item(ctx, iw, b["title"].upper(), "accent"))
        num = ctx.prep.fnum.get(b["id"])
        p = ctx.para(T.tex_to_markup(b["math"], None, ctx), iw - (ctx.sp(2.5) if num else 0), size=ctx.size(1.0), align="center", raw=True)
        def draw_m(pen, p=p, num=num):
            p.draw(pen, 0, 0)
            if num: pen.text(iw, ctx.asc(ctx.body) + 2, "(%s)" % num, ctx.f_body, ctx.body, "accent", "r")
        parts.append(Item(p.h, draw_m, iw))
        if b.get("vars"):
            rows = [["<b>%s</b>" % T.esc(v["sym"]), ctx.m(v.get("meaning", "")), T.esc(v.get("unit", ""))] for v in b["vars"]]
            parts.append(table(ctx, iw, rows, ["14%", "auto", "22%"], header=False, size=-0.5, zebra=True))
        if b.get("useWhen"): parts.append(ctx.text("<b>Use when:</b> " + ctx.m(b["useWhen"]), iw, raw=True, size=-0.5))
        if b.get("pitfall"): parts.append(ctx.text("<b>⚠ Pitfall:</b> " + ctx.m(b["pitfall"]), iw, raw=True, size=-0.5, color="danger"))
        if b.get("example"): parts.append(ctx.text("<i>e.g. %s</i>" % ctx.m(b["example"]), iw, raw=True, size=-0.5, color="muted"))
        return vstack(parts, ctx.sp(0.35))
    return boxed(ctx, w, inner, fill="paper", stroke="accent.mid")


def b_mnemonic(ctx, b, w):
    L = b["letters"]; n = len(L)
    cols = max(1, min(n, int(w / (20 * MM)))); gap = ctx.sp(0.4); cw = (w - gap * (cols - 1)) / cols
    cells = []
    for l in L:
        big = ctx.size(2.0)
        ex = ctx.text(l.get("expands", ""), cw - 2, size=-0.5, align="center")
        h = big * 1.15 + ex.h + ctx.sp(0.5)
        def draw(pen, l=l, ex=ex, big=big, h=h):
            pen.rect(0, 0, cw, h, fill="accent.soft", stroke="accent.mid", sw=ctx.th.hair, r=ctx.th.radius)
            pen.text(cw / 2, big * 0.95 + ctx.sp(0.2), T.fallback(l["char"]), ctx.f_bold, big, "accent", "c")
            ex.draw(pen.sub(1, big * 1.15 + ctx.sp(0.3)))
        cells.append(Item(h, draw, cw))
    parts = []
    if b.get("title"): parts.append(label_item(ctx, w, b["title"].upper(), "accent"))
    parts.append(grid(cells, [cw] * cols, gap, gap))
    if b.get("phrase"): parts.append(ctx.text(b["phrase"], w, italic=True, align="center"))
    return vstack(parts, ctx.sp(0.4))


def b_tileGrid(ctx, b, w):
    cols = b.get("cols", 6); asp = b.get("aspect", 1.0); gap = ctx.sp(0.25)
    cw = (w - gap * (cols - 1)) / cols; ch = cw / asp
    tiles = b["tiles"]
    def mk(t):
        tc = tone_c(ctx, t.get("tone", "accent"))
        def draw(pen):
            pen.rect(0, 0, cw, ch, fill=tc + ".soft", stroke=tc, sw=ctx.th.hair * 2, r=ctx.th.radius * .6)
            if t.get("number") is not None: pen.text(2, ctx.body * .75 + 1, str(t["number"]), ctx.f_body, ctx.body * .7, "muted")
            sz = min(ctx.size(1.0), cw * 0.42)
            pen.text(cw / 2, ch * 0.5 + sz * 0.25, T.fallback(t["symbol"]), ctx.f_bold, sz, "ink", "c")
            if t.get("label"): pen.text(cw / 2, ch - ctx.body * (1.25 if t.get("sub") else .5), T.fallback(t["label"]), ctx.f_body, min(ctx.body * .75, cw / max(4, len(t["label"])) * 1.5), "ink", "c")
            if t.get("sub"): pen.text(cw / 2, ch - ctx.body * .3, T.fallback(t["sub"]), ctx.f_body, ctx.body * .6, "muted", "c")
        return Item(ch, draw, cw)
    return grid([mk(t) for t in tiles], [cw] * cols, gap, gap)


def b_ladder(ctx, b, w):
    R = list(b["rungs"]); n = len(R)
    up = b.get("direction", "up") == "up"
    order = list(reversed(R)) if up else R
    from reportlab.pdfbase import pdfmetrics
    nat = max(pdfmetrics.stringWidth(T.plain(r["label"]), ctx.f_bold, ctx.body) for r in R) + ctx.sp(1.4)
    lw = min(w * 0.5, max(w * 0.28, nat)); gap = ctx.sp(0.25); its = []
    for k, r in enumerate(order):
        depth = (n - 1 - k) if up else k           # 0 = top-most visual rung ⇒ shade by position
        frac = (k / max(1, n - 1)) if up else (k / max(1, n - 1))
        txt = ctx.text(r.get("text", ""), w - lw - ctx.sp(1.2), size=-0.5)
        lab = ctx.text(r["label"], lw - ctx.sp(1), bold=True, color="paper" if frac > .4 else "ink")
        h = max(txt.h, lab.h) + ctx.sp(0.9)
        def draw(pen, txt=txt, lab=lab, h=h, frac=frac, k=k):
            tok = "accent" if frac > .66 else ("accent.mid" if frac > .33 else "accent.soft")
            if ctx.th.patterns and frac <= .66: pen.hatch(0, 0, lw, h, k, color="ink")
            else: pen.rect(0, 0, lw, h, fill=tok)
            pen.rect(lw, 0, w - lw, h, stroke="rule", sw=ctx.th.hair)
            lab.draw(pen.sub(ctx.sp(0.5), (h - lab.h) / 2)); txt.draw(pen.sub(lw + ctx.sp(0.6), (h - txt.h) / 2))
        its.append(Item(h, draw, w))
    return vstack(its, gap)


def b_proscons(ctx, b, w):
    gap = ctx.sp(0.9); cw = (w - gap) / 2; pad = ctx.sp(1.0); bw = ctx.sp(0.45)
    def col(label, items, tone, glyph):
        iw = cw - 2 * pad - bw
        parts = [ctx.text("%s %s" % (glyph, T.esc(label)), iw, bold=True, color=tone, raw=True)]
        if items: parts.append(rows_item(ctx, list_rows(ctx, items, iw, lambda d, i, g=glyph: g), iw, ctx.sp(ctx.th.list_gap)))
        return vstack(parts, ctx.sp(0.5))
    L = col(b.get("prosLabel") or "Pros", b.get("pros") or [], "ok", "✓"); R = col(b.get("consLabel") or "Cons", b.get("cons") or [], "danger", "✗")
    h = max(L.h, R.h) + 2 * pad
    ver = ctx.text("<b>Verdict:</b> " + ctx.m(b["verdict"]), w, raw=True) if b.get("verdict") else None
    title = ctx.text(b["title"], w, bold=True, color="accent") if b.get("title") else None
    def draw(pen):
        for k, (it, tone) in enumerate(((L, "ok"), (R, "danger"))):
            x = k * (cw + gap)
            pen.rect(x, 0, cw, h, fill=tone + ".soft", stroke=tone + ".mid", sw=ctx.th.box * 0.7, r=ctx.th.radius)
            if ctx.th.patterns: pen.hatch(x, 0, bw, h, 1 + k * 2, color=tone)
            else: pen.rect(x, 0, bw, h, fill=tone)
            it.draw(pen.sub(x + pad + bw, pad))
    return vstack([title, Item(h, draw, w), ver], ctx.sp(0.5))


def b_matching(ctx, b, w):
    from .expand import matching_order
    pairs = b["pairs"]; n = len(pairs); order = matching_order(b, ctx.prep.seed)
    lab = ctx.labels.get((b["id"], "matching"), "M")
    lw = w * 0.42; rw = w * 0.42; mw = w - lw - rw; pad = ctx.sp(0.5)
    rows = []
    for i in range(n):
        j = order[i]
        lt = ctx.text("<b>%d.</b>  %s" % (i + 1, ctx.m(pairs[i]["left"])), lw - 2 * pad, raw=True)
        rt = ctx.text("<b>%s)</b>  %s" % (chr(97 + i), ctx.m(pairs[j]["right"])), rw - 2 * pad, raw=True)
        ans = chr(97 + order.index(i))
        rows.append((lt, rt, ans, max(lt.h, rt.h) + 2 * pad))
    title = ctx.text("%s  %s" % (T.esc(lab), T.esc(b.get("title") or "Match each item on the left with its partner")), w, bold=True, color="accent", size=-0.5, raw=True)
    gap = ctx.sp(ctx.th.list_gap * 0.8); show = ctx.show_answers
    H = sum(r[3] for r in rows) + gap * (n - 1)
    def draw(pen):
        y = 0
        for lt, rt, ans, h in rows:
            pen.rect(0, y, lw, h, stroke="rule", sw=ctx.th.hair * 1.5, r=ctx.th.radius * .6); pen.rect(w - rw, y, rw, h, stroke="rule", sw=ctx.th.hair * 1.5, r=ctx.th.radius * .6)
            lt.draw(pen.sub(pad, y + pad)); rt.draw(pen.sub(w - rw + pad, y + pad))
            if show: pen.text(lw + mw / 2, y + h / 2 + ctx.body * .35, ans, ctx.f_bold, ctx.body * 1.1, "accent", "c")
            else:
                pen.line(lw + mw * 0.2, y + h / 2 + ctx.body * .4, lw + mw * 0.8, y + h / 2 + ctx.body * .4, "muted", ctx.th.hair * 2)
            y += h + gap
    return vstack([title, Item(H, draw, w)], ctx.sp(0.5))


def b_tracker(ctx, b, w):
    passes = b["passes"]
    rows = [["Topic"] + [T.esc(p) for p in passes]]
    for r in b["rows"]: rows.append([ctx.m(r)] + ["<font color=\"%s\" size=\"6\">__/__</font>" % ctx.th.hex("muted") if b.get("dateCells") else " " for _ in passes])
    return table(ctx, w, rows, ["auto"] + ["14%"] * len(passes), aligns=["left"] + ["center"] * len(passes), pad=ctx.sp(0.8))


def b_selfCheck(ctx, b, w):
    n = b.get("scale", 3); r = ctx.body * 0.4
    parts = []
    gw = n * (2 * r + 3) + 3
    for it in b["items"]:
        t = ctx.text(it, w - gw)
        h = max(t.h, 2 * r + 2)
        def draw(pen, t=t, h=h):
            t.draw(pen.sub(0, 0))
            for k in range(n): pen.ellipse(w - gw + 3 + r + k * (2 * r + 3), h / 2, r, r, stroke="muted", sw=ctx.th.hair * 2)
        parts.append(Item(h, draw, w))
    if b.get("legend", True):
        parts.append(ctx.text("1 = unsure … %d = confident" % n, w, size=-1.5, color="muted", align="right"))
    return vstack(parts, ctx.sp(0.35))


def b_answerKey(ctx, b, w):
    ents = ctx.prep.answer_entries
    if b.get("from") not in (None, "auto"): ents = [e for e in ents if e["block"] in b["from"]]
    if not ents or ctx.policy == "hidden": return Item(0)
    pad = ctx.sp(1.0)
    fns = [(lambda cw, e=e: ctx.text("%s  %s" % (ctx.qlink(e["label"], e["block"]), ctx.m(e["text"])), cw, size=-0.5, raw=True)) for e in ents]
    inner = _entries_columns(ctx, w - 2 * pad, fns, b.get("cols") or 3)
    title = ctx.text("ANSWER KEY  <font size=\"%.1f\" color=\"%s\">(click a label to jump back to its question)</font>" % (ctx.body * 0.7, ctx.th.hex("muted")), w - 2 * pad, bold=True, color="accent", size=-1.0, raw=True)
    h = pad + title.h + ctx.sp(0.5) + inner.h + pad
    rot = b.get("rotate180") or ctx.policy == "rotate180"
    def draw(pen):
        c = pen.c
        if rot:
            c.saveState(); c.translate(pen.x + w / 2, pen.y - h / 2); c.rotate(180); p2 = Pen(c, -w / 2, h / 2, pen.th, pen.stats)
        else: p2 = pen
        p2.rect(0, 0, w, h, fill="muted.soft", stroke="rule", sw=ctx.th.hair, r=ctx.th.radius)
        title.draw(p2.sub(pad, pad)); inner.draw(p2.sub(pad, pad + title.h + ctx.sp(0.5)))
        if rot: c.restoreState()
    return Item(h, draw, w)


def _partition(hs, k):
    """split into <=k contiguous groups minimising the tallest group"""
    if k <= 1 or len(hs) <= 1: return [list(range(len(hs)))]
    lo, hi = max(hs), sum(hs)
    for _ in range(40):
        mid = (lo + hi) / 2; g, cur = 1, 0.0
        for h in hs:
            if cur + h > mid: g += 1; cur = h
            else: cur += h
        if g <= k: hi = mid
        else: lo = mid
    out, cur = [[]], 0.0
    for i, h in enumerate(hs):
        if cur + h > hi + 1e-6 and out[-1]: out.append([]); cur = 0.0
        out[-1].append(i); cur += h
    return out


def _entries_columns(ctx, w, fns, cols):
    """fns: list of fn(col_width)->Item. Uses as few columns as the content warrants so the box width is actually used."""
    gap = ctx.sp(1.0)
    cols = max(1, min(cols, len(fns), int(w / (44 * MM)) or 1))
    cw = (w - gap * (cols - 1)) / cols
    its = [fn(cw) for fn in fns]
    eg = ctx.sp(ctx.th.list_gap * 0.8)
    groups = _partition([i.h + eg for i in its], cols)
    cis = [vstack([its[i] for i in g], eg) for g in groups]
    h = max(c.h for c in cis)
    def draw(pen):
        for i, c in enumerate(cis): c.draw(pen.sub(i * (cw + gap), 0))
    return Item(h, draw, w)


def b_glossary(ctx, b, w):
    gl = ctx.prep.glossary_entries(b.get("includeUnused", False), b.get("sortBy", "alpha"))
    if not gl: return Item(0)
    def entry(cw, t, d):
        it = ctx.text("<b>%s</b>%s" % (ctx.m(t), " — " + ctx.m(d) if d else ""), cw, size=-0.5, raw=True)
        return Item(it.h, lambda pen: (pen.dest(T.tdest(t)), it.draw(pen)), cw)
    fns = [(lambda cw, t=t, d=d: entry(cw, t, d)) for t, d in gl]
    inner = _entries_columns(ctx, w - 2 * ctx.sp(0.5), fns, b.get("cols", 2))
    title = label_item(ctx, w, "GLOSSARY", "accent")
    h = title.h + inner.h + ctx.sp(1.4)
    def draw(pen):
        pen.rect(0, 0, w, h, stroke="rule", sw=ctx.th.hair, r=ctx.th.radius)
        title.draw(pen.sub(ctx.sp(0.5), ctx.sp(0.5))); inner.draw(pen.sub(ctx.sp(0.5), title.h + ctx.sp(0.9)))
    return Item(h, draw, w)


def b_index(ctx, b, w):
    ix = ctx.prep.index_entries()
    if not ix: return Item(0)
    def pages(pl):
        return ", ".join(ctx.link(T.dest(bid), str(pg)) for pg, bid in pl) or "?"
    fns = [(lambda cw, t=t, pl=pl: ctx.text("<b>%s</b> ··· p. %s" % (ctx.link(T.tdest(t), ctx.m(t)) if ctx.prep.has_glossary else ctx.m(t), pages(pl)), cw, size=-0.5, raw=True)) for t, pl in ix]
    return vstack([label_item(ctx, w, "INDEX", "accent"), _entries_columns(ctx, w, fns, b.get("cols", 3))], ctx.sp(0.3))


def b_toc(ctx, b, w):
    """Contents: optional checklist boxes, dot leaders, page numbers, clickable rows."""
    depth = b.get("depth", 2)
    hs = [h for h in ctx.prep.headings if h[0] <= depth and h[2] != b.get("id")]
    if not hs: return Item(0)
    check = bool(b.get("checklist")); title = b.get("title") or "Contents"
    box = ctx.body * 0.8
    gap_e = ctx.sp(ctx.th.list_gap)
    def entry(cw, lvl, txt, bid):
        ind = (lvl - 1) * ctx.sp(1.6)
        pgs = str(ctx.prep.page_of.get(bid, "?"))
        pgw = pdfmetrics.stringWidth("00", ctx.f_body, ctx.body) + ctx.sp(0.8)
        x0 = ind + ((box + ctx.sp(0.9)) if check else 0)
        sz = None if lvl == 1 else -0.5
        t = ctx.text(txt, cw - x0 - pgw - ctx.sp(0.6), size=sz, bold=(lvl == 1))
        h = max(t.h, box)
        nat = pdfmetrics.stringWidth(T.plain(txt), ctx.f_bold if lvl == 1 else ctx.f_body, ctx.size(sz)) 
        dead = ctx.prep.dead_links
        ctx.prep.links_wanted.add(T.dest(bid))
        def draw(pen):
            base = ctx.asc(ctx.body)
            if check: pen.rect(ind, base - box * 0.85, box, box, stroke="muted", sw=ctx.th.hair * 2, r=0.8)
            t.draw(pen.sub(x0, 0))
            if t.h < ctx.body * 2.2 and nat < cw - x0 - pgw - ctx.sp(2.0):
                pen.line(x0 + nat + ctx.sp(0.6), base, cw - pgw, base, "muted", 0.6, [0.6, 2.4])
            pen.text(cw, base, pgs, ctx.f_bold, ctx.body, "accent", "r")
            pen.link(T.dest(bid), 0, 0, cw, h, dead)
        return Item(h, draw, cw)
    cols = b.get("cols") or (2 if len(hs) > 16 and w > 120 * MM else 1)
    fns = [(lambda cw, l=l, t=t, i=i: entry(cw, l, t, i)) for l, t, i in hs]
    head = ctx.text(title, w, size=float(ctx.size(2.0)), bold=True, color="accent")
    return vstack([head, Item(ctx.sp(0.4), lambda pen: pen.line(0, 1, w, 1, "accent", ctx.th.hair * 3), w), Item(ctx.sp(0.4)),
                   _entries_columns(ctx, w, fns, cols)], ctx.sp(0.3))


def b_miniToc(ctx, b, w):
    hs = [h for h in ctx.prep.headings if h[0] <= b.get("depth", 1)]
    return ctx.text("  ·  ".join(ctx.link(T.dest(i), "<b>%s</b> p.%s" % (ctx.m(t), ctx.prep.page_of.get(i, "?"))) for _, t, i in hs), w, size=-0.5, raw=True, color="muted")


def b_qr(ctx, b, w):
    from reportlab.graphics.barcode.qr import QrCodeWidget
    from reportlab.graphics.shapes import Drawing
    from reportlab.graphics import renderPDF
    size = parse_len(b.get("size", "18mm"), em=ctx.body, default=18 * MM)
    lab = ctx.text(b.get("label") or b["url"], w - size - ctx.sp(0.8), size=-0.5, color="muted") if True else None
    h = max(size, lab.h)
    def draw(pen):
        q = QrCodeWidget(b["url"]); x0, y0, x1, y1 = q.getBounds()
        d = Drawing(size, size, transform=[size / (x1 - x0), 0, 0, size / (y1 - y0), 0, 0]); d.add(q)
        renderPDF.draw(d, pen.c, pen.x, pen.y - size)
        lab.draw(pen.sub(size + ctx.sp(0.8), 0))
    return Item(h, draw, w)


def b_annotatedFigure(ctx, b, w):
    from reportlab.lib.utils import ImageReader
    import io
    data = ctx.project.asset_bytes(b["asset"])
    if b["asset"].lower().endswith(".svg") or data[:5] == b"<?xml" or b"<svg" in data[:300]:
        raise SmgenError("annotatedFigure: svg rendering needs svglib (not bundled); use png/jpg", 6, "E_ASSET_UNSUPPORTED")
    try:
        img = ImageReader(io.BytesIO(data)); iw, ih = img.getSize()
    except Exception as e:
        raise SmgenError("annotatedFigure: '%s' is not a readable png/jpg (%s)" % (b["asset"][:40], type(e).__name__), 5, "E_ASSET_CORRUPT")
    h = parse_len(b["height"], em=ctx.body) if b.get("height") else w * ih / iw
    dw = min(w, h * iw / ih); dh = dw * ih / iw; x0 = (w - dw) / 2
    leg = None
    if b.get("legend", True) and b.get("pins"):
        leg = ctx.text("  ".join("<b>%d</b> %s" % (p["n"], ctx.m(p.get("label", ""))) for p in b["pins"]), w, size=-0.5, raw=True)
    r = ctx.body * 0.55
    def draw(pen):
        pen.c.drawImage(img, pen.x + x0, pen.y - dh, dw, dh, mask="auto")
        pen.rect(x0, 0, dw, dh, stroke="rule", sw=ctx.th.hair)
        for p in b.get("pins", []):
            px, py = x0 + p["xy"][0] * dw, p["xy"][1] * dh
            pen.ellipse(px, py, r, r, fill="accent", stroke="paper", sw=0.8)
            pen.text(px, py + ctx.body * .3, str(p["n"]), ctx.f_bold, ctx.body * .85, "paper", "c")
    base = Item(dh, draw, w)
    return vstack([base, leg], ctx.sp(0.3))


# ------------------------------------------------------------------ containers
def _children(ctx, b, w, build):
    return [build(ctx, c, w) for c in b.get("children", [])]


def b_card(ctx, b, w, build=None):
    def inner(iw):
        parts = []
        if b.get("title"): parts.append(ctx.text(b["title"], iw, bold=True, color=tone_c(ctx, b.get("tone", "accent"))))
        parts += _children(ctx, b, iw, ctx.build)
        return vstack(parts, ctx.sp(0.5))
    tc = tone_c(ctx, b.get("tone", "accent"))
    return boxed(ctx, w, inner, stroke=tc + ".mid", fill=tc + ".soft" if b.get("tone") else None)


def b_stack(ctx, b, w):
    gap = parse_len(b.get("gap"), em=ctx.body, default=ctx.sp(0.6))
    return vstack(_children(ctx, b, w, ctx.build), gap)


def b_row(ctx, b, w):
    kids = b.get("children", []); n = len(kids)
    gap = parse_len(b.get("gap"), em=ctx.body, default=ctx.sp(0.8))
    tracks = b.get("tracks") or ["1fr"] * (n if b["type"] == "row" else min(n, 2))
    cw = resolve_cols(tracks, w, None, gap, ctx.body)
    its = [ctx.build(ctx, c, cw[i % len(cw)]) for i, c in enumerate(kids)]
    return grid(its, cw, gap, gap)


def b_columns(ctx, b, w):
    n = b.get("n", 2); gap = parse_len(b.get("gap"), em=ctx.body, default=ctx.sp(0.8))
    cw = (w - gap * (n - 1)) / n
    its = _children(ctx, b, cw, ctx.build)
    total = sum(i.h for i in its) + ctx.sp(0.5) * len(its)
    groups, cur = [[]], 0.0
    for it in its:
        if cur + it.h / 2 > total / n and len(groups) < n and groups[-1]: groups.append([]); cur = 0.0
        groups[-1].append(it); cur += it.h + ctx.sp(0.5)
    cis = [vstack(g, ctx.sp(0.5)) for g in groups]
    def draw(pen):
        for i, c in enumerate(cis): c.draw(pen.sub(i * (cw + gap), 0))
    return Item(max(c.h for c in cis), draw, w)


def b_frame(ctx, b, w):
    h = w / b.get("aspect", 1.5)
    inner = vstack(_children(ctx, b, w - 2 * ctx.sp(0.6), ctx.build), ctx.sp(0.4))
    def draw(pen):
        pen.rect(0, 0, w, h, stroke="rule", sw=ctx.th.box, r=ctx.th.radius)
        pen.c.saveState(); p = pen.c.beginPath(); p.rect(pen.x, pen.y - h, w, h); pen.c.clipPath(p, stroke=0, fill=0)
        inner.draw(pen.sub(ctx.sp(0.6), ctx.sp(0.6))); pen.c.restoreState()
    return Item(h, draw, w)


def b_pageBreak(ctx, b, w): return Item(0)


def b__sources(ctx, b, w):
    src = ctx.prep.doc.get("meta", {}).get("sources", [])
    mk = "  ".join("<b>[%s]</b> %s%s" % (T.esc(s["id"]), T.esc(s.get("label", "")), ", pp. " + T.esc(s["pages"]) if s.get("pages") else "") for s in src)
    return ctx.text("Sources: " + mk, w, size=-1.5, color="muted", raw=True)


BUILDERS = {k[2:]: v for k, v in list(globals().items()) if k.startswith("b_") and callable(v)}
BUILDERS.update({"grid": b_row, "_sources": b__sources})


def build_block(ctx, b, w):
    t = b["type"]
    fn = BUILDERS.get(t)
    if fn is None:
        raise SmgenError("no renderer for block type '%s'" % t, 6, "E_BACKEND_UNSUPPORTED")
    prev_bid = ctx.bid
    if not ctx.in_block: ctx.bid = b.get("id")
    ctx.in_block += 1
    try: it = fn(ctx, b, w)
    finally:
        ctx.in_block -= 1
        if not ctx.in_block: ctx.bid = prev_bid
    st = b.get("style") or {}
    lay = b.get("layout") or {}
    if (st.get("fill") or st.get("stroke")) and t not in ("callout", "card") and it.h > 0:
        inner = it; pad = ctx.sp(st.get("pad", 0.8))
        it2 = boxed(ctx, w, lambda iw: _rewidth(ctx, b, fn, iw), pad=pad, fill=st.get("fill"), stroke=st.get("stroke"),
                    sw=parse_len(st.get("strokeWidth"), default=ctx.th.box) if st.get("strokeWidth") else None,
                    r=st.get("radius") and st["radius"] * MM)
        it = it2
    if lay.get("minHeight"):
        mh = parse_len(lay["minHeight"], em=ctx.body, default=0)
        if mh > it.h: it = Item(mh, it.draw, it.w, it.bm)
    return it


def _rewidth(ctx, b, fn, iw): return fn(ctx, b, iw)


Ctx.build = staticmethod(build_block)
