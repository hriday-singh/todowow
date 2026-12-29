# TodoWow handover, 30 December 2026

## Start here

Check git status and recent commits. The next decision is which website slice to tackle. I recommend W02 because team access, guest isolation and reporting are required for the first website release. W04 covers daily capacity, Ideas, overdue review, aliases and repository binding. Confirm priority and unsettled behavior with the owner before building. Neither slice started in this session.

Read [project instructions](../../AGENTS.md), [tracker](../TRACKER.md), [archive](../ARCHIVE.md), [decisions](../DECISIONS.md), [release checks](../RELEASE.md), [architecture](../ARCHITECTURE.md), [local setup](../WEBSITE.md) and the [API contract](../openapi.yaml). Check the global decision notes before proposing defaults. Leave the untracked `apps/web/AGENTS.md` alone. Do not push, deploy, apply live migrations or use personal data. Use synthetic examples. The three Gemini agents were authorized for W01 only.

## Completed locally

- W01i, `ae360c9`. Aligned desktop dialog footers, the phone timer icon and subtask controls. Removed a duplicate dismissal, separated focus controls from navigation, standardized short deadline labels, and let Table details and the Columns picker fit their content on phones.
- W01j, `9aaa2b3`. Added paste and file selection to tasks and projects in [Workspace](../../apps/web/src/components/Workspace.tsx) through the [attachment panel](../../apps/web/src/components/ds/AttachmentPanel.tsx). PNG, JPEG, WebP and HEIC originals stay on the home server. Previews use local conversion to JPEG without photo metadata. Sharing warns that originals may contain location details. Current access is required, and only the uploader or current project owner can remove an image.
- The [offline queue](../../apps/web/src/lib/attachments.ts) and [sync hook](../../apps/web/src/hooks/use-attachments.ts) wait for new projects and tasks, check current grants, purge revoked drafts and retry with stable IDs. Failed files remain available for retry or removal. Only unsent files persist in the browser queue.
- [Task moves](../../apps/web/src/server/workspace.ts) check the [audience and image set](../../apps/web/src/server/attachments.ts) again inside the move transaction. All cross-project moves need a connection and synced projects because another device may have added images. Pending images on the task or descendants must finish or be removed. If any saved images exist, the person moving the task must confirm who can download them.

## Better Design results

Checked comprehension for each distinct set of visible words, reusing identical copy across widths. Inspected spacing at 390, 1440 and 1728 CSS pixels for every row below. The first ten rows cover W01i. The last eight cover W01j. The counts show the last completed spacing check for each surface across all three widths. Repeated workspace controls can appear in several rows.

| Surface | Critical | Serious | Moderate |
| --- | ---: | ---: | ---: |
| List | 0 | 0 | 7 |
| Board | 0 | 0 | 10 |
| Calendar | 0 | 0 | 9 |
| Time-block dialog | 0 | 0 | 14 |
| Task details | 0 | 0 | 14 |
| Table | 0 | 0 | 9 |
| Columns picker | 0 | 0 | 11 |
| Table row detail, including the phone sheet | 0 | 0 | 13 |
| FocusTimerStrip | 0 | 0 | 9 |
| Private focus history | 0 | 0 | 11 |
| Empty task images | 0 | 0 | 14 |
| Invalid image | 0 | 0 | 14 |
| Task with an image | 0 | 0 | 15 |
| HEIC preview | 0 | 0 | 15 |
| Move and audience confirmation | 0 | 0 | 18 |
| Shared project images | 0 | 0 | 9 |
| Share original | 0 | 0 | 10 |
| Remove image | 0 | 0 | 11 |

No blocking copy findings remain. Task details and Time-block were rechecked as editing forms. The attachment recheck followed fixes to the icon alignment, hidden picker bounds and competing primary buttons. Remaining suggestions include control spacing, corner radii, the Columns Done label and the HEIC acronym. Existing static design warnings about motion and controls were outside this rendered audit.

## Verification

- `pnpm test` passed 215 tests in 26 files, including access changes during conversion and download, subtree moves, stale confirmation, interrupted uploads, mixed retry outcomes and re-invitation.
- `pnpm -r typecheck`, `pnpm lint`, `pnpm build` and all 24 [production Chrome checks](../../apps/web/scripts/test-website.mjs) via `pnpm --filter @todowow/web test:website` passed. Vitest still reports a Vite configuration warning and jsdom scrollTo notices.
- Additional disposable checks accepted exactly 25,000,000 bytes and returned HTTP 413 for 25,000,001. A synthetic HEIC in a new offline project uploaded once after reconnect. Checked all local OpenAPI references and six attachment paths.

## Before using real data

The owner applies [migration 009](../../apps/web/migrations/009-attachments.sql) after 008 and a backup. It adds SQLite metadata, removal records, indexes and triggers that keep images with moved tasks. Keep the database and private image directory together when backing up and restoring. Reconcile unreferenced files after a crash. See [storage settings](../WEBSITE.md#task-and-project-images).

Parallel synthetic enrollment hit a SQLite lock once. Running enrollment serially worked. Reproduce under host contention in H01. Physical Galaxy testing, backup and restore rehearsal, live migration, installation and release coverage scoring remain open. No OCR or Stash screenshot intake.
