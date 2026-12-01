"""smgen.text — SMgen-markdown inline grammar -> reportlab paragraph markup; LaTeX subset -> text markup."""
import re
from xml.sax.saxutils import escape as _xesc

UNICODE_OK = True  # set False when only builtin latin-1 fonts are available
PH0 = 0xE000

GREEK = dict(alpha="α", beta="β", gamma="γ", delta="δ", epsilon="ε", varepsilon="ε", zeta="ζ", eta="η", theta="θ", iota="ι",
             kappa="κ", lambda_="λ", mu="μ", nu="ν", xi="ξ", pi="π", rho="ρ", sigma="σ", tau="τ", upsilon="υ", phi="φ",
             varphi="φ", chi="χ", psi="ψ", omega="ω", Gamma="Γ", Delta="Δ", Theta="Θ", Lambda="Λ", Xi="Ξ", Pi="Π",
             Sigma="Σ", Phi="Φ", Psi="Ψ", Omega="Ω")
GREEK["lambda"] = "λ"
SYM = dict(cdot="·", times="×", pm="±", mp="∓", le="≤", leq="≤", ge="≥", geq="≥", neq="≠", ne="≠", approx="≈", sim="∼",
           equiv="≡", rightarrow="→", to="→", leftarrow="←", Rightarrow="⇒", Leftarrow="⇐", leftrightarrow="↔",
           rightleftharpoons="⇌", infty="∞", sum="Σ", prod="Π", int="∫", partial="∂", nabla="∇", degree="°", circ="°",
           ldots="…", dots="…", cdots="⋯", propto="∝", ll="≪", gg="≫", in_="∈", forall="∀", exists="∃", cup="∪", cap="∩",
           subset="⊂", emptyset="∅", angle="∠", div="÷", ast="∗", prime="′", uparrow="↑", downarrow="↓", hbar="ħ",
           ell="ℓ", sin="sin", cos="cos", tan="tan", log="log", ln="ln", exp="exp", lim="lim", min="min", max="max", Delta_="Δ")
SYM["in"] = "∈"
_BOLD = ("mathbf", "textbf", "boldsymbol")
_TEXT = ("text", "mathrm", "mathit", "operatorname", "textrm", "mathsf")
_FALLBACK = {"→": "->", "←": "<-", "⇒": "=>", "≠": "!=", "≤": "<=", "≥": ">=", "≈": "~", "✓": "v", "✗": "x", "★": "*",
             "⚠": "!", "✎": ">", "≡": "=", "•": "-", "–": "-", "—": "-", "“": '"', "”": '"', "’": "'", "‘": "'", "…": "..."}


def esc(s):
    return _xesc(s)


def fallback(s):
    if UNICODE_OK:
        return s
    s = "".join(_FALLBACK.get(c, c) for c in s)
    return s.encode("latin-1", "replace").decode("latin-1")


# ------------------------------------------------------------------ LaTeX subset
def tex_errors(s):
    errs = []
    depth = 0
    for ch in re.sub(r"\\[{}]", "", s):
        depth += (ch == "{") - (ch == "}")
        if depth < 0:
            errs.append("unbalanced '}'"); depth = 0
    if depth: errs.append("unbalanced '{'")
    for m in re.finditer(r"\\([A-Za-z]+)", s):
        c = m.group(1)
        if c not in GREEK and c not in SYM and c not in ("frac", "sqrt", "left", "right", "quad", "qquad", "text", "mathrm", "mathbf",
                                                         "mathit", "operatorname", "textbf", "textrm", "mathsf", "boldsymbol", "dfrac", "tfrac", "eqref",
                                                         "overline", "hat", "bar", "vec", "dot"):
            errs.append("unknown command \\%s" % c)
    return errs


def eqrefs_in(text):
    """ids referenced via @eq(id) or \\eqref{id}"""
    if isinstance(text, list): text = inline_to_md(text)
    t = text or ""
    return re.findall(r"@eq\(([\w.\-]+)\)", t) + re.findall(r"\\eqref\{([\w.\-]+)\}", t)


def dest(bid):
    return "b_" + re.sub(r"[^\w.\-]", "_", str(bid))


def tdest(term):
    return "t_" + re.sub(r"[^\w]+", "_", plain(term).lower()).strip("_")


