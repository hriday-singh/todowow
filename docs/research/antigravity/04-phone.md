# Phone reminders, PWA capabilities, and sharing research

- **Research date:** 2026-12-29 (local IST `+05:30`; MDN Browser Compatibility Data `Last-Modified: 2026-12-28T00:57:15Z`, HTTP checks executed `2026-12-28T19:33Z`–`19:37Z`)
- **Scope:** Independent research for TodoWow (`Type: quick build` in [AGENTS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/AGENTS.md)), anchored on [DECISIONS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/DECISIONS.md) and [04-phone.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/antigravity/04-phone.md).
- **Status:** Planning only. No phone, browser, or account was tested. No code was changed.
- **Evidence legend used throughout:**
  - **[DOC]** Verified primary documentation, standard RFC, release notes, or MDN BCD JSON.
  - **[OBS]** Directly observed in the designated local source files read-only.
  - **[INF]** Engineering inference applied to TodoWow's constraints.
  - **[OPEN]** Unverified claim, documentation discrepancy, or requires real-device confirmation.

---

## 1. Short recommendation

1. **Use zero extra hosted services for push delivery (Option A).** Run the reminder scheduler inside the home Docker app and send encrypted Web Push messages directly over HTTPS to browser vendor push services (FCM for Android/Desktop Chrome, APNs for Safari, Autopush for Firefox) using VAPID (RFC 8292) and AES-128-GCM (RFC 8291). This matches [DECISIONS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/DECISIONS.md) ("Local edits are essential. Phone reminders can arrive late.") and avoids leaking private task metadata or Stash signals to a third-party relay. **[INF]**
2. **Design for delayed, coalesced, and best-effort notifications, not exact alarms.** Pure PWAs cannot schedule reliable offline OS alarms (`Notification Triggers` was discontinued) or perform background geofencing on either Android Chrome or iOS Safari. Keep all tasks and edits in local client storage first; label reminders created while offline as "Pending sync — reminder activates when back online." **[DOC][INF]**
3. **Treat Android Chrome (WebAPK on Galaxy S23 FE) as the full target, and treat iOS Safari as a reduced-capability PWA.** Never depend on `Notification.actions`, `Notification.tag`, `Notification.badge`, `Notification.renotify`, `Notification.requireInteraction`, or `share_target` for core flows because iOS Safari lacks them. Keep action buttons as shortcuts, never the only way to complete or snooze a task. Add an iOS Shortcuts Share Sheet fallback and an in-app paste box alongside Android `share_target`. **[DOC][INF]**
4. **Never send silent push messages.** Both Chrome and WebKit mandate `userVisibleOnly: true`, and WebKit revokes subscriptions that receive pushes without calling `showNotification()`. If a reminder was canceled, edited, or completed before delivery, handle it server-side *before* sending whenever possible, or use `Topic` replacement. If a stale push still reaches the device, display an updated or compact summary notification rather than silently dropping it. **[DOC][INF]**
5. **Reuse KRi8R OS's `prompt`-mode service worker update pattern, not `autoUpdate`.** Keep `skipWaiting` off until the user taps Reload, bypass edge caching for `/sw.js` and `/version.json` in Cloudflare and Nginx, and verify that updates never drop offline edits or invalidate push subscriptions. **[OBS][INF]**
6. **Run the real-device Galaxy S23 FE test cards (Section 11) during PWA development**, with explicit attention to Samsung One UI "Sleeping / Deep sleeping apps" for both the WebAPK and Chrome, plus mixed text + URL shares from Instagram. **[DOC][INF]**

---

## 2. Platform capability matrix (dated)

Version baseline verified via live MDN Browser Compatibility Data API (`https://bcd.developer.mozilla.org/bcd/api/v0/current/<feature>.json`, `Last-Modified: 2026-12-28T00:57:15Z`), WebKit blog posts, and Chrome release notes. **[DOC]**

| Capability | Android Chrome (tab) | Android Chrome (installed WebAPK, S23 FE) | iPhone Safari (tab) | iPhone Safari (Home Screen PWA) | Desktop Chrome / Edge | Desktop Firefox | Desktop Safari (macOS) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Push API (`PushManager`)** | Yes (`42+`, 2015-04-15) | Yes (`42+`, 2015-04-15) | **No** (gated) | Yes (`16.4+`, 2023-03-27; Home Screen only) | Yes (Chrome `42+`, Edge `17+`) | Yes (`44+`, 2016-01-26) | Yes (`16+`, macOS Ventura+, 2022-09-12) |
| **Declarative Web Push (`web_push: 8030`)** | No documented support checked | No documented support checked **[OPEN]** | No | Yes (`18.4+`, 2025) | No documented support checked **[OPEN]** | No documented support checked **[OPEN]** | Yes (`18.5+`, 2025) |
| **`showNotification()`** | Yes (`42+`) | Yes (`42+`) | **No** | Yes (`16.4+`, Home Screen only) | Yes (Chrome `42+`, Edge `17+`) | Yes (`44+`) | Yes (`16+`, macOS Ventura+) |
| **`Notification.actions` (buttons)** | Yes (`53+`, 2016-09-07) | Yes (`53+`) | No | **No** | Yes (Chrome `53+`, Edge `18+`) | Yes (`152+`, 2026-06-16) | **No** |
| **`Notification.badge` (small monochrome icon)** | Yes (`53+`, 2016-09-07) | Yes (`53+`) | No | **No** (`webkit.org/b/280160`) | Yes (Chrome `53+`, Edge `18+`) | **No** | **No** (`webkit.org/b/280160`) |
| **`Notification.tag` (replace by tag)** | Yes (`42+`) | Yes (`42+`) | No | **No** | Yes (Chrome `20+`, Edge `14+`) | Yes (`26+`) | **No** (sets with no effect, `webkit.org/b/258922`) |
| **`Notification.renotify`** | Yes (`50+`, 2016-04-13) | Yes (`50+`) | No | **No** | Yes (Chrome `50+`, Edge `79+`) | **No** | **No** |
| **`Notification.requireInteraction`** | Yes (`47+`, 2015-12-02) | Yes (`47+`) | No | **No** | Yes (Chrome `47+`, Edge `17+`) | Partial (`117+`, Windows only; flag elsewhere) | **No** |
| **`Notification.silent`** | Yes (`43+`, 2015-05-27) | Yes (`43+`) | No | Yes (`16.6+`, 2023-07-24) | Yes (Chrome `43+`, Edge `17+`) | Yes (`132+`, 2024-10-29) | Yes (`16.6+`, 2023-07-24) |
| **`notificationclick` event** | Yes (`40+`) | Yes (`40+`) | No | **[OPEN]**: MDN BCD lists `false` on `safari_ios`, despite WebKit Home Screen Web Push docs supporting tap-to-open. Test on real iOS before relying on SW-side action routing. | Yes (Chrome `40+`, Edge `17+`) | Yes (`44+`) | Yes (`16+`, macOS Ventura+) |
| **`clients.openWindow()`** | Yes (`40+`; standalone reuse since `51+`) | Yes (`40+` / `51+`) | Yes (`11.3+`) | Yes (`11.3+`) | Yes (Chrome `40+`, Edge `17+`) | Yes (`44+`) | Yes (`11.1+`) |
| **`pushsubscriptionchange` event** | Yes (`138+`, 2025-06-24; see nuance below) | Yes (`138+`, 2025-06-24) | No | **[OPEN]**: MDN BCD lists `false` on `safari_ios`. | Yes (Chrome `138+`, Edge `17+`) | Partial (`44+`; missing `oldSubscription`/`newSubscription`, Bugzilla `1497429`) | Yes (`16+`, macOS Ventura+) |
| **Badging API (`navigator.setAppBadge`)** | **No** (`chrome_android: false`) | **No** (`chrome_android: false`; launcher dot derives from active OS notifications) | No | Yes (`16.4+`, Home Screen only; `0` clears badge instead of showing dot) | Yes (Chrome `81+` Win/macOS, `91+` ChromeOS; no universal Linux OS API; Edge `81+`) | **No** | Yes (`17+`, macOS Sonoma+; `0` clears) |
| **Web Share Target (`share_target`)** | **No** (install required to appear in share sheet) | Yes (`76+`, 2019-07-30; WebAPK required) | No | **No** (`webkit.org/b/194593`) | Yes (Chrome `89+`, 2021-03-02, installed PWA) | **No** (Bugzilla `1476515`; Android parses but no effect) | **No** (`webkit.org/b/194593`) |
| **One-off Background Sync (`SyncManager`)** | Yes (`49+`, 2016-03-09) | Yes (`49+`) | No | **No** (`webkit.org/b/182565`) | Yes (Chrome `49+`, Edge `79+`) | **No** | **No** (`webkit.org/b/182565`) |
| **Periodic Background Sync (`PeriodicSyncManager`)** | Yes (`80+`, 2020-02-04; engagement-throttled) | Yes (`80+`, engagement-throttled) | No | **No** | Yes (Chrome `80+`, Edge `80+`) | **No** | **No** |
| **Local scheduled notifications (`showTrigger`)** | **No** (discontinued) | **No** (discontinued) | No | **No** | **No** (discontinued) | **No** | **No** |
| **Background geofencing (pure PWA)** | **No** (foreground `Geolocation` only) | **No** | No | **No** | **No** | **No** | **No** |

