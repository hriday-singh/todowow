BEGIN IMMEDIATE;

ALTER TABLE project_grants ADD COLUMN role TEXT NOT NULL DEFAULT 'editor'
  CHECK (role IN ('viewer', 'editor'));

CREATE TABLE project_invitations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  recipient TEXT NOT NULL REFERENCES user(id),
  role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
  UNIQUE(project_id, recipient)
) STRICT;
CREATE INDEX invitations_by_recipient ON project_invitations(recipient, id);

CREATE TABLE project_private_links (
  project_id TEXT NOT NULL REFERENCES projects(id),
  owner_id TEXT NOT NULL REFERENCES user(id),
  url TEXT NOT NULL,
  PRIMARY KEY (project_id, owner_id, url)
) STRICT;

CREATE TRIGGER prevent_owner_invitation
BEFORE INSERT ON project_invitations
WHEN EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND owner_id = NEW.recipient
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot invite project owner');
END;

CREATE TRIGGER prevent_owner_viewer_role_insert
BEFORE INSERT ON project_grants
WHEN NEW.role = 'viewer' AND EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND owner_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Project owner must keep editor role');
END;

CREATE TRIGGER prevent_owner_viewer_role_update
BEFORE UPDATE ON project_grants
WHEN NEW.role = 'viewer' AND EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND owner_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Project owner must keep editor role');
END;

COMMIT;
