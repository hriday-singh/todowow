# What to carry into TodoWow

29 December 2026 · Planning review of the saved [Codex research](README.md) and [Antigravity reports](07-comparison.md). The [owner decisions](../DECISIONS.md) take precedence. No account observations belong here.

**Update after owner review, 29 December.** The [release plan](../RELEASE.md) now records the long-term target, exclusions, five first-web additions and accepted behavior. The scenarios and options below preserve the earlier comparison. The owner is handling R04 separately.

## The 90% target has very little room for platform gaps

Codex wrote 108 checks. Antigravity grouped the product into 114 active rows and six retired rows. The [cross-reference](08-parity-review.md) maps the overlap. Its 82 targets and four adaptations describe intent. Neither study tested a TodoWow build. The [register](../PARITY.md) requires **103 rows and 225 independent outcomes**, allowing 11 row misses and 24 outcome misses. All 114 rows and 249 outcomes remain untested.

Here is one way to see the constraint. Each line carries the previous omissions forward and assumes every other test passes. These are ceilings. Only the first line is a permanent exclusion by explicit choice. The seven platform gaps are a scenario, and some later lines describe work outside the current plan.

| Cumulative assumption | Most strict rows possible | Most outcomes possible |
| --- | ---: | ---: |
| Wispr supplies text. Omit in-app audio and voice shortcuts (PLT-03, PLT-04, NAT-03). | 111 | 246 |
| Also leave geofences, full-screen alarms, Android widgets and shortcuts, watches and Apple features open (REM-03, REM-04, NAT-04, NAT-05, NAT-07–09). | 104 | 229 |
| Deliver both Google outcomes. Leave both Outlook outcomes open (REM-06). | 103 | 227 |
| Deliver local health and the assignment widget. Conservatively leave the original health outcome open for the AI difference (COL-16). | 102 | 226 |
| Pass all account checks except independent SOC 2 evidence (ADM-04). | 101 | 225 |
| Also omit billing and commercial plan transitions (ADM-01, ADM-03). | 99 | 219 |

The fourth line already misses the strict target by one row. Even if local health earns the independent explanation outcome, the strict row stays open. In the last scenario at least **four whole rows and six outcomes** would have to come back, assuming every other check passes. Missing the integration directory alone could cost another 12 outcomes. A CLI, email capture, public projects, extensions, company discovery, assisted extraction, other importers and companion chat are also real work. A local MCP launcher earns no CLI credit.

**Recommendation.** Keep both targets visible throughout delivery. Treat the [website release checks](../RELEASE.md) as a separate commitment. Use the private review to rank useful gaps before committing to additional platforms. Do not add billing or voice capture merely to change a score. If the practical scope falls short, report the shortfall. No denominator changes or scope additions are assumed.

## What the two passes change for a user

| Situation | Finding and recommended behavior | Evidence to keep |
| --- | --- | --- |
| A dictated paragraph contains several actions | Keep one editable draft. Suggest a split for numbered items or clear line breaks. Preview destinations, preserve the exact text and undo the batch without erasing a later collaborator edit. A spoken project name can match two projects. | [Codex V01–V07, V17](03-capture.md) · [Antigravity capture](antigravity/06-capture.md) · CAP-01–04, SCH-08 |
| A reel mentions three tools | The Stash investigation found that saving the first card can mark the source triaged. Resume the two remaining candidates after interruption. Preserve each private note, even for the same link. Keep the task independent. An old snapshot needs a recheck. | [Stash findings](06-stash-review.md) · [Codex V08–V16](03-capture.md) · S01, outside parity |
| A Monday repeat gets completed on Tuesday | Schedule-based repetition goes back to Monday. Completion-based repetition moves to Tuesday. Keep the deadline independent. Two offline completions of the same occurrence should advance it once. A retry of one completion is a separate test. | [Codex C07–08, C17–28, C34](02-reliability.md) · [Antigravity dates](antigravity/02-dates.md) · SCH-02–08, HIS-01 |
| A device reconnects after removal and a new invitation | Check current membership and the original grant before replay. Purge the old shared drafts and cached content without export. Keep personal changes. A fresh invitation starts with current authorized data. Ordinary same-field conflicts preserve both versions. | [Sync comparison](05-sync-review.md) · [Antigravity sync](antigravity/03-sync.md) · PLT-01, COL-20 |
| A team moves a project | Preview who will gain access and how children will be organized. Test the admin-only move back. Repeat permission checks on search, links, files, reports, reminders and MCP. A total can disclose a hidden task. | [Inventory and migration](antigravity/01-parity.md) · [team checks](../RELEASE.md) · COL-01–20 |
| An agent retries after losing a reply | One operation should have one effect. Two deliberate identical titles can be separate tasks. Use the approved local clients and the same project checks as the website. Keep private Stash access separate. | [Codex launcher](03-capture.md) · [Antigravity MCP](antigravity/05-mcp.md) · PLT-11–12, M01 |
| Calendar and phone both remind | Keep ordinary meetings private and read-only. Opt in separately to task blocks. Test a lost response, a conflicting time change and a deleted block. Google and Samsung may each alert alongside TodoWow. At 59 and 60 minutes late, dispatch only the latest relevant alert. At 61 minutes summarize older relevant misses once. | [Google checks G01–07](11-google-calendar.md) · [phone tests](antigravity/04-phone.md) · REM-01–06 |
| A server disk fails | Check the age of the last restorable off-host copy including attachments. A 30-minute snapshot interval is a proposal. If transfers fail, a restore can lose more than an hour of acknowledged work. Keep external access closed until later removals are reconciled. Device-only edits need separate protection. | [SQLite and recovery](10-server-storage.md) · [sync review](05-sync-review.md) · H01 |
| Active work moves over | CSV and ZIP can lose recurrence starts, completed records and attachment contents. Check labels, saved filters, hierarchy, assignees and reminders independently. Quarantine uncertain memberships. Rehearse reruns and rollback with invented data and external sends off. | [Codex migration evidence](01-inventory.md) · [Antigravity fidelity matrix](antigravity/01-parity.md) · MIG01 |

