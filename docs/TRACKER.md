# TodoWow

## Right now

29 December 2026. The [release plan](RELEASE.md) records the whole-product target and all 20 team workflows for the first website release. The [seven decisions](DECISIONS.md) are saved. Next resolve D01 and walk through personal workflows in one signed-in session. No application has been built or scored. The owner handles changes in Stash.

| ID | Priority | Owner | Outcome and check |
| --- | --- | --- | --- |
| R02 | P0 | [RESEARCH] | Validate scheduling, offline writes, phone alerts, hosting and restore options on actual devices once there is a testable build. Use synthetic fixtures only. |
| R04 | P1 | [YOU] | Open Todoist signed in for the [private walkthrough](antigravity/09-private.md). Keep the summary in chat. No export. |
| D01 | P0 | [TALK] | Resolve bundled scoring, initial team visibility, project health calculation, conflict handling, Outlook direction and account type, and the proposed stack. Confirm backup loss tolerance and sign-in before schema approval. |
| D02 | P0 | [TALK] | Review data model, sync rules and recovery tests, then select design direction, system, first components and showcase. |
| W01 | P0 | [AUTO] | Website first. Prove capture, local save, server acknowledgement, cross-device read and completion. Expand into the approved web workflows. |
| W02 | P0 | [AUTO] | Complete all [team workspace checks](RELEASE.md) before the first web release, including guest isolation, revocation and reporting. |
| W03 | P0 | [AUTO] | Prioritize [Outlook Calendar](research/09-outlook.md) for external integration. Test agreed directions, privacy and reconnect behavior. |
| MIG01 | P1 | [AUTO] | Rehearse active work using synthetic data. Verify counts, reruns and rollback. Keep history for later. |
| M01 | P1 | [AUTO] | Verify a local MCP launcher in Codex, Antigravity and Claude against the website service. Test access and retries. |
| S01 | P1 | [AUTO] | Connect private Stash lookup and inbox to /stash. Test duplicate sources, separate tasks, notes, partial review and teammate isolation. |
| PWA01 | P1 | [AUTO] | After web, verify installation, offline relaunch, safe update, sharing, locked-phone alerts and the one-hour summary cutoff. |
| DESK01 | P2 | [AUTO] | After PWA, verify Rust desktop capture, storage, shortcuts, reminders and measured latency on the actual PC. |

## Before real users

Prove backup restoration on an empty system. Test access revocation, lost devices, offline edits after an upgrade, simultaneous edits, recurrence and duplicate alerts. Check accessibility, permission failures and phone behavior. Agree on privacy, data export and operating costs before adding anyone else.
