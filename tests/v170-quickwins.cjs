"use strict";

// v170 quick wins — per-device sign out, About version + What's new, unread chip + Mark all read,
// screen-reader announcer, Settings search, lightbox zoom, Try-it checklist, Outbox panel.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

// ---------- static gates ----------
assert.match(app, /\/\/ ---------- v170: quick wins/);
for (const id of ["sr-announcer", "outbox-panel", "tryit-card", "tryit-close-btn", "onboarding-try-btn", "mark-all-read-btn", "settings-search-input", "settings-search-empty", "about-version-badge", "whats-new-btn", "modal-whatsnew-backdrop", "whatsnew-close-btn"]) {
  assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
}
for (const fn of ["announceForScreenReader", "markAllChatsAsRead", "applySettingsSearch", "getTryItState", "startTryIt", "tryItDone", "closeTryIt", "outboxItems", "renderOutboxPanel"]) {
  assert.match(app, new RegExp("function " + fn + "\\("), "function " + fn + " exists");
}
assert.match(app, /function signOutDeviceById\(id\) \{/, "per-device sign out helper exists");
assert.match(app, /function checkDeviceKickedSignal\(\) \{/, "kick signal check exists");
assert.match(app, /const toggleZoom = \(clientX, clientY\) => \{/, "lightbox zoom helper exists");
assert.match(app, /hint\.textContent = "← → move · Esc close · double-tap to zoom";/, "lightbox hint mentions zoom");
assert.match(app, /unread-chip-count/, "unread chip count updated in chat list");
assert.match(app, /data-device-signout="\$\{escapeAttr\(String\(d\.id\)\)\}"/, "device rows render a per-device Sign out button");
assert.ok(app.includes('if (typeof tryItDone === "function") tryItDone("open");'), "openChat ticks the try-it open task");
assert.ok(app.includes('if (typeof tryItDone === "function") tryItDone("actions");'), "message actions tick the try-it actions task");
assert.match(app, /if \(typeof checkDeviceKickedSignal === "function"\) checkDeviceKickedSignal\(\);/, "remote prefs apply checks the kick signal");
assert.match(app, /if \(!firstBatch && arrivingMessageIds\.length && typeof announceForScreenReader === "function"\)/, "incoming messages are announced to screen readers");

assert.match(css, /\.sr-only \{ position: absolute !important;/, "sr-only utility exists");
assert.match(css, /\.tryit-card \{ position: fixed; left: 16px;/, "try-it card is styled");
assert.match(css, /\.outbox-panel \{ position: fixed;/, "outbox panel is styled");
assert.match(css, /#modal-sidebar-menu-backdrop\.settings-searching \.chat-settings-row\.settings-extra:not\(\.settings-search-hide\) \{ display: flex; \}/, "settings search reveals matching extra rows");
assert.match(css, /\.about-version-badge \{/, "about version badge styled");
assert.match(css, /\.whatsnew-modal \{/, "what's new modal styled");
assert.match(css, /\.lightbox-stage img\.is-zoomed \{ cursor: zoom-out; \}/, "lightbox zoom state styled");
assert.match(css, /\.story-reaction-bar button:active \{ transform: scale\(\.9\); \}/, "story reaction buttons get press feedback");

// v171: chat list muted/silent flags, outbox per-item retry, story swipe
assert.match(app, /const mutedNow = !privateNow && !lockedNow && typeof isChatMuted === "function" && isChatMuted\(g\.code\);/, "chat rows compute muted state");
assert.match(app, /chat-row-flag-muted/, "muted indicator class exists");
assert.match(app, /chat-row-flag-silent/, "silent hours indicator class exists");
assert.match(app, /data-outbox-retry=/, "failed outbox rows get a Retry button");
assert.match(app, /outbox-retry"\)\)\.forEach/, "outbox retry handlers are wired");
assert.match(app, /const svContent = document\.getElementById\("story-viewer-content"\);/, "story viewer content ref exists");
assert.match(app, /if \(Math\.abs\(dx\) > 55 && Math\.abs\(dx\) > Math\.abs\(dy\) \* 1\.4\)/, "story swipe threshold exists");
assert.match(css, /\.chat-row-flag \{/, "chat row flag is styled");
assert.match(css, /\.outbox-retry \{/, "outbox retry is styled");

// ---------- VM harness for the v170 block ----------
const start = app.indexOf("// ---------- v170: quick wins");
const end = app.indexOf("// ---------- polls (groups only) ----------", start);
assert.ok(start >= 0 && end > start, "v170 block exists");
const block = app.slice(start, end);

function makeClassList() {
  const s = new Set();
  return {
    add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c),
    toggle: (c, f) => { if (f === undefined ? !s.has(c) : !!f) s.add(c); else s.delete(c); return s.has(c); },
  };
}
function makeEl(id) {
  const listeners = {};
  const el = {
    id, textContent: "", innerHTML: "", value: "", hidden: false, style: {}, _attr: null,
    classList: makeClassList(),
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    click() { (listeners.click || []).forEach((fn) => fn({ target: el })); },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    getAttribute(n) { return n === "data-tryit" ? el._attr : null; },
    setAttribute(n, v) { if (n === "data-tryit") el._attr = v; },
  };
  return el;
}
const els = {};
const getEl = (id) => (els[id] = els[id] || makeEl(id));
const storage = new Map();
const toasts = [];
const dbWrites = [];
const timers = [];
const ctx = {
  el: getEl,
  localStorage: { setItem: (k, v) => storage.set(k, String(v)), getItem: (k) => (storage.has(k) ? storage.get(k) : null), removeItem: (k) => storage.delete(k) },
  document: { getElementById: (id) => getEl(id), querySelector: () => null },
  safeStorageGet: (k) => (storage.has(k) ? storage.get(k) : null),
  BETACHAT_VERSION: "170.0.0",
  myKey: () => "alice",
  username: "alice",
  currentGroupsCache: {
    g1: { name: "School", code: "g1", lastActivity: 500, lastSender: "bob" },
    g2: { name: "Locked", code: "g2", lastActivity: 400, lastSender: "bob" },
  },
  myReadsCache: { g1: 100, g2: 0 },
  isChatLockGateActive: (c) => c === "g2",
  db: { ref: (p) => ({ set: () => { dbWrites.push(p); return Promise.resolve(); } }) },
  firebase: { database: { ServerValue: { TIMESTAMP: 1 } } },
  outgoingQueue: [{ code: "g1", msg: { text: "hi offline" } }],
  failedOutgoing: [{ code: "g1", msg: { fileName: "doc.pdf" } }],
  escapeHtml: (s) => String(s),
  showToast: (msg, tone) => toasts.push({ msg, tone }),
  renderChatList: () => { ctx.__renders = (ctx.__renders || 0) + 1; },
  setTimeout: (fn) => { timers.push(fn); return timers.length; },
  closeOnboardingModal: () => { ctx.__onbClosed = true; },
  console,
};
vm.createContext(ctx);
vm.runInContext(block + "\nthis.__api = { announceForScreenReader, markAllChatsAsRead, applySettingsSearch, getTryItState, startTryIt, tryItDone, closeTryIt, outboxItems, renderOutboxPanel };", ctx);
const api = ctx.__api;

// about version badge is filled from BETACHAT_VERSION
assert.equal(getEl("about-version-badge").textContent, "BetaChat v170", "About badge shows the app version");

// try-it checklist flow
api.startTryIt();
assert.equal(getEl("tryit-card").classList.contains("hidden"), false, "Try-it card shows after starting");
api.tryItDone("open");
assert.equal(api.getTryItState().open, true, "open task ticked");
api.tryItDone("actions");
api.tryItDone("search");
assert.equal(api.getTryItState().dismissed, true, "completing all tasks dismisses the card");
assert.equal(getEl("tryit-card").classList.contains("hidden"), true, "card hides when done");
assert.ok(toasts.some((t) => /ready/i.test(t.msg)), "completion toast shown");
api.startTryIt();
api.closeTryIt();
assert.equal(api.getTryItState().dismissed, true, "close button dismisses the card");

// mark all read (skips locked chats)
api.markAllChatsAsRead();
assert.ok(ctx.myReadsCache.g1 >= 500, "unread unlocked chat marked read (watermark covers lastActivity)");
assert.equal(ctx.myReadsCache.g2, 0, "locked chat stays unread");
assert.deepEqual(dbWrites, ["reads/g1/alice"], "only the unlocked unread chat writes a read stamp");
assert.ok(toasts.some((t) => /caught up/i.test(t.msg)), "caught up toast shown");

// outbox panel
api.renderOutboxPanel();
const outbox = getEl("outbox-panel");
assert.equal(outbox.classList.contains("hidden"), false, "outbox panel shown when messages wait");
assert.match(outbox.innerHTML, /hi offline/, "queued message text listed");
assert.match(outbox.innerHTML, /doc\.pdf/, "failed file listed");
assert.equal(api.outboxItems().length, 2, "both queued and failed messages are outbox items");

// screen reader announcer
api.announceForScreenReader("New message from Bob");
timers.forEach((fn) => fn());
assert.equal(getEl("sr-announcer").textContent, "New message from Bob", "screen reader announcer receives the text");

console.log("PASS: v170 quick wins — per-device sign out, About version + What's new, unread chip + Mark all read, SR announcer, settings search, lightbox zoom, Try-it checklist, Outbox panel");
