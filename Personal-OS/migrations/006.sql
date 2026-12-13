CREATE TABLE inbox (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
  kind TEXT NOT NULL CHECK(kind IN ('mail','message')),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
  author TEXT NOT NULL DEFAULT '' CHECK(length(author)<=120),
  text TEXT NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 8000),
  url TEXT NOT NULL DEFAULT '' CHECK(length(url)<=2048)
);
ALTER TABLE personal_tasks ADD COLUMN source_id TEXT REFERENCES inbox(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX one_task_per_source ON personal_tasks(source_id) WHERE source_id IS NOT NULL;
