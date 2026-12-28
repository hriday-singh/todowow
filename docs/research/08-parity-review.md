# Todoist scope comparison · 29 December 2026

Both studies are complete. No software has been built or scored. [Antigravity inventory](antigravity/01-parity.md) · [First inventory](01-inventory.md) · [Other research findings](07-comparison.md)

## What the numbers mean

Antigravity marked work it would target, adapt or defer. Its counts are a proposed roadmap. A feature can be targeted without being approved or tested. The first inventory instead defined 108 candidate checks without predicting a pass rate. Adding or averaging those totals would double-count the same work.

| Antigravity grouping | Proposed target or adaptation | Gaps | Minimum for 90% | Implication |
| --- | --- | --- | --- | --- |
| Personal | 63 of 72 (87.5%) | 9 | 65 | Two more outcomes if all proposed work ships |
| Sharing and team | 19 of 20 (95%) | 1 | 18 | One above the threshold |
| Combined core | 82 of 92 (89.1%) | 10 | 83 | One more outcome, but personal coverage could still fall short |
| Other active surfaces | 4 of 22 (18.2%) | 18 | 20 | Includes separate products, administration and native platforms |
| All active rows | 86 of 114 (75.4%) | 28 | 103 | A materially larger product |
| Retired | 6 listed separately | — | — | Keep for migration context only |

