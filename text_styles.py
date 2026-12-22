"""Tone presets and rewrite strengths for the copy side of the studio."""
from __future__ import annotations


STYLES: list[dict[str, str]] = [
    {
        "id": "auto",
        "label": "按内容判断",
        "tagline": "先保留事实，再决定语气",
        "bias": "从原文的读者和用途出发，不预设一种腔调。",
        "fit": "不确定该用什么口吻时。",
        "prompt": "按原文的读者、用途和语境决定口吻。先写清楚，再考虑文气；不要为了显得口语而卖弄。",
    },
    {
        "id": "plain",
        "label": "自然口语",
        "tagline": "像人在消息里把一件事讲明白",
        "bias": "句子短一些，动词具体一些，少用铺陈。",
        "fit": "回复、群聊、公众号短文、日常说明。",
        "prompt": "自然口语。像一个人认真回消息：句子有长有短，动词具体，不卖萌、不灌鸡汤、不假装熟络。",
    },
    {
        "id": "editorial",
        "label": "克制书面",
        "tagline": "像编辑改过的说明稿，留信息，不留空话",
        "bias": "少修饰，重事实和节奏。",
        "fit": "新闻稿、研究报告、正式说明。",
        "prompt": "克制书面。像一份改得干净的编辑稿：判断有依据，句子不绕，不用排比和口号。",
    },
    {
        "id": "note",
        "label": "学习笔记",
        "tagline": "先讲懂，再留一两个能被追问的点",
        "bias": "因果清楚，例子具体，术语第一次出现时能落地。",
        "fit": "课程笔记、知识分享、操作说明。",
        "prompt": "学习笔记口吻。先把概念讲清楚，再给一个贴题的例子；可以留 1–3 个自测问题，不要用大量术语堆砌。",
    },
    {
        "id": "product",
        "label": "产品文案",
        "tagline": "从使用场景说到做了什么，不吹承诺",
        "bias": "具体名词，动词开头，少形容词。",
        "fit": "产品页、功能说明、更新日志。",
        "prompt": "产品文案。先写用户遇到的场景，再写具体动作与结果；不用“赋能/极致/无缝”，不新增承诺。",
    },
]

INTENSITIES: list[dict[str, str]] = [
    {
        "id": "light",
        "label": "轻改",
        "tagline": "只去掉最响的套话，尽量保留原来的句子",
        "prompt": "轻改：只做必要的小改动，去掉最明显的套话、空泛强调和机械连接词；不重排段落，不换结构。",
    },
    {
        "id": "standard",
        "label": "标准",
        "tagline": "可以重排段内句子，事实一条不少",
        "prompt": "标准：可以重排句子和段内顺序，删掉套话和重复；保留全部事实、数字、专名、限制与承诺强度。",
    },
    {
        "id": "deep",
        "label": "重排",
        "tagline": "可以换开头、换顺序、换收束",
        "prompt": "重排：可以重新组织开头、段落顺序、连句方式和收束；不得新增原文没有的事实、数字、案例、引语或承诺。",
    },
]

STYLE_IDS = {item["id"] for item in STYLES}
INTENSITY_IDS = {item["id"] for item in INTENSITIES}


def public_styles() -> list[dict[str, str]]:
    return [{k: v for k, v in item.items() if k != "prompt"} for item in STYLES]


def public_intensities() -> list[dict[str, str]]:
    return [{k: v for k, v in item.items() if k != "prompt"} for item in INTENSITIES]


def get_style(style_id: str) -> dict[str, str]:
    for item in STYLES:
        if item["id"] == style_id:
            return item
    raise ValueError(f"未知的口吻：{style_id}")


def get_intensity(intensity_id: str) -> dict[str, str]:
    for item in INTENSITIES:
        if item["id"] == intensity_id:
            return item
    raise ValueError(f"未知的改动幅度：{intensity_id}")


def prompt_for(style_id: str, intensity_id: str) -> str:
    style, intensity = get_style(style_id), get_intensity(intensity_id)
    return (
        "## 目标口吻\n"
        f"{style['label']}：{style['prompt']}\n\n"
        "## 改动幅度\n"
        f"{intensity['label']}：{intensity['prompt']}\n\n"
        "## 底线\n"
        "- 原文里的事实、数字、专名、时间、因果关系、限制条件和承诺强度都要保住。\n"
        "- 不新增原文没有的数据、案例、引语、经历、观点或结论；不确定的一句留准确，不用更漂亮的话替代。\n"
        "- 保留原有的 Markdown 结构、列表、公式、代码、链接和引用；只在被允许的幅度内调整文字。\n"
        "- 不写“改写如下”“你可以这样说”“其实”“说白了”这类站在旁边的解释；也不要为显得口语而故意加梗、感叹或口头禅。\n"
    )
