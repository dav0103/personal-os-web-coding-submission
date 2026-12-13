"use strict";

const projectsArea = document.querySelector("#projects");
const boardStatus = document.querySelector("#board-status");
const retry = document.querySelector("#retry");
const editor = document.querySelector("#editor");
const form = document.querySelector("#project-form");
const formStatus = document.querySelector("#form-status");
const submitProject = form.querySelector("[type=submit]");
const closeEditor = document.querySelector("#cancel");
const detail = document.querySelector("#project-detail");
const detailContent = document.querySelector("#detail-content");
const projectSearch = document.querySelector("#project-search");
const projectSort = document.querySelector("#project-sort");
const viewTabs = {table:document.querySelector("#view-table"),cards:document.querySelector("#view-cards")};
const projectPages = document.querySelector("#project-pages");
const trashItems = document.querySelector("#trash-items");
const trashPages = document.querySelector("#trash-pages");
const collator = new Intl.Collator("ru", {numeric:true,sensitivity:"base"});
const priorityRank = {high:0,normal:1,low:2};
const statusRank = {planned:0,active:1,done:2};
const pageSize = 10;
const layoutKey = globalThis.offlineProjectsRoute ? "personal-os-works-layout-v1" : "personal-os.2.3";
const statusNames = {planned: "Планирую", active: "В работе", done: "Готово"};
const priorityNames = {normal: "Обычный", high: "Высокий", low: "Низкий"};
const completionFormat = new Intl.DateTimeFormat("ru-RU", {dateStyle: "short", timeStyle: "short"});
let projects = [];
let filter = "all";
let editing = null;
let loadSequence = 0;
let listView = "table";
let section = "overview";
let projectPage = 0;
let trashPage = 0;
let selectedProjectId = null;
let taskPage = 0;
let taskQuery = "";
let taskPriority = "all";
let taskOrder = "priority";

try {
  const saved = JSON.parse(localStorage.getItem("personal-os-project-view") || "{}");
  if (Object.hasOwn(viewTabs, saved.view)) listView = saved.view;
  if ([...projectSort.options].some(option => option.value === saved.sort)) projectSort.value = saved.sort;
  const theme = JSON.parse(localStorage.getItem(layoutKey) || "{}").theme;
  if (theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.dataset.theme = "dark";
  }
} catch {
  // The defaults still work if storage is unavailable.
}

function element(tag, text, style) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (style) node.className = style;
  return node;
}

function status(node, text, error = false) {
  node.textContent = text;
  node.classList.toggle("error", error);
}

async function request(path, method = "GET", data) {
  let response;
  try {
    response = await fetch(path, {method, headers: method === "GET" ? {} : {
      "Content-Type": "application/json",
    }, body: method === "GET" ? undefined : JSON.stringify(data ?? {}), signal: AbortSignal.timeout(8000)});
  } catch {
    throw new Error("Сервер недоступен. Проверь, что он запущен, и повтори.");
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("Сервер вернул неожиданный ответ. Повтори действие чуть позже.");
  }
  if (!response.ok) throw new Error(result.error || "Не удалось выполнить действие.");
  return result;
}

