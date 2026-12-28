# TodoWow release plan · 29 December 2026

[Owner decisions](DECISIONS.md) · [Tracker](TRACKER.md) · [Feature cross-reference](research/08-parity-review.md) · [Outlook research](research/09-outlook.md)

## How to measure 90%

Count every active product area, including other platforms. On the current list the threshold is **103 of 114**. The original proposal targeted or adapted 86, leaving at least 17 more to plan. No implementation has been scored. The website must include the full team workspace even if other features could raise the total faster.

Keep the six retired rows for migration context. Preserve all 28 original gaps below. The grouping is a planning proposal. It grants no credit or permission to expand platforms, buy services or send data elsewhere.

| Original gaps | What to do with them |
| --- | --- |
| COL-16 | Include project health and workload in web release one. Decide how to explain the result. |
| CAP-07, CAP-08, PLT-10, EXP-01, EXP-03, EXT-02 | Evaluate email capture, importers, automation, separate windows and browser capture against actual habits. Outlook Calendar alone covers neither email workflow. |
| PLT-05, PLT-06, EXP-04 | Assess assisted capture and filtering separately. Keep task data local unless the owner selects a provider. |
| ADM-01, ADM-02, ADM-03, EXP-02, EXP-05, EXT-01, CMP-01, INT-01 | Keep billing, discovery by company domain, plan changes, public projects, experiments, extensions, chat and integration breadth visible. Workspace browsing does not provide domain discovery. |
| REM-03, REM-04, NAT-04, NAT-05, NAT-07, NAT-08, NAT-09 | Require evidence on the named platform. Standard Web Push cannot stand in for an urgent alarm, geofencing, widgets or a watch client. |
| PLT-03, PLT-04, NAT-03 | Recording and in-app voice capture remain outside the build by owner choice. Keep these misses in the total. |

Only 11 misses fit. Leaving out the last two groups would use ten. Omitting billing and plan gating as well would cap the result at **102 of 114**, even with everything else passing. Those exclusions remain undecided except for recording and voice capture.

Before implementation, settle how to count bundles. I recommend keeping the original IDs and reporting the strict count. Also split mixed rows into independently testable outcomes across the entire inventory, including gaps. Freeze the list before using it for a score. For example, test Outlook and Google separately (REM-06), MCP and CLI separately (PLT-12), and session revocation separately from independent compliance evidence (ADM-04). Record the build, platform, test and result for each pass. Partial, untested and deferred work earns no full-row credit. Keep TodoWow-specific requirements such as Stash out of the numerator.

## First website release

Start with one local save, a second client reading it, and a completion synced back. Then prove a shared edit through the same path. These are internal checks. The first release also requires all the team workflows below. The [team roles guide](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz) distinguishes project visibility, default collaborators and guest policy. The [Insights guide](https://www.todoist.com/help/todoist/features/introduction-to-insights-mK9DieWyP) distinguishes health from assignments.

Use synthetic accounts for an admin, member, project guest and outsider. Give the member access to one restricted project and exclude them from a second. Repeat relevant checks through the API, offline replay, deep links, search, files and MCP.

| Checks | Release evidence |
| --- | --- |
| COL-01, COL-02, COL-03, COL-04 | Share a personal project without team membership. Browse, preview and join visible team projects. Restrict another project. Verify team settings by role and deny unauthorized content even through a copied link. |
| COL-05, COL-06, COL-07, COL-08 | Invite by email, link and whole team. Revoke a link. Exercise auto-accept on and off, guest removal and the guest ban. Switch the admin default and default collaborators. Verify which people gain access to a new project. |
| COL-09, COL-10, COL-11 | Bulk assign, reassign and unassign with one responsible person per task. Verify Assigned, directed reminders, comments, mentions and notification recipients. Remove a recipient before delivery and check again. |
| COL-12, COL-13, COL-14 | Save a layout for everyone, run a team filter and inspect activity by person. Results, totals and history must reflect current access. |
| COL-15, COL-16 | Drill into assigned and overdue work from People. Reconcile counts with visible tasks. Explain health, show insufficient data for a new project, then change progress and postponements. Never expose private work through totals or explanations. |
| COL-17, COL-18, COL-19 | Organize and sort folders, reuse a team template and check assignees. Preview audience and hierarchy changes before moving a personal parent with children. Test the admin-only return path. Keep personal Stash status hidden. |
| COL-20 | Test leaving, removal and project deletion separately. Revoke during an outage, then reconnect. Reject queued edits and stale retries, clear affected cached data, attachments, search entries and drafts, and offer no export. A later invitation must never replay the discarded edits. |

A disconnected device cannot learn of a new revocation until it reconnects. The server must block access immediately. On reconnect verify current rights before replay or export. Preserve unrelated projects and personal edits. Test removal followed by re-invitation while still offline, so the old grant cannot revive.

## Other required checks

- **Scheduling and Outlook.** Keep deadlines separate from work times. Run the [date cases](research/02-reliability.md) and [Outlook checks](research/09-outlook.md). Confirm the sync direction and account type before requesting access.
- **Agents and capture.** Install locally in Codex, Antigravity and Claude. Run the [capture cases](research/03-capture.md) with Wispr Flow text and Undo. Follow the [Stash review](research/06-stash-review.md) for partial processing and duplicate privacy. No remote agent endpoint is required for these tests.
- **Migration.** Rehearse active projects, open tasks, hierarchy, assignments, dates, recurrence, deadlines, reminders, labels and links using invented data. Map users explicitly. Quarantine unknown memberships. Disable notifications, invitations and Outlook writes during rehearsal. Re-run without duplicates, reconcile counts and roll back the batch. Plan completed history separately.
- **Installed PWA after web.** Test offline relaunch, updates and locked-screen delivery on the S23 FE. At 59 and 60 minutes use the latest still-relevant alert. After 60 minutes include older relevant items in one private summary. Suppress completed, changed and inaccessible occurrences. Test repeated reconnects. This cutoff governs dispatch, since delayed delivery can still happen.
- **Windows after PWA.** Measure shortcut-to-capture and durable save time in a Rust release build. Test window resizing, offline writes and notification deduplication with the website open.

## Before coding

Confirm the outstanding product choices and [private walkthrough](antigravity/09-private.md). Review the data model, permissions, conflict handling, restore plan and sign-in. Then select a direction from real products, preview ready-made systems, approve the first five or six components and review the responsive light and dark showcase before building pages.
