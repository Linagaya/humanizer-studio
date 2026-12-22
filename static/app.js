/* 人味改稿台 — page desk interaction layer.
 * No build step, no external dependencies. The model calls go through the
 * local FastAPI server, which forwards them to SGLang's OpenAI-compatible API.
 */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const els = {
  connection: $("#connection"),
  connectionText: $("#connection-text"),
  openSettings: $("#open-settings"),
  connNote: $("#conn-note"),
  connNoteText: $("#conn-note-text"),
  connNoteSettings: $("#conn-note-settings"),
  connNoteRetry: $("#conn-note-retry"),
  turnCount: $("#turn-count"),
  preflight: $("#preflight"),
  progress: $("#progress"),
  chatLog: $("#chat-log"),
  composer: $("#composer"),
  modeRow: $("#mode-row"),
  styleSelect: $("#style-select"),
  styleNote: $("#style-note"),
  instruction: $("#instruction"),
  stopButton: $("#stop-button"),
  sendButton: $("#send-button"),
  openFile: $("#open-file"),
  loadExample: $("#load-example"),
  undo: $("#undo"),
  download: $("#download"),
  fileInput: $("#file-input"),
  code: $("#code"),
  codeStats: $("#code-stats"),
  saveState: $("#save-state"),
  fileName: $("#file-name"),
  previewStage: $("#preview-stage"),
  previewMat: $("#preview-mat"),
  preview: $("#preview"),
  reloadPreview: $("#reload-preview"),
  settingsDialog: $("#settings-dialog"),
  settingsForm: $("#settings-form"),
  closeSettings: $("#close-settings"),
  cancelSettings: $("#cancel-settings"),
  settingBaseUrl: $("#setting-base-url"),
  settingModel: $("#setting-model"),
  modelList: $("#model-list"),
  settingApiKey: $("#setting-api-key"),
  settingMaxTokens: $("#setting-max-tokens"),
  settingTemperature: $("#setting-temperature"),
  settingTemperatureOut: $("#setting-temperature-out"),
  settingTopP: $("#setting-top-p"),
  fetchModels: $("#fetch-models"),
  modelsStatus: $("#models-status"),
  settingsError: $("#settings-error"),
  saveSettings: $("#save-settings"),
  toast: $("#toast"),
  srStatus: $("#sr-status"),
  skipLink: $(".skip-link"),
};

const STORAGE = {
  html: "fh-studio:html",
  name: "fh-studio:name",
  example: "fh-studio:example",
  settings: "fh-studio:settings:v1",
  style: "fh-studio:style",
};

const FALLBACK_MODES = [
  {
    id: "redesign",
    label: "改版",
    send_label: "改这一版",
    description: "重排版式与视觉，保留内容与功能",
    placeholder: "比如：别再用紫色渐变和三张等宽卡片；保留品牌蓝，做得像一份产品说明书。",
    default_instruction: "按你判断的方向，把这个页面从版式、字体、色彩、文案到动效整体去一下 AI 味。保留全部内容、功能与品牌要求；不要编造事实。",
  },
  {
    id: "motion",
    label: "只补动效",
    send_label: "补动效",
    description: "不加花样，只给操作和出现有理由的动效",
    placeholder: "比如：给首屏一个盖章式的入场，筛选切换要像纸页翻动；别做滚动劫持。",
    default_instruction: "只给这个页面补上或改进克制的动效，不要改版式、字体、色彩和文案；保留全部现有内容与功能。",
  },
  {
    id: "copy",
    label: "只改文案",
    send_label: "改文案",
    description: "去黑话，保留事实与承诺强度",
    placeholder: "比如：去掉“赋能、一站式、无限可能”，按钮写清楚按下去会发生什么。",
    default_instruction: "只改这个页面的文案，保留事实、数字和承诺强度；不要改版式、图片和动效。",
  },
  {
    id: "audit",
    label: "先诊断",
    send_label: "先诊断",
    description: "只给问题、证据和方向，不动代码",
    placeholder: "比如：先看看为什么它一眼就像 AI 做的，按影响排序；先别改。",
    default_instruction: "先帮我看看这个页面哪里 AI 味最重；按影响排序，给出保留项、问题和建议方向。先别改代码。",
  },
];

const FALLBACK_STYLES = [
  {
    id: "auto",
    label: "按页面判断",
    tagline: "不套大厂皮肤，从业务里找方向",
    bias: "按页面内容决定取舍，不预设大厂倾向",
    fit: "不知道选什么，或页面品牌已经很明确",
  },
];

const state = {
  html: "",
  fileName: "未命名.html",
  isExample: false,
  mode: "redesign",
  modes: [],
  style: "auto",
  styles: [],
  defaults: {
    base_url: "http://127.0.0.1:30000/v1",
    model: "Qwen/Qwen2.5-7B-Instruct",
    max_tokens: 6144,
    temperature: 0.4,
    top_p: 0.9,
    max_html_chars: 24000,
  },
  provider: {
    base_url: "http://127.0.0.1:30000/v1",
    model: "Qwen/Qwen2.5-7B-Instruct",
    api_key: "",
    has_server_key: false,
    max_tokens: 6144,
    temperature: 0.4,
    top_p: 0.9,
  },
  history: [],
  undoStack: [],
  userTurns: 0,
  generating: false,
  preflighting: false,
  controller: null,
  connection: "checking",
  previewWidth: "full",
  exampleHtml: "",
  exampleName: "ai-taste-landing.html",
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const greetingTemplate = els.chatLog.firstElementChild.cloneNode(true);
let toastTimer = null;
let previewTimer = null;
let saveTimer = null;
let lastScrollAt = 0;
let saveStateTimer = null;

function prefersReducedMotion() {
  return reduceMotion.matches;
}

function safeGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function errorMessage(data, fallback) {
  const detail = data && (data.detail || data.error);
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => (item && (item.msg || item.message)) || JSON.stringify(item))
      .join("；");
  }
  if (detail) return JSON.stringify(detail);
  return fallback;
}

