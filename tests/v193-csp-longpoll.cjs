"use strict";

// v193: the chat-list stall came from CSP blocking Firebase Realtime Database's
// JSONP long-polling fallback. When the WebSocket to firebaseio.com cannot open
// (proxy, firewall, browser extension), the SDK loads <db>/.lp as a <script>.
// script-src did not allow https://*.firebaseio.com, so the fallback was
// blocked and no value/error callback ever fired: "Still loading your chats...".
// connect-src allowing firebaseio does NOT cover script-tag long-polling.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const worker = fs.readFileSync(path.join(root, "_worker.js"), "utf8");

// --- evaluate the CSP array straight out of the worker ---
const start = worker.indexOf("const CONTENT_SECURITY_POLICY = [");
const end = worker.indexOf('.join("; ");', start);
assert.ok(start >= 0 && end > start, "CONTENT_SECURITY_POLICY array exists");
const ctx = {};
vm.createContext(ctx);
vm.runInContext(worker.slice(start, end) + '\nthis.__csp = CONTENT_SECURITY_POLICY.join("; ");', ctx);
const csp = ctx.__csp;

const directives = {};
for (const part of csp.split(";")) {
  const tokens = part.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) continue;
  directives[tokens.shift()] = tokens;
}

function sourceAllowsHost(source, origin, host) {
  const s = source.replace(/\/$/, "");
  if (s === "'self'") return false; // caller handles self separately
  let scheme, rest;
  if (s.startsWith("*.")) { scheme = "https"; rest = s; }
  else {
    const m = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(s);
    if (!m) return false;
    scheme = m[1].toLowerCase();
    rest = m[2];
  }
  if (scheme !== origin.protocol.replace(":", "")) return false;
  if (rest === "*") return true;
  if (rest.startsWith("*.")) {
    const base = rest.slice(2).toLowerCase();
    return host === base || host.endsWith("." + base);
  }
  return host === rest.toLowerCase();
}

assert.ok(Array.isArray(directives["script-src"]), "script-src directive exists");
assert.ok(Array.isArray(directives["connect-src"]), "connect-src directive exists");
assert.ok(directives["script-src"].includes("'self'"), "script-src still allows same-origin scripts");
assert.ok(!directives["script-src"].includes("'unsafe-inline'"), "script-src does not weaken with unsafe-inline");

// The exact script the SDK injects when it falls back from WebSocket to long-polling.
const dbUrl = new URL("https://betachat-v2-default-rtdb.firebaseio.com/.lp?start=t&ser=1&cb=1&v=5");
const allowedScriptSources = directives["script-src"].filter((s) => s !== "'self'");
assert.ok(
  allowedScriptSources.some((s) => sourceAllowsHost(s, dbUrl, dbUrl.hostname)),
  "script-src allows the RTDB long-poll JSONP script origin (" + dbUrl.hostname + ")"
);

// And the direct WebSocket/XHR path stays allowed too.
assert.ok(
  directives["connect-src"].some((s) => sourceAllowsHost(s, new URL("wss://betachat-v2-default-rtdb.firebaseio.com/.ws?v=5"), "betachat-v2-default-rtdb.firebaseio.com")),
  "connect-src allows wss://*.firebaseio.com"
);
assert.ok(
  directives["connect-src"].some((s) => sourceAllowsHost(s, dbUrl, dbUrl.hostname)),
  "connect-src allows https://*.firebaseio.com"
);
// The SDK also probes the RTDB host with a hidden iframe (transport detection);
// blocking that logs a CSP violation and can interfere with fallback selection.
assert.ok(Array.isArray(directives["frame-src"]), "frame-src directive exists");
assert.ok(
  directives["frame-src"].some((s) => sourceAllowsHost(s, dbUrl, dbUrl.hostname)),
  "frame-src allows https://*.firebaseio.com"
);

// The worker actually emits the CSP header on responses.
assert.match(worker, /"content-security-policy": CONTENT_SECURITY_POLICY/, "CSP is wired into SECURITY_HEADERS");
assert.match(worker, /frame-ancestors 'none'/, "clickjacking protection stays on");

// Sanity: the original script-src hosts are still present.
for (const host of ["https://www.gstatic.com", "https://apis.google.com", "https://static.cloudflareinsights.com"]) {
  assert.ok(directives["script-src"].includes(host), "script-src keeps " + host);
}

console.log("PASS: v193 CSP allows Firebase RTDB long-poll JSONP fallback (script-src *.firebaseio.com)");
