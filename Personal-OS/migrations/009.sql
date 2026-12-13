ALTER TABLE projects ADD COLUMN deleted_at TEXT;
ALTER TABLE tasks ADD COLUMN deleted_at TEXT;
ALTER TABLE personal_tasks ADD COLUMN deleted_at TEXT;
CREATE INDEX projects_trash_date ON projects(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX tasks_trash_date ON tasks(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX personal_tasks_trash_date ON personal_tasks(deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE work_ids (
  kind TEXT PRIMARY KEY CHECK (kind IN ('projects','tasks')),
  last_id INTEGER NOT NULL
);
INSERT INTO work_ids SELECT 'projects',coalesce(max(id),0) FROM projects;
INSERT INTO work_ids SELECT 'tasks',coalesce(max(id),0) FROM tasks;
CREATE TRIGGER reserve_project_id AFTER INSERT ON projects BEGIN
  UPDATE work_ids SET last_id=max(last_id,NEW.id) WHERE kind='projects';
END;
CREATE TRIGGER reserve_task_id AFTER INSERT ON tasks BEGIN
  UPDATE work_ids SET last_id=max(last_id,NEW.id) WHERE kind='tasks';
END;