async function jsonRequest(url, options = {}) {
  const response = await fetch(url, options);
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    throw new Error(errorMessage(data, `请求失败（HTTP ${response.status}）`));
  }
  return data;
}

function announce(text) {
  if (!text) return;
  els.srStatus.textContent = "";
  window.requestAnimationFrame(() => {
    els.srStatus.textContent = text;
  });
}

function toast(message, isError = false) {
  if (!message) return;
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle("is-error", Boolean(isError));
  els.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, isError ? 5200 : 2800);
}

function providerPayload() {
  const payload = {
    max_tokens: state.provider.max_tokens,
    temperature: state.provider.temperature,
    top_p: state.provider.top_p,
  };
  if (state.provider.base_url) payload.base_url = state.provider.base_url;
  if (state.provider.model) payload.model = state.provider.model;
  if (state.provider.api_key) payload.api_key = state.provider.api_key;
  return payload;
}

function displayFileName() {
  return state.isExample ? `示例 · ${state.fileName}` : state.fileName;
}

function updateFileMeta() {
  els.fileName.textContent = displayFileName();
  els.fileName.title = displayFileName();
}

function updateCodeStats() {
  const chars = state.html.length;
  const lines = state.html ? state.html.split(/\r?\n/).length : 0;
  els.codeStats.textContent = `${chars.toLocaleString("zh-CN")} 字符 · ${lines.toLocaleString("zh-CN")} 行`;
  els.codeStats.classList.toggle("is-over", chars > state.defaults.max_html_chars);
  els.codeStats.title = chars > state.defaults.max_html_chars
    ? `超过单页上限 ${state.defaults.max_html_chars} 字符；请求会被模型设置或工作台拒绝。`
    : "";
}

function showSaveState(text) {
  els.saveState.textContent = text;
  window.clearTimeout(saveStateTimer);
  if (text !== "草稿自动保存") {
    saveStateTimer = window.setTimeout(() => {
      els.saveState.textContent = "草稿自动保存";
    }, 1800);
  }
}

function saveDraft() {
  const ok = safeSet(STORAGE.html, state.html)
    && safeSet(STORAGE.name, state.fileName)
    && safeSet(STORAGE.example, state.isExample ? "1" : "0");
  showSaveState(ok ? "草稿已保存" : "本地保存失败");
}

function saveDraftDebounced() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveDraft, 280);
}

function saveSettings() {
  const stored = {
    base_url: state.provider.base_url,
    model: state.provider.model,
    max_tokens: state.provider.max_tokens,
    temperature: state.provider.temperature,
    top_p: state.provider.top_p,
  };
  safeSet(STORAGE.settings, JSON.stringify(stored));
}

function loadSettings() {
  const raw = safeGet(STORAGE.settings);
  if (!raw) return;
  try {
    const saved = JSON.parse(raw);
    if (typeof saved.base_url === "string" && saved.base_url.trim()) {
      state.provider.base_url = saved.base_url.trim();
    }
    if (typeof saved.model === "string" && saved.model.trim()) {
      state.provider.model = saved.model.trim();
    }
    if (Number.isFinite(saved.max_tokens)) {
      state.provider.max_tokens = Math.min(32768, Math.max(256, Math.round(saved.max_tokens)));
    }
    if (Number.isFinite(saved.temperature)) {
      state.provider.temperature = Math.min(2, Math.max(0, saved.temperature));
    }
    if (Number.isFinite(saved.top_p)) {
      state.provider.top_p = Math.min(1, Math.max(0, saved.top_p));
    }
  } catch {
    // Ignore a corrupt local preference; server defaults still apply.
  }
}

function refreshPreview() {
  els.preview.srcdoc = state.html;
  els.preview.title = `页面校样：${displayFileName()}`;
}

function resetConversation() {
  els.chatLog.replaceChildren(greetingTemplate.cloneNode(true));
  state.history = [];
  state.userTurns = 0;
  els.turnCount.textContent = "0 轮";
}

function pushUndo() {
  if (!state.html) return;
  if (state.undoStack[state.undoStack.length - 1] === state.html) return;
  state.undoStack.push(state.html);
  if (state.undoStack.length > 20) state.undoStack.shift();
}

function scrollChat(force = true) {
  const now = window.performance.now();
  if (!force && now - lastScrollAt < 140) return;
  lastScrollAt = now;
  els.chatLog.scrollTop = els.chatLog.scrollHeight;
}

function appendMessage(role, text, options = {}) {
  const article = document.createElement("article");
  article.className = `msg msg--${role === "live" ? "assistant" : role}`;
  if (role === "live") article.classList.add("msg--live");

  const label = role === "user"
    ? "你"
    : role === "live"
      ? "改稿台 · 正在写"
      : role === "error"
        ? "工作台"
        : role === "notice"
          ? ""
          : "改稿台";

  if (label) {
    const meta = document.createElement("div");
    meta.className = "msg__meta";
    meta.append(document.createTextNode(label));
    if (options.tag) {
      const tag = document.createElement("span");
      tag.className = "msg__tag";
      tag.textContent = options.tag;
      meta.append(tag);
    }
    article.append(meta);
  }

  const body = document.createElement("div");
  body.className = "msg__body";
  body.textContent = text;
  article.append(body);

  els.chatLog.append(article);
  scrollChat(true);
  return { article, body };
}

