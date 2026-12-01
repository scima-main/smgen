"""smgen.gfx — fonts, Pen (top-left coordinate drawing), Item (measured box), table helper."""
import os, re, math, glob
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.fonts import addMapping
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER, TA_JUSTIFY
from . import text as T

FONT_DIRS = ["/usr/share/fonts", "/usr/local/share/fonts", os.path.expanduser("~/.fonts"), os.path.expanduser("~/.local/share/fonts"),
             "/Library/Fonts", "/System/Library/Fonts/Supplemental", os.path.expanduser("~/Library/Fonts"),
             "C:\\Windows\\Fonts"]
BODY_FALLBACK = ["DejaVu Sans", "Liberation Sans", "Noto Sans", "Arial", "Verdana"]
MONO_FALLBACK = ["DejaVu Sans Mono", "Liberation Mono", "Noto Sans Mono", "Courier New"]
_norm = lambda s: re.sub(r"[\s_\-]", "", s.lower())


class FontBook:
    def __init__(self, extra_dirs=()):
        self.dirs = list(extra_dirs) + FONT_DIRS
        self._index = None
        self.reg = {}          # requested family -> (regname, resolved, fallback?)
        self.used = {}

    def index(self):
        if self._index is None:
            idx = {}
            for d in self.dirs:
                if not os.path.isdir(d): continue
                for root, _, files in os.walk(d):
                    for f in files:
                        if f.lower().endswith(".ttf"):
                            idx[os.path.join(root, f)] = _norm(os.path.splitext(f)[0])
            self._index = idx
        return self._index

    def find(self, family):
        nf = _norm(family)
        styles = {}
        for path, stem in sorted(self.index().items()):
            if not stem.startswith(nf): continue
            rest = stem[len(nf):]
            key = {"": "r", "regular": "r", "book": "r", "roman": "r", "bold": "b", "italic": "i", "oblique": "i", "it": "i",
                   "bolditalic": "bi", "boldoblique": "bi", "boldit": "bi"}.get(rest)
            if key and key not in styles: styles[key] = path
        return styles if "r" in styles else None

    def family(self, name, mono=False):
        """Register and return (reportlab face name, resolved family, was_fallback)."""
        key = (name, mono)
        if key in self.reg: return self.reg[key]
        for cand, fb in [(name, False)] + [(f, True) for f in (MONO_FALLBACK if mono else BODY_FALLBACK)]:
            st = self.find(cand)
            if st:
                rn = "smgen-" + _norm(cand)
                if rn not in self.used:
                    names = {}
                    for k, p in st.items():
                        fn = rn + "-" + k
                        pdfmetrics.registerFont(TTFont(fn, p)); names[k] = fn
                    r = names["r"]
                    b, i = names.get("b", r), names.get("i", r)
                    bi = names.get("bi", b if "b" in names else i)
                    pdfmetrics.registerFontFamily(r, normal=r, bold=b, italic=i, boldItalic=bi)
                    self.used[rn] = {"family": cand, "files": st}
                res = (rn + "-r", cand, fb and cand != name)
                self.reg[key] = res; return res
        T.UNICODE_OK = False
        res = ("Courier" if mono else "Helvetica", "builtin", True)
        self.reg[key] = res; return res


# ------------------------------------------------------------------ Pen / Item
def _lumi(h): return 0.299 * int(h[1:3], 16) / 255 + 0.587 * int(h[3:5], 16) / 255 + 0.114 * int(h[5:7], 16) / 255


