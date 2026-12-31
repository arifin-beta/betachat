"use strict";
// v149 "App download + in-app updates":
//  1. web download links (sign-in screen + Settings → About) point at the latest
//     GitHub release APK and are hidden inside the native app
//  2. the native-only update check reads GitHub's latest release, compares it
//     with the installed app version, caches results with a TTL and only offers
//     a download when the release actually carries app-release.apk
//  3. failures / offline / timeouts are graceful and never block the app
//  4. the website never calls the GitHub API (CSP stays untouched)

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const app = read("js/app.js");
const html = read("index.html");
const styleCss = read("css/style.css");
const themeCss = read("css/theme.css");
const worker = read("_worker.js");
const pkg = JSON.parse(read("package.json"));

const APK_URL = "https://github.com/arifin-beta/betachat/releases/latest/download/app-release.apk";
const API_URL = "https://api.github.com/repos/arifin-beta/betachat/releases/latest";

// ---------- 1. static wiring ----------
assert.equal(pkg.version, "174.0.0", "package version is v174");
assert.match(app, /const BETACHAT_VERSION = "174\.0\.0";\nconst BETACHAT_RELEASE = "v174";/, "app carries v174 version + release");
assert.match(read("sw.js"), /const CACHE_NAME = "betachat-shell-v174";/, "service worker cache is v174");
assert.match(worker, /const ASSET_VERSION = "174\.0\.0";/, "worker asset version is 174.0.0");

const authStart = html.indexOf('<div id="screen-login"');
const authEnd = html.indexOf('<div id="screen-app"');
const authHtml = html.slice(authStart, authEnd);
assert.ok(authStart >= 0 && authEnd > authStart, "login screen block found");
assert.match(authHtml, new RegExp(`<a id="download-android-link" class="download-app-link" href="${APK_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" target="_blank" rel="noopener noreferrer"`),
  "sign-in screen has a download link to the latest APK that opens safely");
assert.match(authHtml, /<a id="download-android-link"[^>]*>[\s\S]*?Download Android app[\s\S]*?<\/a>/, "sign-in download link has a clear label");
assert.match(authHtml, /<span aria-hidden="true"><svg class="bc-icon"[^>]*><use href="#bi-download"><\/use><\/svg><\/span>/, "download icon is hidden from screen readers");

const aboutStart = html.indexOf('<div class="chat-settings-list settings-about">');
const aboutHtml = html.slice(aboutStart, html.indexOf("</div>", html.indexOf("about-github-link", aboutStart)));
assert.ok(aboutStart >= 0 && aboutHtml.includes('id="report-problem-btn"'), "Report a problem stays inside About");
assert.ok(aboutHtml.includes('id="check-update-btn" class="chat-settings-row native-only"'), "About has the native-only Check for updates row");
assert.match(aboutHtml, /<button id="check-update-btn"[^>]*>[\s\S]*?Check for updates[\s\S]*?<span id="check-update-status"[^>]*>/, "update row has a label and status text");
assert.match(aboutHtml, new RegExp(`<a class="chat-settings-row about-download-link" href="${APK_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" target="_blank" rel="noopener noreferrer"`),
  "About has a direct APK download link that opens safely");
assert.match(aboutHtml, /about-download-link[\s\S]*?Download Android app[\s\S]*?<\/a>/, "About download link has a clear label");
assert.ok(aboutHtml.includes('class="chat-settings-row about-github-link"'), "GitHub source link stays in About");
assert.ok(html.includes('<div id="update-banner" class="install-banner update-banner hidden" aria-live="polite"></div>'), "sidebar has a hidden, polite update banner slot");
assert.equal(html.split(APK_URL).length - 1, 2, "the direct APK URL appears exactly twice in index.html (sign-in + About)");

assert.match(themeCss, /html\.native-app \.download-app-link-row,\s*html\.native-app \.about-download-link \{ display: none !important; \}/,
  "download links are hidden inside the native app");
assert.match(themeCss, /html:not\(\.native-app\) \.native-only \{ display: none !important; \}/,
  "update row is hidden on the website");
