# BetaChat — real-time chat app on Firebase

**BetaChat** is a free real-time chat app (web + Android) built with plain HTML, CSS and
JavaScript on top of Firebase Realtime Database. Message friends and groups, share
photos, voice notes and stories, and manage the whole community from a built-in
owner/admin dashboard. No build step: the folder is the app.

| | |
|---|---|
| **Live app** (main, production) | https://betachat.pages.dev |
| **Testing site** | https://betachatvt.pages.dev |
| **Download** | [Releases](../../releases) — `app-release.apk` (Android) or `betachat-web.zip` |
| **Source snapshot** | v188 · 1 January 2027 |
| **Project page** | https://arifin-beta.github.io/betachat/ |

Two Cloudflare Pages projects serve the same bundle:

- **`betachat` → `betachat.pages.dev`** is the **main / production** site. This is the address
  real users open. Only ship here when a build is ready for everyone.
- **`betachatvt` → `betachatvt.pages.dev`** is the **testing** site. Try a risky build here
  first, confirm it works, then deploy the same ZIP to `betachat`.

A release is only "live" once **both** projects carry it and the read-back hashes match.

## Features

- Real-time one-to-one and group chat on Firebase Realtime Database
- Per-chat draft autosave with clear saved, restored, and storage-unavailable feedback
- Stories, friends, username search and invite QR codes
- Photos, voice notes, polls, reactions and disappearing messages
- In-app + desktop notifications, and a help bot with optional AI answers
- Owner dashboard: usage charts, audit log, moderation, broadcast scheduling, bot settings
- Manage Users panel with responsive account cards, searchable status, and clearer action grouping
- Admin dashboard: reports, help requests and member lookup
- Installable PWA, plus an Android app built with Capacitor

---

## What's in this repo

```
index.html                 the whole UI shell (screens, sheets, panels)
css/style.css              base styles
css/theme.css              dark/light, accents, festive + birthday skins
css/owner-dashboard.css    owner dashboard
js/config.js               Firebase web config + API base resolution
js/app.js                  the app: auth, chats, groups, stories, presence, moderation
js/admin-ui.js             admin dashboard
js/owner-ui.js             owner dashboard
js/permissions.js          one capability table shared by UI and docs
js/audit-log.js            owner audit log
js/notify.js               in-app + desktop notifications
js/ui.js                   shared UI helpers
js/sanitize.js             output escaping
js/qrcode-lib.js           invite QR codes (bundled, no CDN)
js/voicenotes.js           voice notes
js/birthdays.js            birthday theme + wishes
js/anniversaries.js        anniversary cards
js/sparkline.js            dashboard mini-charts
sw.js                      service worker (installability + offline shell)
manifest.json              PWA manifest
icons/                     app icons
_worker.js                 Cloudflare Pages proxy to the functions host
database.rules.json        the real Firebase Realtime Database rules
```

## What is **not** in this repo

The serverless backend is deployed separately and is **not published here**. It is a
fixed set of functions (`media-sign`, `media-delete`, `media-migrate`, `bot-ai-reply`,
`send-notification`, `owner-tools`, `admin-block`, `link-preview`, and a few more) that
hold the Cloudinary and AI credentials. `_worker.js` is only a transport proxy — it
contains no secrets and performs no authorization by itself; every handler verifies the
caller's Firebase ID token.

A copy of this repo deployed on its own therefore gets the full chat experience
(auth, messages, groups, stories, presence, friends, moderation, owner panels that read
Firebase directly), while photo/file uploads, the AI bot's cloud answers and
push notifications stay unavailable until you point `js/config.js` at your own
functions host.

## Static asset caching

The web app is already served through Cloudflare Pages' global edge network. Most plain assets
(`css/*`, runtime `js/*`, `icons/*`) use release-versioned URLs such as `css/theme.css?v=162.0.0`.
`_worker.js` sends those exact versioned URLs with a one-year immutable cache policy, while
HTML, `sw.js`, `robots.txt`, unversioned files and API responses keep revalidation or
`no-store`. Bump the web version, `_worker.js` `ASSET_VERSION` and `sw.js` `CACHE_NAME`
together so a new release never reuses an old immutable URL.

### Speed & safety (v148)

- **On-demand heavy assets:** QR generator, owner dashboard presenter/CSS and the admin
  dashboard are loaded the first time they are opened, not on every page load. They stay
  in the service worker's runtime cache after first use.
- **Faster photo preview:** the lightbox opens on the already-downloaded chat thumbnail with
  a spinner, then swaps to a 1600px Cloudinary variant (an "Open original" link keeps the
  full upload one tap away).
- **Security headers:** the worker enforces a Content-Security-Policy allowlist plus HSTS,
  `nosniff`, `Referrer-Policy` and `Permissions-Policy` on every response, keeping
  `X-Frame-Options: DENY`.
- **In-app diagnostics:** Settings → About → **Report a problem** copies version, device,
  screen and recent technical errors (no message text, usernames or chat codes).

### App download & in-app updates (v149)

- **Web download link:** the sign-in screen and Settings → About → **Download Android app**
  point at the latest GitHub release asset
  (`releases/latest/download/app-release.apk`), so one click starts the APK download. Both
  links are hidden inside the Android app itself.
