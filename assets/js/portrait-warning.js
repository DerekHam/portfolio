/* ==========================================================================
   Portrait warning for blog posts
   - Shows a dismissible note on phones held in portrait orientation.
   - Hides automatically when the device rotates to landscape.
   ========================================================================== */

(function () {
  "use strict";

  var note = document.getElementById("portrait-warning");
  if (!note) return;

  var close = note.querySelector(".portrait-warning-close");
  var query = window.matchMedia(
    "(orientation: portrait) and (max-width: 640px) and (pointer: coarse)"
  );
  var storageKey = "portrait-warning-dismissed";
  var dismissed = false;

  try { dismissed = sessionStorage.getItem(storageKey) === "1"; } catch (e) {}

  function sync() {
    note.hidden = !query.matches || dismissed;
  }

  function dismiss() {
    dismissed = true;
    try { sessionStorage.setItem(storageKey, "1"); } catch (e) {}
    sync();
  }

  if (close) close.addEventListener("click", dismiss);

  if (query.addEventListener) query.addEventListener("change", sync);
  else if (query.addListener) query.addListener(sync);

  sync();
})();
