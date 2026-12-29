# TodoWow handover, 30 December 2026 (W02a project sharing)

## Start here

Check git status and recent commits. W02a is complete and committed at `72e0774`. The next slice is the remaining W02 team workspace work: invitation links, team discovery and membership, guest isolation, and reporting. Confirm any undecided behavior for those four areas with the owner before building. W04 remains after W02, and the owner decision to show overdue work separately from today's planned total until rescheduled is already recorded in [decisions](../DECISIONS.md).

Read [project instructions](../../AGENTS.md), [tracker](../TRACKER.md), [archive](../ARCHIVE.md), [decisions](../DECISIONS.md), [release checks](../RELEASE.md), [architecture](../ARCHITECTURE.md), [local setup](../WEBSITE.md), and the [API contract](../openapi.yaml). Check the global decision notes before proposing defaults. Leave the untracked `apps/web/AGENTS.md` alone. Do not push, deploy, apply live migrations, or use personal data. Use synthetic examples only.

## Completed locally

- W02a, `72e0774`. Added [migration 010](../../apps/web/migrations/010-project-sharing.sql) with `project_grants.role` (`viewer` or `editor`, defaulting to `editor`), `project_invitations`, `project_private_links`, and triggers that block inviting the project owner or assigning the owner the `viewer` role.
- Server sharing and role checks live in [sharing.ts](../../apps/web/src/server/sharing.ts), [workspace.ts](../../apps/web/src/server/workspace.ts), [workspace-http.ts](../../apps/web/src/server/workspace-http.ts), [projects.ts](../../apps/web/src/server/projects.ts), [project-http.ts](../../apps/web/src/server/project-http.ts), and [attachments.ts](../../apps/web/src/server/attachments.ts). Added `POST /api/workspace/sharing` with strict input validation, SHA-256 confirmation checking, full review scans across project descriptions, section descriptions, and active task titles and descriptions, detached top-level personal sub-projects when converting a personal project to restricted, 50-item pagination, ISO timestamps, separate read (`600/min`) and mutation (`120/min`) rate-limit buckets, and `403 { error: "forbidden" }` versus `403 { error: "revoked" }` handling. Collaborators cannot see owner `parentId` or soft-deleted pre-sharing tasks.
- Client sync and API handling live in [sharing.ts](../../apps/web/src/lib/sharing.ts), [workspace.ts](../../apps/web/src/lib/workspace.ts), and [attachments.ts](../../apps/web/src/lib/attachments.ts), plus optional `role` and `readOnly` fields in [workspace.ts](../../packages/shared/src/workspace.ts) and [types.ts](../../packages/shared/src/types.ts). Viewer grants mark tasks read-only, exclude Viewer projects from move targets, preserve queued uploads on `403 forbidden`, and purge revoked local project state when access is removed or left.
- UI and showcase additions live in [ProjectSharingDialog.tsx](../../apps/web/src/components/ds/ProjectSharingDialog.tsx) (`ProjectSharingDialog` and `InvitationsDialog`), [EmptyState.tsx](../../apps/web/src/components/ds/EmptyState.tsx) (`invitations-empty` SVG artwork), [AttachmentPanel.tsx](../../apps/web/src/components/ds/AttachmentPanel.tsx) (`readOnly` mode keeping preview and original download only), [TaskTree.tsx](../../apps/web/src/components/ds/TaskTree.tsx), [BoardView.tsx](../../apps/web/src/components/ds/BoardView.tsx), [TableView.tsx](../../apps/web/src/components/ds/TableView.tsx), [CalendarView.tsx](../../apps/web/src/components/ds/CalendarView.tsx), [TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx), [ProjectDialog.tsx](../../apps/web/src/components/ds/ProjectDialog.tsx) (`allowLinks` for personal sections), [DesignSystemShowcase.tsx](../../apps/web/src/components/showcase/DesignSystemShowcase.tsx) (Viewer toggle in Section 10 and new Section 11), and [Workspace.tsx](../../apps/web/src/components/Workspace.tsx). Invitations poll on mount, every 30 seconds while visible and online, on focus/online/visibilitychange, and when the dialog opens.
- Contract and setup docs were updated in [openapi.yaml](../openapi.yaml), [ARCHITECTURE.md](../ARCHITECTURE.md), and [WEBSITE.md](../WEBSITE.md).

