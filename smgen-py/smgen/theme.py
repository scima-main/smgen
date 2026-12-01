"""smgen.theme — presets, design tokens, derived variants (mono, dyslexia), contrast math."""
import copy
from reportlab.lib.colors import Color
from .core import parse_len, SmgenError

BASE_PAL = dict(paper="#ffffff", ink="#14181f", muted="#4f5866", accent="#1f6feb", ok="#1a7f37", warn="#8a5a00",
                danger="#cf222e", mark="#fff0a0", rule="#c3c9d2")
DENSITY = {"comfortable": dict(font=1.0, space=1.0, lead=1.0),
           "compact": dict(font=0.93, space=0.72, lead=0.97),
           "dense": dict(font=0.86, space=0.5, lead=0.94)}
TONE_TOKEN = {"tip": "ok", "warn": "warn", "trap": "danger", "remember": "accent", "exam": "accent", "definition": "muted",
              "ok": "ok", "danger": "danger", "accent": "accent", "muted": "muted", "ink": "ink", "mark": "warn"}

_T = lambda fam, size, lead, scale: {"body": {"family": fam, "size": size, "leading": lead},
                                     "display": {"family": "Inter Tight", "weight": 700},
                                     "mono": {"family": "JetBrains Mono"}, "scale": scale}
PRESETS = {
 "clean": dict(palette={}, type=_T("Source Sans 3", "9.5pt", 1.3, 1.2), space={"unit": "2.2mm"},
               rules={"hairline": "0.3pt", "box": "0.6pt", "radius": 2}, density="comfortable", print={}),
 "cram": dict(palette={}, type=_T("Source Sans 3", "8.2pt", 1.22, 1.15), space={"unit": "1.7mm"},
              rules={"hairline": "0.3pt", "box": "0.6pt", "radius": 1.5}, density="compact", print={}),
 "notebook": dict(palette={"paper": "#fffdf3", "rule": "#b9c9e8", "accent": "#2457c5"}, type=_T("Source Sans 3", "9.5pt", 1.35, 1.18),
                  space={"unit": "2mm"}, rules={"hairline": "0.3pt", "box": "0.6pt", "radius": 1}, density="comfortable",
                  print={"ruled": True}),
 "blueprint": dict(palette={"paper": "#0d3b78", "ink": "#f3f7ff", "muted": "#c4d4ee", "accent": "#7fd1ff", "ok": "#8ff0a4",
                            "warn": "#ffd479", "danger": "#ff9a9a", "mark": "#2d62a8", "rule": "#4f7cc0"},
                   type=_T("Source Sans 3", "8.8pt", 1.28, 1.15), space={"unit": "1.9mm"},
                   rules={"hairline": "0.35pt", "box": "0.7pt", "radius": 0}, density="compact", print={}),
 "mono-laser": dict(palette={"accent": "#222222", "ok": "#333333", "warn": "#444444", "danger": "#111111", "muted": "#444444",
                             "mark": "#e6e6e6", "rule": "#999999"},
                    type=_T("Source Sans 3", "8.6pt", 1.25, 1.15), space={"unit": "1.8mm"},
                    rules={"hairline": "0.35pt", "box": "0.6pt", "radius": 1}, density="compact",
                    print={"monoSafe": True, "patterns": True, "inkBudget": 0.1}),
 "ink-saver": dict(palette={"ink": "#1a1a1a", "muted": "#505050", "accent": "#303030", "ok": "#3a3a3a", "warn": "#444444", "danger": "#222222",
                           "mark": "#ffffff", "rule": "#a8a8a8"},
                  type=_T("Source Sans 3", "8.6pt", 1.26, 1.15), space={"unit": "1.8mm"},
                  rules={"hairline": "0.3pt", "box": "0.5pt", "radius": 1}, density="compact",
                  print={"inkSaver": True, "monoSafe": True, "patterns": True, "inkBudget": 0.03}),
 "high-contrast": dict(palette={"ink": "#000000", "muted": "#222222", "accent": "#0000b3", "ok": "#005a1f", "warn": "#6b3d00",
                                "danger": "#a00000", "rule": "#000000"},
                       type=_T("Source Sans 3", "10pt", 1.35, 1.2), space={"unit": "2.2mm"},
                       rules={"hairline": "0.5pt", "box": "1pt", "radius": 0}, density="comfortable", print={"minContrast": 7}),
 "dyslexia": dict(palette={"paper": "#fff9e8"}, type=_T("Atkinson Hyperlegible", "10.5pt", 1.55, 1.2), space={"unit": "2.6mm"},
                  rules={"hairline": "0.4pt", "box": "0.8pt", "radius": 2}, density="comfortable",
                  print={"noItalics": True, "noJustify": True}),
 "exam-booklet": dict(palette={}, type=_T("Source Sans 3", "10pt", 1.35, 1.15), space={"unit": "2.4mm"},
                      rules={"hairline": "0.3pt", "box": "0.6pt", "radius": 0}, density="comfortable",
                      print={"monoSafe": True, "examBooklet": True}),
}


def _merge(a, b):
    for k, v in (b or {}).items():
        if isinstance(v, dict) and isinstance(a.get(k), dict): _merge(a[k], v)
        else: a[k] = copy.deepcopy(v)
    return a


def hex_to_rgb(h):
    h = h.lstrip("#")
    if len(h) == 3: h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def rgb_to_hex(rgb):
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(c * 255))) for c in rgb)


