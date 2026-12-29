# Server storage choice · 29 December 2026

For a few people using one home server, start with **SQLite on persistent local storage** for the first release. The owner has a PostgreSQL service outside Docker and prefers SQLite unless performance requires a change. Leave that service alone. Confirm local persistent storage before installation.

## Where the work happens

Each browser keeps offline changes in IndexedDB. Local agents call the same application service as the website. Only the service opens the server database. No phone, desktop client or MCP launcher needs access to a database file. Windows can choose its own local store later. [Better Auth lists both SQLite and PostgreSQL](https://github.com/better-auth/better-auth/blob/main/docs/content/docs/reference/options.mdx) as supported choices.

- [SQLite allows a single writer per file](https://www.sqlite.org/whentouse.html). That suits short saves on one server. [Write-ahead logging](https://www.sqlite.org/wal.html) lets readers continue during writes and needs a local filesystem. Mount the containing directory on persistent local storage, including the journal files. Keep the live database off shared network folders. Enable and verify [foreign keys per connection](https://www.sqlite.org/foreignkeys.html).
- [PostgreSQL can lock individual rows](https://www.postgresql.org/docs/current/explicit-locking.html). Choose it when independent writers regularly block one another, multiple application hosts need one database service, or a tested recovery requirement rules out SQLite. A fresh installation adds a service to maintain. The [earlier sync proposal](05-sync-review.md) also serializes publication, so changing engines alone would leave that bottleneck.
- Both choices need the same application rules for conflicts, authorization and retries. Neither can resolve contradictory offline edits by locking a row when the user is offline.

## One edit from phone to server

1. Save the change and its operation ID together locally. Keep both through restarts until the service acknowledges the operation or revokes the grant.
2. In one short server transaction check access and the current grant, look up the operation receipt, compare the original field versions and apply the edit or save both conflicting values. Publish the change, record required reminder and calendar work, and save the receipt atomically. A retry cannot silently target a later recurrence.
3. Merge independent fields automatically. Treat a start time and time zone as related. If two edits change the same field differently, keep both for an authorized person to resolve. Validate again at resolution. Revocation takes precedence. Never send a disputed time to Google as settled.
4. Commit before calling Google or dispatching a notification. Retry external work with stable identifiers and recheck access before delivery. Keep imports and reconnect batches small. Bound retries on lock contention while retaining unacknowledged edits.

## What would change the choice

Test a synthetic offline backlog from two devices alongside an MCP completion, calendar updates and due reminders. Record acknowledgement latency, write waits, rejected writes and overdue dispatch. Interrupt a commit and lose an acknowledgement. Require zero lost or duplicated operations, no stale replay after revocation and no skipped feed changes. Measure delays on the actual host before setting a performance limit. Revisit PostgreSQL if contention persists with short transactions or if more application hosts become necessary.

For SQLite, use an [online backup snapshot](https://www.sqlite.org/backup.html) with matching attachments. Copy the completed backup off the host. Restore into an isolated empty environment with notifications and calendar writes disabled. Verify access changes since the backup before reopening. The owner accepts at most one hour of lost server data. Schedule snapshots every 30 minutes to leave time for transfer and retries. Monitor the age of the snapshot inside the latest verified off-host copy. Alert before it reaches one hour and flag a missed objective at one hour. Test a failed transfer and a disk-loss restore with attachments. The backup destination remains open. This target cannot cover edits still held only on an offline device. Changing database engines later would require an explicit migration and another restore rehearsal.

No host inspection, benchmark, migration or restore has taken place.
