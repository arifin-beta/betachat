"use strict";

// v153: browser behavior test for chat archive + per-chat password lock.
// Runs the real source blocks from js/app.js against real markup slices from
// index.html and the real stylesheets, with a minimal app fixture.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const style = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
const theme = fs.readFileSync(path.join(root, "css", "theme.css"), "utf8");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");

function between(source, startText, endText, label) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, `source block exists: ${label || startText}`);
  return source.slice(start, end);
}

const settingsPanel = between(html, "  <!-- CHAT SETTINGS PANEL", "  <!-- MEMBERS MODAL -->", "chat settings panel markup");
const lockModal = between(html, "  <!-- CHAT LOCK MODAL (v153) -->", "  <!-- WALLPAPER MODAL -->", "chat lock modal markup");
const lockScreen = between(html, '        <div id="chat-lock-screen"', '        <div id="search-bar"', "lock screen markup");

const helperSource = between(
  app,
  "// ---------- v153: chat archive + per-chat lock (storage + password hashing) ----------",
  "// Sounds & vibration for the whole app (per-chat muting stays the switch above).",
  "archive/lock helpers",
);
const renderListSource = between(app, "function renderChatList() {", "\n// ---------- create / join ----------", "renderChatList");
const openChatSource = between(
  app,
  "function openChat(code) {",
  "// Clear every piece of per-chat chrome that is cached between renders.",
  "openChat + enterOpenChatSession",
);
const closeChatSource = between(app, "function closeActiveChat() {", 'backBtn.addEventListener("click", () => {', "closeActiveChat");
const handlerSource = between(
  app,
  "// v153: archive / lock rows and the lock screen + password modal.",
  "function openActiveDmProfile() {",
  "archive/lock handlers",
);
const modalAccessibility = between(
  app,
  "(function setupModalAccessibility() {",
  "\n})();",
  "modal accessibility",
) + "\n})();";

