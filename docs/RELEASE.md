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

## Website milestones

1. **Milestone 1.** Use the same tasks in List, Board and the built-in Calendar (VIW-03–05). Preserve domain labels across real projects (ORG-05). Verify Board grouping by label, switching layouts and Calendar time-blocking without a Google account. Cover direct capture, local saves and the scheduling rules below. Prove a shared edit early.
2. **Immediately afterward.** Add Table (VIW-06) to the same website release. Edit and regroup the same tasks and verify changes in all four views. Check keyboard navigation and a narrow window.
3. **Before first website release.** Complete the entire team workspace, capture and reminder workflows, approved additions and applicable web checks below. Table is required. The sequence within this step is a proposal.
4. **After web.** Verify the installed PWA including the [Galaxy alert test](#galaxy-alert-test). Windows Rust follows the PWA. W03 stays at P2, conditional on unresolved problems with phone alerts.

### Focus, hierarchy and phone layout checks

- **Focus timer and stopwatch.** Start, pause, resume and save both countdown and stopwatch sessions on a synthetic task. Reload the page and disconnect the network mid-session to confirm timestamp continuity without drift. Verify per-task session history stays private to its owner and unlinks revoked shared task references.
- **Nested subtasks and project tree.** Create four subtask levels, expand and collapse them in List and Board, drill into a focused branch on a 390 px phone with a visible path back, and navigate a nested project tree with 44 px tap targets.
- **Phone view adaptations.** At 320 px and 390 px confirm Board shows one group at a time with swipe and direct jump while preserving the selected group on return, Calendar opens on Day with an unclipped date heading, Table shows the title and selected columns with full details in a bottom sheet, and each view remembers its chosen layout.

### Capture and scheduling checks

| Scope | Synthetic acceptance check |
| --- | --- |
| CAP-01, CAP-04, CAP-06, SCH-08 | Paste a paragraph with blank lines, numbered steps and two URLs. Type the same text and supply it as Wispr Flow plain text. Each path yields one item. Only an explicit split can make tasks or subtasks. Undo restores the original spacing and text. Guard later collaborator edits. |
| Structured links | Paste `Readhttps://example.test/path?a=1&b=2 now`. Keep both query parameters and the text on either side. Check several links, punctuation and Undo. When the boundary is ambiguous let the author correct it before sharing. No URL, preview, raw paste or Undo history may appear to collaborators before explicit sharing, even via activity, search, notifications, sync or MCP. Undo must never publish the restored text automatically. |
| S01, private Stash | With 80 invented links, select one, several and all across pages. Queue for review or explicitly dismiss and undo. Keep independent notes on repeated URLs. Retry a partial batch without duplicate saves or lost notes. Neither action completes a linked task. Keep candidate and duplicate information private even when the URL is deliberately shared. |
| SCH-01–07, REM-01–02 | Set a time of day and a duration, then change the work date. Keep the deadline fixed. Test a duration without a date. Verify automatic, custom fixed, relative and recurring reminders. A move recalculates offsets without moving fixed alerts. Test one repeat, a whole series and a reminder for a collaborator whose access changes. Defer location reminders (REM-03). |

### Galaxy alert test

Use synthetic tasks, a locked Galaxy S23 FE, Chrome and the installed PWA. Test the website reminder schedule first. Record scheduled time, dispatch time and actual display time separately. A successful push request alone cannot pass.

- Over three days with phone and home service online, exercise time-based, relative-offset and recurring alerts each day. Include the app in the background and closed. Check every expected alert against its occurrence. Each must appear once from 0 through 120 seconds after it is due. Early, missed, late or duplicate displays fail. An interrupted online trial needs a replacement. Record permission-denied behavior separately.
- Test removal, edits and completion before dispatch. Verify generic lock-screen text by default and opt-in titles. Check the agreed 59, 60 and 61 minute outage cases separately from the online results.
- Investigate and retest any failure. On a pass, skip further Google Calendar sync work. Only unresolved failures justify considering [W03](research/11-google-calendar.md). If enabled later, deleting a linked block must unlink it without deleting the task or recreating the block.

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

The owner selected these five additions for the first website plan. Use synthetic examples across all four layouts.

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

## Other required checks

- **Storage and access.** Use SQLite on persistent local storage with invite-only email and password through Better Auth. Prove a restore from a separate device with at most one hour of acknowledged server work lost.
- **Scheduling and notifications.** Run the [date cases](research/02-reliability.md) and the website reminder checks without Google. Apply the [Galaxy test](#galaxy-alert-test) during the installed PWA phase.
- **Agents and capture.** Install locally in Codex, Antigravity and Claude. Run the [capture cases](research/03-capture.md) with Wispr Flow text and Undo. Follow the [Stash review](research/06-stash-review.md) for partial processing and duplicate privacy. No remote agent endpoint is required for these tests.
- **Migration.** Rehearse active projects, open tasks, hierarchy, assignments, dates, recurrence, deadlines, reminders, labels and links using invented data. Map users explicitly. Quarantine unknown memberships. Disable notifications, invitations and Google Calendar writes during rehearsal. Re-run without duplicates, reconcile counts and roll back the batch. Plan completed history separately.
- **Installed PWA after web.** Test offline relaunch, updates and locked-screen delivery on the S23 FE. At 59 and 60 minutes use the latest still-relevant alert. After 60 minutes include older relevant items in one private summary. Suppress completed, changed and inaccessible occurrences. Test repeated reconnects. This cutoff governs dispatch, since delayed delivery can still happen.
- **Windows after PWA.** Measure shortcut-to-capture and durable save time in a Rust release build. Test window resizing, offline writes and notification deduplication with the website open.

## Before coding

R04 is complete. Use the [approved decisions](DECISIONS.md) and synthetic examples only. Review the data model, permissions, conflict handling, restore plan and sign-in. Then select a direction from real products, preview ready-made systems, approve the first five or six components and review the responsive light and dark showcase before building pages.
