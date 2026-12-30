BEGIN IMMEDIATE;

ALTER TABLE teams ADD COLUMN guests_banned INTEGER NOT NULL DEFAULT 0 CHECK (guests_banned IN (0, 1));
ALTER TABLE project_invitations ADD COLUMN guest_state TEXT CHECK (guest_state IN ('requested', 'approved'));
-- Keep the invitation reference separate from the fresh sync grant ID.
ALTER TABLE project_grants ADD COLUMN guest_invite_id TEXT;
CREATE UNIQUE INDEX guest_invite_once ON project_grants(guest_invite_id) WHERE guest_invite_id IS NOT NULL;

DROP TRIGGER require_team_member;
CREATE TRIGGER require_team_access BEFORE INSERT ON project_grants
WHEN EXISTS (
  SELECT 1 FROM projects p JOIN teams t ON t.id = p.team_id WHERE p.id = NEW.project_id
    AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id = p.team_id AND user_id = NEW.user_id)
    AND (t.guests_banned = 1 OR NOT EXISTS (
      SELECT 1 FROM project_invitations i WHERE i.id = NEW.guest_invite_id
        AND i.project_id = p.id AND i.recipient = NEW.user_id AND i.role = NEW.role AND i.guest_state = 'approved'
    ))
)
BEGIN
  SELECT RAISE(ABORT, 'Team membership or approved guest invitation required');
END;

CREATE TRIGGER revoke_guests AFTER UPDATE OF guests_banned ON teams WHEN NEW.guests_banned = 1
BEGIN
  DELETE FROM project_invitations WHERE guest_state IS NOT NULL
    AND project_id IN (SELECT id FROM projects WHERE team_id = NEW.id);
  DELETE FROM project_grants WHERE guest_invite_id IS NOT NULL
    AND project_id IN (SELECT id FROM projects WHERE team_id = NEW.id);
END;

-- A guest who explicitly joins the team keeps the project as a member.
CREATE TRIGGER convert_guest_membership AFTER INSERT ON team_members
BEGIN
  DELETE FROM project_invitations WHERE recipient = NEW.user_id AND guest_state IS NOT NULL
    AND project_id IN (SELECT id FROM projects WHERE team_id = NEW.team_id);
  UPDATE project_grants SET guest_invite_id = NULL WHERE user_id = NEW.user_id AND guest_invite_id IS NOT NULL
    AND project_id IN (SELECT id FROM projects WHERE team_id = NEW.team_id);
END;

COMMIT;
