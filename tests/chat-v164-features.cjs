"use strict";

// v164: security polish — copy protection for locked chats, native screenshot block
// (ScreenGuard / FLAG_SECURE), active-devices registry + sign-out-all, scheduled-messages viewer.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

// ---------- static gates ----------
const v164Start = app.indexOf("// ---------- v164: security polish");
const v164End = app.indexOf("// ---------- polls (groups only) ----------", v164Start);
assert.ok(v164Start >= 0 && v164End > v164Start, "v164 block exists in js/app.js");
const v164Source = app.slice(v164Start, v164End);

const schedStart = app.indexOf("// ---------- v163: local scheduled messages");
const schedEnd = app.indexOf("// ---------- v163: multi-device preference sync", schedStart);
assert.ok(schedStart >= 0 && schedEnd > schedStart, "v163 scheduling block exists");
const schedSource = app.slice(schedStart, schedEnd);

const cpStart = app.indexOf("function isCopyProtected(code)");
assert.ok(cpStart >= 0, "isCopyProtected helper exists");
const cpSource = app.slice(cpStart, app.indexOf("\n}", cpStart) + 2);

const lockStart = app.indexOf("function sha256HexUtf8(text)");
const lockEnd = app.indexOf("// Sounds & vibration for the whole app", lockStart);
assert.ok(lockStart >= 0 && lockEnd > lockStart, "chat lock crypto helpers exist");
const lockSource = app.slice(lockStart, lockEnd);

for (const id of ["active-devices-btn", "active-devices-status", "scheduled-btn", "scheduled-status",
  "block-screenshots-btn", "block-screenshots-status", "modal-scheduled-backdrop", "scheduled-list",
  "scheduled-close-btn", "modal-active-devices-backdrop", "active-devices-list", "active-devices-close-btn",
  "signout-all-devices-btn", "settings-more-toggle", "onboarding-btn", "modal-onboarding-backdrop",
  "onboarding-done-btn", "onboarding-close-btn", "web-app-lock-btn", "web-app-lock-status",
  "web-app-lock-timeout-btn", "web-app-lock-timeout-status",
  "screen-weblock", "weblock-pin-input", "weblock-error", "weblock-unlock-btn"]) {
  assert.ok(html.includes('id="' + id + '"'), "index.html has #" + id);
}
assert.match(html, /id="settings-more-toggle" class="chat-settings-row settings-more-toggle"/, "More settings toggle exists");
assert.match(html, /id="lock-timeout-btn" class="chat-settings-row settings-extra"/, "advanced rows carry settings-extra");
assert.match(html, /id="lock-all-btn" class="chat-settings-row settings-extra"/, "lock-all row is under More settings");
assert.match(html, /id="block-screenshots-btn" class="chat-settings-row native-only"/, "screenshot toggle is a native-only row");
assert.match(html, /id="onboarding-btn" class="chat-settings-row"/, "How BetaChat works row exists");
assert.doesNotMatch(html, /id="(active-devices|scheduled)-btn" class="chat-settings-row native-only"/, "devices/scheduled rows stay visible on web");

