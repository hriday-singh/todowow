BEGIN IMMEDIATE;

-- Track parent link changes independently so reparenting merges cleanly with unrelated task edits.
ALTER TABLE tasks ADD COLUMN parent_version INTEGER NOT NULL DEFAULT 1 CHECK (parent_version > 0);

CREATE TRIGGER prevent_task_self_parent_insert
BEFORE INSERT ON tasks
WHEN NEW.parent_id IS NOT NULL AND NEW.parent_id = NEW.id
BEGIN
  SELECT RAISE(ABORT, 'Task cannot be its own parent');
END;

CREATE TRIGGER prevent_task_self_parent_update
BEFORE UPDATE OF parent_id ON tasks
WHEN NEW.parent_id IS NOT NULL AND NEW.parent_id = NEW.id
BEGIN
  SELECT RAISE(ABORT, 'Task cannot be its own parent');
END;

CREATE TRIGGER prevent_cross_project_parent_insert
BEFORE INSERT ON tasks
WHEN NEW.parent_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tasks p
  WHERE p.id = NEW.parent_id AND p.project_id = NEW.project_id
)
BEGIN
  SELECT RAISE(ABORT, 'Parent task must belong to the same project');
END;

CREATE TRIGGER prevent_cross_project_parent_update
BEFORE UPDATE OF parent_id ON tasks
WHEN NEW.parent_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tasks p
  WHERE p.id = NEW.parent_id AND p.project_id = NEW.project_id
)
BEGIN
  SELECT RAISE(ABORT, 'Parent task must belong to the same project');
END;

-- Persist each account's remembered layout, grouping, calendar range, and phone board group per view.
CREATE TABLE user_view_preferences (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  view_key TEXT NOT NULL,
  layout TEXT NOT NULL CHECK (layout IN ('list', 'board', 'calendar', 'table')),
  group_by TEXT NOT NULL CHECK (group_by IN ('section', 'label', 'priority')),
  calendar_span TEXT CHECK (calendar_span IS NULL OR calendar_span IN ('day', 'week', 'month')),
  board_group_key TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, view_key)
) STRICT;

COMMIT;
