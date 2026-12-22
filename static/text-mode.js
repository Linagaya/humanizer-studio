/* 人味改稿台 — copy desk.
   The page/HTML pane is driven by app.js. This module adds the text side on
   the same provider settings, SSE endpoint and masthead connection state. */
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const studio = window.__humanizerStudio || {};
  const jsonRequest = studio.jsonRequest || (async (url, options = {}) => {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || data.error || `请求失败（HTTP ${response.status}）`);
    return data;
  });
  const providerPayload = studio.providerPayload || (() => ({}));
  const toast = studio.toast || ((message) => window.alert(message));
  const announce = studio.announce || (() => {});

  const FALLBACK_STYLES = [
    { id: "auto", label: "按内容判断", tagline: "先保留事实，再决定语气", bias: "从原文的读者和用途出发，不预设一种腔调。" },
    { id: "plain", label: "自然口语", tagline: "像人在消息里把一件事讲明白", bias: "句子短一些，动词具体一些，少用铺陈。" },
    { id: "editorial", label: "克制书面", tagline: "像编辑改过的说明稿，留信息，不留空话", bias: "少修饰，重事实和节奏。" },
    { id: "note", label: "学习笔记", tagline: "先讲懂，再留一两个能被追问的点", bias: "因果清楚，例子具体。" },
    { id: "product", label: "产品文案", tagline: "从使用场景说到做了什么，不吹承诺", bias: "具体名词，动词开头，少形容词。" },
  ];
  const FALLBACK_INTENSITIES = [
    { id: "light", label: "轻改", tagline: "只去掉最响的套话" },
    { id: "standard", label: "标准", tagline: "可以重排段内句子，事实一条不少" },
    { id: "deep", label: "重排", tagline: "可以换开头、换顺序、换收束" },
  ];

  const STORAGE = {
    text: "humanizer:text",
    style: "humanizer:text-style",
    intensity: "humanizer:text-intensity",
    desk: "humanizer:desk",
  };

  const els = {
    workbench: $(".workbench"),
    deskTabs: $$(".desk-tab"),
    skipLink: $(".skip-link"),
    input: $("#text-input"),
    count: $("#text-count"),
    saveState: $("#text-save-state"),
    style: $("#text-style"),
    styleNote: $("#text-style-note"),
    intensity: $("#text-intensity"),
    example: $("#text-example"),
    scan: $("#text-scan"),
    scanResult: $("#text-scan-result"),
    scanBody: $("#text-scan-body"),
    scanTitle: $("#text-scan-title"),
    scanClose: $("#text-scan-close"),
    result: $("#text-result"),
    resultMeta: $("#text-result-meta"),
    delta: $("#text-delta"),
    instruction: $("#text-instruction"),
    compose: $("#text-compose"),
    rewrite: $("#text-rewrite"),
    stop: $("#text-stop"),
    copy: $("#text-copy"),
    download: $("#text-download"),
  };
  if (!els.input || !els.rewrite || !els.result) return;

  const state = {
    styles: FALLBACK_STYLES,
    intensities: FALLBACK_INTENSITIES,
    style: "auto",
    intensity: "standard",
    busy: false,
    controller: null,
    result: "",
    scanAfter: null,
    sentText: "",
    saveTimer: 0,
    saveStateTimer: 0,
  };
  let scanFrame = 0;

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }
  function safeSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch { return false; }
  }
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[ch]));
  }
  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  function counts(text) {
    const chars = text.length;
    const paragraphs = text.trim() ? text.trim().split(/\n\s*\n/).filter((block) => block.trim()).length : 0;
    return { chars, paragraphs };
  }
  function charLabel(text) {
    const { chars, paragraphs } = counts(text);
    return `${chars.toLocaleString("zh-CN")} 字符 · ${paragraphs} 段`;
  }
  function setStatus(text, isWarning = false) {
    els.delta.textContent = text || "";
    els.delta.classList.toggle("is-warning", Boolean(isWarning));
  }
  function setMeta(text) {
    els.resultMeta.textContent = text;
  }
  function showSaveState(text) {
    els.saveState.textContent = text;
    window.clearTimeout(state.saveStateTimer);
    if (text !== "草稿自动保存") {
      state.saveStateTimer = window.setTimeout(() => {
        els.saveState.textContent = "草稿自动保存";
      }, 1700);
    }
  }

  function applyDesk(desk, persist = true) {
    const next = desk === "html" ? "html" : "text";
    document.documentElement.dataset.desk = next;
    for (const tab of els.deskTabs) {
      tab.setAttribute("aria-pressed", String(tab.dataset.desk === next));
    }
    if (els.skipLink) {
      els.skipLink.href = next === "text" ? "#text-instruction" : "#instruction";
      els.skipLink.textContent = next === "text" ? "跳到文字改稿意见" : "跳到页面改稿意见";
    }
    if (persist) safeSet(STORAGE.desk, next);
    if (els.workbench) els.workbench.scrollTop = 0;
    announce(next === "text" ? "已切换到文字改稿" : "已切换到页面改稿");
  }

  function currentStyle() {
    return state.styles.find((item) => item.id === state.style) || state.styles[0];
  }
  function renderStyleNote() {
    const style = currentStyle();
    els.styleNote.textContent = style
      ? `${style.tagline || style.label}${style.bias ? ` ${style.bias}` : ""}`
      : "";
  }
  function renderStyles() {
    els.style.replaceChildren();
    for (const style of state.styles) {
      const option = document.createElement("option");
      option.value = style.id;
      option.textContent = style.label;
      els.style.append(option);
    }
    if (!state.styles.some((item) => item.id === state.style)) state.style = state.styles[0]?.id || "auto";
    els.style.value = state.style;
    renderStyleNote();
  }
  function renderIntensity() {
    els.intensity.replaceChildren();
    for (const item of state.intensities) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "intensity-chip";
      button.dataset.intensity = item.id;
      button.setAttribute("aria-pressed", String(item.id === state.intensity));
      button.textContent = item.label;
      button.addEventListener("click", () => {
        state.intensity = item.id;
        safeSet(STORAGE.intensity, item.id);
        renderIntensity();
        announce(`${item.label}幅度：${item.tagline || ""}`);
      });
      els.intensity.append(button);
    }
  }

  function updateCount() {
    els.count.textContent = charLabel(els.input.value);
  }
  function saveDraft() {
    const ok = safeSet(STORAGE.text, els.input.value);
    showSaveState(ok ? "草稿已保存" : "本地保存失败");
  }
  function saveDraftDebounced() {
    window.clearTimeout(state.saveTimer);
    state.saveTimer = window.setTimeout(saveDraft, 260);
  }

  function clearResult(message = "") {
    els.result.replaceChildren();
    const p = document.createElement("p");
    p.className = "proof-empty";
    p.textContent = message || "改稿后的文字会出现在这里。红线标出的，是本地规则仍觉得可以再看一眼的词。";
    els.result.append(p);
    els.result.setAttribute("aria-busy", "false");
    els.copy.disabled = true;
    els.download.disabled = true;
    state.result = "";
    state.scanAfter = null;
    setMeta("等待原稿");
    setStatus("");
  }

  function highlighted(text, scan) {
    const fragment = document.createDocumentFragment();
    const terms = Array.from(new Set(
      (scan?.findings || []).flatMap((item) => (item.examples || []).map((example) => example.text || ""))
    )).filter((term) => term.length >= 2).sort((a, b) => b.length - a.length);
    if (!terms.length) {
      fragment.append(text);
      return fragment;
    }
    const regex = new RegExp(terms.map(escapeRegExp).join("|"), "g");
    let last = 0;
    let match;
    while ((match = regex.exec(text))) {
      if (!match[0]) { regex.lastIndex += 1; continue; }
      fragment.append(text.slice(last, match.index));
      const mark = document.createElement("mark");
      mark.className = "proof-flag";
      mark.textContent = match[0];
      if (!mark.getAttribute("title")) mark.setAttribute("title", "本地规则仍标出的词");
      fragment.append(mark);
      last = match.index + match[0].length;
    }
    fragment.append(text.slice(last));
    return fragment;
  }

  function showResult(text, scan) {
    if (!text) {
      clearResult();
      return;
    }
    els.result.replaceChildren(highlighted(text, scan));
    els.result.setAttribute("aria-busy", "false");
    els.copy.disabled = false;
    els.download.disabled = false;
    state.result = text;
    state.scanAfter = scan || null;
  }

  function restorePrevious(previous) {
    if (previous && previous.text) {
      showResult(previous.text, previous.scan);
      setMeta(previous.meta || "已保留上一版");
      setStatus(previous.delta || "", previous.warning || false);
    } else {
      clearResult();
    }
  }

  function renderScan(report) {
    if (!report) return;
    const findings = Array.isArray(report.findings) ? report.findings : [];
    const ledger = [
      [Number(report.chars || 0).toLocaleString("zh-CN"), "非空白字符"],
      [Number(report.paragraphs || 0), "段落"],
      [Number(report.average_sentence_chars || 0), "平均句长"],
      [Number(report.long_sentences || 0), "超过 70 字的句子"],
    ].map(([value, label]) => `<div><strong>${escapeHTML(value)}</strong><span>${escapeHTML(label)}</span></div>`).join("");
    let rows = "";
    if (findings.length) {
      rows = findings.map((item) => {
        const examples = (item.examples || []).map((example) => (
          `<span class="scan-example">${escapeHTML(example.text)}</span>`
        )).join("");
        return `<article class="scan-finding">
          <div class="scan-finding__head"><strong>${escapeHTML(item.label)}</strong><span class="scan-finding__count">× ${Number(item.count || 0)}</span></div>
          <p>${examples || "命中一次"}</p>
          <p>${escapeHTML(item.advice || "")}</p>
        </article>`;
      }).join("");
    } else {
      rows = `<p class="scan-clean"><strong>这一遍没撞上规则。</strong><br>这只是一个好迹象，不是“作者证明”。再看一眼：每句是不是一样长，有没有一句只摆形容词、没讲事情。</p>`;
    }
    const notes = (report.notes || []).map((note) => `<p>${escapeHTML(note)}</p>`).join("");
    els.scanBody.innerHTML = `<div class="scan-ledger">${ledger}</div><div class="scan-findings">${rows}</div>${notes ? `<div class="scan-disclaimer">${notes}</div>` : ""}`;
    els.scanTitle.textContent = findings.length
      ? `AI 味从哪来 · ${findings.length} 类 ${Number(report.total_hits || 0)} 处`
      : "AI 味从哪来 · 暂未命中规则";
    els.scanResult.hidden = false;
  }

  async function runScan() {
    const text = els.input.value.trim();
    if (!text) {
      toast("先贴一段原稿，再点「先做体检」。", true);
      els.input.focus();
      return;
    }
    els.scan.disabled = true;
    try {
      const report = await jsonRequest("/api/text/preflight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      renderScan(report);
      announce(`本地体检找到 ${report.findings?.length || 0} 类线索。`);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (els.scanResult.scrollIntoView) els.scanResult.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    } catch (error) {
      toast(`本地体检失败：${error.message}`, true);
    } finally {
      els.scan.disabled = false;
    }
  }

  async function loadExample() {
    els.example.disabled = true;
    try {
      const example = await jsonRequest("/api/text/example");
      els.input.value = example.text || "";
      updateCount();
      saveDraft();
      clearResult("已载入示例原稿。点「先做体检」看本地线索，或直接「去 AI 味重写」。");
      els.scanResult.hidden = true;
      // The example is meant to show the local, no-model check immediately.
      scanFrame = window.setTimeout(() => { void runScan(); }, 0);
      toast("已载入一段 AI 味示例。");
    } catch (error) {
      toast(`示例没有载入：${error.message}`, true);
    } finally {
      els.example.disabled = false;
    }
  }

  function parseSseFrame(frame, onEvent) {
    const data = frame.split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data) return;
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      // Ignore keepalives or incomplete frames; the next frame may be whole.
      return;
    }
    onEvent(event);
  }

  function setBusy(busy) {
    state.busy = busy;
    els.rewrite.disabled = busy;
    els.stop.hidden = !busy;
    els.input.readOnly = busy;
    els.style.disabled = busy;
    els.example.disabled = busy;
    els.scan.disabled = busy;
    for (const button of $$(".intensity-chip", els.intensity)) button.disabled = busy;
    els.result.setAttribute("aria-busy", String(busy));
  }

  async function rewrite() {
    if (state.busy) return;
    const text = els.input.value.trim();
    if (!text) {
      toast("原稿是空的：先贴一段要改的文字。", true);
      els.input.focus();
      return;
    }
    const previous = {
      text: state.result,
      scan: state.scanAfter,
      meta: els.resultMeta.textContent,
      delta: els.delta.textContent,
      warning: els.delta.classList.contains("is-warning"),
    };
    const sentText = text;
    const controller = new AbortController();
    state.controller = controller;
    state.sentText = sentText;
    setBusy(true);
    clearResult("模型正在改稿。你可以按「停止」保住原来的校样。");
    setMeta("SGLang 正在改稿…");
    setStatus(`正在读原稿 · ${charLabel(text)}`);
    els.result.classList.add("is-streaming");
    els.result.setAttribute("aria-live", "off");
    let raw = "";
    let completed = null;
    try {
      const response = await fetch("/api/text/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({
          text,
          instruction: els.instruction.value.trim(),
          style: state.style,
          intensity: state.intensity,
          history: [],
          config: providerPayload(),
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || data.error || `改稿请求失败（HTTP ${response.status}）`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        buffer = buffer.replace(/\r\n/g, "\n");
        let cut;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const frame = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          parseSseFrame(frame, (event) => {
            if (event.type === "delta" && event.text) {
              raw += event.text;
              els.result.replaceChildren(document.createTextNode(raw));
              els.result.setAttribute("aria-busy", "true");
              els.result.scrollTop = els.result.scrollHeight;
              setStatus(`正在改稿… ${raw.length.toLocaleString("zh-CN")} 字符`);
            } else if (event.type === "error") {
              throw new Error(event.message || "模型服务报错。");
            } else if (event.type === "complete") {
              completed = event;
            }
          });
        }
        if (done) break;
      }
      if (!completed) throw new Error("模型连接提前结束，没有收到完整结果。");
      if (completed.truncated) {
        throw new Error("输出达到 max_tokens，可能被截断；这一版没有替换。请调大最大输出 token，或把原稿拆短。");
      }
      if (!completed.text) throw new Error("模型没有返回可用的文字。");

      showResult(completed.text, completed.scan_after);
      els.result.classList.remove("is-streaming");
      const before = completed.scan_before?.total_hits;
      const after = completed.scan_after?.total_hits;
      const warnings = Array.isArray(completed.warnings) ? completed.warnings : [];
      const pieces = [];
      if (before !== undefined && after !== undefined) pieces.push(`规则线索 ${before} → ${after}`);
      pieces.push(`${completed.style_label || ""} · ${completed.intensity_label || ""}`.trim());
      pieces.push(`${Number(completed.elapsed_s || 0).toFixed(1)} s`);
      setMeta(`${completed.text.length.toLocaleString("zh-CN")} 字符 · ${pieces.filter(Boolean).join(" · ")}`);
      setStatus(warnings.length ? warnings.join(" ") : "改稿完成", warnings.length > 0);
      if (els.input.value.trim() !== sentText) {
        setStatus("原稿在生成时被改过；这一版对应的是发送时的文字。", true);
      }
      announce(`改稿完成，共 ${completed.text.length} 字符。${warnings.length ? "有一条提醒，请查看。" : ""}`);
      toast("校样已更新。");
    } catch (error) {
      if (error.name === "AbortError") {
        restorePrevious(previous);
        setStatus("已停止，保留上一版校样。", true);
        announce("已停止改稿。");
      } else {
        restorePrevious(previous);
        setStatus(error.message || "改稿失败，请再试一次。", true);
        toast(error.message || "改稿失败，请再试一次。", true);
        announce(`改稿失败：${error.message || "未知错误"}`);
      }
    } finally {
      setBusy(false);
      els.result.classList.remove("is-streaming");
      els.result.setAttribute("aria-live", "polite");
      state.controller = null;
    }
  }

  async function copyResult() {
    if (!state.result) return;
    try {
      await navigator.clipboard.writeText(state.result);
      toast("校样已复制。");
    } catch {
      toast("浏览器没有允许复制，请手动选择。", true);
    }
  }

  function downloadResult() {
    if (!state.result) return;
    const blob = new Blob([state.result], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const timestamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    anchor.href = url;
    anchor.download = `校样-${timestamp}.txt`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    toast("已下载校样。");
  }

  async function loadConfig() {
    try {
      const config = await jsonRequest("/api/config");
      if (Array.isArray(config.text_styles) && config.text_styles.length) state.styles = config.text_styles;
      if (Array.isArray(config.text_intensities) && config.text_intensities.length) state.intensities = config.text_intensities;
    } catch {
      // The fallback labels keep the text desk usable while the server starts.
    }
    renderStyles();
    renderIntensity();
  }

  function bind() {
    for (const tab of els.deskTabs) {
      tab.addEventListener("click", () => applyDesk(tab.dataset.desk));
    }
    els.style.addEventListener("change", () => {
      state.style = els.style.value;
      safeSet(STORAGE.style, state.style);
      renderStyleNote();
    });
    els.input.addEventListener("input", () => {
      updateCount();
      saveDraftDebounced();
      els.scanResult.hidden = true;
      if (state.busy) setStatus("正在改稿；完成后会核对原稿是否在生成时被改过。");
    });
    els.input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
        event.preventDefault();
        els.compose.requestSubmit();
      }
    });
    els.instruction.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        els.compose.requestSubmit();
      }
    });
    els.compose.addEventListener("submit", (event) => {
      event.preventDefault();
      void rewrite();
    });
    els.stop.addEventListener("click", () => {
      if (state.controller) state.controller.abort();
    });
    els.example.addEventListener("click", () => { void loadExample(); });
    els.scan.addEventListener("click", () => { void runScan(); });
    els.scanClose.addEventListener("click", () => {
      els.scanResult.hidden = true;
      els.scan.focus();
    });
    els.copy.addEventListener("click", () => { void copyResult(); });
    els.download.addEventListener("click", downloadResult);
    document.addEventListener("keydown", (event) => {
      if (document.documentElement.dataset.desk === "text"
          && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        event.stopImmediatePropagation();
        downloadResult();
      }
    }, true);
  }

  async function init() {
    const savedDesk = safeGet(STORAGE.desk);
    applyDesk(savedDesk === "html" ? "html" : "text", false);
    bind();

    const savedText = safeGet(STORAGE.text);
    const savedStyle = safeGet(STORAGE.style);
    const savedIntensity = safeGet(STORAGE.intensity);
    if (savedText !== null) els.input.value = savedText;
    if (savedStyle) state.style = savedStyle;
    if (savedIntensity) state.intensity = savedIntensity;
    updateCount();
    renderStyles();
    renderIntensity();

    await loadConfig();

    if (!els.input.value.trim()) {
      await loadExample();
    }
  }

  void init();
})();
