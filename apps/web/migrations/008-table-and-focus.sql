BEGIN IMMEDIATE;

-- Persist selected Table view columns per user and view key without breaking existing rows.
ALTER TABLE user_view_preferences
  ADD COLUMN table_columns_json TEXT
  CHECK (table_columns_json IS NULL OR json_type(table_columns_json) = 'array');

-- Store completed focus timer and stopwatch sessions strictly private to their owning account.
CREATE TABLE focus_sessions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  mode TEXT NOT NULL CHECK (mode IN ('countdown', 'stopwatch')),
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0 AND duration_seconds <= 86400),
  planned_seconds INTEGER CHECK (
    (mode = 'countdown' AND planned_seconds IS NOT NULL AND planned_seconds > 0 AND planned_seconds <= 86400)
    OR (mode = 'stopwatch' AND planned_seconds IS NULL)
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (task_id IS NULL OR project_id IS NOT NULL)
) STRICT;

CREATE INDEX focus_sessions_by_owner_completed
  ON focus_sessions (owner_id, completed_at DESC, id DESC);

CREATE INDEX focus_sessions_by_owner_task
  ON focus_sessions (owner_id, task_id, completed_at DESC);

CREATE INDEX focus_sessions_by_owner_project
  ON focus_sessions (owner_id, project_id);

-- Unlink shared project and task references immediately when a grant is revoked.
CREATE TRIGGER unlink_focus_sessions_on_grant_revoke
AFTER DELETE ON project_grants
BEGIN
  UPDATE focus_sessions
  SET task_id = NULL, project_id = NULL
  WHERE owner_id = OLD.user_id
    AND (
      project_id = OLD.project_id
      OR task_id IN (SELECT id FROM tasks WHERE project_id = OLD.project_id)
    );
END;

COMMIT;
