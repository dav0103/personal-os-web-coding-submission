"""Integration checks with synthetic data only."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from uuid import uuid4

from app import migrate, backup
from verification.fixtures_data import seed_dashboard
from verify import call, rows, running_as_process


class InboxChecks(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "inbox.db"
        migrate(self.db, through=5)
        seed_dashboard(self.db)
        self.source = {"kind": "mail", "title": "Сроки", "text": "Я" * 8000}

    def test_upgrade_parallel_restart_and_backup(self):
        tables = ["projects", "tasks", "completions", "personal_tasks", "calendar_events"]
        before = {t: rows(self.db, f"SELECT * FROM {t} ORDER BY id" if t != "completions"
                          else "SELECT * FROM completions ORDER BY task_id") for t in tables}
        with running_as_process(self.db) as (base, _):
            self.assertEqual(rows(self.db, "PRAGMA user_version"), [(9,)])
            for table, records in before.items():
                self.assertTrue(records)
                order = "task_id" if table == "completions" else "id"
                current = rows(self.db, f"SELECT * FROM {table} ORDER BY {order}")
                added_columns = {"projects": 1, "tasks": 1, "personal_tasks": 2}
                self.assertEqual(current, [record + (None,) * added_columns.get(table, 0) for record in records])
            status, source = call(base, "/api/inbox", "POST", self.source)
            self.assertEqual(status, 201)
            def create(_):
                return call(base, "/api/personal-tasks", "POST",
                            dict(id=str(uuid4()), title="Проверить", source_id=source["id"]))
            with ThreadPoolExecutor(2) as pool:
                results = list(pool.map(create, range(2)))
            self.assertEqual(sorted(r[0] for r in results), [200, 201])
            self.assertEqual(results[0][1], results[1][1])
            task = results[0][1]
            path = "/api/personal-tasks/" + task["id"]
            self.assertEqual(call(base, path, "PUT", {"title":"Готово"})[0], 200)
        copy = self.db.with_name("copy.db")
        backup(self.db, copy)
        for db in (self.db, copy):
            with running_as_process(db) as (base, _):
                self.assertEqual(call(base, "/api/inbox")[1], [dict(source, opened=1, taskId=task["id"])])
                self.assertEqual(call(base, path)[1], dict(task, title="Готово"))
                self.assertEqual(rows(db, "PRAGMA foreign_key_check"), [])
                self.assertEqual(rows(db, "PRAGMA integrity_check"), [("ok",)])
                self.assertEqual(call(base, path, "DELETE")[0], 200)
                self.assertEqual(call(base, "/api/inbox")[1], [dict(source, opened=1, taskId=None)])

    def test_validation(self):
        with running_as_process(self.db) as (base, _):
            for change in (dict(kind="other"), dict(text=" "), dict(title=" "), dict(text="a"*8001),
                           dict(url="javascript:alert(1)"), dict(url="https://a:b@example.org")):
                self.assertEqual(call(base, "/api/inbox", "POST", self.source | change)[0], 400)
            self.assertEqual(call(base, "/api/inbox")[1], [])
            self.assertEqual(call(base, "/api/personal-tasks", "POST",
                                  dict(id=str(uuid4()), title="Сроки", source_id=str(uuid4())))[0], 404)

    def test_upgrade_v6_and_concurrent_open(self):
        from app import connect
        migrate(self.db, through=6)
        with connect(self.db) as db:
            for note in ("", "Сохранить заметку"):
                key = str(uuid4())
                db.execute("INSERT INTO inbox(id,kind,title,author,text) VALUES(?, 'mail','Срок','Gmail','Проверь отчёт')", (key,))
                db.execute("INSERT INTO personal_tasks(id,title,description,source_id) VALUES(?,?,?,?)",
                           (str(uuid4()), "Отчёт", note, key))
        with running_as_process(self.db) as (base, _):
            items = call(base, "/api/inbox")[1]
            self.assertEqual([x["opened"] for x in items], [1,0])
            self.assertEqual([x["description"] for x in call(base, "/api/personal-tasks")[1]
                              if x["source_id"]], ["Сохранить заметку"])
            url = "/api/inbox/" + items[1]["id"] + "/open"
            with ThreadPoolExecutor(2) as pool:
                results = list(pool.map(lambda _: call(base, url, "POST")[1]["taskId"], range(2)))
            self.assertTrue(results[0])
            self.assertEqual(results[0], results[1])
            self.assertEqual(len([x for x in call(base, "/api/personal-tasks")[1] if x["source_id"]]), 2)
