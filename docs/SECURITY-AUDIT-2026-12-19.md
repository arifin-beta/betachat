# BetaChat security audit — 19 December 2026

## Scope

Bug hunt of the live BetaChat web app (`https://betachat.pages.dev/`, v111) focused on security and correctness. Reviewed:

- Client-side JavaScript (14 files under `js/`): sanitization, XSS sinks, randomness, auth flow.
- Firebase Realtime Database security rules (`database.rules.json`).
- Live HTTP response headers (Cloudflare Pages).

Not in scope this pass: the serverless functions behind `/api/*` (media-sign, media-delete, media-migrate, owner-tools, claim-key, bot-ai-reply) — their source is not in this repo snapshot, so they are flagged for review but not deeply audited.

Method: read-only static code review of the local source of truth (`agent_workspace/betachat-repo`), cross-checked against live HTTP headers and a live anonymous RTDB root probe. No data, rules, or deployment was changed.

> **Historical snapshot:** Sections above the “Current-source refresh” heading record the v111
> review as it stood at that time. Their severity judgments, “already solid” conclusions, and fix
> plan are superseded where the v132 refresh below reports newer evidence. Use the refresh as the
> current assessment.

## Findings

### S-001 — Invite codes use non-cryptographic randomness

**Severity:** Medium

**Evidence:** `js/app.js` `genCode()` builds group invite codes from `Math.random().toString(36)`. The code's own comment states invite codes are "the only secret protecting a group from strangers."

**Why it matters:** `Math.random()` is not a cryptographic random-number generator; its algorithm and guarantees are implementation-dependent. It must not be used for the secret that gates group access (CWE-330: Use of Insufficiently Random Values).

**Fix:** Generate invite codes from `crypto.getRandomValues()` (map random bytes onto a base36/alphabet), keeping the 8-character length.

### S-002 — No Content-Security-Policy header

**Severity:** Medium-Low (hardening gap)

**Evidence:** The live response for `/` has no `Content-Security-Policy` header. XSS defence currently relies entirely on `escapeHtml()`/`escapeAttr()` at every sink.

**Why it matters:** CSP is defence-in-depth. A single missed escape in a future change becomes a live XSS; a strict `script-src`/`style-src` would contain it. For a chat app that renders user-generated HTML this is worth adding.

**Fix:** Add a CSP via a Cloudflare Pages `_headers` file, allowing the origins already in use: `www.gstatic.com` (Firebase), `fonts.googleapis.com` / `fonts.gstatic.com`, `res.cloudinary.com`, and same-origin. Ship it report-only first, then enforce.

### S-003 — No `frame-ancestors` / `X-Frame-Options` (clickjacking)

**Severity:** Low-Medium

**Evidence:** The live response has no `X-Frame-Options` and no CSP `frame-ancestors`.

**Why it matters:** The app can be embedded in an attacker's iframe. Sensitive controls (Sign in, Create account, Delete account, owner broadcasts) can be clickjacked or obscured.

**Fix:** Add `X-Frame-Options: DENY` (or CSP `frame-ancestors 'self'`). If the PWA must be embeddable somewhere specific, use `frame-ancestors 'self' <trusted-origin>`.

### S-004 — No `Strict-Transport-Security` (HSTS)

**Severity:** Low

**Evidence:** The live response has no `Strict-Transport-Security` header.

**Why it matters:** Without HSTS, a first visit over plain HTTP (or a downgrade) is exposed to SSL-stripping. Cloudflare can add this, but it is not currently present on the origin response.

**Fix:** Enable HSTS in Cloudflare (or add the header), e.g. `Strict-Transport-Security: max-age=31536000; includeSubDomains`.

### S-005 — Wide CORS (`Access-Control-Allow-Origin: *`)

**Severity:** Informational

**Evidence:** The live response sets `Access-Control-Allow-Origin: *`.

