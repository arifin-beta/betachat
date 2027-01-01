"use strict";

// v189: bubble timestamps must stay on one line inside short messages on phones.
// (Screenshot bug: "9:31 PM" wrapped to "9:31" / "PM" inside short bubbles.)

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const theme = fs.readFileSync(path.join(root, "css", "theme.css"), "utf8");

assert.match(theme, /html\[data-theme\] \.msg-bubble \.msg-time-row \{[^}]*flex-wrap:\s*nowrap;[^}]*white-space:\s*nowrap;/, "time row is nowrap");
assert.match(theme, /html\[data-theme\] \.msg-bubble \.msg-time \{[^}]*white-space:\s*nowrap;[^}]*flex:\s*0 0 auto;/, "time label is nowrap and non-shrinking");
assert.match(theme, /html\[data-theme\] \.msg-bubble \.msg-time-row \.read-ticks \{ white-space:\s*nowrap; flex:\s*0 0 auto; \}/, "ticks stay on the same line");

(async () => {
  const { chromium } = require(path.join(root, "node_modules", "playwright"));
  const browser = await chromium.launch({ headless: true });
  try {
    for (const W of [320, 360, 390]) {
      const page = await browser.newPage({ viewport: { width: W, height: 780 }, isMobile: true, hasTouch: true });
      const styleCss = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
      const html = `<html lang="en" data-theme="dark"><head><style>${styleCss}</style><style>${theme}</style></head>
        <body><div id="screen-app" class="page" style="display:flex"><div class="chat-panel"><div class="chat-view"><div id="messages" class="messages">
          <div class="msg-row mine"><div class="msg-row-inner"><div class="msg-bubble mine"><span class="msg-text">Allah hafiz</span><div class="msg-time-row"><span class="msg-time">9:31 PM</span><span class="read-ticks">✓</span></div></div></div></div>
          <div class="msg-row mine"><div class="msg-row-inner"><div class="msg-bubble mine"><span class="msg-text">ghumao valo kora</span><div class="msg-time-row"><span class="msg-time">9:32 PM</span><span class="read-ticks">✓</span></div></div></div></div>
        </div></div></div></div></body></html>`;
      await page.setContent(html);
      const ok = await page.evaluate(() => {
        return Array.from(document.querySelectorAll(".msg-time-row")).map((row) => {
          const t = row.querySelector(".msg-time");
          const r = row.getBoundingClientRect();
          const tr = t.getBoundingClientRect();
          const cs = getComputedStyle(t);
          return { text: t.textContent, oneLine: tr.height <= 18, lineHeight: cs.lineHeight, rowH: Math.round(r.height), timeW: Math.round(tr.width) };
        });
      });
      for (const item of ok) assert.ok(item.oneLine, `${W}px: ${item.text} wrapped to ${item.lineHeight} (${item.rowH}px)`);
      await page.close();
    }
    console.log("PASS: v189 bubble timestamp stays on one line at 320/360/390px");
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