def tex_to_markup(s, errs=None, env=None):
    out, i, n = [], 0, len(s)

    def group(i):
        while i < n and s[i] == " ": i += 1
        if i >= n: return "", i
        if s[i] == "{":
            depth, j = 0, i
            while j < n:
                if s[j] == "{": depth += 1
                elif s[j] == "}":
                    depth -= 1
                    if depth == 0: break
                j += 1
            return s[i + 1:j], j + 1
        if s[i] == "\\":
            m = re.match(r"\\([A-Za-z]+|.)", s[i:])
            return m.group(0), i + len(m.group(0))
        return s[i], i + 1

    while i < n:
        ch = s[i]
        if ch == "\\":
            m = re.match(r"\\([A-Za-z]+|.)", s[i:], re.S)
            cmd = m.group(1); i += len(m.group(0))
            if cmd[0].isalpha():
                while i < n and s[i] == " ": i += 1
            if cmd in ("frac", "dfrac", "tfrac"):
                a, i = group(i); b, i = group(i)
                vf = {("1", "2"): "½", ("1", "3"): "⅓", ("2", "3"): "⅔", ("1", "4"): "¼", ("3", "4"): "¾"}.get((a.strip(), b.strip()))
                if vf: out.append(vf); continue
                pa, pb = tex_to_markup(a, errs, env), tex_to_markup(b, errs, env)
                wrap = lambda t, raw: t if re.fullmatch(r"[\w.]+", raw.strip()) else "(" + t + ")"
                out.append(wrap(pa, a) + "/" + wrap(pb, b))
            elif cmd == "eqref":
                a, i = group(i); out.append(env.eq_markup(a.strip()) if env is not None else "(%s)" % esc(a))
            elif cmd == "sqrt":
                a, i = group(i); out.append("√(" + tex_to_markup(a, errs, env) + ")")
            elif cmd in _TEXT:
                a, i = group(i); out.append(esc(a))
            elif cmd in _BOLD:
                a, i = group(i); out.append("<b>" + tex_to_markup(a, errs, env) + "</b>")
            elif cmd in ("overline", "bar", "hat", "vec", "dot"):
                a, i = group(i); out.append(tex_to_markup(a, errs, env) + {"overline": "̄", "bar": "̄", "hat": "̂", "vec": "⃗", "dot": "̇"}[cmd])
            elif cmd in ("left", "right"):
                if i < n and s[i] == ".": i += 1
            elif cmd in GREEK: out.append(GREEK[cmd])
            elif cmd in SYM: out.append(SYM[cmd])
            elif cmd in (",", ";", ":", "!", " ", "quad", "qquad", "\\"): out.append(" ")
            elif cmd in "{}%&#_$": out.append(esc(cmd))
            else:
                if errs is not None: errs.append("unknown command \\" + cmd)
                out.append(esc(cmd))
        elif ch in "^_":
            a, i = group(i + 1)
            tag = "super" if ch == "^" else "sub"
            out.append("<%s>%s</%s>" % (tag, tex_to_markup(a, errs, env), tag))
        elif ch == "{":
            a, i = group(i); out.append(tex_to_markup(a, errs, env))
        elif ch == "}":
            i += 1
        elif ch == "~":
            out.append(" "); i += 1
        else:
            out.append(esc(ch)); i += 1
    return "".join(out)


# ------------------------------------------------------------------ SMgen-markdown
def inline_to_md(nodes):
    parts = []
    for nd in nodes:
        if not isinstance(nd, dict): parts.append(str(nd)); continue
        t, s = nd.get("t", "text"), nd.get("s", "")
        if t == "br": parts.append("\n"); continue
        if t == "math": parts.append("$%s$" % s); continue
        if t == "code": parts.append("`%s`" % s); continue
        if t == "term": s = "[[%s]]" % s
        for m in nd.get("marks", []):
            s = {"b": "**%s**", "i": "*%s*", "s": "~~%s~~", "mark": "==%s==", "sub": "~%s~", "sup": "^%s^", "u": "%s"}[m] % s
        if nd.get("token"): s = "{.%s}%s{/.}" % (nd["token"], s)
        parts.append(s)
    return "".join(parts)


class TextEnv:
    """Context for inline conversion; renderer subclasses/duck-types the hooks."""
    cloze_show = True
    sources = ()
    def ref(self, rid): return rid
    def page(self, rid): return "?"
    def term(self, t): pass
    # markup hooks (renderer overrides these to emit internal links)
    def ref_markup(self, rid): return "<i>%s</i>" % esc(str(self.ref(rid)))
    def page_markup(self, rid): return str(self.page(rid))
    def eq_markup(self, rid): return "(?)"
    def term_markup(self, t, th):
        self.term(t)
        return '<font color="%s"><b>%s</b></font>' % (th.hex("accent"), t)
    def cloze(self, cid, ans): pass
    def blank_width(self): return None


