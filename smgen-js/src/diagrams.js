// diagrams.js — timeline, cycle, venn, quadrant, chart, graph, tree/mindmap/spider, canvas (deterministic).
import * as pdf from "./pdf.js";
import * as T from "./text.js";
import { parseLen, MM, SmgenError } from "./core.js";
import { Item, vstack, Pen } from "./gfx.js";
import { BUILDERS } from "./blocks.js";
import { loadImage } from "./image.js";
import { has, sum, maxOf, minOf, pyRound, fmtG, pyStr, PyRandom, isObj, isStr, isNum, splitWs, sortedBy } from "./util.js";

const sw = pdf.stringWidth;
const SERIES = ["accent", "warn", "ok", "danger", "muted"];
const toneC = (ctx, tone) => ctx.th.tone(tone || "accent");
function num(v) { if (typeof v === "number") return v; const m = /-?\d+(\.\d+)?/.exec(String(v).replace(/,/g, "")); return m ? parseFloat(m[0]) : null; }

// ------------------------------------------------------------------ timeline
function b_timeline(ctx, b, w) {
  const ev = b.events, lanes = b.lanes;
  if (lanes) {
    const parts = [], vals = ev.map((e) => num(e.at));
    for (const ln of lanes) {
      const sub = Object.assign({}, b); sub.lanes = null; sub.events = ev.filter((e) => e.lane === ln);
      if (!sub.events.length) continue;
      parts.push(ctx.text(ln, w, { bold: true, color: "muted", size: -1.0 }), timelineOne(ctx, sub, w, vals));
    }
    return vstack(parts, ctx.sp(0.3));
  }
  return timelineOne(ctx, b, w, ev.map((e) => num(e.at)));
}
function timelineOne(ctx, b, w) {
  const ev = b.events, n = ev.length, orient = b.orient || "h", scale = b.scale || "ordinal";
  if (orient === "v") {
    const dw = Math.max(ctx.sp(5), maxOf(ev.map((e) => sw(T.fallback(pyStr(e.at)), ctx.f_bold, ctx.body))) + ctx.sp(0.6)), rows = [];
    for (const e of ev) rows.push([e, vstack([ctx.text(e.label, w - dw - ctx.sp(1.4), { bold: true }), e.text ? ctx.text(e.text, w - dw - ctx.sp(1.4), { size: -0.5 }) : null], 0)]);
    const gap = ctx.sp(0.6), ys = []; let y = 0; for (const [, bd] of rows) { ys.push(y); y += bd.h + gap; }
    const draw = (pen) => {
      const xl = dw + ctx.sp(0.5); pen.line(xl, 0, xl, y - gap, "accent", 1.2);
      rows.forEach(([e, bd], i) => {
        const yy = ys[i]; pen.text(dw, yy + ctx.asc(ctx.body), T.fallback(pyStr(e.at)), ctx.f_bold, ctx.body, "muted", "r");
        pen.ellipse(xl, yy + ctx.body * 0.6, 2.6, 2.6, { fill: toneC(ctx, e.tone || "accent"), stroke: "paper", sw: 1 }); bd.draw(pen.sub(xl + ctx.sp(0.7), yy));
      });
    };
    return new Item(Math.max(0, y - gap), draw, w);
  }
  let vals = scale !== "ordinal" ? ev.map((e) => num(e.at)) : [null];
  const lin = scale !== "ordinal" && vals.every((v) => v !== null) && n > 1 && Math.max(...vals) > Math.min(...vals);
  if (lin && scale === "log") vals = vals.map((v) => Math.log10(Math.max(v, 1e-9)));
  const pad = ctx.sp(2); let xs, bw, lo, hi;
  if (lin) { lo = Math.min(...vals); hi = Math.max(...vals); xs = vals.map((v) => pad + ((v - lo) / (hi - lo)) * (w - 2 * pad)); bw = Math.min((w / n) * 1.9, 38 * MM); }
  else { const slot = w / n; xs = ev.map((_, i) => slot * (i + 0.5)); bw = slot - ctx.sp(0.3); }
  const cells = ev.map((e) => [ctx.text(e.label, bw, { bold: true, align: "center", size: bw < 22 * MM ? -0.5 : null }), e.text ? ctx.text(e.text, bw, { size: -1.0, align: "center" }) : null]);
  const evens = cells.filter((c, k) => !lin || k % 2 === 0), odds = cells.filter((c, k) => lin && k % 2 === 1);
  const top = maxOf(evens.map((c) => c[0].h), 0), axisY = top + ctx.sp(0.9) + 4, bands = b.bands || [];
  const below = maxOf(evens.map((c) => (c[1] ? c[1].h : 0)).concat(odds.map((c) => c[0].h + (c[1] ? c[1].h : 0)), [0]));
  const h = axisY + 6 + below + (bands.length ? ctx.sp(0.6) + ctx.body * 1.1 : 0);
  const draw = (pen) => {
    for (const bd of bands) {
      const f = num(bd.from), t = num(bd.to);
      if (lin && f !== null && t !== null) {
        const f2 = scale === "log" ? Math.log10(Math.max(f, 1e-9)) : f, t2 = scale === "log" ? Math.log10(Math.max(t, 1e-9)) : t;
        const x0 = pad + ((f2 - lo) / (hi - lo)) * (w - 2 * pad), x1 = pad + ((t2 - lo) / (hi - lo)) * (w - 2 * pad), by = h - ctx.body * 1.1;
        pen.rect(x0, by, Math.max(2, x1 - x0), ctx.body * 1.1, { fill: toneC(ctx, bd.tone || "accent") + ".soft", stroke: toneC(ctx, bd.tone || "accent") + ".mid", sw: 0.5 });
        pen.text((x0 + x1) / 2, by + ctx.body * 0.85, T.fallback(bd.label || ""), ctx.f_body, ctx.body * 0.7, "ink", "c");
      }
    }
    pen.line(0, axisY, w, axisY, "accent", 1.4);
    ev.forEach((e, i) => {
      const [lab, tx] = cells[i], x = xs[i], above = !lin || i % 2 === 0;
      pen.ellipse(x, axisY, 3, 3, { fill: toneC(ctx, e.tone || "accent"), stroke: "paper", sw: 1 });
      if (above) { lab.draw(pen.sub(x - bw / 2, axisY - 4 - lab.h)); if (tx) tx.draw(pen.sub(x - bw / 2, axisY + 5)); }
      else { lab.draw(pen.sub(x - bw / 2, axisY + 5)); if (tx) tx.draw(pen.sub(x - bw / 2, axisY + 5 + lab.h)); }
    });
  };
  return new Item(h, draw, w);
}

