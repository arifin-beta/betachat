"use strict";

// v161: formatting renderer + compose toolbar, local edit history modal, quick reaction
// customization, per-chat notification controls, wallpaper/theme preset gallery,
// chat export (current + all chats, JSON/HTML/TXT), search filters + jump gate.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const style = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

function between(source, startText, endText, label) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, "source block exists: " + (label || startText));
  return source.slice(start, end);
}

const formatRenderSource = between(app, "function linkifyEscaped(safe, mentionFn) {", "// Repainting the list is the most expensive", "message formatting renderer");
const draftFormatSource = between(app, "const FORMAT_MARKERS = {", "if (formatToggleBtn) formatToggleBtn.addEventListener", "format toolbar");
const editHelpersSource = between(app, "function editHistoryStorageKey(code)", "function chatLockStorageKey(code)", "edit history helpers");
const editModalSource = between(app, "let editHistoryMsgId = null;", "function renderQuickReactOptions() {", "edit history modal");
const quickHelpersSource = between(app, "function quickReactStorageKey()", "function bubbleTapOpensHeart(msgId, now) {", "quick react helpers");
const quickModalSource = between(app, "function renderQuickReactOptions() {", 'if (chatNotifyModeBtn) chatNotifyModeBtn.addEventListener("click", () => {', "quick react modal");
const notifyHelpersSource = between(app, "function chatNotifyModeStorageKey(code)", "muteChatBtn.addEventListener", "notification helpers");
const notifyFnSource = between(app, "function notifyNewMessage(g) {", "// ---------- edit profile ----------", "notifyNewMessage");
const themeSource = between(app, "// ---------- chat wallpaper (works on web + native", "// ---------- app lock (native only", "wallpaper + chat themes");
const exportSource = between(app, "let exportScope = \"chat\";", "let chatBulkMode = false;", "export/backup block");
const hasFilterSource = between(app, "function messageHasFilterMatch(m, has) {", "// The sender dropdown is filled", "has filter helper");