- **In-app update check (Android app only):** on launch and when the app returns to the
  foreground, it asks the GitHub Releases API for the latest release, compares that version
  with the installed app (`App.getInfo().version`) and — only when the newer release carries
  the `app-release.apk` asset — shows a dismissible update banner plus Settings → About →
  **Check for updates**. Tapping either opens the APK link in the phone's browser. Results
  are cached for 6 hours (failures for 15 minutes), and offline or failed checks never block
  the app. The website never calls the GitHub API.

### Google sign-in fix (v150)

- **Android "Continue with Google" fixed:** `nativeGoogleSignIn` wrapped the native
  Firebase ID token with `provider.credential(idToken)` on a `GoogleAuthProvider`
  instance, but `firebase-auth-compat` 10.12.2 exposes `credential()` only as the
  static `firebase.auth.GoogleAuthProvider.credential(idToken)`. Every native Google
  sign-in threw a `TypeError` and showed "We couldn't sign you in with Google on this
  device". The call now uses the static method; `tests/native-google-signin.cjs`
  models the real SDK shape (instance has no `credential`) so the regression cannot
  hide behind a mock again. The website popup flow is unchanged.

### Love skin polish (v151)

- **Love skin polish:** the romantic pass now also covers the sidebar search ribbon, filter chips, empty-state suggestion pills, sheet/modal headers with a gold hairline, and the login card (gold hairline + rose shadow + warm tab bar). Still scoped to `[data-skin="love"]`; no new animations, so reduced motion is respected. Web 151.0.0 / cache `betachat-shell-v151`; Android 151.0.0 / versionCode 13.

### Happy New Year skin (v152)

- **New Year skin:** a new festive skin, user-pickable from Settings and owner-forceable from the dashboard (everyone / selected users / off). Light is champagne cream & gold (`--t-accent #a3720d`, crimson bubbles); dark is New Year's-Eve navy & gold (`--t-accent #f2c14e`), with a party gradient/stripe and confetti in gold, crimson and white. Confetti fires on activation (`newyear` is not in `QUIET_SKINS`); brand suffix ` 🎆`, icons `🎆`/`🥂`. Web 152.0.0 / cache `betachat-shell-v152`; Android 152.0.0 / versionCode 14.

### Chat archive + per-chat password lock (v153)

- **Chat archive:** archive any chat from chat settings; it leaves the main list and its count and sits under an expandable `Archived (N)` heading at the bottom of the list. "Unarchive chat" restores it. Archived state is per account and per device (localStorage).
- **Per-chat password lock:** set a password (4+ characters, confirmed) from chat settings. A locked chat shows only the header and lock screen until the password is verified: messages are not loaded, no draft is restored, nothing is marked read, and sending, forwarding, queued sends, bot attachments and notifications are blocked while locked. Changing or removing the lock requires the current password. Only a salted PBKDF2-SHA256 hash (150,000 iterations, with an iterated SHA-256 fallback when WebCrypto is unavailable) is stored; the unlocked state is in memory only and relocks after reload or sign-out. Web 153.0.0 / cache `betachat-shell-v153`; Android 153.0.0 / versionCode 15.

### Private folder for locked chats (v156)

- **Private folder:** locked chats (those still behind their password gate) leave the main chat list entirely and collect under an expandable `Private (N)` heading at the bottom of the list, next to `Archived`. A phone-picker never sees the private chats, their names, previews, timestamps, unread dots or pending-request badges; they are hidden from the dm/group/unread/stories filters too. Unlocking a chat with its password brings it back into the main list for that session; reload or sign-out sends it back to the Private folder. The app badge counts no unread or pending-request signals from locked chats. Web 156.0.0 / cache `betachat-shell-v156`; Android 156.0.0 / versionCode 16.

### Long-chat UX bundle (v157)

- **Auto-load older:** scrolling to the top of a long chat pulls in the next older page automatically (guarded against double loads and scroll-restore re-entry); the "Load earlier messages" button still works.
- **New messages divider:** a "New messages" line sits above the first incoming message newer than the last-read stamp captured when the chat opened; sending your own message or closing the chat clears it.
- **Pinned chats:** pin/unpin any chat from chat settings; pinned chats sort to the top of the main list with a pin marker. Stored per account and per device in localStorage (no Firebase change).
- **Draft preview:** the chat list shows "Draft: …" for chats with a saved draft, refreshed shortly after typing.
- **Jump-to-latest count:** the jump button shows how many incoming messages arrived while scrolled up.
- **Long-chat rendering:** message rows use CSS `content-visibility: auto`, images stay lazy/async. Web 157.0.0 / cache `betachat-shell-v157`; Android 157.0.0 / versionCode 19.

### Reaction picker position fix (v158)

- **Fix:** the reaction emoji bar no longer opens in the top-left corner of the screen. The message click handler was hiding the action row before the picker measured the React button (rect 0x0), so the picker clamped to the screen margin. The row now stays visible until the picker has its position, and a zero-size anchor falls back to a centred position above the bottom of the screen. Web 158.0.0 / cache `betachat-shell-v158`; Android 158.0.0 / versionCode 20.

### WhatsApp-style tap-and-hold message menu (v159)

- **Tap and hold:** press and hold a message bubble for ~0.45s → the emoji reaction bar AND the message action row (React / Reply / Forward / Pin / Info / Edit / Delete) open together next to that message. Moving the finger (scroll/swipe) or lifting early cancels the hold; short tap, double-tap ❤️ and swipe-to-reply keep working. On desktop, right-click opens the same menu. Tapping outside or Escape closes it. Web 159.0.0 / cache `betachat-shell-v159`; Android 159.0.0 / versionCode 21.