// ------------------------------------------------------------------ cycle
function clip(cx, cy, hw, hh, tx, ty) {
  const dx = tx - cx, dy = ty - cy; if (dx === 0 && dy === 0) return [cx, cy];
  const s = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9); return [cx + dx * s, cy + dy * s];
}
function b_cycle(ctx, b, w) {
  const nodes = b.nodes, n = nodes.length, bw = w * (n <= 4 ? 0.34 : n <= 6 ? 0.28 : 0.22), items = [];
  for (const nd of nodes) { const its = [ctx.text(nd.label, bw - 6, { bold: true, align: "center", size: n > 6 ? -0.5 : null })]; if (nd.text) its.push(ctx.text(nd.text, bw - 6, { size: -1.5, align: "center" })); items.push(vstack(its, 1)); }
  const bh = maxOf(items.map((i) => i.h)) + 8, H = Math.max(w * 0.75, bh * 2.4 + 20 * MM), cx = w / 2, cy = H / 2, rx = (w - bw) / 2, ry = (H - bh) / 2;
  const a0 = ((has(b, "startAngle") ? b.startAngle : -90) * Math.PI) / 180;
  const pos = nodes.map((_, i) => [cx + rx * Math.cos(a0 + (2 * Math.PI * i) / n), cy + ry * Math.sin(a0 + (2 * Math.PI * i) / n)]), loop = (b.arrows || "loop") === "loop";
  const draw = (pen) => {
    for (let i = 0; i < (loop ? n : n - 1); i++) {
      const j = (i + 1) % n, [x1, y1] = clip(pos[i][0], pos[i][1], bw / 2 + 2, bh / 2 + 2, pos[j][0], pos[j][1]), [x2, y2] = clip(pos[j][0], pos[j][1], bw / 2 + 3, bh / 2 + 3, pos[i][0], pos[i][1]);
      pen.arrow(x1, y1, x2, y2, "muted", 1.0, 5);
    }
    pos.forEach(([x, y], i) => { pen.rect(x - bw / 2, y - bh / 2, bw, bh, { fill: "accent.soft", stroke: "accent", sw: ctx.th.hair * 2, r: ctx.th.radius }); const it = items[i]; it.draw(pen.sub(x - bw / 2 + 3, y - it.h / 2)); });
    if (b.title) pen.text(cx, cy + ctx.body * 0.3, T.fallback(b.title), ctx.f_bold, ctx.size(0.5), "muted", "c");
  };
  return new Item(H, draw, w);
}

// ------------------------------------------------------------------ venn
function b_venn(ctx, b, w) {
  const sets = b.sets.slice(0, 3), k = sets.length, inter = b.intersections || [], r = Math.min(w / (k === 2 ? 3.0 : 2.7), 36 * MM), fs = ctx.size(-0.5);
  let H, cs;
  if (k === 2) { H = 2 * r + ctx.body * 1.8; cs = [[w / 2 - r * 0.55, r + ctx.body * 1.4], [w / 2 + r * 0.55, r + ctx.body * 1.4]]; }
  else { H = 3.0 * r + ctx.body * 1.8; const cy0 = r + ctx.body * 1.4; cs = [[w / 2 - r * 0.55, cy0], [w / 2 + r * 0.55, cy0], [w / 2, cy0 + r * 0.95]]; }
  const cols = ["accent", "warn", "ok"];
  const region = (idx) => { const pts = cs.filter((c, i) => idx.includes(i)); return [sum(pts.map((p) => p[0])) / pts.length, sum(pts.map((p) => p[1])) / pts.length]; };
  const lines = (items) => items.map((x) => T.fallback(T.plain(x)));
  const draw = (pen) => {
    cs.forEach(([x, y], i) => {
      if (ctx.th.patterns) { pen.c.saveState(); const p = pen.c.beginPath(); p.circle(pen.x + x, pen.y - y, r); pen.c.clipPath(p, 0, 0); pen.hatch(x - r, y - r, 2 * r, 2 * r, i, "muted"); pen.c.restoreState(); }
      else pen.ellipse(x, y, r, r, { fill: toneC(ctx, cols[i]), alpha: 0.28 });
      pen.ellipse(x, y, r, r, { stroke: toneC(ctx, cols[i]), sw: 1.2 });
    });
    sets.forEach((s, i) => {
      let ly = k === 2 || i < 2 ? cs[i][1] - r - 3 : cs[i][1] + r + ctx.body * 0.9;
      if (k === 3 && i === 2) ly = cs[i][1] + r + ctx.body;
      pen.text(cs[i][0], ly, T.fallback(s.label), ctx.f_bold, ctx.body, "ink", "c");
    });
    sets.forEach((s, i) => {
      const ox = k === 2 ? (i === 0 ? -r * 0.45 : r * 0.45) : (i === 0 ? -r * 0.55 : i === 1 ? r * 0.55 : 0), oy = k === 2 ? 0 : (i < 2 ? -r * 0.2 : r * 0.35), it = (s.items || []).slice(0, 7);
      lines(s.items || []).slice(0, 7).forEach((ln, n) => pen.text(cs[i][0] + ox, cs[i][1] + oy - 0.5 * fs * it.length + n * fs * 1.2 + fs * 0.8, ln, ctx.f_body, fs, "ink", "c"));
    });
    for (const itx of inter) {
      const idx = itx.of.map((x) => (typeof x === "number" ? x : Math.max(0, sets.findIndex((s) => s.label === x)))), [mx, my] = region(idx), its = (itx.items || []).slice(0, 7);
      lines(itx.items || []).slice(0, 7).forEach((ln, n) => pen.text(mx, my - 0.5 * fs * its.length + n * fs * 1.2 + fs * 0.8, ln, ctx.f_bold, fs, "ink", "c"));
    }
  };
  return new Item(H, draw, w);
}

// ------------------------------------------------------------------ quadrant
function b_quadrant(ctx, b, w) {
  const ax = b.axes || { x: ["low", "high"], y: ["low", "high"] }, H = Math.min(w * 0.85, 75 * MM), m = ctx.body * 1.6;
  const X0 = m, Y0 = ctx.body * 0.6, PW = w - m - 2, PH = H - m - ctx.body * 0.6, fs = ctx.size(-1.0), byq = { 1: [], 2: [], 3: [], 4: [] }, pts = [];
  for (const it of b.items || []) { if (it.xy) pts.push(it); else byq[it.q || 1].push(it); }
  const draw = (pen) => {
    for (const [q, [qx, qy]] of Object.entries({ 1: [1, 0], 2: [0, 0], 3: [0, 1], 4: [1, 1] })) {
      pen.rect(X0 + (qx * PW) / 2, Y0 + (qy * PH) / 2, PW / 2, PH / 2, { fill: (qx + qy) % 2 === 0 ? "accent.soft" : "paper", stroke: "rule", sw: ctx.th.hair * 2 });
      byq[q].forEach((it, n) => pen.text(X0 + (qx * PW) / 2 + PW / 4, Y0 + (qy * PH) / 2 + fs * 1.5 + n * fs * 1.4, T.fallback(it.label), ctx.f_body, fs, "ink", "c"));
    }
    for (const it of pts) { const x = X0 + it.xy[0] * PW, y = Y0 + (1 - it.xy[1]) * PH; pen.ellipse(x, y, 2.2, 2.2, { fill: "accent" }); pen.text(x + 4, y + fs * 0.35, T.fallback(it.label), ctx.f_body, fs, "ink"); }
    pen.arrow(X0 - 3, Y0 + PH + 3, X0 + PW, Y0 + PH + 3, "muted", 0.8, 4); pen.arrow(X0 - 3, Y0 + PH + 3, X0 - 3, Y0, "muted", 0.8, 4);
    pen.text(X0, Y0 + PH + m * 0.85, T.fallback(ax.x[0]), ctx.f_body, fs, "muted"); pen.text(X0 + PW, Y0 + PH + m * 0.85, T.fallback(ax.x[ax.x.length - 1]), ctx.f_body, fs, "muted", "r");
    const c = pen.c; c.saveState(); c.translate(pen.x + m * 0.55, pen.y - Y0 - PH); c.rotate(90); c.setFont(ctx.f_body, fs); c.setFillColor(pen.col("muted")); c.drawString(0, 0, T.fallback(ax.y[0])); c.drawRightString(PH, 0, T.fallback(ax.y[ax.y.length - 1])); c.restoreState();
  };
  return new Item(H, draw, w);
}

