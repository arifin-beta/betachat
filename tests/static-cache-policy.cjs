"use strict";

// v147: static asset URLs are release-versioned and the Pages worker sends
// immutable cache headers only for those exact URLs. HTML, sw.js, unversioned
// assets and errors must stay revalidated/no-store so deploys cannot go stale.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const pkg = JSON.parse(read("package.json"));
const version = pkg.version;
const major = version.split(".")[0];
const workerSource = read("_worker.js");
const html = read("index.html");
const sw = read("sw.js");
const manifest = JSON.parse(read("manifest.json"));

assert.match(workerSource, new RegExp(`const ASSET_VERSION = "${version.replace(/\./g, "\\.")}";`), "worker asset version matches package.json");
assert.match(workerSource, /pathname === "\/sw\.js"/, "service worker is never immutable");
assert.match(workerSource, /pathname === "\/" \|\| pathname\.endsWith\("\.html"\)/, "HTML is never immutable");
assert.match(sw, new RegExp(`const CACHE_NAME = "betachat-shell-v${major}";`), "service worker cache follows the release version");

const unversionedAllowed = new Set(["js/config.js", "manifest.json"]);
function assertVersionedRef(ref, source) {
  const url = new URL(ref, "https://betachat.pages.dev/");
  assert.equal(url.origin, "https://betachat.pages.dev", `${source}: unexpected non-local ref ${ref}`);
  const rel = url.pathname.replace(/^\/+/, "");
  assert.ok(fs.existsSync(path.join(root, rel)), `${source}: missing local file ${rel}`);
  if (!unversionedAllowed.has(rel)) {
    assert.equal(url.searchParams.get("v"), version, `${source}: ${ref} must be versioned for ${version}`);
  }
}