assert.match(styleCss, /\.download-app-link \{[^}]*min-height: 46px;/, "download link has a comfortable touch target");
assert.match(themeCss, /html\[data-theme\] #screen-login \.download-app-link \{/, "download link follows the active theme");

assert.ok(app.includes(`const UPDATE_RELEASE_API = "${API_URL}";`), "update check uses the GitHub latest release API");
assert.match(app, /const UPDATE_APK_ASSET_NAME = "app-release\.apk";/, "update check requires the signed APK asset name");
assert.match(app, /function checkForAppUpdate\(options\) \{\s*const force = !!\(options && options\.force\);\s*if \(!isNativeApp\(\)\) return Promise\.resolve\(appUpdateState\);/,
  "update check is a no-op outside the native app");
assert.match(app, /window\.Capacitor && window\.Capacitor\.Plugins && window\.Capacitor\.Plugins\.App/, "installed version comes from the native App plugin");
assert.match(app, /typeof appPlugin\.getInfo !== "function"/, "App.getInfo() is used defensively");
assert.match(app, /appStateChange", \(state\) => \{[\s\S]*?refreshAppUpdateOnResume\(\);/, "returning to the foreground refreshes the update check");
assert.ok(app.includes("initAppUpdateCheck();"), "update check starts on launch");
assert.equal(/api\.github\.com/.test(worker), false, "the website CSP never needs to allow api.github.com");

const nativeDir = path.join(root, "..", "betachat-app-native");
if (fs.existsSync(path.join(nativeDir, "android", "app", "build.gradle"))) {
  const gradle = fs.readFileSync(path.join(nativeDir, "android", "app", "build.gradle"), "utf8");
  assert.match(gradle, /versionCode 36\b/, "Android versionCode bumped to 36");
  assert.match(gradle, /versionName "174\.0\.0"/, "Android versionName bumped to 174.0.0");
  const nativePkg = JSON.parse(fs.readFileSync(path.join(nativeDir, "package.json"), "utf8"));
  assert.equal(nativePkg.version, "174.0.0", "native app package version is 174.0.0");
  const release = fs.readFileSync(path.join(nativeDir, "release.mjs"), "utf8");
  assert.match(release, /const expectedVersionCode = "36";/, "release gate expects versionCode 36");
  assert.match(release, /const expectedBadgingCode = "36";/, "APK badging gate expects versionCode 36");
  assert.match(release, /"touch-targets", "update-v149"/, "update-v149 is registered in the release gate");
}

// ---------- 2. runtime behaviour (real source extracted from app.js) ----------
const moduleStart = app.indexOf("// ---------- v149: in-app update check (native app only) ----------");
const moduleEnd = app.indexOf("// ---------- end v149: in-app update check ----------");
assert.ok(moduleStart >= 0 && moduleEnd > moduleStart, "update module markers found");
const moduleSource = app.slice(moduleStart, moduleEnd);

function makeFakeEl(tag) {
  const classes = new Set(["native-only"]);
  const listeners = {};
  const node = {
    tagName: String(tag || "div").toUpperCase(), className: "", textContent: "", innerHTML: "", type: "", attrs: {}, children: [],
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { node.attrs[k] = String(v); },
    getAttribute(k) { return node.attrs[k] || null; },
    appendChild(child) { node.children.push(child); child.parentNode = node; return child; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    fire(t, ev) { (listeners[t] || []).slice().forEach((fn) => fn(ev || {})); },
  };
  return node;
}

function releasePayload(tag, options) {
  const opts = options || {};
  const assets = opts.noApk ? [{ name: "betachat-web.zip", browser_download_url: "https://github.com/arifin-beta/betachat/releases/download/" + tag + "/betachat-web.zip" }] : [{
    name: "app-release.apk",
    browser_download_url: "https://github.com/arifin-beta/betachat/releases/download/" + tag + "/app-release.apk",
  }];
  if (opts.badAssetUrl) assets[0].browser_download_url = "javascript:alert(1)";
  return {
    tag_name: tag,
    html_url: "https://github.com/arifin-beta/betachat/releases/tag/" + tag,
    published_at: "2026-12-29T10:00:00Z",
    assets: assets,
  };
}

function createHarness(options) {
  const opts = options || {};
  const storage = new Map(Object.entries(opts.storage || {}));
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); },
  };
  const elements = {
    "check-update-btn": makeFakeEl("button"),
    "check-update-status": makeFakeEl("span"),
    "update-banner": makeFakeEl("div"),
  };
  elements["update-banner"].classList.add("hidden");
  const fetchCalls = [];
  const aborts = [];
  const toasts = [];
  const timers = [];
  const window = {
    location: { href: "" },
    Capacitor: { Plugins: { App: { getInfo: () => Promise.resolve({ version: opts.installed || "149.0.0", build: "11" }) } } },
  };
  const context = {
    BETACHAT_VERSION: "149.0.0",
    isNativeApp: () => opts.native !== false,
    el: (id) => elements[id] || null,
    safeStorageGet: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    showToast: (message, tone) => toasts.push({ message, tone }),
    localStorage,
    window,
    document: { createElement: (tag) => makeFakeEl(tag) },
    setTimeout: (fn, ms) => { timers.push({ fn, ms, cleared: false }); return timers.length; },
    clearTimeout: (id) => { const t = timers[id - 1]; if (t) t.cleared = true; },
    AbortController: class { constructor() { this.signal = {}; } abort() { this.aborted = true; aborts.push(this); } },
    fetch: (...args) => {
      fetchCalls.push(args);
      if (opts.fetch) return opts.fetch(...args);
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(null) });
    },
    Date, Promise, JSON, Number, String, Array, Math, Object, Error,
  };
  vm.createContext(context);
  vm.runInContext(moduleSource, context);
  const api = vm.runInContext("({ normalizeReleaseVersion, isNewerVersion, parseLatestRelease, readUpdateCache, writeUpdateCache, checkForAppUpdate, applyUpdateRelease, openAppUpdateDownload })", context);
  const state = () => vm.runInContext("appUpdateState", context);
  return { api, state, elements, storage, fetchCalls, aborts, toasts, timers, window };
}
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve)); };
const jsonResponse = (payload) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(payload) });