**Recommendation pending the owner’s answer.** Score personal and team outcomes separately. Require every essential owner workflow, including offline durability, private Stash access, Wispr Flow text with Undo and agent permissions, regardless of the percentages. Keep extra surfaces visible. If inbound email matters, [email to a project and email to an existing task](https://www.todoist.com/help/todoist/features/forward-emails-to-todoist-JPJ1V339) are two real outcomes. Under this grouping they would raise the proposed personal scope to 65 of 72. Do not add email or a vendor solely to meet a number.

The counts remain provisional. For example, PLT-12 bundles an MCP server with a separate CLI and ADM-04 bundles account security with compliance. A working MCP server cannot earn CLI credit. Likewise the Windows application is essential here even though NAT-01 and NAT-02 sit outside the proposed core. Split bundled outcomes and agree which adaptations count before fixing a denominator. A plan-limit difference is not another feature.

## What the comparison adds

| Area | Specific check missing or too broad in the original list |
| --- | --- |
| Capture | Customize Quick Add and confirm hidden actions stay reachable. Check [non-completable headers](https://www.todoist.com/help/todoist/features/create-an-uncompletable-task-in-todoist-QxQosZuF) separately from sections. |
| Organization | Distinguish project comments from task comments. Apply a [setup containing projects, filters and labels](https://www.todoist.com/help/todoist/features/use-todoist-setup-templates-bL0Jkmbwo) and report partial failures. |
| Sharing | Check auto-accept preferences, sending a reminder to someone else and saving shared view defaults. Keep private notes and Stash history out of every project move. |
| Project transfers | [Moving a personal parent project](https://www.todoist.com/help/todoist/teams/move-a-personal-project-to-your-team-B2boCmG9C) can flatten its children into a team folder. [Moving back requires a team admin](https://www.todoist.com/help/account-and-billing/teams/teams-faq-lQhBHo0y6). Test an unauthorized reverse move and show the destination audience before transfer. |
| Reminders | [Urgent alarms](https://www.todoist.com/help/todoist/features/add-an-urgent-reminder-in-todoist-WeBYdY5ra) are a distinct native capability. A Chrome notification is insufficient proof. |
| Migration | Add [support-requested JSON export](https://www.todoist.com/help/todoist/get-started/open-the-files-in-your-todoist-data-export-b47s6GboN) to the CSV, backup and API comparison. Verify actual contents before asserting file bytes, history depth, folders or filters. Do not request or download it during the read-only walkthrough. |
| First-pass strengths | Keep explicit tests for inaccessible task links, revoked guest access to files, child project privacy, archived home views, occurrence-specific Undo, denied writes and both calendar directions. |

### Documentation differences to keep visible

- The [duration article](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d) explicitly allows an estimate without a date. Prefer it over the broader glossary. A report screen and an API event list can expose different subsets. Test them independently.
- [Table layout guidance](https://www.todoist.com/help/todoist/features/use-the-table-layout-in-todoist-WHCRjI3af) describes a mobile list fallback and a shared default. The second study found different Android release notes. Verify the actual installed client when available. A native Android app and the planned Chrome PWA are different test targets.
- Disputed tier labels for themes, forwarding, folders, People and templates affect reference availability. A single signed-in account establishes only that account's behavior. Leave other tiers unverified. Do not build subscription restrictions into the private app.
- The source count, IDs, gap arithmetic and selected feature claims were checked. The integration provider census, every linked page, private account and export contents were not independently verified. No report authorizes a vendor, credential, deployment or migration.

## Cross-reference for all 114 active rows

The third column points to the closest first-pass checks, including partial overlaps. “Separate check” means there was no clear dedicated equivalent. The 23 such rows are not automatically additional scope. Target, Adapted and Gap reproduce the independent agent’s proposed treatment. They are not owner decisions. See RET-01 through RET-06 in the source report for the retired ledger.

| Antigravity ID | Behavior | First inventory | Proposal |
| --- | --- | --- | --- |
| CAP-01 | Quick Add inline token syntax | P02, P04, P05, P23 | Target |
| CAP-02 | Smart date recognition toggle and token disregard | P03 | Target |
| CAP-03 | Quick Add customization | Separate check | Target |
| CAP-04 | Multi-line paste to split into tasks or sub-tasks | P06 | Adapted |
| CAP-05 | Attach files during task creation or paste file into project | P21 | Target |
| CAP-06 | Inbox default capture and triage | P01 | Target |
| CAP-07 | Forward email to project or Inbox | P72 | Gap |
| CAP-08 | Forward email to existing task as comment | Separate check | Gap |
| TSK-01 | Task CRUD and full Task View | P08, P09 | Target |
| TSK-02 | Complete, uncomplete, duplicate, move, and delete tasks | P14, P15, P16, P17 | Target |
| TSK-03 | Uncompletable task header (`* ` prefix) | Separate check | Target |
| TSK-04 | Rich Markdown and inline text formatting | P10 | Target |
| TSK-05 | Emoji insertion and keyboard emoji picker | P10 | Target |
| TSK-06 | Four-level priorities (`p1` to `p4`) | P11 | Target |
| TSK-07 | Nested sub-tasks (up to 4 indent levels) | P13 | Target |
| TSK-08 | Sub-task expansion across views and board cards | P13, P62 | Target |
| TSK-09 | Bulk multi-select actions | P18 | Target |
| TSK-10 | Task comments and file attachments | P20, P21 | Target |
| ORG-01 | Personal projects CRUD, icon, description, archive | P48, P51 | Target |
| ORG-02 | Personal sub-projects hierarchy | P49 | Target |
| ORG-03 | Project sections CRUD, descriptions, collapse, archive | P50 | Target |
| ORG-04 | Project-level comments and attachments | Separate check | Target |
| ORG-05 | Personal and shared labels CRUD | P12 | Target |
| ORG-06 | Favorites pinning and ordering | P52 | Target |
| ORG-07 | Pre-made and custom personal templates | P53 | Target |
| ORG-08 | In-place template editor, CSV upload, and Build with MCP | P53, P73, P76 | Target |
| ORG-09 | Setup templates (multi-project/filter/label bundles) | Separate check | Target |
| SCH-01 | Natural language scheduling and date shortcuts | P26 | Target |
| SCH-02 | Floating time (default) vs Fixed timezone time | P26, P69 | Target |
| SCH-03 | Recurring dates (`every` vs `every!`, bounds, commas, holidays) | P30, P31, P32, P33, P35 | Target |
| SCH-04 | Single-occurrence reschedule/postpone vs series edit vs Complete forever | P29, P34, P36 | Target |
| SCH-05 | Reset sub-tasks on recurring parent completion | P37 | Target |
| SCH-06 | Task durations (up to 24h, with or without date) | P27 | Target |
| SCH-07 | Task deadlines (`{date}` hard cutoff) | P28 | Target |
| SCH-08 | Ephemeral Undo (`Ctrl/Cmd+Z` toast) | P36 | Target |
| VIW-01 | Today view | P42 | Target |
| VIW-02 | Upcoming view | P43 | Target |
| VIW-03 | List layout | P60 | Target |
| VIW-04 | Board layout (Kanban) | P62, T18 | Target |
| VIW-05 | Calendar layout (time blocking) | P44, P63, T18 | Target |
| VIW-06 | Table layout | P64, T18 | Target |
| VIW-07 | Display sorting, grouping, and view-option persistence | P60, P61 | Target |
| VIW-08 | Custom filters and query grammar | P57, P58, P59 | Target |
| VIW-09 | Global search and Quick Find (`Ctrl/Cmd+K`) | P55 | Target |
| VIW-10 | Completed task search | P56 | Target |
| REM-01 | Automatic reminders on timed tasks | P38 | Target |
| REM-02 | Custom and recurring reminders (`!` shortcut) | P39, P40 | Target |
| REM-03 | Location-based geofence reminders | X02 | Gap |
| REM-04 | Urgent full-screen alarm reminders | Separate check | Gap |
| REM-05 | Notification center and mobile reminder snooze | P41 | Target |
| REM-06 | Two-way Google & Outlook Calendar integration | P45, P46 | Target |
| REM-07 | One-way iCal subscription feeds | P47 | Target |
| HIS-01 | Completed task history and recurring receipts | P56, P65 | Target |
| HIS-02 | Reporting / Activity log and Markdown export | P65 | Target |
| HIS-03 | Productivity view, daily/weekly goals, and Karma | P67 | Target |
| HIS-04 | User status and Pause Karma | P67 | Target |
| HIS-05 | Personal Project Insights | P66 | Target |
| HIS-06 | Sidebar, mobile 5-tab bar, Home view, themes, and app icons | P54, P68, P25 | Target |
| HIS-07 | Full keyboard navigation, keyboard drag-and-drop, and Print | P23 | Target |
| HIS-08 | Mobile touch gestures and accessibility | P25 | Target |
| PLT-01 | Offline read/write and reconnect sync | P22 | Adapted |
| PLT-02 | Deep web URLs and `todoist://` URL schemes | P19 | Target |
| PLT-03 | In-app audio comment recording | Separate check | Gap |
| PLT-04 | Ramble real-time voice-to-tasks dictation | X01 | Gap |
| PLT-05 | Task Capture Assist (text, image, document AI extraction) | P07 | Gap |
| PLT-06 | Todoist Assist (Filter Assist & Email Assist) | X04 | Gap |
| PLT-07 | Automatic and manual daily ZIP backups | P74 | Target |
| PLT-08 | Project CSV export and import | P73 | Target |
| PLT-09 | GDPR / Personal Data JSON export | Separate check | Target |
| PLT-10 | First-party importers (Microsoft To Do & Apple Reminders) | Separate check | Gap |
| PLT-11 | Unified API v1 (REST + `/sync`, OAuth, Webhooks) | P75 | Target |
| PLT-12 | Official MCP server and CLI (`@todoist/cli`) | P76 | Adapted |
| COL-01 | Personal project sharing | T01, T02 | Target |
| COL-02 | Team workspace overview, preview, and join | T06, T07 | Target |
| COL-03 | Team-visible vs Restricted team projects | T08 | Target |
| COL-04 | Team roles and permissions matrix (Admin, Member, Guest) | T10, T11 | Target |
| COL-05 | Team and project invitations (email, link, whole team) | T01 | Target |
| COL-06 | Auto-accept project invites preference | Separate check | Target |
| COL-07 | Guest management and Prohibit external guests | T11, T22 | Target |
| COL-08 | Team default project access and default collaborators | T09 | Target |
| COL-09 | Single-DRI task assignment, bulk assign, and Assigned tab | T03, T15 | Target |
| COL-10 | Assigned reminders to collaborators | Separate check | Target |
| COL-11 | Collaborative comments, `@mentions`, and notification chain | T04, T05 | Target |
| COL-12 | Shared project view defaults (`Save for everyone`) | Separate check | Target |
| COL-13 | Shared team filters with membership scoping | T16 | Target |
| COL-14 | Team activity and Reporting | T19 | Target |
| COL-15 | People Tab and workload drill-down | T13, T15 | Target |
| COL-16 | Advanced Team Project Insights (AI Health + Assigned widget) | T20, T21 | Gap |
| COL-17 | Team project folders and team project sorting | T14 | Target |
| COL-18 | Shared team templates | T17 | Target |
| COL-19 | Move project between Personal and Team workspace | Separate check | Target |
| COL-20 | Access removal, leaving, and team project deletion | T12 | Target |
| ADM-01 | Centralized team billing, seat proration, and Pro credit conversion | X07 | Gap |
| ADM-02 | Corporate team domain linking and Team Discovery | Separate check | Gap |
| ADM-03 | Trials, downgrade freezing, and Pro Legacy plan gating | X07 | Gap |
| ADM-04 | Account auth, TOTP 2FA, session revocation, and SOC 2 compliance | P70, P71 | Target |
| EXP-01 | Todoist Automations (Beta) | X09, X10 | Gap |
| EXP-02 | Public projects (Experimental) | Separate check | Gap |
| EXP-03 | Drag tasks/projects out into new desktop windows (Experimental) | Separate check | Gap |
| EXP-04 | Custom Task Capture extraction instructions (Experimental) | P07 | Gap |
| EXP-05 | Experimentalists program and feature flag opt-in | Separate check | Gap |
| EXT-01 | In-app Todoist UI Extensions (Adaptive Cards + Bridges) | X05 | Gap |
| EXT-02 | Official Browser Extensions (Chrome & Gmail, Edge, Firefox, Safari) | Separate check | Gap |
| NAT-01 | Desktop Global Quick Add & Show/Hide hotkeys | P24 | Target |
| NAT-02 | Desktop Multi-Windows, Float on top, Startup, Task count badge | Separate check | Target |
| NAT-03 | Desktop Global Ramble shortcut | X01 | Gap |
| NAT-04 | Android Home Widgets, Quick Settings Tile & Home Shortcuts | X03 | Gap |
| NAT-05 | Wear OS smartwatch app & Ramble on Wear OS | Separate check | Gap |
| NAT-06 | Mobile Share Sheet capture (links/files) & Dynamic Add drag button | P25 | Adapted |
| NAT-07 | iOS/iPadOS Widgets, Control Center Controls, Context Menus, Quick Note, Live Text | Separate check | Gap |
| NAT-08 | Siri voice integration & Apple Shortcuts | Separate check | Gap |
| NAT-09 | Apple Watch (watchOS) app & voice capture | Separate check | Gap |
| CMP-01 | Todoist Comms (companion team chat product) | X08, X10 | Gap |
| INT-01 | Third-party Integration Directory (12 families / 149 listed providers) | X05, X06 | Gap |