def to_markup(text, th, env=None, mono_font="Mono"):
    env = env or TextEnv()
    if isinstance(text, list): text = inline_to_md(text)
    s = "" if text is None else str(text)
    store = []

    def hold(x):
        store.append(x); return chr(PH0 + len(store) - 1)

    s = re.sub(r"(?<!\\)`([^`\n]+)`", lambda m: hold('<font name="%s" backColor="%s">%s</font>' % (mono_font, th.hex("muted.soft"), esc(m.group(1)))), s)
    def mathrep(m):
        errs = []
        return hold(tex_to_markup(m.group(1), errs, env))
    s = re.sub(r"(?<![\\$])\$(?=\S)([^$\n]*?\S)\$(?!\d)", mathrep, s)
    s = re.sub(r"\\eqref\{([\w.\-]+)\}", lambda m: hold(env.eq_markup(m.group(1))), s)
    s = re.sub(r"\\(.)", lambda m: hold(esc(m.group(1))), s, flags=re.S)
    s = esc(s)
    s = re.sub(r"\{\{c(\d+)::(.+?)\}\}", lambda m: hold(_cloze(m, th, env)), s)
    s = re.sub(r"\[\[([^\]]+)\]\]", lambda m: hold(env.term_markup(m.group(1), th)), s)
    s = re.sub(r"@ref\(([\w.\-]+)\)", lambda m: hold(env.ref_markup(m.group(1))), s)
    s = re.sub(r"@page\(([\w.\-]+)\)", lambda m: hold(env.page_markup(m.group(1))), s)
    s = re.sub(r"@eq\(([\w.\-]+)\)", lambda m: hold(env.eq_markup(m.group(1))), s)
    s = re.sub(r"\[\^(\w+)\]", lambda m: "<super>%s</super>" % m.group(1), s)
    srcs = set(env.sources) | set()
    s = re.sub(r"\[(S\d+|%s)\]" % "|".join(map(re.escape, srcs)) if srcs else r"\[(S\d+)\]",
               lambda m: '<super><font color="%s">[%s]</font></super>' % (th.hex("muted"), m.group(1)), s)
    s = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", lambda m: '<a href="%s" color="%s"><u>%s</u></a>' % (m.group(2), th.hex("accent"), m.group(1)), s)
    s = re.sub(r"\{\.(\w+)\}(.+?)\{/\.\}", lambda m: _span(m, th), s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"~~(.+?)~~", r"<strike>\1</strike>", s)
    s = re.sub(r"==(.+?)==", lambda m: ("<u>%s</u>" % m.group(1)) if th.ink_saver else '<font backColor="%s">%s</font>' % (th.hex("mark"), m.group(1)), s)
    ital = "<b>\\1</b>" if th.no_italics else "<i>\\1</i>"
    s = re.sub(r"(?<![\*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)", ital, s)
    s = re.sub(r"\^([^\s^]+)\^", r"<super>\1</super>", s)
    s = re.sub(r"~([^\s~]+)~", r"<sub>\1</sub>", s)
    s = s.replace("\n", "<br/>")
    s = re.sub("[\ue000-\uf8ff]", lambda m: store[ord(m.group()) - PH0], s)
    return fallback(s)


def _span(m, th):
    tok, body = m.group(1), m.group(2)
    if tok == "mark": return ("<u>%s</u>" % body) if th.ink_saver else '<font backColor="%s">%s</font>' % (th.hex("mark"), body)
    inner = "<b>%s</b>" % body if tok in ("danger", "warn") else body
    return '<font color="%s">%s</font>' % (th.hex(tok), inner)


def _cloze(m, th, env):
    cid, ans = "c" + m.group(1), m.group(2)
    env.cloze(cid, re.sub(r"<[^>]+>", "", ans.replace("&amp;", "&")))
    if env.cloze_show:
        return '<font color="%s"><b><u>%s</u></b></font>' % (th.hex("accent"), ans)
    bw = env.blank_width()
    n = max(8, int(len(re.sub(r"<[^>]+>", "", ans)) * 1.4)) if bw is None else max(4, int(bw))
    tag = "<super><font color=\"%s\" size=\"6\">%s</font></super>" % (th.hex("muted"), cid[1:]) if getattr(env, "numbered", False) else ""
    return "&nbsp;" + "_" * n + tag + "&nbsp;"


def plain(text):
    """Strip SMgen-markdown to plain text."""
    if isinstance(text, list): text = inline_to_md(text)
    s = "" if text is None else str(text)
    s = re.sub(r"\{\{c\d+::(.+?)\}\}", r"\1", s)
    s = re.sub(r"\[\[([^\]]+)\]\]", r"\1", s)
    s = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s)
    s = re.sub(r"\{\.\w+\}(.+?)\{/\.\}", r"\1", s)
    s = re.sub(r"@(?:eq|ref|page)\(([\w.\-]+)\)", r"(\1)", s)
    s = re.sub(r"(\*\*|~~|==|`)", "", s)
    s = re.sub(r"\$([^$]*)\$", lambda m: re.sub(r"<[^>]+>", "", tex_to_markup(m.group(1))), s)
    return re.sub(r"\\(.)", r"\1", s)


def terms_in(text):
    if isinstance(text, list): text = inline_to_md(text)
    return re.findall(r"\[\[([^\]]+)\]\]", text or "") if isinstance(text, str) else []


def math_spans(text):
    if isinstance(text, list): text = inline_to_md(text)
    return re.findall(r"(?<![\\$])\$(?=\S)([^$\n]*?\S)\$(?!\d)", text or "") if isinstance(text, str) else []
