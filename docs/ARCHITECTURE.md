# Database and sync architecture

29 December 2026 · D02 · Approved on 29 December 2026. W01a implements the private Inbox storage path described below. The wider design remains planned. The [decisions](DECISIONS.md) and [release checks](RELEASE.md) define behavior. The owner approved these record boundaries, policies and planned tests.

## W01a implementation boundary

The [first migration](../apps/web/migrations/001-private-inbox.sql) creates a restore generation, private tasks and receipts with an account-scoped change feed. Tests apply it to disposable databases only. The owner applies real migrations. Keep receipts private as they include task text. Define retention and deletion before enabling real accounts.

The [client](../apps/web/src/lib/inbox.ts) commits a task and its operation together in IndexedDB. Sync sends operations in order, checks the acknowledgement and saves each page with its cursor. Retry uses the same operation ID. The [SQLite service](../apps/web/src/server/inbox.ts) requires a separately authenticated actor on every call. The [browser test](../apps/web/src/lib/inbox.browser.test.ts) supplies synthetic identities over Playwright. W01b adds the authenticated HTTP boundary below.

W01a covers private plain text creation and one-way completion only. The [contract](../packages/shared/src/inbox.ts) rejects blank input, invalid Unicode, embedded NUL and text above 65,536 UTF-16 code units. Keep the input if validation fails. Do not use this path for shared tasks or Stash. Reopening completed tasks, editing text and recurrence need version checks first. A changed account or restore generation stops replay. Reconciliation, device cleanup and project revocation remain open.

## W01b and W01c website boundary

[Local setup](WEBSITE.md) covers owner-issued invitations, the migrations and the [REST contract](openapi.yaml). Better Auth resolves the actor from SQLite for each request. A different owner stops replay and a changed generation blocks sync. Reauthentication opens only the matching local store. The user needs a connection to open a new page. While it is open, local changes survive an outage. The browser retries with backoff, on reconnect and focus, and checks every 30 seconds while visible.

The personal Inbox stores private URLs in a separate owner-bound table. They also appear in the owner's private operation receipts. Do not copy either into shared records. The browser persists the unsent capture and Undo material locally. Saving clears it in the same transaction as the tasks and outbox entries. A split of plain text waits ten seconds before creating the batch, so Undo can restore the original without publishing partial work. A closed page resumes that step when the same account next opens the Inbox. Multiline captures containing links remain one item until line-to-link assignment is implemented.

The [browser journey](../apps/web/scripts/test-website.mjs) uses a production build with a temporary loopback server and database. It exercises the real sign-in and Inbox endpoints. The earlier bridge is confined to the storage test.

## W01d restricted project boundary

The [host command](../apps/web/scripts/project.mjs) provisions an explicit editor grant for each existing account, including the owner. Authorization relies on the session and current database grant, never the project ID alone. [Project reads and writes](../apps/web/src/server/projects.ts) check scope, restore generation and membership in the same transaction as each page, operation or replay. Receipts are private to the actor and bind the request to that specific membership period. Project tasks have no access path to Inbox receipts, links or Stash.

The [browser](../apps/web/src/lib/projects.ts) keeps separate IndexedDB records by grant inside an account and generation. It refreshes all grant pages before replay, deletes obsolete records with their drafts and queued writes, and notifies other tabs. A grant revoked during sync also drops its cache. Network or session failures alone never authorize deletion. A new page needs a connection. Full snapshots use 50-row pages, not an incremental feed yet. The UI handles one-way completion independently from title versions. A conflicting rename leaves the server title unchanged, records the attempted operation and restores the local text in the originating browser for a fresh choice. Cross-device conflict history and project administration screens remain future work.

## W01e unified workspace boundary

[Migration 005](../apps/web/migrations/005-workspace.sql) extends `projects` with `kind`, `parent_id`, `description`, `sort_order`, `archived`, and `version`, and introduces strict `project_sections`, `tasks`, `task_private_links`, `labels`, `task_labels`, and `workspace_receipts` tables. A partial unique index ensures one Inbox project per account, and triggers prevent inserting or updating a grant that would share another account's Inbox. Existing `004` `project_tasks` rows copy into `tasks`, while `ensureInboxProject` copies legacy `inbox_tasks` and `inbox_private_links` rows lazily per account without duplication.

