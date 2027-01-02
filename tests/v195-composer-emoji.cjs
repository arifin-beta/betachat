"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const start = app.indexOf('const emojiToggle = el("emoji-toggle");');
const end = app.indexOf('const pollModalBackdrop = el("modal-poll-backdrop");', start);
assert.ok(start >= 0 && end > start);

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, theme] of [[320, "dark"], [390, "light"], [1440, "dark"]]) {
      const page = await browser.newPage({ viewport: { width, height: 820 }, reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/*", (route) => {
        const request = route.request();
        return request.url().startsWith("file:") && request.resourceType() !== "script" ? route.continue() : route.abort();
      });
      await page.goto(pathToFileURL(path.join(root, "index.html")).href);
      await page.evaluate((theme) => {
        Object.assign(document.documentElement.dataset, { theme, skin: "love", style: "native" });
        document.querySelectorAll("#screen-login, #screen-splash, #empty-state").forEach((el) => el.classList.add("hidden"));
        document.querySelectorAll("#screen-app, #chat-view").forEach((el) => el.classList.remove("hidden"));
        document.getElementById("sidebar").classList.add("hide-mobile");
      }, theme);
      await page.addScriptTag({ content: `
        const el = (id) => document.getElementById(id);
        const chatView = el("chat-view");
        const draftInput = el("draft-input");
        let activeChatCode = "test-chat";
        window.inputs = 0;
        draftInput.addEventListener("input", () => window.inputs++);
        ${app.slice(start, end)}
      ` });
      const toggle = page.getByRole("button", { name: "Add emoji" });
      const picker = page.getByRole("region", { name: "Emoji picker" });
      const search = page.getByRole("searchbox", { name: "Find an emoji" });
      const draft = page.getByRole("textbox", { name: "Message", exact: true });
      await draft.fill("Hi there");
      await draft.evaluate((el) => el.setSelectionRange(3, 3));
      await toggle.focus();
      await page.keyboard.press("Enter");
      assert.equal(await search.evaluate((el) => document.activeElement === el), true);
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      await search.fill("not an emoji");
      assert.match(await picker.getByRole("status").textContent(), /No matching emoji/);
      await search.fill("sparkling heart");
      const choice = picker.getByRole("button", { name: "Sparkling heart" });
      assert.equal(await picker.getByRole("button").count(), 1);
      const bounds = await picker.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width);
      const searchBox = await search.boundingBox();
      assert.ok(searchBox.y + searchBox.height <= (await choice.boundingBox()).y, "search stays above emoji results");
      assert.ok((await choice.boundingBox()).height >= 44);
      if (width <= 720) assert.ok((await toggle.boundingBox()).width >= 44);
      await choice.click();
      assert.equal(await draft.inputValue(), "Hi 💖there");
      assert.equal(await page.evaluate(() => window.inputs), 2);
      assert.equal(await draft.evaluate((el) => document.activeElement === el), true);
      assert.equal(await picker.isVisible(), false);
      await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
      assert.equal(await draft.inputValue(), "Hi there");

      await draft.fill("x".repeat(4000));
      await toggle.click();
      await picker.getByRole("button", { name: "Smiling face", exact: true }).click();
      assert.equal((await draft.inputValue()).length, 4000);
      assert.match(await picker.getByRole("status").textContent(), /Message is full/);
      await page.keyboard.press("Escape");
      assert.equal(await picker.isVisible(), false);
      assert.equal(await toggle.evaluate((el) => document.activeElement === el), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log("PASS: emoji search, no-results, caret insertion, max length, Escape, and touch targets at 320/390/1440px");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
