# TodoWow Research: Useful Ideas Beyond Todoist (07-alternatives)

**Research date:** 2026-12-29
**Scope:** Planning only. Independent evaluation of 11 primary products (plus 2 evaluated/replaced GitHub references), public screen links, maintenance/issue evidence, design-system density and resizing patterns (separate from product references), five ranked transferable ideas, requested parity vs. additions, and three visual-direction references. No design system selection, mockups, installs, code changes, or commits.
**Local inputs read:**
- `C:\Users\clash\Desktop\Codes\Web apps\todowow\docs\antigravity\07-alternatives.md` (brief)
- `C:\Users\clash\Desktop\Codes\Web apps\todowow\docs\DECISIONS.md` (owner decisions dated 2026-12-25, updated 2026-12-29)
- `C:\Users\clash\stash\reports\ready-made-design-systems.md` (lines 26, 29, 59, 83; report audit date 2026-12-23)

**Evidence tag legend:**
- `[Observed]`: Directly returned by live HTTP response, public GitHub REST API, repository README/license/release/issue payload, or local file read during this session.
- `[Doc]`: Stated in official product documentation, pricing page, changelog, or public search summary of official pages.
- `[Inference]`: Judgment or architectural implication drawn from `[Observed]` and `[Doc]` evidence.
- `[Open Question]`: Unconfirmed or requires owner decision / hands-on testing before implementation.

---

## Recommendation (Short)

Build **TodoWow** to hit Todoist parity first (`docs/DECISIONS.md:5-26`), then borrow **only five low-privacy-cost, reversible interaction patterns** from outside Todoist:

1. **Draft-review sheet with Undo for pasted text splitting** (adapted from Pomodoist v1.1.20 Voice Quick Add review flow, using Wispr Flow plain text instead of audio/transcription).
2. **Deferred "Backburner / someday" toggle with optional start date resurfacing** (adapted from Amazing Marvin Backburner).
3. **One-tap "Reschedule overdue" + explicit recurring-instance rules** (Todoist overdue batching + Things 3.23 early-complete / one-time reschedule prompt).
4. **Descriptive blocking relations with strict server-side permission checks** (adapted from Vikunja task relations, directly mitigating `CVE-2026-33676` / `GHSA-8cmm-j6c4-rr8v`).
5. **Lightweight daily time budget / capacity bar** (adapted from Amazing Marvin Capacity Planning + Super Productivity time estimates, without mandatory timer tracking).

**Biggest non-obvious warning from live evidence:** Even mature self-hosted tools break in **two predictable places** that match TodoWow's highest-risk surface: (a) **cross-project / agent authorization leaks** (Vikunja `v2.9.0` fixed 26 security advisories in a single release on 2026-12-18, after earlier `CVE-2026-33676` leaked related-task objects across project boundaries) and (b) **offline sync overwrites and MCP timezone/filter bugs** (Super Productivity open sync issues `#11892`, `#12657`, `#12733`, `#12925`; tududi open MCP issues `#2208`, `#2210`). Treat server-side authorization checks across REST, sync, relations, and MCP — plus explicit local conflict rules — as foundational before adding extra productivity modes.

**Counterexample to borrowing broadly:** Amazing Marvin's extreme strategy configurability and Super Productivity's deep time-tracking/sync options both show real maintenance and cognitive-load costs (users report spending time maintaining strategies instead of finishing tasks, plus slow/manual sync on mobile). If TodoWow tries to ship every niche mode from these 11 apps, it will miss its core Todoist parity and offline-trust goals.

---

## 1. Product References (11 Verified Products, Separate from Design Systems)

All repository metadata below was pulled directly from the public GitHub REST API (`api.github.com/repos/...`) on **2026-12-29** `[Observed]`.

### Summary Matrix