// ------------------------------------------------------------------ chart
function seriesOf(ctx, b) {
  let d = b.data;
  if (b.dataRef) {
    const rows = ctx.project.dataset(b.dataRef), keys = rows.length ? Object.keys(rows[0]) : [];
    d = { labels: rows.map((r) => r[keys[0]]), series: keys.slice(1).map((k) => ({ name: k, values: rows.map((r) => num(r[k])) })) };
  }
  if (Array.isArray(d)) {
    if (d.length && isObj(d[0])) d = { labels: d.map((x) => String(has(x, "label") ? x.label : has(x, "x") ? x.x : "")), series: [{ name: "", values: d.map((x) => (has(x, "value") ? x.value : x.y)) }] };
    else if (d.length && Array.isArray(d[0])) d = { labels: d.map((x) => String(x[0])), series: [{ name: "", values: d.map((x) => x[1]) }] };
    else d = { labels: d.map((_, i) => String(i + 1)), series: [{ name: "", values: d }] };
  }
  d = d || {};
  const labels = d.labels || []; let ser = b.series || d.series || [];
  if (ser.length && typeof ser[0] === "number") ser = [{ name: "", values: ser }];
  return [labels, ser, d];
}
function ticks(mn, mx) {
  const rng = mx - mn || 1, raw = rng / 4.0, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= raw); let t = Math.ceil(mn / step) * step; const out = [];
  while (t <= mx + 1e-9) { out.push(pyRound(t, 10)); t += step; }
  return out;
}
function niceMax(mn, mx) { const t = ticks(mn, mx); if (t.length && t[t.length - 1] >= mx - 1e-9) return t[t.length - 1]; const step = t.length > 1 ? t[t.length - 1] - t[t.length - 2] : mx - mn || 1; return (t.length ? t[t.length - 1] : mn) + step; }
function b_chart(ctx, b, w) {
  const kind = b.kind; let [labels, ser] = seriesOf(ctx, b);
  const H = b.height ? parseLen(b.height, { em: ctx.body }) : kind === "sparkline" ? 12 * MM * Math.max(1, ctx.scale) : Math.min(w * 0.6 * Math.max(1.0, ctx.scale), 62 * MM * Math.max(1.0, ctx.scale), w * 0.8);
  const patterns = ctx.th.patterns || b.printSafe;
  const title = b.title ? ctx.text(b.title, w, { bold: true, size: -0.5 }) : null;
  const legend = ser.length > 1 && kind !== "sparkline" ? ctx.text(ser.map((s, i) => '<font color="' + ctx.th.hex(ctx.th.patterns || b.printSafe ? "ink" : SERIES[i % 5]) + '">■</font> ' + T.esc(s.name || "")).join("  "), w, { size: -1.5, color: "muted", raw: true }) : null;
  const fs = ctx.size(-1.5), [ml, mb, mt] = kind !== "sparkline" && kind !== "pie" ? [ctx.body * 2.6, fs * 2.2, 4] : [2, 2, 2];
  const valsAll = ser.flatMap((s) => (s.values || []).filter((v) => v !== null && v !== undefined)), ay = (b.axes || {}).y || {};
  let mx;
  if (kind === "stacked") mx = maxOf(labels.map((_, i) => sum(ser.filter((s) => i < s.values.length).map((s) => s.values[i] || 0))), 1);
  else if (kind === "box") mx = maxOf(ser.map((s) => Math.max(...s.values)), 1);
  else mx = maxOf(valsAll, 1);
  let mn = has(ay, "min") ? ay.min : Math.min(0, kind === "line" || kind === "sparkline" ? minOf(valsAll, 0) : 0);
  mx = has(ay, "max") ? ay.max : ((kind !== "sparkline" && kind !== "pie" ? niceMax(mn, mx) : mx * 1.08) || 1);
  if (kind === "box") mn = has(ay, "min") ? ay.min : minOf(ser.map((s) => Math.min(...s.values)), 0) * 0.95;
  const fill = (pen, x, y, ww, hh, i) => { if (patterns) pen.hatch(x, y, ww, hh, i, "ink"); else pen.rect(x, y, ww, hh, { fill: SERIES[i % 5] }); pen.rect(x, y, ww, hh, { stroke: patterns ? "ink" : SERIES[i % 5], sw: 0.5 }); };
  const draw = (pen) => {
    const PW = w - ml - 2, PH = H - mb - mt, Y = (v) => mt + PH - ((v - mn) / (mx - mn || 1)) * PH;
    if (kind === "pie") {
      const tot = sum(valsAll) || 1, r = Math.min(PW, H) / 2 - 2, cx = r + 2, cy = H / 2, vs = ser.length ? ser[0].values : []; let ang = 90;
      vs.forEach((v, i) => {
        const sw_ = (360 * v) / tot;
        if (patterns) pen.wedge(cx, cy, r, ang - sw_, ang, { fill: "paper", stroke: "ink", sw: 0.6 }); else pen.wedge(cx, cy, r, ang - sw_, ang, { fill: SERIES[i % 5], stroke: "paper", sw: 0.8 });
        pen.text(2 * r + 8, 3 + i * fs * 1.5 + fs, T.fallback(i < labels.length ? String(labels[i]) : "") + "  " + pyRound((100 * v) / tot) + "%", ctx.f_body, fs, "ink");
        if (patterns) { pen.rect(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * 0.8, 7, fs * 0.8, { stroke: "ink", sw: 0.4 }); pen.hatch(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * 0.8, 7, fs * 0.8, i, "ink"); }
        else pen.rect(2 * r + 8 - 9, 3 + i * fs * 1.5 + fs - fs * 0.8, 7, fs * 0.8, { fill: SERIES[i % 5] });
        ang -= sw_;
      });
      return;
    }
    if (kind === "sparkline") {
      for (const s of ser.slice(0, 1)) { const v = s.values, n = v.length, pts = v.map((x, i) => [2 + (i * (w - 4)) / Math.max(1, n - 1), Y(x)]); pen.poly(pts, { stroke: "accent", sw: 1.2, close: false }); pen.ellipse(pts[pts.length - 1][0], pts[pts.length - 1][1], 1.8, 1.8, { fill: "accent" }); }
      return;
    }
    for (const val of ticks(mn, mx)) { const yy = Y(val); pen.line(ml, yy, ml + PW, yy, "rule", ctx.th.hair); pen.text(ml - 3, yy + fs * 0.35, fmtG(pyRound(val, 2)), ctx.f_body, fs, "muted", "r"); }
    pen.line(ml, mt, ml, mt + PH, "muted", 0.8); pen.line(ml, mt + PH, ml + PW, mt + PH, "muted", 0.8);
    const n = kind === "box" ? ser.length : Math.max(labels.length, maxOf(ser.map((s) => (s.values || []).length), 0));
    if (kind === "box") labels = ser.map((s) => s.name || "");
    const slot = PW / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const lt = [...T.fallback(i < labels.length ? String(labels[i]) : String(i + 1))].slice(0, 14).join(""), tw = sw(lt, ctx.f_body, fs), f2 = tw <= slot - 2 ? fs : Math.max(4.5, (fs * (slot - 2)) / tw);
      pen.text(ml + slot * (i + 0.5), mt + PH + fs * 1.4, lt, ctx.f_body, f2, "ink", "c");
    }
    if (((b.axes || {}).y || {}).label) pen.text(ml + 2, mt + fs, T.fallback(b.axes.y.label), ctx.f_body, fs, "muted");
    if (kind === "bar") {
      const k = Math.max(1, ser.length), bw = (slot * 0.7) / k;
      ser.forEach((s, si) => s.values.forEach((v, i) => { if (v === null || v === undefined) return; const x = ml + slot * i + slot * 0.15 + si * bw; fill(pen, x, Y(Math.max(v, mn)), bw, Math.max(0.5, Y(mn) - Y(Math.max(v, mn))), si); }));
    } else if (kind === "stacked") {
      const bw = slot * 0.6;
      for (let i = 0; i < n; i++) { let acc = 0; ser.forEach((s, si) => { const v = i < s.values.length ? s.values[i] : 0; fill(pen, ml + slot * i + slot * 0.2, Y(acc + v), bw, Math.max(0.5, Y(acc) - Y(acc + v)), si); acc += v; }); }
    } else if (kind === "line") {
      ser.forEach((s, si) => {
        const pts = []; s.values.forEach((v, i) => { if (v !== null && v !== undefined) pts.push([ml + slot * (i + 0.5), Y(v)]); });
        pen.poly(pts, { stroke: patterns ? "ink" : SERIES[si % 5], sw: 1.3, close: false, dash: patterns ? [[], [3, 2], [1, 2], [5, 2, 1, 2], [2, 2]][si % 5] : null });
        for (const [x, y] of pts) pen.ellipse(x, y, 1.8, 1.8, { fill: patterns ? "ink" : SERIES[si % 5] });
      });
    } else if (kind === "box") {
      const bw = slot * 0.45;
      ser.forEach((s, i) => {
        const v = s.values.length !== 5 ? s.values.slice().sort((p, q) => p - q) : s.values, x = ml + slot * (i + 0.5), [mn_, q1, md, q3] = v, mx_ = v[v.length - 1];
        pen.line(x, Y(mx_), x, Y(mn_), "ink", 0.8); pen.rect(x - bw / 2, Y(q3), bw, Y(q1) - Y(q3), { fill: "accent.soft", stroke: "ink", sw: 0.8 });
        pen.line(x - bw / 2, Y(md), x + bw / 2, Y(md), "ink", 1.4);
        for (const yy of [mn_, mx_]) pen.line(x - bw / 4, Y(yy), x + bw / 4, Y(yy), "ink", 0.8);
      });
    }
    for (const an of b.annotate || []) {
      const at = an.at; const idx = labels.includes(at) ? labels.indexOf(at) : (Number.isInteger(at) && at < n ? at : null);
      if (idx !== null) { const x = ml + slot * (idx + 0.5); pen.line(x, mt, x, mt + PH, "danger", 0.8, [2, 2]); pen.text(x + 2, mt + fs, T.fallback(an.text || ""), ctx.f_bold, fs, "danger"); }
    }
  };
  return vstack([title, legend, new Item(H, draw, w)], ctx.sp(0.25));
}

