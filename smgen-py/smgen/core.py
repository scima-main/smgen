"""smgen.core — units, lenient JSON loading, JSON pointers/patch, hashing, project (pack) loading."""
import json, re, hashlib, os, io, zipfile, posixpath, base64, copy, csv, urllib.parse

TOOL_VERSION = "0.1.0"
SMGEN_VERSION = "1.0"
MM = 72.0 / 25.4
EXIT = dict(OK=0, USAGE=1, SCHEMA=2, LINT=3, FIT=4, ASSET=5, BACKEND=6, RESOURCE=7)
LIMITS = dict(blocks=400, nesting=6, zip_members=2000, zip_total=200 * 2**20,
              zip_member=50 * 2**20, zip_ratio=200, data_uri=256 * 1024, pages=50)


class SmgenError(Exception):
    def __init__(self, message, code=1, errcode="E_USAGE", diagnostics=None):
        super().__init__(message)
        self.code, self.errcode, self.diagnostics = code, errcode, diagnostics or []


# ------------------------------------------------------------------ lenient JSON (JSONC / JSON5 subset)
_WORD = re.compile(r'[^\s{}\[\]:,"\'/]+')


def loads_lenient(text):
    """Accept comments, trailing commas, single quotes, unquoted keys."""
    try:
        return json.loads(text, strict=False)
    except ValueError:
        pass
    toks, i, n = [], 0, len(text)
    while i < n:
        ch = text[i]
        if ch.isspace():
            i += 1
        elif text.startswith("//", i):
            j = text.find("\n", i); i = n if j < 0 else j
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2); i = n if j < 0 else j + 2
        elif ch in "\"'":
            q, j, buf = ch, i + 1, []
            while j < n and text[j] != q:
                if text[j] == "\\" and j + 1 < n:
                    buf.append(text[j:j + 2]); j += 2
                else:
                    buf.append(text[j]); j += 1
            raw = "".join(buf)
            if q == "'":
                raw = raw.replace("\\'", "'").replace('"', '\\"')
            toks.append('"' + raw + '"'); i = j + 1
        elif ch in "{}[]:,":
            toks.append(ch); i += 1
        else:
            m = _WORD.match(text, i)
            if not m:
                raise ValueError("unexpected character %r at %d" % (ch, i))
            toks.append(m.group()); i = m.end()
    out = []
    for k, t in enumerate(toks):
        nxt = toks[k + 1] if k + 1 < len(toks) else ""
        if nxt == ":" and t[0] != '"' and t not in "{}[]:,":
            t = '"' + t + '"'
        if t == "," and nxt in ("}", "]"):
            continue
        out.append(t)
    return json.loads("".join(out), strict=False)


def parse_doc_text(text, what="document"):
    try:
        return loads_lenient(text)
    except ValueError as e:
        raise SmgenError("cannot parse %s: %s" % (what, e), EXIT["SCHEMA"], "E_PARSE")


def dumps(obj):
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"


