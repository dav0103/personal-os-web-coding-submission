"""Local Personal OS backend using Python and SQLite."""
import argparse
from contextlib import contextmanager
from datetime import date, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlsplit
import webbrowser
from uuid import uuid4

from mail_import import LIMIT as MAIL_LIMIT, parse_message, store_message
from mail_rules import analyze

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / "data" / "personal-os.db"
STATUSES = {"planned", "active", "done"}
PRIORITIES = {"low", "normal", "high"}
TASKS_WITH_HISTORY_SQL = """
SELECT tasks.id, tasks.project_id, tasks.title, tasks.done, tasks.priority,
       strftime('%Y-%m-%dT%H:%M:%SZ', completions.completed_at) AS completed_at
FROM tasks LEFT JOIN completions ON completions.task_id = tasks.id
"""
PROJECT_FIELDS = "id,title,description,status,archived,updated_at,finished_at"
PROJECT_TASKS_SQL = TASKS_WITH_HISTORY_SQL + "WHERE tasks.project_id=? AND tasks.deleted_at IS NULL ORDER BY tasks.id"
TRASH_RETENTION = "-30 days"


class InputError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


@contextmanager
def connect(path, *, read_only=False):
    path = Path(path)
    if read_only:
        db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=8)
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            pass
        else:
            os.close(descriptor)
        db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def migrate(path, through=None):
    with connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        current = db.execute("PRAGMA user_version").fetchone()[0]
        for script in sorted((ROOT / "migrations").glob("*.sql")):
            version = int(script.stem)
            if through is not None and version > through:
                break
            if current >= version:
                continue
            statement = ""
            for line in script.read_text(encoding="utf-8").splitlines(keepends=True):
                statement += line
                if sqlite3.complete_statement(statement):
                    db.execute(statement)
                    statement = ""
            if statement.strip():
                raise ValueError(f"Незавершённая команда в миграции {script.name}.")
            db.execute(f"PRAGMA user_version = {version}")


