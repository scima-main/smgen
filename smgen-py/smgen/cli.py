"""smgen.cli — command-line surface (see `smgen --help`). Exit codes: 0 ok · 1 usage · 2 schema · 3 lint · 4 fit · 5 asset/security · 6 backend · 7 resource."""
import argparse, copy, glob, hashlib, json, os, re, sys, tempfile, time

from . import __version__
from .core import (SmgenError, EXIT, TOOL_VERSION, SMGEN_VERSION, LIMITS, load_project, parse_doc_text, loads_lenient, dumps, sha256,
                   apply_patch, assign_ids, Project, walk_blocks, find_block_ptr)
from .spec import (validate_schema, to_json_schema, canonicalize, normalize, CAPS, LEVELS, INSTALLED, FIELDS, TYPE_CAP, D)
from .theme import Theme, PRESETS, list_presets

SEV = {"info": 0, "warn": 1, "error": 2}
ASSET_CODES = {"E_NETWORK", "E_PATH_TRAVERSAL", "E_ASSET_MISSING", "E_ZIP_BOMB", "E_HASH", "E_REPEAT_DATA"}


# ------------------------------------------------------------------ output helpers
def out_json(obj): sys.stdout.write(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")
def say(args, msg):
    if not getattr(args, "quiet", False): sys.stderr.write(msg + "\n")

def emit(args, data, human=None):
    if args.json: out_json(data); (say(args, human) if human else None)
    else: print(human if human is not None else json.dumps(data, indent=2, ensure_ascii=False))


def fmt_diag(d):
    return "%-5s %-20s %s  %s" % (d["severity"].upper(), d["code"], d.get("path", ""), d["message"])


def fail_threshold(args):
    f = getattr(args, "fail_on", None) or "error"
    return f


def is_fail(d, thr):
    if thr in SEV: return SEV[d["severity"]] >= SEV[thr]
    return d["code"] == thr


def exit_for(diags, thr="error"):
    bad = [d for d in diags if is_fail(d, thr)]
    if not bad: return EXIT["OK"]
    if any(d["code"] in ASSET_CODES or d.get("asset_code") for d in bad): return EXIT["ASSET"]
    return EXIT["LINT"]


def get_project(args): return load_project(args.doc)


def variants_of(args):
    v = []
    for x in (getattr(args, "variant", None) or []): v += [y for y in x.split(",") if y]
    if getattr(args, "ink_saver", False) and "ink-saver" not in v: v.append("ink-saver")
    return v


def schema_gate(project, args, partial=False):
    diags = validate_schema(project.doc, strict=not getattr(args, "lenient", False), partial=partial)
    errs = [d for d in diags if d["severity"] == "error"]
    return diags, errs


# ------------------------------------------------------------------ commands
def cmd_schema(a):
    s = to_json_schema(a.subset, a.level)
    out_json(s) if a.json or True else None
    return 0


def cmd_guide(a):
    from .guide import guide
    txt, info = guide(a.tokens, a.level)
    if a.json: out_json({"guide": txt, **info})
    else: print(txt)
    return 0


def cmd_skill(a):
    from .guide import skill_md
    txt = skill_md()
    if a.o: open(a.o, "w", encoding="utf-8").write(txt); say(a, "wrote %s (~%d tokens)" % (a.o, len(txt) // 4))
    else: sys.stdout.write(txt)
    return 0


def font_dirs_arg(a): return list(getattr(a, "font_dir", None) or [])


def cmd_capabilities(a):
    from .gfx import FontBook
    import shutil
    fb = FontBook(font_dirs_arg(a)); fams = {}
    for p, stem in fb.index().items(): fams.setdefault(os.path.basename(os.path.dirname(p)) or "?", 0)
    fonts = sorted({os.path.splitext(os.path.basename(p))[0] for p in fb.index()})
    try:
        import reportlab; rl = reportlab.Version
    except Exception: rl = None
    data = {"smgen": SMGEN_VERSION, "tool": TOOL_VERSION, "conformance": "SMgen 1.0 L3 (native backend)", "levels": LEVELS,
            "capabilities": {c: ts for c, ts in CAPS.items()}, "installed": INSTALLED, "presets": list_presets(),
            "backends": [{"name": "native", "engine": "reportlab " + str(rl), "available": rl is not None, "default": True},
                         {"name": "typst", "available": bool(shutil.which("typst")), "implemented": False},
                         {"name": "chromium", "available": False, "implemented": False}],
            "variants": {"audience": ["student", "teacher"], "color": ["color", "mono"], "paper": ["a4", "letter"], "theme": ["dyslexia", "ink-saver"]},
            "answerPolicies": ["inline", "key", "hidden", "margin", "rotate180"],
            "previewRasterizer": "pdftoppm" if shutil.which("pdftoppm") else None,
            "fonts": {"count": len(fonts), "sample": fonts[:25]},
            "limits": {"maxBlocks": LIMITS["blocks"], "maxNesting": LIMITS["nesting"], "maxMacroDepth": 8, "maxDataUriBytes": LIMITS["data_uri"]},
            "exitCodes": EXIT}
    emit(a, data, "SMgen %s · capabilities %s · %d presets" % (TOOL_VERSION, ", ".join(INSTALLED), len(PRESETS)))
    return 0


def cmd_new(a):
    from .guide import skeleton
    try: d = skeleton(a.preset)
    except ValueError as e: raise SmgenError(str(e), EXIT["USAGE"])
    txt = dumps(canonicalize(d))
    if a.o: open(a.o, "w", encoding="utf-8").write(txt); say(a, "wrote " + a.o)
    else: sys.stdout.write(txt)
    return 0


def read_partial(path):
    lines = [l for l in open(path, encoding="utf-8-sig").read().splitlines() if l.strip()]
    header, blocks, errs = None, [], []
    raw = open(path, encoding="utf-8-sig").read().splitlines()
    nums = [i + 1 for i, l in enumerate(raw) if l.strip()]
    read_partial.linemap = {}
    for i, l in enumerate(lines):
        try: o = loads_lenient(l)
        except ValueError as e: errs.append(D("E_PARSE", "/blocks/%d" % len(blocks), "line %d: %s" % (i + 1, e), line=i + 1)); continue
        if i == 0 and isinstance(o, dict) and "smgen" in o: header = o
        elif isinstance(o, dict) and "blocks" in o and "type" not in o: header = {**(header or {}), **o}; blocks += o["blocks"]
        else: read_partial.linemap[len(blocks)] = nums[i]; blocks.append(o)
    doc = dict(header or {"smgen": SMGEN_VERSION}); doc["blocks"] = blocks
    return doc, errs


def cmd_validate(a):
    if a.partial:
        doc, perr = read_partial(a.doc); project = Project(doc, a.doc, base_dir=os.path.dirname(os.path.abspath(a.doc)))
        diags = perr + validate_schema(doc, strict=not a.lenient, partial=True)
        for d in diags:
            m = re.match(r"/blocks/(\d+)", d.get("path", ""))
            if m and "line" not in d: d["line"] = read_partial.linemap.get(int(m.group(1)))
    else:
        project = get_project(a); diags = validate_schema(project.doc, strict=not a.lenient)
    code = EXIT["OK"]
    if any(d["severity"] == "error" for d in diags): code = EXIT["SCHEMA"]
    if code == 0 and a.level in ("all", "semantic") and not a.partial:
        from .lint import lint
        lt = lint(project, a.profile or "default"); diags += lt
        code = exit_for(lt, fail_threshold(a))
    emit(a, {"ok": code == 0, "diagnostics": diags}, "\n".join(fmt_diag(d) for d in diags) or "valid")
    return code


def cmd_lint(a):
    from .lint import lint, autofix, coverage_report
    project = get_project(a)
    sd, errs = schema_gate(project, a)
    if errs:
        emit(a, {"ok": False, "diagnostics": sd}, "\n".join(fmt_diag(d) for d in sd)); return EXIT["SCHEMA"]
    cov = loads_lenient(open(a.coverage, encoding="utf-8").read()) if a.coverage else None
    if a.fix:
        doc, applied = autofix(project)
        _write_doc(a, doc, a.doc); project = Project(doc, project.path, project.files, project.manifest, project.base_dir)
        say(a, "applied %d safe fix(es)" % len(applied))
    diags = sd + lint(project, a.profile or "default", cov)
    thr = fail_threshold(a)
    code = exit_for(diags, thr)
    data = {"ok": code == 0, "diagnostics": diags}
    if cov is not None: data["coverage"] = coverage_report(normalize(project.doc), cov)
    emit(a, data, "\n".join(fmt_diag(d) for d in diags) or "clean")
    return code


def _write_doc(a, doc, path):
    if path == "-" : sys.stdout.write(dumps(canonicalize(doc))); return
    if path.endswith(".smgen"): raise SmgenError("in-place edits of .smgen packs: unpack, edit, pack", EXIT["USAGE"])
    open(path, "w", encoding="utf-8").write(dumps(canonicalize(doc)))


def cmd_fix(a):
    from .lint import autofix
    project = get_project(a)
    doc, applied = autofix(project)
    if a.o: open(a.o, "w", encoding="utf-8").write(dumps(canonicalize(doc)))
    elif a.write: _write_doc(a, doc, a.doc)
    emit(a, {"ok": True, "applied": applied}, "%d safe fix(es) applied" % len(applied))
    if not a.o and not a.write and not a.json: sys.stdout.write(dumps(canonicalize(doc)))
    return 0


def _cols_arg(v):
    if v is None: return None
    if str(v).lower() == "auto": return "auto"
    try:
        n = int(v)
    except ValueError:
        raise SmgenError("--columns takes an integer 1-6 or 'auto'", EXIT["USAGE"])
    if not 1 <= n <= 6: raise SmgenError("--columns must be 1-6", EXIT["USAGE"])
    return n


def make_opts(a):
    from .engine import Opts
    return Opts(variants=variants_of(a), answers=getattr(a, "answers", None), density=getattr(a, "density", "auto") or "auto",
                pages=getattr(a, "pages", None), draft=getattr(a, "draft", False), boxes=getattr(a, "boxes", None), fill=getattr(a, "fill", None), columns=_cols_arg(getattr(a, "columns", None)),
                key_page=getattr(a, "key_page", None), contents={"on": True, "off": False, "auto": "auto"}.get(getattr(a, "contents", None)), seed=a.seed or 0, font_dirs=font_dirs_arg(a),
                profile=a.profile or "default", backend=getattr(a, "backend", "native"))


def prepare_checked(project, a, run_lint=True):
    from .lint import lint
    sd = validate_schema(project.doc, strict=not getattr(a, "lenient", False))
    if any(d["severity"] == "error" for d in sd): raise SmgenError("schema invalid", EXIT["SCHEMA"], "E_SCHEMA", sd)
    diags = sd
    if run_lint:
        lt = lint(project, a.profile or "default"); diags = sd + lt
        c = exit_for(lt, fail_threshold(a))
        if c: raise SmgenError("lint failed", c, "E_LINT", diags)
    from .engine import Prep, choose_columns
    opts = make_opts(a)
    want_auto = opts.columns == "auto" or (opts.columns is None and (project.doc.get("page") or {}).get("columns") == "auto")
    tried = None
    if want_auto:
        cands = (project.doc.get("fit") or {}).get("columnOptions") or [1, 2, 3, 4]
        opts.columns, tried = choose_columns(project, opts, opts.pages or (project.doc.get("fit") or {}).get("targetPages"), cands)
    prep = Prep(project, opts); prep.columns_tried = tried
    return prep, diags


def cmd_fit(a):
    from .engine import fit_document
    project = get_project(a)
    try:
        prep, diags = prepare_checked(project, a, run_lint=not a.no_lint)
    except SmgenError as e:
        if e.diagnostics: emit(a, {"ok": False, "error": str(e), "diagnostics": e.diagnostics}, "\n".join(fmt_diag(d) for d in e.diagnostics if d["severity"] == "error"))
        return e.code
    lay, rep = fit_document(prep, a.pages)
    emit(a, rep, ("fit OK: %d page(s), density %s" if rep["ok"] else "fit FAILED: %d page(s) (target %s), density %s") % ((rep["actualPages"], rep["density"]) if rep["ok"] else (rep["actualPages"], rep["targetPages"], rep["density"])))
    return EXIT["OK"] if rep["ok"] else EXIT["FIT"]


def do_render(a, doc_path, out, variants, answers=None, pages=None, draft=None):
    from .engine import Prep, fit_document, render_bytes, fonts_report, Opts
    project = load_project(doc_path)
    aa = argparse.Namespace(**vars(a)); aa.variant = [",".join(variants)] if variants else []
    if answers: aa.answers = answers
    if pages: aa.pages = pages
    if draft is not None: aa.draft = draft
    prep, diags = prepare_checked(project, aa, run_lint=not getattr(a, "no_lint", False))
    lay, rep = fit_document(prep, aa.pages)
    warns = [d for d in diags if d["severity"] != "error"]
    report = {"tool": "SMgen " + TOOL_VERSION, "backend": "native", "doc": os.path.basename(doc_path), "variants": prep.vars_flat,
              "answerPolicy": prep.policy, "columns": prep.geom["cols"], "fit": rep, "diagnostics": warns, "fonts": fonts_report(prep) if prep.fonts.reg else []}
    if not rep["ok"] and not aa.draft:
        report["written"] = False
        return report, EXIT["FIT"]
    if rep["ok"] is False: report["fit"]["draftOverride"] = True
    data, stats = render_bytes(prep, lay, aa.draft)
    report["fonts"] = fonts_report(prep)
    for flag in ("tagged", "pdfa"):
        if getattr(a, flag, False): report["diagnostics"].append(D("W_BACKEND_FEATURE", "", "--%s is not supported by the native backend; flag ignored" % flag, "warn"))
    ib = prep.theme.ink_budget
    report["inkFraction"] = round(stats["ink_fraction"], 4)
    if ib is not None and stats["ink_fraction"] > ib:
        report["diagnostics"].append(D("W_INK_BUDGET", "/theme/print/inkBudget", "estimated ink coverage %.1f%% exceeds budget %.1f%%" % (100 * stats["ink_fraction"], 100 * ib), "warn"))
    os.makedirs(os.path.dirname(os.path.abspath(out)) or ".", exist_ok=True)
    with open(out, "wb") as f: f.write(data)
    report["links"] = {"internal": len(prep.links_wanted - prep.dead_links), "stripped": len(prep.dead_links)}
    report.update({"written": True, "out": out, "pages": lay.npages, "pdfSha256": sha256(data), "docSha256": sha256(dumps(canonicalize(project.doc))),
                   "density": prep.state.density})
    return report, EXIT["OK"]


def cmd_render(a):
    variants = variants_of(a)
    try:
        if a.all_variants:
            project = get_project(a); dv = project.doc.get("variants") or {}
            aud, col = dv.get("audience") or ["student", "teacher"], dv.get("color") or ["color", "mono"]
            outdir = a.o or "."; stem = re.sub(r"\.smgen(\.json)?$|\.json$", "", os.path.basename(a.doc))
            os.makedirs(outdir, exist_ok=True); reports = []; code = 0
            for au in aud:
                for co in col:
                    out = os.path.join(outdir, "%s.%s.%s.pdf" % (stem, au, co))
                    r, c = do_render(a, a.doc, out, variants + [au, co], a.answers, a.pages); reports.append(r); code = code or c
            emit(a, {"ok": code == 0, "renders": reports}, "\n".join("%s -> %s" % (r.get("out"), r.get("pages")) for r in reports))
            return code
        out = a.o or re.sub(r"\.smgen(\.json)?$|\.json$", "", a.doc) + ".pdf"
        def once():
            r, c = do_render(a, a.doc, out, variants, a.answers, a.pages)
            if a.report: open(a.report, "w", encoding="utf-8").write(json.dumps(r, indent=2, ensure_ascii=False) + "\n")
            return r, c
        r, c = once()
        txt = ("wrote %s (%d page(s), %s)" % (out, r["pages"], r["density"])) if r.get("written") else "fit failed: %d page(s) vs target %s; nothing written (use --draft to force)" % (r["fit"]["actualPages"], r["fit"]["targetPages"])
        emit(a, r, txt)
        if a.watch:
            m = os.path.getmtime(a.doc)
            try:
                while True:
                    time.sleep(0.7)
                    if os.path.getmtime(a.doc) != m:
                        m = os.path.getmtime(a.doc)
                        try: r, c = once(); say(a, "re-rendered: %s" % ("ok" if c == 0 else "exit %d" % c))
                        except SmgenError as e: say(a, "error: %s" % e)
            except KeyboardInterrupt: pass
        return c
    except SmgenError as e:
        if e.diagnostics: emit(a, {"ok": False, "error": str(e), "diagnostics": e.diagnostics}, "\n".join(fmt_diag(d) for d in e.diagnostics if d["severity"] == "error"))
        raise


def cmd_preview(a):
    from .engine import pdf_to_png, contact_sheet
    outdir = a.o or tempfile.mkdtemp(prefix="smgen-preview-"); os.makedirs(outdir, exist_ok=True)
    pdf = os.path.join(outdir, "preview.pdf")
    a2 = argparse.Namespace(**vars(a)); a2.draft = True
    r, c = do_render(a2, a.doc, pdf, variants_of(a), a.answers, a.pages, draft=a.draft)
    files = pdf_to_png(pdf, os.path.join(outdir, "page"), a.dpi)
    res = {"ok": True, "pages": len(files), "files": [os.path.abspath(f) for f in files], "pdf": os.path.abspath(pdf), "fitOk": r["fit"]["ok"]}
    if a.contact_sheet and files: res["contactSheet"] = os.path.abspath(contact_sheet(files, os.path.join(outdir, "contact.png")))
    emit(a, res, "\n".join(res["files"] + ([res["contactSheet"]] if res.get("contactSheet") else [])))
    return 0


def cmd_patch(a):
    project = get_project(a)
    ops = loads_lenient(sys.stdin.read() if a.ops == "-" else open(a.ops, encoding="utf-8").read())
    new = apply_patch(project.doc, ops)
    sd = validate_schema(new, strict=True)
    errs = [d for d in sd if d["severity"] == "error"]
    if errs:
        emit(a, {"ok": False, "applied": False, "diagnostics": errs}, "patch rejected (fail closed):\n" + "\n".join(fmt_diag(d) for d in errs)); return EXIT["SCHEMA"]
    if a.semantic:
        from .lint import lint
        lt = [d for d in lint(Project(new, project.path, project.files, project.manifest, project.base_dir)) if d["severity"] == "error"]
        if lt: emit(a, {"ok": False, "applied": False, "diagnostics": lt}, "patch rejected:\n" + "\n".join(fmt_diag(d) for d in lt)); return EXIT["LINT"]
    dest = a.o or a.doc
    if a.dry_run: sys.stdout.write(dumps(canonicalize(new))); return 0
    _write_doc(a, new, dest) if dest != "-" else sys.stdout.write(dumps(canonicalize(new)))
    emit(a, {"ok": True, "applied": True, "ops": len(ops["ops"] if isinstance(ops, dict) else ops), "out": dest}, "patched %s" % dest)
    return 0


def cmd_fmt(a):
    project = get_project(a)
    txt = dumps(canonicalize(project.doc))
    if a.check:
        cur = open(a.doc, encoding="utf-8").read()
        if cur != txt: say(a, "%s is not canonical" % a.doc); return EXIT["LINT"]
        return 0
    if a.write: open(a.doc, "w", encoding="utf-8").write(txt); say(a, "formatted " + a.doc)
    else: sys.stdout.write(txt)
    return 0


def _flat(v, p=""):
    if isinstance(v, dict):
        r = {}
        for k, x in v.items(): r.update(_flat(x, "%s/%s" % (p, k)))
        return r or {p: {}}
    if isinstance(v, list):
        r = {}
        for i, x in enumerate(v): r.update(_flat(x, "%s/%d" % (p, i)))
        return r or {p: []}
    return {p: v}


def cmd_diff(a):
    pa, pb = load_project(a.doc), load_project(a.other)
    fa, fb = _flat(canonicalize(pa.doc)), _flat(canonicalize(pb.doc))
    ch = {"added": sorted(set(fb) - set(fa)), "removed": sorted(set(fa) - set(fb)),
          "changed": [{"path": k, "from": fa[k], "to": fb[k]} for k in sorted(set(fa) & set(fb)) if fa[k] != fb[k]]}
    res = {"identical": not (ch["added"] or ch["removed"] or ch["changed"]), **ch}
    if a.visual:
        from .engine import pdf_to_png
        from PIL import Image, ImageChops
        td = tempfile.mkdtemp(prefix="smgen-diff-"); fs = []
        for i, p in enumerate((a.doc, a.other)):
            pdf = os.path.join(td, "%d.pdf" % i); do_render(a, p, pdf, variants_of(a), draft=True); fs.append(pdf_to_png(pdf, os.path.join(td, "p%d" % i), 80))
        diffs = []
        for x, y in zip(fs[0], fs[1]):
            ia, ib = Image.open(x).convert("L"), Image.open(y).convert("L")
            if ia.size != ib.size: diffs.append(1.0); continue
            d = ImageChops.difference(ia, ib).point(lambda v: 255 if v > 24 else 0)
            diffs.append(round(sum(1 for v in d.getdata() if v) / (ia.size[0] * ia.size[1]), 5))
        res["visual"] = {"pagesA": len(fs[0]), "pagesB": len(fs[1]), "pixelDiffPerPage": diffs}
    emit(a, res, "identical" if res["identical"] else "%d added, %d removed, %d changed" % (len(ch["added"]), len(ch["removed"]), len(ch["changed"])))
    return 0


def cmd_pack(a):
    from .pack import build_pack
    r = build_pack(a.doc, a.o or re.sub(r"\.smgen\.json$|\.json$", "", a.doc) + ".smgen"); emit(a, r, "packed %s (%d members)" % (r["out"], r["members"])); return 0


def cmd_unpack(a):
    from .pack import unpack
    names = unpack(a.doc, a.o or re.sub(r"\.smgen$", "", a.doc) + ".unpacked"); emit(a, {"files": names}, "\n".join(names)); return 0


def cmd_assets(a):
    from .pack import assets_list, assets_add, assets_prune
    if a.action == "list": rows = assets_list(a.doc); emit(a, rows, "\n".join("%-40s %8d  %s%s" % (r["path"], r["bytes"], r["sha256"], "" if r["referenced"] else "  (unreferenced)") for r in rows))
    elif a.action == "add":
        if not a.file: raise SmgenError("assets add needs a file", EXIT["USAGE"])
        rel = assets_add(a.doc, a.file, a.name); emit(a, {"asset": rel}, "added " + rel)
    else: d = assets_prune(a.doc, a.dry_run); emit(a, {"pruned": d}, "pruned: " + (", ".join(d) or "nothing"))
    return 0


def cmd_fonts(a):
    from .gfx import FontBook
    fb = FontBook(font_dirs_arg(a)); rows = []
    seen = {}
    for p, stem in sorted(fb.index().items()):
        fam = re.sub(r"(-|_)?(bold|italic|oblique|regular|bolditalic|boldoblique)$", "", os.path.splitext(os.path.basename(p))[0], flags=re.I)
        seen.setdefault(fam, p)
    rows = [{"family": k, "file": v} for k, v in sorted(seen.items())]
    emit(a, rows, "\n".join("%-34s %s" % (r["family"], r["file"]) for r in rows)); return 0


def cmd_theme(a):
    if a.action == "list": emit(a, list_presets(), "\n".join(list_presets())); return 0
    if a.action == "show":
        th = Theme({"preset": a.name or "cram"}, mono=a.mono, dyslexia=a.dyslexia)
        d = {"preset": th.preset, "palette": {k: v for k, v in th.pal.items()}, "type": th.type, "unitPt": th.unit_pt, "density": th.density,
             "rules": th.rules, "print": th.print, "derived": {k: th.hex(k) for k in ("accent.soft", "ok.soft", "warn.soft", "danger.soft")},
             "contrast": {k: round(__import__("smgen.theme", fromlist=["x"]).contrast(th.pal[k], th.pal["paper"]), 2) for k in ("ink", "muted", "accent", "ok", "warn", "danger")}}
        emit(a, d, json.dumps(d, indent=2, ensure_ascii=False)); return 0
    th = Theme({"preset": a.name or "cram"}, mono=a.mono, dyslexia=a.dyslexia)
    ov = {"preset": th.preset, "overrides": {"palette": th.pal, "type": th.type, "print": th.print}}
    emit(a, ov, json.dumps(ov, indent=2, ensure_ascii=False)); return 0


def cmd_explain(a):
    from .engine import fit_document
    project = get_project(a); prep, _ = prepare_checked(project, a, run_lint=False)
    lay, rep = fit_document(prep, a.pages)
    bid = a.block
    if bid in prep.state.dropped: res = {"id": bid, "dropped": True, "why": "dropped by fit loop (priority 5)"}
    elif bid not in lay.placed:
        res = {"id": bid, "placed": False, "why": "block not in flow (pruned by `when`, empty, or id unknown). Known ids: " + ", ".join(sorted(prep.byid))[:300]}
        emit(a, res, res["why"]); return EXIT["USAGE"]
    else:
        p = lay.placed[bid]
        res = {"id": bid, "type": p["blk"]["type"], "page": p["page"] + 1, "column": p["col"] + 1, "span": p["span"], "box": {"x": "%.1fmm" % (p["x"] / 2.8346), "y": "%.1fmm" % (p["y"] / 2.8346), "w": "%.1fmm" % (p["w"] / 2.8346), "h": "%.1fmm" % (p["h"] / 2.8346)},
               "priority": (p["blk"].get("layout") or {}).get("priority", 3), "why": p["why"], "shrinkScale": p["scale"],
               "density": prep.state.density,
               "toolActions": [x for x in rep["applied"] if x["strategy"] == "density" or bid in x.get("blocks", [])]}
    emit(a, res, json.dumps(res, indent=2)); return 0


def cmd_macro(a):
    from .engine import Prep
    project = get_project(a); prep = Prep(project, make_opts(a))
    d = copy.deepcopy(prep.doc); d["blocks"] = prep.flow
    out_json(canonicalize(d)) if True else None
    return 0


def cmd_export(a):
    from .engine import Prep, fit_document, render_bytes, pdf_to_png
    from .export import to_md, to_html
    project = get_project(a); fmt = a.format
    if fmt == "typst": raise SmgenError("typst export/backend is not implemented in this build", EXIT["BACKEND"], "E_BACKEND")
    prep, _ = prepare_checked(project, a, run_lint=False)
    if fmt == "ir":
        d = copy.deepcopy(prep.doc); d["blocks"] = prep.flow; txt = dumps(canonicalize(d))
    elif fmt == "md": txt = to_md(prep)
    elif fmt == "html": txt = to_html(prep)
    elif fmt in ("png", "svg"):
        lay, rep = fit_document(prep, a.pages); data, _ = render_bytes(prep, lay)
        td = tempfile.mkdtemp(prefix="smgen-export-"); pdf = os.path.join(td, "x.pdf"); open(pdf, "wb").write(data)
        if fmt == "png":
            fs = pdf_to_png(pdf, os.path.join(td, "page"), a.dpi or 150); dest = a.o or "page.png"
            import shutil; shutil.copy(fs[0], dest); say(a, "wrote " + dest); return 0
        import shutil, subprocess
        if not shutil.which("pdftocairo"): raise SmgenError("svg export needs pdftocairo (poppler)", EXIT["BACKEND"], "E_BACKEND")
        dest = a.o or "page.svg"; subprocess.run(["pdftocairo", "-svg", "-f", "1", "-l", "1", pdf, dest], check=True); say(a, "wrote " + dest); return 0
    else: raise SmgenError("unknown format " + fmt, EXIT["USAGE"])
    if a.o: open(a.o, "w", encoding="utf-8").write(txt); say(a, "wrote " + a.o)
    else: sys.stdout.write(txt)
    return 0


def _batch_job(args):
    ns = argparse.Namespace(**args["ns"])
    try:
        r, c = do_render(ns, args["doc"], args["out"], args.get("variant", []), args.get("answers"), args.get("pages"))
        return {"doc": args["doc"], "out": args["out"], "exit": c, "pages": r.get("pages"), "pdfSha256": r.get("pdfSha256")}
    except SmgenError as e:
        return {"doc": args["doc"], "out": args["out"], "exit": e.code, "error": str(e)}


RENDER_DEFAULTS = dict(pages=None, answers=None, density="auto", draft=False, no_lint=False, backend="native", variant=None,
                       tagged=False, pdfa=False, boxes=None, fill=None, columns=None, contents=None, key_page=None, ink_saver=False, report=None, watch=False, all_variants=False)


def cmd_batch(a):
    man = loads_lenient(open(a.doc, encoding="utf-8").read())
    base = os.path.dirname(os.path.abspath(a.doc)); jobs = []
    for j in man["jobs"]:
        doc = os.path.join(base, j["doc"]); v = j.get("variant", [])
        v = [v] if isinstance(v, str) else v
        stem = re.sub(r"\.smgen(\.json)?$|\.json$", "", os.path.basename(j["doc"]))
        out = os.path.join(base, j.get("out") or "%s%s.pdf" % (stem, "".join("." + x for x in v)))
        jobs.append({"doc": doc, "out": out, "variant": v, "answers": j.get("answers"), "pages": j.get("pages"),
                     "ns": {**RENDER_DEFAULTS, **{k: x for k, x in vars(a).items() if k not in ("func",)}}})
    if a.jobs and a.jobs > 1:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(a.jobs) as ex: res = list(ex.map(_batch_job, jobs))
    else: res = [_batch_job(j) for j in jobs]
    code = max([r["exit"] for r in res] or [0])
    emit(a, {"ok": code == 0, "results": res}, "\n".join("%s exit=%s" % (r["out"], r["exit"]) for r in res)); return code


def cmd_hash(a):
    project = get_project(a)
    doc_h = sha256(dumps(canonicalize(project.doc)))
    rec = {"docSha256": doc_h, "tool": "SMgen " + TOOL_VERSION, "smgen": SMGEN_VERSION, "members": project.member_hashes() or None}
    try:
        import reportlab; rec["backend"] = "native/reportlab " + reportlab.Version
    except Exception: pass
    if a.pdf: rec["pdfSha256"] = sha256(open(a.pdf, "rb").read())
    if a.source:
        rec["sources"] = {s: sha256(open(s, "rb").read()) for s in a.source}
    rec["provenance"] = {"sources→doc→pdf": [rec.get("sources"), doc_h, rec.get("pdfSha256")]}
    emit(a, rec, doc_h); return 0


def cmd_coverage(a):
    from .lint import coverage_report
    project = get_project(a); terms = loads_lenient(open(a.terms, encoding="utf-8").read())
    rep = coverage_report(normalize(project.doc), terms)
    emit(a, rep, "%d/%d terms covered%s" % (rep["covered"], rep["total"], ("; missing: " + ", ".join(rep["missing"])) if rep["missing"] else ""))
    return 0 if not rep["missing"] else EXIT["LINT"]


def cmd_migrate(a):
    project = get_project(a); d = copy.deepcopy(project.doc)
    if not str(d.get("smgen", "1.0")).startswith("1."): raise SmgenError("no migrator from %s" % d.get("smgen"), EXIT["USAGE"])
    d["smgen"] = a.to; emit(a, {"ok": True, "from": project.doc.get("smgen"), "to": a.to}, "migrated (no structural changes for 1.x)")
    if a.o: open(a.o, "w", encoding="utf-8").write(dumps(canonicalize(d)))
    return 0


# ------------------------------------------------------------------ parser
def add_common(p, top):
    S = {} if top else {"default": argparse.SUPPRESS}
    p.add_argument("--json", action="store_true", **({} if top else S))
    p.add_argument("--quiet", action="store_true", **({} if top else S))
    p.add_argument("--profile", choices=["default", "print", "screen", "draft"], **({"default": None} if top else S))
    p.add_argument("--no-network", action="store_true", help="(default; network is never used at render)", **({} if top else S))
    p.add_argument("--sandbox", action="store_true", help="apply memory/CPU resource caps", **({} if top else S))
    p.add_argument("--seed", type=int, **({"default": 0} if top else S))
    p.add_argument("--jobs", type=int, **({"default": 1} if top else S))
    p.add_argument("--timeout", type=int, help="wall-clock seconds", **({"default": 0} if top else S))
    p.add_argument("--cache-dir", **({"default": None} if top else S))
    p.add_argument("--fail-on", help="severity (info|warn|error) or a diagnostic code", **({"default": None} if top else S))
    p.add_argument("--source-date-epoch", type=int, help="accepted; output timestamps are always fixed", **({"default": None} if top else S))
    p.add_argument("--font-dir", action="append", **({"default": None} if top else S))
    p.add_argument("--lenient", action="store_true", help="unknown keys are warnings, not errors", **({} if top else S))


def build_parser():
    P = argparse.ArgumentParser(prog="smgen", description="SMgen study-sheet generator: validate · lint · fit · render", formatter_class=argparse.RawDescriptionHelpFormatter,
                                epilog="exit codes: 0 ok · 1 usage · 2 schema · 3 lint · 4 fit · 5 asset/security · 6 backend · 7 resource")
    add_common(P, True); P.add_argument("--version", action="version", version="smgen " + TOOL_VERSION)
    sp = P.add_subparsers(dest="cmd", required=True)
    def S(name, func, doc=True, help=None):
        p = sp.add_parser(name, help=help); add_common(p, False); p.set_defaults(func=func)
        if doc: p.add_argument("doc", help="document (.smgen.json | .smgen | -)")
        return p
    p = S("schema", cmd_schema, False, "emit JSON Schema"); p.add_argument("--subset", choices=["authoring"]); p.add_argument("--level", choices=list(LEVELS))
    p = S("guide", cmd_guide, False, "budget-sized authoring manual"); p.add_argument("--tokens", type=int, default=4000); p.add_argument("--level", choices=["core", "study", "all"], default="all")
    S("capabilities", cmd_capabilities, False, "installed presets/backends/fonts/limits")
    p = S("skill", cmd_skill, False, "emit SKILL.md (dense LLM-facing manual, catalog generated from the schema)"); p.add_argument("-o")
    p = S("new", cmd_new, False, "valid skeleton document"); p.add_argument("--preset", default="cram-1page"); p.add_argument("-o")
    p = S("validate", cmd_validate, True, "schema (+semantic) validation"); p.add_argument("--level", choices=["schema", "semantic", "all"], default="schema"); p.add_argument("--partial", action="store_true", help="JSONL: header line + one block per line")
    p = S("lint", cmd_lint, True, "diagnostics + patches"); p.add_argument("--fix", action="store_true"); p.add_argument("--coverage", help="terms.json")
    p = S("fix", cmd_fix, True, "safe autofixes (--safe)"); p.add_argument("--safe", action="store_true", default=True); p.add_argument("-o"); p.add_argument("-w", "--write", action="store_true")
    def renderish(p):
        p.add_argument("--variant", action="append"); p.add_argument("--answers", choices=["inline", "key", "hidden", "margin", "rotate180"])
        p.add_argument("--density", choices=["auto", "comfortable", "compact", "dense"], default="auto"); p.add_argument("--pages", type=int); p.add_argument("--backend", default="native", choices=["native", "typst", "chromium"])
        p.add_argument("--draft", action="store_true"); p.add_argument("--no-lint", action="store_true")
        p.add_argument("--ink-saver", dest="ink_saver", action="store_true", help="print-cheap rendering: grayscale, no tinted/solid fills, patterns instead of colour")
        p.add_argument("--contents", choices=["on", "off", "auto"], help="contents page with title checklist (auto: only for longer material)")
        p.add_argument("--key-page", dest="key_page", action="store_true", default=None, help="answer key on its own final page")
        p.add_argument("--columns", help="fixed column count 1-6 (content is re-flowed and scaled to fit) or 'auto' to pick the best")
        p.add_argument("--fill", dest="fill", action="store_true", default=None, help="scale type/spacing up so content fills the page(s) (or fit.fill)")
        p.add_argument("--no-fill", dest="fill", action="store_false")
        p.add_argument("--boxes", dest="boxes", action="store_true", default=None, help="thin frame around every block (default: on, or page.boxes)")
        p.add_argument("--no-boxes", dest="boxes", action="store_false", help="disable block frames")
    p = S("fit", cmd_fit, True, "measure only; fit report"); renderish(p)
    p = S("render", cmd_render, True, "render PDF"); renderish(p); p.add_argument("-o"); p.add_argument("--report"); p.add_argument("--all-variants", action="store_true"); p.add_argument("--watch", action="store_true"); p.add_argument("--tagged", action="store_true"); p.add_argument("--pdfa", action="store_true")
    p = S("preview", cmd_preview, True, "raster output for vision critique"); renderish(p); p.add_argument("--png", action="store_true", default=True); p.add_argument("--dpi", type=int, default=120); p.add_argument("--contact-sheet", action="store_true"); p.add_argument("-o", help="output directory")
    p = S("patch", cmd_patch, True, "apply JSON Patch atomically"); p.add_argument("--ops", required=True); p.add_argument("-o"); p.add_argument("--dry-run", action="store_true"); p.add_argument("--semantic", action="store_true", help="also reject on lint errors")
    p = S("fmt", cmd_fmt, True, "canonicalize"); p.add_argument("-w", "--write", action="store_true"); p.add_argument("--check", action="store_true")
    p = S("diff", cmd_diff, True, "structural (+visual) diff"); p.add_argument("other"); p.add_argument("--visual", action="store_true"); renderish(p)
    p = S("pack", cmd_pack, True); p.add_argument("-o")
    p = S("unpack", cmd_unpack, True); p.add_argument("-o")
    p = S("assets", cmd_assets, True, "add|list|prune"); p.add_argument("action", choices=["add", "list", "prune"]); p.add_argument("file", nargs="?"); p.add_argument("--name"); p.add_argument("--dry-run", action="store_true")
    S("fonts", cmd_fonts, False, "list available fonts")
    p = S("theme", cmd_theme, False, "list|show|derive"); p.add_argument("action", choices=["list", "show", "derive"]); p.add_argument("name", nargs="?"); p.add_argument("--mono", action="store_true"); p.add_argument("--dyslexia", action="store_true")
    p = S("explain", cmd_explain, True, "why a block landed here"); p.add_argument("--block", required=True); renderish(p)
    p = S("macro", cmd_macro, True, "expand macros -> flat IR"); p.add_argument("action", nargs="?", default="expand"); p.add_argument("--variant", action="append"); p.add_argument("--answers", default=None)
    p = S("export", cmd_export, True, "export ir|html|md|svg|png"); p.add_argument("--format", required=True, choices=["ir", "html", "typst", "md", "svg", "png"]); p.add_argument("-o"); p.add_argument("--dpi", type=int); renderish(p)
    p = S("batch", cmd_batch, True, "parallel builds from a manifest")
    p = S("hash", cmd_hash, True, "content hash + provenance"); p.add_argument("--pdf"); p.add_argument("--source", action="append")
    p = S("coverage", cmd_coverage, True, "required-term coverage"); p.add_argument("--terms", required=True)
    p = S("migrate", cmd_migrate, True); p.add_argument("--to", default="1.0"); p.add_argument("-o")
    return P


def apply_limits(a):
    if a.sandbox:
        try:
            import resource
            resource.setrlimit(resource.RLIMIT_AS, (2 * 2**30, 2 * 2**30)); resource.setrlimit(resource.RLIMIT_CPU, (120, 120))
        except Exception: pass
    if a.timeout:
        try:
            import signal
            def h(sig, frm): raise SmgenError("timeout after %ds" % a.timeout, EXIT["RESOURCE"], "E_TIMEOUT")
            signal.signal(signal.SIGALRM, h); signal.alarm(a.timeout)
        except (ImportError, AttributeError): pass


def main(argv=None):
    P = build_parser(); a = P.parse_args(argv)
    if not hasattr(a, "doc"): a.doc = None
    try:
        apply_limits(a)
        if getattr(a, "backend", "native") != "native":
            raise SmgenError("backend '%s' is not available in this build (native/reportlab only)" % a.backend, EXIT["BACKEND"], "E_BACKEND")
        code = a.func(a)
    except SmgenError as e:
        if a.json and not e.diagnostics: out_json({"ok": False, "error": str(e), "code": e.errcode})
        sys.stderr.write("smgen: %s [%s]\n" % (e, e.errcode)); code = e.code
    except MemoryError:
        sys.stderr.write("smgen: out of memory [E_RESOURCE]\n"); code = EXIT["RESOURCE"]
    except BrokenPipeError: code = 0
    return code


if __name__ == "__main__":
    sys.exit(main())
