"""Local checks that do not call a model.

The text rules are a Python port of
``frontend-humanizer/scripts/detect-ai-tells.mjs`` so the studio can offer the
same quick scan without requiring Node. They report source-code candidates,
not a verdict about who or what wrote the page.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from html.parser import HTMLParser
from typing import Any


@dataclass(frozen=True)
class Rule:
    id: str
    label: str
    category: str
    weight: int
    pattern: str
    hint: str
    min_count: int = 1


RULES: tuple[Rule, ...] = (
    Rule(
        "gradient-text",
        "渐变文字",
        "视觉",
        2,
        r"(?:\bbg-clip-text\b[^\n]*\btext-transparent\b|\btext-transparent\b[^\n]*\bbg-clip-text\b|-webkit-background-clip\s*:\s*text\b|background-clip\s*:\s*text\b)",
        "渐变文字常见于模板首屏；确认有没有品牌或内容理由。",
    ),
    Rule(
        "default-purple-blue",
        "默认紫/蓝强调色",
        "色彩",
        1,
        r"#(?:6366f1|8b5cf6|7c3aed|a855f7|4f46e5|9333ea|3b82f6|2563eb|60a5fa)\b|\b(?:from|via|to|text|bg|border)-(?:purple|violet|indigo|blue)-\d{3}\b",
        "如果它是品牌色就保留；否则从业务或实物里找颜色。",
    ),
    Rule(
        "glass-blur",
        "玻璃/模糊层",
        "视觉",
        1,
        r"backdrop-filter\s*:\s*[^;\n]*blur|backdrop-blur(?:-\w+)?|filter\s*:\s*blur\(",
        "模糊和玻璃卡片堆多了会像 SaaS 模板；确认它在表达什么层级。",
        3,
    ),
    Rule(
        "gradient-wash",
        "渐变到处都是",
        "色彩",
        1,
        r"\b(?:bg-gradient-to-[a-z]+|bg-linear-to-[a-z]+|linear-gradient|radial-gradient|conic-gradient)\b",
        "渐变本身不坏；每一块都在渐变就可能是默认皮肤。",
        3,
    ),
    Rule(
        "uniform-rounded",
        "大圆角泛滥",
        "视觉",
        1,
        r"\brounded-(?:2xl|3xl)\b|\bborder-radius\s*:\s*(?:1[6-9]|[2-9]\d)px",
        "统一的大圆角是模板口音；按容器层级定圆角规则。",
        4,
    ),
    Rule(
        "three-column-repeat",
        "三列卡片重复",
        "版式",
        1,
        r"\bgrid-cols-3\b|grid-template-columns\s*:\s*repeat\(\s*3\s*,",
        "多组三列同构卡片可能是默认功能区；确认内容真的并列。",
        2,
    ),
    Rule(
        "default-sans",
        "Inter 作为字体出现",
        "字体",
        1,
        r"\bInter\b",
        "检查中文有没有落到合适的字体，以及 Inter 有没有品牌理由。",
    ),
    Rule(
        "thin-weights",
        "过细的字重",
        "字体",
        1,
        r"\bfont-(?:thin|extralight|light)\b|font-weight\s*:\s*(?:100|200|300)\b",
        "中文纤细分字重容易发虚；正文从 400 起步更稳。",
    ),
    Rule(
        "uppercase-kickers",
        "重复的 uppercase 小标签",
        "字体",
        1,
        r"\b(?:uppercase|tracking-widest|tracking-\[0\.[1-3]em\])\b",
        "每个区块都放眉标会像模板；层级可以让内容自己承担。",
        3,
    ),
    Rule(
        "fade-up-routine",
        "反复的淡入上移",
        "动效",
        1,
        r"fade[-_]?in[-_]?up|fadeInUp|slide[-_]?up|animate-fade|animate-slide-up|@keyframes\s+(?:fade|slide)[\w-]*|initial\s*=\s*\{\{\s*opacity\s*:\s*0[^}]*y\s*:\s*[1-9]\d?",
        "如果所有区块都用同一招，多半是批量生成；按内容选动作。",
        4,
    ),
    Rule(
        "infinite-loop",
        "无限循环动画",
        "动效",
        1,
        r"\banimate-(?:pulse|bounce|spin|ping|float|glow|shimmer)\b|\banimation(?:-name)?\s*:[^;\n]*\binfinite\b",
        "确认它是不是状态提示；装饰性无限循环要删或只留一处。",
        2,
    ),
    Rule(
        "marquee",
        "跑马灯/无限滚动",
        "动效",
        1,
        r"\b(?:animate-marquee|marquee|infinite-scroll|ticker)\b",
        "检查是否在用假 logo 墙撑场面；自动动效要可暂停。",
    ),
    Rule(
        "count-up",
        "数字滚动/CountUp",
        "动效",
        1,
        r"\b(?:CountUp|count-?up|useCountUp|countUpTo)\b",
        "统计数字是否重要、有来源？初次加载不必全屏滚动数字。",
    ),
    Rule(
        "en-hype",
        "英文营销黑话",
        "文案",
        1,
        r"\b(?:empower(?:s|ed|ing)?|unlock(?:s|ed|ing)?|unleash(?:es|ed|ing)?|seamless(?:ly)?|supercharge(?:s|d)?|elevate(?:s|d)?|reimagine(?:s|d)?|game[- ]chang(?:er|ing)|next[- ]gen|cutting[- ]edge|state[- ]of[- ]the[- ]art|revolutioni[sz](?:e|es|ed|ing)|end[- ]to[- ]end|all[- ]in[- ]one|AI[- ]powered|built for (?:the )?future|designed for (?:the )?future|transform your\b)",
        "删掉后如果句子空了，去补具体事实，不要只换同义词。",
    ),
    Rule(
        "zh-hype",
        "中文营销套话",
        "文案",
        1,
        r"(?:赋能|助力|一站式|无缝|闭环|抓手|全方位|多维度|极致|重新定义|颠覆|革新|引领|点燃|解锁|释放|重塑|未来已来|无限可能|全新升级|焕新|蜕变|保驾护航|新篇章|新征程|数智化|全链路|端到端|降本增效|智能驱动|丝滑|为[^，。！？\n]{0,8}而生|让[^，。！？\n]{0,12}更简单|不止于|开启[^，。！？\n]{0,12}(?:之旅|篇章|新时代)|打造[^，。！？\n]{0,12}(?:平台|解决方案|体验))",
        "套话删掉后，换成名词、数字或场景。",
    ),
    Rule(
        "fake-proof",
        "可疑的信任数字/证言",
        "文案",
        2,
        r"\b(?:trusted by|powered by [\w.-]+ teams|loved by|join (?:thousands|millions)|\d[\d,]*\+?\s*(?:teams|users|companies|customers|stores))\b|已有[^，。！？\n]{0,10}(?:万|千|百)?[^，。！？\n]{0,6}(?:选择|使用|在用)|加入[^，。！？\n]{0,8}(?:团队|用户)",
        "确认数字来源、时间、口径；没有真实的 logo 或证言就别放。",
    ),
    Rule(
        "placeholder-content",
        "明显的占位内容",
        "内容",
        1,
        r"lorem ipsum|\bJohn Doe\b|\bJane Doe\b|\bAcme\b|foo@bar\.com|\bexample\.com\b|张三|李四|13800138000",
        "上线界面不该有演示占位；演示就加“示例数据”并告诉用户。",
    ),
    Rule(
        "generic-cta",
        "通用 CTA 词反复出现",
        "文案",
        1,
        r"\b(?:Get Started|Learn More|Sign Up|Try It Free|Why Choose Us|Our Features|Our Services)\b|立即体验|了解更多|立即开始|开启您的|免费试用",
        "按钮写清按下后发生什么；“了解更多”指出具体对象。",
        3,
    ),
)

_COMPILED = {
    rule.id: re.compile(rule.pattern, re.IGNORECASE | re.ASCII)
    for rule in RULES
}


def scan_html(html: str, *, max_samples: int = 3) -> dict[str, Any]:
    """Return heuristic source candidates, sorted the same way as the skill tool."""
    findings: dict[str, dict[str, Any]] = {
        rule.id: {
            "id": rule.id,
            "label": rule.label,
            "category": rule.category,
            "weight": rule.weight,
            "hint": rule.hint,
            "count": 0,
            "samples": [],
        }
        for rule in RULES
    }

    for line_number, line in enumerate((html or "").splitlines(), start=1):
        if not line:
            continue
        for rule in RULES:
            matches = list(_COMPILED[rule.id].finditer(line))
            if not matches:
                continue
            finding = findings[rule.id]
            finding["count"] += len(matches)
            if len(finding["samples"]) < max_samples:
                finding["samples"].append(
                    {"line": line_number, "excerpt": line.strip()[:180]}
                )

    results = [
        finding
        for rule in RULES
        for finding in (findings[rule.id],)
        if finding["count"] > 0 and finding["count"] >= rule.min_count
    ]
    results.sort(key=lambda item: (-item["weight"], -item["count"], item["id"]))

    return {
        "ok": True,
        "lines": len(re.split(r"\r\n|\r|\n", html)) if html else 0,
        "candidates": len(results),
        "strong": sum(1 for item in results if item["weight"] >= 2),
        "matches": sum(item["count"] for item in results),
        "results": results,
        "note": "启发式源码线索，不是结论；品牌色、真实数字和正常的三列内容也可能被命中。",
    }


_BUTTON_INPUT_TYPES = {"button", "submit", "reset", "image"}


class _StructureParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.counts = {
            "links": 0,
            "media": 0,
            "buttons": 0,
            "fields": 0,
            "scripts": 0,
        }
        self.event_handlers = 0
        self.field_names: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attr_map = {name.lower(): value for name, value in attrs}
        if tag == "a":
            self.counts["links"] += 1
        elif tag in {"img", "svg"}:
            self.counts["media"] += 1
        elif tag == "button":
            self.counts["buttons"] += 1
        elif tag == "input":
            input_type = (attr_map.get("type") or "text").lower()
            if input_type in _BUTTON_INPUT_TYPES:
                self.counts["buttons"] += 1
            else:
                self.counts["fields"] += 1
        elif tag in {"select", "textarea"}:
            self.counts["fields"] += 1
        elif tag == "script":
            self.counts["scripts"] += 1

        if (attr_map.get("role") or "").lower() == "button":
            self.counts["buttons"] += 1
        self.event_handlers += sum(
            1 for name, value in attr_map.items() if name.startswith("on") and (value or "").strip()
        )
        if tag in {"input", "select", "textarea"}:
            input_type = (attr_map.get("type") or "text").lower()
            if not (tag == "input" and input_type in _BUTTON_INPUT_TYPES):
                name = (attr_map.get("name") or "").strip()
                if name:
                    self.field_names.add(name)


def parse_structure(html: str) -> dict[str, Any]:
    parser = _StructureParser()
    parser.feed(html or "")
    parser.close()
    return {
        "counts": parser.counts,
        "event_handlers": parser.event_handlers,
        "field_names": sorted(parser.field_names),
    }


_CHECK_ITEMS = (
    ("links", "链接"),
    ("media", "图片 / 图标"),
    ("buttons", "按钮"),
    ("fields", "表单控件"),
    ("scripts", "脚本块"),
)


def compare_html(before: str, after: str) -> dict[str, Any]:
    """Count structure anchors before and after a rewrite.

    A reduction is only a candidate for review: an intentional merge can lower
    a count. Additions never produce a warning.
    """
    old = parse_structure(before)
    new = parse_structure(after)
    items = [
        {"key": key, "label": label, "before": old["counts"][key], "after": new["counts"][key]}
        for key, label in _CHECK_ITEMS
    ]
    warnings: list[str] = []
    for item in items:
        if item["after"] < item["before"]:
            warnings.append(
                f"{item['label']}从 {item['before']} 个变成 {item['after']} 个"
                f"（少了 {item['before'] - item['after']} 个）。如果是有意合并可以忽略，"
                "否则检查是否误删。"
            )

    old_names = set(old["field_names"])
    new_names = set(new["field_names"])
    lost_names = sorted(old_names - new_names)
    if lost_names:
        shown = "、".join(lost_names[:6]) + (" 等" if len(lost_names) > 6 else "")
        warnings.append(f"表单字段少了：{shown}。确认提交或接口调用仍能拿到这些值。")

    if new["event_handlers"] < old["event_handlers"]:
        warnings.append(
            f"内联事件属性从 {old['event_handlers']} 个减到 {new['event_handlers']} 个。"
            "确认交互已保留，或已经迁到脚本里。"
        )

    return {
        "ok": not warnings,
        "items": items,
        "warnings": warnings,
        "event_handlers": {
            "before": old["event_handlers"],
            "after": new["event_handlers"],
        },
        "missing_field_names": lost_names,
    }