**Why it matters:** Fine for a public app, and `*` does not allow credentialed requests. But confirm no authenticated / user-specific JSON endpoint relies on per-origin CORS that `*` would bypass.

**Fix:** No change required unless an endpoint returns user-specific data that must be origin-restricted.

### S-006 — Bot message sender is not verified in RTDB rules

**Severity:** Low

**Evidence:** In `database.rules.json`, the `messages/$code/$id` write rule lets any signed-in user write a message with `sender: "BetaChat Bot"` or `"BetaChat"` when the chat matches the bot-DM pattern and `isBotChat` is true.

**Why it matters:** The bot's identity is not cryptographically tied to a service account; a participant could forge a bot-styled message in their own bot chat. Impact is limited (1:1 bot DMs), but it is an authorisation gap worth knowing.

**Fix:** Optional — if bot messages should be server-authored, write them via a Pages Function using a dedicated bot credential rather than allowing client writes with the bot sender.

## What is already solid (verified, not findings)

- **RTDB rules are well designed:** deny-by-default at root (`.read`/`.write` false), message `sender` must equal the writer's own uid, an owner/admin rank ladder, and `ownerUids` / `ownerKeys` / `accountRegistry` are server-only (`.read`/`.write` false). A live anonymous probe of the RTDB root returned `{"error":"Permission denied"}`, confirming the database is **not** left in open "test mode" despite the `config.js` comment suggesting it.
- **Message rendering is properly escaped:** `escapeHtml`/`escapeAttr` on text, plus scheme-restricted URL helpers (`safeImageSrc`, `safeFileHref`, `safeLinkHref`, `safeCssUrl`) that reject `javascript:` and other dangerous schemes.
- **Bot markdown (`renderBotMarkdownHtml`) escapes before applying markup**, so bot text cannot inject HTML.
- **Admin/owner UI escapes** report, member, and audit data.
- **The permission model is fail-closed:** `BetaPermissions.can()` returns `false` for unknown capabilities and before role caches load.
- Good headers already present: `referrer-policy: strict-origin-when-cross-origin`, `x-content-type-options: nosniff`.
- The public Firebase `apiKey` is expected (not a secret); the security boundary is the rules, which are sound.

## Historical v111 fix plan (superseded by the v132 refresh below)

This was the proposed order for the v111 snapshot only. It is retained for audit history and is not
the current remediation order; see “Verification limits and next actions” below.

### S-001 — crypto-random invite codes (code change, ~10 min)

Replace `genCode()` in `js/app.js` (~line 64):

```js
function genCode() {
  // 8 cryptographically-random chars; unambiguous alphabet (no 0/O/1/I).
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 8; i++) code += ALPHABET[bytes[i] % ALPHABET.length];
  return code;
}
```

- `crypto.getRandomValues` works in all modern browsers and the Capacitor Android WebView — no polyfill needed.
- Only `genCode` matters here; the other `Math.random()` uses (confetti animation, dialog element ids, message `clientId`) are non-security and can stay.
- Verify: `node --check js/app.js`; create a group and confirm the 8-char code changes each time.

### S-002 / S-003 / S-004 — security headers (one `_headers` file, ~30 min + soak)

Cloudflare Pages reads a `_headers` file from the deploy root. Add `_headers`:

```
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://res.cloudinary.com; connect-src 'self' https://betachat-v2-default-rtdb.firebaseio.com wss://betachat-v2-default-rtdb.firebaseio.com https://www.gstatic.com https://res.cloudinary.com; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'
  X-Frame-Options: DENY
  Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Directive rationale:

- `script-src 'self' https://www.gstatic.com` — allows the Firebase SDK, blocks injected scripts.
- `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` — `'unsafe-inline'` is required because the app sets inline `style=` / `element.style` heavily.
- `img-src ... data: blob: https://res.cloudinary.com` — avatars/photos (data URLs, blob previews, Cloudinary).
- `connect-src ...` — Firebase RTDB (https + wss), Firebase auth/telemetry, Cloudinary uploads.
- `frame-ancestors 'self'` + `X-Frame-Options: DENY` — fixes clickjacking (S-003).
- `Strict-Transport-Security` — fixes HSTS (S-004).

