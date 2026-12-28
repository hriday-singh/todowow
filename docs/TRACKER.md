# TodoWow

## Right now

29 December 2026. All eight public briefs are compared in the [feature cross-reference](research/08-parity-review.md) and [technical comparison](research/07-comparison.md), including the [Stash review](research/06-stash-review.md). Next resolve the owner questions and confirm personal workflows during the signed-in read-only walkthrough. No implementation score exists. Stash implementation stays with the owner. Website first, installed PWA second and Windows Rust desktop third.

| ID | Priority | Owner | Outcome and check |
| --- | --- | --- | --- |
| R02 | P0 | [RESEARCH] | Validate scheduling, offline writes, phone alerts, hosting and restore options on actual devices once there is a testable build. Use synthetic fixtures only. |
| R04 | P1 | [YOU] | Open Todoist signed in for one read-only walkthrough. Confirm anonymized patterns. Decide migration separately. |
| D01 | P0 | [TALK] | Resolve remaining questions together. Approve scope, exclusions, parity measure, milestones and technical choices before implementation. |
| D02 | P0 | [TALK] | Review data model, sync rules and recovery tests, then select design direction, system, first components and showcase. |
| W01 | P0 | [AUTO] | Website first. Prove capture, local save, server acknowledgement, cross-device read and completion. Expand into the approved web workflows. |
| M01 | P1 | [AUTO] | Deliver the MCP installer against the shared task service at the agreed website milestone. Verify all three clients, scope enforcement and retries. |
| S01 | P1 | [AUTO] | Connect private Stash lookup and inbox to /stash. Test duplicate sources, separate tasks, notes, partial review and teammate isolation. |
| PWA01 | P1 | [AUTO] | After web, verify installation, offline relaunch, safe update, sharing and real locked-phone notifications. |
| DESK01 | P2 | [AUTO] | After PWA, verify Rust desktop capture, storage, shortcuts, reminders and measured latency on the actual PC. |

## Before real users

Prove backup restoration on an empty system. Test access revocation, lost devices, offline edits after an upgrade, simultaneous edits, recurrence and duplicate alerts. Check accessibility, permission failures and phone behavior. Agree on privacy, data export and operating costs before adding anyone else.
