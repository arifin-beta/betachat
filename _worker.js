/**
 * BetaChat — Cloudflare Pages ADVANCED-MODE worker (v89, route A for drag-and-drop).
 *
 * WHY THIS FILE EXISTS
 *   Cloudflare's dashboard drag-and-drop uploader cannot compile a `functions/`
 *   directory, so `functions/api/[[path]].js` only deploys with Wrangler.
 *   A root `_worker.js` IS supported by both Wrangler and drag-and-drop, and in
 *   advanced mode it receives every request — so the same proxy runs, and static
 *   assets are served through env.ASSETS.
 *
 *   browser → POST /api/<name> → this worker → https://betachatvt.netlify.app/.netlify/functions/<name>
 *
 * RULES OF THIS FILE
 *   • Transport only, never authorization: every handler verifies the Firebase ID token.
 *   • Not an open proxy: fixed https upstream, exact 13-name allowlist, POST only.
 *   • No secrets. Nothing from the Netlify environment is copied here.
 *
 * KEEP IN SYNC: the guards below are the same ones in functions/api/[[path]].js.
 * verify-v89.cjs fails if the two allowlists or constants ever diverge.
 */

const ALLOWED = new Set([
  "media-sign",
  "media-delete",
  "media-migrate",
  "resolve-email",
  "claim-key",
  "owner-tools",
  "audit-log",
  "send-scheduled-broadcasts",
  "send-notification",
  "admin-block",
  "bot-ai-reply",
  "link-preview",
  "owner-delete"
]);

const DEFAULT_UPSTREAM = "https://betachatvt.netlify.app";
const MAX_BODY_BYTES = 1024 * 1024;
const BOT_AI_MAX_BODY_BYTES = 4 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 55000;

// v148: enforced Content-Security-Policy + baseline browser security headers.
// script-src: self-hosted scripts + Firebase's gstatic CDN, Google sign-in,
// App Check reCAPTCHA, Cloudflare Web Analytics (the production Pages project
// injects its beacon into index.html), and the Realtime Database origin.
// v193: https://*.firebaseio.com MUST stay in script-src. When the RTDB
// WebSocket cannot open (proxy/firewall/extension), the Firebase SDK falls
// back to JSONP long-polling by loading <db>/.lp as a <script>. connect-src
// alone does not cover that script load: without this origin the fallback is
// blocked by CSP, no value/error callback ever fires, and the chat list sits
// on "Still loading your chats..." forever. style-src needs 'unsafe-inline'
// because the app sets element styles from JS; img-src allows https because
// link previews may show a picture from any public site. Everything else is
// allowlisted explicitly.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://www.gstatic.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://apis.google.com https://static.cloudflareinsights.com https://*.firebaseio.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https://res.cloudinary.com",
  "connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://api.cloudinary.com https://res.cloudinary.com https://cloudflareinsights.com",
  "frame-src 'self' https://*.firebaseio.com https://*.firebaseapp.com https://accounts.google.com https://www.google.com https://www.gstatic.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'"
].join("; ");

const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "accelerometer=(), camera=(self), geolocation=(), gyroscope=(), magnetometer=(), microphone=(self), payment=(), usb=()",
  "content-security-policy": CONTENT_SECURITY_POLICY
};