function appendNotice(text) {
  if (!text) return;
  appendMessage("notice", text);
}

function buildRewriteCheck(check) {
  if (!check || !Array.isArray(check.items)) return null;
  const items = check.items.filter((item) => (
    Number.isFinite(item.before) && Number.isFinite(item.after)
    && (item.before > 0 || item.after > 0)
  ));
  const warnings = Array.isArray(check.warnings) ? check.warnings.filter(Boolean) : [];
  if (items.length === 0 && warnings.length === 0) return null;

  const wrap = document.createElement("div");
  wrap.className = `msg__check${check.ok ? "" : " is-short"}`;
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", "结构数量核对");

  const title = document.createElement("p");
  title.className = "check__title";
  title.append(document.createTextNode("结构数量核对 "));
  const stateText = document.createElement("span");
  stateText.className = "check__state";
  stateText.textContent = check.ok ? "未见减少" : "有减少";
  title.append(stateText);
  wrap.append(title);

  if (items.length) {
    const list = document.createElement("ul");
    list.className = "check__items";
    for (const item of items) {
      const entry = document.createElement("li");
      entry.className = `check__item${item.after < item.before ? " is-short" : ""}`;
      entry.textContent = `${item.label} ${item.before} → ${item.after}`;
      list.append(entry);
    }
    wrap.append(list);
  }
  for (const text of warnings) {
    const warning = document.createElement("p");
    warning.className = "check__warning";
    warning.textContent = text;
    wrap.append(warning);
  }
  return wrap;
}

function renderPreflight(report) {
  const existing = $(".msg--preflight", els.chatLog);
  if (existing) existing.remove();

  const results = Array.isArray(report.results) ? report.results : [];
  const candidates = Number.isFinite(report.candidates) ? report.candidates : results.length;
  const strong = Number.isFinite(report.strong)
    ? report.strong
    : results.filter((item) => item.weight >= 2).length;
  const matches = Number.isFinite(report.matches)
    ? report.matches
    : results.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
  const lines = Number.isFinite(report.lines) ? report.lines : 0;

  const article = document.createElement("article");
  article.className = "msg msg--preflight";

  const meta = document.createElement("div");
  meta.className = "msg__meta";
  meta.append(document.createTextNode("本地预检"));
  const tag = document.createElement("span");
  tag.className = "msg__tag";
  tag.textContent = "未调用模型";
  meta.append(tag);
  article.append(meta);

  const summary = document.createElement("p");
  summary.className = "preflight__summary";
  summary.textContent = candidates
    ? `扫了 ${lines.toLocaleString("zh-CN")} 行源码，命中 ${candidates} 类候选（${matches} 处）`
      + `${strong ? `，其中 ${strong} 类先看` : ""}。`
    : `扫了 ${lines.toLocaleString("zh-CN")} 行源码，没有命中启发式规则。仍然要亲眼看版式、内容和动效。`;
  article.append(summary);

  if (results.length) {
    const list = document.createElement("ol");
    list.className = "preflight__list";
    results.forEach((item, index) => {
      const finding = document.createElement("li");
      finding.className = `finding${item.weight >= 2 ? " finding--strong" : ""}`;

      const number = document.createElement("span");
      number.className = "finding__no";
      number.setAttribute("aria-hidden", "true");
      number.textContent = String(index + 1).padStart(2, "0");

      const main = document.createElement("div");
      main.className = "finding__main";
      const head = document.createElement("div");
      head.className = "finding__head";

      const label = document.createElement("span");
      label.className = "finding__label";
      label.textContent = item.label || "候选";
      head.append(label);
      if (item.weight >= 2) {
        const flag = document.createElement("span");
        flag.className = "finding__flag";
        flag.textContent = "先看";
        head.append(flag);
      }
      const detail = document.createElement("span");
      detail.className = "finding__meta";
      detail.textContent = `${item.category || "线索"} · ${Number(item.count) || 0} 处`;
      head.append(detail);
      main.append(head);

      if (item.hint) {
        const hint = document.createElement("p");
        hint.className = "finding__hint";
        hint.textContent = item.hint;
        main.append(hint);
      }

      const samples = Array.isArray(item.samples) ? item.samples : [];
      if (samples.length) {
        const proof = document.createElement("details");
        proof.className = "finding__proof";
        const proofSummary = document.createElement("summary");
        proofSummary.textContent = `看 ${samples.length} 行源码`;
        proof.append(proofSummary);
        const sampleList = document.createElement("ul");
        sampleList.className = "finding__samples";
        for (const sample of samples) {
          const row = document.createElement("li");
          const lineButton = document.createElement("button");
          lineButton.type = "button";
          lineButton.className = "line-ref";
          lineButton.dataset.line = String(sample.line);
          lineButton.setAttribute("aria-label", `在原稿中定位到第 ${sample.line} 行`);
          lineButton.textContent = `L${sample.line}`;
          const excerpt = document.createElement("code");
          excerpt.textContent = sample.excerpt || "";
          row.append(lineButton, excerpt);
          sampleList.append(row);
        }
        proof.append(sampleList);
        main.append(proof);
      }
      finding.append(number, main);
      list.append(finding);
    });
    article.append(list);
    const note = document.createElement("p");
    note.className = "preflight__note";
    note.textContent = report.note || "启发式源码线索，不是结论。";
    article.append(note);
  }

  els.chatLog.append(article);
  const logTop = els.chatLog.getBoundingClientRect().top;
  const articleTop = article.getBoundingClientRect().top;
  els.chatLog.scrollTop = Math.max(0, els.chatLog.scrollTop + articleTop - logTop - 12);
  announce(
    candidates
      ? `本地预检完成，命中 ${candidates} 类候选`
      : "本地预检完成，没有命中启发式规则",
  );
}

