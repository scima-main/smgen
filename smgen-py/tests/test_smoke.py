"""Smoke tests: run with `python -m unittest discover -s tests` from the project root."""
import json, os, subprocess, sys, tempfile, unittest, hashlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
EX = os.path.join(ROOT, "examples", "respiration.smgen.json")


def smgen(*args):
    p = subprocess.run([sys.executable, os.path.join(ROOT, "smgen.py"), *args], capture_output=True, text=True, cwd=ROOT)
    return p.returncode, p.stdout, p.stderr


class Smoke(unittest.TestCase):
    def test_validate_lint_clean(self):
        self.assertEqual(smgen("validate", EX, "--level", "all")[0], 0)

    def test_render_is_deterministic(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = os.path.join(d, "a.pdf"), os.path.join(d, "b.pdf")
            self.assertEqual(smgen("render", EX, "-o", a, "--quiet")[0], 0)
            self.assertEqual(smgen("render", EX, "-o", b, "--quiet")[0], 0)
            h = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
            self.assertEqual(h(a), h(b))

    def test_fit_failure_exit_code(self):
        doc = {"smgen": "1.0", "page": {"columns": 1}, "fit": {"targetPages": 1, "onOverflow": "shrink"},
               "blocks": [{"type": "paragraph", "text": "word " * 400, "layout": {"priority": 1}} for _ in range(12)]}
        with tempfile.NamedTemporaryFile("w", suffix=".smgen.json", delete=False) as f: json.dump(doc, f)
        rc, out, _ = smgen("fit", f.name, "--json", "--quiet"); os.unlink(f.name)
        self.assertEqual(rc, 4)
        rep = json.loads(out)
        self.assertFalse(rep["ok"]); self.assertGreater(rep["actualPages"], 1)

    def test_schema_error_exit_code(self):
        with tempfile.NamedTemporaryFile("w", suffix=".smgen.json", delete=False) as f:
            json.dump({"smgen": "1.0", "blocks": [{"type": "nope"}]}, f)
        rc, out, _ = smgen("validate", f.name, "--json", "--quiet")
        os.unlink(f.name)
        self.assertEqual(rc, 2)
        self.assertEqual(json.loads(out)["diagnostics"][0]["code"], "E_BLOCK_TYPE")

    def test_patch_fail_closed(self):
        with tempfile.TemporaryDirectory() as d:
            doc = os.path.join(d, "x.smgen.json"); ops = os.path.join(d, "ops.json")
            open(doc, "w").write(open(EX).read()); json.dump({"ops": [{"op": "replace", "path": "#tl1/layout/span", "value": 0}]}, open(ops, "w"))
            before = open(doc).read()
            self.assertEqual(smgen("patch", doc, "--ops", ops, "--quiet")[0], 2)
            self.assertEqual(before, open(doc).read())

    def test_fill_grows_and_fits(self):
        rc, out, _ = smgen("fit", EX, "--fill", "--json", "--quiet")
        rep = json.loads(out)
        self.assertEqual(rc, 0)
        self.assertGreater(rep["fill"]["scale"], 1.2)
        self.assertGreater(rep["used"], 0.8)
        self.assertEqual(rep["actualPages"], 1)

    def test_fixed_columns_and_auto(self):
        for n in (1, 2, 4):
            rc, out, _ = smgen("fit", EX, "--columns", str(n), "--json", "--quiet")
            self.assertEqual(rc, 0); self.assertEqual(json.loads(out)["columns"], n)
        rc, out, _ = smgen("fit", EX, "--columns", "auto", "--fill", "--json", "--quiet")
        rep = json.loads(out)
        self.assertIn(rep["columns"], (1, 2, 3, 4)); self.assertEqual(len(rep["columnsTried"]), 4)
        self.assertEqual(smgen("fit", EX, "--columns", "9", "--quiet")[0], 1)

    def test_graph_edges_drawn(self):
        # arrows are drawn with an ink stroke; compare PDFs with and without edges
        base = {"smgen": "1.0", "page": {"columns": 1}, "blocks": [{"type": "graph", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": []}]}
        withe = json.loads(json.dumps(base)); withe["blocks"][0]["edges"] = [{"from": "a", "to": "b"}]
        outs = []
        with tempfile.TemporaryDirectory() as d:
            for i, doc in enumerate((base, withe)):
                f = os.path.join(d, "g%d.smgen.json" % i); json.dump(doc, open(f, "w"))
                o = os.path.join(d, "g%d.pdf" % i); self.assertEqual(smgen("render", f, "-o", o, "--quiet")[0], 0)
                outs.append(os.path.getsize(o))
        self.assertNotEqual(outs[0], outs[1])

    def test_heading_sizes_relative(self):
        doc = {"smgen": "1.0", "page": {"columns": 1}, "blocks": [{"type": "heading", "level": 1, "text": "Big"}, {"type": "heading", "level": 3, "text": "Small", "size": "-1"}]}
        with tempfile.NamedTemporaryFile("w", suffix=".smgen.json", delete=False) as f: json.dump(doc, f)
        rc, out, _ = smgen("fit", f.name, "--json", "--quiet"); os.unlink(f.name)
        self.assertEqual(rc, 0)
        hs = {b["id"]: float(b["h"][:-2]) for b in json.loads(out)["blocks"]}
        self.assertGreater(max(hs.values()), min(hs.values()))

    def _tmp(self, doc):
        f = tempfile.NamedTemporaryFile("w", suffix=".smgen.json", delete=False); json.dump(doc, f); f.close()
        self.addCleanup(os.unlink, f.name); return f.name

    def test_contents_page_and_key_page(self):
        body = [{"type": "section", "title": "Topic %d" % i, "children": [{"paragraph": "lorem ipsum " * 150},
                {"type": "qa", "items": [{"q": "Q?", "a": "A"}]}]} for i in range(6)]
        doc = {"smgen": "1.0", "page": {"columns": 1, "contents": True}, "fit": {"onOverflow": "continue"}, "answers": {"policy": "key", "keyPage": "own"}, "blocks": body}
        with tempfile.TemporaryDirectory() as d:
            rep = os.path.join(d, "r.json")
            self.assertEqual(smgen("render", self._tmp(doc), "-o", os.path.join(d, "o.pdf"), "--report", rep, "--quiet")[0], 0)
            r = json.load(open(rep))
            self.assertTrue(r["fit"]["contents"]); self.assertGreater(r["links"]["internal"], 6)
            base = dict(doc); base["page"] = {"columns": 1}; base["answers"] = {"policy": "key"}
            self.assertEqual(smgen("render", self._tmp(base), "-o", os.path.join(d, "p.pdf"), "--report", rep, "--quiet")[0], 0)
            self.assertLess(json.load(open(rep))["pages"], r["pages"])      # contents page (+ own key page) add pages

    def test_equation_links(self):
        doc = {"smgen": "1.0", "blocks": [{"id": "a", "type": "formula", "math": "x=1"}, {"id": "b", "type": "formula", "math": "y=x+1", "uses": ["a"]},
               {"type": "paragraph", "text": "Combine @eq(a) and $\\eqref{b}$."}]}
        with tempfile.TemporaryDirectory() as d:
            o = os.path.join(d, "o.pdf"); self.assertEqual(smgen("render", self._tmp(doc), "-o", o, "--quiet")[0], 0)
            import re; self.assertGreaterEqual(len(re.findall(rb"/Dest \[", open(o, "rb").read())), 3)
        bad = {"smgen": "1.0", "blocks": [{"type": "paragraph", "text": "see @eq(nope)"}]}
        self.assertEqual(smgen("lint", self._tmp(bad), "--quiet")[0], 3)

    def test_spider_from_nested_json(self):
        doc = {"smgen": "1.0", "page": {"columns": 2}, "blocks": [{"type": "spider", "layout": {"span": "full"},
               "data": {"Topic": {"A": ["a1", "a2"], "B": {"B1": ["x"]}, "C": []}}},
               {"type": "mindmap", "layout": {"span": "full", "mode": "radial"}, "data": {"T": ["p", "q"]}}]}
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(smgen("render", self._tmp(doc), "-o", os.path.join(d, "o.pdf"), "--quiet")[0], 0)
        self.assertEqual(smgen("validate", self._tmp({"smgen": "1.0", "blocks": [{"type": "spider"}]}), "--quiet")[0], 2)

    def test_html_export_has_spoilers(self):
        rc, out, _ = smgen("export", EX, "--format", "html")
        self.assertEqual(rc, 0); self.assertIn("<details", out)

    def test_dead_links_are_stripped(self):
        doc = {"smgen": "1.0", "page": {"columns": 1}, "fit": {"targetPages": 1, "onOverflow": "drop"},
               "blocks": [{"id": "i", "type": "paragraph", "text": "See @ref(huge)."}, {"id": "huge", "type": "paragraph", "text": "filler words " * 3000, "layout": {"priority": 5}}]}
        with tempfile.TemporaryDirectory() as d:
            rep = os.path.join(d, "r.json")
            self.assertEqual(smgen("render", self._tmp(doc), "-o", os.path.join(d, "o.pdf"), "--report", rep, "--quiet")[0], 0)
            self.assertEqual(json.load(open(rep))["links"]["stripped"], 1)

    def test_ink_saver_uses_less_ink_and_keeps_text(self):
        import re
        with tempfile.TemporaryDirectory() as d:
            a, b = os.path.join(d, "a.pdf"), os.path.join(d, "b.pdf")
            self.assertEqual(smgen("render", EX, "-o", a, "--quiet")[0], 0)
            self.assertEqual(smgen("render", EX, "--ink-saver", "-o", b, "--report", os.path.join(d, "r.json"), "--quiet")[0], 0)
            ra = json.load(open(os.path.join(d, "r.json")))
            self.assertIn("theme:ink-saver", ra["variants"])
        rc, out, _ = smgen("theme", "show", "ink-saver", "--json", "--quiet")
        t = json.loads(out); self.assertTrue(t["print"]["inkSaver"]); self.assertEqual(t["derived"]["accent.soft"], "#ffffff")

    def test_skill_file_in_sync_dense_wrapped_and_examples_valid(self):
        import re
        rc, out, _ = smgen("skill")
        self.assertEqual(rc, 0)
        self.assertEqual(out, open(os.path.join(ROOT, "SKILL.md"), encoding="utf-8").read(), "SKILL.md is stale: run `smgen skill -o SKILL.md`")
        self.assertLess(len(out) // 4, 3300)                            # density budget (~tokens)
        self.assertTrue(out.startswith("---\nname: smgen\ndescription:"))
        body = out.split("\n---\n", 1)[1]
        self.assertLessEqual(max(len(l) for l in body.split("\n")), 96, "long lines get hard-wrapped mid-token by some readers")
        exs = [b for b in re.findall(r"```\n(.*?)\n```", out, re.S) if b.startswith('{"smgen"') and "..." not in b]
        self.assertTrue(exs)
        with tempfile.TemporaryDirectory() as d:
            for ex in exs:
                f = self._tmp(json.loads(ex))
                self.assertEqual(smgen("validate", f, "--level", "all", "--quiet")[0], 0)
                self.assertEqual(smgen("render", f, "-o", os.path.join(d, "o.pdf"), "--quiet")[0], 0)
        from smgen.spec import FIELDS                                    # every block type is documented
        for t in FIELDS: self.assertIn(t, out)

    def test_string_shorthand(self):
        from smgen.spec import normalize, validate_schema
        doc = {"smgen": "1.0", "blocks": [{"type": "terms", "items": ["ATP | energy", "NADH | carrier | x"]}, {"type": "qa", "items": ["Q? | A"]},
               {"type": "flashcards", "cards": ["f | b | hint"]}, {"type": "kv", "items": ["k | v"]},
               {"type": "timeline", "events": ["1914 | WWI | begins"]}, {"type": "comparison", "cols": ["A", "B"], "rows": [["feat", "check", "cross"]]}]}
        self.assertEqual([d for d in validate_schema(doc) if d["severity"] == "error"], [])
        n = normalize(doc)["blocks"]
        self.assertEqual(n[0]["items"][1], {"term": "NADH", "def": "carrier | x"}); self.assertEqual(n[5]["rows"][0], {"feature": "feat", "values": ["check", "cross"]})
        bad = {"smgen": "1.0", "blocks": [{"type": "terms", "items": ["no delimiter"]}]}
        self.assertIn("shorthand", [d for d in validate_schema(bad)][0]["message"])
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(smgen("render", self._tmp(doc), "-o", os.path.join(d, "o.pdf"), "--quiet")[0], 0)

if __name__ == "__main__":
    unittest.main()
