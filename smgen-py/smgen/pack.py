"""smgen.pack — .smgen ZIP packs: pack/unpack/assets/fonts; deterministic archives; lock files."""
import io, json, os, re, sys, zipfile, posixpath
from .core import (SmgenError, EXIT, Project, TOOL_VERSION, SMGEN_VERSION, sha256, dumps, read_pack, _safe_member,
                   walk_blocks, load_project, parse_doc_text)
from .spec import canonicalize

DIRS = ("assets", "data", "partials", "theme", "fonts")


def _refs(doc):
    out = set()
    def rec(v, k=None):
        if isinstance(v, dict):
            for kk, x in v.items(): rec(x, kk)
        elif isinstance(v, list):
            for x in v: rec(x, k)
        elif isinstance(v, str) and k in ("asset", "dataRef", "over") and not v.startswith(("data:", "@")) and "://" not in v:
            out.add(posixpath.normpath(v.replace("\\", "/")))
    rec(doc)
    return out


def _zip_bytes(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name in sorted(files):
            zi = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0)); zi.compress_type = zipfile.ZIP_DEFLATED; zi.external_attr = 0o644 << 16
            z.writestr(zi, files[name])
    return buf.getvalue()


def build_pack(doc_path, out_path, include_all=True):
    proj = load_project(doc_path)
    if proj.files is not None: raise SmgenError("already a pack", EXIT["USAGE"])
    doc = canonicalize(proj.doc)
    files = {"document.json": dumps(doc).encode("utf-8")}
    base = proj.base_dir
    wanted = _refs(doc)
    for d in DIRS:
        full = os.path.join(base, d)
        if include_all and os.path.isdir(full):
            for root, _, fs in os.walk(full):
                for f in fs:
                    rel = posixpath.join(*os.path.relpath(os.path.join(root, f), base).split(os.sep))
                    if os.path.getsize(os.path.join(root, f)) > 50 * 2**20: raise SmgenError("member too large: " + rel, EXIT["ASSET"])
                    files[rel] = open(os.path.join(root, f), "rb").read()
    for rel in wanted:
        if rel not in files:
            files[rel] = proj.asset_bytes(rel)           # raises E_ASSET_MISSING / E_PATH_TRAVERSAL
    fonts = {n: {"license": "unrecorded"} for n in files if n.startswith("fonts/")}
    manifest = {"smgen": SMGEN_VERSION, "entrypoint": "document.json", "requires": doc.get("requires", []),
                "files": {n: sha256(b) for n, b in sorted(files.items())}, "fonts": fonts}
    lock = {"tool": "SMgen", "toolVersion": TOOL_VERSION, "python": sys.version.split()[0], "docSha256": sha256(files["document.json"]),
            "members": manifest["files"]}
    try:
        import reportlab; lock["backends"] = {"native": "reportlab " + reportlab.Version}
    except Exception: pass
    files["lock.json"] = dumps(lock).encode("utf-8"); manifest["files"]["lock.json"] = sha256(files["lock.json"])
    files["manifest.json"] = dumps(manifest).encode("utf-8")
    data = _zip_bytes(files)
    with open(out_path, "wb") as f: f.write(data)
    return {"out": out_path, "members": len(files), "sha256": sha256(data)}


def unpack(path, outdir):
    files = read_pack(path)
    os.makedirs(outdir, exist_ok=True)
    for name, data in files.items():
        n = _safe_member(name); dest = os.path.join(outdir, *n.split("/"))
        if not os.path.realpath(dest).startswith(os.path.realpath(outdir) + os.sep): raise SmgenError("unsafe member " + name, EXIT["ASSET"], "E_PATH_TRAVERSAL")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f: f.write(data)
    return sorted(files)


def assets_list(path):
    proj = load_project(path)
    refs = _refs(proj.doc)
    members = proj.files if proj.files is not None else {}
    rows = []
    for n in sorted(members):
        if n.split("/")[0] in ("assets", "data", "fonts", "partials", "theme"):
            rows.append({"path": n, "bytes": len(members[n]), "sha256": sha256(members[n])[:16], "referenced": n in refs})
    if proj.files is None and proj.base_dir:
        for d in ("assets", "data", "fonts"):
            full = os.path.join(proj.base_dir, d)
            for root, _, fs in os.walk(full) if os.path.isdir(full) else []:
                for f in sorted(fs):
                    rel = posixpath.join(*os.path.relpath(os.path.join(root, f), proj.base_dir).split(os.sep))
                    b = open(os.path.join(root, f), "rb").read()
                    rows.append({"path": rel, "bytes": len(b), "sha256": sha256(b)[:16], "referenced": rel in refs})
    return rows


def assets_add(path, src, name=None):
    data = open(src, "rb").read()
    rel = "assets/" + (name or os.path.basename(src))
    if zipfile.is_zipfile(path):
        files = read_pack(path); files[rel] = data
        man = json.loads(files["manifest.json"]); man["files"][rel] = sha256(data); man["files"].pop("manifest.json", None)
        files["manifest.json"] = dumps(man).encode()
        with open(path, "wb") as f: f.write(_zip_bytes(files))
    else:
        d = os.path.join(os.path.dirname(os.path.abspath(path)), "assets"); os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, os.path.basename(rel)), "wb") as f: f.write(data)
    return rel


def assets_prune(path, dry=False):
    if not zipfile.is_zipfile(path): raise SmgenError("prune needs a .smgen pack", EXIT["USAGE"])
    files = read_pack(path); proj = load_project(path)
    refs = _refs(proj.doc)
    drop = [n for n in files if n.split("/")[0] in ("assets", "data") and n not in refs]
    if not dry:
        for n in drop: files.pop(n)
        man = json.loads(files["manifest.json"])
        for n in drop: man["files"].pop(n, None)
        files["manifest.json"] = dumps(man).encode()
        with open(path, "wb") as f: f.write(_zip_bytes(files))
    return drop