def sha256(b):
    return hashlib.sha256(b if isinstance(b, bytes) else b.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------ units
_LEN = re.compile(r"^\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*(mm|cm|in|pt|em|%|fr|px)?\s*$", re.I)
LEN_RE = r"^\s*-?(\d+(\.\d+)?|\.\d+)\s*(mm|cm|in|pt|em|%|fr|px)?\s*$"


def is_len(v):
    return (isinstance(v, (int, float)) and not isinstance(v, bool)) or (isinstance(v, str) and bool(_LEN.match(v)))


def parse_len(v, pct=None, em=9.0, default=None):
    """Return points. bare numbers = mm."""
    if v is None:
        return default
    if isinstance(v, (int, float)):
        return float(v) * MM
    m = _LEN.match(str(v))
    if not m:
        return default
    x, u = float(m.group(1)), (m.group(2) or "mm").lower()
    if u == "mm": return x * MM
    if u == "cm": return x * 10 * MM
    if u == "in": return x * 72.0
    if u in ("pt", "px"): return x
    if u == "em": return x * em
    if u == "%": return (pct or 0) * x / 100.0
    if u == "fr": return x  # caller resolves
    return default


def parse_pt(v, default=None):
    return parse_len(v, default=default)


# ------------------------------------------------------------------ JSON pointer / patch
def ptr_esc(s):
    return str(s).replace("~", "~0").replace("/", "~1")


def ptr_split(p):
    if p in ("", "/"):
        return []
    return [x.replace("~1", "/").replace("~0", "~") for x in p.lstrip("/").split("/")]


def ptr_join(*parts):
    return "".join("/" + ptr_esc(x) for x in parts)


def ptr_get(doc, p):
    cur = doc
    for k in ptr_split(p):
        cur = cur[int(k)] if isinstance(cur, list) else cur[k]
    return cur


def walk_blocks(blocks, base="/blocks", depth=1):
    """Yield (pointer, block, depth) for every block incl. nested children."""
    if not isinstance(blocks, list):
        return
    for i, b in enumerate(blocks):
        if not isinstance(b, dict):
            continue
        p = "%s/%d" % (base, i)
        yield p, b, depth
        if isinstance(b.get("children"), list):
            yield from walk_blocks(b["children"], p + "/children", depth + 1)


def find_block_ptr(doc, bid):
    for p, b, _ in walk_blocks(doc.get("blocks", [])):
        if b.get("id") == bid:
            return p
    return None


def _resolve_path(doc, path):
    if path.startswith("#"):
        bid, _, rest = path[1:].partition("/")
        p = find_block_ptr(doc, bid)
        if p is None:
            raise SmgenError("patch path: no block with id '%s'" % bid, EXIT["SCHEMA"], "E_PATCH")
        return p + ("/" + rest if rest else "")
    return path


def apply_patch(doc, ops):
    """RFC6902 subset (+ '#blockid/...' addressing). Atomic: returns a new doc."""
    d = copy.deepcopy(doc)
    if isinstance(ops, dict):
        ops = ops.get("ops", [])
    for n, op in enumerate(ops):
        try:
            _apply_one(d, op)
        except SmgenError:
            raise
        except Exception as e:
            raise SmgenError("patch op %d (%s %s) failed: %s" % (n, op.get("op"), op.get("path"), e),
                            EXIT["SCHEMA"], "E_PATCH")
    return d


def _parent(doc, path):
    parts = ptr_split(path)
    cur = doc
    for k in parts[:-1]:
        cur = cur[int(k)] if isinstance(cur, list) else cur[k]
    return cur, parts[-1] if parts else None


def _apply_one(doc, op):
    kind = op["op"]
    path = _resolve_path(doc, op["path"]) if "path" in op else None
    if kind in ("add", "replace", "test"):
        val = copy.deepcopy(op["value"])
    if kind in ("move", "copy"):
        src = _resolve_path(doc, op["from"])
    if kind == "copy":
        val = copy.deepcopy(ptr_get(doc, src)); kind = "add"
    if kind == "move":
        val = ptr_get(doc, src)
        par, k = _parent(doc, src)
        if isinstance(par, list): par.pop(int(k))
        else: del par[k]
        kind = "add"
    par, k = _parent(doc, path)
    if kind == "add":
        if isinstance(par, list):
            if k == "-": par.append(val)
            else: par.insert(int(k), val)
        else:
            par[k] = val
    elif kind == "replace":
        if isinstance(par, list): par[int(k)] = val
        else:
            if k not in par: raise KeyError(k)
            par[k] = val
    elif kind == "remove":
        if isinstance(par, list): par.pop(int(k))
        else: del par[k]
    elif kind == "test":
        cur = par[int(k)] if isinstance(par, list) else par[k]
        if cur != val: raise ValueError("test failed")
    else:
        raise ValueError("unknown op %s" % kind)


# ------------------------------------------------------------------ ids
def assign_ids(doc):
    """Deterministically give every id-less block an id (b01, b02 …). Returns number assigned."""
    used = {b.get("id") for _, b, _ in walk_blocks(doc.get("blocks", [])) if b.get("id")}
    n = c = 0
    for _, b, _ in walk_blocks(doc.get("blocks", [])):
        if not b.get("id"):
            while True:
                n += 1
                cand = "b%02d" % n
                if cand not in used:
                    break
            b["id"] = cand; used.add(cand); c += 1
    return c


# ------------------------------------------------------------------ Project (doc + pack members)
class Project:
    def __init__(self, doc, path=None, files=None, manifest=None, base_dir=None):
        self.doc, self.path, self.files, self.manifest = doc, path, files, manifest
        self.base_dir = base_dir
        self.themes, self.partials = {}, {}
        if files:
            for name, data in files.items():
                if name.startswith("theme/") and name.endswith(".json"):
                    self.themes[posixpath.basename(name)[:-5]] = parse_doc_text(data.decode("utf-8"), name)
                if name.startswith("partials/") and name.endswith(".json"):
                    self.partials[posixpath.basename(name)[:-5]] = parse_doc_text(data.decode("utf-8"), name)

    # -- asset resolution (no network, no traversal)
    def asset_bytes(self, uri):
        if not isinstance(uri, str):
            raise SmgenError("bad asset uri", EXIT["ASSET"], "E_ASSET_MISSING")
        if uri.startswith("data:"):
            head, _, payload = uri.partition(",")
            data = base64.b64decode(payload) if ";base64" in head else urllib.parse.unquote_to_bytes(payload)
            return data
        if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", uri):
            raise SmgenError("network asset not allowed: %s" % uri, EXIT["ASSET"], "E_NETWORK")
        name = posixpath.normpath(uri.replace("\\", "/"))
        if name.startswith("/") or name.startswith("..") or ":" in name.split("/")[0]:
            raise SmgenError("path escapes project: %s" % uri, EXIT["ASSET"], "E_PATH_TRAVERSAL")
        if self.files is not None:
            if name in self.files:
                return self.files[name]
            raise SmgenError("asset not in pack: %s" % uri, EXIT["ASSET"], "E_ASSET_MISSING")
        if self.base_dir:
            full = os.path.realpath(os.path.join(self.base_dir, name))
            root = os.path.realpath(self.base_dir)
            if not (full == root or full.startswith(root + os.sep)):
                raise SmgenError("path escapes project: %s" % uri, EXIT["ASSET"], "E_PATH_TRAVERSAL")
            if os.path.isfile(full):
                with open(full, "rb") as f:
                    return f.read()
        raise SmgenError("asset not found: %s" % uri, EXIT["ASSET"], "E_ASSET_MISSING")

    def has_asset(self, uri):
        try:
            self.asset_bytes(uri); return True
        except SmgenError:
            return False

    def dataset(self, ref):
        """Load data/*.csv|json (or inline defs.datasets name)."""
        ds = (self.doc.get("defs") or {}).get("datasets") or {}
        key = ref[1:] if ref.startswith("@") else ref
        if key in ds:
            v = ds[key]
            return v.get("rows", v) if isinstance(v, dict) else v
        raw = self.asset_bytes(ref).decode("utf-8-sig")
        if ref.lower().endswith(".csv"):
            return list(csv.DictReader(io.StringIO(raw)))
        return parse_doc_text(raw, ref)

    def member_hashes(self):
        h = {}
        for name, data in (self.files or {}).items():
            if name != "manifest.json":
                h[name] = sha256(data)
        return dict(sorted(h.items()))


def _safe_member(name):
    n = posixpath.normpath(name.replace("\\", "/"))
    if n.startswith("/") or n.startswith("..") or "/../" in n or re.match(r"^[A-Za-z]:", n):
        raise SmgenError("unsafe zip member %r" % name, EXIT["ASSET"], "E_PATH_TRAVERSAL")
    return n


def read_pack(path_or_bytes):
    zf = zipfile.ZipFile(io.BytesIO(path_or_bytes) if isinstance(path_or_bytes, bytes) else path_or_bytes)
    infos = zf.infolist()
    if len(infos) > LIMITS["zip_members"]:
        raise SmgenError("too many members in pack", EXIT["ASSET"], "E_ZIP_LIMIT")
    total, files = 0, {}
    for zi in infos:
        if zi.is_dir():
            continue
        name = _safe_member(zi.filename)
        total += zi.file_size
        if zi.file_size > LIMITS["zip_member"] or total > LIMITS["zip_total"]:
            raise SmgenError("pack too large", EXIT["ASSET"], "E_ZIP_BOMB")
        if zi.compress_size and zi.file_size / zi.compress_size > LIMITS["zip_ratio"] and zi.file_size > 2**20:
            raise SmgenError("suspicious compression ratio in %s" % name, EXIT["ASSET"], "E_ZIP_BOMB")
        files[name] = zf.read(zi)
    return files


def load_project(path, text=None):
    """Load .smgen (zip), .smgen.json/.json/.jsonc/.json5, or '-' (stdin)."""
    if path == "-":
        import sys
        return Project(parse_doc_text(sys.stdin.read()), "-", base_dir=os.getcwd())
    if not os.path.exists(path):
        raise SmgenError("no such file: %s" % path, EXIT["USAGE"], "E_USAGE")
    if zipfile.is_zipfile(path):
        files = read_pack(path)
        if "manifest.json" not in files:
            raise SmgenError("pack lacks manifest.json", EXIT["SCHEMA"], "E_MANIFEST")
        man = parse_doc_text(files["manifest.json"].decode("utf-8"), "manifest.json")
        for name, h in (man.get("files") or {}).items():
            if name not in files or sha256(files[name]) != h:
                raise SmgenError("hash mismatch for %s" % name, EXIT["ASSET"], "E_HASH")
        entry = man.get("entrypoint", "document.json")
        if entry not in files:
            raise SmgenError("entrypoint %s missing" % entry, EXIT["SCHEMA"], "E_MANIFEST")
        return Project(parse_doc_text(files[entry].decode("utf-8"), entry), path, files, man)
    with open(path, "r", encoding="utf-8-sig") as f:
        doc = parse_doc_text(f.read(), path)
    return Project(doc, path, base_dir=os.path.dirname(os.path.abspath(path)))
