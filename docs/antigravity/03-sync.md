# Plan offline saves and home-server recovery

Research TodoWow independently. Target about 90% of Todoist, including personal Pro, collaboration and team features for a small group. Website first, installed Chrome PWA next (Galaxy S23 FE), fast Rust desktop last (Windows 11 Home only). The design system must adapt to all screen sizes. Docker at home behind a Cloudflare subdomain and Nginx. Offline editing on every client is essential. Delayed alerts are acceptable. Wispr Flow supplies text. No transcription feature. Make splitting undoable. Agents can read, create, edit, reschedule and complete within granted access without per-action confirmation. Only the owner can see the private Stash inbox or duplicate results. Planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Find the least complex way to keep edits through process crashes, server outages and concurrent changes. Compare a small PostgreSQL change log plus durable client operations with at least one maintained self-hostable sync engine and one document-replication alternative. Check licensing, maintenance, cost, runtime, Docker support, Rust compatibility and actual failure behavior.

Inspect read-only under ../kri8r-os/kri8r-os (vite.config.ts, src/lib/queryPersist.ts, src/lib/pwaUpdate.ts, src/hooks/useRealtimeBookings.tsx), ../uni-guy/src/lib/offline.ts and tests, ../trendia/docs/PWA.md and ../tasks/src/websocket/hub.ts. Verify implementations beyond comments. Distinguish UI cache, persistent task data, pending writes, live updates and independent backups. Compare browser IndexedDB and desktop SQLite.

Include a permission check on every replay and read. Trace a removed member reconnecting with unsent changes, a private project moved to a team, device sign-out and an old backup that predates revocation. Explain how to protect unsent edits without leaking data. Check the reverse proxy and external URL assumptions without inspecting any running service.

## What to return

Trace create offline, close, reopen, lost acknowledgement, edit on two devices, concurrent reorder, delete versus edit, completion versus reschedule, duplicate MCP retry and stale client after restore. For each show the user-visible result, recovery and invariant. Cover auth expiry, logout with unsent edits, schema upgrades, quota/eviction, attachment size, stable links, cursor expiry, retention and restoring a fresh host. Give a proposed wire contract, test matrix and a small Docker topology. No code or migrations.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/03-sync.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
