"use strict";

// v157: long-chat UX bundle (client-side only, no Firebase changes):
// chat pin (localStorage), draft preview in the chat list, auto-load older on
// scroll-top, "New messages" divider, jump-to-latest unread count, and the
// long-chat render hint. Runs real source blocks in a VM + static source gates.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

function between(source, startText, endText, label) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, "source block exists: " + (label || startText));
  return source.slice(start, end);
}

// ---------- 1. pin + draft preview helpers (real source in a VM) ----------
const helperSource = between(
  app,
  "function pinnedStorageKey()",
  "function chatLockStorageKey(code)",
  "v157 pin/draft helpers",
);

function makeStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
  };
}
const storage = makeStorage();
let user = "alice";
const ctx = {
  localStorage: storage,
  safeStorageGet: (key) => { try { return storage.getItem(key); } catch (_) { return null; } },
  myKey: () => user,
  draftStorageKey: (code) => "betachat-draft-" + user + "-" + code,
  JSON, Set, String, Array, Math,
  __setUser: (next) => { user = next; },
  __storage: storage,
};
vm.createContext(ctx);
vm.runInContext(helperSource, ctx, { filename: "app.js v157 pin/draft helpers" });

assert.equal(ctx.isChatPinned("chat-1"), false, "chat starts unpinned");
ctx.setChatPinned("chat-1", true);
assert.equal(ctx.isChatPinned("chat-1"), true, "pinned chat is remembered");
assert.deepEqual(JSON.parse(storage.getItem("betachat-pinned-alice")), ["chat-1"], "pin list stored under the account key");
ctx.setChatPinned("chat-2", true);
ctx.setChatPinned("chat-1", false);
assert.deepEqual(JSON.parse(storage.getItem("betachat-pinned-alice")), ["chat-2"], "unpin removes only that chat");
ctx.__setUser("bob");
assert.equal(ctx.isChatPinned("chat-2"), false, "pin state is per account");
ctx.__setUser("alice");
storage.setItem("betachat-pinned-alice", "{not json");
assert.equal(JSON.stringify(vm.runInContext("pinnedChatCodes()", ctx)), "[]", "corrupt pin list falls back to empty");
assert.equal(ctx.isChatPinned(""), false, "empty code is never pinned");

storage.setItem("betachat-draft-alice-chat-9", "  hello   world\nsecond line  ");
assert.equal(ctx.draftPreviewFor("chat-9"), "hello world second line", "draft preview is whitespace-normalised");
storage.setItem("betachat-draft-alice-chat-long", "x".repeat(120));
assert.equal(ctx.draftPreviewFor("chat-long").length, 60, "draft preview is capped at 60 characters");
assert.equal(ctx.draftPreviewFor("chat-empty"), "", "missing draft has no preview");
storage.setItem("betachat-draft-alice-chat-ws", "   \n  ");
assert.equal(ctx.draftPreviewFor("chat-ws"), "", "whitespace-only draft has no preview");

