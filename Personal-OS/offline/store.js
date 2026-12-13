document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  const source = "<!doctype html>\n" + document.documentElement.outerHTML;
  document.getElementById("offline-download").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([source], {type: "text/html;charset=utf-8"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "Personal-OS-Works.html";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  });

  const seed = JSON.parse(document.getElementById("offline-seed").textContent);
  const storageKey = "personal-os-works-v1";
  const priorities = ["low", "normal", "high"];
  const statuses = ["planned", "active", "done"];
  const retention = 30 * 86400000;
  let browserStorage = true;

  let state = seed;
  const notice = document.getElementById("offline-storage-note");
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const existing = JSON.parse(saved);
      if (!Array.isArray(existing.projects) || !Array.isArray(existing.personalTasks) || !Array.isArray(existing.events)) {
        throw new Error("Формат локальных данных неизвестен.");
      }
      state = existing;
    } else {
      localStorage.setItem(storageKey, JSON.stringify(state));
    }
  } catch {
    browserStorage = false;
    notice.hidden = false;
    notice.textContent = "Данные доступны до закрытия вкладки";
    notice.title = "Браузер ограничил локальное сохранение для этого файла";
  }

  function loadState() {
    if (browserStorage) {
      const stored = localStorage.getItem(storageKey);
      if (stored) state = JSON.parse(stored);
    }
    const next = structuredClone(state);
    const cutoff = Date.now() - retention;
    const expired = entry => entry.deleted_at && Date.parse(entry.deleted_at) <= cutoff;
    let removed = false;
    next.projects = next.projects.filter(project => {
      if (expired(project)) {
        removed = true;
        return false;
      }
      const tasks = project.tasks.filter(task => !expired(task));
      if (tasks.length !== project.tasks.length) removed = true;
      project.tasks = tasks;
      return true;
    });
    if (removed) saveState(next);
    return next;
  }

  function saveState(next) {
    if (browserStorage) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        throw new Error("Браузер не смог сохранить изменения. Проверь доступное место.");
      }
    }
    state = next;
  }

  function field(value, name, maxLength, required = true) {
    if (typeof value !== "string") throw new Error("Поле «" + name + "» должно быть текстом.");
    const clean = value.trim();
    if (required && !clean) throw new Error("Заполни поле «" + name + "».");
    if ([...clean].length > maxLength) throw new Error("Сократи поле «" + name + "» до " + maxLength + " символов.");
    return clean;
  }

  function dates(value, required = false) {
    if (!value && !required) return null;
    const parsed = new Date(value + "T00:00:00Z");
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) {
      throw new Error("Укажи корректную дату.");
    }
    return value;
  }

  function priority(value) {
    if (!priorities.includes(value)) throw new Error("Выбери допустимый приоритет.");
    return value;
  }

  function locate(records, id, error) {
    const record = records.find(item => item.id === id);
    if (!record) throw new Error(error);
    return record;
  }

  function planning(next, kind, method, id, data) {
    const isTask = kind === "personal-tasks";
    const records = isTask ? next.personalTasks : next.events;
    if (method === "GET" && !id) return records;
    if (method === "DELETE" && id) {
      const index = records.findIndex(record => record.id === id);
      if (index >= 0) records.splice(index, 1);
      return {id};
    }
    if (method === "PATCH" && isTask && id) {
      if (typeof data.done !== "boolean") throw new Error("Укажи статус выполнения задачи.");
      const task = locate(records, id, "Задача не найдена.");
      task.done = +data.done;
      return task;
    }
    if (method === "GET" && id) return locate(records, id, "Запись не найдена.");
    if (!(method === "POST" && !id) && !(method === "PUT" && id)) {
      throw new Error("Действие с записью недоступно.");
    }

    const key = id || data.id;
    if (typeof key !== "string" || !/^[0-9a-f-]{36}$/.test(key)) throw new Error("Некорректный идентификатор записи.");
    const fields = {
      title: field(data.title ?? "", "Название", 160),
      description: field(data.description ?? "", "Описание", 600, false)
    };
    if (isTask) {
      fields.due_date = dates(data.due_date);
      fields.priority = priority(data.priority ?? "normal");
    } else {
      fields.event_date = dates(data.event_date, true);
      if (data.event_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.event_time)) {
        throw new Error("Укажи корректное время.");
      }
      fields.event_time = data.event_time || null;
    }
    if (method === "PUT") return Object.assign(locate(records, key, "Запись не найдена."), fields);
    const existing = records.find(item => item.id === key);
    if (existing) {
      if (Object.keys(fields).every(key => existing[key] === fields[key])) return existing;
      throw new Error("Запись с этим идентификатором уже сохранена.");
    }
    if (isTask && data.source_id) {
      locate(next.inbox, data.source_id, "Исходное сообщение не найдено.");
      const linkedTask = records.find(task => task.source_id === data.source_id);
      if (linkedTask) return linkedTask;
      fields.source_id = data.source_id;
    }
    const record = {id: key, ...fields, ...(isTask ? {done:0} : {})};
    records.push(record);
    return record;
  }

  function projectView(project) {
    return {...project,tasks:project.tasks.filter(task => !task.deleted_at)};
  }

  function trashView(next) {
    const expires = record => ({
      id:record.id,title:record.title,deleted_at:record.deleted_at,
      expires_at:new Date(Date.parse(record.deleted_at) + retention).toISOString(),
    });
    return {
      projects:next.projects.filter(project => project.deleted_at).map(expires),
      tasks:next.projects.filter(project => !project.deleted_at).flatMap(project =>
        project.tasks.filter(task => task.deleted_at).map(task => ({...expires(task),project_title:project.title}))),
    };
  }

  function projects(next, method, id, operation, data) {
    const now = new Date().toISOString();
    if (method === "GET" && !id) {
      return next.projects.filter(project => !project.deleted_at).map(projectView)
        .sort((a,b) => a.archived-b.archived || b.id-a.id);
    }
    if (method === "POST" && !id) {
      const project = {id: next.nextProject++, archived: 0, updated_at: now, finished_at: null, tasks: []};
      setProjectFields(project, data, now);
      next.projects.push(project);
      return {id: project.id};
    }
    const project = locate(next.projects, Number(id), "Проект не найден.");
    if (method === "POST" && operation === "trash") {
      project.deleted_at ??= now;
      return {id:project.id};
    }
    if (method === "POST" && operation === "restore" && project.deleted_at) {
      delete project.deleted_at;
      return {id:project.id};
    }
    if (project.deleted_at) throw new Error("Проект находится в удалённых.");
    if (method === "GET" && !operation) return projectView(project);
    if (method === "POST" && operation === "unarchive") {
      project.archived = 0;
      return {id:project.id};
    }
    if (method === "DELETE" && !operation) {
      if (project.status !== "done" && !project.archived) {
        throw new Error("В архив можно перенести только завершённый проект.");
      }
      project.archived = 1;
      return {archived: true};
    }
    if (project.archived) throw new Error("Проект в архиве.");
    if (method === "PUT" && !operation) {
      setProjectFields(project, data, now);
      return {id: project.id};
    }
    if (method === "POST" && operation === "tasks") {
      const task = {id: next.nextTask++, project_id: project.id, title: field(data.title ?? "", "Название", 80),
        priority: priority(data.priority ?? "normal"), done: 0, completed_at: null};
      project.tasks.push(task);
      project.updated_at = now;
      return {id: task.id};
    }
    throw new Error("Действие с проектом недоступно.");
  }

  function setProjectFields(project, data, now) {
    const status = data.status ?? "planned";
    if (!statuses.includes(status)) throw new Error("Выбери доступный статус.");
    const finishedAt = status === "done" ? (project.finished_at ?? now) : null;
    Object.assign(project, {
      title: field(data.title ?? "", "Название", 80),
      description: field(data.description ?? "", "Описание", 600, false),
      status, updated_at: now, finished_at: finishedAt
    });
  }

  function projectTask(next, method, id, operation, data) {
    const project = next.projects.find(item => !item.deleted_at && item.tasks.some(task => task.id === id));
    if (!project) throw new Error("Задача не найдена.");
    const task = project.tasks.find(item => item.id === id);
    if (method === "POST" && operation === "restore" && task.deleted_at) {
      delete task.deleted_at;
      project.updated_at = new Date().toISOString();
      return {id};
    }
    if (project.archived) throw new Error("Проект в архиве.");
    if (method === "DELETE" && !operation) {
      task.deleted_at ??= new Date().toISOString();
      project.updated_at = task.deleted_at;
      return {id};
    }
    if (task.deleted_at) throw new Error("Задача находится в удалённых.");
    if (method === "POST" && operation === "complete") {
      const alreadyCompleted = Boolean(task.done);
      if (!alreadyCompleted) {
        task.done = 1;
        task.completed_at = new Date().toISOString();
        project.updated_at = task.completed_at;
      }
      return {done: true, already_completed: alreadyCompleted};
    }
    if (method === "PATCH" && !operation) {
      task.priority = priority(data.priority);
      project.updated_at = new Date().toISOString();
      return {id, priority: task.priority};
    }
    throw new Error("Действие с задачей недоступно.");
  }

  function saveInboxItem(next, data) {
    if (!["mail","message"].includes(data.kind)) throw new Error("Выбери источник.");
    const item = {
      id: crypto.randomUUID(),
      kind: data.kind,
      title: field(data.title, "Тема", 160),
      author: field(data.author, "Отправитель", 120, false),
      text: field(data.text, "Текст", 8000),
      url: field(data.url, "Ссылка", 2048, false),
    };
    if (item.url) {
      let url;
      try { url = new URL(item.url); } catch {
        throw new Error("Вставь полную ссылку на письмо или сообщение.");
      }
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
        throw new Error("Ссылка должна начинаться с https:// или http://.");
      }
      item.url = url.href;
    }
    item.opened = 0;
    next.inbox.push(item);
    return item;
  }

  window.offlineInboxItems = () => {
    const {inbox, personalTasks} = loadState();
    const taskBySource = new Map(personalTasks.filter(task => task.source_id)
      .map(task => [task.source_id, task.id]));
    return inbox.map(item => ({opened:1, ...item, taskId:taskBySource.get(item.id)})).reverse();
  };

  window.offlineRequest = async (path, method = "GET", data = {}) => {
    const next = loadState();
    const planningPath = /^\/api\/(personal-tasks|events)(?:\/([^/]+))?$/.exec(path);
    const projectPath = /^\/api\/projects(?:\/(\d+)(?:\/(tasks|trash|restore|unarchive))?)?$/.exec(path);
    const taskPath = /^\/api\/tasks\/(\d+)(?:\/(complete|restore))?$/.exec(path);
    let result;
    if (path === "/api/trash" && method === "GET") return trashView(next);
    if (path === "/api/inbox" && method === "GET") return window.offlineInboxItems();
    const opening = /^\/api\/inbox\/([^/]+)\/open$/.exec(path);
    if (opening && method === "POST") {
      const item = locate(next.inbox, opening[1], "Письмо не найдено.");
      item.opened = 1;
      result = {...item, taskId:next.personalTasks.find(t => t.source_id === item.id)?.id};
    } else if (path === "/api/inbox" && method === "POST") result = saveInboxItem(next, data);
    else if (planningPath) result = planning(next, planningPath[1], method, planningPath[2], data);
    else if (projectPath) result = projects(next, method, projectPath[1], projectPath[2], data);
    else if (taskPath) result = projectTask(next, method, Number(taskPath[1]), taskPath[2], data);
    else throw new Error("Раздел недоступен в автономной версии.");
    if (method !== "GET") saveState(next);
    return result;
  };

  window.offlineProjectsRoute = () => /^#projects(?:\/|$)/.test(location.hash);
  function syncView() {
    const showProjects = window.offlineProjectsRoute();
    document.getElementById("offline-home").hidden = showProjects;
    document.getElementById("offline-projects").hidden = !showProjects;
    document.getElementById("offline-home-style").media = showProjects ? "not all" : "all";
    document.getElementById("offline-project-style").media = showProjects ? "all" : "not all";
    if (showProjects) document.title = "Мои проекты — Personal OS";
  }
  window.addEventListener("hashchange", syncView);
  syncView();
});