async function runPreflight() {
  if (state.preflighting || state.generating) return;
  if (!state.html.trim()) {
    toast("原稿是空的。先打开一个 HTML，或点「示例」。", true);
    return;
  }
  if (state.html.length > state.defaults.max_html_chars) {
    toast(
      `原稿有 ${state.html.length.toLocaleString("zh-CN")} 字符，超过本地预检上限 ${state.defaults.max_html_chars.toLocaleString("zh-CN")}。先缩小页面再试。`,
      true,
    );
    return;
  }

  const snapshot = state.html;
  state.preflighting = true;
  els.preflight.textContent = "正在扫…";
  updateControls();
  announce("正在做本地预检");
  try {
    const report = await jsonRequest("/api/preflight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html: snapshot }),
    });
    if (state.html !== snapshot) {
      toast("原稿在预检期间变了，这次结果已作废；请重新预检。", true);
      return;
    }
    renderPreflight(report);
  } catch (error) {
    const message = error && error.message ? error.message : "请求失败";
    appendMessage("error", `本地预检没有跑完：${message}。原稿没有被改动，可以再试一次。`);
    toast(message, true);
    announce("本地预检出错了");
  } finally {
    state.preflighting = false;
    els.preflight.textContent = "本地预检";
    updateControls();
  }
}

function jumpToSourceLine(lineNumber) {
  const lines = els.code.value.split("\n");
  if (!Number.isInteger(lineNumber) || lineNumber < 1 || lineNumber > lines.length) {
    toast("这一行已经不在当前原稿里了。重新做一次本地预检。", true);
    return;
  }
  let start = 0;
  for (let index = 0; index < lineNumber - 1; index += 1) {
    start += lines[index].length + 1;
  }
  const end = start + lines[lineNumber - 1].length;
  const lineHeight = Number.parseFloat(window.getComputedStyle(els.code).lineHeight) || 20;
  els.code.focus({ preventScroll: true });
  els.code.setSelectionRange(start, end);
  els.code.scrollTop = Math.max(0, (lineNumber - 1) * lineHeight - els.code.clientHeight * 0.3);
  if (window.matchMedia("(max-width: 860px)").matches) {
    els.code.scrollIntoView({
      block: "center",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }
  announce(`已定位到第 ${lineNumber} 行`);
}

function setConnection(status, text, detail = "") {
  state.connection = status;
  els.connection.className = `conn conn--${status}`;
  els.connectionText.textContent = text;
  els.connection.title = detail || text;

  const showNote = status === "error";
  els.connNote.hidden = !showNote;
  if (showNote) {
    els.connNoteText.textContent = detail || "还没连上模型。检查 SGLang 是否启动，或者打开模型设置改地址。";
  }
}

async function checkConnection() {
  setConnection("checking", "检查模型连接…");
  try {
    const data = await jsonRequest("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(providerPayload()),
    });
    if (data.ok) {
      const models = Array.isArray(data.models) ? data.models : [];
      let current = state.provider.model || "";
      if (models.length > 0 && !models.includes(current)) {
        if (models.length === 1) {
          state.provider.model = models[0];
          current = models[0];
          saveSettings();
          setConnection("ok", `已连接 · ${current}`, "端点只有这一个模型，已自动选用。");
        } else {
          const names = models.slice(0, 4).join("、") + (models.length > 4 ? " 等" : "");
          setConnection(
            "error",
            "模型名不匹配",
            `端点已连接，但它列出的模型是 ${names}。到模型设置里点「拉取模型」，或手动改模型名。`,
          );
        }
      } else {
        const text = models.length ? `已连接 · ${current || "模型"}` : "已连接 · 未列出模型";
        setConnection("ok", text, data.warning || text);
      }
    } else {
      setConnection(
        "error",
        "未连接",
        data.error || "还没连上模型。打开模型设置检查地址和模型名。",
      );
    }
  } catch (error) {
    setConnection(
      "error",
      "未连接",
      `${error.message || "连不上模型服务"}。打开模型设置检查地址；确认 SGLang 已启动。`,
    );
  }
}

function activeMode() {
  return state.modes.find((mode) => mode.id === state.mode) || state.modes[0] || FALLBACK_MODES[0];
}

function renderModes() {
  els.modeRow.replaceChildren();
  for (const mode of state.modes) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mode-chip";
    button.dataset.mode = mode.id;
    button.textContent = mode.label;
    button.setAttribute("aria-label", mode.label);
    button.title = mode.description || "";
    button.setAttribute("aria-pressed", "false");
    els.modeRow.append(button);
  }
}

function setMode(modeId) {
  if (state.generating || state.preflighting) return;
  if (!state.modes.some((mode) => mode.id === modeId)) return;
  state.mode = modeId;
  updateModeUI();
}

function updateModeUI() {
  const mode = activeMode();
  if (!mode) return;
  const locked = state.generating || state.preflighting;
  for (const button of $$("[data-mode]", els.modeRow)) {
    button.setAttribute("aria-pressed", button.dataset.mode === state.mode ? "true" : "false");
    button.disabled = locked;
  }
  els.instruction.placeholder = mode.placeholder || "写一句你想改成的样子。";
  els.sendButton.disabled = locked;
  els.sendButton.textContent = state.generating ? "正在写…" : (mode.send_label || "改这一版");
}

