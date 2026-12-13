"""Eight classroom acceptance checks. Each test starts from its own database."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import json
from pathlib import Path
from queue import Queue
import sqlite3
from subprocess import PIPE, DEVNULL, Popen, TimeoutExpired
import sys
from tempfile import TemporaryDirectory
from threading import Barrier, Thread
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from app import ROOT, Server, backup, connect, migrate
from verification.fixtures_data import seed


@contextmanager
def running(db, failure=False):
    with Server(db, demo_failure=failure) as server:
        worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
        worker.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            worker.join()


@contextmanager
def running_as_process(db):
    command = [sys.executable, str(ROOT / "app.py"), "--db", str(db), "serve", "--port", "0"]
    with Popen(command, stdout=PIPE, stderr=DEVNULL, text=True) as process:
        ready = Queue()

        def read_address():
            ready.put(process.stdout.readline().strip())

        listener = Thread(target=read_address, daemon=True)
        listener.start()
        try:
            address = ready.get(timeout=10)
            if not address.startswith("http://127.0.0.1:"):
                raise RuntimeError("Дочерний backend не запустился.")
            yield address, process.pid
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
            listener.join(timeout=2)


def call(base, path, method="GET", data=None, headers=None):
    payload = None if method == "GET" else json.dumps(data or {}).encode()
    full_headers = {"Content-Type": "application/json", **(headers or {})}
    request = Request(base + path, data=payload, headers=full_headers, method=method)
    try:
        with urlopen(request, timeout=10) as reply:
            return reply.status, json.load(reply)
    except HTTPError as error:
        with error:
            return error.code, json.load(error)


def rows(path, query, args=()):
    with connect(path) as db:
        return [tuple(row) for row in db.execute(query, args)]


class WorkshopChecks(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.db = self.root / "workshop.db"
        migrate(self.db)
        seed(self.db)

    def test_1_project_crud(self):
        with running(self.db) as base:
            code, payload = call(base, "/api/projects", "POST", {"title": "Учебный эскиз"})
            self.assertEqual(code, 201)
            key = payload["id"]
            self.assertIn(key, [p["id"] for p in call(base, "/api/projects")[1]])
            self.assertEqual(rows(self.db, "SELECT title FROM projects WHERE id=?", (key,)), [("Учебный эскиз",)])
            task_status, task = call(base, f"/api/projects/{key}/tasks", "POST", {
                "title": "Нарисовать набросок", "priority": "high",
            })
            self.assertEqual(task_status, 201)
            task_route = f"/api/tasks/{task['id']}"
            self.assertEqual(rows(self.db, "SELECT priority FROM tasks WHERE id=?", (task["id"],)), [("high",)])
            self.assertEqual(call(base, task_route, "PATCH", {"priority": "low"})[0], 200)
            second_status, second_view = call(base, f"/api/projects/{key}", headers={"User-Agent": "Workshop classroom client B"})
            self.assertEqual(second_status, 200)
            self.assertEqual(second_view["tasks"][0]["priority"], "low")
            self.assertEqual(call(base, f"/api/projects/{key}", "PUT", {"title": "Учебная обложка", "status": "active"})[0], 200)
            self.assertEqual(rows(self.db, "SELECT title,status FROM projects WHERE id=?", (key,)), [("Учебная обложка", "active")])
            self.assertEqual(call(base, f"/api/projects/{key}", "DELETE")[0], 409)
            self.assertEqual(call(base, f"/api/projects/{key}", "PUT", {"title": "Учебная обложка", "status": "done"})[0], 200)
            self.assertEqual(call(base, f"/api/projects/{key}", "DELETE")[0], 200)
            self.assertEqual(rows(self.db, "SELECT archived FROM projects WHERE id=?", (key,)), [(1,)])
            archived = next(p for p in call(base, "/api/projects")[1] if p["id"] == key)
            self.assertEqual(archived["archived"], 1)
            self.assertEqual([entry["id"] for entry in archived["tasks"]], [task["id"]])
            self.assertEqual(call(base, task_route + "/complete", "POST")[0], 409)
            self.assertEqual(call(base, task_route, "PATCH", {"priority": "normal"})[0], 409)

    def test_project_and_task_trash_lifecycle(self):
        with running(self.db) as base:
            key = call(base, "/api/projects", "POST", {"title": "Проект из корзины"})[1]["id"]
            project = f"/api/projects/{key}"
            task = call(base, project + "/tasks", "POST", {"title": "Сохранить задачу"})[1]["id"]
            task_path = f"/api/tasks/{task}"
            self.assertEqual(call(base, task_path, "DELETE")[0], 200)
            deleted_at = call(base, "/api/trash")[1]["tasks"][0]["deleted_at"]
            self.assertEqual(call(base, task_path, "DELETE")[0], 200)
            self.assertEqual(call(base, "/api/trash")[1]["tasks"][0]["deleted_at"], deleted_at)
            self.assertEqual(call(base, project)[1]["tasks"], [])
            self.assertEqual(call(base, project + "/trash", "POST")[0], 200)
            self.assertEqual(call(base, project)[0], 404)
            self.assertEqual(call(base, "/api/trash")[1]["tasks"], [])
            self.assertEqual(call(base, task_path + "/restore", "POST")[0], 404)
            self.assertEqual(call(base, project + "/restore", "POST")[0], 200)
            self.assertEqual(call(base, task_path + "/restore", "POST")[0], 200)
            self.assertEqual(call(base, project)[1]["tasks"][0]["id"], task)
            self.assertEqual(call(base, project + "/trash", "POST")[0], 200)
            with connect(self.db) as db:
                db.execute("UPDATE projects SET deleted_at=datetime('now', '-31 days') WHERE id=?", (key,))
            self.assertEqual(call(base, project + "/restore", "POST")[0], 404)
            self.assertEqual(call(base, "/api/trash")[1], {"projects": [], "tasks": []})
            self.assertEqual(rows(self.db, "SELECT id FROM tasks WHERE id=?", (task,)), [])
            self.assertGreater(call(base, "/api/projects", "POST", {"title": "Следующий проект"})[1]["id"], key)

    def test_2_validation_and_boundaries(self):
        with running(self.db) as base:
            for data in ({"title": ""}, {"title": "x", "status": "other"}, {"title": "а" * 81},
                         {"title": "\ud800"}, {"title": "a", "description": "б" * 601}):
                self.assertEqual(call(base, "/api/projects", "POST", data)[0], 400)
            self.assertEqual(call(base, "/api/projects", "POST", {"title": "а" * 80})[0], 201)
            self.assertEqual(call(base, "/api/projects/999/tasks", "POST", {"title": "Эскиз"})[0], 404)
            self.assertEqual(call(base, "/api/projects/1/tasks", "POST", {"title": "Эскиз", "priority": "later"})[0], 400)
            self.assertEqual(call(base, "/api/tasks/1", "PATCH", {"priority": []})[0], 400)
        for sql in [
            "INSERT INTO tasks(project_id,title) VALUES (999,'Эскиз')",
            "UPDATE tasks SET priority='later' WHERE id=1",
            "INSERT INTO projects(title,status) VALUES ('','other')",
        ]:
            with self.assertRaises(sqlite3.IntegrityError), connect(self.db) as db:
                db.execute(sql)

    def test_3_backend_restart(self):
        with running_as_process(self.db) as (base, first_pid):
            self.assertEqual(call(base, "/api/projects", "POST", {"title": "Перезапуск"})[0], 201)
        with running_as_process(self.db) as (base, second_pid):
            self.assertIn("Перезапуск", [p["title"] for p in call(base, "/api/projects")[1]])
        print(f"Перезапуск: PID {first_pid} → {second_pid}, карточка сохранилась.")

    def test_4_atomic_rollback(self):
        with running(self.db, failure=True) as base:
            before = rows(self.db, "SELECT done FROM tasks WHERE id=1")
            self.assertEqual(before, [(0,)])
            code, _ = call(base, "/api/tasks/1/complete", "POST", headers={"X-Classroom-Failure": "1"})
            self.assertEqual(code, 503)
            self.assertEqual(rows(self.db, "SELECT done FROM tasks WHERE id=1"), [(0,)])
            self.assertEqual(rows(self.db, "SELECT task_id FROM completions WHERE task_id=1"), [])
            board = call(base, "/api/projects/1")[1]
            restored_task = next(task for task in board["tasks"] if task["id"] == 1)
            self.assertIn("completed_at", restored_task)
            self.assertIsNone(restored_task["completed_at"])
            self.assertEqual(call(base, "/api/tasks/1/complete", "POST")[0], 200)
            self.assertEqual(rows(self.db, "SELECT done FROM tasks WHERE id=1"), [(1,)])
            self.assertEqual(rows(self.db, "SELECT task_id FROM completions WHERE task_id=1"), [(1,)])
            projects = call(base, "/api/projects")[1]
            board = next(p for p in projects if p["id"] == 1)
            stamp = next(task for task in board["tasks"] if task["id"] == 1)["completed_at"]
            self.assertRegex(stamp, r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
            print("До вызова: done=0, событий 0. После сбоя: done=0, событий 0. После успеха: done=1, событий 1.")
        with running(self.db) as base:
            self.assertEqual(call(base, "/api/tasks/2/complete", "POST", headers={"X-Classroom-Failure": "1"})[0], 200)

    def test_5_retry_and_concurrency(self):
        with running(self.db) as base:
            for expected in (False, True):
                self.assertEqual(call(base, "/api/tasks/1/complete", "POST")[1]["already_completed"], expected)
            gate = Barrier(2)
            def same_call():
                gate.wait(timeout=5)
                return call(base, "/api/tasks/2/complete", "POST")
            with ThreadPoolExecutor(max_workers=2) as pool:
                requests = [pool.submit(same_call) for _ in range(2)]
                replies = [job.result() for job in requests]
            self.assertEqual(sorted((code, body["already_completed"]) for code, body in replies), [(200, False), (200, True)])
        self.assertEqual(rows(self.db, "SELECT task_id,COUNT(*) FROM completions GROUP BY task_id"), [(1, 1), (2, 1)])
        self.assertEqual(rows(self.db, "SELECT id,done FROM tasks WHERE id IN (1,2) ORDER BY id"), [(1, 1), (2, 1)])

    def test_6_common_board_scope(self):
        with running(self.db) as base:
            self.assertEqual(call(base, "/api/health"), (200, {"status": "ok"}))
            with urlopen(base) as response:
                home = response.read().decode()
            self.assertNotIn("Общая учебная доска", home)
            self.assertIn('aria-label="Личный кабинет"', home)
            with urlopen(base + "/projects") as response:
                self.assertNotIn("вымышленные данные", response.read().decode())
            code, payload = call(base, "/api/projects", "POST", {"title": "Вымышленная работа"})
            self.assertEqual(code, 201)
            self.assertIn(payload["id"], [p["id"] for p in call(base, "/api/projects")[1]])
            self.assertEqual(call(base, f"/api/projects/{payload['id']}", "PUT", {"title": "Вымышленная работа 2"})[0], 200)
            self.assertEqual(call(base, "/api/admin")[0], 404)
            self.assertEqual(call(base, "/api/projects", "POST", {"title": "Запрос"}, {"Origin": "http://example.invalid"})[0], 403)
            with self.assertRaises(HTTPError) as bad_host:
                urlopen(Request(base + "/", headers={"Host": "example.invalid"}), timeout=5)
            with bad_host.exception as response:
                self.assertEqual(response.code, 403)
            self.assertEqual(set(call(base, "/api/projects")[1][0]), {"id","title","description","status","archived","tasks","updated_at","finished_at"})
        uninitialized = self.root / "not-ready.db"
        with running(uninitialized) as base:
            self.assertEqual(call(base, "/api/health")[0], 503)

    def test_7_migration_preserves_existing_data(self):
        old = self.root / "old.db"
        migrate(old, through=1)
        seed(old)
        self.assertEqual(rows(old, "PRAGMA user_version"), [(1,)])
        before = rows(old, "SELECT id,title,description,status FROM projects")
        tasks_before = rows(old, "SELECT id,project_id,title,done FROM tasks")
        with ThreadPoolExecutor(max_workers=2) as pool:
            migrations = [pool.submit(migrate, old) for _ in range(2)]
            for result in migrations:
                result.result(timeout=10)
        self.assertEqual(rows(old, "SELECT id,title,description,status FROM projects"), before)
        self.assertEqual(rows(old, "SELECT id,project_id,title,done FROM tasks"), tasks_before)
        self.assertEqual(rows(old, "SELECT DISTINCT archived FROM projects"), [(0,)])
        self.assertEqual(rows(old, "SELECT DISTINCT priority FROM tasks"), [("normal",)])
        self.assertEqual(rows(old, "PRAGMA user_version"), [(9,)])
        self.assertEqual(rows(old, "SELECT DISTINCT finished_at,updated_at FROM projects"), [(None,None)])
        with running(old) as base:
            self.assertEqual(len(call(base, "/api/projects")[1]), len(before))

    def test_8_restore_into_separate_database(self):
        snapshot, recovered = self.root / "snapshot.db", self.root / "restored.db"
        with running(self.db) as base:
            self.assertEqual(call(base, "/api/tasks/1/complete", "POST")[0], 200)
            before = call(base, "/api/projects")[1]
            before_events = rows(self.db, "SELECT * FROM completions")
            backup(self.db, snapshot)
            call(base, "/api/projects", "POST", {"title": "После копии"})
        backup(snapshot, recovered)
        with self.assertRaises(ValueError):
            backup(snapshot, recovered)
        self.assertEqual(rows(recovered, "PRAGMA integrity_check"), [("ok",)])
        self.assertEqual(rows(recovered, "PRAGMA foreign_key_check"), [])
        self.assertEqual(rows(recovered, "SELECT * FROM completions"), before_events)
        with running(recovered) as base:
            self.assertEqual(call(base, "/api/projects")[1], before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
