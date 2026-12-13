"""Regression tests for the planning API added in migration 005."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest
from uuid import uuid4

from app import backup, connect, migrate
from verification.fixtures_data import seed
from verify import call, rows, running, running_as_process


class PlanningChecks(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.db = self.root / "planning.db"
        migrate(self.db)

    def test_create_update_complete_and_reopen(self):
        key = str(uuid4())
        path = "/api/personal-tasks"
        record = {"id": key, "title": "Проверка календаря", "due_date": "2028-02-29", "priority": "high"}
        with running(self.db) as base:
            self.assertEqual(call(base, path, "POST", record)[0], 201)
            self.assertEqual(call(base, f"{path}/{key}", "PATCH", {"done": True})[1]["done"], 1)
            self.assertEqual(call(base, f"{path}/{key}", "PUT", {**record, "title": "Повторная проверка"})[1]["done"], 1)
            self.assertEqual(call(base, f"{path}/{key}", "PATCH", {"done": False})[1]["done"], 0)
            self.assertEqual(call(base, f"{path}/{key}")[1]["title"], "Повторная проверка")
            for _ in range(2):
                self.assertEqual(call(base, f"{path}/{key}", "DELETE")[0], 200)
            self.assertEqual(call(base, f"{path}/{key}")[0], 404)

    def test_boundaries_and_server_validation(self):
        valid = {"id": str(uuid4()), "title": "Событие", "event_date": "2027-01-30", "event_time": "09:05"}
        with running(self.db) as base:
            path = "/api/events"
            for change in ({"event_date": "2027-02-29"}, {"event_time": "25:10"}, {"title": " "},
                           {"event_date": ""}, {"id": "invalid"}, {"title": "Я" * 161}):
                self.assertEqual(call(base, path, "POST", {**valid, **change})[0], 400)
            self.assertEqual(call(base, path, "POST", valid, {"Origin": "https://example.invalid"})[0], 403)
            self.assertEqual(call(base, path)[1], [])
            self.assertEqual(call(base, path, "POST", {**valid, "event_time": ""})[1]["event_time"], None)
        with connect(self.db) as db, self.assertRaises(sqlite3.IntegrityError):
            db.execute("UPDATE calendar_events SET event_date='2027-02-31'")

    def test_parallel_retries_use_the_same_record(self):
        record = {"id": str(uuid4()), "title": "Встреча", "event_date": "2027-03-01", "event_time": "11:00"}
        with running(self.db) as base, ThreadPoolExecutor(max_workers=2) as pool:
            codes = list(pool.map(lambda _: call(base, "/api/events", "POST", record)[0], range(2)))
            self.assertEqual(sorted(codes), [200, 201])
            self.assertEqual(call(base, "/api/events", "POST", {**record, "title": "Изменённый повтор"})[0], 409)
            self.assertEqual(len(call(base, "/api/events")[1]), 1)

    def test_old_schema_restart_and_restore(self):
        v06 = self.root / "v06.db"
        migrate(v06, through=4)
        seed(v06)
        original = [row + (None,) for row in rows(v06, "SELECT * FROM projects")]
        with running_as_process(v06) as (base, first_pid):
            self.assertEqual(rows(v06, "PRAGMA user_version"), [(9,)])
            self.assertEqual(rows(v06, "SELECT * FROM projects"), original)
            task = call(base, "/api/personal-tasks", "POST", {"id": str(uuid4()), "title": "Тест копии"})[1]
            event = call(base, "/api/events", "POST", {
                "id": str(uuid4()), "title": "Тест перезапуска", "event_date": "2027-03-01",
            })[1]
            copy = self.root / "copy.db"
            backup(v06, copy)
        with running_as_process(v06) as (base, second_pid):
            self.assertNotEqual(first_pid, second_pid)
            self.assertEqual(call(base, "/api/personal-tasks")[1], [task])
            self.assertEqual(call(base, "/api/events")[1], [event])
        restored = self.root / "restored.db"
        backup(copy, restored)
        with running_as_process(restored) as (base, _):
            self.assertEqual(call(base, "/api/personal-tasks")[1], [task])
            self.assertEqual(call(base, "/api/events")[1], [event])
            self.assertEqual(rows(restored, "SELECT * FROM projects"), original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
