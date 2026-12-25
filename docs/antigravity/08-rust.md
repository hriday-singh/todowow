# Evaluate the Rust desktop path

You are conducting independent research for TodoWow, a personal Todoist replacement aiming for roughly 90% feature coverage including Pro. Build order is website, installed PWA, then fast Rust desktop. The main service runs in Docker at home. Each client must save locally through outages. Instagram links, dictation and easy MCP access for Claude, Codex and Antigravity matter. This is planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Plan the third client for a Windows desktop. Compare Tauri 2 with a bundled shared web UI and Rust core against at least one actively maintained Rust UI toolkit. Evaluate a lightweight desktop capture window separately from the full task workspace. Use official docs, maintained sample code and relevant issue threads.

Read ../../Windows/storange-sense/README.md, src-tauri/Cargo.toml and src-tauri/src/bin/mcp.rs there, plus ../../Windows/water-reminder/src-tauri/src/lib.rs, tray.rs and engine.rs. Inspect only source. Trace SQLite ownership, single instance, tray, launch at login, hotkeys, focus return, DPI, Windows notification identity, sleep/resume, links, accessibility and updates. Identify what the website must keep portable now and what can wait.

## What to return

Propose a release-build benchmark with hardware, corpus size, cold start, warm shortcut to typing, local save, search p50/p95, idle CPU, memory and battery impact. Distinguish targets from measured results. Include behavior when the web server is down, local database is locked, app is closed versus minimized and notifications arrive twice. Recommend a stack and the finding that would change it. Do not build or launch old apps.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/08-rust.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