### Chat tools bundle (v160)

- **Copy + multi-select:** long-press/⋯ menu has **Copy** (clipboard) and **Select**; selection mode shows a toolbar with count, **Forward** (multiple messages in order) and **Delete**.
- **Delete for me / Delete for everyone:** delete opens a choice; "Delete for me" hides the message locally per account + chat in localStorage (no Firebase change), "Delete for everyone" is offered only for your own messages/admins and marks the shared message deleted.
- **Media, links & docs:** chat settings row opens a gallery modal with Photos / Files / Links tabs built from loaded messages.
- **Jump to date:** chat settings row opens a date picker; jumps to the first message on that date (or the next available message after it) with highlight.
- **Voice message controls:** 1x / 1.5x / 2x speed button, waveform track with draggable seek bar/thumb and live time while playing.
- **Unread jump:** opening a chat with unread incoming messages scrolls to the "New messages" divider instead of the bottom. Web 160.0.0 / cache `betachat-shell-v160`; Android 160.0.0 / versionCode 22.

### Chat power tools (v161)

- **Chat export / backup:** chat settings **Export chat** or sidebar **Export all chats** downloads a local HTML / JSON / text file (device-only, no upload; inline media is noted, not embedded).
- **Message formatting:** compose toolbar (**Aa** in the + menu) wraps text as `**bold**`, `*italic*`, `~~strike~~`, `` `code` ``; rendered safely in bubbles.
- **Edit history:** local per-device record of who edited a message and when (old → new text), via the Edit history action or tapping "edited"; Message info shows the last edit detail.
- **Wallpaper + chat theme presets:** 12 wallpaper presets with labels/preview and 7 per-chat theme presets (accent + bubble colour), stored per chat.
- **Double-tap reaction:** choose which of the six emojis a quick double-tap sends (default ❤️).
- **Search improvements:** date range (from/to), has: link / image / file / voice / video filter, and results jump + flash on the first match.
- **Per-chat notification controls:** All / Mentions only / Muted, plus separate sound and vibration toggles for each chat. Web 161.0.0 / cache `betachat-shell-v161`; Android 161.0.0 / versionCode 23.

### Mobile Chrome keyboard stability (v181)

- **Viewport:** `<meta name="viewport">` now includes `interactive-widget=resizes-content`, so Chrome on Android resizes the page itself for the software keyboard instead of only shrinking the visual viewport and panning the focused composer.
- **No pan/zoom feedback loop:** `setupVisualViewport` reacts only to `visualViewport.resize` and window resize — never to `visualViewport.scroll` (pan offsets during keyboard animation or pinch panning). While pinch-zoomed it no longer resizes the app container, and the tracked height is rounded to whole pixels so fractional animation frames cannot toggle the root style.
- **Scroll pinning:** a single helper `pinMessagesToLatestSoon()` defers bottom-pinning to one rAF, coalesces repeated resize observations, skips the write when the list is already at the bottom, and never yanks a reader who scrolled up. `ResizeObserver` no longer writes `scrollTop` synchronously inside its callback.
- **Release:** Web 181.0.0 / cache `betachat-shell-v181`; Android 181.0.0 / versionCode 43.

### Hardening + polish + long-thread windowing (v180)

- **Account switch cleanup:** sign-out clears delivery backfill queue/timers, `firstSnapshotDeliverySeen`, `deliveredLogged` and the unread count cache so a second account in the same tab starts clean.
- **Mobile composer keyboard hardening:** `autosizeDraft()` skips during IME composition, only resizes when the height changes, and `setupVisualViewport` throttles to one rAF + writes only changed CSS vars (no style/layout loop while the keyboard animates).
- **Multi-tab presence:** visible tabs register a short localStorage heartbeat; hiding one tab only writes "offline" when no other visible tab in this browser exists.
- **Caps Lock hint layout stable:** the hint line reserves its height (`visibility` toggle) so showing it on desktop no longer moves the login card.
- **Delivery backfill:** skips messages already covered by the read watermark (no wasted DB writes).
- **Password modal:** live strength meter + "Passwords match / don't match yet" feedback.
- **Remember username:** sign-in checkbox prefills the username next time on this device — password is never stored.
- **Polish:** empty/search states, unread badge pop animation (disabled for reduced motion).
- **Settings → Clear cache & reload:** clears Cache Storage + service workers (keeps localStorage chats/drafts/prefs) and reloads.
- **Message info:** shows a short message ID with a Copy ID button.
- **Long threads (1000+):** windowed message rendering keeps only a 160-row slice in the DOM with top/bottom spacers for threads over 260 loaded messages; scrolling shifts the window with scroll anchoring; disabled during search, selection, editing, or audio playback.
- **Release:** Web 180.0.0 / cache `betachat-shell-v180`; Android 180.0.0 / versionCode 42.

### Filter row with unread count badge (v179)