const fixture = `
window.el = (id) => document.getElementById(id);
window.myKey = () => window.testUserKey || "alice";
window.safeStorageGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
window.draftStorageKey = (code) => "betachat-draft-" + myKey() + "-" + code;
window.showToast = (msg, kind) => { (window.toasts = window.toasts || []).push({ msg, kind }); };
window.escapeHtml = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.profileFor = (key, fallback) => ({ name: fallback || key, color: "#228866", avatar: "" });
window.otherMemberKeys = (g) => Object.keys(g.members || {}).filter((k) => k !== myKey());
window.colorFromName = () => "#228866";
window.initials = (name) => String(name || "").trim().slice(0, 2).toUpperCase();
window.avatarInnerHtml = () => "F";
window.safeImageSrc = (v) => v || "";
window.isBirthdayToday = () => false;
window.sweetheartNameHtml = () => "";
window.timeLabel = () => "12:00";
window.updateAppBadge = (v) => { window.badgeValue = v; };
window.renderAnnouncementBanner = () => {};
window.renderBirthdayBanner = () => {};
window.renderAnniversaryBanner = () => {};
window.renderBirthdayWeek = () => {};
window.renderInstallBanner = () => {};
window.closeComposerEmojis = () => {};
window.username = "Me";
window.myReadsCache = {};
window.joinRequestCounts = {};
window.chatsLoadedOnce = true;
window.membersBtn = { click() {} };
window.chatListSearch = { value: "" };
window.chatListEl = document.getElementById("chat-list");
window.chatListCount = document.getElementById("chat-list-count");
window.archiveChatBtn = document.getElementById("archive-chat-btn");
window.archiveChatLabel = document.getElementById("archive-chat-label");
window.pinChatBtn = document.getElementById("pin-chat-btn");
window.pinChatLabel = document.getElementById("pin-chat-label");
window.lockChatBtn = document.getElementById("lock-chat-btn");
window.lockChatStatus = document.getElementById("lock-chat-status");
window.chatSettingsBackdrop = document.getElementById("modal-chat-settings-backdrop");
window.chatView = document.getElementById("chat-view");
window.emptyState = document.getElementById("empty-state");
window.messagesEl = document.getElementById("messages");
window.draftInput = document.getElementById("draft-input");
window.backBtn = document.getElementById("back-btn");
window.chatNameEl = document.getElementById("chat-name");
window.avatarChat = document.getElementById("avatar-chat");
window.avatarPaintCache = new Map();
window.parkedMessageRows = new Map();
window.searchBar = document.createElement("div"); searchBar.classList.add("hidden");
window.searchInput = { value: "" };
window.searchQuery = "";
window.resetSearchFilters = () => {};
window.resetChatChrome = () => { window.resetChromeCalls = (window.resetChromeCalls || 0) + 1; };
window.setSendStatus = () => {};
window.clearReplyPreview = () => {};
window.clearTyping = () => {};
window.botFeatureUid = () => "";
window.syncBotFeedback = () => {};
window.cleanupChatListeners = () => { window.cleanupCalls = (window.cleanupCalls || 0) + 1; };
window.restoreDraft = () => { window.restoreDraftCalls = (window.restoreDraftCalls || 0) + 1; };
window.applyWallpaper = () => {};
window.messagePageLimit = 0;
window.MESSAGE_PAGE = 40;
window.botDmCodeFor = () => "";
window.ensureBotDm = () => {};
window.listenToMessages = (code) => { window.listenCalls = (window.listenCalls || 0) + 1; window.lastListenCode = code; };
window.markRead = () => { window.markReadCalls = (window.markReadCalls || 0) + 1; };
window.refreshDeletionBanner = () => {};
window.drainOutgoingQueue = () => {};
window.hideDeletionBanner = () => {};
window.closeMessageInfo = () => {};
try { history.pushState = function () {}; } catch (_) {}
window.refreshChatSettingsPanel = function () {
  window.settingsRefreshCount = (window.settingsRefreshCount || 0) + 1;
  if (window.pinChatLabel) pinChatLabel.textContent = isChatPinned(activeChatCode) ? "Unpin chat" : "Pin chat";
  if (window.archiveChatLabel) archiveChatLabel.textContent = isChatArchived(activeChatCode) ? "Unarchive chat" : "Archive chat";
  if (window.lockChatStatus) lockChatStatus.textContent = isChatLocked(activeChatCode) ? "On" : "Off";
};
window.currentGroupsCache = {
  c1: { code: "c1", name: "Study group", isDirect: false, members: { alice: "Me", bob: "Bob" }, lastActivity: 300, lastMessage: "secret preview", lastSender: "bob" },
  c2: { code: "c2", name: "Bob", isDirect: true, members: { alice: "Me", bob: "Bob" }, lastActivity: 200, lastMessage: "hi there", lastSender: "bob" },
};
window.activeChatCode = null;
`;

const page_html = `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><style>${style}\n${theme}</style></head>
<body>
  <aside id="sidebar" class="sidebar">
    <div id="chat-list-count"></div>
    <div id="chat-list" class="chat-list" tabindex="0"></div>
  </aside>
  <div id="empty-state" class="empty-state hidden"></div>
  <div id="chat-view" class="chat-view hidden">
    <div class="chat-header">
      <button id="back-btn" class="back-btn">‹</button>
      <div id="avatar-chat" class="avatar"></div>
      <div class="chat-header-info"><div id="chat-name" class="chat-name"></div><div id="chat-meta" class="chat-meta"></div></div>
      <button id="chat-settings-btn" class="icon-btn">⋯</button>
    </div>
    ${lockScreen}
    <div id="messages" class="messages"><div class="msg-row" data-msg-id="m1">secret message</div></div>
    <div class="composer"><textarea id="draft-input" class="input"></textarea><button id="send-btn" class="send-btn"></button></div>
    <div id="send-status" class="send-status"></div>
  </div>
  ${settingsPanel}
  ${lockModal}
</body></html>`;

