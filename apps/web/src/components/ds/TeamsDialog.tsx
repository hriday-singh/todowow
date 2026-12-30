"use client";

import { useState } from "react";
import { MAX_DESCRIPTION_LENGTH, MAX_PROJECT_NAME_LENGTH, validDescription, validPlainName } from "@todowow/shared";
import type { Team, TeamView } from "@/lib/teams";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "./EmptyState";
import { AdaptiveSelect, ResponsiveDialog } from "./ResponsiveDialog";

const visibilityOptions = [
  { value: "restricted", label: "Restricted", hint: "Only people with access can see this project." },
  { value: "team", label: "Team visible", hint: "Anyone on the team can preview and join as Editor." },
];
const roles = [{ value: "viewer", label: "Viewer" }, { value: "editor", label: "Editor" }];
const panel = "space-y-3 rounded-xl border border-border p-4";
const hint = "text-sm leading-relaxed text-muted-foreground";
const row = "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between";
const field = "grid gap-1.5 text-sm font-medium";
const item = "h-auto min-h-11 w-full justify-between gap-3 whitespace-normal py-2 text-left";

type Action = (action: string, fields?: object) => Promise<boolean>;
type Props = {
  view: TeamView | null;
  actor: string;
  busy: boolean;
  error: string;
  message: string;
  url: string;
  onClose: () => void;
  onOpen: (id?: string) => void;
  onAction: Action;
  onRetry: () => void;
};

function Confirm({ label, warning, onConfirm }: { label: string; warning: string; onConfirm: () => void }) {
  const [asked, setAsked] = useState(false);
  return asked ? (
    <div className="space-y-2">
      <p className={hint}>{warning}</p>
      <div className={row}>
        <Button variant="destructive" onClick={onConfirm}>Confirm {label.toLowerCase()}</Button>
        <Button variant="outline" onClick={() => setAsked(false)}>Cancel</Button>
      </div>
    </div>
  ) : <Button variant="destructive" onClick={() => setAsked(true)}>{label}</Button>;
}

function ProjectForm({ team, actor, run }: { team: Team; actor: string; run: Action }) {
  const [visibility, setVisibility] = useState<string>(team.visibility);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const defaults = team.members.filter(person => person.id !== actor && person.defaultRole);
  const invalid = (name.trim() && !validPlainName(name, MAX_PROJECT_NAME_LENGTH)) || !validDescription(description, false);
  return (
    <form className="space-y-4 [&_button]:h-11" onSubmit={event => {
      event.preventDefault();
      if (!invalid && name.trim()) void run("createProject", { name, description, visibility, confirmation: team.confirmation });
    }}>
      <div className={field}>
        <label htmlFor="team-project-name">Project name</label>
        <Input id="team-project-name" value={name} maxLength={MAX_PROJECT_NAME_LENGTH} onChange={event => setName(event.target.value)} />
      </div>
      <div className={field}>
        <label htmlFor="team-description">Description</label>
        <Textarea id="team-description" value={description} maxLength={MAX_DESCRIPTION_LENGTH} onChange={event => setDescription(event.target.value)} />
      </div>
      {invalid && <p role="alert" className="text-destructive">Use plain text without links in shared projects.</p>}
      <div className={field}>
        <label htmlFor="visibility">Visibility</label>
        <AdaptiveSelect id="visibility" className="h-11" title="Visibility" value={visibility} onChange={setVisibility} options={visibilityOptions} />
      </div>
      <div className={panel}>
        <h3 className="font-medium">Who gets access</h3>
        <p>You · Owner</p>
        {defaults.map(person => <p key={person.id}>{person.email} · {person.defaultRole === "viewer" ? "Viewer" : "Editor"}</p>)}
        <p className={hint}>{visibility === "team"
          ? "Everyone on this team can preview the name, description and owner, then join as Editor."
          : "Only the people listed here can see this project until you invite others."}</p>
      </div>
      <Button type="submit" disabled={!name.trim() || Boolean(invalid)}>Create project</Button>
    </form>
  );
}

