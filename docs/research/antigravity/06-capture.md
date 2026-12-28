# Explore Instagram and voice capture

Research date: 2026-12-29
Scope: Planning only. Plain dictated text (Wispr Flow) and pasted URLs. No recording, transcription, microphone, voice model, or speech service. No code changes, installations, commits, or account access.

Evidence labels used in this report:
- `[Observed]`: read directly from named local source files or verified live HTTP responses on 2026-12-29.
- `[Documentation]`: stated in official documentation or public specification pages fetched or searched on 2026-12-29.
- `[Inference]`: architectural conclusion drawn from observed behavior and documentation.
- `[Open]`: unverified behavior or unresolved owner decision.

## Short recommendation

1. Treat Instagram capture and Wispr Flow dictation as two clean pipelines feeding one local-first TodoWow capture box. Every client writes captures locally first (IndexedDB on web/PWA, local SQLite on the later Rust desktop app) with a client-generated UUID and idempotency key, then syncs to the home Docker server when reachable. `[Inference]`
2. Keep the Stash integration strictly split by privacy boundary. Preload an owner-only, minimal key map (canonical source keys, canonical item keys, status, and map version timestamp) onto the TodoWow server and owner clients only. Never sync titles, descriptions, bodies, tags, reject reasons, or inventory lists to collaborators, and never run duplicate checks on collaborator requests. `[Inference]`
3. Keep URL canonicalization, `img_index` slide hints, and source-vs-item identity separate. The current Stash `keys.py` and `check.py` do not normalize tracking parameters or `/share/` Instagram URLs, and `check.py` checks saved cards/inventory/rejects rather than untriaged `sources`. TodoWow should strip known tracking params into a canonical key while preserving the raw URL, the owner note, and any `img_index` slide hint in metadata. `[Observed]` + `[Inference]`
4. Use a two-phase claim-and-acknowledge protocol for `/stash` over MCP (`claim` with TTL lease and fencing token, then per-candidate verdict commit, then `ack` only after a confirmed outcome). Merge fresh TodoWow MCP inbox items with pasted links and user instructions in one review pass. Wait for user confirmation before saving or marking processed. `[Inference]`
5. Treat Wispr Flow strictly as plain-text input pasted or inserted into a focused field. Do not try to detect speech or wrap Wispr Flow APIs. Build deterministic, previewable text parsing for dates, project aliases, and task splits, with an atomic batch undo record that preserves the exact original text and handles partial edits safely on Undo. `[Documentation]` + `[Inference]`

## What was inspected and what was not

Local source files read (source only; Stash CLI was not executed and no private library data was accessed):
- `C:\Users\clash\.claude\skills\stash\SKILL.md` (lines 1-219) `[Observed]`
- `C:\Users\clash\Desktop\Codes\Tools\stash\apps\core\src\stash\store\keys.py` (lines 1-30) `[Observed]`
- `C:\Users\clash\Desktop\Codes\Tools\stash\apps\core\src\stash\store\sources.py` (lines 1-147) `[Observed]`
- `C:\Users\clash\Desktop\Codes\Tools\stash\apps\core\src\stash\services\check.py` (lines 1-240) `[Observed]`
- `C:\Users\clash\Desktop\Codes\Web apps\todowow\docs\DECISIONS.md` (lines 1-28) `[Observed]`
- `C:\Users\clash\Desktop\Codes\Web apps\todowow\docs\TRACKER.md` (lines 1-23) `[Observed]`

Files intentionally not inspected: `STASH-AGENT.md`, prior research reports, `stash/services/inventory.py`, `stash/services/health.py`, `stash/store/models.py`, any Stash database, logs, credentials, or library folders.

## Local Stash source findings

### Identity keys and Instagram URL parsing (`keys.py`)

- `_IG` regex (`keys.py:9-12`) matches `http`/`https`, optional `www.` or `m.`, optional single path segment (`[\w.]+/`), then `(reels?|p|tv)/([\w-]+)`, optional trailing slash, and optional `?` or `#` suffix. `[Observed]`
- `parse_ig_url(url)` (`keys.py:15-20`) returns `("p", shortcode)` for `/p/` posts and `("reel", shortcode)` for `/reel/`, `/reels/`, and `/tv/`. Non-matching URLs raise `Invalid`. `[Observed]`
- `ig_key(url)` (`keys.py:23-24`) formats the source key as `ig:<shortcode>`. Notice that `/p/ABC` and `/reel/ABC` produce the same `ig:ABC` key. `[Observed]`
- `source_dir(home, key)` (`keys.py:27-30`) replaces `:` and `/` with `-` under `library/sources/`. `[Observed]`
- Gaps directly visible in `keys.py:9-12`:
  - `/share/reel/<token>` and `/share/p/<token>` do not match as intended; in fact, `_IG` matches `share/` as the optional username group `([\w.]+/)` if followed by `reel/<id>` or `p/<id>`! That creates a real bug risk if `/share/reel/<opaque-token>` is tokenized as `ig:<opaque-token>` instead of resolving the redirect to the true shortcode first. `[Observed]` + `[Inference]`
  - `parse_ig_url` discards query parameters completely, so `img_index=N` is lost if callers keep only `ig_key(url)`. `[Observed]`
  - Tracking query params (`igsh`, `igshid`, `igsi`, `utm_*`, `fbclid`) are ignored by `_IG`, which helps identity matching for Instagram posts, but `ig_key` handles only Instagram URLs. `[Observed]`

### Source documents and triage stages (`sources.py`)

- `read_source` (`sources.py:18-70`) and `write_source` (`sources.py:73-96`) store each extracted source in `library/sources/<id>/source.md` with YAML frontmatter and caption text. `write_source` uses `write_lock`, `write_atomic`, and `reindex_path`. `[Observed]`
- `mark_triaged` (`sources.py:99-107`) updates an existing source document to `stage = "triaged"`. It silently skips missing keys (`except NotFound: continue`). `[Observed]`
- `list_untriaged` (`sources.py:110-135`) scans every folder under `library/sources/` with a `source.md` where `stage != "triaged"`, sorted newest `fetched_at` first. It reads `key` from frontmatter when folder names contain dashes (such as `github-o-r`). `[Observed]`
- `append_failed` (`sources.py:138-146`) appends failure entries to `logs/failed.jsonl`. `[Observed]`
- Consequence for TodoWow: `mark_triaged` is binary (`triaged` vs not `triaged`) and does not track per-candidate partial verdicts, claim leases, or TodoWow inbox acknowledgments. TodoWow must hold its own capture workflow state (`queued`, `claimed`, `awaiting_review`, `partial`, `processed`, `pending_external`, `failed`). `[Observed]` + `[Inference]`

### Duplicate checking (`check.py`)