assert.match(v164Source, /function isScreenshotBlockingOn\(\) \{/, "screenshot setting reader exists");
assert.match(v164Source, /Capacitor\.Plugins\.ScreenGuard/, "native screenshot plugin is referenced");
assert.match(v164Source, /setEnabled\(\{ enable: on \}\)/, "screenshot plugin is called with enable boolean");
assert.match(v164Source, /function applyNativeShellUi\(\) \{[\s\S]*?classList\.add\("native-app"\)/, "native shell uses the native-app document class");
assert.match(v164Source, /function renderScheduledList\(\) \{/, "scheduled viewer render exists");
assert.match(v164Source, /function refreshScheduledStatus\(\) \{/, "scheduled count helper exists");
assert.match(v164Source, /function registerThisDevice\(\) \{/, "device registry registration exists");
assert.match(v164Source, /function signOutAllDevices\(\) \{/, "sign out all devices exists");
assert.match(v164Source, /function checkSignoutAllSignal\(\) \{/, "signout-all signal check exists");
assert.match(v164Source, /signoutAllAt/, "device registry carries signoutAllAt");
assert.match(v164Source, /function setSettingsExtraOpen\(open\) \{/, "More settings toggler exists");
assert.match(v164Source, /function maybeShowOnboarding\(\) \{/, "first-run onboarding trigger exists");
assert.match(v164Source, /onboarding-seen/, "onboarding seen flag is stored");
assert.match(v164Source, /function isWebAppLockEnabled\(\) \{/, "web app lock helpers exist");
assert.match(v164Source, /function showWebAppLockScreen\(\) \{/, "web app lock screen show helper exists");
assert.match(v164Source, /function tryUnlockWebAppLock\(\) \{/, "web app lock unlock helper exists");
assert.match(v164Source, /verifyChatLockRecord\(rec, String\(pin == null \? "" : pin\)\)/, "PIN reuses the chat-lock PBKDF2 verifier");
assert.match(v164Source, /addEventListener\("visibilitychange",[\s\S]*?showWebAppLockScreen\(\);/, "auto-lock when the tab is hidden and shown again");
assert.doesNotMatch(v164Source, /addEventListener\("blur"/, "no instant lock on window blur (quick tab/window switches stay unlocked)");
assert.match(v164Source, /const WEB_LOCK_TIMEOUT_VALUES = \[0, 1, 5, 15, 30, 60\];/, "auto-lock timeout options exist");
assert.match(v164Source, /const WEB_LOCK_DEFAULT_TIMEOUT_MIN = 15;/, "auto-lock defaults to 15 minutes");
assert.match(v164Source, /function getWebAppLockTimeoutMinutes\(\) \{[\s\S]*?WEB_LOCK_DEFAULT_TIMEOUT_MIN;/, "missing/invalid timeout falls back to 15 min");
assert.match(v164Source, /function checkWebAppAutoLock\(now\) \{[\s\S]*?showWebAppLockScreen\(\);/, "auto-lock checks inactivity before locking");
assert.match(v164Source, /function armWebAppLockWhileHidden\(\) \{[\s\S]*?setTimeout\(/, "background lock is armed for the remaining timeout");
assert.match(v164Source, /webAppLockTimeoutBtn\.addEventListener\("click"/, "auto-lock timeout row cycles the value");
assert.match(v164Source, /classList\.add\("weblock-open"\)/, "lock screen freezes page scroll behind it");
assert.match(v164Source, /classList\.add\("shake"\)/, "wrong PIN shakes the lock card");
assert.match(v164Source, /settingsMoreToggle\.classList\.toggle\("is-open", !!open\)/, "More settings toggles the is-open chevron class");
assert.match(v164Source, /function chatListSkeletonHtml\(\) \{/, "chat list skeleton exists");
assert.match(v164Source, /function chatListEmptyHtml\(\) \{/, "chat list empty card exists");
assert.match(v164Source, /function chatEmptyMessagesHtml\(\) \{/, "empty chat messages card exists");
assert.match(v164Source, /function showMessagesSkeleton\(\) \{/, "message skeleton show helper exists");
assert.match(app, /if \(typeof isWebAppLockEnabled === "function" && isWebAppLockEnabled\(\)\) showWebAppLockScreen\(\);/, "showApp locks the web app when a PIN is set");
assert.match(app, /function enterOpenChatSession\(code\) \{\s*\n\s*if \(!code \|\| activeChatCode !== code\) return;\s*\n\s*try \{ if \(typeof showMessagesSkeleton === "function"\) showMessagesSkeleton\(\); \}/, "opening a chat shows the message skeleton");
assert.match(app, /typeof chatListSkeletonHtml === "function" \? chatListSkeletonHtml\(\)/, "chat list loading uses the skeleton");
assert.match(app, /typeof chatListEmptyHtml === "function" \? chatListEmptyHtml\(\)/, "empty chat list uses the card");
assert.match(app, /typeof chatEmptyMessagesHtml === "function" \? chatEmptyMessagesHtml\(\)/, "empty chat uses the card");
assert.match(html, /id="screen-weblock" class="screen centered weblock-screen hidden" role="dialog" aria-modal="true"/, "app lock screen is a modal dialog");

assert.match(app, /"betachat-devices-",/, "device registry key is synced via userPrefs");
assert.match(v164Source, /function getDeviceId\(\) \{/, "per-device id helper exists");
assert.match(v164Source, /function ensureThisDeviceInRegistry\(\) \{/, "ensure helper exists");
assert.match(app, /betachat-device-id/, "device id is stored device-local");
assert.match(app, /try \{ if \(typeof ensureThisDeviceInRegistry === "function" && ensureThisDeviceInRegistry\(\)\) schedulePrefsSync\(\); \} catch \(_\) \{\}/, "remote prefs hook re-adds this device and pushes");
assert.match(v164Source, /\/Android\/\.test\(ua\) \? "Android" :/, "device label reads the OS from the UA");
assert.match(v164Source, /return \[browser, os\]\.filter\(Boolean\)\.join\(" · "\);/, "device label combines browser and OS");
assert.match(v164Source, /if \(now - deviceHeartbeatAt < 5 \* 60 \* 1000\) return;/, "device heartbeat is throttled to 5 minutes");
assert.match(app, /showToast\("Unlock this chat first to send files\.", "error"\);/, "dropped files respect the chat lock gate");
assert.match(app, /Only admins can post in this announcement channel\."/, "dropped files respect broadcast read-only");
assert.match(app, /if \(typeof checkSignoutAllSignal === "function"\) checkSignoutAllSignal\(\);/, "remote prefs apply checks the signout-all signal");
assert.match(app, /startPrefsSync\(\);\s*\n\s*try \{ registerThisDevice\(\); \} catch \(_\) \{\}/, "prefs sync boot registers this device");

// copy-protect gates
assert.match(app, /\(m\.text \|\| m\.fileName \|\| m\.poll\) && !isCopyProtected\(activeChatCode\) \? `<button class="msg-action-btn msg-copy-btn"/, "copy button hidden for locked chats");
assert.match(app, /!isCopyProtected\(activeChatCode\) \? `<button class="msg-action-btn msg-select-btn"/, "select button hidden for locked chats");
assert.match(app, /!isCopyProtected\(activeChatCode\) \? `<button class="msg-action-btn msg-forward-btn"/, "forward button hidden for locked chats");
assert.match(app, /function copyMessageText\(msgId\) \{\s*\n\s*if \(typeof isCopyProtected === "function" && isCopyProtected\(activeChatCode\)\)/, "copyMessageText is gated");
assert.match(app, /function startSelectionMode\(msgId\) \{\s*\n\s*if \(!activeChatCode\) return;\s*\n\s*if \(typeof isCopyProtected === "function" && isCopyProtected\(activeChatCode\)\)/, "startSelectionMode is gated");
assert.match(app, /function openForwardPicker\(drafts\) \{\s*\n\s*if \(typeof isCopyProtected === "function" && isCopyProtected\(activeChatCode\)\)/, "openForwardPicker is gated");

// CSS gates
assert.match(css, /\.chat-settings-row\.settings-extra \{ display: none; \}/, "advanced settings rows hidden by default");
assert.match(css, /body\.settings-extra-open \.chat-settings-row\.settings-extra \{ display: flex; \}/, "advanced settings rows shown when expanded");
assert.match(css, /--bc-radius-md: 12px;/, "shared design tokens exist");
assert.match(css, /\.weblock-pin \{[^}]*letter-spacing/, "PIN input is styled");
assert.match(css, /\.chat-list-skeleton \{/, "chat list skeleton is styled");
assert.match(css, /\.msg-skeleton \{/, "message skeleton is styled");
assert.match(css, /\.empty-list-card \{/, "empty list card is styled");
assert.match(css, /\.empty-chat-card \{/, "empty chat card is styled");
assert.match(css, /\.weblock-box\.shake \{ animation: bc-shake/, "lock card shake is styled");
assert.match(css, /\.settings-more-toggle\.is-open \.chat-settings-row-arrow \{ transform: rotate\(180deg\); \}/, "More settings chevron rotates");
assert.match(css, /body\.weblock-open \{ overflow: hidden; \}/, "page scroll is frozen while locked");

// Android bridge parity (only when the native repo sits next to the web repo)
const nativeJava = path.resolve(root, "..", "betachat-app-native", "android", "app", "src", "main", "java", "com", "betachat", "app", "ScreenGuardPlugin.java");
if (fs.existsSync(nativeJava)) {
  const java = fs.readFileSync(nativeJava, "utf8");
  assert.match(java, /@CapacitorPlugin\(name = "ScreenGuard"\)/, "ScreenGuard plugin name matches the JS bridge");
  assert.match(java, /WindowManager\.LayoutParams\.FLAG_SECURE/, "FLAG_SECURE is set/cleared");
  const main = fs.readFileSync(path.join(path.dirname(nativeJava), "MainActivity.java"), "utf8");
  const regIdx = main.indexOf("registerPlugin(ScreenGuardPlugin.class);");
  const superIdx = main.indexOf("super.onCreate(savedInstanceState);");
  assert.ok(regIdx >= 0 && superIdx > regIdx, "ScreenGuard plugin is registered before super.onCreate");
}

// ---------- VM harness ----------
class FakeStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k) { return this.map.has(String(k)) ? this.map.get(String(k)) : null; }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(String(k)); }
  clear() { this.map.clear(); }
}

function makeEl() {
  const classes = new Set();
  const listeners = {};
  return {
    textContent: "",
    innerHTML: "",
    _lastButtons: [],
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
      toggle(c, f) { if (f === undefined ? !classes.has(c) : f) classes.add(c); else classes.delete(c); },
    },
    addEventListener(ev, fn) { listeners[ev] = fn; },
    click() { if (listeners.click) listeners.click(); },
    getAttribute(n) { return this._attrs && this._attrs[n] != null ? this._attrs[n] : null; },
    setAttribute(n, v) { this._attrs = this._attrs || {}; this._attrs[n] = String(v); },
    querySelector() { return null; },
    querySelectorAll(sel) {
      if (sel === ".v164-cancel-btn") {
        this._lastButtons = Array.from(this.innerHTML.matchAll(/data-sched-id="([^"]+)"/g)).map((m) => {
          const b = makeEl();
          b.getAttribute = (n) => (n === "data-sched-id" ? m[1] : null);
          return b;
        });
        return this._lastButtons;
      }
      return [];
    },
  };
}

const nativeFlag = { value: false };
const pluginCalls = [];
const toasts = [];
let signOutCalls = 0;
let syncCalls = 0;
const timers = [];

const local = new FakeStorage();
const bodyClasses = new Set();
const rootClasses = new Set();
const docListeners = {};
const winListeners = {};
const doc = {
  visibilityState: "visible",
  addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); },
  documentElement: { classList: { add: (c) => rootClasses.add(c), contains: (c) => rootClasses.has(c) } },
  body: {
    classList: {
      add: (c) => bodyClasses.add(c),
      remove: (c) => bodyClasses.delete(c),
      contains: (c) => bodyClasses.has(c),
      toggle: (c, f) => { if (f === undefined ? !bodyClasses.has(c) : f) bodyClasses.add(c); else bodyClasses.delete(c); return bodyClasses.has(c); },
    },
  },
};
const blockScreenshotsBtn = makeEl();
const blockScreenshotsStatus = makeEl();
const scheduledStatus = makeEl();
const scheduledListEl = makeEl();
const scheduledBtn = makeEl();
const scheduledBackdrop = makeEl();
const scheduledCloseBtn = makeEl();
const activeDevicesStatus = makeEl();
const activeDevicesListEl = makeEl();
const activeDevicesBtn = makeEl();
const activeDevicesBackdrop = makeEl();
const activeDevicesCloseBtn = makeEl();
const signoutAllDevicesBtn = makeEl();
const settingsMoreToggle = makeEl();
const onboardingBtn = makeEl();
const onboardingBackdrop = makeEl();
onboardingBackdrop.classList.add("hidden");
const onboardingCloseBtn = makeEl();
const onboardingDoneBtn = makeEl();
const chatSettingsBackdrop = makeEl();
const chatSettingsMoreToggle = makeEl();
const webAppLockBtn = makeEl();
const webAppLockStatus = makeEl();
const webAppLockTimeoutBtn = makeEl();
const webAppLockTimeoutStatus = makeEl();
const screenWeblock = makeEl();
screenWeblock.classList.add("hidden");
const weblockBox = makeEl();
const weblockPinInput = makeEl();
const weblockError = makeEl();
const weblockUnlockBtn = makeEl();
const messagesEl = makeEl();
const webcrypto = require("node:crypto").webcrypto;

const ctx = {
  localStorage: local,
  Storage: FakeStorage,
  window: {
    addEventListener: (ev, fn) => { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    localStorage: local,
    crypto: webcrypto,
  },
  document: doc,
  TextEncoder: globalThis.TextEncoder,
  btoa: globalThis.btoa,
  atob: globalThis.atob,
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: (fn) => { timers.push(fn); return timers.length; },
  clearTimeout: () => {},
  username: "alice",
  myKey: () => "alice",
  isNativeApp: () => nativeFlag.value,
  safeStorageGet: (k) => local.getItem(k),
  isChatLocked: (code) => code === "locked1",
  appPrompt: (title, text, opts) => Promise.resolve(ctx.__promptAnswer === undefined ? null : ctx.__promptAnswer),
  appConfirm: () => Promise.resolve(ctx.__confirmAnswer === true),
  escapeHtml: (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
  escapeAttr: (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
  showToast: (msg, kind) => { toasts.push({ msg, kind }); },
  iconSvg: (name) => '<svg data-icon="' + name + '"></svg>',
  el: () => makeEl(),
  currentGroupsCache: { g1: { name: "School Group" } },
  hadAuthenticatedSession: true,
  clearPushRegistration: () => {},
  goOffline: () => {},
  firebase: { auth: () => ({ signOut: () => { signOutCalls++; } }) },
  schedulePrefsSync: () => { syncCalls++; },
  scheduleBtn: null,
  blockScreenshotsBtn,
  blockScreenshotsStatus,
  scheduledStatus,
  scheduledListEl,
  scheduledBtn,
  scheduledBackdrop,
  scheduledCloseBtn,
  activeDevicesStatus,
  activeDevicesListEl,
  activeDevicesBtn,
  activeDevicesBackdrop,
  activeDevicesCloseBtn,
  signoutAllDevicesBtn,
  settingsMoreToggle,
  onboardingBtn,
  onboardingBackdrop,
  onboardingCloseBtn,
  onboardingDoneBtn,
  chatSettingsBackdrop,
  chatSettingsMoreToggle,
  webAppLockBtn,
  webAppLockStatus,
  webAppLockTimeoutBtn,
  webAppLockTimeoutStatus,
  screenWeblock,
  weblockBox,
  weblockPinInput,
  weblockError,
  weblockUnlockBtn,
  messagesEl,
  console,
};
vm.createContext(ctx);
vm.runInContext(
  schedSource + "\n" + cpSource + "\n" + lockSource + "\n" + v164Source + "\n" +
  "this.__api = { isCopyProtected, isScreenshotBlockingOn, applyScreenshotBlockSetting, renderScheduledList, refreshScheduledStatus, getDeviceRegistry, getDeviceId, ensureThisDeviceInRegistry, registerThisDevice, signOutDeviceById, checkDeviceKickedSignal, refreshActiveDevicesStatus, renderActiveDevicesList, signOutAllDevices, checkSignoutAllSignal, applyNativeShellUi, maybeShowOnboarding, onboardingSeen, openOnboardingModal, closeOnboardingModal, setSettingsExtraOpen, isWebAppLockEnabled, showWebAppLockScreen, hideWebAppLockScreen, setWebAppLockPin, clearWebAppLockPin, verifyWebAppLockPin, tryUnlockWebAppLock, refreshWebAppLockStatus, getWebAppLockTimeoutMinutes, setWebAppLockTimeoutMinutes, webAppLockTimeoutLabel, noteWebAppActivity, checkWebAppAutoLock, armWebAppLockWhileHidden, WEB_LOCK_TIMEOUT_VALUES, chatListSkeletonHtml, chatListEmptyHtml, chatEmptyMessagesHtml, messageSkeletonHtml, showMessagesSkeleton, DEVICE_REGISTRY_TTL_MS };",
  ctx
);
const api = ctx.__api;

// 1. copy protection gate
assert.equal(api.isCopyProtected("locked1"), true, "locked chat is copy-protected");
assert.equal(api.isCopyProtected("open1"), false, "unlocked chat allows copy");
assert.equal(api.isCopyProtected(""), false, "no chat code -> no gate");

// 2. screenshot block: default on, web no-op, native toggles ScreenGuard
assert.equal(api.isScreenshotBlockingOn(), true, "screenshot block defaults on");
assert.equal(blockScreenshotsStatus.textContent, "On", "status shows On");
assert.equal(pluginCalls.length, 0, "web never calls the native plugin");
nativeFlag.value = true;
ctx.window.Capacitor = { isNativePlatform: () => true, Plugins: { ScreenGuard: { setEnabled: (arg) => { pluginCalls.push(arg); return Promise.resolve(); } } } };
api.applyNativeShellUi();
assert.equal(rootClasses.has("native-app"), true, "native class added to documentElement");
api.applyScreenshotBlockSetting();
assert.equal(pluginCalls.length, 1, "native startup calls ScreenGuard once");
assert.equal(pluginCalls[0].enable, true, "native startup enables FLAG_SECURE");
blockScreenshotsBtn.click();
assert.equal(local.getItem("betachat-block-screenshots"), "0", "toggle persists off");
assert.equal(blockScreenshotsStatus.textContent, "Off", "status shows Off");
assert.equal(pluginCalls[1].enable, false, "toggle off clears FLAG_SECURE");
blockScreenshotsBtn.click();
assert.equal(local.getItem("betachat-block-screenshots"), "1", "toggle persists on");
assert.equal(blockScreenshotsStatus.textContent, "On", "status shows On again");
assert.equal(pluginCalls[2].enable, true, "toggle on re-enables FLAG_SECURE");
nativeFlag.value = false;

// 3. scheduled-messages viewer: count, list, cancel, empty state
const now = Date.now();
local.setItem("betachat-scheduled-alice", JSON.stringify([
  { id: "s1", code: "g1", text: "Future message", at: now + 3600000, sender: "alice" },
  { id: "s2", code: "g2", text: "Later message", at: now + 7200000, sender: "alice" },
  { id: "s3", code: "g1", text: "Past message", at: now - 1000, sender: "alice" },
]));
api.refreshScheduledStatus();
assert.equal(scheduledStatus.textContent, "2", "status counts upcoming scheduled messages");
api.renderScheduledList();
assert.match(scheduledListEl.innerHTML, /Future message/, "scheduled viewer shows stored text");
assert.match(scheduledListEl.innerHTML, /School Group/, "scheduled viewer shows the chat name");
assert.equal(scheduledListEl._lastButtons.length, 3, "one cancel button per scheduled item");
const cancelS1 = scheduledListEl._lastButtons.find((b) => b.getAttribute("data-sched-id") === "s1");
assert.ok(cancelS1, "cancel button for s1 rendered");
cancelS1.click();
const afterCancel = JSON.parse(local.getItem("betachat-scheduled-alice"));
assert.deepEqual(afterCancel.map((x) => x.id), ["s2", "s3"], "cancel removes the chosen item");
assert.match(toasts[toasts.length - 1].msg, /cancelled/i, "cancel gives feedback");
local.removeItem("betachat-scheduled-alice");
api.renderScheduledList();
assert.match(scheduledListEl.innerHTML, /Nothing scheduled/, "empty state is shown");

// 4. active devices: per-device ids, register, count, list, stale pruning, sign-out-all
local.removeItem("betachat-devices-alice");
local.removeItem("betachat-signout-seen-alice");
local.removeItem("betachat-device-id");
api.registerThisDevice();
const reg = JSON.parse(local.getItem("betachat-devices-alice"));
const myDeviceId = local.getItem("betachat-device-id");
assert.ok(myDeviceId, "device id is stored locally");
assert.equal(reg.devices.length, 1, "this device registered");
assert.equal(reg.devices[0].id, myDeviceId, "registry entry carries the per-device id");
assert.equal(reg.devices[0].key, "alice", "registry entry keeps the account key");
assert.equal(reg.devices[0].platform, "Web browser", "web platform label");
assert.equal(activeDevicesStatus.textContent, "1", "device count shows 1");

// second signed-in device (different device id) is a separate row, not collapsed
reg.devices.push({ id: "dev-other", key: "alice-pc", name: "Alice PC", platform: "Web browser", lastSeen: Date.now() - 60000 });
local.setItem("betachat-devices-alice", JSON.stringify(reg));
api.registerThisDevice();
const regAfter = JSON.parse(local.getItem("betachat-devices-alice"));
assert.equal(regAfter.devices.length, 2, "registering again keeps other devices separate");
assert.equal(regAfter.devices.filter((d) => d.id === myDeviceId).length, 1, "this device appears once");
api.refreshActiveDevicesStatus();
assert.equal(activeDevicesStatus.textContent, "2", "device count shows 2");
api.renderActiveDevicesList();
assert.match(activeDevicesListEl.innerHTML, /Alice PC/, "other device is listed");
assert.match(activeDevicesListEl.innerHTML, /\(this device\)/, "current device is marked");

// remote last-write-wins dropped our entry -> ensure puts it back once
local.setItem("betachat-devices-alice", JSON.stringify({ devices: [{ id: "dev-other", key: "alice-pc", name: "Alice PC", platform: "Web browser", lastSeen: Date.now() - 60000 }], signoutAllAt: 0 }));
assert.equal(api.ensureThisDeviceInRegistry(), true, "ensure re-adds this device after remote overwrite");
const ensured = JSON.parse(local.getItem("betachat-devices-alice"));
assert.equal(ensured.devices.length, 2, "ensured registry has both devices");
assert.ok(ensured.devices.some((d) => d.id === myDeviceId), "this device is back in the registry");
assert.equal(api.ensureThisDeviceInRegistry(), false, "ensure is a no-op when already present");

// v170: per-device sign out writes a kick signal for that device id and removes its row
assert.equal(api.signOutDeviceById("dev-other"), true, "sign out device removes it and marks it kicked");
const kickedReg = JSON.parse(local.getItem("betachat-devices-alice"));
assert.ok(kickedReg.kicked && kickedReg.kicked["dev-other"], "kicked signal recorded for the other device");
assert.ok(!kickedReg.devices.some((d) => d.id === "dev-other"), "kicked device removed from the registry");
assert.equal(api.signOutDeviceById(myDeviceId), false, "this device cannot be kicked via the per-device button");

const staleReg = {
  devices: ensured.devices.concat([{ id: "dev-old", key: "old-dev", name: "Old", platform: "Web browser", lastSeen: Date.now() - 40 * 24 * 3600 * 1000 }]),
  signoutAllAt: 0,
};
local.setItem("betachat-devices-alice", JSON.stringify(staleReg));
api.registerThisDevice();
assert.ok(!JSON.parse(local.getItem("betachat-devices-alice")).devices.some((d) => d.key === "old-dev"), "stale devices are pruned");

// remote signout-all signal signs this device out once
const reg2 = JSON.parse(local.getItem("betachat-devices-alice"));
reg2.signoutAllAt = Date.now() + 5000;
local.setItem("betachat-devices-alice", JSON.stringify(reg2));
const signBeforeSignal = signOutCalls;
ctx.hadAuthenticatedSession = true;
api.checkSignoutAllSignal();
assert.equal(signOutCalls, signBeforeSignal + 1, "signout-all signal signs this device out");
assert.equal(ctx.hadAuthenticatedSession, false, "auth session cleared");
api.checkSignoutAllSignal();
assert.equal(signOutCalls, signBeforeSignal + 1, "signal is handled only once");

// this device initiating sign-out-all writes the signal + seen marker, then signs out after the delay
local.removeItem("betachat-signout-seen-alice");
local.setItem("betachat-devices-alice", JSON.stringify({
  devices: [
    { id: myDeviceId, key: "alice", name: "alice", platform: "Web browser", lastSeen: Date.now() },
    { id: "dev-other", key: "alice-pc", name: "Alice PC", platform: "Web browser", lastSeen: Date.now() },
  ],
  signoutAllAt: 0,
}));
const syncBefore = syncCalls;
const signBeforeAll = signOutCalls;
const timersBefore = timers.length;
api.signOutAllDevices();
const rec3 = JSON.parse(local.getItem("betachat-devices-alice"));
assert.ok(rec3.signoutAllAt > 0, "signoutAllAt marker written");
assert.deepEqual(rec3.devices.map((d) => d.key), ["alice-pc"], "this device removed from the registry");
assert.equal(local.getItem("betachat-signout-seen-alice"), String(rec3.signoutAllAt), "this device marks the signal as seen");
assert.equal(syncCalls, syncBefore + 1, "the signout signal is pushed via prefs sync");
assert.equal(signOutCalls, signBeforeAll, "local sign-out waits for the sync write");
timers.slice(timersBefore).forEach((fn) => fn());
assert.equal(signOutCalls, signBeforeAll + 1, "local sign-out runs after the delay");

// v170: this device being kicked by another device signs it out once
local.setItem("betachat-devices-alice", JSON.stringify({
  devices: [{ id: myDeviceId, key: "alice", name: "alice", platform: "Web browser", lastSeen: Date.now() }],
  signoutAllAt: 0,
  kicked: { [myDeviceId]: Date.now() },
}));
const signBeforeKick = signOutCalls;
const timersBeforeKick = timers.length;
api.checkDeviceKickedSignal();
assert.equal(JSON.parse(local.getItem("betachat-devices-alice")).kicked[myDeviceId], undefined, "own kick marker cleared");
timers.slice(timersBeforeKick).forEach((fn) => fn());
assert.equal(signOutCalls, signBeforeKick + 1, "kicked device signs itself out");
api.checkDeviceKickedSignal();
assert.equal(signOutCalls, signBeforeKick + 1, "kick signal is handled only once");

// 5. settings declutter: "More settings" toggles the advanced rows
assert.equal(bodyClasses.has("settings-extra-open"), false, "advanced settings hidden by default");
settingsMoreToggle.click();
assert.equal(bodyClasses.has("settings-extra-open"), true, "More settings reveals advanced rows");
assert.equal(settingsMoreToggle.getAttribute("aria-expanded"), "true", "toggle reports expanded");
assert.equal(settingsMoreToggle.classList.contains("is-open"), true, "chevron rotates open");
settingsMoreToggle.click();
assert.equal(bodyClasses.has("settings-extra-open"), false, "toggle again collapses the extra rows");
assert.equal(settingsMoreToggle.classList.contains("is-open"), false, "chevron rotates back");

// 6. onboarding: shown once, dismissing remembers it, can be reopened from Settings
local.removeItem("betachat-onboarding-seen");
api.maybeShowOnboarding();
assert.equal(onboardingBackdrop.classList.contains("hidden"), false, "first run shows onboarding");
assert.equal(api.onboardingSeen(), false, "not marked seen until dismissed");
onboardingDoneBtn.click();
assert.equal(onboardingBackdrop.classList.contains("hidden"), true, "Start chatting closes onboarding");
assert.equal(local.getItem("betachat-onboarding-seen"), "1", "onboarding marked seen");
api.maybeShowOnboarding();
assert.equal(onboardingBackdrop.classList.contains("hidden"), true, "onboarding is not shown again");
chatSettingsBackdrop.classList.remove("hidden");
onboardingBtn.click();
assert.equal(onboardingBackdrop.classList.contains("hidden"), false, "How BetaChat works reopens the tour");
assert.equal(chatSettingsBackdrop.classList.contains("hidden"), true, "settings panel closes behind the tour");

(async () => {
  // 7. web app lock: PIN set/verify, lock screen, auto-lock on hidden/blur, unlock, wrong PIN, clear
  assert.equal(api.isWebAppLockEnabled(), false, "app lock off by default");
  assert.equal(webAppLockStatus.textContent, "Off", "app lock status shows Off");
  await api.setWebAppLockPin("2468");
  assert.equal(api.isWebAppLockEnabled(), true, "app lock enabled after saving a PIN");
  assert.equal(webAppLockStatus.textContent, "On", "app lock status shows On");
  assert.equal(await api.verifyWebAppLockPin("2468"), true, "correct PIN verifies");
  assert.equal(await api.verifyWebAppLockPin("0000"), false, "wrong PIN is rejected");
  assert.equal(local.getItem("betachat-weblock-alice").includes("2468"), false, "plaintext PIN is not stored");

  api.showWebAppLockScreen();
  assert.equal(screenWeblock.classList.contains("hidden"), false, "lock screen shows");
  assert.equal(bodyClasses.has("weblock-open"), true, "page scroll freezes behind the lock screen");
  weblockPinInput.value = "9999";
  await api.tryUnlockWebAppLock();
  assert.equal(screenWeblock.classList.contains("hidden"), false, "wrong PIN keeps the lock screen up");
  assert.match(weblockError.textContent, /Wrong PIN/i, "wrong PIN shows an error");
  assert.equal(weblockBox.classList.contains("shake"), true, "wrong PIN shakes the lock card");
  weblockPinInput.value = "2468";
  await api.tryUnlockWebAppLock();
  assert.equal(screenWeblock.classList.contains("hidden"), true, "correct PIN unlocks");
  assert.equal(weblockError.textContent, "", "error clears after unlock");
  assert.equal(bodyClasses.has("weblock-open"), false, "page scroll is released after unlock");

  // v173 smart auto-lock: default 15 minutes, quick tab switch does NOT lock
  assert.equal(api.getWebAppLockTimeoutMinutes(), 15, "auto-lock defaults to 15 minutes");
  assert.equal(webAppLockTimeoutStatus.textContent, "15 min", "auto-lock status shows 15 min");
  assert.equal(api.webAppLockTimeoutLabel(0), "Immediately", "label for 0 is Immediately");
  assert.equal(api.webAppLockTimeoutLabel(60), "1 hour", "label for 60 is 1 hour");

  // quick switch away and back: still unlocked
  doc.visibilityState = "hidden";
  (docListeners.visibilitychange || []).forEach((fn) => fn());
  assert.equal(screenWeblock.classList.contains("hidden"), true, "does not lock while the tab is just hidden");
  doc.visibilityState = "visible";
  (docListeners.visibilitychange || []).forEach((fn) => fn());
  assert.equal(screenWeblock.classList.contains("hidden"), true, "returning within the timeout keeps the app unlocked");

  // user got a blur (e.g. clicked another window): no immediate lock
  assert.equal((winListeners.blur || []).length, 0, "no blur listener locks the app instantly");

  // idle longer than the timeout -> locks on return
  api.noteWebAppActivity(Date.now() - 16 * 60000);
  doc.visibilityState = "hidden";
  (docListeners.visibilitychange || []).forEach((fn) => fn());
  doc.visibilityState = "visible";
  (docListeners.visibilitychange || []).forEach((fn) => fn());
  assert.equal(screenWeblock.classList.contains("hidden"), false, "returning after the timeout re-locks the app");

  // unlock resets inactivity; foreground idle check locks after the timeout
  weblockPinInput.value = "2468";
  await api.tryUnlockWebAppLock();
  assert.equal(screenWeblock.classList.contains("hidden"), true, "unlocked again");
  assert.equal(api.checkWebAppAutoLock(), false, "recent activity does not lock");
  api.noteWebAppActivity(Date.now() - 16 * 60000);
  assert.equal(api.checkWebAppAutoLock(), true, "inactivity past the timeout locks the app");
  assert.equal(screenWeblock.classList.contains("hidden"), false, "lock screen shown after inactivity");
  weblockPinInput.value = "2468";
  await api.tryUnlockWebAppLock();
  assert.equal(screenWeblock.classList.contains("hidden"), true, "unlocked after idle lock");

  // user can choose a different timeout (cycles 15 -> 30 -> 60 -> 0 immediately)
  webAppLockTimeoutBtn.click();
  assert.equal(api.getWebAppLockTimeoutMinutes(), 30, "timeout cycles to 30 min");
  webAppLockTimeoutBtn.click();
  assert.equal(api.getWebAppLockTimeoutMinutes(), 60, "timeout cycles to 60 min");
  assert.equal(local.getItem("betachat-weblock-timeout"), "60", "chosen timeout is stored");
  webAppLockTimeoutBtn.click();
  assert.equal(api.getWebAppLockTimeoutMinutes(), 0, "timeout cycles to Immediately");
  doc.visibilityState = "hidden";
  (docListeners.visibilitychange || []).forEach((fn) => fn());
  assert.equal(screenWeblock.classList.contains("hidden"), false, "Immediately locks as soon as the tab is hidden");
  doc.visibilityState = "visible";
  (docListeners.visibilitychange || []).forEach((fn) => fn());
  assert.equal(screenWeblock.classList.contains("hidden"), false, "stays locked after returning in Immediately mode");
  weblockPinInput.value = "2468";
  await api.tryUnlockWebAppLock();
  assert.equal(screenWeblock.classList.contains("hidden"), true, "unlocked from Immediately lock");
  // invalid stored values fall back to the 15 min default
  local.setItem("betachat-weblock-timeout", "999");
  assert.equal(api.getWebAppLockTimeoutMinutes(), 15, "invalid stored timeout falls back to 15 min");

  api.clearWebAppLockPin();
  assert.equal(api.isWebAppLockEnabled(), false, "clearing removes the PIN");
  assert.equal(webAppLockStatus.textContent, "Off", "status returns to Off");
  assert.equal(screenWeblock.classList.contains("hidden"), true, "lock screen closes when the PIN is removed");

  // 8. loading skeletons + richer empty states
  assert.match(api.chatListSkeletonHtml(), /chat-list-skeleton/, "chat list skeleton markup");
  assert.match(api.chatListSkeletonHtml(), /sk-avatar/, "chat list skeleton row");
  assert.match(api.chatListEmptyHtml(), /No chats yet/, "chat list empty card");
  assert.match(api.chatListEmptyHtml(), /empty-list-card/, "chat list empty card class");
  assert.match(api.chatEmptyMessagesHtml(), /No messages yet/, "empty chat card");
  api.showMessagesSkeleton();
  assert.match(messagesEl.innerHTML, /msg-skeleton/, "message skeleton renders into the message list");
  assert.match(api.messageSkeletonHtml(), /msg-skeleton-row mine/, "message skeleton has mine/theirs bubbles");

  console.log("PASS: v164 security polish — copy-protect gates, native screenshot block, scheduled viewer, active devices + sign-out-all, settings declutter, onboarding, web app lock, skeletons + empty states");
})().catch((error) => { console.error(error); process.exit(1); });
