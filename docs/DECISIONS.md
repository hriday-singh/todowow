# TodoWow decisions

## 2026-12-25

| Question | Owner decision | Reason |
| --- | --- | --- |
| What are we making? | A personal Todoist replacement targeting roughly 90% of the experience, including Pro capabilities such as deadlines and notifications. | I want my everyday task manager on infrastructure I control. |
| Which client comes first? | Website first, then the PWA, then a fast Rust desktop application. | I want the website working first and a quick desktop experience on my own computer. |
| Where does data live? | Host the main service in Docker at home. Keep a local copy on every client so work can continue through outages. | My home server may be unreachable. |
| What needs special attention? | Instagram links, frequent dictation and an easy MCP install for Antigravity, Claude and Codex. Agents need project and task creation and usable project links. | I capture things on the go and also work through agents. |
| How should research work? Updated 2026-12-29 | Codex and Antigravity should investigate independently. Run TodoWow briefs 01–08 here as Antigravity subagents. I will handle the separate Stash repo prompt and return its findings. Reconcile results, ask reconstruction questions, research gaps, then build. | I want both research passes and will manage changes in the separate Stash project myself. |
| What local work should inform it? | Read KRi8R OS, nearby projects and my existing Rust applications. | Reuse the lessons about PWA updates, sync and desktop behavior. |

## 2026-12-25 clarification

| Question | Owner decision | Reason |
| --- | --- | --- |
| Who uses it? | Me and a few people on shared projects. Include collaboration and team features in the parity target. | My use extends beyond a personal account. This expands the suggested personal-only scope. |
| Which devices? | Test the installed PWA on my Galaxy S23 FE with Chrome. Build the Rust app only for Windows, targeting Windows 11 Home. Support every screen size in the design system. | My devices are test targets. Other window sizes still need to work. |
| What happens during an outage? | Local edits are essential. Phone reminders can arrive late. | Keeping work safe matters more than a second alert service. |
| How does my server connect? | I can point a Cloudflare subdomain at my existing Nginx reverse proxy and route to a Docker port. | Reuse my current home setup. No deployment authorized yet. |
| Who handles the private walkthrough? Updated 2026-12-29 | I completed R04 in a separate session. Use my sanitized summary for planning. Keep the private Playwright files as local references outside Git. | One walkthrough is enough. Keep account observations out of project records. |
| How does dictation work? | Wispr Flow gives the app text. No recording, transcription or voice infrastructure. If the app splits text into tasks, give me Undo. | I already handle speech outside the app. |
| What can an agent do? | Search, create projects and tasks, return links, edit, reschedule and complete without asking each time. | I want to manage tasks directly through Claude, Codex and Antigravity. |
| How should Stash connect? | Preload a small map of saved links. Run `/stash` with my pasted links and instructions plus fresh links from a private TodoWow inbox via MCP. | I want one review flow without copying the library. |
| What happens after review? | Mark processed, preserve the note, show “Already exists” on a duplicate and allow a separate task. Only I can see the inbox and duplicate checks. | An existing link can still need a new action. My collaborators should learn nothing about my library. |

## 2026-12-29 · Release scope

| Question | Owner decision | Effect |
| --- | --- | --- |
| What counts toward 90%? | Keep 90% as a long-term goal across the whole active product, including extra platforms. See how much we can deliver in the website first. I declined separate personal and team targets. | Include platform gaps even when I have no plans to use those devices. The Windows-only desktop plan still stands. |
| Where will agents run first? | Local Codex, Antigravity and Claude clients. | Give all three a local launcher. Keep the previously approved actions and project permissions. |
| When do team features ship? | I want the full team workspace in the first website release. I declined the smaller sharing-first release. | Include discovery, permissions, workload and reporting in the release checks. |
| What happens after access is revoked? | Clear shared edits on reconnect. No export. | Discard unsent work for the revoked project and remove cached shared data. Protect unrelated work. |
| How late should an alert fire? | One hour, then summarize. | Use the latest relevant reminder within the hour. Summarize older missed alerts once with private wording. |
| Which external integration comes first? Updated 2026-12-29 | Prioritize website and PWA notifications on the Galaxy S23 FE. Google Calendar replaces Outlook as a possible fallback only if real-device tests show unresolved alert problems. | Google is optional, independent of login and outside the first website release requirements. |
| How do we bring over existing work? | Active work first, history later. | Rehearse with synthetic data. The read-only walkthrough gives no permission to download or import account data. |

