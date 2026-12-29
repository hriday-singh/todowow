# Website handover: 29 December 2026, scheduling, Today and Upcoming

## Goal and next step

Start **W01g**: wire live **List**, **Board** (group by section, domain label, or priority without moving tasks, with one-group-at-a-time phone swipe and direct jump), built-in **Calendar** (Day, Week, Month, and time-blocking over the same task records), **remembered layout per view**, and **four-level collapsible subtasks** (enforcing same-project parent and child relationships, rejecting cycles, and keeping focused branch navigation on phones). Keep all approved W01a through W01f flows and tests passing. Follow with **W01h** (Table view plus Focus Timer and Stopwatch with private per-task history).

## Files to read first

Docs and contracts:
- [AGENTS.md](../../AGENTS.md)
- [TRACKER.md](../TRACKER.md)
- [ARCHIVE.md](../ARCHIVE.md)
- [DECISIONS.md](../DECISIONS.md)
- [ARCHITECTURE.md](../ARCHITECTURE.md)
- [WEBSITE.md](../WEBSITE.md)
- [openapi.yaml](../openapi.yaml)
- [RELEASE.md](../RELEASE.md)

Key source files:
- [packages/shared/src/workspace.ts](../../packages/shared/src/workspace.ts)
- [packages/shared/src/schedule.ts](../../packages/shared/src/schedule.ts)
- [apps/web/src/components/Workspace.tsx](../../apps/web/src/components/Workspace.tsx)
- [apps/web/src/components/ds/ViewControls.tsx](../../apps/web/src/components/ds/ViewControls.tsx)
- [apps/web/src/components/ds/TaskTree.tsx](../../apps/web/src/components/ds/TaskTree.tsx)
- [apps/web/src/components/ds/TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx)
- [apps/web/src/server/workspace.ts](../../apps/web/src/server/workspace.ts)
- [apps/web/src/lib/workspace.ts](../../apps/web/src/lib/workspace.ts)
- [apps/web/src/hooks/use-workspace.ts](../../apps/web/src/hooks/use-workspace.ts)

Check `git status --short` and recent commits before making changes.

## Completed work and commits

Recent slices:
- `7288f8b` (`feat: add scheduling, recurrence, reminders, Today and Upcoming views`): added [006-scheduling.sql](../../apps/web/migrations/006-scheduling.sql), `Intl.DateTimeFormat` [schedule engine](../../packages/shared/src/schedule.ts) and tests, durable `task_reminder_instances`, `task_occurrence_completions` deduplication (C24), C03/C04 fixed deadline preservation, C17/C19 occurrence moves, C26 fixed versus relative reminders, C34 completion-versus-reschedule paused reminders, scheduling/DST/recurrence UI in [TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx), live **Today** (new default landing view) and **Upcoming** views in [Workspace.tsx](../../apps/web/src/components/Workspace.tsx), overdue bulk reschedule, daily capacity (visible open tasks only), unscheduled duration estimates (C05), and updated OpenAPI and docs.
- `7635ea4` (`docs: record W01f scheduling and Today/Upcoming checks`): updated [ARCHIVE.md](../ARCHIVE.md) and [TRACKER.md](../TRACKER.md).
- `af27be9` and `9133ca0`: W01e unified workspace schema (`005-workspace.sql`), `ProjectTree`, nested personal projects, sections, personal and explicit shared domain labels, `TaskDetailPanel`, `ProjectDialog`, per-field conflict merges, and deletion recovery without auto-restore.

Prior baseline commits: `3ebfb32` (W01a storage), `106e881` (W01b Better Auth and REST), `1e58892` (W01c Inbox UI), `7feb722` (Inbox handover), `7ce4415` (W01d restricted shared projects), `c8691c6` (shared projects handover).

## Verification results