## Ideas worth testing

The [Codex options](04-options.md) and [Antigravity alternatives](antigravity/07-alternatives.md) overlap on daily capacity and blockers. The ranking below is provisional. None has been observed in the private account.

1. **Ideas in use.** Find five references with active tasks among fifty saved items. Keep the view private. Drop the extra view if a saved filter answers the same question.
2. **Today total.** Show “4 hours planned, 3 tasks without estimates.” This helps only if people enter durations. Leave automatic rescheduling out of the experiment.
3. **Overdue review.** Preview a batch of changes, distinguish a single repeat from a series change and leave deadlines intact. Include individual, selected and all-item actions.
4. **Repo shortcut.** Bind a local checkout to an explicit project and return its link. Test two projects with identical names. Keep local paths off the server.
5. **Ready now and Someday.** Try labels first. A real dependency needs access to both ends, and a deferred task needs a clear rule for resurfacing. Add either only if the simple version fails a real workflow.

## How to finish planning

1. **R04, private walkthrough.** Use [one confirmed source](../antigravity/09-private.md). Keep the sample, observations, unknowns and friction in chat only. A mixed or unavailable view says nothing about usage. Map only approved decisions and synthetic tests back to the project.
2. **D01, reconstruction.** In one round after R04, settle the must-preserve workflows, useful gaps, first-web milestones and extras. Address the remaining behavior choices below where they affect scope. No changes to full team delivery, sign-in, Google, local agents, recovery objective or the delivery order.
3. **D02, architecture.** After scope approval, review the data model, access matrix, grant changes, occurrence identity, conflict resolution, calendar reconciliation and recovery together. Use the [SQLite plan](10-server-storage.md) in place of historical PostgreSQL proposals. Prove each rule with synthetic failure cases before relying on it.
4. **Design approvals.** After architecture review, compare about ten real product screens using the saved references. The owner chooses a direction, then a ready-made system from live previews using Stash, the local ready-made systems report and Better Design, then five or six finished components. Review the responsive light and dark showcase before pages. Existing reference lists provide candidates only. No implementation is authorized here.
5. **Delivery.** Website first, including the complete restricted-by-default team workspace. Installed Chrome PWA second, with offline relaunch, sharing and S23 FE alert checks. Windows 11 Home Rust app third. Benchmark the shared UI and capture window before choosing whether to keep one warm. [Windows comparison](antigravity/08-rust.md) and [benchmark plan](04-options.md) contain targets only.

### Remaining choices for D01 and D02

| Topic | Suggested starting point | Consequence to weigh |
| --- | --- | --- |
| Repeats and travel | Single-occurrence moves and month-end anchors are settled. Consider explicit zones, clock corrections and a separate skip action. | A series edit changes future dates. The studies disagree on how to shift a nonexistent time. A 02:30 local time in a one-hour gap could become 03:00 or 03:30. Decide before saving the rule. |
| Capture and Undo | Default to a private link capture with an optional task. Suggest explicit splits and guard Undo against changed children. | Cross-device Undo retains original text longer. Decide retention. Personal project aliases are included. |
| Calendar and alerts | Start with timed personal tasks with durations and generic titles. Unlinking on deletion is settled. Try a calendar alert ten minutes before and a PWA alert at start. | Including shared assignments copies details to another system. A stale block may still notify during an outage. Offsets and deletion behavior are proposals. |
| Conflicting actions | Deletion keeps an authorized edit recoverable. Decide how to handle completion against rescheduling. Require current access to recover or resolve. | Automatic resurrection can bring back deliberately removed work. Replaying completion against a new occurrence can skip work. |
| Outages and files | Online agent writes and a configurable 25 MB per file are settled. Test ordinary local edits through restart and upgrade. Choose the backup destination and transfer monitoring before installation. | Offline agent writes add another queue. Large files affect local storage and the time needed to produce a verified copy. |

No account, host, phone, export, integration or performance tests were part of this review. The saved research documents describe what to test. The [tracker](../TRACKER.md) records the next approval.