## 2026-12-29 · Reconstruction and hosting

| Question | Owner decision | Effect |
| --- | --- | --- |
| How do we count bundled products? | Split independently testable outcomes and publish both counts. | Keep the original 114 rows visible. Include unbuilt platforms in both scores. |
| Who sees new team projects? | Restricted by default. | Require explicit access unless the admin changes the default. Keep the team-visible option. |
| How should project health work? | Use a local score, reasons and a workload breakdown. | Use visible progress, overdue work and postponements. No model or analysis of descriptions. |
| Whose edit wins offline? | Keep both versions and let me decide when the same field conflicts. | Merge independent fields. Require current access to resolve a conflict. Revocation still clears shared drafts. |
| Which stack should the proposal use? | I like Next.js, React, TypeScript, Node, REST with OpenAPI and IndexedDB. I prefer SQLite unless PostgreSQL is needed for performance. | Use SQLite on local persistent storage. Leave the existing host PostgreSQL service untouched. Measure contention before reconsidering. |
| How much server work can I lose? | Up to one hour after disk failure. | Verify recovery from a separate device. Check the age of the data that can actually be restored. |
| How should people sign in? | Invite-only email and password with Better Auth. | Keep Google Calendar access optional and independent from login. |

## 2026-12-29 · First website priorities

| Question | Owner decision | Effect |
| --- | --- | --- |
| What stays outside this private app? | No billing, subscriptions, commercial plans or public projects. | Retain invitation-based sharing, team-visible projects and the full team workspace. Keep excluded features in both parity totals. |
| Where do screenshots go in the first website release? | Let me paste or attach screenshots to tasks and projects using their existing permissions and the 25 MB per-file limit. | Save the image directly with the work. Defer private Stash screenshot intake and OCR. No built-in AI integrations. |
| Which capture methods ship first? | Keep Quick Add, Wispr Flow text and private link capture. Defer email-to-task and email-to-comment forwarding. | I can still capture tasks and private links directly without setting up inbound email. |
| When should we build a browser extension? | Revisit it after the main product works, if it proves useful. | No extension commitment for the initial website. |
| How should repeats behave? | Advance a given occurrence once across devices. Keep the original month-end day and use the last valid day in shorter months. Move only this occurrence by default. | January 31 goes to February 28 in 2027, then March 31. Offer a separate action to change future dates. |
| What if an offline edit meets a deletion? | Keep the edit recoverable for a user who still has access. Do not automatically restore the task. | A revoked user still loses the affected draft on reconnect without export. |
| What if MCP cannot reach home? | Say the service is unavailable. Leave offline agent queuing for later. | Never claim the agent saved something it could not confirm. Ordinary local client edits still work offline. |
| How large can an attachment be? | Start at 25 MB per file and keep the limit configurable. | Check both sides of the limit and preserve the rest of the draft on failure. |
| What if I delete a linked Google block? | Unlink it and keep the task. | Avoid recreating the deleted block on the next sync. |
| What appears on the lock screen? | Use generic text by default. Let me opt in to task titles. | Keep private details out of default TodoWow notifications. Other calendar apps have their own settings. |
| Which additions do I want? | Include daily capacity, private Ideas in use, overdue review, project aliases and repository binding in first-web planning. | These five additions help with everyday use. Track them separately from the [reference product](PARITY.md). |

## 2026-12-29 · Post-walkthrough product choices

