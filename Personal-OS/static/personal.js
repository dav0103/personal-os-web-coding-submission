"use strict";

const byId = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch =>
  ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[ch]));

const icons = {
  user:'<circle cx="12" cy="8" r="3.4"/><path d="M5 20v-1.3a5.2 5.2 0 0 1 5.2-5.2h3.6a5.2 5.2 0 0 1 5.2 5.2V20"/>',
  home:'<path d="M3 10.5 12 3l9 7.5V20H3z" /><path d="M10 15h4v5h-4z"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h.01m4 0h.01m4 0h.01m-8 3h.01m4 0h.01"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 12c5 3 13 3 18 0m-9 0v3"/>',
  tasks:'<path d="m4 6 2 2 3-4m3 3h8M4 13l2 2 3-4m3 3h8m-8 6h8"/><circle cx="6" cy="20" r="1"/>',
  inbox:'<path d="M5 5h14l2 10v4H3v-4z"/><path d="M3 14h5l2 2h4l2-2h5"/>',
  book:'<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15"/>',
  heart:'<path d="M12 20 4.7 13a5 5 0 1 1 7.3-6.8 5 5 0 1 1 7.3 6.8Z"/>',
  spark:'<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10C11 16 8 13 2 12c6-1 9-4 10-10Z"/>',
  wallet:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6m-5-2h.01"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  moon:'<path d="M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10Z"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 21h4"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  settings:'<path d="M5 6h14M5 12h14M5 18h14"/><circle cx="9" cy="6" r="2" fill="var(--nav)"/><circle cx="15" cy="12" r="2" fill="var(--nav)"/><circle cx="9" cy="18" r="2" fill="var(--nav)"/>',
  close:'<path d="m5 5 14 14m0-14L5 19"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  left:'<path d="m15 6-6 6 6 6"/>',
  open:'<path d="M6 18 18 6M8 6h10v10"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  chart:'<path d="M4 19V5m0 14h16m-11-3v-4m4 4V8m4 8v-6"/>',
  move:'<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3"/>',
};
const icon = name => `<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? icons.grid}</svg>`;
const decorate = area => area.querySelectorAll("[data-icon]").forEach(node => {
  node.innerHTML = icon(node.dataset.icon);
});

const widgets = {
  tasks:{label:"Мои задачи", icon:"tasks", sizes:["medium","wide","full"], note:"Личные и проектные задачи"},
  calendar:{label:"Календарь", icon:"calendar", sizes:["medium","wide","full"], note:"Даты и ближайшие события"},
  projects:{label:"Мои проекты", icon:"briefcase", sizes:["medium","wide","full"], note:"Статусы и прогресс проектов"},
  progress:{label:"Ритм дня", icon:"chart", sizes:["compact","medium","wide"], note:"Выполнение личных задач на сегодня"},
  sources:{label:"Входящие", icon:"inbox", sizes:["compact","medium","wide"], note:"Статус почты и сообщений"},
};
const sizes = {compact:"Компактный", medium:"Средний", wide:"Широкий", full:"На всю ширину"};
const priorities = {high:"Высокий", normal:"Обычный", low:"Низкий"};
const sections = {profile:"Личный кабинет", home:"Главная", planning:"Планирование", inbox:"Входящие", life:"Моя жизнь",
  settings:"Настройки", apps:"Приложения", notes:"База знаний", automation:"Автоматизации", assistant:"Помощник"};
const navDescriptions = {
  home:"Мой день", planning:"Календарь, события и задачи", inbox:"Почта и сообщения",
  life:"Все пространства", work:"Рабочие задачи и проекты", study:"Учёба, курсы и навыки",
  health:"Здоровье и тело", style:"Уход и гардероб", money:"Бюджет и расходы",
  apps:"Инструменты и сервисы",
};
const shortSpaceNames = {
  "Образование и развитие":"Учёба", "Здоровье и тело":"Здоровье", "Красота и стиль":"Стиль",
};
const statuses = {planned:"Планирую", active:"В работе", done:"Готово"};
const feeds = {
  inbox:{path:"/api/inbox", label:"входящие"},
  tasks:{path:"/api/personal-tasks", label:"личные задачи"},
  events:{path:"/api/events", label:"календарь"},
  projects:{path:"/api/projects", label:"проекты"},
};
const defaults = [
  ["tasks","wide"], ["calendar","medium"], ["projects","medium"], ["progress","compact"], ["sources","compact"],
].map(([type,size]) => ({id:type,type,size,hidden:false}));
const emptyFeed = () => ({items:null, state:"loading", sequence:0});
const clonedLayout = () => defaults.map(widget => ({...widget}));
const layoutKey = "personal-os.2.3";
const mediaTheme = matchMedia("(prefers-color-scheme: dark)");
const mediaCompact = matchMedia("(max-width: 1199px)");
const mediaMobile = matchMedia("(max-width: 700px)");
const railIsCompact = () => !mediaMobile.matches && (model.compact ?? mediaCompact.matches);
const today = () => calendarDate.key(new Date());
const fmt = (date, options) => calendarDate.from(date).toLocaleDateString("ru-RU", options);
const shortDate = date => fmt(date, {day:"numeric",month:"short"});
const normalized = input => input.trim().toLocaleLowerCase("ru");
const model = {
  theme:"light", compact:null, layout:clonedLayout(), spaces:structuredClone(initialSpaces), dates:[], calendarSelection:null,
  inbox:emptyFeed(), tasks:emptyFeed(), events:emptyFeed(), projects:emptyFeed(),
  draft:null, activeFilter:"open", planMode:"list", showHidden:false, pending:new Set(),
};

try {
  const saved = JSON.parse(localStorage.getItem(layoutKey) || "null");
  if (saved && typeof saved === "object") {
    if (["light","dark","system"].includes(saved.theme)) model.theme = saved.theme;
    model.compact = typeof saved.compact === "boolean" ? saved.compact : null;
    if (Array.isArray(saved.layout)) {
      model.layout = saved.layout.filter(widget => widget && typeof widget.id === "string" &&
        Object.hasOwn(widgets,widget.type) && widgets[widget.type].sizes.includes(widget.size));
    }
    if (Array.isArray(saved.spaces)) model.spaces = saved.spaces.filter(space => space &&
      typeof space.id === "string" && typeof space.name === "string" && Array.isArray(space.sections));
    if (Array.isArray(saved.dates)) model.dates = saved.dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date));
    model.calendarSelection = saved.calendarSelection ?? null;
  }
} catch {
  // Browser settings are optional. The application still opens with defaults.
}

function saveSettings(changes) {
  const {theme, compact, layout, spaces, dates, calendarSelection} = model;
  const settings = {theme,compact,layout,spaces,dates,calendarSelection,...changes};
  try {
    localStorage.setItem(layoutKey, JSON.stringify(settings));
    Object.assign(model, settings);
    return true;
  } catch {
    feedback("Браузер заблокировал сохранение настроек.");
    return false;
  }
}