- **Fix:** with unread messages the Unread chip grows by its count badge, which pushed the six-chip filter row past the sidebar again at 1280px, 1024/900px and 360/320px. Tightened row gap/padding (3px / 4px 8px 10px), chip padding (7px 4px), compact chip-count badge (margin 3px, padding 1px 4px) and the mid-width / narrow-phone rules. Verified with badge visible ("9+" and "99+") at 320, 360, 390, 721, 900, 1024, 1280px — scrollWidth == clientWidth.
- **Release:** Web 179.0.0 / cache `betachat-shell-v179`; Android 179.0.0 / versionCode 41.

### Mobile keyboard fix (v178)

- **Fix:** `wireCapsLockHint` now only attaches on devices with a fine pointer (physical keyboard) and only toggles the hint when the Caps Lock state actually changes. Mobile virtual keyboards have no Caps Lock and some reported a shifting modifier state, which toggled the hint on every key and made the login/account-password layout jump — which could dismiss the on-screen keyboard. Touch keyboards are untouched now.
- **Release:** Web 178.0.0 / cache `betachat-shell-v178`; Android 178.0.0 / versionCode 40.

### Presence visibility + delivery backfill (v177)

- **Presence:** `setupPresence` now tracks the live connection and writes "online" only when `document.visibilityState !== "hidden"`; a `visibilitychange` listener flips presence offline/online as the tab is hidden/shown, so a backgrounded or phone-locked tab no longer shows a misleading green online next to single-tick messages.
- **Delivery backfill:** new `scheduleDeliveryBackfill` / `pumpDeliveryBackfill` reads the last 40 messages plus the existing `deliveries/$code/$me` map, and writes all missing incoming message ids in one batched `update(patch)` (debounced per chat, two concurrent lookups, skips Bot chats / already-read chats / own / deleted / system / placeholder). New activity triggers a 150ms backfill; first snapshot keeps the 700ms delay.
- **Caps Lock hint:** password fields (login, signup, Set/Change password modal) show "Caps Lock is on" while Caps Lock is active.
- **Settings row scope:** the Set/Change password row now shows only for Google-linked accounts; ordinary username+password accounts use Forgot password.
- **Tests:** `tests/message-receipts-info.cjs` updated for the backfill queue (static + VM test) and presence visibility.
- **Release:** Web 177.0.0 / cache `betachat-shell-v177`; Android 177.0.0 / versionCode 39.

### Google account password + login polish (v176)

- **Google users can set a password:** Settings → Account → **Set password** links an email/password sign-in to the Google account (`linkWithCredential`), so the same account can then sign in with username or email + password too. If a password is already linked the row becomes **Change password** (`updatePassword`). Requires a recent Google sign-in (Firebase rule); errors explain that.
- **Login hint:** under Forgot password, "Signed up with Google? Continue with Google, or set a password in Settings to also sign in here."
- **Polish:** icon fields center their icon correctly (wrapper owns the bottom gap, input margin removed); "or" divider spacing equalized (16px top/bottom); `text-wrap: pretty` on login copy, `balance` on the card heading; Bricolage Grotesque fallback is sans-serif everywhere.
- **Release:** Web 176.0.0 / cache `betachat-shell-v176`; Android 176.0.0 / versionCode 38.

### Unread badge race fix (v175)

- **Fix:** opening a chat no longer leaves the unread count badge on that row. Three guards: `applyUnreadCountToRow` checks live viewing/read state before painting a badge; `fetchUnreadMsgCountsFor` drops a count whose read/activity stamp changed while it was loading; the `reads/...` listener only accepts newer server watermarks so a late snapshot cannot roll back the optimistic read stamp. The unread total/badge/title also exclude the chat being viewed.
- **Release:** Web 175.0.0 / cache `betachat-shell-v175`; Android 175.0.0 / versionCode 37.

### Conversation filter row fits six chips (v174)

- **Fix:** after Pinned was added in v172, the six sidebar filters (All / Chats / Groups / Unread / Pinned / Stories) overflowed the 360px sidebar and clipped "Stories" at 1280px, and again in the 318px mid-width sidebar. Tightened chip padding/gaps and added mid-width + narrow-phone rules so all six fit with no horizontal scroll at 320–1440px.
- **Release:** Web 174.0.0 / cache `betachat-shell-v174`; Android 174.0.0 / versionCode 36.

### Fresh typography + calmer surfaces (v173)

- **New type pairing:** Bricolage Grotesque for brand, headings and the login hero; Onest for all UI copy. Replaces the overused Inter + Fraunces pairing and drops the italic-serif hero.
- **Login cleanup:** removed the "YOUR PEOPLE, ONE PLACE" eyebrow chip (login + splash) and the dotted grid behind the login screen; the soft corner glows stay.
- **Thread surface:** the chat thread's dotted grid became a quiet top wash, so no decorative grid backgrounds remain.
- **Release:** Web 173.0.0 / cache `betachat-shell-v173`; Android 173.0.0 / versionCode 35. Verified with `impeccable detect` (0 anti-patterns, 0 advisories).

### Smart app lock + unread fix (v172)

