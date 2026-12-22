# 人味改稿台 · Humanizer Studio

把 AI 腔的**文案**和**页面**重构成具体、自然、能用的版本。一个本地改稿台，两个入口：左边是文字，右边是 HTML；推理后端用 **SGLang** 的 OpenAI 兼容接口。

不是作者识别器，不做“AI 检测分数”。它只做两件事：先指出原稿里值得再看一眼的套话与模板线索，再换一种写法。

![文案改稿台](docs/text-desk.png)

![页面改稿台](docs/page-desk.png)

## 它有什么

- **文案改稿**
  - 粘一段原稿，选口吻（按内容判断 / 自然口语 / 克制书面 / 学习笔记 / 产品文案）和改动幅度（轻改 / 标准 / 重排），也可以加一句本轮意见。
  - 支持流式生成、停止、保留上一版校样、复制、下载、草稿自动保存。
  - 本地规则体检：检查营销套话、论文连接词、“不是…而是…”、时代开场、空泛强调、口号式递进、假口语填充、破折号偏多和长句。每条给原文例子、计数和修改建议，**不调用模型**。
  - 改写后仍会用红线标出还残留的可疑套话，并显示“规则线索 N → M”、字数和口吻。
  - 服务端会警告截断、原稿未变、扩写超过 70% 或缩短超过 45%，不安静地替换一版坏校样。
- **页面改稿**（沿用前一代前端改稿台的可靠骨架）
  - 打开或粘贴单文件 HTML，选改版 / 只补动效 / 只改文案 / 先诊断，选特化方向（按页面判断，或 Apple、Material 3、Fluent 2、Linear、Stripe、Notion、GitHub Primer、Airbnb、Ant Design 九种方向之一）。
  - 改前先做**本地源码预检**：渐变、玻璃卡、大圆角、三列同构卡片、emoji 图标、无出处的信任数字、营销套话等；点行号可定位原文。
  - 流式生成后用沙箱 iframe 预览，可切 390 / 768 / 全宽；比较会核对链接、图片/图标、按钮、表单控件、脚本块数量，少了会标出来；支持回退一版和下载。
  - 保留全部内容、脚本、链接与品牌是硬约束。诊断模式只输出建议，不改代码。
- **共享模型设置**
  - 顶栏显示连接状态；右上角「模型设置」可改 Base URL、模型、API key、温度、最大输出 token，也能从端点拉取模型列表。
  - API key 只留在当前输入框，不写进 localStorage。草稿和模型设置在浏览器本机。
- **在线样例**
  - `site/` 是一个公开的静态展示页：三段文案的 before / after 可直接切换，一个 Nimbus 页面的 before / after 可以在 iframe 里对照，并给出本地启动命令。
  - 在线页**不调用模型**，只是预置样稿。完整改稿请运行下面的本地服务并连接 SGLang。

## 快速开始

### 1. 启动 SGLang（有 GPU 的 Linux 环境）

```bash
pip install "sglang[all]"
python -m sglang.launch_server \
  --model-path Qwen/Qwen2.5-7B-Instruct \
  --served-model-name humanizer-model \
  --host 0.0.0.0 --port 30000
```

OpenAI 兼容地址是 `http://127.0.0.1:30000/v1`。模型可以换成你机器能放下的 Qwen 或其他指令模型。

### 2. 启动人味改稿台

要求 Python 3.10+。

```powershell
cd humanizer-studio
python -m pip install -r requirements.txt

$env:SGLANG_BASE_URL = "http://127.0.0.1:30000/v1"
$env:SGLANG_MODEL = "humanizer-model"
python server.py
```

打开 <http://127.0.0.1:8765/>。之后在页面右上角「模型设置」里也可以改地址和模型，不用重启。

也可以直接用脚本：

```powershell
.\run.ps1 -Model humanizer-model -BaseUrl http://127.0.0.1:30000/v1
```

```sh
sh ./run.sh
```

### 3. 没有 SGLang 环境时