function activeStyle() {
  return state.styles.find((style) => style.id === state.style)
    || state.styles.find((style) => style.id === "auto")
    || state.styles[0]
    || FALLBACK_STYLES[0];
}

function renderStyles() {
  const initial = activeStyle();
  state.style = initial.id;
  els.styleSelect.replaceChildren();
  for (const style of state.styles.length ? state.styles : FALLBACK_STYLES) {
    const option = document.createElement("option");
    option.value = style.id;
    option.textContent = style.label;
    if (style.tagline || style.bias || style.fit) {
      option.title = [
        style.tagline,
        style.bias ? `倾向：${style.bias}` : "",
        style.fit ? `适合：${style.fit}` : "",
        style.source ? `参考：${style.source}` : "",
      ].filter(Boolean).join("。");
    }
    els.styleSelect.append(option);
  }
  updateStyleUI();
}

function updateStyleUI() {
  const style = activeStyle();
  const locked = state.generating || state.preflighting;
  els.styleSelect.value = style.id;
  els.styleSelect.disabled = locked;
  els.styleSelect.title = style.tagline
    ? `${style.tagline}。倾向：${style.bias}。适合：${style.fit}。${style.source ? `参考：${style.source}。` : ""}`
    : "";
  if (style.id === "auto") {
    els.styleNote.textContent = "未指定特化方向，按页面内容判断取舍，不套大厂皮肤。";
  } else {
    els.styleNote.textContent = `倾向：${style.bias}。只借规则，不复制品牌资产。`;
  }
}

function setStyle(styleId) {
  if (state.generating || state.preflighting) return;
  if (!state.styles.some((style) => style.id === styleId)) return;
  state.style = styleId;
  safeSet(STORAGE.style, styleId);
  updateStyleUI();
  announce(`特化方向：${activeStyle().label}`);
}

function defaultInstructionFor(mode, style) {
  if (!style || style.id === "auto") return mode.default_instruction || "";
  const label = style.label;
  if (mode.id === "redesign") {
    return `按系统指定的「${label}」特化倾向改这个页面：整页的版式、字体、色彩、文案和动效都朝这个方向取舍；保留全部内容、功能与品牌要求，不要编造事实。`;
  }
  if (mode.id === "motion") {
    return `只补动效：按系统里「${label}」的动效倾向改这个页面，不改版式、字体、色彩和文案；保留全部内容与功能。`;
  }
  if (mode.id === "copy") {
    return `只改文案：按系统里「${label}」的文案倾向改写这个页面，保留事实、数字和承诺强度；不改版式、图片和动效。`;
  }
  return `先以「${label}」为特化方向，诊断这个页面整页最主要的倾向差距；按影响排序给出保留项、差距和朝该方向调整的建议，先别改代码。`;
}

function updateControls() {
  const locked = state.generating || state.preflighting;
  els.sendButton.disabled = locked;
  els.stopButton.hidden = !state.generating;
  els.progress.hidden = !state.generating;
  els.code.readOnly = locked;
  els.openFile.disabled = locked;
  els.loadExample.disabled = locked;
  els.undo.disabled = locked || state.undoStack.length === 0;
  els.openSettings.disabled = locked;
  els.connNoteSettings.disabled = locked;
  els.connNoteRetry.disabled = locked;
  els.preflight.disabled = locked;
  els.preflight.setAttribute("aria-busy", state.preflighting ? "true" : "false");
  els.styleSelect.disabled = locked;
  els.composer.setAttribute("aria-busy", state.generating ? "true" : "false");
  for (const button of $$("[data-mode]", els.modeRow)) {
    button.disabled = locked;
  }
  updateModeUI();
  updateStyleUI();
}

function applyModelHtml(html) {
  pushUndo();
  state.html = html;
  state.isExample = false;
  els.code.value = html;
  els.code.scrollTop = 0;
  updateFileMeta();
  updateCodeStats();
  refreshPreview();
  saveDraft();
  updateControls();
}

function loadNewDocument(html, name, isExample) {
  state.undoStack = [];
  state.html = html;
  state.fileName = name || "未命名.html";
  state.isExample = Boolean(isExample);
  els.code.value = state.html;
  els.code.scrollTop = 0;
  resetConversation();
  updateFileMeta();
  updateCodeStats();
  refreshPreview();
  saveDraft();
  updateControls();
}

function autoGrowInstruction() {
  els.instruction.style.height = "auto";
  els.instruction.style.height = `${Math.min(els.instruction.scrollHeight, 180)}px`;
  els.instruction.style.overflowY = els.instruction.scrollHeight > 180 ? "auto" : "hidden";
}

function setPreviewWidth(width) {
  state.previewWidth = width;
  for (const button of $$("[data-width]", els.previewStage.parentElement)) {
    const value = button.dataset.width;
    button.setAttribute("aria-pressed", value === width ? "true" : "false");
  }
  if (width === "full") {
    els.previewMat.style.width = "";
    els.previewMat.style.marginInline = "";
  } else {
    els.previewMat.style.width = `${Number(width)}px`;
    els.previewMat.style.marginInline = "auto";
  }
}

function parseSseFrame(frame) {
  const dataLines = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart());
  if (dataLines.length === 0) return null;
  try {
    return JSON.parse(dataLines.join("\n"));
  } catch {
    return null;
  }
}

function explanationFromPartial(text) {
  const fenceIndex = text.indexOf("```");
  return (fenceIndex >= 0 ? text.slice(0, fenceIndex) : text).trim();
}

