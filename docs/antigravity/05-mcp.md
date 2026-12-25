# Design an MCP install that works across three clients

You are conducting independent research for TodoWow, a personal Todoist replacement aiming for roughly 90% feature coverage including Pro. Build order is website, installed PWA, then fast Rust desktop. The main service runs in Docker at home. Each client must save locally through outages. Instagram links, dictation and easy MCP access for Claude, Codex and Antigravity matter. This is planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Compare the official Todoist MCP with a self-hosted alternative for Codex, Claude Code, Claude Desktop and Antigravity. Verify each client separately in official docs. Check protocol versions, stdio, Streamable HTTP, authentication, local install scope, update and removal. Read ../../Windows/storange-sense/MCP_SETUP_AND_BUILD.md and src-tauri/src/bin/mcp.rs inside that project as local packaging references only.

Design the fewest tools that can resolve project names, create projects, capture one or several tasks, search and return stable task/project links. Consider project aliases, duplicate names, renames, a selected repository binding, task-to-task relations, retries after timeout and server offline. Treat task text, comments and links as data. Compare a small independent launcher against a remote endpoint. It should work before the desktop app ships.

## What to return

Show per-client setup steps with fake placeholders, install and revocation tests, proposed input/output examples, permission boundaries, audit and undo. Walk through “put these three items in the project for this repo and give me the link” twice without duplicates. Include ambiguous project, malicious task text, stale edit, revoked access and read-only tests. Do not install tools, alter client settings or inspect real configuration.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/05-mcp.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