### Key platform notes and sources

- **MDN primary references (all verified HTTP 200 on 2026-12-28):**
  - Push API: https://developer.mozilla.org/en-US/docs/Web/API/Push_API
  - `PushManager.subscribe`: https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe
  - Notifications API: https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API
  - `showNotification`: https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification
  - `pushsubscriptionchange`: https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/pushsubscriptionchange_event
  - `notificationclick`: https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/notificationclick_event
  - `Clients.openWindow`: https://developer.mozilla.org/en-US/docs/Web/API/Clients/openWindow
  - Badging API / `setAppBadge`: https://developer.mozilla.org/en-US/docs/Web/API/Badging_API and https://developer.mozilla.org/en-US/docs/Web/API/Navigator/setAppBadge
  - Background Sync / Periodic Background Sync: https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API and https://developer.mozilla.org/en-US/docs/Web/API/Web_Periodic_Background_Synchronization_API
  - `share_target`: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target
- **Chrome 138 `pushsubscriptionchange` nuance (2025-06-24):** Per https://developer.chrome.com/release-notes/138, Chrome fires `pushsubscriptionchange` when a previously existing subscription was revoked due to a permission change (`granted` -> `deny`/`default`) and permission is later re-granted. Critically, Chrome fires it with **empty `oldSubscription` and `newSubscription`** (Chromium bug `#407523313`). Do not assume `event.newSubscription` is populated. **[DOC]**
- **WebKit Web Push & Declarative Web Push:**
  - iOS/iPadOS 16.4 Home Screen Web Push: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ (also notes `setAppBadge`). **[DOC]**
  - Meet Web Push (general WebKit design): https://webkit.org/blog/12945/meet-web-push/. **[DOC]**
  - Meet Declarative Web Push (iOS/iPadOS 18.4, macOS 18.5): https://webkit.org/blog/16535/meet-declarative-web-push/ — uses `"web_push": 8030`, `"notification"` (`title`, `navigate`, `app_badge`, etc.), works without executing Service Worker JS, and explicitly warns that `userVisibleOnly: true` is mandatory because silent pushes cause WebKit to revoke push subscriptions. **[DOC]**
  - Safari 26.0 (iOS/iPadOS 26 / macOS 26, Sept 2025): https://webkit.org/blog/17333/webkit-features-in-safari-26-0/ — lists web app updates on iOS/iPadOS (defaulting Home Screen additions to standalone web apps) and SVG icons. Web Push remains gated to Home Screen web apps. **[DOC]**
  - Apple Developer reference: https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers. **[DOC]**
- **Notification Triggers API discontinued:** https://developer.chrome.com/docs/web-platform/notification-triggers and https://chromestatus.com/feature/5133150283890688 confirm the API never shipped to stable browsers and development ended due to cross-platform inability to prune stale scheduled notifications (such as canceled reminders) without an open tab. **[DOC]**
- **Important correction against common blog summaries:** MDN BCD explicitly marks `Navigator.setAppBadge` as `false` on `chrome_android`, `Notification.tag` as `false` on both `safari` and `safari_ios`, and `pushsubscriptionchange` as `false` on `safari_ios`. Never rely on generic blog claims without checking BCD or real hardware. **[DOC]**

---

## 3. HTTPS, private networks, Cloudflare, and Nginx

1. **Secure contexts:** Service Workers, Push API, Notifications API, and Badging API require a Secure Context (`https://`). Plain HTTP is treated as potentially trustworthy **only** for loopback (`http://localhost`, `http://127.0.0.1`, `[::1]`). Accessing the home Docker box over a LAN IP like `http://192.168.1.x` breaks Service Workers and Web Push completely. Source: https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts. **[DOC]**
2. **Chrome 142 Local Network Access (LNA):** Starting in Chrome 142, requests from a public HTTPS website to a local IP address or loopback (or from a local intranet site to loopback) trigger a user-facing permission prompt (`local-network` / `loopback-network`), superseding CORS preflight-based Private Network Access (PNA). Sources: https://developer.chrome.com/release-notes/142 and https://developer.chrome.com/blog/local-network-access. **[DOC]**
   - **Impact on TodoWow:** Because TodoWow will be served from a Cloudflare subdomain routed through Nginx (`https://todowow.example.com`), the web app does **not** make cross-origin requests from a public origin to `192.168.x.x` or `127.0.0.1`. Same-origin HTTPS avoids LNA prompts entirely. However, if a local companion tool or the future Windows Rust app tries to call the public web origin or vice versa, expect Chrome's LNA prompt. **[INF]**
