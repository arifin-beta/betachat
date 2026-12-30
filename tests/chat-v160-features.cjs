"use strict";

// v160: copy + multi-select forward/delete, delete-for-me vs delete-for-everyone,
// in-chat media gallery (Photos / Files / Links), jump-to-date, voice speed + waveform,
// and unread-jump on chat open. Runs the real source blocks in a browser fixture.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const voice = fs.readFileSync(path.join(root, "js", "voicenotes.js"), "utf8");
const style = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

function between(source, startText, endText, label) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, "source block exists: " + (label || startText));
  return source.slice(start, end);
}

const helperSource = between(app, "function hiddenMsgsStorageKey(code)", "function chatLockStorageKey(code)", "hidden-message helpers");
const featureSource = between(app, "let deleteChoiceResolve = null;", "let editHistoryMsgId = null;", "v160 feature block");
const renderSource = between(app, "function renderMessages(rawMsgs, arrivingMessageIds) {", "\n// ---------- reactions ----------", "renderMessages");

// Static markup + source gates
for (const id of ["selection-bar", "selection-count", "selection-forward-btn", "selection-delete-btn", "media-gallery-btn", "date-jump-btn", "modal-delete-choice-backdrop", "delete-for-me-btn", "delete-for-everyone-btn", "modal-media-gallery-backdrop", "modal-date-jump-backdrop", "date-jump-input"]) {
  assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
}
assert.match(app, /class="msg-action-btn msg-copy-btn"/, "message actions include Copy");
assert.match(app, /class="msg-action-btn msg-select-btn"/, "message actions include Select");
assert.match(app, /function deleteMessagesForMe\(code, ids\) \{[\s\S]*?hideMessageForMe\(code, id\)[\s\S]*?renderMessages\(lastRenderedMsgs\);/, "delete for me hides locally and repaints");
assert.match(app, /function deleteMessagesForEveryone\(code, ids\) \{[\s\S]*?deleted: true/, "delete for everyone updates the shared message");
assert.match(app, /if \(typeof selectMode !== "undefined" && selectMode\) \{[\s\S]*?toggleSelectedMessage\(selRow\.dataset\.msgId\);/, "selection mode intercepts message taps");
assert.match(app, /if \(e\.target\.closest\("\.msg-copy-btn"\)\) \{\s*\n\s*copyMessageText\(msgId\);/, "copy button handler is wired");
assert.match(app, /if \(e\.target\.closest\("\.msg-select-btn"\)\) \{\s*\n\s*startSelectionMode\(msgId\);/, "select button handler is wired");
assert.match(renderSource, /const visibleRawMsgs = rawMsgs\.filter\(\(m\) => !\(typeof isMessageHiddenForMe === "function" && isMessageHiddenForMe\(activeChatCode, m\.id\)\)\);/, "renderMessages filters hidden-for-me messages");
assert.match(renderSource, /if \(justOpenedChat && !searchActive\(\) && newDividerBeforeIndex >= 0\) \{[\s\S]*?messagesEl\.scrollTop = Math\.max\(0, messagesEl\.scrollTop \+ \(dividerTop - listTop\) - 16\);/, "opening a chat with unread messages jumps to the New messages divider");
assert.match(app, /const VOICE_SPEEDS = \[1, 1\.5, 2\];/, "voice speed options exist");
assert.match(app, /function cycleVoiceSpeed\(speedBtn\) \{[\s\S]*?playingVoiceEl\.playbackRate = next;/, "voice speed button updates playbackRate");
assert.match(app, /function updateVoiceProgress\(audio, btn\) \{[\s\S]*?aria-valuenow[\s\S]*?BetaVoice\.formatDuration/, "voice progress updates waveform/seek aria and time");
assert.match(app, /voiceScrub = \{ pointerId: e\.pointerId, btn, track \};/, "voice seek bar supports dragging");
assert.match(voice, /class="msg-audio-speed" data-audio-speed="1"/, "voice markup includes speed button");
assert.match(voice, /class="msg-audio-wave"/, "voice markup includes waveform");
assert.match(voice, /class="msg-audio-thumb"/, "voice markup includes seek thumb");
assert.match(style, /\.selection-bar \{/, "selection bar style exists");
assert.match(style, /\.media-gallery-grid \{/, "media gallery grid style exists");
assert.match(style, /\.msg-audio-speed \{/, "voice speed button style exists");

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 760 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const pageHtml = `<!doctype html><html><head><style>
      .hidden { display: none !important; }
      .modal-backdrop { position: fixed; inset: 0; }
      .msg-row { position: relative; }
      .reaction-picker { position: fixed; }
    </style></head><body>
      <div id="modal-chat-settings-backdrop" class="modal-backdrop hidden"></div>
      <div id="chat-view">
        <div id="selection-bar" class="selection-bar hidden">
          <button id="selection-cancel-btn">x</button><span id="selection-count">0 selected</span>
          <button id="selection-forward-btn">Forward</button><button id="selection-delete-btn">Delete</button>
        </div>
        <div id="messages">
          <div class="msg-row mine" data-msg-id="m1"><div class="msg-bubble">hello</div></div>
          <div class="msg-row theirs" data-msg-id="m2"><div class="msg-bubble">world</div></div>
          <div class="msg-row theirs" data-msg-id="m3"><div class="msg-bubble">third</div></div>
        </div>
      </div>
      <div id="modal-delete-choice-backdrop" class="modal-backdrop hidden">
        <div id="delete-choice-title"></div><div id="delete-choice-text"></div>
        <button id="delete-for-me-btn">Delete for me</button><button id="delete-for-everyone-btn">Delete for everyone</button><button id="delete-choice-cancel-btn">Cancel</button>
      </div>
      <div id="modal-media-gallery-backdrop" class="modal-backdrop hidden">
        <button id="media-gallery-close-btn">x</button>
        <div class="media-gallery-tabs">
          <button class="media-gallery-tab active" data-gallery-tab="photos">Photos</button>
          <button class="media-gallery-tab" data-gallery-tab="files">Files</button>
          <button class="media-gallery-tab" data-gallery-tab="links">Links</button>
        </div>
        <div id="media-gallery-content"></div>
      </div>
      <div id="modal-date-jump-backdrop" class="modal-backdrop hidden">
        <button id="date-jump-close-btn">x</button>
        <input id="date-jump-input" type="date" />
        <div id="date-jump-error" class="hidden"></div>
        <button id="date-jump-go-btn">Go</button>
      </div>
    </body></html>`;
    await page.route("https://betachat.test/**", (route) => {
      if (route.request().resourceType() === "document") return route.fulfill({ status: 200, contentType: "text/html", body: pageHtml });
      return route.abort();
    });
    await page.goto("https://betachat.test/index.html");
    await page.addScriptTag({ content: `
      window.el = (id) => document.getElementById(id);
      window.safeStorageGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
      window.activeChatCode = "chat1";
      window.messagesMayHaveOlder = false;
      window.galleryLoadAllBtn = null;
      window.galleryDownloadAllBtn = null;
      window.mediaGalleryHint = null;
      window.myKey = () => "me";
      window.username = "Me";
      window.isSiteAdmin = () => false;
      window.messageSenderKey = (m) => m.sender;
      window.messageTimestampMs = (m) => m.ts || 0;
      window.escapeHtml = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      window.escapeAttr = window.escapeHtml;
      window.formatBytes = (n) => String(n || 0) + " B";
      window.safeImageSrc = (v) => typeof v === "string" ? v : (v && (v.preview || v.url)) || "";
      window.safeFileHref = (v) => typeof v === "string" && /^(data:|https:\\/\\/)/.test(v) ? v : "#";
      window.isCloudUrl = (v) => typeof v === "string" && /^https:\\/\\//.test(v);
      window.showToast = (msg, kind) => { (window.__toasts = window.__toasts || []).push({ msg, kind }); };
      window.renderMessages = () => { window.__renderCalls = (window.__renderCalls || 0) + 1; };
      window.closeReactionPicker = () => {};
      window.closeAllMessageActions = () => {};
      window.openForwardPicker = (list) => { window.__forwarded = list.map((m) => m.id); };
      window.openLightbox = (p, f, o) => { window.__lightbox = { p, f, o }; };
      window.downloadCloudFile = () => {};
      window.scrollToAndHighlightMessage = (id) => { window.__scrolledTo = id; };
      window.__dbWrites = [];
      window.db = { ref: (p) => ({ update: (v) => { window.__dbWrites.push({ p, v }); return Promise.resolve(); }, remove: () => Promise.resolve(), set: () => Promise.resolve(), push: () => ({ set: () => Promise.resolve() }) }) };
      window.__clipboard = "";
      try { Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__clipboard = t; return Promise.resolve(); } }, configurable: true }); } catch (_) {}
      window.messagesEl = document.getElementById("messages");
      window.chatSettingsBackdrop = document.getElementById("modal-chat-settings-backdrop");
      window.selectionBar = document.getElementById("selection-bar");
      window.selectionCount = document.getElementById("selection-count");
      window.selectionCancelBtn = document.getElementById("selection-cancel-btn");
      window.selectionForwardBtn = document.getElementById("selection-forward-btn");
      window.selectionDeleteBtn = document.getElementById("selection-delete-btn");
      window.mediaGalleryBtn = document.getElementById("media-gallery-btn");
      window.dateJumpBtn = document.getElementById("date-jump-btn");
      window.mediaGalleryBackdrop = document.getElementById("modal-media-gallery-backdrop");
      window.mediaGalleryCloseBtn = document.getElementById("media-gallery-close-btn");
      window.mediaGalleryContent = document.getElementById("media-gallery-content");
      window.dateJumpBackdrop = document.getElementById("modal-date-jump-backdrop");
      window.dateJumpCloseBtn = document.getElementById("date-jump-close-btn");
      window.dateJumpInput = document.getElementById("date-jump-input");
      window.dateJumpError = document.getElementById("date-jump-error");
      window.dateJumpGoBtn = document.getElementById("date-jump-go-btn");
      window.deleteChoiceBackdrop = document.getElementById("modal-delete-choice-backdrop");
      window.deleteChoiceTitle = document.getElementById("delete-choice-title");
      window.deleteChoiceText = document.getElementById("delete-choice-text");
      window.deleteForMeBtn = document.getElementById("delete-for-me-btn");
      window.deleteForEveryoneBtn = document.getElementById("delete-for-everyone-btn");
      window.deleteChoiceCancelBtn = document.getElementById("delete-choice-cancel-btn");
      window.lastRenderedMsgs = [
        { id: "m1", sender: "me", text: "hello https://example.com/a", ts: new Date(2026, 11, 20, 10, 0).getTime() },
        { id: "m2", sender: "them", text: "world", image: "https://img.example/x.jpg", ts: new Date(2026, 11, 22, 10, 0).getTime() },
        { id: "m3", sender: "them", text: "file here", file: "https://files.example/doc.pdf", fileName: "doc.pdf", fileSize: 2048, ts: new Date(2026, 11, 24, 10, 0).getTime() }
      ];
      ${helperSource}
      ${featureSource}
      window.__test = { copyMessageText, startSelectionMode, toggleSelectedMessage, forwardSelectedMessages, deleteSelectedMessages, deleteMessage, exitSelectionMode, updateSelectionUi, renderMediaGallery, openMediaGallery, jumpToDateString, openDateJumpModal, openDeleteChoice };
    ` });
    await page.addScriptTag({ content: voice });

    const state = (fn, arg) => page.evaluate(fn, arg);

    // 1. copy message text
    await state(() => window.__test.copyMessageText("m1"));
    assert.equal(await state(() => window.__clipboard), "hello https://example.com/a", "Copy puts the message text on the clipboard");
    assert.equal(await state(() => window.__toasts.slice(-1)[0].msg), "Copied", "Copy shows a Copied toast");

    // 2. select multiple -> forward list in chronological order
    await state(() => { window.__test.startSelectionMode("m3"); window.__test.toggleSelectedMessage("m1"); });
    assert.equal(await state(() => document.getElementById("selection-bar").classList.contains("hidden")), false, "selection bar becomes visible");
    assert.equal(await state(() => document.getElementById("selection-count").textContent), "2 selected", "selection count shows 2");
    assert.equal(await state(() => document.querySelector('.msg-row[data-msg-id="m1"]').classList.contains("selected")), true, "selected row is marked");
    await state(() => window.__test.forwardSelectedMessages());
    assert.deepEqual(await state(() => window.__forwarded), ["m1", "m3"], "Forward receives the selected messages oldest-first");
    assert.equal(await state(() => document.getElementById("selection-bar").classList.contains("hidden")), true, "selection mode exits after Forward");

    // 3. select multiple -> delete for me stores hidden ids locally and exits selection
    await state(() => { window.__test.startSelectionMode("m1"); window.__test.toggleSelectedMessage("m2"); });
    await state(() => window.__test.deleteSelectedMessages());
    assert.equal(await state(() => document.getElementById("modal-delete-choice-backdrop").classList.contains("hidden")), false, "delete choice modal opens for selected messages");
    assert.equal(await state(() => document.getElementById("delete-for-everyone-btn").classList.contains("hidden")), true, "Delete for everyone is hidden when a selected message is not mine");
    await page.click("#delete-for-me-btn");
    await page.waitForTimeout(30);
    assert.deepEqual(JSON.parse(await state(() => localStorage.getItem("betachat-hidden-msgs-me-chat1"))), ["m1", "m2"], "Delete for me stores hidden ids in localStorage");
    assert.equal(await state(() => document.getElementById("selection-bar").classList.contains("hidden")), true, "selection exits after Delete for me");
    assert.equal(await state(() => window.__renderCalls), 1, "Delete for me repaints the thread");

    // 4. single own message delete: both choices; Delete for everyone writes deleted:true
    await state(() => window.__test.deleteMessage("m1"));
    assert.equal(await state(() => document.getElementById("delete-for-everyone-btn").classList.contains("hidden")), false, "Delete for everyone is offered for my own message");
    await page.click("#delete-for-everyone-btn");
    await page.waitForTimeout(30);
    assert.equal(await state(() => window.__dbWrites.length), 1, "Delete for everyone performs one message update");
    assert.equal(await state(() => window.__dbWrites[0].p), "messages/chat1/m1", "Delete for everyone targets the message row");
    assert.equal(await state(() => window.__dbWrites[0].v.deleted), true, "Delete for everyone marks the message deleted");

    // 5. single received message delete: only Delete for me is offered
    await state(() => window.__test.deleteMessage("m3"));
    assert.equal(await state(() => document.getElementById("delete-for-everyone-btn").classList.contains("hidden")), true, "Delete for everyone is not offered for someone else's message");
    await page.click("#delete-for-me-btn");
    await page.waitForTimeout(30);
    assert.ok(JSON.parse(await state(() => localStorage.getItem("betachat-hidden-msgs-me-chat1"))).includes("m3"), "Delete for me hides the received message locally");

    // 6. media gallery tabs (clear the local hidden list from the delete-for-me test first)
    await state(() => localStorage.removeItem("betachat-hidden-msgs-me-chat1"));
    await state(() => window.__test.openMediaGallery());
    assert.equal(await state(() => document.getElementById("modal-media-gallery-backdrop").classList.contains("hidden")), false, "media gallery modal opens");
    assert.equal(await state(() => document.querySelectorAll(".gallery-photo-btn").length), 1, "Photos tab lists the image message");
    await page.click('.media-gallery-tab[data-gallery-tab="photos"]');
    await state(() => document.querySelector(".gallery-photo-btn").click());
    assert.equal(await state(() => window.__lightbox.p), "https://img.example/x.jpg", "tapping a gallery photo opens the lightbox");
    await page.click('.media-gallery-tab[data-gallery-tab="files"]');
    assert.equal(await state(() => document.querySelectorAll(".gallery-file-item").length), 1, "Files tab lists the file message");
    assert.match(await state(() => document.querySelector(".gallery-file-name").textContent), /doc\.pdf/, "Files tab shows the file name");
    await page.click('.media-gallery-tab[data-gallery-tab="links"]');
    assert.equal(await state(() => document.querySelectorAll(".gallery-link-item").length), 1, "Links tab lists the text URL");
    assert.match(await state(() => document.querySelector(".gallery-link-host").textContent), /example\.com/, "Links tab shows the link host");

    // 7. jump to date (exact day + nearest after + error for future)
    await state(() => { window.__scrolledTo = null; window.__test.openDateJumpModal(); });
    await state(() => { document.getElementById("date-jump-input").value = "2026-12-22"; });
    await page.click("#date-jump-go-btn");
    assert.equal(await state(() => window.__scrolledTo), "m2", "Jump to date scrolls to the first message on that date");
    assert.equal(await state(() => document.getElementById("modal-date-jump-backdrop").classList.contains("hidden")), true, "date modal closes after jumping");
    await state(() => { window.__scrolledTo = null; window.__test.openDateJumpModal(); document.getElementById("date-jump-input").value = "2026-12-23"; });
    await page.click("#date-jump-go-btn");
    assert.equal(await state(() => window.__scrolledTo), "m3", "date without messages jumps to the next available message");
    await state(() => { window.__scrolledTo = null; window.__test.openDateJumpModal(); document.getElementById("date-jump-input").value = "2027-01-05"; });
    await page.click("#date-jump-go-btn");
    assert.equal(await state(() => window.__scrolledTo), null, "future date does not scroll");
    assert.equal(await state(() => document.getElementById("date-jump-error").classList.contains("hidden")), false, "future date shows an error hint");

    // 8. voice markup + speed cycle
    const voiceMarkup = await state(() => window.BetaVoice.audioHtml({ audio: "data:audio/webm;base64,AAAA", audioMs: 7000 }));
    assert.match(voiceMarkup, /class="msg-audio-speed" data-audio-speed="1"/, "voice bubble renders the speed button");
    assert.match(voiceMarkup, /class="msg-audio-wave"/, "voice bubble renders the waveform");
    assert.match(voiceMarkup, /class="msg-audio-thumb"/, "voice bubble renders the seek thumb");
    assert.match(voiceMarkup, /role="slider"/, "voice seek track exposes slider role");
    assert.match(voiceMarkup, /class="msg-audio-wrap"/, "voice bubble wraps the player and speed button");
    assert.match(await state(() => typeof window.BetaVoice.audioHtml), /function/, "BetaVoice.audioHtml is available");

    assert.deepEqual(errors, [], "no uncaught page errors in the v160 fixture");
    console.log("PASS: v160 copy, multi-select forward/delete, delete-for-me/everyone, media gallery, jump-to-date, voice controls + unread jump gates");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
