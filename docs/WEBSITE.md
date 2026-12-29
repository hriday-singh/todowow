# Local website setup

Use Node 24 and pnpm. Work from apps/web. No migration runs on startup. The owner applies [001](../apps/web/migrations/001-private-inbox.sql), [002](../apps/web/migrations/002-auth.sql) and [003](../apps/web/migrations/003-private-links.sql) in order to a local SQLite file outside the checkout. Use a fresh disposable database for development. Never put an account database in a public directory.

Copy [.env.example](../apps/web/.env.example) to .env.local. Set the absolute database path, the exact site origin without a trailing slash and a unique random secret. Use HTTPS outside loopback. Run `pnpm dev` locally. The showcase remains at /design-system.

For a self-contained check run `pnpm build` followed by `pnpm test:website` from apps/web. The test uses installed Chrome and a loopback server. It creates and removes its own database and synthetic identities. No .env.local is needed for the test.

## Invitations

From the host terminal run `node --env-file=.env.local scripts/invite.mjs person@example.test` with the intended email. The command prints a private one-use URL. Deliver it privately to that person. A replacement invalidates the previous link for that email. The link expires after 24 hours. It carries the token in the fragment so normal HTTP requests do not put it in access logs. Never paste the URL into tickets, screenshots or Git. The invitee enters the invited address and chooses their own password. There is no public registration, mail service or automatic project grant.

Authentication uses a fixed Better Auth session lifetime. Sign-out revokes the server session. The browser keeps pending changes and drafts on disk per account and restore generation. Use separate trusted browser profiles on a shared computer. Signing out does not erase the local database. A fresh page needs a server session check before showing private data.

See the [REST contract](openapi.yaml). The service uses database-backed per-minute limits shared across this small installation. It does not trust client forwarding headers. Before real users, test limits behind the home proxy and settle account recovery, retention, export, device cleanup, backups and restore reconciliation. Do not enable live use yet.