3. **Cloudflare + Nginx path vs. Web Push path:**
   - App traffic, manifest, `/sw.js`, API sync, and push subscription registration go **Browser -> Cloudflare -> Nginx -> Docker**. Set Cloudflare SSL/TLS mode to **Full (Strict)** with valid origin certs. **[INF]**
   - Web Push delivery goes **Docker -> Push Service (FCM/APNs/Autopush) -> OS -> Browser/SW**. It does **not** traverse Cloudflare or Nginx on the way out to the phone, so Cloudflare WAF/proxy limits do not block outbound pushes. **[DOC][INF]**
   - **Critical edge caching trap:** Cloudflare or Nginx caching `/sw.js` or `/version.json` with a long `max-age` pins clients on stale service worker code. Configure Nginx with `Cache-Control: no-cache, no-store, must-revalidate` for `/sw.js` and `/version.json`, and configure a Cloudflare Cache Rule to **Bypass** cache (or Respect Origin) for both paths. **[INF]**

---

## 4. Install eligibility, permission timing, and SW lifecycle

### Install eligibility and WebAPK
- **Android Chrome:** Valid Web App Manifest (`name`/`short_name`, `start_url`, `display: standalone`, `192x192` and `512x512` icons) over HTTPS qualifies for WebAPK installation, giving the app its own Android package (`org.chromium.webapk.*`), app drawer entry, Settings entry, notification channel controls, and `share_target` registration. Chrome exposes `beforeinstallprompt` for custom install buttons; manual menu installation no longer strictly requires a `fetch` handler, though offline editing in TodoWow *does* require a real Service Worker and precache. **[DOC][INF]**
- **iOS Safari:** No `beforeinstallprompt`. Users must manually tap Share -> Add to Home Screen. Safari 26 defaults Home Screen additions to "Open as Web App" (standalone). Push and `setAppBadge` only work after launching the installed icon. **[DOC]**

### Permission timing
- **Always tie `Notification.requestPermission()` to an explicit user gesture** (e.g., an "Enable reminders" button after explaining why). Never prompt on first load. **[DOC]**
- **Android 13+ OS layer (`POST_NOTIFICATIONS`):** Chrome on Android 13+ interacts with Android's runtime notification permission (`android.permission.POST_NOTIFICATIONS`). If denied at the OS level, web-level calls cannot re-prompt; direct the user to App Info -> Notifications. Source: https://developer.android.com/develop/ui/compose/notifications/notification-permission. **[DOC]**
- **Chrome Quieter UI / lighter prompts:** Chrome throttles or hides intrusive prompts for low opt-in sites or users who repeatedly dismiss them, and lighter mobile prompts can time out and resolve to `"default"` without an explicit decision. UI must handle `"granted"`, `"denied"`, and `"default"` cleanly. **[DOC][INF]**

