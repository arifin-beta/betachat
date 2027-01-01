"use strict";
// v148 "Speed & Safety":
//  1. lightbox opens on the cached preview, shows a spinner, swaps in the 1600px
//     Cloudinary variant, keeps the preview on error, and offers "Open original"
//  2. heavy assets (QR library, owner dashboard, admin dashboard, owner CSS) are
//     loaded on demand instead of blocking first paint / precached by the SW
//  3. in-app "Report a problem" diagnostics include version/device/screen/recent
//     errors and never message text, usernames or chat codes
//  4. enforced CSP + baseline security headers (also covered by static-cache-policy)

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const app = read("js/app.js");
const html = read("index.html");
const sw = read("sw.js");
const worker = read("_worker.js");
const ownerUi = read("js/owner-ui.js");
const styleCss = read("css/style.css");

function extract(startText, endText) {
  const start = app.indexOf(startText);
  const end = app.indexOf(endText, start);
  assert(start >= 0 && end > start, "production block found: " + startText);
  return app.slice(start, end);
}

// ---------- 1. lightbox (BUG-020) ----------
assert.match(app, /full: "c_limit,w_1600,h_1600,q_auto,f_auto"/, "cloud variants include the 1600px lightbox variant");
assert.match(app, /const imgFull = safeImageSrc\(m\.image, "full"\);/,
  "image bubble full src uses the 1600px cloud variant, not the raw original");
assert.match(app, /data-full="\$\{imgFull\}" data-original="\$\{imgOriginal\}"/,
  "image bubble exposes the full variant and the original separately");
assert.match(app, /openLightbox\(imgEl\.currentSrc \|\| imgEl\.src, imgEl\.dataset\.full \|\| imgEl\.src, imgEl\.dataset\.original \|\| ""\)/,
  "lightbox click passes the cached preview, the 1600px variant and the original");

const lightboxSource = extract("function openLightbox(src, fullSrc, originalSrc) {", "\n// ---------- add member / leave ----------");

