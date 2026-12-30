BEGIN IMMEDIATE;

ALTER TABLE teams ADD COLUMN visibility TEXT NOT NULL DEFAULT 'restricted'
  CHECK (visibility IN ('restricted', 'team'));
-- A shared personal project also uses 'restricted', but has no team.
ALTER TABLE projects ADD COLUMN team_id TEXT REFERENCES teams(id);
CREATE INDEX projects_by_team ON projects(team_id, owner_id);
ALTER TABLE team_members ADD COLUMN default_role TEXT CHECK (default_role IN ('viewer', 'editor'));

CREATE TABLE team_invitations (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES teams(id),
  recipient TEXT NOT NULL REFERENCES user(id),
  UNIQUE(team_id, recipient)
) STRICT;
CREATE INDEX team_invites_by_recipient ON team_invitations(recipient, id);

CREATE TABLE team_invite_links (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL UNIQUE REFERENCES teams(id),
  digest TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE excluded_team_link_users (
  link_id TEXT NOT NULL REFERENCES team_invite_links(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id),
  PRIMARY KEY(link_id, user_id)
) STRICT;

-- Also protect grants issued by the legacy host command.
CREATE TRIGGER require_team_member BEFORE INSERT ON project_grants
WHEN EXISTS (
  SELECT 1 FROM projects p WHERE p.id = NEW.project_id AND p.team_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id = p.team_id AND user_id = NEW.user_id)
)
BEGIN
  SELECT RAISE(ABORT, 'Team membership required');
END;

CREATE TRIGGER revoke_team_access AFTER DELETE ON team_members
BEGIN
  INSERT OR IGNORE INTO excluded_team_link_users(link_id, user_id)
    SELECT id, OLD.user_id FROM team_invite_links WHERE team_id = OLD.team_id;
  INSERT OR IGNORE INTO excluded_link_users(link_id, user_id)
    SELECT l.id, OLD.user_id FROM project_invite_links l JOIN projects p ON p.id = l.project_id
    WHERE p.team_id = OLD.team_id;
  DELETE FROM project_invitations WHERE recipient = OLD.user_id
    AND project_id IN (SELECT id FROM projects WHERE team_id = OLD.team_id);
  DELETE FROM project_grants WHERE user_id = OLD.user_id
    AND project_id IN (SELECT id FROM projects WHERE team_id = OLD.team_id);
END;

COMMIT;
