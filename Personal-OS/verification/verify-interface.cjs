"use strict";

// Executes the real client script with a small DOM adapter and the actual HTTP API.
// Browser rendering, focus and native form validation still need a browser check.
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-interface-"));
const database = path.join(temporary, "test.db");
const python = process.env.WORKSHOP_PYTHON || "python3";

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.events = new Map();
    this.attributes = new Map();
    this.classList = { toggle: () => {}, add: () => {} };
    this.textContent = "";
    this.disabled = false;
    this.value = "";
  }
  append(...children) {
    for (const child of children) child.parentElement = this;
    this.children.push(...children);
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  addEventListener(type, handler) {
    this.events.set(type, handler);
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  closest() {
    return this.dataset?.filter ? this : null;
  }
  querySelectorAll(tag) {
    return this.children.filter(child => child.tag === tag);
  }
  querySelector() {
    return this.children.find(child => child.type === "submit");
  }
  click() {
    return this.parentElement?.events.get("click")?.({ target: this });
  }
  fire(type) {
    return this.events.get(type)?.({ target: this, preventDefault() {} });
  }
}

function visible(element, predicate) {
  if (predicate(element)) return element;
  for (const child of element.children) {
    const result = visible(child, predicate);
    if (result) return result;
  }
}

function appDom() {
  const ids = new Map(["projects", "board-status", "retry", "editor", "project-form",
    "form-status", "add", "cancel", "filters", "form-heading", "project-detail", "detail-content",
    "project-search", "project-sort", "view-table", "view-cards", "project-pages", "trash-items",
    "trash-pages"].map(id => [id, new Element(id)]));
  const source = fs.readFileSync(path.join(root, "static", "index.html"), "utf8");
  for (const id of ids.keys()) assert.ok(source.includes(`id="${id}"`));
  const editor = ids.get("editor");
  for (const dialog of [editor, ids.get("project-detail")]) {
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
  }
  const form = ids.get("project-form");
  form.elements = Object.fromEntries(["title", "description", "status"].map(name => [name, new Element(name)]));
  form.reset = () => {
    form.elements.title.value = "";
    form.elements.description.value = "";
    form.elements.status.value = "planned";
  };
  const submit = new Element("button");
  submit.type = "submit";
  form.append(submit);
  const navigation = ids.get("filters");

  for (const filter of ["all", "planned", "active", "done", "archived"]) {
    const button = new Element("button");
    button.dataset = { filter };
    navigation.append(button);
  }
  const document = {
    createElement: tag => new Element(tag),
    querySelector: selector => ids.get(selector.slice(1)) ??
      visible(ids.get("detail-content"), el => el.id === selector.slice(1)),
    querySelectorAll: () => navigation.children,
  };
  class FormValues {
    constructor(target) { this.target = target; }
    *[Symbol.iterator]() {
      for (const [key, value] of Object.entries(this.target.elements)) yield [key, value.value];
    }
  }
  return { ids, document, FormValues, navigation, form, editor };
}

async function start(port) {
  const child = spawn(python, [path.join(root, "app.py"), "--db", database,
    "serve", "--port", String(port)], { stdio: ["ignore", "pipe", "inherit"] });
  child.stdout.setEncoding("utf8");
  try {
    const [address] = await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => { throw new Error("Сервер завершился при запуске."); }),
    ]);
    return { child, address: address.trim() };
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function stop(server) {
  if (!server || server.child.exitCode !== null || server.child.signalCode !== null) return;
  const exited = once(server.child, "exit");
  server.child.kill();
  await exited;
}