def lum(rgb):
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (f(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(h1, h2):
    a, b = lum(hex_to_rgb(h1)), lum(hex_to_rgb(h2))
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


def mix(h1, h2, t):
    a, b = hex_to_rgb(h1), hex_to_rgb(h2)
    return rgb_to_hex(tuple(x * (1 - t) + y * t for x, y in zip(a, b)))


def darken_to_contrast(fg, bg, need):
    """Move fg toward ink-ish (or white on dark bg) until contrast >= need."""
    target = "#000000" if lum(hex_to_rgb(bg)) > 0.4 else "#ffffff"
    for i in range(1, 21):
        c = mix(fg, target, i / 20.0)
        if contrast(c, bg) >= need: return c
    return target


class Theme:
    def __init__(self, doc_theme=None, mono=False, dyslexia=False, project=None, ink_saver=False):
        dt = copy.deepcopy(doc_theme or {})
        name = dt.get("preset", "cram")
        if name in PRESETS: base = copy.deepcopy(PRESETS[name])
        elif project and name in project.themes: base = _merge(copy.deepcopy(PRESETS["clean"]), project.themes[name])
        else: base = copy.deepcopy(PRESETS["cram"])
        self.preset = name
        self.known = name in PRESETS or bool(project and name in project.themes)
        body = {k: dt[k] for k in ("palette", "type", "space", "rules", "density", "print") if k in dt}
        _merge(base, body); _merge(base, dt.get("overrides"))
        if dyslexia:
            _merge(base, PRESETS["dyslexia"]); base["palette"] = dict(base["palette"])
        pal = dict(BASE_PAL); pal.update(base.get("palette") or {})
        self.ink_saver = bool(ink_saver or (base.get("print") or {}).get("inkSaver"))
        self.mono = mono or self.ink_saver or bool((base.get("print") or {}).get("monoSafe") and name == "mono-laser")
        if mono or ink_saver:
            pal = self._mono(pal)
        self.pal = pal
        self.type = base["type"]; self.rules = base.get("rules", {}); self.print = base.get("print", {})
        if mono or self.ink_saver: self.print = dict(self.print, patterns=True, monoSafe=True, inkSaver=self.ink_saver)
        self.density = base.get("density", "comfortable")
        self.unit_pt = parse_len((base.get("space") or {}).get("unit", "2mm"), default=5.0)
        sp = base.get("space") or {}
        self.list_gap = float(sp.get("list", 0.75))        # vertical gap between list items (space units)
        self.list_indent = float(sp.get("indent", 2.2))    # marker column width (space units)
        self.scale = float(self.type.get("scale", 1.15))
        self.body_pt = parse_len(self.type["body"].get("size", "9pt"), default=9.0)
        self.leading = float(self.type["body"].get("leading", 1.25))
        self.hair = parse_len(self.rules.get("hairline", "0.3pt"), default=0.3)
        self.box = parse_len(self.rules.get("box", "0.6pt"), default=0.6)
        self.radius = float(self.rules.get("radius", 2)) * 72 / 25.4
        self.patterns = bool(self.print.get("patterns"))
        self.no_italics = bool(self.print.get("noItalics"))
        self.no_justify = bool(self.print.get("noJustify"))
        self.min_contrast = float(self.print.get("minContrast", 4.5))
        self.ink_budget = self.print.get("inkBudget")
        self.overrides = (dt.get("overrides") or {})
        self._cache = {}

    @staticmethod
    def _mono(pal):
        out = {}
        for k, v in pal.items():
            l = lum(hex_to_rgb(v))
            g = round(l ** (1 / 2.2) * 255)
            if k in ("accent", "ok", "warn", "danger"): g = min(g, 70)
            if k == "muted": g = min(g, 85)
            out[k] = "#%02x%02x%02x" % (g, g, g)
        out["paper"] = "#ffffff"; out["ink"] = "#111111"
        return out

    def hex(self, tok):
        if tok is None: return None
        if tok in self._cache: return self._cache[tok]
        base, _, mod = str(tok).partition(".")
        if base.startswith("#"):
            h = tok
        else:
            if base not in self.pal: base = TONE_TOKEN.get(base, "ink")
            h = self.pal[base]
            if mod == "soft": h = self.pal["paper"] if self.ink_saver else mix(h, self.pal["paper"], 0.86)   # no tinted fills when saving ink
            elif mod == "mid": h = mix(h, self.pal["paper"], 0.62 if self.ink_saver else 0.55)
        self._cache[tok] = h
        return h

    def color(self, tok):
        if tok is None: return None
        if isinstance(tok, Color): return tok
        return Color(*hex_to_rgb(self.hex(tok)))

    def tone(self, name):
        return TONE_TOKEN.get(name, name if name in self.pal else "accent")

    def lint(self):
        """Theme validation — same constraints the linter enforces."""
        out = []
        for k in ("ink", "muted", "accent", "ok", "warn", "danger"):
            r = contrast(self.pal[k], self.pal["paper"])
            if r < self.min_contrast:
                fx = darken_to_contrast(self.pal[k], self.pal["paper"], self.min_contrast)
                out.append({"code": "W_CONTRAST", "severity": "warn", "path": "/theme/overrides/palette/" + k,
                            "ratio": round(r, 2), "required": self.min_contrast,
                            "message": "%s on paper has contrast %.2f (< %.1f)" % (k, r, self.min_contrast),
                            "fix": {"op": "add", "path": "/theme/overrides/palette/" + k, "value": fx}})
        if self.hair < 0.25:
            out.append({"code": "W_HAIRLINE", "severity": "warn", "path": "/theme/rules/hairline",
                        "message": "hairline %.2fpt is below 0.25pt and may not print" % self.hair})
        return out


def list_presets():
    return sorted(PRESETS)