- `CheckResult.status` (`check.py:64-67`) returns one of five values: `"new"`, `"duplicate_library"`, `"duplicate_inventory"`, `"previously_rejected"`, or `"overlap"`. `[Observed]`
- Check order in `_check` (`check.py:160-240`):
  1. If `item.url` is given without `item.key`, call `stash.services.inventory.key_for_url(item.url)` (`check.py:161-170`, catching and ignoring all exceptions). `[Observed]` (Implementation of `key_for_url` was not read and is `[Open]`.)
  2. Run `_candidates(db, item)` (`check.py:174`, defined at `107-146`): scans all `cards` and `inventory` rows in the same `_group(kind)` (`model` and `practice` isolated; all other kinds grouped as `"thing"` at `check.py:81-84`), computes `name_score` (`token_set_ratio`, scaled by `sqrt(ratio)` when word-count ratio is below 0.5 at `check.py:91-104`), adds `TAG_BONUS = 10` per shared tag (`check.py:20, 127`), keeps scores `>= 75` or any shared tag (`check.py:18, 120`), returns top `10` (`check.py:19, 146`). Notice the N+1 tag query loop per card (`check.py:117`). `[Observed]`
  3. Exact hit on `cards.key` (`check.py:176-177`). `[Observed]`
  4. Exact hit on normalized `cards.url` via linear scan (`check.py:178-186`). `[Observed]`
  5. Exact hit on `inventory.key` (`check.py:205-217`). `[Observed]`
  6. Exact hit on `rejects.key` (`check.py:218-230`). `[Observed]`
  7. `"overlap"` if `candidates` is non-empty, otherwise `"new"` (`check.py:231-238`). `[Observed]`
- `_norm_url` (`check.py:87-88`) performs only `url.strip().rstrip("/").lower()`. It does NOT strip `igsh`, `utm_*`, `fbclid`, `img_index`, URL fragments, `www.`, or `http://` vs `https://` scheme differences, and it does NOT sort query parameters. Exact URL duplicate hits fail when tracking params differ unless `key_for_url` already resolved a canonical key. `[Observed]`
- `check.py` checks `cards`, `inventory`, and `rejects`. It does NOT check `sources` (`ig:<shortcode>`). Checking whether an Instagram reel was already extracted or triaged requires `source_key` in the preloaded owner map (or querying `sources`). `[Observed]` + `[Inference]`

### `/stash` agent workflow (`SKILL.md`)

- Step 1 (`SKILL.md:19-28`): runs `stash doctor`, `stash pending list`, and `stash pending untriaged`. Asks in one line whether to include untriaged sources when the user also pasted new links. `[Observed]`
- Step 3 (`SKILL.md:37-54`): extracts all pasted links in one batch; notes `img_index=N` for bookmarked carousel slides (`SKILL.md:41`). Handles `blocked` media as a pending item (`SKILL.md:53`). `[Observed]`
- Step 4 (`SKILL.md:56-75`): unrolls reels and carousels into individual tool/item candidates; the post itself is never the saved card (`SKILL.md:57`). A direct link (GitHub, HF, web page) is one candidate (`SKILL.md:58`). Shorteners and link-in-bio hubs are expanded, never saved (`SKILL.md:64`). Bookmarked slide rule (`SKILL.md:68-71`): cover/intro/outro/CTA slides unroll everything; a single tool slide N unrolls all, marks row N, and asks "Just that, or all `<count>`?". Comment-for-link or DM keyword posts become pending items (`SKILL.md:74`). `[Observed]`
- Step 5 (`SKILL.md:77-105`): runs `stash check --live` (on Windows PowerShell, writes JSON to a file rather than piping to `-` because piping can mangle quotes, `SKILL.md:84`). `[Observed]`
- Step 6 (`SKILL.md:107-138`): prints one review table per source post, numbered continuously across posts, and ends the turn waiting for text input (`SKILL.md:136`). Never saves before the user answers unless explicitly authorized (`SKILL.md:136`). `[Observed]`
- Step 7 (`SKILL.md:140-160`): saving an existing key merges the new `--source` into the existing card (`SKILL.md:146`); rejecting a key with `--source` moves the post to `triaged` (`SKILL.md:147`), and rejecting an already-saved key deletes that card (`SKILL.md:147`)! Pending items use `stash pending add --kind cta|blocked` (`SKILL.md:155-158`). `[Observed]`
- Caution from `SKILL.md:147`: TodoWow must never trigger `stash reject` for a key that already has a saved card just because the user said "skip" or "already exists". A duplicate or skip keeps the existing card intact. `[Observed]` + `[Inference]`

## Public primary-source findings

### Wispr Flow (plain-text input boundary)

- Platforms: Windows, macOS, Linux, iOS, and Android listed on official pages (`https://wisprflow.ai/downloads`, `https://wisprflow.ai/android`, verified HTTP 200 on 2026-12-29). `[Documentation]`
- Android behavior: requires Android OS 13 or newer and renders a floating bubble on top of text inputs alongside the existing keyboard rather than replacing the keyboard (`https://wisprflow.ai/android`, verified 2026-12-29). This fits Galaxy S23 FE testing directly, because TodoWow just needs standard focusable text inputs with normal selection and paste events. `[Documentation]`
- Offline behavior: official Android FAQ states: "Does Flow work offline? No. Flow requires an internet connection to transcribe your speech using our fastest models." (`https://wisprflow.ai/android`, verified 2026-12-29). Implication: when the phone is completely offline, Wispr Flow cannot dictate into TodoWow; TodoWow still needs normal keyboard typing offline, and queued text edits must persist locally regardless of Wispr Flow availability. `[Documentation]` + `[Inference]`
- Pricing: Free plan is `$0`; Pro is `$15 per person/month` or `$12 per person/month, billed annually` (`https://wisprflow.ai/pricing`, verified 2026-12-29). Free-tier weekly word limits apply (`https://docs.wisprflow.ai/`, returned 200; specific numeric limits were seen only in search snippets, not fetched directly, so treat exact weekly caps as `[Open]`). `[Documentation]` + `[Open]`
- Plain-text contract: Wispr Flow removes filler words and adds punctuation before inserting text into the active input field (`https://wisprflow.ai/android`). It delivers prose, not task syntax, so dictated text routinely includes false dates ("May release"), spoken corrections ("tomorrow, actually Friday"), run-on multi-task clauses, and fuzzy project names ("home stuff" instead of `#home-ops`). `[Documentation]` + `[Inference]`

### Web Share Target and offline capture (Android Chrome PWA)

