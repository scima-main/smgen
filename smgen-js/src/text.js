// text.js — SMgen-markdown inline grammar -> paragraph markup; LaTeX subset -> text markup.
import { xmlEscape, escapeRe, isObj, has } from "./util.js";

export const state = { UNICODE_OK: true };
const PH0 = 0xe000;

export const GREEK = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω" };
export const SYM = { cdot: "·", times: "×", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", ne: "≠", approx: "≈", sim: "∼", equiv: "≡", rightarrow: "→", to: "→", leftarrow: "←", Rightarrow: "⇒", Leftarrow: "⇐", leftrightarrow: "↔", rightleftharpoons: "⇌", infty: "∞", sum: "Σ", prod: "Π", int: "∫", partial: "∂", nabla: "∇", degree: "°", circ: "°", ldots: "…", dots: "…", cdots: "⋯", propto: "∝", ll: "≪", gg: "≫", in: "∈", forall: "∀", exists: "∃", cup: "∪", cap: "∩", subset: "⊂", emptyset: "∅", angle: "∠", div: "÷", ast: "∗", prime: "′", uparrow: "↑", downarrow: "↓", hbar: "ħ", ell: "ℓ", sin: "sin", cos: "cos", tan: "tan", log: "log", ln: "ln", exp: "exp", lim: "lim", min: "min", max: "max" };
const BOLD = ["mathbf", "textbf", "boldsymbol"];
const TEXT = ["text", "mathrm", "mathit", "operatorname", "textrm", "mathsf"];
const KNOWN = ["frac", "sqrt", "left", "right", "quad", "qquad", "text", "mathrm", "mathbf", "mathit", "operatorname", "textbf", "textrm", "mathsf", "boldsymbol", "dfrac", "tfrac", "eqref", "overline", "hat", "bar", "vec", "dot"];
const FALLBACK = { "→": "->", "←": "<-", "⇒": "=>", "≠": "!=", "≤": "<=", "≥": ">=", "≈": "~", "✓": "v", "✗": "x", "★": "*", "⚠": "!", "✎": ">", "≡": "=", "•": "-", "–": "-", "—": "-", "“": '"', "”": '"', "’": "'", "‘": "'", "…": "..." };

export const esc = (s) => xmlEscape(s);
export function fallback(s) {
  if (state.UNICODE_OK) return s;
  return [...s].map((c) => FALLBACK[c] || c).join("").replace(/[^\x00-\xff]/g, "?");
}

// ------------------------------------------------------------------ LaTeX subset
export function texErrors(s) {
  const errs = []; let depth = 0;
  for (const ch of s.replace(/\\[{}]/g, "")) {
    depth += (ch === "{") - (ch === "}");
    if (depth < 0) { errs.push("unbalanced '}'"); depth = 0; }
  }
  if (depth) errs.push("unbalanced '{'");
  for (const m of s.matchAll(/\\([A-Za-z]+)/g)) {
    const c = m[1];
    if (!has(GREEK, c) && !has(SYM, c) && !KNOWN.includes(c)) errs.push("unknown command \\" + c);
  }
  return errs;
}

export function eqrefsIn(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  const t = text || "";
  return [...t.matchAll(/@eq\(([\w.\-]+)\)/g)].map((m) => m[1]).concat([...t.matchAll(/\\eqref\{([\w.\-]+)\}/g)].map((m) => m[1]));
}
export const dest = (bid) => "b_" + String(bid).replace(/[^\w.\-]/g, "_");
export const tdest = (term) => "t_" + plain(term).toLowerCase().replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "");

