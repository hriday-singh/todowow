# TodoWow Offline Sync and Home-Server Recovery Plan

> **Review note, 29 December 2026.** This is the independent Antigravity proposal. Read the [comparison and corrections](../05-sync-review.md) first. In particular, the draft export, automatic replay after restore, global cursor, retry rules and throughput estimates below are not approved implementation requirements.

**Research date:** 2026-12-29
**Scope:** Independent architecture research for TodoWow (website first, Chrome PWA on Galaxy S23 FE second, Windows 11 Home Rust desktop last). Planning only. No code, migrations, installs, commits, or running-service checks were performed.

**Evidence labels used throughout:**
- `[Observed]` Verified directly by reading local source files in this workspace or sibling folders.
- `[Documentation]` Reported in official documentation, repository metadata, or Context7 documentation snippets retrieved on 2026-12-29.
- `[Inference]` Engineering judgment derived from the facts above.
- `[Open Question]` Decision or fact that requires owner input or live testing before implementation.
- `[Not Verified]` Could not be directly fetched, inspected, or tested in this research environment.

---

## 1. Executive Recommendation

**Recommendation: Build a small PostgreSQL append-only change log plus idempotent client operations (`outbox` in browser IndexedDB and desktop SQLite WAL), with Server-Sent Events (SSE) only as an optional wake-up hint.**

Do **not** adopt PowerSync, ElectricSQL, Rocicorp Zero, or CouchDB/PouchDB for v1.

### Why this is the least complex solid option
1. **Fewest moving parts at home.** Only PostgreSQL, the TodoWow API container, a static/web container, and your existing Nginx reverse proxy run in Docker. No logical replication slots (`wal_level=logical`), no second bucket-storage database, and no external sync daemon to crash, desync, or purge caches after a restore. `[Inference]`
2. **One authorization boundary.** Reads, cursor pulls, operation replays, and MCP calls all pass through the same server-side transaction and permission helper. Owner-only rules for the private Stash inbox and duplicate checks cannot drift between a sync engine's filter config and the API. `[Inference]`
3. **One wire contract for web, PWA, and Windows Rust.** Plain HTTPS JSON endpoints work identically from TypeScript (`IndexedDB`) and Rust (`rusqlite` + `reqwest`) with zero beta SDK risk and zero COOP/COEP cross-origin-isolation constraints. `[Inference]`
4. **Fits TodoWow's domain rules cleanly.** Reversible task splitting (Undo), duplicate MCP retries, concurrent reorder, delete vs edit, completion vs reschedule, and moving a private project into a team are all atomic domain operations on PostgreSQL. Even PowerSync, ElectricSQL, and Zero require you to write custom server-side write handlers for these rules. `[Documentation]`
5. **No hidden replication-slot footgun.** A down sync daemon or unmonitored logical replication slot can retain PostgreSQL WAL until the disk fills, or invalidate the slot and force a full client re-snapshot after a backup restore. `[Documentation]`

### Counterexamples (when to reconsider)
- If a single user's active synced dataset grows into the tens of thousands of tasks/comments and client-side ad-hoc SQL joins or full-text search become awkward in IndexedDB, revisit **PowerSync** (Apache 2.0) or **SQLite WASM + custom sync**. `[Inference]`
- If TodoWow expands from a small group to hundreds of concurrent viewers hitting the same projects, adding **ElectricSQL** (Apache 2.0) as a read-only cache layer in front of PostgreSQL shapes becomes worthwhile, while keeping the idempotent write-op endpoint. `[Inference]`
- If TodoWow needed offline rich-text collaborative editing (multiple users typing inside the same task description simultaneously character-by-character), a CRDT library (such as Yjs or Automerge) scoped strictly to the description field would beat field-level LWW. Task titles, dates, statuses, and reorders do not need CRDTs. `[Inference]`

---

## 2. Comparison of Sync Options

| Dimension | Custom PG change log + durable client ops (Recommended) | PowerSync Open Edition | ElectricSQL (Electric) | Rocicorp Zero | CouchDB + PouchDB |
| --- | --- | --- | --- | --- | --- |
| **License** | Your code (MIT/private) + PG (PostgreSQL License) | **Apache 2.0** for `powersync-service` (relicensed from FSL on 2026-11-03 in v1.28.0+) and SDKs `[Documentation]` | **Apache 2.0** (`electric-sql/electric`, `electric.ax`) `[Documentation]` | **Apache 2.0** (`rocicorp/mono` `zero-cache` and client; internal tests removed from public repo) `[Documentation]` | **Apache 2.0** (CouchDB + PouchDB; PouchDB entered Apache Incubator 2025-04-15) `[Documentation]` |
| **Maintenance** | You own ~300-600 lines of sync logic; PG itself is rock-solid | Active commercial + OSS backing; v1.31.x in Dec 2026 `[Documentation]` | Active; v1.1+ storage engine in Aug 2025; moved docs to `electric.ax` `[Documentation]` | Active; transitioned from alpha toward beta/1.0 (exact GA tag `[Not Verified]`) `[Documentation]` | Mature CouchDB; PouchDB baseline 9.0.0 (mid-2024), active ASF transition, slower release cadence `[Documentation]` |
| **Cost** | $0 software | $0 self-hosted | $0 self-hosted (Electric Cloud wound down) `[Documentation]` | $0 self-hosted | $0 self-hosted |
| **Runtime & extra Docker services** | PG + App API (+ optional Redis/none) | PG (`wal_level=logical`) + **separate bucket storage DB** (MongoDB recommended for Storage v4, or PG for v2 only) + `journeyapps/powersync-service` (~1 vCPU / 512 MiB min; Mongo 2 GiB min) `[Documentation]` | PG (`wal_level=logical`) + `electricsql/electric` (Elixir) + persistent volume for shape logs `[Documentation]` | PG 15+ (`wal_level=logical`) + `rocicorp/zero` (`zero-cache`, TypeScript/Node) + local SQLite replica `[Documentation]` | Apache CouchDB (Erlang) replacing PG as primary store (or dual-write with PG) |
| **Write path** | Built in: `POST /api/sync/ops` (idempotent, transactional) | **Not built in.** You implement `uploadData()` / `MutationUploader` writing to your API `[Documentation]` | **Read-only sync engine.** Writes go through your own API `[Documentation]` | Custom mutators run optimistically on client and hit your push endpoint `[Documentation]` | Built in via MVCC `_bulk_docs` / replication |
| **Rust desktop compatibility** | **High.** Plain HTTPS + `reqwest` + `rusqlite` | **Medium.** Official `powersync` (`powersync-native`) crate exists in **beta** (replaced `BackendConnector` with `Authenticator` + `MutationUploader`) `[Documentation]` | **Low-medium.** No official core Rust SDK noted; HTTP `GET /v1/shape` usable via community crates (`electric-sql-client`) `[Documentation]` | **Low.** TypeScript/Node stack; no first-party Rust client SDK `[Documentation]` | **Low.** No official Rust PouchDB equivalent; custom HTTP `_changes` + `_bulk_docs` needed `[Inference]` |
| **Permission model** | Server SQL inside every read, pull, and replay transaction | Sync Streams / bucket rules + JWT auth + separate API auth for writes `[Documentation]` | Auth proxy builds `WHERE` clauses per table; no native joins in simple shapes (must denormalize `user_ids`) `[Documentation]` | Query/context checks + server mutator validation (shifted away from early `definePermissions` DSL in v0.25+) `[Documentation]` | `couch_peruser` isolates personal DBs; **shared team projects and private-to-team moves are painful** because documents must migrate between DBs or use complex filtered replication `[Documentation]` `[Inference]` |
| **Actual failure behavior** | Simple: retryable 5xx/network keeps op in queue; 4xx quarantines only that op (or dependent ops); epoch mismatch triggers clean snapshot pull | **Head-of-line blocking:** PowerSync docs warn an incomplete transaction at the front of the upload queue blocks every later write on that device until completed or moved to a rejection table `[Documentation]`. Postgres bucket storage lacks v4 incremental reprocessing `[Documentation]`. | Slot invalidation (`max_slot_wal_keep_size`), new publication, or **PG timeline change (restore/failover)** triggers **"Purging all shapes"** and forces re-snapshot `[Documentation]`. Unmonitored slot fills disk `[Documentation]`. | Replication slot + `zero-cache` replica rebuild on schema/timeline reset; moving target API `[Inference]` | Deleted docs need tombstones; aggressive compaction deletes tombstones and causes **"zombie docs"** to reappear from stale offline devices `[Documentation]`. Conflicting leaf revisions stay until app resolves them `[Documentation]`. |
| **Stash inbox privacy fit** | Exact: owner-only API route and table never queried for collaborators | Works if bucket rules strictly exclude inbox for non-owners; extra audit surface | Works only if proxy forces `owner_id = session.user.id` and never leaks table | Works with careful query auth; extra surface | Good only in separate personal DB, breaks when promoting an item to a shared project |

