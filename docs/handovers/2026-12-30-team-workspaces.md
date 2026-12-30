# TodoWow handover, 30 December 2026 (W02c team workspaces)

## Right now

Start with Git status and recent commits. W02c is complete in `648d5e2`. W02d is next. Keep the untracked `apps/web/AGENTS.md` untouched. Use synthetic data only. Do not push, deploy, apply live migrations or repeat the private account walkthrough.

Read the [project instructions](../../AGENTS.md), [team decisions](../DECISIONS.md#2026-12-30--team-workspaces), [tracker](../TRACKER.md), [archive](../ARCHIVE.md), [release checks](../RELEASE.md), [architecture](../ARCHITECTURE.md), [setup](../WEBSITE.md#team-workspaces) and [contract](../openapi.yaml). Check global decision notes before proposing any new defaults.

## What changed

- [Migration 012](../../apps/web/migrations/012-team-workspaces.sql) adds team IDs to projects, new-project defaults, team invitations and seven-day links. Its triggers block grants to outsiders and revoke team project access on departure. Shared personal projects retain a null team ID.
- [Service configuration](../../apps/web/src/server/service.ts) reads `TODOWOW_OWNER_ID` from the server environment. This must match an existing account ID to enable team creation and admin appointments. Registration order has no effect.
- [Team actions](../../apps/web/src/server/teams.ts) use the [workspace HTTP handler](../../apps/web/src/server/workspace-http.ts). Team joins always require confirmation. Visibility previews give no task or file access. Explicit joins create Editor grants. Whole-team invitations go to current members without existing grants or invitations. New-project defaults grant immediate access after audience review. Transfer to an existing Editor before departure. The former owner keeps Editor access until leaving or removal.
- [Sharing](../../apps/web/src/server/sharing.ts) limits team project invitations and links to members. [Teams](../../apps/web/src/components/ds/TeamsDialog.tsx) opens from [Workspace](../../apps/web/src/components/Workspace.tsx) or a team link after sign-in. The [browser client](../../apps/web/src/lib/teams.ts) reads paged lists. Section 11 of the [showcase](../../apps/web/src/components/showcase/DesignSystemShowcase.tsx) has a synthetic team.

## Next step

Start W02d with the grant guard in migration 012. Add an explicit admin approval path for a guest on one project. Preserve existing membership checks for discovery, links and team settings. A guest can see only granted projects and those collaborators. Test a confirmed guest ban against pending and active access, and test removal followed by a fresh invitation while offline. Check stale receipts, file reads, uploads, local drafts and queued edits after reconnect. Follow with W02e through W02g before W04.

## Checks and limits

- `pnpm test` passed 228 tests in 28 files, including [authenticated team checks](../../apps/web/src/server/sharing.test.ts). Typecheck, lint, production build and all 27 [Chrome checks](../../apps/web/scripts/test-website.mjs) passed. Existing Vite configuration and jsdom scroll warnings remain.
- An extra synthetic browser run at 320 and 1440 px checked admin appointment, automatic Viewer access and visibility, and attachment listing denied before joining and allowed afterward. A terminal encoding issue in the temporary text matcher was corrected for the rerun.
- Parsed 23 OpenAPI paths and resolved 104 references. Upgraded a populated in-memory database from 011 to 012. Original values in seven tables, foreign keys, integrity and personal grant isolation passed.
- Better Design flagged long access instructions and inconsistent form controls. After fixes, the copy checks and scoped spacing checks had zero critical or serious findings. The six team dialog views at 390, 1440 and 1728 px had 29 moderate spacing findings in total. The local 21st check flagged 11 existing styles outside the new dialog. Project preferences were uninitialized.
- Before existing data is used, back up the database and images. The owner applies migrations 009 through 012 in order after 008 and configures the owner ID. No live data, external MCP client, physical phone, backup restore or deployment was tested. No change to release parity counts.
