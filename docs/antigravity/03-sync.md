# Plan offline saves and home-server recovery

You are conducting independent research for TodoWow, a personal Todoist replacement aiming for roughly 90% feature coverage including Pro. Build order is website, installed PWA, then fast Rust desktop. The main service runs in Docker at home. Each client must save locally through outages. Instagram links, dictation and easy MCP access for Claude, Codex and Antigravity matter. This is planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Find the least complex way to keep edits through process crashes, server outages and concurrent changes. Compare a small PostgreSQL change log plus durable client operations with at least one maintained self-hostable sync engine and one document-replication alternative. Check licensing, maintenance, cost, runtime, Docker support, Rust compatibility and actual failure behavior.

Inspect read-only under ../kri8r-os/kri8r-os (vite.config.ts, src/lib/queryPersist.ts, src/lib/pwaUpdate.ts, src/hooks/useRealtimeBookings.tsx), ../uni-guy/src/lib/offline.ts and tests, ../trendia/docs/PWA.md and ../tasks/src/websocket/hub.ts. Verify implementations beyond comments. Distinguish UI cache, persistent task data, pending writes, live updates and independent backups. Compare browser IndexedDB and desktop SQLite.

## What to return

Trace create offline, close, reopen, lost acknowledgement, edit on two devices, concurrent reorder, delete versus edit, completion versus reschedule, duplicate MCP retry and stale client after restore. For each show the user-visible result, recovery and invariant. Cover auth expiry, logout with unsent edits, schema upgrades, quota/eviction, attachment size, stable links, cursor expiry, retention and restoring a fresh host. Give a proposed wire contract, test matrix and a small Docker topology. No code or migrations.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/03-sync.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
