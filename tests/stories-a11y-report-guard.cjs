"use strict";

// v144 regression:
//  - story items are keyboard + screen-reader operable buttons (role, tabIndex, Enter/Space)
//  - renderStoriesBar no longer injects "Report user" into the profile modal actions
//  - ensureOwnerIdentity skips /api/owner-tools for ordinary signed-in accounts

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");

function sliceFunction(name, endMarker) {
  const start = app.indexOf("function " + name + "(");
  assert(start >= 0, name + " exists in app.js");
  const end = app.indexOf(endMarker, start);
  assert(end > start, name + " end marker exists");
  return app.slice(start, end);
}

const renderStoriesBar = sliceFunction("renderStoriesBar", "\n// ---- posting a story ----");
const activeStoriesFor = sliceFunction("activeStoriesFor", "\nfunction hasUnseenStories(");
const hasUnseenStories = sliceFunction("hasUnseenStories", "\nfunction renderStoriesBar(");
const ensureOwnerIdentity = sliceFunction("ensureOwnerIdentity", "\nconst RESERVED_USERNAMES");

const reportButtonCount = (app.match(/profile-report-btn/g) || []).length;
assert.equal(reportButtonCount, 1, "only the profile view creates the Report user button");

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();

    await page.setContent('<div id="stories-bar"></div><div id="profileview-actions"></div>');
    await page.evaluate((sources) => {
      window.storiesBar = document.querySelector("#stories-bar");
      window.profileviewActions = document.querySelector("#profileview-actions");
      const now = Date.now();
      window.storiesCache = {
        me: { s1: { ts: 1, expiresAt: now + 60000, type: "text", text: "hi" } },
        other: { s2: { ts: 2, expiresAt: now + 60000, type: "text", text: "yo" } },
      };
      window.friendsCache = { other: { name: "Other" } };
      window.myKey = () => "me";
      window.username = "Me";
      window.profileFor = (k, fallback) => ({ name: k === "me" ? "Me" : fallback, color: "#123456", avatar: null });
      window.avatarInnerHtml = () => "M";
      window.escapeHtml = (s) => s;
      window.activations = [];
      window.openStoryViewer = (k) => { window.activations.push("view:" + k); };
      window.openAddStoryChoice = () => { window.activations.push("add"); };
      window.scheduleStoriesExpirySweep = () => {};
      window.activeStoriesFor = new Function(sources.activeStoriesFor + "\nreturn activeStoriesFor;")();
      window.hasUnseenStories = new Function(sources.hasUnseenStories + "\nreturn hasUnseenStories;")();
      window.renderStoriesBar = new Function(sources.renderStoriesBar + "\nreturn renderStoriesBar;")();
    }, { renderStoriesBar, activeStoriesFor, hasUnseenStories });

    const items = await page.evaluate(() => {
      window.renderStoriesBar();
      return Array.from(document.querySelectorAll("#stories-bar .story-item")).map((el) => ({
        role: el.getAttribute("role"),
        tabIndex: el.tabIndex,
        ariaLabel: el.getAttribute("aria-label"),
      }));
    });
    assert.equal(items.length, 2, "stories bar renders my story plus the other author");
    assert.deepEqual(items[0], { role: "button", tabIndex: 0, ariaLabel: "Open your story" }, "own story item is a labelled keyboard button");
    assert.deepEqual(items[1], { role: "button", tabIndex: 0, ariaLabel: "Open story: Other" }, "other story item is a labelled keyboard button");

    await page.locator("#stories-bar .story-item").nth(0).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await page.locator("#stories-bar .story-item").nth(1).focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await page.evaluate(() => window.activations), ["view:me", "view:me", "view:other"], "Enter and Space open the focused story once each");

    assert.equal(await page.locator("#profileview-actions button").count(), 0, "renderStoriesBar adds no Report user button to the profile modal");

    await page.evaluate(() => { delete window.storiesCache.me; window.renderStoriesBar(); });
    await page.locator("#stories-bar .story-item").nth(0).focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#stories-bar .story-item").nth(0).getAttribute("aria-label"), "Add story", "empty own story is labelled Add story");
    assert.deepEqual(await page.evaluate(() => window.activations.slice(-1)), ["add"], "Add story opens the add-story choice from the keyboard");

    await page.setContent("<div></div>");
    const ownerGuard = await page.evaluate((source) => {
      window.firebase = { auth: () => ({ currentUser: { uid: "u1" } }) };
      window.ownerClaim = false;
      window.ownerKeysFromProfiles = () => [];
      window.myKey = () => "member";
      window.ownerCalls = 0;
      window.ownerTools = () => { window.ownerCalls += 1; return Promise.resolve({}); };
      window.refreshCalls = 0;
      window.refreshOwnerClaim = () => { window.refreshCalls += 1; return Promise.resolve(window.ownerClaim); };
      window.ensureOwnerIdentity = new Function(source + "\nreturn ensureOwnerIdentity;")();
      return window.ensureOwnerIdentity().then((result) => ({
        result, ownerCalls: window.ownerCalls, refreshCalls: window.refreshCalls,
      }));
    }, ensureOwnerIdentity);
    assert.deepEqual(ownerGuard, { result: false, ownerCalls: 0, refreshCalls: 0 }, "ordinary account never calls owner-tools");

    const ownerAllowed = await page.evaluate(() => {
      window.ownerClaim = true;
      window.ownerCalls = 0;
      window.refreshCalls = 0;
      return window.ensureOwnerIdentity().then((result) => ({
        result, ownerCalls: window.ownerCalls, refreshCalls: window.refreshCalls,
      }));
    });
    assert.deepEqual(ownerAllowed, { result: true, ownerCalls: 1, refreshCalls: 1 }, "owner claim still triggers seedOwnerIdentity and claim refresh");

    console.log("PASS: story items expose role=button, tabIndex=0, aria-label and handle Enter/Space");
    console.log("PASS: renderStoriesBar no longer duplicates the Report user button in the profile modal");
    console.log("PASS: ensureOwnerIdentity skips /api/owner-tools for non-owner accounts");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
