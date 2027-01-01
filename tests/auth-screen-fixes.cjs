"use strict";

// Regression checks for the auth-screen fixes:
//  - desktop hero doodles never overlap the welcome copy; the two-column hero
//    only appears when there is room for it (>= 1024px)
//  - "Forgot password?" link has a comfortable target and panes move focus
//  - signup validation reports every invalid field at once, focuses the first,
//    and clears each field independently once it becomes valid

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const html = read("index.html");
const style = read("css/style.css");
const theme = read("css/theme.css");
const app = read("js/app.js");

let checks = 0;
function check(name, fn) {
  try { fn(); checks++; } catch (err) { console.error("FAIL: " + name); throw err; }
}

// ---- layout CSS ----
check("doodles sit in the empty top-right corner of the hero, not over the paragraph", () => {
  assert.match(style, /\.auth-doodles \{[^}]*\btop: 0;[^}]*\bright: 0;/, "doodles anchored top-right");
  assert.doesNotMatch(style, /\.auth-doodles \{[^}]*\bbottom: 23%/, "old bottom: 23% overlap placement removed");
});
check("single-column login layout applies below 1024px in both stylesheets", () => {
  assert.match(style, /@media \(max-width: 1023px\) \{\s*#screen-login\.screen\.centered \{ align-items: flex-start; overflow-y: auto; padding: 25px 17px 40px; \}/);
  assert.match(style, /@media \(max-width: 1023px\) \{ #screen-login \.auth-card-heading \{ min-height:86px; \} \}/);
  assert.match(theme, /@media \(max-width: 1023px\) \{\s*html\[data-theme\] #screen-login\.screen\.centered \{ padding: 28px 18px 40px; \}/);
  assert.match(theme, /@media \(max-width: 1023px\) \{\s*html\[data-theme\] #screen-login\.signup-mode \.auth-mobile-brand/);
  assert.match(theme, /@media \(min-width: 1024px\) and \(max-height: 760px\)/);
  assert.doesNotMatch(style, /@media \(max-width:\s*780px\)\s*\{\s*#screen-login/);
  assert.doesNotMatch(theme, /@media \(max-width:\s*780px\)\s*\{\s*html\[data-theme\] #screen-login\.screen\.centered/);
});
check("forgot-password link has a 24px+ target on every pointer type", () => {
  assert.match(style, /\.forgot-password-link a \{ display: inline-block; padding: 6px 8px;/);
});
check("icon inputs center their icon on the field (wrapper owns the bottom gap)", () => {
  assert.match(style, /\.input-icon-field \{ position: relative; margin-bottom: 11px; \}/);
  assert.match(style, /\.input-icon-field \.input \{ padding-left: 42px !important; margin-bottom: 0 !important; \}/);
  assert.match(style, /#screen-login \.auth-divider \{ color: #91a7a0; margin: 16px 0; \}/);
});
check("Google accounts can set an account password from Settings", () => {
  assert.ok(html.includes('id="account-password-btn"'));
  assert.ok(html.includes('id="modal-account-password-backdrop"'));
  assert.match(app, /function refreshAccountPasswordRow\(\)/);
  assert.match(app, /const show = !!user && googleUser;/);
  assert.match(app, /linkWithCredential\(firebase\.auth\.EmailAuthProvider\.credential\(user\.email, pw\)\)/);
  assert.match(app, /user\.updatePassword\(pw\)/);
});
check("password fields show a Caps Lock hint", () => {
  assert.ok(html.includes('id="signin-caps-hint"'));
  assert.ok(html.includes('id="signup-caps-hint"'));
  assert.ok(html.includes('id="account-password-caps-hint"'));
  assert.match(app, /function wireCapsLockHint\(input, hint\)/);
  assert.match(app, /window\.matchMedia\("\(pointer: fine\)"\)\.matches\) return;/);
  assert.match(app, /wireCapsLockHint\(signinPassword, el\("signin-caps-hint"\)\)/);
  assert.match(app, /wireCapsLockHint\(accountPasswordNew, accountPasswordCapsHint\)/);
});
check("v180 polish: remember username, password feedback, clear cache, message id copy", () => {
  assert.ok(html.includes('id="remember-username"'));
  assert.ok(html.includes('id="account-password-strength"'));
  assert.ok(html.includes('id="account-password-match"'));
  assert.ok(html.includes('id="clear-cache-reload-btn"'));
  assert.match(app, /function loadRememberedUsername\(\)/);
  assert.match(app, /function saveRememberedUsername\(\)/);
  assert.match(app, /function updateAccountPasswordFeedback\(\)/);
  assert.match(app, /function clearAppCacheAndReload\(\)/);
  assert.match(app, /msg-info-copy-id/);
});

// ---- forgot-password focus + live region ----
check("forgot-success is announced and reset-password panes move focus to the right field", () => {
  assert.match(html, /id="forgot-success"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(app, /authPaneForgot\.classList\.remove\("hidden"\);\s*forgotUsername\.focus\(\);/);
  assert.match(app, /authPaneSignin\.classList\.remove\("hidden"\);\s*signinUsername\.focus\(\);/);
  assert.match(app, /forgotUsername\.addEventListener\("input", \(\) => forgotSuccess\.classList\.add\("hidden"\)\);/);
});

// ---- signup multi-field validation (runs the real source) ----
const source = app.slice(app.indexOf("function showSignupFieldError("), app.indexOf("// ---------- Google sign-in ----------"));
assert.ok(source.includes("function doSignUp()"), "extracted signup validation source");

function makeField(id) {
  return {
    id, value: "", attrs: {}, focused: false, handlers: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
    getAttribute(k) { return this.attrs[k] || null; },
    focus() { this.focused = true; },
    addEventListener(type, fn) { this.handlers[type] = fn; },
  };
}
const fields = { "signup-username": makeField("signup-username"), "signup-email": makeField("signup-email"), "signup-password": makeField("signup-password") };
const errorEls = { "signup-username-error": { textContent: "" }, "signup-email-error": { textContent: "" }, "signup-password-error": { textContent: "" } };
let firebaseCalls = 0;
const signupContext = {
  signupBtn: { disabled: false, textContent: "Create account" },
  googleSigninBtn: { disabled: false },
  authFlowInProgress: false, authRequestInProgress: false, authRestorationInProgress: false,
  signupUsername: fields["signup-username"], signupEmail: fields["signup-email"], signupPassword: fields["signup-password"],
  signupError: { textContent: "" },
  el(id) { return fields[id] || errorEls[id] || null; },
  RESERVED_USERNAMES: ["admin"], PROTECTED_USERNAMES: ["betaowner"],
  keyFor(name) { return String(name).trim().toLowerCase(); },
  firebase: { auth() { firebaseCalls++; throw new Error("must not reach firebase for invalid input"); } },
  syncAuthControlState() {},
  setupAccount() { throw new Error("must not run"); },
  accountSetupMessage() { return "setup failed"; },
  showApp() {},
  username: "", hadAuthenticatedSession: false,
};
vm.runInNewContext(source, signupContext);
const run = (username, email, password) => {
  signupContext.signupUsername.value = username;
  signupContext.signupEmail.value = email;
  signupContext.signupPassword.value = password;
  for (const f of Object.values(fields)) f.focused = false;
  signupContext.doSignUp();
};
const err = (id) => errorEls[id + "-error"].textContent;

check("empty submit reports all three fields and focuses the first invalid one", () => {
  run("", "", "");
  assert.equal(err("signup-username"), "Choose a username.");
  assert.match(err("signup-email"), /^Enter a valid email/);
  assert.equal(err("signup-password"), "Password must be at least 6 characters.");
  for (const id of Object.keys(fields)) assert.equal(fields[id].attrs["aria-invalid"], "true", id + " invalid");
  assert.equal(fields["signup-username"].focused, true);
  assert.equal(fields["signup-email"].focused, false);
  assert.equal(fields["signup-password"].focused, false);
  assert.equal(signupContext.signupError.textContent, "");
  assert.equal(firebaseCalls, 0);
});

check("multiple invalid values show every message at once instead of stopping at the first", () => {
  run("a", "not-an-email", "123");
  assert.match(err("signup-username"), /Use 2–24 letters/);
  assert.match(err("signup-email"), /^Enter a valid email/);
  assert.equal(err("signup-password"), "Password must be at least 6 characters.");
  assert.equal(firebaseCalls, 0);
});

check("correcting one field clears only its own error", () => {
  signupContext.signupUsername.value = "arifin";
  fields["signup-username"].handlers.input();
  assert.equal(err("signup-username"), "");
  assert.equal(fields["signup-username"].attrs["aria-invalid"], undefined);
  assert.match(err("signup-email"), /^Enter a valid email/);
  assert.equal(err("signup-password"), "Password must be at least 6 characters.");
  assert.equal(fields["signup-email"].attrs["aria-invalid"], "true");
  assert.equal(fields["signup-password"].attrs["aria-invalid"], "true");

  signupContext.signupEmail.value = "arifin@example.com";
  fields["signup-email"].handlers.input();
  assert.equal(err("signup-email"), "");
  assert.equal(fields["signup-email"].attrs["aria-invalid"], undefined);
  assert.equal(err("signup-password"), "Password must be at least 6 characters.", "password stays flagged");

  signupContext.signupPassword.value = "secret1";
  fields["signup-password"].handlers.input();
  assert.equal(err("signup-password"), "");
  assert.equal(fields["signup-password"].attrs["aria-invalid"], undefined);
});

check("reserved username still reports alongside a bad email", () => {
  run("admin", "bad", "secret1");
  assert.equal(err("signup-username"), "That username is reserved.");
  assert.match(err("signup-email"), /^Enter a valid email/);
  assert.equal(err("signup-password"), "");
  assert.equal(fields["signup-username"].attrs["aria-invalid"], "true");
  assert.equal(fields["signup-username"].focused, true);
});

console.log(`PASS: auth-screen fixes -> ${checks} checks (hero layout, forgot focus/target, multi-field signup validation)`);
