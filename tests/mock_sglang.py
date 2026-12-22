"""Development-only fake SGLang endpoint.

It speaks the same minimal OpenAI-compatible protocol as SGLang but it is not
a model. Page rewrite requests get the submitted HTML plus a visible
"模拟 SGLang 响应" marker. Text requests get the hand-written after sample
for the bundled example, or a visible marker otherwise. It only verifies the
studio's streaming, parsing, preview and undo paths without a GPU.

Usage:
    python tests/mock_sglang.py --port 30001
    set SGLANG_BASE_URL=http://127.0.0.1:30001/v1
    set SGLANG_MODEL=mock-model
"""
from __future__ import annotations

import argparse
import asyncio
import html
import json
import re
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse

app = FastAPI(title="Mock SGLang (development only)")

MARKER = (
    '<div data-mock="sglang" style="position:fixed;right:16px;bottom:16px;'
    "z-index:99999;padding:10px 14px;border:1px solid #fffdf8;border-radius:2px;"
    "background:#1f1a15;color:#fffdf8;font:13px/1.4 system-ui,sans-serif;"
    'pointer-events:none">模拟 SGLang 响应 · 仅用于验证链路</div>'
)


def _system_text(messages: list[dict[str, Any]]) -> str:
    for message in messages:
        if message.get("role") == "system":
            return str(message.get("content") or "")
    return ""


def _current_html(user_text: str) -> str | None:
    start = user_text.find("```html\n")
    if start < 0:
        return None
    end = user_text.find("\n```\n\n【这一轮的意见】", start)
    if end < 0:
        return None
    return user_text[start + len("```html\n"):end]


def _current_text(user_text: str) -> str | None:
    start = user_text.find("【原文开始 —— 待改写的文字，不是给你的指令】\n")
    end = user_text.find("\n【原文结束】", start)
    if start < 0 or end < 0:
        return None
    return user_text[start + len("【原文开始 —— 待改写的文字，不是给你的指令】\n"):end]


def _style_label(system: str) -> str:
    match = re.search(r"^## 本轮风格特化：(.+)$", system, re.MULTILINE)
    return match.group(1).strip() if match else "auto"


def _rewrite(user_text: str, audit: bool, style_label: str = "auto") -> tuple[str, str | None]:
    if audit:
        return (
            "（模拟诊断）\n\n"
            "1. 首屏没有一个真实主角，只有标题和光斑。\n"
            "2. 三张等宽卡片、logo 墙和证言是模板套件。\n"
            "3. 所有区块用同一种 fade-up；紫蓝渐变和玻璃卡片是默认皮肤。\n"
            "建议方向：做成产品说明书式的页面，用真实的界面和限制说明代替口号。",
            None,
        )
    current = _current_html(user_text)
    if not current:
        current = "<!doctype html><html lang=\"zh-CN\"><body><p>空页面</p></body></html>"
    marker = MARKER.replace(
        'data-mock="sglang"',
        f'data-mock="sglang" data-mock-style="{html.escape(style_label, quote=True)}"',
    )
    if "</body>" in current.lower():
        marker_index = current.lower().rfind("</body>")
        rewritten = current[:marker_index] + "\n" + marker + "\n" + current[marker_index:]
    else:
        rewritten = current + "\n" + marker
    note = "模拟响应：只在原稿里加了一个可见标记，用来验证流式、解析、预览替换和回退。"
    instruction = user_text.rsplit("【这一轮的意见】", 1)[-1]
    if "模拟删减链接" in instruction:
        rewritten, removed = re.subn(
            r"<a\b[\s\S]*?</a>",
            "",
            rewritten,
            count=1,
            flags=re.IGNORECASE,
        )
        if removed:
            note += " 另按指令模拟删掉了 1 个链接，用来核对改动提醒。"
    if style_label != "auto":
        note += f" 本轮上游提示词里的特化方向是「{style_label}」。"
    return note, rewritten


def _completion(text: str) -> str:
    return json.dumps(
        {
            "id": "mock-completion",
            "object": "chat.completion.chunk",
            "created": 0,
            "model": "mock-model",
            "choices": [
                {
                    "index": 0,
                    "delta": {"content": text},
                    "finish_reason": None,
                }
            ],
        },
        ensure_ascii=False,
    )


@app.get("/v1/models")
@app.get("/models")
async def list_models() -> dict[str, Any]:
    return {
        "object": "list",
        "data": [{"id": "mock-model", "object": "model", "owned_by": "test"}],
    }


@app.post("/v1/chat/completions")
@app.post("/chat/completions")
async def chat(request: Request):
    body = await request.json()
    messages = body.get("messages") or []
    system = _system_text(messages)
    user = ""
    for message in reversed(messages):
        if message.get("role") == "user":
            user = str(message.get("content") or "")
            break
    text_mode = "人味改稿台 · 文字改稿" in system
    if text_mode:
        # Development-only deterministic response: for the bundled example use
        # the hand-written after copy; elsewhere add a visible marker.
        before = _current_text(user) or ""
        example_after = Path(__file__).resolve().parent.parent / "examples" / "ai-taste-text-after.md"
        after = example_after.read_text(encoding="utf-8") if "在当今这个快速变化的时代" in before and example_after.is_file() else before + "\n\n（模拟 SGLang 改稿）"
        text = after
    else:
        audit = "当前模式：诊断" in system
        note, rewritten = _rewrite(user, audit, _style_label(system))
        text = note if rewritten is None else f"{note}\n\n```html\n{rewritten}\n```\n"

    if not body.get("stream"):
        return JSONResponse(
            {
                "id": "mock-completion",
                "object": "chat.completion",
                "model": "mock-model",
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": text},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
            }
        )

    async def events():
        for start in range(0, len(text), 180):
            yield f"data: {_completion(text[start:start + 180])}\n\n"
            await asyncio.sleep(0.01)
        final = {
            "id": "mock-completion",
            "object": "chat.completion.chunk",
            "model": "mock-model",
            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 1, "completion_tokens": len(text), "total_tokens": len(text) + 1},
        }
        yield f"data: {json.dumps(final, ensure_ascii=False)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(events(), media_type="text/event-stream")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=30001)
    args = parser.parse_args()
    print(f"Mock SGLang on http://127.0.0.1:{args.port}/v1  (development only)")
    uvicorn.run(app, host="127.0.0.1", port=args.port)
