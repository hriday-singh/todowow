BEGIN IMMEDIATE;

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES user(id)
) STRICT;

-- Each new membership receives a fresh ID, including after a removal.
CREATE TABLE project_grants (
  project_id TEXT NOT NULL REFERENCES projects(id),
  user_id TEXT NOT NULL REFERENCES user(id),
  grant_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY (user_id, project_id)
) STRICT;

CREATE TABLE project_tasks (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  PRIMARY KEY (project_id, id)
) STRICT;

CREATE TABLE project_receipts (
  actor_id TEXT NOT NULL REFERENCES user(id),
  operation_id TEXT NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id),
  grant_id TEXT NOT NULL,
  request TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('applied', 'conflict')),
  PRIMARY KEY (actor_id, operation_id)
) STRICT;

COMMIT;