The [workspace service](../apps/web/src/server/workspace.ts) enforces session, restore generation, and current grants inside each SQLite transaction. Labels with `project_id IS NULL` stay strictly personal to `owner_id`, while non-null `project_id` labels are explicitly shared with that project's current members. Moving a task from Inbox or a personal project to a shared project verifies both grants, requires link-free title and description text, strips source shared labels, keeps personal labels owner-scoped, and keeps `task_private_links` bound solely to the author. Per-field versions on `tasks` merge concurrent edits to different fields cleanly, preserve the server value on same-field conflicts, and return `conflicts: ["deleted"]` without auto-restoring a task edited offline after deletion.

The [browser store](../apps/web/src/lib/workspace.ts) stores account-level pending operations (`project.create`, personal `label.create`, `label.update`) separately in `meta` and flushes them before project operations so offline-created projects and labels exist before child tasks. Grant reconciliation runs before replay and purges only revoked grants across tabs without touching unrelated projects or personal data.

## W01f scheduling and views

[Migration 006](../apps/web/migrations/006-scheduling.sql) adds separate columns on `tasks` for planned civil date (`due_date`), optional wall clock time (`due_time`), explicit floating or fixed IANA zone (`due_tz`), duration estimate (`duration_minutes`), independent hard deadline (`deadline_date`), repeat pattern (`recurrence_json`), current occurrence identity (`occurrence_id`), independent field versions (`schedule_version`, `duration_version`, `deadline_version`, `reminder_version`), reminder rules (`reminders_json`), and paused reminder state (`reminders_paused`). It also adds strict `task_occurrence_completions` and `task_reminder_instances` tables.

The [schedule engine](../packages/shared/src/schedule.ts) uses standard `Intl.DateTimeFormat` lookups without external zone packages. It handles spring DST gaps by preserving minutes after the shift, chooses the first occurrence across a fall fold while surfacing both offsets, converts fixed-zone times into the viewer zone while leaving floating times on local wall time, and advances recurring tasks in schedule or after-completion mode while skipping missed backlogs and preserving month-end and leap-day anchors (`anchorDay`, `anchorDate`).

Inside each SQLite write transaction, the [workspace service](../apps/web/src/server/workspace.ts) deduplicates `task.completeOccurrence` against `task_occurrence_completions` so two offline completions of the same occurrence advance a series only once, keeps fixed deadlines unchanged when work dates move or clear, and maintains `task_reminder_instances` atomically (recomputing relative offsets while leaving fixed reminders intact, and cancelling active rows on completion or deletion). When an offline completion races a reschedule on the same task, the server sets `reminders_paused = 1`, moves scheduled reminder instances to `paused`, and returns `conflicts: ["completed-vs-reschedule"]` until an authorized user resolves the choice.

The default landing view is **Today**, with **Upcoming** and **Inbox** pinned in navigation. Today and Upcoming refresh snapshots across all accessible non-archived projects, compute daily capacity strictly from visible open tasks with estimated totals and unestimated counts separated, and keep unscheduled duration-only tasks visible in Upcoming.

## W01g views, calendar and subtasks

[Migration 007](../apps/web/migrations/007-views-and-subtasks.sql) adds `parent_version` on `tasks`, SQLite triggers that block self-parenting and cross-project parent references on insert and update, and a strict `user_view_preferences` table keyed by `(user_id, view_key)`.

Inside each SQLite write transaction, the [workspace service](../apps/web/src/server/workspace.ts) validates same-project parent-child relationships without revealing whether a task exists in another project, rejects cycles and trees deeper than four levels (`MAX_TASK_DEPTH = 4`), and inherits the parent section when a subtask is created without an explicit `sectionId`. Independent `parent_version` checks detect per-field `parentId` conflicts without blocking unrelated task edits. Moving a task across projects moves the full active subtree atomically in breadth-first order, checks every descendant against shared-project link restrictions before updating rows, clears the old `parent_id` on the moved root while keeping internal child links intact, and strips source shared labels. Soft-deleting a task marks its full active subtree deleted and cancels active reminder instances for each task in the subtree.

`POST /api/workspace/preferences` and the `view.setPreference` operation remember layout, grouping, calendar span, and phone board group for each view (`today`, `upcoming`, `inbox`, `project:<id>`, and `label:<id>`). Both reads and writes check current project and label access on the server: `listViewPreferences` omits entries for inaccessible views, and `view.setPreference` rejects unauthorized view keys with `403 revoked`. When a grant is revoked, the [browser store](../apps/web/src/lib/workspace.ts) purges the matching project preference and any preference for shared labels belonging to that project from IndexedDB `meta.viewPreferences` and removes queued `view.setPreference` entries from `meta.accountPending`.

