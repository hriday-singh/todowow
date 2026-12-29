# TodoWow release plan · 29 December 2026

[Owner decisions](DECISIONS.md) · [Tracker](TRACKER.md) · [Feature cross-reference](research/08-parity-review.md) · [Google Calendar](research/11-google-calendar.md) · [Server storage](research/10-server-storage.md)

## How to measure 90%

Count every active product area, including other platforms. Report both [coverage measures](PARITY.md) together. The long-term targets are **225 of 249 outcomes** and **103 of 114 original rows**. Report actual first-website coverage even if it falls short. The original proposal targeted or adapted 86, leaving at least 17 more to plan. No implementation has been scored. The website must include the full team workspace even if other features could raise the total faster.

Keep the six retired rows for migration context. Preserve all 28 original gaps below. The table distinguishes owner exclusions from work still under consideration. It grants no credit or permission to expand platforms, buy services or send data elsewhere.

| Original gaps | What to do with them |
| --- | --- |
| COL-16 | Include project health and workload in web release one. Show the local reasons and workload breakdown. |
| CAP-07, CAP-08, PLT-10, EXP-01, EXP-03, EXT-02 | Revisit browser extensions later if useful. Defer email forwarding to the Inbox, projects and task comments (CAP-07, CAP-08). Importers, automation and extra windows remain candidates. |
| PLT-05, PLT-06, EXP-04 | No built-in AI integration. Save screenshots independently and consider OCR later. Ordinary attachments earn no extraction credit. |
| ADM-01, ADM-02, ADM-03, EXP-02, EXP-05, EXT-01, CMP-01, INT-01 | Exclude billing, commercial plans and public projects (ADM-01, ADM-03, EXP-02). Keep domain discovery, experiments, extensions, chat and integration coverage visible. |
| REM-03, REM-04, NAT-04, NAT-05, NAT-07, NAT-08, NAT-09 | Require evidence on the named platform. Standard Web Push cannot stand in for an urgent alarm, geofencing, widgets or a watch client. |
| PLT-03, PLT-04, NAT-03 | Recording and in-app voice capture remain outside the build by owner choice. Keep these misses in the total. |

Only 11 misses fit in the original count. Recording, built-in voice capture, billing, plan transitions and public projects already account for six rows and ten outcomes. If the seven native and reminder gaps also stay open, at most **101 of 114 rows and 222 of 249 outcomes** can pass, even before considering AI features, Outlook or other gaps. The [earlier scenarios](research/12-planning-review.md) document the assumptions used before this decision.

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

## Additional website checks

The owner selected these five additions for the first website plan. Use synthetic examples and confirm milestone order after the walkthrough.

| Addition | Proposed acceptance check |
| --- | --- |
| Daily capacity | Four estimated hours and three unestimated tasks appear separately. A hidden task cannot change the total. |
| Ideas in use | Find five references with active tasks among fifty private saves. A teammate who sees a linked task learns nothing about the reference, its notes or duplicate status. |
| Overdue review | Preview changes for one task, a selection or all eligible tasks. Keep deadlines fixed, default to one occurrence and skip items that lost access before saving. |
| Project aliases | Resolve a personal nickname in dictated text. If two projects match, require a choice. Check current access before sharing any text. |
| Repository binding | Explicitly bind a local checkout to a project. Test two projects with identical names, a rename and a revoked grant. Return a usable project link and keep the local path private. |

## Behavior checks agreed on 29 December

- Complete one occurrence on two offline devices. Advance the series once. Test January 31, February 28 and March 31 in 2027, and February 29 in 2028. Moving one occurrence must leave the rule intact unless the user edits the series.
- Delete a task while another client edits it offline. Offer the still-authorized editor recovery without automatically restoring the task. Repeat after revocation and verify the draft is purged without export.
- Paste and attach synthetic screenshots to both tasks and projects (CAP-05, TSK-10, ORG-04). Verify that the destination permissions also govern previews and downloads, including after revocation. Check the configurable 25 MB per-file limit at and above the boundary, interrupted uploads and retries. Preserve authorized drafts on failure. Defer OCR and private Stash screenshot intake.
- Verify Quick Add, Wispr Flow text with reversible splitting and private link capture with email forwarding disabled. Confirm that a private link remains owner-only.
- Simulate the home service being unreachable during an MCP write. Report the failure or uncertain outcome clearly, keep local client edits working and avoid a second offline queue.
- Delete a linked Google block. Retain the task, unlink the block and verify another sync does not recreate it. Verify generic lock-screen text by default and an explicit opt-in to titles for TodoWow notifications.

## Other required checks

- **Storage and access.** Use SQLite on persistent local storage with invite-only email and password through Better Auth. Prove a restore from a separate device with at most one hour of acknowledged server work lost.
- **Scheduling and Google Calendar.** Keep deadlines separate from work times. Run the [date cases](research/02-reliability.md) and [Google Calendar checks](research/11-google-calendar.md). Verify private events, optional two-way times in a separate calendar and calendar alerts alongside PWA reminders.
- **Agents and capture.** Install locally in Codex, Antigravity and Claude. Run the [capture cases](research/03-capture.md) with Wispr Flow text and Undo. Follow the [Stash review](research/06-stash-review.md) for partial processing and duplicate privacy. No remote agent endpoint is required for these tests.
- **Migration.** Rehearse active projects, open tasks, hierarchy, assignments, dates, recurrence, deadlines, reminders, labels and links using invented data. Map users explicitly. Quarantine unknown memberships. Disable notifications, invitations and Google Calendar writes during rehearsal. Re-run without duplicates, reconcile counts and roll back the batch. Plan completed history separately.
- **Installed PWA after web.** Test offline relaunch, updates and locked-screen delivery on the S23 FE. At 59 and 60 minutes use the latest still-relevant alert. After 60 minutes include older relevant items in one private summary. Suppress completed, changed and inaccessible occurrences. Test repeated reconnects. This cutoff governs dispatch, since delayed delivery can still happen.
- **Windows after PWA.** Measure shortcut-to-capture and durable save time in a Rust release build. Test window resizing, offline writes and notification deduplication with the website open.

## Before coding

Complete the [private walkthrough](antigravity/09-private.md). Review the data model, permissions, conflict handling, restore plan and sign-in. Then select a direction from real products, preview ready-made systems, approve the first five or six components and review the responsive light and dark showcase before building pages.
