# Dates, recurrence, and reminders reconstruction

Research date: 2026-12-29
Scope: Independent public research for TodoWow ([DECISIONS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/DECISIONS.md)) before schema design. No prior research reports were read. No live Todoist account was accessed.

## Evidence labels

Every factual claim in this report carries one of these tags:

- **Documentation**: stated directly in an official Todoist Help Center page or Todoist API v1 Markdown doc fetched with HTTP 200 on 2026-12-29.
- **Inference**: derived strictly from two or more documented rules where the exact combined outcome is not printed.
- **Experiment**: undocumented or ambiguous behavior that requires testing on a disposable Todoist account before matching it.
- **Recommendation**: a TodoWow design choice, separated from Todoist behavior.
- **Observed**: none. No live Todoist account, client binary, or calendar sync sandbox was accessed.

## Short recommendation

Model TodoWow scheduling around separate, explicit columns rather than Todoist's overloaded `due` JSON object. Specifically: store a task's planned work date as a calendar date (`YYYY-MM-DD`), optional wall-clock time (`HH:MM`), explicit time mode (`floating` or `fixed` with an IANA time zone), optional standalone duration (minutes, integer), optional hard deadline (`YYYY-MM-DD`), and a structured recurrence rule alongside its display string.

Copy Todoist's core mental model for users: floating time by default, `every` (scheduled anchor) versus `every!` (completion anchor), future-only advancement on completion, one-time deadlines decoupled from working dates, relative reminders that move with the task, and absolute or recurring reminders that stay on their own schedule.

Depart from Todoist in five narrow places where Todoist's own behavior causes user confusion or conflicts with TodoWow's offline, small-group requirements ([DECISIONS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/DECISIONS.md)):

1. Add an occurrence-level concurrency guard (`expected_due_key` or occurrence ID) so two offline devices completing the same recurring occurrence do not advance it twice.
2. Provide a real, persisted Undo stack for recurring task completions (instead of an ephemeral toast that disappears after seconds).
3. Avoid Todoist's documented nth-weekday monthly skip bug (moving `every 4th Saturday` earlier into the next month skips that month's 4th Saturday).
4. Treat "skip occurrence" and "postpone/reschedule" as distinct actions so skipping does not fabricate a completion in history or skew `postponed_count`.
5. Keep user-configurable `days_off` consistent with `workday` (or explicitly label `workday` as Monday to Friday only) and support persistent duration units beyond 24 hours only if the owner wants multi-day planning.

## Ten core concepts distinguished