**Sources:**
- PowerSync Apache 2.0 relicense & v1.28.0+/v1.31.x: [powersync-ja/powersync-service](https://github.com/powersync-ja/powersync-service) (`[Documentation]`, via web search + Context7 `/powersync-ja/powersync-docs`; blog post "Doubling Down on Open Source: Updating PowerSync Service License to Apache 2.0", 2026-11-03).
- PowerSync storage backends & Storage v2 vs v4: [powersync-docs `self-hosted-instances.mdx`](https://github.com/powersync-ja/powersync-docs/blob/main/configuration/powersync-service/self-hosted-instances.mdx) and [`compatibility.mdx`](https://github.com/powersync-ja/powersync-docs/blob/main/sync/advanced/compatibility.mdx) (`[Documentation]`, via Context7).
- PowerSync write-path head-of-line blocking & Rust `MutationUploader`: [powersync-docs `concepts.mdx`](https://github.com/powersync-ja/powersync-docs/blob/main/handling-writes/write-path/concepts.mdx) and [`rust.mdx`](https://github.com/powersync-ja/powersync-docs/blob/main/snippets/client-connection/uploaders/reference-write-endpoint/rust.mdx) (`[Documentation]`, via Context7).
- ElectricSQL sync service, license, slot invalidation & timeline change: [electric-sql/electric `packages/sync-service/README.md`](https://github.com/electric-sql/electric/blob/main/packages/sync-service/README.md) (`[Documentation]`, via web search + Context7 `/websites/deepwiki_electric-sql_electric`), official domain `https://electric.ax`.
- Rocicorp Zero: [rocicorp/mono](https://github.com/rocicorp/mono) (`[Documentation]`, via web search).
- CouchDB & PouchDB: [Apache CouchDB docs](https://docs.couchdb.org/) and [apache/pouchdb](https://github.com/apache/pouchdb) (`[Documentation]`, via web search).

*Note on Zero status:* Search summaries conflicted between "v0.25/beta target" and "1.0 GA" claims. Direct GitHub tag verification was not available in this session, so Zero's exact release tag is marked `[Not Verified]`.

---

## 3. Audit of Existing Local Sibling Projects (Read-Only)

All findings below are `[Observed]` directly from the specified source files, verified beyond comments.

### 3.1 `kri8r-os/kri8r-os`

| File & symbol/lines | What it actually does | Gap or trap if copied to TodoWow |
| --- | --- | --- |
| `C:\Users\clash\Desktop\Codes\Web apps\kri8r-os\kri8r-os\vite.config.ts` (`VitePWA`, lines 125-261) | `registerType: 'prompt'`, `injectRegister: false`, `clientsClaim: true`, no `skipWaiting`. `manifestTransforms` walks `.vite/manifest.json` from `START_ROUTE` plus `index.html` references (~46 files). `runtimeCaching` caches `/assets/` (`CacheFirst`, `ignoreVary: true`, 30d, `maxEntries: 200`, `purgeOnQuotaError: true`) and images/storage (`StaleWhileRevalidate`, `statuses: [200]`). | **Comment vs code discrepancy:** Line 236 explains why opaque responses (`status: 0`) broke quota (3 MB to 1 GB in PW2) and enforces `statuses: [200]` on `kri8r-images`, **but `/assets/` at line 220 still specifies `cacheableResponse: { statuses: [0, 200] }`**. TodoWow should set `statuses: [200]` on both. Also line 36 comments that `__APP_VERSION__` busts `queryPersist.ts`, but `queryPersist.ts` itself does not read `__APP_VERSION__`. |
| `C:\Users\clash\Desktop\Codes\Web apps\kri8r-os\kri8r-os\src\lib\queryPersist.ts` (`PERSISTED_KEYS`, `createIDBPersister`, `syncPersistedIdentity`, lines 22-88) | Uses `idb-keyval` under one key (`"kri8r.query-cache"`) with an explicit allowlist of query-key prefixes (omits money, superadmin, AI logs, leads/bookings PII, and `user-role`). `syncPersistedIdentity()` compares `localStorage.getItem("kri8r.cache.uid")`, clears in-memory `queryClient` synchronously, awaits `removeClient()`, and stores the new UID. | **UI cache only, not offline storage or an outbox.** Comment line 69 admits restore runs at mount ahead of auth, leaving a tick where the previous user's rows sit in memory. Single blob write serializes the entire cache on change. `clearPersistedQueryCache()` deletes the whole key indiscriminately. Never store unsent TodoWow edits here. |
| `C:\Users\clash\Desktop\Codes\Web apps\kri8r-os\kri8r-os\src\lib\pwaUpdate.ts` (`hardReset`, `clearZombies`, `checkVersion`, `checkForUpdate`, lines 1-504) | Prompt-mode update manager polling `reg.update()` and `/version.json` (`cache: "no-store"`) every 5 minutes, on `visibilitychange`, and on `online`. Compares remote version against baked `__BUILD_ID__`. Bounds browser calls with `settle(..., 2000)`. `hardReset()` unregisters SWs, deletes CacheStorage, broadcasts reset to sibling tabs, calls `clearPersistedQueryCache()`, sets `RESET_BOOT`, and reloads with `?_v=...`. | **Data-loss hazard if reused blindly:** `hardReset()` line 198 unconditionally deletes IndexedDB cache without checking for unsent local edits. In TodoWow, PWA recovery must wipe **only** CacheStorage + SW + optional UI query cache, **never** the task DB or `outbox` store. Also `RESET_FOR` loop protection lives in `sessionStorage`, which can fail in private browsing or cleared tab sessions. |
| `C:\Users\clash\Desktop\Codes\Web apps\kri8r-os\kri8r-os\src\hooks\useRealtimeBookings.tsx` (lines 12-90) | Subscribes to Supabase `postgres_changes` (`event: "*"`, `table: "bookings"`) and filters client-side against `offeringIdsRef.current`. Invalidates 3 query keys and fires toasts. | **Three gaps:** (1) Line 55 writes `if (row?.offering_id && !offeringIdsRef.current.has(row.offering_id)) return;` — if `row.offering_id` is absent (for example on a `DELETE` without `REPLICA IDENTITY FULL`), the filter **passes through** instead of dropping the event. (2) Early events arriving while the async `offerings` query is empty are silently dropped. (3) No cursor, no replay buffer, no reconnect catch-up. |

### 3.2 `uni-guy`

| File & symbol/lines | What it actually does | Gap or trap if copied to TodoWow |
| --- | --- | --- |
| `C:\Users\clash\Desktop\Codes\Web apps\uni-guy\src\lib\offline.ts` (`registerMutationDefaults`, `mapById`, `useConnection`, `useResourceWrite`, lines 1-436) | Routes mutations through one key `['mutate']` with `setMutationDefaults`, client-generated UUIDs on create, `retry: 3`, and optimistic cache patching (`mapById`). | **Major verified comment-vs-code bug:** Line 20 says *"Ordering is preserved on resume"*, **but neither `setMutationDefaults` nor `useMutation` sets `scope: { id }`**. Context7 verification of TanStack Query `mutationCache.ts` confirms that unscoped mutations run **in parallel** on resume (`canRun()` returns `true`), not FIFO. Also: (1) No per-op `idempotencyKey` or base version on `PATCH`/`DELETE`, so replay is blind LWW. (2) `retry: 3` does not separate permanent 4xx (401/403/404/422) from transient 5xx/network errors. (3) `useConnection()` counts `status: 'pending'` only; there is no failed/conflict queue UI. (4) `useResourceWrite.create` (lines 263-267) skips optimistic insert unlike `useCreateProjectTask` / `useCreateNote`. (5) `mapById` rewrites any nested object with a matching `id` regardless of entity type. (6) No rollback on replay failure, and persistence/networkMode config lives outside this file. |
| `C:\Users\clash\Desktop\Codes\Web apps\uni-guy\src\lib\offline.test.ts` (lines 1-83) | 4 unit tests covering pure in-memory helpers (`optimisticPatchById`, `optimisticRemoveById`, `optimisticInsert`, `recalculateProjectProgress`). | Zero tests for pause/resume, close/reopen rehydration, FIFO ordering, lost ACK, 401/403/409 handling, or server idempotency. |

### 3.3 `trendia`

| File & section | What it actually does | Lesson for TodoWow |
| --- | --- | --- |
| `C:\Users\clash\Desktop\Codes\Web apps\trendia\docs\PWA.md` (§0, §1-§9) | Documents an **online-first** PWA (no offline editing, no IDB persister) inheriting KRi8R OS's prompt-mode SW update engine. Flags the Cloudflare Static Assets `htmlHandling: "auto-trailing-slash"` **307 trap on `/index.html`** and recommends `htmlHandling: "none"` or intercepting `/index.html`. Includes Nginx cache header equivalents with `always` on `add_header` so `304` responses keep headers. Section 0 records real implementation drift vs the doc (`runWorkerFirst` dropped `/index.html`, `/api/` bypassed SW, HSTS omits `preload` and `includeSubDomains`). | Reuse the **SW update engine, slim precache, `version.json` `no-store`, `/sw.js` `no-cache`, `/index.html` `no-cache`, `/assets/` `immutable`, and `always` header rule** — **do not** reuse Trendia's "online-first, omit IndexedDB" decision, and remember TodoWow serves from Docker + Nginx + Cloudflare, not Cloudflare Workers Static Assets. |

### 3.4 `tasks`

| File & symbol/lines | What it actually does | Gap or trap if copied to TodoWow |
| --- | --- | --- |
| `C:\Users\clash\Desktop\Codes\Web apps\tasks\src\websocket\hub.ts` (`setupWebSocketHub`, lines 1-79) | 79-line `ws` `WebSocketServer` on `/ws` with 30s ping/pong heartbeat (`isAlive` + `terminate()`). `broadcast()` sends JSON to every open socket. | **Unsafe as-is for multi-user TodoWow:** Zero authentication on upgrade, zero project/user authorization, zero channel scoping (leaks private tasks and Stash inbox to every connected client), zero sequence numbers or replay on reconnect, no `bufferedAmount` backpressure check, no max payload limit, and silent swallowing of malformed frames. Only borrow the 30s ping/pong heartbeat idea (which also clears Cloudflare's idle timeout). |

---

## 4. Separate the Five Storage Layers

Never blur these into one cache or one IndexedDB key:

| Layer | Web / PWA (Chrome, Galaxy S23 FE) | Windows 11 Home Rust desktop | Lifetime & wipe rules |
| --- | --- | --- | --- |
| **1. UI cache** | TanStack Query (in-memory only, no persistence needed once local DB exists) | In-memory view state | Ephemeral. Safe to clear on reload, SW reset, or sign-out. |
| **2. Persistent task data (local replica)** | IndexedDB database `todowow_<userId>` (`tasks`, `projects`, `sections`, `labels`, `comments`, `stash_inbox` owner-only, `sync_meta`) | SQLite file `%LOCALAPPDATA%\TodoWow\data_<userId>.sqlite` (WAL, `synchronous=FULL`) | Durable across crashes/offline. Cleared **only** on explicit sign-out (after outbox check) or epoch reset (re-populated from server). Never wiped by PWA `hardReset()`. |
| **3. Pending writes (`outbox`)** | Separate object store `outbox` (and `quarantine` for rejected ops) inside `todowow_<userId>` | Separate tables `outbox` and `quarantine` inside same SQLite DB (updated in **one atomic transaction** with the optimistic local row!) | Most precious client data. **Never** auto-wiped by SW update, `hardReset()`, or `server_epoch` change. Cleared per-op only on server `applied` / `duplicate` ACK, or explicit user discard/export. |
| **4. Live updates (wake-up channel)** | Optional SSE (`GET /api/sync/events`) or authenticated WS sending `{ kind: "hint", scope, latestSeq }` only | Same SSE/WS hint | Advisory only. Dropping a message never loses data; reconnect always pulls `GET /api/sync/pull?cursor=...`. |
| **5. Independent backups** | None on device (optional manual JSON export of unsent `outbox`) | None for sync state (optional manual export) | Server-side: automated encrypted `pg_dump -Fc` + attachment backup copied **off the home host**, tested by restore drill. Sync replicas are **not** backups (a delete or corruption replicates!). |

**Critical invariant:** Writing a local edit **always** writes (a) the optimistic entity row update AND (b) the `outbox` operation record inside **one single IndexedDB `readwrite` transaction** (web/PWA) or **one single SQLite `BEGIN IMMEDIATE ... COMMIT` transaction** (desktop). A crash mid-save leaves either both committed or neither.

---

## 5. Browser IndexedDB vs Desktop SQLite

| Factor | Browser IndexedDB (via `idb` or `Dexie`) | Browser SQLite WASM + OPFS | Desktop SQLite (`rusqlite`, Windows 11 Home) |
| --- | --- | --- | --- |
| **Crash durability** | Atomic per-transaction commits; backed by browser LevelDB/SQLite engine `[Documentation]` | High with `FileSystemSyncAccessHandle` | High with `journal_mode=WAL` + `synchronous=FULL` (survives app crash, OS crash, and power loss; `NORMAL` can lose recent un-checkpointed commits on power loss) `[Documentation]` |
| **Headers / CSP friction** | None | Standard `opfs` VFS requires `COOP: same-origin` + `COEP: require-corp` for `SharedArrayBuffer`; breaks third-party embeds/images unless CORP-tagged. `opfs-sahpool` avoids COOP/COEP but **locks to a single tab/connection** `[Documentation]`. | None |
| **Multi-tab / multi-window** | Native multi-tab reads/writes. Requires `db.onversionchange` -> `db.close()` + `onblocked` handling during schema upgrades `[Documentation]`. | Exclusive lock per sync handle; requires leader-tab election or `navigator.locks` proxy `[Documentation]` | Single desktop process recommended (or short `busy_timeout=5000` if helper CLI accesses DB) |
| **Quota & eviction (Galaxy S23 FE Chrome)** | Shared per-origin pool (IndexedDB + CacheStorage + OPFS) scaling with free disk `[Documentation]`. Default is `best-effort` (LRU eviction under severe storage pressure). Request `navigator.storage.persist()` once PWA is installed; Chrome often auto-grants for installed/engaged PWAs `[Documentation]`. | Shares same origin pool as IndexedDB | Local disk only; no browser eviction |
| **Background sync when closed** | Chrome Android supports `SyncManager` (49+) and `periodicSync` (80+) `[Documentation]`, **but** Samsung One UI / Android Doze / force-stop can delay or suppress background wakeups `[Inference]` `[Open Question: test on S23 FE]`. Sync must run aggressively on app open, `visibilitychange`, `online`, and after writes. | Same PWA limit | True OS process / tray icon can sync anytime while awake and online |
| **Windows-specific risks** | Standard Chrome profile risks (user clearing site data!) | Same | Windows Defender / antivirus scanning `-wal` / `-shm` files can cause transient `SQLITE_BUSY` or sharing violations `[Documentation]`. Always use `rusqlite::backup::Backup` (or `VACUUM INTO`), never raw file copy of live `.db`/`.wal`/`.shm` `[Documentation]`. Store in `%LOCALAPPDATA%\TodoWow\` (not synced OneDrive/Desktop folders!). |
| **Recommendation** | **Use IndexedDB (`idb` or `Dexie`) for Website + PWA.** | Skip for v1 (extra WASM payload + COOP/COEP + single-tab lock complexity not justified for a small-group task app). | **Use `rusqlite` SQLite WAL + `synchronous=FULL` + `foreign_keys=ON` + `busy_timeout=5000`.** |

---

## 6. Permissions, Revocation, and Data-Leak Protection

### 6.1 Every read and replay checks current server membership
Never trust client-supplied `project_id`, `role`, `owner_id`, or cached permissions.

Inside **every** API transaction:
- **Snapshot & Pull (`GET /api/sync/pull`):** Query only rows where the authenticated `user_id` is currently a member of the project (or personal owner for personal projects). Query `stash_inbox` and `duplicate_checks` **strictly** with `owner_id = $user_id AND is_owner_account($user_id)`.
- **Operation Replay (`POST /api/sync/ops`):** Inside the DB transaction, acquire/read the target entity's **current** project and membership row (and if moving a task between projects, check write permission on **both** source and destination projects). Reject unauthorized ops with structured `{ status: "rejected", code: "forbidden", retryable: false }` — do **not** leak whether an inaccessible ID exists (return `not_found_or_forbidden` identically for missing vs unauthorized IDs).
- **Idempotency lookup privacy:** Scope `applied_ops` lookup by `(user_id, op_id)` (or verify caller matches the original `actor_id`!). Never return another user's cached op result if an `op_id` collides.
- **SSE / WebSocket wake-ups:** Authenticate the connection at handshake; re-verify session/revocation periodically and on membership change; emit hints **only** to sockets currently authorized for that project. Never emit `stash_inbox` hints to non-owner sockets. Even better: send **only** `{ type: "sync", scope: "project:<id>", seq: N }` with zero task titles or payloads inside the stream frame.

### 6.2 Security traces

| Scenario | Server behavior | Client behavior & data protection |
| --- | --- | --- |
| **Removed member reconnects with unsent changes** | `POST /api/sync/ops` returns `{ status: "rejected", code: "forbidden" }` for every op targeting the removed project. `GET /api/sync/pull` emits a synthetic `project_revoked` tombstone `{ projectId, reason: "access_removed" }` (zero task contents!) so the client knows to purge its local replica of that project. | Unsent ops are **not** silently deleted; they move to `quarantine` labeled "Access removed: could not sync" so the user can copy/export their own typed draft text locally without modifying shared state. Local synced rows of the removed project are wiped immediately upon `project_revoked` (and any non-sent local attachments for that project dropped after export warning). |
| **Private project moved to a team** | Transaction updates `project.team_id` / `visibility`, assigns new `project_acl_version`, appends a `sync_log` event visible to **new** members as `project_granted` (triggering their pull of the project's **non-private** tasks) and increments `seq`. **Hard rule:** `stash_inbox` entries and duplicate-check results live in separate owner-only tables (`stash_items`, `stash_dup_links`) with zero foreign-key exposure to team sync payloads. Moving a project never copies Stash provenance or duplicate flags to teammates. | Existing owner client keeps working seamlessly (same opaque `project_id`, stable link!). New team members receive the project on next pull without any `stash_*` metadata or owner-only notes. Any collaborator later removed loses access as above. |
| **Device sign-out** | Revokes that device's session token/cookie (`sessions` row deleted), disconnects its SSE/WS sockets, and marks `device_id` revoked. | **With unsent edits:** Default UI blocks instant silent wipe and offers: (1) "Sync now" (if online), (2) "Export unsent edits (JSON)", (3) "Sign out and delete unsent edits" (typed/explicit confirmation). If a user signs out cleanly or force-wipes on a shared PC, wipe `todowow_<userId>` IDB / desktop SQLite file, clear query memory, and cancel pending uploads. **Never** leave signed-out user data readable in a shared browser store without an explicit authenticated session. |
| **Old backup restored that predates a revocation** | **The classic home-server security trap.** Restoring Tuesday's dump resurrects a member removed on Wednesday and restores Wednesday's deleted session tokens. **Mandatory defense:** (1) On restore, **rotate/invalidate ALL existing sessions and MCP tokens** (bump `auth_epoch` so every device and agent must re-authenticate). (2) Keep a tiny **append-only external revocation log** (`revocations.jsonl`, e.g., user IDs removed, project revocations, `db_epoch`, written off-DB alongside backups to encrypted off-host storage) and **apply/review it before re-opening Nginx/Cloudflare**. (3) Change `server_epoch` so every client resets its pull cursor and re-pulls authorized state only. | Clients get `401` (new `auth_epoch`), preserve their local `outbox`, pause sync, and prompt sign-in. Once signed in, clients detect `server_epoch` mismatch, do **not** drop unsent `outbox`, re-verify current project membership via full snapshot pull, and replay only ops that still pass current authorization. Revoked member fails sign-in or gets `forbidden` on replay. |

---

## 7. Reverse Proxy and External URL Assumptions

No running service was inspected. These assumptions must be verified against the owner's actual Cloudflare and Nginx setup before deployment.

| Layer / Limit | Fact / Constraint | Impact on TodoWow design |
| --- | --- | --- |
| **Cloudflare Proxy Read Timeout** | Default **125 seconds** (older docs/legacy configs cited 100s) before Error **524**; fixed on Free/Pro/Business `[Documentation]`. | Never hold a sync pull request open longer than ~25-30s. Keep pulls fast and paginated. |
| **Cloudflare Proxy Write Timeout** | **30 seconds** to finish sending request body to origin; fixed on standard plans `[Documentation]`. | Slow mobile uploads on Galaxy S23 FE can fail with large attachments. Cap/chunk uploads (e.g., 5-10 MB chunks). |
| **Cloudflare Request Body Size** | **100 MB** max per HTTP request on Free and Pro plans (`413` above limit); 200 MB Business `[Documentation]`. | Cap single attachment uploads well below 100 MB (recommend **25 MB** single-file default or chunked uploads up to 50-100 MB if needed). |
| **Cloudflare SSE / WebSocket idle timeout** | ~**100 seconds** inactivity timeout drops quiet proxied SSE/WS connections `[Documentation]`. | Emit an SSE comment (`: ping\n\n`) or WS ping every **25-30 seconds**. Always support graceful reconnect with cursor pull. |
| **Nginx streaming / proxy headers** | Default `proxy_read_timeout` is 60s and `proxy_buffering` is `on` `[Documentation]`. | On `/api/sync/events` (SSE): `proxy_buffering off;`, `proxy_read_timeout 120s;`, `proxy_http_version 1.1;`, `proxy_set_header Connection "";`, and return `X-Accel-Buffering: no` from the API. On WS (if used): `Upgrade $http_upgrade; Connection "upgrade";`. |
| **Nginx cache headers (from `trendia/docs/PWA.md` lesson)** | Use `add_header ... always` so `304` responses retain headers. | `/assets/*`: `public, max-age=31536000, immutable`. `/index.html`, `/sw.js`, `/manifest.webmanifest`: `no-cache`. `/version.json`, `/api/*`: `no-store`. Configure Cloudflare Cache Rules to **bypass cache** on `/api/*`, `/version.json`, and `/sw.js`. |
| **Origin IP & TLS** | Proxied Cloudflare sends client IP in `CF-Connecting-IP` and TLS terminates at edge (use Full (strict) SSL with origin cert, or Cloudflare Tunnel `cloudflared`). | Trust `X-Forwarded-For` / `CF-Connecting-IP` **only** from loopback/Nginx + published Cloudflare IP ranges so rate limits cannot be spoofed. Require `X-Forwarded-Proto: https` for `Secure` cookies and Better Auth / session origin checks. |
| **Cloudflare Access warning** | Not mentioned in `DECISIONS.md`; `[Open Question]` whether owner uses it. | Do **not** blindly put interactive Cloudflare Access login in front of `/api/mcp`, `/sw.js`, or PWA background sync endpoints; it breaks non-interactive clients and offline update checks. |
| **Home IP / upload bandwidth / power** | Home server can go offline or lose power at any time. | Expected and designed for: every client remains fully usable offline and drains `outbox` automatically when the home server returns. |

---

## 8. Required Failure-Scenario Traces

Every scenario lists: **User-visible result**, **Recovery**, and **Invariant**.

| # | Scenario | User-visible result | Recovery | Invariant |
| --- | --- | --- | --- | --- |
| 1 | **Create offline** | Task appears immediately in Today/project list with a subtle "Pending sync" badge. Stable URL `/task/<uuid>` works immediately. | Client generates UUIDv7 (`task_id`) and UUIDv7 (`op_id`), writes row + `outbox` entry in one atomic IDB/SQLite transaction. When online, `POST /api/sync/ops` inserts with `id = $task_id` and acks `applied`. | Local creation never depends on server round-trip; task ID and URL never change after sync. |
| 2 | **Close and reopen (offline or online)** | Created task and edits are still visible after killing browser tab/PWA or restarting Windows app. Sync badge stays accurate. | Reopen loads directly from IndexedDB (`todowow_<uid>`) or SQLite before any network call. `outbox` drains FIFO per dependency chain once online and authenticated. | Zero reliance on in-memory TanStack Query mutations or service-worker runtime caches for unsent data. |
| 3 | **Lost acknowledgement** (server committed, response dropped on mobile network) | Task briefly stays marked "Pending sync" until retry finishes; **no duplicate task** appears. | Client retries the exact same `op_id`. Server finds `(user_id, op_id)` in `applied_ops` and returns the stored ACK (`status: "duplicate"`, original `server_seq` + canonical entity snapshot). Client marks `outbox` op complete. | Every mutation op is idempotent by `(user_id, op_id)`. At-least-once delivery yields at-most-once state change. |
| 4 | **Edit on two devices** (same task offline) | **Different fields** (Device A edits title, Device B edits due date): both edits survive cleanly. **Same field** (both edit title): last server-accepted commit wins, **and** losing value is preserved in task activity/conflict note (or subtle "Changed on another device" toast with Undo). | Client sends `base_field_versions` (or field-level patch + `base_version`) per modified field only — **never** full-row overwrite! Server merges non-overlapping fields; on same-field conflict, applies deterministic rule (server arrival order) and appends `conflict_saved` note containing the overwritten draft. | No silent whole-row clobbering. No lost user prose. |
| 5 | **Concurrent reorder** (two devices drag tasks offline) | Both tasks stay in a stable, consistent order across all devices with zero duplicate positions or stuck drag states. | Use **fractional indexing** (string sort keys, e.g., LexoRank / `fractional-indexing`) plus tie-breaker `(sort_key ASC, id ASC)`. Server accepts exact key if unused or generates a deterministic midpoint key between neighbors if colliding; broadcasts updated keys on pull. Periodic rebalance runs only if key length exceeds e.g. 32 chars. | Total deterministic order across every client without locking the list. |
| 6 | **Delete versus edit** (Device A deletes task, Device B edits title offline) | Default rule: **Delete wins, edit is recoverable.** Task disappears from active list; if Device B's edit arrived after delete, Device B sees a toast/banner: "Task was deleted on another device. Restore with your edit or discard." | Server uses **soft-delete tombstones** (`deleted_at IS NOT NULL`), never immediate hard `DELETE`. Edit against a tombstoned row returns `{ status: "conflict", code: "target_deleted", serverSnapshot, draftPatch }` so client quarantines Device B's edit and offers one-tap "Restore + apply edit". Hard purge runs only after tombstone retention (e.g., 180 days). | Tombstones prevent zombie resurrection; offline edits are never silently vanished. |
| 7 | **Completion versus reschedule** (Device A completes task, Device B changes due date offline) | **Explicit domain rule (configurable):** Reschedule does **not** silently un-complete a task without telling the user, **and** completion does not erase the new date blindly. For **non-recurring** tasks: completion wins, new date is recorded in activity/conflict banner ("Completed on Device A; you moved due date to Tue. Reopen for Tue?"). For **recurring** tasks: completing advances the instance to next occurrence; rescheduling an already-completed occurrence notifies the user instead of spawning a duplicate next task. | Op specifies intent (`complete_task` with `expected_occurrence_date`, or `reschedule_task`). Server evaluates against current row inside the transaction and returns `applied` or `conflict` with structured options (`reopen_with_date` / `keep_completed`). | No duplicate recurring tasks; both users' intent stays visible. |
| 8 | **Duplicate MCP retry** (Antigravity, Claude, or Codex times out and retries tool call) | Agent receives the **same** task/project ID and stable link, with **zero duplicate tasks** created. | Every mutating MCP tool accepts optional `idempotency_key` (required for retry-safe clients, auto-derived warning if omitted) and records it in `applied_ops` scoped to `(actor_user_id, client_key, idempotency_key)`. Repeat call returns the original result `{ taskId, url, alreadyApplied: true }`. Note: Stash duplicate check (`"Already exists"`) stays strictly separate and owner-only! | Agent retries never duplicate tasks or spam collaborators. |
| 9 | **Stale client after restore** (home server restored from older backup) | User sees a clear banner: "Server restored from an earlier backup. Refreshing synced tasks; your unsent edits are safe." No silent vanishing of local drafts. | Restored DB generates a **new `server_epoch`** UUID. Client detects `response.server_epoch !== local.server_epoch`: (1) refreshes auth if `auth_epoch` rotated, (2) clears local **synced** cursor and pulls fresh authorized snapshot, (3) **keeps `outbox` intact** and replays ops against restored state (re-creating tasks lost in rollback or warning on revoked access). Tasks that existed on server only after backup date and only locally? Keep a local "Unconfirmed since restore" recovery note if client detects a row with `server_seq > restored_max_seq` that was never in `outbox`. | Client never skips changes because its old `cursor` is numerically larger than the restored DB's `seq`. Unsent work survives rollback. |

### Note on the classic PostgreSQL change-log cursor bug
**Never** poll `WHERE seq > :last_seq` on a bare `BIGSERIAL` column without serialization. PostgreSQL assigns `nextval()` **before** commit; if Tx A gets `seq = 10` (commits late) and Tx B gets `seq = 11` (commits first), a poller reading `seq = 11` advances its cursor past `10` and **skips row 10 permanently**. `[Documentation]`

**Recommended fix for TodoWow (small group):**
Take a transaction-scoped advisory lock right before appending to `sync_log` (`pg_advisory_xact_lock` on a fixed constant key), allocate `seq` inside that lock, commit. For a small group, serializing the microsecond log append easily supports hundreds to thousands of writes/sec with zero out-of-order commits, zero replication slots, and simple exact cursor math (`WHERE seq > $cursor ORDER BY seq ASC LIMIT $limit`). `[Inference]`

---

## 9. Operational Lifecycle Requirements

| Topic | Plan & invariants |
| --- | --- |
| **Auth expiry** | On `401` during pull/push: **do not** drop `outbox` and **do not** retry in a tight loop. Pause sync worker, mark banner "Sign in required to sync (N edits saved locally)", let user continue editing offline, resume FIFO replay immediately after sign-in succeeds **as the same `user_id`**. Reject switching to a different `user_id` into the same local DB. |
| **Logout with unsent edits** | Warn with exact count of pending + quarantined ops. Actions: (1) Cancel & sync now, (2) Export JSON backup of pending ops, (3) Discard & sign out (explicit confirmation). On confirmed sign-out, delete `todowow_<userId>` IDB / SQLite DB, revoke session token server-side, broadcast logout to sibling tabs via `BroadcastChannel`. |
| **Schema upgrades** | **Web/PWA:** Open IDB with `onversionchange` handler that flushes UI, closes DB connection, and shows "Updating app database..." reload prompt; handle `onblocked` cleanly if an old tab refuses to close `[Documentation]`. **Desktop:** Forward-only SQLite migrations run inside a transaction on startup **after** creating a local pre-migration backup via `rusqlite::backup::Backup`. **API/Sync:** Expand-and-contract rule (additive fields first). Server advertises `min_client_schema` and `max_sync_protocol`; old clients receive `426 Upgrade Required` and keep `outbox` safe until updated. |
| **Quota & eviction (PWA)** | Call `navigator.storage.persist()` on install and check `navigator.storage.estimate()` `[Documentation]`. Warn if usage > 80% or persistence is denied. Catch `QuotaExceededError`: purge old resolved CacheStorage/thumbnail caches first, **never** purge `outbox`. Enforce `statuses: [200]` on all Workbox runtime caches (learned from KRi8R OS PW2 1 GB opaque-response incident). |
| **Attachment size** | Store binaries on a Docker filesystem volume (or S3-compatible bucket later behind one storage module), **never** inside PostgreSQL bytea or IndexedDB entity rows. Cap single-file upload at **25 MB** initially (safely below Cloudflare Free/Pro 100 MB cap and 30s write timeout). Cache viewed thumbnails in a bounded LRU CacheStorage/local folder; keep pending offline attachment blobs in a separate `pending_blobs` store/folder with clear size warning and retry progress. |
| **Stable links** | Use opaque UUIDv7 (or short random public code mapped to UUID) for project and task IDs generated client-side or server-side. Links like `/p/<id>` and `/t/<id>` **never** change when a task is renamed, moved between projects, split (with Undo), or promoted from private to team. Access checks still run on load so leaking a URL never leaks content. |
| **Cursor expiry & retention** | Keep `sync_log` rows for **90 days** (pruned by scheduled maintenance job) and soft-delete tombstones (`deleted_at`) for **180 days**. Track `oldest_available_seq` in `sync_meta`. If a client sends `cursor < oldest_available_seq` (or wrong `server_epoch`), server returns `410 Gone` / `{ resyncRequired: true, reason: "cursor_expired" | "epoch_changed", serverEpoch }`. Client keeps `outbox`, fetches a fresh authorized snapshot, swaps synced tables atomically, then replays `outbox`. |
| **Restoring a fresh host** | (1) Provision Docker host + Postgres volume + attachments volume + `.env` secrets. (2) Restore latest encrypted `pg_dump -Fc` with `pg_restore` and restore attachments volume. (3) Rotate `server_epoch` (new UUID) and bump `auth_epoch` (invalidates old sessions/MCP tokens). (4) Apply/verify external `revocations.jsonl` (users removed, projects revoked after backup timestamp). (5) Verify `/api/health`, login, owner-only Stash isolation, and sample pull using a non-owner account. (6) Point Nginx / Cloudflare back at the container. (7) Clients automatically detect `server_epoch` change, re-auth, resync, and replay unsent ops. |

**Backup strategy note:** For a small group, run nightly (or hourly!) `pg_dump -Fc` + attachments incremental backup encrypted with `age` / `restic` to **off-host** storage (for example Backblaze B2, Cloudflare R2, or a second machine). `pg_dump` is a logical backup and cannot do sub-hour WAL PITR `[Documentation]`. If the owner decides RPO < 1 hour matters, add PostgreSQL continuous WAL archiving (e.g., `pgBackRest` or `WAL-G`) later — keep it out of v1 unless needed. Test a real restore onto a blank container quarterly.

---

## 10. Proposed Wire Contract (Conceptual, No Code/Migrations)

All endpoints live under `/api/*` with `Cache-Control: no-store`. Every response includes `serverEpoch` (UUID) and `serverTime` (ISO-8601 UTC).

### Endpoints

| Method & Path | Purpose | Key details |
| --- | --- | --- |
| `GET /api/sync/snapshot` | Initial load or resync after `410` / `epoch_changed` | Returns authorized active projects, tasks, sections, labels, comments (paginated by `pageToken` if large), plus owner-only `stashInbox` **only** if authenticated user is the owner. Returns consistent `snapshotSeq` taken at snapshot start. |
| `GET /api/sync/pull?cursor=<seq>&limit=200` | Incremental delta pull | Returns `{ serverEpoch, cursor, nextCursor, hasMore, changes: [...] }`. Each change: `{ seq, entityType, entityId, projectId, op: "upsert" \| "delete" \| "project_revoked" \| "project_granted", patch?, version, updatedAt }`. Returns `410` with `{ resyncRequired: true, reason }` if cursor expired or epoch differs. |
| `POST /api/sync/ops` | Batched idempotent mutation push | Accepts `{ clientId, schemaVersion, ops: [ ... ] }` (max e.g. 50 ops/request). Processes each op in order **inside its own transaction** (or savepoint) so one bad op does **not** block unrelated ops! Returns per-op array: `{ opId, status: "applied" \| "duplicate" \| "conflict" \| "rejected", code?, retryable, serverSeq?, entity?, conflict? }`. |
| `GET /api/sync/events` | Optional SSE wake-up stream | Emits `event: hint` with `{ scope: "project:<id>" \| "owner:stash", latestSeq }` and `: ping` every 25s. No entity content in stream. `X-Accel-Buffering: no`. |
| `POST /api/attachments` / `GET /api/attachments/:id` | File upload/download | Auth-checked per project membership on every request. 25 MB cap (or chunked upload session). Returns `Cache-Control: private, max-age=86400` or `no-store` (never public CDN cache!). |
| `POST /api/mcp` | MCP transport for Antigravity / Claude / Codex | Same domain service and permission layer as `/api/sync/ops`. Mutating tools accept `idempotencyKey`. Returns stable URLs (`/p/<id>`, `/t/<id>`). Private Stash tools require owner-scoped token and fail closed (`403`/`404`) for collaborators. |

### Operation envelope (`ops[i]`)
- `opId` (UUIDv7, client-generated, unique per operation)
- `entityType` (`"task" | "project" | "section" | "label" | "comment" | "stash_item"`)
- `entityId` (UUIDv7, client-generated on create)
- `type` (explicit domain verb: `"task.create"`, `"task.patch"`, `"task.complete"`, `"task.reopen"`, `"task.reschedule"`, `"task.reorder"`, `"task.move"`, `"task.split"`, `"task.undo_split"`, `"task.delete"`, `"project.move_to_team"`, etc.)
- `baseVersions` (map of touched field -> last known server field version or row `version`, omitting untouched fields)
- `payload` (validated server-side; only changed fields)
- `dependsOnOpId` (optional: blocks only **dependent** child ops when parent fails, instead of head-of-line blocking the whole device!)
- `clientCreatedAt` (advisory timestamp only; never trusted for auth or ordering)

### Reversible task split contract
`task.split` creates child tasks with deterministic client-generated IDs, marks the parent (soft-archived or replaced with `split_group_id`), and returns a `splitGroupId`. `task.undo_split` (carrying `splitGroupId`) restores the original task and soft-deletes the unmodified split children in one transaction. If a collaborator edited one of the split children before Undo, `task.undo_split` returns `conflict` listing the edited child so the user decides whether to keep it or archive it.

---

## 11. Test Matrix

| Category | Test cases (must pass before shipping) |
| --- | --- |
| **Core sync logic (Vitest + PG integration)** | Concurrent Tx A (slow) / Tx B (fast) commit order guarantees no skipped `seq` cursor; idempotent replay returns `duplicate` with original ACK; per-field merge preserves non-overlapping edits; same-field conflict saves draft note; fractional-index concurrent reorder yields deterministic order; delete vs edit preserves recoverable draft; completion vs reschedule (non-recurring & recurring); `task.split` + `task.undo_split` (clean & with collaborator edit); MCP duplicate retry with `idempotencyKey`. |
| **Permissions & privacy** | Removed member reconnecting with pending create/edit/delete gets `forbidden` + `project_revoked` and mutates zero rows; private project moved to team never exposes `stash_inbox` or duplicate-check status to collaborators; non-owner calling private MCP Stash tool gets denied; IDOR attempt using valid foreign `op_id` or `task_id` leaks nothing; SSE stream emits zero hints to non-members and zero task titles. |
| **Client durability (Playwright + fake timers + offline)** | Create offline -> hard reload -> still visible with Pending badge -> reconnect -> drains once; kill server mid-response (lost ACK) -> retry creates no duplicate; 2 tabs open during IDB schema bump (`onversionchange` + `onblocked`); SW update toast + `hardReset()` wipes CacheStorage **without** losing `outbox`; `401` pauses queue without clearing edits -> re-auth resumes; logout with unsent edits warns & offers JSON export; `410` cursor expired triggers snapshot resync while keeping `outbox`. |
| **Real device (Galaxy S23 FE, Chrome)** | Install PWA; Airplane Mode create/edit/split/undo/reorder -> force-close app -> reopen offline -> verify intact -> disable Airplane Mode -> verify drain; check `navigator.storage.persisted()` grant status; test Samsung battery optimization / Doze behavior; test Cloudflare + Nginx SSE reconnect after idle/backgrounding. |
| **Windows 11 Home Rust desktop** | Kill process mid-transaction (`synchronous=FULL` + WAL check); simulate power-cut/corrupted WAL check; Defender scan latency/retry (`busy_timeout`); live backup with `rusqlite::backup::Backup`; sign-out with unsent edits; offline edit synced after 48h server outage. |
| **Backup & restore drill** | Restore older `pg_dump -Fc` to a fresh Docker container -> verify `server_epoch` & `auth_epoch` rotated -> apply `revocations.jsonl` -> verify revoked member cannot sign in or replay -> verify stale client detects epoch mismatch, preserves unsent `outbox`, resyncs, and replays authorized edits cleanly. |

---

## 12. Small Docker Topology (Home Server)

```mermaid
flowchart LR
  C["Clients (Web, S23 FE PWA, Windows Rust)"] --> CF["Cloudflare DNS / Proxy (HTTPS, 100 MB cap, 125s read / ~100s WS idle)"]
  CF --> NX["Existing Nginx Reverse Proxy (TLS, no buffering on SSE, cache headers)"]
  NX --> API["todowow-api (Node/TS REST + /api/sync/* + /api/mcp + static web or separate web container)"]
  API --> PG["todowow-postgres (PostgreSQL 17, sync_log + applied_ops + app tables)"]
  API --> VOL["attachments volume (local disk, capped 25 MB/file)"]
  PG --> BK["backup job (nightly/hourly pg_dump -Fc + attachments + revocations.jsonl, age/restic)"]
  VOL --> BK
  BK --> OFF["Off-host encrypted backup target (R2 / B2 / second drive)"]
```

**Notes:**
- Only **two core stateful volumes**: `pg_data` and `attachments_data`. (No MongoDB volume, no Electric shape-log cache volume, no `zero-cache` SQLite replica volume.)
- Bind `todowow-api` to `127.0.0.1:<port>` so only the existing host Nginx can reach it; never expose PostgreSQL port `5432` outside the Docker network.
- Separate `revocations.jsonl` export sits alongside encrypted backups off-host so a restore from an older dump never silently re-enables removed users.
- Optional `web` static container (or served directly by Nginx from built `dist/` with explicit `Cache-Control` rules from §7).

---

## 13. Key Risks and Mitigations

| Risk | Severity | Mitigation |
| --- | --- | --- |
| **Out-of-order commit skips change-log row** | High | Advisory lock around `sync_log` append (verified simple for small group) + periodic integrity check. |
| **Old backup silently reverses member revocation** | High | Mandatory `auth_epoch` rotation + external `revocations.jsonl` applied before opening proxy + new `server_epoch`. |
| **PWA `hardReset()` or browser eviction wipes unsent edits** | High | Separate `outbox` store never touched by `hardReset()`; request `navigator.storage.persist()`; warn on unsent count and denial; export JSON escape hatch. |
| **One failing op blocks all offline edits (head-of-line)** | Medium | Process ops individually (per-op savepoint/tx); only pause ops declaring `dependsOnOpId` on the failed parent; move permanent 4xx rejections to `quarantine`. |
| **Private Stash leak via shared project move or WS/SSE** | High | Separate owner-only tables (`stash_items`, `stash_dup_links`); zero Stash data in team sync payloads or stream hints; strict owner checks in API and MCP. |
| **Cloudflare/Nginx buffering or timeout breaks SSE** | Medium | 25s heartbeat comment; `proxy_buffering off` + `X-Accel-Buffering: no`; always treat SSE as advisory wake-up over cursor pull. |
| **Windows antivirus locks SQLite WAL** | Low-medium | `busy_timeout=5000`, retry transient `SQLITE_BUSY`, store under `%LOCALAPPDATA%\TodoWow\`, document Defender exclusion if issues appear. |
| **Single home server hardware failure** | Medium | Nightly/hourly encrypted off-host backups + quarterly restore test + client local replicas retain unsent work. |

---

## 14. Open Decisions That Could Change This Plan

1. **RPO target (data-loss window on sudden home-disk death):** Is nightly encrypted `pg_dump` acceptable, or do you want hourly dumps, or continuous WAL archiving (`pgBackRest` / `WAL-G`) for near-zero loss?
2. **Same-field offline conflict UX:** Auto-apply last server-accepted edit and save the losing draft as a note/Undo banner (recommended), or force a blocking conflict picker?
3. **Delete vs edit rule:** Delete wins with recoverable draft + one-tap Restore (recommended), or edit resurrects the task automatically?
4. **Completion vs reschedule on non-recurring tasks:** Completion wins with "Reopen for new date?" prompt (recommended), or reschedule reopens automatically?
5. **Cloudflare Access / Zero Trust:** Do you currently run Cloudflare Access in front of subdomains on this Nginx host? If yes, MCP and PWA update endpoints need an explicit bypass or service-token plan.
6. **Attachment requirements:** Are attachments needed in v1, and is a **25 MB** single-file cap enough (given Cloudflare Free/Pro's 100 MB request cap and 30s write timeout)?
7. **Live update channel:** Poll on focus/interval + **SSE** wake-up hints (recommended, simplest behind Nginx/Cloudflare), or WebSocket?
8. **Browser IndexedDB helper:** Plain `idb` wrapper (smallest, full control) or `Dexie.js` (richer queries and reactive hooks)?
9. **Backup off-host destination:** Which encrypted off-host target do you already have (e.g., Backblaze B2, Cloudflare R2, Google Drive via `rclone`, or a second machine)?
10. **Exact revocation policy on shared devices:** Should sign-out hard-block wiping unsent edits until the user exports or confirms discard (recommended)?

---

## 15. Verification Gaps and Checks Not Performed

- **No running services inspected:** Cloudflare zone settings, DNS/Tunnel mode, existing Nginx configs, Docker Compose host specs, disk space, and upload bandwidth were not inspected.
- **No external accounts or real data accessed:** Personal Todoist data, Stash inbox data, credentials, and session files were not touched.
- **No other agent reports read:** This report was produced independently without reading any peer research output.
- **Web page full-HTML verification limit:** `search_web` returned search summaries and redirect URLs rather than raw fetched HTML pages. Claims verified through **Context7** (`tanstack/query`, `powersync-ja/powersync-docs`, `deepwiki/electric-sql/electric`) are backed by verbatim doc/source excerpts; claims coming only from `search_web` summaries (specifically: Rocicorp Zero's exact current GA vs beta release tag, exact `electric-sql-client` Rust crate maturity, and Cloudflare WebSocket idle timeout vs updated 125s Proxy Read Timeout wording) should be spot-checked on the canonical vendor docs page right before committing to any third-party dependency.
- **No prototype benchmarked:** Real Samsung One UI battery/Doze behavior on the Galaxy S23 FE and Windows 11 Home Defender/SQLite timing require hands-on testing during implementation.
- **No PostgreSQL migrations or code written:** Wire contract and schema concepts only, as requested.
