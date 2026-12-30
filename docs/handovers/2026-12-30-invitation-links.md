# TodoWow handover, 30 December 2026 (W02b invitation links)

## Right now

Start with Git status and recent commits. The owner approved the [team defaults](../DECISIONS.md#2026-12-30--team-workspaces) and W02b through W02g sequence in `5072812`. W02b is complete in `b18eb17`. W02c is next. Keep the untracked `apps/web/AGENTS.md` untouched. Use synthetic data only. Do not push, deploy, apply live migrations or repeat the private account walkthrough.

Read the [project instructions](../../AGENTS.md), [tracker](../TRACKER.md), [archive](../ARCHIVE.md), [decisions](../DECISIONS.md), [release checks](../RELEASE.md), [architecture](../ARCHITECTURE.md), [setup](../WEBSITE.md) and [contract](../openapi.yaml). Check global decision notes before proposing any new defaults.

## What changed

- [Migration 011](../../apps/web/migrations/011-invitation-links.sql) stores a digest for one active reusable project link, exclusions after leaving or removal, automatic acceptance preferences, teams and membership. Existing grants and invitations stay intact.
- [Sharing service](../../apps/web/src/server/sharing.ts) and [HTTP handling](../../apps/web/src/server/workspace-http.ts) reuse the confirmed privacy review. Joining requires a current account, a fresh check and an explicit action. Replacing or revoking a link preserves prior grants. An expired, revoked or replaced link gives no access.
- [Browser API](../../apps/web/src/lib/sharing.ts), [workspace](../../apps/web/src/components/Workspace.tsx), [dialogs](../../apps/web/src/components/ds/ProjectSharingDialog.tsx) and [showcase section 11](../../apps/web/src/components/showcase/DesignSystemShowcase.tsx) cover owner controls, sign-in followed by preview, join, cancellation and the opt-in switch. Copy the link before closing. Reopening allows replacement or revocation.
- [Server tests](../../apps/web/src/server/sharing.test.ts) insert synthetic team members to verify opt-in across actual membership rows. Direct invites from other people and all links remain manual. The [Chrome journey](../../apps/web/scripts/test-website.mjs) covers phone and desktop against a disposable database.

## Next step

Start W02c with app-owner identification. Account sign-in and personal project ownership do not establish an installation owner. Use an explicit server-side owner identity and deny team creation or admin appointment when unset. Do not infer ownership from registration order. No private account details are needed for tests.

Reuse the teams and team_members tables. Implement team creation, admin and member management, manual team invitations by email or revocable link, and membership checks. Then connect team projects, previews, joining, whole-team invites, defaults, ownership transfer and last-admin protection. Keep team visibility separate from personal restricted projects. Verify the opt-in path through real team management. Keep guest access closed until W02d enforces approval and bans. Continue with W02e through W02g before W04.

## Checks and limits

- Typecheck, lint and the production build passed. The full test rerun passed 226 tests in 28 files, including a scheduling test that timed out on the first run. Vitest still reports the existing Vite configuration and jsdom scroll warnings.
- All 26 production Chrome checks passed. The final browser test intercepts clipboard writes to check the copied value without changing the system clipboard. The first run also exercised copying in headless Chrome.
- Parsed 22 OpenAPI paths and resolved all 98 references. Migrated an in-memory synthetic database from 010 to 011 and verified unchanged project, grant and pending invitation records, foreign keys and integrity.
- Better Design flagged competing link actions, a clipped URL and link alignment. A wrapped field, separate copy and replace states, and first-line icon alignment fixed these. The final copy and spacing checks on the three dialogs had zero critical or serious findings. Spacing at 390, 1440 and 1728 px had 12 moderate findings for the owner dialog, 4 for joining and 5 for preferences. Only the dialogs were measured. 21st project preferences were uninitialized. The local 21st check flagged existing styles in the three files.

On an existing database the owner still needs a backup and migrations 009, 010 and 011 in order after 008. No live database, hardware, host restore, external MCP client or deployment was tested. No change to release parity totals.
