'use strict';
/* Tabarak whiteboard — keep the page on the newest build without anyone refreshing by hand.
   The page itself always comes from the network (sw.js fetches navigations first); this checks
   the published build while the page is open and reloads itself when a newer one appears. It
   waits for a quiet moment first, so it never wipes a stroke in the middle of writing, and it
   reloads at most once per build, so a slow cache can never put it in a loop. */
(function () {
  const meta = document.querySelector('meta[name="build"]');
  const BUILD = meta ? String(meta.content || '') : '';
  if (!BUILD) return;
  let lastInput = Date.now(), busy = false, waits = 0;

  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'touchmove'].forEach(t =>
    window.addEventListener(t, () => { lastInput = Date.now(); }, { passive: true, capture: true }));

  function once(key, val) {
    try { if (localStorage.getItem(key) === val) return true; localStorage.setItem(key, val); } catch (e) { }
    return false;
  }

  async function check() {
    if (busy) return;
    try {
      const r = await fetch('build.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      const fresh = j && j.build ? String(j.build) : '';
      if (!fresh || fresh === BUILD) { waits = 0; return; }
      /* a newer build is out: give him four quiet seconds, then come back to it */
      if (Date.now() - lastInput < 4000 && waits < 60) { waits++; setTimeout(check, 3000); return; }
      if (once('ta_reloaded_for', fresh)) return;
      busy = true;
      location.reload();
    } catch (e) { }
  }
  setTimeout(check, 7000);
  setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
})();