(async () => {
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://betachat.test/**", (route) => {
      if (route.request().resourceType() === "document") return route.fulfill({ status: 200, contentType: "text/html", body: page_html });
      return route.abort();
    });
    await page.goto("https://betachat.test/index.html");
    await page.addScriptTag({ content: fixture });
    await page.addScriptTag({ content: helperSource });
    await page.addScriptTag({ content: renderListSource });
    await page.addScriptTag({ content: openChatSource });
    await page.addScriptTag({ content: closeChatSource });
    await page.addScriptTag({ content: modalAccessibility });
    await page.addScriptTag({ content: handlerSource });

    const state = (fn, arg) => page.evaluate(fn, arg);
    const isHidden = (sel) => page.locator(sel).evaluate((el) => el.classList.contains("hidden"));
    const listRows = () => page.locator("#chat-list .chat-row").evaluateAll((rows) => rows.map((r) => ({ code: r.dataset.code, meta: r.querySelector(".chat-row-meta").textContent, cls: r.className })));

    // ---------- 1. initial list ----------
    await state(() => renderChatList());
    let rows = await listRows();
    assert.deepEqual(rows.map((r) => r.code), ["c1", "c2"], "both chats appear in the main list");
    assert.equal(await page.locator("#chat-list-count").textContent(), "2", "count shows both chats");
    assert.equal(await page.locator(".chat-archived-heading").count(), 0, "no archived heading before archiving");

    // ---------- 2. open chat, archive it from settings ----------
    await page.locator('#chat-list .chat-row[data-code="c1"]').click();
    assert.equal(await isHidden("#chat-view"), false, "openChat shows the chat view");
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), false, "unlocked chat is not gated");
    assert.equal(await state(() => window.listenCalls), 1, "opening an unlocked chat starts its message listener");
    assert.equal(await state(() => window.markReadCalls), 1, "opening an unlocked chat marks it read");

    await page.locator("#chat-settings-btn").click();
    await state(() => { refreshChatSettingsPanel(); document.getElementById("modal-chat-settings-backdrop").classList.remove("hidden"); });
    assert.equal(await page.locator("#archive-chat-label").textContent(), "Archive chat", "settings row starts as Archive chat");
    assert.equal(await page.locator("#lock-chat-status").textContent(), "Off", "lock row starts Off");
    await page.locator("#archive-chat-btn").click();
    assert.equal(await isHidden("#modal-chat-settings-backdrop"), true, "archiving closes the settings panel");
    assert.equal(await isHidden("#chat-view"), true, "archiving the open chat closes the chat view");
    assert.deepEqual(JSON.parse(await state(() => localStorage.getItem("betachat-archived-alice"))), ["c1"], "archive list is saved per account");
    assert.deepEqual((await listRows()).map((r) => r.code), ["c2"], "archived chat leaves the main list");
    assert.equal(await page.locator("#chat-list-count").textContent(), "1", "main list count excludes archived chats");
    assert.equal(await page.locator(".chat-archived-heading .chat-archived-count").textContent(), "1", "archived heading shows how many are hidden");
    assert.equal(await isHidden(".chat-archived-heading"), false, "archived heading is visible");
    assert.ok((await state(() => window.toasts.slice(-1)[0].msg)) === "Chat archived", "archive shows a toast");

    // archived rows stay out of the main list until expanded
    await page.locator(".chat-archived-heading").click();
    rows = await listRows();
    assert.deepEqual(rows.map((r) => r.code), ["c2", "c1"], "expanding the heading reveals the archived row after the main list");
    assert.match(rows[1].cls, /archived-row/, "archived row is marked");
    assert.equal(await page.locator(".chat-archived-heading").getAttribute("aria-expanded"), "true", "heading reports expanded state");

    // ---------- 3. unarchive restores it ----------
    await page.locator('#chat-list .chat-row[data-code="c1"]').click();
    await state(() => { refreshChatSettingsPanel(); document.getElementById("modal-chat-settings-backdrop").classList.remove("hidden"); });
    assert.equal(await page.locator("#archive-chat-label").textContent(), "Unarchive chat", "settings row switches to Unarchive for an archived chat");
    await page.locator("#archive-chat-btn").click();
    assert.deepEqual((await listRows()).map((r) => r.code), ["c1", "c2"], "unarchived chat returns to the main list in order");
    assert.equal(await page.locator("#chat-list-count").textContent(), "2", "main count includes the restored chat");
    assert.equal(await page.locator(".chat-archived-heading").count(), 0, "archived heading disappears when nothing is archived");
    assert.equal(await isHidden("#chat-view"), false, "unarchiving keeps the open chat on screen");

    // ---------- 4. lock modal validation ----------
    await state(() => { refreshChatSettingsPanel(); document.getElementById("modal-chat-settings-backdrop").classList.remove("hidden"); });
    await page.locator("#lock-chat-btn").click();
    assert.equal(await isHidden("#modal-chat-lock-backdrop"), false, "Set lock opens the lock modal");
    assert.equal(await page.locator("#chat-lock-modal-title").textContent(), "Lock chat", "first-time modal title is Lock chat");
    assert.equal(await isHidden("#chat-lock-current-wrap"), true, "first-time modal hides the current password field");
    assert.equal(await isHidden("#chat-lock-remove-btn"), true, "first-time modal hides Remove lock");
    assert.equal(await page.locator("#chat-lock-save-btn").textContent(), "Set lock", "primary button says Set lock");

    await page.locator("#chat-lock-new-input").fill("123");
    await page.locator("#chat-lock-confirm-input").fill("123");
    await page.locator("#chat-lock-save-btn").click();
    assert.equal(await page.locator("#chat-lock-modal-error").textContent(), "Use at least 4 characters.", "short password rejected");
    assert.equal(await isHidden("#modal-chat-lock-backdrop"), false, "modal stays open after validation error");

    await page.locator("#chat-lock-new-input").fill("pass1234");
    await page.locator("#chat-lock-confirm-input").fill("pass9999");
    await page.locator("#chat-lock-save-btn").click();
    assert.equal(await page.locator("#chat-lock-modal-error").textContent(), "The new passwords do not match.", "mismatched confirmation rejected");
    assert.equal(await state(() => localStorage.getItem("betachat-lock-alice-c1")), null, "nothing is stored on a failed validation");

    await page.locator("#chat-lock-new-input").fill("pass1234");
    await page.locator("#chat-lock-confirm-input").fill("pass1234");
    await page.locator("#chat-lock-save-btn").click();
    await page.waitForFunction(() => document.getElementById("modal-chat-lock-backdrop").classList.contains("hidden"));
    const now = await state(() => JSON.parse(localStorage.getItem("betachat-lock-alice-c1")));
    assert.equal(now.alg, "pbkdf2-sha256", "lock uses PBKDF2-SHA256");
    assert.equal(now.iterations, 150000, "lock uses 150k iterations");
    assert.ok(now.hash && now.salt && now.hash.length > 20, "lock stores salt and hash");
    assert.equal(now.v, 1, "lock record has a version");
    assert.ok(!JSON.stringify(now).includes("pass1234"), "plaintext password is never stored");
    assert.equal(await state(() => localStorage.getItem("betachat-lock-alice-c1").includes("pass1234")), false, "stored JSON has no plaintext");
    assert.equal(await page.locator("#lock-chat-status").textContent(), "On", "settings reflects the new lock");
    assert.equal(await page.locator("#lock-chat-status").isVisible(), true, "lock status is rendered in the settings panel");
    assert.equal(await state(() => unlockedChats.has("c1")), true, "current session stays unlocked after setting the lock");
    assert.ok((await state(() => window.toasts.slice(-1)[0].msg)) === "Chat locked", "lock shows a toast");

    // row meta shows Locked chat, not the message preview
    await state(() => renderChatList());
    rows = await listRows();
    const lockedRow = rows.find((r) => r.code === "c1");
    assert.equal(lockedRow.meta, "Locked chat", "locked chat row hides the message preview");
    assert.match(lockedRow.cls, /chat-row-locked/, "locked row is marked");
    assert.match(await page.locator('#chat-list .chat-row[data-code="c1"]').getAttribute("aria-label"), /\(locked\)/, "locked row announces its state");

    // ---------- 4b. v155: locked chats leave the main list for the Private folder ----------
    await state(() => {
      unlockedChats.clear(); window.listenCalls = 0; window.markReadCalls = 0; window.restoreDraftCalls = 0; window.badgeValue = null;
      document.getElementById("modal-chat-settings-backdrop").classList.add("hidden");
      closeActiveChat();
      renderChatList();
    });
    rows = await listRows();
    assert.deepEqual(rows.map((r) => r.code), ["c2"], "lock-gated chat leaves the main list entirely");
    assert.equal(await page.locator("#chat-list-count").textContent(), "1", "main list count excludes the private chat");
    assert.equal(await page.locator(".chat-private-heading .chat-private-count").textContent(), "1", "Private heading shows one hidden chat");
    assert.equal(await isHidden(".chat-private-heading"), false, "Private heading is visible in the unfiltered list");
    assert.equal(await state(() => window.badgeValue), 1, "unread badge does not count the locked chat (only c2's unread)");
    // expanding the Private heading reveals the locked row with no timestamp and no unread dot
    await page.locator(".chat-private-heading").click();
    rows = await listRows();
    assert.deepEqual(rows.map((r) => r.code), ["c2", "c1"], "expanding Private reveals the locked row after the main list");
    assert.match(rows[1].cls, /chat-row-private/, "private row is marked");
    assert.match(rows[1].cls, /chat-row-locked/, "private row still carries the locked mark");
    assert.equal(rows[1].meta, "Locked chat", "private row shows no message preview");
    assert.equal(await page.locator('#chat-list .chat-row[data-code="c1"] .chat-row-time').isVisible(), false, "private row hides its timestamp");
    assert.equal(await page.locator('.chat-row[data-code="c1"] .chat-row-unread-dot').count(), 0, "private row shows no unread dot");
    assert.equal(await page.locator(".chat-private-heading").getAttribute("aria-expanded"), "true", "Private heading reports expanded state");
    // opening the private chat still requires its password (existing lock gate)
    await page.locator('#chat-list .chat-row[data-code="c1"]').click();
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), true, "private chat opens gated");
    assert.equal(await isHidden("#chat-lock-screen"), false, "lock screen is shown for the private chat");
    await state(() => closeActiveChat());

    // ---------- 5. reload relocks; wrong password rejected; correct unlocks ----------
    await state(() => {
      unlockedChats.clear(); window.listenCalls = 0; window.markReadCalls = 0; window.restoreDraftCalls = 0;
      document.getElementById("modal-chat-settings-backdrop").classList.add("hidden");
      closeActiveChat();
    });
    await state(() => { draftInput.value = "typing before opening"; });
    // Private folder is still expanded from 4b (state persists on the render fn),
    // so the locked row is already in the list.
    await page.locator('#chat-list .chat-row[data-code="c1"]').click();
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), true, "locked chat opens gated");
    assert.equal(await isHidden("#chat-lock-screen"), false, "lock screen is shown");
    assert.equal(await page.locator("#chat-lock-chat-name").textContent(), "Study group", "lock screen names the chat");
    assert.equal(await state(() => getComputedStyle(document.getElementById("messages")).display), "none", "messages are hidden while locked");
    assert.equal(await state(() => getComputedStyle(document.querySelector(".composer")).display), "none", "composer is hidden while locked");
    assert.equal(await state(() => draftInput.value), "", "locked chat clears the draft");
    assert.equal(await state(() => window.listenCalls), 0, "locked chat does not start its listener");
    assert.equal(await state(() => window.markReadCalls), 0, "locked chat does not mark read");
    assert.equal(await state(() => window.restoreDraftCalls), 0, "locked chat does not restore a draft");
    assert.equal(await state(() => document.getElementById("draft-input").type), "textarea", "sanity: draft field is the real composer");

    await page.locator("#chat-lock-input").fill("wrong-pass");
    await page.locator("#chat-lock-unlock-btn").click();
    await page.waitForFunction(() => document.getElementById("chat-lock-error").textContent === "Incorrect password. Try again.");
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), true, "wrong password keeps the chat locked");
    assert.equal(await page.locator("#chat-lock-input").inputValue(), "", "wrong password clears the input");
    assert.equal(await state(() => window.listenCalls), 0, "wrong password does not load messages");
    assert.equal(await state(() => unlockedChats.has("c1")), false, "wrong password does not unlock");

    await page.locator("#chat-lock-input").fill("");
    await page.locator("#chat-lock-input").press("Enter");
    assert.equal(await page.locator("#chat-lock-error").textContent(), "Enter the chat password.", "empty password is rejected");

    await page.locator("#chat-lock-input").fill("pass1234");
    await page.locator("#chat-lock-input").press("Enter");
    await page.waitForFunction(() => !document.getElementById("chat-view").classList.contains("chat-locked"));
    assert.equal(await isHidden("#chat-lock-screen"), true, "lock screen hides after unlock");
    assert.notEqual(await state(() => getComputedStyle(document.getElementById("messages")).display), "none", "messages are visible after unlock");
    assert.equal(await state(() => window.listenCalls), 1, "unlocking starts the listener once");
    assert.equal(await state(() => window.markReadCalls), 1, "unlocking marks the chat read");
    assert.equal(await state(() => window.restoreDraftCalls), 1, "unlocking restores the draft once");
    assert.equal(await state(() => unlockedChats.has("c1")), true, "session records the unlock");
    assert.equal(await state(() => getComputedStyle(document.querySelector(".composer")).display === "none"), false, "composer is back after unlock");

    // unlocking one chat must not unlock another locked chat
    await state(() => {
      localStorage.setItem("betachat-lock-alice-c2", localStorage.getItem("betachat-lock-alice-c1"));
      unlockedChats.clear();
      window.listenCalls = 0;
      openChat("c2");
    });
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), true, "per-chat lock: c2 is still gated");
    assert.equal(await state(() => window.listenCalls), 0, "per-chat lock: c2 listener not started");
    await page.locator("#chat-lock-input").fill("pass1234");
    await page.locator("#chat-lock-unlock-btn").click();
    await page.waitForFunction(() => !document.getElementById("chat-view").classList.contains("chat-locked"));
    assert.equal(await state(() => unlockedChats.has("c1")), false, "unlocking c2 does not unlock c1");
    assert.equal(await state(() => unlockedChats.has("c2")), true, "c2 unlocked");
    await state(() => { localStorage.removeItem("betachat-lock-alice-c2"); unlockedChats.delete("c2"); });

    // ---------- 6. change password requires current password ----------
    await state(() => {
      unlockedChats.clear();
      window.listenCalls = 0;
      openChat("c1"); // gated now
    });
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), true, "c1 is gated again");
    // chat-settings-btn has no fixture listener; open the settings panel via its real ids
    await state(() => { refreshChatSettingsPanel(); document.getElementById("modal-chat-settings-backdrop").classList.remove("hidden"); });
    assert.equal(await page.locator("#lock-chat-status").textContent(), "On", "settings shows the stored lock state");
    await page.locator("#lock-chat-btn").click();
    assert.equal(await isHidden("#modal-chat-lock-backdrop"), false, "lock modal opens from a gated chat");
    assert.equal(await page.locator("#chat-lock-modal-title").textContent(), "Chat lock", "existing lock modal title is Chat lock");
    assert.equal(await isHidden("#chat-lock-current-wrap"), false, "current password field is shown");
    assert.equal(await isHidden("#chat-lock-remove-btn"), false, "Remove lock is shown");
    assert.equal(await page.locator("#chat-lock-save-btn").textContent(), "Change password", "primary button says Change password");
    const beforeRecord = await state(() => localStorage.getItem("betachat-lock-alice-c1"));

    await page.locator("#chat-lock-current-input").fill("bad-current");
    await page.locator("#chat-lock-new-input").fill("newpass9");
    await page.locator("#chat-lock-confirm-input").fill("newpass9");
    await page.locator("#chat-lock-save-btn").click();
    await page.waitForFunction(() => document.getElementById("chat-lock-modal-error").textContent === "Current password is wrong.");
    assert.equal(await state(() => localStorage.getItem("betachat-lock-alice-c1")), beforeRecord, "wrong current password leaves the lock unchanged");
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), true, "chat stays locked after a failed password change");

    // Escape closes the lock modal (via the shared modal accessibility layer)
    await page.keyboard.press("Escape");
    assert.equal(await isHidden("#modal-chat-lock-backdrop"), true, "Escape closes the lock modal");

    await page.locator("#lock-chat-btn").click();
    await page.locator("#chat-lock-current-input").fill("pass1234");
    await page.locator("#chat-lock-new-input").fill("newpass9");
    await page.locator("#chat-lock-confirm-input").fill("newpass9");
    await page.locator("#chat-lock-save-btn").click();
    await page.waitForFunction(() => document.getElementById("modal-chat-lock-backdrop").classList.contains("hidden"));
    const changedRecord = await state(() => JSON.parse(localStorage.getItem("betachat-lock-alice-c1")));
    assert.notEqual(changedRecord.hash, JSON.parse(beforeRecord).hash, "password change writes a new hash");
    assert.ok(!JSON.stringify(changedRecord).includes("newpass9"), "new password is not stored in plaintext");
    assert.equal(await state(async () => verifyChatLockRecord(getChatLockRecord("c1"), "newpass9")), true, "new password verifies");
    assert.equal(await state(async () => verifyChatLockRecord(getChatLockRecord("c1"), "pass1234")), false, "old password no longer verifies");
    assert.ok((await state(() => window.toasts.slice(-1)[0].msg)) === "Chat lock password updated", "password change shows a toast");
    // proving the current password on a gated chat also opens that session
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), false, "successful password change releases the gate");
    assert.equal(await isHidden("#chat-lock-screen"), true, "lock screen hides after password change on a gated chat");
    assert.equal(await state(() => window.listenCalls), 1, "session starts once after the password change");

    // ---------- 7. remove lock requires current password and unblocks gated chat ----------
    await state(() => {
      unlockedChats.clear();
      window.listenCalls = 0;
      closeActiveChat();
    });
    await state(() => openChat("c1"));
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), true, "chat is gated again for the removal flow");
    assert.equal(await state(() => window.listenCalls), 0, "no listener started while gated");
    await state(() => { refreshChatSettingsPanel(); document.getElementById("modal-chat-settings-backdrop").classList.remove("hidden"); });
    await page.locator("#lock-chat-btn").click();
    await page.locator("#chat-lock-remove-btn").click();
    assert.equal(await page.locator("#chat-lock-modal-error").textContent(), "Enter your current password to remove the lock.", "removing a lock needs the current password");
    await page.locator("#chat-lock-current-input").fill("wrong-again");
    await page.locator("#chat-lock-remove-btn").click();
    await page.waitForFunction(() => document.getElementById("chat-lock-modal-error").textContent === "Current password is wrong.");
    assert.equal(await state(() => getChatLockRecord("c1") !== null), true, "wrong password does not remove the lock");

    await page.locator("#chat-lock-current-input").fill("newpass9");
    await page.locator("#chat-lock-remove-btn").click();
    await page.waitForFunction(() => document.getElementById("modal-chat-lock-backdrop").classList.contains("hidden"));
    assert.equal(await state(() => localStorage.getItem("betachat-lock-alice-c1")), null, "remove lock deletes the record");
    assert.equal(await state(() => document.getElementById("chat-view").classList.contains("chat-locked")), false, "removing the lock on a gated chat opens it");
    assert.equal(await isHidden("#chat-lock-screen"), true, "lock screen is gone");
    assert.equal(await state(() => window.listenCalls), 1, "removing the lock starts the chat session once");
    assert.equal(await page.locator("#lock-chat-status").textContent(), "Off", "settings reflects lock removal");
    assert.ok((await state(() => window.toasts.slice(-1)[0].msg)) === "Chat lock removed", "removal shows a toast");
    await state(() => renderChatList());
    rows = await listRows();
    assert.equal(rows.find((r) => r.code === "c1").meta, "secret preview", "row preview returns after lock removal");
    assert.doesNotMatch(rows.find((r) => r.code === "c1").cls, /chat-row-locked/, "locked row mark is removed");

    // ---------- 7b. v157: pin chat to top + draft preview in chat list ----------
    await state(() => {
      localStorage.setItem("betachat-draft-alice-c2", "hello draft");
      renderChatList();
    });
    rows = await listRows();
    assert.equal(rows.find((r) => r.code === "c2").meta, "Draft: hello draft", "chat list shows a draft preview instead of the last message");
    assert.match(rows.find((r) => r.code === "c2").cls, /chat-row-draft/, "draft row carries its own class");
    await state(() => { activeChatCode = "c2"; refreshChatSettingsPanel(); document.getElementById("modal-chat-settings-backdrop").classList.remove("hidden"); });
    assert.equal(await page.locator("#pin-chat-label").textContent(), "Pin chat", "pin row starts as Pin chat");
    await page.locator("#pin-chat-btn").click();
    assert.deepEqual((await listRows()).map((r) => r.code), ["c2", "c1"], "pinned chat sorts to the top of the main list");
    assert.match((await listRows())[0].cls, /chat-row-pinned/, "pinned row is marked");
    assert.equal(await state(() => isChatPinned("c2")), true, "pin state is saved");
    assert.deepEqual(JSON.parse(await state(() => localStorage.getItem("betachat-pinned-alice"))), ["c2"], "pin list is stored per account");
    assert.ok((await state(() => window.toasts.slice(-1)[0].msg)) === "Chat pinned", "pinning shows a toast");
    await state(() => { refreshChatSettingsPanel(); document.getElementById("modal-chat-settings-backdrop").classList.remove("hidden"); });
    assert.equal(await page.locator("#pin-chat-label").textContent(), "Unpin chat", "pin row switches to Unpin for a pinned chat");
    await page.locator("#pin-chat-btn").click();
    assert.deepEqual((await listRows()).map((r) => r.code), ["c1", "c2"], "unpinning restores activity order");
    assert.ok((await state(() => window.toasts.slice(-1)[0].msg)) === "Chat unpinned", "unpinning shows a toast");
    await state(() => { localStorage.setItem("betachat-pinned-alice", JSON.stringify(["c2"])); localStorage.removeItem("betachat-draft-alice-c2"); });

    // ---------- 8. per-account isolation ----------
    await state(() => { localStorage.setItem("betachat-lock-alice-c2", JSON.stringify({ v: 1, alg: "iter-sha256", salt: "c2FsdA==", iterations: 2, hash: "x" })); });
    await state(() => { window.testUserKey = "bob"; unlockedChats.clear(); });
    assert.equal(await state(() => isChatLocked("c2")), false, "bob does not see alice's lock");
    assert.equal(await state(() => isChatArchived("c1")), false, "bob does not see alice's archive state");
    assert.equal(await state(() => isChatPinned("c2")), false, "bob does not see alice's pinned chat");
    assert.equal(await state(() => localStorage.getItem(chatLockStorageKey("c2"))), null, "bob's lock key is namespaced to bob");
    await state(() => { window.testUserKey = "alice"; });
    assert.equal(await state(() => isChatLocked("c2")), true, "alice's own lock is still there");

    // ---------- 9. fallback lock record verifies without WebCrypto (simulated stored alg) ----------
    const fallbackOk = await state(async () => {
      const salt = randomSaltBase64(8);
      const hash = fallbackDeriveChatLockHash("fallbackpw", salt, 8000);
      const rec = { v: 1, alg: "iter-sha256", salt, iterations: 8000, hash };
      return [await verifyChatLockRecord(rec, "fallbackpw"), await verifyChatLockRecord(rec, "wrongpw")];
    });
    assert.deepEqual(fallbackOk, [true, false], "iterated SHA-256 fallback record verifies correct and rejects wrong password");

    assert.deepEqual(errors, [], "no uncaught page errors during the archive/lock flows");
    console.log("PASS: archive/lock UI — archive hide/restore, lock modal validation, gating, wrong-password rejection, unlock, password change/removal, per-account isolation");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