仓库带一个同协议的开发 mock，只用于验证界面、SSE 解析、预览和撤销，不会生成有质量的新稿：

```powershell
python tests\mock_sglang.py --port 30001
$env:SGLANG_BASE_URL = "http://127.0.0.1:30001/v1"
$env:SGLANG_MODEL = "mock-model"
python server.py
```

mock 的文案模式只把配套示例换成手写样例，其余输入加一行“模拟 SGLang 改稿”标记；页面模式只在原 HTML 里加一个可见标记。它不假装自己懂写作。

> 当前开发机是 Windows、没有安装官方 SGLang 或 GPU 运行时，所以本仓库的端到端流式验证用的是 OpenAI 兼容 mock；实际 SGLang 的推理质量和速度需要在 Linux/GPU 上自行验证。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `SGLANG_BASE_URL` | `http://127.0.0.1:30000/v1` | SGLang 的 OpenAI 兼容地址；不带 `/v1` 会自动补 |
| `SGLANG_MODEL` | `Qwen/Qwen2.5-7B-Instruct` | 启动时 `--served-model-name` 的值 |
| `SGLANG_API_KEY` | 空 | 服务端使用；页面里的 API key 输入框会覆盖它 |
| `HUMANIZER_HOST` | `127.0.0.1` | 工作台监听地址；只在本机用就别改 |
| `HUMANIZER_PORT` | `8765` | 工作台端口 |
| `HUMANIZER_MAX_TOKENS` | `6144` | 单次输出 token 上限 |
| `HUMANIZER_MAX_TEXT_CHARS` | `12000` | 单次文案原稿字符上限 |
| `HUMANIZER_MAX_HTML_CHARS` | `24000` | 单次 HTML 原稿字符上限 |
| `HUMANIZER_TEMPERATURE` | `0.4` | 默认温度 |
| `HUMANIZER_TOP_P` | `0.9` | 默认 Top P |
| `HUMANIZER_HTML_SKILL_MD` | 自动 | 页面改稿所用设计原则文件，默认 `prompts/html-skill.md` |

## 目录与架构

```text
浏览器（原生 HTML/CSS/JS，无构建）
        │  /api/text/rewrite    /api/rewrite   (SSE)
        │  /api/text/preflight  /api/preflight
        ▼
FastAPI  server.py
  ├─ 文案模式：text_styles.py（5 种口吻 × 3 种幅度）+ prompts/text-brief.md
  │            text_checks.py（本地规则体检；不调用模型）
  │            流式到 SGLang /v1/chat/completions
  │            去掉模型偶尔加的包装 → 检查截断/异常长度 → SSE complete
  ├─ 页面模式：style_packs.py + prompts/html-brief.md + prompts/html-skill.md
  │            heuristics.py（源码预检与结构数量核对）
  └─ 共用：ProviderConfig → SGLang / v1/models 可用于「拉取模型」
        │
        ▼
SGLang launch_server（OpenAI 兼容）
```

- `static/index.html`：同一个工作台里有两个桌面，`<html data-desk="text|html">` 控制可见的是哪一个。
- `static/app.js`：页面改稿的交互，以及共享的模型设置、连接状态和 JSON helper；`window.__humanizerStudio` 暴露给文字桌面复用。
- `static/text-mode.js`：文字改稿的渲染、规则体检、SSE 读取、取消、上次校样恢复、草稿与键盘交互。
- `static/proof.css`：纸/墨/朱红色的改稿台视觉覆盖；旧组件变量保持不变。
- `site/`：独立的 GitHub Pages 展示页（预置 before / after 样例、两个示例页、启动说明）。
- `tests/`：后端、启发式、风格、文字改稿和 UI 单元测试，以及开发用 mock。