| Question | Owner decision | Reason |
| --- | --- | --- |
| What happens to long or multiline input? | Keep it intact as one item on paste or entry, including Wispr Flow text. Split only on explicit request and provide Undo. | I want to dictate or paste detail without creating unintended tasks. |
| How should private Stash cleanout work? | Select one, several or all links. Queue for review or explicitly dismiss in bulk with Undo. Keep notes either way. | I want to clear large batches quickly. Queuing alone does not confirm an outcome. |
| Which scheduling features ship in v1? | Include times of day, durations, deadlines and custom, relative and recurring reminders. Defer location reminders. | These are required even where the reference product charges for them. |
| Which layouts ship when? | List, Board and Calendar together in website milestone 1. Table immediately afterward, still in the first website release. Keep domain labels alongside projects. | Let me group a board by label and time-block work without turning labels into projects. |
| How should pasted URLs work? | Automatically extract URLs into structured links or private Stash candidates. Handle adjacent text without a space. Preserve the surrounding text, query parameters and exact original for Undo. | Save a usable link without splitting the task or losing context. |
| Who sees a pasted URL on a shared task? | Keep the URL private until I explicitly share it with the task. Stash candidates, notes and duplicate status always stay private. | Sharing a task alone gives no permission to share a link. |
| What qualifies PWA reminders? | On a locked Galaxy S23 FE over three days with phone and server online, every scheduled test alert must appear at its due time or within two minutes, with no duplicates. Test outage catch-up separately. | Investigate failures first. If PWA alerts meet this standard, skip further Google Calendar sync work. |

## 2026-12-29 · Architecture approval

I approve the [database and sync design](ARCHITECTURE.md) and all four recommended defaults. Keep raw Undo text on its originating device through the Undo window. Preserve competing completion and reschedule actions and pause disputed reminders until resolution. Preserve minutes across a skipped hour and show the offset for the first occurrence of a repeated time. Verify off-host snapshots every 30 minutes against the one-hour data-loss limit. Choose the separate destination before installation.

## 2026-12-29 · Visual direction

| Question | Owner decision | Reason |
| --- | --- | --- |
| Which product should guide the design? | Use Todoist alone as the visual reference across List, Board, Calendar and Table. Optimize each layout for mobile. | I like the different ways of viewing work and want those views to work well on my phone. Focus and hierarchy are feature ideas, separate from the visual choice. |

## 2026-12-29 · Focus timer, hierarchy and phone layouts

| Question | Owner decision | Reason |
| --- | --- | --- |
| Should the focus timer ship in the first website release? | Include the optional focus timer in the first website release. Pomodoist example 09 is confirmed as the feature reference, while Todoist stays the sole visual reference. | I want an optional task timer available without changing the Todoist visual direction. |
| What should the focus timer include? | Include both a countdown timer and a stopwatch plus private session history by task. This expands the recommended timer-only default. | I want elapsed-time tracking and per-task session logs kept private to me. |
| What did subtree mean? | Include both nested subtasks (up to four levels, collapsible in List and Board, with a focused branch and visible path back on phones) and a collapsible project tree. | I want structured hierarchy for both tasks inside a view and projects in navigation. |
| How should views adapt on phones? | Keep all four views accessible on phones and remember the chosen layout per view. Board shows one group at a time with swipe and direct jump, Calendar opens on a day, and Table prioritizes the title and selected columns with additional details in a bottom sheet. | I want every layout usable on narrow screens without clutter or horizontal clipping. |

## 2026-12-29 · Design system and branding