function makeNode(tag, registry) {
  const classes = new Set();
  const listeners = {};
  const node = {
    tagName: String(tag).toUpperCase(),
    className: "", id: "", src: "", href: "", target: "", rel: "", alt: "", textContent: "", style: {},
    children: [], parentNode: null, removed: false,
    classList: {
      add(c) { classes.add(c); node.className = [...classes].join(" "); },
      remove(c) { classes.delete(c); node.className = [...classes].join(" "); },
      toggle(c, on) { on ? classes.add(c) : classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    appendChild(child) { child.parentNode = node; node.children.push(child); return child; },
    remove() {
      node.removed = true;
      if (node.parentNode) {
        const list = node.parentNode.children;
        const i = list.indexOf(node);
        if (i >= 0) list.splice(i, 1);
        node.parentNode = null;
      }
    },
    setAttribute(name, value) { node[name] = value; },
    getAttribute(name) { return node[name] || null; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      const list = listeners[type] || [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    fire(type, ev) { (listeners[type] || []).slice().forEach((fn) => fn(ev || {})); },
  };
  if (registry) registry.push(node);
  return node;
}

function runLightbox() {
  const docListeners = {};
  const made = [];
  const document = {
    head: { children: [] },
    body: { children: [], appendChild(node) { document.body.children.push(node); return node; } },
    createElement(tag) { return makeNode(tag, made); },
    addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      const list = docListeners[type] || [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
  };
  const images = [];
  const timers = [];
  class FakeImage {
    constructor() { this.decoding = ""; this.src = ""; images.push(this); }
  }
  const context = {
    document,
    Image: FakeImage,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: (id) => { const t = timers[id - 1]; if (t) t.cleared = true; },
    String, Object, Array, Date, Math,
  };
  vm.createContext(context);
  vm.runInContext(lightboxSource, context);
  return { context, document, made, images, timers, docListeners };
}

{
  const { context, document, made, images, timers, docListeners } = runLightbox();
  const preview = "https://res.cloudinary.com/demo/image/upload/c_limit,w_900,h_900,q_auto,f_auto/v1/photo.jpg";
  const full = "https://res.cloudinary.com/demo/image/upload/c_limit,w_1600,h_1600,q_auto,f_auto/v1/photo.jpg";
  const original = "https://res.cloudinary.com/demo/image/upload/v1/photo.jpg";
  context.openLightbox(preview, full, original);
  const backdrop = document.body.children[0];
  assert.ok(backdrop, "lightbox backdrop is appended");
  const stage = backdrop.children.find((n) => n.className === "lightbox-stage");
  assert.ok(stage, "lightbox has a stage wrapper");
  const spinner = stage.children.find((n) => n.className === "lightbox-spinner");
  const img = stage.children.find((n) => n.tagName === "IMG");
  assert.ok(spinner && img, "stage holds the spinner and preview image");
  assert.equal(img.src, preview, "the cached preview is shown first");
  assert.equal(spinner.removed, false, "spinner shows while the full variant loads");
  assert.equal(images.length, 1, "one background loader is created for the full variant");
  assert.equal(images[0].src, full, "the loader requests the 1600px variant, not the original");
  const link = backdrop.children.find((n) => n.className === "lightbox-original");
  assert.ok(link, "Open original link is offered");
  assert.equal(link.href, original, "Open original points at the full upload");
  assert.equal(link.target, "_blank");
  assert.match(link.rel, /noopener/);
  assert.equal((docListeners.keydown || []).length, 1, "Escape wired while open");
  assert.equal(timers.length, 1, "a slow-network fallback timer is armed");

  images[0].onload();
  assert.equal(img.src, full, "full variant replaces the preview when loaded");
  assert.equal(spinner.removed, true, "spinner is removed after the swap");
  assert.equal(stage.classList.contains("is-loaded"), true, "stage is marked loaded");
  assert.equal(timers[0].cleared, true, "fallback timer is cleared on success");

  backdrop.fire("click");
  assert.equal(backdrop.removed, true, "backdrop click closes");
  assert.equal((docListeners.keydown || []).length, 0, "close removes the Escape listener");
  assert.equal(timers[0].cleared, true, "close leaves no timer behind");
}
{
  const { context, document, made, images, timers } = runLightbox();
  context.openLightbox("https://example.test/preview.jpg", "https://example.test/full.jpg", "https://example.test/original.jpg");
  const backdrop = document.body.children[0];
  const stage = backdrop.children.find((n) => n.className === "lightbox-stage");
  const spinner = stage.children.find((n) => n.className === "lightbox-spinner");
  const img = stage.children.find((n) => n.tagName === "IMG");
  images[0].onerror();
  assert.equal(img.src, "https://example.test/preview.jpg", "failed full load keeps the preview visible");
  assert.equal(spinner.removed, true, "failed full load still hides the spinner");
  assert.equal(timers[0].cleared, true, "failed load clears the fallback timer");
}
assert.match(styleCss, /\.lightbox-spinner\s*\{[^}]*animation:\s*lightbox-spin/, "spinner CSS exists");
assert.match(styleCss, /@keyframes lightbox-spin/, "spinner keyframes exist");
assert.match(styleCss, /\.lightbox-original\s*\{/, "Open original link styling exists");
assert.match(styleCss, /@media \(prefers-reduced-motion: reduce\) \{ \.lightbox-spinner/, "spinner respects reduced motion");

// ---------- 2. on-demand heavy assets ----------
assert.equal(/<(?:script|link)\b[^>]*(?:qrcode-lib|owner-ui|admin-ui|owner-dashboard\.css)/.test(html), false,
  "index.html no longer blocks on QR / owner / admin scripts or owner CSS");
assert.match(html, /<script defer src="js\/app\.js\?v=187\.0\.0"><\/script>/, "core app script still loads upfront (deferred)");
for (const fn of ["loadScriptOnce", "loadStyleOnce", "ensureOwnerUi", "ensureAdminUi", "ensureQrLib"]) {
  assert.match(app, new RegExp(`function ${fn}\\(`), `${fn} exists in app.js`);
}
assert.match(app, /loadScriptOnce\("js\/owner-ui\.js\?v=" \+ BETACHAT_VERSION/, "owner UI loads versioned on demand");
assert.match(app, /loadStyleOnce\("css\/owner-dashboard\.css\?v=" \+ BETACHAT_VERSION/, "owner CSS loads versioned on demand");
assert.match(app, /loadScriptOnce\("js\/admin-ui\.js\?v=" \+ BETACHAT_VERSION/, "admin UI loads versioned on demand");
assert.match(app, /loadScriptOnce\("js\/qrcode-lib\.js\?v=" \+ BETACHAT_VERSION/, "QR library loads versioned on demand");
assert.match(ownerUi, /window\.__betachatOwnerUiReady = true;/, "owner UI marks itself ready for the loader");
assert.match(app, /const BETACHAT_VERSION = "187\.0\.0";/, "app carries the release version for lazy URLs");
assert.match(app, /ownerDashboardBtn\.addEventListener\("click", \(\) => \{[\s\S]*?ensureOwnerUi\(\)\.then/, "owner dashboard loads its presenter before opening");
assert.match(app, /adminDashboardBtn\.addEventListener\("click", \(\) => \{[\s\S]*?ensureAdminUi\(\)\.then/, "admin dashboard loads its script on first click");
assert.match(app, /function openQrModal\(title, link\) \{[\s\S]*?ensureQrLib\(\)\.then/, "QR modal fetches its library on first open");

const shellBlock = sw.match(/const SHELL_URLS = \[([\s\S]*?)\];/)[1];
for (const lazy of ["qrcode-lib.js", "owner-ui.js", "admin-ui.js", "owner-dashboard.css"]) {
  assert.equal(shellBlock.includes(lazy), false, `service worker no longer precaches ${lazy}`);
}
assert.match(sw, /network-first|Everything else \(HTML, JS, CSS, manifest\): network-first, cache fallback\./,
  "service worker still caches on-demand assets at runtime");

// ---------- 3. in-app diagnostics ----------
assert.match(html, /<button id="report-problem-btn" class="chat-settings-row"[^>]*>[\s\S]*?Report a problem[\s\S]*?Copy diagnostics/,
  "Settings → About has the Report a problem row");
const diagStart = html.indexOf('<div class="chat-settings-list settings-about">');
const diagSection = html.slice(diagStart, html.indexOf("</div>", html.indexOf("about-github-link", diagStart)));
assert.ok(diagStart >= 0 && diagSection.includes('id="report-problem-btn"'), "Report a problem lives inside the About section");
for (const hook of ['window.addEventListener("error"', 'window.addEventListener("unhandledrejection"', "console.error = function", "const diagErrors = [];"]) {
  assert.ok(app.includes(hook), `error capture present: ${hook}`);
}
assert.match(app, /const reportProblemBtn = el\("report-problem-btn"\);[\s\S]*?reportProblemBtn\.addEventListener\("click", reportProblem\);/, "diagnostics button is wired");

const diagSource = extract("function buildDiagnosticsReport() {", "\nfunction reportProblem() {");
{
  const context = {
    BETACHAT_RELEASE: "v187",
    BETACHAT_VERSION: "187.0.0",
    diagErrors: ["12:00:00 console: TypeError: boom (app.js:42)"],
    navigator: { userAgent: "TestAgent/1.0", platform: "TestOS", language: "en-GB", onLine: true, serviceWorker: { controller: {} } },
    window: { matchMedia: () => ({ matches: false }), screen: { width: 390, height: 844 }, devicePixelRatio: 2 },
    screenApp: { classList: { contains: () => false } },
    activeChatCode: "SECRETCHATCODE123",
  };
  vm.createContext(context);
  vm.runInContext(diagSource, context);
  const report = context.buildDiagnosticsReport();
  assert.match(report, /^BetaChat diagnostics/);
  assert.match(report, /Version: v187 \(web 187\.0\.0\)/, "report carries the version");
  assert.match(report, /Shell cache: betachat-shell-v187 · service worker active/, "report carries shell cache + SW state");
  assert.match(report, /Device: TestAgent\/1\.0/, "report carries device/user-agent");
  assert.match(report, /Platform: TestOS · 390×844 @2x · browser/, "report carries platform and screen size");
  assert.match(report, /Screen: chat open/, "report names the coarse current screen");
  assert.match(report, /Recent errors \(1\):\n- 12:00:00 console: TypeError: boom/, "report includes recent technical errors");
  assert.equal(report.includes("SECRETCHATCODE123"), false, "chat codes never appear in diagnostics");
}
assert.equal(/\blastRenderedMsgs\b|\bm\.text\b|\.textContent\b|\busername\b/.test(diagSource), false, "diagnostics never read message text or usernames");

// ---------- 4. CSP allowlist sanity (headers are asserted in static-cache-policy) ----------
const cspLine = worker.match(/const CONTENT_SECURITY_POLICY = \[([\s\S]*?)\]\.join\("; "\);/);
assert.ok(cspLine, "worker defines an enforced CSP constant");
const csp = cspLine[1];
for (const origin of [
  "https://www.gstatic.com", "https://fonts.googleapis.com", "https://fonts.gstatic.com",
  "https://*.googleapis.com", "https://*.firebaseio.com", "wss://*.firebaseio.com",
  "https://*.firebaseapp.com", "https://api.cloudinary.com", "https://res.cloudinary.com",
  "https://accounts.google.com", "https://www.google.com/recaptcha/",
]) {
  assert.ok(csp.includes(origin), `CSP allows ${origin}`);
}
assert.match(csp, /style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/, "inline styles allowed for JS-set styles, Google Fonts allowed");
assert.equal(/unsafe-eval|unsafe-inline[^"]*script/.test(csp), false, "CSP never allows eval or inline scripts");
assert.match(worker, /"strict-transport-security"/, "worker sends HSTS");
assert.match(worker, /"x-content-type-options": "nosniff"/, "worker sends nosniff");
assert.match(worker, /"referrer-policy": "strict-origin-when-cross-origin"/, "worker sends Referrer-Policy");
assert.match(worker, /"permissions-policy": "[^"]*microphone=\(self\)/, "worker sends Permissions-Policy allowing self microphone");
assert.equal(worker.includes("content-security-policy-report-only"), false, "worker no longer sends a report-only-only CSP");

console.log("PASS: lightbox preview + spinner + 1600px swap + error fallback + Open original (BUG-020)");
console.log("PASS: QR / owner / admin assets and owner CSS load on demand and stay out of the SW precache");
console.log("PASS: Report a problem diagnostics include version/device/screen/errors without private data");
console.log("PASS: enforced CSP allowlist and baseline security headers are present in _worker.js");
