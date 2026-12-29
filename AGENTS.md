Type: quick build

# TodoWow

Private app for the owner and a small group. Follow the full design-system approval process. Check docs/DECISIONS.md and docs/TRACKER.md before work.

- Research and resolve open decisions before implementation. Build the website first, then the installed PWA, then the Windows-only Rust app. Design for any available window width from the start.
- Preserve edits offline. Enforce project membership on the server, including sync and MCP. Never expose the private Stash inbox or duplicate status to collaborators.
- Wispr Flow supplies plain text. Do not build recording or transcription. Make task splitting reversible.
- Keep research local. Never commit account exports, private links, credentials, session data or screenshots containing personal information. Use synthetic examples.
- R04 is complete. For future build reference the owner saved private Playwright artifacts locally under `%LOCALAPPDATA%\TodoWow\References\R04-2026-12-29\playwright-mcp`. The adjacent `manifest.csv` records the original files and SHA-256 checksums. Keep the archive local. Never copy its contents into the project, prompts, fixtures or external tools. Do not repeat the account walkthrough.