class Pen:
    """Draw in a top-left origin, y-down coordinate frame."""
    def __init__(self, c, x, y, th, stats=None):
        self.c, self.x, self.y, self.th = c, x, y, th
        self.stats = stats if stats is not None else {"ink": 0.0}

    def sub(self, dx, dy):
        return Pen(self.c, self.x + dx, self.y - dy, self.th, self.stats)

    def col(self, v):
        return self.th.color(v) if isinstance(v, str) else v

    def _saver(self, fill, area, stroke, sw):
        """ink-saver: large dark fills are drawn as outlines instead"""
        if fill and self.th.ink_saver and area > 60 and isinstance(fill, str) and _lumi(self.th.hex(fill)) < 0.72:
            return None, (stroke or fill), max(sw, 0.9)
        return fill, stroke, sw

    def _ink(self, fill, area):
        if isinstance(fill, str) and fill not in ("paper",):
            self.stats["ink"] += area * (1 - _lumi(self.th.hex(fill)))

    def rect(self, x, y, w, h, fill=None, stroke=None, sw=0.5, r=0, dash=None, alpha=None):
        fill, stroke, sw = self._saver(fill, w * h, stroke, sw)
        c = self.c; c.saveState()
        if fill: c.setFillColor(self.col(fill)); self._ink(fill, w * h)
        if stroke: c.setStrokeColor(self.col(stroke)); c.setLineWidth(sw)
        if dash: c.setDash(*dash) if isinstance(dash, tuple) else c.setDash(dash)
        if alpha is not None: c.setFillAlpha(alpha)
        px, py = self.x + x, self.y - y - h
        if r > 0: c.roundRect(px, py, w, h, min(r, w / 2, h / 2), stroke=1 if stroke else 0, fill=1 if fill else 0)
        else: c.rect(px, py, w, h, stroke=1 if stroke else 0, fill=1 if fill else 0)
        c.restoreState()

    def line(self, x1, y1, x2, y2, stroke="ink", sw=0.5, dash=None):
        c = self.c; c.saveState(); c.setStrokeColor(self.col(stroke)); c.setLineWidth(sw)
        if dash: c.setDash(dash)
        c.line(self.x + x1, self.y - y1, self.x + x2, self.y - y2); c.restoreState()

    def ellipse(self, cx, cy, rx, ry, fill=None, stroke=None, sw=0.5, alpha=None, dash=None):
        fill, stroke, sw = self._saver(fill, math.pi * rx * ry, stroke, sw)
        c = self.c; c.saveState()
        if fill: c.setFillColor(self.col(fill)); self._ink(fill, math.pi * rx * ry)
        if stroke: c.setStrokeColor(self.col(stroke)); c.setLineWidth(sw)
        if alpha is not None: c.setFillAlpha(alpha)
        if dash: c.setDash(dash)
        c.ellipse(self.x + cx - rx, self.y - cy - ry, self.x + cx + rx, self.y - cy + ry, stroke=1 if stroke else 0, fill=1 if fill else 0)
        c.restoreState()

    def poly(self, pts, fill=None, stroke=None, sw=0.5, close=True, dash=None):
        c = self.c; c.saveState()
        if fill: c.setFillColor(self.col(fill))
        if stroke: c.setStrokeColor(self.col(stroke)); c.setLineWidth(sw)
        if dash: c.setDash(dash)
        p = c.beginPath(); p.moveTo(self.x + pts[0][0], self.y - pts[0][1])
        for (x, y) in pts[1:]: p.lineTo(self.x + x, self.y - y)
        if close: p.close()
        c.drawPath(p, stroke=1 if stroke else 0, fill=1 if fill else 0); c.restoreState()

    def arrow(self, x1, y1, x2, y2, stroke="ink", sw=0.6, head=4.0, dash=None, both=False):
        self.line(x1, y1, x2, y2, stroke, sw, dash)
        for (ax, ay, bx, by) in ([(x1, y1, x2, y2)] + ([(x2, y2, x1, y1)] if both else [])):
            a = math.atan2(by - ay, bx - ax)
            self.poly([(bx, by), (bx - head * math.cos(a - .4), by - head * math.sin(a - .4)),
                       (bx - head * math.cos(a + .4), by - head * math.sin(a + .4))], fill=stroke)

    def curve(self, x1, y1, x2, y2, stroke="ink", sw=0.8, dash=None):
        """horizontal S-curve (cubic) between two points"""
        c = self.c; c.saveState(); c.setStrokeColor(self.col(stroke)); c.setLineWidth(sw)
        if dash: c.setDash(dash)
        p = c.beginPath(); p.moveTo(self.x + x1, self.y - y1); mx = (x1 + x2) / 2
        p.curveTo(self.x + mx, self.y - y1, self.x + mx, self.y - y2, self.x + x2, self.y - y2)
        c.drawPath(p, stroke=1, fill=0); c.restoreState()

    def dest(self, name, x=0, y=0):
        """named destination (internal-link target); first definition wins"""
        d = self.stats.setdefault("dests", set())
        if name in d: return
        d.add(name); self.c.bookmarkPage(name, fit="XYZ", left=self.x + x, top=self.y - y + 2)

    def link(self, name, x, y, w, h, dead=()):
        if name in dead: return
        self.c.linkRect("", name, (self.x + x, self.y - y - h, self.x + x + w, self.y - y), relative=0, thickness=0)

    def text(self, x, y, s, font, size, color="ink", anchor="l"):
        if color == "paper" and self.th.ink_saver: color = "ink"
        c = self.c; c.saveState(); c.setFillColor(self.col(color)); c.setFont(font, size)
        px, py = self.x + x, self.y - y
        {"l": c.drawString, "c": c.drawCentredString, "r": c.drawRightString}[anchor](px, py, s); c.restoreState()

    def para(self, p, x, y):
        p.drawOn(self.c, self.x + x, self.y - y - p.height)

    def wedge(self, cx, cy, r, a0, a1, fill=None, stroke=None, sw=0.5):
        fill, stroke, sw = self._saver(fill, math.pi * r * r * abs(a1 - a0) / 360.0, stroke, sw)
        c = self.c; c.saveState()
        if fill: c.setFillColor(self.col(fill))
        if stroke: c.setStrokeColor(self.col(stroke)); c.setLineWidth(sw)
        px, py = self.x + cx, self.y - cy
        c.wedge(px - r, py - r, px + r, py + r, a0, a1 - a0, stroke=1 if stroke else 0, fill=1 if fill else 0); c.restoreState()

    def hatch(self, x, y, w, h, idx, color="ink", fill="paper"):
        """Pattern fill (mono-safe replacement for hue)."""
        c = self.c; c.saveState()
        c.setFillColor(self.col(fill)); c.rect(self.x + x, self.y - y - h, w, h, stroke=0, fill=1)
        p = c.beginPath(); p.rect(self.x + x, self.y - y - h, w, h); c.clipPath(p, stroke=0, fill=0)
        c.setStrokeColor(self.col(color)); c.setLineWidth(0.5)
        k, step = idx % 6, (4.4 if self.th.ink_saver else 3.0)
        X, Y = self.x + x, self.y - y - h
        if k in (0, 4):
            t = -h
            while t < w: c.line(X + t, Y, X + t + h, Y + h); t += step
        if k in (1, 4):
            t = 0
            while t < w + h: c.line(X + t, Y, X + t - h, Y + h); t += step
        if k == 3:
            t = 0
            while t < h: c.line(X, Y + t, X + w, Y + t); t += step
        if k == 5:
            t = 0
            while t < w: c.line(X + t, Y, X + t, Y + h); t += step
        if k == 2:
            yy = 0
            while yy < h:
                xx = (step / 2) * ((yy / step) % 2)
                while xx < w: c.circle(X + xx, Y + yy, 0.45, stroke=0, fill=1); xx += step
                yy += step
        c.restoreState()