function applyTheme() {
  const dark = model.theme === "dark" || (model.theme === "system" && mediaTheme.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const button = document.querySelector('[data-action="theme"]');
  button.innerHTML = icon(dark ? "moon" : "sun");
}

function applyRail() {
  const compact = railIsCompact();
  document.documentElement.dataset.compact = String(compact);
  const control = document.querySelector('[data-action="rail"]');
  control.setAttribute("aria-expanded",String(!compact));
  control.setAttribute("aria-label",compact ? "Развернуть навигацию" : "Свернуть навигацию");
  hideNavTip();
}

function feedback(message) {
  const node = byId("feedback");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(feedback.timer);
  feedback.timer = setTimeout(() => { node.hidden = true; }, 4200);
}

async function request(path, method = "GET", data = {}) {
  let response;
  try {
    response = await fetch(path, {method, signal:AbortSignal.timeout(7000),
      ...(method === "GET" ? {} : {headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)})});
  } catch {
    throw new Error("Сервер недоступен. Запусти его и повтори.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload === null) throw new Error(payload?.error || "Сервер вернул неожиданный ответ.");
  return payload;
}

async function loadFeed(key) {
  const feed = model[key];
  const sequence = ++feed.sequence;
  try {
    const entries = await request(feeds[key].path);
    if (feed.sequence !== sequence) return;
    if (!Array.isArray(entries)) throw new Error("Ожидался список записей.");
    feed.items = entries;
    feed.state = "ready";
  } catch {
    if (feed.sequence !== sequence) return;
    feed.state = feed.items ? "stale" : "error";
  }
  refreshData();
}

function load() { Object.keys(feeds).forEach(loadFeed); }

function route() {
  const key = location.hash.startsWith("#inbox/") ? "inbox" : (location.hash.slice(1) || "home");
  return Object.hasOwn(sections, key) || model.spaces.some(space => space.id === key) ? key : "home";
}

function findProject(id) { return (model.projects.items ?? []).find(project => String(project.id) === String(id)); }
function projectUrl(id) { return "/projects" + (id ? "#project-" + id : ""); }

function button(action, label, symbol, cls = "text-button") {
  return `<button type="button" class="${cls}" data-action="${action}">${symbol ? icon(symbol) : ""}${label}</button>`;
}

function link(href, label, symbol, cls = "text-button") {
  return `<a href="${esc(href)}" class="${cls}">${label}${symbol ? icon(symbol) : ""}</a>`;
}

function navLink(key, title, symbol, tone = "", description = navDescriptions[key]) {
  return `<a class="nav-link" href="#${esc(key)}" aria-label="${esc(title)}" data-route="${esc(key)}"
    data-nav-title="${esc(title)}" data-nav-description="${esc(description ?? "")}">
    <span class="nav-icon" data-tone="${esc(tone)}">${icon(symbol)}</span><span>${esc(title)}</span></a>`;
}

function renderNav() {
  const active = route();
  hideNavTip();
  byId("navigation").innerHTML =
    navLink("home","Главная","home") + navLink("planning","Планирование","calendar") +
    navLink("inbox","Входящие","inbox") + navLink("life","Моя жизнь","grid") +
    '<p class="nav-caption">Закреплённое</p>' +
    model.spaces.filter(space => space.pinned && !space.hidden).map(space => navLink(
      space.id, Object.hasOwn(shortSpaceNames,space.name) ? shortSpaceNames[space.name] : space.name,
      space.icon, space.tone, navDescriptions[space.id] ?? space.sections.slice(0,2).join(" · "))).join("") +
    '<p class="nav-caption">Инструменты</p>' + navLink("apps","Приложения","grid");
  document.querySelectorAll("[data-route]").forEach(link => {
    if (link.dataset.route === active) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  });
  const title = sections[active] ?? model.spaces.find(space => space.id === active)?.name;
  byId("top-route").textContent = title;
  document.title = `${title} · Personal OS`;
}

const navTip = byId("nav-tooltip");
let navTipAnchor = null;
let navTipTimer;

function hideNavTip() {
  clearTimeout(navTipTimer);
  navTipAnchor?.removeAttribute("aria-describedby");
  navTipAnchor = null;
  navTip.hidden = true;
}

function showNavTip(anchor) {
  if (!anchor || !railIsCompact()) return;
  clearTimeout(navTipTimer);
  if (navTipAnchor === anchor) return;
  hideNavTip();
  navTipAnchor = anchor;
  navTip.querySelector("strong").textContent = anchor.dataset.navTitle;
  navTip.querySelector("span").textContent = anchor.dataset.navDescription;
  navTip.hidden = false;
  const box = anchor.getBoundingClientRect();
  const tipBox = navTip.getBoundingClientRect();
  navTip.style.left = `${box.right + 10}px`;
  navTip.style.top = `${Math.max(8,Math.min(innerHeight-tipBox.height-8,box.top+(box.height-tipBox.height)/2))}px`;
  if (anchor.dataset.navDescription) anchor.setAttribute("aria-describedby",navTip.id);
}

function scheduleNavTipClose(destination) {
  if (!navTipAnchor || navTipAnchor.contains(destination) || navTip.contains(destination)) return;
  clearTimeout(navTipTimer);
  navTipTimer = setTimeout(() => {
    if (!navTipAnchor?.matches(":focus-visible")) hideNavTip();
  },150);
}

const sidebar = byId("sidebar");
sidebar.addEventListener("pointerover",event => {
  if (event.pointerType !== "touch") showNavTip(event.target.closest("[data-nav-title]"));
});
sidebar.addEventListener("pointerout",event => {
  if (navTipAnchor?.contains(event.target)) scheduleNavTipClose(event.relatedTarget);
});
sidebar.addEventListener("focusin",event => {
  if (event.target.matches(":focus-visible")) showNavTip(event.target.closest("[data-nav-title]"));
});
sidebar.addEventListener("focusout",event => {
  if (navTipAnchor?.contains(event.target)) scheduleNavTipClose(event.relatedTarget);
});
sidebar.addEventListener("scroll",hideNavTip,{passive:true});
navTip.addEventListener("pointerenter",() => clearTimeout(navTipTimer));
navTip.addEventListener("pointerleave",event => scheduleNavTipClose(event.relatedTarget));

function widgetHeader(widgetsType, action = "") {
  const {label, icon: symbol} = widgets[widgetsType];
  return `<header class="widget-header"><h2 class="widget-title"><span class="nav-icon">${icon(symbol)}</span>${label}</h2>${action}</header>`;
}

function widgetControls(widget, index) {
  const {id, size, type, hidden} = widget;
  return `<div class="widget-controls">
    <button class="text-button drag-handle" type="button" draggable="true" aria-label="Перетащить ${widgets[type].label}">${icon("move")}</button>
    <button class="text-button" type="button" data-action="move:${id}:-1" aria-label="Выше · ${widgets[type].label}" ${index === 0 ? "disabled" : ""}>↑</button>
    <button class="text-button" type="button" data-action="move:${id}:1" aria-label="Ниже · ${widgets[type].label}" ${index === model.draft.length - 1 ? "disabled" : ""}>↓</button>
    <select aria-label="Размер · ${widgets[type].label}" data-size-for="${id}">
      ${widgets[type].sizes.map(value => `<option value="${value}" ${size === value ? "selected" : ""}>${sizes[value]}</option>`).join("")}
    </select>
    ${button(`hide:${id}`, hidden ? "Показать" : "Скрыть")}
    ${button(`remove:${id}`, "Убрать")}
  </div>`;
}

function widgetView(widget, index) {
  const {id,type,size,hidden} = widget;
  const bodies = {
    tasks:widgetHeader(type) + '<div data-data="tasks"></div>',
    calendar:widgetHeader(type,link("#planning","Открыть","open")) +
      '<div class="calendar-body"><div class="calendar-box" data-calendar></div><div class="calendar-agenda" data-data="agenda"></div></div>',
    projects:widgetHeader(type,link("/projects","Мои проекты","open")) + '<div data-data="projects"></div>',
    progress:widgetHeader(type) + '<div class="progress-body" data-data="progress"></div>',
    sources:widgetHeader(type,link("#inbox","Открыть","open")) + '<div data-data="shortcuts"></div>',
  };
  return `<section class="widget ${type}-widget" data-widget="${type}" data-widget-id="${id}" data-size="${size}">
    ${model.draft ? widgetControls(widget,index) : ""}
    ${hidden ? `<p class="muted">${widgets[type].label} · скрыт</p>` : bodies[type]}
  </section>`;
}

function homeView() {
  const layout = model.draft ?? model.layout.filter(widget => !widget.hidden);
  const controls = model.draft
    ? button("widgets","Добавить виджет","plus","button") + button("reset-layout","Сбросить",null,"button") +
      button("cancel-layout","Отмена",null,"button") + button("save-layout","Сохранить",null,"button primary")
    : button("edit-layout","Настроить экран","settings");
  return `<section class="hero${model.draft ? " hero-edit" : ""}" aria-labelledby="home-title">
    <div class="hero-heading"><h1 id="home-title">Мой день</h1>${model.draft ? "" : controls}</div>
    <div class="hero-clock" role="group" aria-label="Местное время">
      <time id="hero-time"></time><small id="hero-offset"></small>
    </div>
    <div class="hero-week" data-data="week"></div>
    <div class="assistant-slot">
      <button type="button" class="assistant-launch" aria-label="Помощник" title="Помощник"
        aria-haspopup="dialog" aria-controls="panel" data-action="assistant"></button>
    </div>
    ${model.draft ? `<div class="hero-tools">${controls}</div>` : ""}
    </section>
    <div data-data="feed-state"></div><div class="deck">
      ${layout.map(widgetView).join("") || '<p class="empty">Здесь пока нет виджетов. Добавь их в настройках экрана.</p>'}
    </div>`;
}

const clockFormat = new Intl.DateTimeFormat("ru-RU",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
let clockDay = today();
let clockMinute = Math.floor(Date.now()/60000);

function updateClock() {
  const now = new Date();
  const localTime = byId("hero-time");
  if (localTime) {
    const label = clockFormat.format(now);
    const offset = -now.getTimezoneOffset();
    const pad = number => String(number).padStart(2,"0");
    const zone = offset === 0 ? "UTC" :
      `UTC${offset > 0 ? "+" : "−"}${pad(Math.floor(Math.abs(offset)/60))}:${pad(Math.abs(offset)%60)}`;
    if (localTime.textContent !== label) {
      localTime.textContent = label;
      localTime.dateTime = label;
    }
    const offsetNode = byId("hero-offset");
    if (offsetNode.textContent !== zone) offsetNode.textContent = zone;
  }
  const minute = Math.floor(now.getTime()/60000);
  if (minute === clockMinute) return;
  clockMinute = minute;
  const day = calendarDate.key(now);
  if (day !== clockDay) {
    clockDay = day;
    refreshData();
  } else if (document.querySelector('[data-data="assistant-brief"]')) {
    refreshData(["assistant-brief"]);
  }
}

function weekView() {
  const heading = '<p class="hero-week-title">Задачи недели</p>';
  const tasks = model.tasks.items;
  if (!tasks) {
    return heading + `<small>${model.tasks.state === "loading" ? "Загрузка…" : "Данные недоступны"}</small>`;
  }
  const now = calendarDate.from(today());
  const monday = calendarDate.shift(now,-((now.getDay()+6)%7));
  const days = Array.from({length:7},(_,index) => {
    const key = calendarDate.key(calendarDate.shift(monday,index));
    const due = tasks.filter(task => task.due_date === key);
    return {key,total:due.length,done:due.filter(task => task.done).length};
  });
  const peak = Math.max(1,...days.map(day => day.total));
  const bars = days.map(({key,total,done},index) => {
    const allHeight = 29*total/peak;
    const doneHeight = 29*done/peak;
    const label = `${shortDate(key)}: ${done} из ${total} задач выполнено`;
    return `<li class="week-day"${key === today() ? ' data-today aria-current="date"' : ""} title="${label}">
      <svg viewBox="0 0 22 29" role="img" aria-label="${label}">
        <rect class="week-track" x="2" width="18" height="29" rx="5"/>
        <rect class="week-total" x="2" width="18" y="${29-allHeight}" height="${allHeight}" rx="5"/>
        <rect class="week-done" x="2" width="18" y="${29-doneHeight}" height="${doneHeight}" rx="5"/>
      </svg><span aria-hidden="true">${["пн","вт","ср","чт","пт","сб","вс"][index]}</span>
    </li>`;
  }).join("");
  const status = model.tasks.state === "stale" ? "Последние данные" : "По срокам";
  return `<div class="hero-week-heading">${heading}<small>${status}</small></div><ol class="week-days" aria-label="Личные задачи по срокам">${bars}</ol>`;
}

function assistantBriefView() {
  const tasks = model.tasks.items;
  const entries = model.events.items;
  const currentDay = today();
  const currentTime = clockFormat.format(new Date());
  const next = entries?.filter(event => event.event_date > currentDay ||
    (event.event_date === currentDay && (!event.event_time || event.event_time >= currentTime)))
    .sort((a,b) => (a.event_date + (a.event_time ?? "")).localeCompare(b.event_date + (b.event_time ?? "")))[0];
  const todayCount = tasks?.filter(task => task.due_date === currentDay).length;
  const overdueCount = tasks?.filter(task => !task.done && task.due_date && task.due_date < currentDay).length;
  const hint = tasks ? "" : `<p class="muted">${model.tasks.state === "loading" ? "Загружаем задачи…" : "Задачи сейчас недоступны."}</p>`;
  return `<p class="brief-intro">Сводка по задачам и календарю</p>
    ${tasks ? `<div class="brief-metrics">
      ${button("brief-filter:today",`<strong>${todayCount}</strong><span>Задачи на сегодня</span>`,"tasks","brief-metric")}
      ${button("brief-filter:overdue",`<strong>${overdueCount}</strong><span>Просрочено</span>`,"calendar","brief-metric")}
    </div>` : hint}
    <section class="brief-event"><h3>Ближайшее событие</h3>
      ${next ? button(`event:${next.id}`,`<span><strong>${esc(next.title)}</strong><small>${shortDate(next.event_date)} · ${next.event_time ?? "Весь день"}</small></span>`,
        "calendar","brief-event-link") :
        `<p class="muted">${entries ? "Ближайших событий нет." : model.events.state === "loading" ? "Загружаем календарь…" : "Календарь сейчас недоступен."}</p>`}
    </section>
    ${[model.tasks,model.events].some(feed => feed.state === "stale") ? '<p class="muted">Показана последняя загруженная сводка.</p>' : ""}`;
}

function planningView() {
  return `<header class="page-title"><h1>Планирование</h1><div class="toolbar">
    ${button("new-task","Задача","plus","button")}${button("new-event","Событие","plus","button primary")}
    </div></header>
    <div data-data="feed-state"></div><div class="planning-grid">
      <section class="pad-block">${widgetHeader("calendar")}<div class="filters" role="group" aria-label="Период календаря">
        ${Object.entries({day:"День",week:"Неделя",month:"Месяц",list:"Список"}).map(([name,label]) =>
          `<button class="filter" type="button" data-action="plan:${name}" aria-pressed="${model.planMode === name}">${label}</button>`).join("")}
      </div><div class="calendar-body"><div class="calendar-box" data-calendar></div>
      <div class="calendar-agenda full-list" data-data="agenda"></div></div></section>
      <section class="pad-block full-list">${widgetHeader("tasks")}<div data-data="tasks"></div></section>
    </div>`;
}

function spacesView() {
  const list = model.spaces.filter(space => model.showHidden || !space.hidden);
  return `<header class="page-title"><h1>Моя жизнь</h1><div class="toolbar">
    ${button("hidden-spaces",model.showHidden ? "Только видимые" : "Показать скрытые",null,"button")}
    ${button("new-space","Добавить пространство","plus","button primary")}</div></header>
    <div class="spaces-grid">${list.map(space => `<article class="space-card">
      <h2><span class="nav-icon" data-tone="${esc(space.tone)}">${icon(space.icon)}</span>${esc(space.name)}</h2>
      <p>${space.hidden ? "Скрыто · " : ""}${space.pinned ? "Закреплено · " : ""}${space.sections.length} подразделов</p>
      ${space.hidden ? button(`show-space:${esc(space.id)}`,"Вернуть") : link("#"+space.id,"Открыть","open")}
      ${button(`edit-space:${esc(space.id)}`,"Настроить")}
    </article>`).join("") || '<p class="empty">Здесь появятся добавленные пространства.</p>'}</div>`;
}

function spaceView(space) {
  return `<header class="page-title"><h1>${esc(space.name)}</h1>${button(`edit-space:${esc(space.id)}`,"Настроить","settings","button")}</header>
    ${space.id === "work" ? `<section class="pad-block">${widgetHeader("projects",link("/projects","Мои проекты","open"))}<div data-data="projects"></div></section>` : ""}
    <section class="pad-block"><h2>Подразделы</h2>
    ${space.sections.length ? '<ul class="plain-list">'+space.sections.map(name => `<li>${esc(name)}</li>`).join("")+'</ul>' : '<p class="empty">Добавь подразделы в настройках пространства.</p>'}</section>`;
}

function pageContent(active) {
  if (active === "home") return homeView();
  if (active === "profile") return profileView();
  if (active === "inbox") return '<div data-data="feed-state"></div><div data-data="inbox"></div>';
  if (active === "planning") return planningView();
  if (active === "life") return spacesView();
  const space = model.spaces.find(item => item.id === active);
  if (space) return spaceView(space);
  let body = "";
  if (active === "apps") body = `${link("/projects","Мои проекты","open")}${link("#notes","База знаний","right")}${link("#automation","Автоматизации","right")}`;
  if (active === "notes") body = '<p class="muted">Хранилище заметок пока не подключено.</p>';
  if (active === "automation") body = '<p class="muted">Автоматизации пока не настроены.</p>';
  if (active === "assistant") body = '<div data-data="assistant-brief"></div>';
  if (active === "settings") body = `<div class="settings-list"><label class="setting">Тема оформления
    <select id="theme-setting">${themeOptions()}</select></label>
    <p class="muted">Тема, выбор дат, пространства и настройка экрана сохраняются в этом браузере.</p></div>`;
  return `<header class="page-title"><h1>${sections[active]}</h1></header><section class="pad-block">${body}</section>`;
}

function render() {
  renderNav();
  const view = byId("view");
  view.innerHTML = pageContent(route());
  calendar.mount(view.querySelector("[data-calendar]"));
  updateClock();
  refreshData();
}

function taskEntries() {
  const personal = (model.tasks.items ?? []).map(task => ({...task,kind:"personal"}));
  const project = (model.projects.items ?? []).filter(item => !item.archived).flatMap(item =>
    item.tasks.filter(task => !task.source_id).map(task => ({...task,kind:"project",project_title:item.title})));
  return [...personal,...project];
}

function taskMatches(task, filter) {
  const date = today();
  if (filter === "fresh") return isNewTask(task);
  if (filter === "open") return !task.done;
  if (filter === "urgent") return !task.done && task.priority === "high";
  if (filter === "overdue") return !task.done && task.due_date && task.due_date < date;
  if (filter === "today") return task.due_date === date;
  if (filter === "upcoming") return !task.done && task.due_date > date;
  if (filter === "unscheduled") return !task.done && !task.due_date;
  if (filter === "project") return task.kind === "project" || Boolean(model.inbox.items?.some(i => i.id === task.source_id && i.project));
  return Boolean(task.done);
}

function taskRow(task) {
  const key = task.kind + ":" + task.id;
  const busy = model.pending.has(key);
  const project = task.kind === "project";
  const label = task.done && project ? "Завершено в проекте" : "Отметить: " + task.title;
  const due = task.due_date ? shortDate(task.due_date) : (project ? "Проект" : "Без срока");
  return `<li class="task-row${task.done ? " done" : ""}" aria-busy="${busy}">
    <label class="task-check"><input type="checkbox" data-check="${key}" aria-label="${esc(label)}"
      ${task.done ? "checked" : ""} ${busy || (project && task.done) ? "disabled" : ""}></label>
    <button class="task-copy" type="button" data-action="task:${key}" title="${esc(task.title)}">
      ${task.priority === "high" ? '<span class="task-priority" aria-label="Высокий приоритет">!</span>' : ""}
      <span class="task-lines"><span class="task-name">${esc(task.title)}</span>
        ${task.source_id && task.description ? `<small>Заметка · ${esc(task.description)}</small>` : ""}</span>
      ${isNewTask(task) ? '<small class="fresh-task" aria-hidden="true">Новая</small>' : ""}
    </button>
    <span class="task-meta" title="${esc(task.project_title || due)}">${esc(task.project_title || due)}</span>
  </li>`;
}

function tasksView() {
  const active = model.activeFilter;
  const entries = taskEntries().filter(task => taskMatches(task,active));
  const weight = {high:0,normal:1,low:2};
  entries.sort((a,b) => Number(Boolean(isNewTask(b))) - Number(Boolean(isNewTask(a))) || weight[a.priority] - weight[b.priority] ||
    (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.title.localeCompare(b.title,"ru"));
  const labels = {open:"Открытые",fresh:"Новые",today:"Сегодня",urgent:"Срочные",overdue:"Просрочено",upcoming:"Ближайшие",
    unscheduled:"Без срока",project:"Проектные",done:"Готово"};
  const ready = model.tasks.items !== null && model.projects.items !== null;
  let emptyMessage = ready ? "В этом списке пока нет задач." : "Данные задач пока недоступны.";
  if ([model.tasks,model.projects].some(feed => feed.state === "loading")) emptyMessage = "Загружаем задачи…";
  return `<div class="filters" role="group" aria-label="Фильтры задач">${Object.entries(labels).map(([key,title]) =>
    `<button type="button" class="filter" data-action="filter:${key}" aria-pressed="${key === active}">${title}</button>`).join("")}</div>
    <ul class="task-list">${entries.map(taskRow).join("") || `<li class="empty">${emptyMessage}</li>`}</ul>
    <div class="task-footer">${button("new-task","Добавить задачу","plus")}${ready ? `<small class="count">${entries.length} в списке</small>` : ""}</div>`;
}

function calendarEntries() {
  const deadlines = (model.tasks.items ?? []).filter(t => t.source_id && t.due_date && !t.done)
    .map(t => ({id:t.id, title:t.title, event_date:t.due_date, deadline:true}));
  return [...(model.events.items ?? []), ...deadlines];
}

function agendaView() {
  const events = calendarEntries().sort((a,b) =>
    (a.event_date + (a.event_time ?? "")).localeCompare(b.event_date + (b.event_time ?? "")));
  const selected = calendar.selected;
  const date = today();
  const active = route() === "planning";
  const mode = model.planMode;
  const periodStart = selected.size ? calendarDate.from([...selected].sort()[0]) : calendarDate.from(date);
  const monday = calendarDate.shift(periodStart,-((periodStart.getDay()+6)%7));
  const dateInView = eventDate => {
    if (selected.size && (!active || mode === "list")) return selected.has(eventDate);
    if (active && mode === "day") return eventDate === calendarDate.key(periodStart);
    if (active && mode === "week") return eventDate >= calendarDate.key(monday) &&
      eventDate <= calendarDate.key(calendarDate.shift(monday,6));
    if (active && mode === "month") return eventDate.slice(0,7) === calendarDate.key(calendar.month).slice(0,7);
    return eventDate >= date;
  };
  const filtered = events.filter(event => dateInView(event.event_date));
  const visible = active ? filtered : filtered.slice(0,4);
  const working = model.events.items !== null;
  const heading = selected.size && (!active || mode === "list") ? "Выбранные даты" : active ? "События" : "Ближайшее";
  const empty = model.events.state === "loading" ? "Загружаем…" : working ? "Событий пока нет." : "Календарь недоступен.";
  return `<h3>${heading}</h3><ul class="event-list">${visible.map(event =>
    `<li><button type="button" class="event-row" data-action="${event.deadline ? "task:personal" : "event"}:${event.id}">
      <time datetime="${event.event_date}">${shortDate(event.event_date)}<small>${event.deadline ? "Срок задачи" : event.event_time ?? "Весь день"}</small></time>
      <span>${esc(event.title)}</span></button></li>`).join("") || `<li class="empty">${empty}</li>`}</ul>
    ${button("new-event","Добавить событие","plus")}`;
}

function projectView() {
  if (!model.projects.items) return `<p class="empty">${model.projects.state === "loading" ? "Загружаем проекты…" : "Проекты недоступны."}</p>`;
  const projects = model.projects.items.filter(project => !project.archived);
  const counts = Object.entries(statuses).map(([key,title]) =>
    `<a class="project-stat" href="/projects#stage-${key}"><strong>${projects.filter(project => project.status === key).length}</strong><span>${title}</span></a>`).join("");
  const names = projects.filter(project => project.status === "active").slice(0,3);
  return `<div class="project-summary">${counts}</div>
    <ul class="project-list">${names.map(project => {
      const completed = project.tasks.filter(task => task.done).length;
      return `<li class="project-item">${link(projectUrl(project.id),esc(project.title))}
        <small>${completed} из ${project.tasks.length} задач</small></li>`;
    }).join("") || '<li class="empty">Нет проектов в работе.</li>'}</ul>`;
}

function renderProgress(node) {
  if (model.tasks.items === null) {
    node.innerHTML = '<p class="empty">Данные личных задач пока недоступны.</p>';
    return;
  }
  const current = model.tasks.items.filter(task => task.due_date === today());
  const done = current.filter(task => task.done).length;
  const percentage = current.length ? 100 * done / current.length : 0;
  if (!node.querySelector(".progress-orb")) {
    node.innerHTML = `<div class="progress-orb"><svg viewBox="0 0 80 80" aria-hidden="true">
      <circle class="progress-track" cx="40" cy="40" r="33" pathLength="100"/>
      <circle class="progress-value" cx="40" cy="40" r="33" pathLength="100" stroke-dasharray="0 100"/>
      </svg><strong class="data-number"></strong></div><div class="progress-copy">
      <strong>Задачи на сегодня</strong><small></small>${button("today-tasks","К задачам","right")}</div>`;
  }
  const ring = node.querySelector(".progress-value");
  ring.setAttribute("stroke-dasharray",`${percentage} 100`);
  ring.setAttribute("visibility",percentage === 0 ? "hidden" : "visible");
  node.querySelector(".data-number").textContent = current.length ? `${done}/${current.length}` : "—";
  node.querySelector(".progress-copy small").textContent = current.length ? "Личные задачи" : "Нет задач на сегодня";
}

function feedStateView() {
  const failed = Object.entries(feeds).filter(([key]) => ["error","stale"].includes(model[key].state));
  if (!failed.length) return "";
  return `<div class="offline" role="status"><span>Не обновилось: ${failed.map(([,feed]) => feed.label).join(", ")}.
    ${failed.some(([key]) => model[key].state === "stale") ? "Показаны последние загруженные записи." : ""}</span>
    ${button("reload","Повторить")}</div>`;
}

const feedMarkup = new WeakMap();

function refreshData(keys = ["shortcuts","inbox","feed-state","tasks","agenda","projects","progress","week","assistant-brief"]) {
  const view = byId("view");
  const bell = document.querySelector('[data-action="notifications"]');
  const count = (model.tasks.items ?? []).filter(isNewTask).length + (model.inbox.items ?? []).filter(i => !i.opened).length;
  bell.dataset.count = count || "";
  bell.title = "Новые входящие и задачи: " + count;
  const renderers = {shortcuts:inboxShortcuts,inbox:inboxView,"feed-state":feedStateView,tasks:tasksView,agenda:agendaView,projects:projectView,
    week:weekView,"assistant-brief":assistantBriefView};
  const focused = document.activeElement;
  const targetArea = panel.open ? panel : view;
  const allowRestore = targetArea.contains(focused) && focused?.closest("[data-data]");
  const focusedValue = focused?.dataset.action ?? focused?.dataset.check;
  if (keys.includes("agenda")) calendar.setEvents(calendarEntries());
  for (const key of keys) {
    for (const node of document.querySelectorAll(`[data-data="${key}"]`)) {
      const previousScroll = node.querySelector(".task-list, .event-list")?.scrollTop ?? 0;
      if (key === "progress") renderProgress(node);
      else {
        const html = renderers[key]();
        if (feedMarkup.get(node) !== html) {
          node.innerHTML = html;
          feedMarkup.set(node,html);
        }
        const list = node.querySelector(".task-list, .event-list");
        if (list) list.scrollTop = previousScroll;
      }
    }
  }
  if (allowRestore && focusedValue && !focused.isConnected) {
    const match = [...targetArea.querySelectorAll("[data-action],[data-check]")]
      .find(node => (node.dataset.action ?? node.dataset.check) === focusedValue);
    (match ?? targetArea.querySelector('[data-action="close"], [data-action^="filter:"][aria-pressed="true"]'))?.focus({preventScroll:true});
  }
}

const calendar = new PersonalCalendar({selected:model.dates, selection:model.calendarSelection,
  persist:(dates, calendarSelection) => saveSettings({dates, calendarSelection}),
  select:() => refreshData(["agenda"]), icon});

const panel = byId("panel");
const panelContent = byId("panel-content");
let panelOrigin = null;
let dirty = false;
let dragId = null;

function clearPanel() {
  dirty = false;
  panel.close();
}

function showPanel(title, html) {
  if (!panel.open) panelOrigin = document.activeElement;
  dirty = false;
  byId("panel-title").textContent = title;
  panelContent.innerHTML = html;
  if (!panel.open) panel.showModal();
  (panelContent.querySelector("input,select,button,a") ?? byId("panel-title")).focus({preventScroll:true});
}

function closePanel() {
  const working = panelContent.querySelector('[aria-busy="true"]');
  if (working) return;
  if (dirty && !window.confirm("Закрыть панель и отменить несохранённые изменения?")) return;
  clearPanel();
}

panel.addEventListener("cancel", event => {
  event.preventDefault();
  closePanel();
});
panel.addEventListener("close", () => {
  if (panelOrigin?.isConnected) panelOrigin.focus({preventScroll:true});
  else byId("main").focus({preventScroll:true});
});

function themeOptions() {
  return Object.entries({light:"Светлая",dark:"Тёмная",system:"Системная"}).map(([key,title]) =>
    `<option value="${key}" ${key === model.theme ? "selected" : ""}>${title}</option>`).join("");
}

function themeView() {
  showPanel("Тема оформления",`<label class="setting">Выбрать тему<select id="theme-setting">${themeOptions()}</select></label>`);
}

function addMenu() {
  showPanel("Создать",`<div class="toolbar">${button("new-task","Личная задача","tasks","button")}${button("new-event","Событие","calendar","button")}${link("/projects#new-project","Проект","briefcase","button")}</div>`);
}

function recordForm(kind, record = null, fromInbox = false) {
  const isTask = kind === "tasks";
  if (record?.source_id && !fromInbox) markSeen(record.id);
  const label = isTask ? "задача" : "событие";
  const defaultDate = calendar.selected.size === 1 ? [...calendar.selected][0] : today();
  const options = Object.entries(priorities).map(([key,title]) =>
    `<option value="${key}" ${(record?.priority ?? "normal") === key ? "selected" : ""}>${title}</option>`).join("");
  showPanel(record ? (isTask ? "Личная задача" : "Событие") : (isTask ? "Новая задача" : "Новое событие"),
    `<form class="fields" data-form="record" data-inbox="${fromInbox}" data-feed="${kind}" data-id="${record?.id ?? crypto.randomUUID()}" data-existing="${Boolean(record)}">
      <label>Название<input name="title" required maxlength="160" value="${esc(record?.title)}"></label>
      <label>${isTask ? "Срок" : "Дата"}<input name="${isTask ? "due_date" : "event_date"}" type="date" ${isTask ? "" : "required"}
        value="${esc(record ? (isTask ? record.due_date : record.event_date) : defaultDate)}"></label>
      ${isTask ? `<label>Приоритет<select name="priority">${options}</select></label>` :
        `<label>Время<input name="event_time" type="time" value="${esc(record?.event_time)}"></label>`}
      <label>${fromInbox || record?.source_id ? "Заметки к задаче" : "Описание"}<textarea name="description" rows="3" maxlength="600">${esc(record?.description)}</textarea></label>
      ${isTask ? taskSource(record?.source_id) : ""}
      <p class="form-status error" role="status"></p>
      <div class="form-actions"><button class="button primary" type="submit">Сохранить</button>
        ${record ? button(`delete-record:${kind}:${record.id}`,"Удалить "+label,null,"button") : ""}
      </div>
    </form>`);
}

function projectTask(task) {
  showPanel(task.title, `<div class="fields"><p>${esc(task.project_title)}</p>
    <p class="muted">${task.done ? "Завершена" : "Открыта"} · ${priorities[task.priority]} приоритет</p>
    ${task.completed_at ? `<p class="muted">${esc(new Date(task.completed_at).toLocaleString("ru-RU"))}</p>` : ""}
    ${link(projectUrl(task.project_id),"Открыть проект","open","button")}</div>`);
}

function replaceRecord(key, record, remove = false) {
  const feed = model[key];
  if (key === "tasks") loadFeed("projects");
  // Ignore a GET that may have started before this mutation committed.
  feed.sequence += 1;
  if (feed.items !== null) {
    feed.items = feed.items.filter(item => item.id !== record.id);
    if (!remove) feed.items.push(record);
  }
  refreshData();
  loadFeed(key);
}

async function submitRecord(form) {
  const {feed,id,existing} = form.dataset;
  const data = Object.fromEntries(new FormData(form));
  data.id = id;
  setFormBusy(form,true);
  try {
    const saved = await request(feeds[feed].path + (existing === "true" ? "/" + id : ""),
      existing === "true" ? "PUT" : "POST", data);
    clearPanel();
    if (saved.source_id) {
      if (form.dataset.inbox === "true" && !saved.done) {
        markSeen(saved.id, false);
        model.activeFilter = "open";
      }
      const item = model.inbox.items?.find(row => row.id === saved.source_id);
      if (item) item.taskId = saved.id;
      if (item?.project && form.dataset.inbox === "true" && !saved.done) {
        location.hash = "planning";
      }
      loadFeed("inbox");
    }
    replaceRecord(feed,saved);
    if (saved.id !== id && saved.source_id) return recordForm("tasks",saved);
    if (saved.source_id && form.dataset.inbox === "true" && !saved.done)
      return feedback("Задача сохранена. Планирование → Новые");
    if (saved.source_id) return feedback(existing === "true" ? "Задача обновлена в планировании." : "Новая задача добавлена в планирование.");
    feedback(feed === "tasks" ? "Задача сохранена." : "Событие сохранено.");
  } catch (error) {
    form.querySelector(".form-status").textContent = error.message;
  } finally {
    setFormBusy(form,false);
  }
}

function setFormBusy(form, busy) {
  form.setAttribute("aria-busy",String(busy));
  for (const control of form.elements) control.disabled = busy;
}

async function deleteRecord(feed,id) {
  if (!window.confirm(feed === "tasks" ? "Удалить задачу?" : "Удалить событие?")) return;
  const form = panelContent.querySelector("form");
  setFormBusy(form,true);
  try {
    await request(feeds[feed].path + "/" + id,"DELETE");
    clearPanel();
    if (feed === "tasks") {
      const item = model.inbox.items?.find(row => row.taskId === id);
      if (item) item.taskId = null;
      loadFeed("inbox");
    }
    replaceRecord(feed,{id},true);
    feedback("Запись удалена.");
  } catch (error) {
    form.querySelector(".form-status").textContent = error.message;
  } finally {
    setFormBusy(form,false);
  }
}

async function toggleTask(check) {
  const key = check.dataset.check;
  const [kind,id] = key.split(":");
  const task = taskEntries().find(entry => entry.kind === kind && String(entry.id) === id);
  if (!task || model.pending.has(key)) return;
  const checked = check.checked;
  check.checked = Boolean(task.done);
  check.disabled = true;
  check.closest("li").setAttribute("aria-busy","true");
  model.pending.add(key);
  try {
    if (kind === "personal") {
      const updated = await request(feeds.tasks.path + "/" + id,"PATCH",{done:checked});
      model.pending.delete(key);
      replaceRecord("tasks",updated);
    } else {
      await request("/api/tasks/" + id + "/complete","POST");
      const stored = findProject(task.project_id)?.tasks.find(entry => String(entry.id) === id);
      if (stored) stored.done = 1;
      model.projects.sequence += 1;
      model.pending.delete(key);
      refreshData(["tasks","projects"]);
      await loadFeed("projects");
    }
    feedback(checked ? "Задача завершена." : "Задача снова открыта.");
  } catch (error) {
    feedback(error.message);
  } finally {
    model.pending.delete(key);
    check.disabled = false;
    check.closest("li")?.setAttribute("aria-busy","false");
    refreshData(["tasks"]);
  }
}

function showSearch() {
  showPanel("Поиск",`<label class="setting">Задачи, события, проекты<input id="search-input" type="search" autocomplete="off"></label>
    <div class="search-results" id="search-results" role="region" aria-label="Результаты поиска"></div>`);
}

function search(query) {
  const value = normalized(query);
  const items = value ? [
    ...taskEntries().filter(task => normalized(task.title).includes(value)).map(task =>
      button(`task:${task.kind}:${task.id}`,esc(task.title),"tasks")),
    ...(model.events.items ?? []).filter(event => normalized(event.title).includes(value)).map(event =>
      button(`event:${event.id}`,esc(event.title),"calendar")),
    ...(model.projects.items ?? []).filter(project => normalized(project.title).includes(value)).map(project =>
      link(projectUrl(project.id),esc(project.title),"open")),
  ].slice(0,20) : [];
  byId("search-results").innerHTML = items.join("") || (value ? '<p class="empty">В загруженных записях совпадений нет.</p>' : "");
}

function showCatalog() {
  showPanel("Каталог виджетов",`<div class="widget-catalog">${Object.entries(widgets).map(([key,widget]) => {
    const present = model.draft.some(item => item.type === key);
    return `<section class="widget-option"><h3>${widget.label}</h3><small>${widget.note}</small>
      ${present ? '<small>Уже добавлен</small>' : button(`add-widget:${key}`,"Добавить","plus","button")}</section>`;
  }).join("")}</div>`);
}

function moveWidget(id, to) {
  const draft = model.draft;
  const from = draft?.findIndex(widget => widget.id === id) ?? -1;
  if (from < 0 || from === to || to < 0 || to >= draft.length) return;
  const [widget] = draft.splice(from,1);
  draft.splice(to,0,widget);
  render();
  document.querySelector(`[data-widget-id="${id}"] .drag-handle`)?.focus({preventScroll:true});
}

function spaceForm(space = null) {
  const symbols = {grid:"Плитки",briefcase:"Портфель",book:"Книга",heart:"Сердце",spark:"Звезда",wallet:"Кошелёк",home:"Дом",calendar:"Календарь"};
  const tones = {lavender:"Сиреневый",pink:"Розовый",lemon:"Лимонный",mint:"Мятный"};
  const options = (values, active) => Object.entries(values).map(([id,label]) =>
    `<option value="${id}" ${id === active ? "selected" : ""}>${label}</option>`).join("");
  showPanel(space ? "Настроить пространство" : "Новое пространство", `<form class="fields" data-form="space" data-id="${esc(space?.id ?? crypto.randomUUID())}">
    <label>Название<input name="name" required maxlength="50" value="${esc(space?.name)}"></label>
    <label>Иконка<select name="icon">${options(symbols,space?.icon ?? "grid")}</select></label>
    <label>Цвет<select name="tone">${options(tones,space?.tone ?? "lavender")}</select></label>
    <label>Подразделы по одному на строку<textarea name="sections" maxlength="2000" rows="8">${esc(space?.sections.join("\n"))}</textarea></label>
    <label>Позиция в каталоге<input name="position" type="number" min="1" max="${model.spaces.length + Number(!space)}"
      value="${space ? model.spaces.indexOf(space)+1 : model.spaces.length+1}" required></label>
    <label class="inline"><input name="pinned" type="checkbox" ${space?.pinned ? "checked" : ""}>Закрепить в меню</label>
    <label class="inline"><input name="hidden" type="checkbox" ${space?.hidden ? "checked" : ""}>Скрыть пространство</label>
    <p class="form-status error" role="status"></p>
    <button class="button primary" type="submit">Сохранить</button>
  </form>`);
}

function saveSpace(form) {
  const input = new FormData(form);
  const id = form.dataset.id;
  const name = input.get("name").trim();
  if (!name) {
    form.querySelector(".form-status").textContent = "Укажи название пространства.";
    return;
  }
  const space = {id,name,icon:input.get("icon"),tone:input.get("tone"),
    sections:input.get("sections").split(/\r?\n/).map(line => line.trim()).filter(Boolean),
    hidden:input.has("hidden"),pinned:input.has("pinned")};
  const spaces = model.spaces.filter(entry => entry.id !== id);
  spaces.splice(Number(input.get("position"))-1,0,space);
  if (saveSettings({spaces})) {
    clearPanel();
    if (space.hidden && route() === id) location.hash = "life";
    else render();
  }
}

function applyAction(value) {
  const [action,first,second] = value.split(":");
  switch (action) {
    case "inbox-filter": inboxFilter=first; refreshData(["inbox"]); break;
    case "inbox-open": openInboxItem(first); break;
    case "inbox-add": inboxForm(first); break;
    case "inbox-import": inboxImportForm(); break;
    case "inbox-task": startInboxTask(first); break;
    case "inbox-event": startInboxEvent(first); break;
    case "inbox-source":
      if (!dirty || window.confirm("Отменить несохранённые изменения и открыть источник?")) openInboxItem(first);
      break;
    case "theme": themeView(); break;
    case "search": showSearch(); break;
    case "create": addMenu(); break;
    case "notifications": notifications(); break;
    case "close": closePanel(); break;
    case "nav": toggleNav(); break;
    case "rail": if (saveSettings({compact:!railIsCompact()})) applyRail(); break;
    case "assistant":
      showPanel("Помощник", `<div data-data="assistant-brief">${assistantBriefView()}</div>`);
      break;
    case "brief-filter":
      if (panel.open) clearPanel();
      model.activeFilter = first;
      location.hash = "planning";
      break;
    case "new-task": recordForm("tasks"); break;
    case "new-event": recordForm("events"); break;
    case "event": {
      const event = model.events.items?.find(entry => entry.id === first);
      if (event) recordForm("events",event);
      break;
    }
    case "task": {
      const task = taskEntries().find(entry => entry.kind === first && String(entry.id) === second);
      if (task?.kind === "project") projectTask(task);
      else if (task) recordForm("tasks",task);
      break;
    }
    case "filter": model.activeFilter = first; refreshData(["tasks"]); break;
    case "today-tasks": {
      model.activeFilter = "today";
      refreshData(["tasks"]);
      const filter = document.querySelector('[data-action="filter:today"]');
      if (filter) {
        filter.focus();
        filter.scrollIntoView({block:"nearest"});
      } else location.hash = "planning";
      break;
    }
    case "plan": {
      model.planMode = first;
      for (const tab of document.querySelectorAll('[data-action^="plan:"]')) {
        tab.setAttribute("aria-pressed",String(tab.dataset.action === value));
      }
      refreshData(["agenda"]);
      break;
    }
    case "hidden-spaces": model.showHidden = !model.showHidden; render(); document.querySelector('[data-action="hidden-spaces"]')?.focus(); break;
    case "new-space": spaceForm(); break;
    case "edit-space": spaceForm(model.spaces.find(space => space.id === first)); break;
    case "show-space": if (saveSettings({spaces:model.spaces.map(space => space.id === first ? {...space,hidden:false}:space)})) render(); break;
    case "reload": load(); break;
    case "delete-record": deleteRecord(first,second); break;
    case "edit-layout": model.draft = structuredClone(model.layout); render(); document.querySelector('[data-action="widgets"]')?.focus(); break;
    case "reset-layout": model.draft = clonedLayout(); render(); document.querySelector('[data-action="reset-layout"]')?.focus(); break;
    case "cancel-layout": model.draft = null; render(); document.querySelector('[data-action="edit-layout"]')?.focus(); break;
    case "save-layout":
      if (saveSettings({layout:model.draft})) {
        model.draft = null;
        render();
        document.querySelector('[data-action="edit-layout"]')?.focus();
        feedback("Настройки сохранены.");
      }
      break;
    case "widgets": showCatalog(); break;
    case "add-widget":
      model.draft.push({id:first,type:first,size:widgets[first].sizes[0],hidden:false});
      clearPanel();
      render();
      document.querySelector(`[data-widget-id="${first}"] .drag-handle`)?.focus();
      break;
    case "hide": {
      const widget = model.draft.find(entry => entry.id === first);
      widget.hidden = !widget.hidden;
      render();
      document.querySelector(`[data-action="hide:${first}"]`)?.focus();
      break;
    }
    case "remove": model.draft = model.draft.filter(widget => widget.id !== first); render(); document.querySelector('[data-action="widgets"]')?.focus(); break;
    case "move": moveWidget(first,model.draft.findIndex(widget => widget.id === first)+Number(second)); break;
  }
}

function toggleNav(set) {
  const sidebar = byId("sidebar");
  const button = document.querySelector('[data-action="nav"]');
  const open = set ?? !sidebar.classList.contains("open");
  sidebar.classList.toggle("open",open);
  button.setAttribute("aria-expanded",String(open));
  if (open) sidebar.querySelector("a").focus();
}

document.addEventListener("click",event => {
  const target = event.target.closest("[data-action]");
  if (target) applyAction(target.dataset.action);
  if (event.target.closest("[data-route]") || !event.target.closest('#sidebar,[data-action="nav"]')) toggleNav(false);
  if (event.target.closest(".skip")) {
    event.preventDefault();
    byId("main").focus();
  }
});

document.addEventListener("keydown",event => {
  if (event.key === "Escape" && !byId("nav-tooltip").hidden) hideNavTip();
  if (event.key === "Escape" && byId("sidebar").classList.contains("open")) {
    toggleNav(false);
    document.querySelector('[data-action="nav"]').focus();
  }
});

document.addEventListener("change",event => {
  const target = event.target;
  if (target.dataset.check) toggleTask(target);
  if (target.id === "theme-setting" && saveSettings({theme:target.value})) applyTheme();
  if (target.dataset.sizeFor && model.draft) {
    model.draft.find(widget => widget.id === target.dataset.sizeFor).size = target.value;
    target.closest(".widget").dataset.size = target.value;
  }
});

document.addEventListener("input",event => {
  if (event.target.id === "search-input") search(event.target.value);
  if (event.target.closest("[data-form]")) dirty = true;
});

document.addEventListener("submit",event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  if (form.getAttribute("aria-busy") === "true") return;
  if (form.dataset.form === "record") submitRecord(form);
  else if (form.dataset.form === "inbox") submitInbox(form);
  else if (form.dataset.form === "inbox-import") importInboxMail(form);
  else saveSpace(form);
});

document.addEventListener("dragstart",event => {
  const handle = event.target.closest(".drag-handle");
  if (!model.draft || !handle) return;
  dragId = handle.closest(".widget").dataset.widgetId;
  event.dataTransfer.setData("text/plain",dragId);
  event.dataTransfer.effectAllowed = "move";
});

function highlightDrop(node) {
  document.querySelectorAll(".drop-target").forEach(target => target.classList.remove("drop-target"));
  node?.classList.add("drop-target");
}

document.addEventListener("dragover",event => {
  const widget = event.target.closest("[data-widget-id]");
  if (!model.draft || !dragId || !widget || widget.dataset.widgetId === dragId) return;
  event.preventDefault();
  highlightDrop(widget);
});

document.addEventListener("drop",event => {
  const widget = event.target.closest("[data-widget-id]");
  if (!model.draft || !dragId || !widget) return;
  event.preventDefault();
  moveWidget(dragId,model.draft.findIndex(entry => entry.id === widget.dataset.widgetId));
  dragId = null;
  highlightDrop();
});
document.addEventListener("dragend",() => { dragId = null; highlightDrop(); });

window.addEventListener("hashchange",() => {
  if (model.draft) model.draft = null;
  if (panel.open) clearPanel();
  render();
  byId("main").focus({preventScroll:true});
});
window.addEventListener("pageshow",event => { if (event.persisted) load(); });
window.addEventListener("online",load);
mediaTheme.addEventListener("change",applyTheme);
mediaCompact.addEventListener("change",applyRail);
mediaMobile.addEventListener("change",applyRail);
decorate(document);
applyTheme();
applyRail();
render();
load();
window.setInterval(updateClock,1000);