function updateLive(live, partial) {
  const head = explanationFromPartial(partial);
  if (head) {
    live.body.textContent = head;
  } else if (partial.includes("```")) {
    live.body.textContent = "正在生成新的 HTML…";
  } else {
    live.body.textContent = "正在写…";
  }
  scrollChat(false);
}

function finishCompletion(event, live, instructionUsed, selectedMode) {
  live.article.remove();
  const note = (event.note || event.reply || "").trim();
  const warnings = Array.isArray(event.warnings) ? event.warnings : [];
  const html = typeof event.html === "string" ? event.html : null;
  const previousLength = state.html.length;
  let changed = false;

  if (event.mode === "audit") {
    appendMessage("assistant", note || "模型没有返回内容。");
  } else if (html && !event.truncated) {
    applyModelHtml(html);
    changed = true;
    const reply = appendMessage("assistant", note || "已更新页面。", { tag: "校样已更新" });
    const check = buildRewriteCheck(event.check);
    if (check) reply.body.append(check);
    if (previousLength > 1500 && html.length < previousLength * 0.55) {
      appendNotice("新 HTML 比原稿短了不少，可能少了内容。检查一下；需要的话点「回退一版」。");
    }
  } else {
    appendMessage("assistant", note || "这轮没有拿到可用的 HTML。");
  }

  for (const warning of warnings) appendNotice(warning);
  if (event.truncated) {
    appendNotice("这次输出被截断了，原稿没有替换。可以调大「最大输出 token」，或换一个更小的页面再试。");
  }
  if (event.mode !== "audit" && !changed && !els.instruction.value.trim()) {
    els.instruction.value = instructionUsed;
    autoGrowInstruction();
    appendNotice("这轮意见已放回输入框，可以改了再发。");
  }

  state.history.push({ role: "user", content: instructionUsed });
  state.history.push({ role: "assistant", content: note || "" });
  if (state.history.length > 24) state.history = state.history.slice(-24);

  announce(changed ? "已更新校样" : "这一轮已完成");
  if (state.connection !== "ok") void checkConnection();
  return selectedMode;
}

async function send() {
  if (state.generating || state.preflighting) return;
  const mode = activeMode();
  const style = activeStyle();
  let instruction = els.instruction.value.trim();
  if (!instruction) instruction = defaultInstructionFor(mode, style);
  if (!state.html.trim()) {
    toast("原稿是空的。先打开一个 HTML，或点「示例」。", true);
    return;
  }
  if (state.html.length > state.defaults.max_html_chars) {
    toast(`原稿有 ${state.html.length.toLocaleString("zh-CN")} 字符，超过单页上限 ${state.defaults.max_html_chars.toLocaleString("zh-CN")}。先缩小页面再试。`, true);
    return;
  }

  const requestHistory = state.history
    .slice(-8)
    .map(({ role, content }) => ({ role, content }));

  state.generating = true;
  state.controller = new AbortController();
  state.userTurns += 1;
  els.turnCount.textContent = `${state.userTurns} 轮`;
  els.instruction.value = "";
  autoGrowInstruction();
  updateControls();

  appendMessage("user", instruction, {
    tag: style.id === "auto" ? "" : `特化方向 · ${style.label}`,
  });
  const live = appendMessage("live", "正在连接模型…");
  announce("正在生成");

  let completed = false;
  try {
    const response = await fetch("/api/rewrite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        html: state.html,
        instruction,
        mode: state.mode,
        style: style.id,
        history: requestHistory,
        config: providerPayload(),
      }),
      signal: state.controller.signal,
    });

    if (!response.ok || !response.body) {
      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      throw new Error(errorMessage(data, `请求失败（HTTP ${response.status}）`));
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let partial = "";

    const handleEvent = (event) => {
      if (!event || completed) return;
      if (event.type === "delta") {
        partial += event.text || "";
        updateLive(live, partial);
      } else if (event.type === "error") {
        throw new Error(event.message || "模型服务出错。");
      } else if (event.type === "complete") {
        completed = true;
        finishCompletion(event, live, instruction, mode);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleEvent(parseSseFrame(frame));
        boundary = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleEvent(parseSseFrame(buffer));
    if (!completed) throw new Error("连接提前结束，没有收到完整结果。");
  } catch (error) {
    if (error && error.name === "AbortError") {
      live.article.remove();
      if (!els.instruction.value.trim()) {
        els.instruction.value = instruction;
        autoGrowInstruction();
      }
      appendNotice("已停止这一轮，原稿没有变化。意见放回了输入框，可以改了再发。");
      announce("已停止");
    } else {
      live.article.remove();
      const message = error && error.message ? error.message : "请求失败";
      appendMessage("error", message);
      if (!els.instruction.value.trim()) {
        els.instruction.value = instruction;
        autoGrowInstruction();
      }
      appendNotice("这轮意见还在输入框里，可以改了再发。");
      toast(message, true);
      announce("出错了");
    }
  } finally {
    if (live.article.isConnected) live.article.remove();
    state.generating = false;
    state.controller = null;
    updateControls();
    els.instruction.focus();
  }
}

function openSettings() {
  const provider = state.provider;
  els.settingBaseUrl.value = provider.base_url || "";
  els.settingModel.value = provider.model || "";
  els.settingApiKey.value = provider.api_key || "";
  els.settingMaxTokens.value = String(provider.max_tokens);
  els.settingTemperature.value = String(provider.temperature);
  els.settingTemperatureOut.value = String(provider.temperature);
  els.settingTopP.value = String(provider.top_p);
  els.modelsStatus.textContent = provider.has_server_key ? "服务端已配置 API key" : "";
  els.modelsStatus.className = "dialog__status";
  els.settingsError.hidden = true;
  els.settingsError.textContent = "";
  els.settingsDialog.showModal();
}

function setSettingsError(message) {
  els.settingsError.textContent = message || "";
  els.settingsError.hidden = !message;
}

function readProviderForm() {
  const baseUrl = els.settingBaseUrl.value.trim() || state.defaults.base_url;
  const model = els.settingModel.value.trim() || state.defaults.model;
  const apiKey = els.settingApiKey.value.trim();
  const maxTokens = Number.parseInt(els.settingMaxTokens.value, 10);
  const temperature = Number.parseFloat(els.settingTemperature.value);
  const topP = Number.parseFloat(els.settingTopP.value);

  if (!baseUrl) throw new Error("Base URL 不能为空。");
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error("Base URL 格式不对，需要以 http:// 或 https:// 开头。");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Base URL 需要是 http:// 或 https:// 地址。");
  }
  if (!model) throw new Error("模型名不能为空。");
  if (!Number.isFinite(maxTokens) || maxTokens < 256 || maxTokens > 32768) {
    throw new Error("最大输出 token 需要在 256–32768 之间。");
  }
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new Error("温度需要在 0–2 之间。");
  }
  if (!Number.isFinite(topP) || topP < 0 || topP > 1) {
    throw new Error("Top P 需要在 0–1 之间。");
  }
  return { base_url: baseUrl, model, api_key: apiKey, max_tokens: maxTokens, temperature, top_p: topP };
}

