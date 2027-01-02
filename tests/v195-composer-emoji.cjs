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
        window.emojiAccount = "emoji-test";
        const myKey = () => window.emojiAccount;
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
      await search.fill("heart sparkling");
      const choice = picker.getByRole("button", { name: "Sparkling heart" });
      assert.equal(await picker.locator(".composer-emoji-grid button").count(), 1);
      await page.keyboard.press("ArrowDown");
      assert.equal(await choice.evaluate((el) => document.activeElement === el), true);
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

      await toggle.click();
      assert.equal(await picker.getByRole("heading").first().textContent(), "Recently used");
      assert.equal(await picker.locator(".composer-emoji-grid button").first().getAttribute("aria-label"), "Sparkling heart");
      await picker.getByRole("button", { name: "Close emoji picker" }).click();
      assert.equal(await toggle.evaluate((el) => document.activeElement === el), true);
      await page.evaluate(() => { window.emojiAccount = "other-account"; });
      await toggle.click();
      assert.equal(await picker.getByRole("heading", { name: "Recently used" }).count(), 0);
      await picker.getByRole("button", { name: "Close emoji picker" }).click();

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
    const listPage = await browser.newPage({ viewport: { width: 390, height: 820 }, reducedMotion: "reduce" });
    await listPage.route("**/*", (route) => {
      const request = route.request();
      return request.url().startsWith("file:") && request.resourceType() !== "script" ? route.continue() : route.abort();
    });
    await listPage.goto(pathToFileURL(path.join(root, "index.html")).href);
    await listPage.evaluate(() => {
      Object.assign(document.documentElement.dataset, { theme: "light", skin: "love", style: "native" });
      document.querySelectorAll("#screen-login, #screen-splash").forEach((el) => el.classList.add("hidden"));
      document.getElementById("screen-app").classList.remove("hidden");
      const row = document.createElement("div");
      row.className = "chat-row";
      row.dataset.kind = "dm";
      row.textContent = "Test chat";
      document.getElementById("chat-list").append(row);
    });
    await listPage.addScriptTag({ content: fs.readFileSync(path.join(root, "js/ui.js"), "utf8") });
    await listPage.getByRole("tab", { name: "Groups" }).click();
    const resetFilter = listPage.getByRole("button", { name: "Show all chats" });
    const resetBounds = await resetFilter.boundingBox();
    const navBounds = await listPage.locator("#bottom-nav").boundingBox();
    assert.ok(resetBounds.height >= 44 && resetBounds.y + resetBounds.height < navBounds.y);
    await resetFilter.focus();
    await listPage.evaluate(() => {
      document.querySelector("#chat-list .chat-row").textContent = "Updated chat";
      const search = document.getElementById("chat-list-search");
      search.value = "Alice";
      search.addEventListener("input", () => { window.searchReset = search.value === ""; }, { once: true });
    });
    assert.equal(await resetFilter.evaluate((el) => document.activeElement === el), true);
    await resetFilter.click();
    assert.equal(await listPage.evaluate(() => window.searchReset), true);
    const allChats = listPage.getByRole("tab", { name: "All", exact: true });
    assert.equal(await allChats.getAttribute("aria-selected"), "true");
    assert.equal(await allChats.evaluate((el) => document.activeElement === el), true);
    assert.equal(await resetFilter.isVisible(), false);
    await listPage.close();
    console.log("PASS: emoji history, account isolation, search, editing, keyboard and touch targets; mobile empty-filter recovery");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