Rollout — do NOT enforce blindly:

1. Ship first as `Content-Security-Policy-Report-Only` (same value) and watch violations for a day.
2. If clean, switch to the enforcing `Content-Security-Policy`.
3. Confirm with `curl -I https://betachat.pages.dev/` that all three headers appear.

Caveat: if `index.html` has inline `<script>` blocks, `script-src 'self'` blocks them — move them to external files or add a nonce/hash. Check before enforcing.

### S-005 — CORS (review only, ~10 min)

`Access-Control-Allow-Origin: *` on the main document is harmless, and `*` never grants credentialed requests. No change needed unless a `/api/*` endpoint returns user-specific data that must be origin-restricted.

### S-006 — bot sender (historical assessment: optional, defer)

This earlier review treated the issue as limited to a user's own Bot DM. The v132 refresh found that
the rule is not bound to the writer's account and can target another user's Bot DM; that current
cross-account finding and its higher severity supersede this assessment.

### Suggested order

| Step | Finding | Change | Effort |
|---|---|---|---|
| 1 | S-001 | edit `genCode()` in `js/app.js` | ~10 min |
| 2 | S-002/003/004 | add `_headers`, report-only → enforce | ~30 min + soak |
| 3 | S-005 | review `/api/*` responses | ~10 min |
| 4 | S-006 | optional function-based bot authoring | defer |

## Verification limits

- Static review + live header/probe checks only. No authenticated end-to-end test of write paths was run, and no PoC exploit was executed against production. The `/api/*` serverless functions were not audited (source not in this repo).
- Findings S-002 / S-003 / S-004 are header-level hardening; after any change, re-check the live response headers to confirm.
- This audit complements, and does not replace, `FULL-AUDIT-2026-12-15.md` (accessibility) and `docs/AUDIT-2026-12-16.md` (UX/correctness).

---

## Current-source refresh — v132, 19 December 2026

The findings above are retained as the historical v111 audit record. This refresh checks the v132
source snapshot and the currently deployed `betachat.pages.dev` response. It does not change the
historical test results above. Companion audits:

- `FULL-AUDIT-2026-12-15.md` — accessibility.
- `docs/AUDIT-2026-12-16.md` — UX and correctness.
- This document — security.

### Scope and method

- Static review of `js/app.js`, `js/sanitize.js`, `_worker.js`, `database.rules.json`, and the
  permission-model documentation in `js/permissions.js`.
- Read-only HTTP `HEAD` checks for both Pages origins, plus read-only asset downloads and SHA-256
  comparison against the current local v132 source for `index.html`, `js/app.js`, `sw.js`,
  `css/style.css`, `css/theme.css`, and `js/config.js`.
- No RTDB writes, authenticated access-control probes, exploit attempts, account actions, rule
  changes, or deployments were performed.
- At readback time, before local remediation edits, five of the six checked live assets matched the
  v132 checkout. The deployed `js/config.js` hash differed from the checkout; its contents are
  intentionally not reproduced here, and the reason for the difference was not established.
  `database.rules.json` is not served as a live asset, so the rules findings below are source-only
  and are not a live rules readback.

### Current result

**Security review: ACTION REQUIRED.** The owner reports deploying the S-006 and S-008 rule
mitigations on 20 December 2026; the active Firebase project and deployed rule text have not been
independently verified. Cross-account Bot metadata and self-DM Bot spoofing still need hardening,
and S-007 FCM-token exposure remains unresolved. The v133 web artifact is now deployed to both
Cloudflare Pages projects. Its public asset hashes match the approved artifact; S-001, S-009,
S-010, and S-011 fixes are included, and live response headers confirm report-only CSP and
`X-Frame-Options: DENY`. The live Firebase project/rules are still not independently verified.

### Findings

