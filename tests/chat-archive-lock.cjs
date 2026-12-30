"use strict";

// v153: chat archive + per-chat lock helpers (storage, hashing, gates).
// Runs the real source block in a VM with a fake localStorage and Node WebCrypto.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { webcrypto, createHash } = require("node:crypto");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
const theme = fs.readFileSync(path.join(root, "css", "theme.css"), "utf8");

const start = source.indexOf("// ---------- v153: chat archive + per-chat lock (storage + password hashing) ----------");
const end = source.indexOf("// Sounds & vibration for the whole app (per-chat muting stays the switch above).");
assert.ok(start > 0 && end > start, "v153 archive/lock helper block exists");
const helpers = source.slice(start, end);

function makeStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
  };
}

function makeContext(options) {
  const opts = options || {};
  const storage = opts.storage || makeStorage();
  let user = opts.user || "alice";
  const context = {
    localStorage: storage,
    safeStorageGet: (key) => { try { return storage.getItem(key); } catch (_) { return null; } },
    myKey: () => user,
    window: opts.crypto === null ? {} : { crypto: opts.crypto || webcrypto },
    TextEncoder,
    Uint8Array,
    btoa,
    atob,
    JSON,
    Set,
    Map,
    Math,
    Number,
    String,
    Array,
    Promise,
    console,
    __setUser: (next) => { user = next; },
    __storage: storage,
  };
  vm.createContext(context);
  vm.runInContext(helpers, context, { filename: "app.js v153 archive/lock helpers" });
  return context;
}

