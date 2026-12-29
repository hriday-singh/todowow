# TodoWow release plan · 29 December 2026

[Owner decisions](DECISIONS.md) · [Tracker](TRACKER.md) · [Feature cross-reference](research/08-parity-review.md) · [Google Calendar](research/11-google-calendar.md) · [Server storage](research/10-server-storage.md)

## How to measure 90%

Count every active product area, including other platforms. Report both [coverage measures](PARITY.md) together. The targets are **225 of 249 outcomes** and **103 of 114 original rows**. The original proposal targeted or adapted 86, leaving at least 17 more to plan. No implementation has been scored. The website must include the full team workspace even if other features could raise the total faster.

Keep the six retired rows for migration context. Preserve all 28 original gaps below. The grouping is a planning proposal. It grants no credit or permission to expand platforms, buy services or send data elsewhere.

| Original gaps | What to do with them |
| --- | --- |
| COL-16 | Include project health and workload in web release one. Show the local reasons and workload breakdown. |
| CAP-07, CAP-08, PLT-10, EXP-01, EXP-03, EXT-02 | Evaluate email capture, importers, automation, separate windows and browser capture against actual habits. Google Calendar alone covers neither email workflow. |
| PLT-05, PLT-06, EXP-04 | Assess assisted capture and filtering separately. Keep task data local unless the owner selects a provider. |
| ADM-01, ADM-02, ADM-03, EXP-02, EXP-05, EXT-01, CMP-01, INT-01 | Keep billing, discovery by company domain, plan changes, public projects, experiments, extensions, chat and integration breadth visible. Workspace browsing does not provide domain discovery. |
| REM-03, REM-04, NAT-04, NAT-05, NAT-07, NAT-08, NAT-09 | Require evidence on the named platform. Standard Web Push cannot stand in for an urgent alarm, geofencing, widgets or a watch client. |
| PLT-03, PLT-04, NAT-03 | Recording and in-app voice capture remain outside the build by owner choice. Keep these misses in the total. |

Only 11 misses fit in the original count. Leaving out the last two groups would use ten. Omitting billing and plan gating as well would cap the result at **102 of 114**, even with everything else passing. Those exclusions remain undecided except for recording and voice capture.

Score the independent outcomes and the strict rows using the versioned coverage register. For example, test Outlook and Google separately (REM-06), MCP and CLI separately (PLT-12), and session revocation separately from independent compliance evidence (ADM-04). Record the build, platform, test and result for each pass. Partial, untested and deferred work earns no full-row credit. Keep TodoWow-specific requirements such as Stash out of the numerator.

## First website release

Start with one local save, a second client reading it, and a completion synced back. Then prove a shared edit through the same path. These are internal checks. The first release also requires all the team workflows below. The [team roles guide](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz) distinguishes project visibility, default collaborators and guest policy. The [Insights guide](https://www.todoist.com/help/todoist/features/introduction-to-insights-mK9DieWyP) distinguishes health from assignments.

Start new team projects as Restricted. Show the effective audience before saving. For project health use visible progress, overdue tasks and postponements. Show the reasons without sending descriptions to a model.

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

When two clients edit different independent fields, merge them. For competing values on one field preserve both and let an authorized user resolve them. Test a third edit during resolution and revocation before the choice is saved.

A disconnected device cannot learn of a new revocation until it reconnects. The server must block access immediately. On reconnect verify current rights before replay or export. Preserve unrelated projects and personal edits. Test removal followed by re-invitation while still offline, so the old grant cannot revive.

## Other required checks

- **Storage and access.** Use SQLite on persistent local storage with invite-only email and password through Better Auth. Prove a restore from a separate device with at most one hour of acknowledged server work lost.
- **Scheduling and Google Calendar.** Keep deadlines separate from work times. Run the [date cases](research/02-reliability.md) and [Google Calendar checks](research/11-google-calendar.md). Verify private events, optional two-way times in a separate calendar and calendar alerts alongside PWA reminders.
- **Agents and capture.** Install locally in Codex, Antigravity and Claude. Run the [capture cases](research/03-capture.md) with Wispr Flow text and Undo. Follow the [Stash review](research/06-stash-review.md) for partial processing and duplicate privacy. No remote agent endpoint is required for these tests.
- **Migration.** Rehearse active projects, open tasks, hierarchy, assignments, dates, recurrence, deadlines, reminders, labels and links using invented data. Map users explicitly. Quarantine unknown memberships. Disable notifications, invitations and Google Calendar writes during rehearsal. Re-run without duplicates, reconcile counts and roll back the batch. Plan completed history separately.
- **Installed PWA after web.** Test offline relaunch, updates and locked-screen delivery on the S23 FE. At 59 and 60 minutes use the latest still-relevant alert. After 60 minutes include older relevant items in one private summary. Suppress completed, changed and inaccessible occurrences. Test repeated reconnects. This cutoff governs dispatch, since delayed delivery can still happen.
- **Windows after PWA.** Measure shortcut-to-capture and durable save time in a Rust release build. Test window resizing, offline writes and notification deduplication with the website open.

## Before coding

Complete the [private walkthrough](antigravity/09-private.md). Review the data model, permissions, conflict handling, restore plan and sign-in. Then select a direction from real products, preview ready-made systems, approve the first five or six components and review the responsive light and dark showcase before building pages.
