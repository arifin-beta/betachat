"use strict";

// v162: chat bulk select, font/density, voice upgrades, notification extras,
// lock timeout/all, search nav, folders/pin order, threading quote detail,
// media gallery swipe/download/full history, scheduling/note, group tools,
// theme engine extras, and the long-chat scroll-jump regression fix.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
const voice = fs.readFileSync(path.join(root, "js", "voicenotes.js"), "utf8");

function between(source, startText, endText, label) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, "source block exists: " + (label || startText));
  return source.slice(start, end);
}

const helperSource = between(app, "function pinnedStorageKey()", "function chatLockStorageKey(code)", "v162 list helpers");
const displaySource = between(app, "const TEXT_SIZE_VALUES =", "search result navigation (prev / next + count)", "display prefs");
const searchNavSource = between(app, "let searchResultIndex = 0;", "chat lock auto-timeout + lock all", "search nav");
const lockSource = between(app, "const LOCK_TIMEOUT_VALUES =", "mention keywords, per-chat silent hours, notification Reply banner", "lock timeout");
const mentionSource = between(app, "function mentionKeywordsStorageKey()", "local pinned note, group announcement, member activity", "mention/silent/banner");
const mentionMeSource = between(app, "function messageMentionsMe(g) {", "function refreshMuteChatUi()", "messageMentionsMe");
const noteSource = between(app, "function refreshChatBanners()", "local scheduled messages + pinned note banner on open", "notes/member activity");
const scheduleSource = between(app, "function scheduledMessagesStorageKey()", "// ---------- v163: multi-device preference sync", "scheduling");
const lightboxSource = between(app, "function openLightbox(src, fullSrc, originalSrc) {", "// ---------- add member / leave ----------", "lightbox");

