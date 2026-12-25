# Evaluate the Rust desktop path

Research TodoWow independently. Target about 90% of Todoist, including personal Pro, collaboration and team features for a small group. Website first, installed Chrome PWA next (Galaxy S23 FE), fast Rust desktop last (Windows 11 Home only). The design system must adapt to all screen sizes. Docker at home behind a Cloudflare subdomain and Nginx. Offline editing on every client is essential. Delayed alerts are acceptable. Wispr Flow supplies text. No transcription feature. Make splitting undoable. Agents can read, create, edit, reschedule and complete within granted access without per-action confirmation. Only the owner can see the private Stash inbox or duplicate results. Planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Plan the third client for a Windows desktop. Compare Tauri 2 with a bundled shared web UI and Rust core against at least one actively maintained Rust UI toolkit. Evaluate a lightweight desktop capture window separately from the full task workspace. Use official docs, maintained sample code and relevant issue threads.

Read ../../Windows/storange-sense/README.md, src-tauri/Cargo.toml and src-tauri/src/bin/mcp.rs there, plus ../../Windows/water-reminder/src-tauri/src/lib.rs, tray.rs and engine.rs. Inspect only source. Trace SQLite ownership, single instance, tray, launch at login, hotkeys, focus return, DPI, Windows notification identity, sleep/resume, links, accessibility and updates. Identify what the website must keep portable now and what can wait.

Target Windows 11 Home only. Account for snapped and very narrow windows, high DPI, multi-monitor changes, keyboard focus and touch. Measure against a responsive website baseline. Do not propose additional operating systems.

## What to return

Propose a release-build benchmark with hardware, corpus size, cold start, warm shortcut to typing, local save, search p50/p95, idle CPU, memory and battery impact. Distinguish targets from measured results. Include behavior when the web server is down, local database is locked, app is closed versus minimized and notifications arrive twice. Recommend a stack and the finding that would change it. Do not build or launch old apps.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/08-rust.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
