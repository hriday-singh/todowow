# Website handover · 29 December 2026 · private Inbox

## Resume W01d

Start with git status and the latest commits. Check [AGENTS.md](../../AGENTS.md), the [web instructions](../../apps/web/AGENTS.md) when present, [tracker](../TRACKER.md), [decisions](../DECISIONS.md), [architecture](../ARCHITECTURE.md), [website setup](../WEBSITE.md), [release checks](../RELEASE.md) and [coverage register](../PARITY.md). The previous [website handover](2026-12-29-website.md) describes the W01a baseline.

Prove one restricted project edit across two authenticated browser clients before expanding the views. Use explicit current grants, versioned for each membership period, on every read, write and retry. Keep shared data separate from private links, receipts, drafts and the owner’s Stash status. Test an outsider, removal while offline and re-entry with a fresh grant. Never replay old edits or clear unrelated work. Preserve concurrent edits according to the approved conflict rules. Keep the project migration in a file for the owner. Use disposable data only.

## Checked locally

- W01a in 3ebfb32 added the [client store](../../apps/web/src/lib/inbox.ts) and [private service](../../apps/web/src/server/inbox.ts).
- W01b in 106e881 added [invite-only sessions](../../apps/web/src/server/auth.ts) and [authenticated routes](../../apps/web/src/server/inbox-http.ts). Host-issued links expire in 24 hours. Public registration is closed.
- W01c in 1e58892 connected sign-in, [Quick Add](../../apps/web/src/components/ds/QuickAddBar.tsx), [List](../../apps/web/src/components/Inbox.tsx), private links and [sync](../../apps/web/src/hooks/use-inbox.ts). The app opens at / and the approved showcase at /design-system. The [saved browser journey](../../apps/web/scripts/test-website.mjs) uses a disposable local server. Run the checks sequentially with Node 24 and installed Chrome. Opening an invite from an already loaded sign-in screen changes the fragment without a new page load. Keep the hash-change regression check.

## Still open

This is a private Inbox with one-way completion. A fresh page requires a session check. A running page can keep working during outages. Plain text splits have a ten-second local Undo window. Captures with links stay together. Sign-out keeps account-specific IndexedDB data on disk. Settle device cleanup, data retention, exports and restore reconciliation before real users.

No physical Galaxy, real accounts, live migrations, backup destination, installation, deployment or release parity checks. Keep R04 private and do not repeat it. Continue List, Board and built-in Calendar together, then Table. Finish the web scope before the installed PWA and Windows client.
