BEGIN IMMEDIATE;

-- Store attachment metadata and soft-removal tombstones so removed IDs cannot be replayed.
CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  task_id TEXT REFERENCES tasks(id),
  uploaded_by TEXT NOT NULL REFERENCES user(id),
  name TEXT NOT NULL CHECK (length(name) >= 1 AND length(name) <= 255),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/heic')),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  storage_key TEXT NOT NULL UNIQUE,
  preview_key TEXT NOT NULL UNIQUE,
  removed INTEGER NOT NULL DEFAULT 0 CHECK (removed IN (0, 1)),
  removed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((removed = 0 AND removed_at IS NULL) OR (removed = 1 AND removed_at IS NOT NULL))
) STRICT;

CREATE INDEX attachments_by_target
  ON attachments (project_id, task_id, id)
  WHERE removed = 0;

CREATE INDEX attachments_by_task
  ON attachments (task_id)
  WHERE task_id IS NOT NULL AND removed = 0;

-- Prevent attaching new files to missing, cross-project, or soft-deleted tasks.
CREATE TRIGGER validate_attachment_insert
BEFORE INSERT ON attachments
WHEN NEW.task_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tasks
  WHERE id = NEW.task_id AND project_id = NEW.project_id AND deleted = 0
)
BEGIN
  SELECT RAISE(ABORT, 'Attachment task missing or deleted');
END;

-- Keep attachment project_id aligned with task project_id and block re-binding to deleted tasks.
CREATE TRIGGER validate_attachment_update
BEFORE UPDATE OF task_id, project_id ON attachments
WHEN NEW.task_id IS NOT NULL AND (
  (
    NEW.task_id != IFNULL(OLD.task_id, '')
    AND NOT EXISTS (
      SELECT 1 FROM tasks
      WHERE id = NEW.task_id AND project_id = NEW.project_id AND deleted = 0
    )
  )
  OR NOT EXISTS (
    SELECT 1 FROM tasks
    WHERE id = NEW.task_id AND project_id = NEW.project_id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'Attachment task mismatch');
END;

-- Keep every attachment on a task (and any moved descendant tasks) in the task's new project.
CREATE TRIGGER sync_attachments_project_on_task_move
AFTER UPDATE OF project_id ON tasks
WHEN NEW.project_id != OLD.project_id
BEGIN
  UPDATE attachments
  SET project_id = NEW.project_id
  WHERE task_id = NEW.id;
END;

-- Removed tombstones are permanent so deleted attachment IDs cannot be restored or replayed.
CREATE TRIGGER prevent_attachment_unremove
BEFORE UPDATE OF removed ON attachments
WHEN OLD.removed = 1 AND NEW.removed = 0
BEGIN
  SELECT RAISE(ABORT, 'Removed attachment cannot be restored');
END;

COMMIT;
