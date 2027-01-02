"use strict";

// v190: the chat list must never spin on a skeleton forever when the usergroups
// listener stalls or fails — error callback + watchdog re-subscribe + Retry card.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const theme = fs.readFileSync(path.join(root, "css", "theme.css"), "utf8");

assert.match(app, /ref\.on\("value", onChatListValue, onChatListError\)/, "usergroups listener has an error callback");
assert.match(app, /const onChatListError = \(err\) => \{/, "chat list error handler exists");
assert.match(app, /function retryListenToChats\(\) \{/, "chat list retry exists");
assert.match(app, /chatListWatchdog = setTimeout\(\(\) => \{[\s\S]*?if \(chatsLoadedOnce \|\| !myKey\(\) \|\| myKey\(\) !== chatKey\) return;/, "watchdog checks the current account and load state");
assert.match(app, /chatListRetried = true;[\s\S]*?ref\.off\("value", onChatListValue\)/, "watchdog re-subscribes once silently");
assert.match(app, /chatListSlow = true;[\s\S]*?renderChatList\(\);/, "watchdog falls back to the retry card");
assert.match(app, /function chatListRetryHtml\(\) \{/, "retry card markup exists");
assert.match(app, /chatListRetryCard \|\| \(typeof chatListSkeletonHtml === "function" \? chatListSkeletonHtml\(\)/, "retry card replaces the skeleton when slow/failed");
assert.match(app, /data-chat-list-retry\]/, "retry button is wired through delegation");
assert.match(app, /try \{ handleInviteLink\(\); \} catch \(_\) \{\}/, "invite-link handling cannot break the chat list listener");
assert.match(app, /try \{ handleProfileLink\(\); \} catch \(_\) \{\}/, "profile-link handling cannot break the chat list listener");
assert.match(theme, /html\[data-theme\] \.chat-list-retry \{/, "retry card styling exists");

// VM: retry card markup carries both states
const start = app.indexOf("function chatListRetryHtml() {");
const end = app.indexOf("function chatListSkeletonHtml() {", start);
assert.ok(start >= 0 && end > start);
const ctx = { chatListLoadFailed: false, chatListRetryPresses: 0, escapeHtml: (s) => String(s), myKey: () => "demo" };
vm.createContext(ctx);
vm.runInContext(app.slice(start, end) + "\nthis.__mk = chatListRetryHtml;", ctx);
assert.match(ctx.__mk(), /Still loading your chats/, "slow state title");
ctx.chatListLoadFailed = true;
assert.match(ctx.__mk(), /Couldn't load your chats\./, "failed state title");
assert.match(ctx.__mk(), /data-chat-list-retry/, "retry button present");

console.log("PASS: v190 chat list stall/failure recovery (error handler + watchdog + retry card)");
