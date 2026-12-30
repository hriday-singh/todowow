BEGIN IMMEDIATE;

CREATE TABLE project_invite_links (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects(id),
  digest TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE excluded_link_users (
  link_id TEXT NOT NULL REFERENCES project_invite_links(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id),
  PRIMARY KEY (link_id, user_id)
) STRICT;

-- A removed collaborator cannot rejoin through an earlier copy of the link.
CREATE TRIGGER exclude_revoked_link_user AFTER DELETE ON project_grants
BEGIN
  INSERT OR IGNORE INTO excluded_link_users(link_id, user_id)
    SELECT id, OLD.user_id FROM project_invite_links WHERE project_id = OLD.project_id;
END;

CREATE TABLE teams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120)
) STRICT;

CREATE TABLE team_members (
  team_id TEXT NOT NULL REFERENCES teams(id),
  user_id TEXT NOT NULL REFERENCES user(id),
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  PRIMARY KEY (team_id, user_id)
) STRICT;
CREATE INDEX teams_by_user ON team_members(user_id, team_id);

CREATE TABLE auto_accept_teammates (
  user_id TEXT PRIMARY KEY REFERENCES user(id)
) STRICT;

COMMIT;
