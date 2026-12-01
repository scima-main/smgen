"""smgen.diagrams — timeline, cycle, venn, quadrant, chart, graph, tree/mindmap, canvas (deterministic, no JS)."""
import math, random, re
from reportlab.pdfbase import pdfmetrics
from .core import parse_len, MM, SmgenError
from .gfx import Item, vstack, Pen
from .blocks import BUILDERS, boxed, label_item, tone_c
from . import text as T

SERIES = ["accent", "warn", "ok", "danger", "muted"]


def _num(v):
    if isinstance(v, (int, float)): return float(v)
    m = re.search(r"-?\d+(\.\d+)?", str(v).replace(",", ""))
    return float(m.group()) if m else None


# ------------------------------------------------------------------ timeline
def b_timeline(ctx, b, w):
    ev = b["events"]
    lanes = b.get("lanes")
    if lanes:
        parts = []
        vals = [_num(e["at"]) for e in ev]
        for ln in lanes:
            sub = dict(b); sub["lanes"] = None; sub["events"] = [e for e in ev if e.get("lane") == ln]
            if not sub["events"]: continue
            parts += [ctx.text(ln, w, bold=True, color="muted", size=-1.0), _timeline(ctx, sub, w, vals)]
        return vstack(parts, ctx.sp(0.3))
    return _timeline(ctx, b, w, [_num(e["at"]) for e in ev])


def _timeline(ctx, b, w, allvals):
    ev = b["events"]; n = len(ev); orient = b.get("orient", "h"); scale = b.get("scale", "ordinal")
    if orient == "v":
        from reportlab.pdfbase import pdfmetrics
        rows = []; dw = max(ctx.sp(5), max(pdfmetrics.stringWidth(T.fallback(str(e["at"])), ctx.f_bold, ctx.body) for e in ev) + ctx.sp(0.6))
        for e in ev:
            body = vstack([ctx.text(e["label"], w - dw - ctx.sp(1.4), bold=True), ctx.text(e.get("text", ""), w - dw - ctx.sp(1.4), size=-0.5) if e.get("text") else None], 0)
            rows.append((e, body))
        gap = ctx.sp(0.6); ys, y = [], 0
        for e, bd in rows: ys.append(y); y += bd.h + gap
        def draw(pen):
            xl = dw + ctx.sp(0.5)
            pen.line(xl, 0, xl, y - gap, "accent", 1.2)
            for (e, bd), yy in zip(rows, ys):
                pen.text(dw, yy + ctx.asc(ctx.body), T.fallback(str(e["at"])), ctx.f_bold, ctx.body, "muted", "r")
                pen.ellipse(xl, yy + ctx.body * .6, 2.6, 2.6, fill=tone_c(ctx, e.get("tone", "accent")), stroke="paper", sw=1)
                bd.draw(pen.sub(xl + ctx.sp(0.7), yy))
        return Item(max(0, y - gap), draw, w)
    vals = [_num(e["at"]) for e in ev] if scale != "ordinal" else [None]
    lin = scale != "ordinal" and all(v is not None for v in vals) and n > 1 and max(vals) > min(vals)
    if lin and scale == "log": vals = [math.log10(max(v, 1e-9)) for v in vals]
    pad = ctx.sp(2)
    if lin:
        lo, hi = min(vals), max(vals)
        xs = [pad + (v - lo) / (hi - lo) * (w - 2 * pad) for v in vals]
        bw = min(w / n * 1.9, 38 * MM)
    else:
        slot = w / n; xs = [slot * (i + .5) for i in range(n)]; bw = slot - ctx.sp(0.3)
    cells = []
    for i, e in enumerate(ev):
        lab = ctx.text(e["label"], bw, bold=True, align="center", size=-0.5 if bw < 22 * MM else None)
        tx = ctx.text(e.get("text", ""), bw, size=-1.0, align="center") if e.get("text") else None
        cells.append((lab, tx))
    evens = [c for k, c in enumerate(cells) if (not lin) or k % 2 == 0]
    odds = [c for k, c in enumerate(cells) if lin and k % 2 == 1]
    top = max((c[0].h for c in evens), default=0)
    axis_y = top + ctx.sp(0.9) + 4
    bands = b.get("bands") or []
    below = max([c[1].h if c[1] else 0 for c in evens] + [c[0].h + (c[1].h if c[1] else 0) for c in odds] + [0])
    h = axis_y + 6 + below + (ctx.sp(0.6) + ctx.body * 1.1 if bands else 0)
    def draw(pen):
        for bd in bands:
            f, t = _num(bd.get("from")), _num(bd.get("to"))
            if lin and f is not None and t is not None:
                f2 = math.log10(max(f, 1e-9)) if scale == "log" else f; t2 = math.log10(max(t, 1e-9)) if scale == "log" else t
                x0 = pad + (f2 - lo) / (hi - lo) * (w - 2 * pad); x1 = pad + (t2 - lo) / (hi - lo) * (w - 2 * pad)
                by = h - ctx.body * 1.1
                pen.rect(x0, by, max(2, x1 - x0), ctx.body * 1.1, fill=tone_c(ctx, bd.get("tone", "accent")) + ".soft", stroke=tone_c(ctx, bd.get("tone", "accent")) + ".mid", sw=.5)
                pen.text((x0 + x1) / 2, by + ctx.body * .85, T.fallback(bd.get("label", "")), ctx.f_body, ctx.body * .7, "ink", "c")
        pen.line(0, axis_y, w, axis_y, "accent", 1.4)
        for i, e in enumerate(ev):
            lab, tx = cells[i]; x = xs[i]
            above = (not lin) or i % 2 == 0
            pen.ellipse(x, axis_y, 3, 3, fill=tone_c(ctx, e.get("tone", "accent")), stroke="paper", sw=1)
            if above:
                lab.draw(pen.sub(x - bw / 2, axis_y - 4 - lab.h - (0 if not lin else 0)))
                if tx: tx.draw(pen.sub(x - bw / 2, axis_y + 5))
            else:
                lab.draw(pen.sub(x - bw / 2, axis_y + 5))
                if tx: tx.draw(pen.sub(x - bw / 2, axis_y + 5 + lab.h))
    return Item(h, draw, w)


# ------------------------------------------------------------------ cycle
def _clip(cx, cy, hw, hh, tx, ty):
    dx, dy = tx - cx, ty - cy
    if dx == 0 and dy == 0: return cx, cy
    s = min(hw / abs(dx) if dx else 1e9, hh / abs(dy) if dy else 1e9)
    return cx + dx * s, cy + dy * s


