BEGIN IMMEDIATE;

-- Extend projects from 004-projects.sql without breaking existing scripts or tests.
ALTER TABLE projects ADD COLUMN kind TEXT NOT NULL DEFAULT 'restricted' CHECK (kind IN ('inbox', 'personal', 'restricted', 'team'));
ALTER TABLE projects ADD COLUMN parent_id TEXT REFERENCES projects(id);
ALTER TABLE projects ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1));
ALTER TABLE projects ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);

CREATE UNIQUE INDEX projects_one_inbox_per_owner ON projects (owner_id) WHERE kind = 'inbox';

CREATE TRIGGER prevent_inbox_sharing
BEFORE INSERT ON project_grants
WHEN EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND kind = 'inbox' AND owner_id != NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot share personal Inbox');
END;

CREATE TRIGGER prevent_inbox_sharing_update
BEFORE UPDATE ON project_grants
WHEN EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND kind = 'inbox' AND owner_id != NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot share personal Inbox');
END;

CREATE TABLE project_sections (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0 CHECK (collapsed IN (0, 1)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
) STRICT;

CREATE INDEX project_sections_by_project ON project_sections (project_id, sort_order, id);

-- Unified tasks table for Inbox, personal projects, and shared projects.
-- Independent field versions let concurrent edits merge cleanly when fields differ.
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  section_id TEXT REFERENCES project_sections(id),
  parent_id TEXT REFERENCES tasks(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES user(id),
  title TEXT NOT NULL,
  title_version INTEGER NOT NULL DEFAULT 1 CHECK (title_version > 0),
  description TEXT NOT NULL DEFAULT '',
  description_version INTEGER NOT NULL DEFAULT 1 CHECK (description_version > 0),
  priority INTEGER NOT NULL DEFAULT 4 CHECK (priority IN (1, 2, 3, 4)),
  priority_version INTEGER NOT NULL DEFAULT 1 CHECK (priority_version > 0),
  section_version INTEGER NOT NULL DEFAULT 1 CHECK (section_version > 0),
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  completed_version INTEGER NOT NULL DEFAULT 1 CHECK (completed_version > 0),
  completed_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX tasks_by_project ON tasks (project_id, deleted, completed, sort_order, id);
CREATE INDEX tasks_by_parent ON tasks (parent_id);

-- Author-private links remain strictly bound to the authoring account even if a task moves to a shared project.
CREATE TABLE task_private_links (
  owner_id TEXT NOT NULL REFERENCES user(id),
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  urls TEXT NOT NULL CHECK (json_type(urls) = 'array'),
  PRIMARY KEY (owner_id, task_id)
) STRICT;

-- NULL project_id means a personal label visible only to owner_id.
-- Non-NULL project_id means an explicit shared label visible only to that project's current members.
CREATE TABLE labels (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user(id),
  project_id TEXT REFERENCES projects(id),
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'slate',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
) STRICT;

CREATE UNIQUE INDEX labels_personal_unique ON labels (owner_id, lower(name)) WHERE project_id IS NULL;
CREATE UNIQUE INDEX labels_shared_unique ON labels (project_id, lower(name)) WHERE project_id IS NOT NULL;

CREATE TABLE task_labels (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  label_id TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  added_by TEXT NOT NULL REFERENCES user(id),
  PRIMARY KEY (task_id, label_id)
) STRICT;

CREATE INDEX task_labels_by_label ON task_labels (label_id, task_id);

CREATE TABLE workspace_receipts (
  actor_id TEXT NOT NULL REFERENCES user(id),
  operation_id TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  request TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('applied', 'conflict')),
  conflicts TEXT,
  PRIMARY KEY (actor_id, operation_id)
) STRICT;

-- Copy any existing 004 project tasks into the unified table.
-- Personal inbox_tasks are migrated per user when ensureInboxProject runs.
INSERT OR IGNORE INTO tasks (
  id, project_id, created_by, title, title_version, completed
)
SELECT pt.id, pt.project_id, p.owner_id, pt.title, pt.version, pt.completed
FROM project_tasks pt
JOIN projects p ON p.id = pt.project_id;

COMMIT;