(async () => {
  // --- SHA-256 fallback primitive matches Node's crypto for ASCII and Unicode ---
  const ctx = makeContext();
  assert.equal(await vm.runInContext('sha256HexUtf8("abc")', ctx), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "sha256 primitive matches known vector");
  const unicode = "পাসওয়ার্ড-🔒-é";
  assert.equal(await vm.runInContext("sha256HexUtf8(" + JSON.stringify(unicode) + ")", ctx), createHash("sha256").update(unicode, "utf8").digest("hex"), "sha256 primitive matches Node for unicode");

  // --- Archive state (per account, localStorage) ---
  assert.equal(ctx.isChatArchived("chat-1"), false, "chat starts unarchived");
  ctx.setChatArchived("chat-1", true);
  assert.equal(ctx.isChatArchived("chat-1"), true, "archived chat is remembered");
  assert.deepEqual(JSON.parse(ctx.__storage.getItem("betachat-archived-alice")), ["chat-1"], "archive list stored under the account key");
  ctx.setChatArchived("chat-2", true);
  ctx.setChatArchived("chat-1", false);
  assert.deepEqual(JSON.parse(ctx.__storage.getItem("betachat-archived-alice")), ["chat-2"], "unarchive removes only that chat");
  ctx.__setUser("bob");
  assert.equal(ctx.isChatArchived("chat-2"), false, "archive state is per account");
  ctx.__setUser("alice");
  // corrupt storage recovers to empty instead of throwing
  ctx.__storage.setItem("betachat-archived-alice", "{not json");
  assert.equal(JSON.stringify(vm.runInContext("archivedChatCodes()", ctx)), "[]", "corrupt archive list falls back to empty");

  // --- Lock record: salted PBKDF2 hash, never the password ---
  const record = await ctx.createChatLockRecord("my secret pass");
  assert.equal(record.alg, "pbkdf2-sha256", "WebCrypto uses PBKDF2-SHA256");
  assert.deepEqual(Object.keys(record).sort(), ["alg", "hash", "iterations", "salt", "v"], "record stores only hash metadata");
  assert.ok(!JSON.stringify(record).includes("my secret pass"), "plaintext password is never stored");
  assert.ok(record.hash.length > 20 && record.salt.length > 10, "hash and salt are non-trivial");
  assert.equal(await ctx.verifyChatLockRecord(record, "my secret pass"), true, "correct password verifies");
  assert.equal(await ctx.verifyChatLockRecord(record, "my secret pasS"), false, "wrong password is rejected");
  assert.equal(await ctx.verifyChatLockRecord(record, ""), false, "empty password is rejected");
  const record2 = await ctx.createChatLockRecord("my secret pass");
  assert.notEqual(record2.salt, record.salt, "each lock gets a fresh salt");
  assert.notEqual(record2.hash, record.hash, "same password with new salt yields a different hash");
  assert.equal(await ctx.verifyChatLockRecord(null, "x"), false, "missing record never verifies");

  // --- Fallback without SubtleCrypto (insecure origin / old browser) ---
  const fallbackCtx = makeContext({ crypto: null });
  const fbRecord = await fallbackCtx.createChatLockRecord("fallback pw");
  assert.equal(fbRecord.alg, "iter-sha256", "fallback uses iterated SHA-256");
  assert.ok(!JSON.stringify(fbRecord).includes("fallback pw"), "fallback never stores plaintext");
  assert.equal(await fallbackCtx.verifyChatLockRecord(fbRecord, "fallback pw"), true, "fallback verifies correct password");
  assert.equal(await fallbackCtx.verifyChatLockRecord(fbRecord, "nope"), false, "fallback rejects wrong password");

  // --- Lock storage / gate helpers ---
  assert.equal(ctx.isChatLocked("chat-1"), false, "no record means unlocked");
  ctx.__storage.setItem(ctx.chatLockStorageKey("chat-1"), JSON.stringify(record));
  assert.equal(ctx.isChatLocked("chat-1"), true, "saved record locks the chat");
  assert.equal(ctx.isChatLockGateActive("chat-1"), true, "locked + not session-unlocked gates the chat");
  vm.runInContext('unlockedChats.add("chat-1")', ctx);
  assert.equal(ctx.isChatUnlocked("chat-1"), true, "session unlock is tracked");
  assert.equal(ctx.isChatLockGateActive("chat-1"), false, "session unlock opens the gate");
  vm.runInContext("unlockedChats.clear()", ctx);
  assert.equal(ctx.isChatLockGateActive("chat-1"), true, "clearing session unlocks re-locks");
  ctx.__setUser("bob");
  assert.equal(ctx.isChatLocked("chat-1"), false, "lock record is per account");
  ctx.__setUser("alice");
  ctx.__storage.setItem(ctx.chatLockStorageKey("chat-1"), "{corrupt");
  assert.equal(ctx.isChatLocked("chat-1"), false, "corrupt lock record is ignored safely");

  // --- Source gates: lock must block open, send and every write path ---
  const pushBlock = source.slice(source.indexOf("function pushMessage("), source.indexOf("\n// Photo message:"));
  assert.match(pushBlock, /isChatLockGateActive\(code\)/, "pushMessage refuses a locked chat");
  assert.match(pushBlock, /if \(queued\) outgoingQueue\.unshift\(queued\)/, "locked queued message is kept, not dropped");
  assert.match(pushBlock, /if \(msg\.text\) clearSentDraft\(code, draftSnapshot\)/, "send success still uses guarded draft cleanup");
  assert.match(source, /function sendMessage\(\) \{[\s\S]*?isChatLockGateActive\(activeChatCode\)/, "sendMessage gates a locked chat");
  assert.match(source, /function openChat\(code\) \{[\s\S]*?isChatLockGateActive\(code\)[\s\S]*?showChatLockScreen\(code\)[\s\S]*?return;[\s\S]*?enterOpenChatSession\(code\)/, "openChat shows the lock screen and does not start the session");
  assert.match(source, /function closeActiveChat\(\) \{[\s\S]*?hideChatLockScreen\(\)/, "closing the chat clears the lock screen");
  assert.match(source, /function drainOutgoingQueue\(\) \{[\s\S]*?isChatLockGateActive\(item\.code\)/, "outgoing queue skips locked chats");
  assert.match(source, /function sendForwardTo\(code\) \{[\s\S]*?isChatLockGateActive\(code\)/, "forwarding to a locked chat is refused");
  assert.match(source, /bot-attachment-send[\s\S]*?isChatLockGateActive\(code\)/, "bot attachment send is gated");
  assert.match(source, /function notifyNewMessage\(g\) \{[\s\S]*?isChatLockGateActive\(g\.code\)/, "locked chat notifications are suppressed");
  assert.match(source, /unlockedChats\.clear\(\)/, "sign-out clears session unlocks");
  assert.match(source, /function renderChatList\(\) \{[\s\S]*?const privateGroups = sortedGroups\.filter\(\(g\) => isPrivateSafe\(g\.code\)\);/, "renderChatList splits lock-gated chats into the Private group");
  assert.match(source, /const isPrivateSafe = \(code\) => typeof isChatLockGateActive === "function" && isChatLockGateActive\(code\);/, "isPrivateSafe maps to the lock gate");
  assert.match(source, /privateGroups\.length\) \{[^}]*privateHeadingNode\(privateGroups\.length\)/, "Private heading is rendered after archived");
  assert.match(source, /function privateHeadingNode\(count\) \{[\s\S]*?chat-private-heading[\s\S]*?renderChatList\.__privateExpanded/, "Private heading node exists with its own expanded state");
  assert.match(source, /Object\.entries\(joinRequestCounts\)\.reduce[\s\S]*?isChatLockGateActive\(code\)/, "app badge skips pending requests of locked chats");
  // v154: locked chats never leak an unread signal to the badge.
  assert.match(source, /unreadCount = 0;[\s\S]*?isChatLockGateActive\(g\.code\)\) return;/, "unread count skips lock-gated chats");

  // --- Markup + styles exist ---
  for (const id of ["archive-chat-btn", "archive-chat-label", "lock-chat-btn", "lock-chat-status", "chat-lock-screen", "chat-lock-input", "chat-lock-error", "chat-lock-unlock-btn", "modal-chat-lock-backdrop", "chat-lock-current-input", "chat-lock-new-input", "chat-lock-confirm-input", "chat-lock-save-btn", "chat-lock-remove-btn"]) {
    assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
  }
  assert.ok(!/type="text"[^>]*chat-lock/.test(html), "lock inputs are password fields");
  assert.match(html, /id="chat-lock-input"[^>]*type="password"|type="password"[^>]*id="chat-lock-input"/, "unlock input is a password field");
  assert.match(css, /\.chat-view\.chat-locked\s*>\s*:not\(\.chat-header\):not\(\.chat-lock-screen\)\s*\{\s*display:\s*none\s*!important;\s*\}/, "locked chat hides messages and composer");
  assert.match(css, /\.chat-archived-heading\s*\{/, "archived heading style exists");
  assert.match(css, /\.chat-private-heading\s*\{/, "private heading style exists");
  assert.match(css, /\.chat-row\.chat-row-private \.chat-row-meta\s*\{/, "private row meta style exists");
  assert.match(css, /\.chat-row\.chat-row-private \.chat-row-time\s*\{\s*display:\s*none;\s*\}/, "private rows hide their timestamp");
  assert.match(theme, /\.sidebar\[data-filter="dm"\] \.chat-private-heading[\s\S]*?\.chat-private-heading,/, "private heading is hidden under every chat filter");
  assert.match(theme, /\.sidebar\[data-filter="unread"\] \.chat-row\.chat-row-private,/, "private rows are hidden under the unread filter");

  console.log("PASS: archive + lock helpers, password hashing (PBKDF2 + fallback), storage isolation and source gates");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