def b_cycle(ctx, b, w):
    nodes = b["nodes"]; n = len(nodes)
    bw = w * (0.34 if n <= 4 else 0.28 if n <= 6 else 0.22)
    items = []
    for nd in nodes:
        its = [ctx.text(nd["label"], bw - 6, bold=True, align="center", size=-0.5 if n > 6 else None)]
        if nd.get("text"): its.append(ctx.text(nd["text"], bw - 6, size=-1.5, align="center"))
        items.append(vstack(its, 1))
    bh = max(i.h for i in items) + 8
    H = max(w * 0.75, bh * 2.4 + 20 * MM)
    cx, cy = w / 2, H / 2; rx, ry = (w - bw) / 2, (H - bh) / 2
    a0 = math.radians(b.get("startAngle", -90))
    pos = [(cx + rx * math.cos(a0 + 2 * math.pi * i / n), cy + ry * math.sin(a0 + 2 * math.pi * i / n)) for i in range(n)]
    loop = b.get("arrows", "loop") == "loop"
    def draw(pen):
        for i in range(n if loop else n - 1):
            j = (i + 1) % n
            x1, y1 = _clip(*pos[i], bw / 2 + 2, bh / 2 + 2, *pos[j]); x2, y2 = _clip(*pos[j], bw / 2 + 3, bh / 2 + 3, *pos[i])
            pen.arrow(x1, y1, x2, y2, "muted", 1.0, 5)
        for i, (x, y) in enumerate(pos):
            pen.rect(x - bw / 2, y - bh / 2, bw, bh, fill="accent.soft", stroke="accent", sw=ctx.th.hair * 2, r=ctx.th.radius)
            it = items[i]; it.draw(pen.sub(x - bw / 2 + 3, y - it.h / 2))
        if b.get("title"): pen.text(cx, cy + ctx.body * .3, T.fallback(b["title"]), ctx.f_bold, ctx.size(0.5), "muted", "c")
    return Item(H, draw, w)


# ------------------------------------------------------------------ venn
def b_venn(ctx, b, w):
    sets = b["sets"][:3]; k = len(sets)
    inter = b.get("intersections", [])
    r = min(w / (3.0 if k == 2 else 2.7), 36 * MM)
    fs = ctx.size(-0.5)
    if k == 2:
        H = 2 * r + ctx.body * 1.8; cs = [(w / 2 - r * .55, r + ctx.body * 1.4), (w / 2 + r * .55, r + ctx.body * 1.4)]
    else:
        H = 3.0 * r + ctx.body * 1.8; cy0 = r + ctx.body * 1.4
        cs = [(w / 2 - r * .55, cy0), (w / 2 + r * .55, cy0), (w / 2, cy0 + r * .95)]
    cols = ["accent", "warn", "ok"]
    def region(idx):
        s = set(idx)
        mem = [(x, y) for (x, y) in [(0, 0)]]
        pts = [c for i, c in enumerate(cs) if i in s]
        return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    def lines(items):
        return [T.fallback(T.plain(x)) for x in items]
    def draw(pen):
        for i, (x, y) in enumerate(cs):
            if ctx.th.patterns: pen.c.saveState(); p = pen.c.beginPath(); p.circle(pen.x + x, pen.y - y, r); pen.c.clipPath(p, 0, 0); pen.hatch(x - r, y - r, 2 * r, 2 * r, i, "muted"); pen.c.restoreState()
            else: pen.ellipse(x, y, r, r, fill=tone_c(ctx, cols[i]), alpha=0.28)
            pen.ellipse(x, y, r, r, stroke=tone_c(ctx, cols[i]), sw=1.2)
        for i, s in enumerate(sets):
            lx = cs[i][0] + (-r * .55 if k == 2 and i == 0 else (r * .55 if k == 2 else 0)); ly = cs[i][1] - r - 3 if (k == 2 or i < 2) else cs[i][1] + r + ctx.body * .9
            if k == 3 and i == 2: ly = cs[i][1] + r + ctx.body
            pen.text(cs[i][0], ly if k == 2 or i < 2 else ly, T.fallback(s["label"]), ctx.f_bold, ctx.body, "ink", "c")
        for i, s in enumerate(sets):
            ox = (-r * .45 if i == 0 else r * .45) if k == 2 else (-r * .55 if i == 0 else r * .55 if i == 1 else 0)
            oy = 0 if k == 2 else (-r * .2 if i < 2 else r * .35)
            for n, ln in enumerate(lines(s.get("items", []))[:7]):
                pen.text(cs[i][0] + ox, cs[i][1] + oy - 0.5 * fs * len(s.get("items", [])[:7]) + n * fs * 1.2 + fs * .8, ln, ctx.f_body, fs, "ink", "c")
        for it in inter:
            idx = [x if isinstance(x, int) else next((j for j, s in enumerate(sets) if s["label"] == x), 0) for x in it["of"]]
            mx, my = region(idx)
            for n, ln in enumerate(lines(it.get("items", []))[:7]):
                pen.text(mx, my - 0.5 * fs * len(it.get("items", [])[:7]) + n * fs * 1.2 + fs * .8, ln, ctx.f_bold, fs, "ink", "c")
    return Item(H, draw, w)


# ------------------------------------------------------------------ quadrant
def b_quadrant(ctx, b, w):
    ax = b.get("axes") or {"x": ["low", "high"], "y": ["low", "high"]}
    H = min(w * 0.85, 75 * MM); m = ctx.body * 1.6
    X0, Y0, PW, PH = m, ctx.body * .6, w - m - 2, H - m - ctx.body * .6
    fs = ctx.size(-1.0)
    items = b.get("items", [])
    byq = {1: [], 2: [], 3: [], 4: []}; pts = []
    for it in items:
        if it.get("xy"): pts.append(it)
        else: byq[it.get("q", 1)].append(it)
    def draw(pen):
        for q, (qx, qy) in {1: (1, 0), 2: (0, 0), 3: (0, 1), 4: (1, 1)}.items():
            pen.rect(X0 + qx * PW / 2, Y0 + qy * PH / 2, PW / 2, PH / 2, fill="accent.soft" if (qx + qy) % 2 == 0 else "paper", stroke="rule", sw=ctx.th.hair * 2)
            for n, it in enumerate(byq[q]):
                pen.text(X0 + qx * PW / 2 + PW / 4, Y0 + qy * PH / 2 + fs * 1.5 + n * fs * 1.4, T.fallback(it["label"]), ctx.f_body, fs, "ink", "c")
        for it in pts:
            x = X0 + it["xy"][0] * PW; y = Y0 + (1 - it["xy"][1]) * PH
            pen.ellipse(x, y, 2.2, 2.2, fill="accent"); pen.text(x + 4, y + fs * .35, T.fallback(it["label"]), ctx.f_body, fs, "ink")
        pen.arrow(X0 - 3, Y0 + PH + 3, X0 + PW, Y0 + PH + 3, "muted", .8, 4); pen.arrow(X0 - 3, Y0 + PH + 3, X0 - 3, Y0, "muted", .8, 4)
        pen.text(X0, Y0 + PH + m * .85, T.fallback(ax["x"][0]), ctx.f_body, fs, "muted"); pen.text(X0 + PW, Y0 + PH + m * .85, T.fallback(ax["x"][-1]), ctx.f_body, fs, "muted", "r")
        c = pen.c; c.saveState(); c.translate(pen.x + m * .55, pen.y - Y0 - PH); c.rotate(90); c.setFont(ctx.f_body, fs); c.setFillColor(pen.col("muted")); c.drawString(0, 0, T.fallback(ax["y"][0])); c.drawRightString(PH, 0, T.fallback(ax["y"][-1])); c.restoreState()
    return Item(H, draw, w)


