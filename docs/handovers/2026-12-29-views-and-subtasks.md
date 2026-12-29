# Website handover: 29 December 2026, List, Board, Calendar, remembered layouts and subtasks

## Goal and next step

Start **W01h**: wire live **Table** view (exposing the `Table` tab inside [WorkspaceViewBar.tsx](../../apps/web/src/components/ds/WorkspaceViewBar.tsx) and updating `LiveLayoutView`, keeping title pinned, selectable columns, and full details in a phone bottom sheet over the same task records) plus **Focus Timer and Stopwatch** with **private per-task session history** (reusing [FocusTimerStrip.tsx](../../apps/web/src/components/ds/FocusTimerStrip.tsx), persisting active start/pause timestamps in IndexedDB so reloads and offline gaps do not drift, syncing completed session records strictly private to the owner, and clearing revoked shared task references on revocation without leaking revoked metadata). Keep all approved W01a through W01g flows and tests passing.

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
- [packages/shared/src/views.ts](../../packages/shared/src/views.ts)
- [apps/web/src/components/Workspace.tsx](../../apps/web/src/components/Workspace.tsx)
- [apps/web/src/components/ds/WorkspaceViewBar.tsx](../../apps/web/src/components/ds/WorkspaceViewBar.tsx)
- [apps/web/src/components/ds/FocusTimerStrip.tsx](../../apps/web/src/components/ds/FocusTimerStrip.tsx)
- [apps/web/src/components/ds/BoardView.tsx](../../apps/web/src/components/ds/BoardView.tsx)
- [apps/web/src/components/ds/CalendarView.tsx](../../apps/web/src/components/ds/CalendarView.tsx)
- [apps/web/src/components/ds/TaskTree.tsx](../../apps/web/src/components/ds/TaskTree.tsx)
- [apps/web/src/components/ds/TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx)
- [apps/web/src/server/workspace.ts](../../apps/web/src/server/workspace.ts)
- [apps/web/src/lib/workspace.ts](../../apps/web/src/lib/workspace.ts)
- [apps/web/src/hooks/use-workspace.ts](../../apps/web/src/hooks/use-workspace.ts)

Check `git status --short` and recent commits before making changes.

## Completed work and commits

Recent slices:
- `471bc0b` (`feat: add live List, Board, Calendar, remembered layouts and four-level subtasks`): added [007-views-and-subtasks.sql](../../apps/web/migrations/007-views-and-subtasks.sql) (`parent_version`, self-parent and cross-project SQLite triggers, and strict `user_view_preferences`), shared [views.ts](../../packages/shared/src/views.ts) and tests, server hierarchy enforcement (four-level cap, cycle rejection, section inheritance, per-field `parentId` conflicts, atomic BFS subtree moves checking descendant link rules, subtree soft deletes cancelling reminders), `POST /api/workspace/preferences` and `view.setPreference` with membership checks and revocation purging, client store/hook wiring, [WorkspaceViewBar.tsx](../../apps/web/src/components/ds/WorkspaceViewBar.tsx), [BoardView.tsx](../../apps/web/src/components/ds/BoardView.tsx), [CalendarView.tsx](../../apps/web/src/components/ds/CalendarView.tsx), subtask UI in [TaskTree.tsx](../../apps/web/src/components/ds/TaskTree.tsx) and [TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx), live integration in [Workspace.tsx](../../apps/web/src/components/Workspace.tsx), Playwright coverage in [test-website.mjs](../../apps/web/scripts/test-website.mjs), and updated OpenAPI and docs.
- `c5574d1`, `7635ea4`, `7288f8b`: W01f scheduling, recurrence, reminders, Today (new default landing view), and Upcoming views (`006-scheduling.sql`).
- `9133ca0`, `af27be9`: W01e unified workspace schema (`005-workspace.sql`), `ProjectTree`, nested personal projects, sections, personal and explicit shared domain labels, `TaskDetailPanel`, `ProjectDialog`, per-field conflict merges, and deletion recovery without auto-restore.

Prior baseline commits: `3ebfb32` (W01a), `106e881` (W01b), `1e58892` (W01c), `7feb722` (Inbox handover), `7ce4415` (W01d), `c8691c6` (shared projects handover).

## Verification results

