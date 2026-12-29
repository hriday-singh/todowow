# Outlook Calendar · 29 December 2026

Superseded on 29 December by [Google Calendar](11-google-calendar.md). Keep this comparison for inventory coverage only. No Microsoft account was connected.

## What to reproduce

[Todoist calendar behavior](https://www.todoist.com/help/todoist/integrations/use-the-calendar-integration-rCqwLCt3G) gives the user two independent choices. Display selected events alongside tasks in Today and Upcoming. Optionally mirror scheduled tasks into a dedicated calendar. Ordinary meetings stay read-only in Todoist. A time change to a linked block can update its task. A separate calendar leaves primary-calendar availability unchanged.

Todoist documents an important hazard. Turning off sync can remove even manually created events in the dedicated calendar. TodoWow should preserve unrelated events. Propose a disconnect preview that offers to remove only blocks TodoWow created, then drops access. If permission was already withdrawn, explain that existing blocks may remain.

## Proposed sequence

1. **Read privately.** Start with one account and explicitly selected calendars. Use delegated access. [Microsoft calendarView](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0) lists Calendars.ReadBasic for both work and personal accounts. Verify the fields available before asking for more. Keep event details out of team views, MCP responses, Stash, logs and notifications.
2. **Offer task sync separately.** [Delegated Calendars.ReadWrite](https://learn.microsoft.com/en-us/graph/permissions-reference#calendarsreadwrite) permits changes across the user calendars. A dedicated calendar is an application boundary. Enforce the selected account, calendar and known event mapping on each update. Request no mailbox or organization-wide access. Check tenant consent with the chosen account.
3. **Keep writes narrow.** Start with explicitly enabled personal tasks with a start and duration. Offer assigned shared work separately with generic block titles. Keep comments, links and membership private. Map a task occurrence to its calendar event. Return only time and duration edits to the task. Preserve the deadline. Treat cancellation or deletion as an unlink and show the reason. Never silently delete a task or recreate a removed block on retry.
4. **Recover from outages.** [Microsoft Graph v1.0 event delta](https://learn.microsoft.com/en-us/graph/api/event-delta?view=graph-rest-1.0) documents the primary calendar. For a separate calendar, start with a bounded, paginated calendarView by ID. Compare mapped blocks after reconnect. Check a missing event by ID before interpreting a move outside the window as deletion. An incomplete fetch cannot justify any deletion.

## Acceptance cases for a test account

| Case | Expected result |
| --- | --- |
| O01 | Hide one of two calendars. Events from it disappear, including after reload. The second collaborator never sees either calendar. |
| O02 | Deny write consent. The private overlay still works with valid read consent. Local task saves continue through a provider outage. |
| O03 | Create a timed task, lose the acknowledgement, retry and reconnect. Exactly one block exists. Moving that block once updates the task once and leaves the deadline unchanged. |
| O04 | Move a block outside the current range. Test a daylight-saving change, a single recurring exception and an all-day event separately. Never shift an entire series by accident. |
| O05 | Change a task offline and its block online. Preserve both candidate times until the chosen conflict policy resolves them. Suppress obsolete reminders. |
| O06 | Delete a block, create an unrelated event, switch accounts and disconnect. Verify the task and unrelated event survive. Check revoked consent with cleanup still pending. |
| O07 | Revoke membership before publishing an assigned block. No new block may appear. Clear inaccessible content locally and reject inbound changes. Check residual copies separately because external writes may be unavailable. |

This review used public documentation and Context7. Live consent, tenant policy, primary calendar availability, recurrence mapping and reconnect behavior still need verification. Outlook alone cannot pass the combined Google and Outlook check in the original inventory.