function clipNode(cx, cy, hw, hh, shape, tx, ty, margin = 0.0) {
  const dx = tx - cx, dy = ty - cy; if (dx === 0 && dy === 0) return [cx, cy];
  let t;
  if (shape === "decision") t = 1.0 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else if (shape === "ellipse") t = 1.0 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else t = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9);
  const d = Math.hypot(dx, dy); t = t + margin / d; return [cx + dx * t, cy + dy * t];
}

// ------------------------------------------------------------------ graph
function nodeItem(ctx, nd, maxw) {
  const shape = nd.shape || "box", pw = ctx.sp(1.1), sz = ctx.size(-0.5), lab = has(nd, "label") ? nd.label : nd.id;
  let nat = maxOf(T.plain(lab).split("\n").map((x) => sw(x, ctx.f_body, sz)).concat([0])) * 1.08;
  if (T.plain(lab).length > 18) nat = Math.min(nat, maxw * 0.62);
  const w_ = Math.min(maxw, Math.max(nat, 10 * MM) + 2 * pw), t2 = ctx.text(lab, w_ - 2 * pw, { align: "center", size: -0.5 }), h = t2.h + 2 * pw + (shape === "decision" ? ctx.sp(0.8) : 0);
  return [w_ + (shape === "decision" ? ctx.sp(2) : 0), h, t2, shape, nd];
}
function b_graph(ctx, b, w) {
  const nodes = b.nodes, edges = b.edges || [], idx = {}; nodes.forEach((n, i) => { idx[n.id] = i; });
  const its = nodes.map((n) => nodeItem(ctx, n, w * 0.46)), lay = (b.layout || {}).mode || "layered", rd = b.rankdir || "TB", n = nodes.length;
  const es = edges.filter((e) => has(idx, e.from) && has(idx, e.to)).map((e) => [idx[e.from], idx[e.to], e]);
  let H, coords = {}; const pos = {};
  const via = new Map();
  if (lay === "layered") {
    const rank = new Array(n).fill(0);
    for (let k = 0; k < n; k++) for (const [a, c] of es) if (a !== c && rank[c] < rank[a] + 1 && rank[a] + 1 < n) rank[c] = rank[a] + 1;
    const nl = Math.max(...rank) + 1, TB = rd === "TB", gx = ctx.sp(2.0), gy = Math.max(ctx.sp(5.0), 18.0), vs = Math.max(ctx.sp(1.0), 6.0);
    // layers, with virtual nodes so edges that skip ranks are routed through the gaps instead of across other nodes
    let layers = Array.from({ length: nl }, () => []); const lrank = rank.slice(), chains = []; let nv = n;
    for (let i = 0; i < n; i++) layers[rank[i]].push(i);
    const links = [], up = [], dn = [];
    es.forEach(([a, c]) => {
      if (a === c || rank[c] <= rank[a]) { chains.push(null); return; }
      const path = [a]; for (let r = rank[a] + 1; r < rank[c]; r++) { const d = nv++; lrank[d] = r; layers[r].push(d); path.push(d); }
      path.push(c); chains.push(path); for (let j = 0; j + 1 < path.length; j++) links.push([path[j], path[j + 1]]);
    });
    for (let i = 0; i < nv; i++) { up.push([]); dn.push([]); }
    for (const [u, v] of links) { dn[u].push(v); up[v].push(u); }
    const pos = new Array(nv), setPos = () => layers.forEach((L) => L.forEach((i, k) => { pos[i] = k; }));
    const crossings = () => {
      let cnt = 0;
      for (let r = 0; r < nl - 1; r++) { const ls = links.filter(([u]) => lrank[u] === r); for (let x = 0; x < ls.length; x++) for (let y = x + 1; y < ls.length; y++) if ((pos[ls[x][0]] - pos[ls[y][0]]) * (pos[ls[x][1]] - pos[ls[y][1]]) < 0) cnt++; }
      return cnt;
    };
    const sweep = (r, nbr) => {
      const bar = (i) => (nbr[i].length ? sum(nbr[i].map((j) => pos[j])) / nbr[i].length : pos[i]);
      layers[r] = sortedBy(layers[r], (i) => [bar(i), pos[i]]); layers[r].forEach((i, k) => { pos[i] = k; });
    };
    setPos(); let best = layers.map((l) => l.slice()), bc = crossings();
    for (let it = 0; it < 12 && bc > 0; it++) {
      for (let r = 1; r < nl; r++) sweep(r, up);
      let c1 = crossings(); if (c1 < bc) { bc = c1; best = layers.map((l) => l.slice()); }
      for (let r = nl - 2; r >= 0; r--) sweep(r, dn);
      c1 = crossings(); if (c1 < bc) { bc = c1; best = layers.map((l) => l.slice()); }
    }
    layers = best; setPos();
    // sizes along the layer axis (depth) and across it (breadth)
    const bsz = [], dsz = [];
    for (let i = 0; i < nv; i++) { if (i < n) { bsz.push(TB ? its[i][0] : its[i][1]); dsz.push(TB ? its[i][1] : its[i][0]); } else { bsz.push(vs); dsz.push(TB ? vs : 0); } }
    const gb = TB ? gx : gy, bc_ = new Array(nv).fill(0);
    for (const L of layers) { const tot = sum(L.map((i) => bsz[i])) + gb * (L.length - 1); let t = -tot / 2; for (const i of L) { bc_[i] = t + bsz[i] / 2; t += bsz[i] + gb; } }
    const relax = (r, nbr) => {
      const L = layers[r], want = L.map((i) => (nbr[i].length ? sum(nbr[i].map((j) => bc_[j])) / nbr[i].length : bc_[i])), ys = [];
      L.forEach((i, k) => { let t = want[k]; if (k) t = Math.max(t, ys[k - 1] + bsz[L[k - 1]] / 2 + gb + bsz[i] / 2); ys.push(t); });
      const shift = sum(L.map((_, k) => want[k] - ys[k])) / L.length; L.forEach((i, k) => { bc_[i] = ys[k] + shift; });
    };
    for (let it = 0; it < 6; it++) { for (let r = 1; r < nl; r++) relax(r, up); for (let r = nl - 2; r >= 0; r--) relax(r, dn); }
    const lo = Math.min(...bc_.map((v, i) => v - bsz[i] / 2)), hi = Math.max(...bc_.map((v, i) => v + bsz[i] / 2));
    for (let i = 0; i < nv; i++) bc_[i] -= lo;
    const pt = new Array(nv), E = hi - lo;
    if (TB) {
      const rh = layers.map((L) => maxOf(L.map((i) => dsz[i]).concat([0]))), ys = []; let y = 0; for (let r = 0; r < nl; r++) { ys.push(y); y += rh[r] + gy; } H = y - gy;
      // spread across the full width
      let iL = 0, iR = 0; for (let i = 1; i < nv; i++) { if (bc_[i] < bc_[iL]) iL = i; if (bc_[i] > bc_[iR]) iR = i; }
      const cL = bc_[iL], cR = bc_[iR], hl = bsz[iL] / 2, hr = bsz[iR] / 2, span = w - hl - hr;
      for (let i = 0; i < nv; i++) pt[i] = [cR - cL > 1e-6 && span > 0 ? hl + ((bc_[i] - cL) * span) / (cR - cL) : w / 2, ys[lrank[i]] + rh[lrank[i]] / 2];
    } else {
      H = E;
      const cw = layers.map((L) => maxOf(L.map((i) => dsz[i]).concat([0]))), gmin = new Array(Math.max(0, nl - 1)).fill(gx);
      es.forEach(([a, c, e], k) => { if (e.label && chains[k] && chains[k].length === 2) gmin[rank[a]] = Math.max(gmin[rank[a]], sw(T.fallback(e.label), ctx.f_body, ctx.size(-1.5)) + ctx.sp(2.5)); });
      const tot = sum(cw) + sum(gmin), extra = nl > 1 && tot < w ? Math.min((w - tot) / (nl - 1), 8 * gx) : 0, used = tot + extra * (nl - 1), sc = Math.min(1, w / tot), xs = []; let x = tot < w ? (w - used) / 2 : 0;
      for (let r = 0; r < nl; r++) { xs.push(x); x += cw[r] * sc + ((gmin[r] || 0) + extra) * sc; }
      for (let i = 0; i < nv; i++) pt[i] = [xs[lrank[i]] + (cw[lrank[i]] * sc) / 2, bc_[i]];
    }
    for (let i = 0; i < n; i++) coords[i] = pt[i];
    chains.forEach((ch, k) => { if (ch && ch.length > 2) via.set(k, ch.slice(1, -1).map((d) => pt[d])); });
  } else {
    H = b.height ? parseLen(b.height, { em: ctx.body }) : Math.min(w * 0.8, 90 * MM);
    if (lay === "radial") for (let i = 0; i < n; i++) coords[i] = [w / 2 + (w / 2 - its[i][0] / 2) * Math.cos((2 * Math.PI * i) / n - Math.PI / 2) * (n > 1 ? 1 : 0), H / 2 + (H / 2 - its[i][1] / 2) * Math.sin((2 * Math.PI * i) / n - Math.PI / 2) * (n > 1 ? 1 : 0)];
    else if (lay === "grid") { const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols); for (let i = 0; i < n; i++) coords[i] = [((i % cols) + 0.5) * w / cols, (Math.floor(i / cols) + 0.5) * H / rows]; }
    else {
      const rnd = new PyRandom(has(b, "seed") ? b.seed : 1), P = []; for (let i = 0; i < n; i++) { const x = rnd.random() * w, y = rnd.random() * H; P.push([x, y]); }
      const k = Math.sqrt((w * H) / Math.max(1, n)) * 0.7;
      for (let it = 0; it < 200; it++) {
        const disp = P.map(() => [0.0, 0.0]);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], d = Math.hypot(dx, dy) || 0.01, f = (k * k) / d; disp[i][0] += (dx / d) * f; disp[i][1] += (dy / d) * f; disp[j][0] -= (dx / d) * f; disp[j][1] -= (dy / d) * f; }
        for (const [a, c] of es) { const dx = P[a][0] - P[c][0], dy = P[a][1] - P[c][1], d = Math.hypot(dx, dy) || 0.01, f = (d * d) / k; disp[a][0] -= (dx / d) * f; disp[a][1] -= (dy / d) * f; disp[c][0] += (dx / d) * f; disp[c][1] += (dy / d) * f; }
        const t = (1 - it / 200.0) * w / 10;
        for (let i = 0; i < n; i++) { const d = Math.hypot(disp[i][0], disp[i][1]) || 0.01; P[i][0] = Math.min(w - its[i][0] / 2, Math.max(its[i][0] / 2, P[i][0] + (disp[i][0] / d) * Math.min(d, t))); P[i][1] = Math.min(H - its[i][1] / 2, Math.max(its[i][1] / 2, P[i][1] + (disp[i][1] / d) * Math.min(d, t))); }
      }
      for (let i = 0; i < n; i++) coords[i] = [P[i][0], P[i][1]];
    }
  }
  const draw = (pen) => {
    es.forEach(([a, c, e], k) => {
      const [x1, y1] = coords[a], [x2, y2] = coords[c]; if (a === c) return;
      const mid = via.get(k) || [], nx_ = mid.length ? mid[0] : [x2, y2], pv = mid.length ? mid[mid.length - 1] : [x1, y1];
      const p1 = clipNode(x1, y1, its[a][0] / 2, its[a][1] / 2, its[a][3], nx_[0], nx_[1], 0.8), p2 = clipNode(x2, y2, its[c][0] / 2, its[c][1] / 2, its[c][3], pv[0], pv[1], 1.2);
      const seq = [p1, ...mid, p2], dash = { dashed: [3, 2], dotted: [1, 2] }[e.kind] || null;
      for (let j = 0; j < seq.length - 2; j++) pen.line(seq[j][0], seq[j][1], seq[j + 1][0], seq[j + 1][1], "ink", 1.1, dash);
      pen.arrow(seq[seq.length - 2][0], seq[seq.length - 2][1], p2[0], p2[1], "ink", 1.1, 6.5, dash);
      if (e.label) {
        let sj = 0, sl = -1; for (let j = 0; j < seq.length - 1; j++) { const l = Math.hypot(seq[j + 1][0] - seq[j][0], seq[j + 1][1] - seq[j][1]); if (l > sl) { sl = l; sj = j; } }
        const q1 = seq[sj], q2 = seq[sj + 1], mx = (q1[0] + q2[0]) / 2, my = (q1[1] + q2[1]) / 2, fs = ctx.size(-1.5), ln = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]) || 1, nx = -(q2[1] - q1[1]) / ln, ny = (q2[0] - q1[0]) / ln, side = nx >= 0 ? 1 : -1, tw = sw(T.fallback(e.label), ctx.f_body, fs);
        pen.text(mx + side * nx * (tw / 2 + 3), my + side * ny * (fs * 0.6 + 2) + fs * 0.3, T.fallback(e.label), ctx.f_bold, fs, "muted", "c");
      }
    });
    its.forEach(([nw, nh, t2, shape, nd], i) => {
      const [x, y] = coords[i], tc = toneC(ctx, nd.tone || "accent");
      if (shape === "decision") pen.poly([[x, y - nh / 2], [x + nw / 2, y], [x, y + nh / 2], [x - nw / 2, y]], { fill: tc + ".soft", stroke: tc, sw: 1.0 });
      else if (shape === "ellipse") pen.ellipse(x, y, nw / 2, nh / 2, { fill: tc + ".soft", stroke: tc, sw: 1.0 });
      else if (shape === "note") pen.rect(x - nw / 2, y - nh / 2, nw, nh, { fill: "mark", stroke: "rule", sw: 0.6 });
      else pen.rect(x - nw / 2, y - nh / 2, nw, nh, { fill: tc + ".soft", stroke: tc, sw: 1.0, r: shape === "round" ? ctx.th.radius * 3 : ctx.th.radius });
      t2.draw(pen.sub(t2.w ? x - t2.w / 2 : x - nw / 2 + ctx.sp(1.1), y - t2.h / 2));
    });
  };
  return new Item(H, draw, w);
}

