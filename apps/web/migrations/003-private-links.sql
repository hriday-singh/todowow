BEGIN IMMEDIATE;
CREATE TABLE inbox_private_links (
  owner_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  urls TEXT NOT NULL CHECK (json_type(urls) = 'array'),
  PRIMARY KEY (owner_id, task_id),
  FOREIGN KEY (owner_id, task_id) REFERENCES inbox_tasks(owner_id, id) ON DELETE CASCADE
) STRICT;
COMMIT;
