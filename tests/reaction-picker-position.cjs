"use strict";

// v158 regression: the reaction picker opened in the top-left corner because the
// click handler hid the message action row (display:none -> anchor rect 0x0) BEFORE
// openReactionPicker measured the React button. The picker must appear next to the
// message, and a zero-size anchor must never strand it in the top-left corner.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");

const reactStart = app.indexOf("// ---------- reactions ----------");
const reactEnd = app.indexOf("function toggleReaction(", reactStart);
assert.ok(reactStart > 0 && reactEnd > reactStart, "reaction picker source block exists");
const pickerSource = app.slice(reactStart, reactEnd);

// Static ordering gate: the react button must not be closed before it is measured,
// and the action row closes only after the picker has its position.
assert.match(app, /if \(e\.target\.closest\("\.msg-actions"\) && !e\.target\.closest\("\.msg-actions-toggle"\) && !e\.target\.closest\("\.msg-react-btn"\)\) closeMessageActions\(row, false\);/, "action row stays visible while the React button is measured");
assert.match(app, /if \(e\.target\.closest\("\.msg-react-btn"\)\) \{\s*\n\s*openReactionPicker\(e\.target\.closest\("\.msg-react-btn"\), msgId\);\s*\n\s*closeMessageActions\(row, false\);/, "action row hides only after openReactionPicker runs");
assert.match(pickerSource, /if \(!rect\.width && !rect\.height\) \{/, "zero-size anchor fallback exists");
assert.match(pickerSource, /window\.innerWidth - picker\.offsetWidth\) \/ 2/, "fallback centres the picker horizontally instead of using the top-left corner");

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setContent(`<!doctype html><html><head><style>
      .reaction-picker { position: fixed; display: flex; gap: 4px; padding: 7px 9px; }
      .reaction-picker button { width: 34px; height: 34px; }
      .msg-actions[hidden] { display: none !important; }
    </style></head><body>
      <div class="msg-row mine" data-msg-id="m1" style="position:absolute;left:640px;top:420px">
        <div class="msg-actions" hidden inert style="display:none"><button class="msg-react-btn">react</button></div>
        <button class="msg-actions-toggle">...</button>
      </div>
    </body></html>`);
    await page.addScriptTag({ content: `
      ${pickerSource}
      window.__test = { openReactionPicker, closeReactionPicker };
    ` });

    const normal = await page.evaluate(() => {
      const row = document.querySelector(".msg-row");
      const actions = row.querySelector(".msg-actions");
      const btn = row.querySelector(".msg-react-btn");
      actions.hidden = false; actions.inert = false; actions.style.display = ""; actions.classList.add("force-show");
      const rect = btn.getBoundingClientRect();
      window.__test.openReactionPicker(btn, "m1");
      const picker = document.querySelector(".reaction-picker");
      const pr = picker.getBoundingClientRect();
      const result = { anchor: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, picker: { left: pr.left, top: pr.top, width: pr.width, height: pr.height }, count: picker.querySelectorAll("button[data-emoji]").length };
      window.__test.closeReactionPicker();
      return result;
    });
    assert.equal(normal.count, 6, "picker renders the six reaction emojis");
    assert.ok(normal.anchor.width > 0 && normal.anchor.height > 0, "fixture anchor has a real layout box");
    assert.ok(normal.picker.left > 100, "picker opens near the message, not at the left edge: left=" + normal.picker.left);
    assert.ok(normal.picker.top > 100, "picker opens near the message, not at the top edge: top=" + normal.picker.top);
    assert.ok(Math.abs(normal.picker.left - (normal.anchor.left - 80)) <= 2, "picker left follows the anchor button");
    assert.ok(normal.picker.top < normal.anchor.top, "picker prefers sitting above the React button");

    const hidden = await page.evaluate(() => {
      const row = document.querySelector(".msg-row");
      const actions = row.querySelector(".msg-actions");
      const btn = row.querySelector(".msg-react-btn");
      actions.hidden = true; actions.style.display = "none"; // zero-size anchor (the old bug state)
      window.__test.openReactionPicker(btn, "m1");
      const picker = document.querySelector(".reaction-picker");
      const pr = picker.getBoundingClientRect();
      const result = { left: pr.left, top: pr.top, width: pr.width, height: pr.height, innerWidth: window.innerWidth, innerHeight: window.innerHeight };
      window.__test.closeReactionPicker();
      return result;
    });
    assert.ok(hidden.left > 100, "hidden anchor fallback is not pinned to the left edge: left=" + hidden.left);
    assert.ok(hidden.top > 100, "hidden anchor fallback is not pinned to the top edge: top=" + hidden.top);
    assert.ok(Math.abs(hidden.left - (hidden.innerWidth - hidden.width) / 2) <= 2, "fallback centres the picker horizontally");
    assert.ok(Math.abs(hidden.top - (hidden.innerHeight - hidden.height - 96)) <= 2, "fallback places the picker above the bottom of the screen");

    assert.deepEqual(errors, [], "no uncaught page errors in the picker fixture");
    console.log("PASS: reaction picker opens next to the message and never strands in the top-left corner");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
