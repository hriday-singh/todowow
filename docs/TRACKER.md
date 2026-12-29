# TodoWow

## Right now

30 December 2026. Today, List, Board, Calendar, Table, subtasks, private Focus history, screenshot attachments and personal project sharing (W02a) are live locally. The [project sharing handover](handovers/2026-12-30-project-sharing.md) records the passing unit, Chrome, and Better Design checks. Next, complete the remaining W02 team workspace checks (invitation links, team visibility, guest isolation and reporting) after confirming undecided behavior with the owner. The owner still needs to apply [migration 009](../apps/web/migrations/009-attachments.sql) and [migration 010](../apps/web/migrations/010-project-sharing.sql) in order after a backup before using the new build on an existing database. Physical Galaxy tests and a backup destination remain open. See [setup](WEBSITE.md), [decisions](DECISIONS.md), [release plan](RELEASE.md), [architecture](ARCHITECTURE.md) and [parity counts](PARITY.md).

| ID | Priority | Owner | Outcome and check |
| --- | --- | --- | --- |
| R02 | P0 | [RESEARCH] | Validate scheduling, offline writes, phone alerts, hosting and restore options on actual devices once there is a testable build. Use synthetic fixtures only. |
| H01 | P0 | [AUTO] | Before installation confirm a local persistent volume and separate backup device. Prove invite-only email sign-in, a disk-loss restore within the one-hour data loss limit and contention tests on the host. Reproduce the SQLite lock seen during simultaneous synthetic enrollment. |
| W01 | P0 | [AUTO] | Follow the [website milestones](RELEASE.md#website-milestones). List, Board, built-in Calendar, and Table are wired live. Prove Quick Add, Wispr Flow text, local save, server acknowledgement, cross-device read and completion. Task and project screenshot checks passed locally in W01j. Expand into the approved web workflows. |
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