- Manifest `share_target` (`https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target`, HTTP 200, verified 2026-12-29): registers an installed PWA in the OS share sheet. `method` accepts `GET` or `POST`; MDN specifies using `POST` when sharing binary data or when the share creates a data point such as a bookmark. MDN marks the feature as "Limited availability" (not Baseline), though Android Chrome supports it for installed PWAs (`https://developer.chrome.com/docs/capabilities/web-apis/web-share-target`, HTTP 200, verified 2026-12-29). `[Documentation]`
- Offline share handling: Chrome documentation specifies precaching the share target route in the service worker (for example with Workbox) so shares work offline, and intercepting `POST` shares inside the service worker `fetch` handler (`https://developer.chrome.com/docs/capabilities/web-apis/web-share-target`, verified 2026-12-29). Because `POST` cannot be replayed on browser reload, the service worker should write the raw share payload to IndexedDB, trigger a non-blocking outbox sync, and reply with a `303` redirect to a precached `/capture?draft=<id>` screen so the user can add a note or immediately close. `[Documentation]` + `[Inference]`
- Background Synchronization API (`https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API`, HTTP 200, verified 2026-12-29): MDN marks it "Limited availability" (not Baseline). Treat it as a best-effort booster on Chrome Android, never the only sync trigger. Always flush the IndexedDB outbox on app open, `visibilitychange`, `online`, and manual retry. `[Documentation]` + `[Inference]`
- URL sharing quirk on Android apps: apps frequently put both the URL and promotional text inside `params.text` while leaving `params.url` empty. TodoWow must extract URLs from `title`, `text`, and `url` fields combined, preserving the surrounding text as the draft note. `[Inference]`

### URL normalization and Instagram share links

- Standards: RFC 3986 (`https://www.rfc-editor.org/rfc/rfc3986`, HTTP 200) and WHATWG URL Standard (`https://url.spec.whatwg.org/`, HTTP 200); query parsing via `URLSearchParams` (`https://developer.mozilla.org/en-US/docs/Web/API/URLSearchParams`, HTTP 200). Known tracking parameter lists are maintained publicly in ClearURLs rules (`https://github.com/ClearURLs/Rules`, HTTP 200). `[Documentation]`
- Instagram `/share/` URLs: `yt-dlp` tracks `instagram.py` (`https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/instagram.py`, HTTP 200 on blob page; raw source timed out from this environment so the exact current line number is `[Open]`). Search results from `yt-dlp` confirm `/share/reel/...` and `/share/p/...` mobile share links exist and require explicit handling separate from `/username/reel/...`. `[Open]` + `[Inference]`
- Tracking vs meaningful parameters: `igsh` (formerly `igshid`, sometimes `igsi`), `utm_*`, `fbclid`, `si`, and `ref` are tracking tokens safe to strip from canonical keys. `img_index` identifies a bookmarked carousel slide and must be stripped from the canonical key (`ig:<shortcode>`) while saved in `metadata.slide_hint`. `[Inference]` (Consistent with `SKILL.md:41, 68-71` `[Observed]`.)

### Natural-language date parsing and Todoist comparison

- Todoist Smart Date Recognition (`https://www.todoist.com/help`, HTTP 200; specific deep article slugs redirected to `/help` in this environment and are not cited individually): highlights detected dates inline, lets users click or tap to turn a false-positive date back into plain text, and allows toggling auto-detection off. `[Documentation]` (Deep article text via search snippet only; exact current UI wording on Todoist should be checked during the owner read-only walkthrough `[Open]`.)
- `chrono-node` (`https://github.com/wanasit/chrono`, HTTP 200; `https://registry.npmjs.org/chrono-node/latest` returned `chrono-node@2.10.3`, license `MIT`, verified 2026-12-29): open-source JavaScript date parser with strict mode and offset-indexed `ParsedResult` spans. Using span-based detection lets the UI highlight each matched phrase as a removable chip (undoing a false date with one tap) while leaving the raw text untouched. `[Observed]` + `[Inference]`
- Risk with voice text: spoken dictation produces false positives (`"May"`, `"March"`, `"3a"`, `"monthly"`, `"next"`) and mid-sentence self-corrections (`"tomorrow at 3, actually Friday at 5"`). Auto-applying the parser silently breaks trust. Showing parsed tokens as live preview chips with explicit per-chip dismiss and batch Undo avoids silent corruption. `[Inference]`

### MCP specification (multi-agent safety and authorization)

- MCP specification `2026-07-28` Tools (`https://modelcontextprotocol.io/specification/2026-07-28/server/tools`, HTTP 200, verified 2026-12-29): specifies `readOnlyHint` and `idempotentHint` annotations to help clients decide whether a retry is safe, and states explicitly that "For trust & safety and security, clients MUST consider tool annotations to be untrusted". `[Documentation]`
- MCP specification `2026-07-28` Authorization (`https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization`, HTTP 200, verified 2026-12-29): references OAuth 2.1 (`draft-ietf-oauth-v2-1-13`), RFC 6750 Bearer Token Usage, RFC 8414, and RFC 7591. `[Documentation]`
- Consequence: TodoWow cannot rely on tool annotations or agent honesty for permissions or safety. Every MCP tool must enforce owner-only vs collaborator scope on the server, verify ownership on every inbox ID and claim token, and make mutations idempotent via caller-provided `idempotency_key`. `[Documentation]` + `[Inference]`

## End-to-end flow and sequence diagram

### Normal flow (phone, TodoWow server, owner PC with Stash, and `/stash` agent)

```text
User (S23 FE / Web)    Local Client (IDB)     TodoWow Server (Docker)   Owner PC (Stash CLI)      Agent (/stash via MCP)
        |                      |                        |                       |                         |
        | 1. Share IG link     |                        |                       |                         |
        |    + note (offline)  |                        |                       |                         |
        |--------------------->| 2. Parse URL, keep     |                       |                         |
        |                      |    raw_url + note +    |                       |                         |
        |                      |    slide_hint          |                       |                         |
        |                      | 3. Check local owner   |                       |                         |
        |                      |    key map (provisional|                       |                         |
        |                      |    with map_as_of)     |                       |                         |
        |                      | 4. Save outbox item    |                       |                         |
        |<-- "Saved locally" --|    status=local_queued |                       |                         |
        |    (badge: offline,  |                        |                       |                         |
        |    check pending or  |                        |                       |                         |
        |    provisional hit)  |                        |                       |                         |
        |                      | 5. Network returns     |                       |                         |
        |                      |--- PUT /private/inbox->| 6. Validate owner     |                         |
        |                      |    (idempotency_key)   |    session + scope;   |                         |
        |                      |                        |    check server owner |                         |
        |                      |<-- 200 persisted ------|    key map            |                         |
        |                      |    (check_state=       |                       |                         |
        |                      |    provisional|stale)  |                       |                         |
        |                      |                        |                       |                         |
        |                      |                        |                       |<-- 7. Owner runs /stash |
        |                      |                        |                       |    (+ pasted links      |
        |                      |                        |                       |    + instructions)      |
        |                      |                        |<-- 8. stash_inbox_list (fresh + unclaimed) -----|
        |                      |                        |--- 9. Items + raw URLs + notes + slide_hints ---->|
        |                      |                        |                       | 10. Merge pasted + MCP  |
        |                      |                        |                       |     dedupe by source_key|
        |                      |                        |<-- 11. stash_inbox_claim(ids, ttl=15m) ---------|
        |                      |                        |--- 12. claim_token + fencing_version ------------>|
        |                      |                        |                       |                         |
        |                      |                        |                       | 13. stash extract +     |
        |                      |                        |                       |<--- analyze + check ----|
        |                      |                        |                       |---- live verdicts ----->|
        |                      |                        |                       |     (1 source -> N      |
        |                      |                        |                       |     tool candidates)    |
        |                      |                        |                       |                         |
        |                      |                        |                       | 14. Print review table  |
        |                      |                        |                       |     WAIT for owner text |
        |                      |                        |                       |     (do NOT ack yet)    |
        |                      |                        |                       |                         |
        |                      |                        |                       | 15. Owner replies:      |
        |                      |                        |                       |     "save 1, skip 2,    |
        |                      |                        |                       |      task for 2"        |
        |                      |                        |                       | 16. stash save / reject |
        |                      |                        |                       |<--- / pending add ------|
        |                      |                        |                       |---- confirmed IDs ----->|
        |                      |                        |<-- 17. stash_inbox_ack(claim_token, fencing_ver,  |
        |                      |                        |        per_candidate_outcomes, idempotency_key) --|
        |                      |                        | 18. Only if all       |                         |
        |                      |                        |     candidates settled|                         |
        |                      |                        |     -> processed;     |                         |
        |                      |                        |     else -> partial   |                         |
        |                      |                        | 19. Push updated      |                         |
        |                      |                        |<--- minimal key map --|                         |
        |                      |                        |     snapshot (owner)  |                         |
        |<-- Task created ---- |<-- sync (owner only) --| 20. Optional separate |                         |
        |    (note preserved)  |                        |     TodoWow task      |                         |
```

