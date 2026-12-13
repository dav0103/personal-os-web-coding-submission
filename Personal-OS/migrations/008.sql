CREATE TABLE inbox_projects (
  source_id TEXT PRIMARY KEY NOT NULL REFERENCES inbox(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE
);
CREATE INDEX inbox_projects_by_project ON inbox_projects(project_id);
