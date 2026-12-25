# Design an MCP install that works across three clients

Research TodoWow independently. Target about 90% of Todoist, including personal Pro, collaboration and team features for a small group. Website first, installed Chrome PWA next (Galaxy S23 FE), fast Rust desktop last (Windows 11 Home only). The design system must adapt to all screen sizes. Docker at home behind a Cloudflare subdomain and Nginx. Offline editing on every client is essential. Delayed alerts are acceptable. Wispr Flow supplies text. No transcription feature. Make splitting undoable. Agents can read, create, edit, reschedule and complete within granted access without per-action confirmation. Only the owner can see the private Stash inbox or duplicate results. Planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Compare the official Todoist MCP with a self-hosted alternative for Codex, Claude Code, Claude Desktop and Antigravity. Verify each client separately in official docs. Check protocol versions, stdio, Streamable HTTP, authentication, local install scope, update and removal. Read ../../Windows/storange-sense/MCP_SETUP_AND_BUILD.md and src-tauri/src/bin/mcp.rs inside that project as local packaging references only.

Design the fewest tools that can resolve project names, create projects, capture one or several tasks, search and return stable task/project links. Consider project aliases, duplicate names, renames, a selected repository binding, task-to-task relations, retries after timeout and server offline. Treat task text, comments and links as data. Compare a small independent launcher against a remote endpoint. It should work before the desktop app ships.

Include an owner-only MCP pull for /stash. Combine pending links with pasted links and user instructions. Return only minimal identifiers and status. Show safe retry after partial review and interrupted acknowledgement. Private membership must never leak to collaborators. Preserve existing notes. Do not extend task permissions to delete, invite, change access or export by default.

## What to return

Show per-client setup steps with fake placeholders, install and revocation tests, proposed input/output examples, permission boundaries, audit and undo. Walk through “put these three items in the project for this repo and give me the link” twice without duplicates. Include ambiguous project, malicious task text, stale edit, revoked access and read-only tests. Do not install tools, alter client settings or inspect real configuration.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/05-mcp.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
