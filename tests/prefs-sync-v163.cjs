"use strict";

// v163: multi-device preference sync (userPrefs/<myKey>).
// The userPrefs Firebase rule is deployed separately; this suite proves the client
// sync logic: what is collected, size guard, first-sync merge, stale-key removal
// (including keeping custom wallpapers local), and the rule file itself.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const rules = JSON.parse(fs.readFileSync(path.join(root, "database.rules.json"), "utf8"));

const start = app.indexOf("const SYNC_PREF_PREFIXES = [");
const end = app.indexOf("// ---------- polls (groups only) ----------", start);
assert.ok(start >= 0 && end > start, "sync block exists in js/app.js");
const syncSource = app.slice(start, end);

// ---------- static gates ----------
assert.match(syncSource, /const PREFS_SYNC_MAX_CHARS = 45000;/, "sync size guard constant");
assert.match(syncSource, /if \(k\.indexOf\("wallpaper_"\) === 0\)/, "custom wallpapers handled specially");
assert.match(syncSource, /Object\.prototype\.hasOwnProperty\.call\(obj, k\)/, "stale remote-removed keys are detected");
assert.match(syncSource, /prefsSyncInitialized/, "first remote value is merged once");
assert.match(syncSource, /db\.ref\("userPrefs\/" \+ myKey\(\)\)\.set\(JSON\.stringify\(collectSyncPrefs\(\)\)\)/, "sync writes JSON string to userPrefs/<myKey>");
assert.match(syncSource, /ref\.on\("value", \(snap\) => \{/, "sync listens for remote changes");
assert.match(syncSource, /applyWallpaper\(activeChatCode\); refreshChatSettingsPanel\(\); refreshChatBanners\(\);/, "remote prefs refresh active chat UI");

const userPrefs = rules.rules && rules.rules.userPrefs;
assert.ok(userPrefs && userPrefs.$key, "database.rules.json has userPrefs/$key");
assert.equal(userPrefs[".read"], false, "userPrefs root is not world-readable");
assert.equal(userPrefs[".write"], false, "userPrefs root is not world-writable");
assert.match(userPrefs.$key[".read"], /root\.child\('uids'\)\.child\(auth\.uid\)\.val\(\) === \$key/, "read is restricted to the owning uid");
assert.match(userPrefs.$key[".write"], /auth != null && root\.child\('uids'\)\.child\(auth\.uid\)\.val\(\) === \$key/, "write is restricted to the owning uid");
assert.match(userPrefs.$key[".validate"], /newData\.isString\(\) && newData\.val\(\)\.length <= 200000/, "validate allows the synced JSON string up to 200000 chars");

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

const local = new FakeStorage();
let timerSeq = 0;
const timers = new Map();
const writes = [];
let remoteCb = null;
let remoteRefPath = null;
const ctx = {
  localStorage: local,
  Storage: FakeStorage,
  window: { addEventListener: () => {} },
  document: { addEventListener: () => {}, visibilityState: "visible" },
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: (fn) => { const id = ++timerSeq; timers.set(id, fn); return id; },
  clearTimeout: (id) => { timers.delete(id); },
  username: "alice",
  myKey: () => "alice",
  db: {
    ref(p) {
      return {
        set(v) { writes.push({ path: p, value: v }); return Promise.resolve(); },
        on(ev, cb) { remoteRefPath = p; remoteCb = cb; },
      };
    },
  },
  renderChatList: () => { ctx.__calls = (ctx.__calls || 0) + 1; },
  renderFolderFilters: () => {},
  applyDisplayPrefs: () => {},
  refreshMuteChatUi: () => {},
  activeChatCode: "",
  applyWallpaper: () => {},
  refreshChatSettingsPanel: () => {},
  refreshChatBanners: () => {},
  console,
};
ctx.window.localStorage = local;
vm.createContext(ctx);
vm.runInContext(syncSource + "\nthis.__api = { collectSyncPrefs, applyRemotePrefs, schedulePrefsSync, startPrefsSync, syncablePrefKey, PREFS_SYNC_MAX_CHARS };", ctx);
const api = ctx.__api;
const flushTimers = () => { const fns = Array.from(timers.values()); timers.clear(); fns.forEach((fn) => fn()); };

// 1. collectSyncPrefs: only synced keys, theme wallpapers only (no base64 custom images), no non-sync keys
local.clear();
local.setItem("betachat-pinned-alice", JSON.stringify(["g1"]));
local.setItem("betachat-theme", "dark");
local.setItem("wallpaper_g1", JSON.stringify({ type: "theme", value: "theme-3" }));
local.setItem("wallpaper_g2", JSON.stringify({ type: "custom", value: "data:image/jpeg;base64," + "A".repeat(800000), zoom: 120, pos: "top" }));
local.setItem("betachat-unrelated-key", "keep-me-local");
local.setItem("wallpaper_broken", "not-json");
const collected = api.collectSyncPrefs();
assert.deepEqual(Object.keys(collected).sort(), ["betachat-pinned-alice", "betachat-theme", "wallpaper_g1"]);
assert.equal(collected["wallpaper_g1"], JSON.stringify({ type: "theme", value: "theme-3" }), "preset wallpaper value is synced verbatim");
assert.ok(!("wallpaper_g2" in collected), "custom base64 wallpaper stays device-local");

// 2. size guard keeps the JSON under PREFS_SYNC_MAX_CHARS by dropping the largest values
local.setItem("betachat-hidden-chats-alice", JSON.stringify(Array.from({ length: 4000 }, (_, i) => "chat-" + i)));
local.setItem("betachat-compact-list", "true");
const big = api.collectSyncPrefs();
assert.ok(JSON.stringify(big).length <= api.PREFS_SYNC_MAX_CHARS, "synced JSON stays under the size guard");
assert.equal(big["betachat-compact-list"], "true", "small prefs survive the trim");
assert.ok(!("betachat-hidden-chats-alice" in big), "the oversized value is the one dropped");
local.removeItem("betachat-hidden-chats-alice");

// 3. schedulePrefsSync debounces then writes the collected JSON string to userPrefs/<myKey>
local.clear();
local.setItem("betachat-theme", "light");
local.setItem("betachat-pinned-alice", JSON.stringify(["g2"]));
writes.length = 0;
api.schedulePrefsSync();
assert.equal(writes.length, 0, "write is debounced");
flushTimers();
assert.equal(writes.length, 1, "one write after the debounce");
assert.equal(writes[0].path, "userPrefs/alice");
assert.equal(typeof writes[0].value, "string", "value is a JSON string (matches the rule validate)");
assert.deepEqual(JSON.parse(writes[0].value), { "betachat-theme": "light", "betachat-pinned-alice": JSON.stringify(["g2"]) });

// 4. startPrefsSync: listens on userPrefs/<myKey>; first remote value merges local-only keys
writes.length = 0;
api.startPrefsSync();
assert.equal(remoteRefPath, "userPrefs/alice");
assert.equal(typeof remoteCb, "function");
const remoteFirst = { "betachat-theme": "dark", "betachat-folders-alice": JSON.stringify([{ id: "f1", name: "School" }]) };
remoteCb({ val: () => JSON.stringify(remoteFirst) });
assert.equal(local.getItem("betachat-theme"), "dark", "remote value applied on first sync");
assert.equal(local.getItem("betachat-pinned-alice"), JSON.stringify(["g2"]), "local-only setting kept by the first-sync merge");
flushTimers();
assert.equal(writes.length, 1, "merged state pushed back once");
const merged = JSON.parse(writes[0].value);
assert.equal(merged["betachat-pinned-alice"], JSON.stringify(["g2"]));
assert.equal(merged["betachat-folders-alice"], JSON.stringify([{ id: "f1", name: "School" }]));

// 5. later remote values are authoritative: removed prefs disappear locally, custom wallpapers + non-sync keys stay
local.setItem("wallpaper_g2", JSON.stringify({ type: "custom", value: "data:image/jpeg;base64,AAAA", zoom: 100, pos: "center" }));
local.setItem("betachat-unrelated-key", "local-only");
flushTimers(); // drain the timer scheduled by the manual setItem above (not part of the remote apply)
writes.length = 0;
remoteCb({ val: () => JSON.stringify({ "betachat-theme": "light", "betachat-compact-list": "true" }) });
assert.equal(local.getItem("betachat-theme"), "light", "later remote value applied");
assert.equal(local.getItem("betachat-compact-list"), "true", "new remote pref applied");
assert.equal(local.getItem("betachat-pinned-alice"), null, "pref removed remotely is removed locally");
assert.equal(local.getItem("betachat-folders-alice"), null, "removed folder pref cleared locally");
assert.ok(local.getItem("wallpaper_g2"), "custom wallpaper is not deleted by remote sync");
assert.equal(local.getItem("betachat-unrelated-key"), "local-only", "non-sync keys are untouched");
assert.equal(writes.length, 0, "applying remote prefs does not echo a write back");
flushTimers();
assert.equal(writes.length, 0, "no echo write after the remote apply (applyingRemotePrefs guard)");

// 6. remote null on a fresh account triggers a push of this device's prefs
local.clear();
local.setItem("betachat-theme", "dark");
const fresh = new FakeStorage();
ctx.localStorage = fresh;
// wrappers compare `this === localStorage`, so point the patched storage at the fresh instance via a second VM run
const ctx2 = Object.assign({}, ctx, { localStorage: fresh, Storage: FakeStorage, username: "bob", myKey: () => "bob", activeChatCode: "" });
ctx2.window = { addEventListener: () => {} };
ctx2.window.localStorage = fresh;
ctx2.db = { ref(p) { return { set(v) { writes.push({ path: p, value: v }); return Promise.resolve(); }, on(ev, cb) { remoteCb = cb; } }; } };
vm.createContext(ctx2);
vm.runInContext(syncSource + "\nthis.__api2 = { schedulePrefsSync, startPrefsSync };", ctx2);
fresh.setItem("betachat-theme", "dark");
flushTimers(); // drain any timer left from the first VM's storage wrapper
writes.length = 0;
ctx2.__api2.startPrefsSync();
remoteCb({ val: () => null });
flushTimers();
assert.equal(writes.length, 1, "fresh remote node pushes local prefs");
assert.equal(writes[0].path, "userPrefs/bob");
assert.equal(JSON.parse(writes[0].value)["betachat-theme"], "dark");

console.log("PASS: v163 prefs sync — collection/size guard, first-sync merge, stale-key removal, custom wallpaper stays local, no echo write, userPrefs rule gates");
