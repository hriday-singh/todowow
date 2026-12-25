# Inventory the Todoist product

Research TodoWow independently. Target about 90% of Todoist, including personal Pro, collaboration and team features for a small group. Website first, installed Chrome PWA next (Galaxy S23 FE), fast Rust desktop last (Windows 11 Home only). The design system must adapt to all screen sizes. Docker at home behind a Cloudflare subdomain and Nginx. Offline editing on every client is essential. Delayed alerts are acceptable. Wispr Flow supplies text. No transcription feature. Make splitting undoable. Agents can read, create, edit, reschedule and complete within granted access without per-action confirmation. Only the owner can see the private Stash inbox or duplicate results. Planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Build a defensible baseline for a personal Todoist replacement. Begin with todoist.com/pricing, the Help Center glossary, product updates, the integration directory and developer.todoist.com. Follow feature-specific documentation and record the plan and platform actually named. Blank pricing cells in extracted HTML can be lost checkmarks. Cross-check them.

Map capture, Quick Add syntax, Inbox, task details, formatting, comments, files, priorities, labels, projects, subprojects, sections, subtasks, ordering, bulk actions, links, templates, favorites, filters and query grammar, search, keyboard, gestures, Today, Upcoming, scheduling, calendars, list/board/table, activity, completed history, goals, customization, accessibility, AI, email, API, MCP, automations, backups and import/export. Track teams, admin, billing, experiments, discontinued features, extensions and native-only tools separately. Count integration families separately from individual providers.

Include a dedicated collaboration inventory covering personal sharing versus team projects, roles, invites, guests, access defaults, assignment, comments, filters, activity, reporting, folders, templates and access removal. Count personal Pro and team behavior separately, then together. Include paid, beta and platform-specific gaps explicitly even when the owner has excluded an equivalent feature such as transcription.

## What to return

Give each independently testable behavior a stable ID, plan, client, entry point, normal result, edge case, test, evidence and confidence. Record countable gaps explicitly. Show denominators for personal and entire-product coverage. Do not inflate coverage by counting buttons or dropping unknowns. Compare ZIP backup, CSV and API fidelity for active, completed and archived data, file contents, relationships, filters, reminders and recurrence. Propose a reversible migration rehearsal using invented data.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/01-parity.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