function action(label, callback) {
  const button = element("button", label, "secondary");
  button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await callback();
    } catch (error) {
      feedback(error.message, true);
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

function showEditor(project = null) {
  editing = project;
  form.reset();
  if (project) for (const key of ["title", "description", "status"]) form.elements[key].value = project[key];
  document.querySelector("#form-heading").textContent = project ? "Редактировать проект" : "Новый проект";
  status(formStatus, "");
  editor.showModal();
}

function prioritySelect(label, value = "normal") {
  const select = element("select");
  select.setAttribute("aria-label", label);
  for (const [key, name] of Object.entries(priorityNames)) {
    const option = element("option", name);
    option.value = key;
    select.append(option);
  }
  select.value = value;
  return select;
}

function feedback(message, error = false) {
  status(detail.open ? document.querySelector("#detail-status") : boardStatus, message, error);
}

function rememberProjectView() {
  try {
    localStorage.setItem("personal-os-project-view", JSON.stringify({view:listView,sort:projectSort.value}));
  } catch {
    // Preferences are optional.
  }
}

function normalizeQuery(value) {
  return value.trim().toLocaleLowerCase("ru");
}

function pageItems(items, page, nav, setPage) {
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  const current = Math.max(0, Math.min(last, page));
  nav.replaceChildren();
  if (last > 0) {
    const prev = action("←", () => setPage(current - 1));
    const next = action("→", () => setPage(current + 1));
    prev.setAttribute("aria-label", "Предыдущая страница");
    next.setAttribute("aria-label", "Следующая страница");
    prev.disabled = current === 0;
    next.disabled = current === last;
    nav.append(prev, element("span", `${current * pageSize + 1}–${Math.min(items.length, (current + 1) * pageSize)} из ${items.length}`), next);
  }
  return {current,items:items.slice(current * pageSize, (current + 1) * pageSize)};
}

function taskSummary(project) {
  const done = project.tasks.filter(task => task.done).length;
  return {done,total:project.tasks.length,ratio:project.tasks.length ? done/project.tasks.length : 0};
}

function projectProgress(project) {
  const {done,total} = taskSummary(project);
  const summary = element("div", "", "project-progress");
  const bar = element("progress");
  bar.max = Math.max(1,total);
  bar.value = done;
  bar.setAttribute("aria-label", "Выполнение задач");
  summary.append(element("span", `${done} из ${total}`), bar);
  return summary;
}

function projectTag(project) {
  return element("span", project.archived ? "В архиве" : statusNames[project.status],
    "tag " + (project.archived ? "archived" : project.status));
}

function projectButton(project) {
  const button = action(project.title, () => openDetail(project.id));
  button.classList.add("project-name");
  button.setAttribute("aria-label", `Открыть проект «${project.title}»`);
  return button;
}

function isoDate(value) {
  if (!value) return null;
  const iso = value.includes("T") ? value : value.replace(" ", "T") + "Z";
  const result = new Date(iso);
  return Number.isNaN(result.getTime()) ? null : result;
}

function projectCard(project) {
  const node = element("article", "", "card");
  node.id = "project-" + project.id;
  const header = element("div", "", "card-title");
  const heading = element("h2");
  heading.append(projectButton(project));
  header.append(heading, projectTag(project));
  node.append(header, projectProgress(project));
  const when = isoDate(project.updated_at);
  if (when) node.append(element("small", `Изменён ${when.toLocaleDateString("ru-RU")}`, "muted"));
  return node;
}

function projectTable(items) {
  const table = element("table", "", "project-table");
  const header = element("tr");
  const headings = ["Проект","Статус","Задачи","Изменён"];
  headings.forEach(label => {
    const cell = element("th", label);
    cell.scope = "col";
    header.append(cell);
  });
  const head = element("thead");
  head.append(header);
  const body = element("tbody");
  for (const project of items) {
    const row = element("tr");
    row.id = "project-" + project.id;
    const name = element("td");
    name.append(projectButton(project));
    const state = element("td");
    state.append(projectTag(project));
    const progress = element("td");
    progress.append(projectProgress(project));
    const when = isoDate(project.updated_at);
    row.append(name, state, progress, element("td", when?.toLocaleDateString("ru-RU") ?? "—", "modified"));
    body.append(row);
  }
  table.append(head,body);
  return table;
}

function render() {
  const search = normalizeQuery(projectSearch.value);
  const shown = projects.filter(project => (filter === "archived" ? project.archived :
    !project.archived && (filter === "all" || project.status === filter)) &&
    (!search || normalizeQuery(project.title + " " + (project.description ?? "")).includes(search)));
  const byRecent = (a,b) => (+isoDate(b.updated_at) - +isoDate(a.updated_at)) || b.id-a.id;
  const sorts = {
    recent:byRecent, name:(a,b) => collator.compare(a.title,b.title),
    status:(a,b) => statusRank[a.status]-statusRank[b.status] || collator.compare(a.title,b.title),
    progress:(a,b) => taskSummary(b).ratio-taskSummary(a).ratio || byRecent(a,b),
  };
  shown.sort(sorts[projectSort.value] ?? byRecent);
  const page = pageItems(shown,projectPage,projectPages,next => { projectPage = next; render(); });
  projectPage = page.current;
  for (const [view,button] of Object.entries(viewTabs)) button.setAttribute("aria-pressed", String(view === listView));
  projectsArea.classList.toggle("card-grid",listView === "cards" && Boolean(page.items.length));
  projectsArea.replaceChildren(...(!page.items.length ? [element("p", "Проекты не найдены.", "empty-list")] :
    listView === "cards" ? page.items.map(projectCard) : [projectTable(page.items)]));
}

function taskRow(task, project) {
  const item = element("li");
  item.append(element("span", task.title, "task-name"));
  const controls = element("div", "", "task-controls");
  if (project.archived || task.source_id) {
    controls.append(element("span", priorityNames[task.priority], "tag"));
  } else {
    const priority = prioritySelect(`Приоритет задачи «${task.title}»`, task.priority);
    priority.addEventListener("change", async () => {
      priority.disabled = true;
      try {
        await request(`/api/tasks/${task.id}`, "PATCH", {priority:priority.value});
        await load("Приоритет сохранён.");
      } catch (error) {
        priority.value = task.priority;
        feedback(error.message, true);
      } finally {
        priority.disabled = false;
      }
    });
    controls.append(priority);
  }
  if (task.done) {
    controls.append(element("span", "Готово", "tag done"));
    const when = isoDate(task.completed_at);
    if (when) {
      const date = element("time", completionFormat.format(when), "completed-time");
      date.dateTime = when.toISOString();
      date.setAttribute("aria-label", `Завершено ${date.textContent}`);
      controls.append(date);
    }
  } else if (!project.archived) {
    controls.append(action("Завершить", async () => {
      if (task.source_id) await request(`/api/personal-tasks/${task.id}`, "PATCH", {done:true});
      else await request(`/api/tasks/${task.id}/complete`, "POST");
      await load("Задача завершена.");
    }));
  }
  if (!project.archived) {
    const remove = action("Удалить", async () => {
      if (!confirm(`Переместить задачу «${task.title}» в удалённые?`)) return;
      if (task.source_id) await request(`/api/projects/${project.id}/inbox-tasks/${task.id}/trash`, "POST");
      else await request(`/api/tasks/${task.id}`, "DELETE");
      await load("Задача перемещена в удалённые.");
    });
    remove.setAttribute("aria-label", `Удалить задачу «${task.title}»`);
    remove.classList.add("danger");
    controls.append(remove);
  }
  item.append(controls);
  return item;
}

function taskForm(project) {
  const form = element("form", "", "task-entry");
  const title = element("input");
  title.required = true;
  title.maxLength = 80;
  title.placeholder = "Новая задача";
  title.setAttribute("aria-label", "Название задачи");
  const add = element("button", "Добавить");
  add.type = "submit";
  const priority = prioritySelect("Приоритет новой задачи");
  form.append(title,priority,add);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    add.disabled = true;
    try {
      await request(`/api/projects/${project.id}/tasks`, "POST", {title:title.value,priority:priority.value});
      taskQuery = "";
      taskPage = 0;
      taskPriority = "all";
      taskOrder = "recent";
      await load("Задача добавлена.");
    } catch (error) {
      feedback(error.message,true);
    } finally {
      add.disabled = false;
    }
  });
  return form;
}