#### S-006 — Any signed-in account can forge Bot messages in another user's Bot DM

**Severity: Medium–High (cross-account integrity / trusted-identity spoofing). Status: Mitigation reported deployed by owner; not independently verified.**

Before the local change, `database.rules.json` permitted a write whose `sender` was `BetaChat Bot` or
`BetaChat` whenever the target code matched the Bot-DM pattern and that group had `isBotChat: true`.
That branch did not require the writer to be a member of the target group or bind `$code` to the
writer's account. The local rule now binds client-authored Bot messages to the authenticated
account's deterministic Bot-DM code and still requires `isBotChat: true`; privileged owner/admin
writes remain allowed.

The target code is deterministic: `js/app.js` defines `botDmCodeFor(userKey)` as
`dm_` + the sorted pair `bot` and `userKey` (line 6091). The `usernames` and `uids` mappings are
readable to signed-in accounts under `database.rules.json` lines 5–17. The victim's Bot-DM code can
therefore be derived without an invitation. The victim is a member and can read the injected
message, which the client renders as a Bot answer (`js/app.js` lines 9374–9375).

**Impact before the local change:** A signed-in attacker could insert arbitrary content under the
trusted Bot sender in another account's private Bot conversation. The local rule prevents that
cross-account message write. Clients can still forge Bot-sender content inside their own Bot DM,
and the Bot-DM `lastActivity` / `lastSender` metadata rules remain broader than the message rule.
The v133 client no longer writes help-request notices into other Admins' Bot DMs; it keeps the
appointment record and current push-notification call, with the Admin requests panel as the source
for the full transcript. The push sender is outside this checkout, so delivery under live server
authorization was not verified. This is a source/rules analysis; no write was attempted.

**Remaining hardening:** Move Bot authorship to a trusted server function using Admin SDK
credentials, or accept client-authored Bot messages only in the writer's own deterministic Bot DM
and bind `lastActivity` / `lastSender` to that same account. Add emulator tests for cross-account
denial, self-DM behavior, metadata writes, and legitimate server Bot writes.

#### S-007 — FCM registration tokens are readable by every signed-in account

**Severity: Medium (private device identifier exposure). Status: Open.**

`database.rules.json` grants `.read: "auth != null"` at `profiles` (line 40), covering every child
field for every authenticated user. The same profile stores `fcmToken` (lines 71–72); `js/app.js`
writes the current device token at `profiles/<userKey>/fcmToken` (line 3548). An authenticated
account can read other profiles and their FCM tokens. The existing field validator limits length,
but does not limit who can read it.

**Impact:** Push-registration identifiers are exposed to all app accounts and can be collected or
correlated with user profiles. A token alone is not sufficient to send an FCM notification; this
finding does not claim that token exposure grants push-sending authority.

**Recommended fix:** Move device tokens into a separate path whose read access is limited to the
token owner and trusted server code, or stop storing/reading them from client-readable profile
records. Verify that profile display and push delivery continue to work after the data move.

**Fix blocker:** The client currently reads the whole `profiles` tree, and the push sender function
source is outside this repository. RTDB cannot deny reads of one child while granting a parent
read. Fully fixing this requires a coordinated public/private profile schema migration, client read
changes, serverless push-handler changes, and cleanup of existing token records. This local task
does not attempt a partial migration that would break push or falsely leave existing tokens
exposed.

#### S-008 — Self-service profile write can set the protected `owner` flag

**Severity: Medium (owner-identity spoofing in client UI). Status: Mitigation reported deployed by owner; not independently verified.**

Realtime Database `.write` grants cascade: a child rule cannot revoke the broad self-write at
`profiles/$key`. The local rules now let a non-privileged account write its profile only when the
`owner` value stays equal to its existing value; the privileged owner check remains on the parent
rule. Thus ordinary profile edits continue, while a self-service write cannot add, change, or remove
the `owner` value.

