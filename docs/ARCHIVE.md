# Checked tasks

- [x] W01e · P0 [AUTO] 29 Dec 2026 · af27be9 · Unified [workspace schema](../apps/web/migrations/005-workspace.sql), `ProjectTree` sidebar and phone navigation sheet, nested personal projects, sections, personal and explicit shared domain labels, full [TaskDetailPanel](../apps/web/src/components/ds/TaskDetailPanel.tsx), [ProjectDialog](../apps/web/src/components/ds/ProjectDialog.tsx), per-field conflict merges, and deletion recovery without auto-restore verified locally. All 95 tests across 18 test files (6 in `@todowow/shared`, 89 in `@todowow/web`), lint, typecheck, production build, and all 10 Playwright checks passed with zero page errors. Better Design `check-comprehension` passed on the workspace view, task detail editor form, and label dialog, and `inspect-spacing` reported zero critical or serious findings across nine captures at 390, 1440, and 1728 px. Fixed `QuickAddBar` to show `"Private project"` on personal projects instead of `"Private Inbox"`. No hardware test, live migration, or release parity claim.

- [x] W01d · P0 [AUTO] 29 Dec 2026 · 7ce4415 · [Restricted shared projects](WEBSITE.md#restricted-projects) verified with host-provisioned grants (`004-projects.sql`), authenticated REST routes, inline [SharedTaskEditor](../apps/web/src/components/ds/SharedTaskEditor.tsx), versioned conflict resolution, and offline revocation purging in a production build with three synthetic Chrome contexts and a temporary SQLite file. Covered outsider denial, link boundary, rapid sequential typing without false draft alerts, lost-acknowledgement retry, third-edit conflict resolution, offline revocation followed by re-entry with a fresh grant, mid-pagination revocation, stale receipt denial, project purge, unrelated draft and private link preservation, and completion sync. All 70 tests across 13 test files (6 in `@todowow/shared`, 64 in `@todowow/web`), lint, typecheck, production build, and all 7 Playwright checks passed. Better Design `check-comprehension` passed on all three screens and `inspect-spacing` reported zero critical or serious findings across nine captures at 390, 1440, and 1728 px. Kept approved compact spacing despite moderate gap suggestions. No hardware test, live migration, or release parity claim.

- [x] W01c · P0 [AUTO] 29 Dec 2026 · 1e58892 · [Website Inbox](WEBSITE.md) verified in a production build with two Chrome contexts, 320, 390 and 1440 px widths, light and dark themes, synthetic data and a temporary SQLite file. Covered invitation, sign-in, invalid and empty states, offline save, restored draft, split Undo, private link, mobile completion, cross-tab sign-out, expiry and account switch. A separate check confirmed that a pending split resumes after reload. All 56 tests, lint, typecheck and build passed. Better Design spacing at 390, 1440 and 1728 px had no serious or critical findings after the wrapped icon fix. Kept compact spacing despite moderate gap suggestions. No hardware or release parity claim.

- [x] W01b · P0 [AUTO] 29 Dec 2026 · 106e881 · [Authenticated REST](openapi.yaml) with owner-issued invitations, Better Auth email and password, sign-out, expiry, session isolation and idempotent Inbox retry checked on disposable databases. Real migrations and hosting remain with the owner.

- [x] W01a · P0 [AUTO] 29 Dec 2026 · 3ebfb32 · [Private Inbox storage](ARCHITECTURE.md#w01a-implementation-boundary) verified with two isolated Chrome contexts and disposable SQLite. Covered offline reopen, rollback, lost acknowledgement, server restart, isolation and completion. All 18 tests, typecheck, lint and build passed. No HTTP transport or hardware test.

- [x] D05 · P0 [TALK] 29 Dec 2026 · b876c11, b34780b, fafed04 · Six-component light and dark showcase checked at 320, 390 and 1280 px and [approved by the owner](DECISIONS.md). Includes task and project branch guides. Real phone testing remains in R02.

- [x] D04 · P0 [TALK] 29 Dec 2026 · ee8c714 · ReUI with Base UI, warm vermilion light and dark branding, Inter and JetBrains Mono, minimal checkmark wordmark, reactive Lucide icons, custom SVG empty states and the six starter components [recorded](DECISIONS.md).
- [x] D04b · P0 [TALK] 29 Dec 2026 · 11d25e7 · Focus timer and stopwatch with private per-task history, 4-level subtasks plus project tree and phone layout adaptations [recorded](DECISIONS.md).
- [x] D04a · P0 [AUTO] 29 Dec 2026 · 4ffdd02 · [Design system shortlist](design/systems.md) with live demos and 14 public example captures. Phone widths were simulated. No installation or device trial.
- [x] D03 · P0 [TALK] 29 Dec 2026 · 23b8e7b · [Todoist selected](DECISIONS.md) as the sole visual reference. Other products can inform individual features.

- [x] D03a · P0 [AUTO] 29 Dec 2026 · 2c6c757 · [Local comparison](design/direction.html) with 23 public images across ten products. Verified image files, view changes and widths from 320 to 1728 px. Owner choice remains open.
- [x] D02 · P0 [TALK] 29 Dec 2026 · 622ba77 · [Architecture and four defaults](ARCHITECTURE.md#approval-points) approved. Backup destination still needed before installation.

- [x] D02a · P0 [AUTO] 29 Dec 2026 · 2e780a2 · [Architecture draft](ARCHITECTURE.md) checked against the agreed access, capture, sync and reminder decisions. D02 approval and all implementation tests remain open.

- [x] D01 / D01e · P0 [TALK] 29 Dec 2026 · 8d11a5a · [Website milestones](RELEASE.md#website-milestones), private URLs, bulk Stash actions and the three-day alert test agreed. Device validation remains open.
- [x] R04 / R04a · P1 [YOU] and P0 [AUTO] 29 Dec 2026 · 9ab72c9 and 8d11a5a · Owner completed one private review. Verified the [local reference location](../AGENTS.md), file integrity and Git exclusion. Only approved decisions and synthetic tests enter planning.

- [x] D01d · P0 [TALK] 29 Dec 2026 · d03d762 · Confirmed [screenshot and direct capture scope](DECISIONS.md). Checked release criteria against CAP-05, CAP-07, CAP-08, TSK-10 and ORG-04. OCR, Stash screenshot intake and inbound email are deferred.

- [x] D01c · P0 [AUTO] 29 Dec 2026 · 113afff · [Website priorities](RELEASE.md) and defaults. Checked the five additions, 28 original gap IDs and updated coverage scenario.
- [x] S00 · P1 [AUTO] 29 Dec 2026 · 74f912e · [Stash maintenance handoff](antigravity/STASH-MAINTENANCE.md). Verified scope, safety boundaries and synthetic regression cases. Stash work itself remains separate.

- [x] P05 · P0 [AUTO] 29 Dec 2026 · 496804b · [Planning review](research/12-planning-review.md). Verified all 114 row IDs, 249 outcomes and six cumulative coverage scenarios. No private account access.

- [x] P04 · P0 [AUTO] 29 Dec 2026 · e32f819 · [Research handover](handovers/2026-12-29-research.md) and private walkthrough prompt. Verified 28 links, eight commit references and eight reports.
- [x] D01b · P0 [AUTO] 29 Dec 2026 · 64f1eb1 · Recorded updated choices and verified all 114 original IDs, 249 outcomes and both thresholds.
- [x] R06 · P0 [RESEARCH] 29 Dec 2026 · 9d9caae and 230147d · Checked SQLite and Google Calendar documentation. Host and phone tests remain open.
- [x] D01a · P0 [AUTO] 29 Dec 2026 · 08962a0 · Saved seven decisions. Checked 103 of 114 threshold, 28 original gaps and 20 web team checks.
- [x] R05 · P0 [RESEARCH] 29 Dec 2026 · 1a0a434 and 08962a0 · Verified team roles, insights and Outlook documentation. Live permissions and sync remain untested.
- [x] R01 · P0 [RESEARCH] 29 Dec 2026 · 95b78aa and 34d3b25 · Reconciled 114 active and six retired Antigravity rows against 108 original checks. Owner scope and account-specific observations remain open.
- [x] R03 · P0 [RESEARCH] 29 Dec 2026 · 55ca5bd and 0d33092 · Compared capture, Stash, MCP, design references and Windows approaches. Hardware and real client checks remain pending.
- [x] R02b · P0 [RESEARCH] 29 Dec 2026 · 49d5456, adb0720, cdce7a6 and 55ca5bd · Compared scheduling, sync and phone research. R02 tracks actual device validation.

- [x] P01 · P0 [AUTO] Recorded owner decisions in 14b6dd7. Initial source checks are in the [handover](handovers/2026-12-25-planning.md). Independent research continues in R01–R03.
- [x] P02 · P0 [AUTO] Prepared eight public research briefs and one private walkthrough in 8681120. Verified separate output paths.
- [x] P03 · P0 [AUTO] Updated all eight briefs for confirmed requirements and added the separate Stash agent prompt in 14b6dd7. Checked the briefs against owner decisions.
- [x] R01a · P0 [AUTO] 29 Dec 2026 · be6146d · 108 distinct inventory rows with primary references and proposed checks. No application coverage claimed.
- [x] R02a · P0 [AUTO] 29 Dec 2026 · d8ca2dc · 34 date fixtures plus phone, sync and recovery test plans. Checked selected weekdays and the New York DST gap and fold. Hardware checks still pending.
- [x] R03a · P0 [AUTO] 29 Dec 2026 · a36cae8 and 6a7a248 · 18 capture cases, MCP setup routes, ten workflow references and Windows benchmark proposal. No installs or benchmarks performed.
