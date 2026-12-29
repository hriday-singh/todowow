BEGIN IMMEDIATE;

ALTER TABLE tasks ADD COLUMN due_date TEXT;
ALTER TABLE tasks ADD COLUMN due_time TEXT;
ALTER TABLE tasks ADD COLUMN due_tz TEXT;
ALTER TABLE tasks ADD COLUMN duration_minutes INTEGER CHECK (duration_minutes IS NULL OR (duration_minutes > 0 AND duration_minutes <= 1440));
ALTER TABLE tasks ADD COLUMN deadline_date TEXT;
ALTER TABLE tasks ADD COLUMN recurrence_json TEXT;
ALTER TABLE tasks ADD COLUMN occurrence_id TEXT;
ALTER TABLE tasks ADD COLUMN schedule_version INTEGER NOT NULL DEFAULT 1 CHECK (schedule_version > 0);
ALTER TABLE tasks ADD COLUMN duration_version INTEGER NOT NULL DEFAULT 1 CHECK (duration_version > 0);
ALTER TABLE tasks ADD COLUMN deadline_version INTEGER NOT NULL DEFAULT 1 CHECK (deadline_version > 0);
ALTER TABLE tasks ADD COLUMN reminders_json TEXT NOT NULL DEFAULT '[]' CHECK (json_type(reminders_json) = 'array');
ALTER TABLE tasks ADD COLUMN reminder_version INTEGER NOT NULL DEFAULT 1 CHECK (reminder_version > 0);
ALTER TABLE tasks ADD COLUMN reminders_paused INTEGER NOT NULL DEFAULT 0 CHECK (reminders_paused IN (0, 1));

CREATE INDEX tasks_by_due_date ON tasks (due_date, deleted, completed) WHERE due_date IS NOT NULL;

CREATE TABLE task_occurrence_completions (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  occurrence_id TEXT NOT NULL,
  completed_by TEXT NOT NULL REFERENCES user(id),
  completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  next_due_date TEXT,
  PRIMARY KEY (task_id, occurrence_id)
) STRICT;

CREATE TABLE task_reminder_instances (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  reminder_id TEXT NOT NULL,
  occurrence_id TEXT,
  schedule_version INTEGER NOT NULL CHECK (schedule_version > 0),
  fire_at_iso TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'paused', 'cancelled', 'delivered')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX task_reminder_instances_by_status ON task_reminder_instances (status, fire_at_iso);
CREATE INDEX task_reminder_instances_by_task ON task_reminder_instances (task_id, status);

COMMIT;
