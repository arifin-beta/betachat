"use strict";

// v165: UX polish — chat info declutter ("More options" toggle), onboarding gestures step,
// toast dedupe/cap/tap-dismiss, "/" search shortcut + Escape clear.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

// ---------- static gates ----------
const v165Start = app.indexOf("// ---------- v165: UX polish");
const v165End = app.indexOf("// ---------- polls (groups only) ----------", v165Start);
assert.ok(v165Start >= 0 && v165End > v165Start, "v165 block exists in js/app.js");
const v165Source = app.slice(v165Start, v165End);

assert.ok(html.includes('id="chat-settings-more-toggle"'), "index.html has the chat info More options toggle");
assert.match(html, /id="chat-settings-more-toggle" class="chat-settings-row chat-settings-more-toggle" type="button" aria-expanded="false"/, "chat info toggle starts collapsed");
for (const id of ["disappearing-btn", "chat-notify-mode-btn", "chat-sound-btn", "chat-vibrate-btn", "chat-silent-btn", "chat-folder-btn", "new-folder-btn", "chat-note-btn", "group-announce-btn", "member-activity-btn", "sound-toggle-btn", "export-chat-btn", "date-jump-btn", "quick-react-btn", "show-invite-qr-btn"]) {
  assert.match(html, new RegExp('id="' + id + '" class="chat-settings-row settings-extra"'), id + " is folded under More options");
}
for (const id of ["wallpaper-btn", "mute-chat-btn", "pin-chat-btn", "archive-chat-btn", "lock-chat-btn", "search-btn", "media-gallery-btn", "members-btn"]) {
  assert.ok(html.includes('id="' + id + '" class="chat-settings-row"'), id + " stays in the primary list");
}
assert.equal((html.match(/class="onboarding-step-num"/g) || []).length, 4, "onboarding has 4 numbered steps");
assert.match(html, /Handy gestures/, "onboarding explains gestures");
assert.match(html, /press <kbd>\/<\/kbd> on a keyboard to search chats/, "onboarding mentions the / shortcut");
assert.match(html, /title="Search conversations \(press \/\)"/, "search input mentions the / shortcut");

