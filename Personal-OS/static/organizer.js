const inboxKinds = {
  mail: {label:"Почта", noun:"письмо", icon:"mail", tone:"pink"},
  message: {label:"Сообщения", noun:"сообщение", icon:"inbox", tone:"mint"},
};

function inboxShortcuts() {
  return `<div class="inbox-shortcuts">${Object.entries(inboxKinds).map(([kind, info]) =>
    `<a class="source-note inbox-shortcut" href="#inbox/${kind}">
      <span class="nav-icon" data-tone="${info.tone}">${icon(info.icon)}</span><span><strong>${info.label}</strong><small>${mailSummary((model.inbox.items ?? []).filter(i => i.kind === kind))}</small></span>
    </a>`).join("")}</div>`;
}

let inboxFilter = "all";
function inboxView() {
  const items = (model.inbox.items ?? []);
  const current = location.hash.split("/")[1];
  return `<header class="page-title"><h1>Входящие</h1></header>
    <div class="filters" role="group" aria-label="Фильтры входящих">
      ${Object.entries({all:"Все",fresh:"Новые",opened:"Разобранные"}).map(([key,title]) =>
        `<button type="button" class="filter" data-action="inbox-filter:${key}" aria-pressed="${inboxFilter===key}">${title}</button>`).join("")}
    </div>
    <div class="inbox-columns">${Object.entries(inboxKinds).map(([kind, info]) => {
      if (Object.hasOwn(inboxKinds, current) && current !== kind) return "";
      const entries = items.filter(item => item.kind === kind);
      return `<section class="pad-block inbox-list">
        <div class="inbox-heading"><h2>${info.label}</h2>
          <div class="toolbar">
            ${kind === "mail" && !globalThis.offlineProjectsRoute ? button("inbox-import","Импорт .eml","mail","text-button") : ""}
            ${button("inbox-add:"+kind,"Добавить "+info.noun,"plus","text-button")}
          </div>
        </div>
        <p class="mail-summary" role="status">${mailSummary(entries)}</p>
        ${entries.filter(item => inboxFilter==="all" || Boolean(item.opened)===(inboxFilter==="opened")).map(item => `<button class="inbox-entry" data-opened="${Boolean(item.opened)}" type="button" data-action="inbox-open:${item.id}">
          <span class="nav-icon" data-tone="${info.tone}">${icon(info.icon)}</span>
          <span><strong>${esc(item.title)}</strong><small>${item.author ? esc(item.author)+" · " : ""}${!item.opened ? '<b class="fresh-task">Новое</b>' : item.taskId ? "Разобрано · Задача создана" : "Разобрано · Без задачи"}</small></span>
          ${icon("right")}
        </button>`).join("") || '<p class="empty">Пока пусто</p>'}
      </section>`;
    }).join("")}</div>`;
}

function inboxForm(kind) {
  const info = inboxKinds[kind];
  if (!info) return;
  showPanel("Добавить "+info.noun, `<form class="fields" data-form="inbox" data-kind="${kind}">
    <label>Тема<input name="title" required maxlength="160"></label>
    <label>Отправитель<input name="author" maxlength="120"></label>
    <label>Текст<textarea name="text" required rows="5" maxlength="8000"></textarea></label>
    <label>Ссылка на оригинал<input name="url" type="url" maxlength="2048" placeholder="https://"></label>
    <p class="form-status error" role="status"></p>
    <div class="form-actions"><button class="button primary" type="submit">Сохранить</button></div>
  </form>`);
}

async function submitInbox(form) {
  const data = Object.fromEntries(new FormData(form));
  setFormBusy(form,true);
  try {
    const item = await request("/api/inbox","POST",{...data,kind:form.dataset.kind});
    replaceRecord("inbox",item);
    if (!model.inbox.items) await loadFeed("inbox");
    openInboxItem(item.id);
  } catch (error) {
    form.querySelector(".form-status").textContent = error.message;
  } finally {
    setFormBusy(form,false);
  }
}

function inboxImportForm() {
  showPanel("Импорт письма", `<form class="fields" data-form="inbox-import">
    <label>Файл письма<input name="mail" type="file" accept=".eml,message/rfc822" required></label>
    <p class="muted">Файл .eml до 1 МБ. Во входящих сохраняется текст письма.</p>
    <p class="form-status error" role="status"></p>
    <div class="form-actions"><button class="button primary" type="submit">Импортировать</button></div>
  </form>`);
}