- `pnpm -r test`: 163/163 passed across 21 test files (32 in `@todowow/shared`, 131 in `@todowow/web`).
- `pnpm lint`: exit 0 with zero errors and zero warnings.
- `pnpm -r typecheck`: exit 0 across workspace packages.
- `pnpm build`: clean Next.js 16.5.3 production build.
- `pnpm --filter @todowow/web test:website`: 19/19 Playwright checks passed in Chrome against a loopback production server and disposable SQLite database with zero page errors (all 15 W01a through W01f checks plus 4-level subtasks/invariants/phone focused branch, live Board grouping/label privacy/phone swipe/preserved group, Calendar Day/Week/Month/mobile Day default/time-blocking preserving deadlines, and remembered layout and grouping per view across reload).
- Better Design `check-comprehension`: passed with zero critical, serious, or minor findings left on Board view, Calendar view, Time-block form, and Task details editor form.
- Better Design `inspect-spacing`: **incomplete** because the remote `better-design` HTTP/2 MCP connection closed (`http2: client connection lost`) after uploading 9 geometry captures (`sc_87db0958ba9f42b4b20a561ac5ae6fe8`, `sc_312ab608ca634c7f8361bd0232c85794`, `sc_1b76853d498b4ddfa3dd552f2522ee81`, `sc_13b4be2bee4d47568bc8b84425867be2`, `sc_55937ffc494447e6b8e6dac6b6d8d631`, `sc_957086189b3b4096b6bbf6acc7e34b99`, `sc_e468c08f36e8465b8434f256a2197221`, `sc_df99c162bff94b4d81425d872518e6d8`). Fresh 390 and 1440 px PNG screenshots were visually inspected directly; spacing geometry is not claimed as reviewed until a fresh `inspect-spacing` run completes in W01h.
- Prose check: zero contractions and zero em or en dashes across all 27 W01g files.

## What is not done or not checked

- **W01h**: live **Table** view with pinned title, selectable columns, and phone detail bottom sheet, plus **Focus Timer and Stopwatch** with persistent offline-safe timestamps and private per-task session history (unlink revoked shared task references on revocation).
- **Spacing geometry check**: re-run Better Design `inspect-spacing` across 390, 1440, and 1728 px once the remote `better-design` MCP connection is healthy (covering List, Board, Calendar, Table, Focus Timer, Task details, and Time-block dialog).
- **Minor visual polish noticed in screenshots** (optional in W01h):
  - Deadline pills inside [CalendarView.tsx](../../apps/web/src/components/ds/CalendarView.tsx) show ISO dates (`Deadline 2027-01-04`), while List and Board format short dates (`Deadline Jan 4, 2027`). Keeping `2027-01-04` inside the Time-block preservation notice is fine if Playwright asserts on ISO dates.
  - On 3-column desktop [BoardView.tsx](../../apps/web/src/components/ds/BoardView.tsx), the subtask count toggle button, `Focus branch`, `Level 1 of 4`, and `Edit` wrap neatly without clipping but sit slightly dense inside a ~280 px card.
- `docs/openapi.yaml` has not been validated with an external YAML parser package because none is installed in the workspace.
- Incremental change feed (sync currently refreshes 50-row snapshots), cross-device conflict history, and in-app project sharing or member administration screens remain future work.
- SQLite `BEFORE INSERT` triggers fire in reverse creation order on direct SQL self-parent inserts (`prevent_cross_project_parent_insert` fires before `prevent_task_self_parent_insert`); `BEFORE UPDATE` fires `Task cannot be its own parent`.
- Physical Galaxy S23 FE alert tests, backup destination, live database migrations, hosting setup, deployment, push, and release parity score remain open.

## Pitfalls and standing rules

- **Subagents**: do not use `agy-hriday` or native `invoke_subagent`. Delegate only via `delegate_task` using `agy-bonka`, `agy-brawl`, and `agy-robux` (`gemini-helium`, `thought_level: "high"`), with disjoint owned file lists.
- **Windows PowerShell 5.1**: do not use `&&` or `||` (use `;` and check `$LASTEXITCODE`). Use `Select-String` instead of `rg`. Pipe inline Node scripts through `@' ... '@ | node -`.
- **Parallel Vitest on Windows**: `TaskDetailPanel` jsdom tests may time out if run with heavy concurrent workers; `--maxWorkers=1` avoids startup stalls.
- **Calendar range buttons**: accessible names are lowercase `"day"`, `"week"`, and `"month"` (CSS `capitalize`).
- **NumberFlow in Playwright**: read active non-inert digits from Shadow DOM when asserting animated counters (for example Board `"1 of 2"`).
- **Playwright alerts**: filter out whitespace-only Next.js `<next-route-announcer><div role="alert">` strings, and wait for dialog detach or optimistic UI before calling `synced()`.
- **Database table contract**: `user_view_preferences` already accepts `'table'` in its `layout` CHECK constraint, and `packages/shared/src/types.ts` already includes `"table"` in `LayoutView`.
- **Copy rules**: zero contractions, zero em dashes, zero en dashes in UI copy, docs, and handovers.
- **Pre-existing untracked file**: `apps/web/AGENTS.md` is generated by Next.js. Leave it untouched and unstaged.
- **Phase handovers**: after completing and committing each phase, always write a handover document in `docs/handovers/` and provide a short pasteable prompt for the next phase.
- **Safety limits**: never push, deploy, or apply migrations to real databases without explicit owner approval. Never add `Co-Authored-By` or AI attribution to commits. Never copy local R04 Playwright references into the repository.

## Open questions for owner

None blocking W01h. All W01h Table and Focus Timer/Stopwatch decisions are already recorded in [DECISIONS.md](../DECISIONS.md).
