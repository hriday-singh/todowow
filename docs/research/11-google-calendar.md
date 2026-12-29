# Google Calendar and Galaxy reminders · 29 December 2026

**Conditional fallback, W03 · P2.** The built-in Calendar ships in website milestone 1 without Google. First run the [three-day Galaxy alert test](../RELEASE.md#galaxy-alert-test). If it passes, skip further sync work. Investigate and retest failures before considering Google. The remainder describes a possible fallback using one account and a separate TodoWow calendar. No connection or implementation is authorized.

## Two independent settings

**Show calendar events.** Display events from the selected calendars in Today and Upcoming for the linked user only. Treat ordinary meetings as read-only. Keep titles, attendees, descriptions, times and counts out of team views, agents, Stash, exports to collaborators and notification text. The [Google scope list](https://developers.google.com/workspace/calendar/api/auth) distinguishes calendar listing and event reads. Start with owned calendars where sufficient. Selection in the app can be narrower than the Google grant. Explain this before consent.

**Sync task times.** Only after opt-in, create a separate calendar under that account. Use [calendar.app.created](https://developers.google.com/workspace/calendar/api/auth) for writes to app-created calendars. Enforce the expected account, calendar and event mapping as well. Avoid write access to existing calendars. Keep calendar consent independent of signing in to TodoWow.

- Proposed default for the first test is timed personal tasks with a duration and a generic event title. Avoid exporting private notes, links, participants or shared task details. Add assigned shared work only with an explicit sharing policy.
- Link each occurrence to one event with a [stable Google-compatible ID](https://developers.google.com/workspace/calendar/api/guides/create-events). An ambiguous create failure must reconcile to the same block. Keep its latest synchronized values and revision. Ignore echoes of our writes. Only time and duration flow back. Preserve deadlines and ordinary meetings.
- On concurrent changes to the same time, retain both and ask an authorized user to resolve. On removal of a linked event, unlink it and retain the task as approved. Do not recreate the block automatically. Never create tasks from unrelated events. On disconnect clean up only identified app-created blocks if requested. If access is already lost, warn about any remaining copies.
- Follow [incremental sync](https://developers.google.com/workspace/calendar/api/guides/sync) per calendar. Finish all pages before advancing the token. On HTTP 410 rebuild the affected provider cache, preserving TodoWow tasks, unsent changes and event mappings for reconciliation. A partial fetch cannot establish deletion.

## Phone behavior

[Samsung Calendar can sync Google calendars](https://www.samsung.com/us/support/answer/ANS10002547/). Verify that the separate calendar is enabled on the S23 FE. Use [event reminder overrides](https://developers.google.com/workspace/calendar/api/concepts/reminders) for supported offsets and retain PWA reminders independently. A reminder on a block already synced to the phone may help during a home outage. New edits and cancellations cannot reach Google through an offline home server. A stale calendar alert may still fire.

Proposed test setting is a calendar alert ten minutes before the scheduled task and a PWA alert at the start. Let the user choose both or either. Use one calendar app for audible alerts if Google Calendar and Samsung Calendar both notify. The one-hour catch-up rule applies to TodoWow dispatch. TodoWow cannot guarantee delivery or silence another installed app.

## Tests before enabling real data

| Case | Pass condition |
| --- | --- |
| G01 | With write consent off, ordinary events appear only to the owner. Hide a calendar, reconnect, sign out, and switch users. Verify isolation in cached results too. |
| G02 | Lose the response to a successful create. Retry and find exactly one block. Move it from Samsung Calendar and verify the new time once in TodoWow. Reverse the direction and keep the deadline. |
| G03 | Change a time offline while editing the block on the phone. Show both versions and publish only the resolution. Check an independent title edit, recurring exception and daylight-saving transition separately. |
| G04 | Expire a sync token, interrupt pagination, delete an event and disconnect. Retain unrelated events, tasks and local edits. Confirm an unrelated meeting can never write a task. |
| G05 | Lock the S23 FE. Record the actual app and time for each alert with both channels, each alone and notifications denied. Check that the two calendar apps do not cause an unintended third alert. |
| G06 | Stop the home service after a successful sync. Test a previously synced reminder and an offline cancellation. Reconnect after 59, 60 and 61 minutes and verify relevant PWA dispatch or one summary. Check repeated reconnects. |
| G07 | Revoke access before a queued update or during a conflict. Prevent writes based on old access, clear the revoked local data and test how remaining external blocks are reported. |

No Google access has been requested. Calendar visibility, device sync, account permissions and alert delivery remain untested.