// ------------------------------------------------------------------ tree / mindmap / spider
const SPIDER = ["accent", "warn", "ok", "danger", "muted"];
const BRANCH_DASH = [null, [5, 2], [1.2, 2], [6, 2, 1.2, 2], [2.5, 2.5]];
function fromData(d, title = "") {
  const kids = (v) => {
    if (isObj(v)) { if (has(v, "label") && (has(v, "children") || Object.keys(v).length <= 2)) return [v]; return Object.entries(v).map(([k, x]) => ({ label: String(k), children: kids(x) })); }
    if (Array.isArray(v)) { let out = []; for (const x of v) { if (isObj(x) && has(x, "label")) out.push(x); else if (isObj(x) || Array.isArray(x)) out = out.concat(kids(x)); else out.push({ label: pyStr(x) }); } return out; }
    return v === null || v === undefined || v === "" ? [] : [{ label: pyStr(v) }];
  };
  if (isObj(d) && has(d, "label")) return d;
  if (isObj(d) && Object.keys(d).length === 1) { const [[k, v]] = Object.entries(d); return { label: String(k), children: kids(v) }; }
  return { label: title || "Topic", children: kids(d) };
}
export function treeOf(b) { return b.root !== undefined && b.root !== null ? b.root : fromData(b.data, T.plain(b.title || "")); }
const depthOf = (n, d = 1) => maxOf((n.children || []).map((c) => depthOf(c, d + 1)), d);
const leaves = (n) => (n.children && n.children.length ? sum(n.children.map(leaves)) : 1);
function trim(n, d, maxd) { const kids = d < maxd ? n.children || [] : []; return { label: has(n, "label") ? n.label : "", text: n.text, children: kids.map((c) => trim(c, d + 1, maxd)) }; }
function b_tree(ctx, b, w) {
  const root = treeOf(b); let mode = (b.layout || {}).mode || (b.type === "tree" ? "indented" : "sides");
  if (mode === "balloon") mode = "sides";
  if (mode === "indented") return treeIndented(ctx, b, root, w);
  return b_spider(ctx, b, w, root, mode);
}
function treeIndented(ctx, b, root, w) {
  const rows = []; const rec = (n, d) => { rows.push([d, n]); for (const c of n.children || []) rec(c, d + 1); }; rec(root, 0);
  const ind = ctx.sp(2.0), its = [];
  for (const [d, n] of rows) {
    let mk = d === 0 ? "<b>" + ctx.m(n.label) + "</b>" : ctx.m(n.label);
    if (n.text) mk += ' — <font color="' + ctx.th.hex("muted") + '">' + ctx.m(n.text) + "</font>";
    its.push([d, ctx.text(mk, w - d * ind - ctx.sp(1.5), { raw: true, size: d < 2 ? null : -0.5 })]);
  }
  const gap = ctx.sp(ctx.th.list_gap * 0.7), ys = []; let y = 0; for (const [, it] of its) { ys.push(y); y += it.h + gap; }
  const parent = {}; let stack = [];
  rows.forEach(([d], i) => { stack = stack.slice(0, d); parent[i] = stack.length ? stack[stack.length - 1] : null; stack.push(i); });
  const draw = (pen) => its.forEach(([d, it], i) => {
    const x = d * ind;
    if (parent[i] !== null) { const px = its[parent[i]][0] * ind + ctx.sp(0.5); pen.line(px, ys[parent[i]] + its[parent[i]][1].h, px, ys[i] + ctx.body * 0.6, "rule", 0.8); pen.line(px, ys[i] + ctx.body * 0.6, x + ctx.sp(0.9), ys[i] + ctx.body * 0.6, "rule", 0.8); }
    pen.ellipse(x + ctx.sp(1.0), ys[i] + ctx.body * 0.6, 1.6, 1.6, { fill: "accent" }); it.draw(pen.sub(x + ctx.sp(1.5), ys[i]));
  });
  return new Item(Math.max(0, y - gap), draw, w);
}
function b_spider(ctx, b, w, root = null, mode = null) {
  root = root !== null && root !== undefined ? root : treeOf(b); mode = mode || (b.layout || {}).mode || "sides"; if (mode === "balloon") mode = "sides";
  root = trim(root, 1, parseInt(has(b, "maxDepth") ? b.maxDepth : 5, 10));
  const D = depthOf(root) - 1;
  if (D < 1) return ctx.text(root.label, w, { bold: true, align: "center" });
  if (mode === "radial") return spiderRadial(ctx, b, w, root, D);
  const res = spiderSides(ctx, b, w, root, D);
  return res !== null ? res : treeIndented(ctx, b, root, w);
}
function fitWord(ctx, label, font, sz, avail) {
  const words = splitWs(T.plain(label)); if (!words.length) words.push("");
  const floor = Math.max(ctx.minfont, sz * 0.66);
  while (sz > floor && maxOf(words.map((x) => sw(x, font, sz))) > avail) sz *= 0.95;
  return sz;
}
const lvlSize = (ctx, lvl) => parseFloat(ctx.size(lvl === 1 ? -0.3 : lvl === 2 ? -1.0 : -1.6));
function spiderSides(ctx, b, w, root, D) {
  const gx = ctx.sp(1.7), padx = ctx.sp(0.7), pady = ctx.sp(0.45), vgap = ctx.sp(0.8), rsz = parseFloat(ctx.size(0.2));
  const rootw = Math.min(w * 0.27, Math.max(24 * MM, sw(T.plain(root.label), ctx.f_bold, rsz) + 2 * padx)), sideW = (w - rootw) / 2 - gx, levelW = (sideW - gx * (D - 1)) / D;
  if (levelW < 20 * MM) return null;
  const measure = (n, lvl, side) => {
    let sz = lvlSize(ctx, lvl);
    const nat = maxOf(T.plain(n.label).split("\n").map((x) => sw(x, lvl === 1 ? ctx.f_bold : ctx.f_body, sz)).concat([0])) * 1.12 + 2 * padx, bw = Math.min(levelW, Math.max(nat, 12 * MM)), al = lvl === 1 ? "center" : side > 0 ? "left" : "right";
    sz = fitWord(ctx, n.label, lvl === 1 ? ctx.f_bold : ctx.f_body, sz, bw - 2 * padx - 1);
    const txt = ctx.text(n.label, bw - 2 * padx, { size: sz, bold: lvl === 1, align: al }), kids = (n.children || []).map((c) => measure(c, lvl + 1, side)), nh = txt.h + 2 * pady;
    return { n, lvl, bw, nh, txt, kids, sh: Math.max(nh + vgap, sum(kids.map((k) => k.sh))) };
  };
  const branches = root.children.map((c) => measure(c, 1, 1)), left = [], right = []; let lt = 0.0, rt = 0.0;
  branches.forEach((m, i) => { if (rt <= lt) { right.push(i); rt += m.sh; } else { left.push(i); lt += m.sh; } });
  const leftM = left.map((i) => measure(root.children[i], 1, -1)), rightM = right.map((i) => branches[i]);
  const rootTxt = ctx.text(root.label, rootw - 2 * padx, { size: rsz, bold: true, align: "center", color: "paper" });
  const H = Math.max(lt, rt, rootTxt.h + 4 * pady) + vgap, cx = w / 2, recs = [];
  const xin = (side, lvl) => cx + side * (rootw / 2 + gx + (lvl - 1) * (levelW + gx));
  const place = (m, ytop, side, color) => {
    let cy;
    if (m.kids.length) { let yy = ytop; const cs = []; for (const k of m.kids) { cs.push(place(k, yy, side, color)); yy += k.sh; } cy = (cs[0] + cs[cs.length - 1]) / 2; }
    else cy = ytop + m.sh / 2;
    const xi = xin(side, m.lvl); m.bx = side > 0 ? xi : xi - m.bw; m.cy = cy; m.side = side; m.color = color; recs.push(m); return cy;
  };
  for (const [ms, side, tot] of [[rightM, 1, rt], [leftM, -1, lt]]) {
    let y = (H - tot) / 2;
    for (const m of ms) { const color = SPIDER[(side > 0 ? branches.indexOf(m) : left[leftM.indexOf(m)]) % SPIDER.length]; place(m, y, side, color); y += m.sh; }
  }
  for (const m of recs) for (const k of m.kids) k.parent = m;
  const draw = (pen) => {
    const hy = H / 2;
    for (const m of recs) {
      const swd = Math.max(0.8, 2.4 - 0.6 * m.lvl); let x1, y1;
      if (m.lvl === 1) { x1 = cx + (m.side * rootw) / 2; y1 = hy; } else { const par = m.parent; x1 = m.side > 0 ? par.bx + par.bw : par.bx; y1 = par.cy; }
      const x2 = m.side > 0 ? m.bx : m.bx + m.bw;
      pen.curve(x1, y1, x2, m.cy, m.color + "", swd, ctx.th.patterns ? BRANCH_DASH[SPIDER.indexOf(m.color) % 5] : null);
    }
    pen.rect(cx - rootw / 2, hy - rootTxt.h / 2 - pady * 1.4, rootw, rootTxt.h + pady * 2.8, { fill: "accent", r: ctx.th.radius * 4 });
    rootTxt.draw(pen.sub(cx - rootw / 2 + padx, hy - rootTxt.h / 2));
    for (const m of recs) {
      if (m.lvl === 1) pen.rect(m.bx, m.cy - m.nh / 2, m.bw, m.nh, { fill: m.color + ".soft", stroke: m.color, sw: 1.0, r: ctx.th.radius * 2.5 });
      else pen.line(m.bx, m.cy + m.nh / 2, m.bx + m.bw, m.cy + m.nh / 2, m.color + ".mid", 0.9);
      m.txt.draw(pen.sub(m.bx + padx, m.cy - m.txt.h / 2));
    }
  };
  return new Item(H, draw, w);
}
function spiderRadial(ctx, b, w, root, D) {
  const H = Math.min(w * 0.95, 160 * MM), cx = w / 2, cy = H / 2, padx = ctx.sp(0.6), pady = ctx.sp(0.4), bwmax = [w * 0.24, w * 0.22, w * 0.2, w * 0.18, w * 0.16], Rmax = Math.min(w, H) / 2 - ctx.body * 1.2, nodes = [];
  const lay = (n, lvl, a0, a1, color, parent) => {
    const mid = (a0 + a1) / 2; let sz = lvlSize(ctx, lvl);
    const nat = sw(T.plain(n.label), lvl === 1 ? ctx.f_bold : ctx.f_body, sz) * 1.1 + 2 * padx, bw = Math.min(bwmax[Math.min(lvl - 1, 4)], Math.max(nat, 11 * MM));
    sz = fitWord(ctx, n.label, lvl === 1 ? ctx.f_bold : ctx.f_body, sz, bw - 2 * padx - 1);
    const txt = ctx.text(n.label, bw - 2 * padx, { size: sz, bold: lvl === 1, align: "center" }), r = D > 1 ? Rmax * (0.30 + (0.70 * (lvl - 1)) / Math.max(1, D - 1)) : Rmax * 0.65;
    const rec = { n, lvl, x: cx + r * Math.cos(mid) * 1.08, y: cy + r * Math.sin(mid), bw, txt, color, parent };
    rec.x = Math.min(Math.max(rec.x, bw / 2 + 1), w - bw / 2 - 1); rec.y = Math.min(Math.max(rec.y, txt.h / 2 + pady + 1), H - txt.h / 2 - pady - 1); nodes.push(rec);
    const tot = sum((n.children || []).map(leaves)) || 1; let a = a0;
    for (const c of n.children || []) { const span = ((a1 - a0) * leaves(c)) / tot; lay(c, lvl + 1, a, a + span, color, rec); a += span; }
  };
  let tot = sum(root.children.map(leaves)) || 1, a = -Math.PI / 2;
  root.children.forEach((c, i) => { const span = (2 * Math.PI * leaves(c)) / tot; lay(c, 1, a, a + span, SPIDER[i % SPIDER.length], null); a += span; });
  const rsz = parseFloat(ctx.size(0.2)), rw = Math.min(w * 0.26, Math.max(24 * MM, sw(T.plain(root.label), ctx.f_bold, rsz) + 2 * padx)), rtxt = ctx.text(root.label, rw - 2 * padx, { size: rsz, bold: true, align: "center", color: "paper" });
  const draw = (pen) => {
    for (const m of nodes) { const [px, py] = m.parent ? [m.parent.x, m.parent.y] : [cx, cy]; pen.line(px, py, m.x, m.y, m.lvl > 1 ? m.color + ".mid" : m.color, Math.max(0.8, 2.4 - 0.6 * m.lvl)); }
    pen.rect(cx - rw / 2, cy - rtxt.h / 2 - pady * 1.4, rw, rtxt.h + pady * 2.8, { fill: "accent", r: ctx.th.radius * 4 }); rtxt.draw(pen.sub(cx - rw / 2 + padx, cy - rtxt.h / 2));
    for (const m of nodes) {
      const bh = m.txt.h + 2 * pady;
      pen.rect(m.x - m.bw / 2, m.y - bh / 2, m.bw, bh, { fill: m.lvl === 1 ? m.color + ".soft" : "paper", stroke: m.lvl === 1 ? m.color : m.color + ".mid", sw: m.lvl === 1 ? 1.0 : 0.7, r: ctx.th.radius * 2.5 });
      m.txt.draw(pen.sub(m.x - m.bw / 2 + padx, m.y - m.txt.h / 2));
    }
  };
  return new Item(H, draw, w);
}