## Better Design results

Ran two rounds of `check-comprehension` across all four copy sets (`Share project owner review`, `Project access collaborator dialog`, `Project invitations dialog`, and `Viewer project and read-only details`). Round 2 passed all four with 0 critical and 0 serious findings after shortening the owner review and viewer banner copy and replacing technical wording.

Ran two rounds of `inspect-spacing` across 18 captures covering blocked review, URL review, people list, populated and empty invitations, Viewer workspace, Project access, leave confirmation, read-only Task details, and read-only Project images. Round 2 fixes aligned the `Launch Plan` heading and `Viewer` badge row to `items-baseline` in [Workspace.tsx](../../apps/web/src/components/Workspace.tsx), changed `OwnerSharingContent` spacing to `space-y-4`, and aligned icon-and-text rows in [ProjectSharingDialog.tsx](../../apps/web/src/components/ds/ProjectSharingDialog.tsx) and [TaskDetailPanel.tsx](../../apps/web/src/components/ds/TaskDetailPanel.tsx) to `items-start` with matching line heights and centered icon margins.

Before Better Design's review: 2 blocking faults (2 copy). After: 0.
Before Better Design's review: 11 blocking faults (11 spacing). After: 0.

| Batch | Widths checked | Critical | Serious | Moderate |
| --- | --- | ---: | ---: | ---: |
| Share project blocked and URL review | 390, 1440, 1728 px | 0 | 0 | 27 |
| Share project people list and Project invitations | 390, 1440, 1728 px | 0 | 0 | 29 |
| Viewer workspace, Project access, leave confirm, and read-only Task details | 390, 1440, 1728 px | 0 | 0 | 11 |
| Viewer read-only Project images | 390 px | 0 | 0 | 2 |

Viewer read-only Project images was measured at 390 px only; desktop widths for shared project images were covered by the W01j audit in [2026-12-30-audit-and-attachments.md](2026-12-30-audit-and-attachments.md). Moderate findings are optional polish items such as sidebar spacing scale, corner radii, and button side room.

## Verification

- `pnpm -r typecheck`: passed with 0 errors.
- `pnpm lint`: passed with 0 errors and 0 warnings.
- `pnpm build`: passed cleanly (`next build` and TypeScript check).
- `pnpm test`: passed 225 tests across 28 files (`packages/shared`: 4 files, 37 tests; `apps/web`: 24 files, 188 tests), including [sharing.test.ts](../../apps/web/src/server/sharing.test.ts) and [sharing-dialogs.test.tsx](../../apps/web/src/components/ds/__tests__/sharing-dialogs.test.tsx). Vitest still logs the pre-existing Vite config warning, jsdom `scrollTo` notices, and React `act(...)` warnings in `attachment-panel.test.tsx` and `attachments.test.ts`.
- `pnpm --filter @todowow/web test:website`: passed all 25 production Chrome checks in [test-website.mjs](../../apps/web/scripts/test-website.mjs), including `PASS personal project sharing, URL review, Viewer/Editor roles, downloads, leave and offline revocation purge`.
- OpenAPI reference check: 89 refs checked, 0 missing.

## Before using real data

Apply [migration 009](../../apps/web/migrations/009-attachments.sql) and [migration 010](../../apps/web/migrations/010-project-sharing.sql) in order after `008-table-and-focus.sql` and a backup. Migration 010 adds `project_grants.role`, `project_invitations`, `project_private_links`, the `invitations_by_recipient` index, and three triggers protecting owner membership and role. Back up the SQLite database and private image directory together.

Physical Galaxy testing, backup destination setup and restore rehearsal, live migration execution, and the remaining W02 and W04 slices remain open. No OCR or Stash screenshot intake exists in this build.
