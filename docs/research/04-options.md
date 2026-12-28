# Ideas to test after the core workflows

Independent research · 29 December 2026 · [Decisions](../DECISIONS.md)

The strongest addition for this workflow would be a view of saved ideas that now have a next action. It answers a question that a bookmark list cannot answer on its own. Which references have I actually decided to use this week?

## Ten references

These are public product descriptions and repository examples. The costs and trade-offs are my assessment for TodoWow. I have not installed these products, evaluated code quality or selected a design system.

| Reference | Interaction worth studying | Trade-off for this project |
| --- | --- | --- |
| [tududi](https://tududi.com/) | One capture box can create notes, projects and tasks. | Ambiguous input needs an obvious destination, especially with private links. |
| [Linkwarden](https://docs.linkwarden.app/usage/overview) | Keep a link distinct from tags and collections. | Duplicating a full bookmark library would give Stash a second source of truth. |
| [Vikunja](https://vikunja.io/help/task-relations/) | Blocking a task shows the inverse relationship on the other task. | A link crossing project boundaries can reveal private work. |
| [Planly](https://github.com/hy4hy/Planly) | Duration controls the height of a time block, which can be dragged to reschedule. | Small blocks need keyboard and touch alternatives. Its single-user model does not cover our sharing needs. |
| [Taskcheck](https://github.com/00sapo/taskcheck) | Fit tasks around working hours and calendar events without a model. | Automatically moving a shared commitment can surprise others. |
| [OpenTask](https://github.com/junkdrawerlab/opentask) | Keyboard-oriented smart input and command-line capture. | Keep a common action contract. No need for the voice recording part. |
| [Super Productivity](https://super-productivity.com/) | A task can carry a focus session and appear in a time review. | Tracking time adds effort and could expose private work habits. |
| [Amazing Marvin](https://amazingmarvin.com/features/) | Use estimates during daily planning to see how long the day will take. | Missing estimates must stay visible rather than count as zero. |
| [TickTick](https://ticktick.com/features) | Review the day with multiple reminder choices. | Persistent alerts can become noise and depend on platform capabilities. |
| [Tasks.org](https://tasks.org/) | Offer sync choices such as CalDAV. | Adding a second writable sync system multiplies conflict cases. |

### Five proposals in order

Frequency is a hypothesis until the walkthrough. Test with invented data before expanding scope. Each experiment can be removed without losing tasks.

| Rank | Proposal and example | Cost and privacy | Test and reason to skip |
| --- | --- | --- | --- |
| 1 | Private “Ideas in use” view. Show the saved checkout reference beside the task to test it this week. | Likely frequent, small once linking exists. Owner-only join. | Find five actionable saves among fifty. Skip if a saved filter works just as well. |
| 2 | Repo shortcut. “Add this to the current project” resolves a deliberately bound project ID and returns a link. | Frequent for coding, small. Bind locally, send no path. | Try two identically named projects and a renamed repo. Skip auto-selection if any capture lands in the wrong team. |
| 3 | Day budget. Show 4 hours planned plus 3 unestimated tasks in Today. | Daily, small. Derive from existing durations, no time surveillance. | Compare planning with and without the total for a week. Skip if duration entry is rare. |
| 4 | “Ready now” filter. Hide blocked tasks until a prerequisite finishes. | Weekly, medium. Check each endpoint independently, handle cycles. | Complete a predecessor in a second project. Skip if ordinary labels handle the examples. |
| 5 | Overdue review. Suggest three open slots and preview the affected dates without moving deadlines. | Weekly, medium to high. Calendar availability can stay local. | Replay a backlog of 15 tasks. Skip if most suggestions need correction. |

## Responsive design research

For the later direction review, compare a calm personal list from [Things](https://culturedcode.com/things/), a denser working day from [Super Productivity](https://super-productivity.com/), and a time-first planner from [Planly](https://github.com/hy4hy/Planly). Each emphasizes a different first action. The actual review still needs about ten real product screens, followed by owner selection and live system previews. No visual direction is locked.

Use [Fluent layout guidance](https://fluent2.microsoft.design/layout) and [WCAG reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow) as checks. Evaluate the local Stash report and Better Design shortlist after direction approval. Candidate components for the first review are the task row, capture composer, date and deadline control, project selector, responsive dialog and undo notification.

| Available space or input | Behavior to demonstrate |
| --- | --- |
| 320 CSS px and 400% zoom on a 1280 px viewport | Reflow ordinary content without page-wide horizontal scrolling. Wrap long URLs and keep completion, selection and Undo available. Give genuinely two-dimensional views a list alternative. |
| Phone in portrait or landscape, keyboard open | Bottom sheets for choices, close button, swipe and Back. Reach Save without hiding dictated text. At least 44 px touch targets. |
| Tablet or snapped Windows app | Collapse navigation or details when space runs out. Preserve unsaved input and list position during resizing. |
| Wide and ultrawide | Use a readable task column with optional detail pane. Avoid stretching rows across a whole monitor. |
| Keyboard, touch, mouse, high DPI or reduced motion | No hover-only action. Preserve visible focus, screen-reader names, press feedback and reduced-motion behavior across input changes. |

## Stack to evaluate, in delivery order

1. Website. Follow the existing preference for strict TypeScript, React, Next.js App Router, Tailwind, and a selected ready-made component system. Keep task rules and validation outside routes. Propose a Node API, REST with OpenAPI, PostgreSQL and self-hosted Better Auth. Confirm sign-in and invitation policy before choosing libraries. Make task views operable from local records after first load. Do not require server rendering to type or save a task. Separate durable pending edits from any query cache.
2. PWA. Use the same website and account. Add installation, share receiving and Web Push after the basic offline path works. See [the recovery tests](02-reliability.md). Confirm that an old installed version can still send queued edits after an API upgrade.
3. Windows 11 Home. First candidate is [Tauri](https://v2.tauri.app/concept/architecture/) with a bundled task UI and Rust managing local SQLite, a [tray](https://v2.tauri.app/learn/system-tray/) and [shortcut](https://v2.tauri.app/plugin/global-shortcut/). Keep shared React task components independent of server-only framework code. A small separate capture window should work even when the main workspace and home server are unavailable. Compare [Slint](https://slint.dev/) if measurements show the shared UI cannot meet latency or memory goals. A second UI would require separate component, keyboard and accessibility work.

[Storage Sense](../../../../Windows/storange-sense/src-tauri/Cargo.toml) is the local precedent for a separate MCP binary and SQLite. [HydrateFlow](../../../../Windows/water-reminder/src-tauri/src/lib.rs) shows single-instance routing, hide-to-tray and a reminder engine. Reuse the interaction ideas. Do not enable startup automatically or let an agent bypass account checks by editing the database directly.

### Windows experiment after PWA approval

Record CPU, RAM, display scaling, Windows and WebView versions, battery state and release build ID. Use 10,000 synthetic tasks across 50 projects, a mix of completed work, Unicode, long notes and reminders. Compare the website and packaged app on the same PC with and without the network.

- Measure 20 cold launches and 100 warm trials. Report median and 95th percentile from shortcut to first accepted character, local durable save and search results. Use an external timestamp or recorded key input to include window activation. Proposed initial p95 targets are 150 ms warm capture, 100 ms local save, 200 ms local search and 2 seconds cold start. These are hypotheses, not measurements.
- Record idle CPU, working set and wakeups after ten minutes hidden. Compare battery drain over matched unplugged sessions. Measure the cost of a preloaded capture window before keeping it resident.
- Test focus return, duplicate launch, hotkey conflicts, multiple monitors, screen reader, 100–200% scaling, lock and wake, closed versus hidden, stale reminders, update rollback, SQLite busy or disk full, and recovery after a forced stop. A failed write must retain the typed draft. Verify the packaged app has no dependency on a running web server for local capture.