- **Complaint fixed:** switching tabs/windows no longer asks for the app PIN right away. The PIN system and lock screen are unchanged — only *when* it locks is smarter.
- **WhatsApp-style inactivity lock:** BetaChat locks after a period without interaction (pointer/touch/key/wheel), default **15 minutes**. Returning to the tab within that window stays unlocked; coming back after it (or staying idle in the foreground past the timer) shows the PIN screen.
- **User chooses the time:** new Settings row **Auto-lock after** cycles `Immediately · 1 min · 5 min · 15 min · 30 min · 1 hour` (stored as `betachat-weblock-timeout`, default 15 min when unset/invalid). `Immediately` locks as soon as the tab is hidden. The chosen timeout is included in Settings export/import; the PIN hash is never exported.
- Removed the instant `window.blur` lock and the instant return-from-hidden lock; the background timer arms the lock for the remaining timeout while the tab is hidden.
- **Unread badge stuck fix:** markRead/markAllChatsAsRead now write a read watermark = `max(Date.now(), lastActivity, newest message ts) + 1` (client number, rules only check owner) instead of bare server timestamp. A sender device clock running ahead of server time could make `lastActivity > read` forever, leaving old already-seen messages counted unread; the chat currently open in a visible tab is also excluded from unread counts/badges and tab-title total.
- Web stays 172.0.0 / cache `betachat-shell-v172`; Android 172.0.0 / versionCode 34. `tests/chat-v164-features.cjs` extended for the inactivity logic; `tests/v172-polish.cjs` covers the unread watermark fix.

### Polish round: unread numbers, outbox retry all, chat swipe, shortcuts (v172)

- **Per-chat unread numbers + tab title total:** unread chat rows show a numeric badge (last 40 messages counted, 99+ cap) alongside the dot; the browser tab title shows the total unread messages across chats (falls back to unread chat count until counts load). Counts are cached per `lastRead:lastActivity` stamp, so re-renders do not refetch.
- **Outbox Retry all + auto-retry timer:** the Outbox panel header shows a **Retry all** button when anything failed and a live `auto-retry Ns` countdown; every 20s while online, failed items move back to the queue and drain.
- **Chat row swipe (touch/pen):** swipe a chat row left to toggle mute, right to toggle pin (64px horizontal threshold, ignores vertical scrolls and mouse).
- **Lightbox Save:** a **Save** link downloads the currently shown photo (`download` attribute, filename `betachat-photo-N`), next to Open original.
- **Settings export / import (JSON):** Settings → More settings → Export settings writes a JSON file of design + notification preferences only (theme, accent, skin, muted chats, silent hours, pins, folders, voice speed, …); Import settings merges whitelisted keys and reloads. Device ids, drafts, hidden messages, edit history and app-lock hashes are never exported.
- **`?` keyboard shortcuts modal:** press `?` (or Settings → Keyboard shortcuts) for the list; `Ctrl/Cmd+F` now focuses the in-chat search.
- **Undo toast for delete-for-me:** deleting a message for yourself shows an **Undo** action that restores it locally.
- **Pinned filter chip:** new Pinned chip next to Unread filters the chat list to pinned chats (with its own empty state).
- **Story hold-to-pause:** holding a finger on a story pauses the auto-advance timer; releasing resumes the remaining time.
- **Accessibility:** all `.icon-btn` buttons now have `aria-label`s (6 missing ones added) and a global `:focus-visible` ring.
- Web 172.0.0 / cache `betachat-shell-v172`; Android 172.0.0 / versionCode 34; new `tests/v172-polish.cjs` (static + VM behaviour tests) added to the release suite.
- Already present before v172 and kept (no work needed): per-chat draft save, jump-to-latest pill with unseen count, "New messages" divider, reply quote "View in chat" jump, lightbox swipe, message search, voice-note playback speed, scheduled messages.
- **Deferred (needs backend / higher risk):** true virtualized 1000+ message list; server-side Firebase refresh-token revoke (Admin SDK / Cloud Function); FCM push notifications (needs backend).

### Chat flags, outbox retry & story swipe (v171)

- **Chat list flags:** muted chats show a small bell-off icon next to the name; chats inside silent hours show a small moon icon (unlocked/visible rows only).
- **Outbox per-message Retry:** failed Outbox rows now have a **Retry** button that re-queues that message and sends it right away when online.
- **Story swipe:** swipe left / right on the story content to move to the next / previous story (touch/pen).
- Web 171.0.0 / cache `betachat-shell-v171`; Android 171.0.0 / versionCode 33; `tests/v170-quickwins.cjs` extended.

### Quick-wins round (v170)

- **Per-device Sign out:** every other device row in Active devices has a **Sign out** button — writes a kick signal for that device id (`kicked[id]`); that device signs itself out on its next sync (handled once, clears marker).
- **About version + What's new:** Settings → About shows a "BetaChat v170" badge and a **What's new** button with recent release highlights.
- **Unread chip count + Mark all read:** the Unread filter chip shows the count of unread chats (tab title `(N) BetaChat`); **Mark all read** appears in the chat-list heading and marks every unlocked chat read (locked chats stay unread).
- **Screen-reader announcements:** new incoming messages in the open chat are announced politely via an `aria-live` region.
- **Settings search:** a search box at the top of Settings filters rows live (matching rows inside "More settings" appear too).
- **Lightbox zoom:** double-click / double-tap a photo to zoom around the tapped point (resets on photo change); hint updated.
- **Guided "Try it":** onboarding gets a "Try the basics" button → a checklist card ticks Open any chat, Long-press/right-click a message, Press `/` to search — all done shows "You're ready".
- **Outbox panel:** offline/failed messages appear in a floating Outbox list (text, chat, Remove); connection banner Retry still sends them.
- **Polish:** story items lift on desktop hover, story reaction buttons get press feedback.
- **Deferred (needs backend / higher risk):** true virtualized 1000+ message list and server-side Firebase refresh-token revoke (Admin SDK / Cloud Function); per-device sign out is client-side (device signs out on next sync).
- Web 170.0.0 / cache `betachat-shell-v170`; Android 170.0.0 / versionCode 32; new `tests/v170-quickwins.cjs` + updated chat-v164 tests.

