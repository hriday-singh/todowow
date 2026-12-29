# TodoWow

## Right now

29 December 2026. The [first website priorities and checks](RELEASE.md) are current. Both 90% targets apply long term. The owner is running R04 separately. Wait for the sanitized summary in chat and skip the tab setup instructions in the handover. Then resolve D01 before reviewing the database and sync design. Implementation waits for the remaining decisions and approvals. The [research handover and prompts](handovers/2026-12-29-research.md), [owner decisions](DECISIONS.md), [release plan](RELEASE.md) and [both parity counts](PARITY.md) are current. No implementation yet. The [Stash maintenance prompt](antigravity/STASH-MAINTENANCE.md) is ready for the owner to run separately.

| ID | Priority | Owner | Outcome and check |
| --- | --- | --- | --- |
| D01d | P0 | [TALK] | Confirm where screenshots go and whether the deferred capture work refers to email forwarding. Keep OCR for later. |
| R02 | P0 | [RESEARCH] | Validate scheduling, offline writes, phone alerts, hosting and restore options on actual devices once there is a testable build. Use synthetic fixtures only. |
| R04 | P1 | [YOU] | The owner is handling the [private walkthrough](antigravity/09-private.md) in another session. Use the sanitized result once, in chat only. Do not open Todoist or repeat the walkthrough here. |
| D01 | P0 | [TALK] | After R04 map workflows to [feature IDs](PARITY.md) in chat. Propose first-web milestones and one round of outstanding choices with defaults and consequences. Record only approved decisions and synthetic tests. |
| D02 | P0 | [TALK] | After D01 review the [SQLite model](research/10-server-storage.md), access matrix, occurrence rules, offline conflicts, calendar sync and recovery tests. Get owner approval before design selection. |
| D03 | P0 | [TALK] | Compare about ten real product screens from the [existing references](research/antigravity/07-alternatives.md). Owner chooses the direction. |
| D04 | P0 | [TALK] | Preview ready-made systems from Stash, the local systems report and Better Design. Owner chooses the system and branding. |
| D05 | P0 | [TALK] | After authorization for component work, get owner approval of five or six finished components, then the responsive light and dark showcase before pages. |
| H01 | P0 | [AUTO] | Before installation confirm a local persistent volume and separate backup device. Prove invite-only email sign-in, a disk-loss restore within the one-hour data loss limit and contention tests on the host. |
| W01 | P0 | [AUTO] | Website first. Prove capture, local save, server acknowledgement, cross-device read and completion. Expand into the approved web workflows. |
| W02 | P0 | [AUTO] | Complete all [team workspace checks](RELEASE.md) before the first web release, including guest isolation, revocation and reporting. |
| W04 | P1 | [AUTO] | Verify the five [additional website checks](RELEASE.md#additional-website-checks) for daily capacity, private Ideas in use, overdue review, project aliases and repository binding. |
| W03 | P0 | [AUTO] | Run [Google Calendar tests](research/11-google-calendar.md) for private events, optional two-way task times in a separate calendar and phone reminders alongside PWA alerts. |
| MIG01 | P1 | [AUTO] | Rehearse active work using synthetic data. Verify counts, reruns and rollback. Keep history for later. |
| M01 | P1 | [AUTO] | Verify a local MCP launcher in Codex, Antigravity and Claude against the website service. Test access and retries. |
| S00a | P1 | [YOU] | Run the [Stash maintenance prompt](antigravity/STASH-MAINTENANCE.md) in Stash when ready. Return synthetic results and commit IDs only. No live library changes. |
| S00b | P1 | [TALK] | Before connecting either project, agree the [private lookup and MCP exchange](research/06-stash-review.md) including snapshot freshness, partial outcomes, retries and acknowledgements. |
| S01 | P1 | [AUTO] | After S00b connect private Stash lookup and inbox to /stash. Test duplicate sources, separate tasks, notes, partial review and teammate isolation. |
| PWA01 | P1 | [AUTO] | After web, verify installation, offline relaunch, safe update, sharing, locked-phone alerts and the one-hour summary cutoff. |
| DESK01 | P2 | [AUTO] | After PWA, verify Rust desktop capture, storage, shortcuts, reminders and measured latency on the actual PC. |

## Before real users

Prove backup restoration on an empty system. Test access revocation, lost devices, offline edits after an upgrade, simultaneous edits, recurrence and duplicate alerts. Check accessibility, permission failures and phone behavior. Agree on privacy, data export and operating costs before adding anyone else.
