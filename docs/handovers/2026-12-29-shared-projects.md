# Website handover · 29 December 2026 · restricted shared projects

## Next step

Start W01 Milestone 1: design the next SQLite schema for shared labels, sections, scheduling fields, and unified tasks, then build List, Board, and built-in Calendar over the same task records (followed immediately by Table). Check [AGENTS.md](../../AGENTS.md), [tracker](../TRACKER.md), [decisions](../DECISIONS.md), [architecture](../ARCHITECTURE.md), [website setup](../WEBSITE.md), [release checks](../RELEASE.md), and [coverage register](../PARITY.md) before starting. Check git status and recent commits first.

## Completed in W01d

Commit `7ce4415` delivers restricted shared projects with explicit versioned grants:

- [Migration 004](../../apps/web/migrations/004-projects.sql) creates `projects`, `project_grants`, `project_tasks`, and `project_receipts` using strict SQLite tables without touching the personal Inbox. The owner applies migrations manually. No live migration ran.
- [Host provisioning CLI](../../apps/web/scripts/project.mjs) creates restricted projects with an explicit owner grant, grants existing invited users, prevents duplicate grant rotation until revoked, issues a fresh UUID v4 grant on re-entry, and protects the owner from removal.
- [Shared validation](../../packages/shared/src/projects.ts), [server transactions](../../apps/web/src/server/projects.ts), and [HTTP handler](../../apps/web/src/server/project-http.ts) enforce session, restore generation, and current grant inside every transaction across reads, writes, and retries. Conflicts preserve the current server title and return `{ receipt, outcome: "conflict" }`. Completion stays one-way and independent from title versions. Explicit revocation returns HTTP 403 with `{ error: "revoked" }`.
- [Browser store](../../apps/web/src/lib/projects.ts), [sync hook](../../apps/web/src/hooks/use-projects.ts), [project view](../../apps/web/src/components/ProjectList.tsx), and [SharedTaskEditor](../../apps/web/src/components/ds/SharedTaskEditor.tsx) keep per-grant IndexedDB records under each account and restore generation, serialize local draft writes, surface both titles on conflict, and purge only revoked grant data across tabs.
- [OpenAPI contract](../openapi.yaml) now documents all 9 endpoints, including the shared `Revoked` 403 response on `/api/projects/tasks` and `/api/projects/operations`.
- [DesignSystemShowcase](../../apps/web/src/components/showcase/DesignSystemShowcase.tsx) previews `SharedTaskEditor` and conflict resolution with synthetic data, and [TaskTree](../../apps/web/src/components/ds/TaskTree.tsx) exposes optional `onEdit` triggers.

Prior baseline commits: `3ebfb32` (W01a storage), `106e881` (W01b Better Auth and REST), `1e58892` (W01c Inbox UI), `7feb722` (Inbox handover).

## Verification results

- `pnpm -r test`: 64/64 tests passed in `@todowow/web` (12 files, including `projects.test.ts`, `project-http.test.ts`, `project-admin.test.ts`, and `shared-task-editor.test.tsx`) and 6/6 tests passed in `@todowow/shared` (70 total).
- `pnpm lint`: exit 0 with no warnings or errors.
- `pnpm typecheck`: exit 0 across workspace packages.
- `pnpm build`: clean Next.js 16.5.3 production build.
- `pnpm test:website`: all 7 Playwright checks passed in Chrome against a disposable loopback production server, covering outsider isolation, link blocking, rapid sequential typing without false draft alerts, lost-acknowledgement retry, third-edit conflict resolution, offline revocation, mid-pagination revocation, stale receipt denial, project purge, unrelated draft and private link preservation, and completion sync.
- Better Design review: `check-comprehension` passed on empty, list, and conflict views. `inspect-spacing` reported zero critical or serious findings across nine captures at 390, 1440, and 1728 px. Approved compact spacing was kept despite moderate gap suggestions. The `36.3px` and `36.6px` button heights measured on `list 390` and `conflict 390` occurred right after resizing from 1728 px due to the `transition-all` rule on `Button` animating `md:min-h-9` back to `min-h-11`; `empty 390` loaded directly at 390 px showed full 44 px targets.

## Open limitations and unverified items

- Project sync currently refreshes 50-row snapshots instead of an incremental change feed. Cross-device conflict history, reopening completed tasks, deleting tasks, shared labels, sections, scheduling fields, and in-app project administration remain future work.
- `Button` uses `transition-all`, so shrinking from desktop to mobile width briefly animates button height down toward `44px`. Consider tightening `Button` transition properties in a future design-system update.
- `docs/openapi.yaml` was verified by path header and `$ref` checks only, because no YAML parser package is installed globally or in the workspace root.
- A fresh page load still requires a server session check. Offline relaunch belongs to the PWA phase.
- No physical Galaxy S23 FE test, real user accounts, live database migrations, backup destination, hosting setup, deployment, push, or release parity score yet.
- `apps/web/AGENTS.md` remains an untouched untracked file generated by Next.js.

## Before continuing

Do not push, deploy, or apply migrations to real databases without explicit owner approval. Keep R04 Playwright references local outside the repository.