async function importInboxMail(form) {
  const file = form.elements.mail.files[0];
  const status = form.querySelector(".form-status");
  if (!file || !file.name.toLowerCase().endsWith(".eml") || file.size > 1024 * 1024) {
    status.textContent = "Выбери файл .eml до 1 МБ.";
    return;
  }
  setFormBusy(form,true);
  status.textContent = "";
  try {
    const response = await fetch("/api/inbox/import", {
      method:"POST", headers:{"Content-Type":"message/rfc822"}, body:file, signal:AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    inboxFilter = "all";
    await loadFeed("inbox");
    clearPanel();
    feedback(result.imported ? "Письмо добавлено во входящие." : "Это письмо уже есть во входящих.");
  } catch (error) {
    status.textContent = error.message || "Не удалось импортировать письмо.";
  } finally {
    setFormBusy(form,false);
  }
}

async function openInboxItem(id) {
  let item = (model.inbox.items ?? []).find(entry => entry.id === id);
  if (!item) return;
  if (!item.opened) {
    try {
      item = await request("/api/inbox/"+id+"/open","POST");
      replaceRecord("inbox",item);
      if (item.taskId) loadFeed("tasks");
    } catch (error) {
      feedback(error.message);
      return;
    }
  }
  const linked = item.taskId && model.tasks.items?.find(t => t.id === item.taskId);
  const info = inboxKinds[item.kind];
  const task = item.taskId ? button("inbox-task:"+id,"Открыть задачу","tasks","button") :
    button("inbox-task:"+id,"Создать задачу","plus","button");
  const original = item.url ? `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="button">Открыть оригинал</a>` : "";
  const schedule = item.kind === "message" ? button("inbox-event:"+id,"Добавить в календарь","calendar","button") : "";
  showPanel(item.title,`<p class="muted">${info.label}${item.author ? " · "+esc(item.author) : ""}</p>
    <p class="inbox-message">${esc(item.text)}</p>
    ${item.taskId ? `<div class="task-source"><small>Задача в планировании</small>
      ${linked ? `<strong>${esc(linked.title)}</strong>` : ""}
      ${linked?.description ? `<span class="mail-note">${esc(linked.description)}</span>` : ""}</div>` : ""}
    <div class="toolbar">${task}${original}${schedule}</div>`);
}

async function startInboxTask(id) {
  const item = (model.inbox.items ?? []).find(entry => entry.id === id);
  if (!item) return;
  if (item.taskId) {
    try {
      const task = await request("/api/personal-tasks/"+item.taskId);
      recordForm("tasks",task,true);
    } catch (error) {
      feedback(error.message);
    }
    return;
  }
  recordForm("tasks",null,true);
  const form = panelContent.querySelector("form");
  const [title, due, priority] = item.proposal || [item.title, "", "normal"];
  form.elements.title.value = title;
  form.elements.due_date.value = due || "";
  form.elements.priority.value = priority;
  form.querySelector(".form-status").insertAdjacentHTML("beforebegin", `
    <input type="hidden" name="source_id" value="${esc(id)}">${taskSource(id)}`);
}

function startInboxEvent(id) {
  const item = (model.inbox.items ?? []).find(entry => entry.id === id);
  if (!item) return;
  recordForm("events");
  panelContent.querySelector("form").elements.title.value = item.title;
}

function taskSource(id) {
  if (!id) return "";
  const item = (model.inbox.items ?? []).find(entry => entry.id === id);
  if (!item) return "";
  return `<div class="task-source">
    ${item.project ? `<strong>Проект · ${esc(item.project)}</strong>` : ""}
    <small>Источник · ${inboxKinds[item.kind].label}</small>
    ${button("inbox-source:"+id,esc(item.title),inboxKinds[item.kind].icon,"text-button")}
  </div>`;
}

function profileView() {
  return `<header class="page-title"><h1>Личный кабинет</h1></header>
    <section class="pad-block account-overview">
      <div class="account-identity"><span class="avatar" aria-hidden="true">${icon("user")}</span><h2>Мой профиль</h2></div>
      <div class="toolbar">${link("#settings","Оформление","settings","button")}</div>
    </section>`;
}

function mailSummary(entries) {
  const count = entries.filter(item => item.opened).length;
  return entries.length ? `Новые: ${entries.length-count} · Разобрано: ${count}` : "";
}

const seenKey = "personal-os.seen-tasks";
const seenTasks = new Set();
try {
  for (const id of JSON.parse(localStorage.getItem(seenKey) || "[]")) seenTasks.add(id);
} catch {}

function isNewTask(task) {
  return task.source_id && !task.done && !seenTasks.has(task.id);
}

function markSeen(id, seen = true) {
  if (seen) seenTasks.add(id);
  else seenTasks.delete(id);
  try { localStorage.setItem(seenKey, JSON.stringify([...seenTasks])); } catch {}
  refreshData(["tasks"]);
}

function notifications() {
  const fresh = (model.tasks.items ?? []).filter(isNewTask);
  const mail = (model.inbox.items ?? []).filter(item => item.kind === "mail");
  showPanel("Уведомления", `
    <h3>Почта</h3><p>${mailSummary(mail) || "Писем нет"}</p>
    ${(model.inbox.items ?? []).filter(i => !i.opened).map(i => button("inbox-open:"+i.id,esc(i.title),"inbox")).join("<br>")}
    <h3>Новые задачи · ${fresh.length}</h3>
    ${fresh.map(task => button("task:personal:"+task.id,esc(task.title),"tasks","text-button")).join("<br>")}
    ${!fresh.length ? '<p class="muted">Новых задач нет</p>' : ""}`);
}
