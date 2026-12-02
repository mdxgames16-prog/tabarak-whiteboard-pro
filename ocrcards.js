'use strict';
/* Image -> word cards. OCR runs inside the browser (Tesseract, bundled in lib/ocr).
   If the words are from the Quran, they are matched against the Quran text in this app, so the
   card shows the correct Uthmani spelling with harakat. Every word the app is not sure about is
   marked, and the teacher can fix any word before the cards are made. */
(() => {
  const OCR = 'lib/ocr/';
  const strip = (s) => s
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647')
    .replace(/[^\u0621-\u064A]/g, '');
  function lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  const sim = (a, b) => (a === b ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length, 1));

  /* ----- Quran word index (built once, on first use) ----- */
  let Q = null;
  function quranIndex() {
    if (Q) return Q;
    const A = window.QURAN_AYAT, simple = [], uth = [], ref = [];
    for (const a of A) {
      const sw = a[5].split(/\s+/).filter(Boolean), uw = a[4].split(/\s+/).filter(Boolean);
      const ok = sw.length === uw.length;
      sw.forEach((w, i) => { simple.push(strip(w)); uth.push(ok ? uw[i] : w); ref.push(a[0] + ':' + a[1]); });
    }
    const tri = new Map();
    for (let i = 0; i + 2 < simple.length; i++) {
      const k = simple[i] + ' ' + simple[i + 1] + ' ' + simple[i + 2];
      let l = tri.get(k); if (!l) tri.set(k, l = []); l.push(i);
    }
    Q = { simple, uth, ref, tri };
    return Q;
  }

  /* Align OCR words to the Quran. Returns [{text, status, ref}] status: ok | close | unsure */
  function matchQuran(raw) {
    const q = quranIndex();
    const w = raw.map(strip);
    const hits = [];
    for (let i = 0; i + 2 < w.length; i++) {
      if (w[i].length + w[i + 1].length + w[i + 2].length < 6) continue;
      const l = q.tri.get(w[i] + ' ' + w[i + 1] + ' ' + w[i + 2]);
      if (l && l.length <= 6) l.forEach(p => hits.push({ i, d: p - i }));
    }
    const out = raw.map(t => ({ text: t, status: 'unsure', ref: '' }));
    if (!hits.length) return { words: out, matched: false };
    // best diagonal cluster
    let best = null;
    for (const h of hits) {
      const sup = hits.filter(x => Math.abs(x.d - h.d) <= 4);
      if (!best || sup.length > best.sup.length) best = { d: h.d, sup };
    }
    const ds = best.sup.map(x => x.d), lo = Math.min(...ds) - 6, hi = Math.max(...ds) + w.length + 6;
    const s = Math.max(0, lo), e = Math.min(q.simple.length, hi), L = e - s, n = w.length, GAP = 0.7;
    const D = Array.from({ length: n + 1 }, () => new Float32Array(L + 1));
    const B = Array.from({ length: n + 1 }, () => new Uint8Array(L + 1));
    for (let i = 1; i <= n; i++) { D[i][0] = i * GAP; B[i][0] = 1; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= L; j++) {
      const sub = D[i - 1][j - 1] + (1 - sim(w[i - 1], q.simple[s + j - 1]));
      const del = D[i - 1][j] + GAP, ins = D[i][j - 1] + GAP * 0.8;
      let v = sub, b = 0; if (del < v) { v = del; b = 1; } if (ins < v) { v = ins; b = 2; }
      D[i][j] = v; B[i][j] = b;
    }
    let bj = 0, bv = 1e9; for (let j = 0; j <= L; j++) if (D[n][j] < bv) { bv = D[n][j]; bj = j; }
    let i = n, j = bj;
    while (i > 0) {
      const b = B[i][j];
      if (b === 0 && j > 0) {
        const p = s + j - 1, sc = sim(w[i - 1], q.simple[p]);
        if (sc >= 0.99) out[i - 1] = { text: q.uth[p], status: 'ok', ref: q.ref[p] };
        else if (sc >= 0.6) out[i - 1] = { text: q.uth[p], status: 'close', ref: q.ref[p], ocr: raw[i - 1] };
        else out[i - 1] = { text: q.uth[p], status: 'guess', ref: q.ref[p], ocr: raw[i - 1] };
        i--; j--;
      } else if (b === 1) i--; else j--;
    }
    return { words: out, matched: true };
  }

  /* ----- image prep + OCR ----- */
  async function prep(file) {
    const bmp = await createImageBitmap(file);
    const target = Math.max(1, Math.min(3, 2200 / bmp.width));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * target); c.height = Math.round(bmp.height * target);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(bmp, 0, 0, c.width, c.height);
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data; let lo = 255, hi = 0;
    for (let k = 0; k < d.length; k += 4) { const g = (d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11) | 0; d[k] = d[k + 1] = d[k + 2] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
    const span = Math.max(40, hi - lo);
    for (let k = 0; k < d.length; k += 4) { const g = Math.max(0, Math.min(255, ((d[k] - lo) * 255) / span)) | 0; d[k] = d[k + 1] = d[k + 2] = g; }
    x.putImageData(im, 0, 0);
    return c;
  }
  function loadScript(src) {
    return new Promise((res, rej) => { if (window.Tesseract) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.append(s); });
  }
  async function runOCR(file, onProgress) {
    await loadScript(OCR + 'tesseract.min.js');
    const worker = await Tesseract.createWorker('ara', 1, {
      workerPath: OCR + 'worker.min.js', corePath: OCR, langPath: OCR, gzip: true, workerBlobURL: false,
      logger: (m) => { if (m.status === 'recognizing text') onProgress(m.progress); },
    });
    const canvas = await prep(file);
    const r = await worker.recognize(canvas);
    await worker.terminate();
    const words = [];
    (r.data.lines || []).forEach(line => (line.words || []).forEach(wd => {
      const t = (wd.text || '').replace(/[\u06DD\u06DE\u06E9\d\u0660-\u0669\u06F0-\u06F9|\[\]()«»{}.,:;!?\-_*~"'`]/g, '').trim();
      if (strip(t).length) words.push(t);
    }));
    return words;
  }

  /* ----- UI ----- */
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* Stretch a word with tatweel (kashida) between letters that join, so letters stay connected with visible gaps */
  const NJF = '\u0627\u0623\u0625\u0622\u0671\u062F\u0630\u0631\u0632\u0648\u0624\u0629\u0649\u0621';
  const MARKS = '\u0640\u064B-\u0652\u0670\u06D6-\u06ED';
  const clust = (w) => w.match(new RegExp('[^' + MARKS + '][' + MARKS + ']*', 'g')) || [w];
  const kashida = (w) => { const a = clust(w.replace(/\u0652/g, '\u06E1')); let o = ''; for (let i = 0; i < a.length; i++) { o += a[i]; const b1 = a[i][0], b2 = i < a.length - 1 ? a[i + 1][0] : ''; if (b2 && !NJF.includes(b1) && b2 !== '\u0621') o += '\u0640'; } return o; };

  /* Shrink a card front's font until its text fits inside the card */
  function fitFront(front, base) { let s = base; front.style.fontSize = s + 'px'; while (s > 16 && (front.scrollWidth > front.clientWidth + 2 || front.scrollHeight > front.clientHeight + 2)) { s -= 2; front.style.fontSize = s + 'px'; } }

  /* Scattered, face-down word cards. opts: close(), closeLabel, edit() optional, extra[] buttons optional */
  function renderCards(box, orig, opts) {
    if (window.VREC) VREC.stopActive();
    const board = el('div', { class: 'ocrboard', dir: 'rtl' });
    const count = el('span', { class: 'small muted' });
    function scatter() {
      board.textContent = '';
      const n = orig.length, W = Math.max(280, box.clientWidth ? box.clientWidth - 24 : 360);
      const cw = W < 520 ? 118 : 150, ch = cw * 0.8, cols = Math.max(2, Math.floor(W / (cw + 14)));
      const rows = Math.ceil(n / cols), cellW = W / cols, cellH = ch + 34;
      const cells = shuffle(Array.from({ length: cols * rows }, (_, k) => k)).slice(0, n);
      board.style.height = (rows * cellH + 20) + 'px';
      shuffle(orig).forEach((t, k) => {
        const c = cells[k], x = (c % cols) * cellW + (cellW - cw) / 2 + (Math.random() - 0.5) * (cellW - cw) * 0.9, y = Math.floor(c / cols) * cellH + 8 + (Math.random() - 0.5) * 22;
        const n = Math.max(1, clust(t).length);
        const fw = Math.max(24, Math.min(44, Math.floor((cw - 16) / (n * 0.55))));
        const fl = Math.max(26, Math.min(46, Math.floor((cw - 20) / (n * 0.72))));
        const stretched = kashida(t);
        const front = el('div', { class: 'ocrfront', dir: 'rtl', text: stretched, style: `font-size:${fw}px` });
        const letbtn = el('button', { class: 'ocrlet', title: 'فصّل الحروف · Split letters', text: 'أ ب', onclick: (e) => { e.stopPropagation(); const on = front.classList.toggle('split'); front.textContent = on ? clust(t).map(c => c.replace(/\u0652/g, '\u06E1')).join(' ') : stretched; fitFront(front, on ? fl : fw); } });
        const card = el('div', { class: 'ocrflip', style: `width:${cw}px;height:${ch}px;left:${x}px;top:${y}px;transform:rotate(${(Math.random() * 10 - 5).toFixed(1)}deg)` },
          el('div', { class: 'ocrback', text: '؟' }), front, letbtn);
        card.onclick = () => card.classList.toggle('up');
        board.append(card);
        fitFront(front, fw);
      });
      count.textContent = n + ' كلمة';
    }
    box.textContent = '';
    box.append(el('div', { class: 'row ocrtop' },
      el('button', { class: 'btn sm', text: '🔀 بعثر تاني · Scatter', onclick: scatter }),
      el('button', { class: 'btn alt sm', text: '👁 اظهر الكل · Show all', onclick: () => $$('.ocrflip', board).forEach(c => c.classList.add('up')) }),
      el('button', { class: 'btn alt sm', text: '🙈 اخفي الكل · Hide all', onclick: () => $$('.ocrflip', board).forEach(c => c.classList.remove('up')) }),
      opts.edit ? el('button', { class: 'btn alt sm', text: '✏️ تعديل · Edit', onclick: opts.edit }) : '',
      ...(opts.extra || []),
      el('button', { class: 'btn alt sm', text: opts.closeLabel || '✕', onclick: opts.close }), count), board);
    scatter();
  }

  /* Quran tab: cards from exact Quran text (no OCR). rows = AYAT rows. */
  function quranCards(rows, opts = {}) {
    const host = document.getElementById('quranView'); if (!host) return;
    const old = document.getElementById('cardsView'); if (old) old.remove();
    const main = document.getElementById('main'), keep = main ? main.scrollTop : 0;
    const box = el('div', { id: 'cardsView', class: 'ocrbox' });
    host.prepend(box);
    const words = (rs) => rs.flatMap(r => r[4].split(/\s+/).filter(Boolean));
    let cur = rows.slice();
    const title = () => { const f = cur[0], l = cur[cur.length - 1]; const nm = META[f[0] - 1][1]; return f === l ? nm + ' · آية ' + f[1] : nm + ' · آيات ' + f[1] + '-' + l[1]; };
    const close = () => { box.remove(); if (main) main.scrollTop = keep; };
    function draw() {
      const more = el('button', { class: 'btn alt sm', text: '＋ الآية اللي بعدها', onclick: () => {
        const l = cur[cur.length - 1], nx = AYAT.find(r => r[0] === l[0] && r[1] === l[1] + 1);
        if (!nx) return toast('دي آخر آية في السورة'); cur.push(nx); draw(); } });
      renderCards(box, words(cur), { close, closeLabel: '⬅ رجوع · Back', extra: [more, window.voiceRecBtn ? voiceRecBtn('cards:quran') : ''] });
      box.prepend(el('h3', { text: '🃏 ' + title() }));
      if (main) main.scrollTop = 0;
    }
    draw();
  }
  window.quranCards = quranCards;

  function cardsView(file) {
    const host = document.getElementById('docView'), sc = document.getElementById('scroller');
    if (!host || !sc) return;
    const old = document.getElementById('cardsView'); if (old) old.remove();
    const box = el('div', { id: 'cardsView', class: 'ocrbox' });
    sc.hidden = true; host.append(box);
    const imgUrl = URL.createObjectURL(file);
    const close = () => { URL.revokeObjectURL(imgUrl); box.remove(); sc.hidden = false; };
    const xbtn = () => el('button', { class: 'btn alt sm', text: '✕ رجّع الصورة · Back to image', onclick: close });

    async function stepRead() {
      box.textContent = '';
      const bar = el('div', { class: 'ocrbar' }, el('i'));
      const msg = el('p', { class: 'small', text: 'بجهّز القراءة… أول مرة بياخد وقت أطول شوية (تحميل ~7 ميجا) · Loading reader, first time takes longer' });
      box.append(el('h3', { text: '⏳ بقرأ الصورة · Reading the image' }), el('img', { src: imgUrl, class: 'ocrthumb' }), bar, msg, el('div', { class: 'row' }, xbtn()));
      try {
        const raw = await runOCR(file, (p) => { bar.firstChild.style.width = Math.round(p * 100) + '%'; msg.textContent = 'بقرأ الكلمات… ' + Math.round(p * 100) + '%'; });
        if (!document.getElementById('cardsView')) return;
        if (!raw.length) { msg.textContent = 'مقدرتش ألاقي كلام في الصورة. جرّب صورة أوضح (إضاءة كويسة، من غير ميلان) · No text found. Try a clearer, straight image.'; box.append(el('div', { class: 'row' }, el('button', { class: 'btn', text: 'جرّب تاني · Retry', onclick: stepRead }), xbtn())); return; }
        const m = matchQuran(raw);
        stepEdit(m.words, m.matched);
      } catch (err) {
        console.error(err);
        msg.textContent = 'حصلت مشكلة في القراءة. اتأكد من النت وجرّب تاني · Reading failed. Check the connection and try again.';
        box.append(el('div', { class: 'row' }, el('button', { class: 'btn', text: 'جرّب تاني', onclick: stepRead })));
      }
    }

    function stepEdit(words, matched) {
      box.textContent = '';
      const nOk = words.filter(w => w.status === 'ok').length, nClose = words.filter(w => w.status === 'close').length, nGuess = words.filter(w => w.status === 'guess').length, nBad = words.length - nOk - nClose - nGuess;
      const note = matched
        ? 'الكلمات الخضرا اتطابقت مع نص القرآن في التطبيق (التشكيل صح). الصفرا قريبة وممكن تحتاج مراجعة. البرتقالي تخمين من القرآن حسب مكان الكلمة، تأكد منه من الصورة. الحمرا مش متأكد منها، صلّحها من الصورة.'
        : 'الكلمات دي مش مطابقة لنص القرآن عندي، فالقراءة من الصورة مباشرة. التشكيل غالبًا ناقص أو غلط، راجع كل كلمة وصلّحها.';
      const grid = el('div', { class: 'ocrwords' });
      const state = words.map(w => ({ ...w }));
      function draw() {
        grid.textContent = '';
        state.forEach((w, i) => {
          const inp = el('input', { class: 'ocrw ' + w.status, value: w.text, dir: 'rtl', title: w.ocr ? 'قراءة الصورة: ' + w.ocr : '' });
          inp.oninput = () => { w.text = inp.value; w.status = 'ok'; inp.className = 'ocrw edited'; };
          grid.append(el('span', { class: 'ocrwrap' }, inp, el('button', { class: 'ocrx', title: 'Delete', text: '×', onclick: () => { state.splice(i, 1); draw(); } })));
        });
      }
      draw();
      box.append(
        el('h3', { text: '✏️ راجع الكلمات قبل ما تتحول لكروت · Check the words' }),
        el('img', { src: imgUrl, class: 'ocrthumb' }),
        el('p', { class: 'small', text: note }),
        el('p', { class: 'small muted', text: '🟩 ' + nOk + ' مطابقة · 🟨 ' + nClose + ' قريبة · 🟧 ' + nGuess + ' تخمين · 🟥 ' + nBad + ' مش متأكد. اضغط على أي كلمة علشان تصلحها، أو × لحذفها.' }),
        grid,
        el('div', { class: 'row' },
          el('button', { class: 'btn', text: '🃏 اعمل الكروت · Make cards', onclick: () => { const t = state.map(w => w.text.trim()).filter(Boolean); if (!t.length) return toast('مفيش كلمات'); stepCards(t); } }),
          xbtn()));
    }

    function stepCards(orig) {
      renderCards(box, orig, { close, closeLabel: '✕ رجّع الصورة · Back to image', edit: () => stepEdit(orig.map(t => ({ text: t, status: 'ok', ref: '' })), true), extra: [window.voiceRecBtn ? voiceRecBtn('cards:img') : ''] });
    }

    stepRead();
  }
  window.imageToCards = cardsView;
  window.pdfPageToCards = async (d) => {
    try {
      toast('بجهّز الصفحة… · Preparing the page', 5000);
      const page = await d.pdf.getPage(d.cur), base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(4, 2200 / base.width) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: x, viewport: vp }).promise;
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      cardsView(blob);
    } catch (e) { console.error(e); toast('مقدرتش أجهّز الصفحة · Could not prepare this page', 4000); }
  };

  window.__ocrTest = { matchQuran, strip, runOCR };
})();