function taskList(project) {
  const search = element("input");
  search.type = "search";
  search.placeholder = "Найти задачу";
  search.setAttribute("aria-label", "Найти задачу");
  search.value = taskQuery;
  const priority = element("select");
  priority.id = "task-priority-filter";
  priority.setAttribute("aria-label", "Фильтр задач по приоритету");
  const selectOptions = (select, options, value) => {
    for (const [key,label] of options) {
      const option = element("option", label);
      option.value = key;
      select.append(option);
    }
    select.value = value;
  };
  selectOptions(priority,[["all","Любой приоритет"],...Object.entries(priorityNames)],taskPriority);
  const sort = element("select");
  sort.setAttribute("aria-label", "Сортировка задач");
  selectOptions(sort,[["priority","Открытые и по приоритету"],["recent","Сначала новые"],["name","По названию"]],taskOrder);
  const toolbar = element("div", "", "task-toolbar");
  toolbar.append(search,priority,sort);
  const tasks = element("ul", "", "tasks");
  const pages = element("div", "", "pages");
  pages.setAttribute("aria-label", "Страницы задач");
  function paint() {
    const query = normalizeQuery(taskQuery);
    const matching = project.tasks.filter(task => (taskPriority === "all" || task.priority === taskPriority) &&
      normalizeQuery(task.title).includes(query));
    const sorters = {
      recent:(a,b) => project.tasks.indexOf(b)-project.tasks.indexOf(a),
      name:(a,b) => collator.compare(a.title,b.title),
      priority:(a,b) => Number(a.done)-Number(b.done) || priorityRank[a.priority]-priorityRank[b.priority] || collator.compare(String(a.id),String(b.id)),
    };
    matching.sort(sorters[taskOrder]);
    const page = pageItems(matching,taskPage,pages,next => {taskPage = next; paint();});
    taskPage = page.current;
    tasks.replaceChildren(...(page.items.length ? page.items.map(task => taskRow(task,project)) :
      [element("li", project.tasks.length ? "Задачи не найдены." : "Задач пока нет.", "empty-list")]));
  }
  search.addEventListener("input", () => {taskQuery = search.value; taskPage = 0; paint();});
  priority.addEventListener("change", () => {taskPriority = priority.value; taskPage = 0; paint();});
  sort.addEventListener("change", () => {taskOrder = sort.value; taskPage = 0; paint();});
  paint();
  return [toolbar,tasks,pages];
}