| Question | Owner decision | Reason |
| --- | --- | --- |
| Which design system should TodoWow use? | ReUI with Base UI (`@base-ui/react`), borrowing Coss UI drawer patterns where needed for phone bottom sheets. | ReUI covers Board, Tree, Calendar and Table in one registry compatible with Tailwind v4 and shadcn conventions. |
| What brand palette should TodoWow use? | Todoist-inspired warm vermilion accent (`#DC4C3E` light, `#FF6B5B` dark) with contrast-adjusted solid button fills on warm off-white light surfaces (`#FAF8F7` sidebar, `#FFFFFF` canvas) and charcoal dark surfaces (`#1E1E1E` / `#262626`). Keep semantic P1 to P4 priority circles. | I want the calm warmth of Todoist in both light and dark modes with readable WCAG AA contrast. |
| Which typeface should TodoWow use? | Inter with tabular numbers for dates, durations, counts and running timers, plus JetBrains Mono for keyboard shortcuts and code. | Clean legibility on desktop and mobile with aligned numbers. |
| What brand mark, icon system and empty states should TodoWow use? | Plain TodoWow wordmark with a small minimal checkmark mark (no colored tile), Lucide icons wrapped in one shared reactive icon wrapper modelled on KRi8R OS (150 to 300 ms one-shot motion on hover, focus or tap; calm on destructive, warning and security icons; still in dense lists and tables; reduced-motion aware), and custom clean-line SVG drawings in empty states. | Keeps branding light and avoids oversized badges or noisy icons. |
| Which starter components are approved for D05? | Approved all six components and authorized building them in a dedicated light and dark showcase page, with no app pages yet: 1) Task Row and 4-level Subtask Tree Item plus collapsible Project Tree, 2) Quick Add and Capture Bar with private URL extraction and Undo, 3) Shared Responsive Dialog and Phone Bottom Sheet, 4) View Switcher with phone Calendar day header and Board group jump bar, 5) Focus Timer and Stopwatch Strip with private per-task session history, 6) Empty State SVG drawings and Reactive Icon Wrapper. | Review the finished components across desktop and phone before building application pages. |
| Which motion, number and schedule controls should the showcase include? | Rolling numeric transitions with `@number-flow/react`, non-native `react-day-picker` and `@reui/time-picker` selectors for date, time, deadline, duration and reminders (Popover on desktop, bottom sheet on phones), BoardUI-style curved branch connector rails on TaskTree and ProjectTree, and light GPU-first motion across views and controls respecting reduced motion. | Makes changing numbers, scheduling fields, nested hierarchies and view switches clear and responsive without native browser pickers or noisy animation. |

## 2026-12-29 · Website Milestone 1

| Question | Owner decision | Reason |
| --- | --- | --- |
| How should Inbox and project tasks be stored? | Unify personal Inbox, personal projects, and shared projects under one `tasks` table in migration `005` (with a non-shareable private Inbox project row per account), keep author-private links in a separate owner-bound table, and track per-field versions for independent conflict merges. | Avoids duplicating scheduling, labels, and subtasks across two task tables and simplifies triaging tasks out of Inbox. |
| Who sees labels on shared tasks by default? | Keep labels personal by default everywhere. Share a label on a project only when explicitly marked as a shared label. | Prevents personal workflow labels from becoming visible to collaborators on shared projects. |
| In what order should Milestone 1 and Table be built? | Build in four checked, committed slices: `W01e` (schema, sidebar navigation, personal projects, sections, domain labels, and full task details), `W01f` (scheduling plus Today and Upcoming views), `W01g` (List, Board, built-in Calendar, remembered layout per view, and four-level subtasks), and `W01h` (Table view plus Focus Timer and Stopwatch with private history). | Keeps each slice verifiable and leaves the application working after every commit. |
| Which view opens after sign-in? | Open Today once navigation and scheduling exist in `W01f`, with Inbox pinned at the top of the sidebar. Keep Inbox as the landing screen during `W01e`. | Puts the daily schedule first while keeping capture triage one tap away. User-selectable home view follows later under `HIS-06`. |
| Should each finished phase include a handover prompt? | Always write a handover file in `docs/handovers/` and give a short pasteable prompt for the next phase after finishing and committing each phase. | Keeps each new session oriented cleanly without re-reading prior chats. |

## 2026-12-30 · Website priorities and sharing

