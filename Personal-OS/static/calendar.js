"use strict";

const calendarDate = {
  key(date) {
    return [String(date.getFullYear()).padStart(4, "0"), String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")].join("-");
  },
  from(key) { return new Date(key + "T12:00:00"); },
  shift(value, days) {
    const next = new Date(value);
    next.setDate(next.getDate() + days);
    return next;
  },
  month(value, months = 0) {
    const next = new Date(value);
    next.setDate(1);
    next.setMonth(next.getMonth() + months);
    return next;
  },
};

const calendarColors = {lavender:"Сиреневый", mint:"Мятный", rose:"Розовый", sky:"Голубой"};

class PersonalCalendar {
  constructor({selected, selection, persist, select, icon}) {
    const color = value => Object.hasOwn(calendarColors, value) ? value : "lavender";
    this.color = color(selection?.color);
    this.groups = selected.map(key => ({dates:[key], links:[], color:"lavender"}));
    if (Array.isArray(selection?.groups)) {
      const remaining = new Set(selected);
      this.groups = selection.groups.flatMap(group => {
        if (!Array.isArray(group?.dates)) return [];
        const dates = group.dates.filter(key => remaining.delete(key));
        const links = Array.isArray(group.links) ? group.links.filter(pair =>
          Array.isArray(pair) && pair.length === 2 && pair.every(key => dates.includes(key))) : [];
        return dates.length ? [{dates, links, color:color(group.color)}] : [];
      });
      this.groups.push(...[...remaining].map(key => ({dates:[key], links:[], color:"lavender"})));
    }
    this.selected = new Set(selected);
    this.persist = persist;
    this.onSelect = select;
    this.icon = icon;
    this.month = calendarDate.month(new Date());
    this.focus = calendarDate.key(new Date());
    this.eventDays = new Set();
    this.observer = new ResizeObserver(() => this.paint());
  }

  mount(container) {
    this.observer.disconnect();
    this.container = container;
    this.gesture = null;
    if (container) this.render();
  }

  setEvents(events) {
    const days = new Set(events.map(event => event.event_date));
    this.eventDays = days;
    this.cells?.forEach(button => this.label(button));
  }

  label(button) {
    const key = button.dataset.date;
    const value = calendarDate.from(key);
    const hasEvent = this.eventDays.has(key);
    button.classList.toggle("has-event", hasEvent);
    button.setAttribute("aria-label", value.toLocaleDateString("ru-RU", {dateStyle:"full"}) +
      (hasEvent ? ", есть события" : ""));
  }

  moveMonth(direction) {
    this.month = calendarDate.month(this.month, direction);
    this.focus = calendarDate.key(this.month);
    this.render();
    this.onSelect();
    this.container.querySelector(`[data-month="${direction}"]`).focus();
  }

  render() {
    this.observer.disconnect();
    const start = calendarDate.shift(this.month, -((this.month.getDay() + 6) % 7));
    const today = calendarDate.key(new Date());
    const monthName = this.month.toLocaleDateString("ru-RU", {month:"long", year:"numeric"});
    const dates = Array.from({length:42}, (_, index) => {
      const current = calendarDate.shift(start, index);
      const value = calendarDate.key(current);
      const outside = current.getMonth() !== this.month.getMonth();
      return `<div class="date-slot" role="presentation"><button type="button"
        class="day-cell${outside ? " outside" : ""}" data-date="${value}" role="gridcell" tabindex="${this.focus === value ? 0 : -1}"
        ${value === today ? 'aria-current="date"' : ""}><span>${current.getDate()}</span></button></div>`;
    });
    this.container.innerHTML = `
      <div class="calendar-header">
        <button type="button" class="icon-button" data-month="-1" aria-label="Предыдущий месяц">${this.icon("left")}</button>
        <strong aria-live="polite">${monthName}</strong>
        <button type="button" class="icon-button" data-month="1" aria-label="Следующий месяц">${this.icon("right")}</button>
      </div>
      <div class="weekdays" aria-hidden="true">${["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(day => `<span>${day}</span>`).join("")}</div>
      <div class="date-matrix" role="grid" aria-label="Выбор дат" aria-multiselectable="true">
        <svg class="calendar-links" aria-hidden="true"></svg>
        ${Array.from({length:6}, (_, i) => `<div class="date-row" role="row">${dates.slice(i * 7, i * 7 + 7).join("")}</div>`).join("")}
      </div>
      <div class="calendar-actions">
        <button class="text-button" type="button" data-reset-dates>Сбросить выбор</button>
        <small aria-live="polite" data-date-count></small>
        <details class="calendar-colors">
          <summary class="text-button" aria-label="Цвет выделения"><i class="calendar-swatch" aria-hidden="true"></i>Цвет</summary>
          <div class="calendar-palette">
            <label data-color-label>Выделение
              <select aria-label="Какое выделение перекрасить" data-color-target></select>
            </label>
            <div class="calendar-swatches" role="group" aria-label="Цвета выделения">
              ${Object.entries(calendarColors).map(([key, label]) =>
                `<button type="button" class="calendar-swatch" data-color="${key}" title="${label}" aria-label="${label}"></button>`).join("")}
            </div>
          </div>
        </details>
      </div>`;
    this.grid = this.container.querySelector(".date-matrix");
    this.lines = this.container.querySelector(".calendar-links");
    this.cells = [...this.grid.querySelectorAll("[data-date]")];
    this.cells.forEach(button => this.label(button));
    this.container.querySelectorAll("[data-month]").forEach(button => {
      button.addEventListener("click", () => this.moveMonth(Number(button.dataset.month)));
    });
    this.container.querySelector("[data-reset-dates]").addEventListener("click", () => this.commit([]));
    this.palette = this.container.querySelector(".calendar-colors");
    this.colorTarget = this.palette.querySelector("[data-color-target]");
    this.colorTarget.addEventListener("change", () => this.paintPalette());
    this.palette.addEventListener("focusout", event => {
      if (!this.palette.contains(event.relatedTarget)) this.palette.open = false;
    });
    this.palette.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !this.palette.open) return;
      event.stopPropagation();
      this.palette.open = false;
      this.palette.querySelector("summary").focus();
    });
    this.palette.querySelectorAll("button[data-color]").forEach(button => {
      button.addEventListener("click", () => this.recolor(button.dataset.color));
    });
    this.updatePalette();
    this.grid.addEventListener("click", event => {
      const button = event.target.closest("[data-date]");
      if (!button || (this.ignoreClick && event.detail)) return;
      this.setFocus(button.dataset.date, true);
      const key = this.focus;
      if (this.selected.has(key)) this.commit(this.withoutDates(new Set([key])));
      else this.commit([...this.groups, {dates:[key], links:[], color:this.color}]);
    });
    this.grid.addEventListener("focusin", event => {
      if (event.target.dataset.date) this.setFocus(event.target.dataset.date);
    });
    this.grid.addEventListener("keydown", event => {
      const offset = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7}[event.key];
      if (!offset) return;
      event.preventDefault();
      const next = calendarDate.shift(calendarDate.from(this.focus), offset);
      this.setFocus(calendarDate.key(next), true);
    });
    this.grid.addEventListener("pointerdown", event => this.start(event));
    this.grid.addEventListener("pointermove", event => this.move(event));
    this.grid.addEventListener("pointerup", event => this.end(event, false));
    this.grid.addEventListener("pointercancel", event => this.end(event, true));
    this.grid.addEventListener("lostpointercapture", event => this.end(event, true));
    this.observer.observe(this.grid);
    this.paint();
  }

  setFocus(key, focus = false) {
    this.focus = key;
    if (!this.cells.some(cell => cell.dataset.date === key)) {
      this.month = calendarDate.month(calendarDate.from(key));
      this.render();
    }
    this.cells.forEach(cell => { cell.tabIndex = cell.dataset.date === key ? 0 : -1; });
    if (focus) this.cells.find(cell => cell.dataset.date === key)?.focus({preventScroll:true});
  }

  start(event) {
    this.ignoreClick = false;
    if (event.button !== 0 || this.gesture) return;
    const target = event.target.closest("[data-date]");
    if (!target) return;
    this.gesture = {id:event.pointerId, x:event.clientX, y:event.clientY,
      lastX:event.clientX, lastY:event.clientY, dragged:false, lastDate:target.dataset.date,
      visited:new Set([target.dataset.date]), links:new Map()};
  }

  move(event) {
    const g = this.gesture;
    if (!g || g.id !== event.pointerId) return;
    if (!event.buttons) {
      this.end(event, true);
      return;
    }
    if (!g.dragged) {
      if (Math.hypot(event.clientX - g.x, event.clientY - g.y) < 5) return;
      this.grid.setPointerCapture(event.pointerId);
      g.dragged = true;
    }
    this.sample(g, event.clientX, event.clientY);
    this.paint(this.brushedGroups(g));
  }

  sample(g, currentX, currentY) {
    const dx = currentX - g.lastX;
    const dy = currentY - g.lastY;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 5));
    for (let step = 1; step <= steps; step += 1) {
      const el = document.elementFromPoint(g.lastX + dx * step / steps, g.lastY + dy * step / steps);
      const cell = el?.closest(".date-slot")?.firstElementChild;
      const key = cell && this.grid.contains(cell) ? cell.dataset.date : null;
      if (key && key !== g.lastDate) {
        g.visited.add(key);
        if (g.lastDate) {
          const pair = [g.lastDate, key].sort();
          g.links.set(pair.join("/"), pair);
        }
      }
      if (key) g.lastDate = key;
    }
    g.lastX = currentX;
    g.lastY = currentY;
  }

  end(event, cancelled) {
    const g = this.gesture;
    if (!g || g.id !== event.pointerId) return;
    this.gesture = null;
    if (!g.dragged) return;
    this.ignoreClick = true;
    if (cancelled) this.paint();
    else {
      this.sample(g, event.clientX, event.clientY);
      this.commit(this.brushedGroups(g));
    }
  }

  withoutDates(excluded) {
    return this.groups.flatMap(group => {
      const dates = group.dates.filter(key => !excluded.has(key));
      const links = group.links.filter(pair => pair.every(key => !excluded.has(key)));
      // Removing an interior date breaks the whole stroke into separate marks.
      if (group.links.length - links.length > 1)
        return dates.map(key => ({dates:[key], links:[], color:group.color}));
      return dates.length ? [{...group, dates, links}] : [];
    });
  }

  brushedGroups(gesture) {
    const start = [...gesture.visited][0];
    const anchor = this.groups.find(group => group.dates.includes(start));
    const dates = new Set([...(anchor?.dates ?? []), ...gesture.visited]);
    const links = new Map(gesture.links);
    for (const pair of anchor?.links ?? []) links.set(pair.join("/"), pair);
    return [...this.withoutDates(dates), {
      dates:[...dates], links:[...links.values()], color:anchor?.color ?? this.color,
    }];
  }

  updatePalette(target = this.groups.length - 1) {
    const format = key => calendarDate.from(key).toLocaleDateString("ru-RU", {day:"numeric", month:"short", year:"2-digit"});
    this.colorTarget.replaceChildren(...this.groups.map((group, index) => {
      const dates = [...group.dates].sort();
      const first = format(dates[0]);
      const label = dates.length === 1 ? first : `${first} – ${format(dates.at(-1))}`;
      return new Option(label, index);
    }));
    this.colorTarget.value = String(target);
    this.palette.querySelector("[data-color-label]").hidden = this.groups.length < 2;
    this.paintPalette();
  }

  paintPalette() {
    const color = this.groups[this.colorTarget.selectedIndex]?.color ?? this.color;
    this.palette.querySelector("summary .calendar-swatch").dataset.color = color;
    this.palette.querySelectorAll("button[data-color]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.color === color));
    });
  }

  recolor(color) {
    const target = this.colorTarget.selectedIndex;
    const groups = this.groups.map((group, index) => index === target ? {...group, color} : group);
    if (target < 0) this.color = color;
    this.commit(groups, target);
    this.palette.open = false;
    this.palette.querySelector("summary").focus();
  }

  commit(groups, target) {
    this.groups = groups;
    this.selected = new Set(groups.flatMap(group => group.dates));
    this.persist([...this.selected], {groups, color:this.color});
    this.updatePalette(target);
    this.paint();
    this.onSelect();
  }

  paint(groups = this.gesture?.dragged ? this.brushedGroups(this.gesture) : this.groups) {
    if (!this.grid?.isConnected) return;
    const rect = this.grid.getBoundingClientRect();
    const colors = new Map(groups.flatMap(group => group.dates.map(key => [key, group.color])));
    const points = new Map();
    this.cells.forEach(cell => {
      const key = cell.dataset.date;
      const color = colors.get(key);
      cell.setAttribute("aria-selected", String(Boolean(color)));
      if (!color) {
        delete cell.dataset.color;
        return;
      }
      cell.dataset.color = color;
      const box = cell.getBoundingClientRect();
      points.set(key, {x:box.left + box.width / 2 - rect.left, y:box.top + box.height / 2 - rect.top});
    });
    const next = groups.flatMap(group => group.links.map(([first, last]) => {
      const a = points.get(first);
      const b = points.get(last);
      if (!a || !b) return "";
      return `<line class="calendar-link" data-color="${group.color}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
    }));
    const linked = new Set(groups.flatMap(group => group.links.flat()));
    for (const cell of this.cells) cell.classList.toggle("linked", linked.has(cell.dataset.date));
    const lines = next.join("");
    this.lines.innerHTML = lines.replaceAll('class="calendar-link"', 'class="calendar-outline"') + lines;
    this.container.querySelector("[data-date-count]").textContent = colors.size ? `${colors.size} выбрано` : "";
  }
}
