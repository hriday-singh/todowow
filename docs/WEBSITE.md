# Local website setup

Use Node 24 and pnpm. Work from apps/web. No migration runs on startup. The owner applies [001](../apps/web/migrations/001-private-inbox.sql), [002](../apps/web/migrations/002-auth.sql), [003](../apps/web/migrations/003-private-links.sql), [004](../apps/web/migrations/004-projects.sql), [005](../apps/web/migrations/005-workspace.sql), [006](../apps/web/migrations/006-scheduling.sql), [007](../apps/web/migrations/007-views-and-subtasks.sql), [008](../apps/web/migrations/008-table-and-focus.sql), [009](../apps/web/migrations/009-attachments.sql), [010](../apps/web/migrations/010-project-sharing.sql), [011](../apps/web/migrations/011-invitation-links.sql), [012](../apps/web/migrations/012-team-workspaces.sql) and [013](../apps/web/migrations/013-project-guests.sql) in order to a local SQLite file outside the checkout. Use a fresh disposable database for development. Never put an account database in a public directory.

Copy [.env.example](../apps/web/.env.example) to .env.local. Set the absolute database path, the exact site origin without a trailing slash and a unique random secret. Use HTTPS outside loopback. Run `pnpm dev` locally. The showcase remains at /design-system.

For a self-contained check run `pnpm build` followed by `pnpm test:website` from apps/web. The test uses installed Chrome and a loopback server. It creates and removes its own database and synthetic identities. No .env.local is needed for the test.

## Task and project images

Open Task details and scroll to Images, or open Project images in a personal or shared project. Focus the Images section and paste a screenshot, or use Attach image. PNG, JPEG, WebP and HEIC are supported. The default maximum is 25,000,000 bytes per file. Set `TODOWOW_ATTACHMENT_MAX_BYTES` on the server to change it.

Keep `TODOWOW_ATTACHMENT_DIR` on private persistent storage outside the checkout and the public web root. It defaults to an attachments directory beside the database. Back up and restore the SQLite file and matching image directory together. Originals can contain location and camera details. Previews are JPEG files with metadata removed. Everyone with current project access can download originals. The uploader and project owner can remove an image while they have access.

Offline images stay in the local browser queue. Leave enough browser storage for the files. Uploads retry after reconnect and access checks. A removed grant loses its drafts even after a new invitation. Save edits and finish uploads before moving a task between projects. Moving requires a connection. Review the destination audience before confirming a move that includes images on the task or any subtask.

## Invitations

From the host terminal run `node --env-file=.env.local scripts/invite.mjs person@example.test` with the intended email. The command prints a private one-use URL. Deliver it privately to that person. A replacement invalidates the previous link for that email. The link expires after 24 hours. It carries the token in the fragment so normal HTTP requests do not put it in access logs. Never paste the URL into tickets, screenshots or Git. The invitee enters the invited address and chooses their own password. There is no public registration, mail service or automatic project grant.

Authentication uses a fixed Better Auth session lifetime. Sign-out revokes the server session. The browser keeps pending changes and drafts on disk per account and restore generation. Use separate trusted browser profiles on a shared computer. Signing out does not erase the local database. A fresh page needs a server session check before showing private data.

## Sharing a personal project

Migration 010 adds Viewer and Editor grant roles, pending project invitations, and owner-only private links extracted from project and section descriptions. Open a personal or owned restricted project and select **Share** while online and synced. TodoWow checks project descriptions, section descriptions, and open task titles and descriptions for links. If an item contains a link that cannot be separated automatically or exceeds shared limits, edit that item before sending an invitation. If existing links can be moved, review the proposed shared text and confirm moving those links to your private links. Existing nested personal sub-projects stay private at the top level when the first invitation is sent. TodoWow warns when existing images are present because both Viewers and Editors can download original files containing location and camera details.

Invite an existing TodoWow account by email address and choose **Editor** or **Viewer** access. Recipients open **Invitations** in navigation to accept or decline manually. Viewers can read tasks, start private focus sessions, and download original images, without editing tasks or uploading or removing images. Collaborators open **Project access** to view their role or leave the project. Owners remove active members or cancel pending invitations from **Share**. Leaving or losing access clears local cached project data, unsent changes, queued images, and links to private focus sessions on reconnect.

### Invitation links

