# Reconstruct dates, recurrence and reminders

Research TodoWow independently. Target about 90% of Todoist, including personal Pro, collaboration and team features for a small group. Website first, installed Chrome PWA next (Galaxy S23 FE), fast Rust desktop last (Windows 11 Home only). The design system must adapt to all screen sizes. Docker at home behind a Cloudflare subdomain and Nginx. Offline editing on every client is essential. Delayed alerts are acceptable. Wispr Flow supplies text. No transcription feature. Make splitting undoable. Agents can read, create, edit, reschedule and complete within granted access without per-action confirmation. Only the owner can see the private Stash inbox or duplicate results. Planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Work out the exact behavior a user expects when they postpone a task, complete it late or change its deadline. Use current official Todoist docs, public API examples and dated release notes. Compare any conflicting sources.

Distinguish work date, start time, floating versus fixed time, duration alone, deadline, all-day, time zone, recurrence anchor, completion event and reminder. Research natural-language shortcuts, every versus every!, nth weekday, last workday, end conditions, missed occurrences, complete forever, undo, skip, duplicate, subtasks, overdue, relative/absolute/repeating/location alerts and calendar round trips. Explain what changes when the planned day moves and what remains fixed.

## What to return

Return at least 25 input/output cases with a fixed clock, zone, initial fields, action, final fields, next instance and alert time. Include Asia/Kolkata, travel, a DST change, leap day, month end and two offline devices completing the same occurrence. Mark undocumented cases as experiments. Separate Todoist behavior from any recommended improvement. List the few rules the owner must choose before schema design.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/02-dates.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
