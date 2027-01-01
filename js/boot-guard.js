// v187: boot guard for the splash screen.
// Loaded as the first deferred script, before the Firebase SDK and app.js, so it
// still runs even when config.js/app.js throw because a CDN script failed. It
// turns an endless "Loading…" into a clear message + Retry button.
(function () {
  "use strict";
  function byId(id) { try { return document.getElementById(id); } catch (_) { return null; } }
  function showRetry(message) {
    var splash = byId("screen-splash");
    if (!splash || splash.classList.contains("hidden")) return;   // app/login already visible
    var box = byId("splash-slow");
    var text = byId("splash-slow-text");
    if (text && message) text.textContent = message;
    if (box) box.classList.remove("hidden");
  }
  function wireRetry() {
    var btn = byId("splash-retry-btn");
    if (!btn || btn.__bcRetryWired) return;
    btn.__bcRetryWired = true;
    btn.addEventListener("click", function () {
      try { location.reload(); } catch (_) {}
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireRetry);
  else wireRetry();

  // The Firebase SDK comes from gstatic; when that request fails (offline, flaky
  // mobile data, blocked CDN) window.firebase never exists.
  window.addEventListener("load", function () {
    setTimeout(function () {
      if (typeof window.firebase === "undefined") {
        showRetry("Couldn't load BetaChat. Check your connection and retry.");
      }
    }, 1200);
  });

  // Watchdog: any boot still on the splash after 12s gets an explanation + Retry.
  setTimeout(function () {
    showRetry("Taking longer than usual. Check your connection and retry.");
  }, 12000);
})();