assert.match(v165Source, /function setChatExtraOpen\(open\) \{/, "chat info toggle helper exists");
assert.match(v165Source, /chatSettingsMoreToggle\.classList\.toggle\("is-open", !!open\)/, "chat info chevron class toggles");
assert.match(v165Source, /function isTypingTarget\(target\) \{/, "typing-target guard exists");
assert.match(v165Source, /if \(e\.key !== "\/" \|\| isTypingTarget\(e\.target\)\) return;/, "the / shortcut ignores typing targets");
assert.match(v165Source, /chatListSearch\.focus\(\); chatListSearch\.select\(\);/, "/ focuses the chat search");
assert.match(v165Source, /document\.activeElement !== chatListSearch\) return;[\s\S]*?chatListSearchClear\.click\(\);/, "Escape clears the chat search");

assert.match(app, /t\.dataset\.msg === text/, "toast dedupe by message text");
assert.match(app, /while \(toastStack\.children\.length > 3\) toastStack\.firstElementChild\.remove\(\);/, "toast stack is capped at 3");
assert.match(app, /toast\.title = "Tap to dismiss";/, "toast is tappable to dismiss");

assert.match(css, /#modal-chat-settings-backdrop \.chat-settings-row\.settings-extra \{ display: none; \}/, "chat info extras hidden by default");
assert.match(css, /#modal-chat-settings-backdrop\.extra-open \.chat-settings-row\.settings-extra \{ display: flex; \}/, "chat info extras shown when expanded");
assert.match(css, /\.chat-settings-more-toggle\.is-open \.chat-settings-row-arrow \{ transform: rotate\(180deg\); \}/, "chat info chevron rotates");
assert.match(css, /\.app-toast \{ pointer-events: auto; cursor: pointer; \}/, "toast accepts taps");

// batch 2 static gates: quick pin, chat summary, profile editor polish, story hint
assert.match(app, /class="chat-row-quick-pin\$\{pinnedNow \? " is-pinned" : ""\}"/, "chat rows carry the quick pin button");
assert.match(app, /quickPinBtn\.addEventListener\("click", \(event\) => \{[\s\S]*?setChatPinned\(c, willPin\);[\s\S]*?showToast\(willPin \? "Chat pinned" : "Chat unpinned", "success"\);/, "quick pin toggles the pinned state with a toast");
assert.match(app, /function chatEmptyMessagesHtml\(\) \{[\s\S]*?empty-chat-tip/, "empty chat card has the gesture tip");
assert.ok(html.includes('class="story-viewer-hint"'), "story viewer has a keyboard hint");
assert.match(css, /\.chat-row-quick-pin \{/, "quick pin is styled");
assert.match(css, /@media \(hover: hover\) and \(pointer: fine\) \{\s*\n\s*\.chat-row:hover \.chat-row-quick-pin, \.chat-row:focus-within \.chat-row-quick-pin \{ display: grid; \}/, "quick pin only shows on hover-capable pointers");
assert.match(css, /\.empty-chat-card > span\.empty-chat-tip \{/, "empty chat tip is styled");
assert.match(css, /\.story-viewer:not\(\.hidden\) \.story-viewer-hint \{ display: block;/, "story hint shows on desktop");
assert.match(css, /html\[data-theme\] \.chat-settings-modal \.chat-settings-summary \{/, "chat info summary card is styled");
assert.match(css, /html\[data-theme\] \.profile-edit-modal \{ padding: 22px 20px 18px; \}/, "profile editor is polished");

// batch 3 static gates: unified SVG icon system replaces raw emoji icons
assert.ok(html.includes('class="bc-sprite"'), "index.html carries the hidden SVG icon sprite");
for (const id of ["bi-pin", "bi-lock", "bi-bell-off", "bi-shield", "bi-palette", "bi-download", "bi-chat", "bi-tap"]) {
  assert.ok(html.includes('<symbol id="' + id + '"'), "sprite has " + id);
}
assert.ok((html.match(/<symbol id="bi-/g) || []).length >= 45, "sprite covers the app icons");
assert.ok(!/chat-settings-row-icon"[^>]*>\s*[\u{1F300}-\u{1FAFF}]/u.test(html), "no emoji left inside settings icon tiles");
assert.match(app, /function iconSvg\(name, extraClass\) \{/, "iconSvg helper exists");
assert.match(app, /themeToggleIcon\.innerHTML = iconSvg\(isDark \? "sun" : "moon"\);/, "theme toggle uses the SVG sun/moon");
assert.match(app, /notifyToggleIcon\.innerHTML = iconSvg\(supported && Notification\.permission === "granted" \? "bell" : "bell-off"\);/, "notification toggle uses the SVG bell");
assert.match(app, /iconSvg\("pin"\)/, "pinned marker + quick pin use the SVG pin");
assert.match(app, /iconSvg\(iconName\)/, "device rows use the SVG phone/laptop icons");
assert.match(css, /\.bc-icon \{ width: 18px; height: 18px; display: block; fill: none; stroke: currentColor;/, "icon system styling exists");
assert.match(css, /\.onboarding-step-icon \{[^}]*place-items: center; width: 40px; height: 40px;/, "onboarding icons become accent tiles");

// v166 static gates: system colour scheme, fresh timestamps + tooltips, lightbox hint, toast icons
assert.match(app, /window\.matchMedia\("\(prefers-color-scheme: light\)"\)\.matches/, "first visit follows the OS colour scheme");
assert.match(app, /meta\.setAttribute\("content", isDark \? "#0b1517" : "#f2f7f5"\);/, "theme-color meta follows the active theme");
assert.match(app, /function fullTimeTitle\(ts\) \{/, "full date/time tooltip helper exists");
assert.match(app, /const timeTitle = privateNow \? "" : \(typeof fullTimeTitle === "function" \? fullTimeTitle\(g\.lastActivity\) : ""\);/, "chat list timestamps compute a full-date tooltip defensively");
assert.ok(app.includes('class="chat-row-time"${timeTitle ?'), "chat list timestamps carry a title tooltip");
assert.match(app, /const msgTimeTitle = typeof fullTimeTitle === "function" \? fullTimeTitle\(m\.ts\) : "";/, "message timestamps carry a full-date tooltip");
assert.match(app, /toast\.innerHTML = `<span class="toast-mark">\$\{iconSvg\(tone === "error" \? "alert" : tone === "success" \? "check" : "info"\)\}<\/span>/, "toast marks use SVG icons");
assert.match(app, /hint\.className = "lightbox-hint";/, "lightbox adds the desktop keyboard hint");
assert.match(app, /\/\/ ---------- v166: fresh timestamps \+ polish ----------[\s\S]*?setInterval\(\(\) => \{[\s\S]*?renderChatList\(\);[\s\S]*?\}, 60000\)/, "chat list timestamps refresh every minute");
assert.ok(html.includes('<symbol id="bi-check"') && html.includes('<symbol id="bi-info"'), "sprite has check + info toast icons");
assert.match(css, /\.toast-mark svg \{ width: 13px; height: 13px; stroke-width: 2\.2; \}/, "toast icon mark is sized");
assert.match(css, /\.lightbox-hint \{ display: block; position: fixed; left: 50%; bottom: 54px;/, "lightbox hint is styled for desktop");

// v167 static gates: paste + drag-drop files, unread tab title, aria-current row
assert.match(app, /function sendDroppedFiles\(fileList, caption\) \{/, "dropped/pasted file router exists");
assert.match(app, /draftInput\.addEventListener\("paste", \(e\) => \{/, "composer accepts pasted image/file clipboard items");
assert.match(app, /chatView\.addEventListener\("dragenter"[\s\S]*?chatView\.classList\.add\("file-drag-over"\);/, "dragging files over a chat shows the drop cue");
assert.match(app, /chatView\.addEventListener\("drop"[\s\S]*?sendDroppedFiles\(files, String\(draftInput\.value \|\| ""\)\.trim\(\)\);/, "dropping files sends them to the open chat");
assert.match(css, /\.chat-view\.file-drag-over::after \{ content: "Drop to send";/, "drop cue overlay is styled");
assert.match(app, /const docTitle = total > 0 \? "\(" \+ total \+ "\) BetaChat" : "BetaChat";/, "unread count is shown in the tab title");
assert.match(app, /if \(active\) row\.setAttribute\("aria-current", "true"\);/, "active chat row gets aria-current");
assert.match(app, /else if \(row\.hasAttribute\("aria-current"\)\) row\.removeAttribute\("aria-current"\);/, "aria-current clears when a chat is no longer active");

// v167b UI polish: SVG row arrows + native color-scheme
assert.ok(html.includes('<symbol id="bi-chevron"') && html.includes('<symbol id="bi-external"'), "sprite has chevron + external icons");
assert.ok(!/chat-settings-row-arrow"[^>]*>[›↗⌄]/.test(html), "row arrows are SVG, not text glyphs");
assert.match(css, /\.chat-settings-row-arrow svg \{ width: 18px; height: 18px; \}/, "row arrow icons are sized");
assert.match(css, /\.settings-more-toggle \.chat-settings-row-arrow,\s*\n\.chat-settings-more-toggle \.chat-settings-row-arrow \{ transform: rotate\(90deg\); \}/, "toggle chevrons point down when collapsed");
assert.match(css, /html\[data-theme="dark"\] \{ color-scheme: dark; scrollbar-color: #2b3a3e #10181b; \}/, "dark theme declares native color-scheme");
assert.match(css, /html\[data-theme="light"\] \{ color-scheme: light; scrollbar-color: #c7d5d1 #f3f6f5; \}/, "light theme declares native color-scheme");

// ---------- fake DOM helpers ----------
function makeClassList(initial) {
  const set = new Set(initial || []);
  return {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    contains: (c) => set.has(c),
    toggle: (c, f) => { if (f === undefined ? !set.has(c) : f) set.add(c); else set.delete(c); return set.has(c); },
  };
}
function makeEl(tag) {
  const el = {
    tagName: String(tag || "DIV").toUpperCase(),
    className: "",
    innerHTML: "",
    textContent: "",
    title: "",
    value: "",
    dataset: {},
    children: [],
    __listeners: {},
    __attrs: {},
    classList: makeClassList(),
    addEventListener(ev, fn) { (this.__listeners[ev] = this.__listeners[ev] || []).push(fn); },
    click() { (this.__listeners.click || []).forEach((fn) => fn()); },
    setAttribute(n, v) { this.__attrs[n] = String(v); },
    getAttribute(n) { return this.__attrs[n] == null ? null : this.__attrs[n]; },
    focus() { this.__focused = true; },
    select() { this.__selected = true; },
    blur() { this.__blurred = true; },
    remove() {
      if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.parent = null; }
    },
    appendChild(c) { c.parent = this; this.children.push(c); return c; },
    get firstElementChild() { return this.children[0] || null; },
    querySelector(sel) {
      if (sel === "span:last-child") {
        if (!this.__lastSpan) this.__lastSpan = makeEl("SPAN");
        return this.__lastSpan;
      }
      if (sel === ".toast-text") {
        if (!this.__textSpan) this.__textSpan = makeEl("SPAN");
        return this.__textSpan;
      }
      if (sel === ".chat-settings-row-label") {
        if (!this.__label) this.__label = makeEl("SPAN");
        return this.__label;
      }
      return null;
    },
    querySelectorAll() { return []; },
  };
  return el;
}

// ---------- 1. showToast: dedupe, cap at 3, tap to dismiss ----------
const toastStart = app.indexOf("function showToast(message, tone, action) {");
const toastEnd = app.indexOf("// Existing feedback calls now receive", toastStart);
assert.ok(toastStart >= 0 && toastEnd > toastStart, "showToast source exists");
const toastSource = app.slice(toastStart, toastEnd);
const toastStack = makeEl("DIV");
const timers = new Map();
let timerSeq = 0;
const toastCtx = {
  toastStack,
  document: { createElement: (tag) => makeEl(tag) },
  requestAnimationFrame: (fn) => { fn(); return 1; },
  setTimeout: (fn, ms) => { const id = ++timerSeq; timers.set(id, fn); return id; },
  clearTimeout: (id) => { timers.delete(id); },
  iconSvg: (name) => '<svg data-icon="' + name + '"></svg>',
  console,
};
vm.createContext(toastCtx);
vm.runInContext(toastSource + "\nthis.__toast = showToast;", toastCtx);
const showToast = toastCtx.__toast;

showToast("Saved", "success");
assert.equal(toastStack.children.length, 1, "first toast added");
assert.equal(toastStack.children[0].dataset.msg, "Saved", "toast remembers its message");
assert.equal(toastStack.children[0].classList.contains("shown"), true, "toast is shown");
showToast("Saved", "success");
assert.equal(toastStack.children.length, 1, "duplicate toast is deduped, not stacked");
showToast("One"); showToast("Two"); showToast("Three"); showToast("Four");
assert.equal(toastStack.children.length, 3, "toast stack is capped at 3");
assert.ok(!toastStack.children.some((t) => t.dataset.msg === "One"), "oldest toast is dropped when capped");
const tapped = toastStack.children[0];
tapped.click();
assert.equal(tapped.classList.contains("shown"), false, "tap hides the toast");
Array.from(timers.values()).forEach((fn) => fn());
assert.equal(toastStack.children.includes(tapped), false, "tap removes the toast after its fade");

// ---------- 2. chat info declutter toggle + keyboard shortcuts ----------
const docListeners = {};
const chatSettingsBackdrop = makeEl();
chatSettingsBackdrop.classList.add("hidden");
const chatSettingsMoreToggle = makeEl();
const screenApp = makeEl();
const chatListSearch = makeEl();
const chatListSearchClear = makeEl();
let searchClears = 0;
chatListSearchClear.addEventListener("click", () => { searchClears++; chatListSearch.value = ""; });
const doc = {
  addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); },
  querySelector: () => null,
  activeElement: null,
};
const ctx = {
  document: doc,
  screenApp,
  chatListSearch,
  chatListSearchClear,
  chatSettingsBackdrop,
  chatSettingsMoreToggle,
  el: () => makeEl(),
  setInterval: () => 0,
  console,
};
vm.createContext(ctx);
vm.runInContext(v165Source + "\nthis.__api = { setChatExtraOpen, isTypingTarget };", ctx);
const api = ctx.__api;

api.setChatExtraOpen(true);
assert.equal(chatSettingsBackdrop.classList.contains("extra-open"), true, "toggle opens the chat info extra rows");
assert.equal(chatSettingsMoreToggle.getAttribute("aria-expanded"), "true", "toggle reports expanded");
assert.equal(chatSettingsMoreToggle.classList.contains("is-open"), true, "chevron rotates open");
assert.equal(chatSettingsMoreToggle.querySelector(".chat-settings-row-label").textContent, "Show fewer options", "label switches when open");
chatSettingsMoreToggle.click();
assert.equal(chatSettingsBackdrop.classList.contains("extra-open"), false, "clicking the toggle collapses the extra rows");
assert.equal(chatSettingsMoreToggle.getAttribute("aria-expanded"), "false", "toggle reports collapsed");
assert.equal(chatSettingsMoreToggle.querySelector(".chat-settings-row-label").textContent, "More options", "label returns to More options");

const keydown = (ev) => { (docListeners.keydown || []).forEach((fn) => fn(ev)); };
const evBase = () => ({ ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, preventDefault() {} });

// "/" focuses the chat search when not typing
let prevented = 0;
const slash = Object.assign(evBase(), { key: "/", target: {}, preventDefault() { prevented++; } });
keydown(slash);
assert.equal(chatListSearch.__focused, true, "/ focuses the chat search");
assert.equal(chatListSearch.__selected, true, "/ selects existing search text");
assert.equal(prevented, 1, "/ default is prevented");

// "/" does nothing while typing in an input
chatListSearch.__focused = false;
keydown(Object.assign(evBase(), { key: "/", target: { tagName: "INPUT" } }));
assert.equal(chatListSearch.__focused, false, "/ ignores typing targets");

// "/" does nothing while a modal is open
doc.querySelector = (sel) => (sel === ".modal-backdrop:not(.hidden)" ? {} : null);
keydown(Object.assign(evBase(), { key: "/", target: {} }));
assert.equal(chatListSearch.__focused, false, "/ is ignored while a modal is open");
doc.querySelector = () => null;

// Escape clears a focused non-empty search
doc.activeElement = chatListSearch;
chatListSearch.value = "hello";
keydown(Object.assign(evBase(), { key: "Escape", target: {} }));
assert.equal(searchClears, 1, "Escape clears the focused search");
assert.equal(chatListSearch.value, "", "search input is emptied");

// Escape blurs an empty focused search
doc.activeElement = chatListSearch;
chatListSearch.value = "";
keydown(Object.assign(evBase(), { key: "Escape", target: {} }));
assert.equal(chatListSearch.__blurred, true, "Escape on an empty search blurs it");

// Escape collapses an open chat-info extra list
chatSettingsBackdrop.classList.remove("hidden");
api.setChatExtraOpen(true);
keydown(Object.assign(evBase(), { key: "Escape", target: {} }));
assert.equal(chatSettingsBackdrop.classList.contains("extra-open"), false, "Escape collapses chat info extras");

// ---------- 3. v167 sendDroppedFiles routing ----------
const v167Start = app.indexOf("// ---------- v167:");
const v167End = app.indexOf("// ---------- polls (groups only) ----------", v167Start);
assert.ok(v167Start >= 0 && v167End > v167Start, "v167 block exists");
const calls = [];
const ctx167 = {
  activeChatCode: "chat1",
  sendImageFile: (f, c) => calls.push(["image", f.name, c]),
  sendVideoFile: (f, c) => calls.push(["video", f.name, c]),
  sendGenericFile: (f, c) => calls.push(["file", f.name, c]),
  el: () => makeEl(),
  safeStorageGet: () => null,
  setTimeout: () => 0,
  closeOnboardingModal: () => {},
  console,
};
vm.createContext(ctx167);
vm.runInContext(app.slice(v167Start, v167End) + "\nthis.__api = { sendDroppedFiles };", ctx167);
const dropped = [
  { name: "a.png", type: "image/png" },
  { name: "b.pdf", type: "application/pdf" },
  { name: "c.mp4", type: "video/mp4" },
];
ctx167.__api.sendDroppedFiles(dropped, "hi");
assert.equal(JSON.stringify(calls), JSON.stringify([["image", "a.png", "hi"], ["file", "b.pdf", ""], ["video", "c.mp4", ""]]), "dropped files route by type, caption only on the first");
calls.length = 0;
ctx167.activeChatCode = "";
ctx167.__api.sendDroppedFiles(dropped, "hi");
assert.equal(calls.length, 0, "dropping files with no open chat does nothing");
// v169 gates: locked chat + broadcast read-only block dropped files
ctx167.activeChatCode = "chat1";
ctx167.isChatLockGateActive = () => true;
ctx167.showToast = () => {};
ctx167.__api.sendDroppedFiles(dropped, "hi");
assert.equal(calls.length, 0, "dropped files are blocked while the chat is locked");
ctx167.isChatLockGateActive = () => false;
ctx167.currentGroupsCache = { chat1: { name: "News", broadcast: true } };
ctx167.isBroadcastGroup = () => true;
ctx167.canPostInCurrentGroup = () => false;
ctx167.__api.sendDroppedFiles(dropped, "hi");
assert.equal(calls.length, 0, "dropped files are blocked in a read-only announcement channel");
ctx167.canPostInCurrentGroup = () => true;
ctx167.__api.sendDroppedFiles(dropped, "hi");
assert.equal(calls.length, 3, "dropped files go through again when allowed");

console.log("PASS: v165 UX polish — chat info More options declutter, onboarding gestures step, toast dedupe/cap/tap-dismiss, / search shortcut + Escape clear");