| # | Product | Category | Plan / License | Maturity & Repo Activity (2026-12-29) | Primary Concrete Interaction Studied | Key Observed Drawback |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Todoist** | Commercial personal + team task manager | Freemium: Beginner $0; Pro $5/mo annual ($7/mo monthly); Business $8/user/mo annual ($10/user/mo monthly) `[Doc]` | Mature commercial baseline; official MCP endpoint live (`ai.todoist.net/mcp`) `[Doc]` | **Overdue recovery & keyboard speed:** `Reschedule` batch action in Today + `Cmd/Ctrl+K` Command Menu + `Q` quick add `[Doc]` | Pro paywall on reminders/calendar/deadlines; recurring tasks shift date rather than creating fresh instances; no true blocking dependencies; complaints about front-end shortcuts breaking & offline edge cases `[Doc]` |
| 2 | **TickTick** | Commercial all-in-one task + calendar + habit | Freemium: Free $0; Premium ~$3.59–$3.99/mo annual `[Doc]` | Mature commercial app across Web/Windows/Android/iOS `[Doc]` | **Time budgets / focus:** Built-in Pomodoro timer + calendar drag-to-timeblock + Eisenhower Matrix `[Doc]` | Cross-device notification desync (alarm fires after completion elsewhere), shallow subtasks/no real blocking dependencies, opaque ownership / no zero-knowledge E2EE `[Doc]` |
| 3 | **Things 3** | Commercial Apple-only personal task manager | One-time per platform: Mac ~$49.99, iPad ~$19.99, iPhone ~$9.99 (no subscription) `[Doc]` | Mature; **Things 3.26** (Dec 2026) added MCP public beta; **3.23** (Aug 2026) reworked repeating tasks `[Doc]` | **Inbox triage, repeating reschedule, & agent handoff:** Global Quick Entry w/ Autofill + 3.23 complete-early/one-time-reschedule prompt + URL scheme & MCP `[Doc]` | Apple-only (no Windows, Android, or web client); no collaboration/shared lists; no native dependencies or file attachments `[Doc]` |
| 4 | **Amazing Marvin** | Commercial customizable planner / ADHD workflows | Paid only (~$8/mo annual / $12/mo monthly; trial available) `[Doc]` | Mature bootstrapped app; local IndexedDB architecture `[Doc]` | **Overdue recovery, resurfacing & capacity:** Rollover Scheduled Tasks + Backburner (`B`) with start-date resurfacing + Procrastination Wizard + Capacity Planning bar `[Doc]` | Choice paralysis and high setup maintenance; mobile app lacks background sync and has slow initial load on large local DBs `[Doc]` |
| 5 | **Super Productivity** | Open-source personal task + time tracker | Free, **MIT** `[Observed]` | High maturity: **24,992 stars**, 1,318 open issues, `v20.4.0` (2026-12-18), pushed **2026-12-28** `[Observed]` | **Time tracking + offline-first local storage:** Pause recurring tasks until date, takeover guard for timer running on another device, local-first + optional sync `[Observed]` | Active sync/overwrite bugs (e.g. `#11892`, `#12657`, `#12733`, `#12925`), Android notification completion not sent until app opens (`#13012`), heavy time-tracking UI if users only want tasks `[Observed]` |
| 6 | **Vikunja** | Self-hosted project + team task manager | Self-hosted **AGPL-3.0**; hosted Cloud / Pro tiers `[Observed]` | Mature: **6,500 stars**, 350 open issues, `v2.9.1` (2026-12-18), pushed **2026-12-28** `[Observed]` | **Blocking dependencies:** Task relations (`blocking` / `blocked by`, subtasks, related) rendered in Gantt arrows & task sidebar `[Doc]` | Heavy security maintenance (**26 advisories fixed in `2.9.0`**; earlier **`CVE-2026-33676`** cross-project leak via task relations); web PWA lacks full offline mutation sync (new mobile app w/ offline in Android beta); SQLite WAL locking (`#4512`) `[Observed]` |
| 7 | **Tasks.org** | Open-source Android + alpha Desktop task manager | **GPL-3.0**; optional Tasks.org Cloud / donations `[Observed]` | Mature: **5,913 stars**, 1,314 open issues, `15.16` (2026-12-27), pushed **2026-12-28** `[Observed]` | **Offline trust & CalDAV standards:** Works 100% locally without an account; `15.15`/`15.16` added Kanban board synced via iCalendar `STATUS` + `Ctrl+K` desktop search `[Observed]` `[Doc]` | Ongoing CalDAV/DAVx⁵ edge cases (e.g. reminders not syncing with Nextcloud `#4944`), widget chip clipping (`#5008`), desktop client still alpha `[Observed]` |
| 8 | **Linkwarden** | Self-hosted bookmark + archival manager | **AGPL-3.0**; optional Cloud `[Observed]` | Mature: **20,878 stars**, 371 open issues, `v2.18.0` (2026-12-22), pushed **2026-12-28** `[Observed]` | **Resurfacing saved links:** Boolean/exact-phrase search (`AND`/`OR`/exclusions) + screenshot/PDF/HTML archival against link rot `[Observed]` | Server-side scraping fails behind **Instagram login walls** (requires authenticated browser extension upload or SingleFile); duplicate link stacking still an open feature request (`#1463`) `[Observed]` `[Doc]` |
| 9 | **tududi** | Self-hosted personal organizer (Areas/Projects/Tasks/Notes) | **MIT**; optional hosted subscription `[Observed]` | Growing: **3,637 stars**, 20 open issues, `v2.1.12` (2026-12-28), pushed **2026-12-28** `[Observed]` | **Handing a workspace to an agent:** Built-in MCP server with OAuth sign-in + hierarchical Areas/Projects/Tasks/Notes + completion-based recurrence `[Observed]` `[Doc]` | **Breaking DB shift:** `v2.0.0` **dropped SQLite** (PostgreSQL-only now); real MCP edge-case bugs in date-only UTC parsing (`#2208`) and inverted `archived` filter (`#2210`); double-counted last recurring occurrence (`#2216`, fixed in `v2.1.12`) `[Observed]` |
| 10 | **OpenTodo** *(small/newer GitHub project #1)* | Self-hosted, local-first Todoist alternative | **AGPL-3.0** `[Observed]` | Rapidly maturing: **2,128 stars**, 145 open issues, `v1.32.0` (2026-12-28), pushed **2026-12-28** `[Observed]` | **Offline sync + inbox triage + MCP/CLI:** Plain-language quick add, offline edits syncing on reconnect, iPhone quick-triage sheet (`#3746`), REST + `ot` CLI + MCP (`#3320`, `#3345`), optional E2EE `[Observed]` | Fast-moving scope risk (People CRM, Outlook add-in, Jira/Linear sync, habits); solo self-hosters asking for a "personal mode" to hide collaboration UI (`#3743`); AGPL-3.0 license `[Observed]` |
| 11 | **Pomodoist** *(small personal GitHub project #2)* | Open-source self-hosted Todoist + Pomodoro app | **AGPL-3.0** `[Observed]` | Small active repo: **333 stars**, 32 open issues, `v1.1.20` (2026-11-24), pushed **2026-12-26** `[Observed]` | **Dictation draft-review & compact phone planning:** `Voice Quick Add` full-screen ordered draft review (subtasks grouped under parents, tap to adjust before committing) + 2×2 Priority Matrix on small screens + MCP config `[Observed]` | Built-in Whisper/cloud transcription is **out of scope for TodoWow** (Wispr Flow supplies plain text); open bugs on daily recurrence reverting (`#335`) and stale search results after reopen (`#334`); mascot/3D companion adds non-core UI weight `[Observed]` |

#### Replaced / Extra GitHub References Checked (Not Counted as Primary 11)
- **TaskTrove (`dohsimpson/TaskTrove`)** — 1,100 stars, 34 open issues, latest tag `v0.12.4` published **2026-01-09**, `pushed_at: 2026-01-09T20:52:24Z` (~11.6 months inactive as of 2026-12-29), GitHub API license `NOASSERTION` (`LICENSE.md` uses a **Sustainable Use License** with `.pro.*` files excluded from reuse) `[Observed]`. Replaced in the primary slot by **OpenTodo** and **Pomodoist** because of the nearly 12-month commit stall and non-OSI/source-available license. Still useful as a negative UX warning: open issue `#263` documents *"Sidebar footer popover cut off on mobile web."* (`https://github.com/dohsimpson/TaskTrove/issues/263`, updated 2026-04-11) `[Observed]`.
- **Donetick (`donetick/donetick`)** — 2,852 stars, AGPL-3.0, 265 open issues, `v0.1.91` (2026-12-02), pushed 2026-12-28 `[Observed]`. Good reference for shared chore rotation and an opt-in `/mcp` endpoint (`DT_MCP_ENABLED`, disabled by default) that wraps existing API rate limits and permissions `[Doc]`. Not counted above because it focuses on rotating chores rather than Todoist-style project tasks.

---

### Detailed Per-Product Evidence, Maintenance Signals & Drawbacks

#### 1. Todoist
- **Official links:** [Pricing](https://www.todoist.com/pricing) `[Observed: HTTP 200]`, [Features](https://todoist.com/features) `[Observed: HTTP 200]`, [Help Center](https://www.todoist.com/help) `[Observed: HTTP 200]`, [Developer Portal](https://developer.todoist.com/) `[Observed: HTTP 200]`.
- **Plan & cost:** Beginner ($0, 5 personal + 5 team projects, 3 filters, 1 calendar), Pro ($5/mo annual or $7/mo monthly, 300 personal projects, 150 filters, 3 calendars, custom reminders, deadlines, calendar layout, task durations), Business ($8/user/mo annual or $10/user/mo monthly, 500 team projects). Global Pro pricing adjusted in Dec 2025 `[Doc]`.
- **Concrete interaction (overdue recovery + keyboard + MCP):** `Reschedule` mass action at top-right of overdue tasks in Today; `Cmd/Ctrl+K` Command Menu, `Q` quick add, `/` search, `?` shortcut overlay, `G` then `H/T/U` navigation; official OAuth MCP endpoint (`https://ai.todoist.net/mcp`) with Read-Only vs. Full Access `[Doc]`. Ramble handles voice capture server-side, which TodoWow intentionally skips (`docs/DECISIONS.md:22`).
- **Observed drawbacks / failures:** Custom reminders, deadlines, and calendar grid sit behind Pro; recurring tasks advance the single task's date rather than creating fresh instances, and `every` vs. `every!` confuses users; custom filter views lack free manual sorting across mixed projects; no native blocking dependencies; offline mode requires being signed in beforehand and users report occasional sync conflicts `[Doc]`.
- **Note on URL verification:** Deep help article slugs returned by search (`reschedule-overdue-tasks-in-todoist-k6u7w2`, `use-keyboard-shortcuts-in-todoist-WyWr67`, `todoist-mcp-server-7bK2g0`) redirected to `https://www.todoist.com/help` when fetched with HTTP HEAD `[Observed]`. Only the canonical hub URLs are cited above.

#### 2. TickTick
- **Official links:** [Features](https://ticktick.com/features) `[Observed: HTTP 200]`, [Upgrade / Pricing](https://ticktick.com/upgrade) `[Observed: HTTP 200]`.
- **Concrete interaction (time budgets & focus):** Drag tasks onto a day/week/month calendar timeline, run a built-in Pomodoro timer with white noise, and sort tasks into an Eisenhower Matrix `[Doc]`.
- **Observed drawbacks / failures:** Users report reminder alarms firing on secondary devices after completion on another device, occasional database rollback/ghost tasks across Windows + Android/iOS, shallow checklists instead of real multi-tier blocking dependencies, and privacy concerns over opaque corporate ownership and lack of zero-knowledge E2EE `[Doc]`.

#### 3. Things 3 (Cultured Code)
- **Official links:** [Overview](https://culturedcode.com/things/) `[Observed: HTTP 200]`, [Features](https://culturedcode.com/things/features/) `[Observed: HTTP 200]`, [Blog / Release Notes](https://culturedcode.com/things/blog/) `[Observed: HTTP 200]`, [Support 2803579](https://culturedcode.com/things/support/articles/2803579/) `[Observed: HTTP 200]`, [Support 2803582](https://culturedcode.com/things/support/articles/2803582/) `[Observed: HTTP 200]`.
- **Recent version milestones:** Things **3.23** (Aug 2026) overhauled repeating to-dos (complete early, reschedule with one-time exception vs. rule change prompt, start early up to 100 days). Things **3.26** (Dec 2026) introduced public beta **MCP** support (local Mac MCP server + Things Cloud server) `[Doc]`.
- **Concrete interaction (inbox triage + repeating reschedule + agent handoff):** Global Quick Entry with Autofill captures selected text and source URL directly into a task note; URL scheme + MCP handle automation `[Doc]`.
- **Observed drawbacks / failures:** Apple-only (zero Windows, Android, or web client — disqualifies it directly against TodoWow's Windows 11 + Galaxy S23 FE targets); zero collaboration or shared lists; no task dependencies; no file/image attachments `[Doc]`.

#### 4. Amazing Marvin
- **Official links:** [Homepage](https://amazingmarvin.com/) `[Observed: HTTP 200]`, [Pricing](https://amazingmarvin.com/pricing/) `[Observed: HTTP 200]`, [Backburner](https://help.amazingmarvin.com/amazing-marvin/backburner) `[Observed: HTTP 200]`, [Rollover Scheduled Tasks](https://help.amazingmarvin.com/amazing-marvin/rollover-scheduled-tasks) `[Observed: HTTP 200]`. *(Note: an older slug `.../1950240-procrastination-wizard` redirected to `/time-blocking` `[Observed]`, so it is not cited as a direct link.)*
- **Concrete interaction (resurfacing + overdue rollover + time capacity):** Backburner (`B`) hides parked tasks/projects from the active list and automatically resurfaces them on their start/defer date. Rollover Scheduled Tasks moves missed day-only tasks to today while leaving timed appointments in place. Capacity Planning compares summed task time estimates against available daily/weekly capacity `[Doc]`.
- **Observed drawbacks / failures:** Modular "strategies" create choice paralysis and ongoing configuration maintenance. Mobile app uses a local IndexedDB store with no background sync, causing slow startup on large datasets and manual pull-to-refresh friction `[Doc]`.

#### 5. Super Productivity
- **Official links:** [Website](https://super-productivity.com/) `[Observed: HTTP 200]`, [GitHub Repo](https://github.com/super-productivity/super-productivity) `[Observed]`, [v20.4.0 Release](https://github.com/super-productivity/super-productivity/releases/tag/v20.4.0) `[Observed]`.
- **Repo stats (2026-12-29):** 24,992 stars, MIT license, 1,318 open issues, latest release `v20.4.0` (2026-12-18), last pushed `2026-12-28T19:14:07Z` `[Observed]`.
- **Concrete interaction (time tracking & multi-device guard):** `v20.4.0` lets users pause recurring tasks until a chosen date, opens search as an overlay panel over the current view, shows parent task directly below the title in details, and **prompts before taking over a timer running on another device** (`#12323`) `[Observed]`.
- **Observed drawbacks / real issues:**
  - [`#11892`](https://github.com/super-productivity/super-productivity/issues/11892) (open, updated 2026-11-27): *"Sync: an unsynced time delta beside another device's full-task update overwrites that device's edits"* `[Observed]`.
  - [`#12657`](https://github.com/super-productivity/super-productivity/issues/12657) (open, updated 2026-12-21): *"Sync: due day lost or move undone when a tracked task is moved on another device"* `[Observed]`.
  - [`#12925`](https://github.com/super-productivity/super-productivity/issues/12925) (open, updated 2026-12-26): *"Sync: when two devices count the same habit, one count is lost on every device"* `[Observed]`.
  - [`#12733`](https://github.com/super-productivity/super-productivity/issues/12733) (open, updated 2026-12-28): *"Sync: six small findings from the December 2026 analysis"* `[Observed]`.
  - [`#13012`](https://github.com/super-productivity/super-productivity/issues/13012) (open, updated 2026-12-28): *"Completed tasks from Android notification don't send until app is opened"* `[Observed]`.
- **Lesson for TodoWow:** Never sync whole task records blindly when field-level mutations or offline counters exist; use explicit field-level/op-log merges and show pending unsynced state clearly.

#### 6. Vikunja
- **Official links:** [Website](https://vikunja.io/) `[Observed: HTTP 200]`, [Features](https://vikunja.io/features/) `[Observed: HTTP 200]`, [2.9.0/2.9.1 Changelog](https://vikunja.io/changelog/vikunja-2.9.0-was-released/) `[Observed: HTTP 200]`, [GitHub Repo](https://github.com/go-vikunja/vikunja) `[Observed]`, [v2.9.1 Release](https://github.com/go-vikunja/vikunja/releases/tag/v2.9.1) `[Observed]`. *(Note: `vikunja.io/docs/task-relations/` returned HTTP 404 `[Observed]`.)*
- **Repo stats (2026-12-29):** 6,500 stars, AGPL-3.0 license, 350 open issues, latest release `v2.9.1` (2026-12-18), last pushed `2026-12-28T05:48:25Z` `[Observed]`.
- **Concrete interaction (blocking dependencies & bulk edit):** Task relations connect tasks (subtasks, related, blocking/blocked by) and appear in Gantt arrows and the task sidebar `[Doc]`. `v2.9.0` added bulk editing in list and table views, plus a new mobile app with offline support in Android beta `[Observed]`.
- **Observed drawbacks / security & maintenance burden:**
  - `v2.9.0` changelog (2026-12-18) states: *"26 advisories in total: 1 high, 15 medium and 10 low. All are fixed in this release. Eleven of them came out of my own automated security review of the codebase... 798 commits, including 163 features, 309 fixes, and 53 dependency updates."* `[Observed]`
  - [`GHSA-8cmm-j6c4-rr8v` / `CVE-2026-33676`](https://github.com/advisories/GHSA-8cmm-j6c4-rr8v) (published 2026-03-25, medium): *"Cross-Project Information Disclosure via Task Relations — Missing Authorization Check on Related Task Read."* Fixed in `v2.2.1` `[Observed]`.
  - [`#4512`](https://github.com/go-vikunja/vikunja/issues/4512) (closed 2026-12-10): *"SQLite: serial requests intermittently fail with 'database is locked' after async listeners write (stale WAL snapshot)"* `[Observed]`.
  - [`#1460`](https://github.com/go-vikunja/vikunja/issues/1460) (open, updated 2026-12-20): *"Live state synchronization of projects using websockets"* `[Observed]`.
  - [`#4056`](https://github.com/go-vikunja/vikunja/issues/4056) (closed 2026-12-17): *"Can't create a related task with the same title as an existing task"* `[Observed]`.
- **Lesson for TodoWow:** Any cross-entity join (related tasks, duplicate checks, Stash links, MCP reads) **must** re-check project membership and owner-only visibility per target row on the server.

#### 7. Tasks.org
- **Official links:** [Website](https://tasks.org/) `[Observed: HTTP 200]`, [Docs Hub](https://tasks.org/docs/) `[Observed: HTTP 200]`, [GitHub Repo](https://github.com/tasks/tasks) `[Observed]`, [15.16 Release](https://github.com/tasks/tasks/releases/tag/15.16) `[Observed]`. *(Note: `tasks.org/docs/caldav/` returned HTTP 404 `[Observed]`.)*
- **Repo stats (2026-12-29):** 5,913 stars, GPL-3.0 license, 1,314 open issues, latest release `15.16` (2026-12-27), last pushed `2026-12-28T19:30:21Z` `[Observed]`.
- **Concrete interaction (offline trust & interoperable board view):** Works fully offline with zero account required; `15.15` added Kanban Board view synced via standard iCalendar `STATUS` property across CalDAV/DAVx⁵/EteSync, and `15.16` added `Ctrl+K` desktop search `[Observed]` `[Doc]`.
- **Observed drawbacks / real issues:**
  - [`#4944`](https://github.com/tasks/tasks/issues/4944) (open, updated 2026-12-28): *"Reminders not synchronizing with Nextcloud (via DAVx⁵)"* `[Observed]`.
  - [`#5008`](https://github.com/tasks/tasks/issues/5008) (open, updated 2026-12-24): *"Home screen widget clips task rows when tag chips are displayed"* `[Observed]`.
  - Desktop client remains labeled **alpha** in the README `[Observed]`.

#### 8. Linkwarden
- **Official links:** [Website](https://linkwarden.app/) `[Observed: HTTP 200]`, [Docs](https://docs.linkwarden.app/) `[Observed: HTTP 200]`, [GitHub Repo](https://github.com/linkwarden/linkwarden) `[Observed]`, [v2.18.0 Release](https://github.com/linkwarden/linkwarden/releases/tag/v2.18.0) `[Observed]`.
- **Repo stats (2026-12-29):** 20,878 stars, AGPL-3.0 license, 371 open issues, latest release `v2.18.0` (2026-12-22), last pushed `2026-12-28T03:29:07Z` `[Observed]`.
- **Concrete interaction (resurfacing & preserving saved links):** `v2.18.0` overhauled search to support exact phrases, `AND`/`OR`, grouping, and exclusions, alongside automatic screenshot, PDF, and single-HTML archival against link rot `[Observed]`.
- **Observed drawbacks / real issues:**
  - **Instagram login walls break server-side capture:** Backend scraper cannot read authenticated Instagram pages without session injection; Linkwarden's workaround is uploading an image via its browser extension from an already-logged-in session or using SingleFile `[Doc]`. This reinforces TodoWow's decision not to scrape Instagram directly inside the task server (`docs/DECISIONS.md:24-25`).
  - [`#1463`](https://github.com/linkwarden/linkwarden/issues/1463) (open, updated 2026-12-27): *"Feature: Duplicate link stacking / URL archiving"* — duplicate handling is still an open gap `[Observed]`.

#### 9. tududi
- **Official links:** [Website](https://tududi.com/) `[Observed: HTTP 200]`, [GitHub Repo](https://github.com/chrisvel/tududi) `[Observed]`, [v2.1.12 Release](https://github.com/chrisvel/tududi/releases/tag/v2.1.12) `[Observed]`.
- **Repo stats (2026-12-29):** 3,637 stars, MIT license, 20 open issues, latest release `v2.1.12` (2026-12-28), last pushed `2026-12-28T18:28:24Z` `[Observed]`.
- **Concrete interaction (MCP agent access):** Built-in MCP server with OAuth sign-in, plus REST API keys and Areas → Projects → Tasks/Notes hierarchy `[Observed]` `[Doc]`.
- **Observed drawbacks / real issues:**
  - **Breaking database migration:** README warns explicitly that **v2.0.0 runs on PostgreSQL only and removed SQLite support** `[Observed]`. Good lesson: choose PostgreSQL up front for the Docker server rather than migrating off SQLite later.
  - [`#2208`](https://github.com/chrisvel/tududi/issues/2208) (open, updated 2026-12-27): *"[BUG] MCP get_habit_completions / get_habit_stats read date-only ranges as UTC midnight (single day empty, end day dropped, west-of-UTC users shifted)"* `[Observed]`.
  - [`#2210`](https://github.com/chrisvel/tududi/issues/2210) (open, updated 2026-12-26): *"[BUG] MCP list_people with archived: true returns only archived contacts, though documented as 'Include archived contacts'"* `[Observed]`.
  - [`#2216`](https://github.com/chrisvel/tududi/issues/2216) (closed 2026-12-28): *"[BUG] Last occurrence of a recurring task is counted twice in completed today and weekly completions"* `[Observed]`.
- **Lesson for TodoWow:** Test MCP date-only parameters in the user's **local timezone** (including IST `+05:30`!) and write explicit contract tests for boolean filter flags (`includeArchived` vs. `onlyArchived`).

#### 10. OpenTodo (Small/Newer GitHub Project #1)
- **Official links:** [Website](https://open-todo.app/) `[Observed: HTTP 200]`, [GitHub Repo](https://github.com/OpenTodoApp/OpenTodo) `[Observed]`, [v1.32.0 Release](https://github.com/OpenTodoApp/OpenTodo/releases/tag/v1.32.0) `[Observed]`.
- **Repo stats (2026-12-29):** 2,128 stars, AGPL-3.0 license, 145 open issues, latest release `v1.32.0` (2026-12-28), last pushed `2026-12-28T19:32:46Z` `[Observed]`.
- **Concrete interaction (mobile quick-triage sheet + offline sync + CLI/MCP):** README demo showcases plain-language quick add with chips, moving a board card, and adding a task offline that syncs on reconnect. `v1.32.0` adds an iPhone quick-triage sheet on tap/swipe (rename, Today/Tomorrow/Next week/No date in one tap, project, priority — `#3746`), plus `ot` CLI, REST API, and MCP with granular opt-in toggles (*"Let AI apps see my people"*) `[Observed]`.
- **Observed drawbacks / real issues:**
  - Rapidly expanding scope (People CRM, Outlook add-in, OmniFocus importer, Jira/Linear sync) risks clutter; [`#3743`](https://github.com/OpenTodoApp/OpenTodo/issues/3743) (open, updated 2026-12-27) requests a *"personal mode" preset that hides all collaboration UI for solo self-hosters* `[Observed]`.
  - [`#3320`](https://github.com/OpenTodoApp/OpenTodo/issues/3320) (open, updated 2026-12-20): docs still catching up for connecting Codex/ChatGPT desktop over MCP `[Observed]`.
  - [`#3345`](https://github.com/OpenTodoApp/OpenTodo/issues/3345) (open, updated 2026-12-20): MCP lacks coverage for some planning primitives (objectives, frames, slots) `[Observed]`.

#### 11. Pomodoist (Small Personal GitHub Project #2)
- **Official links:** [Website](https://pomodoist.com/) `[Observed: HTTP 200]`, [GitHub Repo](https://github.com/Kabanya/Pomodoist) `[Observed]`, [v1.1.20 Release](https://github.com/Kabanya/Pomodoist/releases/tag/v1.1.20) `[Observed]`.
- **Repo stats (2026-12-29):** 333 stars, AGPL-3.0 license, 32 open issues, latest release `v1.1.20` (2026-11-24), last pushed `2026-12-26T16:04:08Z` `[Observed]`.
- **Concrete interaction (draft-review before splitting + small-screen 2×2 matrix):** `v1.1.20` shows a full-screen draft review list keeping tasks in order with subtasks grouped under parents; tapping a draft adjusts date/project/priority before committing `[Observed]`. Note: Pomodoist bundles Whisper/cloud transcription, which **TodoWow explicitly excludes** because Wispr Flow supplies plain text (`docs/DECISIONS.md:22`). Its **review-before-commit** UI (plus TodoWow's required Undo) is the transferable idea. Its compact mobile Priority Matrix also demonstrates a 2×2 tile header above the filtered task list `[Observed]`.
- **Observed drawbacks / real issues:**
  - [`#335`](https://github.com/Kabanya/Pomodoist/issues/335) (open, updated 2026-12-23): *"Daily recurrence setting automatically reverts to 'Never' shortly after saving"* `[Observed]`.
  - [`#334`](https://github.com/Kabanya/Pomodoist/issues/334) (open, updated 2026-12-23): *"Reopened tasks remain visible in Completed search results until the filter is changed"* `[Observed]`.
  - Animated 3D mascot (`Pomo`) is cute but adds asset/animation complexity outside TodoWow's core goal `[Inference]`.

---

## 2. Direct Public Screen Links (For Later Design-Direction Review)

These links point to real public product screenshots, demos, or GIFs referenced directly from the products' official READMEs or websites. *(Image and demo HTTP status checks ran in background task `task-66`; see Section 8 for exact verification status.)*

- **Todoist:** [https://todoist.com/features](https://todoist.com/features) (live feature visuals) `[Observed: HTTP 200]`
- **TickTick:** [https://ticktick.com/features](https://ticktick.com/features) (calendar, Eisenhower, Pomodoro previews) `[Observed: HTTP 200]`
- **Things 3:** [https://culturedcode.com/things/features/](https://culturedcode.com/things/features/) (macOS/iOS calm task list & headings) `[Observed: HTTP 200]`
- **Amazing Marvin:** [https://amazingmarvin.com/](https://amazingmarvin.com/) (Backburner, day planner, strategy views) `[Observed: HTTP 200]`
- **Super Productivity:**
  - Live web app: [https://app.super-productivity.com](https://app.super-productivity.com) `[Observed: HTTP 200]`
  - Banner (in repo README): `https://github.com/super-productivity/super-productivity/raw/master/docs/screens/banner.png` `[Observed in README; raw asset fetch returned ERR/timeout]`
- **Vikunja:**
  - Live demo: [https://try.vikunja.io](https://try.vikunja.io) (no sign-up) `[Observed: HTTP 200]`
  - Feature screens: [https://vikunja.io/features/](https://vikunja.io/features/) `[Observed: HTTP 200]`
- **Tasks.org:**
  - Desktop/Android downloads & release visuals: [https://github.com/tasks/tasks/releases/tag/15.16](https://github.com/tasks/tasks/releases/tag/15.16) `[Observed]`
- **Linkwarden:**
  - Live demo: [https://demo.linkwarden.app](https://demo.linkwarden.app) `[Observed: HTTP 200]`
  - Hero screenshot (in repo README): `https://github.com/linkwarden/linkwarden/raw/main/assets/linkwarden-hero.png` `[Observed in README; raw asset fetch returned ERR/timeout]`
  - `v2.18.0` side-by-side web + mobile image: [https://github.com/linkwarden/linkwarden/releases/tag/v2.18.0](https://github.com/linkwarden/linkwarden/releases/tag/v2.18.0) `[Observed]`
- **tududi:**
  - Light screenshot (in repo README): `https://github.com/chrisvel/tududi/raw/main/screenshots/all-light.png` `[Observed in README; raw asset fetch returned ERR/timeout]`
- **OpenTodo:**
  - Live demo: [https://demo.open-todo.app](https://demo.open-todo.app) `[Observed: HTTP 200]`
  - Quick-add / board / offline sync GIF (in repo README): `https://github.com/OpenTodoApp/OpenTodo/raw/main/docs/screenshots/demo.gif` `[Observed in README; raw asset fetch returned ERR/timeout]`
- **Pomodoist:**
  - Live web app: [https://app.pomodoist.com](https://app.pomodoist.com) `[Observed: HTTP 200]`
  - Overview & shared comments screenshots (in repo README): `https://github.com/Kabanya/Pomodoist/raw/main/.github/assets/readme/product-overview.webp` and `macos-shared-task-comments.webp` `[Observed in README; raw asset fetch returned ERR/timeout]`
- **Bonus visual reference (TaskTrove, replaced as repo reference):** Live demo [https://demo.tasktrove.io](https://demo.tasktrove.io) `[Observed: HTTP 200]`, screenshots [project-view.png](https://tasktrove.io/screenshots/project-view.png) `[Observed: HTTP 200, image/png]` and [mobile-view.png](https://tasktrove.io/screenshots/mobile-view.png) `[Observed: HTTP 200, image/png]`.

---

## 3. Five Ranked Transferable Ideas (Beyond Base Todoist Parity)

Ranked by high everyday frequency, contained effort, low privacy cost, and high reversibility.

| Rank | Idea & Source | Frequency | Effort | Privacy Cost | Reversibility | Realistic Example | Reason to Skip It | Small Validation Test |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **1** | **Ordered Draft-Review Sheet + Undo for Pasted Text Splitting** *(Pomodoist v1.1.20 UI pattern + `docs/DECISIONS.md:22`)* | **Very High** (daily Wispr Flow dictation) | **Medium** (client parser + optional review sheet + Undo snapshot) | **Low** (local text parsing by default; zero audio/cloud STT) | **High** (1-click Undo collapses split back to original task/text) | Owner dictates 4 errands into Wispr Flow and pastes a paragraph; TodoWow offers "Split into 4 tasks" in a review sheet (keeping order, detecting subtask indent/dates), commits with a toast containing `Undo (restore single task)`. | If the owner almost always dictates single tasks directly into quick add, splitting UI adds visual clutter. | Give 5 real pasted Wispr Flow paragraphs (2–6 tasks each) to the parser + Undo test; pass if 100% of undo actions restore byte-identical original title/note without orphan rows. |
| **2** | **Deferred "Backburner / Someday" State + Start-Date Resurfacing** *(Amazing Marvin Backburner)* | **High** (weekly triage & inbox cleanup) | **Low** (1 nullable `defer_until` / `status` field + 1 saved filter) | **Low** (personal task state only; respects project ACL) | **High** (toggle off or clear date immediately brings task back) | Owner saves a "Learn home Nginx tuning" task or non-urgent idea without clogging Today; marks it deferred until next month, and it silently reappears in Inbox/Today on that date. | Could duplicate Todoist's existing "No date" backlog or custom label `@someday` if the owner prefers labels over a dedicated state. | Add one deferred task with `defer_until = tomorrow` and verify it stays hidden from Today, shows in Someday, and resurfaces at local midnight (`+05:30`, not UTC!). |
| **3** | **Safe Repeating-Task Reschedule Prompt & Early Complete** *(Things 3.23 + Todoist overdue batch)* | **High** (weekly overdue recovery) | **Low–Medium** (small dialog/sheet branching 1-time override vs. rule edit) | **Low** (local/task metadata only) | **High** (reversible via activity history / Undo) | A recurring "Pay rent" or "Water plants" task is 3 days overdue; clicking Reschedule asks "Move just this time" vs. "Shift future schedule", and completing early skips creating a surprise duplicate. | Adds one extra tap on reschedule if the user *always* wants one-time moves without ever shifting the rule. | Unit-test 3 cases (`every month`, `every! 7 days`, overdue + rescheduled once) in IST timezone; check that total completions match count (avoiding tududi `#2216`). |
| **4** | **Scoped Blocking Relations (`blocks` / `blocked by`)** *(Vikunja task relations, hardened vs. `CVE-2026-33676`)* | **Medium** (multi-step shared projects) | **Medium** (join table + cycle check + strict ACL filter on every read/MCP call) | **Medium** (risk of leaking private project titles/existence if ACL check misses a path) | **High** (deleting the edge removes no task data) | "Deploy subdomain" is marked `blocked by` "Configure Nginx SSL cert"; Today dims or badges blocked items so collaborators see what can move next. **Private Stash inbox links can never be exposed as relation targets to collaborators.** | If most projects are flat checklists, blocking badges become noise and invite cross-project security bugs. | Negative security test: User B (member of Project X, not Project Y) fetches Task X linked to Task Y via REST, sync, and MCP; response must omit Task Y's title, description, dates, and project ID. |
| **5** | **Lightweight Daily Time Budget / Capacity Bar** *(Amazing Marvin Capacity Planning + TickTick/Super Productivity durations)* | **Medium** (heavy workdays) | **Low** (sum existing `duration_minutes` vs. user setting, 1 bar component) | **Low** (user preference + duration field) | **High** (toggle off in View Options with zero schema loss) | Today shows `4h 30m planned / 6h target` at the top so the owner knows immediately when rescheduling an overdue pile overloads the day. | Useless (shows `0h`) if the owner does not enter task durations consistently, and can trigger timer-guilt. | Ship optional read-only bar seeded only when `>= 1` task has a duration; check that mobile 320px header wraps or hides the bar gracefully with zero overflow. |

---

## 4. Requested Parity vs. Net-New Additions

Grounded directly in `C:\Users\clash\Desktop\Codes\Web apps\todowow\docs\DECISIONS.md` (lines 1–28):

| Requested Parity (Todoist ~90% + Explicit Owner Decisions) | Net-New Additions (Ideas Beyond Todoist From This Research) |
| --- | --- |
| Personal Pro features: deadlines, custom reminders, calendar layout, filters, activity history, task durations `[Doc / DECISIONS.md:7]` | Draft-review sheet when splitting pasted multi-task text (beyond simple Undo) |
| Collaboration & team features for a small group (shared projects, server-enforced membership) `[DECISIONS.md:17]` | Dedicated Backburner/Someday state with automatic local-timezone resurfacing |
| Website first → Galaxy S23 FE Chrome PWA → Windows 11 Home Rust desktop `[DECISIONS.md:8,18]` | Things 3.23-style "Move just this time" vs. "Shift future rule" prompt on repeating tasks |
| Docker at home behind Cloudflare subdomain + Nginx; local copy + offline editing on every client (late alerts OK) `[DECISIONS.md:9,19,20]` | Scoped `blocks` / `blocked by` task relations with server-side ACL enforcement |
| Plain text dictation input via Wispr Flow (no recording/STT) + Undo on task splitting `[DECISIONS.md:22]` | Optional daily time-budget / capacity bar above Today |
| MCP server for Antigravity, Claude & Codex (search, create projects/tasks, links, edit, reschedule, complete w/o per-action confirmation) `[DECISIONS.md:10,23]` | Super Productivity-style "timer/session takeover" or explicit pending-sync indicator |
| Private owner-only Stash inbox + `/stash` duplicate check ("Already exists", still allow separate task) invisible to collaborators `[DECISIONS.md:24-25]` | Compact 2×2 Priority Matrix header for phone quick filtering (Pomodoist) |

*(Note: Voice recording/transcription, animated 3D mascots, public web-scraping of Instagram, and Jira/Linear/Outlook integrations are explicitly **excluded** or **deferred** outside TodoWow's scope.)*

---

## 5. Design System Density & Resizing Analysis (Separate From Product References)

**No design system is selected here.** This section compares how **Fluent 2**, **Material 3**, and **two systems from `C:\Users\clash\stash\reports\ready-made-design-systems.md`** handle density, panes, sheets, touch, keyboard, and edge viewports.

### Sources Read
- **Fluent 2:** [Layout](https://fluent2.microsoft.design/layout) `[Observed: HTTP 200]`. *(Note: `fluent2.microsoft.design/breakpoints` returned a soft 404 page `[Observed]`. Search snippets referenced Fluent 2 breakpoints `320–479`, `480–639`, `640–1023`, `1024–1365` `[Doc]`; the live `/layout` page confirmed its spacing ramp tokens `size120`–`size560` `[Observed]`.)*
- **Material 3:** [Window Size Classes (Android adaptive docs)](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes) `[Observed: HTTP 200]`. *(Note: `m3.material.io/foundations/layout/applying-layout/window-size-classes` returned HTTP 404 on GET `[Observed]`; Android's primary adaptive documentation defines the exact same five M3 width classes: Compact `< 600dp`, Medium `600–839dp`, Expanded `840–1199dp`, Large `1200–1599dp`, Extra-large `>= 1600dp` `[Doc]`.)*
- **ReUI** (`C:\Users\clash\stash\reports\ready-made-design-systems.md`, lines `26`, `59` `[Observed]`): Ranked #1 in the Stash report (MIT free core; dual Radix UI + Base UI; last updated `2026-12-07`; TanStack Table v9 Data Grid with Virtualization + Kanban on `@dnd-kit` + Event Calendar with Month/Week/Day/N-Day/Agenda + Filters + Sheet). Sandbox-tested in Chromium at desktop + 390px with 0 overflow `[Observed in local report]`. Note: Pro holds full app shells/extra blocks, and `shadcn init` had a `--font-sans` self-reference quirk `[Observed in local report]`.
- **Coss UI** (`C:\Users\clash\stash\reports\ready-made-design-systems.md`, lines `29`, `83` `[Observed]`): Ranked #4 in the Stash report (100% free MIT; Base UI `@base-ui/react`; last updated `2026-12-04`; 59 primitives + 532 particles including `Drawer` with `snapPoints`, `snapPoint`, `onSnapPointChange`, `snapToSequentialPoints` `[Observed at https://coss.com/ui/docs/components/drawer]`, `Empty`, `Sidebar`, `Table`). Sandbox-tested at desktop + 390px with 0 overflow `[Observed in local report]`. Gap: 0 built-in chart components `[Observed in local report]`.
- **WCAG 2.2 Reflow & Long URLs:** [Understanding 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) `[Observed: HTTP 200]` (320 CSS px equivalent to 1280px at 400% zoom, no 2D scrolling except content requiring 2D layout) and [Technique C33](https://www.w3.org/WAI/WCAG22/Techniques/css/C33.html) `[Observed: HTTP 200]` (`overflow-wrap: break-word` for long URLs; human-readable labels preferred).

### Adaptation Matrix: Views by System

| Surface / View | Fluent 2 (`layout`) | Material 3 (5 Window Size Classes) | ReUI (Radix / Base UI + Tailwind) | Coss UI (Base UI + Tailwind) |
| --- | --- | --- | --- | --- |
| **Density model** | Explicit compact vs. relaxed density on 4/8px grid `[Doc]` | Comfortable touch default (48dp targets on Compact/Medium); denser on desktop pointer `[Doc]` | Explicit **Dense Layout** variant in Data Grid (virtualized rows, striped/borderless/bordered) `[Doc]` | Calm, airy Cal.com blueprint defaults; custom Tailwind padding required for dense task rows `[Inference]` |
| **List view** | Single column → master/detail with reflow and progressive disclosure `[Doc]` | 1-pane (`<600dp`), optional 2-pane (`600–839dp`), 2-pane (`>=840dp`) `[Doc]` | TanStack Data Grid / table with column pinning, hiding, inline edit `[Doc]` | Clean `Table` or stacked list cards; pair with responsive flex wrapping `[Doc]` `[Inference]` |
| **Board (Kanban)** | Horizontal columns with keyboard/focus movement & overflow reflow `[Inference]` | Columns snap/scroll intentionally (2D exception under WCAG 1.4.10 when needed) `[Doc]` `[Inference]` | Dedicated `@dnd-kit` Kanban (mouse, touch, keyboard sortable) paired with List toggle `[Doc]` | No dedicated Kanban primitive verified in report; would compose cards + DnD `[Inference]` |
| **Calendar** | Multi-column grid → agenda list on narrow width `[Inference]` | Month/week on Expanded+; Agenda / 1-day on Compact `[Inference]` | Headless Event Calendar: Month, Week, Day, N-Day, Agenda + `@date-fns/tz` `[Doc]` | Date Picker & Calendar primitives only (no full scheduling grid verified) `[Observed in local report]` |
| **Split panes** | Collapse side-by-side detail into drill-down stack on small widths `[Doc]` | Canonical `List-Detail`: 1-pane `<600dp`, 2-pane `>=840dp` `[Doc]` | Sidebar + main pane + right `Sheet` inspector `[Doc]` | `Sidebar` + `Dialog` on desktop, `Drawer` on mobile `[Doc]` |
| **Sheets / overlays** | Flyouts/panels/dialogs; larger corner radii (`X-Large`) on overlays; full keyboard focus trap `[Doc]` | Modal bottom sheets on Compact (`<600dp`); side sheets / dialogs on Medium+ `[Doc]` | `Sheet` (edge slide-over) & `Drawer` for mobile filters/actions `[Doc]` | Native Base UI `Drawer` with bottom **`snapPoints`** + drag bar + software-keyboard spacing (`DrawerPopup`) `[Observed]` |
| **Touch & Keyboard** | Input-agnostic (touch, pen, keyboard, mouse); logical tab order `[Doc]` | Minimum touch targets on phone; nav rail/drawer + shortcuts on desktop `[Doc]` | `@dnd-kit` keyboard DnD + Radix/Base UI roving tabindex `[Doc]` | Base UI ARIA focus management + swipe-to-dismiss sheets `[Observed]` |

### Adaptation Requirements Across Every Target Width & Edge Case

TodoWow must use **CSS usable viewport width (not device UA)** so Windows snapping, browser zoom, and Galaxy S23 FE scaling all behave identically:

| Scenario | Typical Effective CSS Width | Required Layout Behavior (List / Board / Calendar / Panes / Sheets) |
| --- | --- | --- |
| **320 CSS px (WCAG 1.4.10 Reflow / 1280px @ 400% zoom)** | `320px` | Single-pane vertical scroll only (no horizontal page scroll). Nav collapses to drawer/bottom sheet. Quick-add chips wrap. **Board** switches to single-column or segmented column picker (or explicit inner-container scroll only if marked 2D). **Calendar** defaults to Agenda / 1-day. Task detail opens as full-width bottom sheet. **Watch out:** TaskTrove `#263` popover clipping proves small widths must use bottom sheets, not anchored popovers. |
| **Galaxy S23 FE (Chrome PWA, high DPR ~2.6–3×)** | `~360–412px` *(physical px ignored by CSS layout)* | Compact `<600px`: bottom navigation bar, **all** pickers/filters/menus/confirmations open as bottom sheets (`>=44px` touch targets, grab handle, swipe down + Back button). Avoid hover-only actions. |
| **Windows 11 snapped window (1920×1080 @ 100% / 125% / 150% DPI)** | Half: `960px` (100%), `768px` (125%), **`640px`** (150%). 3-col snap @ 150%: **`~426px`**. Quarter: `480–960px` wide × `360–540px` tall. | **Crucial test target:** At 150% DPI a half-snapped window is only `640px` (Medium!), and a 3-column snap is `426px` (Compact!). Never assume "desktop = `1440px`". Also guard short **quarter-snap height (`360–540px`)** so sticky headers + toolbars don't leave zero scroll room for tasks. |
| **Tablet (portrait / landscape)** | Portrait: `600–839px` (Medium). Landscape: `840–1199px` (Expanded). | Medium: compact icon rail + single task pane (detail opens as side sheet/bottom sheet depending on touch/pointer). Expanded: permanent slim sidebar + list/detail 2-pane split; 3-day or week calendar fits comfortably. |
| **Browser zoom (125%–200%+)** | Proportional shrink of CSS width & height | Never lock heights in `px` for wrapping task rows (causes clipping like Tasks.org `#5008`). Use `rem` typography, `min-h`, and container queries inside split panes so a zoomed pane adapts even when the outer window is wide. |
| **High DPI (Windows 125–200%, mobile 2.6–3×)** | Higher `devicePixelRatio` = fewer CSS px on same monitor | Crisp SVG icons and hairline borders (`1px` or crisp contrast tokens); never gate desktop columns on `screen.width` or physical resolution. Test real 125%/150% Windows scaling. |
| **Long URLs (Instagram reels/posts w/ `?igsh=...&utm_...` tracking params)** | Any width (`320px`–`3440px`) | Render human-readable link chips/labels by default (e.g., `instagram.com/reel/...` truncated middle/end cleanly) + full URL copy action. Where raw URLs appear in notes or Stash inbox, apply `overflow-wrap: anywhere` / `break-word` (WCAG 2.2 C33) plus `min-w-0` on flex/grid children so flex rows never blow out `320px` width `[Doc]` `[Inference]`. |
| **Ultrawide (2560px–3440px+)** | `2560–3440px` | **Do not stretch single-column text rows edge to edge.** Center list views with a readable max width (`~760–960px`) or enable **3-pane layout** (Sidebar + List/Inbox + Task Detail Inspector). Let **Board** and **Week Calendar** expand naturally up to comfortable column widths, capping empty space on the outer canvas. |

---

## 6. Three Different Visual-Direction References (No Selection, No Mockups)

Each direction below pairs one strong real-world product reference for a later owner design-direction review.

| Direction | Strong Visual Reference | Core Feel | Trade-Offs (Pros vs. Cons) |
| --- | --- | --- | --- |
| **A. Calm Editorial / Paper-Like Minimalism** | **Things 3** ([features](https://culturedcode.com/things/features/)) | Generous whitespace, quiet monochrome hierarchy, soft rounded checkboxes, headings & progressive disclosure (metadata stays out of the way until opened). | **Pros:** Lowest visual anxiety during large overdue piles; matches owner's calm personal-use tone; shines on laptop + phone. **Cons:** Slower to scan dense project metadata (assignees, blockers, duration budgets) in shared team views; may feel sparse on 3440px ultrawide unless capped nicely. |
| **B. Crisp High-Density Utility & Speed** | **Todoist** ([features](https://todoist.com/features)) / **OpenTodo** (`demo.open-todo.app`) | Compact task rows, inline priority rings, chip-based quick add, fast keyboard Command Menu, tight list/board/calendar view switcher. | **Pros:** Closest muscle-memory parity for the ~90% Todoist target; maximizes visible rows in snapped Windows 11 half-screens (`640px`–`768px`) and power triage. **Cons:** Easy to crowd on `320px`–`360px` phones or when blocking badges + tags + durations all appear simultaneously; risks looking utilitarian without careful type/spacing polish. |
| **C. Structured Multi-View Workspace** | **Vikunja** ([features](https://vikunja.io/features/)) / **Super Productivity** (`app.super-productivity.com`) | Sidebar + project workspace + prominent boards/Gantt/tables + persistent metadata inspector + time/progress indicators. | **Pros:** Strongest for shared small-group projects, blocking dependencies, and time-budget dashboards on wide monitors. **Cons:** Highest cognitive load for quick personal capture and inbox triage; hardest to compress cleanly into `320px` / Galaxy S23 FE PWA without aggressive hiding (see OpenTodo `#3743` asking for a "personal mode" to hide collaboration UI). |

---

## 7. Risks & Failure Modes to Design Against

1. **Cross-project / private-inbox authorization leaks (High — Security):** Vikunja `v2.9.0` fixed 26 advisories in one release (and earlier `CVE-2026-33676` exposed full related-task objects across project boundaries) `[Observed]`. In TodoWow, **duplicate checks ("Already exists"), Stash inbox items, and task relations** must enforce owner/member ACL inside the query/service layer across REST, sync, and MCP — never relying on UI hiding.
2. **Offline sync silent overwrites (High — Data Integrity):** Super Productivity (`#11892`, `#12657`, `#12925`) and Amazing Marvin show how whole-record or naive LWW sync silently drops edits, due dates, or habit/completion increments `[Observed]` `[Doc]`. Define field-level or op-log conflict semantics before shipping PWA/desktop sync.
3. **Timezone bugs in MCP & recurring tasks (Medium–High — Correctness):** tududi `#2208` shows MCP date-only queries parsed as UTC midnight breaking non-UTC users (the owner operates in IST `+05:30`!) `[Observed]`. Always pass explicit IANA timezone or user-local calendar dates (`YYYY-MM-DD`) in API/MCP contracts and tests.
4. **Database switch cost (Medium — Maintenance):** tududi `v2.0.0` had to drop SQLite and force PostgreSQL migrations `[Observed]`; Vikunja hit SQLite WAL locking under async writes (`#4512`) `[Observed]`. Pick PostgreSQL for the Docker server on day one (matching the default stack).
5. **Non-OSI / copyleft license surprises (Medium — Legal):** `dohsimpson/TaskTrove` uses a Sustainable Use License excluding `.pro.*` files (`NOASSERTION`); Vikunja, OpenTodo, Pomodoist, and Linkwarden are AGPL-3.0; Tasks.org is GPL-3.0 `[Observed]`. Only study ideas/patterns cleanly; do not copy code from copyleft or source-available repos into TodoWow unless adopting their license intentionally.
6. **Anchored popovers failing on mobile (Medium — UX):** TaskTrove `#263` documents footer popovers clipping on mobile web `[Observed]`. Enforce TodoWow's bottom-sheet rule globally (`<600px` / touch phone).
7. **Feature creep hurting maintenance (Medium — Scope):** Solo/small-team tools with broad feature matrices (OpenTodo `#3743`, Amazing Marvin strategy overload) trigger requests to hide UI. Keep personal vs. shared features cleanly progressive.

---

## 8. Final Decisions That Could Change the Plan

1. **Exact personal vs. collaboration UI default (`[Open Question]`):** Should solo personal projects hide assignee/collaboration controls automatically (as requested in OpenTodo `#3743`) to preserve calm density?
2. **Blocking dependencies scope (`[Open Question]`):** Are blocking relations **informational badges only** (safer, simpler) or **hard enforcement** (preventing completion/warning when blocked)?
3. **Time budgets (`[Open Question]`):** Do you want an optional `duration_minutes` + daily capacity bar in Today, or omit duration budgeting entirely from v1?
4. **Backburner vs. `@someday` label (`[Open Question]`):** Prefer a first-class deferred state with `defer_until` resurfacing, or stick strictly to Todoist-style "No date" + labels?
5. **Repeating-task reschedule default (`[Open Question]`):** When rescheduling an overdue recurring task, always prompt *"This time only vs. shift future schedule"*, or default to *"This time only"* with an option to edit the rule?
6. **Visual direction choice (`[Open Question]`):** Which of the three directions (A: Calm Editorial, B: High-Density Utility, C: Multi-View Workspace) — or a hybrid (e.g., B density inside A calm surfaces) — moves forward to the design-system showcase review?
7. **MCP permission boundary (`[Open Question]`):** Confirm whether agents have **full access to the owner's personal + shared projects** or require a separate toggle/token scope to read/write the **private Stash inbox** (never exposed to collaborators).
8. **License / code reuse policy (`[Open Question]`):** Confirm TodoWow stays private or picks MIT/AGPL; keep all external repo references strictly as behavioral inspiration.

---

## 9. Verification Log & Checks Not Performed

- **Verified via HTTP 200 (direct `Invoke-WebRequest`):** `todoist.com/pricing`, `todoist.com/features`, `todoist.com/help`, `developer.todoist.com/`, `ticktick.com/features`, `ticktick.com/upgrade`, `culturedcode.com/things/`, `culturedcode.com/things/features/`, `culturedcode.com/things/blog/`, `culturedcode.com/things/support/articles/2803579/`, `culturedcode.com/things/support/articles/2803582/`, `amazingmarvin.com/`, `amazingmarvin.com/pricing/`, `help.amazingmarvin.com/amazing-marvin/backburner`, `help.amazingmarvin.com/amazing-marvin/rollover-scheduled-tasks`, `super-productivity.com/`, `app.super-productivity.com`, `vikunja.io/`, `vikunja.io/features/`, `vikunja.io/changelog/vikunja-2.9.0-was-released/`, `try.vikunja.io`, `github.com/go-vikunja/vikunja/security/advisories`, `tasks.org/`, `tasks.org/docs/`, `linkwarden.app/`, `docs.linkwarden.app/`, `docs.linkwarden.app/usage/advanced-search`, `docs.linkwarden.app/self-hosting/installation`, `demo.linkwarden.app`, `tududi.com/`, `tasktrove.io/`, `demo.tasktrove.io`, `tasktrove.io/screenshots/project-view.png`, `tasktrove.io/screenshots/mobile-view.png`, `open-todo.app/`, `demo.open-todo.app`, `pomodoist.com/`, `app.pomodoist.com`, `fluent2.microsoft.design/layout`, `m3.material.io/components/bottom-sheets/overview`, `developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes`, `reui.io/components/data-grid`, `reui.io/components/kanban`, `reui.io/components/event-calendar`, `coss.com/ui/docs/components/drawer`, `coss.com/ui/docs/components/dialog`, `www.w3.org/WAI/WCAG22/Understanding/reflow.html`, `www.w3.org/WAI/WCAG22/Techniques/css/C33.html` `[Observed]`.
- **Verified via public GitHub REST API (`2026-12-29`):** Repo stats, stars, license SPDX, open issue counts, latest releases, `pushed_at`, README contents, `TaskTrove/LICENSE.md`, `GHSA-8cmm-j6c4-rr8v`, and every cited GitHub issue number/title/state/date `[Observed]`.
- **URLs caught as 404, redirected, or errored (excluded as direct citations or flagged):**
  - `vikunja.io/docs/task-relations/` → HTTP 404
  - `tasks.org/docs/caldav/` → HTTP 404
  - `fluent2.microsoft.design/breakpoints` → soft 404 page
  - `m3.material.io/foundations/layout/applying-layout/window-size-classes` → HTTP 404
  - `m3.material.io/foundations/layout/canonical-layouts/list-detail` → HTTP 404
  - `help.amazingmarvin.com/en/articles/1950240-procrastination-wizard` → redirected to `/time-blocking`
  - Specific Todoist help article slugs → redirected to `/help`
  - Five `github.com/.../raw/...` binary image URLs (`demo.gif`, `all-light.png`, `banner.png`, `linkwarden-hero.png`, `product-overview.webp`) → returned `ERR` under PowerShell `Invoke-WebRequest` GET (10s timeout / redirect handling; confirmed present verbatim in each repo's live README, not independently fetched with HTTP 200).
- **Checks NOT performed:**
  - Did **not** log into or click through live interactive apps (Todoist, TickTick, Things 3, Amazing Marvin, or self-hosted demos) with accounts; UI interaction claims for commercial apps rely on official documentation and public community threads `[Doc]`.
  - Did **not** run local installs, Playwright renders, mockups, or Context7 queries (ReUI, Coss UI, Fluent 2, and Android adaptive docs answered directly from primary web pages and the named local Stash report).
  - Did **not** read any prior TodoWow research reports or private Stash library item files.
  - Did **not** test real Windows 11 125%/150% snapped layouts or Galaxy S23 FE Chrome PWA viewport behavior yet (planning phase only).