| Question | Owner decision | Why |
| --- | --- | --- |
| What comes next? | W02 before W04. Start with sharing a single personal project, accepting, leaving and removing access. | Team features depend on access rules. |
| How do invitations work? | Invite an existing account by email address in TodoWow. Accept manually in the app. Change access online. Add links later in W02. | Keep signup invite-only and the first step in the app. |
| What can invitees do? | Choose Viewer or Editor for each invitation. Viewers can read tasks and download images. Only the owner manages access. | I want a read-only choice, beyond the proposed editor-only default. |
| What about URLs in ordinary text? | Review the changes and move detected URLs into private links only after I confirm. Show the audience and warn about original image metadata. | I want to keep the links without sharing them or having to remove them manually. |
| How should W04 count overdue work? | Show it separately until I reschedule it for today. | Today's hours should reflect today's plan. |

## 2026-12-30 · Screenshot attachments

| Question | Decision | Why |
| --- | --- | --- |
| Which website slice follows the layout audit? | Build W01 screenshot attachments next. | I want to attach images directly to tasks and projects. |
| Which image formats should work? | Add HEIC to PNG, JPEG and WebP and convert HEIC for previews. This expands the suggested three formats. | I want to use photos from my phone. |
| What happens when an attached task changes projects? | Show the new audience and ask me to confirm before moving the task and its images. | A move can change who can see the images. |
| Who gets the original image? | Keep the original available for download, strip metadata from previews and warn before sharing the original. | Phone photos can include location data. |
| What happens offline? | Queue attachments locally, check current access and retry automatically. Require a live audience check for moves. | Keep authorized work through an outage and verify who will see the image before moving it. |
| Who can remove a shared image? | Only the uploader and project owner while they have access. | Other editors can use the image without being able to remove it. |
| Where do the images live? | Store files on the home server with SQLite records. Use Sharp and a local HEIC decoder for previews. | Keep photos off external services. |

TodoWow remains a private quick build with full design review. On 29 December 2026 the owner reviewed and approved the finished D05 showcase and asked to start website work. Use the approved components for application pages and show any additions in the showcase first. The installed PWA follows the website, then the Windows Rust app. The [research review](research/12-planning-review.md) separates proposals from approved scope. See the [release plan](RELEASE.md) for proposed tests and unresolved choices.

## 2026-12-30 · Team workspaces

I approved the recommended defaults and the W02b through W02g sequence in the [tracker](TRACKER.md).

| Question | Owner decision | Why |
| --- | --- | --- |
| How do invitation links work? | Existing signed-in accounts can reuse a link for seven days. Let me revoke or regenerate it. Default project links to Viewer and offer Editor. Always ask before joining through a link. | Keep registration separate and show people the access they will receive. |
| When can someone join automatically? | Leave automatic acceptance off by default. Let each person opt in for direct project invitations from current teammates. | Keep unrelated invitations manual. |
| Who manages teams? | Support several teams. Only the app owner creates teams and appoints admins. Members and admins can create projects. Creators manage project access. Transfer team projects before leaving and keep at least one admin. | Keep ownership clear when membership changes. |
| What does team visibility mean? | Preview the name, description and owner. Join as Editor before seeing tasks or files. A whole-team invitation targets current members. Apply admin-selected default collaborators and roles only to new projects. | Keep discovery separate from access and existing audiences stable. |
| How do guests work? | Require admin approval. Show guests only their projects and those collaborators. Hide directories, other projects, reports and templates. Confirming a guest ban cancels pending guest invitations and immediately removes existing guests. Removing members revokes all team projects. Guest access requires a fresh invitation. | Prevent indirect access after removal. |
| Who can report on what? | Members and admins see only currently accessible team projects. Retain activity and support 7, 30 and 90 days and custom ranges. Include assigned, overdue, upcoming, completed and unassigned work, hours, missing estimates and task drill-downs. Exclude private Focus and Stash data. | Every total must reconcile with work the viewer can open. |
| How is health calculated? | Show a local score out of 100 with 50% progress, 30% overdue work and 20% postponements. Show insufficient data until five tasks have meaningful activity. | Make changes easy to explain. |
