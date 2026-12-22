import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server  # noqa: E402


class HtmlExtractionTests(unittest.TestCase):
    def test_extracts_the_last_html_fence(self):
        text = (
            "说明。\n```html\n<!doctype html><html><body>one</body></html>\n```\n"
            "```html\n<!doctype html><html><body>two</body></html>\n```\n"
        )
        html = server.extract_html(text)
        self.assertIsNotNone(html)
        self.assertIn("two", html)

    def test_falls_back_to_a_doctype_document(self):
        text = "这里是结果：<!doctype html><html><body>x</body></html>\n谢谢。"
        self.assertEqual(
            server.extract_html(text),
            "<!doctype html><html><body>x</body></html>",
        )

    def test_returns_none_without_html(self):
        self.assertIsNone(server.extract_html("只有一段说明。"))

    def test_strip_code_blocks_keeps_the_explanation(self):
        text = "先改首屏。\n```html\n<html></html>\n```\n\n再做动效。"
        self.assertEqual(server.strip_code_blocks(text), "先改首屏。\n\n再做动效。")


class ProviderTests(unittest.TestCase):
    def test_adds_v1_to_a_bare_host(self):
        self.assertEqual(
            server.normalise_base_url("http://127.0.0.1:30000"),
            "http://127.0.0.1:30000/v1",
        )

    def test_accepts_a_full_chat_completions_url(self):
        self.assertEqual(
            server.normalise_base_url("http://127.0.0.1:30000/v1/chat/completions"),
            "http://127.0.0.1:30000/v1",
        )

    def test_rejects_non_http_urls(self):
        with self.assertRaises(ValueError):
            server.normalise_base_url("ftp://example.com/v1")

    def test_empty_api_key_is_treated_as_no_key(self):
        provider = server.resolve_provider(
            server.ProviderConfig(base_url="http://example.com/v1", model="m", api_key="")
        )
        self.assertEqual(provider.api_key, "")
        self.assertEqual(provider.base_url, "http://example.com/v1")


class PromptTests(unittest.TestCase):
    def test_system_prompt_contains_skill_and_mode(self):
        prompt = server.build_system_prompt("audit")
        self.assertIn("交互式工作台", prompt)
        self.assertIn("前端去 AI 味", prompt)
        self.assertIn("当前模式：诊断", prompt)
        self.assertIn("输出格式", prompt)

    def test_build_messages_uses_mode_default_instruction(self):
        req = server.RewriteRequest(html="<html></html>", instruction="", mode="copy")
        messages, instruction = server.build_upstream_messages(req)
        self.assertEqual(messages[0]["role"], "system")
        self.assertEqual(messages[-1]["role"], "user")
        self.assertIn("只改这个页面的文案", instruction)
        self.assertIn("【这一轮的意见】", messages[-1]["content"])

    def test_history_is_limited_to_eight_turns(self):
        turns = [
            server.ChatTurn(role="user" if i % 2 == 0 else "assistant", content=f"t{i}")
            for i in range(20)
        ]
        req = server.RewriteRequest(html="<html></html>", instruction="x", history=turns)
        messages, _ = server.build_upstream_messages(req)
        # system + 8 history + current user
        self.assertEqual(len(messages), 10)
        self.assertEqual(messages[1]["content"], "t12")


if __name__ == "__main__":
    unittest.main()
