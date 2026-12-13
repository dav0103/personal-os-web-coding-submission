ALTER TABLE projects ADD COLUMN updated_at TEXT;
ALTER TABLE projects ADD COLUMN finished_at TEXT;

CREATE TRIGGER project_dates_on_insert AFTER INSERT ON projects BEGIN
  UPDATE projects SET updated_at=CURRENT_TIMESTAMP,
    finished_at=CASE WHEN NEW.status='done' THEN CURRENT_TIMESTAMP END WHERE id=NEW.id;
END;

CREATE TRIGGER project_dates_on_edit AFTER UPDATE OF title, description, status ON projects BEGIN
  UPDATE projects SET updated_at=CURRENT_TIMESTAMP,
    finished_at=CASE WHEN NEW.status!='done' THEN NULL
                     WHEN OLD.status!='done' THEN CURRENT_TIMESTAMP
                     ELSE OLD.finished_at END
    WHERE id=NEW.id;
END;

CREATE TRIGGER project_dates_on_task_insert AFTER INSERT ON tasks BEGIN
  UPDATE projects SET updated_at=CURRENT_TIMESTAMP WHERE id=NEW.project_id;
END;

CREATE TRIGGER project_dates_on_task_edit AFTER UPDATE OF title, done, priority ON tasks BEGIN
  UPDATE projects SET updated_at=CURRENT_TIMESTAMP WHERE id=NEW.project_id;
END;
