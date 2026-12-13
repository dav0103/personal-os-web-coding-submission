"""One isolated run with three bundled example messages."""
from pathlib import Path

from app import connect, migrate
from gmail_import import store

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def prepare(path):
    migrate(path)
    for file in sorted(FIXTURES.glob("example*.eml")):
        store(path, file.read_bytes())
    with connect(path) as db:
        project = db.execute("INSERT INTO projects(title,status) VALUES('Работы','active')").lastrowid
        db.execute("INSERT INTO inbox_projects SELECT id, ? FROM inbox", (project,))
