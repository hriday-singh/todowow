BEGIN IMMEDIATE;

CREATE TABLE sync_state (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  generation TEXT NOT NULL
) STRICT;

INSERT INTO sync_state VALUES (1, lower(hex(randomblob(16))));

CREATE TABLE inbox_tasks (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  body TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  PRIMARY KEY (owner_id, id)
) STRICT;

-- Only receipts that changed a task appear in the pull feed.
CREATE TABLE inbox_receipts (
  seq INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  request TEXT NOT NULL,
  cursor TEXT UNIQUE,
  UNIQUE (owner_id, operation_id),
  FOREIGN KEY (owner_id, task_id) REFERENCES inbox_tasks (owner_id, id)
) STRICT;

CREATE INDEX inbox_feed ON inbox_receipts (owner_id, seq) WHERE cursor IS NOT NULL;

COMMIT;
