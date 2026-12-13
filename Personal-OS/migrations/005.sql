CREATE TABLE personal_tasks (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 600),
  due_date TEXT CHECK (due_date IS NULL OR (length(due_date) = 10 AND date(due_date, '+0 days') IS NOT NULL AND date(due_date, '+0 days') = due_date)),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1))
);

CREATE TABLE calendar_events (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 600),
  event_date TEXT NOT NULL CHECK (length(event_date) = 10 AND date(event_date, '+0 days') IS NOT NULL AND date(event_date, '+0 days') = event_date),
  event_time TEXT CHECK (event_time IS NULL OR (length(event_time) = 5 AND event_time GLOB '[0-2][0-9]:[0-5][0-9]' AND event_time < '24:00'))
);

CREATE INDEX personal_tasks_due ON personal_tasks(due_date);
CREATE INDEX calendar_events_date ON calendar_events(event_date, event_time);
