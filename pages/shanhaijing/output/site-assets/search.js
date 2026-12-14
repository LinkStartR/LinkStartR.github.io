(function registerSearchFeature() {
  "use strict";

  const SHJ = window.SHJ;
  const SERVICE = window.SHJSearch;
  const TYPE_LABELS = {
    occurrence: "经文记载",
    entity: "合并条目",
    original: "原文",
    translation: "译文",
    note: "注释",
    guide: "本站导读"
  };
  const STATUS_LABELS = {
    supported: "有分类依据",
    candidate: "可能属于此类",
    unresolved: "尚未确定",
    none: "类别未定",
    no_category: "类别未定",
    unmerged_candidate: "尚未合并",
    same_entity: "所指相同",
    distinct_entities: "所指不同",
    canonical: "已合并",
    non_physical: "指某一种类或群体",
    unknown: "状态未提供"
  };
  const RAW_STATUS_LABELS = { unmerged_candidate: "单独列出，尚未合并" };
  const uiState = { q: "", filters: {}, sort: "source", pageSize: 30, page: 1, submitted: false };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function labelFor(map, value) {
    return map[value] || String(value || "状态未提供");
  }

  function selected(select) {
    return [...select.selectedOptions].map(option => option.value);
  }

  function updateOptions(select, values, labels) {
    const chosen = new Set(selected(select));
    select.replaceChildren();
    for (const value of values) {
      const option = el("option", null, labelFor(labels, value));
      option.value = value;
      option.selected = chosen.has(value);
      select.append(option);
    }
  }

  function makeMultiSelect(id, title, options, chosen = []) {
    const wrapper = el("div", "shj-search__field");
    const label = el("label", null, title);
    const select = el("select", "shj-search__multi");
    select.id = id;
    select.multiple = true;
    select.size = Math.min(5, Math.max(3, options.length));
    for (const optionData of options) {
      const option = el("option", null, optionData.label);
      option.value = optionData.value;
      option.selected = chosen.includes(option.value);
      select.append(option);
    }
    label.htmlFor = id;
    wrapper.append(label, select);
    return { wrapper, select };
  }

  function volumeOptions() {
    return SHJ.bootstrap.volumes.map(row => ({ value: row.volumeId, label: [row.title, row.chapterTitle].filter(Boolean).join(" · ") }));
  }

  function categoryOptions() {
    return [{ value: "none", label: "类别未定" }, ...SHJ.bootstrap.categories.map(row => ({ value: row.categoryId, label: row.label }))];
  }

  function addStatusTags(parent, values) {
    for (const value of values) parent.append(el("span", "shj-search__tag", labelFor(STATUS_LABELS, value)));
  }

  function addFacetAssertions(parent, label, assertions, field) {
    if (!assertions.length) return;
    const details = el("details", "shj-search__assertions");
    details.append(el("summary", null, `${label}依据 ${assertions.length} 项`));
    for (const assertion of assertions) {
      const volume = volumeOptions().find(row => row.value === assertion.volumeId);
      const line = el("p", null, (volume ? volume.label : assertion.volumeId) + " · ");
      if (field === "category") {
        const names = (assertion.categoryIds || []).map(id => id === "none" ? "类别未定" : (SHJ.bootstrap.categories.find(row => row.categoryId === id)?.label || id));
        line.append(document.createTextNode((names.length ? names.join("、") : "类别未定") + " · " + labelFor(STATUS_LABELS, assertion.categoryStatus)));
      } else {
        addStatusTags(line, assertion.statuses || assertion.identityStatuses || []);
      }
      details.append(line);
    }
    parent.append(details);
  }

  function renderResult(row) {
    const article = el("article", "shj-search__result");
    article.dataset.resultId = row.id;
    article.dataset.resultType = row.type;
    const heading = el("h2", "shj-search__result-title");
    const main = el("a");
    main.href = SHJ.linkTo(row.target);
    const title = ["original", "translation", "note"].includes(row.type) ? TYPE_LABELS[row.type] : row.title;
    main.textContent = (title || row.id).replace(/〔字形图:[^〕]+〕/g, "（原书字图）");
    heading.append(main);
    article.append(heading);
    if (main.textContent !== TYPE_LABELS[row.type]) article.append(el("p", "shj-search__result-kind", TYPE_LABELS[row.type] || "相关内容"));
    const sourceVolumes = ["entity", "guide"].includes(row.type) ? row.volumeIds : [row.volumeId];
    if (sourceVolumes && sourceVolumes.length) {
      const titles = sourceVolumes.map(id => volumeOptions().find(item => item.value === id)?.label || id);
      article.append(el("p", "shj-search__source", [...new Set(titles)].join("、")));
    }
    if (row.sourceExcerpt && row.sourceExcerpt !== row.title) {
      const excerpt = el("blockquote", "shj-search__excerpt");
      const text = row.sourceExcerpt.replace(/〔字形图:[^〕]+〕/g, "（原书以图代字，可在经文中查看）");
      const term = uiState.q.trim();
      const parts = term ? text.split(term) : [text];
      parts.forEach((part, i) => {
        if (i) excerpt.append(el("mark", null, term));
        excerpt.append(document.createTextNode(part));
      });
      article.append(excerpt);
    }
    const categories = row.categoryIds || [];
    const categoryStatuses = row.categoryStatuses || [];
    const identityStatuses = row.identityStatuses || [];
    if (categories.includes("none") || categoryStatuses.some(value => ["unresolved", "pending", "rule_boundary_flag"].includes(value))) {
      article.append(el("p", "shj-search__plain-status", "类别未定。"));
    } else if (categoryStatuses.includes("candidate")) article.append(el("p", "shj-search__plain-status", "分类尚待确认。"));
    if (identityStatuses.some(value => ["unresolved", "pending", "ambiguous"].includes(value))) article.append(el("p", "shj-search__plain-status", "原文所指尚有疑问。"));
    if (identityStatuses.includes("unmerged_candidate")) article.append(el("p", "shj-search__plain-status", "本条尚未与其他记载合并。"));

    const sourceDetails = el("details", "shj-search__source-details");
    sourceDetails.append(el("summary", null, "出处与考辨"));
    if (row.rawIdentityStatus) sourceDetails.append(el("p", "shj-search__raw-status", "初次整理：" + labelFor(RAW_STATUS_LABELS, row.rawIdentityStatus)));
    if (row.rawIdentityStatuses && row.rawIdentityStatuses.length) {
      const raw = el("p", "shj-search__raw-status", "各条记载初次整理时的状态：");
      addStatusTags(raw, row.rawIdentityStatuses);
      sourceDetails.append(raw);
    }
    if (row.type !== "entity" && (categories.length || categoryStatuses.length)) {
      const states = el("div", "shj-search__states");
      for (const id of categories) states.append(el("span", "shj-search__tag", id === "none" ? "类别未定" : (SHJ.bootstrap.categories.find(item => item.categoryId === id)?.label || id)));
      addStatusTags(states, categoryStatuses);
      sourceDetails.append(states);
    }
    if (identityStatuses.length) {
      const states = el("div", "shj-search__states");
      addStatusTags(states, identityStatuses);
      sourceDetails.append(states);
    }
    if (row.type === "entity") {
      addFacetAssertions(sourceDetails, "各条记载的分类", row.categoryAssertions || [], "category");
      addFacetAssertions(sourceDetails, "各条记载的考辨", row.identityAssertions || [], "identity");
    }
    if (row.links && row.links.length) {
      const links = el("div", "shj-search__links");
      for (const item of row.links) {
        const anchor = el("a", null, item.label);
        anchor.href = SHJ.linkTo(item.target);
        links.append(anchor);
      }
      sourceDetails.append(links);
    }
    if (sourceDetails.childElementCount > 1) article.append(sourceDetails);
    return article;
  }

  async function mountSearch(container, context) {
    if (!SERVICE) throw new Error("检索服务尚未接入。");
    const root = el("section", "shj-search");
    root.dataset.state = "idle";
    const title = el("h1", "shj-search__title", "全书检索");
    root.append(title);
    root.append(el("p", "shj-search__intro", "查找十八篇中的原文、译注、条目和导读。"));

    const form = el("form", "shj-search__form");
    form.setAttribute("role", "search");
    form.setAttribute("aria-label", "全书检索");
    const queryField = el("div", "shj-search__field");
    const queryLabel = el("label", null, "关键词");
    const queryInput = el("input", "shj-search__query");
    queryInput.type = "search";
    queryInput.id = "shj-search-query";
    queryInput.autocomplete = "off";
    queryInput.placeholder = "输入名称或词句";
    queryInput.value = uiState.q;
    queryLabel.htmlFor = queryInput.id;
    queryField.append(queryLabel, queryInput);

    const examples = el("div", "shj-search__examples");
    examples.append(el("span", null, "试试"));
    for (const word of ["九尾狐", "精卫", "刑天"]) {
      const button = el("button", "shj-search__example", word);
      button.type = "button";
      button.addEventListener("click", () => { queryInput.value = word; void runSearch(1, true); });
      examples.append(button);
    }

    const volumeSelect = makeMultiSelect("shj-search-volumes", "篇章（可多选）", volumeOptions(), uiState.filters.volumeIds || []);
    const categorySelect = makeMultiSelect("shj-search-categories", "类别（可多选）", categoryOptions(), uiState.filters.categories || []);
    const typeSelect = makeMultiSelect("shj-search-types", "内容类型（可多选）", [
      ["occurrence", "经文记载"], ["entity", "合并条目"], ["original", "原文"], ["translation", "译文"], ["note", "注释"], ["guide", "本站导读"]
    ].map(([value, label]) => ({ value, label })), uiState.filters.types || []);
    const categoryStatusSelect = makeMultiSelect("shj-search-category-status", "分类状态（可多选）", [
      ["supported", "有分类依据"], ["candidate", "可能属于此类"], ["unresolved", "尚未确定"]
    ].map(([value, label]) => ({ value, label })), uiState.filters.categoryStatuses || []);
    const identityStatusSelect = makeMultiSelect("shj-search-identity-status", "考辨结果（可多选）", [
      ["canonical", "已合并"], ["same_entity", "所指相同"], ["distinct_entities", "所指不同"],
      ["unresolved", "尚未确定"], ["unmerged_candidate", "尚未合并"], ["non_physical", "指某一种类或群体"]
    ].map(([value, label]) => ({ value, label })), uiState.filters.identityStatuses || []);
    const advanced = el("details", "shj-search__advanced");
    advanced.append(el("summary", null, "更多筛选"));
    const advancedFields = el("div", "shj-search__advanced-fields");
    for (const item of [volumeSelect, categorySelect, typeSelect, categoryStatusSelect, identityStatusSelect]) advancedFields.append(item.wrapper);

    const sorting = el("div", "shj-search__field");
    const sortLabel = el("label", null, "排序");
    const sortSelect = el("select", "shj-search__sort");
    sortSelect.id = "shj-search-sort";
    for (const [value, label] of [["source", "按经文顺序"], ["name", "按名称"]]) {
      const option = el("option", null, label); option.value = value; option.selected = uiState.sort === value; sortSelect.append(option);
    }
    sortLabel.htmlFor = sortSelect.id;
    sorting.append(sortLabel, sortSelect);
    advancedFields.append(sorting);

    const pageSizeField = el("div", "shj-search__field");
    const pageSizeLabel = el("label", null, "每页条数");
    const pageSize = el("select", "shj-search__page-size");
    pageSize.id = "shj-search-page-size";
    for (const value of [30, 50]) {
      const option = el("option", null, String(value)); option.value = String(value); option.selected = uiState.pageSize === value; pageSize.append(option);
    }
    pageSizeLabel.htmlFor = pageSize.id;
    pageSizeField.append(pageSizeLabel, pageSize);
    advancedFields.append(pageSizeField);
    advanced.append(advancedFields);

    const actions = el("div", "shj-search__actions");
    const submit = el("button", "shj-search__submit", "检索"); submit.type = "submit";
    const clear = el("button", "shj-search__clear", "清空"); clear.type = "button";
    actions.append(submit, clear);
    const primary = el("div", "shj-search__primary");
    primary.append(queryField, actions);
    const secondary = el("div", "shj-search__secondary");
    secondary.append(examples, advanced);
    form.append(primary, secondary);
    root.append(form);
    const status = el("div", "shj-search__status", "不填关键词，直接检索即可浏览全部内容。");
    status.tabIndex = -1;
    status.setAttribute("aria-live", "polite");
    root.append(status);
    const resultsHost = el("div", "shj-search__results");
    root.append(resultsHost);
    container.replaceChildren(root);

    const readForm = () => {
      uiState.q = queryInput.value;
      uiState.filters = {
        volumeIds: selected(volumeSelect.select),
        categories: selected(categorySelect.select),
        types: selected(typeSelect.select),
        categoryStatuses: selected(categoryStatusSelect.select),
        identityStatuses: selected(identityStatusSelect.select)
      };
      uiState.sort = sortSelect.value;
      uiState.pageSize = Number(pageSize.value);
    };
    let activeController = null;
    let requestGeneration = 0;
    async function runSearch(page = 1, captureForm = false) {
      if (context.signal.aborted) return;
      if (captureForm) readForm();
      uiState.page = page;
      uiState.submitted = true;
      submit.disabled = true;
      if (activeController) activeController.abort();
      const controller = new AbortController();
      activeController = controller;
      const generation = ++requestGeneration;
      const isCurrent = () => generation === requestGeneration && activeController === controller && !context.signal.aborted && !controller.signal.aborted;
      const abortSearch = () => controller.abort();
      context.signal.addEventListener("abort", abortSearch, { once: true });
      root.dataset.state = "loading";
      resultsHost.replaceChildren();
      status.textContent = "正在准备检索…";
      try {
        const loaded = await SERVICE.loadIndex({
          signal: controller.signal,
          onProgress: event => {
            if (!isCurrent()) return;
            status.textContent = event.phase === "ready" ? "正在查找…" : `正在读取篇章 ${event.completed}/${event.total}…`;
          }
        });
        if (!isCurrent()) return;
        updateOptions(categoryStatusSelect.select, loaded.facets.categoryStatuses, STATUS_LABELS);
        updateOptions(identityStatusSelect.select, loaded.facets.identityStatuses, STATUS_LABELS);
        const found = await SERVICE.query({
          q: uiState.q,
          filters: uiState.filters,
          sort: uiState.sort,
          page: uiState.page,
          pageSize: uiState.pageSize
        }, { signal: controller.signal });
        if (!isCurrent()) return;
        root.dataset.state = "ready";
        status.textContent = `找到 ${found.total} 条结果 · 第 ${found.page}/${found.totalPages} 页`;
        const scope = el("details", "shj-search__scope");
        scope.append(el("summary", null, "检索范围"));
        scope.append(el("p", null, `全书 ${found.indexCounts.volumes} 篇，原文、译注与条目共 ${found.indexCounts.corpusRecords ?? found.indexCounts.records} 条，另有本站导读 ${found.indexCounts.guides || 0} 篇。按类别、分类状态或考辨结果筛选时，只显示经文记载和合并条目。`));
        status.append(scope);
        if (!found.total) {
          resultsHost.append(el("p", "shj-search__empty", "试试更短的关键词，或减少筛选条件。"));
          const emptyActions = el("div", "shj-search__actions");
          const clearEmpty = el("button", "shj-search__clear", "清空关键词和筛选条件"); clearEmpty.type = "button"; clearEmpty.addEventListener("click", onClear);
          const browseCatalog = el("a", "action-link secondary", "浏览动物与异兽"); browseCatalog.href = SHJ.linkTo({ type: "catalog", categoryId: "animal.creature" });
          emptyActions.append(clearEmpty, browseCatalog);
          resultsHost.append(emptyActions);
        }
        else {
          const list = el("div", "shj-search__list");
          for (const row of found.results) list.append(renderResult(row));
          resultsHost.append(list);
          const pager = el("nav", "shj-search__pager"); pager.setAttribute("aria-label", "检索结果分页");
          const previous = el("button", null, "上一页"); previous.type = "button"; previous.disabled = found.page <= 1;
          const next = el("button", null, "下一页"); next.type = "button"; next.disabled = found.page >= found.totalPages;
          const pageLabel = el("span", null, `第 ${found.page}/${found.totalPages} 页`);
          const turnPage = number => {
            void runSearch(number, false);
            status.focus({ preventScroll: true });
            status.scrollIntoView({ behavior: "instant" });
          };
          previous.addEventListener("click", () => turnPage(found.page - 1));
          next.addEventListener("click", () => turnPage(found.page + 1));
          pager.append(previous, pageLabel, next);
          resultsHost.append(pager);
        }
      } catch (error) {
        if (!isCurrent() || error.name === "AbortError") return;
        root.dataset.state = "error";
        status.textContent = "检索未能完成：" + (error.message || "未知错误");
        const retry = el("button", "shj-search__retry", "重试"); retry.type = "button";
        retry.addEventListener("click", () => runSearch(uiState.page, false));
        resultsHost.replaceChildren(retry);
      } finally {
        context.signal.removeEventListener("abort", abortSearch);
        if (generation === requestGeneration && activeController === controller) {
          activeController = null;
          if (!context.signal.aborted) submit.disabled = false;
        }
      }
    }
    const onSubmit = event => { event.preventDefault(); void runSearch(1, true); };
    const onClear = () => {
      requestGeneration += 1;
      if (activeController) activeController.abort();
      activeController = null;
      submit.disabled = false;
      form.reset();
      queryInput.value = "";
      for (const select of [volumeSelect.select, categorySelect.select, typeSelect.select, categoryStatusSelect.select, identityStatusSelect.select]) {
        for (const option of select.options) option.selected = false;
      }
      uiState.q = ""; uiState.filters = {}; uiState.sort = "source"; uiState.pageSize = 30; uiState.page = 1; uiState.submitted = false;
      sortSelect.value = "source"; pageSize.value = "30";
      resultsHost.replaceChildren();
      root.dataset.state = "idle";
      status.textContent = "已清空关键词和筛选条件。直接检索即可浏览全部内容。";
      queryInput.focus();
    };
    form.addEventListener("submit", onSubmit);
    clear.addEventListener("click", onClear);
    if (uiState.submitted) void runSearch(uiState.page, false);
    document.title = "全书检索 · 山海经";
    return () => {
      if (activeController) activeController.abort();
      form.removeEventListener("submit", onSubmit);
      clear.removeEventListener("click", onClear);
      container.replaceChildren();
    };
  }

  SHJ.registerFeature("search", mountSearch);
})();