function ProjectAccess({ project, team, run }: { project: Team["projects"][number]; team: Team; run: Action }) {
  const [role, setRole] = useState("viewer");
  const [email, setEmail] = useState("");
  const [transfer, setTransfer] = useState(false);
  const target = { projectId: project.id, grantId: project.ownerGrant, version: project.version };
  const visible = project.visibility === "team";
  return (
    <div className="space-y-4">
      <h3 className="font-semibold">{project.name}</h3>
      <section className={panel}>
        <h4 className="font-medium">{visible ? "Team visible" : "Restricted"}</h4>
        <p className={hint}>{visible ? "Hide previews. Keep current access and invitations."
          : "Teammates can preview and join as Editor."}</p>
        <Button variant="outline" onClick={() => run("setVisibility", { ...target, visibility: visible ? "restricted" : "team" })}>
          {visible ? "Restrict project" : "Make team visible"}
        </Button>
      </section>
      <section className={panel}>
        <p className={hint}>Current members only. Existing invitations stay. Photos may reveal location.</p>
        <AdaptiveSelect id="invite-role" title="Invitation role" value={role} onChange={setRole} options={roles} />
        <Button variant="outline" onClick={() => run("inviteAll", { ...target, confirmation: team.confirmation, role })}>
          Invite whole team
        </Button>
      </section>
      {!transfer ? <Button variant="outline" onClick={() => setTransfer(true)}>Transfer ownership</Button> :
      <section className={panel}>
        <label className={field}>New owner’s email
          <Input type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} />
        </label>
        <p className={hint}>Choose a current Editor. They will manage access and you will stay as Editor.</p>
        {email.trim() && <Confirm key={email} label="Transfer ownership" warning={`Give ${email} control of ${project.name}?`}
          onConfirm={() => run("transfer", { ...target, email })} />}
      </section>}
    </div>
  );
}

function GuestAccess({ team, run, back }: { team: Team; run: Action; back: () => void }) {
  const [selection, select] = useState("");
  const guest = team.guests.find(row => row.id === selection);
  const status = { requested: "Needs approval", approved: "Awaiting guest acceptance", active: "Active" };
  const active = team.guests.filter(guest => guest.status === "active").length;
  const pending = team.guests.length - active;
  if (selection === "ban" && !team.guestsBanned) return (
    <>
      <h3 className="font-semibold">Ban guests from {team.name}?</h3>
      <p className={hint}>Remove all guest access ({active} active) and cancel pending invitations ({pending}). Guests will lose unsynced changes.</p>
      <div className={row}>
        <Button variant="destructive" onClick={() => void run("banGuests", { confirmation: team.guestConfirmation }).then(ok => { if (ok) select(""); })}>Confirm ban</Button>
        <Button variant="outline" onClick={() => select("")}>Cancel</Button>
      </div>
    </>
  );
  if (guest) return (
    <>
      <Button variant="ghost" onClick={() => select("")}>Back</Button>
      <h3 className="font-semibold">{guest.email}</h3>
      <p>{guest.project ?? "Restricted project"} · {guest.role === "viewer" ? "Viewer" : "Editor"}</p>
      <p className={hint}>Owned by {guest.owner}</p>
      {guest.status === "requested" ? <>
        <p className={hint}>Approval sends a project invitation. The guest must accept to get access.</p>
        <div className={row}>
          <Button onClick={() => run("approveGuest", { id: guest.id })}>Approve invitation</Button>
          <Button variant="outline" onClick={() => run("removeGuest", { id: guest.id })}>Decline</Button>
        </div>
      </> : guest.status === "approved" ?
        <Button variant="outline" onClick={() => run("removeGuest", { id: guest.id })}>Cancel invitation</Button> :
        <Confirm label="Remove guest" warning="They will lose access to this project and any unsynced changes."
          onConfirm={() => run("removeGuest", { id: guest.id })} />}
    </>
  );
  return (
    <>
      <Button variant="ghost" onClick={back}>Back</Button>
      <h3 className="font-semibold">Guest access</h3>
      {team.guestsBanned ? <>
        <p className={hint}>Guests are blocked. Allowing guests requires a fresh invitation and approval for each project.</p>
        <Button variant="outline" onClick={() => run("allowGuests", { confirmation: team.guestConfirmation })}>Allow guests</Button>
      </> : <>
        {!team.guests.length && <EmptyState variant="invitations-empty" title="No guests yet"
          description="Project owners can request guest access from Share. Review their requests here." />}
        {team.guests.map(entry => (
          <Button key={entry.id} variant="outline" className={item} onClick={() => select(entry.id)}>
            <span className="grid min-w-0 gap-1">
              <span>{entry.email}</span>
              <span className={hint}>{entry.project ?? "Restricted project"} · {entry.role === "viewer" ? "Viewer" : "Editor"}</span>
              <span className="text-xs">{status[entry.status]}</span>
            </span>
          </Button>
        ))}
        <Button variant="destructive" onClick={() => select("ban")}>Ban guests</Button>
      </>}
    </>
  );
}