// ---------- 2. chat list: pinned sort + draft meta ----------
const renderListSource = between(app, "function renderChatList() {", "\n// ---------- create / join ----------", "renderChatList");
assert.match(renderListSource, /const isPinnedSafe = \(code\) => typeof isChatPinned === "function" && isChatPinned\(code\);/, "chat list guards the pin helper");
assert.match(renderListSource, /const draftPreviewSafe = \(code\) => typeof draftPreviewFor === "function" \? draftPreviewFor\(code\) : "";/, "chat list guards the draft preview helper");
assert.match(renderListSource, /const ap = isPinnedSafe\(a\.code\), bp = isPinnedSafe\(b\.code\);\s*\n\s*if \(ap !== bp\) return ap \? -1 : 1;/, "main list sorts pinned chats to the top (manual pin order, fallback lastActivity)");
assert.match(renderListSource, /draftPreview \? "Draft: " \+ draftPreview :/, "chat row meta shows the draft preview");
assert.match(renderListSource, /chat-row-pinned/, "pinned row gets its own class");
assert.match(renderListSource, /chat-row-draft/, "draft row gets its own class");
assert.match(renderListSource, /chat-row-pin" title="Pinned"/, "pinned row shows a pin marker");

// ---------- 3. draft change refreshes the list preview ----------
const draftSlice = between(app, "function draftStorageKey(code)", "// ---------- the typing flag ----------", "draft helpers");
assert.match(app, /markDraftChanged\(activeChatCode\);\s*\n\s*saveDraft\(\);\s*\n\s*scheduleDraftListRefresh\(\);/, "typing a draft schedules a chat-list refresh");
assert.match(draftSlice, /let draftListRefreshTimer = null;[\s\S]*?function scheduleDraftListRefresh\(\) \{[\s\S]*?setTimeout\([\s\S]*?renderChatList\(\);/, "draft list refresh is debounced and guarded");
assert.match(draftSlice, /if \(storageCleared \|\| \(activeChatCode === code && !draftInput\.value\)\) scheduleDraftListRefresh\(\);/, "clearing a sent draft refreshes the chat-list preview");

// ---------- 4. settings row + markup ----------
for (const id of ["pin-chat-btn", "pin-chat-label", "jump-latest-count"]) {
  assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
}
assert.match(app, /if \(pinChatLabel\) pinChatLabel\.textContent = \(typeof isChatPinned === "function" && isChatPinned\(activeChatCode\)\) \? "Unpin chat" : "Pin chat";/, "settings panel reflects pin state");
assert.match(app, /if \(pinChatBtn\) pinChatBtn\.addEventListener\("click", \(\) => \{[\s\S]*?setChatPinned\(code, next\);[\s\S]*?showToast\(next \? "Chat pinned" : "Chat unpinned", "success"\);/, "pin row toggles pin state with a toast");

// ---------- 5. new messages divider + open-chat anchor ----------
assert.match(app, /listenToMessages\(code\);\s*\n\s*\/\/ v\d+: capture the last-read stamp BEFORE markRead\(\) advances it[\s\S]*?newMessagesAnchorChat = code;\s*\n\s*newMessagesAnchorTs = Number\(myReadsCache\[code\] \|\| 0\);\s*\n\s*markRead\(code\);/, "open chat captures the read anchor before markRead advances it");
const renderSource = between(app, "function renderMessages(rawMsgs, arrivingMessageIds) {", "\n// ---------- reactions ----------", "renderMessages");
assert.match(renderSource, /else if \(child\.classList\.contains\("new-messages-divider"\)\) existingNodes\.set\("newdivider", child\);/, "existing New messages divider is reused");
assert.match(renderSource, /const newAnchorTs = \(typeof newMessagesAnchorTs === "number" && newMessagesAnchorChat === activeChatCode\) \? newMessagesAnchorTs : 0;/, "divider anchor is scoped to the open chat");
assert.match(renderSource, /if \(hasIncomingNew\) newDividerBeforeIndex = firstNew;/, "divider only appears when an incoming message is newer than the anchor");
assert.match(renderSource, /if \(messageIndex === newDividerBeforeIndex\) \{[\s\S]*?new-messages-divider" data-new-divider="1"[\s\S]*?<span>New messages<\/span>/, "divider is inserted before the first new message");
assert.match(renderSource, /if \(typeof bumpJumpLatestUnseen === "function"\) bumpJumpLatestUnseen\(arrivingMessageIds, wasNearBottom, msgs\);/, "new arrivals update the jump-to-latest unread count");
assert.match(app, /draftInput\.value = "";\s*\n\s*\/\/ v\d+: sending your own message dismisses the "New messages" divider\.\s*\n\s*newMessagesAnchorTs = 0;\s*\n\s*newMessagesAnchorChat = "";/, "sending clears the New messages divider");
assert.match(app, /function closeActiveChat\(\) \{[\s\S]*?newMessagesAnchorTs = 0;\s*\n\s*newMessagesAnchorChat = "";/, "closing the chat clears the divider anchor");

// ---------- 6. auto-load older on scroll-top + jump-latest count ----------
const scrollBlock = between(
  app,
  "let newMessagesAnchorTs = 0;",
  "// When the list gets shorter (software keyboard opening on Android",
  "scroll block",
);
const loadStart = app.indexOf("let loadingOlder = false;");
const loadEnd = app.indexOf("// The filter above only re-runs", loadStart);
const loadBlock = app.slice(loadStart, loadEnd);
assert.match(loadBlock, /let olderScrollRestorePending = false;/, "older-page restore flag exists");
assert.match(loadBlock, /olderScrollRestorePending = true;\s*\n\s*renderMessages\(msgs, arrivingMessageIds\);/, "older-page render is marked as a restore");
assert.match(loadBlock, /listenToMessages\(code\);\s*\n\s*olderScrollRestorePending = false;/, "restore flag clears after the older page settles");
assert.match(loadBlock, /ref\.off\("value", cb\);\s*\n\s*messagesListener = null;\s*\n\s*listenToMessages\(code\);/, "v156 listener handoff is preserved");
assert.match(scrollBlock, /if \(!activeChatCode \|\| searchActive\(\) \|\| loadingOlder \|\| olderScrollRestorePending \|\| !messagesMayHaveOlder\) return;/, "auto-load is guarded by chat, search, in-flight load, restore and page state");
assert.match(scrollBlock, /if \(messagesEl\.scrollHeight <= messagesEl\.clientHeight\) return;/, "auto-load skips chats that cannot scroll");
assert.match(scrollBlock, /if \(!readingLatest && messagesEl\.scrollTop <= 60\) loadOlderMessages\(\);/, "reaching the top triggers loadOlderMessages");
assert.match(scrollBlock, /if \(fromScrollEvent\) maybeAutoLoadOlderMessages\(\);/, "scroll handler still updates the button and auto-loads older only on a real scroll event");
assert.match(scrollBlock, /jumpLatestUnseen \+= added;/, "unseen count accumulates arrivals");
assert.match(scrollBlock, /jumpLatestCount\.textContent = text;/, "jump-to-latest badge shows the count");

// behavioural check of the scroll block helpers
const fakeCount = { textContent: "", hidden: true, classList: { toggle(cls, hide) { fakeCount.hidden = !!hide; } } };
const fakeBtn = { attrs: {}, classList: { toggle() {} }, setAttribute(k, v) { fakeBtn.attrs[k] = v; } };
const scrollCtx = {
  activeChatCode: "chat-1",
  searchActive: () => false,
  loadingOlder: false,
  olderScrollRestorePending: false,
  messagesMayHaveOlder: true,
  messagesEl: { scrollTop: 0, scrollHeight: 2000, clientHeight: 600, scrollTo() {}, addEventListener() {} },
  jumpLatestBtn: fakeBtn,
  jumpLatestCount: fakeCount,
  currentGroupsCache: {},
  myKey: () => "me",
  messageSenderKey: (m) => m.sender,
  loadCalls: 0,
  loadOlderMessages() { scrollCtx.loadCalls++; },
  updateJumpLatestButton() {},
  addEventListener() {},
  ResizeObserver: null,
  window: {},
  console, Set, Array, Math, Number, String,
};
vm.createContext(scrollCtx);
vm.runInContext(scrollBlock, scrollCtx, { filename: "app.js v157 scroll block" });

vm.runInContext("readingLatest = false", scrollCtx);
scrollCtx.maybeAutoLoadOlderMessages();
assert.equal(scrollCtx.loadCalls, 1, "scroll-top auto-loads the next older page");
scrollCtx.messagesEl.scrollTop = 200;
scrollCtx.maybeAutoLoadOlderMessages();
assert.equal(scrollCtx.loadCalls, 1, "auto-load does not fire away from the top");
scrollCtx.messagesEl.scrollTop = 0;
scrollCtx.loadingOlder = true;
scrollCtx.maybeAutoLoadOlderMessages();
assert.equal(scrollCtx.loadCalls, 1, "auto-load waits while a page is already loading");
scrollCtx.loadingOlder = false;
scrollCtx.olderScrollRestorePending = true;
scrollCtx.maybeAutoLoadOlderMessages();
assert.equal(scrollCtx.loadCalls, 1, "auto-load waits while the older-page scroll is being restored");
scrollCtx.olderScrollRestorePending = false;
scrollCtx.messagesEl.scrollHeight = 500;
scrollCtx.maybeAutoLoadOlderMessages();
assert.equal(scrollCtx.loadCalls, 1, "auto-load skips chats that fit on one screen");

// unseen count: only incoming non-deleted, non-system arrivals while scrolled up count
scrollCtx.messagesEl.scrollHeight = 2000;
scrollCtx.bumpJumpLatestUnseen(new Set(["a", "b", "c", "d"]), false, [
  { id: "a", sender: "them", ts: 5 },
  { id: "b", sender: "me", ts: 6 },
  { id: "c", sender: "them", system: true, ts: 7 },
  { id: "d", sender: "them", deleted: true, ts: 8 },
]);
assert.equal(vm.runInContext("jumpLatestUnseen", scrollCtx), 1, "only incoming visible arrivals add to the unseen count");
assert.equal(fakeCount.textContent, "1", "badge text shows the count");
assert.equal(fakeCount.hidden, false, "badge becomes visible");
scrollCtx.bumpJumpLatestUnseen(new Set(["e"]), true, [{ id: "e", sender: "them", ts: 9 }]);
assert.equal(vm.runInContext("jumpLatestUnseen", scrollCtx), 1, "arrivals while reading the latest are not counted");

// ---------- 7. long-chat perf + styles ----------
assert.match(css, /\.new-messages-divider\s*\{/, "New messages divider style exists");
assert.match(css, /\.new-messages-divider::before,\s*\.new-messages-divider::after\s*\{/, "New messages divider has both rule lines");
assert.match(css, /\.jump-latest-btn \.jump-latest-count\s*\{/, "jump-to-latest count badge style exists");
assert.match(css, /\.chat-row\.chat-row-pinned\s*\{/, "pinned row style exists");
assert.match(css, /\.chat-row\.chat-row-draft \.chat-row-meta\s*\{/, "draft row meta style exists");
assert.doesNotMatch(css, /\.msg-row\s*\{[^}]*content-visibility:\s*auto/, "message rows keep real layout heights (no content-visibility placeholder jump)");
assert.match(app, /loading="lazy" decoding="async"/, "chat images keep lazy loading and async decoding");

// ---------- 8. v181 mobile keyboard stability ----------
// Chrome Android resizes the layout viewport natively with the keyboard
// (interactive-widget=resizes-content). The visualViewport fallback must only
// follow height resizes, must not fight pinch-zoom, and must not run scroll
// writes inside ResizeObserver / visualViewport callbacks.
assert.match(html, /<meta name="viewport"[^>]*interactive-widget=resizes-content/, "viewport lets Android Chrome resize content for the keyboard");
assert.ok(html.includes('whatsnew-item"><strong>v181</strong>'), "v181 keyboard fix is listed in What's new");
assert.match(app, /window\.visualViewport\.addEventListener\("resize", update\);/, "visualViewport resize still updates the keyboard height");
assert.doesNotMatch(app, /visualViewport\.addEventListener\("scroll"/, "scroll-only visualViewport pans no longer trigger layout updates");
assert.match(app, /Math\.round\(vv\.height\)/, "visual viewport height is rounded to whole pixels");
assert.match(app, /if \(!zoomed\) \{\s*\n\s*const vh = Math\.round\(vv\.height\)/, "pinch-zoom does not resize the app container");
const observerBlock = between(app, "let pinLatestFrame = 0;", "if (window.ResizeObserver)", "pin helper");
assert.match(observerBlock, /function pinMessagesToLatestSoon\(\)/, "pin helper exists");
const observerCall = between(app, "if (window.ResizeObserver) {", "}", "resize observer");
assert.match(observerCall, /pinMessagesToLatestSoon\(\)/, "ResizeObserver defers to the pin helper");
assert.doesNotMatch(observerCall, /scrollTop\s*=/, "ResizeObserver never writes scrollTop synchronously");

const pinCtx = {
  chatView: { classList: { contains: () => false } },
  readingLatest: true,
  messagesEl: {
    scrollHeight: 1000, clientHeight: 500, scrollTop: 0, writes: 0,
  },
  frames: [],
  requestAnimationFrame: (fn) => { pinCtx.frames.push(fn); return pinCtx.frames.length; },
};
Object.defineProperty(pinCtx.messagesEl, "scrollTop", {
  get() { return this._st || 0; },
  set(v) { this.writes++; this._st = v; },
});
pinCtx.messagesEl.scrollTop = 0; pinCtx.messagesEl.writes = 0;
vm.runInNewContext(observerBlock, pinCtx);
pinCtx.pinMessagesToLatestSoon();
pinCtx.pinMessagesToLatestSoon();
assert.equal(pinCtx.frames.length, 1, "pin requests coalesce into one animation frame");
pinCtx.frames.shift()();
assert.equal(pinCtx.messagesEl.scrollTop, 1000, "pins to the newest row when the reader was at the bottom");
assert.equal(pinCtx.messagesEl.writes, 1, "one scroll write per pin");

pinCtx.messagesEl.scrollTop = 500; pinCtx.messagesEl.writes = 0;
pinCtx.pinMessagesToLatestSoon(); pinCtx.frames.shift()();
assert.equal(pinCtx.messagesEl.writes, 0, "already at the bottom: no redundant scroll write");

pinCtx.messagesEl.scrollTop = 0; pinCtx.messagesEl.writes = 0;
pinCtx.readingLatest = false;
pinCtx.pinMessagesToLatestSoon(); pinCtx.frames.shift()();
assert.equal(pinCtx.messagesEl.scrollTop, 0, "never yanks a reader who scrolled up");
assert.equal(pinCtx.messagesEl.writes, 0, "no scroll write while reading history");

console.log("PASS: v157 chat UX — pin sort, draft preview, auto-load older, New messages divider, jump-to-latest count, long-chat perf, mobile keyboard stability");