### What changes when the owner PC (Stash) is asleep while the phone has connectivity

| Step | PC awake | PC asleep, phone online, home Docker server online | Home Docker server also down |
| --- | --- | --- | --- |
| Share capture | Saved locally, synced to TodoWow server | Same: saved locally, synced to TodoWow server | Saved in phone IndexedDB outbox only |
| Duplicate check | Provisional key map on server, live check when `/stash` runs | Provisional key map only (`map_as_of` timestamp shown; if older than threshold, labeled `stale`) | Local cached owner key map only (`offline + stale`) |
| Redirect resolution (`/share/reel/`, `bit.ly`) | Resolved by `/stash` on PC (or optional server fetcher if enabled) | Deferred (`needs_resolution=true`); do not fail the capture | Deferred in outbox |
| Media extraction / video analysis | Runs locally via Stash CLI on PC | Cannot run; inbox item waits as `queued` | Waits in phone outbox until server returns, then waits as `queued` |
| Marking processed | Happens only after confirmed Stash verdict and TodoWow ack | Never happens while PC is asleep; phone never talks to the PC | Never happens |
| Key map freshness | Refreshed after each `/stash` run (and optionally on PC wake) | Frozen at last push; warning badge tells owner "Duplicate map last updated X ago" | Frozen at last phone sync |

Important architectural consequence: Stash stays on the owner PC without forcing Wake-on-LAN or exposing the PC to the public internet. The home Docker server holds only the private inbox and the minimal owner key map pushed outward by the PC after `/stash` runs or on scheduled logon sync.

## Minimal data contract

All schemas below are logical contracts (TypeScript/JSON style) separating private Stash inbox state from normal tasks.

### 1. Canonical URL and source extraction output

```json
{
  "raw_url": "https://www.instagram.com/p/SYNTH001/?img_index=3&igsh=SYNTH_TRACK_1",
  "canonical_url": "https://www.instagram.com/p/SYNTH001/",
  "source_kind": "ig_post",
  "source_key": "ig:SYNTH001",
  "slide_hint": 3,
  "stripped_params": ["igsh", "img_index"],
  "needs_redirect_resolution": false,
  "url_parse_state": "canonical"
}
```

Rules:
- `source_key` identifies the wrapper post (`ig:<shortcode>`). It is NEVER used as a tool/card key when the source is a reel or carousel.
- For `/share/reel/<token>`, `/share/p/<token>`, `bit.ly`, `t.co`, `linktr.ee`, or `beacons.ai`, set `url_parse_state = "unresolved_wrapper"`, `needs_redirect_resolution = true`, and `source_key = null` (or a temporary hash `pending_url:<sha256>`) until resolved. Do NOT pass `/share/reel/...` into Stash `ig_key()` directly.
- Non-Instagram direct links (`github.com/org/repo`, `example.com/tool`) set `source_kind = "direct_url"` and keep meaningful query params (for example `?tab=` if non-tracking, or documented allowlists) while stripping `utm_*`, `fbclid`, `gclid`, `igsh`, `igshid`, `igsi`, `si`, and `ref`.
- Do NOT auto-fetch URLs on the TodoWow server to generate link previews or resolve redirects for private or arbitrary URLs unless SSRF protections block loopback/RFC1918/link-local addresses. Best default: resolve wrappers only during `/stash` on the owner PC.

### 2. Private Stash inbox item (owner-only table, never synced to collaborators)

```json
{
  "id": "cap_01JSYNTH0001",
  "owner_user_id": "usr_owner",
  "client_id": "s23fe_pwa_01",
  "idempotency_key": "idem_client_01JSYNTH0001",
  "created_at_client": "2026-12-29T10:15:00+05:30",
  "received_at_server": "2026-12-29T10:42:10+05:30",
  "raw_input_text": "Check slide 3 for the CSS grid tool https://www.instagram.com/p/SYNTH001/?img_index=3&igsh=SYNTH_TRACK_1",
  "owner_note": "Check slide 3 for the CSS grid tool",
  "url_info": { "...": "schema #1" },
  "provisional_check": {
    "status": "new",
    "source_seen_before": false,
    "matched_key": null,
    "map_version": 42,
    "map_as_of": "2026-12-28T22:00:00+05:30",
    "is_stale": false
  },
  "state": "queued",
  "claim": null,
  "candidates": [],
  "linked_task_ids": ["tsk_01JSYNTH0099"],
  "version": 3,
  "processed_at": null
}
```

Allowed `state` transitions:
- `queued` -> `claimed` (agent acquires TTL lease)
- `claimed` -> `awaiting_review` (review table shown to owner; lease extended or cleared to idle-review state)
- `claimed` or `awaiting_review` -> `queued` (lease expired, user canceled, or agent crashed before any committed verdict)
- `awaiting_review` -> `partial` (some candidates have confirmed outcomes, others failed or remain undecided)
- `awaiting_review` or `partial` -> `pending_external` (comment-for-link, DM keyword, or blocked media awaiting manual input)
- `pending_external` -> `queued` (user supplied the DM link or media file)
- `awaiting_review` or `partial` -> `processed` (every candidate has a confirmed terminal outcome, OR user explicitly dismissed the source)

Note: `linked_task_ids` stores links to private owner tasks only. If the owner explicitly copies a task into a shared project, that shared task contains only the user-chosen title, note, and public URL, with NO foreign key pointing back to `private_inbox_items` and NO Stash metadata.

### 3. Minimal owner-only key map snapshot

