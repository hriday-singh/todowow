# Sync comparison · 29 December 2026

The [independent proposal](antigravity/03-sync.md) and [initial research](02-reliability.md) agree on the first experiment. Save an edit and its pending operation together, keep them through ordinary restarts, and send them to one permission-checked service. Use a PostgreSQL change feed, IndexedDB on the web and SQLite later on Windows. Test foreground catch-up first. A live notification channel can wait.

Historical proposal. The [server storage decision](10-server-storage.md) selects SQLite on the home server. Use one write transaction for publication. The PostgreSQL-specific comparison below applies if the database changes later.

## What the second pass changes

| Question | Reconciled proposal and test |
| --- | --- |
| Can ordered IDs skip a write? | Yes. A transaction holding sequence 10 can finish after another publishes 11. Serialize publication before allocating feed positions, through commit, on every writer. Test with two held transactions, rollback and a concurrent snapshot. [PostgreSQL sequence behavior](https://www.postgresql.org/docs/current/functions-sequence.html) and [transaction locks](https://www.postgresql.org/docs/current/explicit-locking.html) explain the mechanism. The agent's throughput estimate is unmeasured. |
| Can the feed reveal private activity? | Keep the global sequence internal. Return an opaque, account-bound cursor and generic wake-up hints. A teammate must see no private IDs, Stash changes or global count gaps. A newly granted project needs its current snapshot. After revocation deliver a targeted removal without returning old content. Test changes in membership between pages. |
| Can independent edits replay together? | Yes, except where one depends on another. Send a new project before tasks that require it. Never replay a completion against a different recurrence. Require a stable operation ID, bind it to actor and payload, recheck current access before returning even a prior success, and reject mismatched reuse. |
| What happens after a failed write? | Pause for reauthentication on 401, back off on [429](https://www.rfc-editor.org/rfc/rfc6585#section-4), refresh an expired cursor, and resolve version conflicts separately. A permanent validation rejection should block only dependent edits. Treating every 4xx alike would lose retries. |
| Can a removed member export a draft? | **Owner decision.** Discard affected edits without export. A queued edit can include existing shared content. Default to no raw export or replay after revocation. Remove shared data when the device learns of revocation. Disconnected devices cannot learn of removal immediately. |
| Is a backup plus a revocation file sufficient? | Only if later removals can be established. A file captured alongside the old backup can miss the same changes. Keep external access closed until grants are independently reconciled or explicitly reapproved. Invalidate old sessions, change the sync generation and refresh authorized state. Reconcile stale operations before replay because the restored server may have lost their receipts. |
| Does normal CouchDB compaction erase deletion history? | The comparison overstates this. [Compaction](https://docs.couchdb.org/en/stable/maintenance/compaction.html) and [explicit purge](https://docs.couchdb.org/en/stable/cluster/purging.html) are different. Evaluate replication on actual conflict and retention requirements. |

## Local source checks

- [KRi8R OS](../../../kri8r-os/kri8r-os/src/lib/pwaUpdate.ts) calls the persisted query cache cleanup on hard reset. Never store the only copy of pending work in that cache. Separate stores do not protect against clearing all site data.
- [Uni Guy](../../../uni-guy/src/lib/offline.ts) has a shared mutation key and retry count, with no serial scope in the mutation registration. [TanStack mutation options](https://tanstack.com/query/latest/docs/framework/react/reference/interfaces/MutationOptions) distinguish ordering from a shared key. Verify create-before-edit explicitly.
- [Tasks](../../../tasks/src/websocket/hub.ts) iterates connected clients when broadcasting. Do not copy that behavior into the project feed. [Trendia](../../../trendia/docs/PWA.md) separates API responses from cached assets.

These checks cover the main design risks. The report's individual package releases, license dates, proxy timeout values, 25 MB cap and 90/180-day retention suggestions remain unverified or undecided. No live infrastructure, private data or hardware was tested.