# ------------------------------------------------------------------ chart
def _series(ctx, b):
    d = b.get("data")
    if b.get("dataRef"):
        rows = ctx.project.dataset(b["dataRef"])
        keys = list(rows[0].keys()) if rows else []
        d = {"labels": [r[keys[0]] for r in rows], "series": [{"name": k, "values": [_num(r[k]) for r in rows]} for k in keys[1:]]}
    if isinstance(d, list):
        if d and isinstance(d[0], dict): d = {"labels": [str(x.get("label", x.get("x", ""))) for x in d], "series": [{"name": "", "values": [x.get("value", x.get("y")) for x in d]}]}
        elif d and isinstance(d[0], list): d = {"labels": [str(x[0]) for x in d], "series": [{"name": "", "values": [x[1] for x in d]}]}
        else: d = {"labels": [str(i + 1) for i in range(len(d))], "series": [{"name": "", "values": d}]}
    d = d or {}
    labels = d.get("labels", []); ser = b.get("series") or d.get("series", [])
    if ser and isinstance(ser[0], (int, float)): ser = [{"name": "", "values": ser}]
    return labels, ser, d


def _ticks(mn, mx):
    rng = (mx - mn) or 1
    raw = rng / 4.0; mag = 10 ** math.floor(math.log10(raw))
    step = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw)
    t = math.ceil(mn / step) * step; out = []
    while t <= mx + 1e-9: out.append(round(t, 10)); t += step
    return out


def _nice_max(mn, mx):
    t = _ticks(mn, mx)
    if t and t[-1] >= mx - 1e-9: return t[-1]
    step = (t[-1] - t[-2]) if len(t) > 1 else (mx - mn) or 1
    return (t[-1] if t else mn) + step


def b_chart(ctx, b, w):
    kind = b["kind"]; labels, ser, d = _series(ctx, b)
    H = parse_len(b.get("height"), em=ctx.body) if b.get("height") else (12 * MM * max(1, ctx.scale) if kind == "sparkline" else min(w * 0.6 * max(1.0, ctx.scale), 62 * MM * max(1.0, ctx.scale), w * 0.8))
    patterns = ctx.th.patterns or b.get("printSafe")
    title = ctx.text(b["title"], w, bold=True, size=-0.5) if b.get("title") else None
    legend = ctx.text("  ".join('<font color="%s">■</font> %s' % (ctx.th.hex("ink" if (ctx.th.patterns or b.get("printSafe")) else SERIES[i % 5]), T.esc(s.get("name", ""))) for i, s in enumerate(ser)), w, size=-1.5, color="muted", raw=True) if len(ser) > 1 and kind != "sparkline" else None
    fs = ctx.size(-1.5); ml, mb, mt = (ctx.body * 2.6, fs * 2.2, 4) if kind not in ("sparkline", "pie") else (2, 2, 2)
    vals_all = [v for s in ser for v in s.get("values", []) if v is not None]
    ay = (b.get("axes") or {}).get("y", {})
    if kind == "stacked":
        mx = max([sum((s["values"][i] or 0) for s in ser if i < len(s["values"])) for i in range(len(labels))] or [1])
    elif kind == "box": mx = max([max(v) for s in ser for v in [s["values"]]] or [1])
    else: mx = max(vals_all or [1])
    mn = ay.get("min", min(0, min(vals_all or [0]) if kind in ("line", "sparkline") else 0)); mx = ay.get("max", (_nice_max(mn, mx) if kind not in ("sparkline", "pie") else mx * 1.08) or 1)
    if kind == "box": mn = ay.get("min", min([min(s["values"]) for s in ser] or [0]) * 0.95)
    def fill(pen, x, y, ww, hh, i):
        if patterns: pen.hatch(x, y, ww, hh, i, "ink")
        else: pen.rect(x, y, ww, hh, fill=SERIES[i % 5])
        pen.rect(x, y, ww, hh, stroke="ink" if patterns else SERIES[i % 5], sw=.5)
    def draw(pen):
        nonlocal labels
        PW, PH = w - ml - 2, H - mb - mt
        Y = lambda v: mt + PH - (v - mn) / ((mx - mn) or 1) * PH
        if kind == "pie":
            tot = sum(v for v in vals_all) or 1; r = min(PW, H) / 2 - 2; cx, cy = r + 2, H / 2; ang = 90
            vs = ser[0]["values"] if ser else []
            for i, v in enumerate(vs):
                sw_ = 360 * v / tot
                if patterns:
                    pen.c.saveState(); p = pen.c.beginPath(); pp = pen.c.beginPath()
                    pen.wedge(cx, cy, r, ang - sw_, ang, fill="paper", stroke="ink", sw=.6)
                else: pen.wedge(cx, cy, r, ang - sw_, ang, fill=SERIES[i % 5], stroke="paper", sw=.8)
                if patterns: pen.c.restoreState()
                mid = math.radians(ang - sw_ / 2)
                pen.text(cx + (r * 1.0 + 3) * math.cos(mid) if False else 2 * r + 8, 3 + i * fs * 1.5 + fs, "%s  %d%%" % (T.fallback(str(labels[i]) if i < len(labels) else ""), round(100 * v / tot)), ctx.f_body, fs, "ink")
                if patterns: pen.rect(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * .8, 7, fs * .8, stroke="ink", sw=.4); pen.hatch(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * .8, 7, fs * .8, i, "ink")
                else: pen.rect(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * .8, 7, fs * .8, fill=SERIES[i % 5])
                ang -= sw_
            return
        if kind == "sparkline":
            for s in ser[:1]:
                v = s["values"]; n = len(v)
                pts = [(2 + i * (w - 4) / max(1, n - 1), Y(x)) for i, x in enumerate(v)]
                pen.poly(pts, stroke="accent", sw=1.2, close=False); pen.ellipse(pts[-1][0], pts[-1][1], 1.8, 1.8, fill="accent")
            return
        for val in _ticks(mn, mx):
            yy = Y(val)
            pen.line(ml, yy, ml + PW, yy, "rule", ctx.th.hair); pen.text(ml - 3, yy + fs * .35, ("%g" % round(val, 2)), ctx.f_body, fs, "muted", "r")
        pen.line(ml, mt, ml, mt + PH, "muted", .8); pen.line(ml, mt + PH, ml + PW, mt + PH, "muted", .8)
        n = len(ser) if kind == "box" else max(len(labels), max([len(s.get("values", [])) for s in ser] or [0]))
        if kind == "box": labels = [s.get("name", "") for s in ser]
        slot = PW / max(1, n)
        for i in range(n):
            lt = T.fallback(str(labels[i]) if i < len(labels) else str(i + 1))[:14]
            tw = pdfmetrics.stringWidth(lt, ctx.f_body, fs)
            f2 = fs if tw <= slot - 2 else max(4.5, fs * (slot - 2) / tw)
            pen.text(ml + slot * (i + .5), mt + PH + fs * 1.4, lt, ctx.f_body, f2, "ink", "c")
        if b.get("axes", {}).get("y", {}).get("label"): pen.text(ml + 2, mt + fs, T.fallback(b["axes"]["y"]["label"]), ctx.f_body, fs, "muted")
        if kind == "bar":
            k = max(1, len(ser)); bw = slot * 0.7 / k
            for si, s in enumerate(ser):
                for i, v in enumerate(s["values"]):
                    if v is None: continue
                    x = ml + slot * i + slot * .15 + si * bw; fill(pen, x, Y(max(v, mn)), bw, max(0.5, Y(mn) - Y(max(v, mn))), si)
        elif kind == "stacked":
            bw = slot * 0.6
            for i in range(n):
                acc = 0
                for si, s in enumerate(ser):
                    v = s["values"][i] if i < len(s["values"]) else 0
                    fill(pen, ml + slot * i + slot * .2, Y(acc + v), bw, max(.5, Y(acc) - Y(acc + v)), si); acc += v
        elif kind == "line":
            for si, s in enumerate(ser):
                pts = [(ml + slot * (i + .5), Y(v)) for i, v in enumerate(s["values"]) if v is not None]
                pen.poly(pts, stroke="ink" if patterns else SERIES[si % 5], sw=1.3, close=False, dash=[[], [3, 2], [1, 2], [5, 2, 1, 2], [2, 2]][si % 5] if patterns else None)
                for (x, y) in pts: pen.ellipse(x, y, 1.8, 1.8, fill="ink" if patterns else SERIES[si % 5])
        elif kind == "box":
            bw = slot * .45
            for i, s in enumerate(ser):
                v = sorted(s["values"]) if len(s["values"]) != 5 else s["values"]; x = ml + slot * (i + .5)
                mn_, q1, md, q3, mx_ = v[0], v[1], v[2], v[3], v[-1]
                pen.line(x, Y(mx_), x, Y(mn_), "ink", .8); pen.rect(x - bw / 2, Y(q3), bw, Y(q1) - Y(q3), fill="accent.soft", stroke="ink", sw=.8)
                pen.line(x - bw / 2, Y(md), x + bw / 2, Y(md), "ink", 1.4)
                for yy in (mn_, mx_): pen.line(x - bw / 4, Y(yy), x + bw / 4, Y(yy), "ink", .8)
        for an in b.get("annotate", []):
            at = an.get("at"); idx = labels.index(at) if at in labels else (int(at) if isinstance(at, int) and at < n else None)
            if idx is not None:
                x = ml + slot * (idx + .5); pen.line(x, mt, x, mt + PH, "danger", .8, [2, 2]); pen.text(x + 2, mt + fs, T.fallback(an.get("text", "")), ctx.f_bold, fs, "danger")
    body = Item(H, draw, w)
    return vstack([title, legend, body], ctx.sp(0.25))


