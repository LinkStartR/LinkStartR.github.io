(function () {
  "use strict";
  const SHJ = window.SHJ;
  const types = { route_order: "行程先后", direction: "方向", distance: "距离", origin_flow: "源流", range_extent: "范围", association: "关联" };
  const assertions = { explicit: "经文明示", ambiguous: "关系未定", conflicting: "存在冲突" };
  const resolutions = { bound: "已找到对应的候选条目", unresolved: "未定", ambiguous: "有歧义" };
  const reviews = { reviewed: "已审读", reviewed_with_ambiguity: "已审读，仍有疑点", no_relation: "本段未见空间关系", pending: "待处理", failed: "处理失败" };
  const roleNames = { from: "起点", to: "终点", subject: "主体", reference: "参照", origin: "源头", destination: "归向", watercourse: "水系", place: "地点", region: "区域", source: "来源", start: "起始", end: "终止", water: "水", mountain: "山" };
  const label = (dict, key) => dict[key] || key || "未提供";
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function link(target, text) {
    const node = el("a", null, text);
    node.href = SHJ.linkTo(target);
    return node;
  }
  function add(parent, title, value) {
    const p = el("p");
    p.append(el("strong", null, title + "："), document.createTextNode(value == null || value === "" ? "未提供" : String(value)));
    parent.append(p);
    return p;
  }
  function fields(parent, object, names) {
    Object.entries(names).forEach(([key, name]) => add(parent, name, object[key]));
  }
  function blockLink(ref, text) {
    return link({ type: "reader", volumeId: ref.volumeId, blockKey: `${ref.volumeId}:${ref.blockOrder}:original` }, text);
  }
  function refLine(parent, title, ref) {
    if (!ref) return add(parent, title, "未提供");
    const p = el("p");
    p.append(el("strong", null, title + "："), blockLink(ref, `${ref.volumeId} · 原文段号 ${ref.blockOrder}`));
    p.append(document.createTextNode(` · 原文 SHA-256 ${ref.sourceTextSha256}` + (ref.start != null ? ` · 字符范围 [${ref.start}, ${ref.end})` : "")));
    parent.append(p);
  }
  function relationLink(volume, id) {
    const relation = volume.p4Relations.find(item => item.relationId === id);
    return relation ? link({ type: "map", volumeId: volume.volumeId, relationId: id }, id) : document.createTextNode(id + "（本篇未找到对应记录）");
  }
  function graph(relation) {
    const figure = el("figure", "shj-map__graph");
    figure.append(el("figcaption", null, `${label(types, relation.relationType)}示意`));
    const nodes = el("ul");
    relation.endpoints.forEach(endpoint => {
      nodes.append(el("li", null, `${label(roleNames, endpoint.role)}：${endpoint.label}`));
    });
    figure.append(nodes);
    return figure;
  }
  function relatedReading(volume, relation) {
    const refs = [relation.source, ...relation.contextRefs].filter(ref => ref && ref.volumeId === volume.volumeId);
    const matches = ref => refs.some(source => source.volumeId === ref.volumeId && source.blockOrder === ref.blockOrder);
    const guides = (SHJ.bootstrap.guides || []).filter(guide => (guide.sourceRefs || []).some(ref => ref.kind === "original" && matches(ref)));
    const items = guides.slice(0, 3).map(guide => link({ type: "guide", id: guide.id }, guide.title));
    const occurrences = volume.p3.occurrences.filter(occurrence => occurrence.sourceLayer === "original" && occurrence.surface && refs.some(ref => matches(occurrence) && ref.volumeId === occurrence.volumeId && ref.blockOrder === occurrence.blockOrder && ref.sourceTextSha256 === occurrence.sourceTextSha256));
    occurrences.sort((a, b) => refs.findIndex(ref => ref.blockOrder === a.blockOrder) - refs.findIndex(ref => ref.blockOrder === b.blockOrder) || a.start - b.start);
    occurrences.slice(0, 5 - items.length).forEach(occurrence => items.push(link({ type: "occurrence", volumeId: volume.volumeId, id: occurrence.occurrenceId }, occurrence.surface.replace(/〔字形图:[^〕]+〕/g, "〔原书以图片代字，字形待考〕"))));
    if (!items.length) return null;
    const section = el("section", "shj-map__related");
    section.append(el("h3", null, "相关条目与导读"));
    section.append(el("p", "shj-map__notice", "同段出现的事物，位置未必相近。"));
    const list = el("ul");
    items.forEach(item => { const li = el("li"); li.append(item); list.append(li); });
    section.append(list);
    return section;
  }
  function detail(volume, relation) {
    const section = el("section", "shj-map__detail");
    section.tabIndex = -1;
    section.dataset.relationId = relation.relationId;
    section.dataset.relationType = relation.relationType;
    section.dataset.assertionStatus = relation.assertionStatus;
    section.append(el("h2", null, "经文与图示"));
    section.append(el("p", null, relation.claim));
    section.append(graph(relation));
    add(section, "原文", relation.quote);
    if (relation.source) section.append(blockLink(relation.source, "阅读原文"));
    if (relation.value && relation.value.raw) add(section, "原文所记方位或里程", relation.value.raw);
    if (relation.assertionStatus !== "explicit" || relation.reason) {
      add(section, "关系状态", label(assertions, relation.assertionStatus));
      if (relation.reason) add(section, "说明", relation.reason);
    }
    if (relation.conflictRefs.length) add(section, "注意", "另有记载与此处冲突，详见下方的出处与复核记录。");
    relation.endpoints.filter(e => e.resolution !== "bound").forEach(e => add(section, `${label(roleNames, e.role)}（${e.label}）`, `尚不能确定原文所指${e.reason ? `：${e.reason}` : ""}`));
    const related = relatedReading(volume, relation);
    if (related) section.append(related);
    const source = el("details");
    source.append(el("summary", null, "出处与复核记录"));
    fields(source, relation, { relationId: "关系编号", reason: "理由" });
    add(source, "类型", label(types, relation.relationType));
    add(source, "状态", label(assertions, relation.assertionStatus));
    if (relation.value) {
      fields(source, relation.value, { raw: "原文用语", number: "数值", unit: "单位", direction: "方向" });
    } else add(source, "原文用语", "无记录");
    refLine(source, "引句来源", relation.source);
    const context = el("section");
    context.append(el("h3", null, `相关段落（${relation.contextRefs.length}）`));
    relation.contextRefs.forEach((ref, i) => refLine(context, `相关位置 ${i + 1}`, ref));
    source.append(context);
    const endpoints = el("section");
    endpoints.append(el("h3", null, `图中各项（${relation.endpoints.length}）`));
    relation.endpoints.forEach((endpoint, i) => {
      const item = el("article", "shj-map__endpoint");
      item.dataset.endpointIndex = i;
      item.dataset.resolution = endpoint.resolution;
      item.append(el("h4", null, `${i + 1}. ${endpoint.label}`));
      add(item, "角色", `${label(roleNames, endpoint.role)}${roleNames[endpoint.role] ? `（${endpoint.role}）` : ""}`);
      add(item, "状态", label(resolutions, endpoint.resolution));
      add(item, "理由", endpoint.reason);
      refLine(item, "原文位置", endpoint.anchor);
      const p = el("p");
      p.append(el("strong", null, "候选条目："));
      const id = endpoint.candidateId;
      const candidate = id && volume.p3.entityCandidates.find(c => c.entityCandidateId === id);
      if (candidate && endpoint.anchor && endpoint.anchor.volumeId === volume.volumeId) p.append(link({ type: "candidate", volumeId: volume.volumeId, id }, id));
      else p.append(document.createTextNode(id ? id + "（本篇未找到对应的候选条目）" : "未提供"));
      item.append(p);
      endpoints.append(item);
    });
    source.append(endpoints);
    const conflicts = el("p");
    conflicts.append(el("strong", null, "相互冲突的记载："));
    if (!relation.conflictRefs.length) conflicts.append("无记录");
    relation.conflictRefs.forEach((id, i) => { if (i) conflicts.append("；"); conflicts.append(relationLink(volume, id)); });
    source.append(conflicts);
    section.append(source);
    return section;
  }
  function ends(item) {
    return [item.endpoints.find(e => e.role === "from"), item.endpoints.find(e => e.role === "to")];
  }
  function routeSegments(volume) {
    const routes = volume.p4Relations.filter(r => r.relationType === "route_order")
      .sort((a, b) => a.source.blockOrder - b.source.blockOrder || (a.source.start || 0) - (b.source.start || 0));
    const segments = [];
    routes.forEach(r => {
      const [from, to] = ends(r), previous = segments[segments.length - 1];
      const last = previous && ends(previous[previous.length - 1])[1];
      if (r.assertionStatus === "explicit" && from && to && from.resolution === "bound" && to.resolution === "bound" &&
          previous && last && last.resolution === "bound" && last.candidateId && last.candidateId === from.candidateId && previous[previous.length - 1].assertionStatus === "explicit") previous.push(r);
      else segments.push([r]);
    });
    return segments;
  }
  function overview(volume) {
    const box = el("section", "shj-map__overview");
    box.append(el("h2", null, "经文路线"));
    box.append(el("p", "shj-map__notice", "路线按经文顺序排列。只有前一程的终点和后一程的起点对应同一条记载时，才把两程连起来。各段之间是否相通，仍待考证。"));
    const segments = routeSegments(volume);
    if (!segments.length) box.append(el("p", null, "本篇暂无可列出的行程。下方可查阅水系、方位等记载。"));
    segments.filter(segment => segment.length > 1).forEach((segment, i) => {
      const group = el("details", "shj-map__segment");
      group.open = i === 0;
      const first = ends(segment[0])[0], last = ends(segment[segment.length - 1])[1];
      group.append(el("summary", null, `第 ${i + 1} 段 · ${first ? first.label : "起点未定"} → ${last ? last.label : "终点未定"}（${segment.length} 程）`));
      const list = el("ol");
      segment.forEach(r => {
        const [from, to] = ends(r), li = el("li");
        const description = `${from ? from.label : "起点未定"} → ${to ? to.label : "终点未定"}${r.value && r.value.raw ? ` · ${r.value.raw}` : ""}${r.assertionStatus !== "explicit" ? ` · ${label(assertions, r.assertionStatus)}` : ""}`;
        li.append(link({ type: "map", volumeId: volume.volumeId, relationId: r.relationId }, description));
        list.append(li);
      });
      group.append(list); box.append(group);
    });
    const singles = segments.filter(segment => segment.length === 1).map(segment => segment[0]);
    if (singles.length) {
      const group = el("details", "shj-map__segment");
      group.open = !segments.some(segment => segment.length > 1) && singles.length <= 5;
      if (!segments.some(segment => segment.length > 1) && singles.length > 5) {
        const sample = el("p");
        sample.append("例如：", link({ type: "map", volumeId: volume.volumeId, relationId: singles[0].relationId }, relationTitle(singles[0])));
        box.append(sample);
      }
      group.append(el("summary", null, `单列的行程（${singles.length} 条）`));
      const list = el("ul");
      singles.forEach(r => { const li = el("li"); li.append(link({ type: "map", volumeId: volume.volumeId, relationId: r.relationId }, relationTitle(r))); list.append(li); });
      group.append(list); box.append(group);
    }
    return box;
  }
  function relationTitle(item) {
    const names = item.endpoints.map(e => `${label(roleNames, e.role)}：${e.label}`).join(" · ");
    return `${label(types, item.relationType)} · ${names || item.claim}${item.value && item.value.raw ? ` · ${item.value.raw}` : ""} · ${label(assertions, item.assertionStatus)}`;
  }
  function renderReviews(volume) {
    const details = el("details", "shj-map__reviews");
    const counts = {};
    volume.p4BlockReviews.forEach(r => { counts[r.reviewStatus] = (counts[r.reviewStatus] || 0) + 1; });
    details.append(el("summary", null, `原文审读 ${volume.p4BlockReviews.length} 段 · ${Object.entries(counts).map(([status, count]) => label(reviews, status) + " " + count).join(" · ")}`));
    volume.p4BlockReviews.forEach(review => {
      const item = el("article", "shj-map__review");
      item.dataset.blockOrder = review.blockOrder;
      item.dataset.reviewStatus = review.reviewStatus;
      refLine(item, "审读位置", review);
      add(item, "审读状态", label(reviews, review.reviewStatus));
      add(item, "理由", review.reason);
      const p = el("p");
      p.append(el("strong", null, "相关记载："));
      if (!review.relationIds.length) p.append("无记录");
      review.relationIds.forEach((id, i) => { if (i) p.append("；"); p.append(relationLink(volume, id)); });
      item.append(p);
      details.append(item);
    });
    return details;
  }
  SHJ.registerFeature("map", (container, context) => {
    const root = el("div", "shj-map");
    const { volume, relation } = context.target;
    const heading = el("header", "shj-map__heading");
    heading.append(el("p", "shj-map__eyebrow", volume ? volume.title + " · 经文舆图" : "山川 · 方位 · 里程"));
    heading.append(el("h1", "shj-map__title", volume ? volume.chapterTitle : "经文舆图"));
    root.append(heading);
    if (!volume) {
      heading.append(el("p", "shj-map__notice", "选择篇章，查看山川方位、行程里数和河流走向。图中沿用经文记载，不按比例绘制，也不标注现代坐标。"));
      const compass = el("div", "shj-map__compass");
      compass.setAttribute("aria-hidden", "true");
      compass.innerHTML = `<svg viewBox="-110 -110 220 220" fill="none" stroke="currentColor">
        <circle r="106"/><circle r="101"/><circle r="94" stroke-width="7" stroke-dasharray="1 3.92"/>
        <circle r="84"/><circle r="59"/><circle r="53"/><circle r="41"/>
        <path d="M-110 0H110M0-110V110M-72-72 72 72M72-72-72 72" opacity=".42"/>
        <path d="M0-58 7-18 34-34 18-7 58 0 18 7 34 34 7 18 0 58-7 18-34 34-18 7-58 0-18-7-34-34-7-18Z" fill="var(--paper)"/>
        <path d="M0-58 7-18 0 0 18-7 58 0H0L7 18 0 58V0L-18 7-58 0H0Z" fill="currentColor"/>
        <circle r="7" fill="var(--accent)" stroke="var(--paper)" stroke-width="2"/>
        <g fill="currentColor" text-anchor="middle" stroke="none" font-size="14">
          <text y="-67">北</text><text y="76">南</text><text x="-71" y="5">西</text><text x="71" y="5">东</text>
        </g></svg>`;
      heading.append(compass);
      const list = el("ul", "shj-map__chapters");
      SHJ.bootstrap.volumes.forEach(chapter => {
        const item = el("li");
        const anchor = link({ type: "map", volumeId: chapter.volumeId }, "");
        anchor.append(el("small", null, chapter.title), el("span", null, chapter.chapterTitle));
        item.append(anchor);
        list.append(item);
      });
      root.append(list);
    } else {
      heading.append(el("p", "shj-map__notice", "图示依据经文，不按比例绘制，也不标注现代坐标。"));
      heading.append(link({ type: "map" }, "返回舆图目录"));
      if (relation) {
        heading.append(link({ type: "map", volumeId: volume.volumeId }, "返回本篇路线"));
        root.append(detail(volume, relation));
      } else root.append(overview(volume));
      const list = el("details", "shj-map__relations");
      list.open = false;
      list.append(el("summary", null, `本篇全部空间关系（${volume.p4Relations.length}）`));
      const ol = el("ol");
      volume.p4Relations.forEach(item => {
        const li = el("li");
        li.dataset.relationId = item.relationId;
        li.dataset.relationType = item.relationType;
        li.dataset.assertionStatus = item.assertionStatus;
        const a = link({ type: "map", volumeId: volume.volumeId, relationId: item.relationId }, relationTitle(item));
        if (relation && relation.relationId === item.relationId) a.setAttribute("aria-current", "page");
        li.append(a);
        ol.append(li);
      });
      list.append(ol);
      root.append(list, renderReviews(volume));
    }
    container.append(root);
    if (relation) requestAnimationFrame(() => {
      if (!context.signal.aborted) root.querySelector(".shj-map__detail").focus({ preventScroll: true });
    });
  });
})();
