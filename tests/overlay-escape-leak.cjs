"use strict";
// Regression: overlays that add a document-level Escape listener must remove it
// on EVERY close path (button, backdrop click, Escape) — not only when Escape
// itself was pressed. Before the fix, closing the photo preview by clicking the
// backdrop (and the partner moment by pressing a button) left the keydown
// listener attached for the rest of the session.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");

function extract(startText, endText) {
  const start = app.indexOf(startText);
  const end = app.indexOf(endText, start);
  assert(start >= 0 && end > start, "production block found: " + startText);
  return app.slice(start, end);
}

function makeDocumentStub() {
  const docListeners = {};
  function addListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); }
  function removeListener(type, fn) {
    const list = docListeners[type] || [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  function makeNode(tag) {
    const listeners = {};
    const children = [];
    const classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    const node = {
      tagName: String(tag).toUpperCase(),
      className: "", id: "", innerHTML: "", textContent: "", style: {},
      children, listeners, classList, removed: false,
      appendChild(child) { children.push(child); return child; },
      remove() { node.removed = true; },
      setAttribute() {},
      getAttribute() { return null; },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      removeEventListener(type, fn) {
        const list = listeners[type] || [];
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
      },
      fire(type, event) { (listeners[type] || []).slice().forEach((fn) => fn(event || {})); },
      querySelector() { return null; },
      querySelectorAll() { return []; },
    };
    return node;
  }
  const document = {
    body: {
      children: [],
      appendChild(node) { document.body.children.push(node); return node; },
    },
    docListeners,
    createElement: makeNode,
    addEventListener: addListener,
    removeEventListener: removeListener,
    getElementById() { return null; },
    documentElement: { getAttribute() { return null; } },
  };
  return document;
}

// --- 1. photo lightbox: click-close and Escape-close both unhook Escape ---
const lightboxSource = extract("function openLightbox(src, fullSrc, originalSrc) {", "\n// ---------- add member / leave ----------");

function openLightboxInStub() {
  const document = makeDocumentStub();
  const context = { document };
  vm.createContext(context);
  vm.runInContext(lightboxSource, context);
  context.openLightbox("https://example.test/photo.jpg");
  const backdrop = document.body.children[0];
  assert.ok(backdrop, "the preview backdrop is appended");
  assert.equal((document.docListeners.keydown || []).length, 1, "Escape is wired while the preview is open");
  return { document, backdrop, keydown: document.docListeners.keydown[0] };
}

{
  const { document, backdrop, keydown } = openLightboxInStub();
  keydown({ key: "a" });
  assert.equal(backdrop.removed, false, "other keys leave the preview open");
  backdrop.fire("click");
  assert.equal(backdrop.removed, true, "clicking the backdrop closes the preview");
  assert.equal((document.docListeners.keydown || []).length, 0, "click-closing removes the Escape listener too");
}
{
  const { document, backdrop, keydown } = openLightboxInStub();
  keydown({ key: "Escape" });
  assert.equal(backdrop.removed, true, "Escape closes the preview");
  assert.equal((document.docListeners.keydown || []).length, 0, "Escape-closing removes its listener");
}

// --- 2. partner-tag moment: every close path unhooks Escape, and a second
//        click during the fade cannot restart the dismissal ---
const partnerSource = extract("let partnerMomentShown = false;", "\n// ---------- manage users panel");

function runPartnerMoment(closeVia) {
  const document = makeDocumentStub();
  const timers = [];
  const stored = new Map();
  function makeBackdrop() {
    const backdrop = document.createElement("div");
    const okBtn = document.createElement("button");
    const loveBtn = document.createElement("button");
    backdrop.querySelector = (sel) => (sel === "#partner-moment-ok" ? okBtn : sel === "#partner-moment-love" ? loveBtn : null);
    backdrop.okBtn = okBtn;
    backdrop.loveBtn = loveBtn;
    return backdrop;
  }
  const context = {
    document,
    window: {},
    localStorage: { setItem: (k, v) => stored.set(k, v), getItem: (k) => (stored.has(k) ? stored.get(k) : null) },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    Array, Object, String, Math, Date,
    myKey: () => "wife",
    partnerTaggedBy: () => "boss",
    partnerTaggerName: () => "Arifin",
    safeStorageGet: () => null,
    escapeHtml: (t) => String(t || ""),
    acceptSweetheartTheme: () => {},
    declineSweetheartTheme: () => {},
    lastConfettiAt: 0,
  };
  vm.createContext(context);
  vm.runInContext(partnerSource, context);
  // Replace the generic createElement so querySelector resolves the two buttons.
  const originalCreate = document.createElement;
  context.document.createElement = (tag) => {
    if (tag === "div" && !context.__made) { context.__made = true; return makeBackdrop(); }
    return originalCreate(tag);
  };
  context.maybeShowPartnerTagMoment();
  const backdrop = document.body.children[0];
  assert.ok(backdrop, "the moment backdrop is appended");
  assert.equal((document.docListeners.keydown || []).length, 1, "Escape is wired while the moment is open");

  if (closeVia === "ok") backdrop.okBtn.fire("click");
  else if (closeVia === "backdrop") backdrop.fire("click", { target: backdrop });
  else (document.docListeners.keydown || []).slice().forEach((fn) => fn({ key: "Escape" }));

  assert.equal((document.docListeners.keydown || []).length, 0, "closing via " + closeVia + " unhooks Escape");
  assert.equal(stored.get("betachat-partner-tag-seen-boss"), "1", "closing remembers the moment was seen");
  assert.equal(backdrop.classList && backdrop.className, "modal-backdrop partner-moment-backdrop", "class is tracked through classList");

  // A second close attempt during the fade must not schedule another removal.
  const before = timers.length;
  backdrop.fire("click", { target: backdrop });
  assert.equal(timers.length, before, "a repeat click during the fade does not restart dismissal");
  return { timers };
}

runPartnerMoment("ok");
runPartnerMoment("backdrop");
runPartnerMoment("escape");

// Static guard rails so a future refactor keeps the single close path.
assert.match(app, /function onKey\(ev\) \{[\s\S]*?if \(ev\.key === "Escape"\) close\(\);/, "lightbox Escape path calls the shared close()");
assert.match(app, /document\.removeEventListener\("keydown", onKey\);\s*\n\s*\};\s*\n\s*function onKey/, "lightbox close() unhooks the Escape listener");
assert.match(app, /backdrop\.addEventListener\("click", \(ev\) => \{[\s\S]*?close\(\); \}\);/,
  "lightbox click handler and Escape share one close() that unhooks the listener");
assert.match(app, /dismissed = true;\s*\n\s*document\.removeEventListener\("keydown", onEsc\);/,
  "partner moment dismiss unhooks Escape before fading out");

console.log("PASS: photo preview removes its Escape listener whether closed by click or Escape");
console.log("PASS: partner moment removes its Escape listener on OK, backdrop click, and Escape");
console.log("PASS: a repeat close during the fade does not restart dismissal");
