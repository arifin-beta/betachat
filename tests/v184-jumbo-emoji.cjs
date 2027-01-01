"use strict";

// v184: WhatsApp-style jumbo single emoji — detection + render wiring + CSS.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "theme.css"), "utf8");

// ---------- static gates ----------
assert.match(app, /function isSingleEmojiText\(text\) \{/, "single-emoji detector exists");
assert.match(app, /const jumboEmoji = !m\.deleted && !m\.poll && !m\.image && !m\.audio && !m\.video && !m\.file && isSingleEmojiText\(m\.text\);/, "jumbo class is gated to plain text messages");
assert.match(app, /\(jumboEmoji \? " has-jumbo-emoji" : ""\)/, "bubble gets the jumbo class");
assert.match(css, /\.msg-bubble\.has-jumbo-emoji \{/, "jumbo bubble style exists");
assert.match(css, /\.msg-bubble\.has-jumbo-emoji \.msg-text \{[\s\S]*?font-size: clamp\(44px, 10vw, 60px\);/, "jumbo emoji font-size is large and responsive");
assert.match(css, /@keyframes jumbo-emoji-pop/, "arrival pop animation exists");
assert.match(css, /\.msg-row\.message-enter \.msg-bubble\.has-jumbo-emoji \.msg-text \{[\s\S]*?animation: jumbo-emoji-pop/, "animation only plays for arriving messages");
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.msg-row\.message-enter \.msg-bubble\.has-jumbo-emoji \.msg-text \{ animation: none; \}/, "animation respects reduced motion");

// ---------- VM: real detector ----------
const start = app.indexOf("function isSingleEmojiText(text) {");
const end = app.indexOf("function messageTextHtml(text, g) {", start);
assert.ok(start >= 0 && end > start, "detector source found");
const ctx = { Intl, console };
vm.createContext(ctx);
vm.runInContext(app.slice(start, end) + "\nthis.__isSingleEmojiText = isSingleEmojiText;", ctx);
const isSingle = ctx.__isSingleEmojiText;

const yes = [
  "\u{1F600}",                 // 😀
  "\u2764\uFE0F",              // ❤️
  "\u{1F44D}\u{1F3FD}",        // 👍🏽
  "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}", // 👨‍👩‍👧‍👦
  "\u{1F1E7}\u{1F1E9}",        // 🇧🇩
  "1\uFE0F\u20E3",             // 1️⃣
  "  \u{1F602}  ",             // 😂 with surrounding spaces
  "\u{1F525}",                 // 🔥
];
for (const s of yes) assert.equal(isSingle(s), true, "single emoji: " + JSON.stringify(s));

const no = [
  "",
  "   ",
  "hello",
  "\u{1F600}\u{1F600}",       // two emoji
  "\u{1F600}!",
  "a\u{1F600}",
  "123",
  "ok \u{1F44D}",
  "\u{1F600}\n\u{1F601}",
];
for (const s of no) assert.equal(isSingle(s), false, "not a single emoji: " + JSON.stringify(s));

console.log("PASS: v184 jumbo single emoji detection + styling + animation");