def _clip_node(cx, cy, hw, hh, shape, tx, ty, margin=0.0):
    """Point where the ray from node centre (cx,cy) towards (tx,ty) leaves the node outline (+margin)."""
    dx, dy = tx - cx, ty - cy
    if dx == 0 and dy == 0: return cx, cy
    if shape == "decision": t = 1.0 / (abs(dx) / hw + abs(dy) / hh)
    elif shape == "ellipse": t = 1.0 / math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2)
    else: t = min(hw / abs(dx) if dx else 1e9, hh / abs(dy) if dy else 1e9)
    d = math.hypot(dx, dy); t = t + margin / d
    return cx + dx * t, cy + dy * t


# ------------------------------------------------------------------ graph (layered / radial / grid / seeded force)
def _node_item(ctx, nd, maxw):
    from reportlab.pdfbase import pdfmetrics
    shape = nd.get("shape", "box")
    pw = ctx.sp(1.1)
    sz = ctx.size(-0.5)
    nat = max([pdfmetrics.stringWidth(x, ctx.f_body, sz) for x in T.plain(nd.get("label", nd["id"])).split("\n")] + [0]) * 1.08
    if len(T.plain(nd.get("label", nd["id"]))) > 18: nat = min(nat, maxw * 0.62)
    w_ = min(maxw, max(nat, 10 * MM) + 2 * pw)
    t2 = ctx.text(nd.get("label", nd["id"]), w_ - 2 * pw, align="center", size=-0.5)
    h = t2.h + 2 * pw + (ctx.sp(0.8) if shape == "decision" else 0)
    return w_ + (ctx.sp(2) if shape == "decision" else 0), h, t2, shape, nd


