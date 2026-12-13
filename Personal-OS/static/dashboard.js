"use strict";
globalThis.studioDashboard = (() => {
  const regions = [document.querySelector("#dashboard"), document.querySelector("#board"), document.querySelector("#trash")];
  const tabs = ["overview","board","trash"].map(name => document.querySelector("#tab-" + name));
  const title = document.querySelector("#page-title");
  const add = document.querySelector("#add");
  const stages = [["planned","Планирую"],["active","В работе"],["done","Готово"]];
  const day = 86400000;
  const date = new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"short",timeZone:"UTC"});
  let api;

  function make(tag, label, cls) {
    const node = document.createElement(tag);
    if (label !== undefined) node.textContent = label;
    if (cls) node.className = cls;
    return node;
  }

  function button(label, fn, cls) {
    const node = make("button",label,cls);
    node.type = "button";
    node.addEventListener("click",fn);
    return node;
  }

  function open(which, focus = false) {
    regions.forEach((region,i) => {region.hidden = i !== which;});
    tabs.forEach((tab,i) => i===which ? tab.setAttribute("aria-current","page") : tab.removeAttribute("aria-current"));
    title.textContent = ["Сводка по проектам","Список проектов","Удалённые"][which];
    add.hidden = which === 2;
    api.selectSection(which);
    if (focus) {
      title.tabIndex = -1;
      title.focus();
    }
  }

  function openBoard(stage,id) {
    open(1);
    api.openBoard(stage,id);
  }

  function pane(heading) {
    const node = make("section", undefined, "dash-pane");
    node.append(make("h2", heading));
    return node;
  }

  function instant(value) {
    return value ? Date.parse(value.includes("T") ? value : value.replace(" ","T")+"Z") : NaN;
  }

  function recentWeeks(projects) {
    const tomorrow = new Date();
    tomorrow.setUTCHours(24,0,0,0);
    const start = tomorrow.getTime()-28*day;
    const finished = projects.filter(project => project.status === "done").map(project => instant(project.finished_at));
    return Array.from({length:4},(_,i) => {
      const first = start+i*7*day;
      const last = first+7*day;
      return {first,last,number:finished.filter(t => t>=first && t<last).length};
    });
  }

  function metric(label, number, action, tone) {
    const node = button("", action, "metric "+tone);
    node.append(make("span",label,"metric-label"), make("strong",String(number),"metric-value"));
    return node;
  }

  function pipelinePanel(counts) {
    const panel = pane("По статусам");
    const bars = make("div",undefined,"dash-bars");
    const max = Math.max(1,...Object.values(counts));
    for (const [key,label] of stages) {
      const node = button("",() => openBoard(key),"stage-card "+key);
      const head = make("span",undefined,"stage-label");
      head.append(make("span",label),make("strong",String(counts[key])));
      const bar = make("progress");
      bar.setAttribute("aria-hidden","true");
      bar.max = max;
      bar.value = counts[key];
      node.append(head,bar);
      bars.append(node);
    }
    panel.append(bars);
    return panel;
  }

  function queuePanel(active) {
    const panel = pane("В работе");
    const list = make("ul",undefined,"dash-queue");
    if (!active.length) list.append(make("li","Проектов в работе пока нет.","muted"));
    const rank = {high:0,normal:1,low:2};
    for (const project of active.slice(0,4)) {
      const next = project.tasks.filter(task => !task.done)
        .sort((a,b) => rank[a.priority]-rank[b.priority])[0];
      const row = make("li");
      const node = button("",() => openBoard("active",project.id),"queue-link");
      node.append(make("strong",project.title),make("small",next?.title ?? "Нет открытых задач"));
      row.append(node);
      list.append(row);
    }
    panel.append(list);
    if (active.length > 4) panel.append(button(`Все в работе (${active.length})`,() => openBoard("active"),"secondary compact-all"));
    return panel;
  }

  function completedPanel(weeks) {
    const panel = pane("Завершено за 28 дней");
    const title = panel.querySelector("h2");
    title.id = "completed-heading";
    title.tabIndex = -1;
    const chart = make("div",undefined,"week-chart");
    chart.setAttribute("role","list");
    const peak = Math.max(1,...weeks.map(w => w.number));
    for (const week of weeks) {
      const cell = make("div",undefined,"week-cell");
      cell.setAttribute("role","listitem");
      const range = date.formatRange(week.first,week.last-day);
      const graph = make("span",undefined,"week-graph");
      const column = make("progress");
      column.setAttribute("aria-label", `Завершено за ${range}`);
      column.max = peak;
      column.value = week.number;
      graph.append(column);
      cell.append(make("strong",String(week.number)),graph,make("span",range,"week-label"));
      chart.append(cell);
    }
    panel.append(chart);
    return panel;
  }

  function render(projects) {
    const visible = projects.filter(project => !project.archived);
    const counts = Object.fromEntries(stages.map(([key]) => [key,visible.filter(project => project.status === key).length]));
    const active = visible.filter(project => project.status === "active")
      .sort((a,b) => (a.updated_at ?? "").localeCompare(b.updated_at ?? ""));
    const weeks = recentWeeks(projects);
    const total = weeks.reduce((sum,week) => sum+week.number,0);
    const metrics = make("div",undefined,"dash-metrics");
    metrics.append(
      metric("Все проекты",visible.length,() => openBoard("all"),"lilac"),
      metric("В работе",counts.active,() => openBoard("active"),"moss"),
      metric("Завершено за 28 дней",total,() => document.querySelector("#completed-heading")?.focus(),"pearl"),
    );
    const grid = make("div",undefined,"dash-grid");
    grid.append(pipelinePanel(counts),queuePanel(active),completedPanel(weeks));
    regions[0].replaceChildren(metrics,grid);
  }

  function init(hooks) {
    api = hooks;
    tabs.forEach((tab,i) => tab.addEventListener("click",() => open(i,true)));
    open(0);
  }

  return {init,open,render};
})();