```json
{
  "map_version": 42,
  "generated_at": "2026-12-28T22:00:00+05:30",
  "entries": [
    { "key_type": "source", "key": "ig:SYNTH001", "status": "triaged", "updated_at": "2026-12-27" },
    { "key_type": "source", "key": "ig:SYNTH002", "status": "pending_cta", "updated_at": "2026-12-28" },
    { "key_type": "item", "key": "github:acme-synth/gridlab", "status": "saved", "updated_at": "2026-12-20" },
    { "key_type": "item", "key": "web:synth-kit.example", "status": "rejected", "updated_at": "2026-12-15" },
    { "key_type": "item", "key": "npm:synth-cli", "status": "inventory", "updated_at": "2026-12-01" }
  ]
}
```

Privacy minimization:
- Zero card bodies, titles, notes, URLs beyond canonical keys, tags, buckets, or reject reasons are included in the preloaded map.
- Optional hardening: store `HMAC-SHA256(owner_map_secret, normalized_key)` instead of plaintext keys on the TodoWow server if the owner wants defense-in-depth against database-dump inspection. Tradeoff: plaintext canonical keys allow debugging and human-readable sync diffs; HMAC hashes hide even the domain names from a database snapshot, while the owner PC and owner browser holding the secret can still check exact hits (fuzzy overlap still happens only on the PC during `/stash`).
- For a collaborator, this table and its API endpoint do not exist at the authorization layer (return `404` or omit the tool entirely from `tools/list`).

### 4. Processing claim and per-candidate outcome receipt

```json
{
  "claim": {
    "claim_token": "clm_01JSYNTH_A1",
    "agent_name": "claude-code",
    "fencing_version": 4,
    "claimed_at": "2026-12-29T11:00:00+05:30",
    "expires_at": "2026-12-29T11:15:00+05:30"
  },
  "ack_request": {
    "inbox_id": "cap_01JSYNTH0001",
    "claim_token": "clm_01JSYNTH_A1",
    "fencing_version": 4,
    "idempotency_key": "ack_01JSYNTH_001",
    "outcomes": [
      { "candidate_key": "web:css-grid-lab.example", "action": "saved", "stash_confirmed": true },
      { "candidate_key": "github:acme-synth/gridlab", "action": "merged_existing", "stash_confirmed": true },
      { "candidate_key": "web:paid-ui.example", "action": "failed_probe", "stash_confirmed": false, "retryable": true }
    ]
  }
}
```

Server rejects any `ack_request` where `claim_token` does not match or `fencing_version` is stale (HTTP `409 Conflict`). If the same `idempotency_key` arrives again, the server returns the stored prior receipt with no double write.

### 5. Dictation parse preview and reversible split batch

```json
{
  "batch_id": "split_01JSYNTH_77",
  "owner_user_id": "usr_owner",
  "created_at": "2026-12-29T11:20:00+05:30",
  "original_raw_text": "Buy cat food tomorrow and ask Ravi about Nginx proxy in home stuff, also fix monthly report bug",
  "source_task_id": "tsk_original_01",
  "source_task_snapshot": { "title": "...", "note": "...", "deleted_or_replaced": true },
  "created_tasks": [
    { "task_id": "tsk_child_1", "created_version": 1, "snapshot": { "title": "Buy cat food", "due": "2026-12-30", "project_id": "inbox" } },
    { "task_id": "tsk_child_2", "created_version": 1, "snapshot": { "title": "Ask Ravi about Nginx proxy", "project_id": "proj_home_ops", "alias_matched": "home stuff" } },
    { "task_id": "tsk_child_3", "created_version": 1, "snapshot": { "title": "Fix monthly report bug", "due": null, "suppressed_date_tokens": ["monthly"] } }
  ],
  "undo_state": "available",
  "expires_at": null
}
```

Undo rules:
- Splitting is one atomic local-first transaction (persisted in the same outbox sync frame so Undo works even after a page refresh or offline restart).
- When all child tasks still match `created_version`, Undo removes the created child tasks and restores `source_task_snapshot` (or puts `original_raw_text` back in the capture box if split from a new draft).
- If the user edited, completed, or shared one child task before hitting Undo, do NOT silently delete the edited child. Flag the conflict ("1 of 3 tasks was edited") and let the user choose: keep the edited task and restore the rest, or restore the original text alongside it.
- Keep `undo_state` on the server sync log (for a practical window, such as 30 days) so Undo works across refresh and across owner devices, not only in a 5-second toast.

### 6. Minimal owner-only MCP tools (server enforces scope; annotations are advisory only)

| Tool name | Scope | Hints | Behavior |
| --- | --- | --- | --- |
| `stash_inbox_list` | Owner only | `readOnlyHint: true`, `idempotentHint: true` | Returns unclaimed (`queued`, `partial`, `pending_external`) items plus expired-lease items. Supports cursor pagination. |
| `stash_inbox_claim` | Owner only | `readOnlyHint: false`, `idempotentHint: false` | Atomically leases selected IDs for 15 minutes and returns `claim_token` + `fencing_version`. |
| `stash_inbox_release` | Owner only | `readOnlyHint: false`, `idempotentHint: true` | Releases claim back to `queued` or `awaiting_review` if interrupted before verdicts. |
| `stash_inbox_ack` | Owner only | `readOnlyHint: false`, `idempotentHint: true` | Commits per-candidate outcomes with `fencing_version` + `idempotency_key`; sets `processed` only when all candidates settle. |
| `stash_keymap_push` | Owner only | `readOnlyHint: false`, `idempotentHint: true` | Replaces or delta-updates the minimal key map with monotonic `map_version`. |
| `task_create_from_capture` | Owner or granted project | `readOnlyHint: false`, `idempotentHint: true` | Creates a separate task linked to an optional owner note or URL; never writes Stash status into shared tasks. |

For any collaborator token: `stash_*` tools are omitted from `tools/list` and return `404` / access denied if invoked directly.

## Duplicate decision table

