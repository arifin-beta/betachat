"use strict";

// v194:
// 1) Polls are group-only, but the composer kept offering the Poll control in
//    personal/bot chats (it only answered with an error toast). The button must
//    follow the active chat type, and pushMessage must refuse poll payloads for
//    direct/unknown chats as a second line of defence.
// 2) Love theme polish pass: scoped, token-driven rules appended to theme.css.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const theme = fs.readFileSync(path.join(root, "css/theme.css"), "utf8");
const style = fs.readFileSync(path.join(root, "css/style.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

// ---------- 1. Poll control visibility ----------
const fnMatch = app.match(/function syncPollButton\(g\) \{[\s\S]*?\n\}/);
assert.ok(fnMatch, "syncPollButton(g) helper exists");
const fnSrc = fnMatch[0];
assert.match(fnSrc, /pollBtn\.classList\.toggle\("hidden",\s*!\(g && !g\.isDirect\)\)/, "syncPollButton hides the control unless the chat is a non-direct group");

// Behavioural check: run the real function with a fake button.
function runSync(g, hasBtn = true) {
  const calls = [];
  const ctx = {
    pollBtn: hasBtn ? { classList: { toggle: (cls, force) => calls.push([cls, force]) } } : null,
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);
  ctx.syncPollButton(g);
  return calls;
}
assert.deepEqual(runSync({ isDirect: false }), [["hidden", false]], "group chat shows Poll");
assert.deepEqual(runSync({ isDirect: true }), [["hidden", true]], "personal chat hides Poll");
assert.deepEqual(runSync({ isDirect: true, isBotChat: true }), [["hidden", true]], "bot chat hides Poll");
assert.deepEqual(runSync(null), [["hidden", true]], "unknown chat hides Poll");
assert.deepEqual(runSync(undefined), [["hidden", true]], "undefined chat hides Poll");
assert.deepEqual(runSync(null, false), [], "missing poll button does not throw");

// Hidden class must win over the mobile attachment menu's flex rule.
assert.match(style, /\.hidden\s*\{\s*display:\s*none\s*!important/, "style.css .hidden is display:none !important");

// Wired on every path that decides what the composer shows.
assert.match(
  app,
  /function refreshChatHeader\(\) \{\s*const g = currentGroupsCache\[activeChatCode\];\s*syncPollButton\(g\);\s*if \(!g\) \{/,
  "refreshChatHeader syncs the Poll button before its early return"
);
assert.match(
  app,
  /const g = currentGroupsCache\[code\];[\s\S]{0,400}?syncPollButton\(g\);/,
  "listenToMessages syncs the Poll button for the opened chat"
);
assert.match(app, /pollBtn\.addEventListener\("click", openPollModal\)/, "Poll button click handler stays wired");


function sourceBetween(start, end) {
  const from = app.indexOf(start);
  const to = app.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return app.slice(from, to);
}

function button() {
  return { disabled: false, addEventListener(type, handler) { this[type] = handler; } };
}
const pollCreateBtn = button();
const modalClasses = new Set(["hidden"]);
const errorClasses = new Set(["hidden"]);
const classList = (classes) => ({ add: (cls) => classes.add(cls), remove: (cls) => classes.delete(cls) });
const modalContext = vm.createContext({
  pollBtn: button(),
  pollCreateBtn,
  pollCloseBtn: button(),
  pollAddOptionBtn: button(),
  pollModalBackdrop: { ...button(), classList: classList(modalClasses) },
  pollErrorEl: { classList: classList(errorClasses) },
  pollQuestionInput: { value: "Which date?", focus() {} },
  pollOptionsList: { querySelectorAll: () => [{ value: "Friday" }, { value: "Saturday" }] },
  pollMultiCheckbox: { checked: false },
  activeChatCode: "groupA",
  currentGroupsCache: { groupA: {}, groupB: {}, dm: { isDirect: true } },
  resetPollModal() {},
  addPollOptionRow() {},
  myKey: () => "owner",
  showToast: (message) => assert.match(message, /only available in groups/),
  pushMessage: (message, target) => {
    assert.equal(target, "groupA");
    assert.equal(message.poll.question, "Which date?");
    sends++;
    return Promise.resolve();
  },
});
let sends = 0;
vm.runInContext(sourceBetween("let pollDraftChatCode", "function voteOnPoll("), modalContext);
modalContext.pollBtn.click();
for (const code of ["groupB", "dm"]) {
  modalContext.activeChatCode = code;
  pollCreateBtn.click();
  assert.equal(sends, 0);
  assert.equal(modalClasses.has("hidden"), false);
  assert.equal(modalContext.pollQuestionInput.value, "Which date?");
  assert.match(modalContext.pollErrorEl.textContent, /original group/);
}
modalContext.activeChatCode = "groupA";
const groupA = modalContext.currentGroupsCache.groupA;
delete modalContext.currentGroupsCache.groupA;
pollCreateBtn.click();
assert.equal(sends, 0);
assert.match(modalContext.pollErrorEl.textContent, /loading/);
modalContext.currentGroupsCache.groupA = groupA;
pollCreateBtn.click();
assert.equal(sends, 1);
assert.equal(modalClasses.has("hidden"), true);
modalContext.activeChatCode = "dm";
modalContext.pollBtn.click();
assert.equal(modalClasses.has("hidden"), true);

const sent = [];
const queue = [
  { code: "groupA", msg: { poll: {} } },
  { code: "groupA", msg: { text: "after the poll" } },
  { code: "groupB", msg: { text: "unrelated" } },
];
const queueContext = vm.createContext({
  outgoingQueue: queue,
  outgoingMessage: false,
  navigator: { onLine: true },
  currentGroupsCache: { groupB: {} },
  isChatLockGateActive: () => false,
  pushMessage: (_extra, _code, item) => sent.push(item),
});
vm.runInContext(sourceBetween("function drainOutgoingQueue()", "function setSendStatus("), queueContext);
assert.equal(queueContext.drainOutgoingQueue(), true);
assert.deepEqual(sent.map((item) => item.msg.text), ["unrelated"]);
assert.equal(queueContext.drainOutgoingQueue(), false);
assert.equal(queue.length, 2);
queueContext.currentGroupsCache.groupA = {};
assert.equal(queueContext.drainOutgoingQueue(), true);
assert.ok(sent[1].msg.poll);
assert.equal(queueContext.drainOutgoingQueue(), true);
assert.equal(sent[2].msg.text, "after the poll");
assert.match(app, /isFirstSnapshot && outgoingQueue[.]some[^}]+drainOutgoingQueue[(][)];/);

const callbacks = [];
const parked = [];
const sendContext = vm.createContext({
  outgoingQueue: parked,
  activeChatCode: "dm",
  currentGroupsCache: { dm: { isDirect: true } },
  alertIfBlocked: () => false,
  alertIfSuspended: () => false,
  showToast: (message) => assert.match(message, /only available in groups/),
  updateConnectionUi() {},
  queueMicrotask: (callback) => callbacks.push(callback),
  drainOutgoingQueue: () => {},
});
const boundary = sourceBetween("function pushMessage(", "  let draftSnapshot = (queued");
vm.runInContext(boundary + 'throw Error("Poll reached message preparation"); }', sendContext);
sendContext.pushMessage({ poll: {} });
const invalid = { msg: { poll: {} } };
sendContext.pushMessage(undefined, "dm", invalid);
assert.equal(callbacks.length, 1);
assert.equal(callbacks[0], sendContext.drainOutgoingQueue);
sendContext.pushMessage(undefined, "loading", invalid);
assert.deepEqual(parked, [invalid]);

// Marker stays in markup so groups keep the control.
assert.match(html, /id="poll-btn"[^>]*aria-label="Create a poll"/, "index.html keeps the Poll button markup");
assert.match(html, /id="modal-poll-backdrop"/, "poll modal markup stays present");

// ---------- 2. Love polish CSS ----------
const marker = "v194: 💗 Love theme polish";
const markerIdx = theme.indexOf(marker);
assert.ok(markerIdx > 0, "v194 love polish block exists");
assert.ok(markerIdx > theme.indexOf("html[data-theme] .chat-row:hover"), "v194 block is appended after the neutral workspace rules");
assert.ok(markerIdx > theme.indexOf(".chat-list-retry-diag"), "v194 block comes after v191 rules");
const block = theme.slice(theme.indexOf("*/", markerIdx) + 2, theme.indexOf("/* Emoji tools", markerIdx));

// Strip comments, then make sure every selector in the new block is scoped to the Love skin.
const clean = block.replace(/\/\*[\s\S]*?\*\//g, "");
const selectors = [];
{
  let buf = "";
  let depth = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "{") {
      const sel = buf.trim().replace(/\s+/g, " ");
      if (depth === 0 || depth === 1) selectors.push({ sel, depth });
      buf = "";
      depth++;
    } else if (ch === "}") {
      buf = "";
      depth--;
    } else if (ch === ";" && depth === 0) {
      buf = "";
    } else {
      buf += ch;
    }
  }
}
const ruleSelectors = selectors.filter((s) => !s.sel.startsWith("@"));
assert.ok(ruleSelectors.length >= 20, "v194 block defines a meaningful set of rules (" + ruleSelectors.length + ")");
for (const { sel } of ruleSelectors) {
  assert.ok(sel.split(",").every((selector) => selector.includes('data-skin="love"')), "v194 selector is scoped to the Love skin: " + sel);
}

// Tokens are defined for both light and dark Love.
assert.match(block, /html\[data-theme="light"\]\[data-skin="love"\]\s*\{\s*--love-hairline:/, "light love tokens exist");
assert.match(block, /html\[data-theme="dark"\]\[data-skin="love"\]\s*\{\s*--love-hairline:/, "dark love tokens exist");
assert.match(block, /--love-gold-ink:/, "gold ink token exists for gold text on light paper");

// The specific gaps the polish closes.
for (const piece of [
  /\[data-skin="love"\] \.chat-row:hover/,
  /\[data-skin="love"\] \.chat-row\.active/,
  /\[data-skin="love"\] \.chat-row-unread-badge/,
  /\[data-skin="love"\] \.chat-row-quick-pin/,
  /\[data-skin="love"\] \.stories-bar/,
  /\[data-skin="love"\] \.chat-header/,
  /\[data-skin="love"\] \.msg-row\.mine \.msg-bubble:not\(\.deleted\)/,
  /\[data-skin="love"\] \.msg-row\.theirs \.msg-bubble:not\(\.deleted\)/,
  /\[data-skin="love"\] \.msg-bubble\.mine \.msg-quote/,
  /\[data-skin="love"\] \.reaction-pill/,
  /\[data-skin="love"\] \.msg-actions/,
  /\[data-skin="love"\] \.poll-option\.voted/,
  /\[data-skin="love"\] \.poll-option-bar/,
  /\[data-skin="love"\] \.system-msg-row/,
  /\[data-skin="love"\] \.empty-list-card/,
  /\[data-skin="love"\] \.composer-attachment-options/,
  /\[data-skin="love"\] \.jump-latest-btn/,
  /\[data-skin="love"\] \.modal-backdrop/,
  /\[data-skin="love"\] \.modal,/,
  /\[data-skin="love"\] \.app-toast/,
  /\[data-skin="love"\] \.profile-view-header/,
  /\[data-skin="love"\] \.toast-mark/,
  /\[data-skin="love"\] \.sk/,
  /@media \(max-width: 720px\)/,
  /@media \(prefers-reduced-motion: reduce\)/,
]) {
  assert.match(block, piece, "v194 love polish covers " + piece);
}

// No new unscoped keyframes / global element overrides leaked in.
assert.ok(!/@keyframes/.test(block), "v194 block adds no unscoped keyframes");
assert.ok(!/\n(?:html|body|:root|button|input|\*)\s*(?:\{|,)/.test(block), "no unscoped global selectors in v194 block");

// Tokens used in new rules must actually exist somewhere in theme.css or style.css.
const tokenUses = [...block.matchAll(/var\((--[a-z0-9-]+)/gi)].map((m) => m[1]);
for (const tok of new Set(tokenUses)) {
  if (tok.startsWith("--ui-")) continue;
  assert.ok(
    theme.includes(tok + ":") || style.includes(tok + ":"),
    "CSS variable " + tok + " used by v194 is defined"
  );
}

console.log("PASS: v194 Poll control is hidden in personal/bot chats, poll writes are refused for DMs, and Love polish is scoped + complete");
