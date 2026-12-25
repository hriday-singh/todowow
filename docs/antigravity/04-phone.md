# Test the assumptions behind phone reminders and sharing

Research TodoWow independently. Target about 90% of Todoist, including personal Pro, collaboration and team features for a small group. Website first, installed Chrome PWA next (Galaxy S23 FE), fast Rust desktop last (Windows 11 Home only). The design system must adapt to all screen sizes. Docker at home behind a Cloudflare subdomain and Nginx. Offline editing on every client is essential. Delayed alerts are acceptable. Wispr Flow supplies text. No transcription feature. Make splitting undoable. Agents can read, create, edit, reschedule and complete within granted access without per-action confirmation. Only the owner can see the private Stash inbox or duplicate results. Planning only.

Work from `C:\Users\clash\Desktop\Codes\Web apps\todowow`. Read `docs/DECISIONS.md` if available. The brief above is enough if files are missing. Preserve any later owner decisions. Do your own investigation before reading any other research report. Use only public sources and the local source files specifically relevant below. Never inspect secrets, private data, account sessions, production logs or databases. No code changes, installation, commits, deployments, external messages or account actions.

## Assignment

Determine what the installed PWA can actually do on current iPhone Safari and Android Chrome and how that differs from a browser tab and desktop. Use WebKit, MDN compatibility tables, browser documentation and Web Push standards. Date all version claims.

Check HTTPS and private networks, install eligibility, permission timing, service worker lifecycle and upgrades, push subscriptions and rotation, scheduler retries, TTL, notification click routing, badges, action buttons, silent mode, Focus, battery saver, force stop, reboot, and duplicate delivery. Keep device offline, home offline, VPN disconnected, site down after send and never-synced reminder separate. Research what can be scheduled locally, geofencing, lock-screen privacy, share_target from Instagram and fallbacks. Inspect ../trendia/e2e/pwa.spec.ts and ../kri8r-os/kri8r-os/src/lib/pwaUpdate.ts read-only.

Focus testing on Galaxy S23 FE with Chrome. Check Samsung battery restrictions, installed versus tab behavior and Instagram mixed text and URL shares. Other screen sizes matter. No native mobile app is planned. Accept delayed reminders and propose a rule for late, canceled, edited or already-completed alerts. No extra relay is needed just to survive a home outage.

## What to return

Return a platform matrix, message sequence, delivery limits, and reproducible real-device test cards with setup, action, observation, logs and pass criteria. Compare zero extra services, a separately hosted relay and OS-local options for outages, including which data leaves the home. Distinguish push service acceptance from device display. Never claim you tested a phone you did not use.

Use primary sources first. Verify plan, date, client and version where relevant. Cite direct URLs beside each claim and file paths with symbols or line numbers for local findings. Mark observed behavior, documentation, inference and open questions separately. Look for counterexamples to your recommendation. Use Context7 for unconfirmed library details if available. Do not assume access when a source is unavailable.

Write only `docs/research/antigravity/04-phone.md` under TodoWow, creating its parent directories if needed. If you cannot write files, return the complete Markdown in chat. Include the research date, a short recommendation, the requested evidence, risks and a final list of decisions that could change the plan. Verify each link supports its claim and report checks you could not perform.