for (const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)) {
  if (/^(?:https?:|data:|mailto:|javascript:|\/\/|#)/.test(match[1])) continue;
  assertVersionedRef(match[1], "index.html");
}

const shell = sw.match(/const SHELL_URLS = \[([\s\S]*?)\];/);
assert.ok(shell, "service worker shell list exists");
for (const match of shell[1].matchAll(/"([^"]+)"/g)) {
  if (match[1] === "./" || match[1] === "./index.html") continue;
  assertVersionedRef(match[1].replace(/^\.\//, ""), "sw.js");
}
for (const icon of manifest.icons) assertVersionedRef(icon.src, "manifest.json");

(async () => {
  const worker = (await import(pathToFileURL(path.join(root, "_worker.js")).href + `?v=${Date.now()}`)).default;
  const makeEnv = (status = 200, forceType = null) => ({
    ASSETS: {
      fetch: async (request) => {
        const pathname = new URL(request.url).pathname;
        const ext = pathname.slice(pathname.lastIndexOf(".")).toLowerCase();
        const type = forceType || ({
          ".css": "text/css",
          ".js": "application/javascript",
          ".png": "image/png",
          ".svg": "image/svg+xml",
        }[ext] || "text/plain");
        return new Response(`asset:${pathname}`, {
          status,
          headers: {
            "content-type": type,
            "etag": '"asset-etag"',
            "x-asset-header": "preserved",
            "cache-control": "public, max-age=0, must-revalidate",
          },
        });
      },
    },
  });
  const request = async (pathAndQuery, method = "GET", status = 200, env = makeEnv(status)) => {
    return worker.fetch(new Request(`https://betachat.pages.dev${pathAndQuery}`, { method }), env);
  };

  const immutable = "public, max-age=31536000, immutable, s-maxage=31536000";
  for (const asset of [`/js/app.js?v=${version}`, `/css/theme.css?v=${version}`, `/icons/icon-192.png?v=${version}`, `/apple-touch-icon.png?v=${version}`]) {
    const response = await request(asset);
    assert.equal(response.status, 200, `${asset} keeps status`);
    assert.equal(response.headers.get("cache-control"), immutable, `${asset} is immutable`);
    assert.equal(response.headers.get("etag"), '"asset-etag"', `${asset} preserves ETag`);
    assert.equal(response.headers.get("x-asset-header"), "preserved", `${asset} preserves asset headers`);
    assert.equal(response.headers.get("x-frame-options"), "DENY", `${asset} keeps security headers`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff", `${asset} sends nosniff`);
    assert.match(response.headers.get("strict-transport-security") || "", /^max-age=\d+/, `${asset} sends HSTS`);
    assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin", `${asset} sends Referrer-Policy`);
    assert.match(response.headers.get("permissions-policy") || "", /microphone=\(self\)/, `${asset} sends Permissions-Policy`);
    const csp = response.headers.get("content-security-policy") || "";
    assert.match(csp, /default-src 'self'/, `${asset} enforces CSP`);
    assert.match(csp, /frame-ancestors 'none'/, `${asset} CSP blocks framing`);
    assert.match(csp, /object-src 'none'/, `${asset} CSP blocks plugins`);
    assert.match(csp, /script-src 'self' https:\/\/www\.gstatic\.com/, `${asset} CSP allows scripts from self + Firebase CDN only`);
    assert.match(csp, /connect-src [^;]*https:\/\/\*\.firebaseio\.com wss:\/\/\*\.firebaseio\.com/, `${asset} CSP allows Firebase realtime`);
    assert.ok(!/unsafe-eval/.test(csp), `${asset} CSP forbids eval`);
    assert.equal(response.headers.get("content-security-policy-report-only"), null, `${asset} CSP is enforced, not report-only`);
    assert.equal(await response.text(), `asset:${new URL(asset, "https://betachat.pages.dev").pathname}`);
  }

  const head = await request(`/js/app.js?v=${version}`, "HEAD");
  assert.equal(head.headers.get("cache-control"), immutable, "HEAD versioned asset is immutable");
  const post = await request(`/js/app.js?v=${version}`, "POST");
  assert.equal(post.headers.get("cache-control"), "no-store", "non-GET static response is not cached");

  for (const pathAndQuery of [
    "/",
    "/index.html",
    `/index.html?v=${version}`,
    "/sw.js",
    `/sw.js?v=${version}`,
    "/robots.txt",
  ]) {
    const response = await request(pathAndQuery);
    assert.equal(response.headers.get("cache-control"), "no-cache, max-age=0, must-revalidate", `${pathAndQuery} revalidates`);
  }
  for (const pathAndQuery of [
    "/js/app.js",
    "/css/theme.css",
    "/icons/icon-192.png",
    "/manifest.json",
    `/js/app.js?v=${Number(major) - 1}.0.0`,
    `/css/theme.css?v=${version}-other`,
    `/${version}/js/app.js?v=${version}`,
  ]) {
    const response = await request(pathAndQuery);
    assert.equal(response.headers.get("cache-control"), "public, max-age=0, must-revalidate", `${pathAndQuery} is not long-cached`);
  }

  const missing = await request(`/js/app.js?v=${version}`, "GET", 404);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store", "missing asset is not cached");
  assert.equal(missing.headers.get("x-frame-options"), "DENY", "errors keep security headers");
  assert.match(missing.headers.get("content-security-policy") || "", /default-src 'self'/, "errors keep enforced CSP");
  assert.equal(missing.headers.get("x-content-type-options"), "nosniff", "errors keep nosniff");

  const htmlFallback = await request(`/js/not-a-real-file.js?v=${version}`, "GET", 200, makeEnv(200, "text/html; charset=utf-8"));
  assert.equal(htmlFallback.status, 200, "SPA shell fallback status stays intact");
  assert.equal(htmlFallback.headers.get("cache-control"), "no-cache, max-age=0, must-revalidate", "HTML fallback under a versioned asset path is never immutable");
  assert.match(await htmlFallback.text(), /^asset:\/js\/not-a-real-file\.js$/);

  const api = await worker.fetch(new Request("https://betachat.pages.dev/api/owner-tools", { method: "GET" }), {});
  assert.equal(api.headers.get("cache-control"), "no-store", "API responses are never CDN-cached");
  assert.equal(api.headers.get("x-content-type-options"), "nosniff", "API responses carry security headers");
  assert.match(api.headers.get("strict-transport-security") || "", /^max-age=\d+/, "API responses carry HSTS");

  console.log(`PASS: ${html.match(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g).length} local HTML refs / ${shell[1].match(/"[^"]+"/g).length} shell URLs and worker cache policies verified for v${version}`);
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