function TeamPanel({ team, actor, url, onAction, onOpen }: Pick<Props, "actor" | "url" | "onAction" | "onOpen"> & { team: Team }) {
  const [page, setPage] = useState(team.role ? "projects" : "people");
  const [selected, setSelected] = useState("");
  const [email, setEmail] = useState("");
  const [copy, setCopy] = useState("");
  const admin = team.role === "admin";
  const project = team.projects.find(entry => entry.id === selected);
  const member = team.members.find(entry => entry.id === selected);
  const self = member?.id === actor;
  function navigate(next: string, id = "") {
    setPage(next);
    setSelected(id);
  }
  const run: Action = async (action, fields) => {
    const success = await onAction(action, { teamId: team.teamId, ...fields });
    if (success) {
      if (action === "invite") setEmail("");
      if (["createProject", "joinProject", "setVisibility", "transfer", "inviteAll"].includes(action)) navigate("projects");
      if (action === "remove" || action === "setAdmin") navigate("people");
    }
    return success;
  };
  if (page === "guests" && admin) return (
    <GuestAccess key={team.guestConfirmation} team={team} run={run} back={() => navigate("people")} />
  );
  const main = ["projects", "people", "invite", "defaults"].includes(page);
  return (
    <>
      <div className="flex flex-wrap gap-1 max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs">
        <Button variant="ghost" onClick={() => main ? onOpen() : navigate(page === "person" ? "people" : "projects")}>
          {main ? "All teams" : "Back"}
        </Button>
        {main && [
          ...(team.role ? ["Projects"] : []), "People", ...(admin ? ["Invite", "Defaults"] : []),
        ].map(label => (
          <Button key={label} className="max-sm:flex-1" variant={page === label.toLowerCase() ? "secondary" : "ghost"}
            aria-pressed={page === label.toLowerCase()} onClick={() => navigate(label.toLowerCase())}>{label}</Button>
        ))}
      </div>
      {page === "new" && <ProjectForm team={team} actor={actor} run={run} />}
      {page === "manage" && project?.ownerGrant && <ProjectAccess team={team} project={project} run={run} />}
      {page === "projects" && <>
        <div className={row}>
          <h3 className="font-semibold">Team projects</h3>
          <Button onClick={() => navigate("new")}>New team project</Button>
        </div>
        {!team.projects.length && <EmptyState variant="project-empty" title="No projects to show"
          description="Create a project or ask its owner for an invitation to restricted work." />}
        {team.projects.map(entry => (
          <section key={entry.id} className={panel}>
            <h4 className="font-medium">{entry.name}</h4>
            {entry.description && <p className="whitespace-pre-wrap">{entry.description}</p>}
            <p className={hint}>Owned by {entry.owner} · {entry.visibility === "team" ? "Team visible" : "Restricted"}</p>
            {entry.ownerGrant ? <Button variant="outline" onClick={() => navigate("manage", entry.id)}>Manage access</Button>
              : entry.role ? <p>Joined as {entry.role === "viewer" ? "Viewer" : "Editor"}</p>
              : <Button variant="outline" onClick={() => run("joinProject", { projectId: entry.id, version: entry.version })}>
                Join as Editor
              </Button>}
          </section>
        ))}
      </>}
      {page === "people" && <>
        {admin && <Button className={item} variant="secondary" onClick={() => navigate("guests")}>
          Guest access
          <span className={hint}>{team.guestsBanned ? "Blocked" : team.guests.some(guest => guest.status === "requested") ? "Needs approval" : "Allowed"}</span>
        </Button>}
        {team.members.map(person => (
          <Button key={person.id} className={item} variant="outline" onClick={() => navigate("person", person.id)}>
            <span className="min-w-0">{person.email}{person.id === actor && " (you)"}</span>
            <span className={hint}>{person.role === "admin" ? "Admin" : "Member"}</span>
          </Button>
        ))}
      </>}
      {page === "person" && member && <>
        <h3 className="font-medium">{member.email} · {member.role === "admin" ? "Admin" : "Member"}</h3>
        {team.owner && <Button variant="outline" onClick={() => run("setAdmin",
          { userId: member.id, role: member.role === "admin" ? "member" : "admin" })}>
          {member.role === "admin" ? "Make member" : "Make admin"}
        </Button>}
        {self ? <Confirm label="Leave team" warning="You will lose access to every project in this team and any unsynced changes."
          onConfirm={() => run("leave")} /> : admin && (team.owner || member.role === "member") &&
          <Confirm label="Remove member" warning="They will lose access to every project in this team and any unsynced changes."
            onConfirm={() => run("remove", { userId: member.id })} />}
      </>}
      {page === "defaults" && admin && <>
        <h3 className="font-medium">New projects only</h3>
        <p className={hint}>Changes apply to future projects. Selected collaborators get access immediately.</p>
        <div className={field}>
          <label htmlFor="default-visibility">Default visibility</label>
          <AdaptiveSelect id="default-visibility" title="Default visibility" value={team.visibility} options={visibilityOptions}
            onChange={visibility => run("setVisibilityDefault", { visibility })} />
        </div>
        {team.members.map(person => (
          <div key={person.id} className={field}>
            <label htmlFor={"default-" + person.id}>{person.email}</label>
            <AdaptiveSelect id={"default-" + person.id} title={"Default access for " + person.email}
              value={person.defaultRole ?? "none"} options={[{ value: "none", label: "No automatic access" }, ...roles]}
              onChange={value => run("setDefault", { userId: person.id, role: value === "none" ? null : value })} />
          </div>
        ))}
      </>}
      {page === "invite" && admin && <>
        <form className={panel} onSubmit={event => {
          event.preventDefault();
          if (email.trim()) void run("invite", { email });
        }}>
          <label htmlFor="team-email" className="font-medium">Account email</label>
          <div className="mt-2 flex gap-2">
            <Input id="team-email" type="email" maxLength={254} className="min-w-0 flex-1" value={email} onChange={event => setEmail(event.target.value)} />
            <Button type="submit" className="h-11" disabled={!email.trim()}>Send invite</Button>
          </div>
          {team.invitations.map(invite => (
            <div className={row} key={invite.id}>
              <span>{invite.email} · Pending</span>
              <Button variant="outline" onClick={() => run("cancel", { id: invite.id })}>Cancel invitation</Button>
            </div>
          ))}
        </form>
        <section className={panel}>
          <h3 className="font-medium">Team invitation link</h3>
          <p className={hint}>Anyone with a TodoWow account can join as a member for seven days using this link.</p>
          {team.link && <p className={hint}>Expires {new Date(team.link.expiresAt * 1000).toLocaleString()}. Revoking keeps current members.</p>}
          {url && team.link ? <>
            <Textarea readOnly aria-label="Team invitation link" value={url} className="min-h-24 break-all" />
            <Button variant="outline" onClick={async () => {
              try { await navigator.clipboard.writeText(url); setCopy("Copied"); }
              catch { setCopy("Select the link and copy it manually."); }
            }}>Copy link</Button>
            <p role="status" className={hint}>{copy || "Copy the link before closing."}</p>
          </> : <Button variant="outline" onClick={() => { setCopy(""); void run("createLink"); }}>
            {team.link ? "Replace link" : "Create link"}
          </Button>}
          {team.link && <Button variant="destructive" onClick={() => run("revokeLink", { id: team.link?.id })}>Revoke link</Button>}
        </section>
      </>}
    </>
  );
}

