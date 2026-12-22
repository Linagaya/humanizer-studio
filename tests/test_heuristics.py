import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import heuristics  # noqa: E402
import server  # noqa: E402


class ScanHtmlTests(unittest.TestCase):
    def test_example_matches_the_skill_scanner_counts(self):
        html = (ROOT / "examples" / "ai-taste-landing.html").read_text(encoding="utf-8")
        report = heuristics.scan_html(html)
        self.assertEqual(report["candidates"], 9)
        self.assertEqual(report["strong"], 2)
        self.assertEqual(report["matches"], 35)
        counts = {item["id"]: item["count"] for item in report["results"]}
        self.assertEqual(counts["zh-hype"], 9)
        self.assertEqual(counts["gradient-text"], 2)
        self.assertEqual(report["results"][0]["weight"], 2)

    def test_minimum_counts_avoid_a_single_innocent_match(self):
        report = heuristics.scan_html(
            "<style>.hero{background:linear-gradient(red,blue)}</style>"
        )
        self.assertNotIn("gradient-wash", [item["id"] for item in report["results"]])

    def test_samples_keep_line_numbers_and_are_limited(self):
        html = "\n".join(["<div>赋能</div>"] * 5)
        report = heuristics.scan_html(html, max_samples=2)
        hype = next(item for item in report["results"] if item["id"] == "zh-hype")
        self.assertEqual(hype["count"], 5)
        self.assertEqual([sample["line"] for sample in hype["samples"]], [1, 2])


class CompareHtmlTests(unittest.TestCase):
    BEFORE = """<!doctype html><html><body>
      <a href="/docs">文档</a><a href="/pricing">价格</a>
      <img src="a.png" alt="示例"><button onclick="save()">保存</button>
      <form><input name="email"><select name="plan"><option>基础</option></select></form>
      <script>function save() {}</script>
    </body></html>"""

    def test_unchanged_page_is_clean(self):
        check = heuristics.compare_html(self.BEFORE, self.BEFORE)
        self.assertTrue(check["ok"])
        self.assertEqual(check["warnings"], [])
        self.assertEqual(
          {item["key"]: item["before"] for item in check["items"]},
          {"links": 2, "media": 1, "buttons": 1, "fields": 2, "scripts": 1},
        )

    def test_reports_lost_controls_events_and_field_names(self):
        after = """<!doctype html><html><body>
          <a href="/docs">文档</a>
          <form><input name="email"></form>
        </body></html>"""
        check = heuristics.compare_html(self.BEFORE, after)
        self.assertFalse(check["ok"])
        joined = "\n".join(check["warnings"])
        self.assertIn("链接", joined)
        self.assertIn("图片 / 图标", joined)
        self.assertIn("按钮", joined)
        self.assertIn("plan", joined)
        self.assertIn("内联事件属性", joined)
        self.assertIn("脚本块", joined)
        self.assertEqual(check["missing_field_names"], ["plan"])

    def test_additions_do_not_raise_a_warning(self):
        after = self.BEFORE.replace("</body>", "<a href='/more'>更多</a></body>")
        check = heuristics.compare_html(self.BEFORE, after)
        self.assertTrue(check["ok"])
        links = next(item for item in check["items"] if item["key"] == "links")
        self.assertEqual((links["before"], links["after"]), (2, 3))


class PreflightEndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(server.app)

    def test_preflight_returns_source_candidates(self):
        html = (ROOT / "examples" / "ai-taste-landing.html").read_text(encoding="utf-8")
        response = self.client.post("/api/preflight", json={"html": html})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["candidates"], 9)
        self.assertEqual(data["results"][0]["samples"][0]["line"], 90)

    def test_preflight_rejects_empty_html(self):
        response = self.client.post("/api/preflight", json={"html": "  "})
        self.assertEqual(response.status_code, 400)

    def test_preflight_enforces_the_same_html_limit(self):
        html = "x" * (server.MAX_HTML_CHARS + 1)
        response = self.client.post("/api/preflight", json={"html": html})
        self.assertEqual(response.status_code, 413)


if __name__ == "__main__":
    unittest.main()