(async () => {
  // --- pure helpers ---
  {
    const h = createHarness({ native: false });
    const { normalizeReleaseVersion, isNewerVersion, parseLatestRelease } = h.api;
    assert.equal(normalizeReleaseVersion("v149"), "149.0.0", "short tag v149 normalises to 149.0.0");
    assert.equal(normalizeReleaseVersion("v149.0.0"), "149.0.0", "full tag normalises");
    assert.equal(normalizeReleaseVersion(" 151.2 "), "151.2.0", "two-part version pads to three");
    assert.equal(normalizeReleaseVersion("v150.0.0-beta.1"), "150.0.0", "pre-release suffix is ignored");
    for (const bad of ["", null, undefined, "latest", "v", "vNext", "release-149"]) {
      assert.equal(normalizeReleaseVersion(bad), "", `invalid version rejected: ${String(bad)}`);
    }
    assert.equal(isNewerVersion("v150", "149.0.0"), true, "v150 is newer than 149.0.0");
    assert.equal(isNewerVersion("v149.0.1", "149.0.0"), true, "patch bump is newer");
    assert.equal(isNewerVersion("v149", "149.0.0"), false, "same version is not newer");
    assert.equal(isNewerVersion("v148.9.9", "149.0.0"), false, "older version is not newer");
    assert.equal(isNewerVersion("149.10.0", "149.9.0"), true, "numeric comparison, not string comparison");
    assert.equal(isNewerVersion("garbage", "149.0.0"), false, "invalid latest is never newer");
    assert.equal(isNewerVersion("v150", ""), false, "invalid current is never older");

    const parsed = parseLatestRelease(releasePayload("v150"));
    assert.equal(parsed.version, "150.0.0");
    assert.equal(parsed.apkUrl, "https://github.com/arifin-beta/betachat/releases/download/v150/app-release.apk", "asset download URL is used");
    assert.equal(parsed.tag, "v150");
    assert.equal(parsed.htmlUrl, "https://github.com/arifin-beta/betachat/releases/tag/v150");
    assert.equal(parseLatestRelease(releasePayload("v150", { noApk: true })).apkUrl, "", "a release without app-release.apk has no download link");
    assert.equal(parseLatestRelease(releasePayload("v150", { badAssetUrl: true })).apkUrl, "", "non-https asset URLs are rejected");
    assert.equal(parseLatestRelease({ tag_name: "not-a-version", assets: [] }), null, "unreadable tag is rejected");
    assert.equal(parseLatestRelease(null), null, "null payload is rejected");
    assert.equal(parseLatestRelease({ tag_name: "v150" }).apkUrl, "", "missing assets array is tolerated");
  }
  assert.equal(createHarness({ native: false }).fetchCalls.length, 0, "website init never fetches");
  {
    const h = createHarness({ native: false });
    const state = await h.api.checkForAppUpdate();
    assert.equal(state.status, "idle", "website check is a no-op");
    assert.equal(h.fetchCalls.length, 0, "website check never calls the GitHub API");
  }

  // --- launch + timer + available update + banner actions ---
  {
    const h = createHarness({ native: true, installed: "149.0.0", fetch: () => jsonResponse(releasePayload("v150")) });
    await flush();
    assert.equal(h.fetchCalls.length, 0, "no network during the first paint");
    assert.equal(h.timers.filter((t) => t.ms === 1200).length, 1, "a delayed startup check is queued");
    assert.equal(h.elements["check-update-status"].textContent, "v149.0.0", "row shows the installed version first");
    assert.equal(h.elements["update-banner"].classList.contains("hidden"), true, "banner hidden until an update is found");

    h.timers.find((t) => t.ms === 1200 && !t.cleared).fn();
    await flush();
    assert.equal(h.fetchCalls.length, 1, "startup check calls GitHub once");
    assert.equal(h.fetchCalls[0][0], API_URL, "check hits the latest-release endpoint");
    assert.equal(h.fetchCalls[0][1].headers.Accept, "application/vnd.github+json");
    const st = h.state();
    assert.equal(st.status, "available", "newer release with APK marks an update available");
    assert.equal(h.elements["check-update-status"].textContent, "v150.0.0 available", "row states the available version");
    const banner = h.elements["update-banner"];
    assert.equal(banner.classList.contains("hidden"), false, "update banner is shown");
    assert.equal(banner.children.length, 1, "banner renders one row");
    const row = banner.children[0];
    const text = row.children.find((c) => c.className === "install-banner-text");
    assert.equal(text.textContent, "BetaChat v150 is available.", "banner names the release");
    const cta = row.children.find((c) => c.className === "install-banner-cta");
    assert.equal(cta.textContent, "Update");
    cta.fire("click");
    assert.equal(h.window.location.href, "https://github.com/arifin-beta/betachat/releases/download/v150/app-release.apk", "Update opens the APK asset in the browser");
    const dismiss = row.children.find((c) => c.className === "install-banner-dismiss");
    assert.equal(dismiss.getAttribute("aria-label"), "Dismiss update notice");
    dismiss.fire("click");
    assert.equal(h.storage.get("betachat-update-dismissed"), "150.0.0", "dismissal is remembered for that version");
    assert.equal(banner.classList.contains("hidden"), true, "dismiss hides the banner");
    assert.equal(h.elements["check-update-status"].textContent, "v150.0.0 available", "the About row still offers the update after dismissing the banner");

    assert.equal(h.elements["check-update-btn"].fire("click"), undefined);
    assert.equal(h.window.location.href, "https://github.com/arifin-beta/betachat/releases/download/v150/app-release.apk", "tapping the ready row opens the download too");
    const cached = JSON.parse(h.storage.get("betachat-update-cache"));
    assert.equal(cached.ok, true);
    assert.equal(cached.latest.version, "150.0.0");
    assert.equal(h.api.readUpdateCache(Date.now() + 1000).latest.tag, "v150", "fresh cache entry is readable");
    assert.equal(h.api.readUpdateCache(Date.now() + 6 * 60 * 60 * 1000 + 1000), null, "success cache expires after 6 hours");
  }

  // --- up to date ---
  {
    const h = createHarness({ native: true, installed: "149.0.0", fetch: () => jsonResponse(releasePayload("v149")) });
    await flush();
    h.timers.find((t) => t.ms === 1200 && !t.cleared).fn();
    await flush();
    assert.equal(h.state().status, "current", "same version is up to date");
    assert.equal(h.elements["check-update-status"].textContent, "Up to date · v149.0.0");
    assert.equal(h.elements["update-banner"].classList.contains("hidden"), true, "no banner when up to date");
  }

  // --- newer release without the APK asset is not advertised ---
  {
    const h = createHarness({ native: true, installed: "149.0.0", fetch: () => jsonResponse(releasePayload("v150", { noApk: true })) });
    await flush();
    h.timers.find((t) => t.ms === 1200 && !t.cleared).fn();
    await flush();
    assert.equal(h.state().status, "current", "release without the APK asset does not claim an update");
    assert.equal(h.elements["update-banner"].classList.contains("hidden"), true);
  }

  // --- failure, failure cache, retry, timeout ---
  {
    const h = createHarness({ native: true, installed: "149.0.0", fetch: () => Promise.reject(new Error("offline")) });
    await flush();
    h.timers.find((t) => t.ms === 1200 && !t.cleared).fn();
    await flush();
    assert.equal(h.state().status, "error", "network failure becomes a soft error");
    assert.equal(h.elements["check-update-status"].textContent, "Couldn't check · tap to retry");
    assert.equal(h.elements["update-banner"].classList.contains("hidden"), true);
    const cachedFailure = JSON.parse(h.storage.get("betachat-update-cache"));
    assert.equal(cachedFailure.ok, false, "failure is cached briefly");
    assert.equal(h.fetchCalls.length, 1);
    await h.api.checkForAppUpdate({});
    assert.equal(h.fetchCalls.length, 1, "failure cache prevents hammering GitHub");
    assert.equal(h.api.readUpdateCache(Date.now() + 15 * 60 * 1000 + 1000), null, "failure cache expires after 15 minutes");
    h.elements["check-update-btn"].fire("click");
    await flush();
    assert.equal(h.fetchCalls.length, 2, "tapping the row forces a fresh check");
  }
  {
    const h = createHarness({ native: true, installed: "149.0.0", fetch: () => new Promise(() => {}) });
    await flush();
    h.timers.find((t) => t.ms === 1200 && !t.cleared).fn();
    await flush();
    assert.equal(h.state().status, "checking", "row shows checking while the request is pending");
    assert.equal(h.elements["check-update-status"].textContent, "Checking…");
    const timeout = h.timers.find((t) => t.ms === 12000 && !t.cleared);
    assert.ok(timeout, "request arms a 12s timeout");
    timeout.fn();
    await flush();
    assert.equal(h.aborts.length, 1, "timeout aborts the request");
    assert.equal(h.state().status, "error", "timeout is handled gracefully");
    assert.equal(h.elements["check-update-status"].textContent, "Couldn't check · tap to retry");
  }

  // --- fresh cache skips network, force bypasses it ---
  {
    const cachedRelease = { tag: "v150", version: "150.0.0", apkUrl: "https://github.com/arifin-beta/betachat/releases/download/v150/app-release.apk", htmlUrl: "", publishedAt: "" };
    const storage = { "betachat-update-cache": JSON.stringify({ ok: true, latest: cachedRelease, fetchedAt: Date.now() }) };
    const h = createHarness({ native: true, installed: "149.0.0", storage, fetch: () => jsonResponse(releasePayload("v174")) });
    await flush();
    assert.equal(h.state().status, "available", "cached release is applied immediately");
    h.timers.find((t) => t.ms === 1200 && !t.cleared).fn();
    await flush();
    assert.equal(h.fetchCalls.length, 0, "fresh cache skips the network");
    await h.api.checkForAppUpdate({ force: true });
    assert.equal(h.fetchCalls.length, 1, "force refresh bypasses the cache");
    assert.equal(h.state().latest.version, "174.0.0", "forced refresh picks up the newer release");
  }

  // --- dismiss state is scoped to the release version ---
  {
    const h = createHarness({ native: true, installed: "149.0.0", fetch: () => jsonResponse(releasePayload("v150")) });
    await flush();
    h.timers.find((t) => t.ms === 1200 && !t.cleared).fn();
    await flush();
    h.api.applyUpdateRelease(h.api.parseLatestRelease(releasePayload("v174")), "149.0.0");
    assert.equal(h.elements["update-banner"].classList.contains("hidden"), false, "a newer release re-shows the banner");
  }

  console.log("PASS: web APK download links exist on sign-in + About, hidden in the native app");
  console.log("PASS: native update check compares versions, requires the APK asset, caches, times out softly");
  console.log("PASS: update banner/row open the APK externally and dismissal persists per version");
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