function json(status, data, extra) {
  const headers = new Headers({
    ...SECURITY_HEADERS,
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  if (extra) for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(JSON.stringify(data), { status, headers });
}

const ASSET_VERSION = "197.0.0";
const VERSIONED_ASSET_RE = /^\/(?:css|js|icons)\/[A-Za-z0-9._\/-]+\.(?:css|js|png|svg|ico|webp|jpg|jpeg)$/i;
const VERSIONED_ROOT_ASSET_RE = /^\/apple-touch-icon\.png$/i;
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable, s-maxage=31536000";
const REVALIDATE_CACHE = "public, max-age=0, must-revalidate";
const NO_CACHE = "no-cache, max-age=0, must-revalidate";

function staticCacheControl(pathname, searchParams, method, status, contentType) {
  if (method !== "GET" && method !== "HEAD") return "no-store";
  if (status !== 200 && status !== 206) return "no-store";
  if (pathname === "/sw.js") return NO_CACHE;
  if (pathname === "/" || pathname.endsWith(".html")) return NO_CACHE;
  if (pathname === "/robots.txt") return NO_CACHE;
  // Cloudflare Pages serves index.html for unknown paths. An HTML fallback under
  // a versioned asset URL must never inherit that URL's immutable cache policy.
  if (String(contentType || "").toLowerCase().startsWith("text/html")) return NO_CACHE;
  const versioned = (VERSIONED_ASSET_RE.test(pathname) || VERSIONED_ROOT_ASSET_RE.test(pathname)) &&
    searchParams.get("v") === ASSET_VERSION;
  return versioned ? IMMUTABLE_CACHE : REVALIDATE_CACHE;
}

function withStaticHeaders(response, request) {
  const url = new URL(request.url);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  headers.set("cache-control", staticCacheControl(url.pathname, url.searchParams, request.method, response.status, response.headers.get("content-type")));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function readRequestBody(request, maxBytes) {
  if (!request.body) return { body: new ArrayBuffer(0) };

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      totalBytes += result.value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      chunks.push(result.value);
    }
  } catch (_) {
    await reader.cancel().catch(() => {});
    return { error: true };
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { body: body.buffer };
}

function upstreamBase(env) {
  const raw = (env && env.BETACHAT_UPSTREAM) || DEFAULT_UPSTREAM;
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname) return null;
  if (url.username || url.password) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;
  return url.origin;
}

function clientIp(request) {
  const direct = request.headers.get("cf-connecting-ip");
  if (direct) return direct.trim();
  const forwarded = request.headers.get("x-forwarded-for") || "";
  return forwarded.split(",")[0].trim() || "";
}

async function proxyApi(request, env, url, name) {
  if (request.method !== "POST") {
    return json(405, { error: "Method not allowed" }, { allow: "POST" });
  }

  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin) return json(403, { error: "Bad origin" });

  if (!ALLOWED.has(name)) return json(404, { error: "Not found" });

  const base = upstreamBase(env);
  if (!base) {
    console.error("betachat worker: invalid BETACHAT_UPSTREAM");
    return json(500, { error: "Proxy misconfigured" });
  }

  // Bot image/PDF data is base64-encoded in JSON, so a permitted 2 MiB file
  // expands to roughly 2.67 MiB before question and metadata fields are added.
  const maxBodyBytes = name === "bot-ai-reply" ? BOT_AI_MAX_BODY_BYTES : MAX_BODY_BYTES;
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared && declared > maxBodyBytes) return json(413, { error: "Payload too large" });

  const readResult = await readRequestBody(request, maxBodyBytes);
  if (readResult.tooLarge) return json(413, { error: "Payload too large" });
  if (readResult.error) return json(400, { error: "Bad request" });
  const body = readResult.body;

  const headers = new Headers();
  headers.set("content-type", request.headers.get("content-type") || "application/json");
  const accept = request.headers.get("accept");
  if (accept) headers.set("accept", accept);
  headers.set("x-forwarded-proto", "https");
  const ip = clientIp(request);
  if (ip) {
    headers.set("x-forwarded-for", ip);
    headers.set("x-real-ip", ip);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(`${base}/.netlify/functions/${name}`, {
      method: "POST",
      headers,
      body,
      redirect: "manual",
      signal: controller.signal
    });
  } catch (err) {
    clearTimeout(timer);
    if (err && (err.name === "AbortError" || err.name === "TimeoutError")) {
      return json(504, { error: "Upstream timeout" });
    }
    console.error("betachat worker: upstream fetch failed", err && err.message);
    return json(502, { error: "Upstream unavailable" });
  }
  clearTimeout(timer);

  const out = new Headers();
  out.set("content-type", upstream.headers.get("content-type") || "application/json; charset=utf-8");
  out.set("cache-control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const rest = url.pathname.slice("/api/".length);
      const segments = rest.split("/").filter(Boolean);
      if (segments.length !== 1) return json(404, { error: "Not found" });
      return proxyApi(request, env, url, segments[0]);
    }

    // Everything else is the existing static site — untouched.
    if (!env || !env.ASSETS) return new Response("Not found", { status: 404 });
    const assetResponse = await env.ASSETS.fetch(request);
    return withStaticHeaders(assetResponse, request);
  }
};