function projectActions(project) {
  const actions = element("div", "", "actions detail-actions");
  const mutate = async (tail, method, success) => {
    await request(`/api/projects/${project.id}${tail}`, method);
    await load(success);
  };
  if (project.archived) {
    actions.append(action("Вернуть из архива", () => mutate("/unarchive","POST","Проект возвращён из архива.")));
  } else {
    actions.append(action("Изменить", () => showEditor(project)));
    if (project.status === "done") actions.append(action("В архив", () =>
      mutate("","DELETE","Проект перенесён в архив.")));
  }
  const remove = action("Удалить проект", async () => {
    if (!confirm(`Переместить проект «${project.title}» и его задачи в удалённые?`)) return;
    await mutate("/trash","POST","Проект перемещён в удалённые.");
  });
  remove.classList.add("danger");
  actions.append(remove);
  return actions;
}

function renderDetail(project) {
  const title = element("h2", project.title);
  title.id = "detail-heading";
  const head = element("header", "", "detail-header");
  const close = action("Закрыть", () => detail.close());
  head.append(title,close);
  const body = element("div", "", "detail-body");
  body.append(projectTag(project));
  if (project.description) body.append(element("p", project.description, "muted"));
  const {done,total} = taskSummary(project);
  body.append(element("h3", `Задачи: ${done} из ${total}`), projectActions(project));
  const state = element("p", "");
  state.id = "detail-status";
  state.setAttribute("role","status");
  body.append(state);
  if (!project.archived) body.append(taskForm(project));
  body.append(...taskList(project));
  detailContent.replaceChildren(head,body);
}

function openDetail(id) {
  const selected = projects.find(project => project.id === Number(id));
  if (!selected) {
    feedback("Проект не найден.", true);
    return;
  }
  selectedProjectId = selected.id;
  taskPage = 0;
  taskQuery = "";
  taskPriority = "all";
  taskOrder = "priority";
  renderDetail(selected);
  if (!detail.open) detail.showModal();
}

async function renderTrash() {
  const data = await request("/api/trash");
  const records = [
    ...data.projects.map(project => ({...project,kind:"projects",subtitle:"Проект"})),
    ...data.tasks.map(task => ({...task,kind:task.kind ?? "tasks",subtitle:`Задача · ${task.project_title}`})),
  ].sort((a,b) => (+isoDate(b.deleted_at)-+isoDate(a.deleted_at)));
  function paint() {
    const page = pageItems(records,trashPage,trashPages,next => {trashPage = next; paint();});
    trashPage = page.current;
    const list = element("ul", "", "trash-list");
    for (const record of page.items) {
      const row = element("li");
      const summary = element("div");
      summary.append(element("strong",record.title),element("small",record.subtitle,"muted"));
      const expires = isoDate(record.expires_at);
      const date = element("small", expires ? `До ${completionFormat.format(expires)}` : "", "muted");
      const restore = action("Восстановить", async () => {
        await request(`/api/${record.kind}/${record.id}/restore`,"POST");
        await load("Запись восстановлена.");
      });
      restore.setAttribute("aria-label", `Восстановить «${record.title}»`);
      row.append(summary,date,restore);
      list.append(row);
    }
    trashItems.replaceChildren(page.items.length ? list : element("p", "Удалённых записей нет.", "empty-list"));
  }
  paint();
}