- `pnpm -r test`: 129/129 passed across 19 test files (22 in `@todowow/shared`, 107 in `@todowow/web`).
- `pnpm lint`: exit 0 with zero errors and zero warnings.
- `pnpm -r typecheck`: exit 0 across workspace packages.
- `pnpm build`: clean Next.js 16.5.3 production build.
- `apps/web/scripts/test-website.mjs`: 15/15 Playwright checks passed in Chrome against a loopback production server and disposable SQLite database (all 10 W01a through W01e checks plus Today default/capacity/overdue reschedule/C03, C05 unscheduled estimates at 1440 and 390 px, C27 monthly anchor `2027-01-31` to `2027-02-28` to `2027-03-31`, C24 duplicate offline completions advancing once, and C34 completion racing reschedule pausing and restoring reminders).
- Better Design: `check-comprehension` passed on Today view, Upcoming view, and Task details editor form. `inspect-spacing` reported zero critical or serious findings across nine captures at 390, 1440, and 1728 px after aligning wrapped icon rows inside the Schedule section of [TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx) to the first line. Fresh 390 and 1440 px screenshots were reviewed.
- Prose check: zero contractions and zero em or en dashes across all 12 new or edited W01f files. One pre-existing en dash remains on line 46 of [ARCHIVE.md](../ARCHIVE.md) from an older commit and was left untouched.

## What is not done or not checked

- **W01g**: live List, Board, built-in Calendar, remembered layout per view, and four-level collapsible subtasks.
- **W01h**: live Table view plus Focus Timer and Stopwatch with private per-task session history.
- Incremental change feed (sync currently refreshes 50-row snapshots), cross-device conflict history, and in-app project sharing or member administration screens.
- `Button` uses `transition-all`, so shrinking from desktop to mobile width briefly animates button height down toward `44px`; pages loaded directly at 390 px have full 44 px targets.
- `docs/openapi.yaml` has been checked by regex path headers and schema keys only, because no YAML parser package is installed in the workspace.
- Fresh page loads still require a server session check (offline relaunch belongs to the PWA phase).
- Physical Galaxy S23 FE alert tests, backup destination, live database migrations, hosting setup, deployment, push, and release parity score remain open.

## Pitfalls and standing rules

- **Subagents**: do not use `agy-hriday` or native `invoke_subagent`. Delegate via `delegate_task` using `agy-bonka`, `agy-brawl`, and `agy-robux` (`gemini-helium`, `thought_level: "high"`), with disjoint owned file lists.
- **Windows PowerShell 5.1**: do not use `&&` or `||` (use `;` and check `$LASTEXITCODE`). `rg` is unavailable (use `Select-String`). Pipe inline Node scripts through `@' ... '@ | node -` so double quotes are preserved.
- **Playwright checks**:
  - Next.js mounts an empty `<next-route-announcer><div role="alert">`, so filter out whitespace-only alert strings.
  - Wait for dialog or row detach (or optimistic UI text) before calling `synced()`, because `"Saved to server"` may already be visible before an async IndexedDB write starts.
  - `en-US` `Intl.DateTimeFormat` short date renders `2027-01-05` as `"Jan 5, 2027"`.
  - Default landing view is **Today**. Navigate explicitly to **Inbox** after `reload()` for Inbox draft tests.
- **Component API**: `ResponsiveDialog` accepts `detent?: "auto" | "full" | "content"` (not `"expandable"`). `"auto"` enables expandable phone sheets.
- **Copy rules**: zero contractions, zero em dashes, zero en dashes in UI copy, docs, and handovers.
- **Pre-existing untracked file**: `apps/web/AGENTS.md` is generated by Next.js. Leave it untouched and unstaged.
- **Phase handovers**: after completing and committing each phase, always write a handover document in `docs/handovers/` and provide a short pasteable prompt for the next phase.
- **Safety limits**: never push, deploy, or apply migrations to real databases without explicit owner approval. Never add `Co-Authored-By` or AI attribution to commits. Never copy local R04 Playwright references into the repository.

## Open questions for owner

None blocking W01g. All W01g product and layout decisions are already recorded in [DECISIONS.md](../DECISIONS.md).