### Service worker lifecycle, updates, and push subscription retention
- Chrome checks for updated service worker scripts automatically at most roughly once every 24 hours on navigation/functional events (push, sync), unless `registration.update()` is called explicitly. **[DOC]**
- **Local audit findings (read-only):**
  1. [pwaUpdate.ts](file:///C:/Users/clash/Desktop/Codes/Web%20apps/kri8r-os/kri8r-os/src/lib/pwaUpdate.ts) **[OBS]**:
     - Lines 1–23: Uses `vite-plugin-pwa` in **`prompt` mode with `skipWaiting` OFF**, avoiding the `autoUpdate` race where an old controller serves a stale shell while the new worker deletes the old precache (causing 404 entry chunks).
     - Lines 41–55: Polls every `POLL_MS = 5 * 60 * 1000` (5 min), on `visibilitychange`, and on `online` (lines 303–309). Uses bounded timeouts (`STEP_MS = 2000`, `SWAP_MS = 10000`, `FIND_MS = 12000`, `INSTALL_WAIT_MS = 10 * 60 * 1000`, `ZOMBIE_MS = 3000`).
     - Lines 58–66, 208–228, 286–301: Compares `/version.json` (`cache: "no-store"`) against baked-in `BUILD_ID` (`fetchVersion()`, `isNewer()`, `checkVersion()`), and downloads the waiting worker *before* showing the Reload toast (`promptUpdate()`).
     - Lines 269–282: Single-flight `findUpdate()` prevents duplicate `reg.update()` calls from marking an installing worker redundant.
     - Lines 167–206, 319–357: `hardReset()` unregisters workers, deletes caches, notifies sibling tabs via `BroadcastChannel` (`RESET_CHANNEL`), clears persisted query cache, and sets `RESET_BOOT` so `clearZombies()` prevents reviving an "uninstalling" zombie registration.
     - Lines 311–317: `warmRuntimeCache()` re-fetches `/assets/` chunks after first controller attach so offline relaunch does not miss lazy chunks.
     - **Gap relevant to TodoWow [INF]:** `pwaUpdate.ts` has no push event, `notificationclick`, `pushsubscriptionchange`, or `share_target` handling, and `hardReset()` calls `clearPersistedQueryCache()` (line 200) — **in TodoWow, a forced reset MUST NEVER wipe the offline unsynced edit queue (IndexedDB outbox).** Also, `reg.unregister()` during `hardReset()` can destroy an existing PushManager subscription; TodoWow should re-check `pushManager.getSubscription()` after any reset or update and re-register with the server if changed.
  2. [pwa.spec.ts](file:///C:/Users/clash/Desktop/Codes/Web%20apps/trendia/e2e/pwa.spec.ts) **[OBS]**:
     - Lines 25–62: Local `Site` test harness serves built assets with `Cache-Control: no-store` and synthesizes a second release (`published = 2`, `-second.js` hashed chunks, updated `version.json` and revision).
     - Lines 101–162: Verifies prompt-only updates (`a new version waits until someone presses Reload`), manual update checks (`Check for updates`), and `Download again` preserving cookies (`demo=mine`) while reloading sibling tabs once with exactly 1 SW registration.
     - Lines 164–188: Verifies offline shell loads while `/api/` responses are **excluded** from `CacheStorage` (`expect(kept.filter((url) => url.includes("/api/"))).toEqual([])`). **Important contrast for TodoWow [INF]:** Trendia intentionally caches zero API data; TodoWow requires offline task reading/editing, so task state belongs in **IndexedDB** (structured sync store + outbox), NOT raw `/api/` entries in CacheStorage, while still keeping Trendia's pattern of not caching auth/sensitive API responses blindly in SW cache.
     - Lines 190–213: Tests missing hashed chunk recovery (`404` -> Reload).
     - Lines 215–249: Simulates `beforeinstallprompt` -> `appinstalled` and iPhone Safari UA instructional dialog (`Add to Home Screen`).
     - **Gap relevant to TodoWow [INF]:** No tests for Web Push, `notificationclick`, `pushsubscriptionchange`, `share_target`, offline mutation queue persistence across SW upgrade, or mobile viewport/Android WebAPK behavior.

---

## 5. Web Push protocol, limits, scheduler retries, and rotation

### Protocol standards
- **RFC 8030** (Generic Event Delivery Using HTTP Push): https://www.rfc-editor.org/info/rfc8030/ **[DOC]**
- **RFC 8291** (Message Encryption for Web Push — ECDH P-256, HKDF-SHA-256, `aes128gcm`): https://www.rfc-editor.org/info/rfc8291/ **[DOC]**
- **RFC 8292** (VAPID — Voluntary Application Server Identification via JWT): https://www.rfc-editor.org/info/rfc8292/ **[DOC]**
- Web Push Protocol guide: https://web.dev/articles/push-notifications-web-push-protocol **[DOC]**
- Handling messages guide: https://web.dev/articles/push-notifications-handling-messages **[DOC]**

### Delivery limits and headers

| Parameter | Limit / Valid Values | Behavior & TodoWow Recommendation | Source |
| --- | --- | --- | --- |
| **Encrypted HTTP body** | **4,096 bytes** guaranteed minimum by RFC 8030 | Push services must not return `413` for `<= 4096` bytes. Above 4 KB triggers `413 Payload Too Large`. | RFC 8030 [DOC] |
| **Plaintext payload max** | **3,993 bytes** max (unpadded `aes128gcm`) | `4096 - 86` (salt 16 + rs 4 + keyid len/key 66) `- 16` (GCM tag) `- 1` (min delimiter) `= 3993`. Keep TodoWow payloads small (`< 1 KB`). | RFC 8291 / RFC 8188 [DOC] |
| **`TTL` (Time-to-Live)** | Mandatory integer seconds. FCM range: **`0` to `2,419,200` (28 days / 4 weeks)**; default if omitted in FCM is 28 days. | `0` drops immediately if device offline. Set TodoWow reminder TTL per reminder type (e.g., `86400`–`604800`, 1–7 days for task reminders so delayed alerts arrive after short offline periods without delivering month-old stale reminders). | RFC 8030; [FCM lifespan docs](https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan) [DOC] |
| **`Urgency`** | `very-low`, `low`, `normal` (default), `high` | Use `high` **only** for user-requested due reminders (helps wake Android Doze). Use `normal` or `low` for non-urgent collaborator digest alerts. | RFC 8030; web.dev [DOC] |
| **`Topic`** | Optional, max **32 chars**, URL-safe Base64 token | Replaces an undelivered pending message with the same `Topic` in the push service queue. Use a deterministic token derived from `reminderId` (or hashed `taskId`) so reschedules/edits collapse while the phone is offline. | RFC 8030 [DOC] |
| **VAPID keys** | Persistent P-256 key pair | **Must survive Docker rebuilds/volume mounts.** Rotating VAPID keys breaks every existing subscription permanently. | RFC 8292 [DOC][INF] |

### HTTP response codes and scheduler retry policy

| HTTP Status | Meaning | Scheduler Action |
| --- | --- | --- |
| **`201 Created`** | Push service **accepted** the request for queueing/delivery. **Not** proof the device received or displayed it. | Record `accepted_at` + `push_attempt_id`. Stop retrying this dispatch. Do **not** assume user saw it. **[DOC]** |
| **`404 Not Found` / `410 Gone`** | Subscription expired, revoked, or unsubscribed. | **Delete/deactivate** the subscription immediately. Never retry. **[DOC]** |
| **`429 Too Many Requests`** | Rate limit hit at push service. | Keep queued; respect `Retry-After` header with jitter. **[DOC]** |
| **`500`–`504` / timeout / DNS error** | Transient push service or home uplink failure. | Exponential backoff with jitter (e.g., 30s, 2m, 10m, 30m, 1h), stopping once `now > due_at + max_lateness` or reminder is canceled/completed. **[INF]** |
| **`400`, `401`, `403`, `413`** | Sender bug (bad header, mismatched VAPID key, oversized payload). | Alert operator logs, **do not delete** subscription, halt retry loop for this malformed job. **[DOC]** |

### Subscription rotation and recovery
1. Handle `pushsubscriptionchange` inside the Service Worker: re-subscribe using `event.oldSubscription?.options ?? { userVisibleOnly: true, applicationServerKey }` and POST the new subscription (plus `oldEndpoint` if present) to `/api/push/subscriptions`. Because Chrome 138 sends **empty** `oldSubscription` and `newSubscription` on permission re-grant, always read `await self.registration.pushManager.getSubscription()` and send it. **[DOC][INF]**
2. **Do not rely solely on `pushsubscriptionchange`** (MDN BCD marks `safari_ios: false`, and network can be offline when it fires). On every app launch/visibility resume when online and `Notification.permission === 'granted'`, reconcile `pushManager.getSubscription()` against the server's last-known hash for that device. **[DOC][INF]**

---

## 6. Message sequence: acceptance vs. display

```text
+---------------+        +------------------+        +-------------------+        +------------------------+
| TodoWow Docker|        | Push Service     |        | OS Transport      |        | Device Browser / SW    |
| (Scheduler)   |        | (FCM/APNs/etc.)  |        | (Play Svcs / APNs)|        | (Chrome WebAPK / iOS)  |
+-------+-------+        +--------+---------+        +---------+---------+        +-----------+------------+
        |                         |                            |                              |
        | 1. Check DB: due?       |                            |                              |
        |    not done/canceled?   |                            |                              |
        | 2. Encrypt (RFC 8291)   |                            |                              |
        |    Sign VAPID (RFC 8292)|                            |                              |
        | 3. POST /push           |                            |                              |
        |    TTL, Urgency: high,  |                            |                              |
        |    Topic: <remIdHash>   |                            |                              |
        +------------------------>|                            |                              |
        |                         |                            |                              |
        | 4. HTTP 201 Created     |                            |                              |
        |<------------------------+  [BOUNDARY 1: ACCEPTED]    |                              |
        | (Server logs            |  (Not yet on device!)      |                              |
        |  push_accepted_at)      |                            |                              |
        |                         | 5. Store up to TTL;        |                              |
        |                         |    collapse by Topic       |                              |
        |                         |    Wait for device online  |                              |
        |                         +--------------------------->|                              |
        |                         |                            | 6. Subject to Doze,          |
        |                         |                            |    One UI Deep Sleep,        |
        |                         |                            |    Force Stop, Reboot        |
        |                         |                            +----------------------------->|
        |                         |                            |                              | 7. SW wakes (`push` event)
        |                         |                            |                              |    (iOS 18.4+ Declarative:
        |                         |                            |                              |     OS renders JSON directly)
        |                         |                            |                              | 8. Check local dedup ID
        |                         |                            |                              |    Show notification
        |                         |                            |                              |    (NEVER skip on iOS!)
        |                         |                            |                              | [BOUNDARY 2: DISPLAYED]
        |                         |                            |                              |    (DND/Focus/Silent/
        |                         |                            |                              |     Lock-screen redaction
        |                         |                            |                              |     still apply at OS UI)
        |                         |                            |                              |
        |                         |                            |                              | 9. Optional user tap
        |                         |                            |                              |    `notificationclick` ->
        |                         |                            |                              |    focus or openWindow(url)
        | 10. Optional app open / ack sync (if origin online)                                 |
        |<------------------------------------------------------------------------------------+
```

**Two hard boundaries to keep distinct in logs and UI:**
- **Boundary 1 (Push Service Acceptance):** Docker received HTTP `201`. Zero guarantee the phone is powered on, online, awake, or willing to wake Chrome. **[DOC]**
- **Boundary 2 (Device Display):** The Service Worker (or iOS Declarative engine) actually called `showNotification()`, and the OS decided whether to sound, vibrate, show on lock screen, or hide in Notification Center/DND. **[DOC]**

---

## 7. Android, Samsung One UI, and iOS OS behaviors

| Condition | Android Chrome / WebAPK (Galaxy S23 FE) | iOS Safari (Home Screen PWA) |
| --- | --- | --- |
| **Silent / Vibrate mode** | Notification appears silently/with vibration per OS ring mode and Chrome notification channel. | Delivered silently/with haptics per Focus/Ring switch. |
| **Focus / Do Not Disturb (DND)** | Heads-up banner, sound, and vibration suppressed unless user explicitly bypasses DND for the WebAPK/Chrome notification channel. | Suppressed or silenced per active Focus filter unless the Home Screen web app is added to Allowed Apps. |
| **Android Doze / Battery Saver** | Deferred to maintenance windows unless sent with `Urgency: high` (FCM high priority). Source: https://developer.android.com/training/monitoring-device-state/doze-standby. **[DOC]** | Low Power Mode can delay non-critical background fetches; standard APNs alerts still arrive when connected. |
| **App Standby Buckets** | `Active` / `Working Set` behave normally; infrequent use demotes an app to `Frequent` / `Rare` / `Restricted`. High-priority FCM pushes bypass most bucket blocks, though OEMs may still throttle background SW work. Source: https://developer.android.com/topic/performance/appstandby. **[DOC]** | N/A (managed by iOS jetsam/background throttling). |
| **Samsung One UI restrictions (critical for S23 FE)** | One UI can place **unused WebAPKs or Chrome** into **Sleeping apps** or **Deep sleeping apps** (`Settings -> Battery / Device care -> Background usage limits`). In Deep sleep, notifications stop until manual launch. Fix: put both **TodoWow WebAPK** and **Chrome** in **Never sleeping apps** and set Battery to **Unrestricted**. Source: https://dontkillmyapp.com/samsung. **[DOC]** | N/A. |
| **Force stop** | Manually force-stopping Chrome or the WebAPK puts Android package in stopped state; background delivery is blocked or heavily suppressed until manually launched again. **[DOC]** | Swiping the PWA up from the iOS App Switcher does not usually cancel APNs display, especially with Declarative Web Push. **[INF]** |
| **Reboot** | After reboot and first unlock (Play Services reconnects to FCM), queued high-TTL pushes resume **unless** Chrome/WebAPK was force-stopped before reboot. **[DOC]** | APNs delivers queued notifications after reboot/unlock and network reconnect. **[INF]** |
| **Duplicate delivery & click routing** | Use deterministic `notification_id` inside the payload + `tag: "rem-" + reminderId` (supported on Chrome Android `42+`). Keep `renotify: false` on updates unless intentionally re-alerting. Use `clients.matchAll({ type: 'window', includeUncontrolled: true })` to focus an existing PWA window and navigate, else `clients.openWindow(url)`. **[DOC][INF]** | `Notification.tag` has **no effect** on Safari/iOS (`webkit.org/b/258922`). Deduplicate inside SW using IndexedDB (for traditional SW pushes) and avoid resending unchanged reminders from the server. Declarative Web Push uses `"navigate"` directly. **[DOC][INF]** |
| **Lock-screen privacy** | Controlled by Android OS (`Sensitive notifications` / lock-screen content setting). Web Push cannot override OS redaction. Provide an optional TodoWow setting: **"Hide task text in notifications"** (sends generic `"1 reminder due"` payload). **[DOC][INF]** | Controlled by iOS `Settings -> Notifications -> Show Previews` (`Always` / `When Unlocked` / `Never`). Same optional generic-payload setting works cross-platform. **[DOC][INF]** |

---

## 8. Five distinct failure modes (keep separate)

Do **not** collapse these into "offline":

| Failure Mode | What works? | What breaks? | Expected TodoWow behavior |
| --- | --- | --- | --- |
| **1. Device offline** (airplane mode, dead zone) | Viewing/editing cached tasks in IndexedDB; capturing Instagram shares into local outbox. | Sync to Docker; receiving pushes (queued at FCM/APNs up to `TTL`). | Keep editing locally; show offline indicator; pushes deliver late when device reconnects (if within `TTL`). |
| **2. Home offline** (home ISP, power, or Docker down; phone has cellular/Wi-Fi) | Viewing/editing cached tasks on phone; capturing shares locally. | Sync to Docker; scheduler cannot **send** new pushes until home comes back. | Outbox queues edits; upon home recovery, scheduler catches up using the late-alert rule (Section 10). |
| **3. VPN disconnected** (only applies if accessing via private VPN/Tailscale instead of public Cloudflare route) | Public Cloudflare subdomain still works if enabled; otherwise same as home offline. | LAN/VPN-only endpoints or admin routes fail. | Keep main PWA/sync on the public Cloudflare HTTPS subdomain so VPN disconnect does not break phone sync or Web Push. **[INF]** |
| **4. Site down *after* push was sent** (push accepted `201` by FCM/APNs, then home/Nginx/Docker crashes before user taps) | Notification displays on phone normally (payload already encrypted inside push). | Tapping the notification tries to load `/task/:id` from an unreachable origin. | Service Worker serves the **cached offline app shell**, loads task from IndexedDB if synced, and shows "Offline / server unreachable" banner with cached data instead of a browser error page. |
| **5. Never-synced reminder** (user creates a task with a due reminder while phone is offline, and stays offline past due time) | Task exists safely in phone IndexedDB. | Docker scheduler never heard of it, so **zero push is ever sent** from home. | Explicitly display a badge/label on that task: *"Not yet synced — phone reminder won't fire while offline."* Optionally offer one-tap `.ics` export for critical offline reminders. |

---

## 9. Local scheduling, geofencing, and Instagram `share_target`

### Local scheduling and geofencing
- **No cross-platform local scheduled notifications in pure PWAs.** Notification Triggers API (`showTrigger`) is discontinued (`developer.chrome.com/docs/web-platform/notification-triggers`). `PeriodicSyncManager` is Chromium-only, engagement-throttled, and cannot fire exact alarms. **[DOC]**
- **No background geofencing in pure PWAs.** `navigator.geolocation.watchPosition()` only runs reliably in the foreground on mobile browsers; neither iOS WebKit nor Android Chrome exposes OS geofencing (`CLRegion` / `GeofencingClient`) to PWAs or Service Workers. Defer location-based reminders (if ever wanted) or explicitly mark them out of scope for web/PWA. **[DOC][INF]**

### Instagram sharing (`share_target`) and fallbacks
- **Android Chrome WebAPK (`share_target`):** Supported (`chrome_android 76+`, installed PWA only; https://developer.chrome.com/docs/capabilities/web-apis/web-share-target). **[DOC]**
  - **Mixed text + URL quirk on Android:** Android apps (including Instagram) frequently place the **caption text AND the URL together inside the `text` field**, leaving `url` empty or duplicated. Parse `title`, `text`, and `url` together with a regex extractor (`https?://...`), keep the full raw text as the task note, and extract the canonical URL separately for TodoWow's private Stash inbox check. **[DOC][INF]**
  - **Offline share capture:** Prefer `method: "GET"` for simple text/URL links (easy to route directly into the cached SPA shell `/share?title=...&text=...&url=...`), OR `method: "POST"` with `enctype: "multipart/form-data"` if files/screenshots are added later (intercepted in SW `fetch` -> saved to IndexedDB -> `Response.redirect('/inbox?shared=1', 303)`). Note: if sharing works via `GET`, verify URL length limits aren't exceeded by long captions and test cold-start behavior on S23 FE. **[DOC][INF]**
  - **Privacy:** Share captures default to the owner's **private** inbox/Stash flow unless the user explicitly assigns them to a shared project. Never leak duplicate status ("Already exists") to collaborators. **[DECISIONS.md]**
- **iOS Safari fallback (no `share_target`):**
  1. Provide a downloadable/documented **Apple Shortcut** marked "Show in Share Sheet" (accepts URLs and Text), URL-encoding the shared payload and opening `https://todowow.example.com/share?text=...&url=...`.
  2. Always keep an in-app **"Quick add / paste link"** input (also serves Wispr Flow dictation text!).
- **Desktop fallback:** Installed Chrome/Edge PWA supports `share_target` (`chrome 89+`), plus clipboard paste and optional bookmarklet. **[DOC][INF]**

---

## 10. Outage options comparison and late-alert rule

### Architecture comparison: surviving a home outage

| Option | Extra services? | Which data leaves the home? | Survives home outage for *sending* alerts? | Complexity & cost | Verdict |
| --- | --- | --- | --- | --- | --- |
| **A. Zero extra services** (Home Docker -> FCM/APNs/Autopush directly) | **None** | Encrypted push ciphertext (max 4 KB) + VAPID JWT + device push endpoint URL (FCM/APNs cannot read plaintext under RFC 8291; only HTTP metadata/timing/size visible to push vendor). Zero plaintext tasks, zero Stash data. | **No** (alerts wait until home is back online; *local edits* continue offline on every client). | Lowest cost, zero extra secrets/state/failure modes. | **RECOMMENDED.** Matches [DECISIONS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/DECISIONS.md). |
| **B. Separately hosted relay / mirror scheduler** (VPS / Cloudflare Worker + cron) | Yes (second host + DB + VAPID key copy) | Synced schedule metadata (reminder ID, due timestamp, target device subscriptions, **either** encrypted pre-built payloads **or** plaintext task titles if relay renders text) + collaborator mapping. Must strictly exclude private Stash inbox! | **Yes** (sends due reminders even when home is dark; tapping notification still needs offline shell). | Medium/high: second deployment, dual source-of-truth cancellation race, extra attack surface, secret replication (`VAPID_PRIVATE_KEY`), monthly cost. | Reject for v1. Revisit only if home outages routinely cause unacceptable missed alerts. |
| **C. OS-local options without native app** (`.ics` file export with `VALARM` per RFC 5545; `webcal://` on iOS) | None for `.ics` blob (server URL needed for live `webcal://`) | If imported into Google Calendar or iCloud Calendar, event title/time leaves the home to Google/Apple calendar sync. Local-only device calendar keeps it on-phone. | **Yes**, once manually exported/imported into native calendar. No two-way cancel/edit sync for static `.ics`. (`webcal://` is **not** natively handled on Android Chrome/Calendar; use `https://` download instead.) | Low code, high user friction (manual export per task). | Optional secondary helper ("Add to calendar (.ics)") for must-not-miss offline deadlines, not primary reminder engine. |

Calendar standard reference: RFC 5545 (iCalendar / `VALARM`): https://www.rfc-editor.org/info/rfc5545/. **[DOC]**

### Proposed rule for late, canceled, edited, or already-completed alerts

Because delayed alerts are accepted and home outages can cause a backlog when Docker restarts:

1. **Before sending (server scheduler gate):**
   - Re-query authoritative task/reminder state immediately before `POST` to push service.
   - If the task is **completed**, **deleted**, **canceled**, or **rescheduled to a future time**, **skip sending** and mark the scheduled reminder superseded.
   - Attach a monotonic `revision` integer, deterministic `reminder_id`, `due_at` ISO timestamp, and `Topic: base64url(sha256(reminder_id)[0..23])` (<= 32 chars) so edits/reschedules replace any queued offline push at FCM/APNs. **[DOC][INF]**
2. **Lateness window & digest (avoid thundering herd after home recovery):**
   - **`0` to `15 min` late:** Send normally with original title (`Urgency: high`).
   - **`15 min` to `24 hr` late:** Send with explicit prefix (`"Late reminder (was due 2:00 PM): ..."`), `Urgency: normal`.
   - **`> 24 hr` late:** Do **not** blast individual overdue pushes. Collapse into **one summary notification** (`"N overdue reminders from while server was offline"`) linking to Today/Overdue view. Set `TTL` on normal reminders to `86400`–`604800` (1–7 days) so dead-device alerts expire reasonably. **[INF]**
3. **After arrival on device (Service Worker `push` handler):**
   - **Never silently drop** a `push` event (`userVisibleOnly: true` / WebKit revocation risk). **[DOC]**
   - If the local IndexedDB copy *already knows* the exact `reminder_id` at `>= revision` is completed/canceled or was already displayed (`dedup` ring buffer of recent `notification_id`s), prefer replacing an existing notification (Android `tag`) or displaying a minimal non-intrusive update (`silent: true`, e.g., `"Reminders updated"`) — note on iOS Safari `Notification.tag` is ignored, so minimizing redundant sends *server-side* is the primary defense. **[DOC][INF]**
   - When the user clicks **Complete** or **Snooze** (Android/Desktop action buttons) while offline, write the mutation into the IndexedDB outbox, close the notification, and sync when online. Do not show a broken failure toast if the home server is temporarily down. **[INF]**

---

## 11. Reproducible real-device test cards (Galaxy S23 FE + Chrome)

> **Status: NOT RUN.** No real device was accessed during this research. Execute these cards on the target Galaxy S23 FE (record exact Android version, Samsung One UI version, and Chrome version on each run).

### Shared logging setup (for all cards)
- **Desktop USB debugging:** Enable Developer Options -> USB Debugging on S23 FE. Open `chrome://inspect/#devices` on desktop Chrome. Reference: https://developer.chrome.com/docs/devtools/remote-debugging/. **[DOC]**
- **Service Worker & FCM internals:** Open `chrome://serviceworker-internals` and `chrome://gcm-internals` via remote debugging/phone tab where accessible.
- **System logcat:**
  ```powershell
  adb logcat -s "gcm" "cr_BkgrdTaskJS" "PushMessaging"
  ```
- **Server log fields to record:** `reminder_id`, `revision`, `topic`, `ttl`, `urgency`, `sent_at`, `http_status`, `retry_count`, `retry_after`.
- **Keep separate in every result row:** `server_http_201` (accepted) vs `sw_push_received` vs `os_notification_displayed` vs `sound_or_vibrate`.

| Card | Scenario | Setup | Action | Observe & Logs | Pass Criteria |
| --- | --- | --- | --- | --- | --- |
| **T1** | **Installed WebAPK vs. Chrome tab parity** | Fresh origin on Cloudflare HTTPS subdomain. Clear prior site data. Test both Chrome tab and installed WebAPK. | Verify `beforeinstallprompt` fires; install WebAPK; trigger "Enable reminders" button (user gesture). Deny once in a separate test run, then re-grant via Android Settings. | Chrome DevTools Application tab, `Notification.permission`, Android App Info -> Notifications, `pushsubscriptionchange` listener log. | Tab and WebAPK both request permission only on tap. Denying shows clear settings recovery guidance (no crash/infinite prompt). Re-grant triggers subscription sync to server. |
| **T2** | **Samsung One UI battery restrictions** | Installed WebAPK. Note One UI `Background usage limits` state: (a) Default (`Optimized`), (b) Explicitly placed in **Sleeping / Deep sleeping**, (c) Both WebAPK & Chrome in **Never sleeping apps** + Battery **Unrestricted**. | Turn screen off, wait 15–30 min idle on battery, send test push with `Urgency: high` (`TTL: 3600`). Repeat for all 3 states. | Server `sent_at` + `http_status`, `adb logcat` timestamps, screen-on delivery delay. Record exact delta. | Document real delta per state. In state (c), notification displays promptly without opening app. Verify whether default state (a) delays or drops pushes. |
| **T3** | **Device offline -> reconnect** | S23 FE in Airplane Mode (Wi-Fi & cell off). Server online. | Schedule/send reminder (`TTL: 3600`, `Urgency: high`). Edit task offline in PWA. Wait 10 min. Disable Airplane Mode. Repeat with `TTL: 10` (short expiry). | Server `201` timestamp; `gcm-internals` reconnect; SW `push` timestamp; IndexedDB outbox sync log. | `TTL: 3600` push arrives late after reconnect; offline edit syncs cleanly without data loss. `TTL: 10` push expires and does **not** arrive. |
| **T4** | **Home offline & recovery backlog** | Phone online on cellular. Stop Docker container (or block Nginx upstream) for 20 min while 3 reminders come due (plus 1 completed on phone offline). | Restart Docker container; let phone sync; wait for scheduler catch-up. | Server catch-up logs, `revision` checks, notification tray count. | Completed-offline task suppresses push (or updates cleanly after sync). Late reminders follow the Section 10 lateness prefix/summary rule with zero crash. |
| **T5** | **Site down *after* push send** | Send push (`201` received on server, displayed on phone). Immediately stop Docker/Nginx upstream. | Tap the notification on phone (and separately test Android **Complete** action button). | SW `notificationclick` console log, network panel, IndexedDB outbox, displayed screen. | Tapping opens cached offline app shell (no browser `502`/offline error page) showing task or clear offline status. Action button queues mutation offline. |
| **T6** | **Never-synced reminder** | Put S23 FE in Airplane Mode. | Create new task with due time `+5 min` and reminder ON. Keep offline for 10 min. | Task row UI badge, IndexedDB record, server DB (confirm absent). | UI warns user that reminder is not yet synced and will not alert while offline. After reconnecting, task syncs and follows late-alert rule. |
| **T7** | **Force stop vs. reboot** | (a) Android App Info -> **Force stop** WebAPK and/or Chrome, send push while stopped. (b) Do *not* force stop; **reboot** phone, send push during reboot, then unlock after boot. | Observe tray before and after manual app launch. | `adb logcat`, server `201`, delivery timestamp before/after launch or unlock. | (a) Confirm whether force-stop blocks delivery until manual launch. (b) Queued push displays after reboot + unlock + reconnect without opening the app. |
| **T8** | **Silent mode, DND, Battery Saver** | Test separately with: (a) Vibrate/Mute, (b) Do Not Disturb ON (default rules), (c) Android Power saving mode ON. | Send high-urgency reminder in each mode with screen locked. | Tray presence, heads-up banner, sound/vibration, timestamp delay. | DND/Silent suppress sound as configured while still storing notification in tray. Power saving mode behavior recorded (delay vs immediate). |
| **T9** | **Duplicate delivery, `tag`, and action buttons** | Send two pushes with identical `reminder_id` + `tag` (`renotify: false`), then one updated push with higher `revision`. | Observe notification tray count; test tapping **Complete** and **Snooze** buttons while PWA is closed. | `registration.getNotifications()`, SW `push` & `notificationclick` logs, server mutation log. | Duplicate `tag` replaces instead of stacking. Updated revision updates body. Action buttons mutate state even on cold SW wake. |
| **T10** | **Instagram mixed text + URL `share_target`** | WebAPK installed. Test online + offline, cold start (app swiped away) + warm start. | From Instagram app, tap Share -> More -> TodoWow on (a) a Reel, (b) a post with long caption, (c) a copied link from Chrome. | Inspect incoming query params (`title`, `text`, `url`), parsed canonical URL, raw note text, IndexedDB inbox queue. | URL extracted accurately even when embedded inside `text`; caption preserved as note; offline shares persist in local inbox and sync later. Collaborator accounts cannot see inbox items. |
| **T11** | **Service worker update (`prompt` mode)** | Install v1 WebAPK, subscribe to push, create an unsynced offline edit. Deploy v2 (`sw.js`, hashed assets, `version.json`). | Resume app (`visibilitychange`), observe Reload prompt. Wait 5 s before clicking. Click Reload. Send push from server after Reload. | DevTools SW panel (`waiting` -> `activated`), IndexedDB outbox before/after, `pushManager.getSubscription()` endpoint before/after. | v1 stays coherent until Reload tap. Unsynced offline edit survives Reload intact. Push subscription remains identical and v2 displays the new push. |
| **T12** | **Lock-screen privacy** | (a) Android `Sensitive notifications` / hide content when locked ON. (b) TodoWow "Hide task text in notifications" setting ON. | Lock screen, send reminder containing synthetic secret text (`"Doctor visit 15:00"`). | Lock-screen photograph/observation before and after unlock. | Under (a), Android masks content until unlock. Under (b), plaintext never leaves Docker even if OS previews are set to Always. |

*(Optional later check when an iPhone is available: verify MDN BCD's `safari_ios: false` discrepancy on `notificationclick` and `pushsubscriptionchange`, verify Declarative Web Push `web_push: 8030` + `app_badge`, confirm `Notification.tag` does not replace on iOS, and test the iOS Shortcuts Share Sheet fallback.)*

---

## 12. Counterexamples and risks

1. **Counterexample to "zero extra services":** If the home ISP suffers a multi-hour outage or power cut while a critical deadline is due, Option A delivers zero alert until power returns. Option B (hosted relay) or manual `.ics` export would have notified the user. Acceptable only because [DECISIONS.md](file:///C:/Users/clash/Desktop/Codes/Web%20apps/todowow/docs/DECISIONS.md) explicitly prioritizes offline edits over a second alert service. **[INF]**
2. **Silent-push subscription death spiral on iOS:** A bug in a Service Worker `push` handler (e.g., unhandled exception before `showNotification()` or forgetting `event.waitUntil()`) causes WebKit to revoke the user's push subscription permanently until manual re-opt-in. Declarative Web Push (`web_push: 8030`) mitigates this on iOS 18.4+ because the OS renders the fallback JSON even if SW JS fails. **[DOC]**
3. **Samsung One UI silent failure:** Even with valid code, RFC-compliant headers, and HTTP `201` from FCM, Samsung One UI can silently deep-sleep an infrequently opened WebAPK. Users need an in-app troubleshooting hint for Galaxy phones pointing to *Never sleeping apps*. **[DOC][INF]**
4. **Cloudflare/Nginx stale `sw.js` pin:** Caching `/sw.js` at the edge freezes clients on old push/share handlers and breaks `prompt` updates (the exact risk mitigated by `version.json` in [pwaUpdate.ts](file:///C:/Users/clash/Desktop/Codes/Web%20apps/kri8r-os/kri8r-os/src/lib/pwaUpdate.ts)). **[OBS][INF]**
5. **Cross-platform `share_target` & privacy leak risk:** Collaborators must never see private Stash inbox entries or duplicate-detection states ("Already exists") via shared routes, service worker caches, or shared-device browser sessions. Always scope IndexedDB stores/caches by authenticated user ID and clear private caches on logout. **[INF]**
6. **Hard-reset wiping unsynced edits:** Blindly copying KRi8R OS's `hardReset()` (which clears persisted query cache) would destroy TodoWow offline edits if applied to the mutation outbox. Separate ephemeral query cache from the durable IndexedDB outbox. **[OBS][INF]**

---

## 13. Checks I could not perform

- No physical Galaxy S23 FE, Android emulator, or iPhone was accessed; all T1–T12 test cards are unexecuted.
- `raw.githubusercontent.com/mdn/browser-compat-data` timed out from PowerShell; used the live official MDN BCD API (`https://bcd.developer.mozilla.org/bcd/api/v0/current/`) instead (succeeded, `Last-Modified: 2026-12-28T00:57:15Z`).
- Did not inspect live Instagram Android app share Intent extras (field behavior documented via developer sources and must be verified in T10).
- Could not confirm exact current Chrome Android stable version number installed on the owner's S23 FE or exact Samsung One UI build on that device (One UI 7 / Android 15 or One UI 8 / Android 16).
- Did not inspect exact Declarative Web Push support status on Chromium or Firefox stable as of December 2026 (`[OPEN]`).
- Did not resolve the discrepancy between MDN BCD reporting `safari_ios: false` for `notificationclick_event` / `pushsubscriptionchange_event` and WebKit's iOS 16.4+ Web Push blog/real-world reports (`[OPEN]`).
- Did not test live Cloudflare/Nginx config or read any private TodoWow infrastructure, secrets, or prior research reports.
- `developer.chrome.com/docs/android/doze-and-app-standby`, `firebase.google.com/docs/cloud-messaging/concept-options`, and `web.dev/articles/notification-triggers` returned HTTP 404 during verification and were replaced by verified HTTP 200 URLs (`developer.android.com/training/monitoring-device-state/doze-standby`, `firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan`, and `developer.chrome.com/docs/web-platform/notification-triggers`).

---

## 14. Decisions that could change the plan

1. **Multi-hour outage tolerance:** If a missed deadline during a home power/ISP outage becomes unacceptable, revisit Option B (minimal encrypted-payload relay) or add one-tap `.ics` export for high-priority tasks.
2. **Lock-screen privacy default:** Decide whether TodoWow should default to sending real task titles in push payloads (relying on OS `Sensitive notifications` / `Show Previews`) or default to generic `"Reminder due"` text with an opt-in to show titles.
3. **Late-alert thresholds:** Confirm the proposed cutoffs (`<= 15 min` normal, `15 min–24 hr` marked late, `> 24 hr` single overdue summary) and default push `TTL` (1 day vs. 7 days).
4. **iOS collaborator priority:** If any collaborators use iPhone, decide whether to ship Declarative Web Push (`web_push: 8030` + `app_badge`) and a pre-built iOS Shortcut template from day one, or keep iOS best-effort with manual paste.
5. **Instagram share capture fields:** Decide whether v1 `share_target` uses `GET` (text + URL only, simplest offline routing) or `POST` `multipart/form-data` (adds screenshot/image sharing, requires SW `fetch` interception).
6. **Hard-reset behavior with unsynced edits:** Confirm that the "Download again" / recovery button blocks or warns when the IndexedDB outbox has unsynced edits rather than wiping them.