Open **Share**, select **Invite link**, check the audience and choose Viewer (the default) or Editor. Complete the same private URL review as for email. **Create link** makes the project restricted, even before anyone joins. Copy the link before closing. Only the digest is saved, so reopen **Invite link** and choose **Replace link** if you need a new copy. Anyone with a TodoWow account and the link can join for seven days. Keep it private. Opening it prompts for sign-in if needed, then shows the project name and role. Only **Join project** adds the project.

**Revoke link** and **Replace link** invalidate the previous link immediately. Neither removes people who joined. Remove them separately. A collaborator who leaves or loses access cannot reuse that link.

In **Invitations**, automatic acceptance starts off. Turning it on applies to future direct invitations from people who currently share a team with you. Project links always require confirmation.

## Team workspaces

Back up the database and matching image folder before upgrading. After migration 012, set `TODOWOW_OWNER_ID` in the server environment to the exact `user.id` of an existing account and restart the server. To identify the account locally, use a read-only SQLite query such as `SELECT id FROM user WHERE email = 'owner@example.test'` with the intended address. Keep the result out of Git. If the ID is blank or unmatched, nobody can create teams or appoint admins.

Open **Teams** to create a team or respond to team invitations. An admin can invite an existing account by email or generate a reusable seven-day link under **Invite**. Copy the link before closing. Replacing or revoking it keeps current members. Joining a team always requires confirmation. The app owner can appoint admins under **People**. The last admin can step down after the app owner appoints another admin.

Members and admins can choose **New team project**. Check who gets access before saving. **Defaults** starts with Restricted and no automatic collaborators. Admins can change visibility and assign Viewer or Editor access for future projects. Team-visible projects show a preview. Choose **Join as Editor** before opening tasks or files from the sidebar.

Project owners use **Manage access** under **Teams** to change visibility, invite all current teammates or transfer ownership to an existing Editor. The previous owner stays as an Editor. Existing grants and invitations survive a visibility change. Use **Share** in the project to invite a specific member, request a guest, create a project link, cancel invitations or remove access. Team project links work only for current team members. Whole-team invitations arrive in **Invitations** and require acceptance.

### Project guests

On a team project, the project owner selects **Share** then **Guest**, enters an existing account email that is not on the team, chooses Viewer or Editor and submits **Request approval**. Nothing appears in the guest inbox until a team admin opens **Teams**, selects **People** then **Guest access**, reviews the entry and chooses **Approve invitation**. Guests must accept manually under **Invitations**; automatic acceptance never applies to guest invitations.

Admins can decline requests, cancel approved invitations or remove an active guest on one project. Under **Guest access**, **Ban guests** requires confirmation and immediately removes all active guest grants and cancels pending guest invitations across the team. Selecting **Allow guests** reopens requests, and every guest still needs a fresh invitation and approval for each project. Guests see only their granted projects and the collaborators on those projects under **Project access**. They cannot see the team directory, other projects, team project previews or project invitation links, and they cannot receive project ownership transfer. If a guest later accepts a team invitation, existing guest grants convert to regular member grants and stay if guests are later banned.

Transfer every team project before leaving, including archived projects. Sync first. Under **People**, select yourself to leave. Admins can select a member to remove them. Leaving or removal cancels pending project invitations and revokes all team project grants. On reconnect, unsent edits for revoked grants are discarded.

## Restricted projects

Migration 004 adds projects, current grants, shared tasks and operation receipts. It leaves the personal Inbox untouched. Project setup runs on the host for this milestone. Both accounts need to have accepted their account invitations first. From apps/web with a disposable, migrated database configured, use synthetic addresses as below.

```powershell
$project = node --env-file=.env.local scripts/project.mjs create "Studio" owner@example.test
node --env-file=.env.local scripts/project.mjs grant $project member@example.test
```

Select Studio in the project switcher. The selected project's members see saved titles and completions. Enter inserts a newline. Save with the button or Ctrl/Cmd+Enter. Link text stays in the local draft until removed. Use the personal Inbox for private link capture. A pending task must finish syncing before another rename. Conflicts show the server title alongside the local draft.

To remove that member run `node --env-file=.env.local scripts/project.mjs revoke $project member@example.test`. Removal blocks server access immediately. The removed member loses local project data and unsent edits when access is checked again. A new grant starts fresh. This does not change the account or its other projects. The project owner cannot be removed with this command.

## Workspace organization

