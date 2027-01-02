"use strict";

// v191 final-audit fixes:
//  1. optimistic (cached) restore must re-subscribe the chat list when the server
//     confirms a DIFFERENT name than the cached one (myKey() would otherwise stay stale).
//  2. the restored "last open chat" must survive a slow chat-list load: openChatWhenReady's
//     ~6s budget can expire before the first snapshot; the snapshot re-tries via
//     pendingRestoredChatCode, and openChat clears the pending marker once opened.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");

// --- fix 1: name-change re-subscribe in the optimistic restore path ---
assert.match(app, /if \(keyFor\(cached\.name\) !== keyFor\(account\.name\)\) \{/, "restore re-attaches when cached name differs from server name");
assert.match(app, /if \(keyFor\(cached\.name\) !== keyFor\(account\.name\)\) \{[\s\S]*?chatListListener\.off\(\)/, "old chat-list listener is detached before re-subscribing");
assert.match(app, /if \(keyFor\(cached\.name\) !== keyFor\(account\.name\)\) \{[\s\S]*?listenToMyChats\(\);/, "chat list re-subscribes under the new key");
assert.match(app, /if \(keyFor\(cached\.name\) !== keyFor\(account\.name\)\) \{[\s\S]*?registerThisDevice\(\)/, "device registration repeats under the new key");
assert.match(app, /if \(keyFor\(cached\.name\) !== keyFor\(account\.name\)\) \{[\s\S]*?chatsLoadedOnce = false;/, "load state reset so the skeleton can show again");

// --- fix 2: remembered chat survives slow loads ---
assert.match(app, /let pendingRestoredChatCode = null;/, "pending restored chat marker declared");
assert.match(app, /pendingRestoredChatCode = remembered;\s*\n\s*openChatWhenReady\(remembered, 24\);/, "showApp remembers the chat AND starts the boot-time retry");
assert.match(app, /if \(typeof pendingRestoredChatCode !== "undefined" && pendingRestoredChatCode === code\) pendingRestoredChatCode = null;/, "openChat clears the pending marker once the chat opens");
assert.match(app, /chatsLoadedOnce = true;[\s\S]{0,400}if \(pendingRestoredChatCode\) \{/, "first snapshot re-tries the restored chat");
assert.match(app, /if \(pendingRestoredChatCode\) \{\s*\n\s*const pendingCode = pendingRestoredChatCode;\s*\n\s*pendingRestoredChatCode = null;\s*\n\s*openChatWhenReady\(pendingCode, 24\);/, "snapshot retry re-arms openChatWhenReady with a fresh budget");
assert.match(app, /pendingRestoredChatCode = null;\s*\/\/ v191: the restored chat belonged to the old session/, "sign-out clears the pending marker");

// --- fix 3: stuck-socket escalation (owner's phone showed the slow card with no data ever
// arriving — a plain re-subscribe cannot fix a half-open RTDB websocket) ---
assert.match(app, /function reconnectDatabase\(\) \{/, "forced RTDB reconnect helper exists");
assert.match(app, /function reconnectDatabase\(\) \{[\s\S]*?db\.goOffline\(\)[\s\S]*?db\.goOnline\(\)/, "reconnect drops and re-opens the connection");
assert.match(app, /renderChatList\(\);\s*\n\s*reconnectDatabase\(\);[^\n]*\n\s*listenToMyChats\(\);/, "manual Retry forces a reconnect before re-attaching");

// --- fix 4: retry escalation ladder (soft retry -> full reload) + screenshot diagnostics ---
assert.match(app, /let chatListRetryPresses = 0;/, "retry press counter declared");
assert.match(app, /function retryListenToChats\(\) \{\s*\n\s*chatListRetryPresses\+\+;/, "each Retry press is counted");
assert.match(app, /chatListRetryPresses >= 1\s*\?\s*'[^']*data-chat-list-reload[^']*Reload page/, "second press offers a full page reload");
assert.match(app, /data-chat-list-retry\]"\)\) \{ retryListenToChats\(\);/, "soft retry button wired");
assert.match(app, /data-chat-list-reload\]"\)\) \{ try \{ location\.reload\(\);/, "reload button wired to location.reload");
assert.match(app, /watching usergroups\/' \+ escapeHtml\(key\)/, "card shows the watched key for screenshot diagnostics");
assert.match(app, /if \(!chatsLoadedOnce && myKey\(\) === chatKey\) \{\s*\n\s*\/\/ v191: the silent re-subscribe didn't help[\s\S]*?reconnectDatabase\(\);\s*\n\s*chatListSlow = true;/, "auto-escalation reconnects before showing the slow card");

// --- VM: the retry block is syntactically sound and runs once ---
const start = app.indexOf("if (pendingRestoredChatCode) {");
assert.ok(start >= 0, "snapshot retry block exists");
const end = app.indexOf("const codes = snap.exists()", start);
assert.ok(end > start, "snapshot retry block is inside the value handler");
const block = "let pendingRestoredChatCode = 'dm_demo';\n" +
  app.slice(start, end) +
  "\nthis.__after = { pending: pendingRestoredChatCode };";
const calls = [];
const ctx = { openChatWhenReady: (code, n) => calls.push({ code, n }) };
vm.createContext(ctx);
vm.runInContext(block, ctx);
assert.deepEqual(calls, [{ code: "dm_demo", n: 24 }], "snapshot fires exactly one openChatWhenReady retry");
assert.equal(ctx.__after.pending, null, "pending marker consumed");

console.log("PASS: v191 restore robustness (name-change re-subscribe + remembered chat on slow loads)");