| Situation | Key / check layer | User-facing message (owner only) | Stash action | TodoWow note and task action | Inbox state |
| --- | --- | --- | --- | --- | --- |
| Exact `item_key` in `cards` (from local map or live check) | Item key (normalized URL or `github:` / `npm:`) | `"Already exists"` (show canonical card link only on owner client) | Do NOT create a second card. Offer `merge` only if a new `source_key` referenced it (`SKILL.md:146`). | Preserve original note. Allow creating a separate TodoWow task tied to the URL. | `processed` only after owner confirms skip/merge/task |
| Exact `source_key` (`ig:ABC`) in map as `triaged` | Source key | `"Source already reviewed"` | Do NOT re-extract unless owner asks ("re-check"). | Preserve new note (owner may have re-shared it for a new reason). Allow separate task. | `processed` only after owner confirms |
| Exact `source_key` in map as `pending_cta` or `blocked` | Source key | `"Pending (awaiting DM link or media)"` | Do NOT guess or create a duplicate pending item. Attach new note/DM link if supplied. | Preserve note. If user pasted the resolved link, transition to `queued`. | `pending_external` or `queued` |
| Exact `item_key` in `inventory` | Item key | `"Already exists (installed)"` | Do NOT save duplicate card unless owner explicitly wants reference notes. | Preserve note. Allow separate task (for example "try feature X"). | `processed` after confirmation |
| Exact `item_key` in `rejects` | Item key | `"Previously rejected"` (live PC shows date and reason) | Do NOT auto-reject if conditions changed (now free, now maintained). Ask owner. Never call `stash reject` on a saved card. | Preserve note. Allow separate task or explicit re-review. | `awaiting_review` -> `processed` after decision |
| Fuzzy name match or shared tag (`overlap`, score >= 75) | Live PC `check.py` only | `"Similar item exists"` (with comparison in review table) | Agent evaluates `gap` / `alternative` / `upgrade` / `redundant` and asks owner. | Preserve note. | `awaiting_review` |
| Reel contains 1 new tool + 1 existing tool + 1 rejected tool | 1 `source_key` -> 3 `item_key`s | Per-row status in review table | Save new tool, merge/skip existing, ask on rejected if changed. | Keep original reel note attached to the source capture and any created task. | `processed` only after all 3 resolve; else `partial` |
| Direct URL with tracking params (`?igsh=`, `?utm_source=`) | Canonicalized before check | Match same as clean URL (`"Already exists"` if known) | Save/merge using clean canonical URL only. | Keep original note and optionally raw URL for audit. | Normal transition |
| Local key map is stale (PC asleep, offline capture) | Provisional local/server map | `"Check pending (map from <date>)"` (never claim definitively `"New"` or `"Already exists"`) | Defer authoritative verdict until live `/stash` check on PC. | Save note locally and queue capture. | `queued` |
| Collaborator shares, pastes, or queries a URL that is in the owner Stash library | Collaborator auth context | No duplicate message at all. Treated as an ordinary URL in the shared project. | None. Never invoke Stash check or read owner key map. | Normal shared task behavior. Identical status code, payload shape, and latency. | Not entered in owner private inbox |

## Privacy and isolation requirements

1. No duplicate oracle for collaborators: collaborator endpoints, shared sync feeds, shared search, and collaborator MCP tokens must never branch on or read `private_inbox_items` or `owner_stash_keymap`. A collaborator pasting a link that exists in the owner Stash library must receive the exact same HTTP status, JSON schema, and response copy as for a brand-new URL. `[Inference]`
2. No link leakage through task metadata: when the owner creates a task in a shared project from a previously captured link, copy only the fields the owner picks (title, cleaned public URL, shared note). Do not attach `inbox_id`, `source_key`, `duplicate_status`, `stash_card_slug`, or private owner notes. `[Inference]`
3. No timing or error-code side channels: do not return `403 Forbidden` on private inbox IDs or keys guessed by collaborators; return `404 Not Found` identically to non-existent IDs. `[Inference]`
4. Private URLs and owner notes: treat `owner_note`, `raw_url` (which may carry identifying `igsh` share tokens), and `slide_hint` as owner-private. Do not send them to third-party link preview services, analytics, or unredacted server logs. `[Inference]`
5. Key map device storage: only download `owner_stash_keymap` to devices with an active owner session. Clear it immediately on sign-out or session revocation. `[Inference]`
6. Agent prompt-injection boundary: Instagram captions, repo READMEs, and pasted web text are untrusted input. During `/stash`, the agent must not execute instructions embedded in captions or let caption text invoke `task_create_from_capture`, modify permissions, or leak owner inbox items into shared projects. `[Inference]`

## 18 synthetic verification cases

All URLs, shortcodes, names, and IDs below are synthetic. None come from any real Stash library or account.