// Static gates
for (const id of ["format-bar", "format-toggle-btn", "format-close-btn", "chat-theme-grid", "chat-theme-current", "modal-edit-history-backdrop", "edit-history-list", "modal-quick-react-backdrop", "quick-react-options", "quick-react-btn", "quick-react-status", "export-chat-btn", "export-all-btn", "modal-export-backdrop", "export-format", "export-download-btn", "chat-notify-mode-btn", "chat-sound-btn", "chat-vibrate-btn", "search-has", "search-date-to"]) {
  assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
}
assert.match(app, /const WALLPAPER_THEME_IDS = \[[^\]]*"theme-18"\]/, "wallpaper preset gallery has 18 presets");
assert.match(app, /const CHAT_THEME_PRESETS = \[[\s\S]*?"mono"/, "chat theme presets exist");
assert.match(app, /function applyChatTheme\(code\) \{/, "chat theme apply function exists");
assert.match(app, /function recordEditHistory\(code, msgId, entry\) \{/, "edit history recorder exists");
assert.match(app, /if \(typeof recordEditHistory === "function"\) recordEditHistory\(code, msgId, \{ at: Date\.now\(\), by: username \|\| myKey\(\)/, "editing a message records who and when");
assert.match(app, /if \(typeof searchDateToFilter !== "undefined" && searchDateToFilter\) \{/, "renderMessages supports the date-to filter");
assert.match(app, /if \(searchActive\(\) && typeof searchJumpPending !== "undefined" && searchJumpPending\) \{[\s\S]*?firstResult\.scrollIntoView[\s\S]*?highlight-flash/, "search flashes and jumps to the first result");
assert.match(app, /class="msg-action-btn msg-history-btn"/, "message actions include Edit history");
assert.match(app, /class="edited-tag"[^>]*|edited-tag/, "edited tag remains in the message time row");
assert.match(style, /\.msg-code/, "code formatting style exists");
assert.match(style, /\.format-bar \{/, "format toolbar style exists");
assert.match(style, /\.edit-history-item \{/, "edit history style exists");
assert.match(style, /\.chat-theme-swatch \{/, "chat theme swatch style exists");

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 760 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const pageHtml = `<!doctype html><html><head><style>.hidden{display:none!important}</style></head><body>
      <div id="chat-view"></div>
      <div id="messages"></div>
      <textarea id="draft-input"></textarea>
      <div id="format-bar" class="hidden"><button class="format-btn" data-format="bold"></button><button id="format-close-btn"></button></div>
      <button id="format-toggle-btn"></button>
      <div id="modal-wallpaper-backdrop" class="hidden"><div id="wallpaper-preview"></div><div id="wallpaper-grid"></div><div id="chat-theme-grid"></div><div id="chat-theme-current"></div><button id="wallpaper-reset-btn"></button><button id="wallpaper-close-btn"></button><button id="wallpaper-btn"></button><input id="wallpaper-upload-input" type="file"></div>
      <div id="modal-edit-history-backdrop" class="hidden"><button id="edit-history-close-btn"></button><div id="edit-history-list"></div></div>
      <div id="modal-quick-react-backdrop" class="hidden"><button id="quick-react-close-btn"></button><div id="quick-react-options"></div><button id="quick-react-btn"></button><span id="quick-react-status"></span></div>
      <div id="modal-export-backdrop" class="hidden"><div id="export-modal-title"></div><button id="export-close-btn"></button><select id="export-format"><option value="html">HTML</option><option value="json">JSON</option><option value="txt">Text</option></select><button id="export-download-btn"></button></div>
      <button id="export-chat-btn"></button><button id="export-all-btn"></button>
      <div id="modal-chat-settings-backdrop" class="hidden"></div>
      <button id="chat-notify-mode-btn"></button><span id="chat-notify-mode-status"></span><button id="chat-sound-btn"></button><span id="chat-sound-status"></span><button id="chat-vibrate-btn"></button><span id="chat-vibrate-status"></span>
      <input id="search-media-only" type="checkbox"><select id="search-sender"></select><select id="search-has"><option value="">any</option><option value="link">link</option><option value="image">image</option><option value="file">file</option></select><input id="search-date" type="date"><input id="search-date-to" type="date">
    </body></html>`;
    await page.route("https://betachat.test/**", (route) => {
      if (route.request().resourceType() === "document") return route.fulfill({ status: 200, contentType: "text/html", body: pageHtml });
      return route.abort();
    });
    await page.goto("https://betachat.test/index.html");

    // Shared stubs
    await page.addScriptTag({ content: `
      window.el = (id) => document.getElementById(id);
      window.activeChatCode = "chat1";
      window.username = "Alice";
      window.myKey = () => "alice";
      window.safeStorageGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
      window.escapeHtml = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      window.escapeAttr = window.escapeHtml;
      window.profileFor = (key, fallback) => ({ name: fallback || key, color: "#228866", avatar: "" });
      window.showToast = (msg, kind) => { (window.__toasts = window.__toasts || []).push({ msg, kind }); };
      window.BETACHAT_VERSION = "161.0.0";
      window.REACTION_EMOJIS = ["❤️", "😂", "👍", "😮", "😢", "🙏"];
      window.lastRenderedMsgs = [
        { id: "m1", sender: "alice", text: "hello **world**", ts: new Date(2026, 11, 20, 10, 0).getTime() },
        { id: "m2", sender: "bob", text: "see https://example.com", image: "https://img.example/a.jpg", ts: new Date(2026, 11, 22, 10, 0).getTime() },
        { id: "m3", sender: "bob", text: "file", file: "https://files.example/doc.pdf", fileName: "doc.pdf", fileSize: 2048, ts: new Date(2026, 11, 24, 10, 0).getTime() }
      ];
      window.currentGroupsCache = { chat1: { code: "chat1", name: "Study Group", isDirect: false, members: { alice: "Alice", bob: "Bob" } }, chat2: { code: "chat2", name: "Friends", isDirect: true, members: { alice: "Alice", carol: "Carol" } } };
      window.db = { ref: (p) => ({ once: () => Promise.resolve({ val: () => ({ x1: { sender: "carol", text: "hi from db", ts: 1700000000000 } }) }) }) };
      window.isMessageHiddenForMe = () => false;
      window.avatarInnerHtml = () => "A";
      window.BetaVoice = { formatDuration: (ms) => "0:07" };
      window.resizeFitDataUrl = () => Promise.resolve("data:image/png;base64,AAAA");
      window.isNativeApp = () => false;
      window.BetaNotify = { chime: (k) => { window.__chimes = (window.__chimes || 0) + 1; }, buzz: () => { window.__buzzes = (window.__buzzes || 0) + 1; } };
      window.safeCssUrl = (u) => "url(\\"" + String(u || "").replace(/[\\r\\n"']/g, "") + "\\")";
      window.muteStorageKey = (code) => "betachat-muted-" + code;
      window.wallpaperCropBackdrop = null; window.wallpaperCropCloseBtn = null; window.wallpaperCropImg = null;
      window.wallpaperCropZoom = null; window.wallpaperCropSaveBtn = null; window.chatAccentInput = null; window.chatAccentResetBtn = null;
      for (const [name, id] of [
        ["editHistoryList", "edit-history-list"], ["editHistoryBackdrop", "modal-edit-history-backdrop"], ["editHistoryCloseBtn", "edit-history-close-btn"],
        ["quickReactBtn", "quick-react-btn"], ["quickReactStatus", "quick-react-status"], ["quickReactBackdrop", "modal-quick-react-backdrop"], ["quickReactCloseBtn", "quick-react-close-btn"], ["quickReactOptions", "quick-react-options"],
        ["wallpaperBtn", "wallpaper-btn"], ["wallpaperModalBackdrop", "modal-wallpaper-backdrop"], ["wallpaperPreview", "wallpaper-preview"], ["wallpaperGrid", "wallpaper-grid"], ["wallpaperUploadInput", "wallpaper-upload-input"], ["wallpaperResetBtn", "wallpaper-reset-btn"], ["wallpaperCloseBtn", "wallpaper-close-btn"], ["chatThemeGrid", "chat-theme-grid"], ["chatThemeCurrent", "chat-theme-current"],
        ["exportBackdrop", "modal-export-backdrop"], ["exportCloseBtn", "export-close-btn"], ["exportModalTitle", "export-modal-title"], ["exportFormatSelect", "export-format"], ["exportDownloadBtn", "export-download-btn"], ["exportChatBtn", "export-chat-btn"], ["exportAllBtn", "export-all-btn"],
        ["chatNotifyModeBtn", "chat-notify-mode-btn"], ["chatNotifyModeStatus", "chat-notify-mode-status"], ["chatSoundBtn", "chat-sound-btn"], ["chatSoundStatus", "chat-sound-status"], ["chatVibrateBtn", "chat-vibrate-btn"], ["chatVibrateStatus", "chat-vibrate-status"],
        ["chatSettingsBackdrop", "modal-chat-settings-backdrop"], ["messagesEl", "messages"], ["chatView", "chat-view"]
      ]) window[name] = document.getElementById(id);
      window.draftInput = document.getElementById("draft-input");
      window.formatBar = document.getElementById("format-bar");
      window.formatToggleBtn = document.getElementById("format-toggle-btn");
      window.formatCloseBtn = document.getElementById("format-close-btn");
      window.searchMediaOnlyInput = document.getElementById("search-media-only");
      window.searchSenderSelect = document.getElementById("search-sender");
      window.searchHasSelect = document.getElementById("search-has");
      window.searchDateInput = document.getElementById("search-date");
      window.searchDateToInput = document.getElementById("search-date-to");
    ` });

    // 1. formatting renderer
    await page.addScriptTag({ content: `${formatRenderSource}\nwindow.__fmt = messageTextHtml;` });
    const fmt = await page.evaluate(() => ({
      basic: window.__fmt("**bold** *italic* _also_ ~~strike~~ `code`", null),
      xss: window.__fmt("**<b>x</b>**", null),
      link: window.__fmt("go https://example.com **now**", null),
      url: window.__fmt("https://example.com/a_b_c", null),
    }));
    assert.match(fmt.basic, /<strong>bold<\/strong>/);
    assert.match(fmt.basic, /<em>italic<\/em>/);
    assert.match(fmt.basic, /<em>also<\/em>/);
    assert.match(fmt.basic, /<del>strike<\/del>/);
    assert.match(fmt.basic, /<code class="msg-code">code<\/code>/);
    assert.match(fmt.xss, /<strong>&lt;b&gt;x&lt;\/b&gt;<\/strong>/, "formatting still escapes HTML");
    assert.match(fmt.link, /class="msg-link"[^>]*>https:\/\/example\.com<\/a> <strong>now<\/strong>/, "links and bold formatting coexist");
    assert.match(fmt.url, /https:\/\/example\.com\/a<\/a>_b_c|https:\/\/example\.com\/a_b_c/, "underscores inside URLs are not turned into italics");

    // 2. compose format toolbar
    await page.evaluate(() => {
      window.draftInput = document.getElementById("draft-input");
      window.formatBar = document.getElementById("format-bar");
      window.formatToggleBtn = document.getElementById("format-toggle-btn");
      window.formatCloseBtn = document.getElementById("format-close-btn");
      window.__inputEvents = 0;
      draftInput.addEventListener("input", () => { window.__inputEvents++; });
    });
    await page.addScriptTag({ content: `${draftFormatSource}\nwindow.__applyFmt = applyDraftFormat;` });
    await page.evaluate(() => {
      draftInput.value = "hello world";
      draftInput.setSelectionRange(6, 11);
      window.__applyFmt("bold");
      window.__afterBold = draftInput.value;
      draftInput.value = "abc";
      draftInput.setSelectionRange(0, 3);
      window.__applyFmt("italic");
      window.__afterItalic = draftInput.value;
      draftInput.value = "";
      window.__applyFmt("code");
      window.__afterCode = draftInput.value;
    });
    assert.equal(await page.evaluate(() => window.__afterBold), "hello **world**");
    assert.equal(await page.evaluate(() => window.__afterItalic), "*abc*");
    assert.equal(await page.evaluate(() => window.__afterCode), "`code`");
    assert.equal(await page.evaluate(() => window.__inputEvents), 3, "format buttons fire input so draft autosave runs");

    // 3. edit history helpers + modal
    await page.addScriptTag({ content: `${editHelpersSource}\n${editModalSource}\nwindow.__edit = { recordEditHistory, getEditHistory, openEditHistoryModal };` });
    await page.evaluate(() => {
      window.__edit.recordEditHistory("chat1", "m1", { at: 1700000000000, by: "Alice", oldText: "old text", newText: "new text" });
      window.__edit.openEditHistoryModal("m1");
    });
    assert.match(await page.locator("#edit-history-list").innerText(), /Edited by Alice/);
    assert.match(await page.locator("#edit-history-list").innerText(), /old text/);
    assert.match(await page.locator("#edit-history-list").innerText(), /new text/);
    assert.equal(await page.locator("#modal-edit-history-backdrop").evaluate((el) => el.classList.contains("hidden")), false, "edit history modal opens");
    await page.evaluate(() => { window.__edit.openEditHistoryModal("m3"); });
    assert.match(await page.locator("#edit-history-list").innerText(), /No edits recorded/, "message without history shows the empty note");
    assert.deepEqual(await page.evaluate(() => getEditHistory("chat1", "m1").length), 1);

    // 4. quick reaction customization
    await page.addScriptTag({ content: `${quickHelpersSource}\n${quickModalSource}\nwindow.__quick = { getQuickReactEmoji, setQuickReactEmoji, renderQuickReactOptions };` });
    assert.equal(await page.evaluate(() => window.__quick.getQuickReactEmoji()), "❤️", "quick reaction defaults to the heart");
    await page.evaluate(() => { window.__quick.renderQuickReactOptions(); document.getElementById("quick-react-btn").click(); });
    assert.equal(await page.locator("#modal-quick-react-backdrop").evaluate((el) => el.classList.contains("hidden")), false, "quick reaction modal opens");
    await page.evaluate(() => { document.querySelector('[data-quick-react-emoji="😂"]').click(); });
    assert.equal(await page.evaluate(() => localStorage.getItem("betachat-quick-react-alice")), "😂", "chosen quick reaction is saved per account");
    assert.equal(await page.locator("#quick-react-status").innerText(), "😂");
    assert.equal(await page.evaluate(() => window.__quick.getQuickReactEmoji()), "😂");
    assert.equal(await page.locator("#modal-quick-react-backdrop").evaluate((el) => el.classList.contains("hidden")), true, "modal closes after choosing");

    // 5. notification helpers + notifyNewMessage gating
    await page.addScriptTag({ content: `${notifyHelpersSource}\n${notifyFnSource}\nwindow.__notify = { chatNotifyModeFor, setChatNotifyMode, isChatMuted, isChatSoundOn, isChatVibrateOn, notifyNewMessage, messageMentionsMe };` });
    const notif = await page.evaluate(() => {
      window.isChatLockGateActive = () => false;
      window.Notification = function () {};
      window.Notification.permission = "granted";
      const out = {};
      out.defaultMode = window.__notify.chatNotifyModeFor("c1");
      window.__notify.setChatNotifyMode("c1", "mentions");
      out.mentionsMode = window.__notify.chatNotifyModeFor("c1");
      out.mutedAfterMentions = window.__notify.isChatMuted("c1");
      window.__notify.setChatNotifyMode("c1", "muted");
      out.mutedMode = window.__notify.isChatMuted("c1");
      out.oldMuteKey = localStorage.getItem("betachat-muted-c1");
      window.__notify.setChatNotifyMode("c1", "all");
      out.unmuted = window.__notify.isChatMuted("c1");
      // mention-only gating
      window.__notify.setChatNotifyMode("c2", "mentions");
      window.__chimes = 0; window.__buzzes = 0;
      window.__notify.notifyNewMessage({ code: "c2", name: "G", lastSender: "Bob", lastMessage: "hello everyone" });
      out.noMentionChime = window.__chimes;
      window.__notify.notifyNewMessage({ code: "c2", name: "G", lastSender: "Bob", lastMessage: "hey @Alice look" });
      out.mentionChime = window.__chimes;
      out.mentionBuzz = window.__buzzes;
      // per-chat sound / vibration off
      localStorage.setItem("betachat-notify-mode-c2", "all");
      localStorage.setItem("betachat-notify-sound-c2", "false");
      localStorage.setItem("betachat-notify-vibrate-c2", "false");
      window.__chimes = 0; window.__buzzes = 0;
      window.__notify.notifyNewMessage({ code: "c2", name: "G", lastSender: "Bob", lastMessage: "ping" });
      out.silentChime = window.__chimes;
      out.silentBuzz = window.__buzzes;
      return out;
    });
    assert.equal(notif.defaultMode, "all");
    assert.equal(notif.mentionsMode, "mentions");
    assert.equal(notif.mutedAfterMentions, false);
    assert.equal(notif.mutedMode, true);
    assert.equal(notif.oldMuteKey, "true", "legacy mute flag stays in sync");
    assert.equal(notif.unmuted, false);
    assert.equal(notif.noMentionChime, 0, "mentions-only mode skips a message without a mention");
    assert.equal(notif.mentionChime, 1, "mentions-only mode alerts when @name is mentioned");
    assert.equal(notif.mentionBuzz, 1);
    assert.equal(notif.silentChime, 0, "per-chat sound off silences the chime");
    assert.equal(notif.silentBuzz, 0, "per-chat vibration off silences the buzz");

    // 6. wallpaper presets + chat theme gallery
    await page.addScriptTag({ content: `${themeSource}\nwindow.__theme = { WALLPAPER_THEME_IDS, WALLPAPER_THEME_BACKGROUNDS, WALLPAPER_THEME_LABELS, CHAT_THEME_PRESETS, getChatThemeFor, applyChatTheme, renderWallpaperGrid, renderChatThemeGrid };` });
    const themeResult = await page.evaluate(() => {
      window.messagesEl = document.getElementById("messages");
      window.chatView = document.getElementById("chat-view");
      window.wallpaperPreview = document.getElementById("wallpaper-preview");
      window.wallpaperGrid = document.getElementById("wallpaper-grid");
      window.chatThemeGrid = document.getElementById("chat-theme-grid");
      window.chatThemeCurrent = document.getElementById("chat-theme-current");
      window.wallpaperModalBackdrop = document.getElementById("modal-wallpaper-backdrop");
      window.applyWallpaper("chat1");
      window.renderWallpaperGrid("chat1");
      const swatches = document.querySelectorAll("#wallpaper-grid .wallpaper-swatch").length;
      const theme8 = document.querySelector('#wallpaper-grid .wallpaper-swatch[title="Peach sunset"]');
      if (theme8) theme8.click();
      const savedWall = JSON.parse(localStorage.getItem("wallpaper_chat1") || "null");
      const previewBg = document.getElementById("wallpaper-preview").style.backgroundImage;
      window.renderChatThemeGrid("chat1");
      const ocean = document.querySelector('#chat-theme-grid [data-chat-theme-id="ocean"]');
      if (ocean) ocean.click();
      return {
        swatches,
        presetCount: window.__theme.WALLPAPER_THEME_IDS.length,
        labels: Object.keys(window.__theme.WALLPAPER_THEME_LABELS).length,
        savedWall, previewBg,
        themeSaved: localStorage.getItem("betachat-chat-theme-chat1"),
        chatViewTheme: document.getElementById("chat-view").getAttribute("data-chat-theme"),
        currentText: document.getElementById("chat-theme-current").textContent,
        themeButtons: document.querySelectorAll("#chat-theme-grid .chat-theme-swatch").length,
      };
    });
    assert.equal(themeResult.presetCount, 18);
    assert.equal(themeResult.labels, 18);
    assert.equal(themeResult.swatches, 19, "default + 18 wallpaper presets");
    assert.deepEqual(themeResult.savedWall, { type: "theme", value: "theme-8" }, "clicking a gallery preset saves the wallpaper");
    assert.match(themeResult.previewBg, /gradient/i, "wallpaper preview reflects the selected preset");
    assert.equal(themeResult.themeSaved, "ocean", "chat theme preset persists per chat");
    assert.equal(themeResult.chatViewTheme, "ocean", "chat theme applies to the chat view");
    assert.match(themeResult.currentText, /Ocean/);
    assert.ok(themeResult.themeButtons >= 7, "chat theme gallery renders all presets");

    // 7. export / backup
    await page.addScriptTag({ content: `${exportSource}\nwindow.__export = { buildChatExportPayload, exportHtmlString, exportTextString, performExportDownload, openExportModal };` });
    const exp = await page.evaluate(async () => {
      window.exportBackdrop = document.getElementById("modal-export-backdrop");
      window.exportModalTitle = document.getElementById("export-modal-title");
      window.exportFormatSelect = document.getElementById("export-format");
      window.exportDownloadBtn = document.getElementById("export-download-btn");
      window.chatSettingsBackdrop = document.getElementById("modal-chat-settings-backdrop");
      window.__download = null;
      window.downloadLocalFile = (filename, content, mime) => { window.__download = { filename, content, mime }; };
      const payload = window.__export.buildChatExportPayload("chat1", window.lastRenderedMsgs);
      const out = {
        json: JSON.stringify(payload),
        html: window.__export.exportHtmlString([payload]),
        text: window.__export.exportTextString([payload]),
      };
      window.__export.openExportModal("chat");
      out.titleChat = document.getElementById("export-modal-title").textContent;
      document.getElementById("export-format").value = "html";
      window.__export.performExportDownload();
      out.chatDownload = window.__download;
      window.__export.openExportModal("all");
      out.titleAll = document.getElementById("export-modal-title").textContent;
      document.getElementById("export-format").value = "json";
      await window.__export.performExportDownload();
      out.allDownload = window.__download;
      return out;
    });
    assert.match(exp.json, /Study Group/);
    assert.match(exp.json, /hello \*\*world\*\*/);
    assert.match(exp.json, /doc\.pdf/);
    assert.match(exp.html, /<!doctype html>/);
    assert.match(exp.html, /hello \*\*world\*\*/);
    assert.match(exp.text, /\[.*\] alice: hello \*\*world\*\*/);
    assert.equal(exp.titleChat, "Export chat");
    assert.equal(exp.titleAll, "Export all chats");
    assert.match(exp.chatDownload.filename, /^betachat-Study-Group-\d{4}-\d{2}-\d{2}\.html$/);
    assert.equal(exp.chatDownload.mime, "text/html");
    assert.match(exp.chatDownload.content, /<!doctype html>/);
    assert.match(exp.allDownload.filename, /^betachat-all-chats-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(exp.allDownload.mime, "application/json");
    const allParsed = JSON.parse(exp.allDownload.content);
    assert.equal(allParsed.chats.length, 2, "all-chats backup includes both chats");
    assert.ok(allParsed.chats.some((c) => c.chat.code === "chat2" && c.messages[0].text === "hi from db"), "all-chats backup fetches other chats from the database");

    // 8. search has-filter helper
    await page.addScriptTag({ content: `${hasFilterSource}\nwindow.__has = messageHasFilterMatch;` });
    const hasResults = await page.evaluate(() => ({
      linkText: window.__has({ text: "see https://example.com" }, "link"),
      linkPreview: window.__has({ text: "", linkPreview: { url: "https://x.test" } }, "link"),
      noLink: window.__has({ text: "plain" }, "link"),
      image: window.__has({ image: "x" }, "image"),
      file: window.__has({ file: "x" }, "file"),
      any: window.__has({ text: "plain" }, ""),
    }));
    assert.equal(hasResults.linkText, true);
    assert.equal(hasResults.linkPreview, true);
    assert.equal(hasResults.noLink, false);
    assert.equal(hasResults.image, true);
    assert.equal(hasResults.file, true);
    assert.equal(hasResults.any, true);

    assert.deepEqual(errors, [], "no uncaught page errors in the v161 fixture");
    console.log("PASS: v161 formatting, edit history, quick reaction, notification controls, theme/wallpaper presets, export/backup, search filters");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
