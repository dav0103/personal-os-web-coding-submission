"""Synthetic data for isolated course and regression tests."""
from datetime import date, timedelta

from app import connect


def seed(path):
    with connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM projects LIMIT 1").fetchone():
            return
        for title, desc, status, tasks in [
            ("Ботанический паттерн", "Вымышленный проект серии для текстиля.", "active",
             ["Собрать референсы", "Нарисовать мотивы", "Проверить раппорт"]),
            ("Обложка «Чайный сад»", "Вымышленная редакционная иллюстрация.", "planned",
             ["Сделать два эскиза"]),
        ]:
            project = db.execute(
                "INSERT INTO projects(title,description,status) VALUES (?,?,?)",
                (title, desc, status),
            ).lastrowid
            db.executemany("INSERT INTO tasks(project_id,title) VALUES (?,?)",
                           [(project, name) for name in tasks])


def seed_dashboard(path):
    """Populate only an empty classroom database; never append to an existing project list."""
    with connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        if any(db.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone()
               for table in ("projects", "personal_tasks", "calendar_events")):
            return
        demo = [
            ("Работы", "Сверить задачи и сроки.", "active", -2,
             [("Составить список", True), ("Проверить документы", False)]),
            ("Еженедельный отчёт", "Подвести итоги недели.", "active", -9,
             [("Собрать результаты", True), ("Сверить цифры", False)]),
            ("Обновление расписания", "Уточнить время встреч.", "active", -15,
             [("Собрать даты", True), ("Подтвердить время", False)]),
            ("Проверка заявок", "", "planned", -4, [("Просмотреть список заявок", False)]),
            ("План на месяц", "", "planned", -6, []),
            ("Разбор документов", "", "done", -1, []),
            ("Сверка задач", "", "done", -8, []),
            ("Обновление списка контактов", "", "done", -9, []),
            ("Подготовка встречи", "", "done", -18, []),
            ("Проверка сроков", "", "done", -27, []),
        ]
        for title, description, status, age, tasks in demo:
            project_id = db.execute("INSERT INTO projects(title,description,status) VALUES (?,?,?)",
                                    (title, description, status)).lastrowid
            shift = f"{age} days"
            for name, done in tasks:
                task_id = db.execute("INSERT INTO tasks(project_id,title,done) VALUES (?,?,?)",
                                     (project_id, name, int(done))).lastrowid
                if done:
                    db.execute("INSERT INTO completions(task_id,completed_at) VALUES (?,datetime('now',?))", (task_id, shift))
            db.execute("UPDATE projects SET updated_at=datetime('now',?), finished_at=CASE WHEN status='done' "
                       "THEN datetime('now',?) END WHERE id=?", (shift, shift, project_id))
        today = date.today()
        db.executemany("INSERT INTO personal_tasks(id,title,due_date,priority,done) VALUES (?,?,?,?,?)", [
            (f"00000000-0000-4000-8000-{i:012}", title, (today + timedelta(days=shift)).isoformat(), priority, done)
            for i, (title, shift, priority, done) in enumerate([
                ("Подготовить материалы к встрече", 0, "high", 0),
                ("Разобрать заметки за неделю", 0, "normal", 0),
                ("Проверить список работ", 0, "normal", 1),
                ("Обновить записи по встрече", -1, "high", 0),
                ("Проверить список материалов", 2, "low", 0),
            ], 1)
        ])
        db.executemany("INSERT INTO calendar_events(id,title,event_date,event_time) VALUES (?,?,?,?)", [
            (f"00000000-0000-4000-8001-{i:012}", title, (today + timedelta(days=shift)).isoformat(), at)
            for i, (title, shift, at) in enumerate([
                ("Встреча по проекту", 0, None),
                ("Проверка расписания", 1, "14:30"),
                ("Подготовка материалов для печати", 2, "11:00"),
            ], 1)
        ])
