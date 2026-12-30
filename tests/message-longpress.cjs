"use strict";

// v159: WhatsApp-style tap-and-hold message menu. Holding a message bubble opens
// BOTH the reaction emoji bar and the message action row next to that message;
// moving the finger or lifting early cancels; the synthetic click after release
// must not close the menu it just opened; right-click opens the same menu.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const style = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

function between(source, startText, endText, label) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, "source block exists: " + (label || startText));
  return source.slice(start, end);
}

const actionsSource = between(app, "function closeMessageActions(row, restoreFocus) {", "function patchMessageRow(row, spec) {", "message actions helpers");
const reactionsSource = between(app, "// ---------- reactions ----------", "function toggleReaction(msgId, emoji) {", "reaction picker");
const longPressSource = between(app, "// ---------- v159: WhatsApp-style tap-and-hold message menu ----------", "// A right swipe on message content", "long-press menu");
const outsideSource = between(app, "// Outside click and Escape close the single open action disclosure.", "// ---------- v159: WhatsApp-style tap-and-hold message menu ----------", "outside click handler");

// Static gates
assert.match(app, /const LONG_PRESS_MS = 450;/, "long-press duration constant exists");
assert.match(app, /function openMessageLongPressMenu\(row\) \{[\s\S]*?setMessageActionsOpen\(row, true\);[\s\S]*?openReactionPicker\(reactBtn, msgId\);/, "long-press opens both the action row and the reaction picker");
assert.match(app, /messagesEl\.addEventListener\("contextmenu", \(e\) => \{[\s\S]*?e\.preventDefault\(\);[\s\S]*?openMessageLongPressMenu\(row\);/, "right-click opens the same menu");
assert.match(app, /if \(typeof longPressSuppressClickUntil === "number" && Date\.now\(\) < longPressSuppressClickUntil &&/, "synthetic click after long-press is suppressed");
assert.match(app, /if \(Date\.now\(\) < longPressSuppressClickUntil\) return; \/\/ v\d+: synthetic click after a long-press must not close the menu it just opened/, "outside-click handlers ignore the post-long-press synthetic click");
assert.match(style, /@media \(pointer: coarse\) \{\s*\n\s*\.msg-bubble \{ -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; \}/, "touch long-press callout/selection is suppressed");

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 420, height: 780 }, hasTouch: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setContent(`<!doctype html><html><head><style>
      .msg-row { position: absolute; left: 40px; top: 300px; width: 320px; }
      .msg-bubble { width: 220px; height: 48px; }
      .msg-actions { position: absolute; display: flex; gap: 2px; }
      .msg-actions[hidden] { display: none !important; }
      .msg-actions.force-show { opacity: 1; pointer-events: auto; }
      .reaction-picker { position: fixed; display: flex; gap: 4px; padding: 7px 9px; }
      .reaction-picker button { width: 34px; height: 34px; }
    </style></head><body>
      <div id="messages">
        <div class="msg-row mine" data-msg-id="m1">
          <div class="msg-actions" hidden inert style="display:none">
            <button class="msg-action-btn msg-react-btn">react</button>
            <button class="msg-action-btn msg-reply-btn">reply</button>
            <button class="msg-action-btn msg-forward-btn">forward</button>
            <button class="msg-action-btn msg-delete-btn">delete</button>
          </div>
          <div class="msg-row-inner">
            <div class="msg-bubble"><span class="msg-text">Hello long press</span></div>
            <button class="msg-actions-toggle" aria-expanded="false">...</button>
          </div>
        </div>
        <div class="msg-row theirs" data-msg-id="m2" style="top:460px">
          <div class="msg-actions" hidden inert style="display:none">
            <button class="msg-action-btn msg-react-btn">react</button>
            <button class="msg-action-btn msg-reply-btn">reply</button>
          </div>
          <div class="msg-row-inner">
            <div class="msg-bubble"><span class="msg-text">Second message</span></div>
            <button class="msg-actions-toggle" aria-expanded="false">...</button>
          </div>
        </div>
      </div>
    </body></html>`);
    await page.addScriptTag({ content: `
      window.messagesEl = document.getElementById("messages");
      window.activeChatCode = "chat1";
      window.clearReplySwipe = () => {};
      window.toggleReaction = () => {};
      ${actionsSource}
      ${reactionsSource}
      ${outsideSource}
      ${longPressSource}
      window.__test = { openMessageLongPressMenu, cancelMessageLongPress };
    ` });

    const menuState = () => page.evaluate(() => {
      const row = document.querySelector('.msg-row[data-msg-id="m1"]');
      const actions = row.querySelector(".msg-actions");
      const picker = document.querySelector(".reaction-picker");
      const pr = picker ? picker.getBoundingClientRect() : null;
      const ar = actions.getBoundingClientRect();
      return {
        actionsOpen: !actions.hidden && actions.classList.contains("force-show") && getComputedStyle(actions).display !== "none",
        actionsRect: { left: ar.left, top: ar.top, width: ar.width, height: ar.height },
        picker: picker ? { left: pr.left, top: pr.top, width: pr.width, height: pr.height, emojis: picker.querySelectorAll("button[data-emoji]").length } : null,
      };
    });

    // 1. short tap does not open the menu
    await page.evaluate(() => {
      const bubble = document.querySelector('.msg-row[data-msg-id="m1"] .msg-bubble');
      const r = bubble.getBoundingClientRect();
      bubble.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 11, pointerType: "touch", isPrimary: true, clientX: r.left + 20, clientY: r.top + 20 }));
    });
    await page.waitForTimeout(120);
    await page.evaluate(() => {
      const bubble = document.querySelector('.msg-row[data-msg-id="m1"] .msg-bubble');
      bubble.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 11, pointerType: "touch", isPrimary: true }));
    });
    await page.waitForTimeout(450);
    let st = await menuState();
    assert.equal(st.picker, null, "a short tap does not open the reaction bar");
    assert.equal(st.actionsOpen, false, "a short tap does not open the action row");

    // 2. moving the finger cancels the hold (scroll/swipe stays usable)
    await page.evaluate(() => {
      const bubble = document.querySelector('.msg-row[data-msg-id="m1"] .msg-bubble');
      const r = bubble.getBoundingClientRect();
      bubble.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 12, pointerType: "touch", isPrimary: true, clientX: r.left + 20, clientY: r.top + 20 }));
    });
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      const bubble = document.querySelector('.msg-row[data-msg-id="m1"] .msg-bubble');
      bubble.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 12, pointerType: "touch", isPrimary: true, clientX: 100, clientY: 360 }));
    });
    await page.waitForTimeout(450);
    st = await menuState();
    assert.equal(st.picker, null, "moving the finger cancels the long-press");

    // 3. holding a bubble opens BOTH emoji bar and action row next to the message
    await page.evaluate(() => {
      const bubble = document.querySelector('.msg-row[data-msg-id="m1"] .msg-bubble');
      const r = bubble.getBoundingClientRect();
      window.__lastPointer = { id: 13, x: r.left + 30, y: r.top + 24 };
      bubble.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 13, pointerType: "touch", isPrimary: true, clientX: window.__lastPointer.x, clientY: window.__lastPointer.y }));
    });
    await page.waitForTimeout(520);
    st = await menuState();
    assert.equal(st.actionsOpen, true, "long-press opens the message action row");
    assert.ok(st.picker, "long-press opens the reaction emoji bar");
    assert.equal(st.picker.emojis, 6, "reaction bar has the six emojis");
    assert.ok(st.picker.left >= 8 && st.picker.top > 100, "reaction bar is next to the message (vertical position follows the anchor), not stranded in the top-left corner");
    assert.ok(st.actionsRect.width > 0 && st.actionsRect.height > 0, "action row has a real layout box");

    // 4. lifting the finger + the synthetic click must NOT close the menu it just opened
    await page.evaluate(() => {
      const bubble = document.querySelector('.msg-row[data-msg-id="m1"] .msg-bubble');
      bubble.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 13, pointerType: "touch", isPrimary: true, clientX: window.__lastPointer.x, clientY: window.__lastPointer.y }));
      bubble.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: window.__lastPointer.x, clientY: window.__lastPointer.y }));
    });
    st = await menuState();
    assert.equal(st.actionsOpen, true, "action row stays open after lifting the finger");
    assert.ok(st.picker, "reaction bar stays open after the synthetic click");

    // 5. tapping outside closes both
    await page.waitForTimeout(350);
    await page.evaluate(() => { document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
    st = await menuState();
    assert.equal(st.actionsOpen, false, "outside tap closes the action row");
    assert.equal(st.picker, null, "outside tap closes the reaction bar");

    // 6. right-click opens the same menu (desktop)
    await page.evaluate(() => {
      const bubble = document.querySelector('.msg-row[data-msg-id="m2"] .msg-bubble');
      bubble.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
    });
    const m2 = await page.evaluate(() => {
      const row = document.querySelector('.msg-row[data-msg-id="m2"]');
      const actions = row.querySelector(".msg-actions");
      return { actionsOpen: !actions.hidden && actions.classList.contains("force-show"), picker: !!document.querySelector(".reaction-picker") };
    });
    assert.equal(m2.actionsOpen, true, "right-click opens that message's action row");
    assert.equal(m2.picker, true, "right-click opens the reaction bar");
    const m1Closed = await menuState();
    assert.equal(m1Closed.actionsOpen, false, "opening the menu on another message closes the previous one");

    assert.deepEqual(errors, [], "no uncaught page errors in the long-press fixture");
    console.log("PASS: long-press opens emoji bar + action row next to the message, ignores move/short-tap/synthetic-click, and right-click opens the same menu");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