// ------------------------------------------------------------------ canvas & shapes
const ICONS = { star: "★", check: "✓", cross: "✗", warn: "⚠", pencil: "✎", arrow: "→", bulb: "☀", heart: "♥", info: "i", flag: "⚑" };
function b_canvas(ctx, b, w) {
  const norm = b.units === "norm"; let cw = parseLen(b.width, { pct: w, em: ctx.body, dflt: w }); cw = Math.min(cw, w);
  const ch = parseLen(b.height, { em: ctx.body, dflt: cw * 0.6 });
  const L = (v, axis) => { if (v === null || v === undefined) return null; if (norm) return parseFloat(v) * (axis === "x" ? cw : ch); return parseLen(v, { pct: axis === "x" ? cw : ch, em: ctx.body, dflt: 0 }); };
  const shapes = b.shapes, byid = {}; for (const s of shapes) if (s.id) byid[s.id] = s;
  const boxOf = (s) => [L(s.x, "x") || 0, L(s.y, "y") || 0, L(s.w, "x") || 0, L(s.h, "y") || 0];
  const anchor = (ref) => {
    const r = ref.replace(/:/g, "."), k = r.indexOf("."), sid = k < 0 ? r : r.slice(0, k), side = k < 0 ? "" : r.slice(k + 1), s = byid[sid]; if (!s) return [0, 0];
    const [x, y, ww, hh] = boxOf(s); return { top: [x + ww / 2, y], bottom: [x + ww / 2, y + hh], left: [x, y + hh / 2], right: [x + ww, y + hh / 2] }[side] || [x + ww / 2, y + hh / 2];
  };
  const draw = (pen) => {
    pen.rect(0, 0, cw, ch, { stroke: "rule", sw: ctx.th.hair });
    const order = sortedBy(shapes, (s) => ((s.style || {}).layer === "behind" ? 0 : 1));
    for (const s of order) {
      const st = s.style || {}, t = s.type; const [x, y, ww, hh] = boxOf(s);
      let fill = st.fill || null, stroke = has(st, "stroke") ? st.stroke : (!fill ? "ink" : null); const swd = parseLen(has(st, "strokeWidth") ? st.strokeWidth : "0.5pt", { dflt: 0.5 });
      if (st.tone) { fill = fill || toneC(ctx, st.tone) + ".soft"; stroke = stroke || toneC(ctx, st.tone); }
      const dash = st.dash ? splitWs(st.dash).map(parseFloat) : null, c = pen.c; c.saveState();
      if (st.opacity !== undefined && st.opacity !== null) { c.setFillAlpha(parseFloat(st.opacity)); c.setStrokeAlpha(parseFloat(st.opacity)); }
      let p2, x0, y0;
      if (st.rotate) { c.translate(pen.x + x + ww / 2, pen.y - y - hh / 2); c.rotate(-st.rotate); p2 = new Pen(c, -ww / 2, hh / 2, pen.th, pen.stats); x0 = y0 = 0; } else { p2 = pen; x0 = x; y0 = y; }
      const rad = parseFloat(has(st, "radius") ? st.radius : 2) * MM;
      if (["rect", "roundRect", "banner", "ribbon", "badge", "stamp", "highlighter", "bracket", "brace"].includes(t)) {
        if (t === "highlighter") { fill = fill || "mark"; stroke = null; }
        p2.rect(x0, y0, ww, hh, { fill, stroke, sw: swd, r: ["roundRect", "badge", "banner", "ribbon"].includes(t) ? rad : 0, dash });
        if (t === "bracket" || t === "brace") p2.line(x0, y0, x0, y0 + hh, "ink", swd * 2);
      } else if (t === "ellipse") p2.ellipse(x0 + ww / 2, y0 + hh / 2, ww / 2, hh / 2, { fill, stroke, sw: swd, dash });
      else if (t === "line" || t === "arrow") {
        const x2 = L(s.x2, "x") || 0, y2 = L(s.y2, "y") || 0;
        if (t === "arrow") p2.arrow(x, y, x2, y2, stroke || "ink", swd, 4.0, dash, s.heads === "both"); else p2.line(x, y, x2, y2, stroke || "ink", swd, dash);
      } else if (t === "polyline" || t === "polygon") {
        const pts = (s.points || []).map(([a, b_]) => (norm ? [a * cw, b_ * ch] : [a * MM, b_ * MM]));
        if (pts.length > 1) p2.poly(pts, { fill: t === "polygon" ? fill : null, stroke: stroke || "ink", sw: swd, close: t === "polygon", dash });
      } else if (t === "connector") {
        const a = anchor(s.from), z = anchor(s.to), route = s.route || "straight"; let mid;
        if (route === "orthogonal") { mid = (a[0] + z[0]) / 2; p2.poly([a, [mid, a[1]], [mid, z[1]], z], { stroke: stroke || "ink", sw: swd, close: false }); }
        else p2.arrow(a[0], a[1], z[0], z[1], stroke || "ink", swd, 4.0, dash, s.heads === "both");
        if (s.route === "orthogonal" && s.heads !== "none") p2.arrow(mid, z[1], z[0], z[1], stroke || "ink", swd);
      } else if (t === "icon") p2.text(x0 + ww / 2, y0 + (hh || ctx.body * 1.5), T.fallback(ICONS[s.name] || "•"), ctx.f_bold, Math.max(hh, ctx.body * 1.5) * 0.9, stroke || "accent", "c");
      else if (t === "image" && s.asset) {
        try { c.drawImage(loadImage(ctx.project.assetBytes(s.asset)), pen.x + x, pen.y - y - hh, ww, hh); } catch (e) { throw new SmgenError("canvas image: " + e.message, 5, "E_ASSET_MISSING"); }
      }
      if ((s.text !== undefined && s.text !== null) || ["banner", "ribbon", "badge", "stamp", "watermark"].includes(t)) {
        const tt = T.plain(has(s, "text") ? s.text : ""); let sz = s.size ? ctx.size(s.size) : ctx.size(null);
        if (t === "watermark") { c.setFillAlpha(0.12); sz = ctx.size(4); }
        const col = st.color || (fill && (fill === "accent" || fill === "ink") ? "paper" : "ink");
        p2.text(x0 + (ww ? ww / 2 : 0), y0 + (hh ? hh / 2 + sz * 0.33 : sz), T.fallback(tt), ["banner", "badge", "stamp"].includes(t) ? ctx.f_bold : ctx.f_body, sz, col, ww ? "c" : "l");
      }
      c.restoreState();
    }
  };
  return new Item(ch, draw, cw);
}

Object.assign(BUILDERS, { timeline: b_timeline, cycle: b_cycle, venn: b_venn, quadrant: b_quadrant, chart: b_chart, graph: b_graph, tree: b_tree, mindmap: b_tree, spider: b_spider, canvas: b_canvas });