def backup(source, destination):
    source, destination = Path(source), Path(destination)
    if source.resolve() == destination.resolve():
        raise ValueError("Укажи новый файл назначения.")
    if not source.is_file():
        raise ValueError("Исходная база не найдена.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.close(os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
    except FileExistsError as error:
        raise ValueError("Укажи новый файл назначения.") from error
    try:
        with connect(source, read_only=True) as original, connect(destination) as copy:
            original.backup(copy)
            integrity_ok = copy.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
            foreign_keys_ok = copy.execute("PRAGMA foreign_key_check").fetchone() is None
            if not integrity_ok or not foreign_keys_ok:
                raise ValueError("Проверка целостности копии не пройдена.")
    except (ValueError, sqlite3.Error, OSError):
        destination.unlink(missing_ok=True)
        raise


def field(data, key, maximum, required=True):
    value = data.get(key, "")
    label = {"title": "Название", "description": "Описание", "text": "Текст",
             "author": "Отправитель", "url": "Ссылка"}[key]
    if not isinstance(value, str):
        raise InputError(f"Поле «{label}» должно быть текстом.")
    value = value.strip()
    if required and not value:
        raise InputError(f"Заполни поле «{label}».")
    if len(value) > maximum:
        raise InputError(f"Сократи поле «{label}» до {maximum} символов.")
    value.encode("utf-8")
    return value


def project(db, project_id):
    row = db.execute(
        "SELECT " + PROJECT_FIELDS + " FROM projects WHERE id=? AND deleted_at IS NULL", (project_id,),
    ).fetchone()
    if row is None:
        raise InputError("Проект не найден.", 404)
    return row


def linked_tasks(db):
    return db.execute("""SELECT t.id,t.title,t.description,t.done,t.priority,t.due_date,t.source_id,m.project_id
                         FROM personal_tasks t JOIN inbox_projects m ON m.source_id=t.source_id
                         JOIN projects p ON p.id=m.project_id
                         WHERE t.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY t.rowid""")

def get_projects(db):
    db.execute("BEGIN")
    projects = {r["id"]: {**dict(r), "tasks": []} for r in db.execute(
        "SELECT " + PROJECT_FIELDS + " FROM projects WHERE deleted_at IS NULL ORDER BY archived,id DESC"
    )}
    for task in db.execute(TASKS_WITH_HISTORY_SQL + """
        JOIN projects ON projects.id=tasks.project_id
        WHERE projects.deleted_at IS NULL AND tasks.deleted_at IS NULL ORDER BY tasks.project_id,tasks.id
    """):
        projects[task["project_id"]]["tasks"].append(dict(task))
    for task in linked_tasks(db):
        projects[task["project_id"]]["tasks"].append(dict(task))
    return list(projects.values())


def complete(db, task_id, fail=False):
    db.execute("BEGIN IMMEDIATE")
    task = db.execute(
        "SELECT tasks.done, projects.archived FROM tasks JOIN projects "
        "ON projects.id=tasks.project_id WHERE tasks.id=? "
        "AND tasks.deleted_at IS NULL AND projects.deleted_at IS NULL", (task_id,)
    ).fetchone()
    if task is None:
        raise InputError("Задача не найдена.", 404)
    if task["archived"]:
        raise InputError("Проект в архиве.", 409)
    if task["done"]:
        return {"done": True, "already_completed": True}
    db.execute("UPDATE tasks SET done=1 WHERE id=?", (task_id,))
    if fail:
        raise InputError("Учебный сбой: операция отменена целиком.", 503)
    db.execute("INSERT INTO completions(task_id) VALUES (?)", (task_id,))
    return {"done": True, "already_completed": False}


def new_work_id(db, kind):
    return db.execute("SELECT last_id+1 FROM work_ids WHERE kind=?", (kind,)).fetchone()[0]


def purge_trash(db):
    for table in ("projects", "tasks", "personal_tasks"):
        db.execute(f"DELETE FROM {table} WHERE deleted_at <= datetime('now',?)", (TRASH_RETENTION,))


def trash_records(db):
    db.execute("BEGIN IMMEDIATE")
    purge_trash(db)
    projects = db.execute("""
        SELECT id,title,deleted_at,datetime(deleted_at,'+30 days') AS expires_at
        FROM projects WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id DESC
    """)
    tasks = db.execute("""
        SELECT tasks.id,tasks.title,project_id,projects.title AS project_title,tasks.deleted_at,
               datetime(tasks.deleted_at,'+30 days') AS expires_at,'tasks' AS kind
        FROM tasks JOIN projects ON projects.id=tasks.project_id
        WHERE tasks.deleted_at IS NOT NULL AND projects.deleted_at IS NULL ORDER BY tasks.deleted_at DESC,tasks.id DESC
    """)
    linked = db.execute("""
        SELECT t.id,t.title,m.project_id,coalesce(p.title,'Входящие') AS project_title,t.deleted_at,
               datetime(t.deleted_at,'+30 days') AS expires_at,'personal-tasks' AS kind
        FROM personal_tasks t LEFT JOIN inbox_projects m ON m.source_id=t.source_id
        LEFT JOIN projects p ON p.id=m.project_id WHERE t.deleted_at IS NOT NULL
    """)
    return {"projects": [dict(row) for row in projects], "tasks": [dict(row) for row in (*tasks, *linked)]}


def restore_work(db, kind, key):
    db.execute("BEGIN IMMEDIATE")
    if kind == "tasks":
        entry = db.execute("SELECT project_id FROM tasks WHERE id=?", (key,)).fetchone()
        if entry is None:
            raise InputError("Задача не найдена.", 404)
        project(db, entry["project_id"])
    result = db.execute(
        f"UPDATE {kind} SET deleted_at=NULL WHERE id=? AND deleted_at > datetime('now',?)",
        (key, TRASH_RETENTION),
    )
    if not result.rowcount:
        raise InputError("Запись недоступна для восстановления.", 404)
    return {"id": key}


def trash_linked_task(db, project_id, task_id):
    db.execute("BEGIN IMMEDIATE")
    if project(db, project_id)["archived"]:
        raise InputError("Проект в архиве.", 409)
    if not db.execute("""
        UPDATE personal_tasks SET deleted_at=coalesce(deleted_at,CURRENT_TIMESTAMP)
        WHERE id=? AND source_id IN (SELECT source_id FROM inbox_projects WHERE project_id=?)
    """, (task_id, project_id)).rowcount:
        raise InputError("Задача не найдена в проекте.", 404)
    return {"id": task_id}


def task_priority(data, default=None):
    priority = data.get("priority", default)
    if not isinstance(priority, str) or priority not in PRIORITIES:
        raise InputError("Выбери допустимый приоритет задачи.")
    return priority


RECORD_ID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
PLANNING_RECORD = re.compile(rf"/api/(personal-tasks|events)(?:/({RECORD_ID}))?")


def calendar_value(data, key, required=False, *, clock=False):
    value = data.get(key)
    if value in ("", None) and not required:
        return None
    pattern = r"[0-9]{2}:[0-9]{2}" if clock else r"[0-9]{4}-[0-9]{2}-[0-9]{2}"
    try:
        if isinstance(value, str) and re.fullmatch(pattern, value):
            (time if clock else date).fromisoformat(value)
            return value
    except ValueError:
        pass
    raise InputError("Укажи корректное время." if clock else "Укажи корректную дату.")


def with_proposal(db, item):
    project = db.execute("SELECT title FROM projects JOIN inbox_projects ON project_id=id WHERE source_id=? AND deleted_at IS NULL",
                         (item["id"],)).fetchone()
    if project:
        item["project"] = project["title"]
        if item["opened"] and not item["taskId"] and item["sent_day"]:
            item["proposal"] = analyze(item["text"], date.fromisoformat(item["sent_day"]))
    return item


def inbox(db, method, data):
    if method == "GET":
        return 200, [with_proposal(db, dict(row)) for row in db.execute("""
            SELECT i.*, CASE WHEN i.opened THEN t.id END AS taskId FROM inbox i
            LEFT JOIN personal_tasks t ON t.source_id=i.id AND t.deleted_at IS NULL ORDER BY i.rowid DESC
        """)]
    if method != "POST":
        raise InputError("Такой маршрут не найден.", 404)
    if data.get("kind") not in ("mail", "message"):
        raise InputError("Выбери источник.")
    url = field(data, "url", 2048, False)
    if url:
        try:
            parsed = urlsplit(url)
            if (parsed.scheme not in ("http", "https") or not parsed.hostname
                    or parsed.username is not None or parsed.port == 0
                    or re.search(r"[\\\s\x00-\x1f]", url)):
                raise ValueError
        except ValueError:
            raise InputError("Используй ссылку https:// или http:// без логина и пароля.")
    item = dict(id=str(uuid4()), kind=data["kind"], title=field(data, "title", 160),
                author=field(data, "author", 120, False), text=field(data, "text", 8000), url=url)
    db.execute("INSERT INTO inbox(id,kind,title,author,text,url) VALUES(:id,:kind,:title,:author,:text,:url)", item)
    return 201, dict(item, opened=0, sent_day=None)


def open_source(db, key):
    db.execute("BEGIN IMMEDIATE")
    item = db.execute("SELECT * FROM inbox WHERE id=?", (key,)).fetchone()
    if not item:
        raise InputError("Письмо не найдено.", 404)
    linked = db.execute("SELECT id,deleted_at FROM personal_tasks WHERE source_id=?", (key,)).fetchone()
    task_id = linked["id"] if linked and not linked["deleted_at"] else None
    if not item["opened"]:
        if not linked and item["sent_day"] and not db.execute(
                "SELECT 1 FROM inbox_projects WHERE source_id=?", (key,)).fetchone():
            task = analyze(item["text"], date.fromisoformat(item["sent_day"]))
            if task:
                task_id = str(uuid4())
                db.execute("""INSERT INTO personal_tasks(id,title,due_date,priority,source_id)
                              VALUES (?,?,?,?,?)""", (task_id, *task, key))
        db.execute("UPDATE inbox SET opened=1 WHERE id=?", (key,))
    return 200, with_proposal(db, dict(item, opened=1, taskId=task_id))


def planning_record(db, method, kind, record_id, data):
    # Table and column names come from the route, never from a client payload.
    is_task = kind == "personal-tasks"
    table = "personal_tasks" if is_task else "calendar_events"
    dates = "due_date" if is_task else "event_date"
    detail = "priority" if is_task else "event_time"
    if method == "GET" and record_id is None:
        # Legacy imports retain their task and notes until the first open.
        visible = (
            "WHERE deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM inbox "
            "WHERE id=personal_tasks.source_id AND opened=0)" if is_task else ""
        )
        return 200, [dict(row) for row in db.execute(f"SELECT * FROM {table} {visible} ORDER BY {dates}, {detail}, id")]
    if method == "POST" and record_id is None:
        record_id = data.get("id")
        if not isinstance(record_id, str) or not re.fullmatch(RECORD_ID, record_id):
            raise InputError("У записи должен быть корректный идентификатор.")
    elif record_id is None or method not in {"GET", "PUT", "PATCH", "DELETE"}:
        raise InputError("Такой маршрут не найден.", 404)

    if method != "GET":
        db.execute("BEGIN IMMEDIATE")
    existing = db.execute(f"SELECT * FROM {table} WHERE id=?", (record_id,)).fetchone()
    if existing is not None and is_task and existing["deleted_at"]:
        raise InputError("Задача находится в удалённых.", 409)
    if method == "DELETE":
        db.execute(f"DELETE FROM {table} WHERE id=?", (record_id,))
        return 200, {"id": record_id}
    if method != "POST" and existing is None:
        raise InputError("Запись не найдена.", 404)
    if method == "GET":
        return 200, dict(existing)
    if method == "PATCH":
        if not is_task or type(data.get("done")) is not bool:
            raise InputError("Укажи статус выполнения задачи.")
        db.execute("UPDATE personal_tasks SET done=? WHERE id=?", (int(data["done"]), record_id))
    else:
        values = (
            field(data, "title", 160),
            field(data, "description", 600, False),
            calendar_value(data, dates, required=not is_task),
            task_priority(data, "normal") if is_task else calendar_value(data, detail, clock=True),
        )
        if method == "POST":
            source = data.get("source_id") if is_task else None
            if source is not None:
                if not isinstance(source, str) or not re.fullmatch(RECORD_ID, source):
                    raise InputError("Некорректный источник.")
                if not db.execute("SELECT 1 FROM inbox WHERE id=?", (source,)).fetchone():
                    raise InputError("Исходное сообщение не найдено.", 404)
            if existing is not None:
                if is_task and existing["source_id"] != source:
                    raise InputError("У задачи другой источник.", 409)
                if tuple(existing[column] for column in ("title", "description", dates, detail)) != values:
                    raise InputError("Запись с этим идентификатором уже сохранена с другими данными.", 409)
                return 200, dict(existing)
            if source:
                db.execute("UPDATE inbox SET opened=1 WHERE id=?", (source,))
                linked = db.execute("SELECT * FROM personal_tasks WHERE source_id=?", (source,)).fetchone()
                if linked:
                    if linked["deleted_at"]:
                        raise InputError("Связанная задача находится в удалённых.", 409)
                    return 200, dict(linked)
                db.execute("INSERT INTO personal_tasks(title,description,due_date,priority,id,source_id) "
                           "VALUES(?,?,?,?,?,?)", (*values, record_id, source))
            else:
                db.execute(f"INSERT INTO {table}(title, description, {dates}, {detail}, id) VALUES (?,?,?,?,?)",
                       (*values, record_id))
        else:
            db.execute(f"UPDATE {table} SET title=?, description=?, {dates}=?, {detail}=? WHERE id=?",
                       (*values, record_id))
    return (201 if method == "POST" else 200), dict(db.execute(
        f"SELECT * FROM {table} WHERE id=?", (record_id,)
    ).fetchone())


def dispatch(db, method, path, data, simulate=False):
    if path == "/api/health" and method == "GET":
        db.execute(TASKS_WITH_HISTORY_SQL + "LIMIT 0")
        db.execute("SELECT id FROM personal_tasks LIMIT 0")
        db.execute("SELECT id FROM calendar_events LIMIT 0")
        db.execute("SELECT source_id FROM personal_tasks LEFT JOIN inbox ON inbox.id=source_id LIMIT 0")
        return 200, {"status": "ok"}
    opening = re.fullmatch(rf"/api/inbox/({RECORD_ID})/open", path)
    if opening and method == "POST":
        return open_source(db, opening[1])
    if path == "/api/inbox":
        return inbox(db, method, data)
    linked_trash = re.fullmatch(rf"/api/projects/([0-9]{{1,15}})/inbox-tasks/({RECORD_ID})/trash", path)
    if linked_trash and method == "POST":
        return 200, trash_linked_task(db, int(linked_trash[1]), linked_trash[2])
    linked_restore = re.fullmatch(rf"/api/personal-tasks/({RECORD_ID})/restore", path)
    if linked_restore and method == "POST":
        return 200, restore_work(db, "personal_tasks", linked_restore[1])
    planning = PLANNING_RECORD.fullmatch(path)
    if planning:
        return planning_record(db, method, *planning.groups(), data)
    if path == "/api/projects" and method == "GET":
        return 200, get_projects(db)
    if path == "/api/trash" and method == "GET":
        return 200, trash_records(db)
    project_action = re.fullmatch(r"/api/projects/([0-9]{1,15})/(trash|restore|unarchive)", path)
    if project_action and method == "POST":
        project_id, action = project_action.groups()
        key = int(project_id)
        if action == "restore":
            return 200, restore_work(db, "projects", key)
        db.execute("BEGIN IMMEDIATE")
        if action == "trash":
            # Keep the original deadline if a client retries a deletion.
            if not db.execute("UPDATE projects SET deleted_at=coalesce(deleted_at,CURRENT_TIMESTAMP) WHERE id=?",
                              (key,)).rowcount:
                raise InputError("Проект не найден.", 404)
        else:
            project(db, key)
            db.execute("UPDATE projects SET archived=0 WHERE id=?", (key,))
        return 200, {"id": key}
    match = re.fullmatch(r"/api/projects(?:/([0-9]{1,15})(/tasks)?)?", path)
    if match:
        project_id, task_path = match.groups()
        if method == "GET" and project_id and not task_path:
            db.execute("BEGIN")
            row = project(db, int(project_id))
            tasks = [dict(task) for task in db.execute(PROJECT_TASKS_SQL, (row["id"],))]
            tasks.extend(dict(t) for t in linked_tasks(db) if t["project_id"] == row["id"])
            return 200, {**dict(row), "tasks": tasks}
        if method == "POST" and task_path:
            db.execute("BEGIN IMMEDIATE")
            if project(db, int(project_id))["archived"]:
                raise InputError("Проект в архиве.", 409)
            new = db.execute("INSERT INTO tasks(id,project_id,title,priority) VALUES (?,?,?,?)",
                             (new_work_id(db, "tasks"), int(project_id), field(data, "title", 80), task_priority(data, "normal")))
            return 201, {"id": new.lastrowid}
        if method == "DELETE" and project_id and not task_path:
            db.execute("BEGIN IMMEDIATE")
            entry = project(db, int(project_id))
            if entry["status"] != "done" and not entry["archived"]:
                raise InputError("В архив можно перенести только завершённый проект.", 409)
            db.execute("UPDATE projects SET archived=1 WHERE id=?", (int(project_id),))
            return 200, {"archived": True}
        if (method == "POST" and not project_id) or (method == "PUT" and project_id and not task_path):
            status = data.get("status", "planned")
            if not isinstance(status, str) or status not in STATUSES:
                raise InputError("Выбери доступный статус.")
            values = (field(data, "title", 80), field(data, "description", 600, False), status)
            if method == "POST":
                db.execute("BEGIN IMMEDIATE")
                new = db.execute("INSERT INTO projects(id,title,description,status) VALUES (?,?,?,?)",
                                 (new_work_id(db, "projects"), *values))
                return 201, {"id": new.lastrowid}
            db.execute("BEGIN IMMEDIATE")
            if project(db, int(project_id))["archived"]:
                raise InputError("Проект в архиве.", 409)
            db.execute("UPDATE projects SET title=?,description=?,status=? WHERE id=?",
                       (*values, int(project_id)))
            return 200, {"id": int(project_id)}
    task = re.fullmatch(r"/api/tasks/([0-9]{1,15})/complete", path)
    if task and method == "POST":
        return 200, complete(db, int(task[1]), simulate)
    task = re.fullmatch(r"/api/tasks/([0-9]{1,15})/restore", path)
    if task and method == "POST":
        return 200, restore_work(db, "tasks", int(task[1]))
    task = re.fullmatch(r"/api/tasks/([0-9]{1,15})", path)
    if task and method in ("PATCH", "DELETE"):
        key = int(task[1])
        db.execute("BEGIN IMMEDIATE")
        entry = db.execute("SELECT project_id,deleted_at FROM tasks WHERE id=?", (key,)).fetchone()
        if entry is None or (entry["deleted_at"] and method == "PATCH"):
            raise InputError("Задача не найдена.", 404)
        if project(db, entry["project_id"])["archived"]:
            raise InputError("Проект в архиве.", 409)
        if method == "DELETE":
            db.execute("UPDATE tasks SET deleted_at=coalesce(deleted_at,CURRENT_TIMESTAMP) WHERE id=?", (key,))
            db.execute("UPDATE projects SET updated_at=CURRENT_TIMESTAMP WHERE id=?", (entry["project_id"],))
            return 200, {"id": key}
        priority = task_priority(data)
        db.execute("UPDATE tasks SET priority=? WHERE id=?", (priority, key))
        return 200, {"id": key, "priority": priority}
    raise InputError("Такой маршрут не найден.", 404)


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, path, port=0, demo_failure=False, *, bind="127.0.0.1"):
        self.db_path = Path(path)
        self.demo_failure = demo_failure
        super().__init__((bind, port), Handler)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        self.request.settimeout(12)
        super().setup()

    def send_body(self, status, content_type, data):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(data)

    def log_request(self, code="-", size="-"):
        self.log_message("%s %s %s", self.command, code, size)

    def read_body(self, limit):
        lengths = self.headers.get_all("Content-Length", [])
        if self.headers.get("Transfer-Encoding") is not None or len(lengths) > 1:
            raise InputError("Некорректный формат передачи запроса.")
        size = int(lengths[0]) if lengths else 0
        if not 0 <= size <= limit:
            raise InputError("Запрос слишком большой.", 413)
        raw = self.rfile.read(size)
        if len(raw) != size:
            raise InputError("Не удалось прочитать запрос целиком.")
        return raw

    def handle_request(self):
        assets = {
            "/": ("personal.html", "text/html"), "/projects": ("index.html", "text/html"),
            "/style.css": ("style.css", "text/css"), "/personal.css": ("personal.css", "text/css"),
            "/theme.css": ("theme.css", "text/css"),
            "/board.js": ("board.js", "application/javascript"),
            "/dashboard.js": ("dashboard.js", "application/javascript"),
            "/personal.js": ("personal.js", "application/javascript"),
            "/organizer.js": ("organizer.js", "application/javascript"),
            "/organizer.css": ("organizer.css", "text/css"),
            "/calendar.js": ("calendar.js", "application/javascript"),
            "/spaces.js": ("spaces.js", "application/javascript"),
            "/app-icon.svg": ("app-icon.svg", "image/svg+xml"),
            "/golos.woff": ("golos.woff", "font/woff"),
        }
        port = self.server.server_port
        hosts = self.headers.get_all("Host", [])
        if len(hosts) != 1 or hosts[0] not in (f"127.0.0.1:{port}", f"localhost:{port}"):
            self.send_body(403, "text/plain; charset=utf-8", "Используй локальный адрес приложения.".encode())
            return
        try:
            target = urlsplit(self.path)
            if target.scheme or target.netloc:
                raise InputError("Некорректный адрес запроса.")
            path = target.path
            if self.command == "GET" and path in assets:
                filename, mime = assets[path]
                self.send_body(200, mime if mime.startswith("font/") else mime + "; charset=utf-8",
                               (ROOT / "static" / filename).read_bytes())
                return
            origins = self.headers.get_all("Origin", [])
            if origins not in ([], [f"http://{hosts[0]}"]) or self.headers.get("Sec-Fetch-Site") == "cross-site":
                raise InputError("Запрос с другого сайта отклонён.", 403)
            if self.command == "POST" and path == "/api/inbox/import":
                if self.headers.get_content_type() != "message/rfc822":
                    raise InputError("Выбери файл .eml.", 415)
                raw = self.read_body(MAIL_LIMIT)
                try:
                    item = parse_message(raw)
                except ValueError as error:
                    raise InputError(str(error)) from error
                with connect(self.server.db_path) as db:
                    result = store_message(db, item, "Импорт .eml")
                self.send_body(201 if result["imported"] else 200, "application/json; charset=utf-8",
                               json.dumps(result).encode())
                return
            data = {}
            if self.command in {"POST", "PUT", "PATCH", "DELETE"}:
                if self.headers.get_content_type() != "application/json":
                    raise InputError("Отправь объект JSON.", 415)
                raw = self.read_body(131072 if path == "/api/inbox" else 16000)
                data = json.loads(raw or b"{}")
                if not isinstance(data, dict):
                    raise InputError("Ожидается объект JSON.")
            fail = self.server.demo_failure and self.headers.get("X-Classroom-Failure") == "1"
            with connect(self.server.db_path) as db:
                status, result = dispatch(db, self.command, path, data, fail)
        except InputError as error:
            status, result = error.status, {"error": str(error)}
        except (ValueError, RecursionError):
            status, result = 400, {"error": "Не удалось прочитать данные запроса."}
        except sqlite3.IntegrityError:
            status, result = 409, {"error": "Данные нарушают ограничения базы."}
        except sqlite3.OperationalError:
            status, result = 503, {"error": "База временно недоступна."}
        body = json.dumps(result, ensure_ascii=False).encode()
        self.send_body(status, "application/json; charset=utf-8", body)

    do_GET = handle_request
    do_POST = handle_request
    do_PUT = handle_request
    do_PATCH = handle_request
    do_DELETE = handle_request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=str(DEFAULT_DB))
    sub = parser.add_subparsers(dest="command", required=True)
    start = sub.add_parser("serve")
    start.add_argument("--port", type=int, default=8765)
    start.add_argument("--bind", choices=("127.0.0.1", "0.0.0.0"), default="127.0.0.1",
                       help="По умолчанию локальный адрес; 0.0.0.0 предусмотрен для контейнера.")
    start.add_argument("--open-browser", action="store_true")
    sub.add_parser("migrate").add_argument("--through", type=int)
    sub.add_parser("backup").add_argument("target")
    sub.add_parser("restore").add_argument("target")
    sub.add_parser("explain")
    args = parser.parse_args()
    if args.command == "migrate":
        migrate(args.db, args.through)
    elif args.command in {"backup", "restore"}:
        backup(args.db, args.target)
    elif args.command == "explain":
        with connect(args.db) as db:
            for row in db.execute("EXPLAIN QUERY PLAN " + PROJECT_TASKS_SQL, (1,)):
                print(row["detail"])
    else:
        migrate(args.db)
        with connect(args.db) as db:
            purge_trash(db)
        with Server(args.db, args.port, bind=args.bind) as server:
            address = f"http://127.0.0.1:{server.server_port}"
            print(address, flush=True)
            if args.open_browser:
                webbrowser.open(address)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