### Active devices labels, heartbeat & paste guards (v169)

- **Readable device labels:** Active devices now shows the browser + OS per device ("Chrome · Windows", "Chrome · Android", "Safari · iOS") instead of a generic "Web browser", with phone vs laptop icons matching; entries refresh on each boot and when the modal opens.
- **Last-seen heartbeat:** while the app is in use, the device's `lastSeen` refreshes at most once every 5 minutes (visibility → visible), so Active devices reflects recent activity.
- **Safer paste/drop:** dropped or pasted files now respect the same gates as the composer — locked chats must be unlocked first, read-only announcement channels only accept admin posts, and blocked/suspended accounts can't send files.
- Web 169.0.0 / cache `betachat-shell-v169`; Android 169.0.0 / versionCode 31.

### Active devices fix (v168)

- **Bug fixed:** Active devices showed only one device even after signing in on three places — the device registry was keyed by the account (`myKey()`), so every device overwrote the same entry. Each browser/install now gets its own stable device id (`betachat-device-id`), entries keep `id + key + name + platform + lastSeen`, and when a remote prefs sync overwrites the registry this device re-adds itself automatically (`ensureThisDeviceInRegistry`) and pushes the merged list.
- **Sign out all devices:** removes only this device's entry from the registry (other devices stay listed until they sign back in) and still signs out every device via the `signoutAllAt` signal.
- Legacy pre-v168 entries (no id) are adopted on first register, so existing installs upgrade cleanly.
- Web 168.0.0 / cache `betachat-shell-v168`; Android 168.0.0 / versionCode 30; `tests/chat-v164-features.cjs` updated (per-device id, second device row, remote-overwrite ensure, sign-out-all).

### Composer file paste/drop, unread tab title & a11y polish (v167)

- **Paste to send:** paste an image or file from the clipboard into the composer while a chat is open → it sends to that chat with your draft text as the caption.
- **Drag & drop to send:** drag files onto the open chat → a dashed "Drop to send" overlay appears; dropping routes images/videos/files like the + menu. Desktop-first, touch devices unaffected.
- **Unread count in the tab title:** the browser tab shows "(3) BetaChat" while unlocked chats have unread messages, and returns to "BetaChat" when caught up.
- **Accessibility:** the active chat row gets `aria-current="true"` so screen readers announce the open conversation.
- **UI arrows & native controls:** every settings-row chevron (`›`, `⌄`, `↗`) is now an SVG icon from the sprite (toggle chevrons rotate 90°→270° smoothly); `color-scheme` plus root scrollbar colours follow dark/light so native controls and scrollbars match the theme.
- Web 167.0.0 / cache `betachat-shell-v167`; Android 167.0.0 / versionCode 29; `tests/ux-v165.cjs` extended (drop routing VM test + static gates).

### Fresh timestamps, system theme & polish (v166)

- **Follows the OS colour scheme on first visit:** with no saved theme choice the app now opens in light mode when the system prefers light (`prefers-color-scheme: light`) and dark otherwise; a saved choice, manual toggle and auto dark mode still win. The browser `theme-color` meta follows the active theme.
- **Fresh timestamps:** chat-list relative times ("2m", "Yesterday") refresh every minute while the app is open, and chat-list + message timestamps show the full local date/time on hover (title tooltip).
- **Desktop lightbox hint:** an "← → move · Esc close" pill appears while browsing a multi-photo gallery, matching the story viewer hint.
- **SVG toast icons + bubble timer icon:** toast marks use the icon sprite (check / alert / info); the "disappears automatically" timer uses the SVG timer icon.
- Web 166.0.0 / cache `betachat-shell-v166`; Android 166.0.0 / versionCode 28; `tests/ux-v165.cjs` and `tests/time-labels.cjs` updated.

### UX polish round (v165)

- **Chat info declutter:** the in-chat settings sheet keeps the core actions up front (wallpaper, mute, pin, archive, lock, search, media, members, invite, group admin) and folds the rest (disappearing, per-chat notifications/sound/vibration/silent hours, folders, pinned note, group announcement, member activity, sounds & vibration, export, jump to date, double-tap reaction, invite QR) under a rotating **More options** toggle; Escape collapses it.
- **Onboarding gestures step:** the welcome tour adds a 4th numbered step covering long-press/right-click message actions, swipe-to-reply, double-tap reaction and the `/` search shortcut.
- **Toasts upgraded:** identical messages bump the visible toast instead of stacking clones, the stack is capped at 3, and any toast can be tapped to dismiss.
- **Keyboard shortcut:** press `/` to jump to chat search (ignored while typing or when a modal is open); `Escape` clears or blurs the search.
- **Small touches:** themed text selection, balanced headings, kbd style for shortcut hints.
- **Chat list quick pin (desktop):** hovering or focusing a chat row reveals a pin button in the top-right corner (replaces the timestamp while hovered); it toggles pin with a toast. Touch devices keep long-press bulk actions.
- **Chat info summary card + profile editor polish:** the chat info header becomes a rounded tokenized card behind the avatar/name/meta; the profile editor gets uppercase section labels, a roomier avatar card and clearer button spacing.
- **Story viewer keyboard hint:** a subtle "← → move · Esc close" pill appears on desktop while viewing stories; the empty conversation card gains a subtle gesture tip line.
- **Unified SVG icon system:** every emoji icon in Settings, Chat info, onboarding, the pinned marker, the quick-pin button, the schedule button, device rows and the download links is replaced by a self-hosted inline-SVG symbol sprite (~55 clean 24px line icons, stroke `currentColor`) that inherits theme and accent colours; theme and notification toggles swap SVG sun/moon and bell/bell-off live.
- Tests: new `tests/ux-v165.cjs`; web 165.0.0 / cache `betachat-shell-v165`; Android 165.0.0 / versionCode 27.

