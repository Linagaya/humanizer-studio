(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const samples = {
    study: {
      before: `在当今这个快速变化的时代，学习效率已经成为每个人都无法忽视的重要课题。对于正在备考的学生而言，如何更好地管理时间、提升专注力，是值得深入思考的问题。

首先，我们需要明确目标，制定清晰而切实可行的学习计划；其次，要善用各种工具和方法，提升学习效率；最后，更要注重复盘与总结，形成完整的闭环。

综上所述，只有把目标、计划、行动与复盘有机结合起来，我们才能真正实现持续成长，释放无限可能。让我们一起，用更加高效的方式，拥抱充满希望的未来！`,
      after: `备考时最费时间的，常常不是题目，而是坐下来之后不知道先做什么。

先把这周要弄懂的三件事写下来，再给它们各找一个能动手的时刻：哪一天做哪套题，什么时候回看错题，哪一段留给最费脑子的内容。工具够用就行，别把计划花在换工具上。

每晚留十分钟，记下一句“今天卡在哪里”。第二天先处理那一句，再往下走。计划不用一直很漂亮，能接着用才有用。`,
      flags: ["在当今这个快速变化的时代", "首先，", "其次，", "最后，", "闭环", "释放无限可能", "让我们一起，"],
    },
    product: {
      before: `我们非常激动地宣布，全新升级的 Nimbus 3.0 现已震撼发布！本次升级全面赋能团队协作，以更智能、更高效、更流畅的体验，助力每一支团队释放无限可能，开启高效工作的新篇章。`,
      after: `Nimbus 3.0 今天上线。周报可以按模板自动汇总，文档改动会留版本记录，任务逾期会在第二天早会前列出来。`,
      flags: ["非常激动地宣布", "全新升级", "震撼发布", "全面赋能", "更智能", "更高效", "更流畅", "释放无限可能", "开启高效工作的新篇章"],
    },
    event: {
      before: `在这个金秋送爽的美好时节，为进一步丰富同学们的校园文化生活，学生会将于本周五举办一场别开生面的读书分享活动，诚邀每一位热爱阅读的你踊跃参与，共赴一场思想的盛宴！`,
      after: `这周五下午四点，北门旧礼堂，读书会做一次三十分钟的分享。带一本读到一半的书来就行，座位先到先得。`,
      flags: ["在这个金秋送爽的美好时节", "为进一步", "别开生面的", "诚邀每一位热爱阅读的你", "共赴一场思想的盛宴"],
    },
  };

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function renderBefore(container, text, flags) {
    const fragment = document.createDocumentFragment();
    const terms = Array.from(new Set(flags || [])).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!terms.length) {
      fragment.append(document.createTextNode(text));
      container.replaceChildren(fragment);
      return;
    }
    const regex = new RegExp(terms.map(escapeRegExp).join("|"), "g");
    let last = 0;
    let match;
    while ((match = regex.exec(text))) {
      if (!match[0]) { regex.lastIndex += 1; continue; }
      fragment.append(document.createTextNode(text.slice(last, match.index)));
      const mark = document.createElement("mark");
      mark.className = "ai-mark";
      mark.textContent = match[0];
      fragment.append(mark);
      last = match.index + match[0].length;
    }
    fragment.append(document.createTextNode(text.slice(last)));
    container.replaceChildren(fragment);
  }

  const beforeEl = $("#sample-before");
  const afterEl = $("#sample-after");
  const tabs = $$(".sample-tab");
  if (beforeEl && afterEl && tabs.length) {
    const selectSample = (id) => {
      const sample = samples[id] || samples.study;
      renderBefore(beforeEl, sample.before, sample.flags);
      afterEl.textContent = sample.after;
      for (const tab of tabs) {
        tab.setAttribute("aria-pressed", String(tab.dataset.sample === id));
      }
    };
    for (const tab of tabs) {
      tab.addEventListener("click", () => selectSample(tab.dataset.sample));
    }
    selectSample("study");
  }

  const frame = $("#page-frame");
  const frameState = $("#frame-state");
  const openPage = $("#open-page");
  const pageButtons = $$("[data-page-view]");
  if (frame && frameState && openPage && pageButtons.length) {
    const targets = {
      before: "./examples/nimbus-before.html",
      after: "./examples/nimbus-after.html",
    };
    const setPageView = (view) => {
      const next = view === "before" ? "before" : "after";
      frame.src = targets[next];
      frame.title = next === "before" ? "Nimbus AI 味样稿" : "Nimbus 改版校样";
      frameState.textContent = next;
      openPage.href = targets[next];
      for (const button of pageButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.pageView === next));
      }
    };
    for (const button of pageButtons) {
      button.addEventListener("click", () => setPageView(button.dataset.pageView));
    }
  }

  const copyButton = $("#copy-run");
  if (copyButton) {
    copyButton.addEventListener("click", async () => {
      const text = $("#run-code")?.textContent || "";
      if (!text) return;
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("clipboard unavailable");
        await navigator.clipboard.writeText(text);
        copyButton.textContent = "已复制";
      } catch {
        copyButton.textContent = "请手动选中";
      }
      window.setTimeout(() => {
        copyButton.textContent = "复制命令";
      }, 2200);
    });
  }
})();