export function TeamsDialog({ view, actor, busy, error, message, url, onAction, onClose, onOpen, onRetry }: Props) {
  const [name, setName] = useState("");
  const team = view && "teamId" in view ? view : null;
  const preview = view && "preview" in view;
  return (
    <ResponsiveDialog open onOpenChange={open => { if (!open) onClose(); }}
      title={team?.name ?? (preview ? "Join team" : "Teams")} titleClassName="[overflow-wrap:anywhere]"
      description={team ? (team.role === "admin" ? "Team admin" : team.role ? "Team member" : "App owner") : undefined}>
      <fieldset disabled={busy} aria-busy={busy}
        className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere] [&_input]:min-h-11 [&_button]:min-h-11 max-sm:[&_button:not(.h-11)]:w-full sm:[&_button]:min-h-9">
        {busy && <p role="status" className={hint}>Updating teams…</p>}
        {error && <EmptyState variant="sync-error" title="Could not update teams" description={error}
          actionLabel="Refresh" onAction={onRetry} />}
        {message && <p role="status" className={hint}>{message}</p>}
        {preview && <>
          <h3 className="font-medium">{view.preview}</h3>
          <p className={hint}>Join as a member to see the team directory and preview team-visible projects. Restricted projects need an invitation.</p>
          <div className={row}>
            <Button onClick={() => onAction("joinLink")}>Join team</Button>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          </div>
        </>}
        {view && "teams" in view && <>
          {view.invitations.map(invite => (
            <section className={panel} key={invite.id}>
              <h3 className="font-medium">{invite.name} · Member invitation</h3>
              <div className={row}>
                <Button onClick={() => onAction("accept", { id: invite.id })}>Accept team invitation</Button>
                <Button variant="outline" onClick={() => onAction("decline", { id: invite.id })}>Decline</Button>
              </div>
            </section>
          ))}
          {!view.teams.length && !view.invitations.length && <EmptyState variant="invitations-empty" title="No teams yet"
            description={view.owner ? "Create a team to invite people and share projects." : "Ask a team admin for an invitation or a link."} />}
          {view.teams.map(entry => (
            <Button className={item} variant="outline" key={entry.id} onClick={() => onOpen(entry.id)}>
              <span className="min-w-0">{entry.name}</span>
              <span className={hint}>{entry.role === "admin" ? "Admin" : entry.role ? "Member" : "App owner"}</span>
            </Button>
          ))}
          {view.owner && <form className={panel} onSubmit={event => {
            event.preventDefault();
            if (validPlainName(name, 120)) void onAction("create", { name }).then(ok => { if (ok) setName(""); });
          }}>
            <label htmlFor="team-name" className="font-medium">Team name</label>
            <div className="mt-2 flex gap-2">
              <Input id="team-name" className="min-w-0 flex-1" maxLength={120} value={name} onChange={event => setName(event.target.value)} />
              <Button type="submit" className="h-11" disabled={!validPlainName(name, 120)}>Create team</Button>
            </div>
            {name.trim() && !validPlainName(name, 120) && <p role="alert">Use plain text without links.</p>}
          </form>}
        </>}
        {team && <TeamPanel key={team.teamId} actor={actor} team={team} url={url} onAction={onAction} onOpen={onOpen} />}
      </fieldset>
    </ResponsiveDialog>
  );
}
