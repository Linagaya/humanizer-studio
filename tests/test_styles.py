import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import server  # noqa: E402
import style_packs  # noqa: E402


class StylePackTests(unittest.TestCase):
    def test_nine_named_packs_plus_auto(self):
        self.assertEqual(len(style_packs.STYLE_PACKS), 9)
        public = style_packs.public_styles()
        self.assertEqual(public[0]["id"], "auto")
        self.assertEqual([item["id"] for item in public[1:]], list(style_packs.STYLE_PACKS))
        for pack in style_packs.STYLE_PACKS.values():
            self.assertGreaterEqual(len(pack["rules"]), 4, pack["id"])
            self.assertGreaterEqual(len(pack["avoid"]), 3, pack["id"])
            self.assertTrue(pack["motion"] and pack["copy"] and pack["fit"], pack["id"])
            self.assertTrue(pack["bias"] and pack["template"], pack["id"])
            self.assertGreaterEqual(len(pack["priorities"]), 4, pack["id"])
            self.assertTrue(pack["source_url"].startswith("https://"), pack["id"])
        self.assertEqual(len({pack["bias"] for pack in style_packs.STYLE_PACKS.values()}), 9)
        self.assertEqual(len({pack["template"] for pack in style_packs.STYLE_PACKS.values()}), 9)

    def test_public_styles_do_not_leak_long_prompt_fields(self):
        item = style_packs.public_styles()[1]
        self.assertEqual(set(item), set(style_packs.PUBLIC_STYLE_KEYS))
        self.assertNotIn("rules", item)
        self.assertNotIn("summary", item)

    def test_every_mode_has_a_style_contract(self):
        for mode in server.MODES:
            for style_id in ["auto", *style_packs.STYLE_PACKS]:
                prompt = server.build_system_prompt(mode, style_id)
                self.assertIn("风格特化", prompt)
                if style_id != "auto":
                    self.assertIn("边界（硬约束，优先于倾向）", prompt)
                    self.assertIn("不复制或新增任何公司的 logo", prompt)
                    self.assertIn("取舍优先级（发生冲突时，前面的优先）", prompt)
                    self.assertIn("整页版式公式", prompt)

    def test_unknown_style_is_rejected(self):
        with self.assertRaises(ValueError):
            style_packs.get_style("figma")


class StylePromptTests(unittest.TestCase):
    def test_auto_prompt_keeps_direction_open(self):
        prompt = server.build_system_prompt("redesign")
        self.assertIn("本轮未指定特化方向", prompt)
        self.assertNotIn("## 本轮风格特化：", prompt)

    def test_selected_style_reaches_system_and_user_messages(self):
        req = server.RewriteRequest(
            html="<html><body><h1>Demo</h1></body></html>",
            instruction="",
            mode="redesign",
            style="linear",
        )
        messages, instruction = server.build_upstream_messages(req)
        system = messages[0]["content"]
        self.assertIn("本轮风格特化：Linear 安静工作台", system)
        self.assertIn("主内容区保持最高可读对比", system)
        self.assertIn("复制 Linear 的 logo", system)
        self.assertIn("取舍优先级（发生冲突时，前面的优先）", system)
        self.assertIn("整页版式公式", system)
        self.assertIn("紧凑密度优先于大留白", system)
        self.assertIn("不要为了“求稳”稀释成中性 SaaS 模板", system)
        self.assertIn("【本轮特化方向】Linear 安静工作台", messages[-1]["content"])
        self.assertIn("Linear 安静工作台", instruction)
        self.assertIn("特化倾向", instruction)
        self.assertNotIn("按你判断的方向", instruction)

    def test_mode_limits_the_style_to_its_layer(self):
        copy_prompt = server.build_system_prompt("copy", "apple")
        self.assertIn("只把上面的 copy 倾向落到语气和信息表达上", copy_prompt)
        self.assertIn("不要借这个方向改版式、字体、色彩、图片或动效", copy_prompt)
        motion_prompt = server.build_system_prompt("motion", "stripe")
        self.assertIn("只把上面的 motion 倾向落到动作、节奏和反馈上", motion_prompt)
        self.assertIn("不要借这个方向改版式、字体、色彩或文案", motion_prompt)
        audit_prompt = server.build_system_prompt("audit", "notion")
        self.assertIn("以这个特化方向为参照", audit_prompt)
        self.assertIn("不要输出 HTML", audit_prompt)

    def test_default_instruction_changes_for_selected_style(self):
        redesign = server.default_instruction("redesign", "apple")
        self.assertIn("Apple 产品页", redesign)
        self.assertIn("特化倾向", redesign)
        self.assertNotIn("按你判断的方向", redesign)
        self.assertIn("只补动效", server.default_instruction("motion", "fluent"))
        self.assertIn("只改文案", server.default_instruction("copy", "notion"))
        self.assertIn("为特化方向", server.default_instruction("audit", "antd"))
        self.assertEqual(
            server.default_instruction("redesign"),
            server.MODES["redesign"]["default_instruction"],
        )


class StyleApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(server.app)

    def test_config_lists_style_menu(self):
        response = self.client.get("/api/config")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["default_style"], "auto")
        self.assertEqual(len(data["styles"]), 10)
        ids = [item["id"] for item in data["styles"]]
        for wanted in ("auto", "apple", "material", "fluent", "linear", "stripe", "notion", "github", "airbnb", "antd"):
            self.assertIn(wanted, ids)

    def test_rewrite_rejects_unknown_style_before_calling_upstream(self):
        response = self.client.post(
            "/api/rewrite",
            json={"html": "<html></html>", "mode": "redesign", "style": "figma"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("未知的风格特化方向", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
