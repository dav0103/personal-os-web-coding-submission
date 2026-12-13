"""Course-only checks against disposable files."""
from tempfile import TemporaryDirectory
from pathlib import Path
from threading import Thread
from urllib.request import urlopen
import unittest

from app import ROOT, backup, connect, migrate, PROJECT_TASKS_SQL
from teacher import prepare, review_server
from verify import call, running


class ReviewChecks(unittest.TestCase):
    def test_shared_review(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "review.db"
            prepare(path)
            with review_server(path) as server:
                thread = Thread(target=server.serve_forever, args=(0.02,), daemon=True)
                thread.start()
                self.addCleanup(thread.join, 2)
                try:
                    base = f"http://127.0.0.1:{server.server_port}"
                    for route in ("/", "/projects"):
                        with urlopen(base + route, timeout=5) as reply:
                            self.assertIn("Общая учебная доска", reply.read().decode())
                    inbox = call(base, "/api/inbox")[1]
                    self.assertEqual(len(inbox), 3)
                    tasks = call(base, "/api/personal-tasks")[1]
                    route = f"/api/inbox/{inbox[0]['id']}/open"
                    first = call(base, route, "POST")[1]
                    self.assertEqual(call(base, route, "POST")[1]["taskId"], first["taskId"])
                    after = call(base, "/api/personal-tasks")[1]
                    self.assertEqual(len(after), len(tasks) + 1)
                    self.assertTrue(any(t["source_id"] == inbox[0]["id"] for t in after))
                    created = call(base, "/api/projects", "POST", {"title": "Общий проект"})[1]
                    route = f"/api/projects/{created['id']}"
                    self.assertEqual(call(base, route)[1]["title"], "Общий проект")
                    self.assertEqual(call(base, route, "PUT", {"title": "Правка"})[0], 200)
                    self.assertEqual(call(base, route)[1]["title"], "Правка")
                    self.assertEqual(call(base, "/api/admin")[0], 404)
                finally:
                    server.shutdown()

    def test_supplied_backup(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "restored.db"
            backup(ROOT / "fixtures" / "demo-backup.db", path)
            def snapshot():
                with connect(path) as db:
                    self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")
                    self.assertFalse(db.execute("PRAGMA foreign_key_check").fetchall())
                    result = [tuple(row) for row in db.execute(
                        "SELECT p.id,p.title,t.id,t.title,t.done FROM projects p JOIN tasks t ON p.id=t.project_id ORDER BY t.id")]
                    print("schema", db.execute("PRAGMA user_version").fetchone()[0], result)
                    return result
            before = snapshot()
            self.assertEqual(len(before), 4)
            migrate(path)
            self.assertEqual(snapshot(), before)
            with running(path) as base:
                self.assertEqual(len(call(base, "/api/projects")[1]), 2)
            with connect(path) as db:
                for row in db.execute("EXPLAIN QUERY PLAN " + PROJECT_TASKS_SQL, (1,)):
                    print(row["detail"])