## W01h Table view and Focus timer

[Migration 008](../apps/web/migrations/008-table-and-focus.sql) extends `user_view_preferences` with `table_columns_json` to remember selected Table columns per view and adds a strict owner-private `focus_sessions` table. A SQLite `AFTER DELETE` trigger on `project_grants` immediately clears `task_id` and `project_id` on matching `focus_sessions` rows when a collaborator loses access, so revoked project or task references never linger in session history.

The [focus timestamp engine](../packages/shared/src/focus.ts) calculates elapsed countdown and stopwatch durations purely from persisted `startedAtMs`, `accumulatedMs`, and `sessionStartedAtIso` timestamps. Reloads, backgrounded tabs, and offline periods do not drift or reset an active session. The [browser store](../apps/web/src/lib/workspace.ts) saves `activeFocusTimer`, `focusPending`, and synced `focusSessions` inside the existing IndexedDB `meta` store with strict durability. Offline `focus.recordSession` writes wait until any pending `task.create` for the same task succeeds before flushing.

`POST /api/workspace/focus-sessions` returns paginated owner-private session rows (50 per page, ordered by session ID) and performs a defense-in-depth grant check so `taskId` and `projectId` are returned as `null` whenever access no longer exists. Moving a task across projects updates matching focus sessions for accounts holding a grant on the destination project and unlinks sessions for accounts without destination access. When a grant is revoked locally during reconciliation or by a `403 revoked` response, the client clears `activeFocusTimer`, discards matching `focusPending` entries, unlinks matching `focusSessions`, and broadcasts the revocation to other open tabs without touching unrelated personal sessions or timers.

Live **Table** view reuses the same `WorkspaceTask` records and `view.setPreference` pipeline as List, Board, and Calendar, flattening four-level subtask trees with [flattenTaskTreeForTable](../packages/shared/src/views.ts), pinning the task title column, scrolling optional columns inside the table container, and presenting full task details in a shared modal or phone bottom sheet.

## W01j screenshot attachments

[Migration 009](../apps/web/migrations/009-attachments.sql) stores image metadata and permanent removal records. Triggers validate task membership, follow moved tasks and prevent replay of removed IDs. Soft-deleted tasks deny file access. The server stages originals and metadata-free JPEG previews outside the public web root. It checks the current grant before reading upload bytes and again before committing the pair of files. Removal commits the access change before deleting the bytes. A crash can leave unreferenced files, so include reconciliation in the restore rehearsal.

The browser stores unsent files by account, restore generation, project grant and optional task. It keeps the upload ID across retries and checks current grants before replay. A project or task created offline must sync before its images. Synced previews and originals are requested on demand with private, no-store responses.

