"""Local, transparent clues for AI-sounding Chinese copy.

These are deliberately rules, not a "detector". They say which places to read
again and never claim to know who wrote something. The model only gets the
original text and the user's instruction — never these counts as facts.
"""
from __future__ import annotations

import re
from typing import Any


PATTERNS: list[dict[str, str]] = [
    {
        "id": "marketing",
        "label": "营销套话",
        "pattern": (
            r"赋能|助力|重塑|引领|打造|焕新|无界|无缝|全链路|一站式|极致|全方位|"
            r"深度赋能|释放|解锁|全新|未来已来|无限可能|颠覆|革新|沉浸式|生态|闭环"
        ),
        "advice": "换成具体动作、对象和可核对的结果；如果换不掉，往往是这句没说什么。",
    },
    {
        "id": "connectives",
        "label": "论文连接词",
        "pattern": (
            r"综上所述|总而言之|由此可见|值得注意的是|不难看出|众所周知|显而易见|"
            r"(?:首先|其次|再次|最后|其一|其二|第一|第二)[，,、]"
        ),
        "advice": "先删过渡词，看两句话直接放一起是否还成立；需要说明关系就写关系。",
    },
    {
        "id": "antithesis",
        "label": "不是…而是…",
        "pattern": (
            r"不是[^。！？!?\n]{1,28}?而是|并非[^。！？!?\n]{1,28}?而是|"
            r"不只是[^。！？!?\n]{1,28}?更是"
        ),
        "advice": "直接说那件事是什么、发生了什么；别用对举制造语气。",
    },
    {
        "id": "era",
        "label": "时代开场",
        "pattern": r"在[^。！？!?\n]{1,22}(?:时代|背景下|浪潮中)|随着[^。！？!?\n]{1,18}(?:发展|进步)",
        "advice": "把背景换成读者正在面对的具体场景；读者不必先听完时代才能看正文。",
    },
    {
        "id": "intensifiers",
        "label": "空泛强调",
        "pattern": r"至关重要|不可忽视|意义重大|影响深远|极大(?:地)?提升|显著(?:地)?提升|有效地|充分地|深入地|牢牢地",
        "advice": "拿出证据或数字，或者删掉程度词。",
    },
    {
        "id": "parallel",
        "label": "口号式递进",
        "pattern": r"不仅[^。！？!?\n]{1,24}?(?:而且|还|更)|让我们(?:一起|共同)?[，,、]?",
        "advice": "排比容易把句子写漂。留一个最实在的，其他的拆成普通句。",
    },
    {
        "id": "oral_filler",
        "label": "假口语填充",
        "pattern": r"说白了|老实说|说实话|讲真|您还别说",
        "advice": "这些词并不自动让人味变多；删掉再读一遍，只留真正的判断。",
    },
]

COMPILED = [(item["id"], item["label"], item["advice"], re.compile(item["pattern"])) for item in PATTERNS]


def _sentences(text: str) -> list[str]:
    return [part.strip() for part in re.split(r"[。！？!?…]+", text) if part.strip()]


def _snippets(text: str, regex: re.Pattern[str], limit: int = 3) -> list[dict[str, Any]]:
    found = []
    for match in regex.finditer(text):
        start, end = match.span()
        if end > start:
            found.append({"text": match.group(0)[:80], "index": start})
        if len(found) >= limit:
            break
    return found


def scan(text: str) -> dict[str, Any]:
    """Return candid, local reading clues without scoring authorship."""
    source = text or ""
    findings: list[dict[str, Any]] = []
    for ident, label, advice, regex in COMPILED:
        matches = list(regex.finditer(source))
        if not matches:
            continue
        findings.append(
            {
                "id": ident,
                "label": label,
                "count": len(matches),
                "examples": _snippets(source, regex),
                "advice": advice,
            }
        )

    sentences = _sentences(source)
    compact = re.sub(r"\s+", "", source)
    sentence_lengths = [len(re.sub(r"\s+", "", sentence)) for sentence in sentences]
    average = round(sum(sentence_lengths) / len(sentence_lengths)) if sentence_lengths else 0
    paragraphs = [block for block in re.split(r"\n\s*\n", source) if block.strip()]
    bullet_lines = sum(1 for line in source.splitlines() if re.match(r"^\s*(?:[-*•]|\d+[.、)])\s+", line))
    dash_count = source.count("——")
    if dash_count > 2:
        findings.append(
            {
                "id": "dashes",
                "label": "破折号偏多",
                "count": dash_count,
                "examples": [{"text": "——", "index": source.find("——")}],
                "advice": "让句号承担停顿；破折号过多会让每句都像在拉长声音。",
            }
        )

    return {
        "chars": len(compact),
        "paragraphs": len(paragraphs),
        "sentences": len(sentences),
        "average_sentence_chars": average,
        "long_sentences": sum(1 for n in sentence_lengths if n > 70),
        "bullets": bullet_lines,
        "total_hits": sum(item["count"] for item in findings) - sum(1 for item in findings if item["id"] == "dashes") + dash_count,
        "categories": len(findings),
        "findings": findings,
        "notes": [
            "这是本地规则提示，不是作者识别；它只指出值得再读一次的地方。",
            "改写时仍需保留原文的事实、数字、专名与承诺强度。",
        ],
    }


if __name__ == "__main__":
    import json
    import sys

    print(json.dumps(scan(sys.stdin.read()), ensure_ascii=False, indent=2))