This value is consumed by `js/app.js` for other users: `isOwner(key)` reads `profilesCache[key].owner`
unless the key is the current user's own account (lines 1772–1779), and `isSiteAdmin(key)` inherits
that result (line 1781). Other clients can therefore treat the self-promoted account as an owner for
role labels and client-side decisions such as owner exemptions in moderation UI. The current
source uses the custom claim for the current user's own owner identity, and server-side/API and
RTDB owner actions are expected to use trusted claims or `ownerUids`; this finding does not establish
that the attacker gains those server-side powers.

**Remaining hardening:** Move the server-authored owner marker to a separate server-only path/claim
and deny clients any ability to write that state. Add RTDB emulator tests for adding, changing, and
removing the `owner` field through child and whole-profile writes while confirming ordinary profile
edits still succeed.

#### S-009 — Worker rejects Bot attachments larger than about 768 KiB

**Severity: Low–Medium (feature correctness). Status: Fix deployed in v133; upstream function limit remains unverified.**

The client accepts image/PDF attachments up to 2 MiB (`js/app.js`, `BOT_ATTACHMENT_LIMIT` and
`chooseBotAttachment()`) and base64-encodes the bytes into a JSON request to `bot-ai-reply`. Base64
expansion makes a 2 MiB file about 2.67 MiB before JSON overhead. `_worker.js` previously enforced
the same 1 MiB body limit on every API endpoint, so Bot requests above roughly 768 KiB were rejected
with HTTP 413 before reaching the function.

The v133 Worker applies a 4 MiB cap only to `bot-ai-reply`; all other endpoints retain the 1 MiB
cap. The approved artifact is deployed and its public asset hashes match. This accommodates the
declared 2 MiB file limit plus JSON overhead without increasing the body limit for unrelated
endpoints. The upstream function is outside this checkout, so its own payload limit was not verified.

#### S-010 — Invalid join code can leave the Join button disabled

**Severity: Low (input handling / usability). Status: Fixed and deployed in v133.**

The Join handler previously passed unchecked user input into `db.ref("groups/" + code)` after
disabling the button. Firebase Realtime Database path keys reject characters such as `.`, `#`, `$`,
`[`, `]`, and `/`; constructing the reference can throw synchronously, before the promise handlers
restore the button. The v133 Join handler validates the normalized code against a single-segment
1–12 character alphabet before disabling the button or constructing the Firebase reference. This
accepts the new 12-character codes and legacy 8-character codes.

Before v133, the signed-in `https://betachat.pages.dev/` app lacked the guard: entering `#` left
the Join button disabled and emitted a Firebase invalid-path error for `groups/#`. After v133
staging and production deployment, the browser probe rejected eight malformed inputs before any
`db.ref` call, showed the validation error, and cleared it when the input was corrected. The
positive control reached only an interceptor; it did not call the Firebase SDK. Staging and
production public assets matched the approved ZIP.

#### S-011 — Worker body limit was checked after buffering the full request

**Severity: Medium (resource exhaustion). Status: Mitigated and deployed in v133; strict peak-memory ceiling is not guaranteed.**

`_worker.js` previously called `request.arrayBuffer()` before comparing the resulting byte length
with the endpoint-specific cap. A request without a usable `Content-Length` could therefore be fully
buffered before the 413 response was returned. The deployed Worker reads chunks incrementally,
cancels the stream immediately when the configured cap is exceeded, and only allocates the combined
buffer after the entire request has been read within the cap. Read failures still return HTTP 400.

The v133 Worker fix is deployed. Retained chunks stay within the selected cap, but one stream
chunk has already been allocated by the runtime before the code can measure it; final concatenation
also temporarily adds a buffer up to the cap. It prevents accumulation of the entire oversized
request across chunks, but it is not a strict process-memory ceiling unless the runtime guarantees
a maximum chunk size. Cloudflare platform-level request limits remain an independent outer limit.

#### S-001 — Invite codes used `Math.random()`