The live move preview covers the task and its non-deleted descendants. The server compares the confirmation against the current images and destination grants inside the same transaction as the move. A change requires another preview. See the [API contract](openapi.yaml) and [storage instructions](WEBSITE.md#task-and-project-images).

## W02a personal project sharing

[Migration 010](../apps/web/migrations/010-project-sharing.sql) adds a `role` column (`viewer` or `editor`, defaulting to `editor`) on `project_grants`, a `project_invitations` table keyed by `(project_id, recipient)`, and an owner-only `project_private_links` table for links extracted from project and section descriptions. Database triggers block inviting a project owner and prevent setting a project owner grant to `viewer` without referencing `projects.kind`, so the migration remains compatible with earlier project schemas.

`POST /api/workspace/sharing` enforces session, restore generation, origin, strict per-action keys, rate limits, and current membership inside each SQLite transaction. Owners can run `review`, `invite`, and `remove`; recipients can run `invitations`, `accept`, and `decline`; non-owner collaborators can run `leave`. `review` scans project descriptions, section descriptions, and active task titles and descriptions for links and disallowed shared text, reports all blocked items with plain reasons, counts existing images and nested personal sub-projects that will detach, and binds the full snapshot to a SHA-256 `confirmation` hash. `invite` verifies the confirmation hash inside `BEGIN IMMEDIATE`, returns HTTP 422 without enumerating unknown, self, or already-invited recipients, moves detected task URLs into `task_private_links` and description URLs into `project_private_links`, detaches nested personal sub-projects so they stay private at the top level, converts `personal` projects to `restricted`, and inserts the pending invitation.

Viewers can read active tasks, record owner-private Focus sessions, and preview or download original images, while all mutations across `/api/workspace/operations`, `/api/projects/operations`, and `/api/attachments/*` return HTTP 403 `{ "error": "forbidden" }`. Attachment listings compute `canRemove` only for Editors who uploaded the file or own the project, so a former Editor re-invited as a Viewer cannot remove images. The browser attachment client preserves local drafts on `forbidden` and purges them only on `revoked`. Collaborator snapshots exclude pre-sharing soft-deleted tasks and never expose private links or the owner parent project link. Removing or leaving a grant deletes the `project_grants` row, triggers Focus session unlinking, and causes client sync to purge cached shared state, drafts, and queued uploads even if the user is later re-invited.

## W02b project invitation links

[Migration 011](../apps/web/migrations/011-invitation-links.sql) adds one active invitation link per project, exclusions tied to that link, a per-user preference and the team membership records used to check it. Teams and their admin or member roles are separate from project grants. A common project alone never makes two users teammates. Only new direct invitations from a current teammate can create a grant automatically, and only after recipient opt-in.

The owner creates or replaces a link through the same confirmed review and private URL handling as a direct invitation. The review includes the current link ID, role and expiry. The server returns a random token once and stores its digest. The signed-in browser reads the fragment and removes it from the address bar. Preview returns only the project name and role. Join rechecks expiry, revocation, exclusions and existing access in the grant transaction. Removal and leaving exclude the account from the current link. Replacing a link clears its exclusions and invalidates old copies. Revoking a link preserves current grants.

## W02c team workspaces

[Migration 012](../apps/web/migrations/012-team-workspaces.sql) adds a nullable team ID to projects, visibility and collaborator defaults, pending team invitations and revocable links. A restricted project with no team ID stays personal. Existing grants retain their IDs and roles.

`POST /api/workspace/teams` checks the session and restore generation. The service reads `TODOWOW_OWNER_ID` on startup. Only that account creates teams or changes admin roles. It can still appoint admins after leaving a team, without gaining project access. The server serializes membership writes, protects the last admin and blocks departure or removal while the person owns projects.

Team membership permits discovery. Only a current project grant opens tasks or files. Preview and join check the project version. Project creation and whole-team invitations check the reviewed roster and default roles again inside the write transaction. Defaults grant access on creation. Whole-team invitations skip current collaborators and pending invites and always require acceptance. Transfer requires the current owner grant and an existing team Editor. It changes project ownership without moving private links.

Team removal deletes grants and pending project invitations, excludes the account from existing team and project links, and triggers the existing Focus cleanup. A later join uses fresh grants. The database also rejects attempts to grant team projects to outsiders through the legacy host command.

## W02d project guests

[Migration 013](../apps/web/migrations/013-project-guests.sql) adds `guests_banned` on `teams`, `guest_state` (`requested` or `approved`) on `project_invitations`, and `guest_invite_id` on `project_grants` with the unique partial index `guest_invite_once` so each approved guest invitation maps to one grant while the sync grant ID remains fresh. It replaces `require_team_member` with `require_team_access`, which allows an outsider grant on a team project only when `guests_banned` is 0 and a matching `approved` guest invitation exists. Trigger `revoke_guests` deletes pending guest invitations and active guest grants across the team when `guests_banned` switches to 1. Trigger `convert_guest_membership` clears pending guest state and nulls `guest_invite_id` when a user joins the team explicitly so member access survives a later guest ban.

Guest requests follow two explicit steps. Project owners send `requestGuest` through `/api/workspace/sharing` for an existing non-member account while guests are allowed. The request stays hidden from recipient `invitations` and `accept` returns 409 until a team admin calls `approveGuest`. Automatic acceptance never runs for guest requests. Admins see restricted project names as null in `detail` unless they also hold a grant on that project or the project is team visible. Both `banGuests` and `allowGuests` require a fresh `guestConfirmation` digest covering the team ID, current `guests_banned` flag and guest access rows so concurrent changes or empty-list state flips invalidate stale confirmations.

Guests can open only granted projects and call `collaborators` on `/api/workspace/sharing` to list the owner and other collaborators on that project. Team directories, team-visible previews, team project invitation links, ownership transfers and `review` remain denied to guests. Removal and bans delete the guest grant immediately on the server; accepting a fresh invitation later issues a new grant ID, so offline edits, drafts, queued uploads and stale receipts bound to the revoked grant fail on reconnect and clear locally without replay.

## One edit from capture to another device

The website writes to IndexedDB. The PWA later shares the same application rules. A Windows client can implement the same protocol over local storage. One Node service owns the persistent home SQLite database and attachment store. The website and local MCP launchers go through the same authenticated REST operations. Use invite-only email and password with Better Auth. Keep user state on disk.

1. Save a task and its pending operation in one local transaction. Show saved locally only after commit. Keep this store separate from the disposable UI cache. If persistence fails, retain the input and explain that it has not been saved.
2. Give the operation an ID, actor, target, access grant version, base versions for affected fields and any dependencies. An offline project creation must succeed before its child task. An unrelated task can sync independently.
3. Reconnect by checking the session, restore generation and current grants before sending drafts. Discard revoked project data, including pending edits, previews, attachments, search entries, Undo material and conflicts. Never export it. Rejoining creates a new grant and fresh snapshot. A disconnected device can learn of removal only when it reconnects.
4. In one short SQLite write transaction check permissions and grant version again, including on retries. Bind the operation ID to the actor and exact request. Reject reuse with different input. For an authorized retry return the prior outcome without repeating the action. Apply or record a conflict, publish the change, schedule any reminder work and store the receipt together.
5. Commit before delivery or network calls. The client clears a pending operation only on a durable outcome or authorized discard. A revoked grant always clears affected drafts. Pause for sign-in on expired sessions. Back off transient failures. Keep rejected input available for correction while authorized. An MCP client reports uncertain outcomes and reuses the original ID for retries.
6. Pull paginated changes after reconnect, on focus and periodically while active. Use an opaque account-bound cursor. Each page checks current access. Advance the local cursor together with the local changes. If it expires, refresh authorized records from a consistent snapshot, retain valid pending edits and reconcile them. Never expose global sequence gaps or the existence of another person's private activity.

## Data boundaries

| Records | Ownership and constraints |
| --- | --- |
| Users, sessions, invitations, device registrations and agent grants | One account per identity. Keep each installation revocable. An agent can use only the intersection of its granted actions and the current rights of its user. |
| Workspaces, memberships, folders, projects and project grants | Separate team role from project access. Personal projects have an owner. A restricted team project needs explicit access. Track a new grant version on removal and re-entry. Store visibility, guest policy and collaborator defaults separately. |
| Sections, tasks, comments, attachments and released links | Use stable IDs. A parent and child must belong to the same project. Reject cycles. Allow one responsible person with current access. Link comments and files to a task or project. Validate uploads server-side and authorize downloads independently. |
| Labels, task-label associations, aliases, filters and views | Many labels per task. Personal labels and aliases stay user-scoped. Shared labels and view defaults have separate permissions. Group by domain label without moving the task. List, Board, Calendar and Table edit the same task ID. Keep repository paths local. |
| Schedules, occurrences, completion events, reminder rules and delivery records | Keep planned date, optional time, floating or fixed zone, duration, deadline and recurrence anchor distinct. A series has stable occurrence identities even after rescheduling. A reminder can be absolute, relative or recurring. |
| Private links, Stash candidates, notes, candidate outcomes and review batches | Author-private links are separate from published links. Only the designated Stash owner can access the private inbox and duplicate map. Keep each note even when several inputs refer to one source. A task association requires current task access. |
| Focus timers, stopwatches and private session history | Strictly user-private records, never visible to collaborators on shared tasks. Persist active timer and stopwatch start and pause timestamps locally in IndexedDB so browser reloads or offline periods preserve running sessions without drift. Sync completed session history as user-private records. If access to a shared project is revoked, unlink or clear the shared task reference so no revoked project or task metadata remains exposed. |
| Change records, operation receipts, field versions, conflicts and deletion markers | Write these in the same transaction as the mutation. If receipts expire, require reconciliation before accepting an older operation. Retain access removals until a client must take a new authorized snapshot. Protect old values just like current content. |

Stage file bytes outside the database under private storage. Confirm a complete file before linking it. Track local pending uploads through restart, cap each file at 25 MB initially and include referenced files in backups. Clean up abandoned uploads only after checking active references. Keep reminders in durable database records. No separate queue service or Google dependency is required.

## Access matrix

| Actor | Can see or do | Boundary |
| --- | --- | --- |
| Personal owner | Manage own projects and sharing | Moving to a team previews the audience and hierarchy. Never transfer private metadata. |
| Team admin | Manage team roles, rules, folders and team-to-personal transfers | Require project access for restricted contents, files and workload details. |
| Team member | Browse visible projects, preview and join as permitted | Restricted work requires a current grant. Search, reports and totals apply the same rule. |
| Project guest | Use explicitly granted projects within the permitted role | No broader team discovery or access to sibling projects. Apply guest bans and removals immediately on the server. |
| Outsider or revoked account | No project content | A copied URL, cached operation receipt or old invitation grants no rights. |
| Ordinary agent | Approved task and project actions under current user and installation grants | No private Stash queries or duplicate signals. A separate owner-only permission is required for the Stash workflow. |

### A pasted link on a shared task

Extract the URL in the private draft before constructing any shared write. Preserve the original and query parameters for Undo. Keep surrounding text on the task. If the boundary is unclear, keep the paste in the private draft until corrected. Do not put a URL in shared text, history, previews, logs or notifications as an intermediate step. Undo restores the private editor. Publishing requires a separate explicit choice showing the URL and audience. Only the selected URL becomes a project link. Never copy the candidate, note, duplicate status or original paste into project records.

Discard project-bound raw drafts on revocation. A separately saved personal reference contains only deliberately saved private data. Remove the association to an inaccessible task. For Stash batches freeze the selected IDs and versions, confirm outcomes individually, and resume only unfinished candidates. Undo a dismissal only while its version is current. Leave later edits intact. See the [Stash exchange proposal](research/06-stash-review.md).

## Scheduling and conflicts

- Deduplicate completion by occurrence as well as operation ID. Two different offline completions of the same occurrence advance a series once. Moving one occurrence preserves the rule. Keep the original month-end day through shorter months. A scheduled weekly repeat and a week-after-completion repeat can have different next dates.
- Merge unrelated fields. Treat time, zone and the relevant series revision as related. Preserve both competing values, check access again at resolution and detect a third edit. A deletion leaves a recoverable edit only while authorized. For concurrent completion and rescheduling, hold the disputed occurrence and its future alert until an authorized person chooses.
- Identify delivery by recipient, device, rule, occurrence or reminder instance, and schedule revision. Recheck eligibility, completion, access and current revision before dispatch. Suppress duplicates on retry and on the receiving device. A push already in transit may arrive stale. Recheck access on open.
- Run the [Galaxy alert test](RELEASE.md#galaxy-alert-test) against actual display times. Exercise outage recovery separately. Google work stays conditional. Built-in time blocking depends only on task schedules.

## Failure checks before relying on the design

| Synthetic interruption | Pass condition |
| --- | --- |
| Close the browser just after local save, update the app, then drop the server acknowledgement | One task survives, one server effect, one visible result on a second client. Clearing all site data can still destroy device-only work. |
| Remove and reinvite a guest between sync pages | No old draft replay, no old attachments and no access through earlier links. Personal work survives. |
| Undo a private extraction while offline, then sync a shared edit | No URL leak in any version. Only an explicit publication changes the audience. |
| Crash after the first confirmed save in a multi-tool source | Preserve remaining candidates, notes and dismissal history. A source flag cannot close the batch. |
| Lose the home disk after a failed backup transfer | Restore a verified off-host snapshot and matching attachments in isolation. Measure the age of the restored data against the one-hour loss limit. Keep delivery and external access disabled until later removals are independently reconciled or reapproved. Invalidate old sessions, rotate the sync generation and reconcile pending operations before replay. |

## Approval points

Keep the original paste only on the originating device through the Undo window, including after saving a split. Keep unsent drafts durable until saved or explicitly discarded, subject to revocation. This limits retention of sensitive URLs. Cross-device Undo would require separate private history. For a completion racing a reschedule, keep both choices and pause disputed alerts until resolution. For time-zone transitions show a correction that preserves minutes across a skipped hour and choose the first occurrence of a repeated time with the offset visible. For recovery, use verified off-host snapshots every 30 minutes and monitor actual restore age. The destination remains open before installation.

The owner approved the model and all four defaults. D05 is approved. Follow the [website tracker](TRACKER.md). The [SQLite plan](research/10-server-storage.md) covers host checks and the [sync comparison](research/05-sync-review.md) explains the failure cases behind the protocol.