function saveFormSettings() {
  let values;
  try {
    values = readProviderForm();
  } catch (error) {
    setSettingsError(error.message);
    return;
  }
  state.provider = {
    ...state.provider,
    base_url: values.base_url,
    model: values.model,
    api_key: values.api_key,
    max_tokens: values.max_tokens,
    temperature: values.temperature,
    top_p: values.top_p,
  };
  saveSettings();
  els.settingsDialog.close();
  toast("模型设置已保存。");
  void checkConnection();
}

async function fetchModels() {
  let values;
  try {
    values = readProviderForm();
  } catch (error) {
    setSettingsError(error.message);
    return;
  }
  setSettingsError("");
  els.modelsStatus.textContent = "正在拉取模型…";
  els.modelsStatus.className = "dialog__status";

  const payload = {
    base_url: values.base_url,
    model: values.model,
    max_tokens: values.max_tokens,
    temperature: values.temperature,
    top_p: values.top_p,
  };
  if (values.api_key) payload.api_key = values.api_key;

  try {
    const data = await jsonRequest("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!data.ok) {
      els.modelsStatus.textContent = data.error || "没有连上模型服务。";
      els.modelsStatus.className = "dialog__status is-error";
      return;
    }
    const models = Array.isArray(data.models) ? data.models : [];
    els.modelList.replaceChildren();
    for (const id of models) {
      const option = document.createElement("option");
      option.value = id;
      els.modelList.append(option);
    }
    const current = els.settingModel.value.trim();
    if (models.length > 0 && (!current || !models.includes(current))) {
      els.settingModel.value = models[0];
      els.modelsStatus.textContent = `已连接，共 ${models.length} 个模型。已把模型填为 ${models[0]}。`;
    } else {
      els.modelsStatus.textContent = models.length
        ? `已连接，共 ${models.length} 个模型。`
        : (data.warning || "已连接，但端点没有列出模型。手动填也可以。");
    }
    els.modelsStatus.className = models.length
      ? "dialog__status is-ok"
      : "dialog__status is-error";
  } catch (error) {
    els.modelsStatus.textContent = error.message || "拉取模型失败。";
    els.modelsStatus.className = "dialog__status is-error";
  }
}

async function loadExampleDocument() {
  if (state.generating || state.preflighting) return;
  if (state.html.trim() && !window.confirm("载入示例会替换当前原稿并开始新对话。继续？")) return;
  let html = state.exampleHtml;
  let name = state.exampleName;
  if (!html) {
    try {
      const data = await jsonRequest("/api/example");
      html = data.html;
      name = data.name || name;
      state.exampleHtml = html;
      state.exampleName = name;
    } catch (error) {
      toast(`读取示例失败：${error.message}`, true);
      return;
    }
  }
  loadNewDocument(html, name, true);
  toast("已载入示例页面。");
}

async function handleFilePick() {
  const file = els.fileInput.files && els.fileInput.files[0];
  if (!file) return;
  if (file.size > 2_000_000) {
    toast("文件超过 2 MB。这是一个单页 HTML 工作台，请先拆小。", true);
    els.fileInput.value = "";
    return;
  }
  let html;
  try {
    html = await file.text();
  } catch (error) {
    toast(`读取文件失败：${error.message}`, true);
    els.fileInput.value = "";
    return;
  }
  if (state.html.trim() && !window.confirm("打开新文件会替换当前原稿并开始新对话。继续？")) {
    els.fileInput.value = "";
    return;
  }
  loadNewDocument(html, file.name, false);
  els.fileInput.value = "";
  toast(`已载入 ${file.name}。`);
}

function undoLastModelChange() {
  if (state.generating || state.preflighting) return;
  const previous = state.undoStack.pop();
  if (!previous) {
    toast("还没有可回退的版本。");
    return;
  }
  state.html = previous;
  state.isExample = false;
  els.code.value = previous;
  updateFileMeta();
  updateCodeStats();
  refreshPreview();
  saveDraft();
  appendNotice("已回退到上一版。");
  updateControls();
  announce("已回退到上一版");
}