### Security polish, declutter & onboarding (v164)

- **Locked-chat copy protection:** locked chats hide Copy / Select / Forward in the message action row and block `copyMessageText`, selection mode and the forward picker until the chat is unlocked.
- **Native screenshot block:** the Android app sets `FLAG_SECURE` through a local Capacitor `ScreenGuard` plugin (`ScreenGuardPlugin.java`), toggled from Settings → Block screenshots (native-only row, default on). The website hides the row and never calls the plugin.
- **Active devices & sign out all:** a small device registry (`betachat-devices-<myKey>`) rides inside the existing `userPrefs/<myKey>` JSON, so no Firebase rule change is needed. Settings → Active devices lists devices and "Sign out all devices" writes a `signoutAllAt` signal that signs every device out on its next sync.
- **Scheduled messages viewer:** Settings → Scheduled messages lists upcoming scheduled messages with a Cancel button, and the row shows how many are queued.
- **Settings declutter:** sidebar Settings keeps the common rows up front and folds the rest (skins, accent, style, compact list, auto dark, mention keywords, auto-lock timeout, lock all, scheduled messages, export) under a **More settings** toggle.
- **First-run onboarding:** a short "Welcome to BetaChat" card (chats & groups, privacy, multi-device settings) shows once per device and can be reopened from Settings → **How BetaChat works**.
- **Design tokens + tests:** shared `--bc-radius-*` / `--bc-space-*` tokens added for the new components; `tests/chat-v164-features.cjs` covers all of the above. Web 164.0.0 / cache `betachat-shell-v164`; Android 164.0.0 / versionCode 26.
- **UI polish:** consistent motion/transition states with `prefers-reduced-motion` support, a subtle accent focus ring on the composer, unread-row emphasis in the chat list, thin themed scrollbars, a soft modal entrance, and icon tiles + step numbers for the device and onboarding cards.
- **Web app lock (PIN):** Settings → **App lock (PIN)** stores a salted PBKDF2 hash on the device (never the PIN itself). The app locks on reload and automatically when the tab goes to the background or the window loses focus, and unlocks with a 4–6 digit PIN.
- **Loading skeletons + empty states:** the chat list and message thread show shimmer skeletons while the first data arrives, and the empty chat list / empty conversation now render friendly icon cards instead of a single line of text.
- **Smoothness pass:** every blocking `window.alert()` pop-up became a non-blocking toast, the **More settings** chevron rotates smoothly, a wrong PIN shakes the lock card (typing clears the error), the lock screen freezes page scroll and traps Tab between PIN field and Unlock, and chat rows / cards / onboarding steps fade in gently.

### Multi-device preference sync (v163)

- **Synced preferences:** pins + manual pin order, archived chats, hidden chats (delete for me), per-chat themes/custom accents/notification mode/sound/vibration/silent hours, wallpaper presets, folders + chat folder assignment, mention keywords, voice speed per chat, text size, compact list, theme and auto-dark. Stored as a JSON string under `userPrefs/<myKey>` in Firebase Realtime Database and applied live on every signed-in device.
- **Rule deployed:** `database.rules.json` `userPrefs/$key` (read: own uid or owner/admin; write: own uid only; validate string ≤ 200,000 chars) — published to the live `betachat-v2` Realtime Database.
- **Safety details:** custom uploaded wallpapers (large base64 images) stay device-local; the synced JSON is kept under 45,000 chars by trimming the largest values; the first remote value merges settings this device already had, later remote values are authoritative (unpin/reset/delete propagate); applying remote prefs does not echo a write back. Web 163.0.0 / cache `betachat-shell-v163`; Android 163.0.0 / versionCode 25.

### Chat management, accessibility & scroll fix (v162)