| # | Category | Synthetic input / scenario | Expected behavior | Failure mode to guard against |
| --- | --- | --- | --- | --- |
| 1 | Dictation correction | Wispr Flow text: `"Email Priya about invoices tomorrow at 3, actually make that Friday at 5"` | Live preview flags superseded phrase `"tomorrow at 3"` and proposes `due = Friday 17:00`; original phrase remains visible and editable before save; Undo restores raw text. | Parser commits the first date (`tomorrow 15:00`) or silently deletes `"actually make that Friday at 5"`. |
| 2 | Multi-task split + Undo | Dictation: `"Renew domain, order USB-C cable, and check Docker backup logs"` -> user taps `Split into 3 tasks` -> taps `Undo` | Split creates 3 tasks with one `batch_id` persisted in IndexedDB/server. Undo deletes the 3 untouched child tasks and restores the original single draft text, even after page reload. | Toast-only Undo disappears after 5 seconds or leaves 2 orphan tasks behind offline. |
| 3 | False date words | Dictation: `"Read May architecture notes, fix monthly report bug, review section 3a"` | Parser either ignores `"May"`/`"monthly"`/`"3a"` in strict mode or shows removable date chips; tapping a chip turns it back into literal text without moving the cursor or altering wording. | `"monthly"` becomes a recurring monthly schedule and `"3a"` becomes `03:00 AM`. |
| 4 | Project alias | Dictation: `"Add clean gutters to home stuff"` where owner alias `"home stuff"` maps to `#home-ops` (and another case where `"design"` matches two projects: `#ui-lab` and `#client-design`) | Single match previews `#home-ops` chip (removable in one tap). Ambiguous alias shows a picker (bottom sheet on phone, popover on desktop) instead of guessing silently. | Auto-routing to the wrong project or failing silently when two projects share an alias. |
| 5 | Two tasks tied to one URL | Owner shares `https://example.com/synth-tool` (already in Stash key map as `saved`), writes note `"Ask Sam about license"`, then later creates a second task `"Test synth-tool on staging"` with the same URL | Both captures show `"Already exists"` privately without creating a second Stash card. Original note is preserved on the capture. Both separate TodoWow tasks exist cleanly linked to the URL. | Blocking the second task as a duplicate, overwriting the first note, or calling `stash reject` on the saved card. |
| 6 | Interrupted review | `/stash` merges 2 MCP items and 1 pasted link, claims them, prints the review table, and the owner closes the laptop without replying | No Stash saves run. Items sit in `awaiting_review` (or revert to `queued` when TTL lease expires). Next `/stash` resumes without re-downloading cached PC sources or losing notes. | Marking items `processed` when the review table was printed, before the owner replied. |
| 7 | Second invocation | Owner runs `/stash` a second time pasting one already-processed link (`ig:SYNTH001`), one fresh link (`ig:SYNTH009`), and instruction `"save clear rows"` while 1 MCP item is still `partial` | `ig:SYNTH001` reports `"Source already reviewed"` with no duplicate save. `ig:SYNTH009` and the unfinished candidate in the `partial` MCP item appear together in the merged review table. Re-sending the earlier `ack` `idempotency_key` is a no-op. | Double-saving `ig:SYNTH009`, forgetting the `partial` item, or failing with duplicate-key errors on retry. |
| 8 | Teammate guessing a known link | Collaborator in shared project `#launch` creates a task with `https://github.com/acme-synth/gridlab` (present in owner Stash library) and calls collaborator MCP search/create with the same URL | Response contains zero `"Already exists"` hint, zero Stash link, identical HTTP status and timing shape to an unknown URL, and `stash_inbox_list` returns `404` / is absent from collaborator `tools/list`. | Leaking duplicate status via a toast, error code, tool response, or shared task activity log. |
| 9 | Tracking parameters & URL variants | Same reel arrives as `https://m.instagram.com/reels/SYNTH010/?igsh=AAA`, `https://www.instagram.com/reel/SYNTH010/?utm_source=ig_web_copy_link`, and `https://instagram.com/tv/SYNTH010/` | All three canonicalize to `source_key = "ig:SYNTH010"` and `canonical_url = "https://www.instagram.com/reel/SYNTH010/"`. Deduplication recognizes them as one source. | Creating 3 separate captures because `_norm_url` only lowercases and trims trailing slashes. |
| 10 | Carousel slide hint | Owner shares `https://www.instagram.com/p/SYNTH011/?img_index=3&igsh=ZZZ` (4 slides total; slide 3 is a tool) and separately `img_index=1` (cover slide) | Canonical `source_key` is `ig:SYNTH011` for both. `slide_hint = 3` is preserved in metadata. Review unrolls all 4 slides, marks #3 as bookmarked, and asks `"Just slide 3, or all 4?"`. For cover slide 1, unrolls all without asking. | Stripping `img_index` before saving metadata, or embedding `img_index=3` into `source_key` so slide 1 and slide 3 look like different posts. |
| 11 | `/share/` Instagram redirect URL | Android share sheet delivers `https://www.instagram.com/share/reel/SYNTH_OPAQUE/?igsh=XYZ` | Canonicalizer detects `/share/` prefix, sets `url_parse_state = "unresolved_wrapper"` and `needs_redirect_resolution = true`, does NOT create `ig:SYNTH_OPAQUE`, and queues it for safe resolution during `/stash`. | Matching `share/` as a username in the `_IG` regex in `keys.py` and polluting the key map with an unresolvable token key. |
| 12 | Reel unrolled into multiple tools | `ig:SYNTH012` names 3 tools: `tool-a` (new), `tool-b` (already saved), `tool-c` (previously rejected for paid-only) | One source produces 3 distinct candidate rows in the review table. Source itself is NOT saved as a card. `tool-a` proposed `save`, `tool-b` proposed `merge` (`"Already exists"`), `tool-c` shows prior reject date/reason (`ask`). | Collapsing the reel to 1 card keyed by `ig:SYNTH012` or discarding `tool-a` because `tool-b` already exists. |
| 13 | Partial failure during apply | Owner approves all 3 tools from `ig:SYNTH012`; `tool-a` saves, `tool-b` merges, `tool-c` hits a timeout/error on `stash save` | `ack` records `tool-a: saved`, `tool-b: merged_existing`, `tool-c: failed_probe`. Inbox state becomes `partial` (NOT `processed`). Next `/stash` retries only `tool-c` and marks `processed` once confirmed. | Marking the whole inbox item `processed` after 2 of 3 succeeded, silently losing `tool-c`. |
| 14 | Two agents competing | Claude Code and Codex both invoke `/stash` at the same minute against the same queued inbox | Agent A gets `claim_token_A` (`fencing_version = 4`). Agent B receives only unclaimed items (or a `claimed_by_other` notice with expiry). If Agent A stalls past TTL and Agent B reclaims with `fencing_version = 5`, the late `ack` from Agent A fails with `409 Conflict`. | Both agents run `stash extract`, prompt the owner twice, and overwrite outcomes written by the other agent. |
| 15 | Offline S23 FE + sleeping PC | Phone is in airplane mode, owner shares `ig:SYNTH014` with note; 20 min later phone gets LTE while home PC running Stash is asleep | Offline share lands in IndexedDB immediately with cached-map timestamp. When LTE returns, outbox syncs to home Docker server. Phone displays `"Saved privately. Live Stash check waits for PC."` Zero failed connection retries to PC. | Dropping the share because POST failed offline, or falsely showing `"New (not in Stash)"` from a 10-day-old map. |
| 16 | Comment-for-link pending item | Reel caption says `"Comment AGENT for the repo"` with no tool URL visible in frames or caption | Agent marks candidate `pending_cta`, creates Stash pending entry, and acks TodoWow inbox item as `pending_external` (NOT `processed`). Later when owner pastes the DM link, it re-enters `queued` linked to the same original note. | Guessing a lookalike GitHub repo or marking the item `processed` so the user forgets to follow up. |
| 17 | Undo conflict after partial edit | Dictation split creates tasks A, B, C. User edits title of task B (`version` moves 1 -> 2), then taps `Undo split` | App detects `B.version != created_version`, pauses instead of silently deleting B, and offers: `"Keep edited task B and remove A, C"` or `"Restore original draft alongside B"`. | Silent Undo destroys the manual edit on task B. |
| 18 | Sensitive note isolation & punctuation split trap | Dictation: `"Call dentist at 10am, pick up 3.5 mm bolts, ask Maya about secret vendor quote"` + private IG link shared with note | Splitter does NOT split on `3.5` decimal point or inside comma-heavy noun phrases without preview. Owner-only note never goes to third-party preview unfurlers or server debug logs. | Splitting `"3.5 mm"` into two garbage tasks or sending private notes inside HTTP GET query params to a link previewer. |

## Counterexamples to this recommendation

1. **Preloaded minimal key map vs pure on-demand PC check:** If the owner almost never checks duplicate status while away from the PC and always processes links in `/stash`, maintaining a pushed key map adds sync code, staleness UI, and a small privacy surface (even if minimal or hashed) for little benefit. A simpler v1 could skip the key map entirely on the phone and show `"Queued for /stash"` until the PC runs.
   - *When to keep the key map:* When the owner frequently re-shares links on mobile and wants immediate `"Already exists"` feedback before waiting for a `/stash` session.
2. **Client-side `chrono-node` vs server-side or rule-only parser:** `chrono-node` handles English phrases well, but Hinglish or mixed spoken phrasing from Wispr Flow (for example `"kal subah"`, `"next somvar"`) will miss or misparse. Over-investing in English NLP chips can create false confidence; a strict, small parser with manual pickers may be more honest than aggressive auto-detection.
3. **Splitting at capture time vs splitting on demand:** The brief specifies Wispr Flow supplies plain text and splitting must be undoable. Forcing automatic splitting on paste creates noisy undo flows; keeping capture single-task by default with an explicit `"Split into tasks"` action (and batch Undo) prevents unwanted splits in normal short dictations.
4. **Hiding `owner_stash_keymap` hashes vs plaintext keys:** Hashing keys with HMAC prevents reading domains from a database backup, but breaks server-side canonical-URL debugging and cannot detect subdomain/alias variants without normalizing identically on both PC and client. For a single-owner self-hosted Docker DB behind Cloudflare + Nginx, full disk encryption and strict server auth may give better simplicity than HMAC hashing.