function downloadHtml() {
  const blob = new Blob([state.html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = state.fileName || "index.html";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce("开始下载");
}

function bindEvents() {
  els.skipLink.addEventListener("click", (event) => {
    event.preventDefault();
    els.instruction.focus();
  });
  els.preflight.addEventListener("click", () => {
    void runPreflight();
  });
  els.chatLog.addEventListener("click", (event) => {
    const button = event.target.closest(".line-ref");
    if (button) jumpToSourceLine(Number(button.dataset.line));
  });

  els.modeRow.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (button) setMode(button.dataset.mode);
  });
  els.styleSelect.addEventListener("change", () => setStyle(els.styleSelect.value));

  els.instruction.addEventListener("input", autoGrowInstruction);
  els.instruction.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!state.generating && !state.preflighting) els.composer.requestSubmit();
    }
  });

  els.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    void send();
  });

  els.stopButton.addEventListener("click", () => {
    state.controller?.abort();
  });

  els.openSettings.addEventListener("click", openSettings);
  els.connNoteSettings.addEventListener("click", openSettings);
  els.connNoteRetry.addEventListener("click", () => {
    void checkConnection();
  });
  els.closeSettings.addEventListener("click", () => els.settingsDialog.close());
  els.cancelSettings.addEventListener("click", () => els.settingsDialog.close());
  els.settingsDialog.addEventListener("click", (event) => {
    if (event.target === els.settingsDialog) els.settingsDialog.close();
  });
  els.settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveFormSettings();
  });
  els.fetchModels.addEventListener("click", () => {
    void fetchModels();
  });
  els.settingTemperature.addEventListener("input", () => {
    els.settingTemperatureOut.value = els.settingTemperature.value;
  });

  els.code.addEventListener("input", () => {
    state.html = els.code.value;
    state.isExample = false;
    updateFileMeta();
    updateCodeStats();
    saveDraftDebounced();
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(refreshPreview, 380);
  });

  els.code.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      downloadHtml();
    }
  });

  els.openFile.addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", () => {
    void handleFilePick();
  });
  els.loadExample.addEventListener("click", () => {
    void loadExampleDocument();
  });
  els.undo.addEventListener("click", undoLastModelChange);
  els.download.addEventListener("click", downloadHtml);

  els.reloadPreview.addEventListener("click", () => {
    refreshPreview();
    announce("已刷新校样");
  });

  for (const button of $$("[data-width]")) {
    button.addEventListener("click", () => setPreviewWidth(button.dataset.width));
  }
}

async function init() {
  bindEvents();

  let configLoaded = false;
  try {
    const config = await jsonRequest("/api/config");
    configLoaded = true;
    state.defaults = {
      base_url: config.base_url || state.defaults.base_url,
      model: config.model || state.defaults.model,
      max_tokens: Number.isFinite(config.max_tokens) ? config.max_tokens : 6144,
      temperature: Number.isFinite(config.temperature) ? config.temperature : 0.4,
      top_p: Number.isFinite(config.top_p) ? config.top_p : 0.9,
      max_html_chars: Number.isFinite(config.max_html_chars) ? config.max_html_chars : 24000,
    };
    state.provider = {
      ...state.provider,
      base_url: state.defaults.base_url,
      model: state.defaults.model,
      max_tokens: state.defaults.max_tokens,
      temperature: state.defaults.temperature,
      top_p: state.defaults.top_p,
      has_server_key: Boolean(config.has_server_api_key),
    };
    state.modes = Array.isArray(config.modes) && config.modes.length ? config.modes : FALLBACK_MODES;
    state.styles = Array.isArray(config.styles) && config.styles.length
      ? config.styles
      : FALLBACK_STYLES;
    if (config.skill && config.skill.found === false) {
      toast("找不到 prompts/html-skill.md；页面改稿暂时不能生成。检查文件或用 HUMANIZER_HTML_SKILL_MD 指定。", true);
    }
  } catch (error) {
    state.modes = FALLBACK_MODES;
    state.styles = FALLBACK_STYLES;
    toast(`读取工作台配置失败：${error.message}`, true);
  }

  if (!configLoaded) {
    state.modes = FALLBACK_MODES;
    state.styles = FALLBACK_STYLES;
  }

  loadSettings();
  const savedStyle = safeGet(STORAGE.style);
  if (savedStyle && state.styles.some((style) => style.id === savedStyle)) {
    state.style = savedStyle;
  }
  state.mode = state.modes[0]?.id || "redesign";
  renderModes();
  renderStyles();
  updateModeUI();

  try {
    const example = await jsonRequest("/api/example");
    state.exampleHtml = example.html || "";
    state.exampleName = example.name || state.exampleName;
  } catch {
    // The workspace is still usable with a file the user opens.
  }

  const savedHtml = safeGet(STORAGE.html);
  const savedName = safeGet(STORAGE.name);
  if (savedHtml && savedHtml.trim()) {
    state.html = savedHtml;
    state.fileName = savedName || "未命名.html";
    state.isExample = safeGet(STORAGE.example) === "1";
  } else if (state.exampleHtml) {
    state.html = state.exampleHtml;
    state.fileName = state.exampleName;
    state.isExample = true;
  } else {
    state.html = "";
    state.fileName = "未命名.html";
    state.isExample = false;
  }

  els.code.value = state.html;
  updateFileMeta();
  updateCodeStats();
  refreshPreview();
  saveDraft();
  updateControls();
  autoGrowInstruction();
  void checkConnection();
}

// The copy desk (static/text-mode.js) shares the provider settings, status
// toast and JSON helper instead of maintaining a second connection config.
window.__humanizerStudio = {
  state,
  providerPayload,
  jsonRequest,
  toast,
  announce,
  openSettings,
};

void init();
