"use strict";
// Regression: the new ❤️ double-tap shortcut and the reaction animations.
//   - bubbleTapOpensHeart: one tap arms, a second tap on the SAME bubble within
//     the window returns the heart shortcut; anything else changes nothing.
//   - showHeartBurst: a transient heart at the pointer, skipped under reduced motion.
//   - patchMessageRow: only the pills whose count actually changed get the bump.
//   - toggleReaction: a failed write is reported instead of an unhandled rejection.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const style = fs.readFileSync(path.join(root, "css/style.css"), "utf8");

function extract(startText, endText) {
  const start = app.indexOf(startText);
  const end = app.indexOf(endText, start);
  assert(start >= 0 && end > start, "production block found: " + startText);
  return app.slice(start, end);
}

// --- 1. the double-tap decision is a pure state machine ---
const heartSource = extract("const HEART_TAP_WINDOW_MS = 350;", "\nlet forwardMessageDraft = null;");
const heartContext = { reducedMotion: () => false, setTimeout: () => 0, document: { createElement: () => ({ setAttribute() {}, style: {} }), body: { appendChild() {} } } };
vm.createContext(heartContext);
vm.runInContext(heartSource, heartContext);
const tap = heartContext.bubbleTapOpensHeart;

assert.equal(tap("m1", 1000), false, "the first tap only arms the shortcut");
assert.equal(tap("m1", 1200), true, "a second tap on the same bubble within the window is the ❤️ shortcut");
assert.equal(tap("m1", 1350), false, "after it fires the next tap re-arms instead of firing again");
assert.equal(tap("m2", 2000), false, "a different bubble starts its own first tap");
assert.equal(tap("m2", 2350), true, "and a tap exactly at the boundary still counts (350ms apart)");
assert.equal(tap("m3", 1000), false, "an expired gap resets to a fresh first tap");
assert.equal(tap("m3", 1400), false, "400ms later is not a double tap");
assert.equal(tap("m3", 1500), true, "and the following quick tap is");

// --- 2. the heart burst is a transient, accessible overlay ---
const burstNode = { className: "", textContent: "", style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() { this.removed = true; } };
const bursts = [];
const burstContext = {
  reducedMotion: () => false,
  setTimeout: (fn, ms) => { bursts.push({ fn, ms }); return bursts.length; },
  document: {
    createElement: () => burstNode,
    body: { appendChild(node) { bursts.push(node); return node; } },
  },
};
vm.createContext(burstContext);
vm.runInContext(heartSource, burstContext);
burstContext.showHeartBurst(120, 300);
assert.equal(burstNode.className, "heart-burst", "the burst element is tagged");
assert.equal(burstNode.textContent, "❤️", "the burst is a heart");
assert.equal(burstNode.style.left, "120px", "the burst follows the pointer X");
assert.equal(burstNode.style.top, "300px", "the burst follows the pointer Y");
assert.equal(burstNode.attrs["aria-hidden"], "true", "the burst is hidden from screen readers");
assert.equal(bursts[bursts.length - 1].ms, 900, "the burst is removed after its animation");
const reducedBurstNode = { className: "", style: {}, setAttribute() {} };
const reducedContext = {
  reducedMotion: () => true,
  setTimeout: () => 0,
  document: { createElement: () => reducedBurstNode, body: { appendChild() {} } },
};
vm.createContext(reducedContext);
vm.runInContext(heartSource, reducedContext);
reducedContext.showHeartBurst(10, 20);
assert.equal(reducedBurstNode.className, "", "reduced motion gets no burst at all");

// --- 3. the click handler wires the shortcut to the real reaction ---
assert.match(app, /if \(bubbleTapOpensHeart\(msgId, Date\.now\(\)\)\) \{\s*\n\s*const quickEmoji = [^\n]+;\s*\n\s*toggleReaction\(msgId, quickEmoji\);\s*\n\s*showHeartBurst\(e\.clientX, e\.clientY, quickEmoji\);\s*\n\s*\}/,
  "a double tap writes the quick reaction (default heart) and bursts it at the pointer");
assert.match(app, /const bubble = e\.target\.closest\("\.msg-bubble"\);\s*\n\s*if \(!bubble \|\| bubble\.classList\.contains\("deleted"\)\) return;/,
  "deleted messages take no double-tap reaction");
assert.match(app, /button,a,input,textarea,select,\[contenteditable="true"\],\.msg-image,\.msg-file,\.msg-audio,\.msg-video,\.poll-option,\.mention-token,\.msg-quote,\.msg-actions/,
  "interactive message content keeps its own click behaviour");

// --- 4. only the pills that actually changed bump ---
assert.match(app, /const before = \{\};\s*\n\s*if \(prev\.reactionPills\) reactionsRow\.querySelectorAll\("\.reaction-pill"\)\.forEach\(\(p\) => \{ before\[p\.dataset\.emoji\] = p\.textContent; \}\);/,
  "previous pill counts are remembered before the rebuild");
assert.match(app, /if \(before\[p\.dataset\.emoji\] !== p\.textContent\) p\.classList\.add\("reaction-bump"\);/,
  "a pill is bumped only when its text changed");

// --- 5. a failed reaction write is reported, not swallowed ---
assert.match(app, /ref\.once\("value"\)\.then\(\(snap\) => \{[\s\S]*?ref\.set\(true\);[\s\S]*?\}\)\.catch\(\(\) => showToast\("Couldn't update the reaction/,
  "a refused or offline reaction surfaces a message");

// --- 6. both animations exist in the stylesheet ---
assert.match(style, /\.reaction-pill\.reaction-bump \{ animation: reaction-bump/, "the bump class is animated");
assert.match(style, /@keyframes reaction-bump \{/, "the bump keyframes are defined");
assert.match(style, /\.heart-burst \{[\s\S]*?animation: heart-burst/, "the heart burst is positioned and animated");
assert.match(style, /@keyframes heart-burst \{/, "the burst keyframes are defined");

console.log("PASS: the double-tap heart shortcut triggers only for a quick second tap on the same bubble");
console.log("PASS: the burst heart is transient, accessible, and skipped under reduced motion");
console.log("PASS: a failed reaction write is reported instead of failing silently");
console.log("PASS: only changed reaction pills bump, with matching keyframes in the stylesheet");