export function texToMarkup(s, errs = null, env = null) {
  const out = []; let i = 0; const n = s.length;
  const group = (i) => {
    while (i < n && s[i] === " ") i++;
    if (i >= n) return ["", i];
    if (s[i] === "{") {
      let depth = 0, j = i;
      while (j < n) { if (s[j] === "{") depth++; else if (s[j] === "}") { depth--; if (depth === 0) break; } j++; }
      return [s.slice(i + 1, j), j + 1];
    }
    if (s[i] === "\\") { const m = /^\\([A-Za-z]+|[\s\S])/.exec(s.slice(i)); return [m[0], i + m[0].length]; }
    return [s[i], i + 1];
  };
  const wrap = (t, raw) => (/^[\w.]+$/.test(raw.trim()) ? t : "(" + t + ")");
  while (i < n) {
    const ch = s[i];
    if (ch === "\\") {
      const m = /^\\([A-Za-z]+|[\s\S])/.exec(s.slice(i));
      const cmd = m[1]; i += m[0].length;
      if (/[A-Za-z]/.test(cmd[0])) while (i < n && s[i] === " ") i++;
      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
        let a, b; [a, i] = group(i); [b, i] = group(i);
        const vf = { "1,2": "½", "1,3": "⅓", "2,3": "⅔", "1,4": "¼", "3,4": "¾" }[a.trim() + "," + b.trim()];
        if (vf) { out.push(vf); continue; }
        const pa = texToMarkup(a, errs, env), pb = texToMarkup(b, errs, env);
        out.push(wrap(pa, a) + "/" + wrap(pb, b));
      } else if (cmd === "eqref") { let a; [a, i] = group(i); out.push(env ? env.eq_markup(a.trim()) : "(" + esc(a) + ")"); }
      else if (cmd === "sqrt") { let a; [a, i] = group(i); out.push("√(" + texToMarkup(a, errs, env) + ")"); }
      else if (TEXT.includes(cmd)) { let a; [a, i] = group(i); out.push(esc(a)); }
      else if (BOLD.includes(cmd)) { let a; [a, i] = group(i); out.push("<b>" + texToMarkup(a, errs, env) + "</b>"); }
      else if (["overline", "bar", "hat", "vec", "dot"].includes(cmd)) { let a; [a, i] = group(i); out.push(texToMarkup(a, errs, env) + { overline: "̄", bar: "̄", hat: "̂", vec: "⃗", dot: "̇" }[cmd]); }
      else if (cmd === "left" || cmd === "right") { if (i < n && s[i] === ".") i++; }
      else if (has(GREEK, cmd)) out.push(GREEK[cmd]);
      else if (has(SYM, cmd)) out.push(SYM[cmd]);
      else if ([",", ";", ":", "!", " ", "quad", "qquad", "\\"].includes(cmd)) out.push(" ");
      else if ("{}%&#_$".includes(cmd)) out.push(esc(cmd));
      else { if (errs) errs.push("unknown command \\" + cmd); out.push(esc(cmd)); }
    } else if (ch === "^" || ch === "_") {
      let a; [a, i] = group(i + 1);
      const tag = ch === "^" ? "super" : "sub";
      out.push("<" + tag + ">" + texToMarkup(a, errs, env) + "</" + tag + ">");
    } else if (ch === "{") { let a; [a, i] = group(i); out.push(texToMarkup(a, errs, env)); }
    else if (ch === "}") i++;
    else if (ch === "~") { out.push(" "); i++; }
    else { out.push(esc(ch)); i++; }
  }
  return out.join("");
}

// ------------------------------------------------------------------ SMgen-markdown
export function inlineToMd(nodes) {
  const parts = [];
  for (const nd of nodes) {
    if (!isObj(nd)) { parts.push(String(nd)); continue; }
    const t = nd.t || "text"; let s = nd.s || "";
    if (t === "br") { parts.push("\n"); continue; }
    if (t === "math") { parts.push("$" + s + "$"); continue; }
    if (t === "code") { parts.push("`" + s + "`"); continue; }
    if (t === "term") s = "[[" + s + "]]";
    for (const m of nd.marks || []) s = { b: "**" + s + "**", i: "*" + s + "*", s: "~~" + s + "~~", mark: "==" + s + "==", sub: "~" + s + "~", sup: "^" + s + "^", u: s }[m];
    if (nd.token) s = "{." + nd.token + "}" + s + "{/.}";
    parts.push(s);
  }
  return parts.join("");
}

export class TextEnv {
  constructor() { this.cloze_show = true; this.sources = []; }
  ref(rid) { return rid; }
  page(rid) { return "?"; }
  term(t) {}
  ref_markup(rid) { return "<i>" + esc(String(this.ref(rid))) + "</i>"; }
  page_markup(rid) { return String(this.page(rid)); }
  eq_markup(rid) { return "(?)"; }
  term_markup(t, th) { this.term(t); return '<font color="' + th.hex("accent") + '"><b>' + t + "</b></font>"; }
  cloze(cid, ans) {}
  blank_width() { return null; }
}

