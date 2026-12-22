import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "static"


class DualDeskUiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (STATIC / "index.html").read_text(encoding="utf-8")

    def test_shell_is_rebranded_as_the_two_desk_studio(self):
        self.assertIn("<title>人味改稿台 · Humanizer Studio</title>", self.html)
        self.assertIn('<h1>人味改稿台</h1>', self.html)
        self.assertNotIn("前端改稿台", self.html)
        self.assertNotIn("Frontend Humanizer ·", self.html)
        self.assertIn('data-desk="text"', self.html)

    def test_text_desk_has_the_editable_source_result_and_controls(self):
        for element_id in (
            "text-input",
            "text-result",
            "text-style",
            "text-intensity",
            "text-instruction",
            "text-rewrite",
            "text-stop",
            "text-scan",
            "text-scan-result",
            "text-example",
            "text-copy",
            "text-download",
        ):
            self.assertIn(f'id="{element_id}"', self.html)
        self.assertIn("把 AI 的口气，<em>改回人说话。</em>", self.html)
        self.assertIn("事实、数字、专名、限制与承诺强度都会保留", self.html)

    def test_both_desk_buttons_and_scripts_are_present(self):
        self.assertIn('data-desk="text"', self.html)
        self.assertIn('data-desk="html"', self.html)
        self.assertIn("/static/text-mode.js", self.html)
        self.assertIn("/static/app.js", self.html)
        self.assertIn("/static/proof.css", self.html)
        self.assertGreater(
            self.html.index("/static/styles.css"),
            self.html.index("/static/tokens.css"),
        )
        self.assertGreater(
            self.html.index("/static/proof.css"),
            self.html.index("/static/styles.css"),
        )

    def test_no_long_lived_third_party_requests_are_baked_in(self):
        for source in (self.html, (STATIC / "proof.css").read_text(encoding="utf-8")):
            self.assertNotIn("https://cdn", source)
            self.assertNotIn("fonts.googleapis", source)
        self.assertNotIn("sla-sglang", self.html)


if __name__ == "__main__":
    unittest.main()
