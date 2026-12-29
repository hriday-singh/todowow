# Website handover: 29 December 2026, Table view and private Focus timer

## Goal and next step

W01h is complete and committed locally. All four live layouts (List, Board, Calendar, and Table) plus the optional Focus Timer and Stopwatch with owner-private per-task session history now run over the same `WorkspaceTask` records and SQLite schema through migration `008-table-and-focus.sql`.

Next steps:
1. Run the pending **Better Design** `check-comprehension` and `inspect-spacing` audit across 390, 1440, and 1728 px once the `better-design` MCP connection is available (covering W01g List, Board, Calendar, Time-block dialog, and Task details, plus W01h Table view, Columns picker, phone Table detail sheet, FocusTimerStrip, and Private focus history).
2. Begin the next approved website slice from [TRACKER.md](../TRACKER.md) and [RELEASE.md](../RELEASE.md): confirm scope with the owner before implementing (for example `W01` screenshot attachments with 25 MB limit and permissions, `W02` team workspace discovery/guest/workload/reporting flows, or `W04` daily capacity, overdue review, project aliases, and repository binding).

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
- [008-table-and-focus.sql](../../apps/web/migrations/008-table-and-focus.sql)
- [packages/shared/src/focus.ts](../../packages/shared/src/focus.ts)
- [packages/shared/src/workspace.ts](../../packages/shared/src/workspace.ts)
- [packages/shared/src/views.ts](../../packages/shared/src/views.ts)
- [apps/web/src/components/Workspace.tsx](../../apps/web/src/components/Workspace.tsx)
- [apps/web/src/components/ds/WorkspaceViewBar.tsx](../../apps/web/src/components/ds/WorkspaceViewBar.tsx)
- [apps/web/src/components/ds/TableView.tsx](../../apps/web/src/components/ds/TableView.tsx)
- [apps/web/src/components/ds/FocusTimerStrip.tsx](../../apps/web/src/components/ds/FocusTimerStrip.tsx)
- [apps/web/src/components/ds/BoardView.tsx](../../apps/web/src/components/ds/BoardView.tsx)
- [apps/web/src/components/ds/TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx)
- [apps/web/src/server/workspace.ts](../../apps/web/src/server/workspace.ts)
- [apps/web/src/server/workspace-http.ts](../../apps/web/src/server/workspace-http.ts)
- [apps/web/src/lib/workspace.ts](../../apps/web/src/lib/workspace.ts)
- [apps/web/src/hooks/use-workspace.ts](../../apps/web/src/hooks/use-workspace.ts)

Check `git status -sb` and recent commits before making changes.

## Completed work and commits

Recent slices:
- `84d8a7e` (`feat: add live Table view and persistent private Focus timer`): added [008-table-and-focus.sql](../../apps/web/migrations/008-table-and-focus.sql) (`user_view_preferences.table_columns_json`, strict owner-private `focus_sessions`, and `unlink_focus_sessions_on_grant_revoke` trigger), shared drift-free focus timestamp helpers in [focus.ts](../../packages/shared/src/focus.ts) and tests, Table column validators and `flattenTaskTreeForTable` in [workspace.ts](../../packages/shared/src/workspace.ts) and [views.ts](../../packages/shared/src/views.ts), `POST /api/workspace/focus-sessions`, `focus.recordSession`, `tableColumns` preference upsert preservation, and `task.move` session relink/unlink logic in [workspace.ts](../../apps/web/src/server/workspace.ts) and [workspace-http.ts](../../apps/web/src/server/workspace-http.ts), durable IndexedDB `activeFocusTimer`/`focusPending`/`focusSessions` persistence with revocation purging in [workspace.ts](../../apps/web/src/lib/workspace.ts) and [use-workspace.ts](../../apps/web/src/hooks/use-workspace.ts), live [TableView.tsx](../../apps/web/src/components/ds/TableView.tsx), controlled [FocusTimerStrip.tsx](../../apps/web/src/components/ds/FocusTimerStrip.tsx), fourth `Table` tab in [WorkspaceViewBar.tsx](../../apps/web/src/components/ds/WorkspaceViewBar.tsx), Focus triggers in [BoardView.tsx](../../apps/web/src/components/ds/BoardView.tsx) and [TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx), live integration and owner-private **Focus history** dialog in [Workspace.tsx](../../apps/web/src/components/Workspace.tsx), Playwright coverage in [test-website.mjs](../../apps/web/scripts/test-website.mjs), and updated OpenAPI and docs.
- `d2aea7b`, `4676202`, `471bc0b`: W01g live List, Board, Calendar, remembered layouts, and four-level subtasks (`007-views-and-subtasks.sql`).
- `c5574d1`, `7635ea4`, `7288f8b`: W01f scheduling, recurrence, reminders, Today (default landing view), and Upcoming views (`006-scheduling.sql`).
- `9133ca0`, `af27be9`: W01e unified workspace schema (`005-workspace.sql`), `ProjectTree`, nested personal projects, sections, personal and explicit shared domain labels, `TaskDetailPanel`, `ProjectDialog`, per-field conflict merges, and deletion recovery without auto-restore.

Prior baseline commits: `3ebfb32` (W01a), `106e881` (W01b), `1e58892` (W01c), `7feb722` (Inbox handover), `7ce4415` (W01d), `c8691c6` (shared projects handover).

