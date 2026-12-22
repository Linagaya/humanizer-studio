import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"


class StaticShowcaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (SITE / "index.html").read_text(encoding="utf-8")

    def test_both_demos_are_on_the_public_page(self):
        for fragment in (
            'id="copy-demo"',
            'id="sample-before"',
            'id="sample-after"',
            'data-sample="study"',
            'data-sample="product"',
            'data-sample="event"',
            'id="page-demo"',
            'id="page-frame"',
            'data-page-view="before"',
            'data-page-view="after"',
            "examples/nimbus-after.html",
        ):
            self.assertIn(fragment, self.html)

    def test_the_page_does_not_pretend_to_call_a_model(self):
        self.assertIn("不是实时模型输出", self.html)
        self.assertIn("这台开发机没有官方 SGLang 环境", self.html)
        self.assertIn("在线演示", self.html)

    def test_local_hrefs_and_iframe_targets_exist(self):
        for target in re.findall(r'(?:href|src)="(\./[^"#?]+)"', self.html):
            self.assertTrue((SITE / target[2:]).exists(), target)
        for asset in ("demo.css", "demo.js", "assets/favicon.svg"):
            self.assertTrue((SITE / asset).is_file(), asset)

    def test_after_sample_drops_the_unverified_trust_claims(self):
        before = (SITE / "examples" / "nimbus-before.html").read_text(encoding="utf-8")
        after = (SITE / "examples" / "nimbus-after.html").read_text(encoding="utf-8")
        self.assertIn("10,000+", before)
        self.assertIn("99.99%", before)
        self.assertIn("4.9/5", before)
        self.assertNotIn("<strong>10,000+</strong>", after)
        self.assertNotIn("<strong>99.99%</strong>", after)
        self.assertNotIn("<strong>4.9/5</strong>", after)
        self.assertNotIn("王晓明", after)
        self.assertIn("没有来源", after)


if __name__ == "__main__":
    unittest.main()
