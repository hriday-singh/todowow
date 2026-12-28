# What changed after the second research pass

29 December 2026 · Planning only · [Confirmed decisions](../DECISIONS.md)

The main open choice is where agents run. An agent on a PC can launch a small local adapter to the home API. A cloud client that cannot start that process needs a reachable remote endpoint. Both can use the same task service, permissions and retry rules. No client settings were changed.

## Findings by brief

| Report | What to carry forward | What is still a proposal |
| --- | --- | --- |
| [02 Dates](antigravity/02-dates.md) | 32 scenarios. Keep recurrence anchor, occurrence identity, date, time, deadline, duration and alert rules separate. A retry and two offline devices completing the same occurrence require different checks. | Match the documented 24-hour duration entry limit initially. Test the second month after 31 January, leap years and late or manually moved repeats separately. |
| [03 Sync](05-sync-review.md) | Keep durable edits outside replaceable UI caches. Protect against missed changes from concurrent commits. | Test a small PostgreSQL feed first. No performance claim until measured. |
| [04 Phone](antigravity/04-phone.md) | 12 real-device test cards. Both studies support a home scheduler with the browser push service. Recheck current status before sending. | Keep notification text generic. In the first experiment send just the latest still-relevant ordinary alert up to an hour late, then summarize older misses. Confirm the exception for deadlines. |
| [05 MCP](antigravity/05-mcp.md) | 10 integration scenarios. One backend should check grants and current project access for every agent. Agent setup must work before desktop ships. | Choose one transport to test first. Client negotiation, package versions and actual install friction need verification. |
| [06 Capture](antigravity/06-capture.md) | 18 synthetic cases. Retain original text on split and support Undo. Keep one note per capture even when a link already exists. | Suggest a private capture with optional separate task. Show ambiguous project names for correction. Keep transcription out. |
| [07 Alternatives](antigravity/07-alternatives.md) | 11 product references. Both studies found value in a daily time budget and showing blocked tasks. | Test a day total from durations before building a scheduler. A separate Someday view is optional. Product links still need visual review. |
| [08 Windows](antigravity/08-rust.md) | 12 lifecycle topics. Both studies favor trying Tauri with bundled UI and Rust-managed local storage first. | Compare a hidden capture window with opening on demand. Measure memory, typing latency and focus return with Wispr Flow before considering a second toolkit. |

## Differences that matter

**Dates.** A daily task due yesterday produces the same next day for both recurrence anchors. It cannot distinguish the rules. Use a weekly task completed one day late instead. Then test moving a single occurrence separately from changing the series. [Todoist recurrence guide](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) and [completion guide](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP) cover different parts of this behavior. An API field accepting a number does not prove the UI supports it. Use the [duration guide](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d) as the reference for entry. Add native [urgent reminders](https://www.todoist.com/help/todoist/features/add-an-urgent-reminder-in-todoist-WeBYdY5ra) to the gap review. Do not count a normal web notification as an alarm.

**Phone alerts and sharing.** The phone brief would send individual late alerts for up to 24 hours. The original study suggested one hour. An outage with twenty overdue reminders is the deciding test. Match message expiry to the time the alert remains useful. A queued message can already be outside our control. [Web Push delivery](https://www.rfc-editor.org/rfc/rfc8030). For [Android sharing](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target), test POST with text and URL into a private editable draft so notes stay out of navigation URLs. Verify installed, offline and signed-out cases on the S23 FE. Do not add media uploads just for sharing.

**MCP.** The initial [launcher proposal](03-capture.md) serves local clients without exposing a separate public MCP endpoint. The remote proposal helps cloud clients and reduces per-machine installation, but requires remote pairing and external reachability. Try local first if all clients can run it. Test remote first if a cloud connector is required. Do not build both upfront. Check [Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), [Claude Code](https://code.claude.com/docs/en/mcp), [Claude Desktop](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) and [Antigravity](https://antigravity.google/docs/mcp/?tab=ide) separately. Do not deduplicate tasks by title and a 24-hour window. Reuse the operation ID for a retry. Two deliberate tasks with identical text must remain possible.

**Stash.** The MCP brief proposes pull and acknowledgement. The [separate Stash investigation](06-stash-review.md) also needs an owner-only snapshot refresh for phone lookups while the PC sleeps. Keep refresh separate from acknowledgement so a failed map transfer cannot erase a successful review. A source marked triaged cannot prove all candidates finished. Rehearse capture cases 12–14 together. Interrupt after one card, resume only outstanding candidates and refuse an outdated acknowledgement from another reviewer.

**Windows and design.** The original 150 ms and proposed 120 ms warm capture p95 figures are targets only. Compare on the same Windows 11 Home PC with the same release build, local dataset and input method. Keep website components usable at 320 CSS pixels, split-window widths and high zoom. The references do not replace design-system selection, live previews or owner approval.

## Verification limits

Checked the report structure and case counts, representative calendar calculations and selected official sources. No claim of exhaustive link verification, live Todoist observation, package compatibility, device delivery or desktop benchmarks. The feature inventory comparison and the read-only account walkthrough remain separate inputs before final scoring.
