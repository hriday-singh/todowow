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
| Who handles the private walkthrough? Updated 2026-12-29 | I am running the read-only walkthrough in a separate session. Use only the sanitized result I share here. Keep observations in chat. | The review is already underway. There is no need to inspect the account twice. |
| How does dictation work? | Wispr Flow gives the app text. No recording, transcription or voice infrastructure. If the app splits text into tasks, give me Undo. | I already handle speech outside the app. |
| What can an agent do? | Search, create projects and tasks, return links, edit, reschedule and complete without asking each time. | I want to manage tasks directly through Claude, Codex and Antigravity. |
| How should Stash connect? | Preload a small map of saved links. Run `/stash` with my pasted links and instructions plus fresh links from a private TodoWow inbox via MCP. | I want one review flow without copying the library. |
| What happens after review? | Mark processed, preserve the note, show “Already exists” on a duplicate and allow a separate task. Only I can see the inbox and duplicate checks. | An existing link can still need a new action. My collaborators should learn nothing about my library. |

## 2026-12-29 · Release scope

| Question | Owner decision | Effect |
| --- | --- | --- |
| What counts toward 90%? | Measure the whole active product, including extra platforms. I declined separate personal and team targets. | Include platform gaps even when I have no plans to use those devices. The Windows-only desktop plan still stands. |
| Where will agents run first? | Local Codex, Antigravity and Claude clients. | Give all three a local launcher. Keep the previously approved actions and project permissions. |
| When do team features ship? | I want the full team workspace in the first website release. I declined the smaller sharing-first release. | Include discovery, permissions, workload and reporting in the release checks. |
| What happens after access is revoked? | Clear shared edits on reconnect. No export. | Discard unsent work for the revoked project and remove cached shared data. Protect unrelated work. |
| How late should an alert fire? | One hour, then summarize. | Use the latest relevant reminder within the hour. Summarize older missed alerts once with private wording. |
| Which external integration comes first? | Google Calendar replaces my earlier Outlook choice. Use the account already on my phone. | Show private events and optionally sync task times both ways through a separate TodoWow calendar. I want phone calendar reminders alongside PWA alerts. |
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

TodoWow remains a private quick build with full design review. On 29 December the owner confirmed that implementation waits for the remaining decisions and approvals. The [research review](research/12-planning-review.md) separates proposals from approved scope. See the [release plan](RELEASE.md) for proposed tests and unresolved choices.