**Severity: Medium. Status: Fixed and deployed in v133.**

Before this local fix, `genCode()` derived an eight-character code from `Math.random()`. v133 uses
`crypto.getRandomValues()` to generate twelve base32 characters (60 bits); the
32-character alphabet makes the byte mask unbiased. It fails closed if secure randomness is not
available. Group codes remain the path identifier, while message reads still require membership.

The fix is deployed in v133. No invite-attempt throttling change was made.

#### S-002 — App response had no Content-Security-Policy

**Severity: Medium–Low (defence-in-depth gap). Status: Report-only policy deployed in v133; enforcement remains open.**

Live `HEAD` requests before remediation returned HTTP 200 without a CSP header. The v133 Worker
adds `Content-Security-Policy-Report-Only: default-src 'self'; object-src 'none'; base-uri 'self';
frame-ancestors 'none'`. On 20 December, read-only `HEAD` requests to both production and staging
returned HTTP 200 with that exact header. Report-only mode does not enforce the policy; it remains
an initial baseline that may report external resources and inline code.

**Next step:** Observe report-only violations, then consider enforcement with a policy compatible
with the app's inline scripts/styles and Firebase, Cloudinary, fonts, and WebSocket dependencies.
Avoid treating a broad `unsafe-eval`/`unsafe-inline` policy as effective containment; document any
compatibility exceptions and a path to reduce them.

#### S-003 — App response had no frame-embedding protection

**Severity: Low–Medium (clickjacking hardening). Status: `X-Frame-Options: DENY` deployed in v133.**

Both app origins returned no `X-Frame-Options` before remediation. The v133 Worker adds
`X-Frame-Options: DENY` to static responses in `_worker.js`; read-only `HEAD` checks on both origins
returned this header after deployment. The parent `pages.dev` origin's
`X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'none'` response do not become headers on the
BetaChat subdomain response.

**Next step:** Confirm the installed PWA and intended flows do not require embedding; no additional
frame header change is indicated by this finding.

#### S-004 — HSTS is inherited from `pages.dev`; not an open finding on these subdomains

**Severity: Informational. Status: Mitigated by observed parent policy.**

The BetaChat subdomain responses themselves do not include `Strict-Transport-Security`. A
read-only `HEAD` request to `https://pages.dev/` returned
`Strict-Transport-Security: max-age=31536000; includeSubDomains`, which covers
`betachat.pages.dev` and `betachatvt.pages.dev` in browsers that receive and honor that parent
policy. This corrects the earlier wording that treated the app's lack of a site-level header alone
as an unresolved SSL-stripping issue. Recheck if the Pages parent policy changes.

#### S-005 — Wildcard CORS on static app response

**Severity: Informational. Status: No change recommended for the static document.**

Both app origins returned `Access-Control-Allow-Origin: *` on the static HTML response. This is
not, by itself, a credentialed cross-origin data leak. `_worker.js` forwards only the upstream
content type and sets `Cache-Control: no-store`; it does not forward upstream CORS headers. The
serverless handlers behind the fixed allowlist are not in this checkout, so their authorization and
CORS behavior still require a separate server-side review.

### Controls observed in source

- RTDB root rules deny reads and writes by default; `ownerUids`, `ownerKeys`, and
  `accountRegistry` are explicitly unreadable/unwritable to clients in the checked source.
- Message reads require group membership (with the documented broadcast and owner/admin paths).
- Email lookup records are restricted to owner/admin reads; profiles contain no email field in the
  reviewed rules, although their public-to-authenticated fields currently include `fcmToken` as
  described in S-007.
- Text sinks commonly use `escapeHtml()` / `escapeAttr()`. Avatar/file/link/CSS URL helpers restrict
  schemes, and message links use `rel="noopener noreferrer"`.
- `_worker.js` uses a fixed upstream origin, an exact endpoint allowlist, POST-only routing, a
  1 MiB request cap for most APIs and a 4 MiB cap for `bot-ai-reply`, enforced while reading the
  request stream, plus manual redirects and an upstream timeout. It is transport code;
  authorization remains dependent on the serverless handler verifying Firebase ID tokens.