async function main() {
  execFileSync(python, ["-c",
    "import sys; from app import migrate; from verification.fixtures_data import seed_dashboard; migrate(sys.argv[1]); seed_dashboard(sys.argv[1])",
    database], {cwd:root});
  let server = await start(0);
  try {
    const address = server.address;
    const { ids, document, FormValues, navigation, form, editor } = appDom();
    let requestDone;
    const firstListing = new Promise(resolve => { requestDone = resolve; });
    let firstRead = true;
    let release;
    const loading = new Promise(resolve => { release = resolve; });
    const script = fs.readFileSync(path.join(root, "static", "board.js"), "utf8");
    vm.runInNewContext(script, { document, FormData: FormValues, AbortSignal,
      location: {hash: ""}, addEventListener() {},
      studioDashboard: {init() {}, render() {}, open() {}},
      fetch: async (route, options) => {
        if (route === "/api/projects" && firstRead) {
          firstRead = false;
          await loading;
          const result = await fetch(address + route, options);
          const json = result.json.bind(result);
          result.json = async () => {
            const data = await json();
            setImmediate(requestDone);
            return data;
          };
          return result;
        }
        return fetch(address + route, options);
      },
    });
    assert.equal(ids.get("board-status").textContent, "Загружаем проекты…");
    release();
    await firstListing;
    const board = ids.get("projects");
    assert.ok(visible(board, el => el.textContent === "Работы"));
    console.log("JS: загрузка и отображение начальной доски.");

    ids.get("add").fire("click");
    form.elements.title.value = "Проверка формы";
    form.elements.description.value = "Этот текст должен сохраниться при сбое.";
    form.elements.status.value = "active";
    await stop(server);
    await form.fire("submit");
    assert.equal(editor.open, true);
    assert.match(ids.get("form-status").textContent, /Сервер недоступен/);
    assert.equal(form.elements.title.value, "Проверка формы");
    assert.equal(form.elements.description.value, "Этот текст должен сохраниться при сбое.");
    assert.equal(form.elements.status.value, "active");
    console.log("JS: остановленный сервер, форма открыта, все поля сохранены.");

    server = await start(new URL(address).port);
    await form.fire("submit");
    assert.equal(editor.open, false);
    assert.equal(ids.get("board-status").textContent, "Проект создан.");
    const detail = ids.get("detail-content");
    const open = label => visible(board, el => el.tag === "button" && el.textContent === label).fire("click");
    const button = label => visible(detail, el => el.tag === "button" && el.textContent === label);
    await open("Проверка формы");
    await button("Изменить").fire("click");
    form.elements.title.value = "Проверка архива";
    await form.fire("submit");
    assert.ok(visible(board, el => el.textContent === "Проверка архива"));
    const taskForm = visible(detail, el => el.tag === "form");
    taskForm.children[0].value = "Новая учебная задача";
    taskForm.children[1].value = "high";
    await taskForm.fire("submit");
    const taskPriority = visible(detail, el => el.attributes.get("aria-label") === "Приоритет задачи «Новая учебная задача»");
    assert.equal(taskPriority.value, "high");
    taskPriority.value = "low";
    await taskPriority.fire("change");
    const priorityFilter = visible(detail, el => el.id === "task-priority-filter");
    priorityFilter.value = "high";
    priorityFilter.fire("change");
    assert.equal(visible(detail, el => el.textContent === "Новая учебная задача"), undefined);
    priorityFilter.value = "low";
    priorityFilter.fire("change");
    assert.ok(visible(detail, el => el.textContent === "Новая учебная задача"));
    await button("Завершить").fire("click");
    assert.ok(visible(detail, el => el.textContent === "Задачи: 1 из 1"));
    assert.match(visible(detail, el => el.tag === "time").dateTime, /T\d{2}:\d{2}:\d{2}\.000Z$/);
    assert.equal(button("В архив"), undefined);
    await button("Изменить").fire("click");
    form.elements.status.value = "done";
    await form.fire("submit");
    await button("В архив").fire("click");
    assert.ok(!visible(board, el => el.textContent === "Проверка архива"));
    navigation.children.find(el => el.dataset.filter === "archived").click();
    await open("Проверка архива");
    assert.ok(visible(detail, el => el.tag === "time"));
    console.log("JS: редактирование, приоритет, фильтр, время завершения и архив завершённого проекта.");

  } finally {
    await stop(server);
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