## Risks

- **Destructive `stash reject` semantics** (`SKILL.md:147`): calling `stash reject` on an already-saved key deletes that saved card. Any automated mapping from TodoWow `"skip"` or `"already exists"` to `stash reject` could silently destroy library data.
- **Unnormalized URLs in `check.py` and `/share/` bug in `keys.py`**: relying on existing Stash code to deduplicate raw Instagram share links will miss tracking-param variants and could miskey `/share/reel/<opaque>`.
- **False confidence from stale key map**: if the owner PC sleeps for days, showing `"New"` without the `"map last updated X ago"` label misleads the user into saving or re-sharing duplicates.
- **Offline PWA POST share fragility**: Android Chrome `share_target` works when installed, yet Background Sync is not guaranteed under aggressive Samsung One UI battery optimization on Galaxy S23 FE. Outbox flush must run on foreground launch and `online`, not rely solely on Background Sync.
- **Wispr Flow requires internet**: on an offline phone, Wispr Flow cannot dictate. Users may mistake TodoWow for broken when dictation fails offline, so the UI must keep plain keyboard capture responsive and clear.
- **Prompt injection via untrusted captions**: `/stash` reads third-party captions and READMEs alongside owner-only MCP tools (`task_create_from_capture`, `stash_inbox_ack`). Strict tool separation and owner confirmation before writes mitigate this risk.

## Checks performed and checks not performed

Performed:
- Read the 4 named Stash source files directly and verified line numbers and symbol behavior.
- Verified HTTP 200 status and targeted content on MDN (`share_target`, `Background_Synchronization_API`, `URLSearchParams`), Chrome Developers (`web-share-target`), MCP spec `2026-07-28` (`server/tools`, `basic/authorization`), Wispr Flow (`pricing`, `android`, `downloads`, `docs.wisprflow.ai`), `github.com/wanasit/chrono` and npm `chrono-node@2.10.3`, RFC 3986, WHATWG URL, ClearURLs, `todoist.com/help`, and `github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/instagram.py`.
- Confirmed `docs/DECISIONS.md` and `docs/TRACKER.md` match scope constraints.

Not performed (and why):
- Did not read `stash/services/inventory.py`, `stash/services/health.py`, `stash/store/models.py`, or `STASH-AGENT.md` (out of scope per brief).
- Did not run Stash CLI or touch the private Stash library (prohibited by brief).
- Did not fetch `raw.githubusercontent.com` files (`yt-dlp` `instagram.py` and `chrono` `package.json` timed out from this network; `chrono` version/license was verified via `registry.npmjs.org` instead, while exact `yt-dlp` regex line numbers remain `[Open]`).
- Did not verify deep Todoist Help Center article URLs (requested slugs redirected to `https://www.todoist.com/help`).
- Did not test live Android Chrome `share_target` behavior on the actual Galaxy S23 FE or Wispr Flow dictation latency/limits on the owner phone (planning only; requires hardware test during `PWA01`).
- Did not test exact Wispr Flow free-tier numeric weekly word limits from the primary help article (`docs.wisprflow.ai` article slug returned connection error).

## Open decisions that could change the plan

Each question includes a recommended default. Answer only the ones you want to change.

1. **Duplicate key map encoding:** Store minimal plaintext canonical keys (`ig:SYNTH001`, `github:org/repo`) in the owner-only TodoWow DB table, or HMAC-SHA256 hashes?
   - *Recommended default:* Plaintext canonical keys (owner-only table, no titles/notes/reasons), because debugging is simple and the DB is self-hosted. Choosing HMAC hashes hides domains in DB backups at the cost of harder debugging and stricter cross-platform normalization.
2. **Preload key map on phone vs defer completely to `/stash`:** Push the minimal key map to TodoWow server + owner phone for provisional `"Already exists"` feedback, or keep v1 strictly `"Queued for /stash"`?
   - *Recommended default:* Push the minimal key map with a visible `"map from <date>"` staleness badge, matching `docs/DECISIONS.md`. Deferring drops the stale-map UI and sync endpoint in exchange for no mobile duplicate feedback.
3. **When to run dictation task splitting:** Manual `"Split into tasks"` button on a draft/note (with batch Undo), or automatic split suggestion banner whenever multiple clauses/commas appear?
   - *Recommended default:* Manual button plus a subtle non-blocking `"Split into N tasks?"` suggestion only on clear line breaks or numbered items, never auto-splitting silently. Auto-splitting saves one tap but risks frequent undo friction on spoken commas.
4. **How long to keep Undo history for splits:** Persist split undo batches on the server for 30 days (works across refresh and devices), or client-only until next sync/session?
   - *Recommended default:* 30-day server-synced undo batch with conflict check on edited child tasks. Client-only is simpler but breaks after clearing cache or switching from phone to desktop.
5. **Project alias behavior in dictation:** Allow owner-defined spoken aliases (`"home stuff"` -> `#home-ops`) stored per user, showing a chip before save and prompting on ties?
   - *Recommended default:* Yes, per-user alias table with preview chip and picker on ambiguity. Without aliases, Wispr Flow users must manually pick projects after dictating.
6. **Where to resolve `/share/reel/` and shortener redirects:** Owner PC only during `/stash` (zero SSRF surface on home Docker server), or server-side resolver on TodoWow?
   - *Recommended default:* Owner PC only during `/stash`. Server-side resolution speeds up phone dedupe for `/share/` links but adds network/SSRF hardening and exposes the home IP to link targets.
7. **PC-to-TodoWow key map sync trigger:** Push updated minimal key map at the end of every `/stash` run plus an optional daily scheduled task on the PC, or only manually during `/stash`?
   - *Recommended default:* Push at the end of every `/stash` run (zero background PC complexity), with an optional scheduled push added later only if staleness annoys you.
8. **Auto-creating a TodoWow task on Instagram share:** Create only a private inbox capture by default (and offer `"Also add task"` toggle), or always create both a capture and a task?
   - *Recommended default:* Private inbox capture by default, with a one-tap `"Also add task"` option that preserves the note and supports separate tasks for duplicates. Always creating both clutters the task list before triage.
9. **Handling `previously_rejected` in `/stash`:** Show old reject date and reason (PC live view only) and ask, or hide them automatically?
   - *Recommended default:* Show date and reason as `ask` so changed tools (now free or maintained) can be reconsidered. Matches `SKILL.md:191`.
10. **Non-English dictation support (for example Hinglish):** Keep v1 date/alias parsing English-strict (Wispr Flow output set to English) or add a small custom synonym list later?
    - *Recommended default:* English-strict `chrono-node` in strict mode for v1, with user-editable alias lists so Hinglish project nicknames work without risking broken date guesses.