Sources: [due-dates.md](https://developer.todoist.com/api/v1/due-dates.md), [deadlines.md](https://developer.todoist.com/api/v1/deadlines.md), [sync/tasks.md](https://developer.todoist.com/api/v1/sync/tasks.md), [tasks.md](https://developer.todoist.com/api/v1/tasks.md), [sync/reminders.md](https://developer.todoist.com/api/v1/sync/reminders.md), [reminders.md](https://developer.todoist.com/api/v1/reminders.md), [location-reminders.md](https://developer.todoist.com/api/v1/location-reminders.md), [sync/user.md](https://developer.todoist.com/api/v1/sync/user.md), [set-a-fixed-time-or-floating-time-for-a-task](https://www.todoist.com/help/articles/set-a-fixed-time-or-floating-time-for-a-task-YUYVp27q) (updated 2026-12-10), [introduction-to-deadlines](https://www.todoist.com/help/articles/introduction-to-deadlines-uMqbSLM6U) (updated 2026-12-07), [set-a-task-duration](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d) (updated 2026-11-23), [does-todoist-support-start-dates](https://www.todoist.com/help/todoist/troubleshooting/does-todoist-support-start-dates-qhqlgZhk) (updated 2026-08-28).

| Concept | Todoist representation and rules | Plan / platform | Label |
| --- | --- | --- | --- |
| Work date (due date) | `due.date` in `YYYY-MM-DD` (all-day) or datetime. Represents when the user plans to work on the task. Removing it clears `due` to `null` and does not remove `duration`. | All plans, all platforms | Documentation |
| Start time / start date | Todoist does **not** support start dates that hide tasks until a start date arrives. Timed tasks use `due.date` as the single scheduled moment. Recurring dates can include a `starting <date>` clause that sets the first occurrence (and is stripped from `due.string` by Sync when only `string` is sent). | All plans | Documentation |
| Floating vs fixed time | Floating: `due.date` is `YYYY-MM-DDTHH:MM:SS` (no trailing `Z`), `due.timezone` is `null`. Same wall-clock time everywhere, including for collaborators in other zones. Default for all timed tasks. Fixed: `due.date` is UTC `YYYY-MM-DDTHH:MM:SSZ`, `due.timezone` is an IANA zone (for example `Europe/Madrid` or `Asia/Jakarta`). Shifts to match each viewer's local time and uses the zone to recalculate recurrences. In the UI, users can only pick floating or their own current zone (plus keeping an existing zone set by someone else). | All plans, all platforms | Documentation |
| Duration alone | `duration: { amount: int, unit: "minute" \| "day" }` (both required). Can exist with no `due` date or time (for example `Write paper for 1h`). Removing `due` keeps `duration`. Web/desktop picker caps duration edits at 24 hours and rejects multi-day natural language (`for 5 days`), while API v1 accepts positive integers up to `2147483647` with `minute` or `day`. Changing only a due date in the picker preserves an existing duration longer than 24 hours. | Pro and Business (`user_plan_limits.durations`) | Documentation |
| Deadline | `deadline: { date: "YYYY-MM-DD", lang: "en" }` (REST input uses `deadline_date`). Non-recurring date only, no time component, no timezone. `lang` is output-only compatibility metadata. Represents the hard cutoff. | Pro and Business (`user_plan_limits.deadlines`) | Documentation |
| All-day | `due.date` is `YYYY-MM-DD` and `due.timezone` is `null`. Has no clock time. Relative reminders cannot attach to all-day tasks in the API. Syncs to Google or Outlook Calendar only if `Sync all-day tasks` is enabled. | All plans | Documentation |
| Time zone | Account setting in `user.tz_info` (`timezone`, `hours`, `minutes`, `is_dst`, `gmt_string`). Todoist expects device zone and account zone to match and prompts repeatedly if they differ. Help docs advise geographical zones rather than GMT offsets because GMT offsets ignore DST. | All plans | Documentation |
| Recurrence anchor | `due.is_recurring: true` plus `due.string` and `due.lang` (17 documented languages in API v1 `due-dates.md`; Czech and Turkish noted unsupported in Help Center). `every` anchors to scheduled date (with caveats on reschedule and overdue). `every!` (and `after N days`, which normalizes to `every! N days`) anchors to completion date. | All plans (calendar `Future occurrences` and deadlines/durations require Pro/Business) | Documentation |
| Completion event | Non-recurring: `checked: true`, `completed_at` (RFC 3339 UTC; server uses current time if omitted or >24h in future), `completed_by_uid`, archived with subtasks. Recurring via `item_close` / `POST /api/v1/tasks/{id}/close` / `item_update_date_complete`: stays active (`checked: false`), advances `due.date`, increments `completed_count`, logs occurrence in Activity Log / Reporting (not returned by `GET /api/v1/tasks/completed/by_completion_date` unless completed forever). `postponed_count` increments on user due-date changes between two set dates (forward or backward), not on recurring completions or undos. | All plans (completed-tasks archive and activity log limits depend on plan) | Documentation |
| Reminder | Separate object linked by `item_id` and `notify_uid`. Types in Sync v1: `relative` (`minute_offset` before task due time), `absolute` (`due` object with time, floating or fixed, optionally recurring), `location` (`loc_lat`, `loc_long`, `loc_trigger`: `on_enter` or `on_leave`, `radius`: 1 to 255 m in REST v1). REST v1 splits location reminders into `/api/v1/location_reminders`. Optional `is_urgent: boolean` triggers a full-screen alarm on one designated iOS 26+ or Android device (time-based only). `user.auto_reminder` defines default relative offset for newly added timed tasks when `auto_reminder: true`. | Free plan: `reminders_at_due: true` (relative `minute_offset: 0` only; Help Center for urgent reminders says Beginner gets 1 reminder, urgent allowed). Pro/Business: multiple custom, recurring, and location reminders up to plan caps (`max_reminders_time`, `max_reminders_location`). | Documentation |

### Notable API v1 migration context

Todoist API v1 (`https://api.todoist.com/api/v1`, lowercase endpoints, opaque string IDs, cursor pagination, JSON error bodies) unified REST v2 and Sync v9 and renamed `items` to `tasks`, `notes` to `comments`, `notifications` to `reminders`, and `notifications_locations` to `location_reminders`, while `/sync` and `/activities` keep legacy names ([migrating-from-v9.md](https://developer.todoist.com/api/v1/migrating-from-v9.md)). Task URLs changed from `https://todoist.com/showTask?id=<v1_id>` to `https://app.todoist.com/app/task/<v2_id>` ([migrating-from-v9.md](https://developer.todoist.com/api/v1/migrating-from-v9.md)).

### Notable `due` creation detail in Sync API

When `item_add` or `item_update` receives only `due.string` without `due.date`, the server strips the start date and converts relative end dates to concrete dates (for example `every 3 months starting 16 Nov 2026` comes back as `every 3 months` with `date` set to the first occurrence). When `due.date` is also sent, the server preserves `due.string` verbatim ([due-dates.md](https://developer.todoist.com/api/v1/due-dates.md)).

## Natural-language shortcuts and recurrence rules

Sources: [introduction-to-due-dates-and-due-times](https://www.todoist.com/help/articles/introduction-to-due-dates-and-due-times-q7VobO) (updated 2026-12-22), [introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV) (updated 2026-12-22), [complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP) (updated 2026-12-10), [reset-a-sub-task-in-todoist](https://www.todoist.com/help/todoist/features/reset-a-sub-task-in-todoist-V6SRBGPw0) (updated 2026-12-21), [introduction-to-tasks](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric) (updated 2026-12-21).

### One-time natural-language shortcuts (Documentation)

- Maximum parsed date string length: 150 characters ([introduction-to-due-dates-and-due-times](https://www.todoist.com/help/articles/introduction-to-due-dates-and-due-times-q7VobO)).
- `today` / `tod`, `tomorrow` / `tom`, `next week` (configurable via `user.next_week`, default Monday), `this weekend` (configurable via `user.weekend_start_day`, default Saturday), `next weekend` (second-next Saturday), `next year` (Jan 1 of next year), `someday` (two months later), `mid January` (Jan 15), `end of month` (last day of current month).
- `next [weekday]`: if the weekday has not occurred yet this week, schedules the following week's occurrence; if it already passed this week, schedules the next upcoming occurrence.
- Bare time (`6pm`): today at 18:00 unless 18:00 has passed, then tomorrow. Military time without a colon (`1300`, `2330`) is **not** recognized inside the scheduler's Time field; use `13:00` or `23:30`.
- Time-of-day words: `in the morning` / `tom morning` = 09:00, `in the afternoon` / `tom afternoon` = 12:00 (noon), `in the evening` / `tom evening` = 19:00, `tom night` = 22:00.
- Relative math: `in 5 days` / `+5 days`, `in 3 weeks`, `in 2 hours`, `50 days before new year's eve` (11 Nov), `6 weeks before 21 Jul` (9 Jun), `28 days after 21 July` (18 Aug).
- Clearing: `no date` / `no due date` removes the date (also useful in Today/Upcoming views where new tasks default to today).
- Quick Add syntax: deadlines in curly brackets `{next Friday}`, durations with `for 45m` / `for 1h15m` or time ranges `9:30-10:00`, reminders with `!` ([tasks.md](https://developer.todoist.com/api/v1/tasks.md), [set-a-task-duration](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d)).

### `every` vs `every!` (Documentation)

- Every new recurring task starts today by default, including `every!` ([introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV)). Add `starting <date>` or `from <date>` to start later.
- `every`: calculates the next date from the task's current scheduled date, except when that next date is already in the past (Todoist only schedules future dates, so it skips past overdue dates).
- `every!`: calculates the next date from the completion date (or completion time for hourly rules such as `every! 3 hours`). `after 10 days` converts into `every! 10 days`.
- `every other fri`: starts on the second Friday from now, not the next upcoming Friday.
- Rescheduling a recurring task manually (via scheduler, not by editing the task title):
  - **Absolute** rules (`every Tue`, `every 15th`) snap back to their fixed calendar pattern after completion.
  - **Relative** rules (`every week`, `every 12 days`) advance from the rescheduled date, not the original date ([introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV), [complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP)).
- Typing a new date directly into the task name overwrites and destroys the recurrence rule.

### Nth weekday, last workday, and unsupported patterns (Documentation)

- Supported: `every workday` / `every weekday` (Monday to Friday), `every 3 workday`, `every last workday at 3pm`, `every 15th workday, first workday, last workday`, `every 1st wed jan, 3rd thu jul`, comma lists like `every 2, 15, 27` or `every 14 jan, 14 apr, 15 jun, 15 sep`, holidays (`new year day`, `valentine`, `halloween`, `new year eve`).
- **Documented monthly nth-weekday skip quirk**: for tasks repeating once a month on a specific weekday (such as `every 4th Saturday`, `every 1st Monday`, `every last Friday`), completing the task always schedules it in the **next month**, even if the task's current month still has an upcoming occurrence. Example from Todoist's own doc: `every 4th Saturday`, miss Sat 24 Oct 2026, move to Tue 3 Nov 2026, complete -> jumps to Sat 26 Dec 2026, skipping Sat 28 Nov 2026 ([complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP)). Does not affect late completions without rescheduling, date-based rules (`every 28th`), or weekly rules (`every Saturday`).
- **Documented unsupported rules**:
  - Different times per day in one rule (`every mon at 8pm, tue at 9pm`).
  - Monthly interval + nth weekday (`Every X months on the first Friday of the month`).
  - Nth day excluding weekends (`every Nth except weekends`).
  - Negative exclusions (`every day except Friday`).
  - Multiple `every` clauses in one rule (`every Monday every 1 hour`).
- **Open gap / Experiment**: whether `every workday` respects `user.days_off` ([sync/user.md](https://developer.todoist.com/api/v1/sync/user.md)) or is hardcoded Monday to Friday. Help docs define it strictly as Monday to Friday ([introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV)).

### End conditions (Documentation + Experiment)

- Supported in natural language and custom Repeat dialog: `ending <date>` / `until <date>` (inclusive), `from <start> until <end>` (inclusive), `for 3 weeks` (from today).
- **No documented occurrence-count end** (such as `for 5 times` or RFC 5545 `COUNT=5`). Marked as **Experiment** if anyone relies on it.
- Completing the final occurrence before/on `ending <date>`: **Experiment** whether Todoist archives the task as permanently completed (`checked: true`) or removes recurrence.

### Missed occurrences, complete forever, undo, skip, duplicate (Documentation + Experiment)

- **Missed occurrences**: Todoist only schedules recurring tasks onto future dates; it never generates a backlog of missed overdue copies ([introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV)).
- **Complete forever**: task view three-dots menu -> `Complete forever` marks the task and its subtasks permanently completed with no future occurrences ([complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP), [reset-a-sub-task-in-todoist](https://www.todoist.com/help/todoist/features/reset-a-sub-task-in-todoist-V6SRBGPw0)).
- **Undo**: completing a recurring task shows an Undo pop-up in the bottom-left for a few seconds. Once it disappears, Todoist Help states you **cannot** revert that occurrence or reopen/reschedule/reorder a completed recurring occurrence ([complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP), [introduction-to-tasks](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric)). However, Sync API v1 exposes `item_update_date_complete` with `is_forward: 0` specifically for uncompletion via undo ([sync/tasks.md](https://developer.todoist.com/api/v1/sync/tasks.md)), and `completed_count` decrements when a recurring completion is undone ([tasks.md](https://developer.todoist.com/api/v1/tasks.md)).
- **Skip occurrence**: Todoist has no dedicated "Skip" button that logs a skipped event separately from rescheduling. Users use `Postpone` (moves to next future occurrence, or to tomorrow if overdue) or pick the next date in the scheduler ([introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV)). Because changing a due date between two set dates increments `postponed_count` ([tasks.md](https://developer.todoist.com/api/v1/tasks.md)), skipping via reschedule mixes with postponing (**Inference**).
- **Duplicate**: copies the task and its active subtasks directly below the original. Drops comments, custom reminders, and completed subtasks ([introduction-to-tasks](https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric)). Whether `Duplicate` copies `deadline`, `duration`, `due.timezone`, and `due.is_recurring` verbatim is not explicitly enumerated in that article (**Experiment**).

### Subtasks on recurring parents (Documentation)

- Controlled by `user_settings.reset_recurring_subtasks` (default off or on per user). Sync API notes the server does **not** apply the setting automatically: clients must pass `reset_subtasks: 1` to `item_update_date_complete` ([sync/user.md](https://developer.todoist.com/api/v1/sync/user.md), [sync/tasks.md](https://developer.todoist.com/api/v1/sync/tasks.md)).
- Users can also trigger `Complete & reset sub-tasks` per task from the three-dots menu ([reset-a-sub-task-in-todoist](https://www.todoist.com/help/todoist/features/reset-a-sub-task-in-todoist-V6SRBGPw0)).
- **Hard limits**: resets at most **30 subtasks**; ignores sub-subtasks (nested layers must be re-added manually); does **not** preserve subtask order ([reset-a-sub-task-in-todoist](https://www.todoist.com/help/todoist/features/reset-a-sub-task-in-todoist-V6SRBGPw0)).

### Overdue and date colors (Documentation)

Fixed, non-customizable colors ([introduction-to-due-dates-and-due-times](https://www.todoist.com/help/articles/introduction-to-due-dates-and-due-times-q7VobO)): red = overdue, green = today and time has not passed, brown = tomorrow, purple = 2 to 7 days ahead, no color = 8+ days ahead. Bulk `Reschedule` appears in Today/Upcoming and in filter/label views **only when grouped by Date**.

## Reminders and alerts

Sources: [introduction-to-reminders](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) (updated 2026-12-22), [use-location-reminders-in-todoist](https://www.todoist.com/help/todoist/features/use-location-reminders-in-todoist-uGcwH2AJ6) (updated 2026-09-23), [add-an-urgent-reminder-in-todoist](https://www.todoist.com/help/todoist/features/add-an-urgent-reminder-in-todoist-WeBYdY5ra) (updated 2026-12-10), [sync/reminders.md](https://developer.todoist.com/api/v1/sync/reminders.md), [reminders.md](https://developer.todoist.com/api/v1/reminders.md), [location-reminders.md](https://developer.todoist.com/api/v1/location-reminders.md), [sync/user.md](https://developer.todoist.com/api/v1/sync/user.md).

- **Automatic reminders**: configured globally in Settings -> Reminders (`user.auto_reminder` in minutes before due time, or off). Added only when a task has both date and time. Delivery channels (`reminder_push`, `reminder_desktop`, `reminder_email`) are global user settings, while REST v1 `POST /api/v1/reminders` also accepts `service: "email" | "push"`.
- **Relative (`Before task`)**: requires the task to have a due date and time (`minute_offset` minutes before due time). Fires on **every occurrence** of a recurring task ([introduction-to-reminders](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU)). Web/desktop supports picking `Before task` in the UI; mobile pickers expose only `Date & time` (though Quick Add `!` shortcuts work on Android, with a documented warning that Microsoft SwiftKey breaks reminder shortcuts).
- **Absolute (`Date & time`)**: carries its own `due` object (with time; full-day reminders are unsupported in API v1). On a recurring task, a non-recurring custom `Date & time` reminder fires **once only** and does not repeat with the task ([introduction-to-reminders](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU)).
- **Repeating / recurring reminders**: enter a recurring phrase inside the reminder's `Date & time` field (for example `ev Mon 8:00`) or use `!every 5pm` / `!every 2 hours`. Standalone recurring urgent reminders are documented as **not** currently available on Android (iOS 26+ supports them in the picker; Android doc has a contradiction between `introduction-to-reminders`, which shows `!every day 9am!`, and `add-an-urgent-reminder`, which states standalone recurring urgent reminders are unavailable on Android).
- **Quick Add `!` shortcuts**: `!30m` / `!2h30m` = offset from **current creation time**; `!30mb` / `!30min before` / `!1hb` = offset before **due time** (on undated tasks, `!1hb` falls back to 1 hour from current time); `!0mb` = exact due time; `!later` = about 4 hours later rounded down to the closest hour; `!tmr 3pm` / `!Mon 9am` = specific next occurrence; `!13:00!` = urgent reminder (Pro/Business).
- **Location reminders**: `on_enter` or `on_leave`, radius 1 to 255 m in REST v1 schema ([location-reminders.md](https://developer.todoist.com/api/v1/location-reminders.md)). Can be added on web/desktop, delivered **only** as regular push notifications on iOS/Android (never urgent full-screen alarms).
- **Urgent reminders**: full-screen alarm overriding silent/DND on **one** designated device (`user.urgent_reminder_device`, iOS 26+ or Android 14+ with full-screen notification permission). Not available on web or desktop. On Android, if the screen is active, it arrives as a notification banner instead of covering the screen. Editing an urgent reminder's time requires deleting and re-adding it.
- **Snooze**: mobile only (iOS/Android). No snooze on web or desktop.
- **Assigned reminders**: `notify_uid` can target any project collaborator so teammates receive the alert.
- **TodoWow PWA note**: on Chrome PWA (Galaxy S23 FE), Todoist-style full-screen DND-bypassing alarms and native OS geofencing are not available to standard web PWAs. Matches the owner decision that delayed phone alerts are acceptable ([DECISIONS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/DECISIONS.md)).

## Calendar round trips

Sources: [use-the-calendar-integration](https://www.todoist.com/help/todoist/integrations/use-the-calendar-integration-rCqwLCt3G) (updated 2026-12-21), [set-a-task-duration](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d) (updated 2026-11-23), [does-todoist-support-start-dates](https://www.todoist.com/help/todoist/troubleshooting/does-todoist-support-start-dates-qhqlgZhk) (updated 2026-08-28).

- **Plan limits**: 1 calendar account on Beginner and legacy Pro; up to 3 accounts on Pro and Business. Calendar layout inside Todoist is Pro/Business only. iCloud cannot connect directly (workaround: subscribe inside Google or Outlook).
- **Scope**: only personal tasks and shared tasks **assigned to you**, from yesterday onward, with date+time+duration (or date-only if `Sync all-day tasks` is enabled). Tasks sync into a separate `Todoist` calendar, so they do **not** affect primary calendar free/busy status. External events are read-only in Today and Upcoming and never become tasks or appear in backups/widgets/daily digest.
- **Todoist -> Calendar**: updating task name, date, time, or duration updates the event. Completing a non-recurring task prepends a checkmark and leaves it on the calendar. Completing a recurring occurrence leaves the event unchanged. Completing forever adds a checkmark and removes future occurrences. **Updating the date or time of a single instance of a recurring task does NOT update the recurring event.** Removing time/duration removes the event (or turns it all-day if `Sync all-day tasks` is on). Archiving a project deletes synced events for all tasks in that project, including completed ones.
- **Calendar -> Todoist**: updating event name, start date, start/end (duration), or series recurrence updates the task. **Changing a single instance ("This event only") does NOT update Todoist.** Changing an event to all-day removes the task's time and duration (and removes the event if `Sync all-day tasks` is off). Canceling an event removes the task, whereas deleting the event leaves the task intact (Todoist's exact wording distinguishes cancel vs delete). Adding a brand-new event inside the `Todoist` calendar does **not** create a task. Turning off `Sync tasks to calendar` or disconnecting deletes the entire `Todoist` calendar, including manually added events.
- **Unsupported recurrences** (synced as single rolling events created one occurrence at a time):
  - Google Calendar: `every other`, `every 7th day`, `every X days`, `every X working days`, **any `every!` rule**, multiple weekdays in same month (note that Todoist gives `every 2nd, 14th, 28th of each month` as its example, which are month days rather than weekdays).
  - Outlook Calendar: `every 1st month, 10th`, `every 10th day, 15th day`, `every 1st mon, 2nd tues`, `every X months`, multiple days and months, hourly rules, **any `every!` rule**, multiple days of a month, multiple weekdays in the same month.
- **Duration round-trip quirk**: Google Calendar events longer than 24 hours sync to Todoist without a duration. Updating any field on a Google Calendar event (even title) pushes a duration back to Todoist, even for tasks created without one ([set-a-task-duration](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d)).
- **Deadlines in Calendar**: not listed as synced to Google or Outlook Calendar in [use-the-calendar-integration](https://www.todoist.com/help/todoist/integrations/use-the-calendar-integration-rCqwLCt3G) (**Experiment**: verify whether deadlines sync via Google/Outlook or iCal feed). Inside Todoist's own Calendar layout, deadlines appear as chips in the all-day section ([does-todoist-support-start-dates](https://www.todoist.com/help/todoist/troubleshooting/does-todoist-support-start-dates-qhqlgZhk)).
- **iCal feed**: one-way read-only subscription URL from Settings -> Integrations (web/desktop only, per search snippet referencing Todoist Help; exact `/help/todoist/...` iCal feed page was not fetched directly in this run, so treat exact iCal field details as **Experiment**).

## What changes when the planned day moves and what stays fixed

Applies to moving a task's planned work date via the scheduler, drag-and-drop, or `Postpone` (not by retyping a date inside the task title).

| Field | Moves with planned day? | Stays fixed? | Basis |
| --- | --- | --- | --- |
| `due.date` (calendar day) | Yes, moves to the new day. | No. | Documentation |
| `due` clock time | Preserved on drag/Postpone if unchanged; changing via `Time` option modifies only the **next** occurrence of a recurring task. | Editing time inside the recurring `Date` text box updates **all** occurrences. | Documentation |
| `due.timezone` (floating/fixed) | Keeps existing mode unless user explicitly changes the timezone dropdown. | Yes. | Inference from [set-a-fixed-time-or-floating-time-for-a-task](https://www.todoist.com/help/articles/set-a-fixed-time-or-floating-time-for-a-task-YUYVp27q) |
| `duration` | Moves with the task block. | Value stays fixed; changing duration on a recurring task applies to **all** future occurrences. Picker preserves >24h API durations when only date changes. | Documentation |
| `deadline` | No. | Yes, stays on its hard cutoff date even when work date moves or recurs. | Documentation |
| Relative reminder (`minute_offset`) | Yes, recalculates `minute_offset` before the new due datetime. | Offset value stays fixed. | Documentation / Inference |
| Absolute reminder (`Date & time`) | No. | Yes, keeps its own datetime unless edited separately. | Inference / Experiment |
| Recurring reminder (`ev Mon 8:00`) | No. | Yes, runs on its own rule independent of single-instance moves. | Documentation / Inference |
| Location reminder | No. | Yes, stays tied to coordinates/radius/`on_enter` or `on_leave`. | Inference |
| Recurrence rule (`due.string`) | Rule text stays intact when using scheduler. | Yes, but **completion** after reschedule anchors differently for absolute vs relative rules (and triggers the monthly nth-weekday skip quirk). | Documentation |
| Subtasks (dates & checked state) | Subtask due dates are independent and do not auto-shift with the parent. | Yes. Reset occurs only on parent completion when `reset_subtasks: 1`. | Inference / Experiment |
| Google / Outlook synced event | Non-recurring: updates event start date. | **Recurring: single-instance move does NOT sync to Calendar.** | Documentation |
| `postponed_count` | Increments by 1 on any change between two set due dates (forward or backward). | Does not increment on recurring completion or undo. | Documentation |

## Conflicting official sources and doc defects

Direct HTTP fetches on 2026-12-29 surfaced real contradictions and defects inside Todoist's own documentation:

1. **Overdue `every` vs `every!`**: [complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP) says "When you schedule your task to recur `every! day` or `every day`, the date shifts based on the date you complete the task" (giving yesterday -> tomorrow, where both formulas agree). [introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV) states `every` calculates from the original task date (skipping past overdue dates onto a future date) while `every!` calculates from completion date, and also states that after a **manual reschedule**, relative `every` rules (`every week`) calculate from the rescheduled date.
2. **Duration 24h cap vs API v1**: [set-a-task-duration](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d) says maximum duration is 24 hours and multi-day durations are unsupported. [sync/tasks.md](https://developer.todoist.com/api/v1/sync/tasks.md) and [tasks.md](https://developer.todoist.com/api/v1/tasks.md) accept `amount` up to `2147483647` and `unit: "day"`.
3. **Deadlines on recurring tasks**: [introduction-to-deadlines](https://www.todoist.com/help/articles/introduction-to-deadlines-uMqbSLM6U) advises using a recurring date "instead of a deadline". Both [introduction-to-recurring-due-dates](https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV) and [complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP) explicitly show combining them (`every 2 days at 12:00 {Feb 28}`).
4. **Recurring urgent reminders on Android**: [introduction-to-reminders](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) documents Android shortcut `!every day 9am!`, whereas [add-an-urgent-reminder-in-todoist](https://www.todoist.com/help/todoist/features/add-an-urgent-reminder-in-todoist-WeBYdY5ra) states that standalone recurring urgent reminders are not currently available on Android.
5. **Undo on recurring tasks**: Help Center articles say once the Undo toast disappears you cannot revert the occurrence ([complete-a-task-with-a-recurring-date](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP)). Sync API v1 still documents `item_update_date_complete` with `is_forward: 0` ("for uncompletion, e.g., via undo") ([sync/tasks.md](https://developer.todoist.com/api/v1/sync/tasks.md)).
6. **Reminder API documentation errors**:
   - In [sync/reminders.md](https://developer.todoist.com/api/v1/sync/reminders.md), the "Example of adding relative reminder" sends `"type": "absolute"` with `"minute_offset": 30`.
   - The same file defines `type: "relative"` as "minutes from now" in one table and "minutes before the due date" in the `minute_offset` row.
   - `reminder_delete` describes `id` as "The ID of the filter."
   - [due-dates.md](https://developer.todoist.com/api/v1/due-dates.md) has a typo timestamp `"2016-12-0T12:00:00.000000"`.
   - REST [reminders.md](https://developer.todoist.com/api/v1/reminders.md) allows only `relative` and `absolute`, moving `location` to [location-reminders.md](https://developer.todoist.com/api/v1/location-reminders.md); Sync `reminder_add` accepts all three.
7. **Free-plan reminders**: `user_plan_limits` in [sync/user.md](https://developer.todoist.com/api/v1/sync/user.md) says free accounts get `reminders_at_due: true` (relative `minute_offset: 0` only, no absolute or location). [add-an-urgent-reminder-in-todoist](https://www.todoist.com/help/todoist/features/add-an-urgent-reminder-in-todoist-WeBYdY5ra) says Beginner users can mark their one `Before Task` reminder as urgent (including offsets before due).
8. **Help Center URL drift**: older `/help/articles/...` paths and newer `/help/todoist/{features,integrations,troubleshooting}/...` paths coexist across links in Todoist's own API docs.

## Fixed-clock test cases (32 scenarios)

All weekdays, offsets, leap years, and DST transitions were verified against .NET `TimeZoneInfo` and calendar calculations on 2026-12-29:
- `Asia/Kolkata`: UTC+05:30, no DST.
- `Europe/London`: 2026-12-29 is UTC+00:00 (GMT).
- `America/New_York`: spring forward Sun 2026-03-08 (01:59:59 EST -> 03:00:00 EDT; 02:30 invalid); fall back Sun 2026-11-01 (01:00 to 01:59 occurs twice; 01:30 ambiguous); 2026-12-29 is UTC-05:00 (EST).
- Leap year: 2028 has Tue 2028-02-29; 2029 does not (Wed 2029-02-28, Thu 2029-03-01).

| ID | Clock and user zone | Initial fields | Action | Final fields | Next instance | Alert time | Basis |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T01 | `2026-12-29T09:00+05:30` (Tue), `Asia/Kolkata` | New task via Quick Add: `"Standup tomorrow at 9am"` | Create (default floating) | `due: {date: "2026-12-30T09:00:00", timezone: null, is_recurring: false}` | None | If `auto_reminder: 30`: `2026-12-30 08:30 IST` (`03:00Z`) | Documentation |
| T02 | `2026-12-29T09:00+05:30` (Tue), `Asia/Kolkata` | New task via Quick Add with fixed TZ selected: `"Call Mumbai 2026-12-30 09:00"` | Create fixed `Asia/Kolkata` | `due: {date: "2026-12-30T03:30:00Z", timezone: "Asia/Kolkata", is_recurring: false}` | None | Relative 30m: `2026-12-30T03:00:00Z` (`08:30 IST`) | Documentation |
| T03 | `2026-12-29T09:00+05:30` -> travel to `Europe/London` (`+00:00`) | Floating task from T01 (`2026-12-30T09:00:00`, `tz: null`) + relative 30m | Switch user + device zone to `Europe/London` | Stored unchanged (`2026-12-30T09:00:00`, `tz: null`); displayed `09:00 GMT` | None | `2026-12-30 08:30 GMT` (`08:30Z`, shifted 5.5h later in UTC) | Documentation + Inference |
| T04 | `2026-12-29T09:00+05:30` -> travel to `Europe/London` (`+00:00`) | Fixed task from T02 (`2026-12-30T03:30:00Z`, `tz: "Asia/Kolkata"`) + relative 30m | Switch user + device zone to `Europe/London` | Stored unchanged (`03:30:00Z`); displayed `2026-12-30 03:30 GMT` | None | `2026-12-30T03:00:00Z` (`03:00 GMT`) | Documentation |
| T05 | `2026-12-29T10:00+05:30` (Tue), `Asia/Kolkata` | Fixed task set by NY collaborator: `2026-12-29T14:00:00Z`, `tz: "America/New_York"` (`09:00 EST`) | View in IST; open time zone menu | Displayed `2026-12-29 19:30 IST`. Menu offers Floating, `Asia/Kolkata`, or keep `America/New_York`. | None | Relative 15m fires `19:15 IST` (`13:45Z`) for IST viewer, `08:45 EST` for NY viewer | Documentation |
| T06 | `2026-12-29T02:00+05:30` (Tue), `Asia/Kolkata` | Fixed task created via API: `2026-12-28T20:30:00Z`, `tz: "Asia/Kolkata"` | View in UTC/London (`+00:00`) vs IST (`+05:30`) | IST shows Tue `2026-12-29 02:00`; London shows Mon `2026-12-28 20:30` (previous calendar day) | None | Same instant `2026-12-28T20:30:00Z` | Inference (from UTC storage) |
| T07 | `2026-03-07T10:00-05:00`, `America/New_York` | Fixed task `every day at 2:30am`, `tz: "America/New_York"`, current `2026-03-07T07:30:00Z` | Complete on `2026-03-07` before DST jump (Sun `2026-03-08 02:30` does not exist) | Exact server shift (either `03:30 EDT = 07:30Z` or `03:00 EDT = 07:00Z`) is undocumented | `2026-03-08` adjusted time (Experiment) | Undocumented for nonexistent wall-clock hour | Experiment |
| T08 | `2026-10-31T10:00-04:00`, `America/New_York` | Fixed task `every day at 1:30am`, `tz: "America/New_York"`, current `2026-10-31T05:30:00Z` | Complete on `2026-10-31` before DST fall-back (`2026-11-01 01:30` occurs twice) | Ambiguous: first `01:30 EDT` (`05:30Z`) vs second `01:30 EST` (`06:30Z`); Todoist does not document tie-break | `2026-11-01 01:30` (Experiment: which offset) | Fires once (which occurrence is undocumented) | Experiment |
| T09 | `2026-03-08T01:30-05:00`, `America/New_York` | Floating task `every 2 hours`, `tz: null`, due `2026-03-08T01:30:00` | Complete at `01:30 EST` (30m before jump to `03:00 EDT`) | Undocumented whether `every 2 hours` yields `03:30` (naive wall clock) or `04:30` (120 elapsed minutes) | `2026-03-08 03:30` or `04:30` | Depends on rule above | Experiment |
| T10 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every week`, due `2026-12-22` (Tue, 1 week overdue), `postponed_count: 0`, `completed_count: 0` | Complete late on `2026-12-29` without rescheduling | `checked: false`, `completed_count: 1`, `postponed_count: 0`, logged in Activity Log | `2027-01-05` (Tue; `2026-12-29` is today, so test whether Todoist lands on `2026-12-29` or skips to `2027-01-05`) | Relative 0m on next due time if timed | Experiment (same-day landing) + Documentation (future-only rule) |
| T11 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every! week`, due `2026-12-22` (Tue, overdue) | Complete late on `2026-12-29` | `checked: false`, `completed_count: 1`, `due.date` = `2027-01-05` (7 days after completion) | `2027-01-05` (Tue) | Relative 0m on `2027-01-05` if timed | Documentation |
| T12 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every week`, due `2026-12-22` (Tue) | Reschedule via scheduler to `2026-12-30` (Wed), then complete on `2026-12-30` | After reschedule: `postponed_count: 1`, `due.date: "2026-12-30"`. After complete: advances from rescheduled date (relative rule) | `2027-01-06` (Wed) | Relative offset shifts to `2027-01-06` | Documentation |
| T13 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every Tue`, due `2026-12-22` (Tue) | Reschedule via scheduler to `2026-12-30` (Wed), then complete on `2026-12-30` | After reschedule: `postponed_count: 1`, `due.date: "2026-12-30"`. After complete: snaps back to Tuesday (absolute rule) | `2027-01-05` (Tue) | Relative offset shifts to `2027-01-05` | Documentation |
| T14 | `2026-11-03T09:00+05:30` (Tue), `Asia/Kolkata` | Task `every 4th Saturday`, missed `2026-10-24`, manually moved to `2026-11-03` | Complete on `2026-11-03` | Todoist advances into **next month** (December), skipping `2026-11-28` | `2026-12-26` (Sat) | If timed, relative alert moves to `2026-12-26` | Documentation |
| T15 | `2027-01-31T10:00+05:30` (Sun), `Asia/Kolkata` | Task `every month`, due `2027-01-31` | Complete on `2027-01-31` (2027 is non-leap) | Next occurrence clamps to `2027-02-28` (Sun). Whether completing `2027-02-28` yields `2027-03-31` or `2027-03-28` is undocumented | `2027-02-28`; March date is Experiment | Relative alert on `2027-02-28` | Inference + Experiment |
| T16 | `2027-01-31T10:00+05:30` (Sun), `Asia/Kolkata` | Task `every 31st`, due `2027-01-31` | Complete on `2027-01-31` | Documented community/comparison claim says skips 28/30-day months to `2027-03-31`, official Help page does not state this explicitly | `2027-03-31` or `2027-02-28` (verify live) | Depends on rule above | Experiment |
| T17 | `2027-01-29T15:00+05:30` (Fri), `Asia/Kolkata` | Task `every last workday at 3pm`, due `2027-01-29` (Jan 30 Sat, Jan 31 Sun) | Complete on `2027-01-29` | Advances to last Mon-Fri of Feb 2027 (`2027-02-26`, Fri; Feb 27 Sat, Feb 28 Sun) | `2027-02-26 15:00` | Relative 30m: `2027-02-26 14:30 IST` | Documentation + Calendar calc |
| T18 | `2028-02-29T10:00+05:30` (Tue), `Asia/Kolkata` | Task `every Feb 29` (or `every year` started `2028-02-29`) | Complete on leap day `2028-02-29` | Non-leap year 2029 has no Feb 29; Help docs do not state whether `every year` lands on `2029-02-28`, `2029-03-01`, or jumps to `2032-02-29` | `2029-02-28` / `2029-03-01` / `2032-02-29` | Depends on rule above | Experiment |
| T19 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every day` due `2026-12-29`, two offline devices A and B (both synced before 10:00) | Device A completes (`uuid-A`), Device B completes (`uuid-B`), both reconnect later | Different UUIDs bypass Todoist's per-UUID idempotency (kept >=14 days). No `expected_due` precondition exists in public `item_close` / `item_update_date_complete` docs, so server may double-advance to `2026-12-31` | `2026-12-30` (ideal) vs `2026-12-31` (risk) | Moves with resulting date | Inference from [sync/overview.md](https://developer.todoist.com/api/v1/sync/overview.md) + Experiment |
| T20 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Same device A sends `item_close` with `uuid-A`, request times out after server commit | Device A retries `item_close` with same `uuid-A` within 14 days | Server skips duplicate execution and returns `"ok"` in `sync_status`; task advances only once | `2026-12-30` | Relative alert on `2026-12-30` | Documentation |
| T21 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every day at 09:00`, `duration: 45m`, due `2026-12-29T09:00:00` | Use scheduler `Time` option to set `11:00` (not the Date text box) | Only next occurrence changes to `11:00`. `every day at 09:00` stays in rule. | After completing `2026-12-29 11:00`, next is `2026-12-30 09:00` | Relative 30m: `10:30` today, `08:30` tomorrow | Documentation |
| T22 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Same task as T21 (`every day at 09:00`, `duration: 45m`) | Change `duration` to `60m` in scheduler | Duration applies to **every** future occurrence, not just today | `2026-12-30 09:00` with `duration: 60m` | Unaffected (start time unchanged) | Documentation |
| T23 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Quick Add: `"Draft spec for 1h"` | Create with no date/time; later set date `2026-12-30`, then click `No Date` | Initially `due: null`, `duration: {amount: 60, unit: "minute"}`. After removing date, `duration` remains `60m` | None | None (no timed due date) | Documentation |
| T24 | `2026-12-29T23:30+05:30`, `Asia/Kolkata` | Quick Add: `"Deploy today 23:30 for 90m"` | Create and display on calendar | `due.date: "2026-12-29T23:30:00"`, `duration: {amount: 90, unit: "minute"}` (ends `2026-12-30 01:00`; API accepts, calendar rendering across midnight is unverified) | None | Relative 15m: `2026-12-29 23:15 IST` | Documentation + Experiment (overdue/calendar end) |
| T25 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `"File taxes"`, `due: 2026-12-30`, `deadline: {date: "2027-01-15"}` | Move work date to `2027-01-04` | `due.date: "2027-01-04"`, `postponed_count: 1`, `deadline` remains `2027-01-15` | None | Relative reminder (if timed) moves to `2027-01-04` | Documentation |
| T26 | `2027-02-15T10:00+05:30`, `Asia/Kolkata` | Task `"Home reno every day at 10:00 {Feb 15}"`, `deadline: "2027-02-15"` | Complete on `2027-02-15` | On `2027-02-15`, deadline disappears from task view; recurring date continues | `2027-02-16 10:00`, no deadline shown | Relative alert on `2027-02-16 10:00` | Documentation |
| T27 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every day until Dec 31`, due `2026-12-31` | Complete final occurrence on `2026-12-31` | Final outcome (`checked: true` archive vs recurrence stripped) is undocumented | None | None | Experiment |
| T28 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Recurring task `every day` with 32 flat subtasks + 1 sub-subtask; `reset_subtasks: 1` | Complete parent with `Complete & reset sub-tasks` | Resets at most 30 subtasks; ignores sub-subtask; subtask order is **not** preserved | `2026-12-30` | Parent alert if timed | Documentation |
| T29 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every Mon at 9am` with 1 active subtask, 1 completed subtask, 1 comment, 1 custom reminder (`ev Mon 8:00`), `deadline: "2027-01-11"` | Click `Duplicate` | Copies task + 1 active subtask; drops comment, custom reminder, completed subtask. Whether `deadline` / `is_recurring` copy verbatim is undocumented | Copy sits below original | Custom reminder **not** copied | Documentation + Experiment (`deadline`/`duration`/`recurrence`) |
| T30 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Undated task `"Call Alex"` created with Quick Add `!1hb` and `!later` | Create at `10:00 IST` (also test `!10:35` with `!later`) | `!1hb` on undated task creates reminder 1h from now (`11:00 IST`). `!later` creates reminder ~4h later rounded down to closest hour (`14:00 IST`) | None | `11:00 IST` and `14:00 IST` | Documentation |
| T31 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every Mon at 9am` with 1 non-recurring `Date & time` reminder (`2027-01-04 08:30`) and 1 `Before task` reminder (`minute_offset: 30`) | Complete `2027-01-04` occurrence | `Date & time` reminder fires once on `2027-01-04 08:30` and does not repeat. `Before task` reminder fires on every occurrence | `2027-01-11 09:00` | `2027-01-11 08:30` (relative only) | Documentation |
| T32 | `2026-12-29T10:00+05:30`, `Asia/Kolkata` | Task `every Mon at 9am` (`duration: 60m`) synced to Google Calendar (`Todoist` calendar) | User drags **only** the `2027-01-04` instance to `2027-01-05 11:00` in Google Calendar ("This event only") | Todoist task is **not** updated. Also, moving the occurrence in Todoist does not update Google Calendar. Resizing the series updates `duration` | `2027-01-04 09:00` unchanged in Todoist | `2027-01-04 09:00` unchanged | Documentation |

Additional quick check cases implied by the brief:

- **Complete forever** (2026-12-29): `every day` task -> `Complete forever` sets `checked: true`, archives task + subtasks, prepends checkmark on Google/Outlook Calendar, removes future calendar occurrences, appears in `GET /api/v1/tasks/completed/by_completion_date` (Documentation).
- **Undo after toast expires** (2026-12-29): Web/mobile UI offers no reopen for the completed recurring occurrence; Sync API retains `item_update_date_complete` with `is_forward: 0` (Documentation / Experiment).
- **Location reminder** (2026-12-29, Galaxy S23 FE): `type: "location"`, `loc_trigger: "on_enter"`, `radius: 100` (API allows 1 to 255 m). Fires only as regular mobile push, never urgent alarm (Documentation).

## Counterexamples and risks

1. **Counterexample to strict UTC conversion everywhere**: if TodoWow converted `due.date` to UTC for floating habits like `Take vitamins at 9am`, traveling from `Asia/Kolkata` to `Europe/London` would shift the habit to `03:30 GMT`. Floating tasks must keep naive wall-clock date + time (`YYYY-MM-DD`, `HH:MM`) and resolve against the viewer's active zone at render and alert time.
2. **Counterexample to auto-shifting all reminders when moving a task**: if a user sets an absolute reminder (`Buy gift on Dec 24 at 18:00`) for a party task scheduled on Dec 26 and moves the party to Dec 28, shifting the absolute reminder could break the shopping timing. Keep relative offsets anchored to `due` and absolute reminders pinned to their own datetime.
3. **Counterexample to `expected_due` blocking offline completions**: in a shared project where Alice and Bob both believe they took out the trash while offline, blindly rejecting Bob's sync loses his completion record. Prefer an idempotent completion keyed by `(task_id, occurrence_key)`: both devices agree the occurrence was completed (advancing the series **once**), while keeping an audit record of both actors' attempts (or flagging a harmless sync notice).
4. **Risk: silent DST corruption**: using static GMT offsets (`UTC+05:30` works for IST, fails for collaborators in London/New York) breaks DST rules. Store IANA zone names (`Asia/Kolkata`, `America/New_York`, `Europe/London`), never numeric offsets.
5. **Risk: calendar sync data loss**: Todoist's design deletes manually added events in the `Todoist` calendar when disconnecting or toggling sync off. TodoWow should never destructively wipe external calendars.
6. **Risk: PWA background alert limits**: on Chrome PWA (Galaxy S23 FE), scheduled alarms can be delayed by Android Doze/battery optimization, and geofencing/DND-bypassing alarms are unavailable. Document this clearly in the PWA UI when alerts are added.
7. **Risk: `day` duration mismatch**: copying Todoist's API (`unit: "day"`, max `2147483647`) without deciding UI semantics creates tasks that web/desktop pickers cannot edit. Pick one coherent contract up front.

## Rules the owner must choose before schema design

These few choices cannot be safely deferred because they shape the core task, occurrence, and reminder tables:

1. **Multi-device recurring completion policy**: when two offline devices complete the same occurrence of an `every` or `every!` task, should the series advance **once** (recommended, keyed by `occurrence_key`, preserving both actor logs) or allow double advancement?
2. **Time-zone picker scope**: match Todoist (floating or current zone only, plus keep existing collaborator zone) or allow picking **any** IANA time zone (recommended for scheduling flights, calls, and collaborators in IST/UK/US)?
3. **DST nonexistent/ambiguous hour rule**: for `02:30` on spring-forward (nonexistent) and `01:30` on fall-back (repeated), pick deterministic rules now (recommended: shift nonexistent forward to first valid instant, pick **first** occurrence for ambiguous times; for `every N hours` floating, choose elapsed duration vs wall-clock math).
4. **Duration contract**: cap at 24h minutes-only (matching Todoist UI), or support multi-day `unit: "day"` (matching Todoist API v1)?
5. **Skip vs postpone vs undo depth**: add a first-class `skip` action (does not increment `completed_count` or `postponed_count`) and persistent undo for recurring completions (recommended: yes, via append-only occurrence events)?
6. **`workday` definition**: hardcode Monday to Friday like Todoist docs, or tie to user/workspace `days_off` (and optional holiday calendar)?
7. **Month-end and leap-day anchoring**: should `every month` started `Jan 31` remember anchor day `31` (`Jan 31 -> Feb 28 -> Mar 31`, recommended) or drift permanently to `28` (`Mar 28`)? And should `every year` on `Feb 29` fall on `Feb 28` or `Mar 1` in non-leap years?
8. **Recurring subtasks cap and ordering**: preserve subtask order and remove the 30-subtask cap (recommended: yes, keep arbitrary order_key), and decide whether sub-subtasks reset recursively or only level 1.
9. **Deadlines on recurring tasks**: allow one-time deadline attached to a recurring task (matching Todoist's `every 2 days {Feb 28}` behavior, auto-hiding or marking expired after the date), or keep deadline strictly mutually exclusive with recurrence? Also decide whether TodoWow wants a real `start_date` field (since Todoist omits it).
10. **Reminder scope for v1**: confirm relative + absolute + recurring reminders now, deferring location reminders until the Windows desktop/PWA phase is evaluated (since Chrome PWA lacks reliable background geofencing and Galaxy S23 FE alert delays are already accepted).

## Checks not performed and source verification

### Checks not performed

- No live Todoist account, beta build, or mobile/desktop client was accessed (`Observed` = none).
- Exact live behavior was not tested for: DST spring-forward/fall-back (`T07` to `T09`), overdue `every week` same-day landing (`T10`), `every month` Jan 31 -> March (`T15`), `every 31st` (`T16`), leap-day `every year` (`T18`), concurrent offline completions (`T19`), final occurrence of `until` (`T27`), `Duplicate` copying `deadline`/`duration`/`recurrence` (`T29`), cross-midnight duration rendering (`T24`), `every workday` vs `user.days_off`, `for 5 times` count syntax, absolute reminder behavior when moving a task, and whether deadlines appear in Google/Outlook Calendar or iCal feeds.
- The Todoist iCal feed Help Center article (`Add a Todoist calendar feed`) was referenced via search summary and related links, not fetched directly with HTTP 200 in this run.
- Context7 was not queried because no third-party library or SDK is being selected in this planning report.
- Android/iOS urgent alarm behavior and Galaxy S23 FE Chrome PWA notification delivery were not tested on hardware.

### Verified official URLs fetched with HTTP 200 on 2026-12-29

- `https://developer.todoist.com/llms.txt`
- `https://developer.todoist.com/api/v1/due-dates.md`
- `https://developer.todoist.com/api/v1/deadlines.md`
- `https://developer.todoist.com/api/v1/reminders.md`
- `https://developer.todoist.com/api/v1/location-reminders.md`
- `https://developer.todoist.com/api/v1/tasks.md`
- `https://developer.todoist.com/api/v1/sync/tasks.md`
- `https://developer.todoist.com/api/v1/sync/reminders.md`
- `https://developer.todoist.com/api/v1/sync/user.md`
- `https://developer.todoist.com/api/v1/sync/overview.md`
- `https://developer.todoist.com/api/v1/migrating-from-v9.md`
- `https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV` (updated 2026-12-22)
- `https://www.todoist.com/help/articles/set-a-fixed-time-or-floating-time-for-a-task-YUYVp27q` (updated 2026-12-10)
- `https://www.todoist.com/help/articles/introduction-to-deadlines-uMqbSLM6U` (updated 2026-12-07)
- `https://www.todoist.com/help/articles/introduction-to-due-dates-and-due-times-q7VobO` (updated 2026-12-22)
- `https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP` (updated 2026-12-10)
- `https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU` (updated 2026-12-22)
- `https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d` (updated 2026-11-23)
- `https://www.todoist.com/help/todoist/integrations/use-the-calendar-integration-rCqwLCt3G` (updated 2026-12-21)
- `https://www.todoist.com/help/todoist/troubleshooting/does-todoist-support-start-dates-qhqlgZhk` (updated 2026-08-28)
- `https://www.todoist.com/help/todoist/features/reset-a-sub-task-in-todoist-V6SRBGPw0` (updated 2026-12-21)
- `https://www.todoist.com/help/todoist/features/use-location-reminders-in-todoist-uGcwH2AJ6` (updated 2026-09-23)
- `https://www.todoist.com/help/todoist/features/add-an-urgent-reminder-in-todoist-WeBYdY5ra` (updated 2026-12-10)
- `https://www.todoist.com/help/todoist/features/introduction-to-tasks-080OAXric` (updated 2026-12-21)