- **Chat list bulk actions:** long-press (or right-click) a chat row to enter selection mode; toolbar with Pin, Archive, Mute, Delete for me (local-only) and Cancel.
- **Text size & compact list:** sidebar Settings -> Text size (Small / Medium / Large) and Compact chat list (On / Off), saved per device.
- **Voice upgrades:** recording pause/resume, swipe up on the recording strip to cancel, resume last playback position per voice message, per-chat playback speed memory (1x / 1.5x / 2x).
- **Notification extras:** custom mention keywords (Mentions only alerts on @name or any keyword), per-chat silent hours (e.g. 22:00-07:00), and an in-app Reply banner that opens the chat with the composer ready.
- **Lock timeout & Lock all:** auto-relock locked chats after 1 / 5 / 15 minutes in the background; one-tap "Lock all chats now" in sidebar Settings.
- **Search navigation:** result count and Previous / Next buttons that scroll to and flash each match.
- **Folders & pin order:** default Family / Study / Work folders (plus new custom folders), folder filter chips, assign a chat to a folder from chat settings, drag pinned chats to reorder.
- **Reply/forward threading:** quoted preview shows the original message time and a "View in chat" hint.
- **Media:** lightbox gallery browse with prev/next, swipe and keyboard arrows; Download all in the gallery; Load full history to fetch media from all older pages.
- **Scheduling & notes:** schedule a message locally (HH:MM or YYYY-MM-DD HH:MM, sent while the app is open) and a local pinned note banner per chat.
- **Group tools:** local group announcement banner, member activity summary (loaded messages), Approve all for join requests.
- **Theme engine:** per-chat custom accent colour, auto dark mode by time (7 PM-7 AM), 18 wallpaper presets, and upload preview crop with zoom + top/center/bottom position.
- **Long-chat scroll fix:** removed content-visibility placeholder heights on message rows, disabled browser scroll anchoring in the message list, restricted auto-load-older to real user scrolls, and re-pin the bottom after layout; fixes the chat jumping up on incoming messages in long chats (700+ messages) on mobile and laptop.
- **Multi-device sync (prepared, rules pending):** client sync code for preferences under `userPrefs/<key>` and the rule added to `database.rules.json`; live syncing starts only after the rules are deployed in Firebase, until then settings stay local per device. Web 162.0.0 / cache `betachat-shell-v162`; Android 162.0.0 / versionCode 24.

## Run it locally

```bash
python -m http.server 8080
# → http://localhost:8080
```

Opening `index.html` straight from disk (`file://`) will not work — Firebase auth and
the service worker both need a real origin.

`js/config.js` picks the API base from the hostname:

- `*.pages.dev` → `/api` (Cloudflare Pages Functions)
- anything else → `/.netlify/functions`

Override it before `js/config.js` loads if you host somewhere else:

```html
<script>window.BC_CONFIG = { apiBase: "https://example.com/api" };</script>
```

## Deploy your own copy

1. Drag this folder onto **Cloudflare Pages** (direct upload) or **Netlify Drop**.
2. Open the Firebase console → **Realtime Database → Rules** and paste
   `database.rules.json`. Never run in test mode: the default `auth != null` rules let
   any signed-in visitor rewrite other people's data.
3. Authentication → Sign-in method → enable **Email/Password** (and Google, if you want it).

## About the Firebase config in `js/config.js`

Those keys are **public by design** — every Firebase web app ships them to the browser.
They do not grant access on their own. The actual security boundary is:

1. `database.rules.json` (this repo) — per-path read/write rules, owner/admin checks
   resolved from `ownerUids`/`ownerKeys`, validation on message shape and size.
2. Firebase Authentication — passwords are never handled by this code.
3. Recommended extras: **App Check** (attestation for web + Android) and an API-key
   HTTP-referrer restriction in Google Cloud Console.

Owner identity is **not** decided by `js/app.js`. The rules read `ownerUids` and
`ownerKeys` from the database, so a crafted username cannot promote anyone.

## Building the Android app

`.github/workflows/release.yml` builds both artifacts on every push:

- **`betachat-web.zip`** — the deployable site, byte-for-byte what is served.
- **`app-debug.apk`** — a Capacitor 7 shell with `androidScheme: https` and
  `CapacitorHttp` enabled, so cross-origin calls to the functions host skip CORS.

The APK build injects `js/native-config.js` before `js/config.js`. On the web that file
is never loaded; inside the app it pins the absolute API base, because the WebView origin
is `https://localhost` and neither hostname branch would resolve.

Pushing a `v*` tag publishes a release with both files attached:

```bash
git tag v110 && git push origin v110
```

**Debug builds are signed with the throwaway Android debug key** — fine for sideloading
and testing, not acceptable for a Play Store release. A release build needs your own
keystore, kept out of this repo.

## Known limits

- Anyone with a group's invite code can join it.
- Invite codes and QR links are shared room keys, not per-person invitations.
- Disappearing messages are a client-side convenience, not a cryptographic guarantee.
- The free Firebase plan caps simultaneous connections and monthly transfer.

## FAQ

**Is BetaChat free?** Yes. The web app runs in any modern browser and the Android build
is free to download from the [Releases](../../releases) page.

**How do I install BetaChat on Android?** Download `app-debug.apk` from the latest
release, open it on the phone and allow installing from unknown sources when asked.
The APK is a debug-signed build meant for sideloading and testing.

**Which technologies does BetaChat use?** HTML, CSS and JavaScript with the Firebase
compat SDK (10.12), Firebase Realtime Database, Firebase Authentication, a service
worker for the installable PWA, Cloudflare Pages for hosting, and Capacitor 7 for the
Android build.

**Is the source code open?** The source is published here so people can read it and
download the app for personal use. Redistribution or hosting it as a competing service is
not permitted — see [LICENSE](LICENSE).

**Where do I report a problem?** Open an issue in this repository.

## Rights

© Ahsanul Arifin. Published for transparency, review and personal use.
No license is granted for redistribution, resale, or hosting as a competing service.
Third-party components keep their own licenses (bundled QR library, Firebase SDK from
Google's CDN).