async function load(success = "") {
  const sequence = ++loadSequence;
  feedback("Загружаем проекты…");
  retry.hidden = true;
  try {
    const fresh = await request("/api/projects");
    if (sequence !== loadSequence) return;
    projects = fresh;
    const current = detail.open && projects.find(project => project.id === selectedProjectId);
    if (current) renderDetail(current);
    else if (detail.open) detail.close();
    render();
    globalThis.studioDashboard.render(projects);
    if (section === "trash") await renderTrash();
    if (sequence === loadSequence) feedback(success);
  } catch (error) {
    if (sequence !== loadSequence) return;
    feedback(error.message, true);
    retry.hidden = false;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitProject.disabled) return;
  submitProject.disabled = true;
  closeEditor.disabled = true;
  const wasEditing = Boolean(editing);
  status(formStatus, "Сохраняем…");
  try {
    await request(editing ? `/api/projects/${editing.id}` : "/api/projects", editing ? "PUT" : "POST",
      Object.fromEntries(new FormData(form)));
    editor.close();
    if (!wasEditing) {
      projectSearch.value = "";
      globalThis.studioDashboard.open(1);
      chooseFilter("all");
    }
    await load(wasEditing ? "Изменения сохранены." : "Проект создан.");
  } catch (error) {
    status(formStatus, error.message, true);
  } finally {
    submitProject.disabled = false;
    closeEditor.disabled = false;
  }
});
document.querySelector("#add").addEventListener("click", () => showEditor());
closeEditor.addEventListener("click", () => editor.close());
editor.addEventListener("cancel", (event) => {
  if (submitProject.disabled) event.preventDefault();
});
retry.addEventListener("click", () => load());
function chooseFilter(key) {
  filter = key;
  projectPage = 0;
  for (const button of document.querySelectorAll("#filters button[data-filter]")) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === key));
  }
  render();
}
document.querySelector("#filters").addEventListener("click", event => {
  const selected = event.target.closest("button[data-filter]");
  if (selected) chooseFilter(selected.dataset.filter);
});
projectSearch.addEventListener("input", () => {projectPage = 0; render();});
projectSort.addEventListener("change", () => {projectPage = 0; rememberProjectView(); render();});
for (const [view,button] of Object.entries(viewTabs)) button.addEventListener("click", () => {
  listView = view;
  rememberProjectView();
  render();
});

globalThis.studioDashboard.init({
  openBoard(stage, id) {
    projectSearch.value = "";
    chooseFilter(stage);
    if (id) openDetail(id);
  },
  selectSection(index) {
    section = ["overview","board","trash"][index];
    if (section === "trash") load();
  },
});

function projectHash() {
  return globalThis.offlineProjectsRoute ? "#" + (location.hash.split("/")[1] ?? "") : location.hash;
}

editor.addEventListener("close", () => {
  if (projectHash() === "#new-project") {
    history.replaceState(null, "", globalThis.offlineProjectsRoute ? "#projects" : location.pathname + location.search);
  }
});

function openProjectRoute() {
  const hash = projectHash();
  if (hash === "#new-project") {
    globalThis.studioDashboard.open(1);
    if (!editor.open) showEditor();
    return;
  }
  if (hash === "#trash") {
    globalThis.studioDashboard.open(2);
    return;
  }
  const target = /^#project-([0-9]{1,15})$/.exec(hash)?.[1];
  const stage = /^#stage-(all|planned|active|done|archived)$/.exec(hash)?.[1];
  if (!target && !stage) {
    if (globalThis.offlineProjectsRoute) globalThis.studioDashboard.open(0);
    return;
  }
  const archived = target && projects.find(project => project.id === Number(target))?.archived;
  globalThis.studioDashboard.open(1);
  chooseFilter(stage ?? (archived ? "archived" : "all"));
  if (target) openDetail(target);
}

function refreshProjectRoute() {
  if (globalThis.offlineProjectsRoute && !globalThis.offlineProjectsRoute()) {
    if (editor.open) editor.close();
    if (detail.open) detail.close();
    return;
  }
  load().then(() => {
    if (!globalThis.offlineProjectsRoute || globalThis.offlineProjectsRoute()) openProjectRoute();
  });
}

refreshProjectRoute();
globalThis.addEventListener("hashchange", refreshProjectRoute);
