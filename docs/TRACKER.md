# TodoWow

## Right now

29 December 2026. The website now opens on **Today** with scheduling (`006-scheduling.sql`): planned dates, floating and fixed IANA time zones, DST gap and fold handling, durations, independent hard deadlines, recurring schedules with occurrence deduplication, durable reminder instances, C34 completion-versus-reschedule pausing, daily capacity, overdue bulk rescheduling, and **Upcoming** (including unscheduled duration estimates), alongside the unified workspace (`005-workspace.sql`) with Inbox, nested personal projects, sections, personal and explicit shared domain labels, full task details, per-field conflict merges, deletion recovery without auto-restore, and restricted shared projects with offline revocation purging. See [local setup](WEBSITE.md), [checks](ARCHIVE.md), and the [decisions](DECISIONS.md). Next is `W01g`: live List, Board, built-in Calendar, remembered layout per view, and four-level collapsible subtasks. No installation yet. Real Galaxy tests and a backup destination remain open. See the [release plan](RELEASE.md), [architecture](ARCHITECTURE.md), and [parity counts](PARITY.md).

| ID | Priority | Owner | Outcome and check |
| --- | --- | --- | --- |
| R02 | P0 | [RESEARCH] | Validate scheduling, offline writes, phone alerts, hosting and restore options on actual devices once there is a testable build. Use synthetic fixtures only. |
| H01 | P0 | [AUTO] | Before installation confirm a local persistent volume and separate backup device. Prove invite-only email sign-in, a disk-loss restore within the one-hour data loss limit and contention tests on the host. |
| W01g | P0 | [AUTO] | Wire live List, Board (group by section, domain label, or priority with phone swipe), built-in Calendar (Day, Week, Month, time-blocking), remembered layout per view, and four-level collapsible subtasks. |
| W01h | P0 | [AUTO] | Add live Table view with phone detail sheet plus Focus Timer and Stopwatch with private per-task session history. |
| W01 | P0 | [AUTO] | Follow the [website milestones](RELEASE.md#website-milestones). List, Board and built-in Calendar first, then Table immediately afterward. Prove Quick Add, Wispr Flow text, local save, server acknowledgement, cross-device read and completion. Check [screenshot attachments and access](RELEASE.md#behavior-checks-agreed-on-29-december). Expand into the approved web workflows. |
| W02 | P0 | [AUTO] | Complete all [team workspace checks](RELEASE.md) before the first web release, including guest isolation, revocation and reporting. |
| W04 | P1 | [AUTO] | Verify the five [additional website checks](RELEASE.md#additional-website-checks) for daily capacity, private Ideas in use, overdue review, project aliases and repository binding. |
| W03 | P2 | [TALK] | Skip further [Google Calendar sync](research/11-google-calendar.md) if PWA01 passes. Only consider it after investigating and retesting failures. |
| MIG01 | P1 | [AUTO] | Rehearse active work using synthetic data. Verify counts, reruns and rollback. Keep history for later. |
| M01 | P1 | [AUTO] | Verify a local MCP launcher in Codex, Antigravity and Claude against the website service. Test access and retries. |
| S00a | P1 | [YOU] | Run the [Stash maintenance prompt](antigravity/STASH-MAINTENANCE.md) in Stash when ready. Return synthetic results and commit IDs only. No live library changes. |
| S00b | P1 | [TALK] | Before connecting either project, agree the [private lookup and MCP exchange](research/06-stash-review.md) including snapshot freshness, partial outcomes, retries and acknowledgements. |
| S01 | P1 | [AUTO] | After S00b connect private Stash lookup and inbox to /stash. Test selection across pages, queue, dismiss and Undo, private URLs until shared, duplicate sources, separate tasks, notes, partial review and teammate isolation. |
| PWA01 | P0 | [AUTO] | After web, prioritize the [three-day Galaxy alert test](RELEASE.md#galaxy-alert-test) and separate outage checks. Verify installation, offline relaunch, safe update and sharing. |
| DESK01 | P2 | [AUTO] | After PWA, verify Rust desktop capture, storage, shortcuts, reminders and measured latency on the actual PC. |

## Before real users

Prove backup restoration on an empty system. Test access revocation, lost devices, offline edits after an upgrade, simultaneous edits, recurrence and duplicate alerts. Check accessibility, permission failures and phone behavior. Agree on privacy, data export and operating costs before adding anyone else.