export function toMarkup(text, th, env = null, monoFont = "Mono") {
  env = env || new TextEnv();
  if (Array.isArray(text)) text = inlineToMd(text);
  let s = text === null || text === undefined ? "" : String(text);
  const store = [];
  const hold = (x) => { store.push(x); return String.fromCharCode(PH0 + store.length - 1); };
  s = s.replace(/(?<!\\)`([^`\n]+)`/g, (m, a) => hold('<font name="' + monoFont + '" backColor="' + th.hex("muted.soft") + '">' + esc(a) + "</font>"));
  s = s.replace(/(?<![\\$])\$(?=\S)([^$\n]*?\S)\$(?!\d)/g, (m, a) => hold(texToMarkup(a, [], env)));
  s = s.replace(/\\eqref\{([\w.\-]+)\}/g, (m, a) => hold(env.eq_markup(a)));
  s = s.replace(/\\([\s\S])/g, (m, a) => hold(esc(a)));
  s = esc(s);
  s = s.replace(/\{\{c(\d+)::(.+?)\}\}/g, (m, a, b) => hold(cloze(a, b, th, env)));
  s = s.replace(/\[\[([^\]]+)\]\]/g, (m, a) => hold(env.term_markup(a, th)));
  s = s.replace(/@ref\(([\w.\-]+)\)/g, (m, a) => hold(env.ref_markup(a)));
  s = s.replace(/@page\(([\w.\-]+)\)/g, (m, a) => hold(env.page_markup(a)));
  s = s.replace(/@eq\(([\w.\-]+)\)/g, (m, a) => hold(env.eq_markup(a)));
  s = s.replace(/\[\^(\w+)\]/g, (m, a) => "<super>" + a + "</super>");
  const srcs = [...new Set(env.sources || [])];
  const srcRe = srcs.length ? new RegExp("\\[(S\\d+|" + srcs.map(escapeRe).join("|") + ")\\]", "g") : /\[(S\d+)\]/g;
  s = s.replace(srcRe, (m, a) => '<super><font color="' + th.hex("muted") + '">[' + a + "]</font></super>");
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, a, b) => '<a href="' + b + '" color="' + th.hex("accent") + '"><u>' + a + "</u></a>");
  s = s.replace(/\{\.(\w+)\}(.+?)\{\/\.\}/g, (m, a, b) => span(a, b, th));
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  s = s.replace(/~~(.+?)~~/g, "<strike>$1</strike>");
  s = s.replace(/==(.+?)==/g, (m, a) => (th.ink_saver ? "<u>" + a + "</u>" : '<font backColor="' + th.hex("mark") + '">' + a + "</font>"));
  const ital = th.no_italics ? "<b>$1</b>" : "<i>$1</i>";
  s = s.replace(/(?<![\*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, ital);
  s = s.replace(/\^([^\s^]+)\^/g, "<super>$1</super>");
  s = s.replace(/~([^\s~]+)~/g, "<sub>$1</sub>");
  s = s.replace(/\n/g, "<br/>");
  s = s.replace(/[\ue000-\uf8ff]/g, (m) => store[m.charCodeAt(0) - PH0]);
  return fallback(s);
}

function span(tok, body, th) {
  if (tok === "mark") return th.ink_saver ? "<u>" + body + "</u>" : '<font backColor="' + th.hex("mark") + '">' + body + "</font>";
  const inner = tok === "danger" || tok === "warn" ? "<b>" + body + "</b>" : body;
  return '<font color="' + th.hex(tok) + '">' + inner + "</font>";
}

function cloze(id, ans, th, env) {
  const cid = "c" + id;
  env.cloze(cid, ans.replace(/&amp;/g, "&").replace(/<[^>]+>/g, ""));
  if (env.cloze_show) return '<font color="' + th.hex("accent") + '"><b><u>' + ans + "</u></b></font>";
  const bw = env.blank_width();
  const n = bw === null || bw === undefined ? Math.max(8, Math.trunc(ans.replace(/<[^>]+>/g, "").length * 1.4)) : Math.max(4, Math.trunc(bw));
  const tag = env.numbered ? '<super><font color="' + th.hex("muted") + '" size="6">' + cid.slice(1) + "</font></super>" : "";
  return "&nbsp;" + "_".repeat(n) + tag + "&nbsp;";
}

export function plain(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  let s = text === null || text === undefined ? "" : String(text);
  s = s.replace(/\{\{c\d+::(.+?)\}\}/g, "$1");
  s = s.replace(/\[\[([^\]]+)\]\]/g, "$1");
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  s = s.replace(/\{\.\w+\}(.+?)\{\/\.\}/g, "$1");
  s = s.replace(/@(?:eq|ref|page)\(([\w.\-]+)\)/g, "($1)");
  s = s.replace(/(\*\*|~~|==|`)/g, "");
  s = s.replace(/\$([^$]*)\$/g, (m, a) => texToMarkup(a).replace(/<[^>]+>/g, ""));
  return s.replace(/\\([\s\S])/g, "$1");
}

export function termsIn(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  return typeof text === "string" ? [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]) : [];
}
export function mathSpans(text) {
  if (Array.isArray(text)) text = inlineToMd(text);
  return typeof text === "string" ? [...text.matchAll(/(?<![\\$])\$(?=\S)([^$\n]*?\S)\$(?!\d)/g)].map((m) => m[1]) : [];
}