// ---------- static gates ----------
for (const id of ["folder-filters", "chat-bulk-bar", "chat-bulk-pin", "chat-bulk-archive", "chat-bulk-mute", "chat-bulk-delete", "chat-bulk-cancel", "font-size-btn", "density-btn", "theme-auto-btn", "mention-keywords-btn", "lock-timeout-btn", "lock-all-btn", "search-nav", "search-prev-btn", "search-next-btn", "search-result-count", "chat-silent-btn", "chat-folder-btn", "new-folder-btn", "chat-note-btn", "group-announce-btn", "member-activity-btn", "chat-note-banner", "group-announce-banner", "schedule-btn", "voice-pause", "modal-member-activity-backdrop", "modal-wallpaper-crop-backdrop", "chat-accent-input", "gallery-load-all-btn", "gallery-download-all-btn"]) {
  assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
}
assert.match(app, /function startChatBulkSelection\(code\)/, "chat bulk selection exists");
assert.match(app, /function hideChatForMe\(code\)/, "delete chat for me exists");
assert.match(app, /chatListEl\.addEventListener\("pointerdown",[\s\S]*?startChatBulkSelection\(press\.code\)/, "chat row long-press enters bulk selection");
assert.match(app, /chatListEl\.addEventListener\("drop",[\s\S]*?movePinnedBefore\(dragPinnedCode, targetCode\);/, "pinned chat drag reorder is wired");
assert.match(app, /function renderFolderFilters\(\) \{/, "folder filter chips exist");
assert.match(app, /function openMemberActivity\(\) \{/, "member activity modal exists");
assert.match(app, /approve-all-requests-btn/, "join requests have Approve all");
assert.match(app, /function parseScheduleTime\(value, nowMs\) \{/, "schedule time parser exists");
assert.match(app, /function processDueScheduledMessages\(\) \{/, "scheduled sender exists");
assert.match(app, /function parseSilentWindow\(str\) \{/, "silent hours parser exists");
assert.match(app, /function showNotificationReplyBanner\(title, body, g\) \{/, "notification Reply banner exists");
assert.match(app, /msg-quote-view/, "reply quote has View in chat");
assert.match(app, /function loadFullMediaHistory\(\) \{/, "media gallery full history fetch exists");
assert.match(app, /function downloadAllGalleryItems\(\) \{/, "media gallery download all exists");
assert.match(app, /lightbox-nav lightbox-prev/, "lightbox has prev/next navigation");
assert.match(app, /function openWallpaperCrop\(dataUrl\) \{/, "wallpaper upload crop preview exists");
assert.match(app, /function getChatCustomAccent\(code\) \{/, "per-chat custom accent exists");
assert.match(app, /"theme-18"/, "wallpaper gallery has more patterns");
assert.match(voice, /class="msg-audio-wrap"/, "voice markup unchanged wrapper");
assert.match(app, /function cycleVoiceSpeed\(speedBtn\) \{[\s\S]*?setChatVoiceSpeed\(activeChatCode, next\);/, "voice speed memory per chat");
assert.match(app, /function restoreVoicePosition\(btn, audio\) \{/, "voice playback position memory exists");
assert.match(app, /function cancelVoiceRecording\(\) \{/, "swipe-up cancel helper exists");
// scroll-jump regression gates
assert.doesNotMatch(css, /\.msg-row\s*\{[^}]*content-visibility:\s*auto/, "content-visibility placeholder heights removed (scroll-jump culprit)");
assert.match(app, /if \(fromScrollEvent\) maybeAutoLoadOlderMessages\(\);/, "auto-load older only runs from a real scroll event");
assert.match(app, /const stickToBottom = !suppressBottomScroll && followBottom && \(wasNearBottom \|\| readingLatest \|\| newestIsMine \|\| justOpenedChat\);/, "bottom follow stays pinned while reading latest");
assert.match(app, /requestAnimationFrame\(\(\) => \{ if \(!jumpedToUnread && readingLatest\) messagesEl\.scrollTop = messagesEl\.scrollHeight; \}\);/, "bottom is re-pinned after layout");
assert.match(app, /if \(!readingLatest && messagesEl\.scrollTop <= 60\) loadOlderMessages\(\);/, "auto-load requires being scrolled away from the latest");

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 760 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const pageHtml = `<!doctype html><html><head><style>.hidden{display:none!important}</style></head><body>
      <div id="messages"><div class="msg-row" data-msg-id="m1"></div><div class="msg-row" data-msg-id="m2"></div><div class="msg-row" data-msg-id="m3"></div></div>
      <div id="search-nav" class="hidden"><button id="search-prev-btn"></button><span id="search-result-count"></span><button id="search-next-btn"></button></div>
      <div id="notif-reply-anchor"></div>
      <textarea id="draft-input"></textarea>
      <div id="chat-note-banner" class="pinned-banner hidden"><div id="chat-note-text"></div><button id="chat-note-clear"></button></div>
      <div id="group-announce-banner" class="pinned-banner hidden"><div id="group-announce-text"></div></div>
      <div id="modal-member-activity-backdrop" class="modal-backdrop hidden"><button id="member-activity-close-btn"></button><div id="member-activity-list"></div></div>
    </body></html>`;
    await page.route("https://betachat.test/**", (route) => {
      if (route.request().resourceType() === "document") return route.fulfill({ status: 200, contentType: "text/html", body: pageHtml });
      return route.abort();
    });
    await page.goto("https://betachat.test/index.html");
    await page.addScriptTag({ content: `
      window.el = (id) => document.getElementById(id);
      window.activeChatCode = "chat1";
      window.username = "Alice";
      window.myKey = () => "alice";
      window.safeStorageGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
      window.showToast = (msg, kind) => { (window.__toasts = window.__toasts || []).push({ msg, kind }); };
      window.escapeHtml = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      window.escapeAttr = window.escapeHtml;
      window.profileFor = (key, fallback) => ({ name: fallback || key, color: "#228866", avatar: "" });
      window.messageSenderKey = (m) => m.sender || "";
      window.editHistoryTimeLabel = (ms) => "time";
      window.currentGroupsCache = { chat1: { code: "chat1", name: "Study", isDirect: false, members: { alice: "Alice", bob: "Bob" } }, chat2: { code: "chat2", name: "Family", isDirect: true, members: { alice: "Alice", mom: "Mom" } } };
      window.lastRenderedMsgs = [
        { id: "m1", sender: "alice", text: "hi", ts: 1700000000000 },
        { id: "bob", sender: "bob", text: "hello", ts: 1700000005000 },
        { id: "b2", sender: "bob", text: "again", ts: 1700000010000 },
      ];
      window.renderChatList = () => { window.__renderChatListCalls = (window.__renderChatListCalls || 0) + 1; };
      window.chatListEl = null;
      window.folderFilters = null;
      window.chatBulkBar = null; window.chatBulkCount = null; window.chatBulkPin = null; window.chatBulkArchive = null; window.chatBulkMute = null; window.chatBulkDelete = null; window.chatBulkCancel = null;
      window.fontSizeBtn = null; window.fontSizeStatus = { textContent: "" }; window.densityBtn = null; window.densityStatus = { textContent: "" };
      window.themeAutoBtn = null; window.themeAutoStatus = { textContent: "" }; window.themeToggleBtn = null;
      window.mentionKeywordsBtn = null; window.mentionKeywordsStatus = { textContent: "" };
      window.lockTimeoutBtn = null; window.lockTimeoutStatus = { textContent: "" }; window.lockAllBtn = null;
      window.searchNav = document.getElementById("search-nav"); window.searchResultCount = document.getElementById("search-result-count");
      window.searchPrevBtn = document.getElementById("search-prev-btn"); window.searchNextBtn = document.getElementById("search-next-btn");
      window.messagesEl = document.getElementById("messages");
      window.draftInput = document.getElementById("draft-input");
      window.chatSilentBtn = null; window.chatSilentStatus = null; window.chatNoteBtn = null; window.chatNoteStatus = null;
      window.groupAnnounceBtn = null; window.groupAnnounceStatus = null; window.chatFolderBtn = null; window.chatFolderStatus = null;
      window.newFolderBtn = null; window.memberActivityBtn = null; window.memberActivityBackdrop = document.getElementById("modal-member-activity-backdrop");
      window.memberActivityCloseBtn = document.getElementById("member-activity-close-btn"); window.memberActivityList = document.getElementById("member-activity-list");
      window.chatNoteBanner = document.getElementById("chat-note-banner"); window.chatNoteText = document.getElementById("chat-note-text"); window.chatNoteClear = document.getElementById("chat-note-clear");
      window.groupAnnounceBanner = document.getElementById("group-announce-banner"); window.groupAnnounceText = document.getElementById("group-announce-text");
      window.scheduleBtn = null; window.chatSettingsBackdrop = null;
      window.appPrompt = (title, text, opts) => Promise.resolve(window.__promptAnswer === undefined ? null : window.__promptAnswer);
      window.appConfirm = () => Promise.resolve(true);
      window.setInterval = () => 0;
      window.openChat = (code) => { window.__opened = code; };
      window.__pushed = [];
      window.pushMessage = (extra, code) => { window.__pushed.push({ extra, code }); return Promise.resolve(); };
      window.saveDraft = () => {}; window.autosizeDraft = () => {};
      window.searchActive = () => true;
      window.unlockedChats = new Set(["chat1"]);
      window.isChatLockGateActive = () => true;
      window.showChatLockScreen = (code) => { window.__lockShown = code; };
      window.cleanupChatListeners = () => { window.__cleaned = true; };
    ` });

    // 1. helpers: hidden chats, folders, pinned order
    await page.addScriptTag({ content: `${helperSource}\nwindow.__h = { hideChatForMe, isChatHiddenForMe, addChatFolder, getChatFolders, setFolderForChat, folderForChat, chatFolderName, movePinnedBefore, pinnedOrderList, setPinnedOrder, isChatPinned, setChatPinned };` });
    const helpers = await page.evaluate(() => {
      window.__h.hideChatForMe("cHidden");
      const hidden = window.__h.isChatHiddenForMe("cHidden");
      const folder = window.__h.addChatFolder("School");
      window.__h.setFolderForChat("chat1", folder.id);
      window.__h.setChatPinned("p1", true); window.__h.setChatPinned("p2", true); window.__h.setChatPinned("p3", true);
      window.__h.setPinnedOrder(["p1", "p2", "p3"]);
      window.__h.movePinnedBefore("p3", "p1");
      return {
        hidden,
        folderName: folder.name,
        folderId: folder.id,
        assigned: window.__h.folderForChat("chat1"),
        folderLabel: window.__h.chatFolderName(folder.id),
        order: window.__h.pinnedOrderList(),
      };
    });
    assert.equal(helpers.hidden, true, "delete-for-me chat is hidden locally");
    assert.equal(helpers.folderName, "School", "custom folder is created");
    assert.equal(helpers.assigned, helpers.folderId, "chat folder assignment persists");
    assert.equal(helpers.folderLabel, "School");
    assert.deepEqual(helpers.order, ["p3", "p1", "p2"], "pinned drag order moves the dragged chat before the target");

    // 2. display preferences
    await page.addScriptTag({ content: `${displaySource}\nwindow.__disp = { applyDisplayPrefs, applyAutoThemeIfNeeded, getTextSizePref, isCompactListPref, isAutoThemeOn };` });
    const disp = await page.evaluate(() => {
      const out = {};
      window.__disp.applyDisplayPrefs();
      out.defaultSize = document.documentElement.getAttribute("data-text-size");
      out.defaultDensity = document.documentElement.getAttribute("data-density");
      localStorage.setItem("betachat-text-size", "large");
      localStorage.setItem("betachat-compact-list", "true");
      window.__disp.applyDisplayPrefs();
      out.large = document.documentElement.getAttribute("data-text-size");
      out.compact = document.documentElement.getAttribute("data-density");
      out.statusSize = window.fontSizeStatus.textContent;
      out.statusDensity = window.densityStatus.textContent;
      localStorage.setItem("betachat-theme-auto", "true");
      window.__disp.applyDisplayPrefs();
      const hour = new Date().getHours();
      out.autoThemeOn = window.__disp.isAutoThemeOn();
      out.autoTheme = document.documentElement.getAttribute("data-theme");
      out.expectedTheme = (hour >= 19 || hour < 7) ? "dark" : "light";
      return out;
    });
    assert.equal(disp.defaultSize, "medium");
    assert.equal(disp.defaultDensity, "comfortable");
    assert.equal(disp.large, "large");
    assert.equal(disp.compact, "compact");
    assert.equal(disp.statusSize, "Large");
    assert.equal(disp.statusDensity, "On");
    assert.equal(disp.autoThemeOn, true);
    assert.equal(disp.autoTheme, disp.expectedTheme, "auto dark mode follows the hour");

    // 3. search result navigation
    await page.addScriptTag({ content: `${searchNavSource}\nwindow.__snav = { updateSearchNav, resetSearchResultNavigation, goToSearchResult };` });
    const nav = await page.evaluate(() => {
      window.__snav.updateSearchNav();
      const out = { first: document.getElementById("search-result-count").textContent };
      window.__snav.goToSearchResult(1);
      out.second = document.getElementById("search-result-count").textContent;
      window.__snav.goToSearchResult(1);
      out.third = document.getElementById("search-result-count").textContent;
      window.__snav.goToSearchResult(1);
      out.wrapped = document.getElementById("search-result-count").textContent;
      window.__snav.goToSearchResult(-1);
      out.prev = document.getElementById("search-result-count").textContent;
      out.hidden = document.getElementById("search-nav").classList.contains("hidden");
      return out;
    });
    assert.equal(nav.first, "1 / 3");
    assert.equal(nav.second, "2 / 3");
    assert.equal(nav.third, "3 / 3");
    assert.equal(nav.wrapped, "1 / 3", "Next wraps around to the first result");
    assert.equal(nav.prev, "3 / 3", "Prev wraps to the last result");
    assert.equal(nav.hidden, false);

    // 4. lock timeout + lock all
    await page.addScriptTag({ content: `${lockSource}\nwindow.__lock = { getLockTimeoutMinutes, relockAllLockedChats };` });
    const lock = await page.evaluate(() => {
      localStorage.removeItem("betachat-lock-timeout");
      const off = window.__lock.getLockTimeoutMinutes();
      localStorage.setItem("betachat-lock-timeout", "5");
      const five = window.__lock.getLockTimeoutMinutes();
      window.__lock.relockAllLockedChats();
      return { off, five, unlocked: window.unlockedChats.size, shown: window.__lockShown, cleaned: window.__cleaned, status: window.lockTimeoutStatus.textContent };
    });
    assert.equal(lock.off, 0);
    assert.equal(lock.five, 5);
    assert.equal(lock.unlocked, 0, "Lock all unlocks clear the session unlocks");
    assert.equal(lock.shown, "chat1", "active locked chat shows its lock screen");
    assert.equal(lock.cleaned, true);

    // 5. mention keywords, silent hours, notification Reply banner
    await page.addScriptTag({ content: `${mentionSource}\nwindow.__mention = { getMentionKeywords, saveMentionKeywords, parseSilentWindow, isWithinSilentHours, getChatSilentHours, setChatSilentHours, showNotificationReplyBanner };` });
    await page.addScriptTag({ content: `${mentionMeSource}\nwindow.__mentionsMe = messageMentionsMe;` });
    const mentions = await page.evaluate(async () => {
      window.__mention.saveMentionKeywords(["exam", "homework"]);
      const out = { keywords: window.__mention.getMentionKeywords(), status: window.mentionKeywordsStatus.textContent };
      out.byKeyword = window.__mentionsMe({ lastMessage: "There is an EXAM tomorrow" });
      out.noMatch = window.__mentionsMe({ lastMessage: "just chatting" });
      out.byName = window.__mentionsMe({ lastMessage: "hey @Alice" });
      window.__mention.setChatSilentHours("chat1", "22:00-07:00");
      out.nightIn = window.__mention.isWithinSilentHours("chat1", new Date(2026, 0, 1, 23, 0));
      out.morningIn = window.__mention.isWithinSilentHours("chat1", new Date(2026, 0, 1, 6, 30));
      out.midday = window.__mention.isWithinSilentHours("chat1", new Date(2026, 0, 1, 12, 0));
      out.badWindow = window.__mention.parseSilentWindow("25:00-07:00");
      window.__mention.showNotificationReplyBanner("Bob", "hello there", { code: "chat1", lastSender: "Bob" });
      out.bannerVisible = !document.getElementById("notif-reply-banner").classList.contains("hidden");
      document.querySelector("#notif-reply-banner .notif-reply-btn").click();
      out.opened = window.__opened;
      await new Promise((r) => setTimeout(r, 140));
      out.prefill = window.draftInput.value;
      out.bannerHidden = document.getElementById("notif-reply-banner").classList.contains("hidden");
      return out;
    });
    assert.deepEqual(mentions.keywords, ["exam", "homework"]);
    assert.equal(mentions.byKeyword, true, "custom keyword triggers a mention");
    assert.equal(mentions.noMatch, false);
    assert.equal(mentions.byName, true);
    assert.equal(mentions.nightIn, true);
    assert.equal(mentions.morningIn, true);
    assert.equal(mentions.midday, false);
    assert.equal(mentions.badWindow, null);
    assert.equal(mentions.bannerVisible, true, "Reply banner appears");
    assert.equal(mentions.opened, "chat1", "Reply opens that chat");
    assert.match(mentions.prefill, /@Bob/, "Reply pre-fills the composer with @sender");
    assert.equal(mentions.bannerHidden, true);

    // 6. pinned note banner + member activity
    await page.addScriptTag({ content: `${noteSource}\nwindow.__notes = { refreshChatBanners, openMemberActivity, getChatFolders };` });
    const notes = await page.evaluate(() => {
      localStorage.setItem("betachat-note-chat1", "Bring notes tomorrow");
      localStorage.setItem("betachat-announce-chat1", "Exam Friday");
      window.__notes.refreshChatBanners();
      const noteVisible = !document.getElementById("chat-note-banner").classList.contains("hidden");
      const noteText = document.getElementById("chat-note-text").textContent;
      const annVisible = !document.getElementById("group-announce-banner").classList.contains("hidden");
      window.__notes.openMemberActivity();
      const activityVisible = !document.getElementById("modal-member-activity-backdrop").classList.contains("hidden");
      const activityText = document.getElementById("member-activity-list").innerText;
      return { noteVisible, noteText, annVisible, activityVisible, activityText };
    });
    assert.equal(notes.noteVisible, true);
    assert.equal(notes.noteText, "Bring notes tomorrow");
    assert.equal(notes.annVisible, true);
    assert.equal(notes.activityVisible, true);
    assert.match(notes.activityText, /Bob/, "member activity lists Bob");
    assert.match(notes.activityText, /2 messages/, "member activity counts Bob's two messages");

    // 7. scheduling
    await page.addScriptTag({ content: `${scheduleSource}\nwindow.__sched = { parseScheduleTime, scheduleMessageForChat, processDueScheduledMessages, getScheduledMessages };` });
    const sched = await page.evaluate(() => {
      const now = new Date(2026, 11, 30, 10, 0, 0).getTime();
      const out = {
        sameDay: window.__sched.parseScheduleTime("11:30", now),
        nextDay: window.__sched.parseScheduleTime("09:00", now),
        abs: window.__sched.parseScheduleTime("2027-01-02 15:45", now),
        past: window.__sched.parseScheduleTime("2026-12-29 10:00", now),
        bad: window.__sched.parseScheduleTime("25:99", now),
      };
      window.__pushed = [];
      window.__sched.scheduleMessageForChat("send this later", "chat2", Date.now() - 1000);
      window.__sched.processDueScheduledMessages();
      out.pushed = window.__pushed;
      out.remaining = window.__sched.getScheduledMessages().length;
      return out;
    });
    assert.equal(new Date(sched.sameDay).getHours(), 11);
    assert.equal(new Date(sched.sameDay).getDate(), 30, "HH:MM later today stays today");
    assert.equal(new Date(sched.nextDay).getDate(), 31, "HH:MM in the past schedules for tomorrow");
    assert.equal(new Date(sched.abs).getMonth(), 0, "absolute date parses");
    assert.equal(sched.past, null);
    assert.equal(sched.bad, null);
    assert.deepEqual(sched.pushed, [{ extra: { text: "send this later" }, code: "chat2" }], "due scheduled message is sent via pushMessage");
    assert.equal(sched.remaining, 0, "sent scheduled message is removed from storage");

    // 8. lightbox gallery swipe + prev/next + Escape
    await page.addScriptTag({ content: `${lightboxSource}\nwindow.__lightbox = openLightbox;` });
    const lb = await page.evaluate(async () => {
      window.__lightbox("a1", "", "", [{ preview: "a1", full: "", original: "" }, { preview: "a2", full: "", original: "" }], 0);
      await new Promise((r) => setTimeout(r, 40));
      const out = {
        counter: document.querySelector(".lightbox-counter").textContent,
        hasPrev: !!document.querySelector(".lightbox-prev"),
      };
      document.querySelector(".lightbox-next").click();
      await new Promise((r) => setTimeout(r, 20));
      out.afterNext = document.querySelector(".lightbox-counter").textContent;
      out.imgSrc = document.querySelector(".lightbox-stage img").src;
      const backdrop = document.querySelector(".lightbox-backdrop");
      backdrop.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 5, clientX: 400, clientY: 200 }));
      backdrop.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 5, clientX: 250, clientY: 205 }));
      await new Promise((r) => setTimeout(r, 20));
      out.afterSwipe = document.querySelector(".lightbox-counter").textContent;
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      out.closed = !document.querySelector(".lightbox-backdrop");
      return out;
    });
    assert.equal(lb.counter, "1 / 2");
    assert.equal(lb.hasPrev, true);
    assert.equal(lb.afterNext, "2 / 2", "Next moves to the second photo");
    assert.match(lb.imgSrc, /a2$/);
    assert.equal(lb.afterSwipe, "1 / 2", "swipe left moves to the next (wraps) photo");
    assert.equal(lb.closed, true, "Escape closes the lightbox");

    assert.deepEqual(errors, [], "no uncaught page errors in the v162 fixture");
    console.log("PASS: v162 bulk/folders/pin-order, display prefs, search nav, lock timeout, mentions/silent/reply banner, note/activity, scheduling, lightbox gallery, scroll-jump fix");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