## API 摘要

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 存活检查 |
| GET | `/api/config` | 模型默认值、页面模式/风格、文案口吻/幅度、字符上限 |
| GET | `/api/example` | 页面改稿示例 HTML |
| GET | `/api/text/example` | 文案改稿示例的原稿与手写校样 |
| POST | `/api/preflight` | 本地源码预检（不调用模型） |
| POST | `/api/text/preflight` | 本地文案规则体检（不调用模型） |
| POST | `/api/rewrite` | 页面改稿 SSE |
| POST | `/api/text/rewrite` | 文案改稿 SSE；事件类型 `delta` / `complete` / `error` |
| POST | `/api/models` | 从配置的端点拉取模型列表 |

文案完全事件里有 `text`、`style_label`、`intensity_label`、`usage`、`elapsed_s`、`warnings`、`scan_before`、`scan_after`。`complete.scan_*` 是本地规则，不是模型说的；界面用它给残留套话加下划线。

**不做的事**：不把文字发给第三方；不记录或上传你的稿件（除非你自己把服务暴露到网络）；不冒充作者身份检测；不编造原文没有的数字、客户、证言；不改与当前请求无关的接口或页面内容。

## 怎么用

### 文案改稿

1. 打开 <http://127.0.0.1:8765/>，默认在「文字改稿」。首次会自动载入一段 AI 味的备考计划样例并做本地体检。
2. 直接改原稿，或点「载入示例」。选口吻和改动幅度；「这一轮还想说什么」可以写“保留正式感，别加口语”“把第一段放前面”。可选填，不填就用默认。
3. 点「去 AI 味重写」（或在本轮意见里按 Enter，Shift+Enter 换行；正文里 Ctrl/⌘+Enter 也能发送）。
4. 模型流式返回时右侧先显示草稿；完成后红色下划线标出规则仍命中的词，底部显示规则线索前后数量、口吻、字数和用时。可在「AI 味体检」查看原稿建议。
5. 失败、截断或停止时保留上一版校样；完成后可复制、下载 `.txt`。草稿自动存入本机 localStorage。

### 页面改稿

1. 点顶栏「页面改稿」。可以打开本地 `.html`、载入示例或直接粘到编辑器。
2. 选模式（改版 / 只补动效 / 只改文案 / 先诊断）和特化方向；写一句本轮意见，按「改这一版」。
3. 模型先说明改了什么，再给完整 HTML；服务端解析后放入沙箱 iframe。右侧下方有 390 / 768 / 全宽校样和结构数量核对。
4. 出现警告或核对有减少时，先看校样再用；可用「回退一版」找回上一版，或下载当前 HTML。诊断模式不改代码。

## 测试

```powershell
cd humanizer-studio
python -m unittest discover -s tests -p "test_*.py" -v
node --check static/app.js
node --check static/text-mode.js
node --check site/demo.js
```

当前 51 项 unittest 覆盖：页面源码启发式与结构核对、设计方向提示、页面 API、文案规则体检、口吻/幅度提示词、文案 API 校验、输入包装、截断/包装清除、双桌面 UI 标记，以及静态展示页的样例与本地资源完整性。另有手工浏览器验证（Edge、无头 CDP）：文字改稿的 mock 流式全流程、停止、规则体检、两个桌面切换、移动端布局。

`.github/workflows/tests.yml` 在 GitHub Actions 里跑 unittest 与 JS 语法检查。

## 来源与许可

MIT。页面改稿的规则与界面骨架来自同一工作区里的前一代 `frontend-humanizer-studio`（MIT）；其中的设计原则 `prompts/html-skill.md` 来自 `frontend-humanizer`（MIT，Copyright © 2026 frontend-humanizer contributors），已随仓库自带，不需要再装外部技能。文案改稿、文案规则体检、双桌面外壳和在线展示页是这次新写的。

`site/examples/nimbus-before.html` 与 `site/examples/nimbus-after.html` 是演示用虚构页面：品牌、数字、证言与界面都为占位，不代表真实服务。Nimbus 改版把无来源的客户数、满意度、可用性和匿名证言删去；这不是事实，请不要当真实产品宣传。

在线展示页：<https://linagaya.github.io/humanizer-studio/>（静态样例，不调用模型）  
源码仓库：<https://github.com/Linagaya/humanizer-studio>