def b_graph(ctx, b, w):
    nodes, edges = b["nodes"], b.get("edges", [])
    idx = {n["id"]: i for i, n in enumerate(nodes)}
    its = [_node_item(ctx, n, w * 0.46) for n in nodes]
    lay = (b.get("layout") or {}).get("mode", "layered"); rd = b.get("rankdir", "TB"); n = len(nodes)
    es = [(idx[e["from"]], idx[e["to"]], e) for e in edges if e["from"] in idx and e["to"] in idx]
    pos = {}
    if lay == "layered":
        rank = [0] * n
        for _ in range(n):                        # longest-path ranking, cycle-safe via iteration cap
            for a, c, _e in es:
                if a != c and rank[c] < rank[a] + 1 and rank[a] + 1 < n: rank[c] = rank[a] + 1
        layers = {}
        for i in range(n): layers.setdefault(rank[i], []).append(i)
        for _ in range(3):                         # barycenter sweeps
            for r in sorted(layers)[1:]:
                layers[r].sort(key=lambda i: (sum(pos.get(a, (0, 0))[0] for a, c, _e in es if c == i and a in pos) / max(1, sum(1 for a, c, _e in es if c == i and a in pos)), i))
                for k, i in enumerate(layers[r]): pos[i] = (k, r)
            for k, i in enumerate(layers.get(0, [])): pos[i] = (k, 0)
        for r in layers:
            for k, i in enumerate(layers[r]): pos[i] = (k, r)
        nl = max(layers) + 1; wid = max(len(v) for v in layers.values())
        gx, gy = ctx.sp(2.0), max(ctx.sp(5.0), 18.0)
        if rd == "TB":
            cellw = (w - gx * (wid - 1)) / wid; rh = {r: max(its[i][1] for i in layers[r]) for r in layers}
            ys = {}; y = 0
            for r in sorted(layers): ys[r] = y; y += rh[r] + gy
            H = y - gy
            coords = {i: ((pos[i][0] + .5 + (wid - len(layers[pos[i][1]])) / 2) * (cellw + gx) - gx / 2, ys[pos[i][1]] + rh[pos[i][1]] / 2) for i in range(n)}
        else:
            cw = {r: max(its[i][0] for i in layers[r]) for r in layers}; tot = sum(cw.values()) + gx * (nl - 1)
            sc = min(1, w / tot); xs = {}; x = 0
            for r in sorted(layers): xs[r] = x; x += cw[r] * sc + gx * sc
            hh = max(sum(its[i][1] for i in layers[r]) + gy * (len(layers[r]) - 1) for r in layers); H = hh
            coords = {}
            for r in layers:
                col_h = sum(its[i][1] for i in layers[r]) + gy * (len(layers[r]) - 1); yy = (hh - col_h) / 2
                for i in layers[r]: coords[i] = (xs[r] + cw[r] * sc / 2, yy + its[i][1] / 2); yy += its[i][1] + gy
    else:
        H = parse_len(b["height"], em=ctx.body) if b.get("height") else min(w * 0.8, 90 * MM)
        if lay == "radial":
            coords = {i: (w / 2 + (w / 2 - its[i][0] / 2) * math.cos(2 * math.pi * i / n - math.pi / 2) * (1 if n > 1 else 0),
                          H / 2 + (H / 2 - its[i][1] / 2) * math.sin(2 * math.pi * i / n - math.pi / 2) * (1 if n > 1 else 0)) for i in range(n)}
        elif lay == "grid":
            cols = math.ceil(math.sqrt(n)); rows = math.ceil(n / cols)
            coords = {i: ((i % cols + .5) * w / cols, (i // cols + .5) * H / rows) for i in range(n)}
        else:  # seeded force-directed
            rnd = random.Random(b.get("seed", 1)); P = [[rnd.random() * w, rnd.random() * H] for _ in range(n)]
            k = math.sqrt(w * H / max(1, n)) * 0.7
            for it in range(200):
                disp = [[0.0, 0.0] for _ in range(n)]
                for i in range(n):
                    for j in range(i + 1, n):
                        dx, dy = P[i][0] - P[j][0], P[i][1] - P[j][1]; d = math.hypot(dx, dy) or .01; f = k * k / d
                        disp[i][0] += dx / d * f; disp[i][1] += dy / d * f; disp[j][0] -= dx / d * f; disp[j][1] -= dy / d * f
                for a, c, _e in es:
                    dx, dy = P[a][0] - P[c][0], P[a][1] - P[c][1]; d = math.hypot(dx, dy) or .01; f = d * d / k
                    disp[a][0] -= dx / d * f; disp[a][1] -= dy / d * f; disp[c][0] += dx / d * f; disp[c][1] += dy / d * f
                t = (1 - it / 200.0) * w / 10
                for i in range(n):
                    d = math.hypot(*disp[i]) or .01
                    P[i][0] = min(w - its[i][0] / 2, max(its[i][0] / 2, P[i][0] + disp[i][0] / d * min(d, t)))
                    P[i][1] = min(H - its[i][1] / 2, max(its[i][1] / 2, P[i][1] + disp[i][1] / d * min(d, t)))
            coords = {i: tuple(P[i]) for i in range(n)}
    def draw(pen):
        for a, c, e in es:
            (x1, y1), (x2, y2) = coords[a], coords[c]
            if a == c: continue
            p1 = _clip_node(x1, y1, its[a][0] / 2, its[a][1] / 2, its[a][3], x2, y2, 0.8)
            p2 = _clip_node(x2, y2, its[c][0] / 2, its[c][1] / 2, its[c][3], x1, y1, 1.2)
            dash = {"dashed": [3, 2], "dotted": [1, 2]}.get(e.get("kind"))
            pen.arrow(*p1, *p2, "ink", 1.1, 6.5, dash)
            if e.get("label"):
                mx, my = (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2; fs = ctx.size(-1.5)
                ln = math.hypot(p2[0] - p1[0], p2[1] - p1[1]) or 1
                nx, ny = -(p2[1] - p1[1]) / ln, (p2[0] - p1[0]) / ln          # unit normal; offset label beside the line
                side = 1 if nx >= 0 else -1
                tw = pdfmetrics.stringWidth(T.fallback(e["label"]), ctx.f_body, fs)
                lx, ly = mx + side * nx * (tw / 2 + 3), my + side * ny * (fs * .6 + 2)
                pen.text(lx, ly + fs * .3, T.fallback(e["label"]), ctx.f_bold, fs, "muted", "c")
        for i, (nw, nh, t2, shape, nd) in enumerate(its):
            x, y = coords[i]; tc = tone_c(ctx, nd.get("tone", "accent"))
            if shape == "decision": pen.poly([(x, y - nh / 2), (x + nw / 2, y), (x, y + nh / 2), (x - nw / 2, y)], fill=tc + ".soft", stroke=tc, sw=1.0)
            elif shape == "ellipse": pen.ellipse(x, y, nw / 2, nh / 2, fill=tc + ".soft", stroke=tc, sw=1.0)
            elif shape == "note": pen.rect(x - nw / 2, y - nh / 2, nw, nh, fill="mark", stroke="rule", sw=.6)
            else: pen.rect(x - nw / 2, y - nh / 2, nw, nh, fill=tc + ".soft", stroke=tc, sw=1.0, r=(ctx.th.radius * 3 if shape == "round" else ctx.th.radius))
            t2.draw(pen.sub(x - t2.w / 2 if t2.w else x - nw / 2 + ctx.sp(1.1), y - t2.h / 2))
    return Item(H, draw, w)


# ------------------------------------------------------------------ tree / mindmap
# ------------------------------------------------------------------ tree / mindmap / spider (nested JSON)
SPIDER = ["accent", "warn", "ok", "danger", "muted"]
_BRANCH_DASH = [None, [5, 2], [1.2, 2], [6, 2, 1.2, 2], [2.5, 2.5]]     # branch identity without colour (mono / ink-saver)


def _from_data(d, title=""):
    """Nested JSON (dict/list/scalars) -> {label, children} tree."""
    def kids(v):
        if isinstance(v, dict):
            if "label" in v and ("children" in v or len(v) <= 2): return [v]
            return [{"label": str(k), "children": kids(x)} for k, x in v.items()]
        if isinstance(v, list):
            out = []
            for x in v:
                if isinstance(x, dict) and "label" in x: out.append(x)
                elif isinstance(x, (dict, list)): out += kids(x)
                else: out.append({"label": str(x)})
            return out
        return [] if v in (None, "") else [{"label": str(v)}]
    if isinstance(d, dict) and "label" in d: return d
    if isinstance(d, dict) and len(d) == 1:
        (k, v), = d.items(); return {"label": str(k), "children": kids(v)}
    return {"label": title or "Topic", "children": kids(d)}


def tree_of(b):
    return b["root"] if b.get("root") is not None else _from_data(b.get("data"), T.plain(b.get("title") or ""))


def _depth(n, d=1): return max([_depth(c, d + 1) for c in n.get("children", [])] or [d])
def _leaves(n): return sum(_leaves(c) for c in n["children"]) if n.get("children") else 1


def _trim(n, d, maxd):
    kids = n.get("children", []) if d < maxd else []
    return {"label": n.get("label", ""), "text": n.get("text"), "children": [_trim(c, d + 1, maxd) for c in kids]}


def b_tree(ctx, b, w):
    root = tree_of(b)
    mode = (b.get("layout") or {}).get("mode") or ("indented" if b["type"] == "tree" else "sides")
    if mode == "balloon": mode = "sides"
    if mode == "indented": return _tree_indented(ctx, b, root, w)
    return b_spider(ctx, b, w, root, mode)


def _tree_indented(ctx, b, root, w):
    rows = []
    def rec(n, d):
        rows.append((d, n))
        for c in n.get("children", []): rec(c, d + 1)
    rec(root, 0)
    ind = ctx.sp(2.0); its = []
    for d, n in rows:
        mk = "<b>%s</b>" % ctx.m(n["label"]) if d == 0 else ctx.m(n["label"])
        if n.get("text"): mk += " — <font color=\"%s\">%s</font>" % (ctx.th.hex("muted"), ctx.m(n["text"]))
        its.append((d, ctx.text(mk, w - d * ind - ctx.sp(1.5), raw=True, size=None if d < 2 else -0.5)))
    gap = ctx.sp(ctx.th.list_gap * 0.7); ys, y = [], 0
    for d, it in its: ys.append(y); y += it.h + gap
    parent = {}
    stack = []
    for i, (d, n) in enumerate(rows):
        stack = stack[:d]; parent[i] = stack[-1] if stack else None; stack.append(i)
    def draw(pen):
        for i, (d, it) in enumerate(its):
            x = d * ind
            if parent[i] is not None:
                px = (its[parent[i]][0]) * ind + ctx.sp(0.5); pen.line(px, ys[parent[i]] + its[parent[i]][1].h, px, ys[i] + ctx.body * .6, "rule", .8); pen.line(px, ys[i] + ctx.body * .6, x + ctx.sp(0.9), ys[i] + ctx.body * .6, "rule", .8)
            pen.ellipse(x + ctx.sp(1.0), ys[i] + ctx.body * .6, 1.6, 1.6, fill="accent")
            it.draw(pen.sub(x + ctx.sp(1.5), ys[i]))
    return Item(max(0, y - gap), draw, w)


def b_spider(ctx, b, w, root=None, mode=None):
    root = root if root is not None else tree_of(b)
    mode = mode or (b.get("layout") or {}).get("mode") or "sides"
    if mode == "balloon": mode = "sides"
    root = _trim(root, 1, int(b.get("maxDepth", 5)))
    D = _depth(root) - 1
    if D < 1: return ctx.text(root["label"], w, bold=True, align="center")
    if mode == "radial": return _spider_radial(ctx, b, w, root, D)
    res = _spider_sides(ctx, b, w, root, D)
    return res if res is not None else _tree_indented(ctx, b, root, w)      # too narrow for two sides -> readable outline


def _fit_word(ctx, label, font, sz, avail):
    """shrink the label font until its longest word fits the box (never break mid-word)"""
    words = T.plain(label).split() or [""]
    floor = max(ctx.minfont, sz * 0.66)
    while sz > floor and max(pdfmetrics.stringWidth(x, font, sz) for x in words) > avail: sz *= 0.95
    return sz


def _lvl_size(ctx, lvl):
    return float(ctx.size(-0.3 if lvl == 1 else (-1.0 if lvl == 2 else -1.6)))


def _spider_sides(ctx, b, w, root, D):
    gx = ctx.sp(1.7); padx = ctx.sp(0.7); pady = ctx.sp(0.45); vgap = ctx.sp(0.8)
    rsz = float(ctx.size(0.2)); rootw = min(w * 0.27, max(24 * MM, pdfmetrics.stringWidth(T.plain(root["label"]), ctx.f_bold, rsz) + 2 * padx))
    side_w = (w - rootw) / 2 - gx
    level_w = (side_w - gx * (D - 1)) / D
    if level_w < 20 * MM: return None
    def measure(n, lvl, side):
        sz = _lvl_size(ctx, lvl)
        nat = max([pdfmetrics.stringWidth(x, ctx.f_bold if lvl == 1 else ctx.f_body, sz) for x in T.plain(n["label"]).split("\n")] + [0]) * 1.12 + 2 * padx
        bw = min(level_w, max(nat, 12 * MM))
        al = "center" if lvl == 1 else ("left" if side > 0 else "right")
        sz = _fit_word(ctx, n["label"], ctx.f_bold if lvl == 1 else ctx.f_body, sz, bw - 2 * padx - 1)
        txt = ctx.text(n["label"], bw - 2 * padx, size=sz, bold=(lvl == 1), align=al)
        kids = [measure(c, lvl + 1, side) for c in n.get("children", [])]
        nh = txt.h + 2 * pady
        return {"n": n, "lvl": lvl, "bw": bw, "nh": nh, "txt": txt, "kids": kids, "sh": max(nh + vgap, sum(k["sh"] for k in kids))}
    branches = [measure(c, 1, 1) for c in root.get("children", [])]
    left, right, lt, rt = [], [], 0.0, 0.0
    for i, m in enumerate(branches):
        if rt <= lt: right.append(i); rt += m["sh"]
        else: left.append(i); lt += m["sh"]
    left_m = [measure(root["children"][i], 1, -1) for i in left]; right_m = [branches[i] for i in right]
    root_txt = ctx.text(root["label"], rootw - 2 * padx, size=rsz, bold=True, align="center", color="paper")
    H = max(lt, rt, root_txt.h + 4 * pady) + vgap
    cx = w / 2; recs = []
    def xin(side, lvl): return cx + side * (rootw / 2 + gx + (lvl - 1) * (level_w + gx))
    def place(m, ytop, side, color):
        if m["kids"]:
            yy, cs = ytop, []
            for k in m["kids"]: cs.append(place(k, yy, side, color)); yy += k["sh"]
            cy = (cs[0] + cs[-1]) / 2
        else: cy = ytop + m["sh"] / 2
        x_in = xin(side, m["lvl"]); m["bx"] = x_in if side > 0 else x_in - m["bw"]; m["cy"] = cy; m["side"] = side; m["color"] = color
        recs.append(m); return cy
    for ms, side, tot in ((right_m, 1, rt), (left_m, -1, lt)):
        y = (H - tot) / 2
        for m in ms:
            color = SPIDER[(branches.index(m) if side > 0 else left[left_m.index(m)]) % len(SPIDER)]
            place(m, y, side, color); y += m["sh"]
    def draw(pen):
        hy = H / 2
        for m in recs:                                             # connectors
            sw = max(0.8, 2.4 - 0.6 * m["lvl"])
            if m["lvl"] == 1:
                x1 = cx + m["side"] * rootw / 2; y1 = hy
            else:
                par = m["parent"]; x1 = par["bx"] + par["bw"] if m["side"] > 0 else par["bx"]; y1 = par["cy"]
            x2 = m["bx"] if m["side"] > 0 else m["bx"] + m["bw"]
            pen.curve(x1, y1, x2, m["cy"], m["color"], sw, _BRANCH_DASH[SPIDER.index(m["color"]) % 5] if ctx.th.patterns else None)
        pen.rect(cx - rootw / 2, hy - root_txt.h / 2 - pady * 1.4, rootw, root_txt.h + pady * 2.8, fill="accent", r=ctx.th.radius * 4)
        root_txt.draw(pen.sub(cx - rootw / 2 + padx, hy - root_txt.h / 2))
        for m in recs:
            if m["lvl"] == 1:
                pen.rect(m["bx"], m["cy"] - m["nh"] / 2, m["bw"], m["nh"], fill=m["color"] + ".soft", stroke=m["color"], sw=1.0, r=ctx.th.radius * 2.5)
            else:
                pen.line(m["bx"], m["cy"] + m["nh"] / 2, m["bx"] + m["bw"], m["cy"] + m["nh"] / 2, m["color"] + ".mid", 0.9)
            m["txt"].draw(pen.sub(m["bx"] + padx, m["cy"] - m["txt"].h / 2))
    for m in recs:                                                 # parent links for connectors
        for k in m["kids"]: k["parent"] = m
    return Item(H, draw, w)


def _spider_radial(ctx, b, w, root, D):
    H = min(w * 0.95, 160 * MM); cx, cy = w / 2, H / 2
    padx = ctx.sp(0.6); pady = ctx.sp(0.4)
    bwmax = [w * 0.24, w * 0.22, w * 0.2, w * 0.18, w * 0.16]
    Rmax = min(w, H) / 2 - ctx.body * 1.2
    nodes = []
    def lay(n, lvl, a0, a1, color, parent):
        mid = (a0 + a1) / 2
        sz = _lvl_size(ctx, lvl)
        nat = pdfmetrics.stringWidth(T.plain(n["label"]), ctx.f_bold if lvl == 1 else ctx.f_body, sz) * 1.1 + 2 * padx
        bw = min(bwmax[min(lvl - 1, 4)], max(nat, 11 * MM))
        sz = _fit_word(ctx, n["label"], ctx.f_bold if lvl == 1 else ctx.f_body, sz, bw - 2 * padx - 1)
        txt = ctx.text(n["label"], bw - 2 * padx, size=sz, bold=lvl == 1, align="center")
        r = Rmax * (0.30 + 0.70 * (lvl - 1) / max(1, D - 1)) if D > 1 else Rmax * 0.65
        rec = {"n": n, "lvl": lvl, "x": cx + r * math.cos(mid) * 1.08, "y": cy + r * math.sin(mid), "bw": bw, "txt": txt, "color": color, "parent": parent}
        rec["x"] = min(max(rec["x"], bw / 2 + 1), w - bw / 2 - 1); rec["y"] = min(max(rec["y"], txt.h / 2 + pady + 1), H - txt.h / 2 - pady - 1)
        nodes.append(rec)
        tot = sum(_leaves(c) for c in n.get("children", [])) or 1; a = a0
        for c in n.get("children", []):
            span = (a1 - a0) * _leaves(c) / tot; lay(c, lvl + 1, a, a + span, color, rec); a += span
    tot = sum(_leaves(c) for c in root["children"]) or 1; a = -math.pi / 2
    for i, c in enumerate(root["children"]):
        span = 2 * math.pi * _leaves(c) / tot; lay(c, 1, a, a + span, SPIDER[i % len(SPIDER)], None); a += span
    rsz = float(ctx.size(0.2)); rw = min(w * 0.26, max(24 * MM, pdfmetrics.stringWidth(T.plain(root["label"]), ctx.f_bold, rsz) + 2 * padx))
    rtxt = ctx.text(root["label"], rw - 2 * padx, size=rsz, bold=True, align="center", color="paper")
    def draw(pen):
        for m in nodes:
            px, py = (m["parent"]["x"], m["parent"]["y"]) if m["parent"] else (cx, cy)
            pen.line(px, py, m["x"], m["y"], m["color"] + ".mid" if m["lvl"] > 1 else m["color"], max(0.8, 2.4 - 0.6 * m["lvl"]))
        pen.rect(cx - rw / 2, cy - rtxt.h / 2 - pady * 1.4, rw, rtxt.h + pady * 2.8, fill="accent", r=ctx.th.radius * 4)
        rtxt.draw(pen.sub(cx - rw / 2 + padx, cy - rtxt.h / 2))
        for m in nodes:
            bh = m["txt"].h + 2 * pady
            pen.rect(m["x"] - m["bw"] / 2, m["y"] - bh / 2, m["bw"], bh, fill=m["color"] + ".soft" if m["lvl"] == 1 else "paper",
                     stroke=m["color"] if m["lvl"] == 1 else m["color"] + ".mid", sw=1.0 if m["lvl"] == 1 else 0.7, r=ctx.th.radius * 2.5)
            m["txt"].draw(pen.sub(m["x"] - m["bw"] / 2 + padx, m["y"] - m["txt"].h / 2))
    return Item(H, draw, w)


# ------------------------------------------------------------------ canvas & shapes
ICONS = {"star": "★", "check": "✓", "cross": "✗", "warn": "⚠", "pencil": "✎", "arrow": "→", "bulb": "☀", "heart": "♥", "info": "i", "flag": "⚑"}


def b_canvas(ctx, b, w):
    norm = b.get("units") == "norm"
    cw = parse_len(b.get("width"), pct=w, em=ctx.body, default=w)
    cw = min(cw, w)
    ch = parse_len(b.get("height"), em=ctx.body, default=cw * 0.6)
    def L(v, axis):
        if v is None: return None
        if norm: return float(v) * (cw if axis == "x" else ch)
        return parse_len(v, pct=(cw if axis == "x" else ch), em=ctx.body, default=0)
    shapes = b["shapes"]; byid = {s.get("id"): s for s in shapes if s.get("id")}
    def box_of(s):
        x, y = L(s.get("x"), "x") or 0, L(s.get("y"), "y") or 0
        ww, hh = L(s.get("w"), "x") or 0, L(s.get("h"), "y") or 0
        return x, y, ww, hh
    def anchor(ref):
        sid, _, side = ref.replace(":", ".").partition(".")
        s = byid.get(sid)
        if not s: return (0, 0)
        x, y, ww, hh = box_of(s)
        return {"top": (x + ww / 2, y), "bottom": (x + ww / 2, y + hh), "left": (x, y + hh / 2), "right": (x + ww, y + hh / 2)}.get(side, (x + ww / 2, y + hh / 2))
    def draw(pen):
        pen.rect(0, 0, cw, ch, stroke="rule", sw=ctx.th.hair)
        order = sorted(shapes, key=lambda s: 0 if (s.get("style") or {}).get("layer") == "behind" else 1)
        for s in order:
            st = s.get("style") or {}; t = s["type"]
            x, y, ww, hh = box_of(s)
            fill = st.get("fill"); stroke = st.get("stroke", "ink" if not fill else None); sw = parse_len(st.get("strokeWidth", "0.5pt"), default=0.5)
            if st.get("tone"): fill = fill or tone_c(ctx, st["tone"]) + ".soft"; stroke = stroke or tone_c(ctx, st["tone"])
            dash = [float(q) for q in st["dash"].split()] if st.get("dash") else None
            c = pen.c; c.saveState()
            if st.get("opacity") is not None: c.setFillAlpha(float(st["opacity"])); c.setStrokeAlpha(float(st["opacity"]))
            if st.get("rotate"): c.translate(pen.x + x + ww / 2, pen.y - y - hh / 2); c.rotate(-st["rotate"]); p2 = Pen(c, -ww / 2, hh / 2, pen.th, pen.stats); x0 = y0 = 0
            else: p2 = pen; x0, y0 = x, y
            rad = float(st.get("radius", 2)) * MM
            if t in ("rect", "roundRect", "banner", "ribbon", "badge", "stamp", "highlighter", "bracket", "brace"):
                if t == "highlighter": fill = fill or "mark"; stroke = None
                p2.rect(x0, y0, ww, hh, fill=fill, stroke=stroke, sw=sw, r=rad if t in ("roundRect", "badge", "banner", "ribbon") else 0, dash=dash)
                if t in ("bracket", "brace"): p2.line(x0, y0, x0, y0 + hh, "ink", sw * 2)
            elif t == "ellipse": p2.ellipse(x0 + ww / 2, y0 + hh / 2, ww / 2, hh / 2, fill=fill, stroke=stroke, sw=sw, dash=dash)
            elif t in ("line", "arrow"):
                x2, y2 = L(s.get("x2"), "x") or 0, L(s.get("y2"), "y") or 0
                (p2.arrow(x, y, x2, y2, stroke or "ink", sw, dash=dash, both=s.get("heads") == "both") if t == "arrow" else p2.line(x, y, x2, y2, stroke or "ink", sw, dash))
            elif t in ("polyline", "polygon"):
                pts = [(a * cw, b_ * ch) if norm else (a * MM, b_ * MM) for a, b_ in s.get("points", [])]
                if len(pts) > 1: p2.poly(pts, fill=fill if t == "polygon" else None, stroke=stroke or "ink", sw=sw, close=(t == "polygon"), dash=dash)
            elif t == "connector":
                a, z = anchor(s["from"]), anchor(s["to"]); route = s.get("route", "straight")
                if route == "orthogonal": mid = (a[0] + z[0]) / 2; pts = [a, (mid, a[1]), (mid, z[1]), z]; p2.poly(pts, stroke=stroke or "ink", sw=sw, close=False)
                else: p2.arrow(*a, *z, stroke or "ink", sw, dash=dash, both=s.get("heads") == "both")
                if s.get("route") == "orthogonal" and s.get("heads") != "none": p2.arrow(mid, z[1], z[0], z[1], stroke or "ink", sw)
            elif t == "icon": p2.text(x0 + ww / 2, y0 + (hh or ctx.body * 1.5), T.fallback(ICONS.get(s.get("name"), "•")), ctx.f_bold, max(hh, ctx.body * 1.5) * .9, stroke or "accent", "c")
            elif t == "image" and s.get("asset"):
                from reportlab.lib.utils import ImageReader
                import io
                try: c.drawImage(ImageReader(io.BytesIO(ctx.project.asset_bytes(s["asset"]))), pen.x + x, pen.y - y - hh, ww, hh, mask="auto")
                except Exception as e: raise SmgenError("canvas image: %s" % e, 5, "E_ASSET_MISSING")
            if s.get("text") is not None or t in ("banner", "ribbon", "badge", "stamp", "watermark"):
                tt = T.plain(s.get("text", ""))
                sz = ctx.size(s.get("size")) if s.get("size") else ctx.size(None)
                if t == "watermark": c.setFillAlpha(0.12); sz = ctx.size(4)
                col = st.get("color") or ("paper" if fill and fill in ("accent", "ink") else "ink")
                p2.text(x0 + (ww / 2 if ww else 0), y0 + (hh / 2 + sz * .33 if hh else sz), T.fallback(tt), ctx.f_bold if t in ("banner", "badge", "stamp") else ctx.f_body, sz, col, "c" if ww else "l")
            c.restoreState()
    return Item(ch, draw, cw)


BUILDERS.update({"timeline": b_timeline, "cycle": b_cycle, "venn": b_venn, "quadrant": b_quadrant, "chart": b_chart, "graph": b_graph,
                 "tree": b_tree, "mindmap": b_tree, "spider": b_spider, "canvas": b_canvas})
