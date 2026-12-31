"use strict";

// v172 polish round — per-chat unread numbers + tab title total, Outbox Retry all + auto-retry timer,
// swipe chat rows (left = mute, right = pin), lightbox Save, settings export/import JSON,
// "?" keyboard shortcuts modal, undo toast for delete-for-me, Pinned filter, story hold-to-pause, a11y audit.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
const ui = fs.readFileSync(path.join(root, "js", "ui.js"), "utf8");

// ---------- static gates ----------
assert.match(app, /\/\/ ---------- v172: polish round/);
for (const id of ["chat-filter-pinned", "modal-shortcuts-backdrop", "shortcuts-close-btn", "shortcuts-help-btn", "settings-export-btn", "settings-import-btn", "settings-import-input"]) {
  assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
}
for (const fn of ["unreadMsgCountStamp", "knownUnreadMsgCount", "updateUnreadTitle", "applyUnreadCountToRow", "fetchUnreadMsgCountsFor", "attachChatRowSwipe", "storyPause", "storyResume", "outboxRetryAll", "outboxAutoTick", "isExportableSettingKey", "exportSettingsJson", "importSettingsFromJson", "openShortcutsModal", "closeShortcutsModal", "unhideMessageForMe"]) {
  assert.match(app, new RegExp("function " + fn + "\\("), "function " + fn + " exists");
}
assert.ok(app.includes("updateUnreadTitle(unreadCount)"), "renderChatList updates the unread tab-title total");
assert.ok(app.includes("fetchUnreadMsgCountsFor(Object.values(currentGroupsCache))"), "renderChatList fetches per-chat unread counts");
assert.ok(app.includes("if (typeof attachChatRowSwipe === \"function\") attachChatRowSwipe(row);"), "chat rows attach the swipe handler");
assert.ok(app.includes('class="chat-row-unread-badge"'), "unread rows render a numeric badge");
assert.ok(app.includes('showToast("Message deleted for you", "success", {') && app.includes('label: "Undo"'), "delete-for-me offers an Undo toast action");
assert.ok(app.includes("const saveLink = document.createElement(\"a\");") && app.includes('saveLink.className = "lightbox-save";'), "lightbox has a Save link");
assert.ok(app.includes("saveLink.href = saveHref;"), "lightbox Save href follows the shown photo");
assert.ok(app.includes('id="outbox-retry-all"') && app.includes("outboxRetryAll()"), "outbox panel has Retry all wired");
assert.ok(app.includes("if (start.paused && typeof storyResume === \"function\")"), "story pointerup resumes after a hold");
assert.ok(app.includes("storySwipeStart.paused = !!storyPause();"), "story pointerdown pauses the timer");
assert.ok(app.includes("storyDeadlineAt = Date.now() + STORY_DURATION_MS;"), "story timer deadline is tracked for resume");
assert.ok(app.includes('String(e.key || "").toLowerCase() === "f"'), "Ctrl/Cmd+F focuses the in-chat search");
assert.ok(app.includes('if (e.key === "?")'), "? opens the shortcuts modal");
assert.match(app, /function readWatermarkForChat\(code\)/, "clock-skew-proof read watermark exists");
assert.match(app, /function isActivelyViewingChat\(code\)/, "open visible chat unread guard exists");
assert.ok(app.includes('if (k.indexOf("betachat-weblock-") === 0) return k === "betachat-weblock-timeout";'), "app lock PIN records are never exportable");
assert.match(app, /function markAllChatsAsRead\(\)[\s\S]{0,900}readWatermarkForChat/, "mark all read uses the same watermark");
assert.ok(html.includes('<div class="whatsnew-item"><strong>v172</strong>'), "What's new lists v172");

// Pinned filter chip + CSS + ui.js empty state
assert.ok(html.includes('id="chat-filter-pinned"') && html.includes('data-filter="pinned"'), "Pinned chip present");
assert.ok(css.includes('.sidebar[data-filter="pinned"] .chat-row:not(.chat-row-pinned)'), "Pinned filter hides non-pinned rows");
assert.ok(ui.includes('pinned: "<strong>No pinned chats yet</strong>') && ui.includes('f === "pinned"'), "ui.js handles the Pinned filter");

