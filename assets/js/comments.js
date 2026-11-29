/* ==========================================================================
   Blog comments + reactions — giscus (GitHub Discussions)
   --------------------------------------------------------------------------
   Each post maps to its own discussion, keyed by the post slug, so all posts
   can share post.html?slug=… without their threads colliding.

   Fallbacks:
   - The static fallback links in post.html are plain HTML: they work even if
     JavaScript is off or this file never loads.
   - The widget is injected only when the comments section approaches the
     viewport, so a reader who never scrolls down pays nothing.
   - If the script errors or the iframe never finishes loading, a retry panel
     appears; the static GitHub/email links stay available.
   - If giscus returns discussion metadata, the fallback link is upgraded to
     that specific thread.
   ========================================================================== */

(function () {
  "use strict";

  var REPO = "DerekHam/portfolio";
  var REPO_ID = "R_kgDOU7d4Bg";
  var CATEGORY = "General";
  var CATEGORY_ID = "DIC_kwDOU7d4Bs4DMPVz";

  var section = document.getElementById("comments");
  var mount = document.getElementById("giscus");
  if (!section || !mount) return;

  var statusEl = document.getElementById("comments-status");
  var errorEl = document.getElementById("comments-error");
  var retryBtn = document.getElementById("comments-retry");

  var params = new URLSearchParams(window.location.search);
  var slug = params.get("slug") || params.get("post") || "";
  var started = false;
  var loaded = false;
  var failed = false;
  var missing = false;
  var timer = null;
  var frameObserver = null;

  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function setStatus(text, isError) {
    if (!statusEl) return;
    statusEl.hidden = !text;
    statusEl.textContent = text || "";
    statusEl.classList.toggle("is-error", !!isError);
  }

  function showError(message) {
    failed = true;
    if (timer) { clearTimeout(timer); timer = null; }
    if (errorEl) errorEl.hidden = false;
    mount.classList.remove("is-ready");
    mount.classList.add("is-error");
    setStatus(message || "Comments are taking longer than expected.", true);
  }

  function clearError() {
    if (errorEl) errorEl.hidden = true;
    mount.classList.remove("is-error");
  }

  function setDiscussionUrl(url) {
    if (!url) return;
    var links = section.querySelectorAll('.comments-fallback a[href*="/discussions"]');
    Array.prototype.slice.call(links).forEach(function (a) { a.href = url; });
  }

  // giscus answered (discussion metadata, or "discussion not found" for a new
  // post). It is working; stop the timeout, but keep the loading line until the
  // iframe actually finishes loading and giscus removes its own fade-in mask.
  function markConfirmed() {
    if (failed) return;
    if (timer) { clearTimeout(timer); timer = null; }
    if (loaded) {
      setStatus("");
      clearError();
      mount.classList.add("is-ready");
      sendTheme();
    }
  }

  // The iframe finished loading, which is when giscus removes its opacity mask.
  function markLoaded() {
    loaded = true;
    setStatus("");
    sendTheme();
    if (failed) return;
    if (timer) { clearTimeout(timer); timer = null; }
    clearError();
    mount.classList.add("is-ready");
  }

  function sendTheme() {
    var frame = mount.querySelector("iframe.giscus-frame");
    if (frame && frame.contentWindow) {
      frame.contentWindow.postMessage(
        { giscus: { setConfig: { theme: currentTheme() } } },
        "https://giscus.app"
      );
    }
  }

  function build() {
    if (!slug) return;
    loaded = false;
    failed = false;
    clearError();
    setStatus("Loading reactions and comments…");

    // Remove any previous attempt (retry) before injecting a fresh script.
    mount.innerHTML = "";

    var script = document.createElement("script");
    script.src = "https://giscus.app/client.js";
    script.async = true;
    script.crossOrigin = "anonymous";

    var attrs = {
      "data-repo": REPO,
      "data-repo-id": REPO_ID,
      "data-category": CATEGORY,
      "data-category-id": CATEGORY_ID,
      "data-mapping": "specific",
      "data-term": slug,
      "data-strict": "0",
      "data-reactions-enabled": "1",
      "data-emit-metadata": "1",
      "data-input-position": "top",
      "data-theme": currentTheme(),
      "data-lang": "en",
      "data-loading": "eager"
    };
    Object.keys(attrs).forEach(function (key) {
      script.setAttribute(key, attrs[key]);
    });

    script.onerror = showError;
    mount.appendChild(script);

    // Arm the fallback timer. A slow network is fine; a blocked script is not.
    timer = window.setTimeout(function () {
      if (!loaded && !failed) showError();
    }, 20000);

    // giscus injects its iframe asynchronously. Its load event is also when
    // giscus removes its own opacity mask, so use that to hide the loading line.
    function watchFrame(frame) {
      if (!frame) return;
      frame.addEventListener("load", markLoaded);
    }

    if (frameObserver) { frameObserver.disconnect(); frameObserver = null; }
    var existing = mount.querySelector("iframe.giscus-frame");
    if (existing) watchFrame(existing);

    if ("MutationObserver" in window) {
      frameObserver = new MutationObserver(function () {
        var frame = mount.querySelector("iframe.giscus-frame");
        if (!frame) return;
        frameObserver.disconnect();
        frameObserver = null;
        watchFrame(frame);
      });
      frameObserver.observe(mount, { childList: true, subtree: true });
    }
  }

  function start() {
    if (started || missing || !slug) return;
    started = true;
    section.hidden = false;

    // Only load when the section is near the viewport.
    if (!("IntersectionObserver" in window)) {
      build();
      return;
    }

    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          io.disconnect();
          build();
          return;
        }
      }
    }, { rootMargin: "500px 0px" });

    io.observe(section);
  }

  // render.js announces whether the post exists. Comments wait for that so we
  // never create a discussion for a slug that 404s.
  document.addEventListener("post:rendered", function (e) {
    var detail = (e && e.detail) || {};
    if (detail.found === false) {
      missing = true;
      section.hidden = true;
      return;
    }
    if (detail.slug) slug = detail.slug;
    start();
  });

  // If the event already fired before this script loaded, or render.js failed
  // to run, still surface the section rather than hiding comments forever.
  function lateStart() {
    if (started || missing) return;
    if (slug) start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      window.setTimeout(lateStart, 2500);
    });
  } else {
    window.setTimeout(lateStart, 0);
  }

  // giscus posts messages as it loads, resizes, or fails.
  window.addEventListener("message", function (e) {
    if (e.origin !== "https://giscus.app") return;
    var data = e.data;
    var msg = data && data.giscus;
    if (!msg) return;

    if (msg.error) {
      // A post with no discussion yet is a normal state, not a failure:
      // giscus still renders reactions and the "Sign in" composer, and it
      // creates the discussion when someone posts the first comment.
      if (/discussion not found/i.test(String(msg.error))) {
        failed = false;
        markConfirmed();
        return;
      }
      showError("Comments couldn't load here.");
      return;
    }

    if (msg.discussion && msg.discussion.url) {
      setDiscussionUrl(msg.discussion.url);
    }

    // "resizeHeight" is just layout; a real ready signal is the iframe's load
    // event or giscus reporting that the discussion exists (or does not yet).
    if (msg.discussion) {
      markConfirmed();
    }
  });

  // Keep the iframe in step with the site's light/dark toggle.
  if ("MutationObserver" in window) {
    new MutationObserver(function () {
      sendTheme();
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"]
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener("click", function () {
      if (timer) { clearTimeout(timer); timer = null; }
      clearError();
      build();
    });
  }
})();