## Verification results

- `pnpm --filter @todowow/shared test`: 37/37 passed across 4 test files.
- `pnpm --filter @todowow/web exec vitest run --maxWorkers=1`: 143/143 passed across 19 test files (180/180 total across 23 workspace test files).
- `pnpm lint`: exit 0 with zero errors and zero warnings (after fixing two `react-hooks/purity` errors in `FocusTimerStrip.tsx` by passing `Date.now()` from click handlers).
- `pnpm -r typecheck`: exit 0 across workspace packages.
- `pnpm build`: clean Next.js 16.5.3 production build.
- `pnpm --filter @todowow/web test:website`: 22/22 Playwright checks passed in Chrome against a loopback production server and disposable SQLite database with zero page errors and zero visible alerts (all 19 W01a through W01g checks plus live Table pinned title/persisted columns/regrouping/cross-view edits/keyboard nav/phone bottom sheet, Focus timer and stopwatch persistence across reloads and offline gaps without drift, and collaborator privacy plus immediate revocation unlinking).
- Visual screenshot inspection (temporary captures outside Git): inspected 390, 1440, and 1728 px PNG captures directly (`scrollWidth === innerWidth` across every viewport). Caught and fixed sticky `Task` header bleed-through (`bg-muted/95` changed to solid `bg-muted` in `TableView.tsx`), then re-verified lint, typecheck, Table/Focus tests, build, `test:website`, and a fresh scrolled 390 px screenshot confirming zero bleed-through.
- Better Design `check-comprehension` and `inspect-spacing`: **not run** because the `better-design` MCP server was unavailable in this session. W01g and W01h Better Design reviews are not claimed as reviewed.
- Prose check: zero contractions and zero em or en dashes across all 27 W01h feature files and updated tracker, archive, and handover docs.

## What is not done or not checked

- **Better Design MCP audit**: run `check-comprehension` and `inspect-spacing` across 390, 1440, and 1728 px when `better-design` MCP is connected (covering W01g List, Board, Calendar, Time-block dialog, and Task details, plus W01h Table view, Columns picker, phone Table detail bottom sheet, FocusTimerStrip, and Private focus history).
- **Minor visual polish noticed in screenshots** (optional follow-up):
  - On the phone Table row detail bottom sheet (`390 px`), four full-width footer buttons (`Edit task`, `Start focus`, `Mark complete`, `Close`) leave the lower detail rows below the initial half-height detent until the user scrolls or drags the sheet up.
  - On the phone Table columns sheet (`390 px`), `Priority` peeks just above the footer buttons at the initial half-height detent (scrollable and expandable).
  - Deadline pills inside [CalendarView.tsx](../../apps/web/src/components/ds/CalendarView.tsx) still show ISO dates (`Deadline 2027-01-02`), while List, Board, and Table format short dates (`Deadline Jan 2, 2027`).
- **Remaining website scope**: screenshot attachments (25 MB limit, server validation, permissions), team workspace discovery, invitations, guest policies, workload/health insights, bulk assignment, incremental change feed (sync currently refreshes 50-row snapshots), cross-device conflict history, and the five additions (`W04`: daily capacity, private Ideas in use, overdue review, project aliases, and repository binding).
- `docs/openapi.yaml` has not been validated with an external YAML parser package because none is installed in the workspace.
- Physical Galaxy S23 FE alert tests, backup destination, live database migrations, hosting setup, deployment, push, and release parity score remain open.

## Pitfalls and standing rules

- **Subagents**: do not use `agy-hriday` or native `invoke_subagent`. Delegate only via `delegate_task` using `agy-bonka`, `agy-brawl`, and `agy-robux` (`gemini-helium`, `thought_level: "high"`), with disjoint owned file lists.
- **Windows PowerShell 5.1**: do not use `&&` or `||` (use `;` and check `$LASTEXITCODE`). Use `Select-String` instead of `rg`. Pipe inline Node scripts through `@' ... '@ | node -`.
- **Single-worker Vitest flag**: `apps/web/package.json` already sets `--maxWorkers=2` in its `test` script, so passing `-- --maxWorkers=1` fails Vitest CLI parsing. Use `pnpm --filter @todowow/web exec vitest run --maxWorkers=1` when forcing one worker on Windows.
- **NumberFlow and Playwright**: read active non-inert digits from Shadow DOM (`.digit__num:not([inert])`) for animated counters and clocks. When matching the Table columns button, use `locator("button", { hasText: "Columns (" })`.
- **ResponsiveDialog Close buttons**: dialogs with a footer `Close` button match two buttons named `"Close"` (the header X icon and the footer button). Target the footer button explicitly (for example `.last()`).
- **Pre-existing untracked file**: `apps/web/AGENTS.md` is generated by Next.js. Leave it untouched and unstaged.
- **Copy rules**: zero contractions, zero em dashes, zero en dashes in UI copy, docs, and handovers.
- **Safety limits**: never push, deploy, or apply migrations to real databases without explicit owner approval. Never add `Co-Authored-By` or AI attribution to commits. Never copy local R04 Playwright references into the repository.

## Open questions for owner

No blockers on the pending Better Design audit. Before starting the next implementation slice (`W01` screenshot attachments, `W02` team workspace, or `W04` additions), confirm which slice to prioritize first and settle any undecided product rules for that slice.
