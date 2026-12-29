"use strict";

// v146: in the Android app the Google button must use the native
// FirebaseAuthentication plugin (account picker) and hand the ID token to the
// Firebase JS SDK; on the website the popup flow stays unchanged.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "css", "theme.css"), "utf8");

const start = app.indexOf("function nativeGoogleAuthPlugin() {");
const end = app.indexOf("function showGoogleUsernamePane() {", start);
assert(start >= 0 && end > start, "native Google sign-in helpers exist in js/app.js");
const source = app.slice(start, end);

function makeHarness({ native, plugin } = {}) {
  const calls = { popup: 0, credential: 0, staticCredential: 0, credentialArg: null, nativeOptions: [], begin: 0, finish: 0 };
  // Real firebase-auth-compat 10.12.2: a GoogleAuthProvider instance has NO
  // credential() method; credential() exists only as a STATIC on the class.
  // (A previous harness mocked an instance method and hid the real regression.)
  const providerInstance = { providerId: "google.com" };
  function GoogleAuthProvider() { return providerInstance; }
  GoogleAuthProvider.credential = (token) => { calls.staticCredential++; return { provider: "google.com", idToken: token }; };
  const auth = {
    signInWithPopup() { calls.popup++; return Promise.resolve({ user: { uid: "web-user" } }); },
    signInWithCredential(cred) { calls.credential++; calls.credentialArg = cred; return Promise.resolve({ user: { uid: "native-user" } }); },
  };
  const authFn = () => auth;
  authFn.GoogleAuthProvider = GoogleAuthProvider;
  const firebase = { auth: authFn };

  let capacitor = undefined;
  if (native) {
    capacitor = {
      isNativePlatform: () => true,
      Plugins: plugin === undefined ? {} : { FirebaseAuthentication: plugin },
    };
  }
  const context = {
    window: capacitor ? { Capacitor: capacitor } : {},
    firebase,
    location: { hostname: "betachat.pages.dev" },
    console: { error() {}, log() {} },
    googleSigninBtn: { disabled: false },
    signinBtn: { disabled: false },
    authFlowInProgress: false,
    authRequestInProgress: false,
    authRestorationInProgress: false,
    signinError: { textContent: "" },
    signupError: { textContent: "" },
    beginAuthRequest() { calls.begin++; },
    finishAuthRequest() { calls.finish++; },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, calls };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

(async () => {
  // 1. Website: unchanged popup flow.
  {
    const { context, calls } = makeHarness({ native: false });
    context.doGoogleSignIn();
    await settle();
    assert.equal(calls.popup, 1, "web keeps firebase.auth().signInWithPopup");
    assert.equal(calls.credential, 0, "web never calls signInWithCredential directly");
    assert.equal(calls.nativeOptions.length, 0, "web never calls the native plugin");
    assert.equal(calls.begin, 1, "web Google sign-in starts an auth request");
    assert.equal(calls.finish, 1, "web Google sign-in releases controls after settling");
  }

  // 2. Android app with the plugin: native account picker, then JS SDK credential.
  {
    const calls = { nativeOptions: [] };
    const harness = makeHarness({ native: true, plugin: {
      signInWithGoogle(options) {
        calls.nativeOptions.push(options);
        return Promise.resolve({ credential: { idToken: "id-token-123" } });
      },
    } });
    harness.context.doGoogleSignIn();
    await settle();
    assert.equal(calls.nativeOptions.length, 1, "native Google sign-in calls signInWithGoogle");
    assert.equal(calls.nativeOptions[0].skipNativeAuth, true, "native call skips native Firebase auth so the JS SDK owns the session");
    assert.equal(harness.calls.popup, 0, "native Google sign-in never opens the blocked popup");
    assert.equal(harness.calls.credential, 1, "native ID token is exchanged through firebase.auth().signInWithCredential");
    assert.equal(harness.calls.staticCredential, 1, "ID token is wrapped with the STATIC GoogleAuthProvider.credential()");
    assert.equal(harness.calls.credentialArg.provider, "google.com", "JS SDK receives the Google credential built from the ID token");
    assert.equal(harness.calls.credentialArg.idToken, "id-token-123", "JS SDK receives the native ID token");
    assert.equal(harness.calls.finish, 1, "native Google sign-in releases controls after settling");
    assert.equal(harness.context.signinError.textContent, "", "successful native Google sign-in shows no error");
  }

  // 3. User cancels the native account picker: silent, controls released.
  {
    const harness = makeHarness({
      native: true,
      plugin: { signInWithGoogle: () => Promise.reject(Object.assign(new Error("cancelled"), { code: "auth/cancelled" })) },
    });
    harness.context.doGoogleSignIn();
    await settle();
    assert.equal(harness.context.signinError.textContent, "", "cancelling the native picker shows no error");
    assert.equal(harness.context.signupError.textContent, "", "cancelling the native picker shows no signup error");
    assert.equal(harness.calls.finish, 1, "cancelling the native picker releases controls");
  }

  // 4. Native picker returns no ID token: honest error, no JS SDK call.
  {
    const harness = makeHarness({
      native: true,
      plugin: { signInWithGoogle: () => Promise.resolve({ credential: {} }) },
    });
    harness.context.doGoogleSignIn();
    await settle();
    assert.equal(harness.calls.credential, 0, "missing ID token never calls signInWithCredential");
    assert.match(harness.context.signinError.textContent, /No Google account was returned on this phone/, "missing ID token explains what to do");
    assert.equal(harness.calls.finish, 1, "missing ID token releases controls");
  }

  // 5. Native plugin missing: the row is not un-hidden (html.native-google only when plugin present).
  {
    const harness = makeHarness({ native: true, plugin: undefined });
    assert.equal(harness.context.nativeGoogleAuthPlugin(), null, "native platform without the plugin reports no native Google auth");
  }

  assert.match(
    source,
    /firebase\.auth\(\)\.signInWithCredential\(firebase\.auth\.GoogleAuthProvider\.credential\(idToken\)\)/,
    "native Google sign-in wraps the ID token with the static GoogleAuthProvider.credential()"
  );
  assert.doesNotMatch(
    source,
    /provider\.credential\(/,
    "never calls a nonexistent provider.credential() instance method"
  );
  assert.match(
    app,
    /if \(isNativeApp\(\)\) \{\s*document\.documentElement\.classList\.add\("native-app"\);\s*if \(nativeGoogleAuthPlugin\(\)\) document\.documentElement\.classList\.add\("native-google"\);\s*\}/,
    "native app reveals the Google row only when the native plugin is registered"
  );
  assert.match(
    css,
    /html\.native-app #auth-google-row \{ display: none !important; \}/,
    "native app still hides the Google row by default"
  );
  assert.match(
    css,
    /html\.native-app\.native-google #auth-google-row:not\(\.hidden\) \{ display: block !important; \}/,
    "native Google row is shown only when not explicitly hidden"
  );

  console.log("native-google-signin: all checks passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
