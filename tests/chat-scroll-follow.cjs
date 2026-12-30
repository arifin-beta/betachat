"use strict";
// v156 regression: loading an older page must hand the live message channel back
// to the normal listener. The older-page callback carries a one-shot `keepScroll`
// snapshot; leaving it subscribed made every later incoming message re-run
// `scrollTop = scrollHeight - keepScroll` with that stale offset, which jumped
// the reader up in the thread whenever the other side sent a text.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");

const start = app.indexOf("let loadingOlder = false;");
const end = app.indexOf("// The filter above only re-runs", start);
assert(start >= 0 && end > start, "loadOlderMessages block exists");

// Static guard: the callback must unsubscribe itself and re-enter the normal
// listener right after restoring the reading position.
const block = app.slice(start, end);
assert.match(block, /messagesEl\.scrollTop = messagesEl\.scrollHeight - keepScroll;\s*\n\s*\/\/ v157:[\s\S]*?ref\.off\("value", cb\);\s*\n\s*messagesListener = null;\s*\n\s*listenToMessages\(code\);/,
  "older-page callback hands the live channel back to listenToMessages");
assert.equal((block.match(/messagesEl\.scrollTop = messagesEl\.scrollHeight - keepScroll/g) || []).length, 1,
  "the restore line appears once — only for the older-page batch");

// Behavioural check with a tiny fake db + DOM.
const calls = { oldOff: 0, render: 0, listen: 0, listenCode: "", off: 0 };
let olderCb = null;
const db = {
  ref() {
    return {
      orderByKey() {
        return {
          limitToLast() {
            const rec = {
              cb: null,
              offed: false,
              on(evt, cb) { rec.cb = cb; olderCb = (snap) => { if (!rec.offed) cb(snap); }; return cb; },
              off(evt, cb) { if (cb === rec.cb) { rec.offed = true; calls.off++; } },
            };
            return rec;
          },
        };
      },
    };
  },
};
const messagesEl = { scrollTop: 0, scrollHeight: 1000, querySelector() { return null; } };
const ctx = {
  activeChatCode: "chat1",
  loadingOlder: false,
  messagesEl,
  messagePageLimit: 60,
  MESSAGE_PAGE: 60,
  messagesMayHaveOlder: false,
  messagesListener: () => { calls.oldOff++; },
  suppressBottomScroll: false,
  lastRenderedMsgs: [],
  db,
  Date,
  expireMessage() {},
  messageTimestampMs: (m) => m.ts || 0,
  messageIdsArriving: () => new Set(),
  messageSenderKey: (m) => m.sender,
  myKey: () => "me",
  recordDelivery: () => Promise.resolve(),
  renderMessages: () => { calls.render++; messagesEl.scrollHeight = 2000; },
  markReadAfterDeliveries() {},
  scheduleDisappearingSweep() {},
  refreshChatListPreview() {},
  listenToMessages: (code) => { calls.listen++; calls.listenCode = code; ctx.messagesListener = () => {}; },
};
vm.createContext(ctx);
vm.runInContext(block, ctx);

ctx.loadOlderMessages();
assert.equal(calls.oldOff, 1, "the previous listener is closed before the older page is requested");
assert.equal(typeof olderCb, "function", "the older-page query registered a value listener");

const val = {};
for (let i = 0; i < 120; i++) val["m" + i] = { sender: "them", ts: 1000 + i };
olderCb({ val: () => val });

assert.equal(calls.render, 1, "the older page was rendered");
assert.equal(messagesEl.scrollTop, 1000, "reading position restored (2000 - keepScroll 1000)");
assert.equal(calls.off, 1, "the one-shot older-page callback unsubscribed itself");
assert.equal(calls.listen, 1, "the normal live listener was re-attached");
assert.equal(calls.listenCode, "chat1", "listenToMessages re-attached for the same chat");

// A second event must not reach the old callback's restore logic again.
olderCb({ val: () => val });
assert.equal(calls.render, 1, "only the normal listener can repaint after the handoff");

console.log("PASS: older-page load restores scroll once and hands the live message channel back to listenToMessages");
