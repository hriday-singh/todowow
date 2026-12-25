# Explore Instagram and voice capture

Research TodoWow independently. Target about 90% of Todoist, including personal Pro, collaboration and team features for a small group. Website first, installed Chrome PWA next (Galaxy S23 FE), fast Rust desktop last (Windows 11 Home only). The design system must adapt to all screen sizes. Docker at home behind a Cloudflare subdomain and Nginx. Offline editing on every client is essential. Delayed alerts are acceptable. Wispr Flow supplies text. No transcription feature. Make splitting undoable. Agents can read, create, edit, reschedule and complete within granted access without per-action confirmation. Only the owner can see the private Stash inbox or duplicate results. Planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Investigate the personal Stash workflow and how to turn Wispr Flow text into tasks. Input is plain dictated text or pasted URLs. No recording, transcription, microphone, voice model or speech service. Compare only text handling. Read the local ~/.claude/skills/stash/SKILL.md and ../../Tools/stash/apps/core/src/stash/{store/keys.py,store/sources.py,services/check.py} as source only. Do not run the CLI or inspect the private library.

Trace a link from Instagram or an app through an offline capture, private duplicate check, /stash in an agent, review and acknowledgment. The command must merge fresh inbox links from TodoWow MCP with what I paste and my instructions. Preload a minimal owner-only map of known source and item keys. Preserve the difference between a reel and several tools mentioned in it. Exact duplicates say “Already exists” without a second save. Keep the original note, allow a separate task and mark processed only after a confirmed outcome. Cover stale local data, rejected or pending items, private links, tracking parameters, carousel slide hints, two agents and partial failure. Keep all library details private.

## What to return

Return a minimal data contract, a sequence diagram in text, duplicate decision table, and 15 synthetic tests for link handling and undoable dictation. Include corrections, task splits, false dates, a project alias, two tasks tied to the same URL, interrupted review, a second invocation and a teammate guessing a known link. Show what changes if Stash is on a sleeping PC while the phone has connectivity. Never publish a local Stash database or use a real link from it.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/06-capture.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
