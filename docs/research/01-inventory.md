# What counts as Todoist parity?

Independent public research · 29 December 2026 · [Owner decisions](../DECISIONS.md)

A personal Pro account and a shared team workspace offer different capabilities. In particular, an ordinary team member role, team Insights and team project layouts need a separate assessment. A working personal calendar alone would leave that gap. [Plan comparison](https://www.todoist.com/pricing) · [Roles](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz)

## How to score this inventory

Proposed unit of coverage is a user outcome. Pass a row only after its normal path and edge check work on every agreed target. Split mixed rows before scoring if the owner wants one part independently. Keep failed, unknown and deferred rows in the denominator. No tests have run and no parity percentage has been earned. The final list waits for the independent comparison and walkthrough.

- P covers individual use through Pro, T covers sharing and team use through Business. X tracks additional surfaces, commercial features and explicit exclusions. Count the same workflow once across clients. Report P and T separately and together. I recommend at least 90% in each, with every essential owner workflow passing. Also show an all-listed score including X. No extra credit for Stash or offline durability.
- The plan column gives the reference context, not an exhaustive claim about minimum entitlement. Core means ordinary personal use, Pro includes paid features, Share means personal sharing, Team includes the team workspace, Biz covers Business, and ? needs confirmation. Platform is the proposed test target. W means web at narrow and wide widths, A installed Android Chrome, D Windows desktop, N native reference only, S server or integration. A plus sign joins targets.
- The linked feature is documented. The last column is a proposed acceptance test, including our safeguards. A question mark calls for observation before promising a match. A feature name on pricing alone cannot establish detailed behavior. No private app screens were inspected.

## Personal capture and task management

| ID | Plan | Target | Reference workflow | Proposed check |
| --- | --- | --- | --- | --- |
| P01 | Core | W+A | [Inbox](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Create from outside a project. Find it once in Inbox after reopening. |
| P02 | Core | W+D | [Quick Add](https://www.todoist.com/help/todoist/features/use-task-quick-add-in-todoist-va4Lhpzz) | Press Q from a list, add text and save. Typing q inside a field must stay literal. |
| P03 | Core | W+A | [Smart dates](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | Enter “monthly report”. Dismiss the recognized word and keep the full title with no repeat. |
| P04 | Core | W+A | [Project routing](https://www.todoist.com/help/todoist/features/use-task-quick-add-in-todoist-va4Lhpzz) | Resolve #Studio and the intended section. Ask on two matching project names. |
| P05 | Core | W+A | [Inline metadata](https://www.todoist.com/help/todoist/features/use-task-quick-add-in-todoist-va4Lhpzz) | Combine @call and p1 with a time. Keep punctuation outside the recognized tokens. |
| P06 | Core | W+A | [Multiline paste](https://www.todoist.com/help/todoist/features/add-or-manage-multiple-tasks-in-todoist-PcPoskdUp) | Paste three lines and choose one or three tasks. Preserve the order and initial project. |
| P07 | Pro | W+A | [Capture from documents](https://www.todoist.com/help/todoist/todoist-and-ai/capture-tasks-from-text-images-and-documents-cAflh0WKe) | Review multiple suggested tasks from an image or document. Reject one before saving. Provider and local feasibility unknown. |
| P08 | Core | W+A | [Task detail](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric) | Edit a title and reopen the same task from another view. Reject a blank title. |
| P09 | Core | W+A | [Description](https://www.todoist.com/help/todoist/features/add-a-task-description-in-todoist-rOryWIHn) | Store multiline notes and links separately from the title. Preserve line breaks on edit. |
| P10 | Core | W+A | [Formatting](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Render Markdown and emoji. Display unsupported markup safely. |
| P11 | Core | W+A | [Priority](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Change p4 to p1 and back. Highest priority sorts first in priority order. |
| P12 | Core | W+A | [Labels](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Filter a label across two projects. Removing the label keeps both tasks. |
| P13 | Core | W+A | [Subtasks](https://www.todoist.com/help/todoist/features/use-sub-tasks-in-todoist-kMamDo) | Indent, collapse and reopen a child. Prevent moving the parent under its child. |
| P14 | Core | W+A | [Complete and reopen](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Complete then restore a task from history. It returns to the correct project. |
| P15 | Core | W+A | [Duplicate](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric) | Copy a task, edit the copy and check the original is unchanged. |
| P16 | Core | W+A | [Move](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric) | Move between sections and projects. Check the task link and old project access. |
| P17 | Core | W+A | [Delete](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric) | Cancel deletion, then delete. Check child disposition before applying it. |
| P18 | Core | W+A | [Bulk changes](https://www.todoist.com/help/todoist/features/add-or-manage-multiple-tasks-in-todoist-PcPoskdUp) | Select three tasks and reschedule or complete. Report any rejected item separately. |
| P19 | Core | W+A | [Copy task link](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric) | Open after a rename. A signed-out visitor learns no task title. |
| P20 | Core | W+A | [Task comments](https://www.todoist.com/help/todoist/features/add-comments-or-files-to-tasks-in-todoist-CwiA50) | Add a note and open it from task detail. Retry without duplicating. |
| P21 | Pro | W+A | [Attachment](https://www.todoist.com/help/todoist/features/add-comments-or-files-to-tasks-in-todoist-CwiA50) | Attach a file, reconnect and download. Make failed uploads visible. |
| P22 | Core | W+A | [Offline edits](https://www.todoist.com/help/todoist/features/use-todoist-while-offline-4rbaZw) | Edit without network and reconnect. TodoWow also requires a local save that survives closing. |
| P23 | Core | W+D | [Shortcuts](https://www.todoist.com/help/todoist/features/use-keyboard-shortcuts-in-todoist-Wyovn2) | Navigate and edit with keys alone. Escape restores focus to the invoking row. |
| P24 | Core | D | [Global capture](https://www.todoist.com/help/todoist/features/use-task-quick-add-in-todoist-va4Lhpzz) | From another app invoke Quick Add, save and return focus without opening the full window. |
| P25 | Core | A | [Mobile controls](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Reach navigation, contextual actions and add from a long list. Back dismisses the active choice first. |

## Dates, reminders and planning

| ID | Plan | Target | Reference workflow | Proposed check |
| --- | --- | --- | --- | --- |
| P26 | Core | W+A | [Day and time](https://www.todoist.com/help/todoist/features/schedule-a-date-and-time-for-your-todoist-tasks-q7VobO) | Set an all-day task, add a time, then remove only the time. Keep the day. |
| P27 | Pro | W+A | [Duration](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d) | Estimate 45 minutes without a start, then give it a start. Check the end time. |
| P28 | Pro | W+A | [Deadline](https://www.todoist.com/help/todoist/features/introduction-to-deadlines-in-todoist-uMqbSLM6U) | Move planned work to Wednesday and leave the Friday cutoff fixed. |
| P29 | Core | W+A | [Reschedule](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Postpone an overdue item. Unschedule it without deleting the task. |
| P30 | Core | W+A | [Fixed recurrence](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | Complete Monday work on Tuesday. Next weekly task stays on Monday. |
| P31 | Core | W+A | [Completion recurrence](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | Repeat the prior test using every! week. Next date is Tuesday. |
| P32 | Core | W+A | [Repeat bounds](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | Complete the final date of an inclusive range. No extra instance appears. |
| P33 | Core | W+A | [Calendar patterns](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | Schedule the last workday and a multi-weekday pattern over a month boundary. |
| P34 | Core | W+A | [One-off override](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | Move one Monday to Tuesday. Confirm the next regular Monday remains. |
| P35 | Core | W+A | [Overdue repeat](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP) | Complete an overdue daily task once. Check one completion and the next future date. |
| P36 | Core | W+A | [End or undo repeat](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP) | Complete forever and test Undo while available. Verify the original rule. |
| P37 | Core | W+A | [Reset subtasks](https://www.todoist.com/help/todoist/features/reset-a-sub-task-in-todoist-V6SRBGPw0) | Compare a parent with reset on and off. Count children on the next cycle. |
| P38 | Core | W+A | [Automatic alert](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) | Set a timed task. Moving it changes the relative reminder without a second alert. |
| P39 | Pro | W+A | [Custom alert](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) | Add a fixed reminder and a relative reminder. Reschedule and distinguish them. |
| P40 | Pro | W+A | [Recurring alert](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) | Repeat the alert without creating another task. Cancel it and verify no next send. |
| P41 | Pro | A | [Snooze](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) | Snooze on a phone. Check the next alert and unchanged task date. Web equivalent needs testing. |
| P42 | Core | W+A | [Today](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Compare overdue, today and tomorrow across local midnight. |
| P43 | Core | W+A | [Upcoming](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Move an item across a week boundary. Keep the chosen week start. |
| P44 | Pro | W+A | [Time blocking](https://www.todoist.com/help/todoist/get-started/time-blocking-in-todoist-d6Pf1uTpc) | Place timed work on a day and change its duration. Verify the same task in list view. |
| P45 | Core | W+A | [Calendar events](https://www.todoist.com/help/todoist/integrations/use-the-calendar-integration-rCqwLCt3G) | Display an external meeting alongside tasks. Edit the meeting only in its source. |
| P46 | Core | W+S | [Task calendar sync](https://www.todoist.com/help/todoist/integrations/use-the-calendar-integration-rCqwLCt3G) | Sync a task, move its event externally and check the task. Verify unsupported repeats separately. |
| P47 | Core | W+S | [Calendar feed](https://www.todoist.com/help/todoist/integrations/add-a-todoist-calendar-feed-pAk3tk) | Subscribe to a feed and check that a viewer cannot edit the source through it. |

## Organization, views, settings and portability

| ID | Plan | Target | Reference workflow | Proposed check |
| --- | --- | --- | --- | --- |
| P48 | Core | W+A | [Projects](https://www.todoist.com/help/todoist/features/introduction-to-projects-TLTjNftLM) | Create, rename and recolor a project. A second project may have a similar name. |
| P49 | Core | W+A | [Subprojects](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Move a subproject and reopen its parent. Check hierarchy independently of access. |
| P50 | Core | W+A | [Sections](https://www.todoist.com/help/todoist/features/introduction-to-sections-rOrK0aEn) | Reorder two sections including one empty section. Preserve task membership. |
| P51 | Core | W+A | [Archive](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Archive and restore a project. Check its contents and visibility in navigation. |
| P52 | Core | W+A | [Favorites](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Pin a project, filter and label. Unpin without deleting the underlying objects. |
| P53 | Core | W+A | [Templates](https://www.todoist.com/help/todoist/features/introduction-to-templates-in-todoist-uofJ8i40M) | Create a project from a template twice. Changes stay local to each copy. |
| P54 | Core | W+A | [Home view](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Choose the initial destination. Handle an archived destination on launch. |
| P55 | Core | W+A | [Search](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Find a project and a task sharing a word. Handle no results and denied items. |
| P56 | Core | W+A | [Completed work](https://www.todoist.com/help/todoist/features/view-completed-tasks-in-todoist-J19h2s) | Find a finished task by title. Verify label grouping separately from text search. |
| P57 | Pro | W+A | [Saved filters](https://www.todoist.com/help/todoist/features/introduction-to-filters-V98wIH) | Save a query combining dates, priorities, negation and labels. Reopen it after changing data. |
| P58 | Core | W+A | [Advanced queries](https://www.todoist.com/help/todoist/features/introduction-to-filters-V98wIH) | Use wildcards and comma-separated result groups. Flag invalid input without broadening the search. |
| P59 | Pro | W+A | [Deadline filters](https://www.todoist.com/help/todoist/features/introduction-to-deadlines-in-todoist-uMqbSLM6U) | Test deadline before Friday, Friday itself and no deadline against one fixture. |
| P60 | Core | W+A | [List and ordering](https://www.todoist.com/help/todoist/features/sort-or-group-tasks-in-todoist-WFWD0hrb) | Drag items into manual order, temporarily sort and check how manual order returns. |
| P61 | Core | W+A | [Grouping](https://www.todoist.com/help/todoist/features/sort-or-group-tasks-in-todoist-WFWD0hrb) | Group by priority and change one item. Verify empty and ungrouped cases. |
| P62 | Pro | W+A | [Board](https://www.todoist.com/help/todoist/features/use-the-board-layout-in-todoist-AiAVsyEI) | Drag a card across sections and switch back to list. Confirm one move. |
| P63 | Pro | W+A | [Calendar layout](https://www.todoist.com/help/todoist/features/use-the-calendar-layout-in-todoist-lPHRQTu0o) | View a repeating task across a week and month. Compare projected dates with the next real task. |
| P64 | Pro | W | [Table layout ?](https://www.todoist.com/pricing) | Switch a personal project to table. Verify columns, editable cells and mobile fallback before scoping. |
| P65 | Pro | W+A | [Reporting](https://www.todoist.com/help/todoist/features/view-reporting-in-todoist-oOra6D) | Find an older event by date, person, project and type. Android reference has fewer filters. |
| P66 | Pro | W | [Project Insights](https://www.todoist.com/help/todoist/features/introduction-to-insights-mK9DieWyP) | Compare work done and remaining after reopening a task. |
| P67 | Core | W+A | [Goals and streaks](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Complete enough tasks to hit a goal. Check a paused Karma day using status. |
| P68 | Core | W+A | [Appearance](https://www.todoist.com/pricing) | Switch themes and reopen. Preserve contrast and visible focus. |
| P69 | Core | W+A | [Preferences](https://www.todoist.com/help/account-and-billing/account/manage-your-todoist-account-and-team-settings-mDlnmZyjq) | Change time zone and date format. Verify all-day items retain their intended dates. |
| P70 | Core | W+A | [Account](https://www.todoist.com/help/account-and-billing/account/manage-your-todoist-account-and-team-settings-mDlnmZyjq) | Change profile settings and confirm only the intended account updates. |
| P71 | Core | W+A | [Two-factor sign-in](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Try valid and invalid second factors. Recovery choices need approval. |
| P72 | Core | W+S | [Email capture](https://www.todoist.com/help/todoist/features/forward-emails-to-todoist-JPJ1V339) | Forward a message to the chosen project. Verify title, body and attachment behavior. |
| P73 | Core | W | [Project CSV](https://www.todoist.com/help/account-and-billing/security/import-or-export-a-project-as-a-csv-file-in-todoist-YC8YvN) | Export, import into a clean project and report field losses before committing. |
| P74 | Pro | W+S | [Backups](https://www.todoist.com/help/account-and-billing/security/download-or-restore-backups-in-todoist-ywaJeQbN) | Restore a synthetic project into isolation. Verify missing history is explicitly reported. |
| P75 | Core | S | [API](https://developer.todoist.com/api/v1/) | Read a paged list, retry a creation and pull a delta. Confirm no duplicate. |
| P76 | Core | S | [Agent access](https://www.todoist.com/pricing) | Resolve a project and create a linked task. Test read-only access separately. |

## Sharing and teams

| ID | Plan | Target | Reference workflow | Proposed check |
| --- | --- | --- | --- | --- |
| T01 | Share | W+A | [Project invitation](https://www.todoist.com/help/todoist/features/collaborate-with-friends-or-family-in-todoist-tzkGUy) | Invite to one personal project. A sibling project stays private. |
| T02 | Share | W+A | [Subproject privacy](https://www.todoist.com/help/todoist/features/collaborate-with-friends-or-family-in-todoist-tzkGUy) | Share the parent only. Require a separate invitation to the child. |
| T03 | Share | W+A | [Assignment](https://www.todoist.com/help/todoist/teams/manage-team-tasks-in-todoist-S99543QzY) | Assign to one collaborator and reassign. A task has one current assignee. |
| T04 | Share | W+A | [Comment notifications](https://www.todoist.com/help/todoist/features/add-comments-or-files-to-tasks-in-todoist-CwiA50) | Notify a selected person, then everyone. Exclude people outside the project. |
| T05 | Share | W+A | [Shared files](https://www.todoist.com/help/todoist/features/add-comments-or-files-to-tasks-in-todoist-CwiA50) | Open an attached file as a collaborator. Recheck after removal. |
| T06 | Team | W+A | [Workspace](https://www.todoist.com/help/todoist/teams/how-to-collaborate-with-your-team-in-todoist-L45gVyFhV) | Switch between personal and team projects without mixing private results. |
| T07 | Team | W+A | [Join project](https://www.todoist.com/help/todoist/teams/how-to-collaborate-with-your-team-in-todoist-L45gVyFhV) | Browse a visible team project, join it and check the resulting edit access. |
| T08 | Team | W+A | [Restricted projects](https://www.todoist.com/help/todoist/teams/how-to-collaborate-with-your-team-in-todoist-L45gVyFhV) | Verify an uninvited member cannot discover restricted content from search or a direct link. |
| T09 | Biz | W | [Access defaults](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz) | Set new projects to restricted and verify default collaborators on a new project. |
| T10 | Biz | W | [Roles](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz) | Compare admin and member settings. Verify a member cannot manage guests. |
| T11 | Team | W+A | [Guests](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz) | Invite an outsider to one project. Check access to other projects and team settings. |
| T12 | Team | W | [Membership changes](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz) | Remove access and retry an old edit. Check agent access as well. |
| T13 | Biz | W | [People](https://www.todoist.com/pricing) | Find a member and inspect their role. Confirm details in a walkthrough. |
| T14 | Biz | W+A | [Folders](https://www.todoist.com/help/todoist/teams/how-to-collaborate-with-your-team-in-todoist-L45gVyFhV) | Group projects, move one and verify permissions remain independent. |
| T15 | Team | W+A | [Workload](https://www.todoist.com/help/todoist/teams/manage-team-tasks-in-todoist-S99543QzY) | Filter by selected assignee, me and unassigned across multiple projects. |
| T16 | Team | W+A | [Shared filters](https://www.todoist.com/help/todoist/teams/use-team-filters-with-your-team-P4qR3cwjH) | Use the same filter as two members. Each sees only authorized matches. |
| T17 | Biz | W | [Shared templates](https://www.todoist.com/help/todoist/features/introduction-to-templates-in-todoist-uofJ8i40M) | Reuse a team template as a member. A project guest cannot open the template link. |
| T18 | Biz | W+A | [Team layouts](https://www.todoist.com/pricing) | Switch between board, calendar and table on a team project. Check mobile support separately. |
| T19 | Biz | W | [Team reporting](https://www.todoist.com/help/todoist/features/view-reporting-in-todoist-oOra6D) | Filter older activity by member and workspace. Keep personal events private. |
| T20 | Biz | W | [Team Insights](https://www.todoist.com/help/todoist/features/introduction-to-insights-mK9DieWyP) | Compare a member and guest viewing the same project. Withhold Insights from the guest. |
| T21 | Biz | W | [Advanced insights ?](https://www.todoist.com/pricing) | Verify which drill-downs go beyond progress counts before specifying reports. |
| T22 | Team | W | [Guest policy](https://www.todoist.com/help/account-and-billing/teams/team-roles-and-access-uGkyLrJQz) | Disable external guests and check the next invitation. Existing guest behavior needs confirmation. |

## Additional surfaces and explicit gaps

| ID | Plan | Target | Reference workflow | Proposed check |
| --- | --- | --- | --- | --- |
| X01 | Pro | N | [Ramble](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) | Native speech capture is explicitly excluded. Wispr Flow text does not earn this point. |
| X02 | Pro | N | [Location reminders](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) | Test arrival alerts separately. No continuous geofencing promise for the PWA. |
| X03 | Core | N | [Android widget](https://www.todoist.com/help/todoist/features/use-a-todoist-widget-on-your-android-device-632pZA) | Home-screen widget actions need an independent feasibility decision. |
| X04 | ? | W | [AI filters](https://www.todoist.com/pricing) | Translate a sentence to a query and preview it. No outside AI provider approved. |
| X05 | ? | S | [Integrations](https://www.todoist.com/pricing) | Inventory provider-specific actions separately. One calendar cannot stand in for the entire catalog. |
| X06 | ? | S | [Assistant connectors](https://www.todoist.com/pricing) | Compare hosted connectors with the requested local agents. These are different clients. |
| X07 | Biz | S | [Central billing](https://www.todoist.com/pricing) | Seat invoices and subscription changes are outside the proposed private service. |
| X08 | ? | W+S | [Comms](https://www.todoist.com/comms) | Evaluate conversations and threads converted to tasks separately from task comments. |
| X09 | ? | W+S | [Automations beta](https://www.todoist.com/automations) | Evaluate triggers, approvals, run history, AI actions and errors separately from reminders. |
| X10 | ? | S | [Additional MCP services](https://www.todoist.com/pricing) | Comms and Automations endpoints need their own decision if those products enter scope. |

## What 90% would mean with these rows

There are 76 personal, 22 sharing and team, and 10 additional rows. At least 69 personal and 20 team passes meet the two separate 90% thresholds. Pooling the core would require 89 of 98 and could hide team gaps. The broader listed set would require 98 of 108. The 108 rows are a first-pass inventory, not every integration, native client, experiment or commercial policy. Recount after comparing reports. Keep owner requirements such as private duplicate checks, reliable offline edits and reversible splits as separate release conditions.

[Published limits](https://www.todoist.com/help/account-and-billing/plans/usage-limits-in-todoist-e5rcSY) provide useful boundary fixtures. Test 299, 300 and 301 active tasks in one project including subtasks, 20 and 21 sections, and titles around 500 characters. [Plan-level limits](https://www.todoist.com/pricing) include 300 personal projects, 150 personal filters and 100 MB uploads for Pro. Do not impose commercial caps just to match the reference. Test import overflow and home storage limits before choosing caps.

## Migration evidence

| Route | Useful for | What to reconcile |
| --- | --- | --- |
| [Paid ZIP backup](https://www.todoist.com/help/account-and-billing/security/download-or-restore-backups-in-todoist-ywaJeQbN) | Active projects and tasks, dates, descriptions, durations, deadlines, recurring dates and up to 500 comments per task | Omits completed tasks, archived projects and recurrence start dates. Attachment links do not supply file bytes. Verify access before relying on any link. |
| [Individual CSV](https://www.todoist.com/help/account-and-billing/security/import-or-export-a-project-as-a-csv-file-in-todoist-YC8YvN) | Project rows, sections, indentation, priorities and supported schedule fields | Ordinary export omits completed tasks and recurrence start dates. The Sheets alternative can include completions but drops labels, deadlines, comments, attachments and reminders. Do not assume the import field list proves export fidelity. |
| [API](https://developer.todoist.com/api/v1/) | Investigate stable identifiers, active records, reminders, filters, project membership and separate completion queries | Requires separate authorization. Check scopes, pagination, history windows, archived access, file access, and how occurrence history maps to tasks. No promise of full recovery. |

Rehearse only with synthetic data. Include duplicate titles, two projects, a private child, an archived project, an attachment, a completed repeat, a guest, a filter and a timed reminder. Start with an empty disposable destination, disable external sends and invites, count objects and compare parent IDs, access, dates and file contents. Produce a loss report. Repeat the import without increasing counts. Discard the destination to roll back. Keep the source untouched. The approved walkthrough does not authorize migration.