class Item:
    __slots__ = ("h", "draw", "w", "bm", "ink")
    def __init__(self, h, draw=None, w=None, bm=None):
        self.h, self.draw, self.w, self.bm = h, draw or (lambda pen: None), w, bm


def vstack(items, gap=0.0):
    items = [i for i in items if i is not None and i.h > 0]
    if not items: return Item(0)
    h = sum(i.h for i in items) + gap * (len(items) - 1)
    bm = next((i.bm for i in items if i.bm), None)
    def draw(pen):
        y = 0
        for i in items:
            i.draw(pen.sub(0, y)); y += i.h + gap
    return Item(h, draw, bm=bm)


def grid(cells, widths, gap=0.0, vgap=0.0):
    """cells: list of Item; laid in rows according to widths length."""
    n = len(widths); rows = [cells[i:i + n] for i in range(0, len(cells), n)]
    rh = [max([c.h for c in r if c] + [0]) for r in rows]
    xs = [sum(widths[:i]) + gap * i for i in range(n)]
    h = sum(rh) + vgap * max(0, len(rows) - 1)
    def draw(pen):
        y = 0
        for r, hh in zip(rows, rh):
            for c, x in zip(r, xs):
                if c: c.draw(pen.sub(x, y))
            y += hh + vgap
    return Item(h, draw)


