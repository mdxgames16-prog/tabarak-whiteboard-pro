/* Silent open counter. No interface, no prompt, nothing on screen.
   Writes one small record per open to Firestore; at most one per browser per minute. */
(function () {
  try {
    var PROJECT = 'tabarak-academy';
    var APIKEY = 'AIzaSyA1kIpuNgIs5DBPC-9jwnXhtRjoDKTSzp4';
    var BOARD = 'pro';
    var LS = window.localStorage;
    var vid = LS.getItem('ta_visit_id');
    if (!vid) {
      vid = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      LS.setItem('ta_visit_id', vid);
    }
    var now = Date.now();
    var last = parseInt(LS.getItem('ta_visit_last') || '0', 10);
    if (now - last < 60000) return;
    LS.setItem('ta_visit_last', String(now));
    var url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT +
      '/databases/(default)/documents/opens?key=' + APIKEY;
    var body = { fields: {
      ts: { integerValue: String(now) },
      vid: { stringValue: vid },
      board: { stringValue: BOARD }
    } };
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), keepalive: true }).catch(function () {});
  } catch (e) { /* never break the page */ }
})();
