import type { InboxScope } from "@todowow/shared";
import { postSharing, ShareApiError, type ShareRole } from "./sharing";

type Named = { id: string; name: string };
type TeamRole = "admin" | "member";
type Visibility = "restricted" | "team";
type Directory = {
  owner: boolean;
  teams: (Named & { role: TeamRole | null })[];
  invitations: Named[];
};
export type Team = {
  teamId: string;
  name: string;
  owner: boolean;
  role: TeamRole | null;
  visibility: Visibility;
  confirmation: string;
  guestsBanned: boolean;
  guestConfirmation: string | null;
  guests: { id: string; email: string; role: ShareRole; status: "requested" | "approved" | "active";
    owner: string; project: string | null }[];
  members: { id: string; email: string; role: TeamRole; defaultRole: ShareRole | null }[];
  projects: (Named & { description: string; owner: string; visibility: Visibility;
    version: number; role: ShareRole | null; ownerGrant: string | null })[];
  invitations: { id: string; email: string }[];
  link: { id: string; expiresAt: number } | null;
};

export type TeamView = Directory | Team | { preview: string };

export async function loadTeams(scope: InboxScope, teamId?: string, token?: string): Promise<TeamView> {
  if (token) {
    const result = await postSharing({ scope, action: "previewLink", token }, "teams") as { name: string };
    if (typeof result?.name !== "string") throw new ShareApiError("blocked");
    return { preview: result.name };
  }
  let view: Team | Directory | undefined;
  for (let offset = 0; ; offset += 50) {
    const request = teamId ? { action: "detail", teamId } : { action: "list" };
    const page = await postSharing({ scope, ...request, offset }, "teams") as (Team | Directory) & { more: boolean };
    if (!page || typeof page.more !== "boolean" || typeof page.owner !== "boolean" ||
        !Array.isArray(page.invitations) || (teamId
          ? !("teamId" in page) || page.teamId !== teamId || !Array.isArray(page.members) || !Array.isArray(page.projects) ||
            !Array.isArray(page.guests) || typeof page.guestsBanned !== "boolean" ||
            (page.role === "admin" && typeof page.guestConfirmation !== "string")
          : !("teams" in page) || !Array.isArray(page.teams))) throw new ShareApiError("blocked");
    if (!view) view = page;
    else if ("teams" in view && "teams" in page) {
      view.teams.push(...page.teams);
      view.invitations.push(...page.invitations);
    } else if ("members" in view && "members" in page && view.confirmation === page.confirmation &&
        view.guestConfirmation === page.guestConfirmation && view.role === page.role) {
      view.guests.push(...page.guests);
      view.members.push(...page.members);
      view.projects.push(...page.projects);
      view.invitations.push(...page.invitations);
    } else throw new Error("Team access changed. Reopen Teams to refresh.");
    if (!page.more) return view;
  }
}

export async function changeTeam(scope: InboxScope, action: string, fields: object) {
  const result = await postSharing({ scope, action, ...fields }, "teams") as {
    ok?: boolean; teamId?: string; id?: string; token?: string; count?: number;
  };
  if (action === "createLink") {
    if (!result?.id || !result.token || !/^[0-9a-f]{64}$/.test(result.token)) throw new ShareApiError("blocked");
  } else if (action === "inviteAll" ? !Number.isSafeInteger(result?.count)
    : !result?.teamId && result?.ok !== true) throw new ShareApiError("blocked");
  return result;
}