def resolve_cols(spec, w, weights=None, gap=0.0, em=9.0):
    """spec: list of '20mm' | '2fr' | '30%' | None/'auto' -> pt widths summing to w (minus gaps)."""
    from .core import parse_len
    n = len(spec); avail = w - gap * (n - 1)
    out, fr = [None] * n, [0.0] * n
    for i, s in enumerate(spec):
        if s is None or s == "auto": fr[i] = (weights[i] if weights else 1.0)
        elif isinstance(s, str) and s.strip().endswith("fr"): fr[i] = float(s.strip()[:-2] or 1)
        else: out[i] = parse_len(s, pct=avail, em=em) or 0
    used = sum(x for x in out if x is not None)
    rem = max(0.0, avail - used); tot = sum(fr) or 1
    return [out[i] if out[i] is not None else rem * fr[i] / tot for i in range(n)]


class Para:
    def __init__(self, markup, w, style):
        self.p = Paragraph(markup, style)
        self.w, self.h = self.p.wrap(w, 1e6)
        self.p.height = self.h
        self.width = w
    def draw(self, pen, x, y): pen.para(self.p, x, y)


def table(ctx, w, rows, colspec=None, header=True, zebra=False, aligns=None, hl_col=None, size=None, pad=None,
          bold_first=False, header_fill="accent.soft", rowfills=None, weights=None):
    """rows: list of list of str-markup | Item. First row is header when header=True."""
    n = max(len(r) for r in rows) if rows else 1
    pad = ctx.sp(0.55) if pad is None else pad
    if weights is None:
        weights = []
        for j in range(n):
            m = max((len(re.sub(r"<[^>]+>", "", c)) if isinstance(c, str) else 12) for c in [r[j] if j < len(r) else "" for r in rows])
            weights.append(min(max(m, 6), 40))
    cw = resolve_cols(colspec or [None] * n, w, weights, em=ctx.body)
    cells, rh = [], []
    for ri, r in enumerate(rows):
        row, hmax = [], 0
        for j in range(n):
            c = r[j] if j < len(r) else ""
            if isinstance(c, Item): it = c
            else:
                al = (aligns or ["left"] * n)[j]
                bold = (header and ri == 0) or (bold_first and j == 0)
                it = ctx.text(c, cw[j] - 2 * pad, size=size, bold=bold, align=al, raw=True)
            row.append(it); hmax = max(hmax, it.h)
        cells.append(row); rh.append(hmax + 2 * pad)
    H = sum(rh)
    def draw(pen):
        y = 0
        for ri, row in enumerate(cells):
            fill = None
            if header and ri == 0: fill = header_fill
            elif rowfills and rowfills.get(ri): fill = rowfills[ri]
            elif zebra and ri % 2 == 0: fill = "muted.soft"
            if fill: pen.rect(0, y, w, rh[ri], fill=fill)
            x = 0
            for j, it in enumerate(row):
                if hl_col is not None and j == hl_col and not (header and ri == 0):
                    pen.rect(x, y, cw[j], rh[ri], fill="accent.soft")
                it.draw(pen.sub(x + pad, y + pad)); x += cw[j]
            y += rh[ri]
            if ri < len(cells) - 1: pen.line(0, y, w, y, "rule", ctx.th.hair)
        pen.rect(0, 0, w, H, stroke="rule", sw=ctx.th.hair * 1.5)
        if header and len(cells) > 1: pen.line(0, rh[0], w, rh[0], "muted", ctx.th.hair * 2)
    return Item(H, draw)