- Live responses include `X-Content-Type-Options: nosniff` and
  `Referrer-Policy: strict-origin-when-cross-origin`.

### Live readback evidence

| Asset | Live SHA-256 | Result |
|---|---|---|
| `index.html` | `a40d8b8108383a4b534ab5bbb3d5bd47e373f947f4dfa346cee157dd9b9aae3474d` | Matched pre-remediation v132 checkout; now changed locally for S-001 |
| `js/app.js` | `5a4d2a4e475a63387702ae8b74b0f24c312c58d89077f6130251d8b9aae3474d` | Matched pre-remediation v132 checkout; now changed locally for S-001 and S-010 |
| `sw.js` | `58d62c5c243fbefcc73030bdacb057254e393f9d4038576e4e0ca19e01a1fb3b` | Matches v132 source |
| `css/style.css` | `ee9815bb4cf756818ddb6a19c44888fc67b38782d9db4fdaef5ea6d154e816ab` | Matches v132 source |
| `css/theme.css` | `5efbba142966b37c0e75b995352e24d959a794857b21c8c771bd490c9a4b590b` | Matches v132 source |
| `js/config.js` | `0a2ca32e917ec6c87edfe3b0944a6c5b28bc43b1505f51ce32febb800b72210a` | Differs from current checkout (`bb42570806728a75a0194128b696b340ef28aa8f045e206d34954de26bfb37f1`); contents not reproduced |

These v132 live readback hashes preceded v133. The approved v133 artifact preserved the last
approved production `js/config.js` bytes. After deployment, 27 of 27 publicly readable assets
matched the approved ZIP on both Pages projects; the server-only `_worker.js` was verified inside
the ZIP. The live rules file is not published by the static app, and no authenticated RTDB policy
probe was run. `database.rules.json` findings are therefore based on the local source and the
owner's report of deployment, not a live rules readback.

The owner reported deploying the updated RTDB rules on 20 December 2026. This report is recorded
without connecting to Firebase; the active project and deployed rules were not independently read
back.

### Verification limits and next actions

- No authenticated RTDB emulator or account was used to exercise S-006, S-007, or S-008; no data was read
  from another account and no exploit was attempted. The rule expression and client token path are
  sufficient to identify the access paths in the checked-in rules, but a regression test should prove
  the fix. The deployed Firebase project and its active rules were not confirmed because the live
  `js/config.js` differs from the current checkout. The owner reports that S-006/S-008 rules were
  deployed after the readback, but that deployment was not independently verified.
- The `/api/*` function sources (including owner tools, media, bot, and link-preview handlers) are
  not in this repository snapshot. Their authentication, authorization, SSRF protection, input
  limits, rate limits, and secret handling remain outside this audit.
- The same browser load produced HTTP 403 from `/api/owner-tools`. The endpoint source is outside
  this checkout, so the cause was not established.
- The original live HEAD check was performed on 19 December 2026. On 20 December, approved v133 was
  deployed to `betachatvt` and then `betachat`; the gate is `deployed-main`. Public asset hashes,
  S-010 browser behavior, the corrected 30-scenario matrix, and post-deploy CSP/frame headers passed.
- v133 includes the S-001, S-009, S-010, and S-011 web fixes and the S-002 report-only CSP / S-003
  frame-protection headers. The S-006/S-008 RTDB changes were deployed separately per owner report;
  no Firebase policy probe or emulator run was performed. No Firebase data or Android artifacts were
  changed. S-007 still needs the coordinated profile/token migration.
- The S-006 help-notice change is included in the deployed v133 client. The `/api/owner-tools` HTTP
  403 observed before deployment remains unexplained because that endpoint's source is outside this
  repository. Native 200% zoom, screen-reader acceptance, and physical-device verification were not
  performed.