Migration 005 adds unified `tasks`, `project_sections`, `labels`, `task_labels`, `task_private_links`, and `workspace_receipts` tables alongside columns for nested personal projects. Each account receives a non-shareable Inbox project automatically on first workspace load. Use the sidebar (or navigation bottom sheet on phones) to add nested personal projects up to four levels deep, add sections inside projects, and filter tasks across accessible projects by label without moving them.

Labels stay personal by default. On restricted shared projects, mark a label as shared only when project members should see it. Moving a task from Inbox or a personal project to a shared project requires removing link text from the title and description first; author-private links captured in Inbox remain owner-only. Task details support editing title, description, priority (`P1` to `P4`), section, labels, completion and reopening, and inline delete confirmation.

## Scheduling, Today and Upcoming

Migration 006 adds planned dates, optional wall times, floating or fixed IANA time zones, duration estimates, independent hard deadlines, recurring schedules, occurrence deduplication, and durable reminder instances. **Today** is the default landing view once signed in, with **Upcoming** and **Inbox** pinned in the sidebar and phone navigation sheet.

Today shows a daily capacity summary built only from currently visible open tasks, listing total estimated duration separately from the count of unestimated tasks. Overdue items appear in a collapsible section with a bulk reschedule button that moves planned dates to today without changing any deadline. Capturing a task from Today saves it to your Inbox scheduled for today. Upcoming groups tasks across overdue, today, tomorrow, the next 14 days, later dates, and a collapsible section for tasks that have a duration estimate without a planned date.

Task details provide non-native pickers for planned date, time, repeat rule, hard deadline, duration estimate, and relative or fixed reminders, plus a time zone policy selector. Selecting a skipped spring DST time shows a confirmation action preserving the minutes after the shift; a repeated fall DST time displays both offsets and uses the first occurrence once. Recurring tasks offer moving one occurrence without changing the repeat anchor or editing the full rule, and completing a series forever.

## List, Board, Calendar and subtasks

Migration 007 adds subtask parent version tracking, database triggers for same-project nesting, and saved per-view layout preferences. Today, Upcoming, Inbox, project views, and label views switch live between **List**, **Board**, and the built-in **Calendar** over the same task records. Each view remembers its layout, grouping, calendar span, and selected phone board group on the server and locally.

**Board** groups tasks by section, domain label, or priority without moving tasks between projects. On phones, Board displays one group at a time with horizontal swipe gestures and direct jump pills, and returns to the selected group when you come back to that view.

**Calendar** provides Day, Week, and Month views and built-in time-blocking over the same tasks without requiring an external calendar account. On phones, Calendar opens on Day with an unclipped date heading and keeps Week and Month readable without sideways clipping. Time-blocking a task updates its planned date and time while keeping any fixed deadline unchanged.

**Subtasks** support up to four collapsible levels in List and Board. The server enforces same-project parenting and rejects cycles, depth above four levels, and cross-project moves that would expose a descendant containing restricted link text. On phones, subtasks offer focused branch navigation with a visible path back to parent levels.

## Table view and focus timer

Migration 008 adds remembered Table column selections (`table_columns_json`) on `user_view_preferences` and the owner-private `focus_sessions` table.

**Table** is available in the view switcher across Today, Upcoming, Inbox, projects, and labels over the same task records as List, Board, and Calendar. The Task title column stays pinned while optional columns (Project, Section, Due date, Deadline, Estimate, Priority, and Labels) toggle through the Columns picker and scroll inside the table container without causing page-level horizontal overflow. Desktop rows support `ArrowDown`, `ArrowUp`, and `Enter` navigation; opening any row displays full details and actions in a modal on desktop or a bottom sheet on phones.

**Focus Timer and Stopwatch** can be launched from task rows in List, Board, Table, or Task details. Active countdown (15, 25, or 45 minutes) and stopwatch start and pause timestamps persist locally in IndexedDB so page reloads and offline gaps do not drift or reset elapsed time. Completed sessions sync privately to the owning account and never appear to collaborators on shared tasks. If access to a shared project is revoked, the server trigger and client sync immediately clear any active timer targeting that project, drop queued focus writes for it, and unlink prior session references so they appear as **Unlinked task** in **Focus history**.

See the [REST contract](openapi.yaml). The service uses database-backed per-minute limits shared across this small installation. It does not trust client forwarding headers. Before real users, test limits behind the home proxy and settle account recovery, retention, export, device cleanup, backups and restore reconciliation. Do not enable live use yet.