// CSS gates
assert.match(css, /\.chat-row-unread-badge \{/, "unread badge styled");
assert.match(css, /\.outbox-retry-all \{/, "outbox retry-all styled");
assert.match(css, /\.lightbox-save \{/, "lightbox save styled");
assert.match(css, /\.shortcuts-modal \{/, "shortcuts modal styled");
assert.match(css, /\.toast-action \{/, "toast action button styled");
assert.match(css, /:where\(button, a, \[role="button"\], input, textarea, select, \.chip\):focus-visible \{/, "global focus-visible ring");

// a11y gate: every .icon-btn button has an accessible name (aria-label)
{
  const re = /<button\b([^>]*)>/g;
  let m;
  const missing = [];
  while ((m = re.exec(html))) {
    if (!/class="[^"]*icon-btn/.test(m[1]) || /aria-label=/.test(m[1])) continue;
    missing.push(html.slice(0, m.index).split("\n").length);
  }
  assert.deepEqual(missing, [], "every .icon-btn button has aria-label (lines: " + missing.join(",") + ")");
}

// ---------- behaviour (VM) ----------
const marker = "// ---------- v172: polish round";
const block = app.slice(app.indexOf(marker));
assert.ok(block.includes("function outboxRetryAll()"), "v172 block extracted");

const mem = new Map();
const localStorage = {
  get length() { return mem.size; },
  key(i) { return Array.from(mem.keys())[i]; },
  getItem(k) { return mem.has(k) ? mem.get(k) : null; },
  setItem(k, v) { mem.set(k, String(v)); },
};
const calls = [];
const toasts = [];
const ctx = {
  console, Date, JSON, Math, String, Number, Object, Array, Error, Map, Set,
  document: {
    title: "",
    getElementById: () => null,
    querySelector: () => null,
    addEventListener: () => {},
    createElement: () => ({ classList: { add() {}, remove() {} }, style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => ({ textContent: "" }) }),
  },
  localStorage,
  setTimeout: (fn) => { calls.push(["timeout", typeof fn]); return calls.length; },
  clearTimeout: () => { calls.push(["clear"]); },
  setInterval: () => 0,
  navigator: { onLine: true },
  currentGroupsCache: {}, myReadsCache: {}, username: "me", myKey: () => "me",
  screenApp: null, chatView: null, storyViewer: null,
  showToast: (m, t) => toasts.push([m, t]),
  drainOutgoingQueue: () => { calls.push(["drain"]); },
  updateConnectionUi: () => { calls.push(["conn"]); },
  renderOutboxPanel: () => { calls.push(["panel"]); },
  renderChatList: () => { calls.push(["list"]); },
  isChatMuted: (code) => code === "muted-chat",
  setChatNotifyMode: (code, mode) => { calls.push(["mode", code, mode]); },
  isChatPinned: () => false,
  setChatPinned: (code, pin) => { calls.push(["pin", code, pin]); },
  failedOutgoing: [], outgoingQueue: [],
  STORY_DURATION_MS: 5000, storyViewerTimer: 77, nextStory: () => {},
};
vm.createContext(ctx);
vm.runInContext(block, ctx);

// 1. unread tab-title total + known per-chat count
{
  ctx.username = "me";
  ctx.currentGroupsCache = { a: { code: "a", lastActivity: 100, lastSender: "bob" }, b: { code: "b", lastActivity: 50, lastSender: "me" } };
  ctx.myReadsCache = { a: 0, b: 0 };
  assert.equal(ctx.updateUnreadTitle(0), 1, "one unread chat -> total 1");
  assert.equal(ctx.document.title, "(1) BetaChat");
  const g = ctx.currentGroupsCache.a;
  vm.runInContext("unreadMsgCountCache.a = { stamp: unreadMsgCountStamp(currentGroupsCache.a), n: 3 };", ctx);
  assert.equal(ctx.knownUnreadMsgCount(g), 3, "known count returned");
  assert.equal(ctx.updateUnreadTitle(0), 3, "tab title total uses message counts");
  assert.equal(ctx.document.title, "(3) BetaChat");
  ctx.myReadsCache.a = 100;
  assert.equal(ctx.updateUnreadTitle(0), 0, "read chat clears the total");
  assert.equal(ctx.document.title, "BetaChat");
}

// 2. swipe row: left = mute, right = pin (ignores vertical/mouse/short swipes)
{
  const listeners = {};
  const row = { dataset: { code: "c1" }, addEventListener: (t, fn) => { listeners[t] = fn; } };
  ctx.attachChatRowSwipe(row);
  calls.length = 0; toasts.length = 0;
  listeners.pointerdown({ pointerType: "mouse", clientX: 0, clientY: 0, target: null });
  listeners.pointerup({ pointerType: "mouse", clientX: -100, clientY: 0, pointerId: undefined });
  assert.deepEqual(calls, [], "mouse swipes are ignored");
  listeners.pointerdown({ pointerType: "touch", clientX: 100, clientY: 10, pointerId: 1, target: null });
  listeners.pointerup({ pointerType: "touch", clientX: 20, clientY: 12, pointerId: 1 });
  assert.deepEqual(calls.find((c) => c[0] === "mode"), ["mode", "c1", "muted"], "swipe left mutes");
  assert.deepEqual(toasts[0], ["Chat muted", "success"]);
  calls.length = 0; toasts.length = 0;
  listeners.pointerdown({ pointerType: "touch", clientX: 100, clientY: 10, pointerId: 2, target: null });
  listeners.pointerup({ pointerType: "touch", clientX: 180, clientY: 12, pointerId: 2 });
  assert.deepEqual(calls.find((c) => c[0] === "pin"), ["pin", "c1", true], "swipe right pins");
  assert.deepEqual(toasts[0], ["Chat pinned", "success"]);
  calls.length = 0;
  listeners.pointerdown({ pointerType: "touch", clientX: 100, clientY: 10, pointerId: 3, target: null });
  listeners.pointerup({ pointerType: "touch", clientX: 100, clientY: 90, pointerId: 3 });
  assert.deepEqual(calls, [], "vertical scroll is not a swipe");
}

// 3. outbox Retry all moves failed items to the queue and drains
{
  ctx.failedOutgoing = [{ code: "a", msg: { text: "one" } }, { code: "b", msg: { text: "two" } }];
  ctx.outgoingQueue = [];
  calls.length = 0; toasts.length = 0;
  assert.equal(ctx.outboxRetryAll(), 2, "moved two failed items");
  assert.equal(ctx.failedOutgoing.length, 0);
  assert.equal(ctx.outgoingQueue.length, 2);
  assert.ok(calls.some((c) => c[0] === "drain"), "drain triggered when online");
  assert.equal(toasts[0][0], "Retrying 2 messages…");
}

// 4. settings export/import whitelist
{
  assert.equal(ctx.isExportableSettingKey("betachat-theme"), true);
  assert.equal(ctx.isExportableSettingKey("betachat-muted-abc"), true);
  assert.equal(ctx.isExportableSettingKey("betachat-device-id"), false, "device id never exported");
  assert.equal(ctx.isExportableSettingKey("betachat-draft-me-abc"), false, "drafts never exported");
  assert.equal(ctx.isExportableSettingKey("betachat-hidden-msgs-me-abc"), false, "hidden msgs never exported");
  assert.equal(ctx.isExportableSettingKey("betachat-weblock-hash"), false, "app lock never exported");
  assert.equal(ctx.isExportableSettingKey("betachat-weblock-alice"), false, "app lock PIN record never exported");
  assert.equal(ctx.isExportableSettingKey("betachat-weblock-timeout"), true, "auto-lock timeout preference is exportable");
  localStorage.setItem("betachat-theme", "light");
  // import: only whitelisted keys are written
  const n = ctx.importSettingsFromJson(JSON.stringify({ settings: { "betachat-theme": "dark", "betachat-muted-x": "true", "betachat-draft-x": "secret", "evil": "1" } }));
  assert.equal(n, 2, "only whitelisted settings imported");
  assert.equal(localStorage.getItem("betachat-theme"), "dark");
  assert.equal(localStorage.getItem("betachat-muted-x"), "true");
  assert.equal(localStorage.getItem("betachat-draft-x"), null);
  assert.equal(localStorage.getItem("evil"), null);
  assert.throws(() => ctx.importSettingsFromJson("not json"), /valid JSON/);
  assert.throws(() => ctx.importSettingsFromJson(JSON.stringify({ nope: 1 })), /Not a BetaChat settings file/);
}

// 5. story hold-to-pause and resume
{
  ctx.storyViewer = { classList: { contains: () => false } };
  assert.equal(ctx.storyPause(), true, "pause clears the active timer");
  assert.equal(ctx.storyViewerTimer, null);
  ctx.storyDeadlineAt = Date.now() + 5000;
  ctx.storyResume();
  assert.ok(ctx.storyViewerTimer, "resume schedules a timer again");
  ctx.storyViewer = { classList: { contains: () => true } };
  ctx.storyViewerTimer = null;
  assert.equal(ctx.storyPause(), false, "hidden viewer is not paused");
}

// 6. unread fix: read watermark beats sender clock skew + open chat never counted unread
{
  const start = app.indexOf("// v172 fix: a chat you are looking at right now");
  const end = app.indexOf("function markReadAfterDeliveries(");
  assert.ok(start >= 0 && end > start, "markRead block extracted");
  const future = Date.now() + 60 * 60 * 1000; // sender clock 1 hour ahead
  const writes = [];
  let renders = 0;
  const rctx = {
    console, Date, Math, Number, Object, Array, String,
    document: { visibilityState: "visible" },
    currentGroupsCache: { c: { code: "c", lastActivity: future, lastSender: "bob" } },
    myReadsCache: {},
    activeChatCode: "c",
    lastRenderedMsgs: [{ id: "m1", ts: future, sender: "bob" }],
    username: "me",
    myKey: () => "me",
    db: { ref: (p) => ({ set: (v) => { writes.push([p, v]); return Promise.resolve(); } }) },
    renderChatList: () => { renders++; },
  };
  vm.createContext(rctx);
  vm.runInContext(app.slice(start, end), rctx);
  assert.equal(rctx.isActivelyViewingChat("c"), true, "open visible chat detected");
  assert.equal(rctx.isActivelyViewingChat("other"), false, "other chats not treated as open");
  rctx.document.visibilityState = "hidden";
  assert.equal(rctx.isActivelyViewingChat("c"), false, "hidden tab is not viewing");
  rctx.document.visibilityState = "visible";
  rctx.markRead("c");
  assert.ok(rctx.myReadsCache.c > future, "read watermark clears even a fast sender clock");
  assert.ok(renders >= 1, "chat list re-renders after advancing the watermark");
  assert.equal(writes.length, 1, "one read write issued");
  assert.equal(writes[0][0], "reads/c/me", "read path scoped to own account");
  assert.equal(writes[0][1], rctx.myReadsCache.c, "written value matches local watermark");
  rctx.document.visibilityState = "hidden";
  rctx.markRead("c");
  assert.equal(writes.length, 1, "hidden tab writes no seen receipt");
}

// 7. v175 unread badge race: stale count fetches and late read snapshots must not repaint unread on an open chat
{
  assert.match(app, /const stillUnread = !!g && !lockGate && !viewing &&/, "applyUnreadCountToRow checks live viewing/read state");
  assert.match(app, /if \(!liveGroup \|\| unreadMsgCountStamp\(liveGroup\) !== stamp\) return;/, "stale unread count fetch is dropped when the stamp changed");
  assert.match(app, /if \(serverRead > Number\(myReadsCache\[code\] \|\| 0\)\) \{/, "late reads snapshot cannot roll back optimistic watermark");
  assert.match(app, /if \(typeof isActivelyViewingChat === "function" && isActivelyViewingChat\(g\.code\)\) return;\n    const lastRead = myReadsCache\[g\.code\] \|\| 0;\n    if \(\(g\.lastActivity \|\| 0\) > lastRead/, "unread total excludes the chat being viewed");
  const start = app.indexOf("function unreadMsgCountStamp(g)");
  const end = app.indexOf("function fetchUnreadMsgCountsFor(groups)");
  assert.ok(start >= 0 && end > start, "unread count helpers extracted");
  let badge = null;
  const trailing = {
    querySelector: (sel) => (sel === ".chat-row-unread-badge" ? badge : null),
    appendChild: (el) => { badge = el; },
  };
  const row = { __bcChat: { unreadMsgN: 21 }, querySelector: (sel) => (sel === ".chat-row-trailing" ? trailing : null) };
  const makeEl = () => ({ className: "", textContent: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() { badge = null; } });
  const uctx = {
    console, Date, Math, Number, Object, Array, String,
    document: { querySelector: () => row, createElement: () => makeEl() },
    currentGroupsCache: { c: { code: "c", lastActivity: 5000, lastSender: "bob" } },
    myReadsCache: { c: 0 },
    activeChatCode: "c",
    username: "me",
    isActivelyViewingChat: (code) => code === uctx.activeChatCode,
    isChatLockGateActive: () => false,
    updateUnreadTitle: () => {},
  };
  vm.createContext(uctx);
  vm.runInContext(app.slice(start, end), uctx);
  uctx.applyUnreadCountToRow("c", 21);
  assert.equal(badge, null, "stale count does not paint a badge on the chat being viewed");
  assert.equal(row.__bcChat.unreadMsgN, null, "row cache reflects cleared badge");
  uctx.activeChatCode = "other";
  uctx.applyUnreadCountToRow("c", 21);
  assert.ok(badge && badge.textContent === "21", "unread chat still gets its count badge");
  uctx.myReadsCache.c = 6000;
  uctx.applyUnreadCountToRow("c", 21);
  assert.equal(badge, null, "already-read chat badge is removed");
}

console.log("PASS: v172 polish — unread numbers/title, unread fix, outbox retry all, chat swipe, lightbox save, settings export/import, shortcuts, undo toast, pinned filter, story hold, a11y");
