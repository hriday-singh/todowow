# Dates and reminders that survive an outage

Independent research · 29 December 2026 · [Feature inventory](01-inventory.md)

The most important test is a Tuesday completion of a Monday task. If it repeats weekly, the next planned day is Monday. If it repeats a week after completion, it is Tuesday. Neither action should silently move a fixed deadline. [Repeat rules](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) · [Deadlines](https://www.todoist.com/help/todoist/features/introduction-to-deadlines-in-todoist-uMqbSLM6U)

Keep the planned date, optional time, time zone policy, duration, deadline, repeat pattern, current occurrence, completion history and reminder rules distinct. A projection in the calendar is not another saved task. Record a completion against a specific occurrence so replaying it cannot advance the next one. For a repeat with a deadline, [Todoist continues the recurrence and stops showing the expired deadline](https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP). Preserve the prior value in history. A hard stop should be an explicit end condition.

## Proposed test fixtures

Use Tuesday 29 December 2026, 10:00 Asia/Kolkata unless a row supplies another completion or zone. January and February mean 2027 unless stated. Each row starts fresh. For timed work use a 30-minute relative alert unless specified. A dash means no alert. The times are expected due instants for the sender, never delivery promises. [Automatic and custom reminders](https://www.todoist.com/help/todoist/features/introduction-to-reminders-9PezfU) · [Duration](https://www.todoist.com/help/todoist/features/set-a-task-duration-L1kYkZv8d)

D means a documented rule applied to invented dates. P means proposed TodoWow behavior. ? means verify against a controlled example before choosing. Nothing here was tested against a private account.

| ID | Basis | Starting point and action | Expected active work or outcome | Next alert |
| --- | --- | --- | --- | --- |
| C01 | D | Add tomorrow, no time | 30 Dec all day | — |
| C02 | D | Add tomorrow at 16:00 | 30 Dec 16:00 | 30 Dec 15:30 |
| C03 | D | Plan 30 Dec, deadline 1 Jan. Move work to 31 Dec | 31 Dec, cutoff 1 Jan | — |
| C04 | P | Clear work date on C03 | Unscheduled, cutoff 1 Jan | — |
| C05 | D | Add only a duration of 45 min | Estimate without a start | — |
| C06 | D | Add 30 Dec 16:00 for 45 min | Ends at 16:45 | 30 Dec 15:30 |
| C07 | D | Every week, Mon 28 Dec. Complete Tue | Mon 4 Jan | — |
| C08 | D | Every! week, Mon 28 Dec. Complete Tue | Tue 5 Jan | — |
| C09 | D | Daily task from 28 Dec. Complete now | Wed 30 Dec, one completion | — |
| C10 | D | Every Monday from 7 Dec, complete now | Mon 4 Jan, no backlog of clones | — |
| C11 | D | Every! 3 hours, complete now | 29 Dec 13:00 | 29 Dec 12:30 |
| C12 | D | Every other day starting today, complete now | 31 Dec | — |
| C13 | D | Daily until 31 Dec, complete on 30 Dec | Final occurrence on 31 Dec | — |
| C14 | D | Daily until 31 Dec, complete on 31 Dec | Series finished | — |
| C15 | D | Mon and Fri at 20:00, complete Mon 28 Dec on Tue | Fri 1 Jan 20:00 | 1 Jan 19:30 |
| C16 | D | Last workday of month at 15:00, Mon–Fri calendar | Thu 31 Dec 15:00 | 31 Dec 14:30 |
| C17 | D | Move Mon 28 Dec to Tue 29 Dec once, complete | Mon 4 Jan | — |
| C18 | D | Edit the entire rule to Thursdays starting 31 Dec | Thu 31 Dec, then 7 Jan | — |
| C19 | D | Annual 10 Dec moved to 15 Jan, complete 15 Jan | 10 Dec 2027 | — |
| C20 | D | Fourth Sat 24 Oct 2026 moved to 3 Nov, completed 3 Nov | 26 Dec 2026, November skipped | — |
| C21 | D | Daily with cutoff 28 Dec, complete 29 Dec | 30 Dec, expired cutoff hidden | — |
| C22 | D | Weekly with reset enabled, complete parent 29 Dec | 5 Jan with child checklist reset | — |
| C23 | D | Complete weekly task forever | No further occurrence | — |
| C24 | P | Two offline clients complete the same 29 Dec weekly occurrence | 5 Jan once, one completion event | — |
| C25 | P | Undo C24 before the next edit | Restore 29 Dec and the prior checklist, record reversal | — |
| C26 | P | Move 30 Dec 16:00 to 17:00, also has fixed 12:00 reminder | Keep fixed time, recompute relative | 12:00 and 16:30 |
| C27 | ? | Monthly on 31 Jan 2027, complete that day | Compare 28 Feb versus 31 Mar. Preserve original 31st rule | — |
| C28 | ? | Annual 29 Feb 2028, complete that day | Compare 28 Feb 2029 versus 29 Feb 2032 | — |
| C29 | P | Fixed 30 Dec 09:00 Kolkata viewed in London | 03:30 London, same instant | 03:00 London |
| C30 | P | Floating 30 Dec 09:00 after moving to London | 09:00 London | 08:30 London |
| C31 | P | New York 14 Mar 2027 02:30 in spring gap | Show correction to 03:30 EDT for confirmation | 03:00 EDT if accepted |
| C32 | P | New York 7 Nov 2027 01:45 occurs twice | Show offset, choose first occurrence once | 01:15 EDT if accepted |
| C33 | P | Complete task offline before its server alert | Cancel if sync wins. If push already left, allow stale notification and recheck on tap | No repeat |
| C34 | P | A teammate reschedules as I complete offline | Keep both intents, require resolution against the old occurrence | Hold uncertain next alert |

C20 is an unusual reference behavior. Reproduce it in a sandbox before deciding whether to match it. For C27–28 I favor the last valid day while preserving the original pattern for future months. Treat travel policy as an explicit property, so changing a laptop clock cannot rewrite shared appointments.

## Phone delivery

The existing home service can schedule due work. A second relay is unnecessary for the accepted delay. Web Push still uses the browser-selected delivery service. A separate external scheduler could send already-replicated reminders during a home outage, at the cost of a second store, stale cancellations and more maintenance. It could never know about an unsynced local edit. A Windows timer helps only on a running PC. [Push delivery sequence](https://web.dev/articles/push-notifications-how-push-works) · [Message expiry](https://www.rfc-editor.org/rfc/rfc8030)

1. After an explicit opt-in, enroll each device separately. Offer a test notification. Record its permission and subscription state without logging the endpoint. Default lock-screen text should reveal no private title.
2. In the same transaction as each accepted task change, cancel stale sends and record the next due reminder. On restart, claim overdue records, recheck membership, occurrence and current task state, then send. Track by reminder, occurrence, revision and device. Retry transient errors only until expiry. Retire invalid subscriptions.
3. Proposal for ordinary reminders up to one hour late is a single alert for the latest still-relevant occurrence. Put older misses into a catch-up list on next open. Never replay a stack of obsolete alerts. The policy for deadline alerts needs owner input. Set delivery expiry from remaining usefulness.
4. Distinguish local save, server receipt, scheduler attempt, push service acceptance, device display and user action. A crash after sending may cause a duplicate. Use stable notification tags where supported. Recheck the current state before applying Snooze or Complete. Never treat provider acceptance as proof the phone rang.

| Target | Expectation to test | Fallback |
| --- | --- | --- |
| Galaxy S23 FE, installed Chrome PWA | Receive shared text or URL, launch offline, notify with screen locked | Paste into the private inbox, display missed alerts in app |
| Chrome tab on Android | Normal task capture and permission checks. Test separately from installed mode | Install for share-target tests |
| Windows website | Keyboard capture while open, optional browser notifications | Deduplicate with the future Windows app per device preference |
| Narrow Safari and other web clients | Responsive core flows. [iOS Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) requires a Home Screen app and a user gesture | No native iOS build planned |

### Real device checks, still to run

Use a synthetic account, record Android, One UI and Chrome versions, connectivity and battery mode. Use event IDs and UTC timestamps without titles. Compare observed display times against server attempts. [Samsung sleeping apps](https://www.samsung.com/ca/support/mobile-devices/galaxy-phone-sleeping-apps/) make battery state worth testing. They do not establish how this PWA behaves.

| Setup and action | Pass condition |
| --- | --- |
| Fresh install, deny permission, then re-enable in settings | No prompt loop. Test alert works after explicit opt-in. |
| Schedule five minutes ahead, close UI, lock phone | Log attempt and observe one notification. Tap resolves to the right task and account. |
| Repeat with power saving, after reboot, and after force stop | Record actual delay or failure separately. Missed state is recoverable on launch. |
| Phone offline during send, reconnect before and after expiry | No obsolete action silently mutates a task. Verify queued delivery separately. |
| Stop home service, let three reminders lapse, restart | Recheck current tasks and apply the agreed catch-up policy. |
| Make a reminder offline and leave app closed through due time | UI had shown pending. No server delivery claim until first successful sync. |
| Complete on PC or remove guest before send | No newly dispatched alert for completed work or removed access. |
| Clear subscription, reinstall, then enable again | Invalid endpoint retired. Other devices keep working. |
| Share a synthetic URL and caption from Android, both online and offline | One editable private draft. Clipboard fallback works when the target is missing. |
| Update while unsent edits exist and relaunch offline | Pending work and the prior usable app survive the upgrade. |

[Chrome share targets](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) support receiving shared content after installation. Verify what Instagram actually supplies. Prefer a local draft and an explicit save over a URL that performs a write on navigation.

## Local saves and synchronization

[Todoist warns against closing before sync](https://www.todoist.com/help/todoist/features/use-todoist-while-offline-4rbaZw). TodoWow needs a stronger guarantee. A successful local save must survive an ordinary close, restart and disconnected edit session. Browser site-data deletion, storage eviction or device loss can still erase work that has never left the device. [Browser quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) · [Persistence requests](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist)

### Choice for evaluation

| Approach | What it buys | Cost or unresolved work |
| --- | --- | --- |
| Recommended first experiment, PostgreSQL plus a small change feed | One service checks permissions for website, MCP and desktop. Can treat completion as an action with a unique occurrence. | We own replay, ordering, upgrades, missed changes, revocation and conflict tests. Require a working failure test before expanding. |
| [Self-hosted PowerSync](https://docs.powersync.com/configuration/powersync-service/self-hosted-instances) | [Replicates selected data into local SQLite](https://docs.powersync.com/intro/powersync-overview) | Extra service and client SDKs. [Backend retains conflict decisions](https://docs.powersync.com/handling-writes/handling-update-conflicts). Confirm licensing, hosting footprint and Windows integration before adoption. |
| [CouchDB replication](https://docs.couchdb.org/en/stable/replication/conflicts.html) | Built-in document replication and revision conflicts | A winning document does not resolve user intent. Project membership, cross-document moves and reporting would need a different model. |

Use the first option if the small team can converge after the failure tests below. Reconsider a maintained engine if filtered resync and revocation become the bulk of the application. No sync library selected. A read cache alone cannot meet the owner requirement.

### Proposed contract for the first web experiment

1. Package a minimal offline-capable website shell early. Defer install prompts, share registration and push to the PWA phase. First-ever use needs a connection. After sign-in store authorized work per account. Atomically write edited state and a pending action to [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB) or later SQLite. Only then show “Saved on this device”. If the write fails, keep the draft visible.
2. Send a bounded ordered batch. Each action carries an operation ID, object ID, base version, action type, changed fields and occurrence ID where relevant. Server derives identity from the session. Inside one transaction, check current rights, deduplicate by actor and operation, validate changes and record the result and change event. Reject reuse of an ID for different input. Recheck access even on a retry. [Todoist API](https://developer.todoist.com/api/v1/) is a reference for command UUIDs and incremental reads.
3. Return per-action status, committed version and any conflict. Pull pages using an opaque cursor scoped to the signed-in principal and current access. Include deletions, newly accessible snapshots and revoked project markers. Avoid gaps from transactions committing out of order. For a small instance, serialize feed publication inside the write transaction and test concurrent commits. Advance the cursor only after durable local apply. Preserve unsent changes over that base.
4. Trigger sync on open, focus, reconnect, explicit retry and periodic foreground checks. A live change signal can speed this up later. Never depend on a sleeping tab or [Background Sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API) to finish. Distinguish pending, acknowledged, conflict, account expired and local save failed.
5. Use stable object IDs in links. Titles and slugs can change. Include no credentials. Apply authorization to lookups, attachments, activity, counts, search, notifications and agent responses. An offline copy cannot be remotely revoked while disconnected. Set an offline access window for shared data with the owner.

### Failure tests before adding more web features

| Situation | Observable requirement |
| --- | --- |
| Offline create, kill tab, reopen, edit, reconnect | Same task and note survive. Exactly one server task and no pending action after acknowledgement. |
| Lost response or duplicated MCP batch | Same operation returns the prior result. Reusing an ID with different content fails. |
| Two people change independent fields | Merge only when field independence is provable. Preserve both edits in history. |
| Two titles from the same base | Show both versions and let the author reconcile. No silent overwrite. |
| Concurrent reorder | Store neighbor IDs. If an anchor disappeared, surface the move for review. No missing or duplicate rows. |
| Delete versus offline edit | No automatic resurrection. Allow recovery of the draft only if still authorized. |
| Move from personal to shared | Explicitly show what will be shared. Never copy private Stash metadata, hidden notes or unrelated children. |
| Guest removed while offline | Reject queued writes before replay. On reconnect remove inaccessible cached data and pending payloads under the agreed revocation policy. Show a generic rejection. |
| Session expires or account switches | Stop sending. Require the same account to reauthenticate. On deliberate sign-out warn about unsent work before any discard. |
| Browser storage full or large file | Surface failure before promising a save. Separate pending attachment status from saved task text. |
| App schema update with an old tab | Coordinate the upgrade, preserve pending operations, never clear the data store to fix a stale asset. |
| Expired cursor or restored older server | Change sync generation. Fetch a fresh authorized snapshot, isolate unsent operations and reconcile before replay. Do not upload stale snapshots. |
| PC, phone and MCP all reconnect | Check convergence by IDs, order, versions and history after repeated refreshes. |

### Local evidence

- [KRi8R update flow](../../../kri8r-os/kri8r-os/src/lib/pwaUpdate.ts) waits for user-directed reload. [Cache persistence](../../../kri8r-os/kri8r-os/src/lib/queryPersist.ts) allowlists reads. [Live booking updates](../../../kri8r-os/kri8r-os/src/hooks/useRealtimeBookings.tsx) invalidate reads. Keep the update discipline and protect pending writes separately.
- [Uni Guy](../../../uni-guy/src/lib/offline.ts) registers replay functions and resumes paused mutations. [Trendia](../../../trendia/e2e/pwa.spec.ts) tests offline boot, update prompts and broken assets. Adapt those tests with pending edits. [Tasks](../../../tasks/src/websocket/hub.ts) is a live signal example. A disconnected user still needs a change feed.

## Home deployment and recovery proposal

Reuse the existing subdomain and Nginx proxy. Confirm whether Cloudflare proxies traffic or only supplies DNS and whether Nginx shares the Docker network. Put the web app, API and reminder runner behind that entry. The runner can initially use the same application process with due records in PostgreSQL. No new hosted scheduler. Keep PostgreSQL and attachments private. Prefer a private container network or a host binding reachable only by the proxy. Verify the actual topology before publishing a port. [Docker publishing](https://docs.docker.com/engine/network/port-publishing/) · [Cloudflare cache behavior](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/)

Cache versioned public assets only. Bypass shared caches for authenticated content, sync, agent calls and files. Check HTTPS, proxy identity headers, upload sizes and service worker updates from outside the home network. Push endpoints and secrets stay out of logs and Git.

Proposed starting point is a nightly [PostgreSQL dump](https://www.postgresql.org/docs/current/backup-dump.html) plus matching attachment snapshot and separate secure configuration backup. Store an encrypted copy off the home server. A daily schedule can lose nearly a day of acknowledged edits. Choose a tighter interval or [continuous archiving](https://www.postgresql.org/docs/current/backup.html) if that is unacceptable. No backup destination or spend assumed.

Restore into an isolated empty host with outbound sends disabled. Compare task counts, sample attachment hashes, occurrence history, permissions and duplicates. Reconcile grants revoked since the backup, expire old sessions and device subscriptions, rotate the sync generation and test two stale clients before permitting writes or reminders. Measure time to restore. A synchronized device is not an independent backup.
